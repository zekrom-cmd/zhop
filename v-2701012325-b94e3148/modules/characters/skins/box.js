// Karton-Kevin: Umzugskarton auf dem Kopf, Gesicht mit Filzstift, Kapuzenpulli, Jogginghose, Tennissocken, zwei verschiedene Schuhe.
import { fist } from './worker.js';

export const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec,
  karton: 0xb08c66, hell: 0xcfae84, innen: 0x3a2513, tief: 0x2a190c, band: 0x7d5230, stift: 0x1b1715, druck: 0x8c2f1e, papier: 0xf4f1ea,
  auge: 0xfffdf2, hoodie: 0x7e62cc, saum: 0x5b449f, kordel: 0xf4f1ea, haut: 0xf2b88f,
  hose: 0x7b818c, socke: 0xf4f1ea, rot: 0xd8343a, blau: 0x2f62b8, schuhL: 0xe0453a, schuhR: 0x1fb39b, sohle: 0xf4f1ea,
};

/* ------------------------------------------------------------ Aufmalen: flache Vielecke, x nach rechts und y nach oben, wie man davor steht */
const flach = (k, P, z, col, o) => {
  for (const p of P) {
    let a = 0; p.forEach(([x, y], i) => { const q = p[(i + 1) % p.length]; a += x * q[1] - q[0] * y; });
    const id = p.map((_, i) => i); k.raw(p.map(([x, y]) => [x, y, z]), [[a > 0 ? id : id.reverse()]], { col, ink: 0, gloss: 0.2, ...o });
  }
};
// Filzstiftlinie durch Punkte [x, y, halbe Breite]
const strich = (k, S, z, col = 'stift') => {
  const L = S.map(([x, y, w = 0.0065], i) => {
    const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l * w, (b[0] - a[0]) / l * w];
    return [[x + n[0], y + n[1]], [x - n[0], y - n[1]]];
  });
  flach(k, L.slice(0, -1).map((q, i) => [q[1], L[i + 1][1], L[i + 1][0], q[0]]), z, col);
};
const streif = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/* ------------------------------------------------------------ Karton */
const W = 0.192, D = 0.176, Y = [0.062, 0.071, 0.192, 0.262, 0.406, 0.415], C = 0.012; // halbe Breite, halbe Tiefe, Höhen der Ringe, Kantenfase
// Zwei hintere Ecken sind eingedrückt
const beule = ([x, y, z]) => (z < 0.13 ? [x, y, z] : y > 0.3 && x < -0.1 ? [x + 0.036, y - 0.034, z - 0.03] : y < 0.1 && x > 0.1 ? [x - 0.03, y + 0.016, z - 0.034] : [x, y, z]);
// Augenlöcher, von vorn gesehen: links rundlich, rechts eckig. Reihenfolge wie die Punkte am Rand des Feldes
const LOCH = [
  [[-0.138, 0.232], [-0.144, 0.268], [-0.124, 0.306], [-0.086, 0.318], [-0.044, 0.302], [-0.034, 0.262], [-0.05, 0.224], [-0.096, 0.208]],
  [[0.034, 0.21], [0.03, 0.262], [0.036, 0.304], [0.084, 0.309], [0.13, 0.314], [0.142, 0.268], [0.138, 0.206], [0.086, 0.203]],
];

