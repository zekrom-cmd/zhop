// Großes Feuerwerk am Himmel (sky.*) und die Waffe anschauen (look.*). Knall, Zischen, Knattern, Metall und Stoff sind echte Aufnahmen
// (Liste: tools/tape/himmel.mjs), Druck, Nachrollen und Körper sind gerechnet.
import { SKY, LOOK } from '../timing.js';
import { SR, rng, range, buf, noise, pink, brown, osc, modal, each, perc, fade, drive, filter, svf, mix, norm } from './dsp.js';
import { tape } from './tape.js';
import { TAPES } from './data/himmel.js';

const TAU = Math.PI * 2, play = tape(TAPES);
// Aufnahme holen, wahlweise gefiltert und schneller verklingend (tau), Spitze 1
function take(name, { hp = 0, lp = 0, tau = 0, ...o } = {}) {
  const x = play(name, o);
  if (hp) filter(x, 'hp', hp);
  if (lp) filter(x, 'lp', lp);
  return tau ? norm(perc(x, tau)) : hp || lp ? norm(x) : x;
}

/* ---------------------------------------------------------------- Himmel */
// Rakete steigt, genau SKY.rise lang: unten der Abschuss aus dem Rohr, dann Zischen und Heuler, am Ende bricht alles ab, denn dort knallt es.
// from/rate = Ausschnitt der Aufnahme, tone = Tonhöhe des Heulers über den Weg (0..1), air = Anteil Zischen, rasp = wie sehr er schnarrt, spit = Stottern, dense = Dichte
const RISE = [
  { from: 0.15, rate: 1, tone: (q) => 1360 * 1.72 ** q, air: 1, sing: 0.2, rasp: 0.7, spit: 0.25, dense: 2.6 },
  { from: 0.02, rate: 1.32, tone: (q) => 2150 + 1250 * Math.sin(Math.PI * (0.18 + 0.62 * q)), air: 0.7, sing: 0.75, rasp: 1, spit: 0.15, dense: 1.1 },
  { from: 0, rate: 0.78, tone: (q) => 1750 * 0.62 ** q, air: 1.25, sing: 0.12, rasp: 0.9, spit: 0.8, dense: 3 },
];
function rise(v) {
  const r = rng(300 + v), R = RISE[v], sec = SKY.rise, o = buf(sec);
  const air = take('auf', { rate: R.rate, from: R.from, sec, hp: 700 }), wob = pink(sec, r); filter(wob, 'lp', 45); norm(wob);
  // Der Heuler schnarrt: Die Pfeife brennt in kleinen Stößen ab, deshalb schwankt sie schnell in Stärke und Höhe
  const grit = norm(filter(noise(sec, r), 'bp', 95, 0.6));
  let p = 0;
  for (let i = 0; i < o.length; i++) {
    const q = i / o.length, s = 1 - R.spit * (0.5 + 0.5 * Math.sign(Math.sin(q * sec * TAU * 31 + 4 * wob[i]))) * (0.4 + 0.6 * q);
    p += R.tone(q) * (1 + 0.012 * wob[i] + 0.006 * grit[i] * R.rasp) / SR;
    const f = TAU * p, sing = (Math.sin(f) + 0.42 * Math.sin(2 * f + 0.6) + 0.2 * Math.sin(3 * f)) * (1 - R.rasp * 0.5 * (1 + grit[i]) * 0.5);
    o[i] = (sing * R.sing * Math.min(1, q * 7) + (i < air.length ? air[i] : 0) * R.air * s) * (0.62 + 0.38 * q); // wird bis zum Abbruch stärker
  }
  norm(o);
  mix(o, take('schlag', { rate: 0.62, sec: 0.3, lp: 420, tau: 0.05 }), 0.75); // Pfump
  return norm(fade(drive(o, R.dense), 0.0006, 0.005), 0.95);
}

