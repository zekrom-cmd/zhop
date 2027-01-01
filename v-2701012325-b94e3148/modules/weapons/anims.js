// Federn, Kurven und Zeitleisten für die Waffe in der Hand. Reine Rechnung ohne three und DOM.
//
// Eine Haltung sind immer sechs Zahlen: x, y, z in cm (rechts, hoch, zum Auge hin), dann kippen, drehen, rollen in Grad
// (Mündung hoch, Mündung nach links, Oberseite nach links).
import { TIMING, LOOK } from './timing.js';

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
// solo:  dasselbe, solange die linke Hand am Haken hängt: Die Waffe kippt weg und lädt sich aus dem Handgelenk, der Schacht bleibt unter dem Bild
// left/right: [ab u, woran die Hand greift]: grip, mag, bolt, shell, pack
// into:  u, bei dem Magazin, Patrone oder Bündel sitzt
// hits:  [u, Stoß], kurzer harter Schlag in die Waffe
// parts: bewegt die Teile, A = { out, away, bolt, lift, pump, open, shell, pack, full, slip, tick, spin, toss }
// look:  Waffe anschauen, an der Bildmitte vorbei. path statt pose: glatte Bahn. left 'look' = Hand folgt hand [u, vorn, hoch, rechts in cm, drei Winkel] im Waffenraum,
//        fist = Faust 0..1, point = Zeigefinger gestreckt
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

// Zittern nach einem Schlag, ab Stelle b
const ring = (u, b, hz, fade) => { const t = (u - b) * LOOK.t; return t > 0 ? Math.sin(t * hz) * Math.exp(-t * fade) : 0; };
const [L1, L2, L3] = LOOK.beats;

// Lagen der linken Hand, bei denen die Spitze des Zeigefingers etwas berührt: Manometer, Rettungsring, Mitte des Okulars, Jahresschild
const DIAL = [-15.5, 2.2, -11.9, 26.5, -56.3, -79.7], BUOY = [7.9, -7.4, -9.6, 42.9, -88.9, -73.8], GLASS = [-9.3, 6.2, -8.1, 29.4, -51.9, -79.2], SIGN = [7.4, 11, -12, 36.7, -52.7, -95.1];
// dasselbe d cm zurückgezogen, dazu um y und x cm versetzt
const off = ([f, y, x, p, w, r], d, dy = 0, dx = 0) => { const a = p * Math.PI / 180, b = w * Math.PI / 180; return [f - Math.cos(b) * Math.cos(a) * d, y - Math.sin(a) * d + dy, x + Math.sin(b) * Math.cos(a) * d + dx, p, w, r]; };
const palm = (dy, dx = 0) => [55.3, -19.1 + dy, -7.3 + dx, 5.6, -36.9, 75.2]; // offene Hand vor der Brust, im Kameraraum
// klackert von vorn nach hinten über die fünf Patronen am Halter, die letzte bei L2
const comb = (u, f, y = 0) => [u, f + 3.9, -5 + y, -5.2, 65.1, -116, -89.1], CLICK = 0.045;

