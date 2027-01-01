// Hai-Ko: ein grummeliger Kerl im Haikostüm. Das Gesicht schaut aus dem offenen Maul.
// Die ganze Haube sitzt am Knochen "hat": beim Tod fliegt sie weg und darunter kommt Heiko zum Vorschein.
import { torso, vest, foot } from './worker.js';

const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec, back: 0x71899d, deep: 0x3f5568, belly: 0xeaf0f1, mouth: 0xd63f4e, throat: 0x7a1f2e, tooth: 0xfffef6, frown: 0x5e3128,
  skin: 0xf2b88f, stubble: 0xc99478, hair: 0x6a4327, white: 0xfffdf6, dark: 0x1f242b, boot: 0xe5452f, sole: 0x2a2326, fish: 0xff9d2e, fishW: 0xfff4e2,
};
const R = Math.PI / 180;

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

// Flosse in der y/z-Ebene: Schnitte [vorderkante y, z, hinterkante y, z, dicke] von der Wurzel zur Spitze
function fin(k, S, col, o) {
  hull(k, S.map(([ay, az, by, bz, t]) => {
    const p = (u, x) => [x, ay + (by - ay) * u, az + (bz - az) * u];
    return [p(0, 0), p(0.3, t / 2), p(0.72, t / 2), p(1, 0), p(0.72, -t / 2), p(0.3, -t / 2)];
  }), () => [col], o);
}

function disc(k, rx, ry, h, at, yaw, o) {
  k.loft([{ y: 0, rx, rz: ry }, { y: h * 0.55, rx, rz: ry }, { y: h, rx: rx * 0.78, rz: ry * 0.8 }], { n: 10, open: 'bottom', ...o, at, rot: [-90 + (o.tilt ?? 0), yaw, 0] });
}

// Kopfhaube: 12 Punkte je Querschnitt, spiegelgleich. Reihenfolge der 6 Höhen: oben, schräg oben, seitlich oben, seitlich unten, schräg unten, unten
const HX = [0.33, 0.753, 0.972, 0.972, 0.753, 0.33], HY = [0.972, 0.753, 0.33, -0.33, -0.753, -0.972];
function mouthRing(rx, ry, yc, z, dy = [0, 0, 0, 0, 0, 0]) {
  const at = (q, s) => [s * HX[q] * rx, yc + HY[q] * ry + dy[q], Array.isArray(z) ? z[q] : z];
  return [at(3, 1), at(4, 1), at(5, 1), at(5, -1), at(4, -1), at(3, -1), at(2, -1), at(1, -1), at(0, -1), at(0, 1), at(1, 1), at(2, 1)];
}

