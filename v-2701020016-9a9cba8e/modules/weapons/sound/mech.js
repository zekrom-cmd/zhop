// Mechanik: Nachladen, Verschlüsse, Pumpen, Ziehen, Hülsen und die Rohrzange. Gebaut aus echten Aufnahmen (Liste in tools/tape/mech.mjs).
// Ein Klang ist eine kleine Partitur: Jeder Griff ist ein Stück Band, dessen Schlag auf die Millisekunde genau liegt. Was gerechnet ist, gibt
// nur dazu, was den Studioaufnahmen fehlt: Gewicht unter 250 Hz, Tonhöhe, Luftzug. Die Zeiten passen zu anims.js.
// lead = Sekunden vom Anfang bis zum Hauptanschlag (vorher schabt es schon): Wer den Klang auf einen Zeitpunkt aus timing.js legt,
// startet ihn um lead früher. Ohne lead sitzt der Anfang auf dem Zeitpunkt.
import { SR, rng, range, buf, noise, filter, svf, perc, each, drive, mix, pan, norm, trim, fade, widen } from './dsp.js';
import { tape } from './tape.js';
import { TAPES } from './data/mech.js';

const TAU = Math.PI * 2, ms = 0.001, band = tape(TAPES);

/* -------------------------------------------------------------- Griffe */
// Wo auf dem Band ein Griff anfängt, wo er anschlägt und wo er aufhört (Sekunden, gemessen). Ohne Eintrag: Schlag bei 0.
const AT = {
  arKlinke: [0.018, 0.0287, 0.075], arRaus: [0.022, 0.0838, 0.22], arRein: [0.045, 0.1523, 0.262], arKlack: [0.02, 0.0518, 0.23], arZug: [0.05, 0.2216, 0.33],
  arVor: [0.02, 0.0636, 0.19], arVor2: [0.016, 0.0394, 0.13], arTrocken: [0.016, 0.0285, 0.095],
  snLos: [0.016, 0.0254, 0.12], snRaus: [0.016, 0.072, 0.18], snRein: [0.02, 0.1076, 0.265], snKlick: [0.016, 0.1513, 0.22], snHoch: [0.014, 0.03, 0.13], snHoch2: [0.018, 0.0385, 0.175],
  snZurueck: [0.018, 0.1115, 0.255], snZurueck2: [0.03, 0.1281, 0.255], snVor: [0.02, 0.1295, 0.255], snVor2: [0.012, 0.1067, 0.215], snRunter: [0.0175, 0.0234, 0.18], snRunter2: [0.014, 0.0223, 0.15], snHebel: [0.014, 0.0583, 0.14],
  sgAuf: [0.018, 0.1734, 0.265], sgAuf2: [0.02, 0.1198, 0.205], sgZu: [0.012, 0.1474, 0.255], sgZu2: [0.012, 0.1381, 0.215], sgHin: ['sgTief', 0.05, 0.0722, 0.165], sgHer: ['sgTief', 0.174, 0.194, 0.355],
  sgPatrone: [0.018, 0.1098, 0.21], sgPatrone2: [0.012, 0.1288, 0.215], sgRiegel: [0.015, 0.0207, 0.225], sgTick: [0.012, 0.1035, 0.14],
  rkSchelle: [0.02, 0.0297, 0.19], rkZu: [0.01, 0.0169, 0.17], rkQuietsch: [0.012, 0.0328, 0.175], rkTopf: [0.004, 0.0111, 0.235], rkPappe: [0.01, 0.24, 0.265], rkKarton: [0.01, 0.0194, 0.16], rkHebel: [0.002, 0.0125, 0.19],
  zHammer: [0.002, 0.0044, 0.185], zHammer2: [0.002, 0.0043, 0.225], zFaust: [0.016, 0.0201, 0.35], zFaust2: [0.018, 0.023, 0.35], zFaust3: [0.022, 0.0272, 0.35], zSpan: [0.002, 0.0041, 0.185], zSpan2: [0.005, 0.0091, 0.215],
  zMine: [0.006, 0.0085, 0.215], zMine2: [0.002, 0.0039, 0.215], zHolz: [0.004, 0.009, 0.195], zHolz2: [0.002, 0.0066, 0.195],
  zHieb: [0.005, 0.1, 0.245], zHieb2: [0.005, 0.115, 0.235], zRatsche: [0.006, 0.0105, 0.155], stoff: [0.01, 0.0622, 0.35], stoff2: [0.005, 0.0149, 0.25], leder: [0.01, 0.0576, 0.185], griff: [0.014, 0.0258, 0.145], trocken2: [0.012, 0.0173, 0.095],
  messing: [0.0145, 0.0163, 0.2], messing2: [0.0155, 0.0173, 0.195], messing3: [0.0136, 0.0154, 0.12], messing4: [0.0143, 0.0161, 0.2], messing5: [0.015, 0.0168, 0.117], schrot: [0.016, 0.0187, 0.056], schrot2: [0.0155, 0.0182, 0.036], schrot3: [0.0143, 0.017, 0.041],
};
// Ein Griff vom Band: [Klang, Sekunden bis zum Schlag]. lead = höchstens so viele ms vor dem Schlag anfangen, pre = Lautstärke davor (Schaben),
// rise = wie steil es zum Schlag hin anschwillt, tail = Ausklang in ms (0 = wie aufgenommen), body = dB bei bf Hz, high = dB ab 5 kHz, push = Sättigung: staucht die Spitze, der Körper dahinter wird dicker,
// deep = derselbe Schlag noch einmal, gut eine Oktave tiefer: Masse aus der echten Aufnahme statt aus dem Rechner
function grip(name, { rate = 1, lead = 999, pre = 0.6, rise = 0, tail = 0, body = 0, bf = 420, high = 0, hp = 0, lp = 0, push = 2, deep = 0 } = {}) {
  const at = AT[name] ?? [0, 0, 9], [src, a, hit, end] = typeof at[0] === 'string' ? at : [name, ...at], from = Math.max(a, hit - lead * ms * rate), t0 = (hit - from) / rate;
  const x = band(src, { rate, from, sec: (end - from) / rate, fade: 0.01 });
  if (hp) filter(x, 'hp', hp); if (lp) filter(x, 'lp', lp); if (body) filter(x, 'peak', bf, 0.6, body); if (high) filter(x, 'high', 5000, 0.7, high);
  const n0 = t0 * SR, soft = 0.003 * SR, hold = n0 + 0.007 * SR, k = tail ? 1 / (tail * ms * SR) : 0;
  for (let i = 0; i < x.length; i++) x[i] *= i < n0 - soft ? pre * (i / n0) ** rise : i < n0 ? 1 - (1 - pre) * (n0 - i) / soft : i > hold ? Math.exp((hold - i) * k) : 1;
  drive(norm(fade(x, Math.min(0.0015, t0), 0.008)), push);
  if (deep) mix(x, norm(perc(filter(band(src, { rate: rate * 0.42, from: hit - 0.0006, sec: Math.min(0.07, x.length / SR - t0), fade: 0.01 }), 'lp', 850), 0.015)), deep, Math.max(0, t0 - 0.0014 / rate));
  return [x, t0];
}