// Kugelbombe. real = [Aufnahme, Tempo, Lautstärke, ab s, Tiefpass, dichter, Abklingen], low = Druckwelle [Hz am Anfang, Hz am Ende, Abklingen s, Anstieg ms, Lautstärke],
// body = Grollen [Lautstärke, Hz, Abklingen], back = Rückwürfe von Containern, Hallen und Kaikante [s, Lautstärke, Hz], roll = Rollen über dem Wasser [ab s, Tempo, Lautstärke, Abklingen]
const BURST = [
  { sec: 1.7, real: [['schlag', 0.8, 1, 0, 7000, 3], ['bombe', 0.74, 0.6, 0.002, 2600, 2]], low: [104, 50, 0.1, 3, 0.5], body: [0.55, 900, 0.1], back: [[0.21, 0.4, 1500], [0.46, 0.34, 900], [0.83, 0.2, 560]], roll: [0.1, 0.9, 0.3, 0.5] },
  { sec: 1.35, real: [['doppel', 0.95, 1, 0, 9500, 3], ['glut', 1.12, 0.4, 0.05, 5200, 1.5, 0.16], ['schlag', 1.05, 0.6, 0.135, 8000, 2]], low: [128, 60, 0.09, 2, 0.6], body: [0.65, 1300, 0.09], back: [[0.13, 0.36, 2400], [0.3, 0.26, 1500]], roll: [0.05, 1.15, 0.36, 0.42] },
  { sec: 2, real: [['salve', 0.86, 1, 0, 5600, 3], ['schlag', 0.68, 0.8, 0.42, 2800, 2]], low: [92, 44, 0.13, 4, 0.5], body: [0.5, 760, 0.16], back: [[0.27, 0.42, 1100], [0.6, 0.38, 760], [1.05, 0.24, 520]], roll: [0.16, 0.85, 0.42, 0.7] },
  { sec: 1.85, real: [['wolke', 0.72, 1, 0, 4600, 2.5], ['glut', 0.7, 0.6, 0.03, 3200, 2, 0.4]], low: [78, 40, 0.17, 9, 0.55], body: [0.7, 620, 0.22], back: [[0.36, 0.4, 900], [0.74, 0.28, 560]], roll: [0.05, 0.76, 0.34, 0.65] },
];
function burst(v) {
  const B = BURST[v], r = rng(700 + v), o = buf(B.sec), [f0, f1, tau, a, thump] = B.low;
  for (const [name, rate, g, at, lp, k, tau] of B.real) mix(o, norm(drive(take(name, { rate, lp, tau, fade: 0.05 }), k)), g, at);
  // Druckwelle: fällt in der Höhe und ist leicht angezerrt, damit man sie auch auf kleinen Lautsprechern ahnt
  mix(o, filter(drive(perc(osc(tau * 6, (t) => f1 + (f0 - f1) * Math.exp(-t / 0.05), { phase: 0.02 }), tau, { a: a / 1000 }), 2), 'lp', 320), thump);
  mix(o, norm(perc(svf(brown(B.sec, r), 'lp', (t) => 160 + B.body[1] * Math.exp(-t / 0.11), 0.6), B.body[2], { a: 0.005, tau2: B.body[2] * 3, mix2: 0.14 })), B.body[0]);
  // Rückwürfe: jeder verschmiert über ein paar Kanten und dumpfer als der davor
  const dry = fade(o.slice(0, Math.round(0.5 * SR)), 0, 0.25);
  for (const [at, g, lp] of B.back) { const c = filter(dry.slice(), 'lp', lp); for (let k = 0, t = at; k < 7; k++, t += range(r, 0.008, 0.034)) mix(o, c, g * range(r, 0.3, 0.6) * 0.86 ** k * (k % 2 ? -1 : 1), t); }
  const [at, rate, g, fall] = B.roll;
  mix(o, each(take('roll', { rate, hp: 45 }), (x, t) => x * Math.min(1, t / 0.09) * Math.exp(-t / fall)), g, at);
  filter(o, 'hp', 32);
  return norm(fade(drive(norm(o), 1.6), 0.0004, B.sec * 0.35), 0.97);
}

