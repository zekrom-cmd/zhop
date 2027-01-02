// Kranplatz, was am Kai wohnt: der schlafende Kapitän, der Hilfsdiesel der MS Hopfen, Wellen am Steg, zwei Fliegen, die Bürokatze und eine Robbe.
// Alles trocken und nah, Raum und Entfernung macht die Klang-Maschine. Wo es steht, sagt places.js. Zeitraffer und Kreis wie in ambient.js: K-mal so schnell gerechnet, am Ende gestreckt
import { SR, rng, range, len, buf, noise, env, filter, svf, mix, norm, peak, trim } from './dsp.js';
import { tape } from './tape.js';
import { up, finish } from './natur.js';
import { TAPES as WASSER } from './data/ambient.js'; // lädt list.js ohnehin, hier kostet es nichts
import { TAPES } from './data/hafen.js';

const play = tape({ ...WASSER, ...TAPES }), TAU = Math.PI * 2;

/* ------------------------------------------------------------ Werkzeuge */
// Alle Zeiten und Hz in den Rezepten sind echte, K steckt nur hier drin
const rec = (K, name, rate = 1, { from = 0, sec = 9, fade: f = 0.03 } = {}) => play(name, { rate: typeof rate === 'function' ? (t) => rate(t * K) * K : rate * K, from, sec: sec / K, fade: f / K });
const shape = (K, x, list) => env(x, list.map(([t, ...a]) => [t / K, ...a]));
const cut = (K, x, type, hz, q, g) => filter(x, type, hz * K, q, g);
const lay = (K, o, x, g, t) => { const n = o.length; for (let i = 0, j = ((Math.round(t / K * SR) % n) + n) % n; i < x.length; i++) { o[j] += x[i] * g; if (++j === n) j = 0; } return o; }; // im Kreis dazulegen
const line = (list) => (t) => { let k = 0; while (k < list.length - 2 && t > list[k + 1][0]) k++; const [a, x] = list[k], [b, y] = list[k + 1], u = Math.max(0, Math.min(1, (t - a) / (b - a))), s = u * u * (3 - 2 * u); return x * (y / x) ** s; }; // Tonhöhe gleitet weich von Punkt zu Punkt
const level = (x) => { let e = 0; for (let i = 0; i < x.length; i++) e += x[i] * x[i]; return Math.sqrt(e / x.length) || 1; };
const drift = (r, n, lo, hi) => { const v = Array.from({ length: n }, () => range(r, lo, hi)); return (u) => { u = (u % 1 + 1) % 1 * n; const i = Math.floor(u), x = u - i; return v[i % n] + (v[(i + 1) % n] - v[i % n]) * x * x * (3 - 2 * x); }; };
// Ereignis fertig machen: strecken und auf die Lautheit der stärksten 125 ms bringen, damit alle Varianten gleich laut sind
function done(K, x, lo, hi, loud = 0.17) {
  cut(K, cut(K, x, 'hp', lo), 'lp', hi, 0.6);
  const y = filter(filter(x.slice(), 'hp', 90 * K), 'high', 1500 * K, 0.7, 4), w = len(0.125 / K); let e = 0, top = 0;
  for (let i = 0; i < y.length; i++) { e += y[i] * y[i]; if (i >= w) e -= y[i - w] * y[i - w]; if (e > top) top = e; }
  const k = Math.min(loud / Math.sqrt(top / w), 0.93 / peak(x)); for (let i = 0; i < x.length; i++) x[i] *= k;
  return trim(up(x, K), 0.0015);
}
// Stimme: Obertöne von f(t), gewichtet mit den Formanten mouth(t) = [[Hz, Breite, Stärke], ...]. rough = Kratzen, half = Knarren eine Oktave tiefer
function voice(K, sec, f, mouth, r, { rough = 0.15, half = 0, tilt = 0.7, top = 4500 } = {}) {
  const n = len(sec / K), o = new Float32Array(n), B = 32, H = 26; let p = r(), j = 0, a = new Float64Array(H + 1), b = new Float64Array(H + 1);
  for (let i = 0; i < n; i += B) {
    const t = i * K / SR, hz = f(t), M = mouth(t); let many = 0;
    for (let h = 1; h <= H; h++) { const q = h * hz; b[h] = q < top ? h ** -tilt * M.reduce((s, [c, w, g]) => s + g / (1 + ((q - c) / w) ** 2), 0) : 0; if (a[h] + b[h] > 1e-4) many = h; }
    for (let k = 0; k < B && i + k < n; k++) {
      j += ((r() * 2 - 1) - j) * 0.04; p += hz * (1 + rough * j) * K / SR; let v = 0; const u = k / B;
      for (let h = 1; h <= many; h++) v += (a[h] + (b[h] - a[h]) * u) * Math.sin(TAU * h * p);
      o[i + k] = v * (1 + half * Math.sin(Math.PI * p) + rough * 2.5 * j);
    }
    [a, b] = [b, a];
  }
  return o;
}