/* ------------------------------------------------------------ Gerechnet */
// Ein Bauteil ist eine Liste von Klangfarben [Hz, Lautstärke, Abklingen ms]. Jede wird zu n dicht liegenden, unharmonischen Schwingungen: Blech statt Glöckchen.
const body = (seed, ...bands) => {
  const r = rng(seed);
  return bands.flatMap(([f, g, tau, n = f < 1500 ? 3 : f < 4000 ? 4 : 5, w = 0.13]) => Array.from({ length: n }, (_, k) => [f * (1 + w * (2 * (k + r()) / n - 1)), tau * ms * range(r, 0.8, 1.2), g * range(r, 0.6, 1)]));
};
const T = {
  tube: body(33, [560, 0.8, 16], [1040, 1, 17], [1900, 0.7, 14], [3600, 0.4, 10]),
  shell: body(34, [520, 0.9, 7], [930, 1, 7], [1700, 0.5, 5], [3100, 0.2, 3]),
  glass: body(53, [4300, 1, 14], [7100, 0.7, 9], [10400, 0.4, 6]),
  iron: body(62, [455, 0.7, 46, 3, 0.02], [787, 0.8, 40, 3, 0.02], [1060, 0.8, 36, 3, 0.02], [1779, 0.7, 30, 3, 0.02], [2870, 0.5, 24, 3, 0.02]),
};
// Kontakt: ein weicher Buckel von w ms mit Fläche 1. Kurz heißt hart und hell, lang heißt weich und dumpf.
function bump(sec, w) { const x = buf(sec), n = Math.min(x.length, Math.max(3, Math.round(w * ms * SR))); for (let i = 0; i < n; i++) x[i] = (1 - Math.cos(TAU * (i + 0.5) / n)) / n; return x; }
// Körper anregen und ausklingen lassen. Jeder Aufruf trifft eine andere Stelle: Lautstärken würfeln, Tonhöhe minimal.
function ring(x, modes, r, p = 1) {
  const o = new Float32Array(x.length + Math.round(Math.max(...modes.map((m) => m[1])) * 7.5 * SR));
  for (const [f0, tau, amp] of modes) {
    const f = f0 * p * (1 + (r() - 0.5) * 0.02), b0 = amp * range(r, 0.35, 1.3); if (f > SR * 0.45) continue;
    const w = TAU * f / SR, d = Math.exp(-1 / (tau * SR)), a1 = 2 * d * Math.cos(w), a2 = -d * d, b = b0 * Math.sin(w), n = Math.min(o.length, x.length + Math.round(tau * 7.5 * SR));
    let y1 = 0, y2 = 0;
    for (let i = 0; i < n; i++) { const y = (i < x.length ? b * x[i] : 0) + a1 * y1 + a2 * y2; y2 = y1; y1 = y; o[i] += y; }
  }
  return norm(o);
}
const tock = (r, modes, p = 1, w = 0.3) => ring(bump(0.004, w), modes, r, p);
// Gewicht in der Hand: stumpfer, tiefer Stoß aus drei stark gedämpften Tönen, damit es nicht wie eine Trommel wummert
const thud = (r, f, tau) => ring(bump(0.004, 2), [[f, tau * ms, 1], [f * 1.62, tau * ms * 0.7, 0.7], [f * 2.45, tau * ms * 0.5, 0.5]], r);
// Druckluft: echtes Rauschen aus der Pistole, das mit dem Druck dunkler wird
const air = (tau, f = 9000) => norm(perc(svf(band('luft', { sec: Math.min(0.24, tau * ms * 6) }), 'lp', (t) => f * (0.35 + 0.65 * Math.exp(-t / (tau * ms))), 0.7), tau * ms, { a: 0.0015 }));
// Luftzug: Rauschen, dessen Tonhöhe und Kraft dem Tempo folgen. arc(t) = Tempo 0..1
const whoosh = (r, sec, arc, f0, f1, q, pow = 1.6) => norm(each(svf(svf(noise(sec, r), 'bp', (t) => f0 + (f1 - f0) * arc(t), q), 'bp', (t) => f0 + (f1 - f0) * arc(t), q * 0.6), (s, t) => s * (0.03 + arc(t) ** pow) * Math.min(1, t / 0.002, (sec - t) / 0.04)));

