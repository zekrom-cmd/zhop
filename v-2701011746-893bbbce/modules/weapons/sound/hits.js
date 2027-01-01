// Treffer, Einschläge und Oberfläche: echte Aufnahmen (tools/tape/hits.mjs) für Textur, gerechnete Schichten für Druck, Tonhöhe und Kontrolle.
// Alles klingt nach Hafen und Werkzeug: Pokerchip, Riegel, Blech, Brett, Ölfass, Glocke, Dampfpfeife.
// Aufbau: { 'name': { n: Varianten, gain, make: (v) => Float32Array | [L, R] } }
import { SR, rng, range, buf, noise, osc, blast, modal, each, env, perc, fade, drive, norm, filter, svf, mix, pan, reverb, widen, trim } from './dsp.js';
import { tape } from './tape.js';
import { TAPES } from './data/hits.js';

const TAU = Math.PI * 2, play = tape(TAPES);
// Alle Töne stammen aus D-Dur-Pentatonik, damit Treffer, Kill, Glocke und Pfeife zusammenpassen, wenn sie sich überlagern
const D3 = 146.83, A3 = 220, D4 = 293.66, D5 = 587.33, A5 = 880, D6 = 1174.66, A7 = 3520;
// Grundtöne der Aufnahmen in Hz: play(name, { rate: Wunschton / FASS })
const FASS = 314, DING = 1797, PFEIFE = 739, GLOCKE = 240;

/* ------------------------------------------------------------ Bausteine */
const done = (x, p = 0.95) => norm(trim(x), p); // p je Variante, wo sonst eine lauter wäre als die andere
// Aufnahme, die schneller verklingt als in echt (tau, 0 = wie aufgenommen)
const rec = (name, tau = 0, o) => (tau ? perc(play(name, { sec: tau * 6, ...o }), tau) : play(name, o));
// Liest zwischen zwei Werten
const at = (c, i) => { const q = Math.floor(i), f = i - q; return (c[q] ?? 0) * (1 - f) + (c[q + 1] ?? 0) * f; };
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