/* ----------------------------------------------------------- KAPITÄN SCHLÄFT */
// Pfeifen durch die Nase: ein Ton mit viel Luft, dazu der echte Atem
function whistle(K, pts, r) {
  const sec = pts.at(-1)[0], f = line(pts), x = svf(noise(sec / K, r), 'bp', (t) => f(t * K) * K, 7), a = 0.3 / level(x); let p = 0;
  for (let i = 0; i < x.length; i++) { const t = i * K / SR; p += f(t) * (1 + 0.006 * Math.sin(TAU * 5.3 * t)) * K / SR; x[i] = Math.sin(TAU * p) + x[i] * a; }
  return norm(mix(norm(shape(K, x, [[0, 0], [0.16, 0.8], [0.5, 1], [sec, 0]])), norm(puh(K, 0.8, sec)), 0.35));
}
const puh = (K, q, sec) => shape(K, cut(K, rec(K, 'zisch', q), 'high', 3000, 0.7, -6), [[0, 0], [0.2, 1], [sec, 0, 1.5]]);
// Die Lippen flattern: viel Luft und ein wenig Stimme gehen im Takt auf und zu, immer langsamer, weil der Druck nachlässt. Weich, sonst wäre es ein Maschinengewehr, und nicht zu tief, sonst wäre es ein Furz
function lips(K, sec, r) {
  const x = mix(norm(voice(K, sec, line([[0, 294], [0.4, 247], [sec, 185]]), () => [[300, 120, 1], [900, 200, 0.4], [2300, 300, 0.15]], r, { rough: 0.3, tilt: 0.6 })), norm(cut(K, rec(K, 'zisch', 0.8), 'high', 3000, 0.7, -4)), 4); let p = 0;
  for (let i = 0; i < x.length; i++) { const t = i * K / SR; p += (24 - 9 * t / sec) * (1 + 0.15 * Math.sin(7 * t) + 0.08 * Math.sin(17 * t)) * K / SR; x[i] *= 0.45 + 0.55 * (0.5 - 0.5 * Math.cos(TAU * p)); }
  return shape(K, x, [[0, 0], [0.12, 1], [sec * 0.5, 0.7], [sec, 0]]);
}
const M_ = [[230, 90, 1], [1000, 160, 0.12], [2100, 250, 0.05]], A_ = [[640, 130, 1], [1130, 150, 0.6], [2400, 260, 0.2]]; // Mund zu, Mund auf
const blend = (A, B, u) => A.map(([c, w, g], i) => [c + (B[i][0] - c) * u, w + (B[i][1] - w) * u, g + (B[i][2] - g) * u]);
const mouthful = (K, x, hz, sec, g) => mix(norm(x), norm(cut(K, cut(K, rec(K, 'zisch', 0.6, { from: 0.3, sec }), 'peak', hz, 1.5, 10), 'high', 2500, 0.7, -8)), g); // etwas Atem in die Stimme, sonst klingt sie nach Gerät
const njam = (K, hz, r) => shape(K, mouthful(K, voice(K, 0.3, line([[0, hz], [0.12, hz * 1.08], [0.3, hz * 0.9]]), (t) => blend(M_, A_, Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.07) / 0.17))) ** 2), r, { rough: 0.25, tilt: 1 }), 640, 0.3, 0.6), [[0, 0], [0.05, 0.6], [0.14, 1], [0.3, 0]]);
const mmh = (K, r) => shape(K, mouthful(K, voice(K, 0.75, line([[0, 98], [0.2, 118], [0.75, 80]]), () => M_, r, { rough: 0.2, tilt: 1 }), 260, 0.75, 0.35), [[0, 0], [0.12, 1], [0.4, 0.8], [0.75, 0]]);
// Fünf Atemzüge, keiner wie der andere. Die Aufnahmen laufen im echten Tempo, langsamer klängen sie nach Frosch. Zum Schluss gehen alle durch dieselbe Nase: ein Mann, eine Kajüte
function snore() {
  const K = 4, S = 20, r = rng(811), o = new Float32Array(len(S / K)), put = (x, g, t) => lay(K, o, norm(x), g, t);
  const saw = (q, list, opt) => shape(K, cut(K, rec(K, 'saege', q, opt), 'low', 420, 0.7, 5), list), deep = (q, list, opt) => shape(K, cut(K, rec(K, 'kehle', q, opt), 'high', 700, 0.7, 7), list), soft = (q, list) => shape(K, rec(K, 'leise', q), list);
  // 1: sägt ein, wartet, pfeift einen Ton hinunter
  put(saw(1, [[0, 0], [0.3, 0.45], [0.95, 1], [1.25, 0.8], [1.43, 0]]), 0.85, 0); put(deep(0.92, [[0, 0], [0.4, 0.5], [0.9, 1], [1.2, 0]]), 0.3, 0.12);
  put(whistle(K, [[0, 1480], [0.2, 1760], [0.7, 1480], [1.35, 1175]], r), 0.3, 1.95);
  // 2: tief aus der Kehle, die Lippen flattern
  put(deep(0.96, [[0, 0], [0.3, 0.6], [0.85, 1], [1.05, 0.7], [1.15, 0]]), 0.95, 4.1); put(lips(K, 1.35, r), 0.5, 5.65);
  // 3: der große Zug, danach pfeift es hinauf und wieder hinunter
  put(saw(0.96, [[0, 0], [0.4, 0.35], [1.1, 1], [1.35, 0.9], [1.49, 0]]), 1, 7.8); put(deep(0.9, [[0, 0], [0.5, 0.5], [1.05, 1], [1.23, 0]]), 0.55, 8);
  put(whistle(K, [[0, 1175], [0.35, 1760], [0.6, 1760], [1.5, 880]], r), 0.3, 9.8);
  // 4: Er stockt mitten im Zug. Stille. Dann ein Grunzer, er schmatzt dreimal, brummt zufrieden und schläft weiter
  put(saw(1.02, [[0, 0], [0.2, 0.5], [0.52, 1], [0.6, 0]], { sec: 0.6, fade: 0.02 }), 0.85, 12);
  put(shape(K, rec(K, 'grunz', 0.95, { sec: 0.42 }), [[0, 0], [0.03, 1], [0.3, 0.8], [0.42, 0]]), 0.75, 13.9);
  [[14.65, 1, 112], [15.05, 0.85, 104], [15.5, 0.6, 96]].forEach(([t, g, hz], i) => { put(njam(K, hz, r), 0.4 * g, t); put(rec(K, 'mund', [1, 0.95, 1.05][i]), 0.24 * g, t - 0.02); });
  put(mmh(K, r), 0.4, 15.95);
  // 5: ganz ruhig
  put(soft(1, [[0, 0], [0.35, 1], [1, 0.8], [1.36, 0]]), 0.45, 17.1); put(puh(K, 0.95, 1.05), 0.2, 18.6);
  return finish([cut(K, cut(K, o, 'peak', 520, 1.1, 3), 'peak', 1250, 1.4, 2)], K, 95, 4000, 0)[0];
}