/* ------------------------------------------------------------- Partitur */
// fn(add, r, v): add(ms, Lautstärke, Klang oder Griff, Pan). Bei einem Griff liegt der Schlag auf ms. Danach fast trockener Raum (Rückwürfe von
// Boden, Körper und Wand), Breite, etwas Sättigung, volle Spitze.
// push darf je Variante anders sein: Mehr macht dichter, so sind bei gleicher Spitze alle gleich laut. Die Breite ist ein verwaschener Abdruck der Höhen, links plus, rechts minus: Auf Mono gemischt hebt er sich auf, fremde Waffen klingen also unverändert.
const play = (seed, fn, { wet = 0.08, push = 1.3, lo = 55, wide = 0.3 } = {}) => (v) => {
  const r = rng(seed * 97 + v), list = [];
  fn((at, g, x, p = 0) => { const [y, t0] = Array.isArray(x) ? x : [x, 0]; list.push([at * ms - t0, g, y, p]); }, r, v);
  const sec = Math.max(...list.map(([at, , x]) => at + x.length / SR)) + 0.03, o = [buf(sec), buf(sec)];
  for (const [at, g, x, p] of list) mix(o, p ? pan(x, p) : x, g, at);
  const mid = filter(o[0].map((s, i) => (s + o[1][i]) / 2), 'hp', 300), near = filter(mid.slice(), 'lp', 3600), [a, b] = widen(filter(mid, 'hp', 700), 1);
  for (const [k, t] of [[9.7, 12.4], [16.3, 14.1], [22.6, 26.5], [35.2, 31.3]].entries()) t.forEach((at, c) => mix(o[c], near, wet * 0.68 ** k, at * ms));
  mix(o[0], a, wide); mix(o[0], b, -wide); mix(o[1], a, -wide); mix(o[1], b, wide);
  for (const c of o) filter(c, 'hp', lo);
  norm(o); for (const c of o) drive(c, push[v] ?? push);
  return norm(trim(o, 0.0015), 0.95);
};
const mono = (fn) => (v) => { const [a, b] = fn(v); return norm(a.map((s, i) => s + b[i]), 0.95); };

