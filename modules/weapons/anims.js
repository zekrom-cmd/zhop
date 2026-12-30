// Federn, Kurven und Zeitleisten für die Waffe in der Hand. Reine Rechnung ohne three und DOM.
//
// Eine Haltung sind immer sechs Zahlen: x, y, z in cm (rechts, hoch, zum Auge hin), dann kippen, drehen, rollen in Grad
// (Mündung hoch, Mündung nach links, Oberseite nach links).
import { TIMING } from './timing.js';

/* ------------------------------------------------------------------ Federn */
// Gedämpfte Federn, exakt gelöst statt in kleinen Schritten: gleiches Gefühl bei 20 und bei 240 Bildern, nie instabil.
export class Spring {
  constructor(n, hz, zeta) { this.x = new Float64Array(n); this.v = new Float64Array(n); this.to = new Float64Array(n); this.tune(hz, zeta); }
  tune(hz, zeta) {
    const w = hz * Math.PI * 2, z = Math.min(zeta, 0.999);
    this.a = z * w; this.b = w * Math.sqrt(1 - z * z); this.w2 = w * w;
    this.hub = w * Math.exp(this.a / this.b * Math.atan2(this.b, this.a)); // Anfangstempo für einen Ausschlag von genau 1
    return this;
  }
  step(dt) {
    const { x, v, to, a, b, w2 } = this, e = Math.exp(-a * dt), c = Math.cos(b * dt) * e, s = Math.sin(b * dt) / b * e;
    for (let i = 0; i < x.length; i++) {
      const d = x[i] - to[i], q = v[i];
      x[i] = to[i] + d * (c + a * s) + q * s;
      v[i] = q * (c - a * s) - d * w2 * s;
    }
  }
  // Stoß: schlägt bis amp aus und federt zurück
  hit(i, amp) { this.v[i] += amp * this.hub; }
  hits(list, k = 1, from = 0) { for (let i = 0; i < this.x.length; i++) this.v[i] += (list[i + from] ?? 0) * k * this.hub; }
  reset() { this.x.fill(0); this.v.fill(0); this.to.fill(0); }
}

/* ------------------------------------------------------------------ Kurven */
const unit = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const ramp = (t, a, b) => { const x = unit((t - a) / (b - a)); return x * x * (3 - 2 * x); };  // weich los, weich an
export const rush = (t, a, b) => { const x = unit((t - a) / (b - a)); return x * x * x; };            // wird immer schneller: Einrasten, Fallen
export const glide = (t, a, b) => { const x = 1 - unit((t - a) / (b - a)); return 1 - x * x * x; };   // schnell los, weich an

// Wert einer Stufenliste [[ab, ...], ...] an der Stelle u
export function stage(list, u) {
  let r = null;
  for (let i = 0; i < list.length && list[i][0] <= u; i++) r = list[i];
  return r;
}

// Bahn durch Stützpunkte [[t, sechs Zahlen], ...], glatt in Ort und Tempo
export function path(keys, t, out) {
  const n = keys.length;
  if (t <= keys[0][0]) { for (let c = 0; c < 6; c++) out[c] = keys[0][c + 1]; return; }
  if (t >= keys[n - 1][0]) { for (let c = 0; c < 6; c++) out[c] = keys[n - 1][c + 1]; return; }
  let i = 0;
  while (keys[i + 1][0] <= t) i++;
  const A = keys[i], B = keys[i + 1], P = keys[i - 1], N = keys[i + 2], h = B[0] - A[0], x = (t - A[0]) / h, x2 = x * x, x3 = x2 * x;
  for (let c = 1; c < 7; c++) {
    const ma = P ? (B[c] - P[c]) / (B[0] - P[0]) * h : 0, mb = N ? (N[c] - A[c]) / (N[0] - A[0]) * h : 0;
    out[c - 1] = A[c] * (2 * x3 - 3 * x2 + 1) + ma * (x3 - 2 * x2 + x) + B[c] * (3 * x2 - 2 * x3) + mb * (x3 - x2);
  }
}

