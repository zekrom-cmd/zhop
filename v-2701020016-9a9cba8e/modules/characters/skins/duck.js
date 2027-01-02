// Quietsche-Eddy: Badeente auf zwei Beinen. Runder Gummikopf, großer Schnabel, Schwimmflügel, Ringelbadehose, Schwimmfüße.
import { torso, vest, arms } from './worker.js';

const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec, dark: 0x23292f,
  duck: 0xe4b20a, tuft: 0xeebe1e, lid: 0xf59000, // Grundton etwas dunkler, dafür Leuchten: so bleibt das Gelb in der Sonne satt, statt blass orange zu werden
  bill: 0xdc600a, bill2: 0xc85008, mouth: 0x7a1624, tongue: 0xff6f7d, leg: 0xcc7006, web: 0xb44c06,
  eye: 0x15181d, white: 0xffffff,
  float: 0xff3f6a, print: 0xffffff, trunks: 0x37b4f0, trunks2: 0xf7f7f2, glove: 0xf7f7f2,
  badge: 0xfff0c0, horse: 0xe8601a,
};
const RUB = { col: 'duck', gloss: 1, glow: 0.32 }, LEG = { col: 'leg', gloss: 0.8, glow: 0.35 };

function head(k) {
  // Der Kragen sitzt am Rumpf, weil sich die Brust gegen den Kopf dreht
  k.on('chest').loft([{ y: 0.436, w: 0.298, d: 0.244, c: 0.076 }, { y: 0.47, w: 0.272, d: 0.232, c: 0.076 }, { y: 0.505, w: 0.25, d: 0.22, c: 0.074 }], { ...RUB, open: 'bottom' });
  k.on('head').loft([{ y: -0.104, r: 0.035 }, { y: -0.074, r: 0.081 }, { y: -0.028, r: 0.107 }, { y: 0.03, r: 0.12 }], { n: 12, ...RUB, open: 'top' }); // Kugelgelenk: beim Nicken ist nie ein Rand zu sehen
  k.loft([
    { y: 0.012, r: 0.118 }, { y: 0.045, r: 0.166 }, { y: 0.095, r: 0.204 }, { y: 0.155, r: 0.222 }, { y: 0.225, r: 0.226 },
    { y: 0.292, r: 0.212 }, { y: 0.352, r: 0.181 }, { y: 0.4, r: 0.135 }, { y: 0.434, r: 0.076 }, { y: 0.446, r: 0.03 },
  ], { n: 14, ...RUB });
  // Schnabel: oben breit und vorn hochgezogen, unten kleiner und weit offen, damit man den Rachen sieht
  k.loft([
    { y: 0.0, w: 0.21, d: 0.094, c: 0.038, z: 0.012 }, { y: 0.05, w: 0.244, d: 0.078, c: 0.036, z: 0.0 }, { y: 0.105, w: 0.256, d: 0.052, c: 0.025, z: -0.01 },
    { y: 0.152, w: 0.236, d: 0.036, c: 0.017, z: -0.002 }, { y: 0.184, w: 0.18, d: 0.028, c: 0.012, z: 0.01 }, { y: 0.198, w: 0.11, d: 0.016, c: 0.007, z: 0.016 },
  ], { at: [0, 0.196, -0.185], rot: [-90, 0, 0], col: 'bill', gloss: 1, glow: 0.24 });
  k.loft([
    { y: 0.0, w: 0.176, d: 0.05, c: 0.022 }, { y: 0.06, w: 0.194, d: 0.036, c: 0.016 }, { y: 0.118, w: 0.174, d: 0.026, c: 0.012, z: 0.004 }, { y: 0.148, w: 0.108, d: 0.016, c: 0.007, z: 0.008 },
  ], { at: [0, 0.107, -0.18], rot: [-110, 0, 0], col: 'bill2', gloss: 1, glow: 0.16 });
  k.box(0.18, 0.085, 0.03, { at: [0, 0.142, -0.217], b: 0.008, col: 'mouth', ink: 0 });
  k.box(0.075, 0.018, 0.1, { at: [0, 0.112, -0.25], rot: [-14, 0, 0], b: 0.008, col: 'tongue', ink: 0 });
  k.both((s) => {
    k.box(0.02, 0.008, 0.026, { at: [s * 0.038, 0.231, -0.262], rot: [-14, 0, 0], b: 0.003, col: 'web', ink: 0 }); // Nasenloch
    // Knopfaugen mit Glanzpunkt und halb gesenktem Lid
    k.group({ at: [s * 0.112, 0.294, -0.178], rot: [12, -s * 32, 0] }, () => {
      k.loft([{ y: -0.012, rx: 0.04, rz: 0.052 }, { y: 0.012, rx: 0.037, rz: 0.049 }, { y: 0.024, rx: 0.022, rz: 0.03 }], { rot: [-90, 0, 0], n: 10, col: 'eye', gloss: 1, open: 'bottom' });
      k.loft([{ y: 0.015, r: 0.016 }, { y: 0.029, r: 0.012 }], { at: [0.012, 0.012, 0], rot: [-90, 0, 0], n: 6, col: 'white', glow: 0.6, ink: 0, open: 'bottom' });
      k.box(0.1, 0.03, 0.05, { at: [0, s > 0 ? 0.07 : 0.044, -0.006], rot: [-12, 0, s > 0 ? 9 : -14], b: 0.012, col: 'lid', gloss: 0.8, glow: 0.08 }); // eine Braue frech hoch
    });
  });
}

