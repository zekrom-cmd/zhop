// Dosenritter: Ritter in Rüstung aus Konservendosen. Topfhelm mit Etikett und Federbusch, Kronkorken als Kniekacheln,
// Sardinendosen als Schuhe, Kochlöffel statt Schwert, Topfhandschuhe und ein Aufziehschlüssel im Rücken.
// Unter dem Helm steckt ein kleiner, etwas überforderter Kopf: Den sieht man erst, wenn der Helm wegfliegt.
import { vest } from './worker.js';

const pal = {
  steel: 0x889cb0, steelD: 0x5b6e82, brass: 0xf2ae2e, label: 0xe2401c, cream: 0xffeccb, feder: 0xff5a1c, federL: 0xff8a2a, federD: 0xc9300e,
  vest: 0xd9f20b, strip: 0xeef2ec, cloth: 0x414b5e, belt: 0x8a4f28, wood: 0xd99a55, mitt: 0xe2401c,
  skin: 0xf3bd97, white: 0xfffdf5, dark: 0x26202a, green: 0x3da54a,
};

/* ------------------------------------------------------------ Formen */

// Haut über beliebige Querschnitte: S = Ringe mit gleich vielen Punkten [x,y,z], rechts beginnend, dann vorn, links, hinten.
// weg(seite, band) = true lässt eine Fläche aus
function haut(k, S, o = {}) {
  if (S[0][0][1] > S.at(-1)[0][1]) S = [...S].reverse();
  const m = S[0].length, P = [], c = (j, i) => (typeof o.col === 'function' ? o.col(j, i) : o.col);
  for (let i = 0; i + 1 < S.length; i++) for (let j = 0; j < m; j++) { const q = (j + 1) % m, a = i * m, b = a + m; if (!o.weg?.(j, i)) P.push([[a + j, a + q, b + q, b + j], c(j, i)]); }
  P.push([Array.from({ length: m }, (_, j) => m - 1 - j), c(-1, 0)], [Array.from({ length: m }, (_, j) => (S.length - 1) * m + j), c(-2, S.length - 2)]);
  return k.raw(S.flat(), P, o);
}
const klotz = (k, w, h, d, c, o = {}) => k.loft([{ y: -h / 2, w, d, c }, { y: h / 2, w: w * (o.tx ?? 1), d: d * (o.tz ?? 1), c }], o);

// Konservendose von y0 (oben) bis y1 (unten). Ohne Etikett gewellt mit m Rippen, mit Etikett glatt und bedruckt.
// tief = so weit liegt der Deckel (Farbe top) unter dem Rand
function dose(k, y0, y1, r, m = 4, o = {}) {
  const R = o.tief ? [{ y: y0 - o.tief, r: r * 0.8 }, { y: y0, r: r * 0.88 }] : [{ y: y0, r: r * 0.9 }], h = y0 - y1;
  if (o.etikett) {
    const a = y0 - 0.02, b = y1 + 0.02;
    R.push({ y: y0 - 0.01, r }, { y: a, r: r * 0.955, col: 'label' }, { y: a - (a - b) * 0.2, r: r * 0.955, col: 'cream' }, { y: a - (a - b) * 0.42, r: r * 0.955, col: 'label' }, { y: b, r: r * 0.955 }, { y: y1 + 0.01, r });
  } else for (let i = 0; i < 2 * m - 1; i++) R.push({ y: y0 - h * (i + 1) / (2 * m), r: r * (i % 2 ? 0.93 : 1) });
  R.push({ y: y1, r: r * 0.9 });
  k.loft(R, { n: 8, col: 'steel', gloss: 1, ...o });
}

// Blechstreifen entlang einer Linie von oben gesehen (rechts über vorn nach links), steht d vor der Fläche. flach = nur die Außenseite
function streifen(k, W, y0, y1, d, o) {
  const n = W.length, V = [], P = [], nrm = (a, b) => { const x = b[1] - a[1], z = a[0] - b[0], l = Math.hypot(x, z) || 1; return [-x / l, -z / l]; };
  const A = W.map((p, i) => { const a = nrm(W[Math.max(0, i - 1)], W[Math.max(1, i)]), b = nrm(W[Math.min(n - 2, i)], W[Math.min(n - 1, i + 1)]), x = a[0] + b[0], z = a[1] + b[1], l = (x * x + z * z) / 2 || 1; return [p[0] + x / l * d, p[1] + z / l * d]; });
  for (const [L, y] of [[A, y0], [A, y1], [W, y0], [W, y1]]) for (const [x, z] of L) V.push([x, y, z]);
  for (let i = 0; i + 1 < n; i++) { P.push([[i, i + 1, n + i + 1, n + i]]); if (!o.flach) P.push([[n + i, n + i + 1, 3 * n + i + 1, 3 * n + i]], [[2 * n + i, 2 * n + i + 1, i + 1, i]]); }
  if (!o.flach) P.push([[2 * n, 0, n, 3 * n]], [[n - 1, 3 * n - 1, 4 * n - 1, 2 * n - 1]]);
  k.raw(V, P, o);
}