/* --------------------------------------------------------------- Rückstoß */
// push: Die Waffe steht im ersten Bild dort und federt mit hz/zeta zurück. wild: Zufall dazu. rattle: kurzes Nachzittern.
// soft: Sekunden, in denen der Schlag ankommt. ads: Anteil beim Zielen. roll: Kamera-Ruck in Grad. flash: Mündungsfeuer auf der Waffe.
export const RECOIL = [
  { hz: 5.8, zeta: 0.55, push: [0, 0.4, 4, 2.8, 0, 0], wild: [0.2, 0.1, 0.5, 0.6, 0.8, 1.9], rattle: [0, 0, 0.3, 0, 0, 0.8], soft: 0.007, ads: 0.42, roll: 0.3, flash: 1 },
  { hz: 2.5, zeta: 0.6, push: [0.4, 1.4, 9, 10, -1.5, -3], wild: [0.2, 0, 0.6, 1, 1, 2], rattle: [0.2, -0.3, 0.9, -1, 0.6, 2], soft: 0.01, ads: 0.5, roll: 1.3, flash: 1.8 },
  { hz: 2.2, zeta: 0.66, push: [0.3, 1.5, 8.5, 7, -1, 3], wild: [0.2, 0, 0.5, 0.8, 0.8, 1], rattle: [0.1, -0.2, 0.9, -0.8, 0.4, 1.4], soft: 0.01, ads: 0.5, roll: 1.5, flash: 1.7 },
  { hz: 1.9, zeta: 0.68, push: [0.3, 0.6, 7.5, 4.5, 1, -2.5], wild: [0.2, 0, 0.4, 0.6, 0.8, 1], rattle: [0, -0.3, 0.5, 0, 0, 1], soft: 0.026, ads: 0.6, roll: 1, flash: 2 },
  { hz: 5, zeta: 0.5, push: [0, 0, 0, 0, 0, 0], wild: [0, 0, 0, 0, 0, 0], rattle: [0.5, 0.4, 0.8, 1, 2, 3], soft: 0.01, ads: 1, roll: 0.9, flash: 0 },
];

/* ----------------------------------------------------------------- Ziehen */
// out: So verschwindet sie. away: Von dort kommt sie hoch, mit hz/zeta und etwas Überschwingen. Beide Haltungen liegen ganz außerhalb des Bildes.
export const DRAW = [
  { out: [4, -20, 4, -36, 10, 16], away: [3, -24, 4, -40, 14, 26], hz: 3.3, zeta: 0.58 },
  { out: [4, -20, 4, -36, 10, 16], away: [9, -24, 6, -30, -26, -34], hz: 2.9, zeta: 0.58 },
  { out: [4, -24, 4, -36, 10, 16], away: [16, -26, 6, -22, 40, 30], hz: 2.5, zeta: 0.6 },
  { out: [4, -26, 6, -36, 10, 16], away: [2, -30, 10, -36, 10, 18], hz: 2.4, zeta: 0.56 },
  { out: [10, -30, 6, -60, -20, -40], away: [10, -26, 8, -30, -50, -30], hz: 4.4, zeta: 0.55 },
];
export const DROP = 0.21; // Anteil der Ziehzeit, in dem die alte Waffe verschwindet

/* ------------------------------------------------------------- Zeitleisten */
// pose:  [ab u, Haltung], die Feder der Waffe gleitet hinüber
// left/right: [ab u, woran die Hand greift]: grip, mag, bolt, shell, pack
// hits:  [u, Stoß], kurzer harter Schlag in die Waffe
// parts: bewegt die Teile, A = { out, away, bolt, lift, pump, open, shell, pack, full, slip }
// u läuft von 0 bis 1 über die Dauer.
const NONE = [0, 0, 0, 0, 0, 0];

// Magazin raus und rein. out: wie weit aus dem Schacht, away: wie weit unterwegs zur Tasche unter dem Bild.
function magazine(A, u, out, into) {
  A.out = glide(u, out - 0.012, out + 0.05) * (1 - rush(u, into - 0.045, into));
  A.away = rush(u, out + 0.02, out + 0.13) * (1 - ramp(u, into - 0.2, into - 0.05));
}

