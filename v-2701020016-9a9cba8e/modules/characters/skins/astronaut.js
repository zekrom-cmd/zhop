// Hopstronaut: runder Helm mit Goldvisier, gepolsterter Anzug, Rucksack mit zwei Düsen und roter Lampe.
import { fist } from './worker.js';

export const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec,
  suit: 0x989693, fold: 0x6f7073, ring: 0xbe5006, shell: 0xf0e9dc, frame: 0x4a535e,
  boot: 0x59636f, sole: 0xbe5006, glove: 0x59636f, metal: 0x39414a, dark: 0x20262c,
  sky: 0xc09c14, gold: 0xb47a04, deep: 0x984f02, streak: 0xf2e2b4,
  lamp: 0xd80f12, flame: 0xf28a00, tip: 0xe04a00, hot: 0xf7c62a, cyan: 0x3fe6f2, skin: 0xf2b88f, cap: 0x4a535e,
};

// Orange mit etwas Eigenlicht: kräftig im Schatten, in der Sonne nicht rosa
const ring = { col: 'ring', glow: 0.22 };

/* ------------------------------------------------------------ Helm */
const C = [0, 0.25, 0], R = [0.235, 0.23, 0.238], RAD = Math.PI / 180;
// Punkt auf dem Helm: f = Grad nach rechts, t = Grad nach oben, off = Abstand von der Schale
const onShell = (f, t, off = 0) => {
  const a = f * RAD, b = t * RAD;
  return [C[0] + (R[0] + off) * Math.cos(b) * Math.sin(a), C[1] + (R[1] + off) * Math.sin(b), C[2] - (R[2] + off) * Math.cos(b) * Math.cos(a)];
};
// Vieleck an der Geraden a*x + b*y = c teilen: [davor, dahinter]
const cut = (P, a, b, c) => {
  const lo = [], hi = [];
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length], u = a * p[0] + b * p[1] - c, v = a * q[0] + b * q[1] - c;
    (u < 0 ? lo : hi).push(p);
    if ((u < 0) !== (v < 0)) { const t = u / (u - v), m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; lo.push(m); hi.push(m); }
  });
  return [lo, hi];
};

// Visier als gewölbtes Netz, die Ecken sind abgerundet. Lichtstreifen laufen schräg darüber, jede Facette bleibt eben.
function visor(k) {
  const X = [-74, -60, -38, -13, 13, 38, 60, 74], Y = [-34, -21, 4, 29, 42], tone = ['deep', 'deep', 'gold', 'sky'];
  const V = [], polys = [];
  for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) {
    const q = [onShell(X[i], Y[j], 0.014), onShell(X[i + 1], Y[j], 0.014), onShell(X[i + 1], Y[j + 1], 0.014), onShell(X[i], Y[j + 1], 0.014)];
    // Ecke des Netzes weglassen, wenn sie außerhalb der Rundung liegt
    const inside = ([f, t]) => (Math.abs(f) < 40 ? true : Math.abs(f) < 61 ? t > -30 && t < 35 : t === 4);
    let rest = [[X[i], Y[j]], [X[i + 1], Y[j]], [X[i + 1], Y[j + 1]], [X[i], Y[j + 1]]].filter(inside);
    if (rest.length < 3) continue;
    for (const c of [-42, -16, -5, 4, 999]) {
      const [a, b] = c === 999 ? [rest, []] : cut(rest, 1, -0.75, c);
      if (a.length > 2) {
        const n = V.length, u = (p) => (p[0] - X[i]) / (X[i + 1] - X[i]), v = (p) => (p[1] - Y[j]) / (Y[j + 1] - Y[j]);
        for (const p of a) V.push([0, 1, 2].map((d) => (q[0][d] * (1 - u(p)) + q[1][d] * u(p)) * (1 - v(p)) + (q[3][d] * (1 - u(p)) + q[2][d] * u(p)) * v(p)));
        const hell = c === -16 || c === 4;
        polys.push([a.map((_, m) => n + a.length - 1 - m), hell ? 'streak' : tone[j], { glow: hell ? 0.25 : 0.65 }]);
      }
      rest = b; if (rest.length < 3) break;
    }
  }
  k.raw(V, polys, { gloss: 1, ink: 0 });
  // Rahmen
  const half = [[13, -34], [38, -34], [60, -21], [74, 4], [60, 29], [38, 42], [13, 42]], edge = [...half, ...half.map(([f, t]) => [-f, t]).reverse()], n = edge.length;
  const W = [], F = [];
  for (const [s, off] of [[0.97, 0.0], [0.97, 0.026], [1.12, 0.026], [1.15, -0.012]]) for (const [f, t] of edge) W.push(onShell(f * s, 4 + (t - 4) * s, off));
  for (let r = 0; r < 3; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push([[r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i]]); }
  k.raw(W, F, { col: 'frame', gloss: 0.8 });
}

