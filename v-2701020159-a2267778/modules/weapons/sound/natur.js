// Klangbilder draußen: Hafen bei Nacht, Gipfelstation, Tempelschlucht und Wolkenlauf. Dazu, was dort an einem festen Ort klingt (Bach, Fackel, Liftmotor)
// und was vorbeifährt (Gondel, Ballon). Welche Karte was davon spielt, steht in places.js. Zeitraffer und Kreis sind dieselben wie in ambient.js, dort steht, warum.
import { SR, rng, range, len, buf, gen, noise, pitch, env, fade, filter, svf, mix, modal, reverb, norm, peak, trim, drive } from './dsp.js';
import { tape } from './tape.js';
import { TAPES as HAFEN } from './data/ambient.js';
import { TAPES } from './data/natur.js';

export const play = tape({ ...HAFEN, ...TAPES });
const TAU = Math.PI * 2, clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ------------------------------------------------------------ Werkzeuge */
// K-mal so schnell gerechnet, am Ende streckt up das Ganze. Der Kreis stimmt auch dort: Das Ende sieht den Anfang
const taps = new Map();
export function up(x, K) {
  if (K === 1) return x;
  const n = x.length, H = 9, o = new Float32Array(n * K), y = new Float32Array(n + 2 * H);
  if (!taps.has(K)) taps.set(K, Array.from({ length: K }, (_, p) => { const t = Float64Array.from({ length: 2 * H }, (_, i) => { const d = i - H + 1 - p / K, u = Math.PI * d; return (d ? Math.sin(u) / u : 1) * (0.5 + 0.5 * Math.cos(u / H)); }), sum = t.reduce((a, b) => a + b); return t.map((v) => v / sum); }));
  y.set(x.subarray(n - H)); y.set(x, H); y.set(x.subarray(0, H), n + H);
  for (let i = 0; i < n; i++) o[i * K] = x[i];
  taps.get(K).forEach((t, p) => { if (p) for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < 2 * H; k++) v += y[i + k + 1] * t[k]; o[i * K + p] = v; } });
  return o;
}
const pair = (n) => [new Float32Array(n), new Float32Array(n)];
const wrap = (out, x, g, at) => { const n = out.length; for (let i = 0, j = ((Math.round(at) % n) + n) % n; i < x.length; i++) { out[j] += x[i] * g; if (++j === n) j = 0; } };
export const lay = (out, x, g, at, p) => { const a = (clamp(p, -1, 1) + 1) * Math.PI / 4; wrap(out[0], x, g * Math.cos(a), at); wrap(out[1], x, g * Math.sin(a), at); };
// Schicht mit fester mittlerer Lautstärke g dazulegen: So steht im Rezept, wie laut sie ist, egal was die Filter davor übrig gelassen haben
const rms = (x) => { let e = 0; for (let i = 0; i < x.length; i++) e += x[i] * x[i]; return Math.sqrt(e / x.length) || 1; };
const put = (out, x, g) => { const k = g / rms(x); for (let i = 0; i < out.length; i++) out[i] += x[i] * k; return out; };
// Dieselbe Schicht für beide Ohren, rechts um einen halben Kreis versetzt: klingt breit und kostet nur einmal
const wide = (out, x, l, r = l) => { const k = 1 / rms(x), n = x.length, h = Math.round(n * 0.43); for (let i = 0, j = h; i < n; i++) { out[0][i] += x[i] * l * k; out[1][i] += x[j] * r * k; if (++j === n) j = 0; } };
const drift = (r, n, lo, hi) => { const v = Array.from({ length: n }, () => range(r, lo, hi)); return (u) => { u = (u % 1 + 1) % 1 * n; const i = Math.floor(u), x = u - i; return v[i % n] + (v[(i + 1) % n] - v[i % n]) * x * x * (3 - 2 * x); }; };
const swing = (x, f) => { const n = x.length; for (let i = 0, a = f(0); i < n; i += 64) { const b = f((i + 64) / n), d = (b - a) / 64; for (let j = 0, m = Math.min(64, n - i); j < m; j++) x[i + j] *= a + d * j; a = b; } return x; };
// Filter mit Anlauf aus dem eigenen Ende. fn(y, u): u macht aus der Zeit den Ort im Kreis
function round(x, fn) {
  const n = x.length, pre = Math.min(n, 5000), y = new Float32Array(n + pre);
  y.set(x.subarray(n - pre)); y.set(x, pre);
  return fn(y, (t) => (t * SR - pre) / n).subarray(pre);
}
// Rauschen kommt für alle Schichten aus einem Vorrat, jede liest an einer anderen Stelle: Das hört niemand, und es spart die halbe Rechenzeit
let white = null;
const hiss = (n, r, fn) => { white ??= noise(13, rng(9)); const a = Math.floor(r() * (white.length - n)); return round(white.subarray(a, a + n), fn); };
// Endloses Band aus einer kurzen Aufnahme: Stücke mit zufälligem Anfang, immer dense davon übereinander
function weave(x, n, r, sec, dense = 2) {
  const w = Math.min(len(sec), Math.floor(x.length * 0.7)), many = Math.max(3, Math.round(n / w * dense)), step = n / many, win = Float32Array.from({ length: w }, (_, i) => Math.sin(Math.PI * (i + 0.5) / w)), o = new Float32Array(n), old = [];
  for (let k = 0; k < many; k++) {
    let a = 0;
    for (let t = 0; t < 12; t++) { a = Math.floor(r() * (x.length - w)); if (!old.some((b, i) => Math.abs(a - b - step * (old.length - i)) < 300)) break; }
    old.push(a); if (old.length >= dense) old.shift();
    for (let i = 0, j = Math.round(k * step) % n; i < w; j = 0) for (const e = Math.min(w, i + n - j), d = j - i; i < e; i++) o[i + d] += x[a + i] * win[i];
  }
  return o;
}
// Langsame Schwankungen zum Teil ausgleichen (k = 1: ganz), sonst erkennt man sie nach ein paar Runden wieder
function even(out, k) {
  const n = out[0].length, N = 72, e = new Float64Array(N);
  for (const x of out) { let low = 0; for (let i = 0; i < n; i++) { low += (x[i] - low) * 0.11; const v = x[i] - low; e[Math.floor(i / n * N)] += v * v; } }
  const soft = e.map((_, i) => { let s = 0; for (let j = -3; j <= 3; j++) s += e[(i + j + N) % N]; return s / 7; }), mid = soft.reduce((a, b) => a + b) / N;
  const g = soft.map((v) => (mid / v) ** (k / 2)), f = (u) => { u = ((u % 1 + 1) % 1) * N - 0.5; const i = Math.floor(u), q = u - i; return g[(i + N) % N] * (1 - q) + g[(i + 1) % N] * q; };
  for (const x of out) swing(x, f);
  return out;
}
export const finish = (out, K, lo, hi, k = 0.8) => { out = out.map((x) => round(x, (q) => filter(filter(q, 'hp', lo * K), 'lp', hi * K, 0.6))); if (k) even(out, k); return norm(out.map((x) => up(x, K)), 0.95); };
// Summen im Kreis: nur ganze Schwingungen je Runde. sec = echte Länge der Runde, list = [[Hz, Lautstärke], ...]
function hum(n, sec, list) {
  const o = new Float32Array(n);
  for (const [hz, g] of list) { const w = TAU * Math.round(hz * sec) / n, c = 2 * Math.cos(w); let a = Math.sin(hz - w), b = Math.sin(hz - 2 * w); for (let i = 0; i < n; i++) { const y = c * a - b; o[i] += y * g; b = a; a = y; } }
  return o;
}
// Aufnahme in echten Sekunden und echtem Tempo, gerechnet im Zeitraffer K
const rec = (K, name, rate, { from = 0, sec = 9, fade: f = 0.04 } = {}) => play(name, { rate: typeof rate === 'function' ? (t) => rate(t * K) * K : rate * K, from, sec: sec / K, fade: f / K });
const at = (K, sec, list) => { const o = buf(sec / K); for (const [t, g, x] of list) mix(o, x, g, t / K); return o; };
const shape = (K, x, list) => env(x, list.map(([t, ...a]) => [t / K, ...a]));
// Alle Varianten eines Ereignisses gleich laut: die lautesten 125 ms, nach Gehör gewichtet, auf loud. Die Spitze bleibt unter 1
function level(x, K, loud) {
  const y = filter(filter(x.slice(), 'hp', 90 * K), 'high', 1500 * K, 0.7, 4), w = len(0.125 / K);
  let e = 0, top = 0; for (let i = 0; i < y.length; i++) { e += y[i] * y[i]; if (i >= w) e -= y[i - w] * y[i - w]; if (e > top) top = e; }
  const k = Math.min(loud / Math.sqrt(top / w), 0.93 / peak(x)); for (let i = 0; i < x.length; i++) x[i] *= k;
  return x;
}
// Weit weg: Die Luft schluckt Höhen, Fels oder Kaimauer werfen ein paar Echos zurück, dann verschwimmt alles
function away(x, K, { lp = 3000, sec = 1.6, hall = 0.35, t60 = 2, size = 1.6, echo = [], seed = 3, loud = 0.17 } = {}) {
  const out = buf(x.length / SR + sec / K), dull = filter(x.slice(), 'lp', lp * 0.6 * K);
  mix(out, filter(x, 'lp', lp * K, 0.6));
  for (const [t, g] of echo) mix(out, dull, g, t / K);
  return trim(up(level(mix(out, reverb(dull, { t60: t60 / K, sec: out.length / SR, size: size / K, damp: 0.4, pre: 0.04 / K, seed })[0], hall), K, loud), K), 0.0015);
}
// Glocke: Teiltöne [Vielfaches, Abklingen in s, Lautstärke]. Jeder kommt doppelt und eine Spur verstimmt, das Schweben macht sie echt. hard = wie fest der Klöppel trifft
export const bell = (K, hz, sec, r, parts, hard = 1) => fade(modal(sec / K, parts.flatMap(([q, tau, g]) => { const f = hz * q * K, d = range(r, 0.15, 0.5) * K, v = g * q ** ((hard - 1) * 0.8) * range(r, 0.8, 1.1); return [[f - d, tau / K, v], [f + d, tau / K * 0.9, v * 0.3]]; }), { r, strike: 0.0015 / K }), 0, 0.3 / K);
export const DUR = [[0.5, 3, 0.4], [1, 1.8, 0.6], [1.26, 1.6, 0.6], [1.5, 0.8, 0.25], [2, 1.5, 1], [2.52, 0.8, 0.45], [2.67, 0.6, 0.3], [3.01, 0.7, 0.6], [4.17, 0.5, 0.65], [5.43, 0.32, 0.5], [6.79, 0.2, 0.4], [8.21, 0.12, 0.3]]; // Dur-Glocke auf D: Die tragenden Teiltöne liegen auf D, Fis und A, nach oben spreizt sie sich wie jede Glocke
// Böen: jede steigt schnell und fällt langsam. list = [[Sekunde, Stärke, Breite], ...], S = Länge der Runde
const gusts = (S, base, list) => (u) => { u = (u % 1 + 1) % 1 * S; let g = base; for (const [t, a, w] of list) { let d = u - t; d -= Math.round(d / S) * S; d /= d < 0 ? w * 0.6 : w; g += a * Math.exp(-d * d); } return Math.min(1, g); };

