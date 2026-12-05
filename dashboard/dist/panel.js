"use strict";

const panel = window.CONSUMO_OSINERGMIN;
const id = (nombre) => document.getElementById(nombre);
const entero = Intl.NumberFormat("es-PE");
const decimal = Intl.NumberFormat("es-PE", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
const escalaNumerica = Intl.NumberFormat("es-PE", { maximumFractionDigits: 8 });
const mesCorto = Intl.DateTimeFormat("es-PE", { month: "short", year: "2-digit", timeZone: "UTC" });
const mesLargo = Intl.DateTimeFormat("es-PE", { month: "long", year: "numeric", timeZone: "UTC" });
const etiquetas = {
  RESIDENCIAL: "Residencial", COMERCIAL: "Comercial", INDUSTRIAL: "Industrial",
  "ALUMBRADO PUBLICO": "Alumbrado público", FONAFE: "FONAFE", PRIVADAS: "Privadas", MUNICIPAL: "Municipal",
};

function fecha(periodo) {
  return new Date(Date.UTC(Math.floor(periodo / 100), periodo % 100 - 1, 1));
}

function opcion(select, valor, texto) {
  const elemento = new Option(texto, valor);
  select.add(elemento);
}

function dibujar(canvas, serie) {
  const ancho = canvas.clientWidth;
  const alto = canvas.clientHeight;
  if (!ancho || !alto || !serie.length) return [];
  const escala = window.devicePixelRatio || 1;
  canvas.width = Math.round(ancho * escala);
  canvas.height = Math.round(alto * escala);
  const ctx = canvas.getContext("2d");
  ctx.scale(escala, escala);
  ctx.font = "12px system-ui";
  const maximo = Math.max(0, ...serie.map((d) => d.gwh ?? 0));
  const magnitud = maximo ? 10 ** Math.floor(Math.log10(maximo / 4)) : 1;
  const paso = Math.ceil((maximo || 1) / (4 * magnitud)) * magnitud;
  const maxY = paso * 4;
  const margen = { x: Math.ceil(ctx.measureText(escalaNumerica.format(maxY)).width) + 12, y: 12 };
  const piso = alto - 27;
  const anchoPlot = ancho - margen.x - 14;
  const puntos = serie.map(({ periodo, gwh }, indice) => ({
    periodo, gwh,
    x: margen.x + (serie.length > 1 ? indice / (serie.length - 1) : 0.5) * anchoPlot,
    y: gwh === null ? null : piso - gwh / maxY * (piso - margen.y),
  }));

  ctx.lineWidth = 1;
  ctx.strokeStyle = "#d7e2e8";
  ctx.fillStyle = "#4f6574";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let i = 0; i <= 4; i++) {
    const y = piso - i * (piso - margen.y) / 4;
    ctx.beginPath();
    ctx.moveTo(margen.x, y);
    ctx.lineTo(ancho - 10, y);
    ctx.stroke();
    ctx.fillText(escalaNumerica.format(i * paso), margen.x - 8, y);
  }

  const cada = Math.max(1, Math.ceil((puntos.length - 1) / Math.max(2, Math.floor(anchoPlot / 72))));
  puntos.forEach((punto, i) => {
    const ultimo = i === puntos.length - 1;
    const cercaDelFinal = puntos.length - 1 - i < Math.ceil(cada / 2);
    if (ultimo || (i % cada === 0 && !cercaDelFinal)) {
      ctx.textAlign = puntos.length === 1 ? "center" : i === 0 ? "left" : ultimo ? "right" : "center";
      ctx.fillText(mesCorto.format(fecha(punto.periodo)), punto.x, piso + 17);
    }
  });

  ctx.strokeStyle = "#007d74";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  let continuar = false;
  for (const punto of puntos) {
    if (punto.y === null) {
      continuar = false;
    } else if (continuar) {
      ctx.lineTo(punto.x, punto.y);
    } else {
      ctx.moveTo(punto.x, punto.y);
      continuar = true;
    }
  }
  ctx.stroke();
  ctx.fillStyle = "#007d74";
  for (const punto of puntos.filter((punto) => punto.y !== null)) {
    ctx.beginPath();
    ctx.arc(punto.x, punto.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  return puntos;
}

function activar() {
  const { calidad, registros } = panel;
  const [desde, hasta, empresa, grupo, uso] = ["desde", "hasta", "empresa", "grupo", "uso"].map(id);
  const nombres = new Map(registros.map((r) => [r[1], r[2]]));
  const canvas = id("tendencia");
  const tooltip = id("valor-mes");
  let resultados = [];
  let serie = [];
  let puntos = [];

  for (const mes of calidad.meses) {
    for (const control of [desde, hasta]) opcion(control, mes, mesLargo.format(fecha(mes)));
  }
  opcion(empresa, "", "Todas las empresas");
  for (const [codigo, nombre] of [...nombres].sort((a, b) => a[1].localeCompare(b[1], "es"))) {
    opcion(empresa, codigo, nombre);
  }
  for (const [control, indice, texto] of [[grupo, 3, "Todos los grupos"], [uso, 4, "Todos los usos"]]) {
    opcion(control, "", texto);
    for (const valor of [...new Set(registros.map((r) => r[indice]))].sort()) {
      opcion(control, valor, etiquetas[valor] || valor);
    }
  }
  hasta.options[hasta.options.length - 1].defaultSelected = true;
  const corte = calidad.corte.replace(/(\d{4})(\d{2})(\d{2})/, "$3/$2/$1");
  const excluidos = Object.entries(calidad.fuera_periodo).map(([mes, n]) => `${entero.format(n)} en ${mesLargo.format(fecha(Number(mes)))}`);
  id("calidad").textContent = `Corte del ${corte}. Se analizaron ${entero.format(calidad.filas_analizadas)} de ${entero.format(calidad.filas_origen)} registros.`
    + (excluidos.length ? ` Registros fuera del período excluidos (${excluidos.join(", ")}).` : "");

  function actualizar(evento) {
    if (Number(desde.value) > Number(hasta.value)) {
      if (evento?.target === hasta) desde.value = hasta.value;
      else hasta.value = desde.value;
    }
    const inicio = Number(desde.value);
    const fin = Number(hasta.value);
    const porMes = new Map();
    const porEmpresa = new Map();
    let suministros = 0;
    let centikwh = 0;
    for (const [mes, codigo, , grupoFila, usoFila, cantidad, energia] of registros) {
      if (mes < inicio || mes > fin || (empresa.value && codigo !== empresa.value)
        || (grupo.value && grupoFila !== grupo.value) || (uso.value && usoFila !== uso.value)) continue;
      const total = porMes.get(mes) || { periodo: mes, suministros: 0, centikwh: 0 };
      total.suministros += cantidad;
      total.centikwh += energia;
      porMes.set(mes, total);
      porEmpresa.set(codigo, (porEmpresa.get(codigo) || 0) + energia);
      suministros += cantidad;
      centikwh += energia;
    }
    const rango = inicio === fin ? mesLargo.format(fecha(inicio)) : `${mesLargo.format(fecha(inicio))} a ${mesLargo.format(fecha(fin))}`;
    id("periodo").textContent = rango;
    id("total").textContent = porMes.size ? decimal.format(centikwh / 1e8) : "—";
    id("suministros").textContent = porMes.size ? entero.format(suministros) : "—";
    id("promedio").textContent = suministros ? decimal.format(centikwh / (100 * suministros)) : "—";
    id("empresas").textContent = entero.format(porEmpresa.size);
    id("sin-datos").hidden = Boolean(porMes.size);
    id("graficos").hidden = !porMes.size;
    id("descargar").disabled = !porMes.size;
    id("descargar").closest(".detalle").hidden = !porMes.size;
    tooltip.hidden = true;

    resultados = [...porMes.values()];
    serie = calidad.meses.filter((mes) => mes >= inicio && mes <= fin).map((periodo) => ({
      periodo, gwh: porMes.has(periodo) ? porMes.get(periodo).centikwh / 1e8 : null,
    }));
    puntos = dibujar(canvas, serie);

    const ranking = [...porEmpresa].sort((a, b) => b[1] - a[1]).slice(0, 8);
    id("ranking").replaceChildren(...ranking.map(([codigo, energia]) => {
      const li = document.createElement("li");
      const nombre = document.createElement("span");
      const valor = document.createElement("strong");
      const pista = document.createElement("span");
      const barra = document.createElement("span");
      nombre.textContent = nombres.get(codigo);
      valor.textContent = decimal.format(energia / 1e8);
      pista.className = "pista";
      pista.setAttribute("aria-hidden", "true");
      barra.className = "barra";
      barra.style.width = `${ranking[0][1] ? energia / ranking[0][1] * 100 : 0}%`;
      pista.append(barra);
      li.append(nombre, valor, pista);
      return li;
    }));

    id("tabla-meses").replaceChildren(...resultados.map((fila) => {
      const tr = document.createElement("tr");
      const valores = [mesLargo.format(fecha(fila.periodo)), decimal.format(fila.centikwh / 1e8),
        entero.format(fila.suministros), fila.suministros ? decimal.format(fila.centikwh / (100 * fila.suministros)) : "—"];
      valores.forEach((valor, i) => {
        const celda = document.createElement(i ? "td" : "th");
        if (!i) celda.scope = "row";
        celda.textContent = valor;
        tr.append(celda);
      });
      return tr;
    }));
  }

  id("filtros").addEventListener("change", actualizar);
  id("filtros").addEventListener("reset", () => setTimeout(actualizar, 0));
  new ResizeObserver(() => { puntos = dibujar(canvas, serie); }).observe(canvas);
  canvas.addEventListener("pointermove", (evento) => {
    const validos = puntos.filter((p) => p.y !== null);
    if (!validos.length) return;
    const x = evento.clientX - canvas.getBoundingClientRect().left;
    const cual = validos.reduce((mejor, p) => Math.abs(p.x - x) < Math.abs(mejor.x - x) ? p : mejor);
    tooltip.textContent = `${mesLargo.format(fecha(cual.periodo))} · ${decimal.format(cual.gwh)} GWh`;
    tooltip.hidden = false;
  });
  canvas.addEventListener("pointerleave", () => { tooltip.hidden = true; });

  id("descargar").addEventListener("click", () => {
    const filas = ["mes_facturacion,gwh_estimados,suministros_mes,kwh_por_suministro_mes"];
    for (const fila of resultados) {
      filas.push([fila.periodo, (fila.centikwh / 1e8).toFixed(8), fila.suministros,
        fila.suministros ? (fila.centikwh / (100 * fila.suministros)).toFixed(2) : ""].join(","));
    }
    const url = URL.createObjectURL(new Blob([filas.join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" }));
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = `consumo-mensual-${desde.value}-${hasta.value}.csv`;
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