// Eine Federfahne: spitzer Körper von a nach b, am dicksten bei t, w breit in Richtung u, d dick
function fahne(k, a, b, w, d, u, col, t = 0.6) {
  const n = (v) => { const l = Math.hypot(...v) || 1; return v.map((q) => q / l); }, x = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const D = n([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), V2 = n(x(D, u)), U = x(V2, D), m = [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * t);
  const e = (p, q) => [0, 1, 2].map((i) => m[i] + U[i] * p + V2[i] * q);
  k.raw([a, e(w / 2, 0), e(0, d / 2), e(-w / 2, 0), e(0, -d / 2), b], [[[0, 2, 1]], [[0, 3, 2]], [[0, 4, 3]], [[0, 1, 4]], [[5, 1, 2]], [[5, 2, 3]], [[5, 3, 4]], [[5, 4, 1]]], { col, gloss: 0.3 });
}

/* ------------------------------------------------------------ Helm und Kopf */

// Grundriss des Topfhelms, vorn mit Kiel. f = Größe
const HELM = { xs: 0.19, zb: 0.06, zf: -0.055, xf: 0.122, zv: -0.158, gz: -0.2, xh: 0.116, zh: 0.176 };
const plan = (f = 1) => { const h = HELM; return [[h.xs, h.zb], [h.xs, h.zf], [h.xf, h.zv], [0, h.gz], [-h.xf, h.zv], [-h.xs, h.zf], [-h.xs, h.zb], [-h.xh, h.zh], [h.xh, h.zh]].map(([x, z]) => [x * f, z * f]); };
const ring = (y, f) => plan(f).map(([x, z]) => [x, y, z]);

function kopf(k) {
  // Der Kopf liegt im Schatten des Helms, darum leuchtet die Haut etwas. Nur im Sehschlitz ist sie braun gebrannt.
  k.on('head').loft([{ y: -0.03, w: 0.12, d: 0.12, c: 0.035, glow: 0.3 }, { y: 0.11, w: 0.27, d: 0.26, c: 0.09, glow: 0.3 }, { y: 0.222, w: 0.29, d: 0.28, c: 0.09 }, { y: 0.302, w: 0.29, d: 0.28, c: 0.09, glow: 0.3 }, { y: 0.388, w: 0.18, d: 0.18, c: 0.06 }], { col: 'skin' });
  k.raw(Array.from({ length: 6 }, (_, i) => { const a = i / 6 * Math.PI * 2; return [-Math.cos(a) * 0.022, 0.138 + Math.sin(a) * 0.015, -0.1415]; }), [[[0, 1, 2, 3, 4, 5]]], { col: 'dark', ink: 0 });
  for (const s of [-1, 1]) for (const [r, x, z, o] of [[0.036, 0.064, -0.146, { col: 'white', glow: 0.5 }], [0.0155, 0.058, -0.151, { col: 'dark' }]]) {
    const n = 8; k.raw(Array.from({ length: n }, (_, i) => { const a = (i + 0.5) / n * Math.PI * 2; return [s * x - Math.cos(a) * r, 0.262 + Math.sin(a) * r, z]; }), [[Array.from({ length: n }, (_, i) => i)]], { ink: 0, gloss: 1, ...o });
  }
  klotz(k, 0.05, 0.05, 0.05, 0.014, { at: [0, 0.192, -0.15], col: 'skin', tx: 0.7, glow: 0.3 });
}

function helm(k) {
  k.on('hat');
  // Blech aus einem Stück, vorn bleibt der Sehschlitz offen (Band 3, Seiten 1 bis 4)
  haut(k, [ring(0.018, 0.94), ring(0.034, 1.0), ring(0.056, 0.96), ring(0.236, 0.975), ring(0.286, 0.975), ring(0.332, 0.96), ring(0.354, 0.995), ring(0.376, 0.96), ring(0.398, 0.995), ring(0.414, 0.93), ring(0.402, 0.85)],
    { col: (j) => (j === -2 ? 'steelD' : 'steel'), gloss: 1, weg: (j, i) => i === 3 && j > 0 && j < 5 });
  haut(k, [0.22, 0.3].map((y) => [[0.178, y, 0.05], [0.178, y, -0.045], [-0.178, y, -0.045], [-0.178, y, 0.05], [-0.1, y, 0.15], [0.1, y, 0.15]]), { col: 'dark', gloss: 0, ink: 0 });
  // Messingkreuz: Rahmen um den Schlitz und Nasenband
  const vorn = plan(0.975).slice(1, 6);
  streifen(k, vorn, 0.21, 0.236, 0.008, { col: 'brass', gloss: 1 }); streifen(k, vorn, 0.286, 0.312, 0.008, { col: 'brass', gloss: 1 });
  const g = (y, f) => { const z = HELM.gz * f; return [[0.03, y, z - 0.004], [0, y, z - 0.015], [-0.03, y, z - 0.004], [-0.03, y, z + 0.02], [0.03, y, z + 0.02]]; };
  haut(k, [g(0.046, 0.97), g(0.236, 0.975), g(0.334, 0.965), g(0.396, 0.995)], { col: 'brass', gloss: 1 });
  // Atemlöcher
  for (const s of [-1, 1]) for (const [t, y] of [[0.42, 0.176], [0.62, 0.176], [0.82, 0.176], [0.52, 0.144], [0.72, 0.144], [0.62, 0.112]]) {
    const f = 0.962 + (y - 0.056) * 0.09, x = HELM.xf * t * f, z = (HELM.gz + (HELM.zv - HELM.gz) * t) * f, w = 0.0125, c = 0.946, n = 0.326, p = (u, v) => [s * (x + u * c + 0.005 * n), y + v, z + u * n - 0.005 * c];
    k.raw([p(w, 0), p(0, -w), p(-w, 0), p(0, w)], [[s > 0 ? [0, 1, 2, 3] : [3, 2, 1, 0]]], { col: 'dark', ink: 0, gloss: 0 });
  }
  // Etikett rundherum, hinten die Tomate
  const P = plan(0.968), um = [[-0.165, -0.092], P[5], P[6], P[7], P[8], P[0], P[1], [0.165, -0.092]];
  streifen(k, um, 0.072, 0.204, 0.006, { col: 'label', gloss: 0.4 });
  streifen(k, um, 0.178, 0.19, 0.011, { col: 'cream', gloss: 0.4, ink: 0, flach: true }); streifen(k, um, 0.086, 0.098, 0.011, { col: 'cream', gloss: 0.4, ink: 0, flach: true });
  const rund = (cy, rx, ry, z, n, col, a0 = 0) => k.raw(Array.from({ length: n }, (_, i) => { const a = (i + a0) / n * Math.PI * 2; return [Math.cos(a) * rx, cy + Math.sin(a) * ry, z]; }), [[Array.from({ length: n }, (_, i) => i)]], { col, ink: 0, gloss: 0.4 });
  const zh = HELM.zh * 0.968; rund(0.138, 0.062, 0.05, zh + 0.016, 10, 'cream'); rund(0.132, 0.036, 0.031, zh + 0.021, 8, 'label', 0.5); rund(0.16, 0.022, 0.009, zh + 0.026, 4, 'green');
}

// Federbusch: drei Glieder, jedes ein Kranz aus Federn, der den Anfang des nächsten verdeckt. Steht vorn als Schopf hoch und
// fällt eng hinter dem Helm herunter. So sieht man ihn von allen Seiten, und das meiste liegt in der Trefferkugel.
function busch(k) {
  k.on('hat');
  k.cyl(0.056, 0.04, 0.026, { at: [0, 0.414, 0.02], n: 6, col: 'brass', gloss: 1 }); k.cyl(0.026, 0.036, 0.04, { at: [0, 0.439, 0.022], n: 6, col: 'brass', gloss: 1 });
  const S = [ // Aufhängung, Richtung, Länge, Federung
    { at: [0, 0.448, 0.022], dir: [0, 0.78, 0.626], len: 0.09, stiff: 0.7, damp: 0.25, max: 12 },
    { dir: [0, -0.32, 0.947], len: 0.148, stiff: 0.5, damp: 0.25, max: 7 },
    { dir: [0, -0.96, 0.28], len: 0.16, stiff: 0.35, damp: 0.25, max: 10 },
  ], F = [[1.75, 0.055, 0.15, 0.11], [1.3, 0.038, 0.12, 0.11], [1.4, 0.055, 0.1, 0.11]]; // je Glied: Länge der Federn, Höhe, Breite des Kranzes, Breite einer Feder
  let p = 'hat', vor = null;
  S.forEach((q, i) => {
    p = k.swing(p, { ...q, at: q.at ?? vor.dir.map((v) => v * vor.len) }); vor = q; k.on(p);
    const [, y, z] = q.dir, L = q.len, e = (a, b, x) => [x, y * a + z * b, z * a - y * b]; // a entlang, b quer nach oben, x zur Seite
    const [ab, hoch, breit, w] = F[i];
    for (let j = 0; j < 6; j++) {
      const f = j / 6 * Math.PI * 2 + Math.PI / 2, c = Math.cos(f), n = Math.sin(f), kurz = j === 0 ? 1.08 : j === 3 ? 0.86 : 1;
      fahne(k, e(-0.02, n * 0.012, c * 0.012), e(L * ab * kurz, n * hoch, c * breit), w, 0.036, [-n, z * c, -y * c], j === 0 ? 'federL' : j === 3 ? 'federD' : 'feder', 0.66);
    }
  });
}

/* ------------------------------------------------------------ Körper */

function rumpf(k) {
  k.on('chest').loft([{ y: -0.06, w: 0.26, d: 0.18, c: 0.05 }, { y: 0.02, w: 0.335, d: 0.24, c: 0.06 }], { col: 'belt', ink: 0 });
  vest(k, { zip: false });
  // Halsberge: Dosenring
  k.loft([{ y: 0.42, w: 0.27, d: 0.24, c: 0.08 }, { y: 0.446, w: 0.31, d: 0.28, c: 0.09 }, { y: 0.462, w: 0.29, d: 0.26, c: 0.085 }, { y: 0.482, w: 0.306, d: 0.276, c: 0.09 }, { y: 0.496, w: 0.24, d: 0.22, c: 0.07 }], { col: 'steel', gloss: 1 });
}

function becken(k) {
  k.on('hips').loft([{ y: -0.12, w: 0.22, d: 0.17, c: 0.05 }, { y: -0.06, w: 0.32, d: 0.235, c: 0.06 }, { y: 0.05, w: 0.345, d: 0.25, c: 0.065 }], { col: 'cloth' });
  k.loft([{ y: -0.05, w: 0.35, d: 0.262, c: 0.068 }, { y: -0.03, w: 0.374, d: 0.284, c: 0.072 }, { y: -0.01, w: 0.352, d: 0.264, c: 0.068 }, { y: 0.012, w: 0.374, d: 0.284, c: 0.072 }, { y: 0.034, w: 0.352, d: 0.264, c: 0.068 }], { col: 'steel', gloss: 1 });
  k.loft([{ y: 0.03, w: 0.364, d: 0.272, c: 0.068 }, { y: 0.1, w: 0.358, d: 0.266, c: 0.068 }], { col: 'belt', gloss: 0.7 });
  klotz(k, 0.078, 0.062, 0.022, 0.012, { at: [0, 0.064, -0.139], col: 'brass', gloss: 1 });
  // Kochlöffel als Schwert
  k.group({ at: [-0.226, 0.05, 0.02], rot: [46, 0, -4], scale: 0.9 }, () => {
    k.loft([{ y: 0.17, w: 0.034, d: 0.036, c: 0.01 }, { y: -0.2, w: 0.026, d: 0.028, c: 0.008 }], { col: 'wood' });
    k.loft([{ y: -0.18, w: 0.022, d: 0.03, c: 0.008 }, { y: -0.23, w: 0.034, d: 0.092, c: 0.013 }, { y: -0.29, w: 0.034, d: 0.1, c: 0.013 }, { y: -0.335, w: 0.022, d: 0.04, c: 0.009 }], { col: 'wood' });
  });
  klotz(k, 0.05, 0.08, 0.06, 0.012, { at: [-0.198, 0.056, 0.0], col: 'belt' });
  // Dosenöffner
  k.group({ at: [0.2, 0.0, -0.01], rot: [0, 0, 4] }, () => {
    k.both((s) => klotz(k, 0.02, 0.13, 0.026, 0.006, { at: [0.004, -0.04, s * 0.02], rot: [s * -5, 0, 0], col: 'label', gloss: 0.8 }));
    k.cyl(0.032, 0.032, 0.014, { at: [0.012, 0.036, 0], rot: [0, 0, 90], n: 8, col: 'steelD', gloss: 1 });
    klotz(k, 0.018, 0.014, 0.07, 0.005, { at: [0.024, 0.036, 0], rot: [40, 0, 0], col: 'steel', gloss: 1 });
  });
}

function beine(k) {
  k.both((s, S) => {
    k.on('thigh' + S).loft([{ y: 0.03, w: 0.13, d: 0.15, c: 0.04 }, { y: -0.335, w: 0.132, d: 0.144, c: 0.038 }, { y: -0.392, w: 0.085, d: 0.095, c: 0.03 }], { col: 'cloth' });
    dose(k, -0.036, -0.286, 0.098, 3);
    k.on('shin' + S).loft([{ y: 0.052, w: 0.085, d: 0.095, c: 0.03 }, { y: 0.005, w: 0.13, d: 0.142, c: 0.038 }, { y: -0.1, w: 0.12, d: 0.13, c: 0.038 }], { col: 'cloth' });
    dose(k, -0.05, -0.236, 0.082, 0, { etikett: true });
    // Kronkorken als Kniekachel
    const V = [[0, 0, -0.02]], n = 16, P = [];
    for (const [r0, r1, z] of [[0.047, 0.047, -0.014], [0.06, 0.05, 0.012]]) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, r = i % 2 ? r1 : r0; V.push([-Math.cos(a) * r, Math.sin(a) * r, z]); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (i % 2 === 0) P.push([[0, 1 + i, 1 + j, 1 + (j + 1) % n], 'label']); P.push([[1 + j, 1 + i, 1 + n + i, 1 + n + j], 'brass'], [[1 + 2 * n, 1 + n + j, 1 + n + i], 'brass', { ink: 0 }]); }
    k.raw([...V, [0, 0, 0.012]], P, { at: [0, 0.002, -0.08], gloss: 1 });
    schuh(k, S);
  });
}