/* ---------------------------------------------------- Hafen bei Nacht */
// Dieselbe Mauer und dasselbe Wasser wie amb.harbour, nur schläft die Stadt: weniger Dünung, mehr Glucksen, dazu Grillen, ein Generator und die Laternen
function dock() {
  const K = 4, S = 22, n = len(S / K), r = rng(201), sec = (s) => s / K * SR, out = pair(n), sea = pair(n);
  wide(out, swing(round(weave(play('ferne', { rate: 0.62 * K }), n, r, 4 / K), (q) => filter(filter(q, 'lp', 380 * K), 'hp', 110 * K)), drift(r, 5, 0.6, 1)), 0.022);
  const takes = ['welle1', 'welle3', 'welle4'], many = 9;
  for (let q = 0; q < 3; q++) {
    const x = fade(filter(filter(play(takes[q], { rate: [0.5, 0.45, 0.54][q] * K, sec: 5.4 / K, fade: 0.9 / K }), 'high', 700 * K, 0.6, -9), 'hp', 170 * K), 0.5 / K, 0), e = rms(x);
    for (let k = q; k < many; k += 3) lay(sea, x, range(r, 0.75, 1) * 0.04 / e, sec((k + range(r, -0.3, 0.3)) * S / many), (k % 2 ? 1 : -1) * range(r, 0.25, 0.65));
  }
  const slap = filter(play('platsch', { rate: 0.5 * K }), 'high', 1500 * K, 0.6, -5);
  for (let k = 0; k < 24; k++) { const w = len(range(r, 0.35, 0.8) / K), a = Math.floor(r() * (slap.length - w)); lay(sea, env(slap.slice(a, a + w), [[0, 0], [range(r, 0.06, 0.14) / K, 1], [w / SR, 0, 2]]), range(r, 0.15, 0.3), sec((k + r()) * S / 24), range(r, -1, 1)); }
  wide(sea, swing(round(weave(play('rinnen', { rate: 0.58 * K }), n, r, 2 / K), (q) => filter(q, 'high', 1500 * K, 0.6, -6)), drift(r, 8, 0.4, 1)), 0.03);
  const gluck = [0.52, 0.66, 0.82].map((q) => play('gluck', { rate: q * K }));
  for (let k = 0; k < 22; k++) { const x = gluck[k % 3], w = len(range(r, 0.3, 0.8) / K), a = Math.floor(r() * (x.length - w)); lay(sea, fade(x.slice(a, a + w), 0.05 / K, 0.2 / K), range(r, 0.14, 0.34), sec((k + r()) * S / 22), range(r, -0.95, 0.95)); }
  // Generator hinter den Lagerhallen und das Summen der Laternen, beides auf A
  wide(out, swing(round(weave(play('diesel', { rate: 0.458 * K }), n, r, 3 / K), (q) => filter(q, 'lp', 320 * K)), drift(r, 5, 0.35, 1)), 0.014, 0.02);
  wide(out, hum(n, S, [[110, 1], [220, 0.8], [330, 0.4], [440, 0.45], [660, 0.2], [880, 0.15], [1320, 0.06]]), 0.006, 0.004);
  // Grillen auf E und A: viele weit weg, zwei etwas näher, die zwischendurch Pause machen. Die Kaimauer gegenüber antwortet leise
  const g1 = play('grille1', { rate: 1.013 * K }), g2 = play('grille2', { rate: 0.99 * K });
  wide(out, swing(weave(g1, n, r, 0.9 / K, 2), drift(r, 5, 0.4, 1)), 0.009); wide(out, swing(weave(g2, n, r, 1.2 / K, 2), drift(r, 5, 0.3, 1)), 0.006);
  const chirp = (x, g, t, p) => { lay(out, x, g, sec(t), p); lay(out, x, g * 0.3, sec(t + 0.19), -p * 0.6); lay(out, x, g * 0.18, sec(t + 0.41), p * 0.2); }, trill = [0.02, 0.76, 1.46, 2.2].map((a) => { const i = len(a / 1.013 / K); return fade(g1.slice(i, i + len(0.5 / K)), 0.01 / K, 0.05 / K); }), soft = fade(g2, 0.5 / K, 0.8 / K);
  for (const [t0, m, p, g] of [[1.2, 9, -0.75, 0.13], [12.4, 7, -0.7, 0.11]]) for (let k = 0; k < m; k++) chirp(trill[k % 4], g * Math.sin(Math.PI * (k + 0.8) / (m + 0.6)), t0 + k * 0.735 + range(r, -0.015, 0.015), p);
  for (const [t0, p, g] of [[7.6, 0.8, 0.075], [9.9, 0.8, 0.09], [18.3, 0.7, 0.07]]) chirp(soft, g, t0, p);
  sea.forEach((s, c) => { for (let i = 0; i < n; i++) out[c][i] += s[i]; });
  return finish(out, K, 70, 5000, 0.8);
}

