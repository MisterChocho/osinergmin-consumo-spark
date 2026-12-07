"use strict";

(() => {
  const m = window.MODELO_OSINERGMIN;
  if (!m?.modelos?.length) return;
  const $ = (n) => document.getElementById(n);
  const dec = Intl.NumberFormat("es-PE", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  const dec4 = Intl.NumberFormat("es-PE", { maximumFractionDigits: 4, minimumFractionDigits: 4 });
  const dec1 = Intl.NumberFormat("es-PE", { maximumFractionDigits: 1 });
  const entero = Intl.NumberFormat("es-PE");
  const mesCorto = Intl.DateTimeFormat("es-PE", { month: "short", year: "2-digit", timeZone: "UTC" });
  const mesLargo = Intl.DateTimeFormat("es-PE", { month: "short", year: "numeric", timeZone: "UTC" });
  const fecha = (p) => new Date(Date.UTC(Math.floor(p / 100), p % 100 - 1, 1));
  const num = (v, f = dec) => (v === null || v === undefined ? "—" : f.format(v));
  const el = (tag, props = {}, ...hijos) => { const e = Object.assign(document.createElement(tag), props); e.append(...hijos); return e; };
  const base = m.modelos.find((r) => /base/i.test(r.modelo));
  const rf = m.modelos.find((r) => /forest/i.test(r.modelo));
  const mensual = (m.mensual || []).map((r) => ({ periodo: r.MES_FACTURACION, real: r.real / 1e6, pred: r.pred / 1e6 }));

  function filas(cuerpo, datos) {
    cuerpo.replaceChildren(...datos.map((fila) => {
      const tr = document.createElement("tr");
      fila.forEach((valor, i) => { const c = document.createElement(i ? "td" : "th"); if (!i) c.scope = "row"; c.textContent = valor; tr.append(c); });
      return tr;
    }));
  }

  filas($("tabla-modelos"), m.modelos.map((r) => [r.modelo, num(r.rmse_log, dec4), num(r.mae_log, dec4), num(r.r2, dec4), r.tiempo_s ? num(r.tiempo_s, dec1) : "—"]));
  filas($("tabla-real-pred"), mensual.map((r) => [mesLargo.format(fecha(r.periodo)), dec.format(r.real), dec.format(r.pred), r.real ? dec.format((r.pred - r.real) / r.real * 100) : "—"]));
  filas($("tabla-bench"), (m.benchmark_nucleos || []).map((r) => [String(r.nucleos), dec.format(r.tiempo_s), dec.format(r.speedup), dec.format(r.eficiencia)]));

  const desvio = mensual.reduce((a, r) => a + r.pred, 0) / mensual.reduce((a, r) => a + r.real, 0) - 1;
  $("modelo-resumen").textContent = `El modelo se entrenó con los meses anteriores a ${mesLargo.format(fecha(m.corte_train_test))} y se probó con ${mensual.length} meses que no había visto. `
    + `En total acierta el consumo con ${dec.format(Math.abs(desvio) * 100)} % de diferencia ${desvio < 0 ? "por debajo" : "por encima"} de lo real.`;

  /* Consumo real y predicho */
  const grafico = Lineas.crear($("real-pred"));
  const dibujar = (animar = true) => grafico.poner({
    etiquetas: mensual.map((r) => mesCorto.format(fecha(r.periodo))),
    series: [
      { nombre: "Real", color: "#F5B800", valores: mensual.map((r) => r.real), grosor: 3 },
      { nombre: "Predicho", color: "#7FD1D8", valores: mensual.map((r) => r.pred), trazo: [7, 5] },
    ],
    oscuro: true, brecha: true,
    formatoEje: (v) => entero.format(Math.round(v)),
    formatoValor: (v) => `${dec.format(v)} GWh`,
  }, animar);

  /* Error: barras pareadas, más corto es mejor */
  if (base && rf) {
    const metricas = [["RMSE", "rmse_log", dec4], ["MAE", "mae_log", dec4]];
        const barras = [];
    $("comparacion").replaceChildren(...metricas.map(([nombre, campo, f]) => {
      const tope = Math.max(base[campo], rf[campo]);
      const ganador = rf[campo] < base[campo] ? "rf" : "base";
      const bloque = el("div", {}, el("p", { className: "metrica-nombre", textContent: nombre }));
      for (const [clave, etiqueta, fila, color] of [["base", "Mes anterior", base, "#8697A3"], ["rf", "Random Forest", rf, "#F5B800"]]) {
        const barra = el("span", { className: "barra" });
        barra.style.background = color;
        barras.push([barra, fila[campo] / tope * 100]);
        bloque.append(el("div", { className: "fila-barra" + (ganador === clave ? " gana" : "") }, el("span", { textContent: etiqueta }), el("span", { className: "pista" }, barra), el("b", { textContent: f.format(fila[campo]) })));
      }
      return bloque;
    }));
    const rfGana = metricas.filter(([, c]) => rf[c] < base[c]).map(([n]) => n);
    const baseGana = metricas.filter(([, c]) => rf[c] >= base[c]).map(([n]) => n);
    $("veredicto").textContent = `${rfGana.length ? `El Random Forest gana en ${rfGana.join(" y ")}` : "El Random Forest no gana en ninguna métrica"}${baseGana.length ? `; repetir el mes anterior gana en ${baseGana.join(" y ")}` : ""}. El R² del modelo es ${dec4.format(rf.r2)} frente a ${dec4.format(base.r2)} de repetir el mes anterior.`;
    requestAnimationFrame(() => requestAnimationFrame(() => barras.forEach(([b, w]) => { b.style.width = `${w}%`; })));
  }

  /* Núcleos */
  const bench = m.benchmark_nucleos || [];
  if (bench.length) {
    const maxT = Math.max(...bench.map((r) => r.tiempo_s));
    const barras = [];
    const filasBench = bench.map((r) => {
      const barra = el("span", { className: "barra" });
      barra.style.background = r.nucleos === 1 ? "#8697A3" : "#F5B800";
      barras.push([barra, r.tiempo_s / maxT * 100]);
      return el("div", { className: "fila-barra" }, el("span", { textContent: r.nucleos === 1 ? "1 núcleo" : `${r.nucleos} núcleos` }), el("span", { className: "pista" }, barra), el("b", { textContent: `${dec1.format(r.tiempo_s)} s` }));
    });
    const ult = bench[bench.length - 1];
    $("bench").replaceChildren(...filasBench, el("div", { className: "bench-datos" },
      el("div", {}, el("strong", { textContent: `${dec.format(ult.speedup)}x` }), "más rápido (speedup)"),
      el("div", {}, el("strong", { textContent: `${Math.round(ult.eficiencia * 100)} %` }), "de eficiencia")));
    requestAnimationFrame(() => requestAnimationFrame(() => barras.forEach(([b, w]) => { b.style.width = `${w}%`; })));
  }

  /* Casos para revisar */
  if (m.n_inusuales && m.registros_prueba) {
    const pct = m.n_inusuales / m.registros_prueba;
    $("inusuales").replaceChildren(el("strong", { textContent: `${dec1.format(pct * 100)} %` }), `de los registros evaluados (${entero.format(m.n_inusuales)} de ${entero.format(m.registros_prueba)}, series con 10 o más suministros) se alejan de lo que el modelo esperaba.`);
    $("inusuales-nota").textContent = `Cada cuadro representa 1/${entero.format(200)} de los registros. Los amarillos son los marcados. Es un criterio estadístico: cada caso necesita verificación y no confirma una falla.`;
    const total = 200, marcados = Math.round(pct * total);
    const marcas = new Set(Array.from({ length: marcados }, (_, k) => Math.floor(k * total / Math.max(1, marcados))));
    const cuadros = Array.from({ length: total }, (_, i) => el("i", { className: marcas.has(i) ? "marca" : "" }));
    $("puntos").replaceChildren(...cuadros);
    cuadros.forEach((c, i) => setTimeout(() => c.classList.add("on"), i * 6));
  }

  $("modelo").hidden = false;
  let visto = false;
  const mirar = new IntersectionObserver((entradas) => {
    if (entradas.some((e) => e.isIntersecting) && !visto) { visto = true; dibujar(); mirar.disconnect(); }
  }, { threshold: 0.15 });
  dibujar(false);
  mirar.observe($("real-pred"));
  
})();