function schachtel(k) {
  const V = [], P = [], n = Y.length, a = W - C, dick = 0.024;
  const add = (...p) => V.push(p) - 1;
  Y.forEach((y, i) => { const e = i === 0 || i === n - 1 ? 0.008 : 0, w = W - e, d = D - e; for (const [x, z] of [[w, d - C], [w, C - d], [w - C, -d], [C - w, -d], [-w, C - d], [-w, d - C], [C - w, d], [w - C, d]]) add(x, y, z); });
  const id = (i, j) => i * 8 + j % 8, innen = [0.012, 0.014].map((e, q) => { const m = V.length, y = q ? 0.336 : Y[5], w = W - e, d = D - e; for (const [x, z] of [[w, d - 0.006], [w, 0.006 - d], [w - 0.006, -d], [0.006 - w, -d], [-w, 0.006 - d], [-w, d - 0.006], [0.006 - w, d], [w - 0.006, d]]) add(x, y, z); return m; }), mitte = [-0.09, 0, 0.09].map((x) => [add(-x, Y[2], -D), add(-x, Y[4], -D)]); // x von vorn gesehen
  // Knicke neben den eingedrückten Ecken, so bleibt der Rest der Wand eben (dort sitzen die Aufdrucke)
  const knick = (i, j, t) => add(...V[id(i, j)].map((v, q) => v + (V[id(i, j + 1)][q] - v) * t));
  const hu = knick(1, 6, 2 / 3), ho = knick(4, 6, 1 / 3), ru = knick(1, 0, 1 / 3), lo = knick(4, 4, 2 / 3), mehr = { 16: [hu], 46: [ho], 10: [ru], 44: [lo], 42: mitte.map((m) => m[1]) };
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j < 8; j++) {
    if (j % 2 === 0 && i > 0 && i < 4) continue; // Wände kommen extra
    P.push([[id(i, j), ...(mehr[`${i}${j}`] ?? []), id(i, j + 1), id(i + 1, j + 1), ...(i === 0 ? mehr[`1${j}`] ?? [] : []), id(i + 1, j)]]);
  }
  P.push([[hu, id(2, 7), id(3, 7), id(4, 7), ho, id(3, 6), id(2, 6), id(1, 6)]], [[hu, id(1, 7), id(2, 7)]], [[id(3, 6), ho, id(4, 6)]]);
  P.push([[ru, id(1, 1), id(2, 1), id(3, 1), id(4, 1), id(4, 0), id(3, 0), id(2, 0)]], [[id(1, 0), ru, id(2, 0)]]);
  P.push([[lo, id(4, 4), id(3, 4), id(2, 4), id(1, 4), id(1, 5), id(2, 5), id(3, 5)]], [[id(3, 5), id(4, 5), lo]]);
  P.push([[7, 6, 5, 4, 3, 2, 1, 0], 'innen'], [[0, 1, 2, 3, 4, 5, 6, 7].map((j) => innen[1] + j), 'tief']);
  for (let j = 0; j < 8; j++) { // Schnittkante der Pappe, dann innen hinunter
    const q = (j + 1) % 8;
    P.push([[id(n - 1, j), id(n - 1, q), innen[0] + q, innen[0] + j], 'hell'], [[innen[0] + j, innen[0] + q, innen[1] + q, innen[1] + j], 'innen']);
  }
  // Vorderwand: unten glatt, oben links und rechts je ein Feld mit ausgeschnittenem Loch
  P.push([[id(1, 2), id(1, 3), id(2, 3), mitte[2][0], mitte[1][0], mitte[0][0], id(2, 2)]]);
  const auge = add(0, Y[3], -D);
  LOCH.forEach((L, q) => {
    const rand = q ? [mitte[1][0], auge, mitte[1][1], mitte[2][1], id(4, 3), id(3, 3), id(2, 3), mitte[2][0]] : [id(2, 2), id(3, 2), id(4, 2), mitte[0][1], mitte[1][1], auge, mitte[1][0], mitte[0][0]];
    const vorn = L.map(([x, y]) => add(-x, y, -D)), tief = L.map(([x, y]) => add(-x, y, dick - D));
    for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; P.push([[rand[j], rand[i], vorn[i], vorn[j]]], [[vorn[j], vorn[i], tief[i], tief[j]], 'hell']); }
    P.push([tief.reverse(), 'innen']);
  });
  k.raw(V.map(beule), P, { col: 'karton', gloss: 0.12, glow: 0.05 });
}