// Glockenboje: Die Dünung legt sie schief, dann fallen die Klöppel gegen die Glocke, mal zwei schnell hintereinander, mal lange keiner
const BUOY = [[[0, 1, 0], [1.05, 0.45, 1], [2.9, 0.75, 0], [3.35, 0.3, 1], [5.5, 0.4, 0]], [[0, 0.6, 1], [0.42, 0.9, 0], [2.6, 0.5, 1], [4.4, 0.65, 0]], [[0, 0.5, 0], [1.7, 1, 1], [2.05, 0.35, 0], [4.1, 0.45, 1], [6, 0.25, 0]]];
function buoy(v) {
  const K = 4, r = rng(v + 210), hits = [bell(K, 293.7, 4, r, DUR, 0.9), bell(K, 293.7, 4, r, DUR, 1.3)];
  return away(at(K, BUOY[v].at(-1)[0] + 4, BUOY[v].map(([t, g, h]) => [t, g, hits[h]])), K, { lp: 2800, sec: 2, hall: 0.22, t60: 2.4, echo: [[0.31, 0.13], [0.74, 0.08]], seed: v + 12 });
}
// Waldkauz: ein langer Ruf, Stille, dann der zitternde. Dazu eine kurze Antwort und ein zweiter Kauz, tiefer
const OWLS = [
  (K) => at(K, 4.8, [[0, 0.9, rec(K, 'kauz1', 1.045)], [2.5, 1, rec(K, 'kauz2', 1.045)]]),
  (K) => at(K, 5.2, [[0, 1, rec(K, 'kauz3', 1.03, { fade: 0.4 })], [2.6, 0.55, rec(K, 'kauz3', 1.03, { sec: 0.9, fade: 0.4 })]]),
  (K) => at(K, 2.4, [[0, 1, rec(K, 'kauz2', 1.045)]]),
];
const owl = (v) => away(fade(OWLS[v](4), 0.02, 0), 4, { lp: 2200, sec: 1.8, hall: 0.4, t60: 2.2, echo: [[0.24, 0.22], [0.52, 0.14]], seed: v + 15 });
// Kette an der Kaimauer: schwingt aus, ein paar Glieder klirren
const links = (K, rate, sec, g) => filter(rec(K, 'kette', rate, { sec, fade: 0.1 }), 'lp', 5200 * K).map((x) => x * g);
const CHAINS = [
  (K) => at(K, 2.4, [[0, 1, links(K, 0.5, 0.7, 0.8)], [0.95, 1, links(K, 0.56, 0.4, 0.45)], [1.6, 1, links(K, 0.47, 0.3, 0.25)]]),
  (K) => at(K, 2.6, [[0, 1, links(K, 0.44, 0.35, 0.4)], [0.5, 1, links(K, 0.52, 0.8, 0.8)], [1.7, 1, links(K, 0.49, 0.3, 0.3)]]),
  (K) => at(K, 1.6, [[0, 1, links(K, 0.58, 0.5, 0.7)], [0.62, 1, links(K, 0.46, 0.4, 0.35)]]),
];
const links2 = (v) => away(CHAINS[v](2), 2, { lp: 4200, sec: 1.2, hall: 0.25, t60: 1.3, echo: [[0.12, 0.2], [0.27, 0.12]], seed: v + 18, loud: 0.12 });
// Ein Fisch springt: kleiner Platsch, dann Ringe, die an die Mauer schwappen
const fish = (v) => away(at(2, 2.2, [[0, 0.7, rec(2, 'tropf', [0.8, 0.95][v])], [0.05, 0.9, shape(2, rec(2, 'platsch', [0.9, 0.75][v], { from: [0.45, 0.2][v], sec: 0.7, fade: 0.5 }), [[0, 0.2], [0.05, 1], [0.7, 0, 2]])], [0.75, 0.35, rec(2, 'gluck', 0.7, { from: [0.2, 1.1][v], sec: 0.7, fade: 0.3 })]]), 2, { lp: 3000, sec: 1.2, hall: 0.3, t60: 1.2, echo: [[0.15, 0.2]], seed: v + 21, loud: 0.12 });
// Kutter tuckert weit draußen vorbei, der Wind trägt ihn mal mehr, mal weniger her
function cutter() {
  const K = 8, S = 11, r = rng(230), x = buf(S / K), puff = filter(rec(K, 'diesel', 0.5, { from: 0.4, sec: 0.16, fade: 0.1 }), 'lp', 420 * K);
  for (let t = 0; t < S - 0.3; t += 0.232 * range(r, 0.97, 1.03)) mix(x, puff, range(r, 0.7, 1), t / K);
  return away(shape(K, x, [[0, 0], [4, 0.9], [5, 0.7], [6.5, 1], [S, 0]]), K, { lp: 520, sec: 1.5, hall: 0.5, t60: 2.4, echo: [[0.6, 0.3]], seed: 23 });
}