// Sardinendose als Schuh, der aufgerollte Deckel ist die Schuhspitze
function schuh(k, S) {
  k.on('foot' + S).loft([{ y: -0.05, w: 0.118, d: 0.15, c: 0.034 }, { y: 0.03, w: 0.118, d: 0.128, c: 0.036 }, { y: 0.095, w: 0.106, d: 0.116, c: 0.034 }], { col: 'cloth' });
  k.loft([
    { y: -0.1, w: 0.146, d: 0.288, c: 0.052, z: -0.05, col: 'label' }, { y: -0.05, w: 0.148, d: 0.29, c: 0.054, z: -0.05 }, { y: -0.038, w: 0.162, d: 0.304, c: 0.057, z: -0.05 }, { y: -0.026, w: 0.144, d: 0.286, c: 0.052, z: -0.05 },
  ], { col: 'steel', top: 'brass', gloss: 1 });
  k.cyl(0.028, 0.028, 0.122, { at: [0, -0.008, -0.166], rot: [0, 0, 90], n: 7, col: 'steel', gloss: 1 });
}

function arme(k) {
  k.both((s, S) => {
    k.on('arm' + S).loft([{ y: -0.12, w: 0.096, d: 0.104, c: 0.03 }, { y: -0.23, w: 0.096, d: 0.104, c: 0.03 }, { y: -0.268, w: 0.062, d: 0.066, c: 0.022 }], { col: 'cloth' });
    if (s > 0) dose(k, 0.062, -0.16, 0.088, 3, { tief: 0.01, top: 'steelD' });
    else schulter(k);
    k.on('fore' + S).loft([{ y: 0.036, w: 0.062, d: 0.066, c: 0.022 }, { y: 0.004, w: 0.096, d: 0.102, c: 0.032 }, { y: -0.06, w: 0.09, d: 0.095, c: 0.03 }], { col: 'cloth' });
    dose(k, -0.02, -0.168, 0.066, 3);
    // Topfhandschuh
    k.on('hand' + S).loft([{ y: 0.06, w: 0.12, d: 0.124, c: 0.034 }, { y: 0.026, w: 0.126, d: 0.13, c: 0.036 }], { col: 'cream', gloss: 0.2 });
    k.loft([{ y: -0.114, w: 0.07, d: 0.082, c: 0.02 }, { y: -0.094, w: 0.106, d: 0.118, c: 0.03 }, { y: 0.0, w: 0.112, d: 0.12, c: 0.032 }, { y: 0.03, w: 0.106, d: 0.11, c: 0.03 }], { col: 'mitt', gloss: 0.2 });
    klotz(k, 0.046, 0.074, 0.046, 0.014, { at: [-s * 0.058, -0.046, 0.026], rot: [18, 0, s * 12], col: 'mitt', tx: 0.86, gloss: 0.2 });
  });
}

