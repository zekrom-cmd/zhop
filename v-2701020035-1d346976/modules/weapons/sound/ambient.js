// Hintergrund: Dauerschleifen und ferne Ereignisse je Karte, dazu die Möwe, die man treffen kann. Welche Karte was davon spielt, steht in places.js.
// Fast alles sind echte Aufnahmen aus data/ambient.js: langsamer gespielt, mit Abstand versehen und neu zusammengesetzt.
import { SR, rng, range, len, buf, gen, noise, env, fade, filter, svf, mix, reverb, norm, trim, drive } from './dsp.js';
import { tape } from './tape.js';
import { TAPES } from './data/ambient.js';

const play = tape(TAPES), TAU = Math.PI * 2, clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// Hier rechnet fast alles im Zeitraffer, K-mal so schnell und so hoch: Hintergrund hat keine Höhen, die dabei verloren gehen.
// up streckt am Ende wieder. Der Kreis stimmt auch dort, das Ende sieht den Anfang (für einzelne Klänge ist das nur Stille)
const taps = new Map();
function up(x, K) {
  const n = x.length, H = 9, o = new Float32Array(n * K), y = new Float32Array(n + 2 * H);
  if (!taps.has(K)) taps.set(K, Array.from({ length: K }, (_, p) => { const t = Float64Array.from({ length: 2 * H }, (_, i) => { const d = i - H + 1 - p / K, u = Math.PI * d; return (d ? Math.sin(u) / u : 1) * (0.5 + 0.5 * Math.cos(u / H)); }), sum = t.reduce((a, b) => a + b); return t.map((v) => v / sum); }));
  y.set(x.subarray(n - H)); y.set(x, H); y.set(x.subarray(0, H), n + H);
  taps.get(K).forEach((t, p) => { for (let i = 0; i < n; i++) { let v = 0; for (let k = 0; k < 2 * H; k++) v += y[i + k + 1] * t[k]; o[i * K + p] = v; } });
  return o;
}

/* ---------------------------------------------------------- Dauerschleifen */
// Sie entstehen im Kreis: Stücke, Kurven und Hall laufen über das Ende in den Anfang hinein, deshalb gibt es gar keine Naht.
const wrap = (out, x, g, at) => { const n = out.length; for (let i = 0, j = ((Math.round(at) % n) + n) % n; i < x.length; i++) { out[j] += x[i] * g; if (++j === n) j = 0; } };
const lay = (out, x, g, at, p) => { const a = (clamp(p, -1, 1) + 1) * Math.PI / 4; wrap(out[0], x, g * Math.cos(a), at); wrap(out[1], x, g * Math.sin(a), at); };
const add = (out, x, g) => { for (let i = 0; i < out.length; i++) out[i] += x[i] * g; return out; };
// Kurve im Kreis (0..1) durch n zufällige Stützstellen, und eine Lautstärke, die ihr folgt
const drift = (r, n, lo, hi) => { const v = Array.from({ length: n }, () => range(r, lo, hi)); return (u) => { u = (u % 1 + 1) % 1 * n; const i = Math.floor(u), x = u - i; return v[i % n] + (v[(i + 1) % n] - v[i % n]) * x * x * (3 - 2 * x); }; };
const swing = (x, f) => { const n = x.length; for (let i = 0, a = f(0); i < n; i += 64) { const b = f((i + 64) / n), d = (b - a) / 64; for (let j = 0, m = Math.min(64, n - i); j < m; j++) x[i + j] *= a + d * j; a = b; } return x; };
// Filter mit Anlauf aus dem eigenen Ende, danach ist er eingeschwungen. fn(y, u): u macht aus der Zeit den Ort im Kreis
function round(x, fn) {
  const n = x.length, pre = Math.min(n, 5000), y = new Float32Array(n + pre);
  y.set(x.subarray(n - pre)); y.set(x, pre);
  return fn(y, (t) => (t * SR - pre) / n).subarray(pre);
}
// Endloses Band aus einer kurzen Aufnahme: Stücke von sec Sekunden mit zufälligem Anfang, immer dense davon übereinander. Viele verwischen Einzelheiten
function weave(x, n, r, sec, dense = 2) {
  const w = Math.min(len(sec), Math.floor(x.length * 0.7)), many = Math.max(3, Math.round(n / w * dense)), step = n / many, win = Float32Array.from({ length: w }, (_, i) => Math.sin(Math.PI * (i + 0.5) / w)), o = new Float32Array(n), old = [];
  for (let k = 0; k < many; k++) {
    let a = 0;
    for (let t = 0; t < 12; t++) { a = Math.floor(r() * (x.length - w)); if (!old.some((b, i) => Math.abs(a - b - step * (old.length - i)) < 300)) break; } // nicht im Gleichschritt mit einem Nachbarn: das wäre doppelt laut
    old.push(a); if (old.length >= dense) old.shift();
    for (let i = 0, j = Math.round(k * step) % n; i < w; j = 0) for (const e = Math.min(w, i + n - j), d = j - i; i < e; i++) o[i + d] += x[a + i] * win[i];
  }
  return o;
}
// Was laut heraussticht, erkennt man nach ein paar Runden wieder. Deshalb gleicht das hier langsame Schwankungen zum Teil aus (k = 1: ganz)
function even(out, k) {
  const n = out[0].length, N = 72, e = new Float64Array(N);
  for (const x of out) { let low = 0; for (let i = 0; i < n; i++) { low += (x[i] - low) * 0.11; const v = x[i] - low; e[Math.floor(i / n * N)] += v * v; } }
  const soft = e.map((_, i) => { let s = 0; for (let j = -3; j <= 3; j++) s += e[(i + j + N) % N]; return s / 7; }), mid = soft.reduce((a, b) => a + b) / N;
  const g = soft.map((v) => (mid / v) ** (k / 2)), f = (u) => { u = ((u % 1 + 1) % 1) * N - 0.5; const i = Math.floor(u), q = u - i; return g[(i + N) % N] * (1 - q) + g[(i + 1) % N] * q; };
  for (const x of out) swing(x, f);
  return out;
}
const finish = (out, K, lo, hi) => norm(even(out.map((x) => round(x, (q) => filter(filter(q, 'hp', lo * K), 'lp', hi * K, 0.6))), 0.8).map((x) => up(x, K)), 0.95);

