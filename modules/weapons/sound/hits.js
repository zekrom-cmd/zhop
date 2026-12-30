// Treffer, Einschläge und Oberfläche. Alles klingt nach Hafen und Werkzeug: Niet, Blech, Brett, Glocke, Horn.
// Aufbau: { 'name': { n: Varianten, gain, make: (v) => Float32Array | [L, R] } }
import { SR, rng, range, buf, noise, pink, osc, blast, modal, each, env, perc, fade, drive, norm, filter, svf, mix, pan, reverb, widen, trim } from './dsp.js';

const TAU = Math.PI * 2;
// Alle Töne stammen aus D-Dur, damit Treffer, Kill, Glocke und Horn zusammenpassen, wenn sie sich überlagern
const D3 = 146.83, G3 = 196, A3 = 220, D4 = 293.66, Fs4 = 369.99, G4 = 392, A4 = 440, B4 = 493.88, D5 = 587.33, Fs5 = 739.99, A5 = 880, D6 = 1174.66;

/* ------------------------------------------------------------ Bausteine */
const done = (x, p = 0.95) => norm(trim(x), p);
const burst = (sec, r, type, f, q, tau, a = 0) => perc(filter(noise(sec, r), type, f, q), tau, { a });
// Bauch: Sinus, der schnell von f0 auf f1 fällt. Hoch angesetzt, damit ihn auch ein Laptop hörbar macht
const thump = (sec, f0, f1, drop, tau) => perc(osc(sec, (t) => f1 + (f0 - f1) * Math.exp(-t / drop)), tau, { a: 0.0008 });
// Schlag als Anregung: harter Stoß (hard = Länge in s, kürzer = heller) plus etwas Reiben
const knock = (r, hard, grit = 0.6, sec = 0.01, tau = 0.0013) => mix(each(perc(noise(sec, r), tau), (v) => v * grit), blast(sec, hard, 1.3));
// Klangkörper: jeder Eigenton [Hz, tau, Stärke] ist ein Resonator, den die Anregung e zum Schwingen bringt
function struck(e, sec, modes) {
  const o = buf(sec);
  for (const [f, tau, a] of modes) {
    const w = TAU * f / SR, d = Math.exp(-1 / (tau * SR)), c = 2 * d * Math.cos(w), dd = d * d, g = a * Math.sin(w);
    let y1 = 0, y2 = 0;
    for (let i = 0; i < o.length; i++) { const y = (i < e.length ? e[i] * g : 0) + c * y1 - dd * y2; y2 = y1; y1 = y; o[i] += y; }
  }
  return norm(o);
}
// Echtes Metall ist nie ganz rund: jeder Ton doppelt und leicht verstimmt (d), das schwebt. w = wie tief
const beat = (modes, d, w = 0.4) => modes.flatMap(([f, tau, a]) => [[f * (1 - d * w), tau, a * (1 - w)], [f * (1 + d * (1 - w)), tau * 0.85, a * w]]);
// Wiedergabe mit gleitender Geschwindigkeit: harte Schläge klingen am Anfang eine Spur zu hoch
function bend(x, speed) {
  const o = new Float32Array(x.length);
  for (let i = 0, p = 0; i < o.length && p < x.length - 3; i++, p += speed(i / SR)) {
    const k = Math.floor(p), q = p - k, a = x[k - 1] ?? 0, b = x[k], c = x[k + 1], d = x[k + 2];
    o[i] = b + 0.5 * q * (c - a + q * (2 * a - 5 * b + 4 * c - d + q * (3 * (b - c) + d - a)));
  }
  return o;
}

