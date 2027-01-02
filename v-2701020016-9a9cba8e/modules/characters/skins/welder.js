// Funken-Ferdi: Schweißer mit Flammen auf der Maske, grünem Schutzglas, dicken Lederstulpen, Gasflasche und Brenner.
import { vest, head, fist, foot } from './worker.js';

const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec, dark: 0x2a2c30, jacket: 0xb85a08, jacket2: 0x964606, pants: 0x7089b0, boot: 0x54392a, sole: 0x26221f, cap: 0xd2dade,
  leather: 0xe6b072, seam: 0xa8683a, belt: 0x6b4226, skin: 0xf2b88f,
  mask: 0x69686b, edge: 0xb4bcc2, glass: 0x1fe04a, shine: 0xbdffc4, fire: 0xff6a14, fire2: 0xffd12e, scarf: 0x2f4fd8, dot: 0xffffff,
  gas: 0x2c7fd6, gas2: 0xf2f4f0, brass: 0xe0aa3c, hose: 0xe0302c, core: 0xd6f6ff, flame: 0x2fa4ff, flame2: 0x1f82ff,
};

// Aufkleber: Vielecke (u nach rechts, v nach oben, 0..1) auf die Fläche j zwischen zwei Loft-Ringen legen, off = Abstand
export function decal(k, A, B, j, polys, o = {}) {
  const pt = (r, i) => {
    const a = r.w / 2, b = r.d / 2, c = r.c;
    const [x, z] = [[a, b - c], [a, c - b], [a - c, -b], [c - a, -b], [-a, c - b], [-a, b - c], [c - a, b], [a - c, b]][i % 8];
    return [x + (r.x ?? 0), r.y, z + (r.z ?? 0)];
  };
  const a = pt(A, j), b = pt(A, j + 1), c = pt(B, j + 1), d = pt(B, j), off = o.off ?? 0.004;
  const e = [0, 1, 2].map((q) => b[q] + c[q] - a[q] - d[q]), f = [0, 1, 2].map((q) => c[q] + d[q] - a[q] - b[q]);
  let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = Math.hypot(...n); n = n.map((v) => v / l);
  for (const p of polys) {
    k.raw(p.map(([u, v]) => [0, 1, 2].map((q) => (a[q] * (1 - u) + b[q] * u) * (1 - v) + (d[q] * (1 - u) + c[q] * u) * v + n[q] * off)), [[p.map((_, i) => i)]], { ink: 0, ...o });
  }
  return k;
}

const M0 = { y: -0.035, w: 0.25, d: 0.19, c: 0.07, z: -0.128 }, M1 = { y: 0.18, w: 0.392, d: 0.28, c: 0.11, z: -0.1 };

