// Knochen-Jochen: fröhliches Skelett in Warnweste. War früher Sicherheitsbeauftragter, der Schraubenschlüssel
// steckt noch im Helm. Beim Tod fällt er auseinander, deshalb ist jedes Teil ein vollständiger Spielzeugknochen.
import { foot, helmet } from './worker.js';

const pal = {
  bone: 0xffe9b9, tooth: 0xfffdf2, gold: 0xf5a81e, hole: 0x2b2036, glut: 0x86fbff, glutD: 0x1fa0b4,
  suit: 0x434c5c, suitD: 0x2e3542, vest: 0xd9f20b, strip: 0xeef2ec, helm: 0x23a455, sole: 0x2a2420, steel: 0xc9d3dc,
};

/* ------------------------------------------------------------ Formen */

// Netz aus benannten Ecken. P = [[namen], farbe, { rein: Punkt }]: Flächen drehen sich selbst nach außen (weg von mitte)
// oder mit rein zu einem Punkt hin (Augenhöhlen). Alles mit x > 0 bauen, die linke Hälfte wird gespiegelt.
function halb(k, V, P, mitte, o = {}) {
  const names = Object.keys(V), n = names.length, id = Object.fromEntries(names.map((q, i) => [q, i]));
  const verts = [...names.map((q) => V[q]), ...names.map((q) => [-V[q][0], V[q][1], V[q][2]])], polys = [];
  for (const [f, col, ex = {}] of P) {
    let N = [0, 0, 0], c = [0, 0, 0];
    f.forEach((q, i) => { const a = V[q], b = V[f[(i + 1) % f.length]]; N[0] += (a[1] - b[1]) * (a[2] + b[2]); N[1] += (a[2] - b[2]) * (a[0] + b[0]); N[2] += (a[0] - b[0]) * (a[1] + b[1]); for (let j = 0; j < 3; j++) c[j] += a[j] / f.length; });
    const m = ex.rein ?? mitte, d = N.reduce((s, v, j) => s + v * (c[j] - m[j]), 0) * (ex.rein ? -1 : 1), r = (d > 0 ? f : [...f].reverse()).map((q) => id[q]);
    polys.push([r, col, ex], [[...r].reverse().map((q) => q + n), col, ex]);
  }
  k.raw(verts, polys, o);
}

// Haut über beliebige Querschnitte: S = Ringe mit gleich vielen Punkten [x,y,z], rechts beginnend, dann vorn, links, hinten
function haut(k, S, o = {}) {
  if (S[0][0][1] > S.at(-1)[0][1]) S = [...S].reverse();
  const m = S[0].length, P = [], c = (j, i) => (typeof o.col === 'function' ? o.col(j, i) : o.col);
  for (let i = 0; i + 1 < S.length; i++) for (let j = 0; j < m; j++) { const q = (j + 1) % m, a = i * m, b = a + m; P.push([[a + j, a + q, b + q, b + j], c(j, i)]); }
  P.push([Array.from({ length: m }, (_, j) => m - 1 - j), c(-1, 0)], [Array.from({ length: m }, (_, j) => (S.length - 1) * m + j), c(-2, S.length - 2)]);
  return k.raw(S.flat(), P, o);
}
const klotz = (k, w, h, d, c, o = {}) => k.loft([{ y: -h / 2, w, d, c }, { y: h / 2, w: w * (o.tx ?? 1), d: d * (o.tz ?? 1), c }], o);
// Leiste aus zwei Rechtecken: hinten (x0,y0)-(x1,y1) bei z, vorn um b kleiner bei z - t. Vier Schrägen, keine Rückseite.
function leiste(k, E, z, t, b, o) { // E = vier Ecken [x,y] gegen den Uhrzeigersinn von vorn gelesen, x zeigt nach rechts der Figur
  const cx = E.reduce((s, p) => s + p[0], 0) / 4, cy = E.reduce((s, p) => s + p[1], 0) / 4, inn = E.map(([x, y]) => [x + Math.sign(cx - x) * b, y + Math.sign(cy - y) * b]);
  const Z = typeof z === 'function' ? z : () => z;
  k.raw([...E.map(([x, y]) => [x, y, Z(x)]), ...inn.map(([x, y]) => [x, y, Z(x) - t])], [[[4, 5, 6, 7]], [[0, 1, 5, 4]], [[1, 2, 6, 5]], [[2, 3, 7, 6]], [[3, 0, 4, 7]]], o);
}