function helm(k) {
  k.on('hat').ball(...R, { at: C, n: 12, m: 6, col: 'shell', gloss: 1 });
  visor(k);
  // Halsring, Ohrkappen, Streifen über den Scheitel
  k.cyl(0.165, 0.17, 0.052, { at: [0, 0.046, 0], n: 12, ...ring, bottom: 'metal', gloss: 0.8 });
  k.both((s) => {
    k.loft([{ y: 0, r: 0.066 }, { y: 0.04, r: 0.07 }, { y: 0.054, r: 0.054 }], { at: [s * 0.2, 0.25, 0.02], rot: [0, 0, -s * 90], n: 8, turn: 0, open: 'bottom', ...ring, gloss: 0.8 });
    k.cyl(0.03, 0.026, 0.016, { at: [s * 0.258, 0.25, 0.02], rot: [0, 0, -s * 90], n: 6, col: 'metal', ink: 0 });
  });
  // Streifen über den Scheitel, folgt den Ringen der Schale
  const V = [], P = [], T = [46, 52.6, 78.9, 101.1, 127.4, 153.7, 180, 197], w = 0.036, u = Math.cos(15 * RAD);
  for (const t of T) for (const [x, off] of [[-w, -0.004], [-w, 0.008], [w, 0.008], [w, -0.004]]) { const p = onShell(0, t, off); V.push([x, p[1], p[2] * u]); }
  for (let i = 0; i + 1 < T.length; i++) for (let j = 0; j < 4; j++) { const q = (j + 1) % 4; P.push([[i * 4 + j, i * 4 + 4 + j, i * 4 + 4 + q, i * 4 + q]]); }
  P.push([[0, 1, 2, 3]], [[T.length * 4 - 1, T.length * 4 - 2, T.length * 4 - 3, T.length * 4 - 4]]);
  k.raw(V, P, { ...ring, gloss: 1 });
}

/* ------------------------------------------------------------ Anzug */
function rumpf(k) {
  // Neon vorn und hinten, unter den Armen ist der Anzug zu sehen
  const geschirr = (w) => (w === 0 || w === 180 ? 'suit' : 'vest');
  k.on('chest').loft([
    { y: -0.05, w: 0.26, d: 0.19, c: 0.06, col: 'fold' }, { y: -0.005, w: 0.33, d: 0.25, c: 0.09, col: 'fold' }, { y: 0.026, w: 0.33, d: 0.25, c: 0.09 },
    { y: 0.03, w: 0.40, d: 0.30, c: 0.085 }, { y: 0.15, w: 0.42, d: 0.31, c: 0.088 }, { y: 0.30, w: 0.47, d: 0.32, c: 0.1, col: geschirr },
    { y: 0.395, w: 0.43, d: 0.30, c: 0.1, col: geschirr }, { y: 0.452, w: 0.30, d: 0.25, c: 0.08, col: 'metal' }, { y: 0.475, w: 0.28, d: 0.235, c: 0.08, col: 'metal' },
  ], { col: 'vest', gloss: 0.35 });
  // Reflektorstreifen
  k.loft([{ y: 0.13, w: 0.424, d: 0.316, c: 0.09 }, { y: 0.182, w: 0.438, d: 0.322, c: 0.094 }], { col: 'strip', gloss: 1, glow: 0.12 });
  k.both((s) => {
    const V = [], S = [[0.184, 0.312], [0.30, 0.32], [0.395, 0.30]], a = s > 0 ? 0.122 : 0.075, b = s > 0 ? 0.075 : 0.122;
    for (const [y, d] of S) V.push([s * a, y, -d / 2 - 0.005], [s * b, y, -d / 2 - 0.005]);
    k.raw(V, [[[0, 1, 3, 2]], [[2, 3, 5, 4]]], { col: 'strip', gloss: 1, glow: 0.12, ink: 0 });
  });
  // Bedienfeld
  k.box(0.165, 0.08, 0.045, { at: [0, 0.076, -0.165], b: 0.013, col: 'frame', gloss: 0.8 });
  k.box(0.066, 0.046, 0.012, { at: [-0.036, 0.077, -0.19], b: 0, col: 'cyan', glow: 0.8, ink: 0 });
  [['lamp', 0.022, 0.09], ['gold', 0.053, 0.09], ['strip', 0.022, 0.063], ['cyan', 0.053, 0.063]].forEach(([c, x, y]) => k.box(0.021, 0.018, 0.02, { at: [x, y, -0.19], b: 0, col: c, glow: 0.5, ink: 0 }));

  k.on('hips').loft([
    { y: -0.11, w: 0.17, d: 0.12, c: 0.04 }, { y: -0.04, w: 0.31, d: 0.215, c: 0.06 }, { y: 0.045, w: 0.36, d: 0.272, c: 0.08, ...ring },
    { y: 0.054, w: 0.39, d: 0.30, c: 0.085, ...ring }, { y: 0.1, w: 0.39, d: 0.30, c: 0.085, ...ring }, { y: 0.102, w: 0.33, d: 0.24, c: 0.07 },
  ], { col: 'suit', gloss: 0.3 });
}

