// Hopsi: das Maskottchen. Ein mannshoher Spielzeughase mit Warnweste, viel zu kleinem Schutzhelm und Möhre am Gürtel.
import { torso, vest } from './worker.js';

const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec, fur: 0xd8a470, furDark: 0x5c4334, cream: 0xfff3e0, pink: 0xff93a6, white: 0xfffdf6, dark: 0x2b2024,
  mouth: 0x9c3345, belt: 0x5a3a22, helmet: 0xff7a2f, carrot: 0xf9801d, leaf: 0x4fa53a, jeans: 0x4d7fb5, hem: 0xa9c6e2,
};

// Dreht einen Punkt wie der Baukasten: erst z, dann x, dann y. dirOf: Richtung, in die ein so gedrehtes Teil zeigt (gebaut nach +y)
const R = Math.PI / 180;
function turn([x, y, z], [a, b, c]) {
  const [sa, ca, sb, cb, sc, cc] = [a, b, c].flatMap((v) => [Math.sin(v * R), Math.cos(v * R)]);
  const X = x * cc - y * sc, v = x * sc + y * cc, Y = v * ca - z * sa, Z = v * sa + z * ca;
  return [X * cb + Z * sb, Y, -X * sb + Z * cb];
}
const dirOf = (rot) => turn([0, 1, 0], rot);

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

// Ohrmuschel: außen Fell, vorn eine rosa Rinne. rings = [y, breite, dicke, x, biegung in Grad, z]
// Am Gelenk enden beide Glieder rund und stecken ineinander, so bleibt der Knick beim Schwingen geschlossen
const SHELL = [[0, 0.02], [-0.36, -0.42], [-0.5, -0.2], [-0.36, 0.34], [0, 0.5], [0.36, 0.34], [0.5, -0.2], [0.36, -0.42]];
function ear(k, rings, o) {
  const joint = (i) => i >= 0 && (rings[i][5] || rings[i + 1][5]); // Band am runden Ende
  hull(k, rings.map(([y, w, t, X = 0, q = 0, Z = 0]) => SHELL.map(([x, z]) => [X + x * w * Math.cos(q * R), y + x * w * Math.sin(q * R), Z + z * t])),
    (j, i) => (j < 0 ? [rings.at(i + 1)[5] ? 'pink' : 'fur', { ink: 0 }] : j % 7 === 0 || (joint(i) && j % 5 === 1) ? ['pink', { glow: 0.1, ink: joint(i) ? 0 : 1 }] : ['fur', { ink: joint(i) ? 0 : 1 }]), { gloss: 0.4, ...o });
}

// Flache Scheibe mit runder Kante, die nach vorn schaut (Augen, Pupillen)
function disc(k, rx, ry, h, at, yaw, o) {
  k.loft([{ y: 0, rx, rz: ry }, { y: h * 0.55, rx, rz: ry }, { y: h, rx: rx * 0.78, rz: ry * 0.8 }], { n: 10, open: 'bottom', ...o, at, rot: [-90 + (o.tilt ?? 0), yaw, 0] });
}