// Rauschen der Ferne (Stadt, Kaikräne, Straße) und leichter Wind, der darin auf und ab wandert
function distance(n, K, r, { hum = 1, wind = 0.5, from = 330, to = 760 } = {}) {
  const x = play('ferne', { rate: 0.9 * K });
  return [0, 1].map(() => {
    const hz = drift(r, 7, from, to), v = drift(r, 6, 0.15 * wind, wind), o = swing(round(weave(x, n, r, 4 / K), (q) => filter(q, 'high', 500 * K, 0.6, -10)), drift(r, 5, 0.6 * hum, hum));
    return add(o, swing(round(weave(x, n, r, 2.6 / K), (q, u) => svf(q, 'bp', (t) => hz(u(t)) * K, 0.9)), v), 1);
  });
}
// Arbeit am anderen Ufer: echte Schläge auf Blech, von denen nur der Nachhall ankommt
function yard(out, n, K, r, g) {
  const x = buf(n / SR), hits = [['klang', 0.5], ['mine', 0.75], ['klang', 0.38], ['riegel', 0.4], ['klang', 0.62], ['mine', 0.55]], many = 11;
  for (let k = 0; k < many; k++) { const [name, rate] = hits[k % hits.length]; wrap(x, filter(play(name, { rate: rate * range(r, 0.9, 1.1) * K, sec: 1.2 / K, fade: 0.3 / K }), 'lp', 900 * K), range(r, 0.35, 0.8), (k + r() * 0.8) * n / many); }
  reverb(x, { t60: 3.4 / K, sec: n / SR + 3.5 / K, size: 1.5 / K, damp: 0.3, pre: 0.05 / K }).forEach((h, c) => wrap(out[c], h, g, 0));
}

