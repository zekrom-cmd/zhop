// Einblendungen zum Verstehen: Was weiß der Bot, wohin will er, was drückt er gerade? Alles auf einer 2D-Fläche über dem Bild,
// deshalb auch durch Wände sichtbar. Die Welt wird dafür mit der Kamera selbst auf den Bildschirm gerechnet.
import { THREE, clamp } from '../../../js/lib.js';
import { KIND } from '../nav.js';
import { STYLE } from '../tricks.js';
import { aimError, thought } from './match.js';

const LINK_TEXT = { drop: '', climb: 'hochziehen', jump: 'springen', pad: 'Sprungplatte' };
export const INK = { white: '#fbfaf4', dark: '#12303f', see: '#ff6a4a', hear: '#ffcf3f', route: '#67f0dc', shade: 'rgba(10,30,42,.72)' };
export const FACE = '"Saira Condensed", "Arial Narrow", "Liberation Sans Narrow", system-ui, sans-serif';
export const de = (x, d = 0) => (Number.isFinite(x) ? x.toFixed(d).replace('.', ',').replace('-', '−') : '–');

export function createOverlay({ canvas, camera, D, M, speedOf, logic }) {
  const g = canvas.getContext('2d'), m = new THREE.Matrix4();
  const O = { g, hist: [], keys: true };
  let W = 1, H = 1, px = 1, e = null;

  const clip = (x, y, z) => [e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[3] * x + e[7] * y + e[11] * z + e[15]];
  const NEAR = 0.12, flat = (c) => [(c[0] / c[2] * 0.5 + 0.5) * W, (0.5 - c[1] / c[2] * 0.5) * H];
  O.project = (x, y, z) => { const c = clip(x, y, z); return c[2] > NEAR ? flat(c) : null; };
  // Linie im Raum, vorn an der Kamera sauber abgeschnitten
  function line(a, b) {
    let p = clip(...a), q = clip(...b);
    if (p[2] <= NEAR && q[2] <= NEAR) return;
    if (p[2] <= NEAR || q[2] <= NEAR) { const t = (NEAR * 1.01 - p[2]) / (q[2] - p[2]), c = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, NEAR * 1.01]; if (p[2] <= NEAR) p = c; else q = c; }
    const s = flat(p), t = flat(q); g.moveTo(s[0], s[1]); g.lineTo(t[0], t[1]);
  }
  const text = (s, x, y, size, { col = INK.white, align = 'left', weight = 700, box = false } = {}) => {
    g.font = `${weight} ${size * px}px ${FACE}`; g.textAlign = align; g.textBaseline = 'middle';
    if (box) { const w = g.measureText(s).width + 10 * px, x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w + 5 * px : x - 5 * px; g.fillStyle = INK.shade; g.fillRect(x0, y - size * 0.68 * px, w, size * 1.36 * px); }
    else { g.strokeStyle = 'rgba(8,24,34,.75)'; g.lineWidth = 3 * px; g.lineJoin = 'round'; g.strokeText(s, x, y); }
    g.fillStyle = col; g.fillText(s, x, y);
  };
  O.text = text;

  // Beschriftungen in der Welt: erst sammeln, dann der Wichtigkeit nach setzen. Ist der Platz belegt, rutscht eine nach oben oder fällt weg.
  const labels = [], taken = [];
  const label = (s, p, size, col, rank, weight = 700) => { if (p) labels.push({ s, x: p[0], y: p[1], size, col, rank, weight }); };
  function place() {
    labels.sort((a, b) => b.rank - a.rank); taken.length = 0;
    for (const l of labels) {
      g.font = `${l.weight} ${l.size * px}px ${FACE}`;
      const w = g.measureText(l.s).width / 2 + 3 * px, h = l.size * 0.62 * px;
      if (l.x + w < 0 || l.x - w > W || l.y < 0 || l.y > H) continue;
      for (let i = 0; i < 4; i++) {
        const y = l.y - i * h * 0.9;
        if (taken.some((t) => Math.abs(t[0] - l.x) < t[2] + w && Math.abs(t[1] - y) < t[3] + h)) continue;
        taken.push([l.x, y, w, h]); text(l.s, l.x, y, l.size, { col: l.col, align: 'center', weight: l.weight });
        break;
      }
    }
    labels.length = 0;
  }

  function ring(x, y, z, r, col, dash) {
    g.strokeStyle = col; g.lineWidth = 2.5 * px; g.setLineDash(dash ? [6 * px, 5 * px] : []); g.beginPath();
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, b = (i + 1) / 24 * Math.PI * 2; line([x + Math.cos(a) * r, y, z + Math.sin(a) * r], [x + Math.cos(b) * r, y, z + Math.sin(b) * r]); }
    g.stroke(); g.setLineDash([]);
  }
  function route(b, f) {
    const R = b.motor?.route; if (!R?.pts?.length || R.i >= R.pts.length) return;
    g.strokeStyle = INK.route; g.lineWidth = 3 * px; g.globalAlpha = 0.85; g.lineCap = 'round'; g.beginPath();
    let a = [f.view.x, f.view.y + 0.12, f.view.z];
    const marks = [];
    for (let i = R.i; i < R.pts.length; i++) {
      const p = R.pts[i], q = [p.x, p.y + 0.12, p.z];
      line(a, q); a = q;
      const t = p.link && (LINK_TEXT[KIND[p.link.kind]] ?? STYLE[p.link.style]); if (t && marks.length < 3) marks.push([p, t]);
    }
    g.stroke(); g.globalAlpha = 1; g.lineCap = 'butt';
    for (const [p, t] of marks) label(t, O.project(p.x, p.y + 0.5, p.z), 13, INK.route, 1);
    const s = O.project(a[0], a[1] + 1.9, a[2]), u = O.project(a[0], a[1], a[2]);
    if (s && u) { g.strokeStyle = INK.route; g.lineWidth = 2 * px; g.beginPath(); g.moveTo(...u); g.lineTo(...s); g.stroke(); g.fillStyle = INK.route; g.beginPath(); g.moveTo(...s); g.lineTo(s[0] + 15 * px, s[1] + 5 * px); g.lineTo(s[0], s[1] + 10 * px); g.fill(); }
  }
  // Ecken um eine Figur
  function corners(o, col, thick) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;
    for (const dx of [-0.42, 0.42]) for (const dz of [-0.42, 0.42]) for (const dy of [0, o.view.h + 0.08]) { const s = O.project(o.view.x + dx, o.view.y + dy, o.view.z + dz); if (!s) continue; n++; x0 = Math.min(x0, s[0]); x1 = Math.max(x1, s[0]); y0 = Math.min(y0, s[1]); y1 = Math.max(y1, s[1]); }
    if (n < 8) return null;
    const pad = 3 * px, k = Math.max(4 * px, Math.min(14 * px, (x1 - x0) * 0.3));
    x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    g.strokeStyle = col; g.lineWidth = thick * px; g.beginPath();
    for (const [x, y, sx, sy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]]) { g.moveTo(x + sx * k, y); g.lineTo(x, y); g.lineTo(x, y + sy * k); }
    g.stroke();
    return [x0, y0, x1, y1];
  }
  function contacts(b, f, time) {
    for (const c of b.senses?.list?.values?.() ?? []) {
      const o = D.match.game.byId.get(c.id); if (!o?.alive) continue;
      const mine = c === b.target, age = time - c.lastT;
      if (c.spotted && c.vis) {
        const r = corners(o, INK.see, mine ? 3 : 1.6);
        if (r) label(o.name, [(r[0] + r[2]) / 2, r[1] - 9 * px], mine ? 15 : 13, mine ? INK.see : INK.white, mine ? 5 : 3);
      } else if (age < (b.skill?.sense?.memory ?? 5)) {
        g.globalAlpha = clamp(1.1 - age / 8, 0.35, 1);
        ring(c.x, c.y + 0.1, c.z, Math.max(0.7, Math.min(6, c.err || 0.7)), INK.hear, true);
        g.globalAlpha = 1;
        label(`${c.sure ? 'zuletzt gesehen' : 'gehört'} vor ${de(age, 1)} s`, O.project(c.x, c.y + 1.2, c.z), 12, INK.hear, 2 - age / 10);
      }
    }
  }
  // Von oben und in der freien Kamera steht an jedem der Name, beim Verfolgen nur an denen, die er sieht
  function names(all) {
    for (const f of D.match.fighters) {
      const me = f === D.bot; if (!f.alive || (!all && !me)) continue;
      const s = O.project(f.view.x, f.view.y + f.view.h + 0.42, f.view.z); if (!s) continue;
      label(f.name, s, me ? 16 : 13, me ? INK.hear : INK.white, me ? 6 : 2.5);
      if (all) label(thought(D.match.bot(f.id)), [s[0], s[1] - 14 * px], 12, '#dfe9ea', me ? 5.5 : 0.5, 500);
    }
  }
  // Zielfehler: Abstand Fadenkreuz zu Gegner, nur in der Augensicht
  function aim(b, f) {
    const cx = W / 2, cy = H / 2, scope = D.weaponView.scope ?? 0;
    if (scope < 0.3) { g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = px; g.beginPath(); g.arc(cx, cy, 2.6 * px, 0, 7); g.fill(); g.stroke(); }
    const o = b.target?.f; if (!D.info || !o?.alive || !b.target.vis) return;
    const s = O.project(o.view.x, o.view.y + o.view.h * 0.62, o.view.z); if (!s) return;
    g.strokeStyle = INK.see; g.lineWidth = 1.5 * px; g.globalAlpha = 0.8; g.beginPath(); g.moveTo(cx, cy); g.lineTo(...s); g.stroke(); g.globalAlpha = 1;
    text(`${de(aimError(f, o).off * 180 / Math.PI, 1)}° daneben`, cx + 14 * px, cy + 20 * px, 14, { col: INK.see });
  }

  const cap = (label, x, y, w, h, on) => {
    g.fillStyle = on ? INK.hear : 'rgba(10,30,42,.5)'; g.fillRect(x, y, w, h);
    g.strokeStyle = on ? INK.hear : 'rgba(251,250,244,.45)'; g.lineWidth = px; g.strokeRect(x + px / 2, y + px / 2, w - px, h - px);
    g.font = `700 ${12 * px}px ${FACE}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = on ? INK.dark : INK.white; g.fillText(label, x + w / 2, y + h / 2 + px);
  };
  // Tasten und Tempo des Bots. Er hat wirklich nur diese Tasten.
  O.pad = (f, x, y) => {
    const i = D.match.bot(f.id).inp, k = 22 * px, s = 3 * px, on = f.alive;
    cap('W', x + k + s, y, k, k, on && i.f > 0); cap('A', x, y + k + s, k, k, on && i.r < 0); cap('S', x + k + s, y + k + s, k, k, on && i.f < 0); cap('D', x + 2 * (k + s), y + k + s, k, k, on && i.r > 0);
    const X = x + 3 * (k + s) + 4 * px;
    cap('Sprung', X, y, k * 2.1, k, on && i.jump); cap('Slide', X, y + k + s, k * 2.1, k, on && i.slide);
    cap('Haken', X + k * 2.1 + s, y, k * 2.1, k, on && i.hook); cap('Schuss', X + k * 2.1 + s, y + k + s, k * 2.1, k, on && i.fire);
  };

  O.draw = () => {
    const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height, r = Math.min(2, globalThis.devicePixelRatio || 1);
    if (!O.fixed && (canvas.width !== Math.round(w * r) || canvas.height !== Math.round(h * r))) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
    W = canvas.width; H = canvas.height; px = O.scale ?? clamp(H / 820, 0.8, 2.2);
    g.clearRect(0, 0, W, H);
    camera.updateMatrixWorld(); m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); e = m.elements;
    const f = D.bot, b = D.match.bot(f.id);
    const wide = D.cam === 'oben' || D.cam === 'frei';
    if (D.info && f.alive) { route(b, f); contacts(b, f, D.match.time); }
    if (wide) names(D.info);
    place();
    if (D.cam === 'augen' && f.alive) aim(b, f);
    O.after?.(g, W, H, px);
  };
  return O;
}