export default {
  id: 'shark', name: 'Hai-Ko', text: 'Beißt nur, wenn man ihn Heiko nennt.', color: 0x71899d, pal,
  arm: { sleeve: pal.back, glove: pal.belly, accent: pal.mouth },
  build(k) {
    const two = (a) => (a === -1 || (a >= 45 && a <= 135) ? 'belly' : 'back');
    torso(k, { col: two }); vest(k, { zip: false });

    /* Heiko */
    k.on('head').loft([{ y: -0.05, w: 0.22, d: 0.19, c: 0.06 }, { y: 0.0, w: 0.25, d: 0.23, c: 0.07 }, { y: 0.07, w: 0.23, d: 0.22, c: 0.07 }], { col: two });
    k.loft([
      { y: 0.07, w: 0.2, d: 0.2, c: 0.06, z: -0.03 }, { y: 0.11, w: 0.27, d: 0.25, c: 0.08, z: -0.025 }, { y: 0.17, w: 0.3, d: 0.27, c: 0.09, z: -0.02, col: 'skin' },
      { y: 0.33, w: 0.3, d: 0.27, c: 0.09, z: -0.02, col: 'hair' }, { y: 0.4, w: 0.24, d: 0.22, c: 0.08, z: 0 },
    ], { col: 'stubble', glow: 0.12 });
    k.both((s) => {
      disc(k, 0.038, 0.036, 0.014, [s * 0.056, 0.245, -0.151], s * -6, { col: 'white', glow: 0.25, ink: 0 });
      disc(k, 0.018, 0.021, 0.008, [s * 0.051, 0.24, -0.163], s * -6, { col: 'dark', gloss: 0.3, ink: 0 });
      k.box(0.096, 0.032, 0.03, { at: [s * 0.054, 0.28, -0.16], rot: [0, 0, s * 13], b: 0, col: 'hair', ink: 0 });
    });
    k.box(0.06, 0.06, 0.055, { at: [0, 0.202, -0.172], b: 0.018, col: 'skin', glow: 0.12 });
    k.plate([[-0.052, 0.128], [-0.044, 0.122], [0, 0.138], [0.044, 0.122], [0.052, 0.128], [0.03, 0.15], [-0.03, 0.15]], 0.012, { at: [0, 0, -0.157], col: 'frown', ink: 0 });

    /* Haube, von hinten nach vorn: Schnauze oben weit vor, Mundwinkel weit hinten */
    k.on('hat');
    const lip = mouthRing(0.192, 0.18, 0.234, [-0.265, -0.219, -0.138, -0.112, -0.15, -0.193], [-0.012, 0, 0, 0, 0, 0]);
    hull(k, [
      mouthRing(0.09, 0.09, 0.265, 0.205), mouthRing(0.172, 0.165, 0.258, 0.17), mouthRing(0.234, 0.215, 0.25, 0.065), mouthRing(0.242, 0.222, 0.245, -0.045),
      mouthRing(0.224, 0.212, 0.24, [-0.284, -0.223, -0.126, -0.096, -0.136, -0.185], [-0.02, 0, 0, 0, 0, 0]), lip,
      mouthRing(0.176, 0.164, 0.23, [-0.2, -0.17, -0.1, -0.08, -0.105, -0.15]), mouthRing(0.152, 0.142, 0.23, -0.045),
    ], (j, i) => (i === -2 ? ['throat', { gloss: 0.2 }] : i >= 5 ? ['mouth'] : (j >= 0 && j < 5 && i > 1) || (j > 0 && j < 4) ? ['belly'] : ['back']));
    // Zähne am Rand entlang: Stelle = Ecke des Rings plus Anteil, Länge
    const tooth = (u, l, w) => {
      const j = Math.floor(u), f = u - j, a = lip[j % 12], b = lip[(j + 1) % 12], p = a.map((v, i) => v + (b[i] - v) * f), e = b.map((v, i) => v - a[i]), m = Math.hypot(...e);
      const t = e.map((v) => v / m * w), dx = -p[0], dy = 0.234 - p[1], d = Math.hypot(dx, dy), ix = dx / d, iy = dy / d;
      const q = [p[0] + ix * 0.004, p[1] + iy * 0.004, p[2] + 0.006];
      k.raw([[q[0] - t[0], q[1] - t[1], q[2] - t[2]], [q[0] + t[0], q[1] + t[1], q[2] + t[2]], [q[0] - ix * 0.006, q[1] - iy * 0.006, q[2] - 0.026], [q[0] + ix * l, q[1] + iy * l, q[2] - 0.012]],
        [[[1, 0, 3]], [[0, 2, 3]], [[2, 1, 3]], [[0, 1, 2]]], { col: 'tooth', gloss: 0.9, glow: 0.08 });
    };
    k.both((s) => {
      const m = (u) => (s > 0 ? u : (17 - u + 12) % 12); // gespiegelte Stelle
      for (const [u, l, w] of [[8.98, 0.07, 0.03], [9.75, 0.062, 0.028], [10.42, 0.055, 0.026], [1.98, 0.05, 0.025], [1.35, 0.05, 0.025], [0.6, 0.045, 0.023]]) tooth(m(u), l, w);
    });
    // Haiaugen, Nasenlöcher, Kiemen
    k.both((s) => {
      disc(k, 0.04, 0.04, 0.022, [s * 0.182, 0.36, -0.13], s * -60, { col: 'white', gloss: 1, tilt: 14 });
      disc(k, 0.027, 0.027, 0.012, [s * 0.2, 0.364, -0.141], s * -60, { col: 'dark', gloss: 0.6, tilt: 14, ink: 0 });
      k.box(0.02, 0.012, 0.014, { at: [s * 0.042, 0.418, -0.268], rot: [-20, 0, s * 14], b: 0, col: 'dark', ink: 0 });
      for (let i = 0; i < 3; i++) k.box(0.02, 0.105 - i * 0.014, 0.016, { at: [s * (0.232 - i * 0.002), 0.255, -0.012 + i * 0.036], rot: [-12, 0, 0], b: 0, col: 'deep', ink: 0 });
    });

    // Kleine Flosse, flach nach hinten gelegt (von vorn soll sie kein Stachel sein)
    fin(k, [[0.446, -0.03, 0.32, 0.165, 0.1], [0.476, 0.06, 0.376, 0.2, 0.066], [0.492, 0.155, 0.436, 0.227, 0.036], [0.5, 0.252, 0.484, 0.27, 0.012]], 'back', {});

    /* Rückenflosse */
    k.on('back');
    fin(k, [[0.47, 0.08, 0.11, 0.09, 0.085], [0.45, 0.17, 0.165, 0.165, 0.062], [0.39, 0.27, 0.235, 0.25, 0.038], [0.295, 0.36, 0.262, 0.352, 0.012]], 'back', {});

    /* Becken, Beine, Gummistiefel */
    k.on('hips').loft([
      { y: -0.09, w: 0.2, d: 0.13, c: 0.045, ink: 0 }, { y: -0.03, w: 0.346, d: 0.234, c: 0.075, ink: 0 }, { y: 0.06, w: 0.366, d: 0.27, c: 0.08 }, { y: 0.115, w: 0.32, d: 0.235, c: 0.07 },
    ], { col: 'back' });
    k.both((s, S) => {
      k.on('thigh' + S).loft([
        { y: 0.07, w: 0.14, d: 0.17, c: 0.05 }, { y: 0.0, w: 0.206, d: 0.25, c: 0.064, x: -s * 0.012 }, { y: -0.06, w: 0.212, d: 0.256, c: 0.066, x: -s * 0.012 }, { y: -0.16, w: 0.202, d: 0.234, c: 0.066, x: -s * 0.002 }, { y: -0.33, w: 0.17, d: 0.19, c: 0.056 }, { y: -0.41, w: 0.12, d: 0.13, c: 0.04 },
      ], { col: 'back' });
      k.on('shin' + S).loft([
        { y: 0.03, w: 0.09, d: 0.09, c: 0.03 }, { y: -0.03, w: 0.158, d: 0.17, c: 0.052 }, { y: -0.14, w: 0.176, d: 0.192, c: 0.058 }, { y: -0.17, w: 0.13, d: 0.14, c: 0.04 },
      ], { col: 'back' });
      k.loft([{ y: -0.265, w: 0.124, d: 0.134, c: 0.036 }, { y: -0.17, w: 0.146, d: 0.16, c: 0.044 }, { y: -0.15, w: 0.16, d: 0.176, c: 0.048 }], { col: 'boot', gloss: 0.9 });
      foot(k, S, 'boot', 'sole');
      if (s < 0) k.on('thigh' + S).group({ at: [-0.012, -0.215, -0.111], rot: [-7, 6, -11] }, () => { // Flicken: das Kostüm hat schon einiges mitgemacht
        k.box(0.088, 0.092, 0.014, { b: 0.005, col: 'belly' });
        for (const [x, y, q] of [[-0.044, 0.02, 90], [-0.044, -0.02, 90], [0.044, 0.02, 90], [0.044, -0.02, 90], [-0.02, 0.046, 0], [0.02, 0.046, 0], [-0.02, -0.046, 0], [0.02, -0.046, 0]]) k.box(0.009, 0.026, 0.008, { at: [x, y, -0.007], rot: [0, 0, q], b: 0, col: 'deep', ink: 0 });
      });
      if (s > 0) k.on('shin' + S).group({ at: [0.09, -0.15, 0.0], rot: [6, 0, -14] }, () => { // Reserve-Fisch im Stiefel
        k.loft([{ y: -0.06, rx: 0.012, rz: 0.034 }, { y: 0.0, rx: 0.017, rz: 0.044, col: 'fishW' }, { y: 0.035, rx: 0.016, rz: 0.04 }, { y: 0.085, rx: 0.008, rz: 0.016 }], { n: 6, col: 'fish', gloss: 0.9 });
        k.plate([[-0.013, 0.076], [0.013, 0.076], [0.046, 0.142], [0, 0.12], [-0.046, 0.142]], 0.011, { rot: [0, 90, 0], col: 'fish' });
      });

      /* Arme mit kleinen Flossen */
      k.on('arm' + S).loft([
        { y: 0.062, w: 0.06, d: 0.07, c: 0.025, x: -s * 0.008 }, { y: 0.034, w: 0.128, d: 0.138, c: 0.045 }, { y: -0.05, w: 0.144, d: 0.152, c: 0.048 }, { y: -0.22, w: 0.118, d: 0.124, c: 0.04 }, { y: -0.27, w: 0.068, d: 0.072, c: 0.022 },
      ], { col: 'back' });
      k.on('fore' + S).loft([{ y: 0.036, w: 0.07, d: 0.074, c: 0.022 }, { y: 0.004, w: 0.118, d: 0.124, c: 0.038 }, { y: -0.16, w: 0.122, d: 0.128, c: 0.04 }, { y: -0.185, w: 0.09, d: 0.094, c: 0.03 }], { col: 'back' });
      fin(k, [[-0.165, 0.04, 0.02, 0.04, 0.06], [-0.12, 0.095, 0.035, 0.095, 0.044], [-0.045, 0.14, 0.04, 0.13, 0.02]], 'back', {});
      k.on('hand' + S).loft([{ y: 0.045, w: 0.09, d: 0.092, c: 0.028 }, { y: 0.01, w: 0.116, d: 0.122, c: 0.036 }, { y: -0.08, w: 0.116, d: 0.126, c: 0.036 }, { y: -0.115, w: 0.08, d: 0.09, c: 0.026 }], { col: 'belly' });
      k.loft([{ y: 0.035, r: 0.016 }, { y: 0.01, r: 0.026 }, { y: -0.035, r: 0.02 }], { n: 6, at: [-s * 0.058, -0.045, 0.026], rot: [18, 0, s * 12], col: 'belly' });
    });

    /* Schwanz mit senkrechter Flosse */
    const d0 = [0, -0.62, 0.785], l0 = 0.16;
    k.on(k.swing('hips', { at: [0, -0.01, 0.085], dir: d0, len: l0, stiff: 0.32, damp: 0.12, grav: 0.6, max: 36 }));
    k.loft([{ y: -0.04, rx: 0.115, rz: 0.115 }, { y: 0.047, rx: 0.095, rz: 0.1 }, { y: 0.12, rx: 0.052, rz: 0.062 }, { y: 0.185, rx: 0.024, rz: 0.036 }], { n: 8, rot: [128.3, 0, 0], col: (a) => (a > 200 && a < 340 ? 'belly' : 'back') });
    k.on(k.swing('dyn0', { at: d0.map((v) => v * 0.147), dir: [0, -0.35, 0.94], len: 0.16, stiff: 0.3, damp: 0.12, grav: 0.4, max: 30 }));
    fin(k, [[0.045, -0.018, -0.04, -0.005, 0.05], [0.12, 0.046, 0.02, 0.078, 0.036], [0.215, 0.12, 0.165, 0.138, 0.012]], 'back', {});
    fin(k, [[0.03, 0, -0.05, -0.028, 0.048], [-0.02, 0.069, -0.115, 0.028, 0.034], [-0.13, 0.11, -0.17, 0.092, 0.012]], 'back', {});
  },
};