/* ------------------------------------------------------- Diesel der MS Hopfen */
// tuck, tuck, tuck: Ein Hubschrauber im Leerlauf, mit gut einem Drittel des Tempos abgespielt, macht genau das, 4,6 weiche Schläge je Sekunde, jeder zweite schwächer, und der Körper liegt dann auf D.
// Nach 28 Schlägen gleicht die Aufnahme sich selbst fast völlig (0,99), dort schließt sich der Kreis. Darunter brummt der Generator als Rumpf, ebenfalls auf D. Mehr Rumpf, Auspuffrauschen oder weniger Höhen machen ihn aus der Ferne zur Pauke
function diesel() {
  const K = 5, q = 0.377, n = len(2.3082 / q / K), S = n * K / SR, x = rec(K, 'tucker', q, { fade: 0 }), m = Math.min(len(0.25 / K), x.length - n), o = new Float32Array(n), hull = new Float32Array(n), band = rec(K, 'diesel', 0.6117, { sec: S / 2 + 0.3, fade: 0 });
  const k = level(x.subarray(n - 4000, n)) / level(x.subarray(0, 4000)); // er kommt in der Aufnahme langsam näher, das gleicht k aus
  for (let i = 0; i < n; i++) o[i] = x[i] * k ** (-i / n);
  for (let i = 0; i < m; i++) o[i] += (x[n + i] / k - o[i]) * (1 - i / m);
  for (const t of [0, S / 2]) lay(K, hull, shape(K, band.slice(), [[0, 0], [0.3, 1], [S / 2, 1], [S / 2 + 0.3, 0]]), 1, t);
  const a = 1 / level(o), b = 0.6 / level(hull); for (let i = 0; i < n; i++) o[i] = o[i] * a + hull[i] * b;
  return finish([o], K, 55, 2600, 0)[0];
}