const LOOP = 18;
// Ruhiges Hafenbecken an der Kaimauer
function harbour() {
  const K = 4, n = len(LOOP / K), r = rng(77), at = (s) => s / K * SR, sea = [new Float32Array(n), new Float32Array(n)], out = distance(n, K, rng(5), { hum: 0.22, wind: 0.2 });
  // Dünung: echte Brandung, halb so schnell und dunkler
  const takes = ['welle1', 'welle3', 'welle4'], many = 12;
  for (let q = 0; q < 6; q++) {
    const x = fade(filter(filter(play(takes[q >> 1], { rate: (q % 2 ? 0.63 : 0.5) * range(r, 0.96, 1.04) * K, fade: 0.3 / K }), 'high', 900 * K, 0.6, -5), 'hp', 170 * K), 0.3 / K, 0);
    let e = 0; for (const v of x) e += v * v;
    for (let k = q; k < many; k += 6) lay(sea, x, range(r, 0.8, 1) * 0.12 / Math.sqrt(e / x.length), at((k + range(r, -0.3, 0.3)) * LOOP / many), (k % 2 ? 1 : -1) * range(r, 0.55, 1));
  }
  // Schwappen an der Mauer: viele kleine Platscher, alle ähnlich leise
  const slap = play('platsch', { rate: 0.52 * K });
  for (let k = 0; k < 26; k++) { const w = len(range(r, 0.35, 0.8) / K), a = Math.floor(r() * (slap.length - w)), x = env(slap.slice(a, a + w), [[0, 0], [range(r, 0.05, 0.12) / K, 1], [w / SR, 0, 2]]); lay(sea, x, range(r, 0.3, 0.65), at((k + r()) * LOOP / 26), range(r, -1, 1)); }
  const x = play('rinnen', { rate: 0.62 * K });
  sea.forEach((s, c) => {
    add(out[c], swing(weave(x, n, r, 2 / K), drift(r, 8, 0.45, 1)), 0.75);
    // Das Zischen des Schaums fehlt den Aufnahmen bei halbem Tempo: Rauschen, das jeder Welle folgt
    const fizz = round(noise(n / SR, r), (q) => filter(filter(q, 'hp', 1500 * K), 'high', 2500 * K, 0.6, -8)), d = Math.exp(-K / (0.03 * SR));
    for (let i = 0, e = 0.1; i < n; i++) { const a = Math.abs(s[i]); e = a > e ? e + (a - e) * 0.02 : e * d; out[c][i] += s[i] + fizz[i] * e * 0.16; }
  });
  // Glucksen in den Fugen
  for (let k = 0; k < 15; k++) lay(out, fade(play('gluck', { rate: range(r, 0.5, 0.8) * K, from: range(r, 0, 1.9), sec: range(r, 0.3, 0.8) / K, fade: 0.2 / K }), 0.05 / K, 0), range(r, 0.1, 0.24), at((k + r()) * LOOP / 15), range(r, -0.95, 0.95));
  // Diesel eines Schleppers weit draußen
  const tug = play('diesel', { rate: 0.42 * K });
  out.forEach((o, c) => add(o, swing(round(weave(tug, n, r, 3 / K), (q) => filter(q, 'lp', 300 * K)), drift(r, 5, 0.2, 1)), c ? 0.07 : 0.05));
  yard(out, n, K, r, 0.2);
  return finish(out, K, 80, 5000);
}

