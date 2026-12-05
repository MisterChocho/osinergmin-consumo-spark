"use strict";

/* Gráfico de líneas sobre canvas: entrada animada, cursor con valores y redibujado al cambiar de tamaño. */
window.Lineas = (() => {
  const reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const FUENTE = "12px 'IBM Plex Sans', system-ui, sans-serif";


  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }
  /* Curva suave que no se pasa de los datos (interpolación monótona). */
  function curva(ctx, p, mover = true) {
    if (!p.length) return;
    if (mover) ctx.moveTo(p[0].x, p[0].y); else ctx.lineTo(p[0].x, p[0].y);
    if (p.length === 1) return;
    const n = p.length, d = [], m = new Array(n);
    for (let i = 0; i < n - 1; i++) d.push((p[i + 1].y - p[i].y) / ((p[i + 1].x - p[i].x) || 1));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      const a = m[i] / d[i], b = m[i + 1] / d[i], h = Math.hypot(a, b);
      if (h > 3) { m[i] = 3 * a / h * d[i]; m[i + 1] = 3 * b / h * d[i]; }
    }
    for (let i = 0; i < n - 1; i++) {
      const dx = (p[i + 1].x - p[i].x) / 3;
      ctx.bezierCurveTo(p[i].x + dx, p[i].y + m[i] * dx, p[i + 1].x - dx, p[i + 1].y - m[i + 1] * dx, p[i + 1].x, p[i + 1].y);
    }
  }
  function tramos(valores, px, py) {
    const out = []; let actual = [];
    valores.forEach((v, i) => { if (v === null) { if (actual.length) out.push(actual); actual = []; } else actual.push({ x: px(i), y: py(v), i, v }); });
    if (actual.length) out.push(actual);
    return out;
  }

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
        ctx.strokeStyle = i ? (opts.oscuro ? "#244058" : "#D3D8D0") : (opts.oscuro ? "#5B7285" : "#0E1F2E");
        ctx.setLineDash(i ? [2, 4] : []);
        ctx.beginPath(); ctx.moveTo(izq, y); ctx.lineTo(ancho - 8, y); ctx.stroke(); ctx.setLineDash([]);
        ctx.fillStyle = opts.oscuro ? "#A9B7BF" : "#5A6B77";
        ctx.fillText(etiqueta(base + i * paso), izq - 8, y);
      }
      const cada = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(ancho2 / 64))));
      ctx.fillStyle = opts.oscuro ? "#A9B7BF" : "#5A6B77";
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
      if (opts.brecha && opts.series.length >= 2) {
        const [A, B] = opts.series;
        const ta = tramos(A.valores, px, py), tb = tramos(B.valores, px, py);
        if (ta.length === 1 && tb.length === 1) {
          ctx.fillStyle = rgba("#F5B800", 0.16);
          ctx.beginPath(); curva(ctx, ta[0]); curva(ctx, [...tb[0]].reverse(), false); ctx.closePath(); ctx.fill();
        }
      }
      for (const s of opts.series) {
        const partes = tramos(s.valores, px, py);
        if (s.relleno) {
          const g = ctx.createLinearGradient(0, arriba, 0, piso);
          g.addColorStop(0, rgba(s.color, 0.34)); g.addColorStop(1, rgba(s.color, 0.02));
          ctx.fillStyle = g;
          for (const t of partes) {
            ctx.beginPath(); ctx.moveTo(t[0].x, piso); ctx.lineTo(t[0].x, t[0].y); curva(ctx, t, false);
            ctx.lineTo(t[t.length - 1].x, piso); ctx.closePath(); ctx.fill();
          }
        }
        ctx.strokeStyle = s.color; ctx.lineWidth = s.grosor || 3; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.setLineDash(s.trazo || []);
        for (const t of partes) { ctx.beginPath(); curva(ctx, t); ctx.stroke(); }
        ctx.setLineDash([]);
        const ult = partes.length ? partes[partes.length - 1].at(-1) : null;
        if (ult && !s.sinPunta) {
          ctx.fillStyle = rgba(s.color, 0.25); ctx.beginPath(); ctx.arc(ult.x, ult.y, 9, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(ult.x, ult.y, 4.5, 0, Math.PI * 2); ctx.fill();
        }
      }
      ctx.restore();

      if (opts.marcarMax && progreso > 0.98) {
        const s0 = opts.series[0];
        let im = -1; s0.valores.forEach((v, i) => { if (v !== null && (im < 0 || v > s0.valores[im])) im = i; });
        if (im >= 0 && n > 3) {
          const x = px(im), y = py(s0.valores[im]);
          const texto = `Máximo: ${opts.formatoValor(s0.valores[im])}`;
          ctx.font = `600 12px 'IBM Plex Sans', system-ui, sans-serif`;
          const w = ctx.measureText(texto).width + 14;
          const bx = Math.min(Math.max(x - w / 2, izq), ancho - w - 6), by = Math.max(y - 30, 2);
          ctx.fillStyle = opts.oscuro ? "#F5B800" : "#0E1F2E"; ctx.fillRect(bx, by, w, 20);
          ctx.fillStyle = opts.oscuro ? "#0E1F2E" : "#F2F0E6"; ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillText(texto, bx + 7, by + 10.5);
          ctx.strokeStyle = opts.oscuro ? "#F5B800" : "#0E1F2E"; ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(x, by + 20); ctx.lineTo(x, y - 6); ctx.stroke();
          ctx.font = FUENTE;
        }
      }

      if (cursor !== null && cursor < n) {
        const x = px(cursor);
        ctx.strokeStyle = opts.oscuro ? "#F6F7F2" : "#0E1F2E"; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(x, arriba); ctx.lineTo(x, piso); ctx.stroke(); ctx.setLineDash([]);
        const filas = [opts.etiquetas[cursor]];
        for (const s of opts.series) {
          const v = s.valores[cursor];
          if (v === null) continue;
          ctx.fillStyle = opts.oscuro ? "#0E1F2E" : "#fff"; ctx.strokeStyle = s.color; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(x, py(v), 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          filas.push(`${s.nombre}: ${opts.formatoValor(v)}`);
        }
        ctx.font = `600 12px 'IBM Plex Sans', system-ui, sans-serif`;
        const w = Math.max(...filas.map((f) => ctx.measureText(f).width)) + 20;
        const h = filas.length * 18 + 10;
        const bx = x + 12 + w > ancho - 4 ? x - 12 - w : x + 12;
        ctx.fillStyle = opts.oscuro ? "#F6F7F2" : "#0E1F2E";
        ctx.fillRect(bx, arriba + 2, w, h);
        ctx.fillStyle = opts.oscuro ? "#0E1F2E" : "#F5B800"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.fillText(filas[0], bx + 10, arriba + 2 + 14);
        ctx.fillStyle = opts.oscuro ? "#0E1F2E" : "#F2F0E6";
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