/* -------------------------------------------------------------- Wellen am Steg */
// Einzelne Schwapper, keiner wie der andere: Die Welle kommt, schlägt unter die Bohlen, gluckst und läuft ab. Dazwischen rinnt es nur ganz leise aus den Ritzen
function lap() {
  const K = 2, S = 12, n = len(S / K), r = rng(831), o = new Float32Array(n), bed = new Float32Array(n), put = (x, g, t) => lay(K, o, x, g, t);
  const gulp = [['blase2', 0.62], ['blase5', 0.7], ['blase3', 0.75], ['blase5', 0.55], ['blase2', 0.8]].map(([name, q]) => cut(K, rec(K, name, q, { fade: 0.06 }), 'hp', 170)), wave = (q, from, sec, a) => shape(K, cut(K, rec(K, 'platsch', q, { from, sec, fade: 0.05 }), 'hp', 220), [[0, 0], [sec * a, 1], [sec * 0.55, 0.6], [sec, 0, 1.6]]);
  [[0.2, 1, 0.3, 1.25, 0.8], [2.15, 0.45, 0.9, 0.9, 0.9], [3.6, 0.8, 0, 1.1, 0.74], [5.7, 0.35, 1.1, 0.8, 0.96], [6.75, 1, 0.45, 1.4, 0.68], [9, 0.55, 0.75, 0.9, 0.85], [10.4, 0.75, 0.15, 1.15, 0.78]].forEach(([t, g, from, sec, q], i) => {
    put(wave(q, from, sec, 0.26), 0.6 * g, t); put(wave(q * 1.2, (from + 0.5) % 1.1, 0.5, 0.24), 0.32 * g, t + sec * 0.75);
    put(gulp[i % 5], 0.3 * g, t + sec * 0.45); if (g > 0.7) put(gulp[(i + 1) % 5], 0.18 * g, t + sec * 0.5 + range(r, 0.3, 0.5));
  });
  for (let k = 0; k < 4; k++) lay(K, bed, shape(K, rec(K, 'rinnen', 0.8, { from: 0.25 * k, sec: 3.4, fade: 0 }), [[0, 0], [0.4, 1], [3, 1], [3.4, 0]]), 1, k * 3);
  const a = 0.016 / level(bed), d = drift(r, 9, 0.3, 1); for (let i = 0; i < n; i++) o[i] += bed[i] * a * d(i / n);
  return finish([o], K, 100, 6000, 0)[0];
}

/* --------------------------------------------------------- Fliegen über den Kisten */
// Zwei Fliegen kreisen: mal näher (lauter, heller), mal weiter. Die zweite setzt sich zweimal und startet wieder
function flies() {
  const K = 2, S = 8, n = len(S / K), r = rng(841), o = new Float32Array(n);
  const fly = (name, rate, many, near, rest) => {
    const x = new Float32Array(n), step = S / many, T = TAPES[name][1] / TAPES[name][0];
    for (let k = 0; k < many; k++) { const q = rate * range(r, 0.96, 1.05), w = range(r, 0.02, 0.05), sec = step + 0.12; lay(K, x, shape(K, rec(K, name, (t) => q * (1 + w * Math.sin(TAU * t / step)), { from: range(r, 0, T - sec * rate * 1.12), sec, fade: 0.06 }), [[0, 0], [0.06, 1], [sec - 0.06, 1], [sec, 0]]), 1, k * step); } // jede Kurve summt etwas anders
    for (let i = 0; i < n; i++) { const u = i / n; x[i] *= near(u) * (rest ? rest(u * S) : 1); }
    return x;
  };
  const a = drift(r, 11, 0.12, 1), b = drift(r, 13, 0.1, 1), gate = (t, a, z) => Math.min(1, Math.max(0, (t < a ? a - t : t - z) / 0.05));
  mix(o, fly('fliege1', 1.12, 8, (u) => a(u) ** 1.5), 0.6); mix(o, fly('fliege2', 1.05, 7, (u) => b(u) ** 1.3, (t) => gate(t, 2.1, 3.3) * gate(t, 6.2, 6.9)), 0.6);
  return finish([o], K, 260, 5200, 0)[0];
}

