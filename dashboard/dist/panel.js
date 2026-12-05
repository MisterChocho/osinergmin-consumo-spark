"use strict";

const panel = window.CONSUMO_OSINERGMIN;
const id = (nombre) => document.getElementById(nombre);
const entero = Intl.NumberFormat("es-PE");
const decimal = Intl.NumberFormat("es-PE", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const compacto = Intl.NumberFormat("es-PE", { maximumFractionDigits: 20 });
const mesCorto = Intl.DateTimeFormat("es-PE", { month: "short", year: "2-digit", timeZone: "UTC" });
const mesLargo = Intl.DateTimeFormat("es-PE", { month: "long", year: "numeric", timeZone: "UTC" });
const SEP_DEC = decimal.formatToParts(1.1).find((p) => p.type === "decimal").value;
const reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
const etiquetas = {
  RESIDENCIAL: "Residencial", COMERCIAL: "Comercial", INDUSTRIAL: "Industrial",
  "ALUMBRADO PUBLICO": "Alumbrado público", FONAFE: "FONAFE", PRIVADAS: "Privadas", MUNICIPAL: "Municipal",
};
const coloresUso = { RESIDENCIAL: "#17707A", COMERCIAL: "#F5B800", INDUSTRIAL: "#0E1F2E", "ALUMBRADO PUBLICO": "#C8402F" };

const fecha = (periodo) => new Date(Date.UTC(Math.floor(periodo / 100), periodo % 100 - 1, 1));
const opcion = (select, valor, texto) => select.add(new Option(texto, valor));

/* Medidor: cada dígito es una rueda que gira hasta su valor. */
function crearOdometro(contenedor) {
  let molde = "";
  let ruedas = [];
  function construir(texto) {
    contenedor.replaceChildren();
    ruedas = [];
    const marca = texto.lastIndexOf(SEP_DEC);
    const decimales = marca >= 0 ? texto.length - marca - 1 : 0;
    [...texto].forEach((c, i) => {
      if (/\d/.test(c)) {
        const rueda = document.createElement("span");
        rueda.className = "rueda" + (i > texto.length - 1 - decimales ? " dec" : "");
        const cinta = document.createElement("span");
        cinta.className = "cinta";
        for (let d = 0; d < 10; d++) cinta.append(Object.assign(document.createElement("span"), { textContent: d }));
        rueda.append(cinta);
        contenedor.append(rueda);
        ruedas.push(cinta);
      } else {
        contenedor.append(Object.assign(document.createElement("span"), { className: "sep", textContent: c }));
      }
    });
    molde = texto.replace(/\d/g, "0");
  }
  return function poner(texto) {
    if (!texto) {
      contenedor.replaceChildren(Object.assign(document.createElement("span"), { className: "vacio", textContent: "Sin datos" }));
      molde = "";
      return;
    }
    if (texto.replace(/\d/g, "0") !== molde) construir(texto);
    const digitos = texto.replace(/\D/g, "");
    ruedas.forEach((cinta, i) => { cinta.style.transform = `translateY(${-Number(digitos[i]) * 1.1}em)`; });
    contenedor.setAttribute("aria-label", `${texto} gigavatios hora`);
  };
}

function activar() {
  const { calidad, registros } = panel;
  const [desde, hasta, empresa, grupo, uso] = ["desde", "hasta", "empresa", "grupo", "uso"].map(id);
  const nombres = new Map(registros.map((r) => [r[1], r[2]]));
  const poner = crearOdometro(id("odometro"));
  const grafico = Lineas.crear(id("tendencia"));
  let resultados = [];
  let animarProxima = true;
  let vista = "total";
  let reproduccion = null;
  const meses = calidad.meses;

  for (const mes of meses) for (const control of [desde, hasta]) opcion(control, mes, mesLargo.format(fecha(mes)));
  opcion(empresa, "", "Todas las empresas");
  for (const [codigo, nombre] of [...nombres].sort((a, b) => a[1].localeCompare(b[1], "es"))) opcion(empresa, codigo, nombre);
  for (const [control, indice, texto] of [[grupo, 3, "Todos los grupos"], [uso, 4, "Todos los usos"]]) {
    opcion(control, "", texto);
    for (const valor of [...new Set(registros.map((r) => r[indice]))].sort()) opcion(control, valor, etiquetas[valor] || valor);
  }
  hasta.options[hasta.options.length - 1].defaultSelected = true;

  id("descripcion").textContent = `Facturación de ${meses.length} meses, de ${mesLargo.format(fecha(meses[0]))} a ${mesLargo.format(fecha(meses.at(-1)))}, por empresa y tipo de uso.`;
  const corte = calidad.corte.replace(/(\d{4})(\d{2})(\d{2})/, "$3/$2/$1");
  const excluidos = Object.entries(calidad.fuera_periodo).map(([mes, n]) => `${entero.format(n)} en ${mesLargo.format(fecha(Number(mes)))}`);
  id("calidad").textContent = `Corte del ${corte}. Se analizaron ${entero.format(calidad.filas_analizadas)} de ${entero.format(calidad.filas_origen)} registros.`
    + (excluidos.length ? ` Se excluyeron los registros fuera del período (${excluidos.join(", ")}).` : "");

  function detener() {
    if (!reproduccion) return;
    clearInterval(reproduccion);
    reproduccion = null;
    id("reproducir").setAttribute("aria-pressed", "false");
    id("reproducir").textContent = "Reproducir mes a mes";
  }

  function actualizar(evento) {
    if (evento?.isTrusted) detener();
    if (Number(desde.value) > Number(hasta.value)) {
      if (evento?.target === hasta) desde.value = hasta.value; else hasta.value = desde.value;
    }
    const inicio = Number(desde.value), fin = Number(hasta.value);
    const porMes = new Map(), porEmpresa = new Map(), porUso = new Map(), porMesUso = new Map();
    let suministros = 0, centikwh = 0;
    for (const [mes, codigo, , grupoFila, usoFila, cantidad, energia] of registros) {
      if (mes < inicio || mes > fin || (empresa.value && codigo !== empresa.value) || (grupo.value && grupoFila !== grupo.value)) continue;
      porUso.set(usoFila, (porUso.get(usoFila) || 0) + energia);
      const deUso = porMesUso.get(mes) || new Map();
      deUso.set(usoFila, (deUso.get(usoFila) || 0) + energia);
      porMesUso.set(mes, deUso);
      if (uso.value && usoFila !== uso.value) continue;
      const total = porMes.get(mes) || { periodo: mes, suministros: 0, centikwh: 0 };
      total.suministros += cantidad; total.centikwh += energia;
      porMes.set(mes, total);
      porEmpresa.set(codigo, (porEmpresa.get(codigo) || 0) + energia);
      suministros += cantidad; centikwh += energia;
    }
    const hay = porMes.size > 0;
    id("periodo").textContent = inicio === fin ? mesLargo.format(fecha(inicio)) : `${mesCorto.format(fecha(inicio))} a ${mesCorto.format(fecha(fin))}`;
    poner(hay ? decimal.format(centikwh / 1e8) : "");
    id("suministros").textContent = hay ? entero.format(suministros) : "—";
    id("promedio").textContent = suministros ? decimal.format(centikwh / (100 * suministros)) : "—";
    id("empresas").textContent = entero.format(porEmpresa.size);
    id("sin-datos").hidden = hay;
    id("graficos").hidden = !hay;
    id("descargar").disabled = !hay;
    id("descargar").closest(".detalle").hidden = !hay;

    resultados = [...porMes.values()];
    const serie = meses.filter((mes) => mes >= inicio && mes <= fin);
    const sumaUsos = [...porUso.values()].reduce((a, b) => a + b, 0);
    const ordenUsos = ["RESIDENCIAL", "COMERCIAL", "INDUSTRIAL", "ALUMBRADO PUBLICO"].filter((u) => porUso.has(u));
    const porTipo = vista === "uso";
    id("ayuda-grafico").textContent = porTipo
      ? "Una línea por tipo de uso (GWh). Aquí no se aplica el filtro de uso."
      : "Pasa el cursor por el gráfico para ver el valor de cada mes (GWh).";
    id("leyenda-lineas").hidden = !porTipo;
    id("leyenda-lineas").replaceChildren(...(porTipo ? ordenUsos : []).map((u) => {
      const li = document.createElement("li");
      const marca = document.createElement("i");
      marca.style.background = coloresUso[u];
      li.append(marca, etiquetas[u] || u);
      return li;
    }));
    const valorMes = (m, u) => (porMesUso.has(m) ? (porMesUso.get(m).get(u) || 0) / 1e8 : null);
    grafico.poner({
      etiquetas: serie.map((m) => mesCorto.format(fecha(m))),
      series: porTipo
        ? ordenUsos.map((u) => ({ nombre: etiquetas[u] || u, color: coloresUso[u], valores: serie.map((m) => valorMes(m, u)), grosor: 2.6 }))
        : [{ nombre: "Consumo", color: "#17707A", valores: serie.map((m) => (porMes.has(m) ? porMes.get(m).centikwh / 1e8 : null)), relleno: true }],
      marcarMax: !porTipo,
      desdeCero: true,
      formatoEje: (v) => compacto.format(v),
      formatoValor: (v) => `${decimal.format(v)} GWh`,
    }, animarProxima && !reproduccion);
    animarProxima = false;

    const ranking = [...porEmpresa].sort((a, b) => b[1] - a[1]).slice(0, 8);
    id("ranking").replaceChildren(...ranking.map(([codigo, energia]) => {
      const li = document.createElement("li");
      const boton = document.createElement("button");
      boton.type = "button";
      boton.setAttribute("aria-pressed", String(empresa.value === codigo));
      boton.title = empresa.value === codigo ? "Quitar este filtro" : "Filtrar por esta empresa";
      const nombre = Object.assign(document.createElement("span"), { textContent: nombres.get(codigo) });
      const valor = Object.assign(document.createElement("span"), { className: "valor", textContent: `${decimal.format(energia / 1e8)} GWh` });
      const pista = Object.assign(document.createElement("span"), { className: "pista" });
      const barra = Object.assign(document.createElement("span"), { className: "barra" });
      pista.append(barra);
      boton.append(nombre, valor, pista);
      boton.addEventListener("click", () => { detener(); empresa.value = empresa.value === codigo ? "" : codigo; actualizar(); });
      li.append(boton);
      requestAnimationFrame(() => requestAnimationFrame(() => { barra.style.width = `${ranking[0][1] ? energia / ranking[0][1] * 100 : 0}%`; }));
      return li;
    }));

    const usos = [...porUso].sort((a, b) => b[1] - a[1]);
    const barraUso = id("uso-barra");
    barraUso.replaceChildren(...usos.map(([u, e]) => {
      const seg = document.createElement("span");
      const pct = 100 * e / sumaUsos;
      seg.title = `${etiquetas[u] || u}: ${decimal.format(pct)} %`;
      seg.style.background = coloresUso[u] || "#8697A3";
      seg.style.color = u === "COMERCIAL" ? "#0E1F2E" : "#F6F7F2";
      seg.style.width = "0";
      seg.dataset.ancho = String(pct);
      if (pct >= 9) seg.append(Object.assign(document.createElement("b"), { textContent: `${etiquetas[u] || u} ${decimal.format(pct)} %` }));
      if (uso.value && uso.value !== u) { seg.style.opacity = ".45"; seg.style.color = "#0E1F2E"; }
      return seg;
    }));
    requestAnimationFrame(() => requestAnimationFrame(() => [...barraUso.children].forEach((s) => { s.style.width = `${s.dataset.ancho}%`; })));
    id("uso-leyenda").replaceChildren(...usos.map(([u, e]) => {
      const li = document.createElement("li");
      const boton = document.createElement("button");
      boton.type = "button";
      boton.setAttribute("aria-pressed", String(uso.value === u));
      boton.title = uso.value === u ? "Quitar este filtro" : "Filtrar por este tipo de uso";
      const marca = document.createElement("i");
      marca.style.background = coloresUso[u] || "#8697A3";
      boton.append(marca, Object.assign(document.createElement("span"), { textContent: etiquetas[u] || u }),
        Object.assign(document.createElement("b"), { textContent: `${decimal.format(100 * e / sumaUsos)} %` }),
        Object.assign(document.createElement("small"), { textContent: `${decimal.format(e / 1e8)} GWh` }));
      boton.addEventListener("click", () => { detener(); uso.value = uso.value === u ? "" : u; actualizar(); });
      li.append(boton);
      return li;
    }));

    id("tabla-meses").replaceChildren(...resultados.map((fila) => {
      const tr = document.createElement("tr");
      [mesLargo.format(fecha(fila.periodo)), decimal.format(fila.centikwh / 1e8), entero.format(fila.suministros),
        fila.suministros ? decimal.format(fila.centikwh / (100 * fila.suministros)) : "—"].forEach((valor, i) => {
        const celda = document.createElement(i ? "td" : "th");
        if (!i) celda.scope = "row";
        celda.textContent = valor;
        tr.append(celda);
      });
      return tr;
    }));
  }

  for (const [boton, valor] of [["vista-total", "total"], ["vista-uso", "uso"]]) {
    id(boton).addEventListener("click", () => {
      vista = valor;
      id("vista-total").setAttribute("aria-pressed", String(valor === "total"));
      id("vista-uso").setAttribute("aria-pressed", String(valor === "uso"));
      animarProxima = true;
      actualizar();
    });
  }
  id("filtros").addEventListener("change", actualizar);
  id("filtros").addEventListener("reset", () => { detener(); animarProxima = true; setTimeout(actualizar, 0); });

  id("reproducir").addEventListener("click", () => {
    if (reproduccion) { detener(); return; }
    const ultimo = Number(hasta.options[hasta.options.length - 1].value);
    const inicio = Number(desde.value);
    const lista = meses.filter((m) => m >= inicio && m <= ultimo);
    if (lista.length < 2) return;
    let i = 0;
    id("reproducir").setAttribute("aria-pressed", "true");
    id("reproducir").textContent = "Detener";
    const paso = () => {
      hasta.value = lista[i];
      actualizar();
      if (++i >= lista.length) detener();
    };
    paso();
    reproduccion = setInterval(paso, reducido ? 1900 : 1500);
  });

  id("descargar").addEventListener("click", () => {
    const filas = ["mes_facturacion,gwh_estimados,suministros_mes,kwh_por_suministro_mes"];
    for (const fila of resultados) {
      filas.push([fila.periodo, (fila.centikwh / 1e8).toFixed(8), fila.suministros,
        fila.suministros ? (fila.centikwh / (100 * fila.suministros)).toFixed(2) : ""].join(","));
    }
    const url = URL.createObjectURL(new Blob([filas.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" }));
    const enlace = Object.assign(document.createElement("a"), { href: url, download: `consumo-mensual-${desde.value}-${hasta.value}.csv` });
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  id("contenido").hidden = false;
  actualizar();
}

if (panel?.registros?.length && panel?.calidad?.meses?.length) {
  activar();
} else {
  id("error").textContent = "No se pudo cargar el resumen del reporte.";
  id("error").hidden = false;
}