function mask(k) {
  k.on('hat').loft([
    { y: -0.05, w: 0.22, d: 0.16, c: 0.055, z: -0.125, col: 'edge' }, { ...M0 }, { ...M1 }, { y: 0.335, w: 0.4, d: 0.285, c: 0.112, z: -0.098 },
    { y: 0.42, w: 0.36, d: 0.25, c: 0.1, z: -0.085 }, { y: 0.468, w: 0.26, d: 0.17, c: 0.066, z: -0.065 },
  ], { col: 'mask', gloss: 1 });
  // Flammen steigen vom Kinn auf
  const lick = (tips) => tips.map(([u0, u1, t, h]) => [[u0, 0.03], [u1, 0.03], [(u1 + t) / 2 + (u1 - u0) * 0.1, h * 0.55], [t, h], [(u0 + t) / 2 - (u1 - u0) * 0.05, h * 0.5]]);
  for (const [j, a, b] of [
    [2, [[0, 0.36, 0.1, 0.72], [0.3, 0.7, 0.5, 0.94], [0.64, 1, 0.9, 0.72]], [[0.04, 0.32, 0.12, 0.42], [0.34, 0.66, 0.5, 0.62], [0.68, 0.96, 0.88, 0.42]]],
    [1, [[0, 0.5, 0.1, 0.9], [0.45, 1, 0.7, 1.0]], [[0.06, 0.42, 0.14, 0.52], [0.5, 0.94, 0.7, 0.62]]],
    [3, [[0, 0.55, 0.3, 1.0], [0.5, 1, 0.9, 0.9]], [[0.06, 0.5, 0.3, 0.62], [0.58, 0.94, 0.86, 0.52]]],
    [0, [[0.4, 1, 0.55, 0.85], [0.05, 0.45, 0.05, 0.6]], [[0.5, 0.94, 0.6, 0.5]]],
    [4, [[0, 0.6, 0.45, 0.85], [0.55, 0.95, 0.95, 0.6]], [[0.06, 0.5, 0.4, 0.5]]],
  ]) {
    decal(k, M0, M1, j, lick(a), { col: 'fire', glow: 0.25, off: 0.004 });
    decal(k, M0, M1, j, lick(b), { col: 'fire2', glow: 0.35, off: 0.0075 });
  }
  // Sichtfenster
  k.box(0.27, 0.125, 0.05, { at: [0, 0.272, -0.24], b: 0.018, col: 'edge', gloss: 1 });
  k.loft([{ y: 0, w: 0.216, d: 0.074, c: 0.01 }, { y: 0.008, w: 0.21, d: 0.068, c: 0.01 }], { at: [0, 0.272, -0.264], rot: [-90, 0, 0], col: 'glass', glow: 0.75, gloss: 1, ink: 0, open: 'bottom' });
  for (const [x, w] of [[-0.062, 0.03], [-0.026, 0.012]]) k.raw([[x, 0.242, -0.2765], [x + w, 0.242, -0.2765], [x + w + 0.028, 0.302, -0.2765], [x + 0.028, 0.302, -0.2765]], [[[3, 2, 1, 0]]], { col: 'shine', glow: 0.8, ink: 0 }); // Spiegelung
  // Scharniere
  k.both((s) => {
    k.cyl(0.05, 0.044, 0.03, { at: [s * 0.208, 0.27, 0.0], rot: [0, 0, -s * 90], n: 8, b: 0.008, col: 'edge', gloss: 1, open: 'bottom' });
    k.cyl(0.024, 0.02, 0.03, { at: [s * 0.23, 0.27, 0.0], rot: [0, 0, -s * 90], n: 6, col: 'fire2', open: 'bottom' });
  });
}