// Linke Schulter: offene Dose, der aufgerissene Deckel hängt noch dran und steht hoch, außen der Aufreißring
function schulter(k) {
  dose(k, 0.066, -0.15, 0.1, 3, { tief: 0.045, top: 'brass' });
  const n = 8, kreis = (r, h0) => Array.from({ length: n }, (_, i) => { const a = (i + 0.5) / n * Math.PI * 2; return [Math.cos(a) * r, h0 + Math.sin(a) * r]; }); // Breite, Abstand vom Rand
  const biegen = (w, h, t) => { const a = h < 0.08 ? 0.35 : 0.95; return [-0.08 - Math.min(h, 0.08) * 0.06 + Math.max(0, h - 0.08) * 0.3 + w * w * 1.9 - t * Math.cos(a), 0.062 + Math.min(h, 0.08) * 0.99 + Math.max(0, h - 0.08) * 0.94 - t * 0.1, w]; };
  const q = kreis(0.088, 0.078), V = [...q.map(([w, h]) => biegen(w, h, 0)), ...q.map(([w, h]) => biegen(w, h, 0.01))], P = [];
  for (const f of [[0, 1, 2, 3], [7, 0, 3, 4], [6, 7, 4, 5]]) P.push([[...f].reverse(), 'brass'], [f.map((v) => v + n), 'steel']);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; P.push([[i, j, n + j, n + i]]); }
  k.raw(V, P, { col: 'steel', gloss: 1 });
  const A = V[2 * n - 1], B = V[n], h0 = q[7][1], dh = q[0][1] - h0, dx = (B[0] - A[0]) / dh, dy = (B[1] - A[1]) / dh; // mittlere Außenfläche
  for (const [r, off, col] of [[0.025, 0.0035, 'brass'], [0.012, 0.0075, 'steelD']]) k.raw(kreis(r, 0.079).map(([w, h]) => [A[0] + dx * (h - h0) - dy * off, A[1] + dy * (h - h0) + dx * off, w]), [[[0, 1, 2, 3, 4, 5, 6, 7]]], { col, gloss: 1, ink: 0 });
}

