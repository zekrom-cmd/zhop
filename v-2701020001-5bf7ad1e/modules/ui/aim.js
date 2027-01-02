// Fadenkreuz mit allem, was direkt am Blickpunkt passieren muss: Streuung, Treffer, Nachladen, Haken.
// Eine kleine Leinwand, die nur neu malt, wenn sich etwas geändert hat.
const INK = '#1a2229', TAU = Math.PI * 2;

export function drawCross(c, x, y, o, spread = 0) {
  const gap = Math.max(0, o.gap + (o.dynamic ? spread : 0)), len = o.size, w = o.width;
  const shapes = [];
  if (o.style === 'kreuz') {
    const a = Math.round(gap), b = a + len;
    shapes.push([[a, 0], [b, 0]], [[-a, 0], [-b, 0]], [[0, a], [0, b]], [[0, -a], [0, -b]]);
  } else if (o.style === 'winkel') {
    const k = len * 0.75;
    for (const s of [-1, 1]) shapes.push([[s * gap * 0.5, gap * 0.5], [s * (gap * 0.5 + k), gap * 0.5 + k]]);
  }
  c.save();
  c.translate(x, y);
  c.lineCap = 'butt';
  for (const ink of o.outline ? [true, false] : [false]) {
    c.strokeStyle = c.fillStyle = ink ? INK : o.color;
    const more = ink ? 2 : 0;
    c.lineWidth = w + more;
    for (const [[x0, y0], [x1, y1]] of shapes) {
      const l = Math.hypot(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l * more / 2, uy = (y1 - y0) / l * more / 2;
      c.beginPath(); c.moveTo(x0 - ux, y0 - uy); c.lineTo(x1 + ux, y1 + uy); c.stroke();
    }
    if (o.style === 'kreis') { c.beginPath(); c.arc(0, 0, gap + len * 0.6, 0, TAU); c.stroke(); }
    if (o.dot || o.style === 'punkt') {
      const r = (o.style === 'punkt' ? Math.max(1.5, len * 0.28) : Math.max(1, w * 0.62)) + more / 2;
      c.beginPath(); c.arc(0, 0, r, 0, TAU); c.fill();
    }
  }
  c.restore();
}

function ring(c, m, r, k, color, width) {
  c.lineWidth = width + 2.5; c.strokeStyle = 'rgba(26,34,41,.55)';
  c.beginPath(); c.arc(m, m, r, 0, TAU); c.stroke();
  c.lineWidth = width; c.strokeStyle = color;
  c.beginPath(); c.arc(m, m, r, -Math.PI / 2, -Math.PI / 2 + TAU * k); c.stroke();
}

// Halbe Kantenlänge der Leinwand. Meistens reicht die kleine. Streut der Lotse aus der Hüfte, wächst sie in Stufen und bleibt danach so groß.
const LEAST = 130, STEP = 60, MOST = 490;

export function createAim(canvas) {
  const c = canvas.getContext('2d');
  let m = 0, was = '', ratio = 0;
  function room(need) {
    const to = Math.min(MOST, LEAST + Math.max(0, Math.ceil((need - LEAST) / STEP)) * STEP);
    if (!(to > m)) return; // auch wenn die Streuung mal keine Zahl ist
    m = to; ratio = 0;
    canvas.style.width = canvas.style.height = `${2 * m}px`; canvas.style.margin = `${-m}px 0px 0px ${-m}px`;
  }
  room(0);
  let hit = null; // { t, kind }
  const A = {
    hit(kind) { if (!(hit && hit.t < 0.12 && rank(hit.kind) > rank(kind))) hit = { t: 0, kind }; },
    clear() { hit = null; },
    // state: { show, spread (px), cross, reload 0..1 oder -1, hook 0..1 oder -1, hooked, scale }
    draw(dt, s) {
      if (hit && (hit.t += dt) > (hit.kind === 'kill' ? 0.42 : 0.24)) hit = null;
      const d = Math.min(3, globalThis.devicePixelRatio || 1), edge = s.cross.gap + s.cross.size + s.cross.width + 3, spread = s.show ? Math.round(s.spread) : 0;
      room(Math.max(s.cross.dynamic ? spread + edge : 0, s.reload >= 0 ? 40 * s.scale + 5 : 0));
      const key = `${s.show}|${spread}|${s.version}|${Math.round(s.reload * 60)}|${Math.round(s.hook * 60)}|${s.hooked}|${s.scale}|${hit ? hit.kind + hit.t.toFixed(3) : ''}`;
      if (key === was && d === ratio) return;
      was = key;
      if (d !== ratio) { ratio = d; canvas.width = canvas.height = Math.round(2 * m * d); }
      c.setTransform(d, 0, 0, d, 0, 0);
      c.clearRect(0, 0, 2 * m, 2 * m);
      if (s.show) drawCross(c, m, m, s.cross, Math.min(spread, m - edge));
      if (s.hook >= 0) ring(c, m, 30 * s.scale, s.hook, 'rgba(255,255,255,.95)', 3);
      if (s.hooked) for (const a of [0, 1, 2, 3]) { const w = a * Math.PI / 2 + Math.PI / 4; c.lineWidth = 3; c.strokeStyle = '#fff'; c.beginPath(); c.arc(m, m, 30 * s.scale, w - 0.32, w + 0.32); c.stroke(); }
      if (s.reload >= 0) ring(c, m, 40 * s.scale, s.reload, '#f2ae1e', 5);
      if (hit) {
        const k = hit.kind, t = hit.t, pop = Math.min(1, t / 0.05), fade = 1 - Math.max(0, (t - (k === 'kill' ? 0.24 : 0.1)) / (k === 'kill' ? 0.18 : 0.14));
        const r0 = (k === 'kill' ? 12 : 10) + 4 * pop, r1 = r0 + (k === 'body' ? 11 : k === 'head' ? 14 : 18), q = Math.SQRT1_2;
        c.globalAlpha = Math.max(0, fade);
        for (const [w, col] of [[(k === 'body' ? 3 : 4) + 3, INK], [k === 'body' ? 3 : 4, k === 'kill' ? '#ff5a3c' : k === 'head' ? '#ffc62e' : '#fff']]) {
          c.lineWidth = w; c.strokeStyle = col; c.lineCap = 'round';
          c.beginPath();
          for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { c.moveTo(m + sx * r0 * q * s.scale, m + sy * r0 * q * s.scale); c.lineTo(m + sx * r1 * q * s.scale, m + sy * r1 * q * s.scale); }
          c.stroke();
        }
        c.globalAlpha = 1;
      }
    },
  };
  return A;
}
const rank = (k) => (k === 'kill' ? 2 : k === 'head' ? 1 : 0);