// Leeres Freibad: Wind in hohen Bäumen, die Pumpe läuft, die Überlaufrinne gluckert, weit weg planscht jemand
function pool() {
  const K = 3, S = 16, n = len(S / K), r = rng(31), out = distance(n, K, rng(8), { hum: 0.16, wind: 0.2, from: 450, to: 950 }), at = (s) => s / K * SR;
  const gust = drift(r, 6, 0.45, 1), fine = drive(play('laub', { rate: 0.74 * K }), 2.5), deep = drive(play('laub', { rate: 0.42 * K }), 2.5);
  out.forEach((o, c) => { // die Böe kommt von links und ist rechts eine halbe Sekunde später
    const g = (u) => gust(u - c * 0.03);
    add(o, swing(round(noise(n / SR, r), (q, u) => svf(filter(filter(q, 'hp', 420 * K), 'high', 1500 * K, 0.5, -9), 'lp', (t) => (1500 + 3500 * g(u(t))) * K, 0.6)), g), 0.06);
    add(o, swing(weave(fine, n, r, 0.9 / K, 6), g), 0.07);
    add(o, swing(round(weave(deep, n, r, 1.4 / K, 4), (q) => filter(q, 'high', 1800 * K, 0.6, -8)), (u) => 0.35 + 0.65 * g(u)), 0.13);
  });
  const pump = round(weave(play('pumpe', { rate: 0.94 * K }), n, r, 1 / K), (q) => filter(q, 'high', 300 * K, 0.6, -12)), brook = round(weave(play('rinnen', { rate: 1.05 * K }), n, r, 1.5 / K), (q) => filter(filter(q, 'lp', 3000 * K), 'hp', 250 * K));
  add(out[0], pump, 0.07); add(out[1], pump, 0.04); add(out[0], brook, 0.03); add(out[1], brook, 0.09);
  const x = buf(n / SR);
  for (let k = 0; k < 7; k++) wrap(x, filter(play('platsch', { rate: range(r, 0.75, 1.15) * K, from: range(r, 0, 0.9), sec: range(r, 0.5, 0.9) / K, fade: 0.3 / K }), 'lp', 1700 * K), range(r, 0.2, 0.45), at((k + r() * 0.7) * S / 7));
  for (let q = 0; q < 14; q++) { // ein ganzer Baum voller Vögel, keiner sticht heraus. Erst alle Finken, dann alle Spatzen: So wird jedes Band nur einmal ausgepackt
    const k = q < 5 ? q * 3 : (q - 5) * 1.5 + 1 | 0, b = hush(play(q < 5 ? 'fink' : 'spatz', { rate: range(r, 0.85, 1.12) * K, from: range(r, 0, 1), sec: range(r, 0.6, 1.2) / K, fade: 0.2 / K }), 1500 * K, 0.1), g = range(r, 0.05, 0.11);
    filter(b, 'lp', 4200 * K); lay(out, b, g, at((k + r() * 0.8) * S / 14), range(r, -1, 1)); wrap(x, b, g * 6, at((k + r() * 0.8) * S / 14));
  }
  reverb(x, { t60: 1.6 / K, sec: (S + 2) / K, size: 1.6 / K, damp: 0.4, pre: 0.05 / K }).forEach((h, c) => wrap(out[c], h, 0.3, 0));
  return finish(out, K, 90, 6500);
}

// Für jede Karte, die niemand kennt: Weite, Wind und ein bisschen Laub, kein Wasser und keine Tiere
function open() {
  const K = 4, n = len(LOOP / K), r = rng(12), out = distance(n, K, r, { hum: 0.5, wind: 0.8 }), x = play('laub', { rate: 0.45 * K }), gust = drift(r, 6, 0.1, 1);
  out.forEach((o, c) => add(o, swing(round(weave(x, n, r, 1.4 / K, 4), (q) => filter(q, 'lp', 2200 * K, 0.6)), (u) => gust(u - c * 0.03)), 0.16));
  yard(out, n, K, r, 0.12);
  return finish(out, K, 70, 5000);
}

/* ----------------------------------------------------- Ereignisse in der Ferne */
// Doppelt so schnell gerechnet. Diese Helfer nehmen echte Sekunden und Hertz
const Z = 2;
const rec = (name, rate, { from = 0, sec = 9, fade: f = 0.04 } = {}) => play(name, { rate: typeof rate === 'function' ? (t) => rate(t * Z) * Z : rate * Z, from, sec: sec / Z, fade: f / Z });
const cut = (x, type, hz, ...q) => filter(x, type, hz * Z, ...q), shape = (x, list) => env(x, list.map(([t, ...a]) => [t / Z, ...a]));
const at = (sec, list) => { const o = buf(sec / Z); for (const [t, g, x] of list) mix(o, x, g, t / Z); return o; };
const done = (x, floor = 0.002) => norm(trim(x, floor), 0.95);
// Weit weg: Die Luft schluckt Höhen, ein paar Rückwürfe von Containern oder Hallen, dann verschwimmt alles
function away(x, { lp = 3000, sec = 1.6, hall = 0.35, t60 = 2, echo = [[0.13, 0.26], [0.21, 0.2], [0.37, 0.13]], seed = 3 } = {}) {
  const out = buf(x.length / SR + sec / Z), dull = cut(x.slice(), 'lp', lp * 0.6);
  mix(out, cut(x, 'lp', lp, 0.6));
  for (const [t, g] of echo) mix(out, dull, g, t / Z);
  return done(up(mix(out, reverb(dull, { t60: t60 / Z, sec: out.length / SR, size: 1.6 / Z, damp: 0.4, pre: 0.04 / Z, seed })[0], hall), Z));
}
// Tierstimme: Rauschen der Aufnahme unter dem Ruf wegdrücken. k = Zeitraffer
function hush(x, hz, thr) {
  norm(filter(filter(x, 'hp', hz), 'hp', hz));
  const d = Math.exp(-1 / (0.012 * SR));
  for (let i = 0, e = 0; i < x.length; i++) { const a = Math.abs(x[i]); e = a > e ? a : e * d; if (e < thr) x[i] *= (e / thr) ** 2; }
  return x;
}
const call = (name, rate, { hp = 900, thr = 0.16, ...o } = {}) => fade(hush(rec(name, rate, o), hp * Z, thr), 0.02 / Z, 0);