export default {
  id: 'rabbit', name: 'Hopsi', text: 'Bunnyhop? Er nennt das einfach Laufen.', color: 0xd8a470, pal,
  arm: { sleeve: pal.fur, glove: pal.cream, accent: pal.pink },
  build(k) {
    torso(k, { col: 'fur' }); vest(k, { zip: false });

    /* Kopf: unten breite Backen, Stirn etwas zurück. Ringe liegen neben den Augen, sonst wird das Gesicht fleckig */
    k.on('head').loft([{ y: -0.02, w: 0.16, d: 0.16, c: 0.05 }, { y: 0.06, w: 0.16, d: 0.16, c: 0.05 }], { col: 'fur' });
    k.loft([
      { y: 0.006, w: 0.24, d: 0.22, c: 0.08, z: 0.012 }, { y: 0.04, w: 0.375, d: 0.34, c: 0.12, z: 0.01 }, { y: 0.105, w: 0.452, d: 0.40, c: 0.145, z: 0.006 },
      { y: 0.185, w: 0.456, d: 0.405, c: 0.14, z: 0.01 }, { y: 0.352, w: 0.375, d: 0.335, c: 0.115, z: 0.026 }, { y: 0.402, w: 0.27, d: 0.24, c: 0.085, z: 0.03 }, { y: 0.426, w: 0.14, d: 0.14, c: 0.05, z: 0.03 },
    ], { col: 'fur' });
    // Schnauze, Nase, freches Grinsen, Zähne
    k.both((s) => k.ball(0.072, 0.05, 0.05, { at: [s * 0.055, 0.132, -0.192], n: 8, m: 4, col: 'cream' }));
    k.loft([{ y: -0.026, w: 0.02, d: 0.03, c: 0.006 }, { y: 0.004, w: 0.074, d: 0.046, c: 0.014 }, { y: 0.021, w: 0.056, d: 0.036, c: 0.012 }], { at: [0, 0.182, -0.226], col: 'pink', gloss: 1 });
    k.ball(0.08, 0.05, 0.04, { at: [0, 0.05, -0.168], n: 8, m: 3, col: 'cream' });
    k.plate([[-0.074, 0.112], [-0.062, 0.076], [-0.032, 0.048], [0.034, 0.048], [0.07, 0.08], [0.09, 0.126], [0.03, 0.105], [-0.03, 0.105]], 0.03, { at: [0, 0, -0.198], col: 'mouth', ink: 0 });
    k.both((s) => k.loft([{ y: 0.044, w: 0.037, d: 0.014, c: 0.006 }, { y: 0.115, w: 0.039, d: 0.016, c: 0.005 }], { at: [s * 0.021, 0, -0.222], col: 'white', gloss: 0.9, glow: 0.08 }));
    // Augen: rechts weit offen mit hochgezogener Braue, links halb zugekniffen
    k.both((s) => {
      const yaw = s * -12, tilt = 6;
      disc(k, 0.06, 0.078, 0.024, [s * 0.083, 0.272, -0.166], yaw, { tilt, col: 'white', gloss: 1, glow: 0.1 });
      disc(k, 0.037, 0.052, 0.01, [s * 0.074, 0.262, -0.19], yaw, { tilt, col: 'dark', gloss: 0.15, ink: 0 });
      k.box(0.02, 0.023, 0.006, { at: [s * 0.074 - 0.014, 0.282, -0.2], b: 0, col: 'white', glow: 0.6, ink: 0 });
    });
    // Lid liegt vor Augapfel und Pupille, vorn oben gerundet
    const lid = [[-0.062, 0.022], [0.063, 0.03], [0.053, 0.058], [0.03, 0.082], [-0.03, 0.082], [-0.053, 0.058]];
    hull(k, [[1, 0.03], [1, -0.012], [0.8, -0.03]].map(([m, z]) => lid.map(([x, y]) => [x * m, 0.026 + (y - 0.026) * m, z])), () => ['fur'], { at: [-0.0845, 0.272, -0.174], rot: [6, 12, 0] });
    const brow = [{ y: -0.015, w: 0.1, d: 0.028, c: 0.01 }, { y: 0.015, w: 0.084, d: 0.028, c: 0.01 }];
    k.loft(brow, { at: [0.08, 0.371, -0.121], rot: [15, -27, 9], col: 'furDark', ink: 0 });
    k.loft(brow, { at: [-0.084, 0.336, -0.194], rot: [6, 12, -10], col: 'furDark', ink: 0 });

    /* Ohren, kurz und breit, damit sie höchstens 20 cm aus der Trefferkugel ragen: rechts steht eins, links klappt eins zur Seite. Öffnung leicht nach außen */
    const ears = { damp: 0.1, grav: 0.4 }, r0 = [8, -20, -15], r1 = [14, -20, -8], l0 = [6, 16, 16], l1 = [-12, 16, 128];
    const end = [[0.034, 0.1, 0.026], [0.05, 0.045, 0.012]], tip = [[-0.05, 0.045, 0.012, 0, 0, 0.016], [-0.034, 0.1, 0.024, 0, 0, 0.015]]; // runde Enden am Gelenk, hinter der Rinne
    k.on(k.swing('head', { ...ears, at: [0.116, 0.37, 0.03], dir: dirOf(r0), len: 0.16, stiff: 0.6, max: 16 }));
    ear(k, [[-0.05, 0.08, 0.05], [0.02, 0.108, 0.06], [0.09, 0.138, 0.062], [0.16, 0.14, 0.058], ...end.map(([y, w, t]) => [0.16 + y, w, t, 0, 0, 0.017])], { rot: r0 });
    k.on(k.swing('dyn0', { ...ears, at: turn([0, 0.16, 0], r0), dir: dirOf(r1), len: 0.17, stiff: 0.42, max: 22 }));
    ear(k, [...tip, [0, 0.136, 0.046], [0.055, 0.128, 0.05], [0.112, 0.096, 0.042], [0.157, 0.05, 0.028], [0.173, 0.016, 0.014]], { rot: r1, at: [0, 0, 0.003] });
    k.on(k.swing('head', { ...ears, at: [-0.118, 0.37, 0.03], dir: dirOf(l0), len: 0.12, stiff: 0.6, max: 16 }));
    ear(k, [[-0.05, 0.08, 0.05], [0.01, 0.108, 0.062], [0.064, 0.13, 0.066], [0.098, 0.13, 0.066, -0.009, 30], [0.129, 0.126, 0.064, -0.049, 74], [0.131, 0.124, 0.062, -0.0775, 98],
      ...end.map(([y, w, t]) => [0.131 - y * 0.14, w, t, -0.0775 - y * 0.99, 98, 0.017])], { rot: l0 });
    k.on(k.swing('dyn2', { ...ears, at: turn([-0.0775, 0.131, 0], l0), dir: dirOf(l1), len: 0.16, stiff: 0.42, max: 26 }));
    ear(k, [...tip, [0, 0.122, 0.048], [0.055, 0.126, 0.054], [0.11, 0.098, 0.048], [0.155, 0.05, 0.032], [0.172, 0.016, 0.016]], { rot: l1, at: [0, 0, 0.003] });

    /* Zu kleiner Helm zwischen den Ohren */
    k.on('hat').group({ at: [0.002, 0.407, -0.024], rot: [-6, 0, 5], scale: 0.98 }, () => {
      k.loft([{ y: 0, w: 0.186, d: 0.25, c: 0.075 }, { y: 0.014, w: 0.192, d: 0.256, c: 0.078 }, { y: 0.02, w: 0.165, d: 0.19, c: 0.055 }, { y: 0.07, w: 0.15, d: 0.172, c: 0.05 }, { y: 0.1, w: 0.09, d: 0.11, c: 0.035 }], { col: 'helmet', gloss: 0.9 });
      k.loft([{ y: 0.02, w: 0.034, d: 0.2, c: 0.01 }, { y: 0.075, w: 0.034, d: 0.18, c: 0.01 }, { y: 0.108, w: 0.03, d: 0.1, c: 0.01 }], { col: 'helmet', gloss: 0.9 });
    });

    /* Weite kurze Hose */
    k.on('hips').loft([
      { y: -0.09, w: 0.2, d: 0.13, c: 0.05 }, { y: -0.03, w: 0.344, d: 0.238, c: 0.072 }, { y: 0.045, w: 0.375, d: 0.282, c: 0.08 }, { y: 0.09, w: 0.34, d: 0.252, c: 0.07, col: 'belt' }, { y: 0.125, w: 0.26, d: 0.19, c: 0.055 },
    ], { col: 'jeans' });
    k.loft([{ y: 0.045, w: 0.388, d: 0.296, c: 0.083 }, { y: 0.098, w: 0.358, d: 0.268, c: 0.075 }], { col: 'belt', gloss: 0.7 });
    k.loft([{ y: 0.04, w: 0.07, d: 0.014, c: 0.004 }, { y: 0.102, w: 0.07, d: 0.014, c: 0.004 }], { at: [0, 0, -0.149], rot: [-14, 0, 0], col: 'strip', gloss: 1 });

    k.both((s, S) => {
      k.on('arm' + S).loft([
        { y: 0.062, w: 0.06, d: 0.07, c: 0.025, x: -s * 0.008 }, { y: 0.034, w: 0.124, d: 0.134, c: 0.044 }, { y: -0.05, w: 0.136, d: 0.144, c: 0.046 }, { y: -0.22, w: 0.108, d: 0.114, c: 0.036 }, { y: -0.27, w: 0.064, d: 0.068, c: 0.022 },
      ], { col: 'fur' });
      k.on('fore' + S).loft([{ y: 0.036, w: 0.066, d: 0.07, c: 0.022 }, { y: 0.004, w: 0.11, d: 0.116, c: 0.035 }, { y: -0.1, w: 0.12, d: 0.126, c: 0.038 }, { y: -0.18, w: 0.126, d: 0.132, c: 0.04 }, { y: -0.198, w: 0.09, d: 0.094, c: 0.03 }], { col: 'fur' });
      // Pfote mit Daumen
      k.on('hand' + S).loft([{ y: 0.045, w: 0.09, d: 0.092, c: 0.028 }, { y: 0.01, w: 0.116, d: 0.122, c: 0.036 }, { y: -0.08, w: 0.116, d: 0.126, c: 0.036 }, { y: -0.115, w: 0.08, d: 0.09, c: 0.026 }], { col: 'cream' });
      k.loft([{ y: 0.035, r: 0.016 }, { y: 0.01, r: 0.026 }, { y: -0.035, r: 0.02 }], { n: 6, at: [-s * 0.058, -0.045, 0.026], rot: [18, 0, s * 12], col: 'cream' });

      // Das Hosenbein reicht über das Knie, so bleibt es beim Beugen geschlossen
      k.on('thigh' + S).loft([
        { y: 0.07, w: 0.14, d: 0.17, c: 0.05 }, { y: 0.0, w: 0.206, d: 0.256, c: 0.06, x: -s * 0.012 }, { y: -0.07, w: 0.21, d: 0.262, c: 0.062, x: -s * 0.012 }, { y: -0.17, w: 0.198, d: 0.236, c: 0.06, x: -s * 0.003 }, { y: -0.36, w: 0.184, d: 0.204, c: 0.054 }, { y: -0.428, w: 0.15, d: 0.17, c: 0.045 },
      ], { col: 'jeans' });
      k.loft([{ y: -0.418, w: 0.186, d: 0.206, c: 0.055 }, { y: -0.358, w: 0.2, d: 0.222, c: 0.058 }], { col: 'hem', bottom: 'jeans' });
      k.on('shin' + S).loft([
        { y: 0.02, w: 0.07, d: 0.07, c: 0.022 }, { y: -0.07, w: 0.112, d: 0.114, c: 0.036 }, { y: -0.14, w: 0.114, d: 0.12, c: 0.036 }, { y: -0.215, w: 0.13, d: 0.138, c: 0.042 }, { y: -0.245, w: 0.136, d: 0.144, c: 0.044 }, { y: -0.262, w: 0.11, d: 0.118, c: 0.036 },
      ], { col: 'fur' });
      // Hasenpfote: ein langes Stück mit drei Zehenbögen, unten rosa
      const P = [[0, -0.238], [-0.03, -0.198], [-0.06, -0.218], [-0.088, -0.165], [-0.084, 0.02], [-0.05, 0.1], [0.05, 0.1], [0.084, 0.02], [0.088, -0.165], [0.06, -0.218], [0.03, -0.198]];
      const ring = (y, m, sz, zc = -0.05, mx = m) => P.map(([x, z]) => [x * mx, y + (zc + (z - zc) * m) * sz, zc + (z - zc) * m]);
      k.on('foot' + S);
      hull(k, [ring(-0.104, 0.66, 0), ring(-0.1, 0.9, 0), ring(-0.072, 1, 0), ring(-0.012, 0.93, 0.22), ring(0.045, 0.56, 0.3, 0.012, 0.74), ring(0.062, 0.4, 0.2, 0.012, 0.5)], (j, i) => [j === -1 || i === 0 ? 'pink' : 'cream'], {});
    });

    /* Blume und Möhre */
    k.on(k.swing('hips', { at: [0, 0.02, 0.13], dir: dirOf([72, 0, 0]), len: 0.1, stiff: 0.5, damp: 0.08, grav: 0.3, max: 28 }));
    const puff = Array.from({ length: 6 }, (_, i) => { const a = Math.PI * (i + 0.45) / 5.9; return Array.from({ length: 10 }, (_, j) => { const w = (j + i * 0.5) * Math.PI / 5, r = 0.098 * Math.sin(a) * (j % 2 ? 0.88 : 1.08); return [Math.cos(w) * r, 0.022 - Math.cos(a) * 0.095, 0.07 - Math.sin(w) * r]; }); });
    hull(k, puff, () => ['white'], { gloss: 0.2 });
    k.on('hips').box(0.06, 0.12, 0.11, { at: [0.212, 0.0, 0.01], b: 0.016, col: 'belt' });
    k.group({ at: [0.216, 0.055, 0.01], rot: [12, 0, -10] }, () => {
      k.cyl(0.026, 0.05, 0.13, { at: [0, 0.03, 0], n: 7, b: 0.016, col: 'carrot' });
      for (const [a, b] of [[20, 12], [-18, -6], [2, -28]]) k.box(0.034, 0.12, 0.03, { at: [b * -0.0016, 0.145, a * 0.0016], rot: [a, 0, b], b: 0, tx: 0.4, tz: 0.4, col: 'leaf' });
    });
  },
};