const AR = TIMING.ar.mag, SN = TIMING.sniper.mag, SC = TIMING.sniper.cycle, PC = TIMING.shotgun.cycle, RO = TIMING.rocket.mag;
const SI = TIMING.shotgun.shell.in, SR = TIMING.shotgun.close.rack;

// Repetieren in Sekunden ab dem Schuss, geteilt durch die ganze Länge
const cycle = (C, list) => list.map(([s, ...r]) => [(C.at + s * C.dur) / (C.at + C.dur), ...r]);
const back = (C, t, [a, b, c, d]) => { const s = (t * (C.at + C.dur) - C.at) / C.dur; return ramp(s, a, b) - rush(s, c, d); };

export const LINES = {
  ar: {
    mag: {
      pose: [
        [0, -3, 6, 2, 12, 3, -36], [AR.out, -3.2, 7, 2, 15, 4, -40], [AR.out + 0.1, -2.6, 5, 2, 11, 3, -31], [AR.in - 0.13, -3.2, 6.6, 2.4, 14, 4, -39],
        [AR.in + 0.05, 1, -1.2, 2, 3, 3, 14], [AR.bolt + 0.02, ...NONE],
      ],
      left: [[0, 'mag'], [AR.in + 0.04, 'bolt'], [AR.bolt + 0.02, 'grip']],
      hits: [[AR.out, 0, -0.8, 0, -2, 0, 2], [AR.in, 0, 1.8, 0.4, 3.5, 0, -3], [AR.bolt - 0.1, 0, 0, 1, 0.8, 0, 0], [AR.bolt, 0, 0, -1.3, -2, 0, 1.5]],
      parts(A, u) { magazine(A, u, AR.out, AR.in); A.bolt = ramp(u, AR.bolt - 0.13, AR.bolt - 0.03) - rush(u, AR.bolt - 0.02, AR.bolt); A.full = u > AR.bolt ? 1 : 0; },
    },
  },
  shotgun: {
    cycle: {
      time: PC.at + PC.dur,
      pose: [[0, ...NONE], ...cycle(PC, [[-0.1, 0, -0.5, 0, -2, 1, 8], [0.4, 0, 0.6, 1, 3.5, 1, 6], [0.9, ...NONE]])],
      hits: cycle(PC, [[0.42, 0, 0, 1.4, 1.2, 0, 0], [0.92, 0, 0, -1.6, -2, 0, 1.5]]),
      parts(A, u) { A.pump = back(PC, u, [0.02, 0.42, 0.5, 0.92]); },
    },
    open: { pose: [[0, -3, 4, 2, 11, 6, -72]], left: [[0, 'shell']], parts(A) { A.shell = 1; A.away = 1; } },
    shell: {
      pose: [[0, -3, 4, 2, 11, 6, -72]],
      left: [[0, 'shell']],
      hits: [[SI, 0, 0.7, -0.5, 1.4, 0, -1.5]],
      parts(A, u) { A.shell = u < SI + 0.02 ? 1 : 0; A.out = 1 - rush(u, SI - 0.2, SI); A.away = 1 - ramp(u, 0, SI - 0.12) + ramp(u, SI + 0.1, 1); },
    },
    close: {
      pose: [[0, -1, 1, 1, 4, 3, -10], [0.6, ...NONE]],
      left: [[0, 'grip']],
      hits: [[SR + 0.12, 0, 0, 1.2, 1, 0, 0], [SR + 0.5, 0, 0, -1.5, -2, 0, 1.5]],
      parts(A, u) { A.pump = ramp(u, SR - 0.1, SR + 0.14) - rush(u, SR + 0.2, SR + 0.5); },
    },
  },
  sniper: {
    cycle: {
      time: SC.at + SC.dur,
      pose: [[0, ...NONE], ...cycle(SC, [[-0.1, -2, 0.5, 1, 3, 3, 14], [0.85, ...NONE]])],
      right: [[0, 'grip'], ...cycle(SC, [[-0.12, 'bolt'], [0.86, 'grip']])],
      hits: cycle(SC, [[0.2, 0, 0.3, 0, 0, 0, 2], [0.48, 0, 0, 1.5, 1.6, 0, 0], [0.72, 0, 0, -1.4, -1.6, 0, 0], [0.84, 0, -0.3, 0, 0, 0, -2.4]]),
      parts(A, u) { A.lift = back(SC, u, [0.08, 0.22, 0.72, 0.84]); A.bolt = back(SC, u, [0.22, 0.48, 0.54, 0.72]); },
    },
    mag: {
      pose: [[0, -1.5, 3.4, 3, 9, 3, -26], [SN.out, -1.5, 4.4, 3, 12, 4, -30], [SN.out + 0.1, -1, 3, 3, 9, 3, -24], [SN.in - 0.12, -1.5, 4, 3, 11, 4, -29], [SN.in + 0.05, -2, 0.5, 1, 4, 3, 14], [SN.bolt + 0.06, ...NONE]],
      left: [[0, 'mag'], [SN.in + 0.05, 'grip']],
      right: [[0, 'grip'], [SN.in + 0.02, 'bolt'], [SN.bolt + 0.06, 'grip']],
      hits: [[SN.out, 0, -0.8, 0, -2, 0, 2], [SN.in, 0, 1.6, 0.3, 3, 0, -3], [SN.bolt - 0.05, 0, 0, 1.3, 1.4, 0, 0], [SN.bolt, 0, 0, -1.4, -1.8, 0, 0], [SN.bolt + 0.04, 0, -0.3, 0, 0, 0, -2.4]],
      parts(A, u) {
        magazine(A, u, SN.out, SN.in);
        A.lift = ramp(u, SN.bolt - 0.13, SN.bolt - 0.09) - ramp(u, SN.bolt, SN.bolt + 0.045);
        A.bolt = ramp(u, SN.bolt - 0.09, SN.bolt - 0.04) - rush(u, SN.bolt - 0.03, SN.bolt);
      },
    },
  },
  rocket: {
    mag: {
      pose: [[0, -3, -2, 2, 6, 6, 10], [RO.open, -5, -4, 3, -4, 9, 16], [RO.in + 0.06, -4, -2, 2, 2, 7, 10], [RO.close, ...NONE]],
      left: [[0, 'pack'], [RO.in + 0.08, 'grip']],
      hits: [[RO.open, 0, -1.2, 0, -3, 0, 1], [RO.in, 0, -1.4, 0.8, -3, 0, 1], [RO.close, 0, 1.6, 0.5, 4, 0, -2]],
      parts(A, u) {
        A.open = glide(u, RO.open - 0.05, RO.open + 0.05) - rush(u, RO.close - 0.1, RO.close); A.slip = rush(u, RO.open - 0.01, RO.open + 0.17);
        A.pack = u < RO.in ? 1 : 0; A.full = u < RO.in ? 0 : 1;
        A.out = 1 - rush(u, RO.in - 0.07, RO.in); A.away = 1 - ramp(u, RO.in - 0.28, RO.in - 0.07);
      },
    },
  },
};