function glieder(k) {
  const o = { n: 8, col: 'suit', gloss: 0.3 }, cap = { col: 'shell', gloss: 0.8 };
  k.both((s, S) => {
    k.on('arm' + S).loft([
      { y: 0.07, r: 0.045, ...cap }, { y: 0.032, r: 0.082, ...cap }, { y: -0.035, r: 0.087, ...cap }, { y: -0.075, r: 0.072, col: 'fold' }, { y: -0.105, r: 0.08 }, { y: -0.166, r: 0.074, ...ring },
      { y: -0.171, r: 0.085, ...ring }, { y: -0.21, r: 0.085, ...ring }, { y: -0.214, r: 0.06 }, { y: -0.268, r: 0.045 },
    ], o);
    k.on('fore' + S).loft([
      { y: 0.045, r: 0.045 }, { y: 0.012, r: 0.07 }, { y: -0.045, r: 0.08 }, { y: -0.12, r: 0.07, ...ring }, { y: -0.125, r: 0.082, ...ring }, { y: -0.162, r: 0.082, ...ring }, { y: -0.167, r: 0.055 },
    ], o);
    fist(k, S, 'glove', s);
    k.on('thigh' + S).loft([
      { y: 0.06, r: 0.065 }, { y: 0.012, r: 0.098 }, { y: -0.09, r: 0.105 }, { y: -0.162, r: 0.086 }, { y: -0.2, r: 0.096 }, { y: -0.284, r: 0.085, ...ring },
      { y: -0.289, r: 0.098, ...ring }, { y: -0.333, r: 0.096, ...ring }, { y: -0.338, r: 0.072, ...cap }, { y: -0.405, r: 0.052, ...cap },
    ], o);
    k.on('shin' + S).loft([
      { y: 0.055, r: 0.05 }, { y: 0.015, r: 0.082 }, { y: -0.05, r: 0.095 }, { y: -0.128, r: 0.081 }, { y: -0.165, r: 0.092 }, { y: -0.235, r: 0.078 },
    ], o);
    k.box(0.13, 0.125, 0.05, { at: [0, -0.012, -0.078], b: 0.022, tx: 0.84, col: 'shell', gloss: 0.8 }); // Knieschale
    stiefel(k, S);
  });
}

// Mondstiefel
function stiefel(k, S) {
  k.on('foot' + S).loft([
    { y: -0.05, w: 0.15, d: 0.17, c: 0.045 }, { y: 0.05, w: 0.158, d: 0.172, c: 0.05, ...ring }, { y: 0.055, w: 0.19, d: 0.204, c: 0.058, ...ring }, { y: 0.1, w: 0.194, d: 0.208, c: 0.06, ...ring }, { y: 0.105, w: 0.14, d: 0.15, c: 0.045 },
  ], { col: 'boot', gloss: 0.3 });
  k.loft([
    { y: -0.06, w: 0.172, d: 0.315, c: 0.06, z: -0.055 }, { y: -0.005, w: 0.17, d: 0.305, c: 0.062, z: -0.057, sz: 0.04 }, { y: 0.04, w: 0.128, d: 0.2, c: 0.05, z: -0.04, sz: 0.28 },
  ], { col: 'boot', gloss: 0.3 });
  k.loft([{ y: -0.1, w: 0.176, d: 0.322, c: 0.062, z: -0.055 }, { y: -0.052, w: 0.188, d: 0.334, c: 0.066, z: -0.055 }], { col: 'sole', glow: 0.22, gloss: 0.3 });
}