// Funken: sechs echte kleine Knaller, jeder in vier Größen. Langsam gespielt klingt er groß und nah, schnell gespielt fein und fern.
const SIZE = [0.3, 0.42, 0.6, 0.95];
let grains = null;
const spark = () => grains ??= [1, 2, 3, 4, 5, 6].map((i) => SIZE.map((rate) => take(`funke${i}`, { rate, fade: 0.003 })));
// Streut sie: rate(t) Stück je Sekunde, loud(t) = Lautstärke, wild = je höher, desto seltener ist einer laut, a bis b = aus welchen Größen
export function spray(sec, rate, loud, r, wild, [a, b]) {
  const S = spark(), o = buf(sec);
  for (let t = 0; t < sec; t += -Math.log(1 - r()) / Math.max(4, rate(t))) mix(o, S[Math.floor(r() * 6)][a + Math.floor(r() * (b - a + 1))], loud(t) * (0.06 + 0.94 * r() ** wild) * (r() < 0.5 ? -1 : 1), t);
  return o;
}
// Was vom Hafen zurückkommt, dumpfer und verschmiert
function harbour(o, taps, lp) { const c = filter(o.slice(), 'lp', lp); for (const [at, g] of taps) mix(o, c, g, at); return o; }

const arc = (t, a, b) => (t < a ? (t / a) ** 0.7 : Math.exp(-(t - a) / b)); // schwillt bis a an, verklingt mit b
function rain(v) {
  const r = rng(900 + v), sec = [2.5, 2.9][v], up = [0.22, 0.4][v], down = [0.75, 0.95][v];
  // dichtes feines Rieseln, darüber einzelne, die man heraushört, darunter das Zischen der Glut
  const o = spray(sec, (t) => [1100, 1500][v] * arc(t, up, down * 1.2) + 20, (t) => arc(t, up, down * 1.6), r, 4, [2, 3]);
  mix(o, spray(sec, (t) => 55 * arc(t, up * 1.4, down * 1.4), (t) => arc(t, up, down * 2), r, 1.3, [1, 3]));
  norm(o);
  const flick = norm(filter(pink(sec, r), 'lp', 14)), hiss = svf(noise(sec, r), 'bp', (t) => 6200 - 2300 * Math.min(1, t / sec) + 500 * v, 0.55);
  mix(o, norm(each(hiss, (x, t, i) => x * arc(t, up, down) * (0.7 + 0.5 * flick[i]))), 0.12);
  filter(o, 'hp', 900); filter(o, 'lp', [9500, 8200][v]);
  harbour(o, [[0.17, 0.22], [0.31, 0.15]], 2400);
  return norm(fade(drive(norm(o), 2.2), 0.002, 0.5), 0.9);
}
// Knatterstern. Drei Verläufe: bricht los und dünnt aus, schwillt an bis zum Schluss, kommt in drei Wellen
const CRACK = [
  { sec: 1.5, n: (t) => 330 * Math.exp(-t / 0.42), g: (t) => Math.exp(-t / 1.1), size: [0, 2] },
  { sec: 1.15, n: (t) => 90 + 420 * Math.min(1, t / 0.7) ** 2 * (t < 0.82 ? 1 : 0.08), g: (t) => 0.45 + 0.55 * Math.min(1, t / 0.7), size: [0, 3] },
  { sec: 1.8, n: (t) => 60 + 400 * Math.max(0, Math.cos(t * TAU * 1.72)) ** 3 * Math.exp(-t / 1.2), g: (t) => Math.exp(-t / 1.5), size: [0, 2] },
];
function crackle(v) {
  const C = CRACK[v], r = rng(1100 + v), o = spray(C.sec, C.n, C.g, r, 1.7, C.size);
  harbour(o, [[0.09, 0.3], [0.16, 0.24], [0.27, 0.16]], 1900); // jeder Knall hallt von den Blechwänden nach
  return norm(fade(drive(norm(o), 2.2), 0.0004, C.sec * 0.3), 0.95);
}