/* --------------------------------------------- Bausteine der Treffer-Töne */
// Fleisch: kurzer Kontakt und ein nasser, tiefer Plopp. Liegt vor dem Knacks, damit beide Platz haben
function meat(x, r, g, k = 1) {
  mix(x, burst(0.006, r, 'bp', 3400, 1.4, 0.0011), g * 1.2);
  mix(x, thump(0.05, 620 * k, 165 * k, 0.006, 0.01), g);
  mix(x, burst(0.03, r, 'bp', 640 * k, 0.9, 0.006, 0.0004), g * 1.2);
}
// Knacks: ein Bündel dichter Eigentöne um mid Hz, dreimal schnell angeschlagen wie eine einrastende Ratsche.
// Hart wie ein Niet, aber ohne erkennbaren Ton, also kein Piepsen. Erst gesättigt, dann geformt: dicht und trotzdem trocken
const SNAP = [[0, 1], [0.0015, 0.88], [0.013, 0.7], [0.02, 0.24], [0.034, 0.03], [0.05, 0]], TICK = [[0, 1], [0.0012, 0.9], [0.006, 0.45], [0.014, 0.1], [0.03, 0]];
function crack(r, mid, { tau = 0.0065, ticks = [[0, 1], [0.0046, 0.65], [0.0102, 0.38]], shape = SNAP } = {}) {
  const e = buf(0.05), modes = [], air = env(filter(noise(0.05, r), 'bp', mid * 1.08, 1.8), [[0, 0], [0.0003, 1], [0.005, 0.85], [0.013, 0.32], [0.026, 0.07], [0.045, 0]]);
  for (const [t, a] of ticks) mix(e, knock(r, 0.00007, 0.5, 0.006, 0.0011), a, t);
  for (let i = 0; i < 13; i++) {
    const q = 0.66 * 2.49 ** ((i + 0.3 + 0.4 * r()) / 13);
    modes.push([mid * q, tau * q ** -0.6 * range(r, 0.8, 1.2), Math.exp(-((Math.log2(q) / 0.6) ** 2)) * (r() < 0.5 ? -1 : 1)]);
  }
  return norm(env(drive(norm(mix(struck(e, 0.05, modes), norm(air), 0.4)), 3), shape));
}
// Dink: wenige klare Obertöne, fast rein (Quarten über A), im ersten Moment eine Spur zu hoch
const ring = (sec, modes) => norm(bend(modal(sec, beat(modes, 0.003, 0.22), { strike: 0.00012 }), (t) => 1 + 0.018 * Math.exp(-t / 0.005)));
// Klangstab wie bei einem Rhodes: warmer Ton, die Metallzunge klingt nur im Anschlag mit
function tine(r, f, tau, sec) {
  const o = buf(sec);
  for (let i = 0; i < o.length; i++) {
    const t = i / SR, w = TAU * f * t;
    o[i] = (Math.sin(w + (0.25 + 1.1 * Math.exp(-t / 0.03)) * Math.sin(w) + 0.5 * Math.exp(-t / 0.012) * Math.sin(w * 6.98)) + 0.55 * Math.sin(w * 0.5) + 0.2 * Math.exp(-t / 0.06) * Math.sin(w * 2.003)) * Math.min(1, t / 0.0008) * Math.exp(-t / tau);
  }
  return mix(o, burst(0.012, r, 'bp', 2700, 1.4, 0.002), 0.6);
}

/* ------------------------------------------------ Bausteine der Einschläge */
// Bröckchen fallen zwischen t0 und t1 herunter, manche hüpfen noch zwei-, dreimal
function crumbs(x, r, n, t0, t1, f0, f1, g) {
  for (let i = 0; i < n; i++) {
    const q = r() ** 1.7, f = f0 * (f1 / f0) ** r(), T = 0.0013 * range(r, 0.6, 1.5) * (3000 / f) ** 0.5;
    const s = modal(T * 7, [[f, T, 1], [f * range(r, 1.4, 1.9), T * 0.6, 0.6], [f * 0.52, T * 0.8, 0.3]], { strike: 0.00015 });
    let t = t0 + (t1 - t0) * q, a = g * (1 - q) ** 1.6 * range(r, 0.25, 1), d = range(r, 0.018, 0.034);
    for (let k = r() < 0.35 ? 3 : 1; k > 0; k--) { mix(x, s, a, t); t += d; d *= 0.62; a *= 0.55; }
  }
}
// Containerblech hat viele dichte Eigentöne (n zwischen lo und hi). Ein paar stechen heraus und geben jedem Teil seinen Ton
const SHEETS = [
  { lo: 340, hi: 7000, n: 70, tau: 0.06, hard: 0.00008, keys: [[492, 0.055, 1.4], [1130, 0.07, 1.7], [1762, 0.055, 1.5], [2905, 0.035, 1.3]] },  // Seitenwand
  { lo: 180, hi: 5200, n: 64, tau: 0.055, hard: 0.00012, keys: [[262, 0.07, 1.8], [618, 0.07, 1.8], [941, 0.055, 1.6], [1710, 0.04, 1.4]] },     // Tür
  { lo: 900, hi: 8000, n: 34, tau: 0.075, hard: 0.00005, keys: [[1482, 0.085, 1.8], [2310, 0.08, 1.8], [3890, 0.05, 1.6], [5570, 0.03, 1.2]] },  // Eckpfosten
  { lo: 200, hi: 6400, n: 90, tau: 0.045, hard: 0.00009, keys: [[388, 0.05, 1.6], [705, 0.06, 1.6], [1410, 0.05, 1.5], [2220, 0.04, 1.4]] },     // Dach
  { lo: 620, hi: 7600, n: 40, tau: 0.055, hard: 0.00006, keys: [[874, 0.06, 1.6], [1960, 0.065, 1.8], [3105, 0.05, 1.6], [4720, 0.03, 1.3]], rattle: [[0.031, 0.4], [0.052, 0.26], [0.068, 0.16], [0.08, 0.09]] }, // Riegelstange
];
function sheet(r, { lo, hi, n, tau, keys }) {
  const m = [];
  for (let i = 0; i < n; i++) { const f = lo + (hi - lo) * ((i + r()) / n) ** 1.25; m.push([f, tau * (800 / f) ** 0.5 * range(r, 0.55, 1.25), range(r, 0.25, 1) * (r() < 0.5 ? -1 : 1)]); }
  for (const [f, T, g] of keys) m.push([f, T, g], [f * range(r, 1.004, 1.011), T * 0.75, g * 0.7]);
  return m;
}

