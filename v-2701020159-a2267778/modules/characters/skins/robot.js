// Blechbüchse: Aufziehroboter aus Blech mit Bildschirmgesicht, Kugelgelenken und Schlüssel im Rücken.
export const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec,
  steel: 0x788691, light: 0x9eacb6, shade: 0x5b6872, joint: 0x2a3139, red: 0xc81e2c,
  screen: 0x0d1a24, eye: 0x12c6e6, brass: 0xe0a01c, white: 0xf2efe6, sole: 0x2a3139,
};
const RAD = Math.PI / 180;
// Gebürstetes Blech: jede Fläche rundum hat ihren eigenen Ton, das wirkt wie eine Spiegelung
const blech = (w) => (w === 45 || w === 225 ? 'light' : w === 135 || w === 315 ? 'shade' : 'steel');

const matt = { col: 'joint', gloss: 0.12 }; // dunkle Teile matt, sonst blitzt eine einzelne Fläche weiß auf
const kugel = (k, r, at = [0, 0, 0]) => k.ball(r, r, r, { at, n: 8, m: 3, ...matt });
// Niete: flacher Kopf, sitzt auf einer Fläche mit Drehung rot (Grundstellung zeigt nach oben)
const niete = (k, at, rot, col = 'light') => k.loft([{ y: 0, r: 0.013 }, { y: 0.008, r: 0.008 }], { at, rot, n: 5, open: 'bottom', col, gloss: 1, ink: 0 });

function kopf(k) {
  k.on('head').cyl(0.085, 0.1, 0.09, { at: [0, 0.025, 0], n: 8, ...matt });
  k.loft([
    { y: 0.048, w: 0.33, d: 0.29, c: 0.04 }, { y: 0.066, w: 0.38, d: 0.34, c: 0.045 }, { y: 0.4, w: 0.38, d: 0.34, c: 0.045 }, { y: 0.42, w: 0.32, d: 0.28, c: 0.04 },
  ], { col: blech, bottom: 'shade', top: 'steel', gloss: 1 });
  // Rahmen, Bildschirm, Augen, Mund
  k.box(0.345, 0.265, 0.03, { at: [0, 0.24, -0.173], b: 0.013, col: 'red', gloss: 0.9 });
  k.box(0.305, 0.225, 0.03, { at: [0, 0.24, -0.182], b: 0.012, col: 'screen', gloss: 0.4 });
  k.both((s) => { for (const y of [-0.121, 0.121]) niete(k, [s * 0.162, 0.24 + y, -0.187], [-90, 0, 0]); });
  // Leuchtpunkte: schräge Augen und ein schiefes Grinsen
  for (const P of [
    [[-0.122, 0.222], [-0.036, 0.222], [-0.036, 0.284], [-0.122, 0.324]], [[0.036, 0.222], [0.122, 0.222], [0.122, 0.324], [0.036, 0.284]],
    [[-0.076, 0.158], [0.024, 0.151], [0.022, 0.177], [-0.072, 0.184]], [[0.024, 0.151], [0.064, 0.162], [0.054, 0.186], [0.022, 0.177]], [[0.064, 0.162], [0.098, 0.192], [0.08, 0.208], [0.054, 0.186]],
  ]) k.raw(P.map(([x, y]) => [x, y, -0.2025]), [[[3, 2, 1, 0]]], { col: 'eye', glow: 0.9, ink: 0 });
  // Ohren
  k.both((s) => {
    k.cyl(0.06, 0.05, 0.045, { at: [s * 0.205, 0.24, 0], rot: [0, 0, -s * 90], n: 8, b: 0.01, col: 'red', gloss: 0.9 });
    k.cyl(0.024, 0.02, 0.03, { at: [s * 0.235, 0.24, 0], rot: [0, 0, -s * 90], n: 6, col: 'light', gloss: 1 });
  });
  // Lüftungsschlitze hinten
  for (const y of [0.2, 0.24, 0.28]) k.raw([[-0.07, y - 0.009, 0.1745], [0.07, y - 0.009, 0.1745], [0.07, y + 0.009, 0.1745], [-0.07, y + 0.009, 0.1745]], [[[0, 1, 2, 3]]], { col: 'joint', ink: 0 });
  // Deckel mit Antenne
  k.on('hat').box(0.22, 0.036, 0.19, { at: [0, 0.434, 0], b: 0.013, col: 'red', gloss: 0.9 });
  const n = k.swing('hat', { at: [0, 0.445, 0], dir: [0, 1, 0], len: 0.15, stiff: 0.55, damp: 0.1, grav: 0.4, max: 55 });
  k.on(n).cyl(0.01, 0.007, 0.12, { at: [0, 0.055, 0], n: 5, col: 'light', gloss: 1, ink: 0.6 });
  k.ball(0.04, 0.04, 0.04, { at: [0, 0.14, 0], n: 7, m: 4, col: 'red', gloss: 1, glow: 0.15 });
}