/* ------------------------------------------------------- Gipfelstation */
// Dünner, kalter Wind in Böen. Er kommt von links, ist rechts eine halbe Sekunde später und pfeift an drei Kanten
function peakwind() {
  const K = 4, S = 24, n = len(S / K), r = rng(301), sec = (s) => s / K * SR, out = pair(n), wet = new Float32Array(n);
  const blows = [[2.2, 0.75, 1.7], [6.3, 0.4, 1.3], [9.6, 0.95, 2.1], [14.4, 0.5, 1.4], [17.3, 0.85, 1.8], [21.2, 0.45, 1.4]], gust = gusts(S, 0.12, blows);
  out.forEach((o, c) => {
    const g = (u) => gust(u - c * 0.02);
    put(o, swing(hiss(n, r, (q, u) => svf(filter(q, 'hp', 150 * K), 'lp', (t) => (260 + 260 * g(u(t))) * K, 0.8)), (u) => 0.55 + 0.45 * g(u)), 0.045);
    put(o, swing(hiss(n, r, (q, u) => svf(q, 'bp', (t) => (360 + 700 * g(u(t))) * K, 2.4)), (u) => 0.25 + 0.75 * g(u)), 0.055);
    put(o, swing(hiss(n, r, (q, u) => svf(filter(q, 'lp', 4600 * K), 'bp', (t) => (1100 + 1500 * g(u(t))) * K, 1.3)), (u) => 0.08 + g(u) ** 1.8), 0.012); // Schneekristalle, die über den Harsch treiben
  });
  // Je schneller der Wind, desto höher und lauter die Kante. Enges Rauschen statt eines Tons, sonst klänge es nach Flöte
  for (const [hz, p, late, q, g0] of [[620, -0.75, 0, 22, 0.026], [890, 0.7, 0.02, 28, 0.022], [1230, 0.1, 0.05, 32, 0.011]]) {
    const wob = drift(r, 61, -0.05, 0.05), g = (u) => gust(u - late), x = swing(hiss(n, r, (y, u) => svf(y, 'bp', (t) => { const w = u(t); return hz * (0.72 + 0.42 * g(w) + wob(w)) * K; }, q)), (u) => 0.03 + Math.max(0, g(u) - 0.3) ** 1.7), k = g0 / rms(x);
    lay(out, x, k, 0, p); wrap(wet, x, k, 0);
  }
  // Dazu eine echte Kante, in den Böen, jedes Mal in einer anderen Lage
  blows.forEach(([t, a], i) => { const q = [1.55, 1.9, 1.35, 2.1, 1.7, 1.45][i], x = fade(play('kante', { rate: (s) => q * (1 + 0.08 * Math.sin(s * K * 1.3 + i)) * K, fade: 0.8 / K }), 0.5 / K, 0), p = [0.6, -0.5, -0.8, 0.3, 0.8, -0.2][i], g = a * 0.017 / rms(x); lay(out, x, g, sec(t - 1.9 / q), p); wrap(wet, x, g, sec(t - 1.9 / q)); });
  // Die Wände gegenüber geben das Pfeifen zurück, hin und her und immer leiser
  const back = round(wet, (q) => filter(q, 'lp', 2200 * K)); for (const [t, g, p] of [[0.37, 0.4, 0.8], [0.61, 0.32, -0.85], [1.04, 0.22, 0.5], [1.42, 0.15, -0.45]]) lay(out, back, g, sec(t), p);
  return finish(out, K, 130, 5000, 0.8);
}
// Dohlen: kurzes, fallendes Kjack, meist mehrere, die Felswand antwortet
const kjack = (K, rate, sec = 0.17) => shape(K, rec(K, 'kraehe', (t) => rate * (1.12 - 1.1 * t), { from: 0.02, sec, fade: 0.05 }), [[0, 0.3], [0.02, 1], [sec, 0.2]]);
const DAWS = [
  (K) => at(K, 2.6, [[0, 0.9, kjack(K, 1.35)], [0.34, 1, kjack(K, 1.42)], [1.05, 0.5, kjack(K, 1.2)], [1.5, 0.6, kjack(K, 1.48, 0.14)], [1.74, 0.45, kjack(K, 1.44, 0.14)]]),
  (K) => at(K, 2, [[0, 1, kjack(K, 1.28, 0.2)], [0.9, 0.4, kjack(K, 1.5, 0.14)]]),
  (K) => at(K, 3.2, [[0, 0.4, kjack(K, 1.5, 0.14)], [0.2, 0.55, kjack(K, 1.46, 0.14)], [0.75, 1, kjack(K, 1.33)], [1.6, 0.8, kjack(K, 1.3, 0.2)], [2.3, 0.35, kjack(K, 1.45, 0.14)]]),
];
const daw = (v) => away(DAWS[v](2), 2, { lp: 3800, sec: 2, hall: 0.18, t60: 2, echo: [[0.38, 0.22], [0.71, 0.13], [1.2, 0.06]], seed: v + 31 });
// Weit unten im Tal: 0 Kirche läutet mit zwei Glocken (H und D), 1 die Uhr schlägt drei, 2 Kuhglocken
function valley(v) {
  const K = 4, r = rng(v + 330);
  if (v === 2) { // jede Kuh hat ihre Glocke, und der Klöppel schlägt meist auf beiden Seiten an
    const herd = [587.3, 659.3, 740, 880, 987.8].map((hz) => mix(shape(K, filter(filter(rec(K, 'klang', hz / 487, { sec: 0.6 }), 'hp', 520 * K), 'hp', 400 * K), [[0, 1], [0.15, 0.45], [0.6, 0]]), bell(K, hz, 0.6, r, [[1, 0.2, 1], [1.48, 0.14, 0.5], [2.31, 0.08, 0.4]]), 0.12)), l = [];
    for (let t = 0; t < 6.5; t += range(r, 0.1, 0.8)) { const k = Math.floor(r() * 5), g = range(r, 0.2, 1) ** 1.4 * (1 - Math.abs(t - 3) / 5); l.push([t, g, herd[k]], [t + range(r, 0.09, 0.2), g * range(r, 0.3, 0.8), herd[k]]); }
    return away(at(K, 7.6, l), K, { lp: 3200, sec: 1.6, hall: 0.3, t60: 2, echo: [[0.5, 0.14]], seed: 33 });
  }
  const high = bell(K, 587.3, 3, r, DUR.map(([q, tau, g]) => [q, tau * 0.7, g])), low = bell(K, 493.9, 3.4, r, DUR.map(([q, tau, g]) => [q === 1.26 ? 1.189 : q === 2.52 ? 2.38 : q, tau * 0.8, g])), l = []; // die H-Glocke ist eine gewöhnliche mit kleiner Terz, das ist wieder D
  if (v) for (let k = 0; k < 3; k++) l.push([k * 1.7, [1, 0.94, 0.97][k], low]);
  else { for (let t = 0; t < 8.6; t += 1.18) l.push([t + range(r, -0.02, 0.02), 0.8 * Math.min(1, 0.35 + t / 3) * Math.min(1, (9.4 - t) / 3), high]); for (let t = 0.5; t < 8.6; t += 1.37) l.push([t + range(r, -0.02, 0.02), Math.min(1, 0.35 + t / 3) * Math.min(1, (9.4 - t) / 3), low]); }
  const x = at(K, v ? 7 : 11.5, l), w = drift(r, 7, 0.45, 1);
  return away(swing(x, w), K, { lp: 2200, sec: 2.5, hall: 0.45, t60: 3.2, size: 2.4, echo: [[0.9, 0.15]], seed: v + 34 });
}
// Schneebrett am Gegenhang: kein Knall. Der Hang gibt nach und zischt, darunter grollt es, dann läuft er aus
function slab(v) {
  const K = 6, S = [8, 6.6][v], r = rng(v + 340), x = buf(S / K), run = (t) => Math.sin(Math.PI * Math.min(1, t * K / S) ** 0.8) ** 2;
  const deep = svf(noise(S / K, r), 'bp', (t) => (150 + 130 * run(t)) * K, 0.8), snow = svf(noise(S / K, r), 'bp', (t) => (800 + 1200 * run(t)) * K, 0.6), roll = filter(rec(K, 'donner', [0.55, 0.65][v], { fade: 1.5 }), 'lp', 500 * K);
  mix(x, swing(deep, drift(r, 13, 0.65, 1)), 0.05 / rms(deep)); mix(x, swing(snow, drift(r, 17, 0.6, 1)), 0.1 / rms(snow)); mix(x, roll, 0.03 / rms(roll), 0.8 / K);
  return away(shape(K, x, [[0, 0], [1.6, 0.3], [3.2, 1], [4.4, 0.8], [S, 0, 2]]), K, { lp: 2300, sec: 3, hall: 0.6, t60: 3.6, size: 2.4, echo: [[1.1, 0.25], [1.9, 0.14]], seed: v + 35 });
}
// Das Seil summt, dann läuft eine Klemme über die Rollen einer Stütze: klack-klack-klack, dumpf und gleichmäßig
function cable(v) {
  const K = 3, r = rng(v + 350), S = 4.6, n = len(S / K), up2 = (t) => [1, 1.05, 0.97][v] * (1 + 0.03 * Math.sin(t * K * 1.7 + v)), wire = new Float32Array(n), raw = noise(S / K, r);
  for (const [hz, g] of [[146.8, 1], [293.7, 0.8], [440, 0.5], [881, 0.25], [1322, 0.12]]) mix(wire, svf(raw.slice(), 'bp', (t) => hz * up2(t) * K, 45), g);
  shape(K, norm(wire), [[0, 0], [1, 0.8], [1.7, 1], [2.6, 0.7], [S, 0, 2]]);
  const clack = filter(modal(0.25 / K, [[310, 0.03, 1], [523, 0.04, 0.8], [894, 0.025, 0.5], [1530, 0.012, 0.35], [2280, 0.008, 0.2]].map(([f, t, g]) => [f * K, t / K, g]), { r, strike: 0.002 / K }), 'lp', 2400 * K), many = [6, 5, 7][v], gap = [0.17, 0.2, 0.15][v];
  for (let k = 0; k < many; k++) mix(wire, clack, range(r, 0.3, 0.5) * [0.8, 1][k % 2], (1.1 + k * gap) / K);
  return away(wire, K, { lp: 2600, sec: 1.6, hall: 0.35, t60: 2.2, echo: [[0.42, 0.2]], seed: v + 36 });
}
// Pistenraupe zieht unten ihre Bahn: Diesel, der am Hang mehr arbeiten muss, dahinter rasseln die Ketten
function groomer(v) {
  const K = 5, S = 9, r = rng(v + 360), x = buf(S / K), q = [0.55, 0.62][v], clank = svf(noise(S / K, r), 'bp', 900 * K, 1.6);
  for (const [t, a, b] of [[0, 1.08, 0.94], [2.9, 1.16, 1.02], [5.8, 1.1, 0.9]]) mix(x, fade(rec(K, 'diesel', (s) => q * (a + (b - a) * s / 3.4), { sec: 3.4 }), 0.5 / K, 0.5 / K), 1, t / K);
  let p = 0; for (let i = 0; i < clank.length; i++) { p += (9 + 1.5 * Math.sin(i * K / SR * 0.8)) * K / SR; clank[i] *= Math.max(0, Math.sin(TAU * p)) ** 4 * (0.6 + 0.4 * Math.sin(p * 1.3)); }
  mix(x, clank, 0.14 / rms(clank) * rms(x));
  return away(shape(K, filter(x, 'hp', 60 * K), [[0, 0], [3, 0.8], [4.4, 0.65], [5.6, 1], [S, 0]]), K, { lp: 1100, sec: 1.5, hall: 0.45, t60: 2.6, echo: [[0.8, 0.2]], seed: v + 37 });
}