/* ------------------------------------------------------------ Rucksack */
function rucksack(k) {
  k.on('back').loft([
    { y: 0.05, w: 0.26, d: 0.11, c: 0.03, col: 'frame' }, { y: 0.07, w: 0.33, d: 0.165, c: 0.045, col: 'frame' }, { y: 0.085, w: 0.34, d: 0.17, c: 0.045 },
    { y: 0.4, w: 0.34, d: 0.17, c: 0.045, col: 'shell' }, { y: 0.44, w: 0.325, d: 0.155, c: 0.045, col: 'shell' }, { y: 0.466, w: 0.26, d: 0.1, c: 0.03 },
  ], { at: [0, 0, 0.215], col: 'vest', gloss: 0.5 });
  k.loft([{ y: 0.125, w: 0.35, d: 0.18, c: 0.047 }, { y: 0.172, w: 0.35, d: 0.18, c: 0.047 }], { at: [0, 0, 0.215], col: 'strip', gloss: 1, glow: 0.12 });
  k.both((s) => {
    k.box(0.032, 0.224, 0.01, { at: [s * 0.107, 0.285, 0.302], b: 0, col: 'strip', gloss: 1, glow: 0.12, ink: 0 });
    // Düsen mit Flämmchen, die beim Hüpfen nachziehen
    k.cyl(0.06, 0.034, 0.075, { at: [s * 0.092, 0.03, 0.235], rot: [-14, 0, 0], n: 8, col: 'metal', gloss: 1 });
  });
  k.both((s) => {
    k.on(k.swing('back', { at: [s * 0.092, 0.0, 0.243], dir: [0, -1, 0.25], len: 0.14, stiff: 0.4, damp: 0.3, grav: 0, max: 40 }));
    k.loft([{ y: 0.01, r: 0.034 }, { y: -0.03, r: 0.045 }, { y: -0.075, r: 0.03 }, { y: -0.135, r: 0.002 }], { rot: [-14, 0, 0], n: 6, col: (w, b) => ['tip', 'flame', 'hot'][Math.max(0, b)], glow: 0.35, ink: 0 });
  });
  // Hase als Abzeichen
  const H = [[0.026, 0.186], [0.052, 0.206], [0.056, 0.236], [0.034, 0.26], [0.044, 0.3], [0.044, 0.338], [0.03, 0.352], [0.014, 0.334], [0.008, 0.266]], n = H.length;
  k.on('back').raw([...H, ...H.map(([x, y]) => [-x, y])].map(([x, y]) => [x, y, 0.3045]), [
    [[0, 1, 2, 3, 8, n + 8, n + 3, n + 2, n + 1, n]], [[3, 4, 5, 6, 7, 8]], [[n + 8, n + 7, n + 6, n + 5, n + 4, n + 3]],
  ], { col: 'metal', ink: 0 });
  // Warnlampe
  k.cyl(0.036, 0.032, 0.025, { at: [-0.1, 0.468, 0.215], n: 8, col: 'metal' });
  k.ball(0.03, 0.036, 0.03, { at: [-0.1, 0.497, 0.215], n: 6, m: 3, col: 'lamp', glow: 0.55 });
}

export default {
  id: 'astronaut', name: 'Hopstronaut', text: 'Ein kleiner Hop für ihn, ein großer für den Hafen.', color: 0xff6a13, pal,
  arm: { sleeve: pal.suit, glove: pal.glove, accent: 0xe8640c },
  build(k) {
    rumpf(k); glieder(k); rucksack(k); helm(k);
    // Unter dem Helm steckt wirklich jemand (sieht man, wenn er wegfliegt)
    k.on('head').group({ rot: [0, 13, 0] }, () => {
      k.ball(0.155, 0.18, 0.155, { at: [0, 0.23, 0], n: 8, m: 4, col: (w, b) => (b === 3 || b < 1 || w < 40 || w > 140 ? 'cap' : 'skin') });
      k.both((s) => k.box(0.035, 0.055, 0.02, { at: [s * 0.045, 0.235, -0.142], b: 0, col: 'dark', gloss: 1, ink: 0 }));
    });
  },
};