// Gelenkflächen stecken in der Grundstellung im Nachbarteil und bekämen beim Beugen dunkle Flecken: etwas aufhellen
const G = 0.2;
// Spielzeugknochen entlang -y: dicke Enden, schlanker Schaft. o0/o1 = Knopf oben/unten [Mitte y, Breite, Tiefe], w/d = Schaft
function knochen(k, [ya, wa, da], [yb, wb, db], w, d, o = {}) {
  k.loft([
    { y: ya + 0.036, w: wa * 0.62, d: da * 0.62, c: 0.026, glow: G }, { y: ya + 0.012, w: wa, d: da, c: 0.036, glow: G }, { y: ya - 0.026, w: wa * 0.96, d: da * 0.96, c: 0.036 },
    { y: ya - 0.056, w, d, c: 0.028 }, { y: yb + 0.056, w, d, c: 0.028 },
    { y: yb + 0.026, w: wb * 0.96, d: db * 0.96, c: 0.036 }, { y: yb - 0.012, w: wb, d: db, c: 0.036 }, { y: yb - 0.036, w: wb * 0.62, d: db * 0.62, c: 0.026 },
  ], { col: 'bone', gloss: 0.6, ...o });
}

/* ------------------------------------------------------------ Schädel */

function schaedel(k) {
  k.on('head');
  const V = {
    T1: [0, 0.385, -0.125], T2: [0, 0.32, -0.186], T3: [0, 0.264, -0.197], T4: [0, 0.216, -0.18], N0: [0, 0.188, -0.189], N3: [0, 0.154, -0.186], M0: [0, 0.114, -0.19],
    N1: [0.021, 0.166, -0.184], N2: [0.026, 0.147, -0.184],
    a: [0.034, 0.254, -0.192], b: [0.082, 0.276, -0.188], c: [0.13, 0.262, -0.168], d: [0.146, 0.218, -0.148], e: [0.122, 0.176, -0.157], f: [0.066, 0.17, -0.178], g: [0.029, 0.204, -0.184],
    F0: [0.066, 0.385, -0.115], F1: [0.076, 0.324, -0.18], F2: [0.138, 0.318, -0.152], F3: [0.182, 0.304, -0.09], Fo: [0.118, 0.385, -0.065],
    Q1: [0.178, 0.24, -0.096], Q2: [0.18, 0.186, -0.106], C1: [0.152, 0.15, -0.126], C2: [0.108, 0.142, -0.166], C3: [0.062, 0.146, -0.181],
    M1: [0.05, 0.114, -0.183], M2: [0.092, 0.122, -0.158], M3: [0.112, 0.13, -0.1],
    G0: [0.12, 0.385, 0.02], G1: [0.19, 0.3, 0.015], G2: [0.19, 0.235, 0.015], G3: [0.168, 0.176, 0.02], G4: [0.12, 0.13, 0.02],
    H0: [0.07, 0.375, 0.08], H1: [0.13, 0.298, 0.136], H2: [0.134, 0.22, 0.148], H3: [0.11, 0.16, 0.13], H4: [0.075, 0.115, 0.09],
    B0: [0, 0.375, 0.1], B1: [0, 0.298, 0.178], B2: [0, 0.22, 0.192], B3: [0, 0.155, 0.165], B4: [0, 0.11, 0.11], U: [0, 0.41, 0.0],
  };
  const loop = ['a', 'b', 'c', 'd', 'e', 'f', 'g'], mid = [0.084, 0.222];
  for (const q of loop) V['i' + q] = [mid[0] + (V[q][0] - mid[0]) * 0.74, mid[1] + (V[q][1] - mid[1]) * 0.74, -0.118]; // Boden der Augenhöhle
  V.nz = [0, 0.163, -0.14];
  const P = [
    ['T2', 'F1', 'b', 'a', 'T3'], ['F1', 'F2', 'c', 'b'], ['F2', 'F3', 'Q1', 'd', 'c'], ['Q1', 'Q2', 'e', 'd'], ['Q2', 'C1', 'e'], ['e', 'C1', 'C2', 'f'], ['f', 'C2', 'C3'],
    ['T3', 'a', 'g', 'T4'], ['T4', 'g', 'N0'], ['g', 'f', 'N1', 'N0'], ['f', 'C3', 'N2', 'N1'], ['N3', 'N2', 'C3', 'M1', 'M0'], ['C3', 'C2', 'M2', 'M1'], ['C2', 'C1', 'M3', 'M2'],
    ['T1', 'F0', 'F1', 'T2'], ['F0', 'Fo', 'F2', 'F1'], ['Fo', 'F3', 'F2'], ['Fo', 'G0', 'G1', 'F3'], ['F3', 'G1', 'G2', 'Q1'], ['Q1', 'G2', 'G3', 'Q2'], ['Q2', 'G3', 'G4', 'C1'], ['C1', 'G4', 'M3'],
    ['G0', 'H0', 'H1', 'G1'], ['G1', 'H1', 'H2', 'G2'], ['G2', 'H2', 'H3', 'G3'], ['G3', 'H3', 'H4', 'G4'], ['H0', 'B0', 'B1', 'H1'], ['H1', 'B1', 'B2', 'H2'], ['H2', 'B2', 'B3', 'H3'], ['H3', 'B3', 'B4', 'H4'],
    ['U', 'F0', 'T1'], ['U', 'Fo', 'F0'], ['U', 'G0', 'Fo'], ['U', 'H0', 'G0'], ['U', 'B0', 'H0'],
  ].map((f) => [f, 'bone']);
  const tief = [mid[0], mid[1], -0.15];
  loop.forEach((q, i) => { const r = loop[(i + 1) % 7]; P.push([[q, r, 'i' + r, 'i' + q], 'hole', { rein: tief, gloss: 0.1 }]); });
  P.push([loop.map((q) => 'i' + q), 'hole', { rein: [mid[0], mid[1], -0.3], gloss: 0.1 }]);
  for (const [a, b] of [['N0', 'N1'], ['N1', 'N2'], ['N2', 'N3']]) P.push([[a, b, 'nz'], 'hole', { rein: [0, 0.163, -0.2], gloss: 0.1 }]);
  P.push([['M0', 'M1', 'M2', 'M3', 'G4', 'H4', 'B4'], 'hole', { gloss: 0.1 }]);
  halb(k, V, P, [0, 0.25, 0], { gloss: 0.6 });
  // Pupillen glimmen in der Tiefe
  k.both((s) => {
    const p = (r, z, col, glow) => k.raw(Array.from({ length: 8 }, (_, i) => { const a = i / 8 * Math.PI * 2 + 0.39; return [s * 0.078 - Math.cos(a) * r, 0.22 + Math.sin(a) * r, z]; }), [[[0, 1, 2, 3, 4, 5, 6, 7]]], { col, glow, ink: 0 });
    p(0.03, -0.123, 'glutD', 0.25); p(0.018, -0.13, 'glut', 1);
  });
  // Zähne auf einem Bogen, Mundwinkel oben: breites Grinsen
  const bogen = (x) => -0.196 + 3.4 * x * x, hoch = (x) => 1.6 * x * x;
  const zahn = (x0, x1, y0, y1, z, col = 'tooth') => {
    const A = [[x0, y0 + hoch(x0)], [x1, y0 + hoch(x1)], [x1, y1 + hoch(x1)], [x0, y1 + hoch(x0)]], F = A.map(([x, y]) => [x, y, bogen(x) + z]), H = A.map(([x, y]) => [x * 0.94, y, bogen(x) + z + 0.03]);
    k.raw([...F, ...H], [[[3, 2, 1, 0]], [[0, 1, 5, 4]], [[1, 2, 6, 5]], [[2, 3, 7, 6]], [[3, 0, 4, 7]]], { col, gloss: 0.9 });
  };
  const X = [0.0015, 0.0345, 0.0375, 0.0665, 0.0695, 0.0945];
  for (let i = 0; i < 3; i++) {
    const a = X[i * 2], b = X[i * 2 + 1];
    zahn(a, b, 0.086, 0.118, 0); zahn(-b, -a, 0.086, 0.118, 0);
    zahn(a * 0.95, b * 0.95, 0.05, 0.077, 0.006, i === 1 ? 'gold' : 'tooth'); zahn(-b * 0.95, -a * 0.95, 0.05, 0.077, 0.006);
  }
  // Mundhöhle und Unterkiefer
  k.loft([{ y: 0.05, w: 0.16, d: 0.13, c: 0.04, z: -0.1 }, { y: 0.128, w: 0.17, d: 0.13, c: 0.04, z: -0.095 }], { col: 'hole', ink: 0, gloss: 0.1 });
  const K = {
    C0: [0, 0.012, -0.156], C1: [0.042, 0.013, -0.152], C2: [0.074, 0.022, -0.09], P0: [0, 0.036, -0.189], P1: [0.06, 0.038, -0.181], P2: [0.108, 0.05, -0.096], T0: [0, 0.058, -0.189], T1: [0.064, 0.064, -0.182], T2: [0.112, 0.078, -0.096],
    A1: [0.116, 0.056, -0.012], A2: [0.122, 0.08, 0.016], R1: [0.14, 0.178, 0.004], R2: [0.14, 0.178, -0.05], K: [0.122, 0.092, -0.056], D1: [0.07, 0.03, -0.02], D2: [0.086, 0.08, 0.012], S1: [0.112, 0.178, 0.004], S2: [0.112, 0.178, -0.05], L: [0.09, 0.092, -0.056], E0: [0, 0.06, -0.09],
  };
  halb(k, K, [
    ['C0', 'C1', 'P1', 'P0'], ['P0', 'P1', 'T1', 'T0'], ['C1', 'C2', 'P2', 'P1'], ['P1', 'P2', 'T2', 'T1'], ['C2', 'A1', 'P2'], ['P2', 'A1', 'K', 'T2'], ['A1', 'A2', 'R1', 'R2', 'K'],
    ['A2', 'D2', 'S1', 'R1'], ['A1', 'D1', 'D2', 'A2'], ['R1', 'S1', 'S2', 'R2'], ['C2', 'D1', 'A1'],
  ].map((f) => [f, 'bone']).concat([
    [['K', 'R2', 'S2', 'L'], 'bone', { rein: [0.115, 0.13, -0.2] }], [['D1', 'L', 'S2', 'S1', 'D2'], 'bone', { rein: [0, 0.12, -0.02] }],
    [['T0', 'T1', 'T2', 'K', 'L', 'E0'], 'hole', { rein: [0, 0.4, -0.1], gloss: 0.1 }], [['E0', 'L', 'D1'], 'hole', { rein: [0, 0.1, 0.2], gloss: 0.1 }], [['C0', 'E0', 'D1', 'C2', 'C1'], 'bone', { rein: [0, -0.4, 0.1] }],
  ]), [0, 0.07, -0.09], { gloss: 0.6 });
  // Halswirbel
  for (const [y, w] of [[0.052, 0.1], [0.012, 0.108], [-0.03, 0.116]]) klotz(k, w, 0.032, w * 0.95, 0.03, { at: [0, y, 0.01], col: 'bone', gloss: 0.6 });
  k.loft([{ y: -0.05, w: 0.07, d: 0.07, c: 0.02, z: 0.01 }, { y: 0.1, w: 0.07, d: 0.07, c: 0.02, z: 0.01 }], { col: 'hole', ink: 0 });
}