/* ------------------------------------------------------ Tempelschlucht */
// Zikade: ein Schnarren aus engen Klicks, das anschwillt und wieder abreißt. rate = Klicks je Sekunde, beat = wie oft das Schnarren je Sekunde absetzt
function cicada(K, sec, r, hz, rate, beat) {
  const x = svf(noise(sec / K, r), 'bp', hz * K, 3.5), d = Math.exp(-K / (0.0022 * SR));
  let p = 0, e = 0;
  for (let i = 0; i < x.length; i++) { const t = i * K / SR; p += rate * K / SR; if (p >= 1) { p -= 1; e = 0.7 + 0.3 * r(); } x[i] *= (0.18 + e) * (0.45 + 0.55 * Math.max(0, Math.sin(TAU * beat * t)) ** 0.6); e *= d; }
  return shape(K, x, [[0, 0], [sec * 0.35, 0.8], [sec * 0.7, 1], [sec, 0, 2]]);
}
// Warmer Wind zieht durch die Schlucht, Zikaden flimmern in der Hitze, hinter den Felsen läuft Wasser
function gorge() {
  const K = 3, S = 20, n = len(S / K), r = rng(401), sec = (s) => s / K * SR, out = pair(n);
  const gust = gusts(S, 0.25, [[3.1, 0.6, 2.6], [8.7, 0.4, 2.2], [13.6, 0.65, 2.8], [18.1, 0.35, 1.8]]);
  out.forEach((o, c) => {
    const g = (u) => gust(u - c * 0.03);
    put(o, swing(hiss(n, r, (q, u) => svf(filter(q, 'hp', 110 * K), 'lp', (t) => (240 + 260 * g(u(t))) * K, 0.75)), (u) => 0.55 + 0.45 * g(u)), 0.026);
    put(o, swing(hiss(n, r, (q, u) => svf(q, 'bp', (t) => ([290, 360][c] + 190 * g(u(t))) * K, 4)), (u) => 0.3 + 0.7 * g(u)), 0.022); // die Schlucht selbst klingt mit, hohl wie eine Flasche
  });
  wide(out, swing(round(weave(play('laub', { rate: 0.4 * K }), n, r, 1.3 / K, 3), (q) => filter(filter(q, 'lp', 2400 * K), 'hp', 500 * K)), gust), 0.01);
  // Wasser hinter den Felsen: dumpf, und jedes Glucksen kommt von der Wand gegenüber noch einmal
  wide(out, round(weave(play('rinnen', { rate: 0.85 * K }), n, r, 1.6 / K, 2), (q) => filter(filter(q, 'lp', 1500 * K), 'hp', 300 * K)), 0.012, 0.016);
  const gluck = filter(play('gluck', { rate: 0.95 * K }), 'lp', 1800 * K); for (let k = 0; k < 14; k++) { const w = len(range(r, 0.2, 0.5) / K), a = Math.floor(r() * (gluck.length - w)), y = fade(gluck.slice(a, a + w), 0.03 / K, 0.1 / K), g = range(r, 0.03, 0.08), t = (k + r()) * S / 14; for (const [d, q, p] of [[0, 1, 0.5], [0.13, 0.5, -0.6], [0.31, 0.3, 0.8], [0.52, 0.18, -0.2]]) lay(out, y, g * q, sec(t + d), p); }
  const song = [cicada(K, 4.2, r, 4700, 118, 5.2), cicada(K, 5, r, 5400, 142, 6.1), cicada(K, 3.6, r, 4250, 96, 4.4)].map((x) => { const k = 1 / rms(x); return x.map((v) => v * k); });
  for (let k = 0; k < 14; k++) { const x = song[k % 3], g = range(r, 0.45, 1) * 0.028, t = (k + r() * 0.8) * S / 14, p = range(r, -1, 1); lay(out, x, g, sec(t), p); lay(out, x, g * 0.35, sec(t + 0.24), -p * 0.7); }
  return finish(out, K, 90, 6800, 0.7);
}
// Raubvogel: heiserer Schrei, der schnell ansteigt und lange abfällt. Die Schlucht wirft ihn dreimal zurück. Die Stimme schnarrt, ohne das wäre es eine Trillerpfeife
function hawk(v) {
  const K = 2, r = rng(v + 410), cry = (S, hz) => {
    const x = buf(S / K), air = noise(S / K, r), buzz = range(r, 58, 70); let p = r(), j = 0, a = 0, b = 0;
    for (let i = 0; i < x.length; i++) {
      const u = i / x.length, f = hz * (u < 0.12 ? 0.62 + 3.2 * u : u < 0.45 ? 1.004 - 0.16 * (u - 0.12) : 0.951 - 0.72 * (u - 0.45) ** 1.2);
      j += ((r() * 2 - 1) - j) * 0.02; b += buzz * (1 + 6 * j) * K / SR; p += f * (1 + 0.1 * j + 0.018 * Math.sin(TAU * b)) * K / SR; a += 0.2 * (air[i] - a);
      const t = TAU * p; x[i] = Math.tanh(1.5 * (Math.sin(t) + 0.55 * Math.sin(2 * t + 1) + 0.3 * Math.sin(3 * t) + 0.35 * Math.sin(t / 2)) * (0.64 + 0.36 * Math.sin(TAU * b + 1)) + 0.45 * a);
    }
    return shape(K, filter(x, 'hp', 900 * K), [[0, 0], [0.04, 0.8], [S * 0.2, 1], [S * 0.6, 0.6], [S, 0]]);
  };
  return away(v ? at(K, 2.3, [[0, 0.8, cry(0.4, 2450)], [0.62, 1, cry(0.62, 2600)], [1.5, 0.55, cry(0.5, 2400)]]) : at(K, 2.6, [[0, 1, cry(1.15, 2750)], [1.7, 0.4, cry(0.8, 2600)]]), K, { lp: 4400, sec: 3, hall: 0.22, t60: 2.6, size: 2, echo: [[0.62, 0.26], [1.15, 0.17], [1.9, 0.08]], seed: v + 41 });
}
// Steinchen lösen sich, springen die Wand hinunter und kommen zur Ruhe. Stein auf Stein: sehr kurz, viele Höhen, kein Klingen
function pebbles(v) {
  const K = 2, S = [2.6, 2, 3][v], r = rng(v + 420), x = buf(S / K), grain = Array.from({ length: 7 }, () => { const f = range(r, 1300, 3600); return fade(mix(modal(0.03 / K, [[f, 0.0035, 1], [f * 1.63, 0.0025, 0.7], [f * 2.41, 0.0015, 0.5]].map(([h, t, g]) => [h * K, t / K, g]), { r, strike: 0.0003 / K }), svf(noise(0.03 / K, r), 'bp', f * K, 1), 0.25), 0, 0.005 / K); });
  for (let k = 0; k < [9, 6, 12][v]; k++) { // jeder Stein springt ein paar Mal, immer kürzer und leiser
    let t = range(r, 0, S * 0.5) * (k ? 1 : 0), gap = range(r, 0.09, 0.24), g = range(r, 0.3, 1); const s = grain[k % 7];
    while (g > 0.06 && t < S - 0.05) { mix(x, s, g * range(r, 0.7, 1), t / K); t += gap; gap *= range(r, 0.62, 0.86); g *= range(r, 0.55, 0.8); if (gap < 0.012) break; }
  }
  const dust = shape(K, svf(noise(S / K, r), 'bp', 1900 * K, 0.7), [[0, 0], [0.4, 1], [S, 0, 2]]); mix(x, dust, 0.03);
  return away(x, K, { lp: 4200, sec: 1.6, hall: 0.22, t60: 1.8, echo: [[0.17, 0.25], [0.33, 0.14]], seed: v + 42, loud: 0.09 });
}
// Papagei in der Oase: zwei krächzen, der dritte hat sich einen Pfiff gemerkt (D, A, Fis)
function parrot(v) {
  const K = 2, r = rng(v + 430), caw = (rate, sec, hz) => { const x = rec(K, 'kraehe', (t) => rate * (0.92 + 0.35 * Math.sin(Math.PI * Math.min(1, t / sec))), { sec, fade: 0.06 }); let p = 0; for (let i = 0; i < x.length; i++) { p += hz * range(r, 0.8, 1.2) * K / SR; x[i] *= 0.35 + 0.65 * Math.abs(Math.sin(Math.PI * p)); } return norm(drive(x, 2)); };
  const pipe = (f0, f1, sec) => { let p = 0; return shape(K, gen(sec / K, (t) => { const u = Math.min(1, t * K / sec); p += (f0 + (f1 - f0) * u * u * (3 - 2 * u)) * K / SR; return Math.sin(TAU * p) + 0.06 * Math.sin(2 * TAU * p); }), [[0, 0], [0.03, 1], [sec * 0.8, 0.8], [sec, 0]]); };
  const x = [() => at(K, 1.5, [[0, 1, caw(1.25, 0.34, 78)], [0.5, 0.8, caw(1.4, 0.22, 92)], [0.86, 0.6, caw(1.32, 0.26, 85)]]), () => at(K, 1.3, [[0, 0.7, caw(1.5, 0.12, 95)], [0.17, 0.75, caw(1.55, 0.12, 95)], [0.36, 1, caw(1.18, 0.45, 70)]]), () => at(K, 1.9, [[0, 0.8, caw(1.35, 0.2, 88)], [0.5, 0.35, pipe(1175, 1760, 0.26)], [0.86, 0.38, pipe(1760, 1480, 0.5)]])][v]();
  return away(x, K, { lp: 4400, sec: 1.4, hall: 0.22, t60: 1.6, echo: [[0.21, 0.2], [0.46, 0.1]], seed: v + 43 });
}
// Tief im Tempel verschiebt sich ein Stein: haftet, rutscht, haftet, dann sitzt er
function grind(v) {
  const K = 6, S = [4.2, 5][v], r = rng(v + 440), n = len(S / K), bed = weave(rec(K, 'eis1', 0.42), n, r, 0.5 / K, 3), grit = weave(rec(K, 'eis2', 0.36), n, r, 0.6 / K, 3), x = new Float32Array(n);
  let next = 0, g = 0, a = 1; const d = Math.exp(-K / (0.045 * SR));
  for (let i = 0; i < n; i++) { if (i >= next) { next = i + range(r, 0.5, 1.6) / (9 + 9 * Math.sin(Math.PI * i / n)) / K * SR; a = range(r, 0.5, 1); g = a; } x[i] = (bed[i] / 1.5 + grit[i] * 0.8) * (0.25 + 0.75 * g); g *= d; }
  shape(K, filter(filter(filter(x, 'hp', 75 * K), 'hp', 60 * K), 'peak', 330 * K, 0.8, 9), [[0, 0], [0.8, 0.7], [S * 0.6, 1], [S * 0.86, 0.5], [S, 0]]);
  const thud = gen(0.7 / K, (t) => Math.sin(TAU * (58 * t * K + 1.6 * (1 - Math.exp(-t * K / 0.05)))) * Math.exp(-t * K / 0.16) * Math.min(1, t * K / 0.012));
  return away(mix(mix(buf((S + 1) / K), norm(x)), thud, 0.4, (S * 0.9) / K), K, { lp: 1100, sec: 3, hall: 0.8, t60: 3.8, size: 2.2, echo: [[0.35, 0.3]], seed: v + 44 });
}
// Bohlen der Hängebrücke: Holz haftet und rutscht, die Seile ziehen nach
function jerk(K, x, r, rate) {
  let next = 0, g = 0; const d = Math.exp(-K / (0.018 * SR));
  for (let i = 0; i < x.length; i++) { if (i >= next) { next = i + range(r, 0.6, 1.5) * (r() < 0.12 ? 2 : 1) / rate(i / x.length) / K * SR; g = range(r, 0.6, 1); } x[i] *= 0.14 + 0.86 * g; g *= d; }
  return x;
}
const PLANKS = [
  (K, r) => at(K, 2.4, [[0, 1, jerk(K, rec(K, 'knarz2', (t) => 0.34 + 0.08 * Math.sin(t * 2.4)), r, (q) => 8 + 16 * Math.sin(Math.PI * q))], [1.35, 0.4, filter(rec(K, 'bohle', 0.6, { from: 0.08, sec: 0.5, fade: 0.3 }), 'hp', 140 * K)]]),
  (K, r) => at(K, 2.6, [[0, 0.9, jerk(K, rec(K, 'knarz', (t) => 0.3 + 0.07 * Math.sin(t * 1.9)), r, (q) => 7 + 12 * q)], [1.2, 0.8, jerk(K, rec(K, 'knarz2', 0.3, { from: 0.2 }), r, (q) => 18 - 10 * q)]]),
  (K, r) => at(K, 1.9, [[0, 0.45, filter(rec(K, 'bohle', 0.55, { from: 0.08, sec: 0.5, fade: 0.3 }), 'hp', 140 * K)], [0.4, 1, jerk(K, rec(K, 'knarz2', (t) => 0.42 - 0.08 * t), r, (q) => 10 + 14 * Math.sin(Math.PI * q))]]),
];
const plank = (v) => away(PLANKS[v](2, rng(v + 450)), 2, { lp: 2100, sec: 1.2, hall: 0.25, t60: 1.6, echo: [[0.2, 0.2], [0.41, 0.1]], seed: v + 45 });