// Griff in die Tasche nach dem nächsten Magazin, leise: Ärmel, bei at packt die Hand zu
function grab(add, at, rate = 1) { add(at - 60, 0.07, grip('stoff2', { rate, tail: 70, push: 1 })); add(at, 0.13, grip('griff', { rate: rate * 0.95, tail: 30 })); }
// Kleines loses Zeug klimpert: n Stöße zwischen a und b ms, die leiser werden
function loose(add, r, name, n, a, b, g, o = {}) { for (let k = 0; k < n; k++) add(a + (b - a) * (k + range(r, 0.1, 0.9)) / n, g * range(r, 0.5, 1) * (1 - 0.6 * k / n), grip(name, { rate: range(r, 0.9, 1.3), lead: 2, tail: 9, ...o })); }
// Kutter: Eisen, einen Hauch später das Holz, darunter das Gewicht. how = 'sgHin' oder 'sgHer', der dicke Körper unter der Studioaufnahme
function slam(add, r, at, name, how, lf, { rate = 1, lead = 999, g = 1 } = {}) {
  add(at, g, grip(name, { rate, lead, pre: 0.42, tail: 32, body: 7, bf: 500, push: 2.6, deep: 0.55 }));
  add(at, g * 0.75, grip(how, { rate: rate * 0.96, lead: 12, pre: 0.4, tail: 28, body: 3, high: -3, push: 2.4 }));
  add(at + 2, g * 0.42, grip('zHolz', { rate: 1.25, tail: 26 })); add(at, g * 0.5, thud(r, lf, 16));
}