function schluessel(k) {
  k.on('back');
  k.cyl(0.05, 0.044, 0.022, { at: [0, 0.27, 0.172], rot: [90, 0, 0], n: 8, col: 'brass', gloss: 1 });
  k.group({ at: [0, 0.27, 0.176], rot: [48, 16, 0] }, () => {
    k.cyl(0.017, 0.017, 0.09, { at: [0, 0.04, 0], n: 6, col: 'brass', gloss: 1 });
    k.group({ rot: [0, 24, 0] }, () => k.plate([[-0.016, 0.066], [0.016, 0.066], [0.05, 0.05], [0.088, 0.066], [0.1, 0.105], [0.078, 0.142], [0.04, 0.146], [0.012, 0.118], [-0.012, 0.118], [-0.04, 0.146], [-0.078, 0.142], [-0.1, 0.105], [-0.088, 0.066], [-0.05, 0.05]], 0.022, { col: 'brass', gloss: 1 }));
  });
}

export default {
  id: 'knight', name: 'Dosenritter', text: 'Ritter ohne Furcht und Tadel, aber mit 25 Cent Pfand.', color: 0xb9cbd9, pal, // helles Blech: das dunklere steel sähe in Listen aus wie der Hai
  arm: { sleeve: pal.steel, glove: pal.mitt, accent: pal.brass },
  build(k) { rumpf(k); becken(k); beine(k); arme(k); kopf(k); helm(k); busch(k); schluessel(k); },
};
