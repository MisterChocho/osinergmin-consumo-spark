"use strict";

/* Gráfico de líneas sobre canvas: entrada animada, cursor con valores y redibujado al cambiar de tamaño. */
window.Lineas = (() => {
  const reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const FUENTE = "12px 'IBM Plex Sans', system-ui, sans-serif";

  function crear(canvas) {
    let opts = null;
    let progreso = 1;
    let cursor = null;
    let xs = [];
    let cuadro = 0;

    function pintar() {
      const ancho = canvas.clientWidth;
      const alto = canvas.clientHeight;
      xs = [];
      if (!opts || !ancho || !alto) return;
      const k = window.devicePixelRatio || 1;
      canvas.width = Math.round(ancho * k);
      canvas.height = Math.round(alto * k);
      const ctx = canvas.getContext("2d");
      ctx.scale(k, k);
      ctx.font = FUENTE;

      const valores = opts.series.flatMap((s) => s.valores).filter((v) => v !== null);
      if (!valores.length) return;
      let max = Math.max(...valores);
      let min = opts.desdeCero ? 0 : Math.min(...valores);
      if (!opts.desdeCero) { const holgura = (max - min || max || 1) * 0.12; max += holgura; min = Math.max(0, min - holgura); }
      const bruto = (max - min || 1) / 4;
      const magnitud = 10 ** Math.floor(Math.log10(bruto));
      const paso = [1, 2, 2.5, 5, 10].map((m) => m * magnitud).find((p) => p >= bruto);
      const base = Math.floor(min / paso) * paso;
      const tope = base + paso * 4;
      const etiqueta = (v) => opts.formatoEje(v);
      const margenX = Math.ceil(Math.max(...[base, tope].map((v) => ctx.measureText(etiqueta(v)).width))) + 14;
      const arriba = 14, piso = alto - 28, izq = margenX, ancho2 = ancho - izq - 16;
      const n = opts.etiquetas.length;
      const px = (i) => izq + (n > 1 ? i / (n - 1) : 0.5) * ancho2;
      const py = (v) => piso - (v - base) / (tope - base) * (piso - arriba);
      xs = opts.etiquetas.map((_, i) => px(i));

      ctx.lineWidth = 1;
      ctx.textBaseline = "middle";
      ctx.textAlign = "right";
      for (let i = 0; i <= 4; i++) {
        const y = py(base + i * paso);
        ctx.strokeStyle = i ? "#D9DDD6" : "#0E1F2E";
        ctx.beginPath(); ctx.moveTo(izq, y); ctx.lineTo(ancho - 8, y); ctx.stroke();
        ctx.fillStyle = "#5A6B77";
        ctx.fillText(etiqueta(base + i * paso), izq - 8, y);
      }
      const cada = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(ancho2 / 64))));
      ctx.fillStyle = "#5A6B77";
      opts.etiquetas.forEach((e, i) => {
        if (i % cada === 0 || i === n - 1) {
          if (i === n - 1 && i % cada !== 0 && n - 1 - (i - (i % cada)) < cada * 0.6) return;
          ctx.textAlign = n === 1 ? "center" : i === 0 ? "left" : i === n - 1 ? "right" : "center";
          ctx.fillText(e, px(i), piso + 17);
        }
      });

      ctx.save();
      ctx.beginPath();
      ctx.rect(izq - 4, 0, (ancho2 + 12) * progreso + 4, alto);
      ctx.clip();
      for (const s of opts.series) {
        if (s.relleno) {
          ctx.fillStyle = s.relleno;
          ctx.beginPath();
          let abierto = false, ultimoX = 0;
          s.valores.forEach((v, i) => {
            if (v === null) return;
            if (!abierto) { ctx.moveTo(px(i), piso); abierto = true; }
            ctx.lineTo(px(i), py(v)); ultimoX = px(i);
          });
          if (abierto) { ctx.lineTo(ultimoX, piso); ctx.closePath(); ctx.fill(); }
        }
        ctx.strokeStyle = s.color; ctx.fillStyle = s.color;
        ctx.lineWidth = s.grosor || 2.5; ctx.lineJoin = "round"; ctx.setLineDash(s.trazo || []);
        ctx.beginPath();
        let sigue = false;
        s.valores.forEach((v, i) => {
          if (v === null) { sigue = false; return; }
          if (sigue) ctx.lineTo(px(i), py(v)); else { ctx.moveTo(px(i), py(v)); sigue = true; }
        });
        ctx.stroke(); ctx.setLineDash([]);
        if (n <= 36) s.valores.forEach((v, i) => { if (v !== null) { ctx.beginPath(); ctx.arc(px(i), py(v), 3, 0, Math.PI * 2); ctx.fill(); } });
      }
      ctx.restore();

      if (cursor !== null && cursor < n) {
        const x = px(cursor);
        ctx.strokeStyle = "#0E1F2E"; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(x, arriba); ctx.lineTo(x, piso); ctx.stroke(); ctx.setLineDash([]);
        const filas = [opts.etiquetas[cursor]];
        for (const s of opts.series) {
          const v = s.valores[cursor];
          if (v === null) continue;
          ctx.fillStyle = "#fff"; ctx.strokeStyle = s.color; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(x, py(v), 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          filas.push(`${s.nombre}: ${opts.formatoValor(v)}`);
        }
        ctx.font = `600 12px 'IBM Plex Sans', system-ui, sans-serif`;
        const w = Math.max(...filas.map((f) => ctx.measureText(f).width)) + 20;
        const h = filas.length * 18 + 10;
        const bx = x + 12 + w > ancho - 4 ? x - 12 - w : x + 12;
        ctx.fillStyle = "#0E1F2E";
        ctx.fillRect(bx, arriba + 2, w, h);
        ctx.fillStyle = "#F5B800"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.fillText(filas[0], bx + 10, arriba + 2 + 14);
        ctx.fillStyle = "#F2F0E6";
        filas.slice(1).forEach((f, i) => ctx.fillText(f, bx + 10, arriba + 2 + 14 + 18 * (i + 1)));
        ctx.font = FUENTE;
      }
    }

    function poner(nuevas, animar = true) {
      opts = nuevas;
      cancelAnimationFrame(cuadro);
      if (!animar || reducido) { progreso = 1; pintar(); return; }
      const t0 = performance.now(), dur = 700;
      const paso = (t) => {
        const p = Math.min(1, (t - t0) / dur);
        progreso = 1 - (1 - p) ** 3;
        pintar();
        if (p < 1) cuadro = requestAnimationFrame(paso);
      };
      cuadro = requestAnimationFrame(paso);
    }

    function indiceCercano(evento) {
      if (!xs.length) return null;
      const x = evento.clientX - canvas.getBoundingClientRect().left;
      return xs.reduce((mejor, v, i) => (Math.abs(v - x) < Math.abs(xs[mejor] - x) ? i : mejor), 0);
    }
    canvas.addEventListener("pointermove", (e) => { const i = indiceCercano(e); if (i !== cursor) { cursor = i; pintar(); } });
    canvas.addEventListener("pointerleave", () => { cursor = null; pintar(); });
    new ResizeObserver(pintar).observe(canvas);
    return { poner, mostrar(i) { cursor = i; pintar(); } };
  }
  return { crear };
})();