/* ------------------------------------------------ Bausteine der Oberfläche */
// Glocke: Unterton, Schlagton, kleine Terz, Quinte, Oberoktave. Nur so klingt es nach Bronze
const TAP = Float32Array.of(1), BRONZE = [[0.5, 1, 0.35], [1, 0.9, 0.9], [1.19, 0.6, 0.4], [1.5, 0.45, 0.25], [2.01, 0.6, 0.7], [2.66, 0.3, 0.3], [3.03, 0.22, 0.25], [4.12, 0.12, 0.2]];
const bell = (r, f, tau, sec) => norm(mix(struck(TAP, sec, beat(BRONZE.map(([q, T, a]) => [f * q, tau * T, a]), 0.0022)), burst(0.006, r, 'bp', 4200, 1, 0.0009), 0.6));
// Zungen eines Horns: Sägezähne ohne Spiegeltöne (PolyBLEP), je Ton zwei leicht verstimmte. glide = gemeinsamer Verlauf der Tonhöhe
function reeds(r, sec, notes, glide = null) {
  const o = buf(sec);
  for (const [f, g] of notes) for (const [det, w] of [[0.997, 1], [1.0035, 0.6]]) {
    const d0 = f * det / SR;
    for (let i = 0, p = r(), d = d0; i < o.length; i++) {
      if (glide && i % 32 === 0) d = d0 * glide(i / SR);
      p += d; if (p >= 1) p -= 1;
      let v = 2 * p - 1;
      if (p < d) { const q = p / d; v -= q + q - q * q - 1; } else if (p > 1 - d) { const q = (p - 1) / d; v -= q * q + q + q + 1; }
      o[i] += v * g * w;
    }
  }
  return o;
}