function karton(k) {
  k.on('hat'); schachtel(k);
  const pappe = { b: 0, col: 'karton', gloss: 0.12 }, top = Y[5];
  // Deckel: eine Klappe zu, eine offen und wackelig (kurz und flach, damit sie höchstens 20 cm aus der Trefferkugel ragt)
  const raw = k.raw; k.raw = (V, P, o) => raw(V.map((v) => beule([v[0], v[1] + top + 0.006, v[2]])), P, { ...o, at: undefined });
  k.loft([{ y: -0.007, w: 0.186, d: 0.342, x: -0.095 }, { y: 0.005, w: 0.186, d: 0.342, x: -0.095 }], pappe);
  k.raw = raw;
  const n = k.swing('hat', { at: [W - 0.004, top - 0.002, 0], dir: [0.669, 0.743, 0], len: 0.15, stiff: 0.4, damp: 0.12, grav: 0.6, max: 24 });
  k.on(n).group({ rot: [0, 0, -42] }, () => k.loft([{ y: 0, w: 0.011, d: 0.34 }, { y: 0.145, w: 0.011, d: 0.33 }, { y: 0.165, w: 0.011, d: 0.285 }], { col: (w) => (w === 0 ? 'karton' : 'hell'), gloss: 0.12 }));
  k.on('hat');

  /* Vorn: Augen in den Löchern, der Rest mit Filzstift */
  k.group({ at: [0, 0, -D], rot: [0, 180, 0] }, () => {
    for (const [x, y, r, px, py] of [[-0.088, 0.262, 0.042, 0.011, -0.007], [0.086, 0.254, 0.038, -0.006, 0.009]]) {
      k.loft([{ y: 0, r }, { y: 0.012, r: r * 0.93 }, { y: 0.018, r: r * 0.62 }], { at: [x, y, -0.021], rot: [90, 0, 0], n: 8, open: 'bottom', col: 'auge', glow: 0.25, gloss: 1, ink: 0 });
      k.loft([{ y: 0, r: 0.019 }, { y: 0.008, r: 0.015 }], { at: [x + px, y + py, -0.006], rot: [90, 0, 0], n: 7, open: 'bottom', col: 'stift', gloss: 0.2, ink: 0 });
    }
    strich(k, [[-0.148, 0.336, 0.007], [-0.098, 0.351, 0.0095], [-0.038, 0.334, 0.008]], 0.0045);
    strich(k, [[0.032, 0.329, 0.0095], [0.09, 0.344, 0.0095], [0.142, 0.372, 0.006]], 0.0045);
    // schiefes Grinsen mit Zähnen
    strich(k, [[-0.118, 0.158, 0.007], [-0.095, 0.122, 0.009], [-0.045, 0.096, 0.009], [0.02, 0.092, 0.008], [0.08, 0.115, 0.009], [0.122, 0.168, 0.007]], 0.0045);
    strich(k, [[-0.13, 0.166, 0.006], [-0.06, 0.156, 0.007], [0.03, 0.16, 0.006], [0.134, 0.178, 0.007]], 0.0085);
    for (const [x, a, b] of [[-0.066, 0.104, 0.157], [-0.02, 0.092, 0.158], [0.03, 0.094, 0.16], [0.078, 0.113, 0.168]]) strich(k, [[x, a, 0.0045], [x + 0.004, b, 0.0055]], 0.0125);
    klebeband(k, 0.075);
  });
  /* Hinten: Versandaufkleber */
  k.group({ at: [0, 0, D] }, () => {
    klebeband(k, 0.09);
    flach(k, [streif(-0.085, 0.15, 0.085, 0.275)], 0.0045, 'papier');
    let x = -0.07;
    for (const w of [0.008, 0.004, 0.012, 0.005, 0.008, 0.013, 0.004, 0.009, 0.006]) { flach(k, [streif(x, 0.165, x + w, 0.215)], 0.0085, 'stift'); x += w + 0.008; }
    flach(k, [streif(-0.07, 0.25, 0.03, 0.26), streif(-0.07, 0.231, 0.055, 0.241)], 0.0085, 'stift');
  });
  /* Rechts: hier oben. Links: Vorsicht, Glas */
  k.group({ at: [W, 0, 0], rot: [0, 90, 0] }, () => {
    for (const x of [-0.045, 0.045]) flach(k, [[[x - 0.036, 0.258], [x + 0.036, 0.258], [x, 0.318]], streif(x - 0.013, 0.19, x + 0.013, 0.258)], 0.0045, 'druck');
    flach(k, [streif(-0.085, 0.158, 0.085, 0.172)], 0.0045, 'druck');
  });
  k.group({ at: [-W, 0, 0], rot: [0, -90, 0] }, () => {
    flach(k, [[[-0.036, 0.252], [-0.018, 0.232], [0.018, 0.232], [0.036, 0.252], [0.044, 0.325], [-0.044, 0.325]], streif(-0.007, 0.178, 0.007, 0.232), streif(-0.032, 0.166, 0.032, 0.178)], 0.0045, 'druck');
    strich(k, [[0.016, 0.327, 0.004], [0.002, 0.302, 0.004], [0.014, 0.286, 0.004], [0.002, 0.262, 0.003]], 0.0085, 'karton'); // Sprung im Glas
  });
}
// Klebeband hängt von oben über die Kante, unten gezackt
const klebeband = (k, l) => flach(k, [[[-0.028, Y[4]], [-0.028, Y[4] - l], [-0.014, Y[4] - l - 0.01], [0, Y[4] - l + 0.001], [0.013, Y[4] - l - 0.011], [0.027, Y[4] - l], [0.027, Y[4]]]], 0.0045, 'band', { gloss: 1 });