function helm(k) {
  k.on('hat').group({ at: [0.012, 0.024, 0.014], rot: [-7, 0, 13] }, () => {
    helmet(k, { col: 'helm' });
    // weißes Kreuz: Sicherheitsbeauftragter
    const z = (y) => -0.2145 + (y - 0.318) * 0.152, q = (x0, y0, x1, y1) => k.raw([[x1, y0, z(y0)], [x0, y0, z(y0)], [x0, y1, z(y1)], [x1, y1, z(y1)]], [[[0, 1, 2, 3]]], { col: 'strip', ink: 0, gloss: 0.8 });
    q(-0.013, 0.33, 0.013, 0.396); q(-0.033, 0.35, -0.013, 0.376); q(0.013, 0.35, 0.033, 0.376);
    // der Schraubenschlüssel steckt noch
    k.group({ at: [-0.09, 0.43, 0.03], rot: [-12, 24, 32] }, () => k.plate([[-0.014, 0], [0.014, 0], [0.014, 0.092], [0.038, 0.111], [0.043, 0.144], [0.028, 0.169], [0.014, 0.165], [0.014, 0.132], [-0.014, 0.132], [-0.014, 0.165], [-0.028, 0.169], [-0.043, 0.144], [-0.038, 0.111], [-0.014, 0.092]], 0.022, { col: 'steel', gloss: 1 }));
  });
}