// Schwimmfuß: Zehen vorn hoch, Häute dazwischen tief, alles läuft zum Knöchel hoch
function foot(k, S) {
  const P = [[-0.05, 0.082, 0], [0.05, 0.082, 0], [0.076, -0.03, 0], [0.136, -0.168, 1], [0.064, -0.158, -1], [0, -0.24, 1], [-0.064, -0.158, -1], [-0.136, -0.168, 1], [-0.076, -0.03, 0]];
  const n = P.length, V = [], F = [];
  for (const [x, z] of P) V.push([x * 0.94, -0.1, z * 0.95]);
  for (const [x, z, t] of P) V.push([x, t > 0 ? -0.056 : t < 0 ? -0.084 : -0.05, z]);
  V.push([0, -0.1, -0.03], [0, 0.012, -0.012]);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    F.push([[i, j, n + j, n + i], 'web'], [[2 * n, j, i], 'web'], [[n + i, n + j, 2 * n + 1], 'leg']);
  }
  k.on('foot' + S).raw(V, F, { gloss: 0.8, glow: 0.28 });
  k.loft([{ y: -0.055, r: 0.062 }, { y: 0.0, r: 0.06 }, { y: 0.05, r: 0.056 }, { y: 0.075, r: 0.04 }], { n: 8, ...LEG, open: 'bottom' });
}

function legs(k) {
  const stripes = (w) => (Math.round(w / 30) % 2 ? 'trunks' : 'trunks2');
  k.both((s, S) => {
    k.on('thigh' + S).loft([
      { y: 0.055, r: 0.055 }, { y: 0.015, rx: 0.084, rz: 0.096 }, { y: -0.12, rx: 0.09, rz: 0.1 }, { y: -0.262, rx: 0.1, rz: 0.108, col: 'trunks' }, { y: -0.296, rx: 0.102, rz: 0.11, col: 'trunks' }, { y: -0.298, rx: 0.08, rz: 0.088 },
    ], { n: 12, col: stripes });
    k.loft([{ y: -0.27, w: 0.116, d: 0.124, c: 0.036 }, { y: -0.335, w: 0.114, d: 0.124, c: 0.036 }, { y: -0.392, w: 0.08, d: 0.086, c: 0.026 }], LEG);
    k.on('shin' + S).loft([
      { y: 0.052, w: 0.08, d: 0.086, c: 0.026 }, { y: 0.0, w: 0.126, d: 0.134, c: 0.04 }, { y: -0.08, w: 0.104, d: 0.108, c: 0.034 }, { y: -0.27, w: 0.098, d: 0.102, c: 0.032 },
    ], LEG);
    foot(k, S);
  });
}