// Möwen: 0 langer Trompetenruf, 1 Kjau im Vorbeifliegen, 2 eine Junge bettelt, eine Alte antwortet, 3 Gekecker zu zweit. Tiefer gestimmt klingen sie nach Hund
const kjau = (rate) => call('moewe4', rate), song = (rate, o) => call('moewe1', rate, o);
const GULLS = [
  () => song(1.15),
  () => at(3.4, [[0, 0.7, kjau(0.8)], [0.85, 1, kjau(0.86)], [1.75, 0.6, kjau(0.78)], [2.5, 0.25, kjau(0.72)]]),
  () => at(3.4, [[0, 0.6, call('moewe2', 0.72)], [1.8, 1, call('moewe3', 1.15, { from: 0.29 })], [2.4, 0.6, call('moewe3', 1.08, { from: 0.29 })]]),
  () => at(3.4, [[0, 0.5, call('moewe5', 0.74)], [0.9, 1, song(1.1, { from: 0.8, sec: 1.4 })], [2.5, 0.35, kjau(0.75)]]),
];
const gull = (v) => away(GULLS[v](), { lp: 3600, hall: 0.25, t60: 1.6, sec: 1.3, seed: v + 3 }).map((x) => x * [1, 0.65, 1, 0.9][v]); // alle gleich laut

// Schiffshorn: eine Dampfpfeife (743 Hz), auf ein Siebtel bis ein Viertel verlangsamt. Übersteuert bekommt sie die vielen Obertöne einer Membran vor einem Trichter
const HORNS = [
  { hz: [110, 110.7], blow: [[0, 3.4]] },               // großes Schiff: A2, zwei Hörner, eine Spur verstimmt
  { hz: [123.5, 185], blow: [[0, 1.1], [1.9, 2]] },     // Fähre: H2 und Fis3
];
const horn = (v) => toot(HORNS[v]);
// hz = ein oder zwei Hörner zugleich, blow = [[ab s, so lange], ...]
export function toot({ hz, blow }) {
  const K = 4, end = blow.at(-1)[0] + blow.at(-1)[1], sec = (end + 4.5) / K, dry = buf(sec);
  for (const [t0, d] of blow) for (const [q, f] of hz.entries()) {
    const x = play('pfeife', { rate: f / 743 * K, from: q * 0.1, sec: (d + 0.6) / K, fade: 0.05 / K }), e = (t) => (1 - Math.exp(-t * K / 0.22)) * (t * K > d ? Math.exp((d - t * K) / 0.15) : 1);
    for (let i = 0; i < x.length; i++) { const p = e(i / SR), q = 1 + 4 * p; x[i] = (Math.tanh(q * (x[i] + 0.3)) - Math.tanh(q * 0.3)) * p; } // je mehr Druck, desto mehr Obertöne
    mix(dry, x, q ? 0.6 : 1, t0 / K);
  }
  filter(filter(filter(dry, 'hp', 70 * K), 'peak', 430 * K, 0.55, 9), 'low', 170 * K, 0.7, -8); // hp: Das schiefe Übersteuern verschiebt die Nulllinie
  const out = filter(dry.slice(), 'lp', 1700 * K, 0.6), shore = buf(sec); // Echo vom anderen Ufer: jede Rückkehr dumpfer
  for (const [t, g, f] of [[0.9, 0.35, 700], [1.7, 0.22, 520], [2.7, 0.14, 400]]) { const y = filter(dry.slice(), 'lp', f * K); mix(shore, y, g, t / K); mix(out, y, g * 0.5, t / K); }
  return done(up(mix(out, reverb(mix(shore, dry, 0.4), { t60: 3 / K, sec, size: 2 / K, damp: 0.45, pre: 0.08 / K })[0], 0.4), K));
}

