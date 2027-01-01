// Böller-Björn: Silvester auf zwei Beinen. Ringelhut mit Bommel, Sternenbrille, roter Bart, Konfettijacke, Raketen in der Sektflasche.
import { vest, fist, foot } from './worker.js';
import { decal } from './welder.js';

const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec, dark: 0x23242c, skin: 0xf4bc94, nose: 0xff7a66, beard: 0xc6660a, beard2: 0xa24e08, mouth: 0x6a1420, teeth: 0xffffff,
  jacket: 0x4636a0, pants: 0xe03f8c, shoe: 0xf2f2ee, sole: 0x25c8e8,
  hat1: 0xff3f8e, hat2: 0xffffff, hat3: 0x25c8e8, pom: 0xffd12e, star: 0xffc21a, lens: 0x2a1650, glint: 0xff7ac0,
  c1: 0xff4f9a, c2: 0x35d8f0, c3: 0xffd12e, c4: 0x7ee05a, c5: 0xffffff,
  bow: 0x25c8e8, sash: 0x25c8e8, glass: 0x2f9e52, foil: 0xf0c04a, label: 0xfff3d6, stick: 0xe0b878,
  r1: 0xf0322e, r2: 0x2a86f0, r3: 0x9a4fe0, fuse: 0xffe9b0, spark: 0xff7a00, spark2: 0xffe14a,
};
const CONF = ['c1', 'c2', 'c3', 'c4', 'c5'];

const star = (r, q = 0.48, n = 5) => Array.from({ length: n * 2 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / n, d = i % 2 ? r * q : r; return [Math.cos(a) * d, Math.sin(a) * d]; });
// Flacher Stern nur von vorn (dir -1) oder hinten (dir 1)
const flat = (k, r, q, dir, o) => k.raw([[0, 0, 0], ...star(r, q).map(([x, y]) => [x, y, 0])], Array.from({ length: 10 }, (_, i) => [dir > 0 ? [0, i + 1, (i + 1) % 10 + 1] : [0, (i + 1) % 10 + 1, i + 1]]), { ink: 0, ...o });

// Konfetti: kleine Rauten auf die Flächen eines Lofts streuen, immer gleich verteilt
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function confetti(k, A, B, sides, n, r = 0.017) {
  let c = Math.floor(rnd() * 5);
  for (const j of sides) for (let i = 0; i < n; i++) {
    const wide = j % 2 ? A.c * 1.4 : j % 4 === 2 ? A.w - 2 * A.c : A.d - 2 * A.c, ru = Math.min(0.42, r / wide), rv = r / Math.abs(B.y - A.y);
    const u = 0.5 + (rnd() - 0.5) * 2 * (0.5 - ru), v = rv + (1 - 2 * rv) * (i + 0.2 + 0.6 * rnd()) / n;
    decal(k, A, B, j, [[[u - ru, v], [u, v - rv], [u + ru, v], [u, v + rv]]], { col: CONF[c++ % 5], glow: 0.15, off: 0.004 });
  }
}