function skull(k) {
  head(k, { eyes: null, nose: null });
  // Augen und offenen Mund sieht man erst, wenn die Maske wegfliegt
  k.on('head').both((s) => k.loft([{ y: 0, w: 0.05, d: 0.06, c: 0.014 }, { y: 0.012, w: 0.044, d: 0.054, c: 0.014 }], { at: [s * 0.072, 0.225, -0.172], rot: [-90, 0, 0], col: 'dark', gloss: 1, ink: 0, open: 'bottom' }));
  k.cyl(0.032, 0.028, 0.014, { at: [0, 0.125, -0.168], rot: [-90, 0, 0], n: 6, col: 'dark', ink: 0, open: 'bottom' });
  // Kopftuch mit Punkten bis in den Nacken, damit der Hinterkopf nie wie ein zweites Gesicht aussieht
  const T = [{ y: 0.262, w: 0.364, d: 0.368, c: 0.11 }, { y: 0.318, w: 0.364, d: 0.368, c: 0.11 }, { y: 0.408, w: 0.302, d: 0.312, c: 0.098 }, { y: 0.45, w: 0.17, d: 0.18, c: 0.06 }];
  const N = [{ y: 0.078, w: 0.284, d: 0.17, c: 0.075, z: 0.062 }, { y: 0.15, w: 0.348, d: 0.2, c: 0.09, z: 0.082 }, { y: 0.268, w: 0.364, d: 0.2, c: 0.092, z: 0.085 }];
  k.loft(T, { col: 'scarf' }); k.loft(N, { col: 'scarf', open: 'top' });
  // Versetztes Raster rund um den Kopf: a = Winkel (180 = hinten), y = Höhe. Absichtlich nicht spiegelgleich.
  const dot = (R, a, y) => {
    const n = Math.max(0, R.findLastIndex((r) => r.y <= y)), A = R[n], B = R[n + 1], v = (y - A.y) / (B.y - A.y), m = (q) => (A[q] ?? 0) * (1 - v) + (B[q] ?? 0) * v;
    const w = m('w') / 2, d = m('d') / 2, c = m('c'), z = m('z'), P = [[w, d - c], [w, c - d], [w - c, -d], [c - w, -d], [-w, c - d], [-w, d - c], [c - w, d], [w - c, d]].map(([x, q]) => [x, q + z]);
    const sx = Math.sin(a * Math.PI / 180), sz = -Math.cos(a * Math.PI / 180), side = (p) => p[0] * sz - p[1] * sx;
    for (let j = 0; j < 8; j++) {
      const p = P[j], q = P[(j + 1) % 8], e = side(p), f = side(q);
      if (e * f > 0 || (p[0] + q[0]) * sx + (p[1] + q[1]) * sz < 0) continue;
      const W = Math.hypot(q[0] - p[0], q[1] - p[1]), H = Math.hypot(B.y - A.y, (A.w - B.w) / 2), g = 0.019 / W, u = Math.min(1 - g, Math.max(g, e / (e - f)));
      return decal(k, A, B, j, [Array.from({ length: 6 }, (_, i) => [u + Math.cos(i * Math.PI / 3) * 0.018 / W, v + Math.sin(i * Math.PI / 3) * 0.018 / H])], { col: 'dot', glow: 0.1 });
    }
  };
  for (const a of [108, 146, 184, 222, 260]) dot(T, a, 0.352);
  for (const a of [127, 203]) dot(T, a, 0.428);
  for (const a of [118, 165, 246]) dot(N, a, 0.212);
  for (const a of [140, 218]) dot(N, a, 0.122);
  k.loft([{ y: 0.253, w: 0.378, d: 0.382, c: 0.114 }, { y: 0.285, w: 0.378, d: 0.382, c: 0.114 }], { col: 'seam' }); // Lederriemen der Maske, hell genug, um von hinten nicht wie ein Visier zu wirken
  k.box(0.076, 0.058, 0.04, { at: [-0.036, 0.186, 0.192], rot: [0, 0, 14], b: 0.016, col: 'scarf' });
  const t = k.swing('head', { at: [-0.036, 0.176, 0.196], dir: [0, -0.8, 0.6], len: 0.14, stiff: 0.06, damp: 0.12, grav: 0.6, max: 40 });
  k.on(t).both((s) => k.plate([[0, 0.02], [s * 0.05, -0.02], [s * 0.085, -0.13], [s * 0.05, -0.115], [s * 0.022, -0.145]], 0.014, { at: [0, 0, 0.02], rot: [-37, 0, 0], col: 'scarf' }));
}

function arms(k) {
  k.both((s, S) => {
    k.on('arm' + S).loft([
      { y: 0.062, w: 0.06, d: 0.07, c: 0.025, x: -s * 0.008 }, { y: 0.034, w: 0.132, d: 0.144, c: 0.046 }, { y: -0.06, w: 0.146, d: 0.154, c: 0.048 },
      { y: -0.2, w: 0.13, d: 0.136, c: 0.042 }, { y: -0.268, w: 0.07, d: 0.074, c: 0.024 },
    ], { col: 'jacket' });
    k.on('fore' + S).loft([{ y: 0.045, w: 0.07, d: 0.074, c: 0.024 }, { y: 0.0, w: 0.112, d: 0.118, c: 0.036 }, { y: -0.06, w: 0.11, d: 0.114, c: 0.036 }], { col: 'jacket' });
    // Stulpe: zum Ellbogen hin weit
    k.loft([{ y: -0.195, w: 0.106, d: 0.11, c: 0.034 }, { y: -0.14, w: 0.12, d: 0.124, c: 0.038 }, { y: -0.06, w: 0.164, d: 0.168, c: 0.052, col: 'seam' }, { y: -0.034, w: 0.176, d: 0.18, c: 0.055, col: 'seam' }], { col: 'leather' });
    k.group({ scale: 1.13 }, () => fist(k, S, 'leather', s));
  });
}