// Knarzen ist Ruckgleiten: haften, losreißen, wieder haften. Der Ton kommt aus der Aufnahme und wandert, die Rucke zerhacken ihn. rate(q) = Rucke je Sekunde (über 30 klingt es nach Telefon)
function jerk(x, r, rate) {
  let next = 0, g = 0, a = 1;
  const d = Math.exp(-Z / (0.016 * SR));
  for (let i = 0; i < x.length; i++) { if (i >= next) { const gap = range(r, 0.6, 1.5) * (r() < 0.12 ? 2 : 1) / rate(i / x.length); next = i + gap / Z * SR; a = range(r, 0.6, 1); g = a; } x[i] *= 0.12 + 0.88 * g; g *= d; }
  return x;
}
const bow = (lo, hi) => (q) => lo + (hi - lo) * Math.sin(Math.PI * Math.min(1, q * 1.05));
// 0 Stahlseil unter Zug, 1 Leine am Poller, 2 Containertür im Wind
const CREAKS = [
  (r) => jerk(shape(rec('trosse', (t) => 0.4 + 0.06 * Math.sin(t * 2.1), { sec: 2 }), [[0, 0.2], [0.4, 1], [1.3, 1], [2, 0]]), r, bow(7, 30)),
  (r) => jerk(rec('knarz', (t) => 0.36 + 0.12 * Math.sin(t * 2)), r, bow(7, 24)),
  (r) => jerk(rec('gatter', (t) => 0.42 + 0.14 * Math.sin(t * 1.3)), r, bow(8, 26)),
];
const creak = (v) => away(CREAKS[v](rng(v + 40)), { lp: [2000, 2200, 1700][v], sec: 1, hall: 0.3, t60: 1.2, seed: v + 20 });

// Containergreifer: setzt auf, meist drei Ecken nacheinander, die Kette fällt nach. Der leere Kasten klingt in seinen Eigentönen nach, sonst hielte man es für eine ferne Explosion
const steel = (x, rate) => { for (const [hz, g] of [[242, 14], [397, 16], [611, 17], [958, 17], [1420, 14]]) cut(x, 'peak', hz * rate / 0.6, 30, g); return x; };
const slam = (rate) => norm(cut(fade(steel(at(1.8, [[0, 0.9, norm(cut(rec('mine', rate * 1.1, { fade: 0.2 }), 'hp', 200))], [0.012, 0.45, norm(cut(rec('klang', rate, { sec: 1.7, fade: 0.5 }), 'hp', 260))], [0.004, 0.5, rec('riegel', rate * 0.95, { sec: 0.6, fade: 0.3 })]]), rate), 0.01 / Z), 'hp', 170));
const chain = (rate, g) => cut(rec('kette', rate), 'lp', 3600).map((x) => x * g);
const CRANES = [
  () => at(2.4, [[0, 1, slam(0.6)], [0.17, 0.6, slam(0.67)], [0.27, 0.35, slam(0.57)], [0.55, 1, chain(0.42, 0.3)]]),
  () => at(2.9, [[0, 1, chain(0.36, 0.3)], [0.65, 1, chain(0.44, 0.4)], [1.05, 1, slam(0.5)], [1.32, 0.5, slam(0.56)]]),
  () => at(2.6, [[0, 0.6, rec('riegel', 0.62, { from: 0.28 })], [0.62, 1, slam(0.7)], [0.74, 0.5, slam(0.63)]]),
];
const crane = (v) => away(CRANES[v](), { lp: 3000, sec: 1.6, hall: 0.08, t60: 1.8, echo: [[0.19, 0.16], [0.47, 0.08]], seed: v + 30 });

// Rückfahrpiepser eines Staplers, D6. Der Wind trägt ihn mal mehr, mal weniger her
function beep(v) {
  const r = rng(v + 60), many = [5, 3][v], hz = 1174.7 * Z, tone = fade(gen(0.44 / Z, (t) => Math.tanh(1.5 * Math.sin(TAU * hz * t)) + 0.2 * Math.sin(TAU * hz * 3 * t + 1)), 0.006 / Z, 0.012 / Z);
  return away(at(many * 0.95, Array.from({ length: many }, (_, k) => [k * 0.95, range(r, 0.55, 1), tone])), { lp: 2400, hall: 0.4, t60: 1.6, seed: v + 9 });
}