/* ---------------------------------------------------------- Wolkenlauf */
// Ein und aus, wie Atmen: Das Rauschen wird heller und wieder weicher, aber nie lauter. Darunter ganz leise ein D-Dur-Akkord, den der Wind in den Seilen der Ballons findet
function clouds() {
  const K = 3, S = 21, n = len(S / K), r = rng(501), out = pair(n), breath = (u) => 0.5 - 0.5 * Math.cos(TAU * 3 * (u + 0.018 * Math.sin(TAU * u) + 0.01 * Math.sin(2 * TAU * u + 1)));
  out.forEach((o, c) => {
    const b = (u) => breath(u - c * 0.03);
    put(o, hiss(n, r, (q, u) => svf(filter(q, 'hp', 220 * K), 'lp', (t) => (520 + 1500 * b(u(t))) * K, 0.6)), 0.06);
    put(o, swing(hiss(n, r, (q) => filter(filter(filter(q, 'hp', 1800 * K), 'high', 3200 * K, 0.6, -7), 'lp', 6000 * K)), (u) => 0.25 + 0.75 * b(u)), 0.016);
    put(o, swing(hiss(n, r, (q) => filter(filter(q, 'lp', 230 * K), 'hp', 70 * K)), (u) => 1 - 0.4 * b(u)), 0.03);
    for (const [hz, g] of [[293.7, 1], [440, 0.9], [587.3, 0.7], [740, 0.5], [880, 0.35]]) put(o, swing(hiss(n, r, (q) => svf(q, 'bp', hz * K, 38)), drift(r, 5, 0.1, 1)), 0.0095 * g);
  });
  return finish(out, K, 60, 6500, 0.75);
}
// Windspiel: dünne Metallrohre, die der Wind anstößt, erst eins, dann ein kleiner Schwarm, dann wieder einzelne. Den Ton gibt die zweite Schwingung, die erste summt darunter
const TUBE = [[0.363, 1.5, 0.3], [1, 1.1, 1], [1.961, 0.5, 0.5], [3.241, 0.2, 0.3]], PENTA = [1174.7, 1318.5, 1480, 1760, 1975.5, 2349.3];
function chimes(v) {
  const K = 2, r = rng(v + 510), l = [], tubes = PENTA.map((hz) => bell(K, hz, 2.6, r, TUBE, 0.8)), many = [14, 19, 10, 23][v];
  let t = 0, k = Math.floor(r() * 6);
  for (let i = 0; i < many; i++) { l.push([t, range(r, 0.12, 1) ** 1.6 * (1 - i / many * 0.4), tubes[k]]); t += clamp(-Math.log(1 - r()) * (0.06 + 0.5 * Math.abs(i / many - 0.45)), 0.02, 1.1); k = (k + 1 + Math.floor(r() * 4)) % 6; }
  return away(at(K, t + 2.2, l), K, { lp: 6500, sec: 1.4, hall: 0.25, t60: 2, seed: v + 51, loud: 0.13 });
}
// Ballonbrenner: Gas reißt auf, brüllt, flattert und wird zugedreht
function flame(K, sec, r, lp = 5200, bass = 0.11, a = 0.42) {
  const x = noise(sec / K, r), low = noise(sec / K, r), flick = drift(r, Math.ceil(sec * 14), 0.7, 1);
  svf(filter(x, 'hp', 330 * K), 'lp', (t) => (900 + (lp - 900) * Math.min(1, t * K / a)) * K, 0.6); filter(filter(low, 'lp', 260 * K), 'hp', 70 * K);
  const k = 0.16 / rms(x), q = bass / rms(low); for (let i = 0; i < x.length; i++) x[i] = x[i] * k + low[i] * q;
  return shape(K, swing(x, flick), [[0, 0], [a * 0.35, 0.4], [a, 1], [sec - a, 0.85], [sec - a * 0.35, 0.22], [sec, 0]]);
}
const puff = (v) => { const f = (sec) => flame(3, sec, rng(v * 9 + 520 + sec), 5600, 0.02, 0.75); return away(v ? at(3, 4, [[0, 0.7, f(1.5)], [1.9, 1, f(2)]]) : f(2.4), 3, { lp: 6000, sec: 1.2, hall: 0.12, t60: 1.8, seed: v + 52 }); };
// Gänse ziehen im Verband vorbei und unterhalten sich: a-honk, jede in ihrer Lage
function geese(v) {
  const K = 2, r = rng(v + 530), S = [6.5, 5.5][v], l = [], honk = Array.from({ length: 5 }, (_, k) => { const q = range(r, 0.62, 0.86) + k * 0.02; return shape(K, filter(filter(rec(K, 'gans', (t) => q * (t < 0.07 ? 0.78 : 1.06 - 0.3 * t), { from: 0.02, sec: range(r, 0.24, 0.34), fade: 0.09 }), 'peak', 1150 * K, 1.2, 8), 'hp', 320 * K), [[0, 0], [0.04, 0.6], [0.09, 1], [0.34, 0.3]]); });
  for (let t = 0; t < S - 0.8; t += range(r, 0.13, 0.5)) l.push([t, range(r, 0.35, 1) * Math.sin(Math.PI * (t + 0.7) / S) ** 1.3, honk[Math.floor(r() * 5)]]);
  return away(at(K, S, l), K, { lp: 2800, sec: 1.4, hall: 0.3, t60: 1.8, seed: v + 53 });
}
// Flugzeug sehr weit oben: dumpfes Grollen, durch das langsam Auslöschungen wandern
function plane() {
  const K = 8, S = 12, r = rng(540), n = len(S / K), x = weave(rec(K, 'ferne', 0.5), n, r, 2 / K, 3), o = new Float32Array(n);
  for (let i = 0; i < n; i++) { const d = (0.0011 + 0.0035 * ((i / n - 0.45) ** 2) * 4) * SR / K, j = Math.floor(d), q = d - j; o[i] = x[i] + 0.7 * ((x[i - j] ?? 0) * (1 - q) + (x[i - j - 1] ?? 0) * q); } // Der Boden wirft den Schall zurück, der Umweg ändert sich beim Überflug
  return away(shape(K, filter(o, 'hp', 60 * K), [[0, 0], [4, 0.7], [6, 1], [8, 0.75], [S, 0]]), K, { lp: 700, sec: 1.5, hall: 0.4, t60: 3, seed: 54 });
}