function bottom(k) {
  const stripes = (w) => (Math.round(w / 22.5) % 2 ? 'trunks' : 'trunks2');
  k.on('hips').loft([
    { y: -0.125, rx: 0.11, rz: 0.1 }, { y: -0.07, rx: 0.195, rz: 0.155 }, { y: 0.03, rx: 0.202, rz: 0.162 }, { y: 0.07, rx: 0.192, rz: 0.152 },
  ], { n: 16, col: stripes });
  k.loft([{ y: 0.05, rx: 0.205, rz: 0.165 }, { y: 0.108, rx: 0.196, rz: 0.156 }], { n: 16, col: 'trunks' });
  const t = k.swing('hips', { at: [0, 0.02, 0.13], dir: [0, 0.5, 0.86], len: 0.16, stiff: 0.55, damp: 0.12, grav: 0.2, max: 35 });
  k.on(t).tube([[0, -0.03, -0.04], [0, 0.0, 0.04], [0, 0.055, 0.115], [0, 0.14, 0.165]], [0.085, 0.09, 0.062, 0.012], { n: 6, flat: 1.25, turn: 30, ...RUB });
}

export default {
  id: 'duck', name: 'Quietsche-Eddy', text: 'Hat das Seepferdchen. Und eine Schrotflinte.', color: 0xffb400, pal,
  arm: { sleeve: 0xffbe14, glove: pal.glove, accent: pal.float },
  build(k) {
    torso(k, { col: 'duck' }); vest(k); bottom(k); legs(k);
    arms(k, { sleeve: 'duck', fore: 'duck', glove: 'glove' });
    // Schwimmflügel
    k.both((s, S) => {
      k.on('arm' + S).loft([
        { y: -0.146, r: 0.07 }, { y: -0.126, r: 0.09 }, { y: -0.084, r: 0.097, col: 'print' }, { y: -0.05, r: 0.097 }, { y: -0.008, r: 0.09 }, { y: 0.014, r: 0.068 },
      ], { n: 10, col: 'float', gloss: 1 });
    });
    k.both((s, S) => k.on('arm' + S).cyl(0.016, 0.013, 0.03, { at: [s * 0.096, -0.024, 0], rot: [0, 0, -s * 78], n: 6, col: 'print', open: 'bottom' }));
    // Seepferdchen-Abzeichen auf der Hose
    k.on('thighL').group({ at: [-0.014, -0.175, -0.104], rot: [-3, 8, 0] }, () => {
      k.cyl(0.042, 0.04, 0.014, { rot: [-90, 0, 0], n: 10, col: 'badge', ink: 0.5 });
      k.plate([[0.004, -0.028], [0.016, -0.02], [0.01, -0.004], [0.017, 0.01], [0.012, 0.024], [-0.002, 0.029], [-0.02, 0.016], [-0.004, 0.014], [-0.004, -0.004], [0.004, -0.017], [-0.006, -0.022]], 0.008, { at: [0, 0, -0.01], col: 'horse', ink: 0 });
    });
    head(k);
    const f = k.swing('head', { at: [0, 0.43, 0.01], dir: [0, 1, 0.2], len: 0.14, stiff: 0.4, damp: 0.14, grav: 0.2, max: 45 });
    k.on(f);
    k.tube([[0, -0.03, -0.01], [0, 0.055, -0.014], [0, 0.128, 0.014], [0, 0.168, 0.086]], [0.028, 0.048, 0.037, 0.006], { n: 6, col: 'tuft', gloss: 0.8, glow: 0.3 });
    k.both((s) => k.tube([[s * 0.01, -0.03, 0.02], [s * 0.05, 0.022, 0.032], [s * 0.092, 0.056, 0.064], [s * 0.114, 0.062, 0.114]], [0.024, 0.037, 0.028, 0.006], { n: 6, col: 'tuft', gloss: 0.8, glow: 0.3 }));
    for (const q of k.faces) if (q.col === pal.duck) { q.glow = RUB.glow; q.gloss = 1; } // auch Arme und Rumpf aus demselben Gummi
  },
};
