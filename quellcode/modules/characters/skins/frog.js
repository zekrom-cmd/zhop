// Quaksalber: ein Frosch im Arztkittel mit Stirnspiegel, flatternden Kittelschößen und einem Fläschchen Wundermittel.
import { torso, vest } from './worker.js';

const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec, frog: 0x40983e, deep: 0x26692c, belly: 0xf1eec2, mouth: 0x7d1f33, tongue: 0xff7f94, coat: 0xf3f6f4, fold: 0xc6d2d8, white: 0xfffdf6, dark: 0x1d2320,
  foot: 0xff8b2e, tube: 0x2b3440, silver: 0xb4c8d6, sky: 0x8fd0f2, belt: 0x5a3a22, brew: 0xe04ad0, glass: 0xf3b8ec, cork: 0xb98350,
};

// Freie Form: Ringe aus gleich vielen Punkten [x, y, z]. paint(seite, band) => [farbe, extras], -1 Anfang, -2 Ende. Dreht sich selbst nach außen
function hull(k, rings, paint, o = {}) {
  const n = rings[0].length, L = rings.length, F = [], V = rings.flat();
  for (let i = 0; i + 1 < L; i++) for (let j = 0; j < n; j++) { const q = (j + 1) % n; F.push([[i * n + j, i * n + q, (i + 1) * n + q, (i + 1) * n + j], ...paint(j, i)]); }
  F.push([Array.from({ length: n }, (_, j) => (n - j) % n), ...paint(-1, -1)], [Array.from({ length: n }, (_, j) => (L - 1) * n + j), ...paint(-2, -2)]);
  let vol = 0;
  for (const [f] of F) for (let i = 1; i + 1 < f.length; i++) { const [a, b, c] = [V[f[0]], V[f[i]], V[f[i + 1]]]; vol += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  if (vol < 0) for (const f of F) f[0].reverse();
  k.raw(V, F, o);
}

function disc(k, rx, ry, h, at, yaw, o) {
  k.loft([{ y: 0, rx, rz: ry }, { y: h * 0.55, rx, rz: ry }, { y: h, rx: rx * 0.78, rz: ry * 0.8 }], { n: 10, open: 'bottom', ...o, at, rot: [-90 + (o.tilt ?? 0), yaw, 0] });
}

// Dunkler Fleck, Mitte p auf der Haut, n = Richtung nach außen
function spot(k, p, [x, y, z], r) {
  k.cyl(r, r * 0.76, 0.01, { at: p, rot: [Math.acos(y / Math.hypot(x, y, z)) * 180 / Math.PI, Math.atan2(x, z) * 180 / Math.PI, 0], n: 7, open: 'bottom', col: 'deep', ink: 0 });
}

export default {
  id: 'frog', name: 'Quaksalber', text: 'Der Nächste, bitte! Tut nur kurz weh.', color: 0x40983e, pal,
  arm: { sleeve: pal.coat, glove: pal.frog, accent: pal.foot },
  build(k) {
    torso(k, { col: 'coat' }); vest(k, { zip: false });

    /* Kopf: breit und flach, Maul vorn weit offen, Mundwinkel hoch */
    const front = (a) => a >= 0 && a <= 180, jaw = (a) => (front(a) ? 'belly' : 'frog'), gap = (a) => (front(a) ? 'mouth' : 'frog');
    k.on('head').loft([{ y: -0.055, w: 0.25, d: 0.21, c: 0.07 }, { y: -0.01, w: 0.31, d: 0.27, c: 0.09 }, { y: 0.05, w: 0.33, d: 0.29, c: 0.1 }], { col: jaw });
    const low = { sz: 0.27, sx: 0.05 }, up = { sz: 0.1, sx: 0.05 };
    k.loft([
      { y: 0.018, w: 0.27, d: 0.24, c: 0.09, z: 0.01, col: jaw }, { y: 0.06, w: 0.43, d: 0.38, c: 0.14, sz: 0.14, col: jaw }, { y: 0.128, w: 0.478, d: 0.43, c: 0.155, ...low, col: jaw },
      { y: 0.134, w: 0.442, d: 0.392, c: 0.14, z: 0.018, ...low, col: gap }, { y: 0.158, w: 0.442, d: 0.392, c: 0.14, z: 0.018, ...up, col: 'frog' },
      { y: 0.162, w: 0.484, d: 0.44, c: 0.155, ...up }, { y: 0.21, w: 0.474, d: 0.424, c: 0.152, z: 0.004, sz: 0.1 }, { y: 0.275, w: 0.40, d: 0.35, c: 0.13, z: 0.018, sz: 0.1 }, { y: 0.315, w: 0.27, d: 0.24, c: 0.09, z: 0.03, sz: 0.1 },
    ], { col: 'frog', bottom: 'belly' });
    k.both((s) => k.box(0.02, 0.014, 0.012, { at: [s * 0.036, 0.212, -0.203], b: 0, col: 'deep', ink: 0 }));

    for (const [x, y, z, r] of [[-0.09, 0.132, 0.2, 0.034], [-0.03, 0.105, 0.194, 0.02], [0.075, 0.14, 0.206, 0.026]]) spot(k, [x, y, z], [x * 0.3, -0.25, 1], r);
    spot(k, [0.045, 0.322, 0.075], [0, 1, 0], 0.036); spot(k, [-0.035, 0.319, 0.035], [0, 1, 0], 0.024);

    // Glubschaugen unter grünen Lidern. Etwas irre: die Pupillen sind verschieden groß
    k.both((s) => {
      k.group({ at: [s * 0.13, 0.348, -0.03], rot: [-86, s * -10, 0] }, () => k.loft([
        { y: -0.085, r: 0.035 }, { y: -0.05, r: 0.075 }, { y: 0.0, r: 0.092 }, { y: 0.034, r: 0.091 }, { y: 0.042, r: 0.077, col: 'white', gloss: 1, glow: 0.1 }, { y: 0.066, r: 0.065, col: 'white', gloss: 1, glow: 0.1 }, { y: 0.082, r: 0.045 },
      ], { n: 10, col: 'frog' }));
      const p = s < 0 ? 1.2 : 0.85, yaw = s * -10, x = s * 0.143 - s * 0.006, z = -0.113;
      disc(k, 0.044 * p, 0.034 * p, 0.012, [x, 0.352, z + 0.004], yaw, { tilt: 4, col: 'dark', gloss: 0.2, ink: 0 });
      k.box(0.017, 0.017, 0.006, { at: [x - 0.016, 0.364, z - 0.008], b: 0, col: 'white', glow: 0.6, ink: 0 });
    });

    /* Zunge flattert im Fahrtwind aus dem Mundwinkel */
    k.on(k.swing('head', { at: [0.155, 0.108, -0.15], dir: [0.62, -0.68, -0.38], len: 0.16, stiff: 0.24, damp: 0.09, grav: 0.8, max: 72 }));
    k.group({ rot: [0, -58, 0] }, () => k.loft([{ y: -0.18, w: 0.04, d: 0.014, c: 0.006 }, { y: -0.155, w: 0.074, d: 0.02, c: 0.008 }, { y: -0.06, w: 0.07, d: 0.022, c: 0.008 }, { y: 0.04, w: 0.05, d: 0.018, c: 0.007 }], { rot: [46.9, 0, 0], col: 'tongue', gloss: 0.8 }));

    /* Stirnspiegel */
    k.on('hat').loft([{ y: 0.268, w: 0.424, d: 0.372, c: 0.138, z: 0.016, sz: 0.1 }, { y: 0.286, w: 0.408, d: 0.356, c: 0.134, z: 0.018, sz: 0.1 }], { col: 'fold', gloss: 0.3 });
    k.group({ at: [0, 0.318, -0.176], rot: [-24, 0, 0] }, () => {
      k.cyl(0.054, 0.06, 0.024, { rot: [-90, 0, 0], n: 12, b: 0.006, col: 'silver', gloss: 1 });
      k.cyl(0.046, 0.046, 0.006, { at: [0, 0, -0.0125], rot: [-90, 0, 0], n: 12, col: 'sky', gloss: 1, glow: 0.2, ink: 0 });
      for (const [x, w, h] of [[0.012, 0.016, 0.058], [-0.012, 0.007, 0.05]]) k.box(w, h, 0.005, { at: [x, 0.002 + x * 0.6, -0.017], rot: [0, 0, -38], b: 0, col: 'white', glow: 0.5, ink: 0 });
    });

    /* Kittel: Ärmel und zwei Schöße, die um die Seite herumreichen */
    k.on('hips').loft([
      { y: -0.09, w: 0.2, d: 0.13, c: 0.045, ink: 0 }, { y: -0.03, w: 0.336, d: 0.222, c: 0.072, ink: 0 }, { y: 0.06, w: 0.36, d: 0.262, c: 0.08, col: 'belt' }, { y: 0.115, w: 0.31, d: 0.225, c: 0.07 },
    ], { col: 'frog' });
    k.loft([{ y: 0.042, w: 0.376, d: 0.28, c: 0.083 }, { y: 0.095, w: 0.36, d: 0.262, c: 0.078 }], { col: 'belt', gloss: 0.7 });
    const U = [[0.216, -0.07], [0.212, 0.1], [0.13, 0.17], [-0.13, 0.17], [-0.212, 0.1], [-0.216, -0.07], [-0.18, -0.07], [-0.176, 0.08], [-0.115, 0.13], [0.115, 0.13], [0.176, 0.08], [0.18, -0.07]];
    hull(k, [[0.0, 1], [0.107, 0.9]].map(([y, m]) => U.map(([x, z]) => [x * m, y, z * m])), () => ['coat']);
    k.loft([{ y: 0.04, w: 0.07, d: 0.014, c: 0.004 }, { y: 0.1, w: 0.07, d: 0.014, c: 0.004 }], { at: [0, 0, -0.142], rot: [-10, 0, 0], col: 'silver', gloss: 1 });
    k.both((s, S) => {
      const at = [s * 0.1, 0.03, 0.11], A = [[0.004, 0.172, 1], [0.13, 0.172, 0.95], [0.214, 0.1, 0.78], [0.224, -0.05, 0.42], [0.202, -0.05, 0.42], [0.192, 0.09, 0.78], [0.12, 0.15, 0.95], [0.004, 0.15, 1]];
      const ring = (y, m) => A.map(([x, z, h]) => { const d = (y - 0.03) * h; return [s * x * m - at[0], 0.03 + d - at[1], z * m - Math.min(0, d) * 0.14 - at[2]]; }); // nach unten ausgestellt, Platz für das Bein
      k.on(k.swing('hips', { at, dir: [0, -1, 0.06], len: 0.26, stiff: 0.2, damp: 0.09, grav: 0.2, max: 24 }));
      hull(k, [ring(-0.312, 1.11), ring(-0.15, 1.066), ring(0.06, 1)], () => ['coat']);

      k.on('arm' + S).loft([
        { y: 0.062, w: 0.06, d: 0.07, c: 0.025, x: -s * 0.008 }, { y: 0.034, w: 0.126, d: 0.136, c: 0.045 }, { y: -0.05, w: 0.142, d: 0.15, c: 0.047 }, { y: -0.22, w: 0.12, d: 0.126, c: 0.04 }, { y: -0.27, w: 0.068, d: 0.072, c: 0.022 },
      ], { col: 'coat' });
      k.on('fore' + S).loft([{ y: 0.036, w: 0.07, d: 0.074, c: 0.022 }, { y: 0.004, w: 0.12, d: 0.126, c: 0.038 }, { y: -0.12, w: 0.13, d: 0.136, c: 0.042, col: 'fold' }, { y: -0.165, w: 0.136, d: 0.142, c: 0.044 }, { y: -0.175, w: 0.09, d: 0.094, c: 0.03 }], { col: 'coat' });
      k.on('hand' + S).loft([{ y: 0.06, w: 0.08, d: 0.084, c: 0.026 }, { y: 0.0, w: 0.112, d: 0.118, c: 0.036 }, { y: -0.08, w: 0.118, d: 0.126, c: 0.036 }, { y: -0.115, w: 0.08, d: 0.09, c: 0.026 }], { col: 'frog' });
      k.loft([{ y: 0.035, r: 0.016 }, { y: 0.01, r: 0.026 }, { y: -0.035, r: 0.024 }], { n: 6, at: [-s * 0.058, -0.045, 0.026], rot: [18, 0, s * 12], col: 'frog' });

      /* Froschbeine */
      k.on('thigh' + S).loft([
        { y: 0.07, w: 0.14, d: 0.16, c: 0.05 }, { y: 0.0, w: 0.2, d: 0.236, c: 0.062, x: -s * 0.014 }, { y: -0.06, w: 0.206, d: 0.244, c: 0.064, x: -s * 0.014 }, { y: -0.16, w: 0.192, d: 0.224, c: 0.062, x: -s * 0.004 }, { y: -0.33, w: 0.13, d: 0.144, c: 0.042 }, { y: -0.395, w: 0.085, d: 0.095, c: 0.03 },
      ], { col: 'frog' });
      // Flecken [x, y, z, richtung, größe], links und rechts verschieden
      for (const [x, y, z, n, r] of s < 0 ? [[0.061, -0.13, -0.086, [0.7, -0.05, -0.7], 0.04], [0.012, -0.2, -0.105, [0, -0.2, -1], 0.024], [0.084, -0.2, 0.01, [1, -0.16, 0], 0.03]]
        : [[0.054, -0.235, -0.073, [0.7, -0.16, -0.7], 0.036], [0.022, -0.15, -0.113, [0, -0.1, -1], 0.024], [0.091, -0.14, 0.03, [1, -0.05, 0], 0.032]]) spot(k, [s * x, y, z], [s * n[0], n[1], n[2]], r);
      k.on('shin' + S).loft([
        { y: 0.05, w: 0.09, d: 0.1, c: 0.03 }, { y: 0.01, w: 0.128, d: 0.14, c: 0.04 }, { y: -0.1, w: 0.124, d: 0.142, c: 0.04 }, { y: -0.225, w: 0.09, d: 0.098, c: 0.03 }, { y: -0.285, w: 0.098, d: 0.106, c: 0.032 },
      ], { col: 'frog' });
      if (s < 0) spot(k, [-0.047, -0.115, -0.054], [-0.7, -0.15, -0.7], 0.026); else spot(k, [0.05, -0.07, -0.052], [0.7, 0, -0.7], 0.022);
      // Schwimmfüße: flach, drei lange Zehen, dazwischen Häute. Oben rund am Knöchel
      const P = [[-0.028, -0.262], [-0.03, -0.2], [-0.058, -0.158], [-0.092, -0.196], [-0.128, -0.176], [-0.07, 0.02], [-0.04, 0.095], [0.04, 0.095], [0.074, 0.02], [0.178, -0.144], [0.15, -0.178], [0.082, -0.156], [0.03, -0.2], [0.028, -0.262]];
      const Q = P.map((_, i) => { const w = (270 - 360 * (i + 0.5) / 14) * Math.PI / 180; return [Math.cos(w), Math.sin(w)]; });
      const web = (y, m) => P.map(([x, z]) => [s * x * m, y, -0.04 + (z + 0.04) * m]), leg = (y, rx, rz, z0) => Q.map(([x, z]) => [s * x * rx, y, z0 + z * rz]);
      k.on('foot' + S);
      hull(k, [web(-0.099, 0.95), web(-0.08, 1), web(-0.058, 0.93), leg(-0.026, 0.075, 0.1, -0.02), leg(0.03, 0.058, 0.064, 0.008), leg(0.045, 0.05, 0.055, 0.008)], () => ['foot']);
    });

    /* Stethoskop */
    k.on('chest').tube([[-0.078, 0.23, -0.17], [-0.082, 0.33, -0.176], [-0.108, 0.42, -0.142], [-0.158, 0.455, -0.02], [-0.1, 0.45, 0.142], [0.1, 0.45, 0.142], [0.158, 0.455, -0.02], [0.108, 0.42, -0.142], [0.082, 0.33, -0.176], [0.08, 0.26, -0.172]], 0.012, { n: 5, col: 'tube' });
    k.cyl(0.036, 0.036, 0.022, { at: [0.08, 0.225, -0.174], rot: [-90, 0, 0], n: 8, b: 0.006, col: 'silver', gloss: 1 });

    /* Wundermittel am Gürtel */
    k.on('hips').group({ at: [0.222, 0.015, -0.06], rot: [0, 0, -6] }, () => {
      k.loft([{ y: -0.08, r: 0.036 }, { y: -0.058, r: 0.056 }, { y: 0.0, r: 0.058 }, { y: 0.032, r: 0.03, col: 'glass', glow: 0.1 }, { y: 0.064, r: 0.022 }], { n: 7, col: 'brew', glow: 0.35, gloss: 1 });
      k.cyl(0.019, 0.026, 0.038, { at: [0, 0.077, 0], n: 6, col: 'cork' });
    });
  },
};