export const MECH = {
  /* Niethammer: Druckluftwerkzeug, kompakt und knackig, im Magazin rasseln Nieten */
  'ar.out': { n: 1, gain: 0.275, make: play(1, (add, r) => {
    add(2, 0.75, grip('arKlinke', { lead: 2, tail: 16, body: 4, deep: 0.3 })); add(2, 0.22, thud(r, 190, 7)); add(8, 0.16, air(15));
    add(62, 1, grip('arRaus', { lead: 50, pre: 0.45, tail: 28, body: 5, deep: 0.35 })); add(62, 0.22, thud(r, 165, 8));
    loose(add, r, 'messing5', 5, 76, 190, 0.05, { rate: 0.8 });
    grab(add, 205);
  }) },
  // Nach dem Einrasten greift die Hand den Ladehebel und zieht ihn zurück (232 bis 387 nach dem Anschlag), leise
  'ar.in': { n: 1, gain: 0.449, lead: 0.078, make: play(2, (add, r) => {
    add(78, 1, grip('arRein', { lead: 78, pre: 0.55, tail: 40, body: 5, deep: 0.5 })); add(78, 0.75, grip('arKlack', { lead: 24, tail: 34, body: 4 }));
    add(78, 0.4, thud(r, 150, 9)); add(90, 0.2, air(24)); loose(add, r, 'messing5', 5, 92, 200, 0.045, { rate: 0.8 });
    add(465, 0.32, grip('arZug', { lead: 170, pre: 0.8, tail: 26, body: 3 }));
  }) },
  'ar.bolt': { n: 1, gain: 0.352, lead: 0.042, make: play(3, (add, r) => {
    add(42, 1, grip('arVor', { lead: 42, tail: 30, body: 6, deep: 0.45 })); add(42, 0.55, grip('arVor2', { rate: 0.94, lead: 18, tail: 26, body: 4 }));
    add(42, 0.38, thud(r, 185, 8)); add(55, 0.34, air(24)); // erst schlägt es an, dann öffnet das Ventil
  }) },
  'ar.draw': { n: 1, gain: 0.252, make: play(4, (add, r) => {
    add(6, 0.75, grip('griff', { lead: 6, tail: 26, body: 3 })); add(9, 0.45, grip('arKlinke', { rate: 0.9, lead: 5, tail: 20, lp: 4000 })); add(6, 0.35, thud(r, 140, 11));
    add(40, 0.14, grip('stoff', { rate: 1.3, tail: 70, push: 1 })); loose(add, r, 'messing5', 3, 60, 150, 0.06, { rate: 0.8 });
    add(205, 1, grip('arVor2', { lead: 20, tail: 22, body: 5, deep: 0.35 })); add(205, 0.25, thud(r, 200, 9)); add(219, 0.17, air(17));
  }) },

  /* Lotse: präzise, geölt, teuer */
  'sniper.out': { n: 1, gain: 0.266, make: play(11, (add, r) => {
    add(2, 0.85, grip('snLos', { lead: 2, tail: 24, body: 4, deep: 0.35 })); add(2, 0.2, thud(r, 190, 9));
    add(97, 1, grip('snRaus', { rate: 0.95, lead: 60, pre: 0.7, tail: 34, body: 4, deep: 0.5 })); add(97, 0.32, thud(r, 145, 12));
    grab(add, 262, 0.85);
  }) },
  // Danach geht der Verschluss auf: Der Stängel ist 273 nach dem Anschlag oben, 370 danach steht der Verschluss hinten
  'sniper.in': { n: 1, gain: 0.329, lead: 0.108, make: play(12, (add, r) => {
    add(108, 0.8, grip('snKlick', { lead: 108, pre: 0.4, tail: 24, body: 4 })); add(108, 1, grip('snRein', { rate: 0.92, lead: 10, tail: 42, body: 6, deep: 0.6 }));
    add(108, 0.45, thud(r, 132, 13));
    add(381, 0.36, grip('snHoch', { lead: 14, tail: 22, body: 4 }), 0.2); add(478, 0.42, grip('snZurueck', { lead: 84, pre: 0.6, tail: 30, body: 4 }), 0.12);
  }) },
  // Stängel hoch 124, hinten 298, vorn 446, runter 521: wird immer schneller und rastet tief ein
  'sniper.bolt': { n: 2, gain: 0.511, make: play(13, (add, r, v) => {
    const [up, rear, front, down] = v ? ['snHoch2', 'snZurueck2', 'snVor2', 'snRunter2'] : ['snHoch', 'snZurueck', 'snVor', 'snRunter'];
    add(4, 0.12, grip('griff', { lead: 4, tail: 18 }), 0.2);
    add(124, 0.7, grip(up, { lead: 16, tail: 20, body: 4, deep: 0.35 }), 0.18); add(124, 0.16, thud(r, 190, 8));
    add(298, 0.9, grip(rear, { lead: 95, pre: 0.6, tail: 28, body: 5, deep: 0.55 }), 0.1); add(298, 0.4, thud(r, 126, 13));
    add(316, 0.1, grip('messing3', { rate: 0.85, lead: 1, tail: 34 }), 0.6);
    add(446, 0.9, grip(front, { lead: 100, pre: 0.55, tail: 18, body: 5, deep: 0.45 }), 0.1); add(446, 0.3, thud(r, 160, 10));
    add(521, 1, grip(down, { lead: 9, tail: 36, body: 6, deep: 0.65 }), 0.14); add(521, 0.5, thud(r, 138, 14));
  }) },
  'sniper.slam': { n: 1, gain: 0.315, lead: 0.07, make: play(14, (add, r) => {
    add(70, 0.95, grip('snVor2', { lead: 70, pre: 0.5, tail: 20, body: 5, deep: 0.5 }), 0.1); add(70, 0.32, thud(r, 155, 10));
    add(152, 1, grip('snRunter', { rate: 0.95, lead: 9, tail: 38, body: 6, deep: 0.65 }), 0.14); add(152, 0.45, grip('snHebel', { lead: 18, tail: 24, body: 3 }), 0.14); add(152, 0.5, thud(r, 138, 14));
  }) },
  // Leder, eine Schutzkappe tickt, dann verriegelt es doppelt
  'sniper.draw': { n: 1, gain: 0.232, make: play(15, (add, r) => {
    add(4, 0.7, grip('zFaust2', { rate: 1.7, lead: 2, tail: 22, high: 6, bf: 1200, body: 5 })); add(12, 0.45, grip('griff', { rate: 0.85, lead: 10, tail: 32 })); add(70, 0.3, grip('leder', { rate: 0.9, tail: 60, push: 1.2 }));
    add(160, 0.3, grip('trocken2', { rate: 0.9, lead: 4, tail: 10 }), -0.25);
    add(296, 1, grip('snHebel', { lead: 42, tail: 26, body: 5, deep: 0.4 }), 0.15); add(338, 0.7, grip('snRunter', { lead: 5, tail: 30, body: 5, deep: 0.5 }), 0.15); add(338, 0.3, thud(r, 145, 12));
  }) },

  /* Kutter: grob, schwer, Holz auf Eisen. Hinten 151, vorn 331 */
  'shotgun.pump': { n: 2, gain: 0.348, make: play(21, (add, r, v) => {
    add(4, 0.18, grip('zHolz', { rate: 1.4, tail: 14 })); add(6, 0.2, grip('griff', { lead: 6, tail: 20 }));
    slam(add, r, 151, v ? 'sgAuf2' : 'sgAuf', 'sgHin', 102, { rate: v ? 0.92 : 1.02, lead: 145, g: 0.9 });
    add(176, 0.1, grip('schrot', { rate: 0.8, lead: 2 }), 0.6);
    slam(add, r, 331, v ? 'sgZu2' : 'sgZu', 'sgHer', 116, { rate: v ? 0.96 : 1, lead: 135 });
  }, { push: [1.6, 1.88] }) },
  'shotgun.roll': { n: 1, gain: 0.265, make: play(22, (add, r) => {
    add(4, 0.8, grip('zHolz', { rate: 1.1, tail: 28, lp: 3000 })); add(6, 0.3, grip('griff', { lead: 6, tail: 26 })); add(4, 0.35, thud(r, 130, 16));
    loose(add, r, 'schrot', 4, 18, 86, 0.16);
    add(94, 1, grip('sgRiegel', { lead: 5, tail: 26, body: 6, deep: 0.5 })); add(96, 0.4, grip('zHolz', { rate: 1.3, tail: 20 })); add(94, 0.35, thud(r, 145, 12));
  }) },
  // Je voller das Rohr, desto kürzer die Luftsäule und desto höher der Klick
  'shotgun.shell': { n: 4, gain: 0.494, lead: 0.07, make: play(23, (add, r, v) => {
    const p = 2 ** (v * 1.7 / 12), q = rng(5);
    add(70, 1, grip('sgPatrone', { rate: p * 0.94, lead: 70, pre: 0.4, rise: 0.5, tail: 24, body: 5, deep: 0.35 })); add(70, 0.5, grip('sgPatrone2', { rate: p * 0.9, lead: 26, pre: 0.4, tail: 22, body: 6 }));
    add(70, 0.4, tock(q, T.tube, p)); add(70, 0.25, thud(q, 175 * p, 10));
  }) },
  'shotgun.rack': { n: 1, gain: 0.238, make: play(24, (add, r) => {
    slam(add, r, 31, 'sgAuf2', 'sgHin', 118, { rate: 1.1, lead: 31, g: 0.75 });
    slam(add, r, 121, 'sgZu', 'sgHer', 110, { rate: 1.06, lead: 66 });
  }, { push: 1.5 }) },
  'shotgun.draw': { n: 1, gain: 0.258, make: play(25, (add, r) => {
    add(4, 0.9, grip('zHolz', { tail: 34, lp: 2600 })); add(6, 0.35, grip('griff', { rate: 0.9, lead: 6, tail: 30 })); add(4, 0.5, thud(r, 115, 20));
    add(44, 0.13, grip('stoff', { tail: 80, push: 1 })); add(124, 0.28, grip('sgTick', { lead: 8, tail: 16, body: 3 }));
    add(240, 1, grip('sgRiegel', { rate: 0.92, lead: 5, tail: 34, body: 7, deep: 0.55 })); add(242, 0.45, grip('zHolz', { rate: 1.2, tail: 24 })); add(240, 0.4, thud(r, 125, 14));
  }) },

  /* Silvester: Blechrahmen, Papprohre, Holzstäbe */
  // timing.js nennt hier die Mitte der Klappbewegung, darum liegt lead zwischen Schelle und Anschlag
  'rocket.open': { n: 1, gain: 0.269, lead: 0.05, make: play(31, (add, r) => {
    add(4, 0.85, grip('rkSchelle', { lead: 4, tail: 26, body: 5 })); add(4, 0.25, thud(r, 200, 12)); add(30, 0.16, grip('rkQuietsch', { rate: 1.1, tail: 70, push: 1 }));
    add(110, 1, grip('rkBlech', { tail: 90 })); add(112, 0.4, grip('rkTopf', { rate: 0.9, lead: 2, tail: 50 })); add(110, 0.4, thud(r, 120, 20));
    add(390, 0.07, grip('rkPappe', { rate: 0.9, pre: 1, rise: 0.4, tail: 10, push: 1.2, high: -6 })); loose(add, r, 'rkHolz', 5, 180, 380, 0.16, { rate: 1.9 });
  }) },
  'rocket.in': { n: 1, gain: 0.249, lead: 0.1, make: play(32, (add, r) => {
    add(98, 0.34, grip('rkPappe', { rate: 1.3, lead: 98, pre: 1, rise: 1.6, tail: 10, push: 1.4 })); loose(add, r, 'rkHolz', 4, 8, 90, 0.16, { rate: 2 });
    for (const [k, t] of [0, 17, 32, 53].entries()) {
      add(100 + t, 1 - k * 0.13, grip(k % 2 ? 'rkRohr2' : 'rkRohr', { rate: 0.8 + 0.07 * k, tail: 26 })); add(100 + t, 0.6 - k * 0.08, grip('rkKarton', { rate: 1.05 + 0.08 * k, lead: 3, tail: 22, body: 4 }));
      add(100 + t, 0.32, thud(r, 128 + 17 * k, 16));
    }
    add(103, 0.3, grip('rkTopf', { rate: 0.95, lead: 2, tail: 40 }));
  }) },
  'rocket.close': { n: 1, gain: 0.308, lead: 0.06, make: play(33, (add, r) => {
    add(20, 0.14, grip('rkQuietsch', { rate: 1.3, tail: 30, push: 1 }));
    add(60, 1, grip('rkBlech', { rate: 0.92, tail: 60 })); add(60, 0.7, grip('rkZu', { rate: 0.9, lead: 6, tail: 32, body: 6 })); add(60, 0.55, thud(r, 92, 24));
    add(188, 1, grip('rkHebel', { lead: 9, tail: 34, body: 3 })); add(188, 0.6, grip('rkSchelle', { rate: 0.9, lead: 5, tail: 26, body: 5 })); add(188, 0.45, thud(r, 132, 19));
  }, { push: 1.5 }) },
  // Hohle Rohre, in denen die Stäbe klappern, dann scheppert der Blechrahmen
  'rocket.draw': { n: 1, gain: 0.185, make: play(34, (add, r) => {
    add(4, 0.9, grip('rkRohr', { rate: 0.7, tail: 34 })); add(6, 0.6, grip('rkKarton', { rate: 0.85, lead: 5, tail: 36 })); add(4, 0.45, thud(r, 105, 22));
    add(44, 0.13, grip('stoff', { rate: 0.9, tail: 90, push: 1 })); loose(add, r, 'rkHolz', 7, 40, 260, 0.3, { rate: 1.9 });
    add(278, 1, grip('rkBlech', { rate: 1.1, tail: 60 })); add(279, 0.6, grip('rkTopf', { lead: 2, tail: 60 })); add(278, 0.4, thud(r, 112, 20)); add(290, 0.35, grip('rkSchelle', { lead: 4, tail: 20 }));
  }) },

  /* Alle Waffen */
  'gun.dry': { n: 2, gain: 0.371, make: play(41, (add, r, v) => {
    add(2, 1, grip(v ? 'trocken2' : 'arTrocken', { rate: v ? 0.8 : 0.85, lead: 2, tail: 16, body: 8, bf: 900 })); add(2, 0.5, grip('arKlinke', { rate: 1.1, lead: 2, tail: 14 })); add(2, 0.25, thud(r, 260, 7));
  }) },
  'gun.ads': { n: 2, gain: 0.083, make: play(42, (add, r, v) => {
    add(4, 0.5, grip('griff', { rate: 1.1 + 0.1 * v, lead: 4, tail: 16 })); add(34, 0.3, grip('leder', { rate: 1.2 - 0.15 * v, lead: 30, tail: 24, push: 1.2 }));
    add(54 + 5 * v, 1, grip('snLos', { rate: 0.85 + 0.08 * v, lead: 4, tail: 18, lp: 4500, body: 5 }));
  }) },
  // Das Auge kommt ans Glas: tiefer Zug, der weich im Gummi landet, dann tickt das Glas
  'scope.in': { n: 1, gain: 0.132, make: play(43, (add, r) => {
    const arc = (t) => (t < 0.07 ? 0.25 + 0.75 * (t / 0.07) ** 2 : Math.exp(-(t - 0.07) / 0.035));
    add(68, 0.75, grip('zHieb', { rate: 1.4, lead: 68, pre: 1, tail: 45, push: 1.2, lp: 1500 })); add(0, 0.4, whoosh(r, 0.24, arc, 140, 380, 1, 1.4));
    add(68, 0.7, grip('griff', { rate: 0.8, lead: 10, tail: 30 })); add(68, 0.5, thud(r, 130, 16)); add(78, 0.4, tock(r, T.glass, 1, 0.12));
  }) },

  /* Hülsen auf Beton */
  'casing.brass': { n: 5, gain: 0.06, make: mono(play(51, (add, r, v) => {
    const names = ['messing', 'messing2', 'messing3', 'messing4', 'messing5'];
    let t = 2, gap = range(r, 104, 148), g = 1;
    for (let k = 0; k < 2 + v % 3; k++) { add(t, g, grip(names[(v + 2 * k) % 5], { rate: [0.8, 0.72, 0.9, 0.76, 0.84][v] * (1 + 0.04 * k), lead: 1, tail: [48, 48, 40, 48, 22][(v + 2 * k) % 5] * (1 - 0.2 * k), push: [5, 5, 5, 5, 1.6][(v + 2 * k) % 5] })); t += gap; gap *= range(r, 0.5, 0.66); g *= range(r, 0.45, 0.62); }
  }, { wet: 0.06, lo: 600, push: [1.96, 2.5, 1.75, 1.3, 2.07] })) },
  'casing.shell': { n: 3, gain: 0.115, make: mono(play(52, (add, r, v) => {
    const p = [1, 0.88, 1.12][v], names = ['schrot', 'schrot2', 'schrot3'];
    for (const [t, g, k] of [[2, 1, 0], [range(r, 95, 128), 0.5, 1], [range(r, 142, 168), 0.22, 2]]) { add(t, g, grip(names[(v + k) % 3], { rate: p * 0.9, lead: 2, tail: 10, lp: 5200, push: 1.6 })); add(t, g * 0.42, tock(r, T.shell, p * (1 + 0.05 * k), 0.5)); }
  }, { wet: 0.06, lo: 200, push: [1.62, 1.3, 1.5] })) },

  /* Rohrzange */
  // Schweres Eisen klingt in der Hand an, dann ratscht die Stellmutter fest
  'melee.draw': { n: 1, gain: 0.16, make: play(61, (add, r) => {
    add(6, 0.8, grip('griff', { rate: 0.9, lead: 6, tail: 26 })); add(6, 0.45, thud(r, 135, 16)); add(6, 0.8, grip('zHammer2', { rate: 0.66, lead: 2, tail: 60, lp: 5000, push: 3 }));
    add(100, 0.6, grip('zRatsche', { rate: 0.58, lead: 3, tail: 42, body: 8, bf: 1300, lp: 5200 }));
  }) },
  // Schwerer Luftzug: Tonhöhe und Kraft steigen bis zum Treffer um 90 und fallen wieder. Ärmel und lose Backe sind sofort da
  'melee.swing': { n: 4, gain: 0.268, make: play(62, (add, r, v) => {
    const p = [1, 0.8, 1.22, 0.9][v], at = [88, 96, 80, 92][v], arc = (t) => Math.exp(-(((t * 1000 - at) / (t * 1000 < at ? 48 : 64)) ** 2));
    add(at, 1, grip('zHieb', { rate: p * 0.95, lead: at, pre: 1, push: 1.4, body: 4 })); add(at, 0.45, grip('zHieb2', { rate: p * 0.9, lead: at, pre: 1, push: 1.3 }));
    add(0, 0.7, whoosh(r, 0.26, arc, 95 * p, 330 * p, 2.2)); loose(add, r, 'zRatsche', 2, 150, 200, 0.04, { rate: 0.7 });
  }, { wet: 0.04 }) },
  // Dumpfer Einschlag, darin kurz das Eisen
  'melee.body': { n: 3, gain: 0.322, make: play(63, (add, r, v) => {
    const p = [1, 0.93, 1.06][v];
    add(2, 1, grip(['zFaust', 'zFaust2', 'zFaust3'][v], { rate: p, lead: 2, tail: [60, 42, 50][v], push: 2.4 })); add(1, 0.85, thud(r, 88 * p, 26));
    add(2, 0.35, grip(v % 2 ? 'zEisen2' : 'zEisen', { rate: 0.8 * p, hp: 900, tail: 45 })); add(2, 0.2, grip(v % 2 ? 'zHammer2' : 'zHammer', { rate: 0.8 * p, lead: 2, hp: 1500, tail: 45, push: 3 })); add(2, 0.3, grip('griff', { rate: 1.3 * p, lead: 2, tail: 12, high: 4 }));
  }, { push: [2, 1.5, 1.75] }) },
  // Zange auf Containerwand: Kontakt, KLONG, das Blechfeld rauscht mit, die Zange prallt noch einmal auf
  'melee.metal': { n: 3, gain: 0.245, make: play(64, (add, r, v) => {
    const p = [1, 0.94, 1.07][v], name = ['zKlong', 'zKlong2', 'zKlong3'][v];
    add(2, 0.8, grip(v % 2 ? 'zHammer2' : 'zHammer', { rate: 0.9 * p, lead: 2, tail: 45, push: 2.4 })); add(1, 1, grip(name, { rate: 1.15 * p, tail: 230, push: 2, hp: 150 })); add(1, 0.5, grip('zBlech', { rate: p, tail: 80 }));
    add(1, 0.35, tock(r, T.iron, 0.92 * p, 0.15)); add(1, 0.4, thud(r, 95, 26)); add(range(r, 74, 98), 0.2, grip('zHammer', { rate: p, lead: 2, tail: 30 }));
  }, { push: 1.5 }) },
  // Beton: trockener, heller Schlag, die Zange klingelt kurz
  'melee.stone': { n: 2, gain: 0.323, make: play(65, (add, r, v) => {
    add(1, 0.9, grip(v ? 'zMine2' : 'zMine', { rate: v ? 1.12 : 1.18, lead: 1, tail: 34, push: v ? 2.4 : 4, hp: 170 })); add(2, 1, grip(v ? 'zHammer2' : 'zHammer', { rate: v ? 0.92 : 1, lead: 2, tail: 22, push: 2.4 })); add(1, 0.3, thud(r, 135, 10));
    loose(add, r, 'schrot2', 6, 24, 190, 0.12);
  }, { push: [2.5, 1.6] }) },
  // Holz: hohles TOCK einer Kiste, Splitter krachen nach, die Zange tickt nur
  'melee.wood': { n: 2, gain: 0.354, make: play(66, (add, r, v) => {
    const p = [1, 0.9][v];
    add(2, 1, grip(v ? 'zHolz2' : 'zHolz', { rate: 1.1 * p, lead: 1.8, tail: 45, push: 2.4 })); add(2, 0.75, grip(v ? 'zSpan2' : 'zSpan', { rate: p, lead: 2, tail: 40, push: 2 })); add(1, 0.4, thud(r, 112, 18)); add(2, 0.12, grip('zEisen', { tail: 20, hp: 800 }));
  }, { push: [2.7, 1.6] }) },
};