/* ------------------------------------------------------------ Körper */

// Offene Weste: Schale mit Spalt vorn, lücke = halbe Breite je Höhe
const WESTE = [[0.012, 0.366, 0.266, 0.063, 0.09], [0.14, 0.407, 0.284, 0.072, 0.084], [0.3, 0.467, 0.31, 0.088, 0.08], [0.392, 0.422, 0.294, 0.09, 0.07], [0.452, 0.265, 0.226, 0.07, 0.052]];
function schale(k, R, dick, o) {
  const V = [], P = [], m = 10;
  for (const t of [0, dick]) for (const [y, w, d, c, g] of R) { const a = w / 2 - t, b = d / 2 - t; V.push(...[[-g, -b], [c - a, -b], [-a, c - b], [-a, b - c], [c - a, b], [a - c, b], [a, b - c], [a, c - b], [a - c, -b], [g, -b]].map(([x, z]) => [x, y, z])); }
  const I = R.length * m, L = (R.length - 1) * m;
  for (let i = 0; i + 1 < R.length; i++) {
    const a = i * m, b = a + m;
    for (let j = 0; j + 1 < m; j++) P.push([[a + j, a + j + 1, b + j + 1, b + j]]);
    P.push([[a + m - 1, I + a + m - 1, I + b + m - 1, b + m - 1]], [[I + a, a, b, I + b]]);
  }
  for (let j = 0; j + 1 < m; j++) P.push([[j + 1, j, I + j, I + j + 1]], [[L + j, L + j + 1, I + L + j + 1, I + L + j]]);
  k.raw(V, P, o);
}