/* --------------------------------------------------------------- Nahkampf */
// Zwei Hiebe im Wechsel: von rechts nach links, dann Rückhand. Genau bei HIT steht der Kopf der Zange in der Bildmitte.
// Der erste Stützpunkt wird beim Zuschlagen überschrieben: Es geht immer von dort los, wo die Zange gerade ist.
// Sie kehrt langsam zurück, so geht ein Hieb in den nächsten über.
const HIT = TIMING.melee.swing.hit;
export const SWING = [
  [[0, ...NONE], [0.045, 9, 9, 2, 26, -46, -30], [HIT, -2.4, 7, -11, 12, 8, 33], [0.135, -21, 0, -12, -6, 62, 74], [0.21, -29, -10, -4, -18, 80, 74], [0.36, -26, -9, -2, -8, 62, 50], [0.5, -17, -7, 0, -2, 36, 26], [0.7, ...NONE]],
  [[0, ...NONE], [0.045, -24, 7, 0, 14, 72, 60], [HIT, -12, 6, -14, 6, 8, -34], [0.14, 8, 0, -8, -6, -48, -62], [0.21, 14, -8, 0, -14, -58, -58], [0.34, 11, -8, 2, -10, -38, -38], [0.48, 6, -4, 1, -4, -18, -16], [0.66, ...NONE]],
];