function rumpf(k) {
  k.on('chest').loft([
    { y: -0.06, w: 0.27, d: 0.2, c: 0.07 }, { y: -0.032, w: 0.37, d: 0.288, c: 0.09 }, { y: 0.03, w: 0.39, d: 0.298, c: 0.088 }, { y: 0.14, w: 0.40, d: 0.29, c: 0.08 },
    { y: 0.30, w: 0.455, d: 0.295, c: 0.09 }, { y: 0.39, w: 0.43, d: 0.28, c: 0.095 }, { y: 0.455, w: 0.27, d: 0.22, c: 0.07 }, { y: 0.49, w: 0.2, d: 0.18, c: 0.06 },
  ], { col: 'hoodie', gloss: 0.15 });
  // Warnweste, zu kurz
  k.loft([
    { y: 0.045, w: 0.414, d: 0.32, c: 0.092 }, { y: 0.14, w: 0.424, d: 0.32, c: 0.09 }, { y: 0.30, w: 0.478, d: 0.32, c: 0.098 }, { y: 0.396, w: 0.44, d: 0.298, c: 0.1 }, { y: 0.45, w: 0.30, d: 0.246, c: 0.08 },
  ], { col: 'vest', gloss: 0.35 });
  k.loft([{ y: 0.105, w: 0.434, d: 0.334, c: 0.093 }, { y: 0.148, w: 0.44, d: 0.334, c: 0.094 }], { col: 'strip', gloss: 1, glow: 0.12 });
  for (const z of [1, -1]) k.group({ rot: [0, z > 0 ? 0 : 180, 0] }, () => k.both((s) => {
    const V = [], S = [[0.15, 0.32], [0.30, 0.32], [0.394, 0.299]];
    for (const [y, d] of S) V.push([s * 0.1 - 0.019, y, d / 2 + 0.005], [s * 0.1 + 0.019, y, d / 2 + 0.005]);
    k.raw(V, [[[0, 1, 3, 2]], [[2, 3, 5, 4]]], { col: 'strip', gloss: 1, glow: 0.12, ink: 0 });
  }));
  // Kängurutasche mit schrägen Eingriffen
  k.group({ at: [0, 0, -0.153], rot: [0, 180, 0] }, () => {
    const T = [[-0.125, -0.036], [0.125, -0.036], [0.125, -0.014], [0.088, 0.07], [-0.088, 0.07], [-0.125, -0.014]], n = T.length;
    k.raw([...T.map(([x, y]) => [x, y, -0.02]), ...T.map(([x, y]) => [x, y, 0.004]), ...T.map(([x, y]) => [x * 0.93, y * 0.9 + 0.001, 0.014])],
      [...T.flatMap((_, i) => { const j = (i + 1) % n; return [[[i, j, n + j, n + i], 'saum'], [[n + i, n + j, 2 * n + j, 2 * n + i], i === 2 || i === 4 ? 'saum' : 'hoodie']]; }), [T.map((_, i) => 2 * n + i)]], { col: 'hoodie', gloss: 0.15 });
  });
  // Kapuze im Nacken, oben offen
  k.loft([
    { y: 0.352, w: 0.09, d: 0.05, c: 0.02, z: 0.163 }, { y: 0.39, w: 0.23, d: 0.12, c: 0.05, z: 0.152 }, { y: 0.44, w: 0.33, d: 0.18, c: 0.075, z: 0.12 }, { y: 0.487, w: 0.33, d: 0.19, c: 0.08, z: 0.105, sz: -0.12 },
    { y: 0.505, w: 0.28, d: 0.15, c: 0.065, z: 0.105, sz: -0.12, col: 'saum' }, { y: 0.48, w: 0.2, d: 0.09, c: 0.04, z: 0.105 },
  ], { col: 'hoodie', top: 'saum', gloss: 0.15 });
  // Kordeln, hüpfen mit
  k.both((s) => {
    k.on(k.swing('chest', { at: [s * 0.045, 0.448, -0.133], dir: [s * 0.05, -0.91, -0.41], len: 0.13, stiff: 0.35, damp: 0.2, max: 40 }));
    k.group({ rot: [24, 0, s * 3] }, () => { k.box(0.013, 0.115, 0.013, { at: [0, -0.055, 0], b: 0, col: 'kordel', ink: 0.5 }); k.box(0.021, 0.026, 0.021, { at: [0, -0.122, 0], b: 0.005, col: 'kordel', ink: 0.7 }); });
  });

  k.on('hips').loft([
    { y: -0.11, w: 0.17, d: 0.13, c: 0.04, col: 'hose' }, { y: -0.045, w: 0.31, d: 0.22, c: 0.06, col: 'hose' }, { y: 0.008, w: 0.315, d: 0.24, c: 0.08, col: 'saum' }, { y: 0.011, w: 0.332, d: 0.256, c: 0.098, col: 'saum' },
    { y: 0.075, w: 0.33, d: 0.254, c: 0.098, col: 'saum' }, { y: 0.1, w: 0.28, d: 0.21, c: 0.08 },
  ], { col: 'saum', gloss: 0.15 });
}