export const LINES = {
  ar: {
    // Links zeigen, zweimal aufs Manometer klopfen, bis der Zeiger zappelt, rechts zeigen
    look: {
      path: [[0, ...NONE], [L1, -1, 1, 1, 4, 2, 4], [0.17, -2, -0.5, 4, 8, 40, 20], [0.29, -2.5, 0.2, 3, 10, 48, 26], [0.36, -1, 1, 1, 2, 10, 0], [0.41, -4.5, 3.6, 0, 5, 6, -6], [0.54, -5, 4, -1, 6, 4, -8], [0.68, -4, 3.5, 3, 20, -52, -12], [0.8, -4, 4, 3, 24, -60, -14], [0.92, -1, -0.5, 1, 4, -4, 4], [1, ...NONE]],
      left: [[0, 'grip'], [0.29, 'look'], [0.56, 'grip']], fist: 0.9, point: 1,
      hand: [[0.29, ...off(DIAL, 12)], [L2 - 0.075, ...off(DIAL, 4)], [L2 - 0.055, ...DIAL], [L2 - 0.03, ...off(DIAL, 5)], [L2, ...DIAL], [L2 + 0.03, ...off(DIAL, 4)], [0.56, ...off(DIAL, 5)]],
      hits: [[L1, 0, 0.5, 0, 1.5, 0, -2], [L2 - 0.055, 0.2, 0, -0.2, 0, -1, 1], [L2, 0.4, 0, -0.3, 0.5, -2, 2], [L3, 0, 0.6, -0.4, 1.5, 0, -2]],
      parts(A, u) { A.tick = 0.12 * ring(u, L2 - 0.055, 50, 9) + 0.3 * ring(u, L2, 42, 4); },
    },
    mag: {
      pose: [
        [0, -3, 6, 2, 12, 3, -36], [AR.out, -3.2, 7, 2, 15, 4, -40], [AR.out + 0.1, -2.6, 5, 2, 11, 3, -31], [AR.in - 0.13, -3.2, 6.6, 2.4, 14, 4, -39],
        [AR.in + 0.05, 1, -1.2, 2, 3, 3, 14], [AR.bolt + 0.02, ...NONE],
      ],
      solo: [[0, 3, -7, 3, 24, -8, -20], [AR.in - 0.13, 3, -11, 3, 14, -8, -24], [AR.in, 2, -5, 2, 24, -4, -12], [AR.bolt - 0.13, 1, -2, 3, 26, 0, -4], [AR.bolt + 0.02, ...NONE]], into: AR.in,
      left: [[0, 'mag'], [AR.in + 0.04, 'bolt'], [AR.bolt + 0.02, 'grip']],
      hits: [[AR.out, 0, -0.8, 0, -2, 0, 2], [AR.in, 0, 1.8, 0.4, 3.5, 0, -3], [AR.bolt - 0.1, 0, 0, 1, 0.8, 0, 0], [AR.bolt, 0, 0, -1.3, -2, 0, 1.5]],
      parts(A, u) { magazine(A, u, AR.out, AR.in); A.bolt = ramp(u, AR.bolt - 0.13, AR.bolt - 0.03) - rush(u, AR.bolt - 0.02, AR.bolt); A.full = u > AR.bolt ? 1 : 0; },
    },
  },
  shotgun: {
    // Mit dem Finger über die Patronen, den Anker zeigen, einmal senkrecht durchladen
    look: {
      path: [[0, ...NONE], [L1, -1, 1, 1, 4, 2, -6], [0.18, -1, -1.2, 4, 5, 46, -29], [0.44, -1.5, -0.8, 3, 6, 49, -31], [0.5, 2, -5, -2, 10, 6, -8], [0.58, -1.5, 2.6, -8, 46, -16, 16], [0.67, -2, 3, -8, 49, -20, 17], [0.76, 4, -0.5, 0, 48, 3, -10], [0.86, 4, -0.5, 1, 50, 4, -13], [0.94, 1, -1.5, 0, 6, -2, 0], [1, ...NONE]],
      left: [[0, 'grip'], [0.17, 'look'], [L2 + 0.02, 'grip']], fist: 0.9, point: 1,
      hand: [[0.17, ...comb(0, 20, -2).slice(1)], ...[14, 11.5, 9, 6.5, 4].flatMap((f, i) => [comb(L2 - (4 - i) * CLICK, f), comb(L2 - (3.5 - i) * CLICK, f - 1.25, -0.6)])],
      hits: [[L1, 0, 0.5, 0, 1.5, 0, -2], ...[4, 3, 2, 1].map((i) => [L2 - i * CLICK, 0, 0, 0, 0.5, -0.4, 0.8]), [L2, 0.3, -0.3, 0, -1, -1.5, 2], [0.79, 0, -0.6, 2.2, 2.5, 0, -1.5], [L3, 0, 0.6, -2.6, -4, 0, 2]],
      parts(A, u) { A.pump = ramp(u, 0.74, 0.79) - rush(u, 0.83, L3); },
    },
    // Lauf hoch und durchladen: Von hinten sieht man den Weg des Vorderschafts nur, wenn die Waffe dabei aufsteigt
    cycle: {
      time: PC.at + PC.dur,
      pose: [[0, ...NONE], ...cycle(PC, [[-0.22, -1.5, 1.5, 1, 15, 5, 13], [0.36, 0.5, -1.5, 4, 17, 3, 5], [0.62, -0.5, -0.5, 0, 5, 2, 2], [0.95, ...NONE]])],
      solo: [[0, ...NONE], ...cycle(PC, [[-0.22, 0, 1, 1, 26, 2, -8], [0.36, 0, -4, 4, 32, 2, -8], [0.62, 0, 1, -2, 2, 0, 0], [0.95, ...NONE]])],
      hits: cycle(PC, [[0.42, 0, -0.6, 2.6, 3, 0, -2], [0.92, 0, 0.5, -3, -4.5, 0, 2.5]]),
      parts(A, u) { A.pump = back(PC, u, [0.02, 0.42, 0.5, 0.92]); },
    },
    open: { pose: [[0, -4, 6, 2, 12, 3, -68]], solo: [[0, 3, -7, 3, 24, -6, -30]], left: [[0, 'shell']], parts(A) { A.shell = 1; A.away = 1; } },
    shell: {
      pose: [[0, -4, 6, 2, 12, 3, -68], [SI - 0.22, -3.4, 7, 2.4, 14, 2, -73], [SI + 0.08, -4, 5.8, 1.8, 12, 4, -68]],
      solo: [[0, 3, -7, 3, 24, -6, -30], [SI - 0.25, 3, -11, 3, 12, -6, -34], [SI, 3, -5, 2, 28, -5, -26]], into: SI,
      left: [[0, 'shell']],
      hits: [[SI, 0.3, 0.8, -0.7, 1.8, 0, -2.5]],
      parts(A, u) { A.shell = u < SI + 0.02 ? 1 : 0; A.out = 1 - rush(u, SI - 0.2, SI); A.away = 1 - glide(u, 0, SI - 0.18) + ramp(u, SI + 0.08, 0.98); },
    },
    close: {
      pose: [[0, -1, 1, 1, 4, 3, -10], [0.6, ...NONE]],
      left: [[0, 'grip']],
      hits: [[SR + 0.12, 0, 0, 1.2, 1, 0, 0], [SR + 0.5, 0, 0, -1.5, -2, 0, 1.5]],
      parts(A, u) { A.pump = ramp(u, SR - 0.1, SR + 0.14) - rush(u, SR + 0.2, SR + 0.5); },
    },
  },
  sniper: {
    // Den Rettungsring antippen, das Okular blank wischen, die andere Seite zeigen
    look: {
      path: [[0, ...NONE], [L1, -1, 1, 1, 4, 2, 4], [0.16, 0, 5, 2, -9, 36, 6], [0.28, -0.5, 5.6, 2, -11, 41, 4], [0.38, -4, 1.5, 2, 2, 6, -4], [0.6, -4.5, 1.9, 1, 2, 3, -7], [0.72, -4, 5, 2, 18, -52, -8], [0.82, -4.5, 5.5, 2, 21, -60, -11], [0.93, -0.5, -1, 1, 4, -4, 3], [1, ...NONE]],
      left: [[0, 'grip'], [0.13, 'look'], [0.64, 'grip']], fist: 0.9, point: 1,
      hand: [[0.13, ...off(BUOY, 9)], [0.215, ...off(BUOY, 4)], [0.24, ...BUOY], [0.27, ...off(BUOY, 5)], [0.38, ...off(GLASS, 5)], [0.42, ...off(GLASS, 0, -0.6, -1.4)], [L2, ...off(GLASS, 0, 0.4, 1.3)], [0.5, ...off(GLASS, 0, 0.7, -1.3)], [0.54, ...off(GLASS, 0, -0.3, 1.4)], [0.58, ...off(GLASS, 0, -0.5, -1.2)], [0.62, ...off(GLASS, 5, 1, 0)]],
      hits: [[L1, 0, 0.5, 0, 1.5, 0, -2], [0.24, 0.3, 0.2, 0, 0.5, -1.5, 1.5], [L2, 0.3, 0, 0, 0, -0.8, 0.8], [0.5, -0.3, 0, 0, 0, 0.8, -0.8], [0.54, 0.3, 0, 0, 0, -0.8, 0.8], [L3, 0, 0.6, -0.4, 1.5, 0, -2]],
      parts() {},
    },
    cycle: {
      time: SC.at + SC.dur,
      pose: [[0, ...NONE], ...cycle(SC, [[-0.1, -2, 0.5, 1, 3, 3, 14], [0.85, ...NONE]])],
      solo: [[0, ...NONE], ...cycle(SC, [[-0.1, 0, 1, 1, 24, 0, -10], [0.3, 0, -4, 4, 30, 0, -10], [0.56, 0, 1, -2, 2, 0, 0], [0.85, ...NONE]])],
      right: [[0, 'grip'], ...cycle(SC, [[-0.12, 'bolt'], [0.86, 'grip']])],
      hits: cycle(SC, [[0.2, 0, 0.3, 0, 0, 0, 2], [0.48, 0, 0, 1.5, 1.6, 0, 0], [0.72, 0, 0, -1.4, -1.6, 0, 0], [0.84, 0, -0.3, 0, 0, 0, -2.4]]),
      parts(A, u) { A.lift = back(SC, u, [0.08, 0.22, 0.72, 0.84]); A.bolt = back(SC, u, [0.22, 0.48, 0.54, 0.72]); },
    },
    // Hoch vors Gesicht und auf die Seite gerollt, der Schacht zeigt zu dir: Man sieht das Magazin herauskommen und das neue einrasten
    mag: {
      pose: [
        [0, -4.5, 9, 4, 28, -8, -43], [SN.out, -4.2, 10, 4, 31, -9, -47], [SN.out + 0.09, -4.5, 8.4, 4, 27, -8, -42], [SN.in - 0.13, -4.8, 9.2, 4, 29, -9, -46],
        [SN.in + 0.05, -2, 0.5, 1, 4, 3, 14], [SN.bolt + 0.06, ...NONE],
      ],
      solo: [[0, 3, -8, 3, 22, -8, -20], [SN.in - 0.13, 3, -12, 3, 12, -8, -24], [SN.in, 2, -5, 2, 24, -4, -12], [SN.bolt - 0.12, 1, -3, 3, 28, 0, -6], [SN.bolt + 0.02, ...NONE]], into: SN.in,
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
    // Aufs Jahresschild tippen, bei L2 aufklappen und in die Rohre schauen, bei L3 zuschnappen lassen
    look: {
      path: [[0, ...NONE], [L1, -1, 1, 1, 3, 1, 3], [0.15, -13, 0, 3, -8, 3, 0], [0.32, -13.5, 0.6, 3, -9, 0, -1], [0.46, -12, 0, 2, 9, 32, 9], [0.58, -12.5, 0.8, 1, 13, 45, 6], [0.76, -13, -1, 4, -3, 14, 14], [0.88, -8, 1, 1, 12, 20, 3], [0.95, -1, -1.5, 1, 0, 3, 1], [1, ...NONE]],
      left: [[0, 'grip'], [0.11, 'look'], [0.33, 'grip']], fist: 0.9, point: 1,
      hand: [[0.11, ...off(SIGN, 10)], [0.215, ...off(SIGN, 4)], [0.235, ...SIGN], [0.26, ...off(SIGN, 4)], [0.285, ...SIGN], [0.33, ...off(SIGN, 6)]],
      hits: [[L1, 0, 0.5, 0, 1.5, 0, -2], [0.235, 0.2, 0, 0, 0.6, -1.4, 2], [0.285, 0.3, 0, 0, 0.8, -2, 3], [L2, 0, -1.2, 0, -3, 0, 1], [L3, 0, 1.4, 0.5, 4, 0, -2]],
      parts(A, u) { A.open = glide(u, L2 - 0.02, L2 + 0.05) - rush(u, L3 - 0.07, L3); },
    },
    mag: {
      pose: [[0, -3, -2, 2, 6, 6, 10], [RO.open, -5, -4, 3, -4, 9, 16], [RO.in + 0.06, -4, -2, 2, 2, 7, 10], [RO.close, ...NONE]],
      solo: [[0, 2, -7, 3, 18, -4, 6], [RO.open, 2, -12, 3, 4, -4, 10], [RO.in, 2, -6, 2, 20, -4, 6], [RO.close, ...NONE]], into: RO.in,
      left: [[0, 'pack'], [RO.in + 0.08, 'grip']],
      hits: [[RO.open, 0, -1.2, 0, -3, 0, 1], [RO.in, 0, -1.4, 0.8, -3, 0, 1], [RO.close, 0, 1.6, 0.5, 4, 0, -2]],
      parts(A, u) {
        A.open = glide(u, RO.open - 0.05, RO.open + 0.05) - rush(u, RO.close - 0.1, RO.close); A.slip = rush(u, RO.open - 0.01, RO.open + 0.17);
        A.pack = u < RO.in ? 1 : 0; A.full = u < RO.in ? 0 : 1;
        A.out = 1 - rush(u, RO.in - 0.07, RO.in); A.away = 1 - ramp(u, RO.in - 0.28, RO.in - 0.07);
      },
    },
  },
  melee: {
    // Um die Hand wirbeln, hochwerfen, bei L2 fangen, WUMMS zeigen, bei L3 in die linke Hand klatschen (free: hand gilt im Kameraraum)
    look: {
      path: [[0, ...NONE], [L1, 0, -2.5, 1, -6, 4, -8], [0.14, -3, 2, 0, 6, 0, 8], [0.25, -4, 2.5, 0, 4, 4, 6], [0.29, -4, -1.5, 1, -6, 4, 2], [0.33, -4.5, 3, 0, 6, 2, 4], [0.45, -5, 2.5, 0, 2, 2, 4], [0.48, -5, -1.5, 1, -8, 4, 0], [0.57, -14, 1, 2, -2, 8, -58], [0.71, -15, 1.6, 2, -2, 10, -66], [0.79, -9, 6, 0, 2, 12, 10], [L3 - 0.03, -9, 3.2, 2, -2, 20, 71], [0.92, -9, 3, 2, -2, 20, 68], [1, ...NONE]],
      left: [[0, 'grip'], [0.66, 'look'], [0.94, 'grip']], fist: 0.35, free: true,
      hand: [[0.66, ...palm(-13, -6)], [0.8, ...palm(-5)], [L3 - 0.02, ...palm(-1.6)], [L3 + 0.01, ...palm(0)], [0.94, ...palm(-2)]],
      hits: [[L2, 0, -1, 0.4, -3, 0, 2], [L3, 0, -0.8, 0, -1.5, 0, 4]],
      parts(A, u) { const t = ramp(u, 0.3, L2), h = (u - 0.3) / (L2 - 0.3); A.spin = ramp(u, 0.07, 0.26) + t; A.toss = h > 0 && h < 1 ? 0.72 * h * (1 - h) : 0; },
    },
  },
};

/* --------------------------------------------------------------- Nahkampf */
// Zwei Hiebe im Wechsel: von rechts oben quer durchs Bild nach links, dann Rückhand zurück. Genau bei HIT ist das Maul in der Bildmitte.
// Danach bleibt die Zange am Rand stehen und holt dort gleich für den nächsten Hieb aus: Mit gehaltenem Feuer pendelt sie von Rand zu Rand.
// Der erste Stützpunkt wird beim Zuschlagen überschrieben: Es geht immer von dort los, wo die Zange gerade ist.
const HIT = TIMING.melee.swing.hit;
export const REST = [5, 0.5, 1, -34, 0, -8]; // Ruhe: vorgebeugt und tief, damit der Kopf nicht neben der Bildmitte die Sicht nimmt
export const COURSE = [12.5, -5, -4, -50, -14, -12]; // Ruhe im Parcours: klein unten rechts in der Ecke, damit man sieht, wo man landet
export const SWING = [
  [[0, ...NONE], [0.045, 9, 9, 2, 26, -46, -30], [HIT, -3, 5, -11, -4, 10, 26], [0.122, -17, 8, -10, -4, 36, 64], [0.16, -27, 8, -2, 0, 54, 72], [0.22, -32, 8, 3, 2, 62, 66], [0.32, -31, 8, 2, 12, 62, 54], [0.5, -22, 5, 0, 12, 42, 30], [0.8, ...REST]],
  [[0, ...NONE], [0.045, -28, 10, 0, 28, 62, 44], [HIT, -18, 5, -12, -4, 4, -10], [0.122, -3, 8, -8, -6, -34, -58], [0.16, 2, 10, -3, -2, -48, -74], [0.22, 4, 11, 0, 4, -56, -72], [0.32, 5, 10, 1, 10, -56, -60], [0.5, 5, 6, 0, 8, -34, -30], [0.8, ...REST]],
];
export const TRAIL = { n: 16, time: 0.062, from: 0.05, to: 0.2 }; // Schweif: Stützstellen, Länge in s, Teil des Hiebs, in dem man ihn sieht