function head(k) {
  k.on('head').loft([{ y: -0.02, w: 0.14, d: 0.14, c: 0.04 }, { y: 0.07, w: 0.14, d: 0.14, c: 0.04 }], { col: 'skin', open: true });
  k.loft([
    { y: 0.045, w: 0.2, d: 0.21, c: 0.06, z: -0.012 }, { y: 0.085, w: 0.29, d: 0.3, c: 0.085, z: -0.01 }, { y: 0.17, w: 0.342, d: 0.35, c: 0.1 },
    { y: 0.33, w: 0.345, d: 0.35, c: 0.105 },
  ], { col: 'skin', open: 'top' });
  // Haare hinten, Schopf oben
  k.loft([{ y: 0.075, w: 0.28, d: 0.16, c: 0.075, z: 0.095 }, { y: 0.16, w: 0.368, d: 0.19, c: 0.09, z: 0.095 }, { y: 0.32, w: 0.374, d: 0.195, c: 0.095, z: 0.095 }], { col: 'beard', open: 'top' });
  k.loft([{ y: 0.302, w: 0.376, d: 0.376, c: 0.11 }, { y: 0.345, w: 0.362, d: 0.366, c: 0.112 }, { y: 0.408, w: 0.27, d: 0.28, c: 0.095 }], { col: 'beard' });
  // Vollbart bis zu den Koteletten
  k.loft([
    { y: -0.04, w: 0.1, d: 0.07, c: 0.03, z: -0.165 }, { y: 0.0, w: 0.23, d: 0.14, c: 0.05, z: -0.15 }, { y: 0.065, w: 0.34, d: 0.24, c: 0.08, z: -0.105 }, { y: 0.14, w: 0.376, d: 0.32, c: 0.095, z: -0.05 },
    { y: 0.19, w: 0.37, d: 0.16, c: 0.04, z: -0.035 }, { y: 0.25, w: 0.362, d: 0.06, c: 0.015, z: -0.02 },
  ], { col: 'beard' });
  // ein paar Schnipsel hängen im Bart
  for (const [j, u, v, c] of [[2, 0.12, 0.35, 'c2'], [2, 0.86, 0.62, 'c3'], [1, 0.45, 0.55, 'c1'], [3, 0.4, 0.3, 'c4'], [3, 0.75, 0.75, 'c5']]) decal(k, { y: 0.0, w: 0.23, d: 0.14, c: 0.05, z: -0.15 }, { y: 0.065, w: 0.34, d: 0.24, c: 0.08, z: -0.105 }, j, [[[u - 0.09, v], [u, v - 0.2], [u + 0.09, v], [u, v + 0.2]]], { col: c, glow: 0.15 });
  k.both((s) => {
    k.loft([{ y: 0.0, w: 0.04, d: 0.05, c: 0.012 }, { y: 0.055, w: 0.056, d: 0.054, c: 0.018 }, { y: 0.125, w: 0.012, d: 0.014, c: 0.004, x: 0.026 * -s }], { at: [s * 0.004, 0.148, -0.208], rot: [0, 0, s * -74], col: 'beard2' });
    k.loft([{ y: 0, w: 0.05, d: 0.075, c: 0.018 }, { y: 0.028, w: 0.036, d: 0.058, c: 0.014 }], { at: [s * 0.172, 0.235, 0.012], rot: [0, 0, -s * 90], col: 'skin', open: 'bottom' });
  });
  // Lachen und rote Nase
  k.loft([{ y: 0, w: 0.118, d: 0.062, c: 0.024 }, { y: 0.03, w: 0.108, d: 0.054, c: 0.022 }], { at: [0, 0.09, -0.204], rot: [-90, 0, 0], col: 'mouth', ink: 0.4, open: 'bottom' });
  k.raw([[-0.046, 0.094, -0.2375], [0.046, 0.094, -0.2375], [0.05, 0.111, -0.2375], [-0.05, 0.111, -0.2375]], [[[3, 2, 1, 0]]], { col: 'teeth', glow: 0.2, ink: 0 });
  k.loft([{ y: 0, w: 0.07, d: 0.066, c: 0.022 }, { y: 0.04, w: 0.056, d: 0.05, c: 0.018 }], { at: [0, 0.196, -0.176], rot: [-90, 0, 0], col: 'nose', open: 'bottom' });
  // Sternenbrille
  k.both((s) => {
    k.group({ at: [s * 0.102, 0.266, -0.21], rot: [0, -s * 14, s * -6] }, () => {
      k.plate(star(0.116), 0.024, { col: 'star', gloss: 1, glow: 0.25, bev: 0.006 });
      flat(k, 0.076, 0.52, -1, { at: [0, 0, -0.0165], col: 'lens', gloss: 1 });
      k.raw([[-0.034, 0.004, -0.0205], [-0.02, 0.004, -0.0205], [0.0, 0.032, -0.0205], [-0.014, 0.032, -0.0205]], [[[3, 2, 1, 0]]], { col: 'glint', glow: 0.7, ink: 0 });
    });
    k.tube([[s * 0.19, 0.266, -0.19], [s * 0.187, 0.262, 0.0]], 0.012, { n: 4, col: 'star', gloss: 1, glow: 0.2 });
  });
  k.tube([[-0.05, 0.268, -0.216], [0.05, 0.268, -0.216]], 0.012, { n: 4, col: 'star', gloss: 1, glow: 0.2 });
}

function hat(k) {
  // Kegel mit gedrehten Streifen: jeder Ring sitzt ein Stück weiter, die Farbe läuft an der Fläche hoch
  const R = [[-0.03, 0.166], [0.038, 0.13], [0.1, 0.093], [0.157, 0.058], [0.212, 0.023]], n = 12, V = [], F = [];
  R.forEach(([y, r], i) => { for (let j = 0; j < n; j++) { const a = (j / n + i * 0.055) * Math.PI * 2; V.push([Math.cos(a) * r, y, -Math.sin(a) * r]); } });
  for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < n; j++) F.push([[i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j], ['hat1', 'hat2', 'hat3', 'hat2'][j % 4]]);
  F.push([Array.from({ length: n }, (_, j) => 4 * n + j), 'hat1']);
  k.on('hat').group({ at: [0.022, 0.398, 0.004], rot: [5, 0, -15] }, () => {
    k.raw(V, F, { gloss: 0.9, glow: 0.05 });
    k.loft([{ y: -0.038, r: 0.166 }, { y: -0.018, r: 0.184 }, { y: 0.004, r: 0.176 }, { y: 0.018, r: 0.15 }], { n: 12, col: 'pom', gloss: 0.5, glow: 0.1 });
  });
  const p = k.swing('hat', { at: [0.076, 0.598, 0.022], dir: [0.26, 0.96, 0.08], len: 0.07, stiff: 0.3, damp: 0.1, grav: 0.5, max: 45 });
  k.on(p).ball(0.048, 0.048, 0.048, { at: [0.005, 0.024, 0.002], n: 8, m: 4, col: 'pom', gloss: 0.3, glow: 0.15 });
}