// Vögel im Freibad: Spatzen und ein Fink in den Bäumen. Die letzte Zahl macht alle vier gleich laut
const BIRDS = [['spatz', 0, 1.05, 0.7], ['spatz', 1.1, 1.3, 0.76], ['fink', 0, 1.05, 0.5], ['fink', 1.05, 1.3, 1]];
const sparrow = (v) => { const [name, from, sec, g] = BIRDS[v]; return away(call(name, 0.96, { from, sec, hp: 1300, thr: 0.1 }), { lp: 5200, sec: 0.9, hall: 0.25, t60: 1, echo: [[0.09, 0.2], [0.24, 0.12]], seed: v + 40 }).map((x) => x * g); };
// Sprungbrett: federt nach, dann der Sprung ins Wasser
const board = (v) => away(at(2.9, [[0, 1, cut(rec('brett', [0.58, 0.66][v]), 'lp', 1300)], [[1.15, 1][v], 0.4, shape(cut(rec('platsch', [0.95, 1.1][v], { sec: 1.2, fade: 0.8 }), 'lp', 2600), [[0, 0.3], [0.08, 1], [0.3, 0.7], [1.2, 0, 2]])]]), { lp: 2600, sec: 1, hall: 0.35, t60: 1.4, echo: [[0.11, 0.3], [0.29, 0.15]], seed: v + 50 });
// Bademeister: Trillerpfeife, die Kugel darin zerhackt den Ton
function whistle(v) {
  const r = rng(v + 80), o = [];
  for (const [t0, d] of [[[0, 0.22], [0.36, 0.75]], [[0, 0.16], [0.26, 0.16], [0.52, 0.4]]][v]) {
    let p = 0, q = 0, j = 0;
    const x = svf(noise(d / Z, r), 'bp', 2349 * Z, 3);
    for (let i = 0; i < x.length; i++) { const t = i * Z / SR; j += (r() * 2 - 1 - j) * 0.004; q += (36 + 60 * j) * Z / SR; const w = 0.5 + 0.5 * Math.sin(TAU * q); p += 2349 * (1 - 0.05 * w - 0.12 * Math.exp(-t / 0.012)) * Z / SR; x[i] = (x[i] * 0.6 + Math.sin(TAU * p) + 0.12 * Math.sin(2 * TAU * p)) * (0.3 + 0.7 * w); }
    o.push([t0, 1, fade(x, 0.012 / Z, 0.03 / Z)]);
  }
  return away(at(1.2, o), { lp: 3200, sec: 1.4, hall: 0.4, t60: 1.6, echo: [[0.12, 0.3], [0.31, 0.2], [0.52, 0.1]], seed: v + 61 });
}