function rumpf(k) {
  k.on('chest').loft([
    { y: -0.06, w: 0.2, d: 0.15, c: 0.04 }, { y: 0.03, w: 0.26, d: 0.18, c: 0.05 }, { y: 0.14, w: 0.36, d: 0.226, c: 0.06 }, { y: 0.3, w: 0.42, d: 0.246, c: 0.08 }, { y: 0.392, w: 0.38, d: 0.236, c: 0.085 }, { y: 0.45, w: 0.2, d: 0.17, c: 0.06 },
  ], { col: 'suitD', gloss: 0.2 });
  schale(k, WESTE, 0.028, { col: 'vest', gloss: 0.35 });
  const auf = (y, g) => { const i = y < 0.14 ? 0 : 1, a = WESTE[i], b = WESTE[i + 1], t = (y - a[0]) / (b[0] - a[0]), m = a.map((v, j) => v + (b[j] - v) * t); return [y, m[1] + g, m[2] + g, m[3] + g * 0.3, m[4] - 0.002]; };
  schale(k, [auf(0.078, 0.014), auf(0.13, 0.014)], 0.01, { col: 'strip', gloss: 1, glow: 0.12 });
  // Träger vorn und hinten
  const T = [[0.131, 0.14], [0.3, 0.155], [0.396, 0.1465]];
  k.both((s) => { for (const z of [-1, 1]) {
    const v = T.flatMap(([y, d]) => [[s * (z < 0 ? 0.108 : 0.105), y, z * (d + 0.008)], [s * 0.146, y, z * (d + 0.008)]]);
    k.raw(v, (z * s > 0 ? [[0, 1, 3, 2], [2, 3, 5, 4]] : [[2, 3, 1, 0], [4, 5, 3, 2]]).map((q) => [q]), { col: 'strip', gloss: 1, glow: 0.12, ink: 0 });
  } });
  const zR = (y) => (y < 0.3 ? 0.142 + (y - 0.14) * 0.081 : 0.155 - (y - 0.3) * 0.087), feld = (x0, y0, x1, y1, off, col) => k.raw([[x0, y0, zR(y0) + off], [x1, y0, zR(y0) + off], [x1, y1, zR(y1) + off], [x0, y1, zR(y1) + off]], [[[0, 1, 2, 3]]], { col, ink: 0, gloss: 0.6 });
  feld(-0.066, 0.158, 0.066, 0.29, 0.007, 'helm'); feld(-0.016, 0.176, 0.016, 0.272, 0.011, 'strip'); feld(-0.048, 0.208, -0.016, 0.24, 0.011, 'strip'); feld(0.016, 0.208, 0.048, 0.24, 0.011, 'strip');
  // Brustbein, Rippen und Wirbel in der offenen Weste
  const bz = (x) => -0.121 + Math.abs(x) * 0.12;
  leiste(k, [[0.026, 0.185], [-0.026, 0.185], [-0.036, 0.42], [0.036, 0.42]], -0.118, 0.04, 0.009, { col: 'bone', gloss: 0.6 });
  k.both((s) => { for (let i = 0; i < 3; i++) {
    const y = 0.36 - i * 0.068, fall = 0.014 + i * 0.012, E = [[s * 0.014, y - 0.022], [s * 0.014, y + 0.022], [s * 0.118, y + 0.02 - fall], [s * 0.118, y - 0.024 - fall]];
    leiste(k, s > 0 ? E : [...E].reverse(), bz, 0.032, 0.009, { col: 'bone', gloss: 0.6 });
  } });
  for (const [y, w, z] of [[0.132, 0.072, -0.092], [0.076, 0.08, -0.078], [0.02, 0.088, -0.07]]) klotz(k, w, 0.044, 0.07, 0.02, { at: [0, y, z], col: 'bone', gloss: 0.6 });
}