/* --------------------------------------------------------- Waffe anschauen */
// Je Waffe eine kleine Partitur über LOOK.t. Die Zeiten stehen für 2,4 s und sind am Bild abgelesen (hand.js, anims.js); ändert sich LOOK.t, wandern sie mit.
const BEAT = LOOK.t / 2.4;
// Sekunden vom Anfang einer Aufnahme bis zu ihrem Hauptschlag: Der gehört auf den Zeitpunkt im Bild, nicht der Anfang
const HIT = { stoff: 0.024, stoff2: 0.013, leder: 0.049, griff: 0.072, patsch: 0.003, raste: 0.01, klick: 0.0015, riegel: 0.008, klirr: 0.0013, mutter: 0.002, glas: 0.0023, tock: 0.0024, messing: 0.0012, stab: 0.0047, wisch: 0.075, zisch: 0.081 };
// Eintrag: [s im Bild, Aufnahme oder fertiger Klang, Lautstärke, links -1 bis rechts 1, { rate, from, sec, hp, lp, tau, hit }]
function score(...parts) {
  const out = [buf(LOOK.t), buf(LOOK.t)];
  for (const [t, src, g, side = 0, o = {}] of parts) {
    const real = typeof src === 'string', x = real ? take(src, o) : norm(src), a = (side + 1) * Math.PI / 4;
    const lead = real ? ((o.hit ?? HIT[src] ?? 0) - (o.from ?? 0)) / (o.rate ?? 1) : o.hit ?? 0, at = Math.max(0, t * BEAT - lead);
    if (real) fade(x, lead * 0.7, Math.min(0.08, x.length / SR * 0.4)); // Stoff und Leder kommen und gehen weich, sonst hört man das Rauschen der Aufnahme an- und ausgehen
    mix(out[0], x, g * 1.414 * Math.cos(a), at); mix(out[1], x, g * 1.414 * Math.sin(a), at);
  }
  for (const c of out) { filter(c, 'hp', 55); filter(c, 'high', 7000, 0.7, -3); }
  norm(out); for (const c of out) fade(drive(c, 1.8), 0.002, 0.06); // hält leise und laute Griffe zusammen
  return norm(out, 0.95);
}
// Körper unter den Aufnahmen: [Hz, Lautstärke, Abklingen ms]
const knock = (...m) => modal(Math.max(...m.map((q) => q[2])) * 0.007, m.map(([f, g, tau]) => [f, tau / 1000, g]));
const HEFT = [[128, 1, 16], [212, 0.7, 11], [365, 0.35, 7]]; // Gewicht, das in der Hand ankommt
// Etwas saust vorbei, am schnellsten in der Mitte. hz = höchster Ton
const whoosh = (sec, hz, seed) => norm(each(svf(noise(sec, rng(seed)), 'bp', (t) => hz * (0.35 + 0.65 * Math.sin(Math.PI * t / sec) ** 2), 1.1), (x, t) => x * Math.sin(Math.PI * t / sec) ** 3));
// Etwas klappt zu: wird schneller und heller bis zum Anschlag
const rush = (sec, hz, seed) => norm(fade(each(svf(noise(sec, rng(seed)), 'bp', (t) => hz * (0.25 + 0.75 * (t / sec) ** 2), 1), (x, t) => x * (t / sec) ** 2), 0.001, 0.004));
const swing = (t, g, side, rate = 0.9) => [t, 'stoff', g, side, { rate, lp: 5200 }]; // Ärmel, wenn die Waffe dreht
const hold = (t, g, side, rate = 1) => [t, 'griff', g, side, { rate, lp: 6500 }]; // Hand schließt sich
const leave = (t, g, side, rate = 1) => [t, 'leder', g, side, { rate, lp: 6000 }]; // Hand löst sich