function rumpf(k) {
  // Blechkasten: Ecken aus Blech, dazwischen Warngelb
  const feld = (w) => (w % 90 === 0 ? 'vest' : blech(w));
  k.on('chest').loft([
    { y: -0.055, w: 0.25, d: 0.18, c: 0.06, ...matt }, { y: -0.018, w: 0.29, d: 0.21, c: 0.07, ...matt }, { y: -0.012, w: 0.415, d: 0.29, c: 0.038, col: 'red' }, { y: 0.014, w: 0.42, d: 0.295, c: 0.038, col: 'red' },
    { y: 0.017, w: 0.405, d: 0.28, c: 0.034, col: feld }, { y: 0.4, w: 0.445, d: 0.306, c: 0.034, col: 'red' },
    { y: 0.403, w: 0.463, d: 0.324, c: 0.038, col: 'red' }, { y: 0.43, w: 0.459, d: 0.32, c: 0.038, col: blech }, { y: 0.466, w: 0.27, d: 0.21, c: 0.05 },
  ], { col: 'steel', gloss: 0.9, top: 'steel' });
  // Brustplatte und Rückenplatte mit Reflektorstreifen
  for (const z of [-1, 1]) {
    k.group({ at: [0, 0.208, z * 0.148], rot: [z * 1.9, z > 0 ? 0 : 180, 0] }, () => {
      k.box(0.338, 0.355, 0.024, { b: 0.01, col: 'vest', gloss: 0.4 });
      k.box(0.33, 0.042, 0.01, { at: [0, -0.036, 0.012], b: 0, col: 'strip', gloss: 1, glow: 0.12, ink: 0 });
      k.both((s) => {
        k.box(0.034, 0.186, 0.01, { at: [s * 0.108, 0.078, 0.012], b: 0, col: 'strip', gloss: 1, glow: 0.12, ink: 0 });
        for (const y of [-0.152, 0.152]) niete(k, [s * 0.152, y, 0.012], [90, 0, 0], 'steel');
      });
    });
  }
  // Nieten auf den vier Eckblechen
  for (const z of [-1, 1]) k.both((s) => { for (const y of [0.07, 0.21, 0.35]) { const t = (y - 0.017) / 0.383; niete(k, [s * (0.1855 + 0.02 * t), y, z * (0.123 + 0.013 * t)], [90, s * (z > 0 ? 45 : 135), 0], 'shade'); } });
  // Druckanzeige
  k.cyl(0.05, 0.05, 0.02, { at: [0, 0.105, -0.166], rot: [90, 0, 0], n: 10, ...matt });
  k.cyl(0.04, 0.04, 0.01, { at: [0, 0.105, -0.175], rot: [90, 0, 0], n: 10, col: 'white', ink: 0 });
  k.box(0.007, 0.038, 0.008, { at: [0.009, 0.114, -0.1805], rot: [0, 0, -38], b: 0, col: 'red', ink: 0 });

  k.on('hips').loft([
    { y: -0.115, w: 0.18, d: 0.13, c: 0.04 }, { y: -0.055, w: 0.30, d: 0.215, c: 0.05 }, { y: 0.03, w: 0.32, d: 0.23, c: 0.05, col: 'red' }, { y: 0.033, w: 0.335, d: 0.245, c: 0.055, col: 'red' }, { y: 0.058, w: 0.335, d: 0.245, c: 0.055, ...matt },
    { y: 0.061, w: 0.27, d: 0.19, c: 0.06, ...matt }, { y: 0.115, w: 0.25, d: 0.17, c: 0.06 },
  ], { col: blech, gloss: 0.9, top: 'joint' });
}