function becken(k) {
  k.on('hips');
  k.loft([{ y: -0.125, w: 0.22, d: 0.17, c: 0.05 }, { y: -0.07, w: 0.336, d: 0.25, c: 0.06 }, { y: -0.028, w: 0.356, d: 0.262, c: 0.066 }], { col: 'suit' });
  // Beckenschaufeln: außen hoch, vorn und hinten in der Mitte tief eingeschnitten
  const X = [[0.176, 0.05], [0.176, -0.05], [0.116, -0.12], [0.052, -0.128], [0, -0.124], [-0.052, -0.128], [-0.116, -0.12], [-0.176, -0.05], [-0.176, 0.05], [-0.112, 0.12], [0, 0.124], [0.112, 0.12]];
  const H = [0.108, 0.114, 0.11, 0.034, -0.004, 0.034, 0.11, 0.114, 0.108, 0.11, 0.04, 0.11], q = (y, g, h) => X.map(([x, z], i) => [x * g, y ?? H[i] + h, z * g]);
  haut(k, [q(-0.034, 0.95), X.map(([x, z], i) => [x * 1.02, Math.min(0.045, H[i] - 0.014), z * 1.02]), q(null, 0.94, 0), q(null, 0.78, -0.012)], { col: (j, i) => (j === -2 ? 'hole' : 'bone'), gloss: 0.6 });
  klotz(k, 0.092, 0.05, 0.08, 0.02, { at: [0, 0.062, -0.056], col: 'bone', gloss: 0.6 });
}