function body(k) {
  k.on('chest').loft([{ y: -0.07, w: 0.24, d: 0.18, c: 0.06 }, { y: 0.004, w: 0.31, d: 0.23, c: 0.075 }], { col: 'jacket' });
  k.loft([{ y: 0.43, w: 0.292, d: 0.24, c: 0.074 }, { y: 0.475, w: 0.262, d: 0.224, c: 0.072 }, { y: 0.495, w: 0.23, d: 0.2, c: 0.066 }], { col: 'hat2' });
  vest(k);
  // Glitzerfliege
  k.group({ at: [0, 0.41, -0.17], rot: [-20, 0, 0] }, () => {
    k.both((s) => k.loft([{ y: 0.0, w: 0.04, d: 0.03, c: 0.008 }, { y: 0.095, w: 0.115, d: 0.05, c: 0.014 }, { y: 0.108, w: 0.1, d: 0.036, c: 0.01 }], { rot: [0, 0, -s * 90], col: 'bow', gloss: 1, glow: 0.25 }));
    for (const [x, y, c] of [[-0.082, 0.024, 'c5'], [-0.05, -0.012, 'c3'], [-0.088, -0.03, 'c1'], [0.082, 0.03, 'c3'], [0.052, 0.008, 'c5'], [0.086, -0.022, 'c1']]) k.raw([[x - 0.011, y, 0], [x, y - 0.013, 0], [x + 0.011, y, 0], [x, y + 0.013, 0]], [[[3, 2, 1, 0]]], { at: [0, 0, -0.0145 - Math.abs(x) * 0.17], col: c, glow: 0.6, ink: 0 }); // Glitzer
    k.loft([{ y: -0.026, w: 0.044, d: 0.05, c: 0.012 }, { y: 0.026, w: 0.044, d: 0.05, c: 0.012 }], { col: 'c1', gloss: 1, glow: 0.2 });
  });
  // Jackenschoß
  const A = { y: -0.075, w: 0.424, d: 0.316, c: 0.08 }, B = { y: 0.05, w: 0.356, d: 0.266, c: 0.066 };
  k.on('hips').loft([{ y: -0.115, w: 0.22, d: 0.17, c: 0.05 }, { y: -0.055, w: 0.33, d: 0.24, c: 0.06 }], { col: 'pants', open: 'top' });
  k.loft([A, B, { y: 0.115, w: 0.335, d: 0.245, c: 0.062 }], { col: 'jacket' });
  confetti(k, A, B, [0, 1, 2, 3, 4, 5, 6, 7], 2);
  k.loft([{ y: 0.052, w: 0.37, d: 0.276, c: 0.07 }, { y: 0.094, w: 0.362, d: 0.268, c: 0.068 }, { y: 0.119, w: 0.338, d: 0.248, c: 0.063 }], { col: 'sash', gloss: 0.9 });
}

