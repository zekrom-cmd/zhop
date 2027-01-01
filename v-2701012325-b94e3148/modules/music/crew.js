// Die Hafenmannschaft und ihre Möwe, komplett gerechnet: rufen (hey, ho), singen (hum), Möwe auf Tonhöhe (gull), Möwe lacht (laugh).
// Die Leute entstehen wie im Hals: Die Stimmlippen lassen Luft in Stößen durch (cords), Rachen und Mund färben sie zu Vokalen (throat).
import { SR, TAU, hz, rng, range, clamp, buf, duo, noise, voice, svf, filter, mix, reverb, echoes, drive, width, fade, norm } from './dsp.js';

// Weicher Übergang von 0 nach 1 zwischen den Zeiten a und b
const glide = (t, a, b) => { const x = clamp((t - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

// Stimmlippen: Pro Schwingung geht ein Spalt weich auf und schlägt hart zu. Erst das Zuschlagen bringt den Rachen zum Klingen.
// f(t) = Tonhöhe, loud(t) = Stärke, open(t) = offener Teil der Schwingung (Rufen kurz, Singen lang), air(t) = Hauchen,
// jit und shim = Unruhe in Tonhöhe und Stärke, growl = jede zweite Schwingung schwächer (Reibeisen)
function cords(sec, r, { f, loud, open, air, jit, shim, growl = 0 }) {
  const g = buf(sec), n = g.length;
  for (let t = -r() * SR / f(0), k = 0; t < n; k++) {
    const s = Math.max(0, t) / SR, T = SR / f(s) * (1 + jit * (r() + r() - 1)), A = loud(s) * (1 + shim * (r() * 2 - 1)) * (k & 1 ? 1 - growl : 1), O = open(s) * T, h = air(s), m = A > 0.05 ? 0.65 : 0;
    // Hauchen kommt vor allem durch, solange der Spalt offen ist: so gehört es zur Stimme und liegt nicht als Rauschen daneben
    for (let i = Math.max(0, Math.ceil(t)), e = Math.min(n, t + T); i < e; i++) { const x = (i - t) / O, on = x < 1; g[i] += (on ? A * x * (2 - 3 * x) : 0) + h * (r() * 2 - 1) * (1 - m + (on ? m * 6.75 * x * x * (1 - x) : 0)); }
    // Das Zuschlagen ist ein Sprung. Zwei Werte glätten, sonst faltet er schräge Töne zurück
    const c = t + O, i = Math.floor(c), d = c - i;
    if (i >= 0 && i + 1 < n) { g[i] += A * (1 - d) ** 2 / 2; g[i + 1] -= A * d * d / 2; }
    t += T;
  }
  return g;
}
// Rachen und Mund: eine Kette von Resonanzen. way = [[Hz am Anfang, Hz am Ende], ...], go(t) = wie weit der Weg schon ist, size = Länge des Halses
const BROAD = [75, 95, 135, 200, 260, 400, 560];
function throat(x, way, go, size, tight = 1) {
  way.forEach(([a, z], i) => { const f = (t) => (a + (z - a) * go(t)) / size; svf(x, 'lp', f, (t) => f(t) / BROAD[i] * tight); });
  return x;
}

/* ------------------------------------------------------------------ Rufen */
// Immer dieselben zehn Leute, nur nie zweimal gleich: [Rufhöhe Hz, Hals, Rauheit, Platz links/rechts, Nähe]. Vorn steht der Vorarbeiter.
const MEN = [
  [172, 1, 0.4, 0.1, 1], [134, 1.04, 0.65, -0.35, 0.8], [226, 0.98, 0.2, 0.45, 0.72], [198, 0.99, 0.5, -0.6, 0.56], [150, 1.02, 0.15, 0.75, 0.46],
  [250, 0.96, 0.3, -0.15, 0.4], [112, 1.06, 0.4, 0.3, 0.42], [210, 1.01, 0.8, -0.85, 0.32], [180, 0.98, 0.1, 0.9, 0.3], [262, 0.95, 0.55, -0.5, 0.26],
];
// Die Vokale. Gerufen geht der Mund weiter auf als gesprochen, dritte und vierte Resonanz rücken zusammen: das trägt über den Hafen
const HEY = { pitch: 1.02, from: 0.77, way: [[640, 382], [1630, 2090], [2580, 2670], [3110, 3150], [4030, 4030], [5300, 5300], [6500, 6500]] };
const HO = { pitch: 0.8, from: 0.87, way: [[592, 350], [940, 680], [2630, 2560], [2790, 2750], [3520, 3500], [5000, 5000], [6300, 6300]] };
function man(r, word, late, [top, size, rasp]) {
  const on = late + range(r, 0.019, 0.025), long = range(r, 0.25, 0.32), end = range(r, 0.57, 0.71), from = word.from * range(r, 0.94, 1.06), own = range(r, 0.985, 1.015), u = (t) => clamp((t - on) / long, 0, 1);
  const x = cords(on + long + 0.03, r, {
    f: (t) => top * (from + (1 - from) * glide(t, on - 0.01, on + 0.028)) * (1 - (1 - end) * u(t) ** 1.4),
    loud: (t) => glide(t, on, on + 0.012) * (1 - 0.72 * u(t) ** 0.6) * Math.cos(u(t) ** 4 * Math.PI / 2),
    open: (t) => 0.38 + 0.25 * u(t) ** 2,
    air: (t) => 0.25 * (1 + rasp) * glide(t, late - 0.004, late + 0.006) * (1 - 0.88 * glide(t, on, on + 0.02)) * (1 - u(t) ** 4),
    jit: 0.012 + 0.022 * rasp, shim: 0.07 + 0.15 * rasp, growl: 0.4 * rasp * rasp,
  });
  return norm(throat(x, word.way, (t) => glide(u(t), 0.12, 0.77), size * own, 0.96), 1);
}
function gang(word, seed, sec, men) {
  const r = rng(seed), o = duo(sec);
  // Der Vorarbeiter gibt den Einsatz, die anderen folgen, je weiter weg desto später. So klingt es nach Menschen und sitzt trotzdem im Takt
  MEN.slice(0, men).forEach(([f, size, rasp, pan, near], k) => mix(o, man(r, word, k ? range(r, 0.003, 0.012 + 0.0018 * k) : 0, [f * word.pitch * 2 ** range(r, -0.05, 0.05), size, rasp]), near * range(r, 0.85, 1.1), 0, men > 1 ? pan : 0));
  filter(filter(o, 'high', 1400, 0.7, 8.5), 'high', 4000, 0.7, 10);
  mix(o, reverb(o, { t60: 0.3, sec, size: 0.44, damp: 0.4, pre: 0.006, hp: 200, seed: 7 }), 0.25);
  return norm(fade(drive(norm(width(filter(o, 'hp', 100), 1, 120), 1), 1.6), 0.0003, 0.08), 0.92);
}
// v = welcher Wurf (hey 0 bis 3, ho 0 bis 1), men = wie viele mitrufen (1 bis 10)
export const hey = (v = 0, { men = 10 } = {}) => gang(HEY, 610 + v * 7, 0.5, men);
export const ho = (v = 0, { men = 10 } = {}) => gang(HO, 661 + v * 31, 0.5, men);

/* ----------------------------------------------------------------- Singen */
// Akkord auf „o“, das sich langsam zum „u“ schließt. Vier Sänger je Ton, jeder mit eigenem Vibrato, eigener Verstimmung und eigenem Hals.
// Der Ton steht bis sec und klingt dann noch rest Sekunden aus: hintereinander gelegt blenden die Akkorde von allein über.
// swell = Sekunden zum Anschwellen, close = wie weit der Mund zugeht (0 bis 1), men = Sänger je Ton
const OH = [[510, 385], [1020, 760], [2670, 2600], [3110, 3050], [3480, 3440]];
export function hum(midis, sec, { rest = 0.4, close = 0.4, swell = 0.3, men = 4 } = {}) {
  const all = sec + rest, o = duo(all), r = rng(690), n = midis.length * men;
  midis.forEach((m, i) => {
    for (let k = 0; k < men; k++) {
      const f0 = hz(m), late = k ? range(r, 0, 0.09) : 0, det = range(r, -6, 6), rate = range(r, 4.7, 5.9), deep = range(r, 14, 38), ph = r() * TAU, slide = range(r, 30, 110), a = range(r, 3.5, 7), b = range(r, 9, 16), pa = r() * TAU, pb = r() * TAU;
      // Tonhöhe in Hundertstel Halbtönen: von unten hineinrutschen, dann langsam wandern, das Vibrato kommt erst mit der Zeit
      const cents = (t) => det - slide * Math.exp(-Math.max(0, t - late) / 0.07) + 11 * Math.sin(a * t + pa) + 7 * Math.sin(b * t + pb) + deep * glide(t, 0.25, 0.9) * Math.sin(TAU * rate * t + ph);
      const e = (t) => glide(t, late, late + swell) * (1 - glide(t, sec - 0.12, sec + rest * 0.6));
      const x = cords(all, r, { f: (t) => f0 * 2 ** (cents(t) / 1200), loud: e, open: () => 0.5, air: (t) => 0.06 * e(t) ** 0.6, jit: 0.006, shim: 0.05 });
      throat(x, OH, (t) => close * glide(t, 0.1, sec), range(r, 0.96, 1.05) + (52 - m) * 0.002, 1.1);
      mix(o, x, range(r, 0.75, 1), 0, n > 1 ? ((k * midis.length + i) / (n - 1) * 2 - 1) * (k % 2 ? -0.9 : 0.9) : 0);
    }
  });
  filter(o, 'high', 2350, 0.7, 17);
  mix(o, reverb(o, { t60: 1.5, sec: all, size: 1.45, damp: 0.45, pre: 0.02, hp: 160, lp: 5000, seed: 5 }), 0.48);
  return norm(fade(width(filter(filter(o, 'hp', 70), 'lp', 5800, 0.6), 1, 120), 0.002, rest * 0.5), 0.9);
}

/* ------------------------------------------------------------------ Möwe */
// Ein Ruf auf der Tonhöhe f: setzt fast eine Oktave zu tief und kratzig an, springt auf den Ton, hält ihn kurz, knickt weg und sackt ab.
// Gerechnet wird eine Oktave tiefer. Gerade Obertöne sind die Stimme, ungerade das Überschlagen am Anfang und nach dem Knick.
// Der Schnabel färbt: beak = zwei Resonanzen [Hz, wie viel höher bei offenem Schnabel, Breite, Stärke]. Unruhe und Atem machen aus dem Ton ein Tier.
const KJAU = { sec: 0.272, up: 0.054, hold: 0.079, from: 0.527, knick: 0.229, to: 0.604, soft: 0.41, scratch: 1.01, crack: 0.431, over: 0.065, rasp: 0.298, bow: 1.28, bite: 0.016, beak: [[930, 286, 304, 1], [2280, 323, 360, 1], [5050, 0, 980, 0.073]] };
function cry(r, f, call) {
  const { sec, up, hold, from, knick, to, soft, scratch, crack, over, rasp, bow, bite, beak } = { ...KJAU, ...call }, h = up + hold, u = (t) => clamp((t - h) / (sec - h), 0, 1), wide = (t) => glide(t, 0, up + 0.02) * (1 - 0.95 * glide(t, h - 0.01, sec));
  let j = 0, w = 0, p = r(), rough = 1;
  const freq = (t) => {
    j += (r() * 2 - 1 - j) * 0.35; w += (r() * 2 - 1 - w) * 0.03; p += 64 * (1 + 0.6 * j) * 64 / SR;
    rough = (1 - rasp * (0.5 + 0.5 * Math.sin(TAU * p))) * (1 + 0.9 * w);
    // Auf dem gehaltenen Ton zittert die Stimme kaum, sonst säße er nicht in der Melodie
    const x = t < up ? from + (1.058 - from) * Math.sin(t / up * Math.PI / 2) ** 0.9 : 1 + 0.058 * Math.exp((up - t) / 0.008), calm = glide(t, up * 0.6, up) * (1 - glide(t, h, h + 0.02));
    return f / 2 * x * (1 - knick * glide(t, h, h + 0.014) - (1 - knick - to) * u(t)) * (1 + 0.063 * j * (1 - 0.68 * calm));
  };
  const loud = (t) => Math.min(1, t / bite) * (soft + (1 - soft) * glide(t, up * 0.6, up * 1.1)) * (1 - 0.456 * glide(t, h, h + 0.014)) * Math.cos(u(t) ** bow * Math.PI / 2);
  const amp = (n, q, t) => {
    const b = wide(t), c = over + scratch * (1 - glide(t, up * 0.5, up)) + crack * glide(t, h, h + 0.03) * (1 - glide(t, sec - 0.08, sec));
    let a = 0; for (const [hz0, open, broad, g] of beak) a += g / (1 + ((q - hz0 - open * b) / broad) ** 2);
    return (n % 2 ? c : 1) / Math.sqrt(1 + c * c) * loud(t) * rough * a * (1000 / q) ** 0.1;
  };
  const x = voice(sec + 0.005, 14, freq, amp), breath = svf(noise(sec + 0.005, r), 'bp', (t) => 2070 * (0.7 + 0.3 * wide(t)), 2.9);
  return x.map((y, i) => y + 0.093 * breath[i] * loud(i / SR));
}
// Drei Launen derselben Möwe: [Startzahl, was anders ist]. Normal, knapp und klar, länger und kratziger
const CALLS = [[758, {}], [709, { sec: 0.25, from: 0.466, to: 0.587, scratch: 0.7, over: 0.037 }], [770, { sec: 0.29, from: 0.586, knick: 0.275, to: 0.638, scratch: 1.47, rasp: 0.172, bow: 1.1 }]];
export function gull(midi, v = 0) {
  const [seed, how] = CALLS[v % 3], r = rng(seed), sec = (how.sec ?? KJAU.sec) + 0.08, x = filter(mix(buf(sec), cry(r, hz(midi), how)), 'lp', 7000, 0.6);
  mix(x, reverb(x, { t60: 0.7, sec, size: 1.68, damp: 0.4, pre: 0.012, hp: 400 })[0], 0.2);
  return norm(fade(filter(drive(norm(x, 1), 0.86), 'hp', 280), 0.0003, 0.05), 0.9);
}
// Die Möwe lacht: erst vier kurze, dann drei gezogene Rufe die Tonleiter hinunter. Alles in Achteltriolen, damit es auch über dem Beat sitzt.
const LAUGHS = [[86, 85, 83, 81, 79, 78, 76], [83, 86, 85, 83, 81, 79, 76], [88, 86, 85, 83, 81, 78, 76]];
const HA = { sec: 0.098, up: 0.027, hold: 0.023, from: 0.75, knick: 0.135, to: 0.78, soft: 0.75, scratch: 0.9, crack: 0.33, over: 0.13, rasp: 0.18, bow: 0.8, bite: 0.006, beak: [[1000, 210, 300, 1], [2780, 260, 370, 0.6], [5200, 0, 1000, 0.09]] };
const HAA = { ...HA, sec: 0.23, up: 0.04, hold: 0.058, knick: 0.25, to: 0.68, crack: 0.28, bow: 2.1, soft: 0.44 };
export function laugh(v = 0) {
  const r = rng(760 + v), step = 60 / 174 / 3, sec = step * 8 + 0.41, x = buf(sec), o = duo(sec);
  LAUGHS[v % 3].forEach((m, k) => { const [at, how] = k < 4 ? [k, HA] : [2 * k - 4, HAA]; mix(x, cry(r, hz(m), { ...how, sec: how.sec * range(r, 0.93, 1.07) }), range(r, 0.74, 1), at * step + range(r, 0, k ? 0.007 : 0)); });
  filter(x, 'lp', 6500, 0.6);
  mix(o, x); mix(o, echoes(x, [[0.061, 0.26, -0.8, 3000], [0.094, 0.21, 0.8, 2600]], sec));
  mix(o, reverb(x, { t60: 0.44, sec, size: 1.3, damp: 0.4, pre: 0.012, hp: 400 }), 0.33);
  return norm(fade(filter(drive(norm(o, 1), 1.3), 'hp', 280), 0.0003, 0.1), 0.9);
}
