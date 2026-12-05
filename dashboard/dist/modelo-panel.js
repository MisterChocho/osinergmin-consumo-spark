"use strict";

(() => {
  const m = window.MODELO_OSINERGMIN;
  if (!m?.modelos?.length) return;
  const $ = (n) => document.getElementById(n);
  const dec = Intl.NumberFormat("es-PE", { maximumFractionDigits: 2, minimumFractionDigits: 2 });
  const mesLargo = Intl.DateTimeFormat("es-PE", { month: "short", year: "numeric", timeZone: "UTC" });
  const fecha = (p) => new Date(Date.UTC(Math.floor(p / 100), p % 100 - 1, 1));
  const num = (v, f = dec) => (v === null || v === undefined ? "—" : f.format(v));

  function filas(cuerpo, datos) {
    cuerpo.replaceChildren(...datos.map((fila) => {
      const tr = document.createElement("tr");
      fila.forEach((valor, i) => {
        const celda = document.createElement(i ? "td" : "th");
        if (!i) celda.scope = "row";
        celda.textContent = valor;
        tr.append(celda);
      });
      return tr;
    }));
  }

  const mejor = [...m.modelos].sort((a, b) => a.wape_pct - b.wape_pct)[0];
  $("modelo-resumen").textContent = `Entrenamiento antes de ${m.corte_train_test} y prueba desde esa fecha. `
    + `El mejor modelo en WAPE es ${mejor.modelo} (${dec.format(mejor.wape_pct)} %). `
    + `Las líneas base repiten el mes anterior o el mismo mes del año anterior.`;
  filas($("tabla-modelos"), m.modelos.map((r) => [
    r.modelo, num(r.wape_pct), num(r.wape_pond_pct), num(r.mae_log, Intl.NumberFormat("es-PE", { maximumFractionDigits: 4 })),
    r.tiempo_s ? num(r.tiempo_s, Intl.NumberFormat("es-PE", { maximumFractionDigits: 1 })) : "—",
  ]));

  const mensual = (m.mensual || []).map((r) => ({ periodo: r.MES_FACTURACION, real: r.real / 1e6, pred: r.pred / 1e6 }));
  filas($("tabla-real-pred"), mensual.map((r) => [
    mesLargo.format(fecha(r.periodo)), dec.format(r.real), dec.format(r.pred),
    r.real ? dec.format((r.pred - r.real) / r.real * 100) : "—",
  ]));
  filas($("tabla-bench"), (m.benchmark_nucleos || []).map((r) => [
    String(r.nucleos), dec.format(r.tiempo_s), dec.format(r.speedup), dec.format(r.eficiencia),
  ]));

  function dibujar() {
    const canvas = $("real-pred");
    const ancho = canvas.clientWidth;
    const alto = canvas.clientHeight;
    if (!ancho || !alto || !mensual.length) return;
    const k = window.devicePixelRatio || 1;
    canvas.width = Math.round(ancho * k);
    canvas.height = Math.round(alto * k);
    const ctx = canvas.getContext("2d");
    ctx.scale(k, k);
    ctx.font = "12px system-ui";
    const todos = mensual.flatMap((r) => [r.real, r.pred]);
    const max = Math.max(...todos) * 1.08;
    const min = Math.min(...todos) * 0.92;
    const x0 = 52, piso = alto - 27, top = 12, w = ancho - x0 - 14;
    const px = (i) => x0 + (mensual.length > 1 ? i / (mensual.length - 1) : 0.5) * w;
    const py = (v) => piso - (v - min) / (max - min || 1) * (piso - top);
    ctx.strokeStyle = "#d7e2e8";
    ctx.fillStyle = "#4f6574";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let i = 0; i <= 4; i++) {
      const v = min + (max - min) * i / 4;
      ctx.beginPath(); ctx.moveTo(x0, py(v)); ctx.lineTo(ancho - 10, py(v)); ctx.stroke();
      ctx.fillText(dec.format(v), x0 - 8, py(v));
    }
    ctx.textAlign = "center";
    mensual.forEach((r, i) => ctx.fillText(mesLargo.format(fecha(r.periodo)), px(i), piso + 17));
    for (const [campo, color, trazo] of [["real", "#007d74", []], ["pred", "#c55a11", [6, 4]]]) {
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2.5; ctx.setLineDash(trazo);
      ctx.beginPath();
      mensual.forEach((r, i) => (i ? ctx.lineTo(px(i), py(r[campo])) : ctx.moveTo(px(i), py(r[campo]))));
      ctx.stroke(); ctx.setLineDash([]);
      mensual.forEach((r, i) => { ctx.beginPath(); ctx.arc(px(i), py(r[campo]), 3, 0, Math.PI * 2); ctx.fill(); });
    }
    ctx.textAlign = "left"; ctx.fillStyle = "#007d74"; ctx.fillText("Real", x0 + 6, top + 6);
    ctx.fillStyle = "#c55a11"; ctx.fillText("Predicho", x0 + 52, top + 6);
  }

  $("modelo").hidden = false;
  dibujar();
  new ResizeObserver(dibujar).observe($("real-pred"));
})();