function limbs(k) {
  k.both((s, S) => {
    const a = { y: -0.03, w: 0.146, d: 0.154, c: 0.047 }, b = { y: -0.2, w: 0.132, d: 0.138, c: 0.042 }, c = { y: -0.005, w: 0.118, d: 0.124, c: 0.038 }, d = { y: -0.13, w: 0.114, d: 0.118, c: 0.036 };
    k.on('arm' + S).loft([{ y: 0.062, w: 0.06, d: 0.07, c: 0.025, x: -s * 0.008 }, { y: 0.034, w: 0.13, d: 0.142, c: 0.046 }, a, b, { y: -0.268, w: 0.07, d: 0.074, c: 0.024 }], { col: 'jacket' });
    confetti(k, b, a, [0, 2, 4, 6], 2);
    k.on('fore' + S).loft([{ y: 0.045, w: 0.07, d: 0.074, c: 0.024 }, c, d], { col: 'jacket' });
    confetti(k, d, c, [0, 2, 4, 6], 2);
    k.loft([{ y: -0.19, w: 0.102, d: 0.106, c: 0.032 }, { y: -0.128, w: 0.124, d: 0.128, c: 0.04 }], { col: 'hat2' });
    fist(k, S, 'skin', s);
    k.on('thigh' + S).loft([
      { y: 0.05, w: 0.09, d: 0.11, c: 0.03, x: -s * 0.012 }, { y: 0.0, w: 0.134, d: 0.166, c: 0.045, x: -s * 0.012 }, { y: -0.15, w: 0.146, d: 0.166, c: 0.042 }, { y: -0.33, w: 0.13, d: 0.142, c: 0.038 }, { y: -0.392, w: 0.085, d: 0.095, c: 0.03 },
    ], { col: 'pants' });
    k.on('shin' + S).loft([
      { y: 0.052, w: 0.085, d: 0.095, c: 0.03 }, { y: 0.005, w: 0.126, d: 0.138, c: 0.038 }, { y: -0.13, w: 0.126, d: 0.142, c: 0.04 }, { y: -0.225, w: 0.134, d: 0.148, c: 0.042 }, { y: -0.24, w: 0.11, d: 0.12, c: 0.035 },
    ], { col: 'pants' });
    k.loft([{ y: -0.165, w: 0.138, d: 0.154, c: 0.043 }, { y: -0.12, w: 0.136, d: 0.152, c: 0.043 }], { col: 'strip', gloss: 1, glow: 0.12 });
    foot(k, S, 'shoe', 'sole');
  });
}

// Funke: spitzer Achtflächner, abwechselnd orange und gelb
function spark(k, at, r) {
  k.raw([[0, -r, 0], [r, 0, 0], [0, 0, -r], [-r, 0, 0], [0, 0, r], [0, r, 0]], [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]].map((f, i) => [f, i % 2 ^ (i > 3) ? 'spark' : 'spark2']), { at, rot: [0, 0, 12], glow: 0.7, ink: 0.5 });
}

function rockets(k) {
  // Drei Raketen in der Sektflasche, wie es sich gehört
  k.on('back').group({ at: [0, 0.02, 0.212] }, () => {
    k.loft([{ y: 0.0, r: 0.052 }, { y: 0.012, r: 0.062 }, { y: 0.15, r: 0.062 }, { y: 0.215, r: 0.031, col: 'foil' }, { y: 0.29, r: 0.029, col: 'foil' }, { y: 0.292, r: 0.036, col: 'foil' }, { y: 0.318, r: 0.034, col: 'foil' }], { n: 10, col: 'glass', gloss: 1, glow: 0.08 });
    k.loft([{ y: 0.035, r: 0.066 }, { y: 0.125, r: 0.066 }], { n: 10, col: 'label', open: true });
    flat(k, 0.034, 0.48, 1, { at: [0, 0.08, 0.0675], col: 'c1' });
  });
  for (const [x, z, a, len, c, c2] of [[-0.012, 0.21, 23, 0.285, 'r1', 'c5'], [0.0, 0.222, 2, 0.36, 'r3', 'c3'], [0.012, 0.21, -23, 0.285, 'r2', 'c3']]) {
    k.group({ at: [x, 0.28, z], rot: [5, 0, a] }, () => {
      const b = len - 0.13, o = { at: [0, b, 0.034], n: 8, gloss: 0.9, glow: 0.12 };
      k.tube([[0, -0.03, 0], [0, len, 0]], 0.009, { n: 4, col: 'stick', ink: 0.6 });
      k.loft([{ y: 0, r: 0.043 }, { y: 0.055, r: 0.043, col: c2 }, { y: 0.095, r: 0.043 }, { y: 0.16, r: 0.043 }], { ...o, col: c, open: 'top' });
      k.loft([{ y: 0.155, r: 0.06 }, { y: 0.268, r: 0.003 }], { ...o, col: c2 });
      k.tube([[0, b + 0.01, 0.036], [0.014, b - 0.03, 0.05], [0.0, b - 0.055, 0.062]], 0.007, { n: 3, col: 'fuse', ink: 0.4 });
      spark(k, [0, b - 0.066, 0.066], 0.034);
    });
  }
}

export default {
  id: 'firework', name: 'Böller-Björn', text: 'Hat noch alle zehn Finger. Bis Mitternacht.', color: 0xff4f9a, pal,
  arm: { sleeve: pal.jacket, glove: pal.skin, accent: pal.c1 },
  build(k) {
    seed = 7; body(k); limbs(k); head(k); hat(k); rockets(k);
    // Leuchten je Farbe: Bart mit dunklem Grundton, damit die Sonne ihn nicht ausbleicht, Haut und rote Nase hellen das Gesicht im Schatten auf
    const lift = new Map([[pal.beard, 0.2], [pal.beard2, 0.2], [pal.skin, 0.14], [pal.nose, 0.4]]);
    for (const f of k.faces) f.glow = lift.get(f.col) ?? f.glow;
  },
};