/* ------------------------------------------------------- Treffer und Kill */
const CHIPS = [['chip1', 0.46], ['chip2', 0.68], ['chip3', 0.57]]; // so langsam, dass jeder um 3,4 kHz knackt, in der Lücke des Schusses
// Rastet ein und klingt: Hebel und Blech fallen zu, dann das Ölfass, D und eine Quinte höher das A. m = Schwung-Multiplikator 1 bis 3
function kill(m) {
  const k = m - 1, sec = [0.47, 0.6, 0.69][k], x = buf(0.34), g = buf(sec), T = [buf(sec), buf(sec)], o = [buf(sec), buf(sec)], up = 0.045, top = 0.105;
  mix(x, thump(0.34, 380, [62, 52, 46][k], 0.014, [0.026, 0.04, 0.055][k]), 0.8);
  mix(x, rec('hebel', 0.02), 0.8); mix(x, filter(rec('blech2', 0.035, { rate: 1.1 }), 'hp', 250), 0.7);
  mix(T, widen(rec('fass', [0.15, 0.22, 0.3][k], { rate: D5 / FASS, sec }), 0.4), 0.55, up);
  if (k) { mix(T, rec('fass', 0.3, { rate: D4 / FASS, sec: 0.12, fade: 0.05 }), 0.62, up); mix(T, rec('fass', 0.3, { rate: D4 / FASS, from: 0.112, sec }), 0.62, top); } // eine Oktave Bauch dazu
  mix(g, filter(rec('riegel', 0.03, { rate: 0.9 }), 'hp', 900), 0.3, top); // der Riegel sitzt
  mix(g, rec('ding', 0.05, { rate: D6 / DING }), 0.55, up); mix(g, rec('ding', 0.09, { rate: 2 * A5 / DING, sec: 0.4 }), 0.6, top); // Metall obenauf, damit es auch durch Dauerfeuer kommt
  if (k > 1) { // kleines Fest: ein Lauf nach oben (D Fis A H D) und Konfetti
    [1, 1.26, 1.5, 1.682, 2].forEach((q, i) => mix(T, pan(rec('ding', 0.05 + 0.01 * i, { rate: D6 * q / DING }), i * 0.4 - 0.8), 0.5 + 0.06 * i, top + 0.045 + 0.036 * i));
    mix(g, filter(rec('konfetti', 0.15, { sec: 0.5 }), 'hp', 1000), 1, top + 0.05);
  }
  if (k) mix(g, filter(rec('schelle', 0.06, { rate: 0.94 }), 'hp', 2500), 0.15 * k, k > 1 ? top + 0.189 : top); // Schelle, beim Fest erst auf dem letzten Ton
  mix(T, widen(g, 0.6, 9));
  if (k > 1) mix(T, reverb(T[0], { t60: 0.6, sec, size: 0.9, damp: 0.3 }), 0.16);
  mix(o, drive(x, 1.5), 0.75); // Schlag und Töne getrennt sättigen, sonst knurren sie gegeneinander
  norm(T, 1); mix(o, T, 1);
  for (const c of o) { drive(c, 1.1); filter(c, 'lp', 10000); fade(c, 0, 0.12); }
  return done(o);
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
// Containerblech: Aufnahme eines Blechs, dazu ein paar Eigentöne, die jedem Teil seinen Ton geben
const SHEETS = [
  { src: 'blech1', rate: 1.05, tau: 0.07, keys: [[492, 0.04, 1.4], [1130, 0.035, 1.5], [1762, 0.025, 1.3], [2905, 0.015, 1.1]] },  // Seitenwand
  { src: 'blech2', rate: 0.94, tau: 0.09, keys: [[262, 0.055, 1.8], [618, 0.042, 1.6], [941, 0.03, 1.4], [1710, 0.018, 1.1]] },      // Tür
  { src: 'blech3', rate: 1.3, tau: 0.05, keys: [[1482, 0.03, 1.2], [2310, 0.025, 1.3], [3890, 0.016, 1.2]], more: ['pfosten', 0.6, 0.05, 0] }, // Eckpfosten
  { src: 'blech4', rate: 0.98, tau: 0.08, keys: [[388, 0.045, 1.6], [705, 0.036, 1.5], [1410, 0.024, 1.3], [2220, 0.016, 1.1]] },      // Dach
  { src: 'blech5', rate: 1.12, tau: 0.06, keys: [[874, 0.03, 1.2], [1960, 0.024, 1.2], [3105, 0.016, 1.1]], more: ['hebel', 0.5, 0.02, 0.034] }, // Riegelstange klappert nach
];

/* ------------------------------------------------ Bausteine der Oberfläche */
// Schiffsglocke: die Aufnahme gibt den Anschlag, Bronze-Teiltöne (Unterton, Schlagton, Terz, Quinte, Oktave) geben den Ton
const TAP = Float32Array.of(1), BRONZE = [[0.5, 1, 0.35], [1, 0.9, 0.9], [1.19, 0.6, 0.4], [1.5, 0.45, 0.25], [2.01, 0.6, 0.7], [2.66, 0.3, 0.3], [3.03, 0.22, 0.25], [4.12, 0.12, 0.2]];
const bell = (f, tau, sec) => norm(mix(mix(struck(TAP, sec, beat(BRONZE.map(([q, T, a]) => [f * q, tau * T, a]), 0.0022)), rec('glocke', tau * 0.6, { rate: f / GLOCKE, sec, fade: 0.1 }), 0.5), rec('pfosten', 0.02, { rate: 0.7 }), 0.35));
// Dampfpfeifen: tones = [[Hz, Stelle auf dem Band, Stärke je Kanal ...], ...], tief gespielt wird daraus ein Horn. bend(t) verbiegt alle zusammen, 1 = Ton halten.
// Gerechnet mit halber Rate: über 5 kHz ist da nichts mehr
function pipes(sec, tones, bend) {
  const c = tones[0].slice(2).map(() => buf(sec / 2));
  for (const [f, from, ...g] of tones) { const p = play('pfeife', { rate: 2 * f / PFEIFE, from, sec: sec / 2, fade: 0.025 }); c.forEach((x, i) => mix(x, p, g[i])); }
  return c.map((x) => { let p = 0; return each(buf(sec), (_, t) => { const v = at(x, p); p += bend(t) / 2; return v; }); });
}
// Die Kaimauer gegenüber wirft den Ton zurück, dumpf und seitenverkehrt
const quay = (x, c, g) => { for (const [t, a, lp] of [[0.17, 1, 2200], [0.31, 0.55, 1300]]) mix(x, [c.at(-1), c[0]].map((q) => filter(q.slice(), 'lp', lp)), g * a, t); };

export const HITS = {
  /* ------------------------------------------------------- Treffer-Töne */
  // Klatschen vom Kontakt, 6 ms danach drei Pokerchips dicht hintereinander: dann ist der Knall des eigenen Schusses gerade vorbei.
  // Hart und dicht, aber ohne erkennbaren Ton, deshalb piept auch Dauerfeuer nicht
  'hit.body': { n: 3, gain: 0.444, make: (v) => {
    const k = [1, 0.965, 1.035][v], x = buf(0.058), c = buf(0.052);
    [[0, 1], [0.0047, 0.85], [0.0105, 0.55]].forEach(([t, a], i) => { const [chip, rate] = CHIPS[(v + i) % 3]; mix(c, rec(chip, 0.008, { rate: rate * k }), a, t); });
    mix(x, thump(0.04, 620 * k, 185 * k, 0.005, 0.007), 0.4); mix(x, filter(rec('klatsch', 0.006, { rate: 0.95 * k }), 'hp', 500), 0.45);
    mix(x, filter(filter(c, 'hp', 1200), 'peak', 3000, 0.9, 3), 0.9, 0.006);
    return done(env(filter(drive(x, 1.8), 'lp', 8000), [[0, 1], [0.034, 1], [0.058, 0]]));
  } },
  // Dasselbe kürzer, dazu ein Metallstab: sein stärkster Ton ist ein hohes A, der zweite das E darüber
  'hit.head': { n: 2, gain: 0.555, make: (v) => {
    const x = buf(0.22), [bar, hz] = [['pling1', 2980], ['pling2', 2641]][v];
    mix(x, thump(0.04, 620, 185, 0.005, 0.007), 0.35); mix(x, filter(rec('klatsch', 0.006), 'hp', 500), 0.4);
    mix(x, filter(rec(CHIPS[1 - v][0], 0.007, { rate: CHIPS[1 - v][1] * 1.2 }), 'hp', 1200), 0.6, 0.006);
    mix(x, filter(rec(bar, 0.08, { rate: A7 / hz }), 'hp', 2300), 1, 0.006);
    return done(fade(filter(drive(x, 1.6), 'lp', 11000), 0, 0.05));
  } },
  'hit.kill': { n: 1, gain: 0.56, make: () => kill(1) },
  'hit.kill2': { n: 1, gain: 0.622, make: () => kill(2) },
  'hit.kill3': { n: 1, gain: 0.701, make: () => kill(3) },

  /* ------------------------------------------------------ Eigener Körper */
  // Faust auf Jacke: tief und stumpf, oben fehlt alles, was im eigenen Treffer knackt
  hurt: { n: 3, gain: 0.615, make: (v) => {
    const k = [1, 0.92, 1.08][v], x = buf(0.26);
    mix(x, thump(0.24, 300 * k, 66 * k, 0.012, 0.032), 0.6);
    mix(x, filter(rec(['faust1', 'faust2', 'faust3'][v], 0.08, { rate: [1.15, 1.08, 1.4][v] }), 'peak', 620 * k, 0.7, 8), 0.6);
    mix(x, filter(filter(rec('jacke', 0.05, { rate: 1.1 * k, from: 0.02 }), 'hp', 300), 'peak', 900, 0.8, 5), 0.6, 0.004);
    return done(fade(filter(drive(x, 1.6), 'lp', 3000), 0, 0.06));
  } },
  die: { n: 1, gain: 0.535, make: () => {
    const x = buf(0.95), [w] = pipes(0.85, [[D5, 0.5, 1]], (t) => 1 - 0.72 * (1 - Math.exp(-((t / 0.34) ** 1.6))));
    mix(x, thump(0.4, 420, 48, 0.017, 0.06), 0.9); mix(x, rec('faust3', 0, { rate: 0.85 }), 0.8);
    // Der Dampf ist raus: Pfeife sackt ab, das Filter macht das Licht aus
    svf(w, 'lp', (t) => 200 + 2600 * Math.exp(-t / 0.22), 1.2);
    mix(x, norm(env(w, [[0, 0.1], [0.03, 1], [0.25, 0.75], [0.5, 0.35], [0.85, 0]])), 0.42);
    mix(x, thump(0.3, 230, 48, 0.016, 0.05), 0.5, 0.4); mix(x, filter(rec('sturz', 0.12, { rate: 0.9 }), 'lp', 2500), 0.7, 0.4); // aufschlagen
    return done(fade(drive(x, 1.3), 0, 0.14));
  } },

  /* ---------------------------------------------------------- Einschläge */
  'impact.stone': { n: 4, gain: 0.77, make: (v) => {
    const r = rng(201 + v), k = [1, 0.87, 1.14, 0.95][v], x = buf(0.42), [src, rate, tau, rest] = [['stein1', 1.25, 0.08], ['stein2', 1.15, 0.08], ['hacke1', 1.5, 0.05, 'stein2'], ['hacke2', 1.3, 0.05, 'stein1']][v];
    mix(x, struck(knock(r, 0.00007, 0.8, 0.02, 0.0028), 0.06, [[760, 0.0055, 1.2], [1180, 0.0045, 1.4], [1720, 0.0036, 1.5], [2540, 0.0026, 1.3], [3700, 0.0018, 1]].map(([f, T, a]) => [f * k * range(r, 0.95, 1.05), T, a])), 0.6);
    mix(x, filter(rec(src, tau, { rate }), 'hp', 150), 1);
    if (rest) mix(x, rec(rest, 0.06, { rate: 1.5, from: 0.04 }), 0.55, 0.008);
    crumbs(x, r, 18, 0.03, 0.36, 1500, 5200, 0.22);
    return done(filter(drive(x, 1.8), 'lp', 9500), [0.95, 0.79, 0.82, 0.8][v]);
  } },
  'impact.metal': { n: 5, gain: 0.688, make: (v) => {
    const r = rng(220 + v), { src, rate, tau, keys, more } = SHEETS[v], x = buf(0.42);
    mix(x, filter(rec(src, tau, { rate }), 'hp', 120), 1);
    mix(x, struck(knock(r, 0.00008, 0.5, 0.012, 0.0016), 0.4, beat(keys, 0.011)), 0.32);
    if (more) mix(x, rec(more[0], more[2]), more[1], more[3]);
    return done(fade(filter(drive(x, 1.8), 'lp', 10000), 0, 0.08));
  } },
  'impact.wood': { n: 3, gain: 0.713, make: (v) => {
    const r = rng(241 + v), k = [1, 0.86, 1.14][v], x = buf(0.26);
    mix(x, filter(rec(['holz1', 'holz2', 'hieb'][v], [0.05, 0.04, 0.03][v], { rate: [1.1, 0.95, 0.9][v] }), 'hp', 110), 1);
    mix(x, struck(knock(r, 0.00013, 0.7, 0.01, 0.0015), 0.1, [[290, 0.011, 0.8], [520, 0.0095, 1.1], [860, 0.007, 1.2], [1330, 0.005, 1.1], [2020, 0.0035, 1]].map(([f, T, a]) => [f * k * range(r, 0.96, 1.04), T, a])), 0.6);
    mix(x, rec('splitter', 0.07, { rate: [0.85, 0.7, 1][v] }), 0.42, 0.012); // Fasern reißen
    return done(filter(drive(x, 1.8), 'lp', 9000), [0.9, 0.95, 0.78][v]);
  } },
  'impact.sand': { n: 3, gain: 0.635, make: (v) => {
    const r = rng(261 + v), k = [1, 0.88, 1.12][v], x = buf(0.36);
    mix(x, thump(0.16, 330 * k, 82 * k, 0.012, 0.022), 0.42);
    mix(x, env(svf(noise(0.2, r), 'lp', (t) => (380 + 1500 * Math.exp(-t / 0.018)) * k, 0.8), [[0, 0], [0.0015, 1], [0.02, 0.6], [0.06, 0.18], [0.19, 0]]), 1); // Sand schluckt alles Harte
    mix(x, filter(rec('spaten', 0.045, { rate: 0.55 * k }), 'lp', 4200), 0.95, 0.002); mix(x, filter(rec('riesel', 0.12, { rate: 0.8 * k }), 'lp', 4500), 0.24, 0.04); // Körner rieseln nach
    return done(filter(drive(x, 1.6), 'lp', 7500));
  } },
  'impact.body': { n: 3, gain: 0.708, make: (v) => {
    const k = [1, 0.9, 1.1][v], x = buf(0.14);
    mix(x, thump(0.12, 420 * k, 115 * k, 0.009, 0.014), 0.45); mix(x, rec(['faust1', 'faust2', 'faust1'][v], 0.025, { rate: 1.6 * k, from: 0.004 }), 0.5);
    mix(x, rec(['matsch1', 'matsch2', 'klatsch'][v], 0.016, { rate: 0.75 * k }), 1);
    return done(filter(drive(x, 1.8), 'lp', 4200));
  } },
  // Die Kugel reißt einen Luftschlauch ins Wasser (Zapp), der spritzt auf, Tropfen fallen zurück
  'impact.water': { n: 3, gain: 0.458, make: (v) => {
    const r = rng(291 + v), k = [1, 0.9, 1.12][v], x = buf(0.5);
    mix(x, env(svf(noise(0.07, r), 'bp', (t) => (700 + 6500 * Math.exp(-t / 0.013)) * k, 2.2), [[0, 1], [0.02, 0.5], [0.07, 0]]), 1.1);
    mix(x, thump(0.1, 700 * k, 150 * k, 0.012, 0.02), 0.6);
    mix(x, rec(['platsch1', 'platsch2', 'plopp'][v], 0.11, { rate: [1.1, 1.15, 1.05][v] }), 0.8, 0.007);
    mix(x, rec('plopp', 0.05, { rate: 1.5 * k }), 0.55, 0.05 + 0.012 * v); mix(x, rec('platsch3', 0.04, { rate: k }), 0.35, 0.13 + 0.03 * v);
    return done(fade(filter(drive(x, 1.5), 'lp', 10000), 0, 0.1), [0.95, 0.93, 0.85][v]);
  } },

  /* ------------------------------------------------- Kugeln in der Luft */
  // Das verbogene Geschoss trudelt: eine echte Biene moduliert den Ton, deshalb flattert er unregelmäßig statt sauber zu pfeifen
  ricochet: { n: 4, gain: 0.418, make: (v) => {
    const r = rng(301 + v), [sec, spin, hit, f] = [
      [0.66, 0.62, ['pfosten', 0.9], (t) => 1250 + 2150 * Math.exp(-t / 0.25)],
      [0.62, 0.5, ['stein1', 1.6], (t) => 980 + 2100 / (1 + Math.exp((t - 0.2) / 0.075))],
      [0.5, 0.8, ['pfosten', 1.15], (t) => 2050 + 1900 * Math.exp(-t / 0.17)],
      [0.7, 0.42, ['stein2', 1.5], (t) => 640 + 1500 * Math.exp(-t / 0.3)]][v];
    const wing = play('biene', { rate: spin, from: 0.02 * v, sec }), slow = norm(filter(filter(noise(sec, r), 'lp', 9), 'lp', 9)), x = buf(sec), o = buf(sec + 0.1);
    let p = 0;
    each(x, (_, t, i) => { const w = wing[i] ?? 0; p += f(t) * (1 + 0.02 * slow[i] + 0.04 * w) / SR; return (Math.sin(TAU * p) + 0.3 * Math.sin(TAU * 2.01 * p + 1)) * (0.4 + 0.6 * w); });
    mix(x, svf(noise(sec, r), 'bp', f, 9), 2.8); mix(x, svf(noise(sec, r), 'bp', (t) => f(t) * 1.9, 5), 0.8);
    env(x, [[0, 0.3], [0.025, 1], [sec * 0.3, 0.42], [sec * 0.65, 0.12], [sec, 0]]);
    norm(svf(x, 'lp', (t) => 2600 + 6500 * Math.exp(-t / 0.16)));
    mix(o, x, 0.5, 0.004); mix(o, filter(x.slice(), 'lp', 2600), 0.12, 0.066); mix(o, filter(x, 'lp', 1900), 0.08, 0.102); // Container werfen es zurück
    mix(o, filter(rec(hit[0], 0.014, { rate: hit[1] }), 'hp', 400), 1);
    return done(o);
  } },
  whizz: { n: 4, gain: 0.13, make: (v) => {
    const r = rng(321 + v), sec = 0.19, k = [1, 0.88, 1.12, 0.96][v], dir = v % 2 ? -1 : 1, t0 = [0.038, 0.046, 0.034, 0.042][v];
    const near = (t) => 1 / (1 + Math.exp((t - t0) / 0.011)); // 1 = kommt auf dich zu, 0 = schon vorbei (Doppler und Seite)
    const f = (t) => (1500 + 2900 * near(t)) * k, h = svf(noise(sec, r), 'bp', f, 2), L = buf(sec), R = buf(sec);
    mix(h, svf(noise(sec, r), 'bp', f, 14), 2.6); mix(h, svf(noise(sec, r), 'bp', (t) => f(t) * 0.42, 1.6), 0.6); // schmales Band: das Sirren, dessen Ton beim Vorbeiflug absackt
    each(h, (s, t) => s / (1 + ((t - t0) / (t < t0 ? 0.02 : 0.034)) ** 2)); norm(h);
    const s = play('sausen', { rate: (t) => (1.5 + 0.7 * near(t)) * k }); mix(h, s, 0.6, t0 - 0.0125 / k); // echte Luft, höchster Punkt genau auf Ohrhöhe
    norm(env(h, [[0, 1], [0.12, 1], [sec, 0]]));
    // Das abgewandte Ohr hört später, leiser und dumpfer
    const dark = filter(h.slice(), 'lp', 1700);
    for (let i = 0; i < L.length; i++) {
      const p = dir * (1 - 2 * near(i / SR)), d = 0.0003 * SR * p, a = Math.max(0, p), b = Math.max(0, -p);
      L[i] = at(h, i - d) * (1 - 0.85 * a) * (1 - a) + at(dark, i - d) * a * 0.55; R[i] = at(h, i + d) * (1 - 0.85 * b) * (1 - b) + at(dark, i + d) * b * 0.55;
    }
    const c = norm(mix(filter(rec('peitsche', 0.004, { rate: 1.2 * k }), 'hp', 700), filter(blast(0.01, 0.00013, 1.2), 'hp', 500), 0.6)); // Überschallknall
    return done(mix(norm([L, R]), pan(c, -dir * 0.55), 0.36));
  } },

  /* --------------------------------------------------------- Oberfläche */
  // Kleine, schwere Teile: Riegel, Schalter, Kistendeckel
  'ui.hover': { n: 1, gain: 0.15, make: () => done(filter(mix(rec('tipp', 0.006, { rate: 0.7 }), rec('deckel', 0.006, { rate: 2.2 }), 0.5), 'lp', 7000)) },
  'ui.click': { n: 1, gain: 0.287, make: () => {
    const x = buf(0.09);
    mix(x, rec('klick1', 0.02, { rate: 0.92 }), 0.8); mix(x, rec('deckel', 0.018, { rate: 1.45 }), 0.8, 0.002); mix(x, rec('tipp', 0.006, { rate: 0.85 }), 0.22, 0.034); // drücken, loslassen
    return done(filter(drive(x, 1.4), 'lp', 9000));
  } },
  'ui.back': { n: 1, gain: 0.284, make: () => {
    const x = buf(0.1);
    mix(x, rec('klick2', 0.02, { rate: 0.85 }), 0.7); mix(x, rec('deckel', 0.022, { rate: 1.05 }), 0.9, 0.002); mix(x, rec('klick1', 0.006, { rate: 0.7 }), 0.25, 0.04);
    return done(filter(drive(x, 1.4), 'lp', 7000));
  } },
  'ui.start': { n: 1, gain: 0.414, make: () => {
    const up = 0.13, x = [buf(0.9), buf(0.9)], T = buf(0.9);
    mix(x, rec('riegel', 0.03), 0.6); mix(x, rec('klick1', 0.02, { rate: 0.8 }), 0.5); // Riegel auf
    mix(x, widen(rec('tuer', 0.12, { rate: 0.95 }), 0.5), 0.8, up); mix(x, rec('blech2', 0.09, { rate: 0.8 }), 0.7, up); mix(x, thump(0.4, 360, 52, 0.016, 0.08), 0.85, up); // Tor fällt auf
    mix(T, rec('fass', 0.4, { rate: D4 / FASS, sec: 0.77 }), 0.9, up); mix(T, rec('fass', 0.35, { rate: D5 / FASS, sec: 0.65 }), 0.5, up + 0.12); mix(T, bell(D6, 0.2, 0.55), 0.22, up + 0.18);
    mix(x, widen(norm(T), 0.5), 0.75);
    for (const q of x) { drive(q, 1.5); fade(q, 0, 0.25); }
    return done(x);
  } },
  'ui.count': { n: 1, gain: 0.217, make: () => {
    const x = buf(0.32);
    mix(x, rec('ding', 0.07, { rate: D6 / DING }), 0.9); mix(x, bell(D6, 0.07, 0.3), 0.2); mix(x, rec('pfosten', 0.015), 0.5); mix(x, rec('klick1', 0.01), 0.35);
    return done(fade(drive(x, 1.3), 0, 0.08));
  } },
  // Es geht los: Schiffsglocke, zwei Schläge, und das Horn vom Kai antwortet kurz
  'match.start': { n: 1, gain: 0.542, make: () => {
    const sec = 1.45, up = 0.26, x = [buf(sec), buf(sec)], b = pan(bell(D5, 0.62, 1.4), 0.12), [h] = pipes(0.95, [[D3 / 2, 0.54, 0.6], [D3, 0.57, 1], [A3, 0.61, 0.9], [D4, 0.65, 0.7]], (t) => 1 - 0.06 * Math.exp(-t / 0.05));
    for (const [t, g] of [[0, 0.8], [0.18, 1]]) mix(x, b, g, t);
    drive(norm(env(h, [[0, 0], [0.05, 1], [0.45, 0.85], [0.7, 0.35], [0.95, 0]])), 3); // übersteuert wird aus der Pfeife ein Horn
    norm(filter(filter(h, 'peak', 640, 0.8, 7), 'lp', 3200));
    mix(x, widen(h, 0.7), 0.42, up); quay(x, [filter(h, 'hp', 150)], 0.12);
    for (const c of x) { drive(c, 1.3); fade(c, 0, 0.25); }
    return done(x);
  } },
  // Feierabend: die Dampfpfeife der Werft, ein Dreiklang, der mit dem Druck steigt und am Ende absackt
  'match.end': { n: 1, gain: 0.411, make: () => {
    const sec = 1.9, x = [buf(sec), buf(sec)];
    const c = pipes(1.62, [[D4, 0.1, 0.7, 0.7], [D5, 0.11, 1.2, 0.75], [D5 * 1.2599, 0.1, 0.55, 1], [A5, 0.12, 0.67, 0.73]], (t) => (1 - 0.05 * Math.exp(-t / 0.09)) * (t > 1.15 ? 1 - 0.3 * (t - 1.15) ** 1.6 : 1));
    for (const q of c) filter(env(q, [[0, 0], [0.05, 1], [1, 0.9], [1.3, 0.4], [1.6, 0]]), 'lp', 5200);
    mix(x, norm(c), 0.8); quay(x, c, 0.2);
    mix(x, pan(bell(D6, 0.4, 1.2), 0.2), 0.25); mix(x, thump(0.4, 320, 50, 0.018, 0.08), 0.35);
    for (const q of x) { drive(q, 1.3); fade(q, 0, 0.35); }
    return done(x);
  } },
};