function beine(k) {
  k.both((s, S) => {
    k.on('thigh' + S);
    k.loft([{ y: -0.1, w: 0.1, d: 0.106, c: 0.028 }, { y: -0.292, w: 0.096, d: 0.102, c: 0.028 }, { y: -0.324, w: 0.148, d: 0.156, c: 0.038 }, { y: -0.362, w: 0.152, d: 0.16, c: 0.038, glow: G }, { y: -0.392, w: 0.09, d: 0.1, c: 0.026 }], { col: 'bone', gloss: 0.6 });
    // kurze Hose mit ausgefranstem Saum
    const eck = (y, w, d, c, z = 0) => [[w, d - c], [w, 0], [w, c - d], [w - c, -d], [0, -d], [c - w, -d], [-w, c - d], [-w, 0], [-w, d - c], [c - w, d], [0, d], [w - c, d]].map(([x, u], i) => [x, y + (i % 2 ? z : -z), u]);
    haut(k, [eck(0.03, 0.056, 0.065, 0.02), eck(-0.006, 0.089, 0.098, 0.025), eck(-0.1, 0.093, 0.102, 0.027), eck(-0.196, 0.092, 0.103, 0.028, 0.018)], { col: (j) => (j === -1 ? 'suitD' : 'suit') });
    k.on('shin' + S);
    k.loft([
      { y: 0.042, w: 0.088, d: 0.096, c: 0.026, glow: G }, { y: 0.016, w: 0.138, d: 0.146, c: 0.038, glow: G }, { y: -0.022, w: 0.138, d: 0.146, c: 0.038 }, { y: -0.054, w: 0.094, d: 0.1, c: 0.028 },
      { y: -0.13, w: 0.092, d: 0.098, c: 0.028 }, { y: -0.158, w: 0.124, d: 0.128, c: 0.034 }, { y: -0.186, w: 0.12, d: 0.124, c: 0.034 }, { y: -0.215, w: 0.085, d: 0.09, c: 0.026 }, { y: -0.3, w: 0.08, d: 0.084, c: 0.024 },
    ], { col: 'bone', gloss: 0.6 });
    k.loft([{ y: -0.04, w: 0.056, d: 0.03, c: 0.012, z: -0.082 }, { y: -0.018, w: 0.08, d: 0.04, c: 0.02, z: -0.083 }, { y: 0.014, w: 0.076, d: 0.04, c: 0.02, z: -0.083, glow: G }, { y: 0.036, w: 0.05, d: 0.02, c: 0.008, z: -0.079 }], { col: 'bone', gloss: 0.6 }); // Kniescheibe
    foot(k, S, 'helm', 'sole');
  });
}

function arme(k) {
  k.both((s, S) => {
    k.on('arm' + S);
    k.loft([{ y: -0.1, w: 0.082, d: 0.088, c: 0.026 }, { y: -0.176, w: 0.082, d: 0.088, c: 0.026 }, { y: -0.206, w: 0.122, d: 0.13, c: 0.034 }, { y: -0.242, w: 0.126, d: 0.134, c: 0.034, glow: G }, { y: -0.268, w: 0.076, d: 0.08, c: 0.024 }], { col: 'bone', gloss: 0.6 });
    k.loft([{ y: 0.062, w: 0.06, d: 0.07, c: 0.025, x: -s * 0.008 }, { y: 0.034, w: 0.128, d: 0.14, c: 0.045 }, { y: -0.05, w: 0.142, d: 0.152, c: 0.046 }, { y: -0.118, w: 0.15, d: 0.16, c: 0.048 }], { col: 'suit' });
    k.on('fore' + S);
    knochen(k, [0.004, 0.116, 0.124], [-0.178, 0.104, 0.11], 0.074, 0.08);
    hand(k, s, S);
  });
}

// Knochenhand: dunkler Kern, vier Finger mit Fugen, Daumen
function hand(k, s, S) {
  k.on('hand' + S);
  klotz(k, 0.092, 0.05, 0.096, 0.026, { at: [0, 0.018, 0], col: 'bone', gloss: 0.6 });
  klotz(k, 0.084, 0.09, 0.09, 0.016, { at: [0, -0.052, 0], col: 'hole' });
  for (let i = 0; i < 4; i++) klotz(k, 0.104 - Math.abs(i - 1.3) * 0.004, 0.1 - Math.abs(i - 1.3) * 0.006, 0.023, 0.006, { at: [0, -0.058, -0.0405 + i * 0.027], col: 'bone', gloss: 0.6 });
  klotz(k, 0.042, 0.072, 0.04, 0.012, { at: [-s * 0.058, -0.046, 0.026], rot: [18, 0, s * 12], col: 'bone', gloss: 0.6 });
}

export default {
  id: 'skeleton', name: 'Knochen-Jochen', text: 'Früher Sicherheitsbeauftragter. Lief nicht so gut.', color: pal.bone, pal,
  arm: { sleeve: pal.suit, glove: pal.bone, accent: pal.helm },
  build(k) { rumpf(k); becken(k); beine(k); arme(k); schaedel(k); helm(k); },
};