/* ------------------------------------------------------- Die Möwe auf der Karte */
// Nah, deshalb in echter Zeit. Ein Flügelschlag ist ein weicher Schwall Luft mit Gefieder darin, ab hört man lauter als auf. beat = n Schläge ab t im Abstand gap, Stärke von g0 bis g1
const cry = (name, rate, { hp = 900, ...o } = {}) => fade(hush(play(name, { rate, fade: 0.03, ...o }), hp, 0.14), 0.006, 0);
function beat(out, r, n, t, gap, g0, g1) {
  const puff = (sec, rate, hz) => { const x = filter(play('fluegel', { rate, sec }), 'hp', 190), y = svf(noise(sec, r), 'bp', (t) => hz * (0.6 + 0.8 * t / sec), 0.8), bell = (i, n) => Math.sin(Math.PI * Math.min(1, i / n) ** 0.7) ** 1.5; for (let i = 0; i < x.length; i++) x[i] = (x[i] * 0.8 + (y[i] ?? 0) * 0.5) * bell(i, x.length); return x; };
  for (let k = 0; k < n; k++, t += gap * range(r, 0.88, 1.14)) {
    const g = (g0 + (g1 - g0) * k / Math.max(1, n - 1)) * range(r, 0.8, 1.1);
    mix(out, puff(gap * 0.75, range(r, 0.75, 0.9), 700), g, t); mix(out, puff(gap * 0.5, range(r, 1.1, 1.3), 1500), g * 0.4, t + gap * 0.52);
  }
  return out;
}
// Getroffen: empörtes Kreischen, halb Möwe, halb Huhn, dazu Geflatter
function hit(v) {
  const o = beat(buf(1.4), rng(v + 90), 5, 0.12, 0.15, 0.28, 0.08), go = (x, g, t = 0) => mix(o, x, g, t);
  if (v) { go(cry('ente', 1.3, { hp: 500 }), 0.8); go(drive(cry('moewe4', 0.72, { from: 0.22 }), 2), 0.9, 0.07); go(cry('ente', 1.45, { hp: 500 }), 0.55, 0.55); go(cry('ente', 1.35, { hp: 500 }), 0.4, 0.7); }
  else { go(drive(cry('moewe3', (t) => 1.4 - 0.5 * t, { from: 0.29, sec: 0.32 }), 2), 0.8); go(cry('huhn', 1.3, { hp: 500 }), 0.8, 0.05); go(cry('huhn', 1.6, { hp: 500, sec: 0.12 }), 0.5, 0.48); go(cry('huhn', 1.5, { hp: 500, sec: 0.12 }), 0.4, 0.64); }
  return done(v ? o : drive(norm(o), 1.8)).map((x) => x * [1, 0.75][v]);
}
// Aufgescheucht: erst Strampeln, dann gleichmäßige Schläge, die sich entfernen
function flee(v) {
  const r = rng(v + 95), o = beat(beat(buf(2.2), r, 3, 0, 0.13, 0.7, 0.9), r, [8, 7][v], 0.4, [0.19, 0.21][v], 1, 0.08);
  return done(mix(o, v ? cry('ente', 1.5, { hp: 700 }) : cry('moewe3', 1.15, { from: 0.4, sec: 0.16 }), 0.5, 0.04));
}
// Etwas fällt: winziges Pfeifen von D7 nach D6, das sich entfernt
const drop = () => { const x = gen(0.62, (t) => Math.sin(TAU * (2349 * t - 947 * t * t))); return done(env(mix(x, svf(noise(0.62, rng(4)), 'bp', (t) => 2349 - 1894 * t, 6), 0.4), [[0, 0], [0.02, 1], [0.4, 0.6], [0.62, 0]])); };
// Klecks auf den Kopf: nasser Platsch, dumpfer Aufschlag, ein Tropfen hinterher
const splat = (v) => done(at(0.6 * Z, [[0, 1, play(v ? 'matsch3' : 'matsch5', { rate: [0.8, 0.72][v] })], [0, 0.7, gen(0.12, (t) => Math.sin(TAU * (170 * t + 500 * t * t)) * Math.exp(-t / 0.035))], [[0.24, 0.3][v] * Z, 0.25, play('tropf', { rate: [1.1, 0.9][v] })]])).map((x) => x * [1, 0.7][v]);
const miss = () => done(filter(play('matsch5', { rate: 1.2 }), 'hp', 350));

// Nur die Schleifen sind Stereo, der Rest kommt von einem Ort und wird beim Abspielen geortet
export const AMBIENT = {
  'amb.harbour': { n: 1, gain: 0.049, loop: true, make: harbour },
  'amb.pool': { n: 1, gain: 0.054, loop: true, make: pool },
  'amb.open': { n: 1, gain: 0.066, loop: true, make: open },
  'amb.gull': { n: 4, gain: 0.06, make: gull },
  'amb.horn': { n: 2, gain: 0.068, make: horn },
  'amb.creak': { n: 3, gain: 0.065, make: creak },
  'amb.crane': { n: 3, gain: 0.065, make: crane },
  'amb.beep': { n: 2, gain: 0.0155, make: beep },
  'amb.sparrow': { n: 4, gain: 0.056, make: sparrow },
  'amb.board': { n: 2, gain: 0.08, make: board },
  'amb.whistle': { n: 2, gain: 0.022, make: whistle },
  'bird.hit': { n: 2, gain: 0.205, make: hit },
  'bird.flee': { n: 2, gain: 0.32, make: flee },
  'bird.drop': { n: 1, gain: 0.1, make: drop },
  'bird.splat': { n: 2, gain: 0.36, make: splat },
  'bird.miss': { n: 1, gain: 0.5, make: miss },
};