function glieder(k) {
  k.both((s, S) => {
    const o = { col: 'hoodie', gloss: 0.15 }, cuff = { col: 'saum' };
    k.on('arm' + S).loft([
      { y: 0.066, w: 0.07, d: 0.08, c: 0.028, x: -s * 0.008 }, { y: 0.034, w: 0.138, d: 0.15, c: 0.05 }, { y: -0.06, w: 0.152, d: 0.162, c: 0.052 }, { y: -0.19, w: 0.146, d: 0.154, c: 0.05 }, { y: -0.262, w: 0.08, d: 0.086, c: 0.028 },
    ], o);
    k.on('fore' + S).loft([
      { y: 0.045, w: 0.08, d: 0.085, c: 0.028 }, { y: 0.005, w: 0.128, d: 0.134, c: 0.044 }, { y: -0.09, w: 0.136, d: 0.142, c: 0.046 }, { y: -0.135, w: 0.13, d: 0.136, c: 0.044 }, { y: -0.15, w: 0.108, d: 0.112, c: 0.036, ...cuff }, { y: -0.185, w: 0.106, d: 0.11, c: 0.036, ...cuff },
    ], o);
    if (s < 0) k.loft([{ y: -0.075, r: 0.084, col: 'band', gloss: 1 }, { y: -0.118, r: 0.084 }], { n: 10, col: 'band', top: 'hell', bottom: 'hell', gloss: 0.8 }); // Kleberolle als Armband
    fist(k, S, 'haut', s);

    const h = { col: 'hose', gloss: 0.15 };
    k.on('thigh' + S).loft([
      { y: 0.055, w: 0.11, d: 0.13, c: 0.035 }, { y: 0.01, w: 0.172, d: 0.196, c: 0.05 }, { y: -0.15, w: 0.168, d: 0.186, c: 0.05 }, { y: -0.33, w: 0.15, d: 0.162, c: 0.046 }, { y: -0.4, w: 0.09, d: 0.1, c: 0.03 },
    ], h);
    streifen(k, s, [[0.005, 0.172], [-0.15, 0.168], [-0.325, 0.151]]);
    k.on('shin' + S).loft([
      { y: 0.055, w: 0.09, d: 0.1, c: 0.03 }, { y: 0.005, w: 0.144, d: 0.156, c: 0.045 }, { y: -0.09, w: 0.162, d: 0.174, c: 0.05 }, { y: -0.142, w: 0.166, d: 0.178, c: 0.052 }, { y: -0.17, w: 0.12, d: 0.13, c: 0.038 },
    ], h);
    streifen(k, s, [[0.003, 0.144], [-0.09, 0.162], [-0.14, 0.166]]);
    // Tennissocken
    k.loft([{ y: -0.16, w: 0.112, d: 0.122, c: 0.036, col: 'socke' }, { y: -0.185, w: 0.112, d: 0.122, c: 0.036, col: 'rot' }, { y: -0.201, w: 0.112, d: 0.122, c: 0.036, col: 'socke' }, { y: -0.212, w: 0.112, d: 0.122, c: 0.036, col: 'blau' }, { y: -0.228, w: 0.112, d: 0.122, c: 0.036, col: 'socke' }, { y: -0.31, w: 0.1, d: 0.112, c: 0.034 }], { col: 'socke', gloss: 0.1 });
    schuh(k, S);
  });
}