/* --------------------------------------------------------------- Orgel */
// Kleine Kirmesorgel mit Kurbel: Walzer in D-Dur-Pentatonik. Jede Pfeife ist ein bisschen anders verstimmt, die Fis-Pfeife kommt immer zu spät, der Balg pumpt
const TUNE = '16.1 19.1 16.1 14.2 12.1 9.1 12.1 14.1 16.3 19.1 21.1 19.1 16.2 14.1 12.1 14.5 16.5 14.1 7.3 9.1 12.1 9.1 14.2 12.1 16.1 19.1 21.1 19.3 24.1 21.1 19.1 16.1 14.1 12.1 14.5 16.5 14.1 9.1 12.3'.split(' ').map((s) => { const [n, b] = s.split('.').map(Number); return [n, b === 5 ? 0.5 : b]; });
const CHORDS = { D: [-12, 0, 4, 7], H: [-15, -3, 0, 4], A: [-17, -5, 2, 7], E: [-10, -3, 2, 9] }, SONG = 'DDHDDHEAHADDHDAD';
const PIPES = [[1, 0, 0.32, 0, 0.12, 0, 0.04], [1, 0.55, 0.22, 0.1, 0.04], [1, 0.3, 0.42, 0.12, 0.16, 0.05]].map((h) => Float32Array.from({ length: 2049 }, (_, i) => h.reduce((a, g, k) => a + g * Math.sin(TAU * (k + 1) * i / 2048), 0) / 1.6)); // gedackt, offen, Bass
function organ(K, from = 0, bars = 16) {
  const beat = 0.375, S = bars * 3 * beat, n = len(S / K), out = new Float32Array(n), r = rng(601), tune = Array.from({ length: 48 }, () => 2 ** (range(r, -11, 11) / 1200));
  tune[16 + 20] *= 2 ** (-16 / 1200);
  const pipe = (rank, note, t0, sec, g) => {
    const tab = PIPES[rank], late = note === 16 ? 0.028 : range(r, 0, 0.008), hz = 293.66 * 2 ** (note / 12) * tune[note + 20], m = len((sec + 0.05) / K), a = Math.round((t0 + late) / K * SR), step = hz * K / SR * 2048, A = 0.022 / K * SR, R = 0.05 / K * SR, h = m - R;
    let p = r() * 2048, z = 0;
    for (let i = 0, j = ((a % n) + n) % n; i < m; i++) {
      const w = Math.sin((a + i) / n * TAU * Math.round(S * 1.05)), e = Math.min(1, i / A) * (i > h ? (m - i) / R : 1); // der Balg: ein Takt auf, ein Takt ab
      p += step * (1 + 0.0022 * w - 0.02 * Math.exp(-i / A)); if (p >= 2048) p -= 2048;
      const q = p | 0, f = p - q; z += ((r() * 2 - 1) - z) * 0.35; // Atemgeräusch, am Anfang deutlich
      out[j] += (tab[q] + (tab[q + 1] - tab[q]) * f + z * (0.05 + 0.5 * Math.exp(-i / A))) * e * g * (1 + 0.06 * w); if (++j === n) j = 0;
    }
  };
  let t = 0;
  for (const [note, b] of TUNE) { const x = t - from * 3; if (x >= 0 && x < bars * 3) { pipe(0, note, x * beat, b * beat * 0.86, 0.3); pipe(1, note + 12 > 27 ? note : note + 12, x * beat, b * beat * 0.8, 0.1); } t += b; }
  for (let k = 0; k < bars; k++) { const [low, ...c] = CHORDS[SONG[(k + from) % 16]]; pipe(2, low, k * 3 * beat, beat * 0.8, 0.26); for (const q of [1, 2]) for (const x of c) pipe(0, x, (k * 3 + q) * beat, beat * 0.42, 0.085); }
  return out;
}
const fairorgan = () => finish([organ(3)], 3, 90, 6500, 0)[0];
// Kirmes weit weg: Der Wind trägt zwei Sekunden herüber, Orgel und Stimmen, einmal schlägt jemand den Lukas bis zur Glocke
function fair(v) {
  const K = 3, S = 3.4, r = rng(v + 560), o = organ(K, [0, 8, 12][v], 3), x = buf(S / K), crowd = filter(rec(K, 'menge', [1, 1.08, 0.94][v], { sec: S - 0.2, fade: 0.5 }), 'lp', 1800 * K);
  mix(x, norm(o), 0.8); mix(x, crowd, 0.5);
  if (v === 1) mix(x, bell(K, 1174.7, 1.4, r, TUBE), 0.5, 1.7 / K);
  return away(shape(K, x, [[0, 0], [1, 1], [2, 0.9], [S, 0]]), K, { lp: 1700, sec: 1.6, hall: 0.6, t60: 2.2, echo: [[0.33, 0.25]], seed: v + 56 });
}