// Becken, Jackensaum und Lederschürze mit geteiltem Schoß: unten je ein Lappen am Oberschenkel, damit sich die Beine frei bewegen
function lower(k) {
  k.on('hips').loft([{ y: -0.115, w: 0.22, d: 0.17, c: 0.05 }, { y: -0.055, w: 0.33, d: 0.24, c: 0.06 }], { col: 'pants', open: 'top' });
  k.loft([{ y: -0.062, w: 0.418, d: 0.31, c: 0.08 }, { y: 0.0, w: 0.396, d: 0.288, c: 0.075 }, { y: 0.056, w: 0.352, d: 0.262, c: 0.066 }, { y: 0.115, w: 0.33, d: 0.24, c: 0.06 }], { col: 'jacket' });
  k.loft([{ y: 0.05, w: 0.37, d: 0.276, c: 0.07 }, { y: 0.094, w: 0.362, d: 0.268, c: 0.068 }, { y: 0.118, w: 0.334, d: 0.244, c: 0.062 }], { col: 'belt', gloss: 0.7 });
  k.loft([{ y: -0.135, w: 0.252, d: 0.06, c: 0.02, z: -0.143, col: 'seam' }, { y: -0.113, w: 0.264, d: 0.06, c: 0.02, z: -0.143 }, { y: 0.0, w: 0.29, d: 0.05, c: 0.018, z: -0.134 }, { y: 0.046, w: 0.28, d: 0.05, c: 0.018, z: -0.125 }], { col: 'leather' });
  k.loft([{ y: 0, w: 0.07, d: 0.056, c: 0.012 }, { y: 0.01, w: 0.058, d: 0.044, c: 0.01 }], { at: [0, 0.074, -0.146], rot: [-90, 0, 0], col: 'brass', gloss: 1, open: 'bottom' });
  k.both((s, S) => {
    k.on('thigh' + S).loft([
      { y: 0.05, w: 0.09, d: 0.11, c: 0.03, x: -s * 0.012 }, { y: 0.0, w: 0.134, d: 0.166, c: 0.045, x: -s * 0.012 }, { y: -0.15, w: 0.144, d: 0.164, c: 0.042 },
      { y: -0.33, w: 0.128, d: 0.14, c: 0.038 }, { y: -0.392, w: 0.085, d: 0.095, c: 0.03 },
    ], { col: 'pants' });
    k.loft([
      { y: -0.03, w: 0.15, d: 0.1, c: 0.035, z: -0.05, x: -s * 0.006 }, { y: -0.13, w: 0.17, d: 0.108, c: 0.036, z: -0.046 }, { y: -0.272, w: 0.178, d: 0.104, c: 0.034, z: -0.042, col: 'seam' }, { y: -0.296, w: 0.18, d: 0.104, c: 0.034, z: -0.042, col: 'seam' },
    ], { col: 'leather' });
    k.on('shin' + S).loft([
      { y: 0.052, w: 0.085, d: 0.095, c: 0.03 }, { y: 0.005, w: 0.124, d: 0.136, c: 0.038 }, { y: -0.12, w: 0.124, d: 0.14, c: 0.04 }, { y: -0.225, w: 0.128, d: 0.14, c: 0.04 }, { y: -0.25, w: 0.11, d: 0.12, c: 0.035 },
    ], { col: 'pants' });
    k.loft([{ y: -0.165, w: 0.136, d: 0.152, c: 0.043 }, { y: -0.12, w: 0.134, d: 0.15, c: 0.043 }], { col: 'strip', gloss: 1, glow: 0.12 });
    foot(k, S, 'boot');
    // Stahlkappe
    k.loft([{ y: -0.07, w: 0.146, d: 0.1, c: 0.046, z: -0.143 }, { y: -0.028, w: 0.144, d: 0.098, c: 0.046, z: -0.14 }, { y: 0.004, w: 0.11, d: 0.05, c: 0.024, z: -0.115 }], { col: 'cap', gloss: 1, open: 'bottom' });
  });
}