// Zwei weiße Streifen außen am Bein: Höhe und Breite wie die Ringe des Beins
function streifen(k, s, R) {
  for (const z of [-0.014, 0.014]) {
    const V = R.flatMap(([y, w]) => [[s * (w / 2 + 0.0045), y, z - 0.007 * s], [s * (w / 2 + 0.0045), y, z + 0.007 * s]]);
    k.raw(V, R.slice(1).map((_, i) => [[i * 2, i * 2 + 2, i * 2 + 3, i * 2 + 1].reverse()]), { col: 'papier', ink: 0, gloss: 0.2 });
  }
}

function schuh(k, S) {
  const c = 'schuh' + S;
  k.on('foot' + S).loft([{ y: -0.1, w: 0.158, d: 0.305, c: 0.055, z: -0.05 }, { y: -0.052, w: 0.176, d: 0.324, c: 0.062, z: -0.052 }], { col: 'sohle', gloss: 0.4 });
  k.loft([
    { y: -0.056, w: 0.158, d: 0.3, c: 0.057, z: -0.05 }, { y: -0.012, w: 0.152, d: 0.276, c: 0.056, z: -0.046, sz: 0.1 }, { y: 0.046, w: 0.136, d: 0.19, c: 0.047, z: -0.012, sz: 0.2 },
  ], { col: c, gloss: 0.5 });
  // Gummikappe, Zunge, Schnürsenkel
  k.loft([{ y: -0.055, w: 0.15, d: 0.1, c: 0.05, z: -0.159 }, { y: -0.027, w: 0.144, d: 0.09, c: 0.046, z: -0.155, sz: 0.1 }, { y: -0.004, w: 0.106, d: 0.05, c: 0.028, z: -0.146, sz: 0.35 }], { col: 'sohle', gloss: 0.4 });
  k.box(0.066, 0.05, 0.02, { at: [0, 0.052, -0.098], rot: [-14, 0, 0], b: 0.006, col: 'sohle' });
  for (const t of [0.4, 0.68, 0.96]) k.box(0.094, 0.01, 0.014, { at: [0, -0.024 + 0.044 * t + 0.006, -0.182 + 0.079 * t - 0.003], rot: [-30, 0, 0], b: 0, col: 'sohle', ink: 0.3 });
}

export default {
  id: 'box', name: 'Karton-Kevin', text: 'Kevin allein im Karton. Bitte nicht werfen.', color: 0x8a5a33, pal,
  arm: { sleeve: pal.hoodie, glove: pal.haut, accent: pal.karton },
  build(k) {
    rumpf(k); glieder(k); karton(k);
    // Unter dem Karton steckt noch ein Karton (sieht man, wenn der große wegfliegt)
    k.on('head').cyl(0.078, 0.058, 0.15, { at: [0, 0.03, 0.012], n: 8, open: 'top', col: 'haut' });
    k.group({ at: [0, 0.2, 0.012], rot: [0, 21, -4] }, () => {
      k.box(0.22, 0.23, 0.2, { b: 0, tx: 1.12, tz: 1.12, col: 'karton', gloss: 0.12 });
      k.group({ at: [0, 0, -0.106], rot: [3, 180, 0] }, () => { flach(k, [streif(-0.07, 0, -0.035, 0.05), streif(0.035, 0, 0.07, 0.05)], 0.0045, 'stift'); strich(k, [[-0.05, -0.06], [0, -0.048], [0.05, -0.06]], 0.0045); });
    });
  },
};