/* ------------------------------------------------------------- Katze und Robbe */
// 0 fordernd, 1 kurz, 2 gähnt und schnurrt dann
const purr = (K) => norm(cut(K, rec(K, 'saege', 0.95, { from: 0.4, sec: 0.85, fade: 0.1 }), 'lp', 700)); // dasselbe Gaumensegel wie beim Kapitän, nur dumpf
const CATS = [
  (K) => shape(K, rec(K, 'miau', (t) => 0.62 + 0.12 * Math.sin(Math.PI * Math.min(1, t / 0.95))), [[0, 0], [0.05, 0.7], [0.4, 1], [0.95, 0.4]]),
  (K) => shape(K, rec(K, 'miau', (t) => 0.5 + 0.24 * Math.sin(Math.PI * Math.min(1, t / 0.5)) ** 0.8, { from: 0.06, sec: 0.5, fade: 0.1 }), [[0, 0], [0.05, 1], [0.3, 0.9], [0.5, 0.2]]),
  (K) => { const x = buf(1.6 / K); mix(x, shape(K, rec(K, 'miau', (t) => 0.66 - 0.16 * t, { sec: 0.95, fade: 0.2 }), [[0, 0], [0.2, 0.7], [0.45, 1], [0.95, 0]]), 1); return mix(x, shape(K, purr(K), [[0, 0], [0.2, 1], [0.6, 0.9], [0.85, 0]]), 0.45, 0.75 / K); },
];
const cat = (v) => done(2, CATS[v](2), 90, 5200);
// „Öng, öng!“ Ein Hund, eine Quarte bis Sexte tiefer und durch die Nase. Am Ende macht er den Mund zu, dann bleibt nur das „ng“ auf demselben Ton. Zum Schluss prustet die Robbe manchmal
function oeng(K, r, hz, sec = 0.36) {
  const x = buf(sec / K), dog = cut(K, cut(K, rec(K, 'hund', hz / 623, { fade: 0.06 }), 'peak', 480, 2.5, 9), 'lp', 2600), S = sec * 0.55, ng = voice(K, S, line([[0, hz], [S, hz * 0.86]]), () => [[300, 90, 1], [1150, 220, 0.15], [2400, 300, 0.05]], r, { rough: 0.15, tilt: 0.3 });
  mix(x, shape(K, norm(dog), [[0, 0], [0.02, 1], [0.26, 0.6], [0.42, 0]])); return norm(mix(x, shape(K, norm(ng), [[0, 0], [0.08, 1], [S * 0.55, 0.8], [S, 0]]), 0.35, sec * 0.45 / K));
}
const SEALS = [[[0, 440, 1], [0.44, 440, 0.9]], [[0, 440, 0.9], [0.4, 494, 1], [0.8, 370, 0.8, 0.5]], [[0, 370, 1, 0.55], [0.62, 0, 0.5]]];
const seal = (v) => { const K = 2, r = rng(v + 861), L = SEALS[v], x = buf((L.at(-1)[0] + (L.at(-1)[3] ?? 0.4) + 0.05) / K); for (const [t, hz, g, sec] of L) mix(x, hz ? oeng(K, r, hz, sec) : shape(K, rec(K, 'pust', 1.1, { from: 0.02, sec: 0.36 }), [[0, 0], [0.05, 1], [0.36, 0]]), g, t / K); return done(K, x, 130, 4200); };

export const KAI = {
  'amb.snore': { n: 1, gain: 0.119, loop: true, make: snore },
  'amb.diesel': { n: 1, gain: 0.0536, loop: true, make: diesel },
  'amb.lap': { n: 1, gain: 0.0931, loop: true, make: lap },
  'amb.flies': { n: 1, gain: 0.0542, loop: true, make: flies },
  'amb.cat': { n: 3, gain: 0.147, make: cat },
  'amb.seal': { n: 3, gain: 0.109, make: seal },
};