function backpack(k) {
  k.on('back');
  // Sauerstoffflasche: blau mit weißer Schulter
  k.group({ at: [0.075, 0, 0.226] }, () => {
    k.loft([{ y: -0.02, r: 0.05 }, { y: -0.005, r: 0.062 }, { y: 0.27, r: 0.062, col: 'gas2' }, { y: 0.32, r: 0.048, col: 'gas2' }, { y: 0.342, r: 0.026, col: 'brass' }, { y: 0.375, r: 0.024, col: 'brass' }], { n: 10, col: 'gas', gloss: 1 });
    for (const y of [0.05, 0.2]) k.loft([{ y, r: 0.067 }, { y: y + 0.026, r: 0.067 }], { n: 10, col: 'dark' });
    k.cyl(0.036, 0.036, 0.018, { at: [0, 0.39, 0], n: 8, col: 'hose', gloss: 0.9 });
  });
  k.loft([{ y: 0.05, w: 0.2, d: 0.05, c: 0.012, x: -0.01, z: 0.165 }, { y: 0.21, w: 0.2, d: 0.05, c: 0.012, x: -0.01, z: 0.165 }], { col: 'dark' }); // Trageplatte
  // Schlauch zum Brenner
  k.tube([[0.07, 0.355, 0.25], [0.01, 0.35, 0.285], [-0.045, 0.25, 0.29], [-0.07, 0.11, 0.27], [-0.11, 0.05, 0.245], [-0.155, 0.08, 0.22], [-0.16, 0.16, 0.205]], 0.013, { n: 5, col: 'hose', gloss: 0.9 });
  // Brenner im Holster: Griff, abgewinkelte Düse, kleine Flamme, die im Fahrtwind flackert
  k.loft([{ y: 0.12, r: 0.018 }, { y: 0.14, r: 0.026 }, { y: 0.33, r: 0.024 }, { y: 0.35, r: 0.014 }], { at: [-0.162, 0, 0.2], n: 6, col: 'dark' });
  k.loft([{ y: 0.15, w: 0.066, d: 0.066, c: 0.016 }, { y: 0.25, w: 0.072, d: 0.072, c: 0.018 }], { at: [-0.162, 0, 0.196], col: 'leather' });
  k.tube([[-0.162, 0.34, 0.2], [-0.165, 0.43, 0.2], [-0.195, 0.47, 0.2], [-0.235, 0.488, 0.2]], 0.012, { n: 5, col: 'brass', gloss: 1 });
  k.cyl(0.018, 0.026, 0.05, { at: [-0.25, 0.495, 0.2], rot: [0, 0, 68], n: 6, b: 0.005, col: 'edge', gloss: 1 });
  const f = k.swing('back', { at: [-0.268, 0.502, 0.2], dir: [-0.25, 1, 0], len: 0.13, stiff: 0.2, damp: 0.2, grav: -0.9, max: 70 });
  k.on(f).loft([
    { y: -0.018, r: 0.012, col: 'core' }, { y: 0.012, r: 0.036, x: -0.004, col: 'core' }, { y: 0.05, r: 0.044, x: -0.012, col: 'flame' }, { y: 0.1, r: 0.03, x: -0.03, col: 'flame' },
    { y: 0.145, r: 0.014, x: -0.034, col: 'flame2' }, { y: 0.195, r: 0.002, x: -0.026 },
  ], { n: 6, col: 'flame', glow: 1, ink: 0 });
  k.loft([{ y: 0.03, r: 0.022 }, { y: 0.075, r: 0.018, x: 0.028 }, { y: 0.125, r: 0.002, x: 0.03 }], { n: 5, col: 'flame', glow: 1, ink: 0, open: 'bottom' });
}

export default {
  id: 'welder', name: 'Funken-Ferdi', text: 'Nicht in die Flamme gucken. Ups, zu spät.', color: 0xc9541a, pal,
  arm: { sleeve: 0xcc5c14, glove: pal.leather, accent: pal.fire2 },
  build(k) {
    k.on('chest').loft([{ y: -0.07, w: 0.24, d: 0.18, c: 0.06 }, { y: 0.004, w: 0.31, d: 0.23, c: 0.075 }], { col: 'jacket' });
    k.loft([{ y: 0.43, w: 0.292, d: 0.24, c: 0.074 }, { y: 0.475, w: 0.27, d: 0.23, c: 0.074, col: 'jacket2' }, { y: 0.51, w: 0.25, d: 0.216, c: 0.07, col: 'jacket2' }], { col: 'jacket' });
    vest(k); lower(k); arms(k);
    skull(k); mask(k); backpack(k);
    for (const f of k.faces) if (f.col === pal.jacket || f.col === pal.jacket2) f.glow = 0.25; // dunkler Grundton plus Leuchten: bleibt in der Sonne orange statt containerrot
  },
};