export const HITS = {
  /* ------------------------------------------------------- Treffer-Töne */
  // Der Knacks kommt 7 ms nach dem Kontakt: dann ist der Knall des eigenen Schusses gerade vorbei
  'hit.body': { n: 3, gain: 0.42, make: (v) => {
    const r = rng([72, 1, 61][v]), k = [1, 0.965, 1.035][v], x = buf(0.058);
    meat(x, r, 0.75, k);
    mix(x, crack(r, 2400 * k), 1, 0.007);
    return done(filter(drive(x, 1.5), 'lp', 9000));
  } },
  'hit.head': { n: 2, gain: 0.7, make: (v) => {
    const r = rng(131 + v), k = [1, 1.012][v], b = [1, 0.8][v], x = buf(0.21);
    meat(x, r, 0.7, 1.05);
    mix(x, crack(r, 3000, { tau: 0.004, ticks: [[0, 1]], shape: TICK }), 0.8, 0.0065);
    mix(x, ring(0.2, [[1745 * k, 0.014, 0.5], [2645 * k, 0.04, 0.8 / b], [3520 * k, 0.042, 1], [4722 * k, 0.034, 0.9 * b], [5905 * k, 0.02, 0.5 / b], [6950 * k, 0.014, 0.45 * b]]), 1, 0.0065);
    return done(filter(drive(x, 2), 'lp', 10000));
  } },
  'hit.kill': { n: 1, gain: 0.56, make: () => {
    const r = rng(154), x = buf(0.3), o = [buf(0.46), buf(0.46)], tones = [buf(0.46), buf(0.46)];
    mix(x, thump(0.3, 380, 57, 0.014, 0.042), 0.95); mix(x, burst(0.05, r, 'bp', 700, 0.7, 0.01), 0.76); mix(x, burst(0.006, r, 'bp', 3400, 1.4, 0.0011), 0.6);
    mix(x, crack(r, 2200, { tau: 0.008 }), 0.95, 0.0065);
    mix(x, ring(0.2, [[2645, 0.034, 0.7], [3520, 0.036, 1], [4722, 0.028, 0.8], [6950, 0.012, 0.35]]), 0.5, 0.0065);
    // Quinte aufwärts, darüber das hohe D. Jeder Ton trägt ein Glanzlicht aus Metall, das kommt auch durch Dauerfeuer
    mix(tones, widen(tine(r, D5, 0.075, 0.3), 0.4), 0.6, 0.052);
    mix(tones, widen(ring(0.16, [[D6 * 2, 0.034, 1], [A5 * 4, 0.028, 0.7], [D6 * 4, 0.016, 0.4]]), 0.4), 0.44, 0.052);
    mix(tones, widen(tine(r, A5, 0.1, 0.33), 0.4), 0.6, 0.124);
    mix(tones, widen(ring(0.3, [[A5 * 3, 0.06, 0.7], [A5 * 4, 0.055, 1], [A5 * 6, 0.03, 0.35]]), 0.4), 0.52, 0.124);
    mix(tones, widen(modal(0.33, beat([[D6, 0.085, 1], [D6 * 2, 0.05, 0.3], [D6 * 3.98, 0.02, 0.35], [D6 * 0.5, 0.08, 0.4]], 0.0022), { strike: 0.0003 }), 0.5, 9), 0.27, 0.124);
    mix(o, drive(x, 1.8), 1); // Schlag und Töne getrennt sättigen, sonst knurren sie gegeneinander
    for (let c = 0; c < 2; c++) mix(o[c], drive(tones[c], 1.3), 1);
    for (const c of o) { drive(c, 1.2); filter(c, 'lp', 9000); fade(c, 0, 0.1); }
    return done(o);
  } },

  /* ------------------------------------------------------ Eigener Körper */
  hurt: { n: 3, gain: 0.9, make: (v) => {
    const r = rng(171 + v), k = [1, 0.9, 1.1][v], x = buf(0.28), n = noise(0.27, r), a = buf(0.27), ribs = [];
    mix(x, thump(0.26, 420 * k, 66 * k, 0.012, 0.036), 1);
    // Brustkorb: hohl und ohne Ton, zwischen 400 und 1200 Hz. Genau dort lässt das eigene Dauerfeuer eine Lücke
    for (let i = 0; i < 12; i++) { const f = 360 * 3.2 ** ((i + r()) / 12) * k; ribs.push([f, 0.025 * (600 / f) ** 0.5 * range(r, 0.8, 1.2), r() < 0.5 ? -1 : 1]); }
    mix(x, drive(struck(knock(r, 0.0003, 0.6, 0.02, 0.004), 0.18, ribs), 2.4), 0.8);
    // Luft: Rauschen durch Rachen und offenen Mund, beim Zusammenklappen sinken die Formanten
    for (const [f, q, g] of [[540, 4, 1], [950, 5, 0.9], [2200, 5, 0.14]]) mix(a, svf(n.slice(), 'bp', (t) => f * k * (0.82 + 0.28 * Math.exp(-t / 0.05)), q), g);
    mix(x, drive(norm(env(a, [[0, 0], [0.01, 0.3], [0.03, 1], [0.08, 0.7], [0.15, 0.22], [0.255, 0]])), 2), 0.58, 0.02);
    return done(filter(drive(x, 1.6), 'lp', 3400));
  } },
  die: { n: 1, gain: 0.7, make: () => {
    const r = rng(181), sec = 0.84, x = buf(0.86), d = pink(sec, r);
    mix(x, thump(0.4, 420, 48, 0.017, 0.06), 0.9); mix(x, burst(0.08, r, 'lp', 1300, 0.8, 0.012), 0.8);
    // Zweiklang hält kurz, kippt dann ab, und das Filter macht das Licht aus
    each(d, (q) => q * 1.4);
    mix(d, reeds(r, sec, [[262.8, 1.2], [349, 0.75], [131, 0.7]], (t) => 1 - 0.68 * (1 - Math.exp(-((t / 0.33) ** 1.6)))), 1);
    svf(d, 'lp', (t) => 150 + 2300 * Math.exp(-t / 0.2), 1.4);
    mix(x, norm(env(d, [[0, 0.1], [0.025, 1], [0.25, 0.7], [0.5, 0.32], [sec, 0]])), 0.75);
    mix(x, thump(0.3, 230, 48, 0.016, 0.05), 0.5, 0.39); mix(x, burst(0.09, r, 'lp', 800, 0.8, 0.018), 0.8, 0.39); // aufschlagen
    return done(fade(drive(x, 1.6), 0, 0.14));
  } },

  /* ---------------------------------------------------------- Einschläge */
  'impact.stone': { n: 4, gain: 0.7, make: (v) => {
    const r = rng(201 + v), k = [1, 0.87, 1.14, 0.95][v], x = buf(0.4);
    mix(x, struck(knock(r, 0.00007, 0.8, 0.02, 0.0028), 0.06, [[430, 0.007, 0.9], [760, 0.0055, 1.2], [1180, 0.0045, 1.4], [1720, 0.0036, 1.5], [2540, 0.0026, 1.3], [3700, 0.0018, 1]].map(([f, T, a]) => [f * k * range(r, 0.95, 1.05), T, a])), 1);
    mix(x, burst(0.02, r, 'hp', 2200, 0.7, 0.0016), 0.6);
    mix(x, thump(0.09, 380 * k, 110 * k, 0.007, 0.014), 0.45);
    // Staub: weicher Stoß, der beim Ausbreiten dunkler wird
    mix(x, env(svf(noise(0.3, r), 'bp', (t) => (900 + 2600 * Math.exp(-t / 0.03)) * k, 0.8), [[0, 0], [0.003, 1], [0.03, 0.42], [0.1, 0.12], [0.28, 0]]), 0.75);
    crumbs(x, r, 26, 0.018, 0.34, 1500, 5200, 0.3);
    return done(filter(drive(x, 2), 'lp', 8500));
  } },
  'impact.metal': { n: 5, gain: 0.55, make: (v) => {
    const r = rng(220 + v), K = SHEETS[v], x = buf(0.5), e = buf(0.1);
    mix(e, knock(r, K.hard, 0.5, 0.012, 0.0016), 1);
    for (const [t, g] of K.rattle ?? []) mix(e, knock(r, K.hard, 0.5, 0.012, 0.0016), g, t);
    mix(x, bend(struck(e, 0.5, sheet(r, K)), (t) => 1 + 0.012 * Math.exp(-t / 0.01)), 1);
    mix(x, burst(0.012, r, 'bp', 4200, 0.8, 0.0014), 0.8); mix(x, burst(0.1, r, 'bp', 3000, 0.6, 0.016), 0.3);
    mix(x, thump(0.07, 420, 150, 0.008, 0.012), 0.4);
    return done(filter(drive(x, 2.2), 'lp', 9500));
  } },
  'impact.wood': { n: 3, gain: 0.8, make: (v) => {
    const r = rng(241 + v), k = [1, 0.86, 1.14][v], x = buf(0.24);
    // Der Schlag weckt das ganze Brett, die reißenden Fasern danach nur noch kleine, helle Splitter
    mix(x, struck(knock(r, 0.00013, 0.7, 0.01, 0.0015), 0.1, [[290, 0.011, 0.8], [520, 0.0095, 1.1], [860, 0.007, 1.2], [1330, 0.005, 1.1], [2020, 0.0035, 1], [3010, 0.0023, 0.9], [4300, 0.0015, 0.6]].map(([f, T, a]) => [f * k * range(r, 0.96, 1.04), T, a])), 0.95);
    for (let i = 0, t = 0.0045; i < 12 && t < 0.19; i++) {
      const f = 1500 * 2.6 ** r();
      mix(x, struck(knock(r, 0.00006, 0.9, 0.006, 0.0008), 0.02, [[f, 0.0022, 1], [f * range(r, 1.35, 1.6), 0.0015, 0.9], [f * range(r, 1.9, 2.3), 0.001, 0.6]]), 0.72 * Math.exp(-t / 0.05) * range(r, 0.5, 1), t);
      t += range(r, 0.003, 0.0085) * (1 + i * 0.28);
    }
    mix(x, thump(0.08, 320 * k, 125 * k, 0.008, 0.014), 0.5); mix(x, burst(0.08, r, 'bp', 2600, 0.8, 0.012), 0.22);
    return done(filter(drive(x, 2), 'lp', 8000));
  } },
  'impact.sand': { n: 3, gain: 0.85, make: (v) => {
    const r = rng(261 + v), k = [1, 0.88, 1.12][v], x = buf(0.34), g = filter(noise(0.32, r), 'bp', 4600, 0.7);
    mix(x, thump(0.16, 330 * k, 82 * k, 0.012, 0.028), 0.75);
    // Sand schluckt alles Harte, es bleibt ein dichter, dunkler Luftstoß
    mix(x, env(svf(noise(0.2, r), 'lp', (t) => (380 + 1500 * Math.exp(-t / 0.018)) * k, 0.8), [[0, 0], [0.0015, 1], [0.02, 0.6], [0.06, 0.18], [0.19, 0]]), 1.5);
    mix(x, burst(0.03, r, 'bp', 1900 * k, 0.7, 0.004), 0.5);
    let a = 0; each(g, (s, t, i) => { if (i % 24 === 0) a = r() ** 3; return s * a; }); // Körner rieseln nach
    mix(x, env(g, [[0, 0], [0.03, 1], [0.11, 0.5], [0.31, 0]]), 0.28);
    return done(filter(drive(x, 1.8), 'lp', 7500));
  } },
  'impact.body': { n: 3, gain: 0.75, make: (v) => {
    const r = rng(281 + v), k = [1, 0.9, 1.1][v], x = buf(0.13);
    mix(x, env(svf(noise(0.07, r), 'bp', (t) => (620 + 900 * Math.exp(-t / 0.008)) * k, 0.8), [[0, 0], [0.0008, 1], [0.012, 0.55], [0.035, 0.14], [0.068, 0]]), 1.7);
    mix(x, burst(0.05, r, 'bp', 880 * k, 0.9, 0.0075), 1, 0.0085); // Stoff und Haut klatschen zweimal
    mix(x, thump(0.12, 420 * k, 105 * k, 0.009, 0.02), 0.8);
    return done(filter(drive(x, 2), 'lp', 4200));
  } },

  /* ------------------------------------------------- Kugeln in der Luft */
  // Das verbogene Geschoss trudelt: der Ton trägt Seitenbänder im Takt der Drehung und atmet, statt sauber zu pfeifen
  ricochet: { n: 4, gain: 0.4, make: (v) => {
    const r = rng(301 + v), [sec, spin, fm, f] = [
      [0.78, 118, 0.9, (t) => 1250 + 2150 * Math.exp(-t / 0.25)],
      [0.68, 92, 0.7, (t) => 980 + 2100 / (1 + Math.exp((t - 0.2) / 0.075))],
      [0.55, 150, 1.1, (t) => 2050 + 1900 * Math.exp(-t / 0.17)],
      [0.8, 74, 0.8, (t) => 640 + 1500 * Math.exp(-t / 0.3)]][v];
    const drift = (hz) => norm(filter(filter(noise(sec, r), 'lp', hz), 'lp', hz)), slow = drift(9), fast = drift(26), x = buf(sec), o = buf(sec + 0.1), f0 = f(0);
    let p = 0, q = 0;
    each(x, (_, t, i) => {
      p += f(t) * (1 + 0.012 * slow[i] + 0.006 * Math.sin(TAU * 13 * t + v)) / SR; q += spin * (0.35 + 0.65 * f(t) / f0) / SR;
      const s = Math.sin(TAU * q);
      return (Math.sin(TAU * p + fm * s) + 0.3 * Math.sin(TAU * 2.01 * p + 1.6 * fm * s + 1)) * (0.68 + 0.32 * Math.sin(TAU * q + 1.3)) * (0.75 + 0.25 * fast[i]);
    });
    mix(x, svf(noise(sec, r), 'bp', f, 9), 1.7); mix(x, svf(noise(sec, r), 'bp', (t) => f(t) * 1.9, 5), 0.5);
    env(x, [[0, 0.15], [0.02, 0.9], [0.05, 1], [sec * 0.35, 0.42], [sec * 0.7, 0.13], [sec, 0]]);
    norm(svf(x, 'lp', (t) => 2600 + 6500 * Math.exp(-t / 0.16)));
    mix(o, x, v ? 1 : 0.8); mix(o, filter(x.slice(), 'lp', 2600), 0.2, 0.062); mix(o, filter(x, 'lp', 1900), 0.13, 0.098); // Container werfen es zurück
    mix(o, struck(knock(r, 0.00006, 0.6), 0.09, [[1240, 0.009, 1], [2130, 0.01, 1], [3380, 0.007, 0.9], [4900, 0.004, 0.7]].map(([a, b, c]) => [a * range(r, 0.85, 1.15), b, c])), 0.95);
    return done(o);
  } },
  whizz: { n: 4, gain: 0.5, make: (v) => {
    const r = rng(321 + v), sec = 0.19, k = [1, 0.88, 1.12, 0.96][v], dir = v % 2 ? -1 : 1, t0 = [0.038, 0.046, 0.034, 0.042][v];
    const near = (t) => 1 / (1 + Math.exp((t - t0) / 0.011)); // 1 = kommt auf dich zu, 0 = schon vorbei (Doppler und Seite)
    const h = svf(noise(sec, r), 'bp', (t) => (1500 + 3600 * near(t)) * k, 1.5), L = buf(sec), R = buf(sec);
    mix(h, svf(noise(sec, r), 'bp', (t) => (680 + 1100 * near(t)) * k, 1.4), 0.7);
    mix(h, osc(sec, (t) => (1450 + 1500 * near(t)) * k), 0.1);
    each(h, (s, t) => s / (1 + ((t - t0) / (t < t0 ? 0.02 : 0.034)) ** 2)); norm(env(h, [[0, 1], [0.12, 1], [sec, 0]]));
    // Das abgewandte Ohr hört später, leiser und dumpfer
    const dark = filter(h.slice(), 'lp', 1700), at = (c, i) => { const q = Math.floor(i), f = i - q; return (c[q] ?? 0) * (1 - f) + (c[q + 1] ?? 0) * f; };
    for (let i = 0; i < L.length; i++) {
      const p = dir * (1 - 2 * near(i / SR)), d = 0.0003 * SR * p, a = Math.max(0, p), b = Math.max(0, -p);
      L[i] = at(h, i - d) * (1 - 0.85 * a) * (1 - a) + at(dark, i - d) * a * 0.55; R[i] = at(h, i + d) * (1 - 0.85 * b) * (1 - b) + at(dark, i + d) * b * 0.55;
    }
    const c = norm(mix(filter(blast(0.01, 0.00013, 1.2), 'hp', 500), burst(0.01, r, 'bp', 2600, 0.9, 0.0011), 0.8)); // Überschallknall
    return done(mix(norm([L, R]), pan(c, -dir * 0.55), 0.6));
  } },

  /* --------------------------------------------------------- Oberfläche */
  'ui.hover': { n: 1, gain: 0.2, make: () => {
    const x = modal(0.032, [[1180, 0.0042, 1], [1930, 0.0034, 0.8], [3050, 0.0022, 0.45]], { strike: 0.0002 });
    return done(mix(x, burst(0.004, rng(341), 'bp', 3000, 1, 0.0006), 0.5));
  } },
  'ui.click': { n: 1, gain: 0.3, make: () => {
    const r = rng(342), x = buf(0.072);
    mix(x, struck(knock(r, 0.00006, 0.6, 0.004, 0.0006), 0.02, [[2380, 0.0026, 1], [3760, 0.0018, 0.7], [5200, 0.001, 0.4]]), 0.55);
    mix(x, struck(knock(r, 0.00012, 0.6, 0.006, 0.001), 0.055, [[345, 0.01, 0.7], [890, 0.0075, 1], [1490, 0.005, 0.9], [2550, 0.003, 0.6]]), 0.9, 0.0145);
    mix(x, thump(0.05, 260, 120, 0.01, 0.011), 0.45, 0.0145);
    return done(drive(x, 1.6));
  } },
  'ui.back': { n: 1, gain: 0.3, make: () => {
    const r = rng(343), x = buf(0.074);
    mix(x, struck(knock(r, 0.00016, 0.6, 0.006, 0.0012), 0.055, [[250, 0.011, 0.8], [655, 0.0085, 1], [1090, 0.006, 0.8], [1880, 0.003, 0.45]]), 0.9);
    mix(x, thump(0.05, 200, 95, 0.01, 0.012), 0.45);
    mix(x, env(filter(noise(0.022, r), 'bp', 1500, 1.4), [[0, 0], [0.006, 0], [0.0215, 1], [0.022, 0]]), 0.3); // zieht zum zweiten Klick hin
    mix(x, struck(knock(r, 0.00008, 0.6, 0.004, 0.0006), 0.02, [[1720, 0.0032, 1], [2740, 0.002, 0.6]]), 0.45, 0.022);
    return done(drive(x, 1.6));
  } },
  'ui.start': { n: 1, gain: 0.6, make: () => {
    const r = rng(344), up = 0.21, x = [buf(0.82), buf(0.82)], c = buf(0.6);
    mix(x, burst(0.008, r, 'bp', 2600, 1, 0.0012), 0.5);
    const w = env(svf(noise(up + 0.03, r), 'bp', (t) => 420 * 9 ** (t / up), 1.5), [[0, 0.05], [up, 1], [up + 0.03, 0]]);
    const g = env(svf(reeds(r, up + 0.03, [[D3, 0.7]], (t) => 4 ** ((t / up) ** 1.5)), 'lp', (t) => 400 + 2600 * (t / up) ** 2, 1), [[0, 0.1], [up, 1], [up + 0.03, 0]]);
    mix(x, widen(norm(w), 0.7), 0.42); mix(x, g, 0.28);
    mix(x, thump(0.4, 360, 52, 0.016, 0.08), 0.85, up); mix(x, burst(0.08, r, 'bp', 1500, 0.6, 0.012), 1.1, up);
    const h = svf(reeds(r, 0.6, [[D3, 0.9], [A3, 0.7], [D4, 0.8], [Fs4, 0.6], [A4, 0.6], [D5, 0.4]]), 'lp', (t) => 500 + 3600 * Math.exp(-t / 0.09), 0.9);
    mix(c, norm(env(h, [[0, 0], [0.004, 1], [0.12, 0.5], [0.35, 0.16], [0.6, 0]])), 0.6); mix(c, bell(r, D6, 0.16, 0.58), 0.2);
    mix(x, widen(c, 0.7), 1, up);
    for (const q of x) { drive(q, 1.6); fade(q, 0, 0.2); }
    return done(x);
  } },
  'ui.count': { n: 1, gain: 0.35, make: () => done(fade(drive(bell(rng(345), D6, 0.07, 0.27), 1.4), 0, 0.05)) },
  'match.start': { n: 1, gain: 0.8, make: () => {
    const r = rng(346), sec = 1.12, x = [buf(sec), buf(sec)];
    // Der Ton läuft von unten an und sackt weg, wenn der Druck nachlässt
    const h = reeds(r, 1, [[D3 / 2, 0.6], [A3 / 2, 0.8], [D3, 1], [A3, 0.9], [D4, 0.9], [Fs4, 0.5]], (t) => (1 - 0.07 * Math.exp(-t / 0.045)) * (t > 0.72 ? 1 - 0.25 * (t - 0.72) ** 1.5 : 1));
    mix(h, filter(noise(1, r), 'bp', 900, 0.6), 0.35);
    svf(h, 'lp', (t) => (350 + 3400 * (1 - Math.exp(-t / 0.045))) * (0.35 + 0.65 * Math.exp(-t / 0.5)), 1.1);
    drive(norm(env(h, [[0, 0], [0.022, 1], [0.55, 0.88], [0.8, 0.32], [1, 0]])), 2.4);
    norm(filter(h, 'peak', 640, 0.8, 8)); // Trichter des Horns, trägt den Ton auch auf kleinen Lautsprechern
    mix(x, widen(h, 0.7), 0.85); mix(x, reverb(h, { t60: 0.8, sec, size: 1.4, damp: 0.5 }), 0.35);
    mix(x, thump(0.5, 400, 46, 0.018, 0.08), 0.6); mix(x, burst(0.1, r, 'bp', 1300, 0.6, 0.014), 1);
    mix(x, struck(knock(r, 0.0002, 0.5), 0.4, [[262, 0.08, 1], [418, 0.06, 0.9], [655, 0.05, 0.8], [1010, 0.04, 0.7], [1630, 0.03, 0.5], [2480, 0.02, 0.4]]), 0.4); // Containertür fällt zu
    for (const c of x) { drive(c, 1.3); fade(c, 0, 0.2); }
    return done(x);
  } },
  'match.end': { n: 1, gain: 0.75, make: () => {
    const r = rng(347), sec = 1.62, x = [buf(sec), buf(sec)], c = buf(sec);
    for (const [t, s, notes] of [[0, 0.42, [[A4, 0.8], [D5, 0.8], [Fs5, 0.7], [D4, 0.6]]], [0.27, 0.42, [[G4, 0.8], [B4, 0.8], [D5, 0.7], [G3, 0.7]]], [0.54, 1.05, [[D4, 0.9], [Fs4, 0.8], [A4, 0.8], [D3, 0.9]]]]) {
      const h = svf(reeds(r, s, notes), 'lp', (q) => 450 + 2600 * Math.exp(-q / 0.18), 0.9);
      mix(c, norm(env(h, [[0, 0], [0.008, 1], [0.27, 0.45], [s, 0]])), 0.55, t);
    }
    mix(x, widen(c, 0.8), 1);
    mix(x, pan(bell(r, D6, 0.3, 1.5), 0.18), 0.4); mix(x, pan(bell(r, D5, 0.36, 1.05), -0.12), 0.36, 0.54);
    mix(x, thump(0.4, 320, 50, 0.018, 0.08), 0.5, 0.54);
    for (const q of x) { drive(q, 1.3); fade(q, 0, 0.35); }
    return done(x);
  } },
};