const LOOKS = [
  // Druckluftgewehr: zweimal ans Manometer klopfen, die Nadel zittert nach (6,7 Schwingungen je Sekunde), Hand zurück, einrasten
  () => {
    const needle = [3520, 4699].map((f, k) => mix(take('glas', { rate: 1.5 + 0.15 * k, hp: 1500, tau: 0.012 }), knock([f, 1, 9], [2350, 0.7, 6], [7040, 0.4, 5]), 1.2));
    return score(
      [0.144, 'stoff2', 0.3, 0.1, { lp: 5200 }], [0.15, 'raste', 0.13, 0.15, { rate: 0.8, lp: 3000 }], swing(0.38, 0.26, -0.15), leave(0.696, 0.24, -0.35),
      [0.972, 'glas', 0.3, -0.15, { rate: 0.8 }], [0.972, knock([1175, 0.6, 12], [2960, 1, 9], [4700, 0.5, 7]), 0.16, -0.15],
      [1.104, 'glas', 0.55, -0.15, { rate: 0.75 }], [1.104, knock([1175, 0.8, 16], [2960, 1, 14], [4700, 0.6, 10]), 0.34, -0.15],
      ...Array.from({ length: 7 }, (_, k) => [1.104 + (k + 1) * Math.PI / 42, needle[k % 2], 0.15 * Math.exp(-0.3 * k), -0.2 + 0.12 * (k % 2), { hit: 0.0015 }]),
      hold(1.43, 0.34, -0.35, 1.1), [1.434, 'klick', 0.12, -0.3, { rate: 0.8, lp: 4500 }], swing(1.63, 0.26, 0.2, 1), [1.66, 'mutter', 0.05, 0.2, { rate: 0.8, lp: 5000 }], [1.98, 'stoff2', 0.24, 0, { rate: 0.9, lp: 5000 }],
      [2.112, 'raste', 0.5, 0.12, { rate: 0.86, lp: 7500 }], hold(2.112, 0.36, 0, 0.9), [2.112, knock(...HEFT), 0.34], leave(2.27, 0.12, 0.1));
  },
  // Repetierflinte: Finger über die fünf Patronen am Schaft (D E Fis A H), Hand ans Holz, hochkant, Pumpe zurück und vor
  () => {
    const tap = take('tock', { lp: 4000 }), shells = [587.3, 659.3, 740, 880, 987.8].flatMap((f, k) => {
      const t = 0.672 + k * 0.108, side = -0.3 + 0.1 * k;
      return [[t, 'messing', 0.24 + 0.04 * k, side, { rate: 0.72 + 0.05 * k, lp: 8000 }], [t, knock([f, 1, 15], [f * 2.76, 0.5, 8], [f * 0.5, 0.4, 8]), 0.13 + 0.025 * k, side], [t, tap, 0.14, side, { hit: 0.0024 }]];
    });
    return score(
      ...shells,
      [0.144, 'leder', 0.28, 0.1, { rate: 0.9 }], [0.15, 'tock', 0.16, 0.1, { rate: 0.6, lp: 2500 }], swing(0.36, 0.24, -0.1), leave(0.42, 0.22, -0.3),
      hold(1.25, 0.32, -0.25), [1.252, knock([236, 1, 10], [418, 0.7, 7], [760, 0.35, 5]), 0.2, -0.2], swing(1.42, 0.26, 0.1, 0.85),
      [1.896, 'pumpe', 0.6, -0.05, { hit: 0.129, sec: 0.225, lp: 8500 }], [1.896, knock([330, 0.8, 13], [610, 0.6, 10]), 0.22, -0.05],
      [2.112, 'pumpe', 0.66, 0.05, { from: 0.24, hit: 0.376, lp: 8500 }], [2.112, knock(...HEFT, [560, 0.5, 9]), 0.36, 0.05], hold(2.12, 0.24, -0.2, 0.9), leave(2.29, 0.14, 0));
  },
  // Langes Gewehr: an den Rettungsring tippen, mit dem Finger viermal übers Okular wischen (es quietscht), einrasten
  () => score(
    [0.144, 'stoff2', 0.3, 0.1, { rate: 0.9, lp: 5000 }], [0.16, 'klirr', 0.07, 0.25, { rate: 0.75, lp: 4000 }], leave(0.32, 0.24, -0.3), swing(0.38, 0.24, -0.15),
    [0.576, 'tock', 0.4, -0.1, { rate: 0.55, lp: 3200 }], [0.576, knock([294, 1, 20], [440, 0.6, 13], [880, 0.2, 6]), 0.4, -0.1], [0.82, 'stoff2', 0.22, 0.05, { rate: 0.8, lp: 4500 }],
    ...[1.056, 1.152, 1.248, 1.344].map((t, k) => [t, 'wisch', [0.26, 0.3, 0.28, 0.32][k], k % 2 ? 0.18 : -0.18, { rate: [1.5, 1.7, 1.45, 1.75][k], lp: 7000 }]),
    [1.152, 'quietsch', 0.09, 0.15, { rate: 1.9, from: 0.2, sec: 0.075, hit: 0.27, hp: 900 }], [1.344, 'quietsch', 0.14, 0.15, { rate: 2.25, from: 0.2, sec: 0.07, hit: 0.27, hp: 900 }],
    [1.488, 'glas', 0.14, 0, { rate: 1.1, hp: 900 }], [1.488, knock([4699, 1, 60], [7040, 0.4, 34]), 0.08, 0.1], hold(1.6, 0.34, 0.15), swing(1.69, 0.26, 0.2, 0.85),
    [2.112, 'riegel', 0.34, 0.25, { rate: 0.9, lp: 7000 }], [2.112, 'raste', 0.4, 0.1, { rate: 0.75, lp: 7000 }], hold(2.112, 0.36, -0.1, 0.82), [2.112, knock(...HEFT), 0.36], [2.23, 'klirr', 0.06, 0.25, { rate: 0.8, lp: 4500 }]),
  // Silvesterrakete: zweimal auf die Jahreszahl klopfen, Bügel auf, Holzstäbe und Zündschnüre rascheln, eine fängt fast Feuer, Bügel schnappt zu
  () => score(
    hold(0.144, 0.22, 0.05, 0.8), [0.144, knock([110, 1, 26], [196, 0.6, 18], [330, 0.4, 11]), 0.16], leave(0.28, 0.22, -0.3), swing(0.4, 0.18, -0.1, 0.8),
    [0.564, 'tock', 0.28, -0.1, { rate: 0.8, lp: 4500 }], [0.564, knock([392, 1, 16], [925, 0.7, 14], [1660, 0.4, 9]), 0.22, -0.1],
    [0.684, 'tock', 0.45, -0.1, { rate: 0.75, lp: 5000 }], [0.684, knock([392, 1, 20], [925, 0.8, 18], [1660, 0.5, 11]), 0.38, -0.1], hold(0.86, 0.28, -0.25, 1.1),
    [1.056, 'riegel', 0.42, 0.1, { rate: 1.05, lp: 8000 }], [1.104, 'quietsch', 0.16, 0.05, { rate: 1.15, from: 0.02, sec: 0.12, hit: 0.05, lp: 5000 }], [1.216, 'klirr', 0.14, 0.05, { rate: 0.7, lp: 4500 }],
    [1.3, 'stab', 0.2, -0.15, { rate: 0.8, lp: 7000 }], [1.46, 'stab', 0.13, 0.2, { rate: 0.95, lp: 7000 }], [1.72, 'stab', 0.24, 0.05, { rate: 0.7, lp: 7000 }], [1.76, 'stab', 0.14, -0.2, { rate: 1.05, lp: 7000 }],
    [1.4, 'stoff', 0.14, 0, { rate: 1.5, hp: 1200 }], [1.64, 'stoff2', 0.14, 0.1, { rate: 1.3, hp: 900 }], [1.56, 'zisch', 0.24, 0.1, { rate: 0.5, hp: 1500, lp: 9000 }], [1.4, spray(0.5, () => 60, (t) => Math.sin(TAU * t) ** 2, rng(45), 2, [3, 3]), 0.17, 0.1],
    [2.05, 'quietsch', 0.09, 0.05, { rate: 1.4, from: 0.2, sec: 0.12, hit: 0.27, lp: 5000 }], [2.112, rush(0.17, 1900, 44), 0.2, 0.05, { hit: 0.17 }],
    [2.112, 'riegel', 0.6, 0.05, { rate: 0.78, lp: 8000 }], [2.112, 'raste', 0.36, 0, { rate: 0.66, lp: 6500 }], hold(2.115, 0.28, 0, 0.8), [2.112, knock([98, 1, 40], [147, 0.7, 30], [294, 0.5, 18], [587, 0.25, 10]), 0.42]),
  // Rohrzange: einmal um die Hand wirbeln, hochwerfen, auffangen, zeigen, in die linke Handfläche klatschen
  () => score(
    leave(0.13, 0.22, 0.2), [0.396, whoosh(0.46, 760, 41), 0.34, -0.1, { hit: 0.23 }], [0.4, 'mutter', 0.1, 0.1, { rate: 0.8, lp: 5500 }], hold(0.63, 0.3, 0.15, 1.1), [0.74, 'stoff2', 0.3, 0.1, { rate: 1.1, lp: 6000 }],
    [0.912, whoosh(0.4, 980, 42), 0.26, 0.05, { hit: 0.2 }], [0.79, 'mutter', 0.07, 0.05, { rate: 1.05, lp: 7000 }],
    [1.104, 'patsch', 0.55, 0.15, { rate: 0.8, lp: 6500 }], hold(1.104, 0.45, 0.15, 0.95), [1.104, 'klirr', 0.24, 0.15, { rate: 0.8, lp: 6000 }], [1.106, 'mutter', 0.2, 0.15, { rate: 0.85, lp: 6000 }], [1.104, knock([160, 1, 14], [310, 0.6, 9], [820, 0.35, 13], [1480, 0.35, 11]), 0.42, 0.1],
    leave(1.35, 0.2, 0.2, 0.9), [1.42, 'mutter', 0.05, 0.2, { rate: 0.75, lp: 4500 }], [1.68, 'stoff2', 0.18, -0.35, { rate: 0.9, lp: 4500 }], swing(1.9, 0.22, 0.15, 1), [2.05, whoosh(0.2, 620, 43), 0.24, 0, { hit: 0.1 }],
    [2.112, 'patsch', 0.7, -0.1, { rate: 0.66, lp: 5500 }], hold(2.112, 0.42, -0.1, 0.78), [2.112, 'mutter', 0.15, 0.05, { rate: 0.8, lp: 5500 }], [2.112, knock([112, 1, 20], [205, 0.7, 13], [410, 0.3, 8], [820, 0.15, 12]), 0.46, -0.05], leave(2.27, 0.16, -0.2)),
];

export const HIMMEL = {
  'sky.rise': { n: 3, gain: 0.148, make: rise },
  'sky.burst': { n: 4, gain: 0.6, make: burst },
  'sky.rain': { n: 2, gain: 0.392, make: rain },
  'sky.crackle': { n: 3, gain: 0.4, make: crackle },
  ...Object.fromEntries(LOOKS.map((make, slot) => [`look.${slot}`, { n: 1, gain: [0.283, 0.228, 0.283, 0.235, 0.262][slot], make }])),
};