function schluessel(k) {
  k.on('back').cyl(0.052, 0.044, 0.025, { at: [0, 0.27, 0.176], rot: [90, 0, 0], n: 8, ...matt });
  k.cyl(0.018, 0.018, 0.09, { at: [0, 0.27, 0.215], rot: [90, 0, 0], n: 6, col: 'brass', gloss: 1 });
  // Zwei Ösen wie ein Schmetterling, schräg gestellt, damit man sie auch von hinten sieht
  k.group({ at: [0, 0.27, 0.291], rot: [0, 0, -32] }, () => {
    for (const s of [-1, 1]) {
      const V = [], P = [], n = 8;
      for (const [r, x] of [[0.066, -0.016], [0.066, 0.016], [0.028, 0.016], [0.028, -0.016]]) for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * 2 * Math.PI; V.push([x, s * 0.066 + Math.cos(a) * r, Math.sin(a) * r]); }
      for (let r = 0; r < 4; r++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, q = (r + 1) % 4; P.push([[r * n + i, r * n + j, q * n + j, q * n + i]]); }
      k.raw(V, P, { col: 'brass', gloss: 1 });
    }
  });
}

function glieder(k) {
  const o = { n: 8, col: 'steel', gloss: 1 }, red = { col: 'red' };
  k.both((s, S) => {
    k.on('arm' + S); kugel(k, 0.076);
    k.loft([{ y: -0.045, r: 0.07, ...red }, { y: -0.075, r: 0.077 }, { y: -0.08, r: 0.068 }, { y: -0.18, r: 0.062 }, { y: -0.2, r: 0.046 }], { ...o, col: blechrund });
    kugel(k, 0.066, [0, -0.235, 0]);
    k.on('fore' + S).loft([
      { y: -0.028, r: 0.045 }, { y: -0.05, r: 0.064 }, { y: -0.15, r: 0.076, ...red }, { y: -0.153, r: 0.084, ...red }, { y: -0.182, r: 0.085, ...red }, { y: -0.185, r: 0.055 },
    ], { ...o, col: blechrund, bottom: 'joint' });
    hand(k, S, s);
    k.on('thigh' + S); kugel(k, 0.085);
    k.loft([{ y: -0.04, r: 0.078, ...red }, { y: -0.075, r: 0.088 }, { y: -0.08, r: 0.08 }, { y: -0.285, r: 0.073 }, { y: -0.31, r: 0.052 }], { ...o, col: blechrund });
    kugel(k, 0.08, [0, -0.355, 0]);
    k.on('shin' + S).loft([
      { y: -0.035, r: 0.052 }, { y: -0.06, r: 0.075 }, { y: -0.185, r: 0.095, ...red }, { y: -0.188, r: 0.104, ...red }, { y: -0.225, r: 0.108, ...red }, { y: -0.228, r: 0.07 },
    ], { ...o, col: blechrund, bottom: 'joint' });
    fuss(k, S);
  });
}
const blechrund = (w) => (w < 0 ? 'joint' : ['steel', 'light', 'steel', 'shade'][Math.round(w / 45) % 4]);

// Greifer: dunkle Handfläche, drei Blechfinger, Daumen
function hand(k, S, s) {
  k.on('hand' + S).cyl(0.05, 0.05, 0.06, { at: [0, 0.02, 0], n: 6, open: true, ...matt });
  k.box(0.1, 0.1, 0.112, { at: [0, -0.055, 0], b: 0.026, ...matt });
  for (const z of [-0.036, 0, 0.036]) k.box(0.108, 0.056, 0.024, { at: [0, -0.084, z], b: 0, col: 'light', gloss: 1, ink: 0.6 });
  k.box(0.04, 0.066, 0.036, { at: [-s * 0.056, -0.046, 0.026], rot: [18, 0, s * 12], b: 0, col: 'light', gloss: 1, ink: 0.6 });
}

function fuss(k, S) {
  k.on('foot' + S); k.cyl(0.055, 0.06, 0.12, { at: [0, 0.03, 0], n: 8, ...matt });
  k.loft([
    { y: -0.066, w: 0.17, d: 0.30, c: 0.05, z: -0.05 }, { y: -0.015, w: 0.17, d: 0.295, c: 0.05, z: -0.05 }, { y: 0.03, w: 0.125, d: 0.2, c: 0.045, z: -0.035, sz: 0.15 },
  ], { col: 'red', gloss: 0.9 });
  k.loft([{ y: -0.1, w: 0.176, d: 0.308, c: 0.052, z: -0.05 }, { y: -0.062, w: 0.186, d: 0.318, c: 0.055, z: -0.05 }], { col: 'sole', gloss: 0.3 });
}

export default {
  id: 'robot', name: 'Blechbüchse', text: 'Bitte vor jedem Match dreimal aufziehen.', color: 0x35c8ee, pal,
  arm: { sleeve: pal.steel, glove: pal.joint, accent: pal.red },
  build(k) { rumpf(k); glieder(k); kopf(k); schluessel(k); },
};