/* ---------------------------------------------- Was an einem Ort klingt */
// Alles trocken und mono, den Raum macht die Klang-Maschine
function brook() {
  const K = 2, S = 7, n = len(S / K), r = rng(701), sec = (s) => s / K * SR, o = new Float32Array(n), x = play('rinnen', { rate: 1.05 * K }), y = play('rinnen', { rate: 1.75 * K });
  put(o, round(weave(x, n, r, 1.1 / K, 2), (q) => filter(q, 'hp', 260 * K)), 0.055); put(o, round(weave(y, n, r, 0.8 / K, 2), (q) => filter(q, 'hp', 1400 * K)), 0.032);
  for (let k = 0; k < 40; k++) wrap(o, fade(play('gluck', { rate: range(r, 0.85, 1.7) * K, from: range(r, 0, 2.2), sec: range(r, 0.12, 0.4) / K, fade: 0.08 / K }), 0.01 / K, 0), range(r, 0.08, 0.3), sec((k + r()) * S / 40));
  for (let k = 0; k < 60; k++) { const f = range(r, 500, 1500), d = range(r, 0.008, 0.03); wrap(o, gen(d * 5 / K, (t) => Math.sin(TAU * f * K * t * (1 + 6 * t * K)) * Math.exp(-t * K / d)), range(r, 0.03, 0.13), sec((k + r()) * S / 60)); } // Blasen: Jede singt kurz und steigt dabei
  return finish([o], K, 160, 9500, 0.8)[0];
}
function fall() {
  const K = 2, S = 6, n = len(S / K), r = rng(711), sec = (s) => s / K * SR, o = new Float32Array(n), x = play('rinnen', { rate: 1.25 * K }), y = play('rinnen', { rate: 0.7 * K });
  put(o, weave(x, n, r, 0.5 / K, 6), 0.08); put(o, weave(y, n, r, 0.7 / K, 5), 0.06); put(o, hiss(n, r, (q) => filter(filter(q, 'hp', 900 * K), 'high', 3000 * K, 0.6, -8)), 0.05); put(o, hiss(n, r, (q) => filter(filter(q, 'lp', 380 * K), 'hp', 90 * K)), 0.05);
  for (let k = 0; k < 26; k++) wrap(o, fade(play('platsch', { rate: range(r, 0.8, 1.3) * K, from: range(r, 0, 1.2), sec: range(r, 0.15, 0.35) / K, fade: 0.1 / K }), 0.03 / K, 0), range(r, 0.08, 0.2), sec((k + r()) * S / 26));
  return finish([o], K, 90, 9500, 0.9)[0];
}
// Tropfen: keine zwei gleich, lange Pausen, einmal kommt einer gleich hinterher
function drip() {
  const o = buf(7.6), r = rng(721);
  for (const [t, name, rate, g] of [[0.3, 'tropf1', 0.94, 0.8], [1.72, 'tropf3', 1, 0.45], [2.15, 'tropf8', 1.04, 0.7], [3.94, 'tropf2', 1.02, 0.55], [5.02, 'tropf6', 1.12, 0.6], [6.31, 'tropf7', 0.95, 0.75], [6.48, 'tropf5', 1.1, 0.3], [7.1, 'tropf4', 1.05, 0.35]]) wrap(o, fade(play(name, { rate, fade: 0.04 }), 0.0005, 0), g * range(r, 0.9, 1.05), t * SR);
  return norm(o, 0.95);
}
// Liftmotor auf D und A: großer Elektromotor, Getriebe singt leise mit, die Seilscheibe eiert ein wenig
function motor() {
  const K = 4, S = 6, n = len(S / K), r = rng(731), o = new Float32Array(n), eier = (u) => 1 + 0.07 * Math.sin(TAU * 7 * u) + 0.03 * Math.sin(TAU * 16 * u + 1);
  put(o, round(weave(play('diesel', { rate: 0.9 * K }), n, r, 0.9 / K, 3), (q) => filter(filter(q, 'hp', 420 * K), 'lp', 2600 * K)), 0.024); put(o, round(weave(play('pumpe', { rate: 1.1 * K }), n, r, 1 / K, 3), (q) => filter(q, 'lp', 700 * K)), 0.045);
  put(o, hum(n, S, [[73.4, 0.7], [110, 0.7], [146.8, 1], [220, 0.8], [293.7, 0.5], [440, 0.35], [587.3, 0.2], [880, 0.12], [1175, 0.06]]), 0.05);
  put(o, swing(hiss(n, r, (q) => svf(q, 'bp', 880 * K, 5)), drift(r, 8, 0.5, 1)), 0.012);
  return finish([swing(o, eier)], K, 60, 4800, 0)[0];
}
// Feuer: Die Flamme flattert leise, das Holz knackt, mal lange nicht, mal dreimal kurz hintereinander, dazu feines Knistern in Nestern. Hell und kurz, damit es nie wie Schritte klingt
function fire() {
  const K = 2, S = 7.6, n = len(S / K), r = rng(741), sec = (s) => s / K * SR, o = new Float32Array(n), x = play('feuer', { rate: K }), POP = [0.04, 0.44, 0.75, 1.36, 1.74, 2.38]; // die Knacker in der Aufnahme
  put(o, round(weave(x, n, r, 0.5 / K, 5), (q) => filter(filter(q, 'hp', 110 * K), 'lp', 420 * K)), 0.012); put(o, swing(hiss(n, r, (q) => svf(q, 'bp', 560 * K, 0.5)), drift(r, 37, 0.6, 1)), 0.004);
  const snap = POP.map((t) => { const i = len(t / K); return norm(fade(filter(x.slice(i, i + len(0.05 / K)), 'hp', 1500 * K), 0.0005 / K, 0.035 / K)); });
  for (let t = 0.2; t < S; t += range(r, 0.1, 1.3) * (r() < 0.35 ? 0.15 : 1)) { const q = range(r, 1, 1.8), y = snap[Math.floor(r() * 6)]; wrap(o, q > 1.15 ? pitch(y, q) : y, 0.04 + 0.16 * r() ** 2.2, sec(t)); }
  for (let c = 0; c < 26; c++) { // ein Nest: ein paar winzige Knackser kurz hintereinander, die meisten kaum zu hören
    let t = r() * S, g = 0.08 / Math.sqrt(r() + 0.03);
    for (let k = 3 + Math.floor(r() * 9); k > 0; k--) { const f = range(r, 2200, 7500) * K, d = range(r, 0.0005, 0.002) / K, y = buf(d * 6), m = Math.exp(-1 / (d * SR)); let e = 1; for (let i = 0; i < y.length; i++) { y[i] = (Math.sin(TAU * f * i / SR) + (r() - 0.5) * 1.8) * e; e *= m; } wrap(o, y, g, sec(t)); t += range(r, 0.004, 0.06); g *= range(r, 0.6, 1.05); }
  }
  return finish([o], K, 90, 9500, 0.3)[0];
}
// Fahne: Das Tuch rauscht, und eine Welle nach der anderen läuft hindurch und schlägt am Ende um, in der Böe schneller. Weich, damit es nie nach Schüssen klingt
function flag() {
  const K = 2, S = 7.5, n = len(S / K), r = rng(751), o = new Float32Array(n), gust = gusts(S, 0.25, [[1.1, 0.7, 0.9], [3.6, 0.35, 0.7], [5.6, 0.75, 1.1]]), beat = new Float32Array(n), cloth = new Float32Array(n);
  for (const name of ['tuch1', 'tuch2', 'tuch3', 'tuch4']) { const x = play(name, { rate: 0.9 * K }), k = 1 / rms(x); for (let q = 0; q < 26; q++) { const w = len(0.11 / K), a = Math.floor(r() * (x.length - w)), y = x.slice(a, a + w); for (let i = 0; i < w; i++) y[i] *= Math.sin(Math.PI * i / w) ** 2 * k; wrap(cloth, y, range(r, 0.6, 1), (q + r()) * n / 26); } }
  for (let t = 0; t < S - 0.06;) { const g = gust(t / S), d = 0.09 + 0.16 * (1 - g) * range(r, 0.7, 1.3), w = len(d * 1.25 / K), y = new Float32Array(w), a = (0.35 + 0.65 * g) * range(r, 0.55, 1); for (let i = 0; i < w; i++) { const u = i / w; y[i] = a * Math.sin(Math.PI * u ** 0.75) ** 1.5; } wrap(beat, y, 1, t / K * SR); t += d * range(r, 0.85, 1.15); }
  const soft = round(cloth, (q) => filter(filter(q, 'hp', 160 * K), 'high', 2600 * K, 0.6, -5)), air = hiss(n, r, (q) => filter(svf(q, 'bp', 620 * K, 0.6), 'high', 2500 * K, 0.6, -6)), a = 1 / rms(soft), b = 0.8 / rms(air);
  for (let i = 0; i < n; i++) o[i] = (soft[i] * a + air[i] * b) * (0.45 + 0.55 * beat[i]);
  return finish([o], K, 90, 6500, 0.3)[0];
}
// Gondel: Laufwerk surrt übers Seil, dessen Litzen man als feines Rattern hört, die Kabine klackert ein wenig nach
function gondola() {
  const K = 3, S = 6, n = len(S / K), r = rng(761), sec = (s) => s / K * SR, o = new Float32Array(n);
  put(o, hum(n, S, [[146.8, 0.8], [293.7, 1], [440, 0.6], [587.3, 0.4], [880, 0.2], [1175, 0.1]]), 0.036); put(o, round(weave(play('pumpe', { rate: 1.3 * K }), n, r, 0.8 / K, 3), (q) => filter(q, 'lp', 1200 * K)), 0.03);
  const roll = hiss(n, r, (q) => svf(q, 'bp', 1500 * K, 1)); for (let i = 0; i < n; i++) roll[i] *= 0.82 + 0.18 * Math.sin(TAU * 34 * S * i / n); put(o, swing(roll, drift(r, 23, 0.6, 1)), 0.03);
  for (let k = 0; k < 9; k++) wrap(o, filter(modal(0.12 / K, [[420, 0.02, 1], [780, 0.024, 0.8], [1390, 0.014, 0.6], [2350, 0.008, 0.3]].map(([f, t, g]) => [f * range(r, 0.94, 1.06) * K, t / K, g]), { r, strike: 0.002 / K }), 'lp', 3000 * K), range(r, 0.06, 0.13), sec((k + r() * 0.8) * S / 9));
  return finish([o], K, 100, 6000, 0.6)[0];
}
// Heißluftballon: zweimal je Runde brüllt der Brenner, dazwischen zischt nur die Zündflamme, und der Korb knarzt
function burner() {
  const K = 2, S = 8.6, n = len(S / K), r = rng(771), sec = (s) => s / K * SR, o = new Float32Array(n);
  wrap(o, flame(K, 2, r), 1, sec(0.25)); wrap(o, flame(K, 1.1, r), 0.85, sec(5.1));
  put(o, hiss(n, r, (q) => filter(filter(q, 'hp', 2500 * K), 'lp', 7000 * K)), 0.0035);
  wrap(o, jerk(K, rec(K, 'knarz', 0.42, { sec: 1.2 }), r, () => 14), 0.035, sec(3.4)); wrap(o, jerk(K, rec(K, 'knarz2', 0.4, { sec: 1 }), r, () => 11), 0.03, sec(7.1));
  return finish([o], K, 60, 9000, 0)[0];
}

// Nur die Schleifen der Karten sind Stereo, alles andere kommt von einem Ort und wird beim Abspielen geortet
export const NATUR = {
  'amb.dock': { n: 1, gain: 0.0755, loop: true, make: dock },
  'amb.buoy': { n: 3, gain: 0.0843, make: buoy },
  'amb.owl': { n: 3, gain: 0.0836, make: owl },
  'amb.chain': { n: 3, gain: 0.118, make: links2 },
  'amb.fish': { n: 2, gain: 0.119, make: fish },
  'amb.cutter': { n: 1, gain: 0.0803, make: cutter },
  'amb.peak': { n: 1, gain: 0.0566, loop: true, make: peakwind },
  'amb.daw': { n: 3, gain: 0.0841, make: daw },
  'amb.valley': { n: 3, gain: 0.0839, make: valley },
  'amb.slab': { n: 2, gain: 0.0847, make: slab },
  'amb.cable': { n: 3, gain: 0.0843, make: cable },
  'amb.groomer': { n: 2, gain: 0.083, make: groomer },
  'amb.gorge': { n: 1, gain: 0.0783, loop: true, make: gorge },
  'amb.hawk': { n: 2, gain: 0.0834, make: hawk },
  'amb.pebbles': { n: 3, gain: 0.157, make: pebbles },
  'amb.parrot': { n: 3, gain: 0.0836, make: parrot },
  'amb.grind': { n: 2, gain: 0.0844, make: grind },
  'amb.plank': { n: 3, gain: 0.0857, make: plank },
  'amb.clouds': { n: 1, gain: 0.0535, loop: true, make: clouds },
  'amb.chimes': { n: 4, gain: 0.11, make: chimes },
  'amb.puff': { n: 2, gain: 0.0838, make: puff },
  'amb.geese': { n: 2, gain: 0.0839, make: geese },
  'amb.plane': { n: 1, gain: 0.0752, make: plane },
  'amb.fair': { n: 3, gain: 0.0834, make: fair },
  'amb.brook': { n: 1, gain: 0.0821, loop: true, make: brook },
  'amb.fall': { n: 1, gain: 0.0998, loop: true, make: fall },
  'amb.drip': { n: 1, gain: 0.132, loop: true, make: drip },
  'amb.motor': { n: 1, gain: 0.0909, loop: true, make: motor },
  'amb.fire': { n: 1, gain: 0.315, loop: true, make: fire },
  'amb.flag': { n: 1, gain: 0.091, loop: true, make: flag },
  'amb.organ': { n: 1, gain: 0.046, loop: true, make: fairorgan },
  'amb.gondola': { n: 1, gain: 0.12, loop: true, make: gondola },
  'amb.burner': { n: 1, gain: 0.125, loop: true, make: burner },
};
