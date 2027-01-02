// Klangbilder in der Stadt und drinnen: Bahnhof, Nachtschicht, Kinderzimmer, Neonwelle, dazu was dort an einem Ort klingt oder vorbeifährt. Welche Karte was davon spielt, steht in places.js.
// Gebaut wie ambient.js: Schleifen entstehen im Kreis und haben keine Naht, gerechnet wird im Zeitraffer. Was einen Ton hat, steht in D-Dur-Pentatonik (D E Fis A H).
import { SR, rng, range, len, buf, noise, env, fade, filter, svf, mix, reverb, norm, trim, drive } from './dsp.js';
import { tape } from './tape.js';
import { TAPES } from './data/stadt.js';
// Diese beiden Pakete lädt list.js ohnehin, hier kosten sie nichts: Ferne, Wellen, Eisen, Flügel und Vögel vom Hafen, Druckluft und Blech von den Bewegungen
import { TAPES as HAFEN } from './data/ambient.js';
import { TAPES as WEGE } from './data/moves.js';

const play = tape({ ...WEGE, ...HAFEN, ...TAPES }), TAU = Math.PI * 2, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const penta = (k, base = 146.832) => base * 2 ** (Math.floor(k / 5) + [0, 2, 4, 7, 9][(k % 5 + 5) % 5] / 12); // 0 = D3, 1 = E3, 2 = Fis3, 3 = A3, 4 = H3, 5 = D4 ...

/* ------------------------------------------- Werkzeug, wie in ambient.js */
// Alles rechnet K-mal so schnell und so hoch, up streckt am Ende wieder. Der Kreis stimmt auch dort, das Ende sieht den Anfang
const taps = new Map(), sinc = (d, H) => (d ? Math.sin(Math.PI * d) / (Math.PI * d) : 1) * (0.5 + 0.5 * Math.cos(Math.PI * d / H));
// K-mal so viele Werte: Die vorhandenen bleiben stehen, dazwischen kommt ein gefensterter Sinc aus 2H Nachbarn. Vierfach geht in zwei Schritten, der zweite hat es leicht
function up(x, K, H = 9) {
  if (K === 4) return up(up(x, 2), 2, 5);
  const n = x.length, o = new Float32Array(n * K), y = new Float32Array(n + 2 * H), key = K * 100 + H;
  if (!taps.has(key)) taps.set(key, Array.from({ length: K - 1 }, (_, p) => { const t = Float64Array.from({ length: 2 * H }, (_, i) => sinc(i - H + 1 - (p + 1) / K, H)), sum = t.reduce((a, b) => a + b); return t.map((v) => v / sum); }));
  y.set(x.subarray(n - H)); y.set(x, H); y.set(x.subarray(0, H), n + H);
  for (let i = 0; i < n; i++) o[i * K] = x[i];
  taps.get(key).forEach((t, p) => { const m = 2 * H; for (let i = 0, j = p + 1; i < n; i++, j += K) { let v = 0; for (let k = 0; k < m; k++) v += y[i + k + 1] * t[k]; o[j] = v; } });
  return o;
}
const wrap = (out, x, g, at) => { const n = out.length; for (let i = 0, j = ((Math.round(at) % n) + n) % n; i < x.length; i++) { out[j] += x[i] * g; if (++j === n) j = 0; } };
const lay = (out, x, g, at, p) => { const a = (clamp(p, -1, 1) + 1) * Math.PI / 4; wrap(out[0], x, g * Math.cos(a), at); wrap(out[1], x, g * Math.sin(a), at); };
const add = (out, x, g) => { for (let i = 0; i < out.length; i++) out[i] += x[i] * g; return out; };
// Schicht mit bekannter Stärke dazu (g = mittlerer Pegel), egal wie laut sie ankommt
const loud = (x) => { let e = 0; for (let i = 0; i < x.length; i++) e += x[i] * x[i]; return Math.sqrt(e / x.length) || 1; }, put = (out, x, g) => add(out, x, g / loud(x));
const drift = (r, n, lo, hi) => { const v = Array.from({ length: n }, () => range(r, lo, hi)); return (u) => { u = (u % 1 + 1) % 1 * n; const i = Math.floor(u), x = u - i; return v[i % n] + (v[(i + 1) % n] - v[i % n]) * x * x * (3 - 2 * x); }; };
const swing = (x, f) => { const n = x.length; for (let i = 0, a = f(0); i < n; i += 64) { const b = f((i + 64) / n), d = (b - a) / 64; for (let j = 0, m = Math.min(64, n - i); j < m; j++) x[i + j] *= a + d * j; a = b; } return x; };
// Filter mit Anlauf aus dem eigenen Ende
function round(x, fn) {
  const n = x.length, pre = Math.min(n, 5000), y = new Float32Array(n + pre);
  y.set(x.subarray(n - pre)); y.set(x, pre);
  return fn(y, (t) => (t * SR - pre) / n).subarray(pre);
}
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
// Langsame Schwankungen zum Teil ausgleichen (k = 1: ganz), sonst erkennt man die lauten Stellen nach ein paar Runden wieder
function even(out, k) {
  const n = out[0].length, N = 72, e = new Float64Array(N);
  for (const x of out) { let low = 0; for (let i = 0; i < n; i++) { low += (x[i] - low) * 0.11; const v = x[i] - low; e[Math.floor(i / n * N)] += v * v; } }
  const soft = e.map((_, i) => { let s = 0; for (let j = -3; j <= 3; j++) s += e[(i + j + N) % N]; return s / 7; }), mid = soft.reduce((a, b) => a + b) / N;
  const g = soft.map((v) => (mid / v) ** (k / 2)), f = (u) => { u = ((u % 1 + 1) % 1) * N - 0.5; const i = Math.floor(u), q = u - i; return g[(i + N) % N] * (1 - q) + g[(i + 1) % N] * q; };
  for (const x of out) swing(x, f);
  return out;
}
const finish = (out, K, lo, hi, k = 0.8) => { out = out.map((x) => round(x, (q) => filter(filter(q, 'hp', lo * K), 'lp', hi * K, 0.6))); return norm((k ? even(out, k) : out).map((x) => up(x, K)), 0.95); };
const pair = (n) => [new Float32Array(n), new Float32Array(n)];
// Eine Schicht für beide Ohren: rechts läuft sie eine halbe Runde versetzt, das ist so gut wie eine zweite. Liefert eine Kopie
const side = (x, c) => { const n = x.length, k = c * (n >> 1), o = new Float32Array(n); o.set(x.subarray(k)); o.set(x.subarray(0, k), n - k); return o; };
// Dauertöne im Kreis: [[Hz, Stärke], ...] auf ganze Schwingungen je Runde gerundet, S = Sekunden der Runde
function tones(n, S, list, r) {
  const o = new Float32Array(n), m = n >> 1; // gerechnet wird jeder zweite Wert, der dazwischen ist die Mitte. Für tiefe Töne reicht das
  for (const [f, g] of list) {
    const w = TAU * Math.round(f * S) / m, c = Math.cos(w), s = Math.sin(w), p = r() * TAU;
    let a = Math.cos(p) * g, b = Math.sin(p) * g;
    for (let i = 0; i < m; i++) { o[2 * i] += b; const t = a * c - b * s; b = a * s + b * c; a = t; }
  }
  for (let i = 1; i < n; i += 2) o[i] = (o[i - 1] + o[(i + 1) % n]) / 2;
  return o;
}
// Teiltöne, die einzeln verklingen: [[Hz, Abklingzeit, Stärke], ...]. Wie modal in dsp.js, nur schneller, und der Anschlag darf weich sein
function bars(sec, list, strike = 0.001) {
  const o = buf(sec);
  for (const [f, tau, g] of list) {
    if (f > SR * 0.46) continue;
    const w = TAU * f / SR, d = Math.exp(-1 / (tau * SR)), c = Math.cos(w) * d, s = Math.sin(w) * d, m = Math.min(o.length, len(tau * 9)), up = strike * SR;
    let a = g, b = 0; const soft = m < o.length ? 0 : m * 0.8;
    for (let i = 0; i < m; i++) { o[i] += i < up ? b * i / up : soft && i > soft ? b * (m - i) / (m - soft) : b; const t = a * c - b * s; b = a * s + b * c; a = t; }
  }
  return o;
}

// Rauschen der Ferne: deep = Tempo der Aufnahme, lid = ab wo sie dumpf wird, wind = Luft darüber, die zwischen from und to hin und her wandert
function distance(n, K, r, { deep = 0.8, lid = 500, hum = 1, wind = 0.4, from = 300, to = 700 } = {}) {
  const x = play('ferne', { rate: deep * K }), air = weave(x, n, r, 2.4 / K), low = round(weave(x, n, r, 3.2 / K), (q) => filter(q, 'high', lid * K, 0.6, -12));
  const a = round(air.slice(), (q) => filter(q, 'bp', from * K, 0.9)), b = round(air, (q) => filter(q, 'bp', to * K, 0.9));
  return [0, 1].map((c) => {
    const v = drift(r, 6, 0, 1), o = new Float32Array(n);
    put(o, swing(side(low, c), drift(r, 5, 0.7, 1)), hum);
    put(o, swing(side(a, c), (u) => 0.2 + 0.8 * v(u)), wind);
    return put(o, swing(side(b, c), (u) => 1 - 0.8 * v(u)), wind * 0.8);
  });
}
// Was hallt, kommt nur als Nachhall an, wieder im Kreis: hits = [[Aufnahme, Tempo, Stärke], ...], many davon über die Runde verstreut
function clatter(x, K, r, hits, many, lp) {
  for (let k = 0; k < many; k++) { const [name, rate, g] = hits[k % hits.length]; wrap(x, filter(play(name, { rate: rate * range(r, 0.92, 1.08) * K, sec: 1.2 / K, fade: 0.3 / K }), 'lp', lp * K), g * range(r, 0.6, 1), (k + r() * 0.8) * x.length / many); }
}
function hall(x, K, S, t60, damp = 0.35) {
  const out = pair(x.length); reverb(x, { t60: t60 / K, sec: (S + t60) / K, size: 1.6 / K, damp, pre: 0.05 / K }).forEach((h, c) => wrap(out[c], h, 1, 0)); return out;
}

// Rollkoffer: zwei harte Räder auf Fliesen. Acht Fugen in der Sekunde und ein durchgehendes Rollen, so hält es niemand für Schritte
function rolling(sec, K, r, gap) {
  const x = noise(sec / K, r), hit = buf(sec / K); let low = 0;
  for (let i = 0; i < x.length; i++) { low += (r() * 2 - 1 - low) * 0.006 * K; x[i] *= 0.3 + Math.min(1.4, Math.abs(low) * 14); }
  for (let t = 0.02; t < sec - 0.1; t += gap * range(r, 0.94, 1.06)) for (const [d, g] of [[0, 1], [0.021, 0.6]]) mix(hit, bars(0.05 / K, [[range(r, 950, 1300) * K, 0.004 / K, 1], [430 * K, 0.009 / K, 0.9], [2300 * K, 0.002 / K, 0.6]], 0.0002), g * range(r, 1.6, 3.4), (t + d) / K);
  filter(filter(filter(x, 'hp', 260 * K), 'peak', 480 * K, 1.8, 7), 'high', 1500 * K, 0.6, -9);
  return norm(env(mix(x, hit), [[0, 0], [sec * 0.4 / K, 1], [sec * 0.6 / K, 0.9], [sec / K, 0]]));
}

/* ---------------------------------------------------------- Dauerschleifen */
// Große Bahnhofshalle: Stimmen, von denen nur der Hall bleibt, darin mal ein Klappern oder ein Koffer, die Oberleitung summt, tief unten rumpelt es
function station() {
  const K = 4, S = 24, n = len(S / K), r = rng(21), at = (s) => s / K * SR, out = distance(n, K, r, { deep: 0.55, lid: 240, hum: 0.12, wind: 0.02, from: 260, to: 420 }), room = new Float32Array(n);
  put(room, swing(round(weave(play('menge', { rate: 0.82 * K }), n, r, 1.3 / K, 4), (q) => filter(filter(q, 'hp', 330 * K), 'high', 1500 * K, 0.6, -5)), drift(r, 9, 0.45, 1)), 0.1);
  clatter(room, K, r, [['klang', 0.42, 0.8], ['riegel', 0.55, 0.5], ['stoss2', 0.7, 0.6], ['klang', 0.7, 0.45], ['gatter', 0.5, 0.45], ['stoss3', 0.6, 0.5], ['klang', 0.55, 0.6]], 11, 1900);
  for (const [t, sec, gap, g] of [[3.5, 5, 0.12, 0.16], [15, 6, 0.128, 0.12]]) wrap(room, rolling(sec, K, r, gap), g, at(t));
  const wet = hall(room, K, S, 3.4), hiss = round(noise(n / SR, r), (q) => filter(filter(q, 'hp', 1300 * K), 'lp', 3000 * K, 0.5));
  out.forEach((o, c) => {
    put(o, wet[c], 0.032);
    // Oberleitung: Obertöne von D, dazu ein Britzeln im Takt des Netzes
    put(o, swing(tones(n, S, [[73.4, 1], [110.1, 0.7], [146.8, 0.8], [183.5, 0.25], [220.2, 0.7], [293.7, 0.45], [330.4, 0.18], [440.5, 0.25]], r), drift(r, 5, 0.65, 1)), 0.05);
    const live = drift(r, 11, 0.2, 1), m = 73.4 * S; let q = 0;
    for (let i = 0; i < n; i++) { if (!(i & 63)) q = live(i / n + c * 0.5); o[i] += hiss[(i + c * 7919) % n] * q * (0.35 + 0.65 * Math.max(0, Math.sin(TAU * m * i / n))) * 0.009; }
  });
  return finish(out, K, 60, 5200, 0.7);
}

// Über den Dächern bei Nacht: tief unten die Stadt, alle paar Sekunden zieht ein Auto durch die Straße, nebenan läuft ein Lüfter
function night() {
  const K = 4, S = 22, n = len(S / K), r = rng(44), at = (s) => s / K * SR, out = distance(n, K, r, { deep: 0.62, lid: 300, hum: 0.1, wind: 0.02, from: 260, to: 460 }), wet = new Float32Array(n), cars = [[0.74, 2.4], [0.92, 1.7]].map(([rate, mid]) => play('auto', { rate: (t) => rate * K * (1 - 0.045 * Math.tanh((t * K - mid) / 0.45)), sec: mid * 2.1 / K }));
  // [ab, welches, Stärke, von links nach rechts oder zurück, wie hell]. Der Ton fällt, sobald der Wagen vorbei ist, sonst klänge es nach Brandung
  for (const [t, a, g, way, lid] of [[0.3, 0, 0.055, 1, 1500], [3.2, 1, 0.035, -1, 900], [6, 0, 0.045, -1, 1100], [8.7, 1, 0.055, 1, 1900], [10.1, 0, 0.04, -1, 1000], [14.6, 1, 0.04, 1, 1300], [16, 0, 0.055, -1, 1600], [19.4, 1, 0.038, 1, 1200]]) {
    const x = filter(cars[a].slice(), 'lp', lid * K, 0.6), m = x.length, tire = noise(m / SR, r), k = g / loud(x); filter(filter(tire, 'hp', 700 * K), 'lp', lid * K); add(x, tire, 0.4);
    for (let i = 0; i < m; i++) { const u = (i / m - 0.48) / 0.17; x[i] *= Math.sin(Math.PI * i / m) / (1 + u * u); }
    out.forEach((o, c) => wrap(o, swing(x.slice(), (u) => Math.cos((way * (c ? -1 : 1) > 0 ? u : 1 - u) * 1.15 + 0.2)), k, at(t))); wrap(wet, x, k, at(t));
  }
  clatter(wet, K, r, [['klang', 0.42, 0.25], ['gatter', 0.4, 0.2], ['riegel', 0.45, 0.2]], 5, 900);
  const far = hall(wet, K, S, 2.6), vent = round(weave(play('pumpe', { rate: 0.8 * K }), n, r, 1 / K), (q) => filter(filter(q, 'hp', 90 * K), 'lp', 900 * K));
  out.forEach((o, c) => {
    put(o, far[c], 0.02);
    put(o, swing(side(vent, c), drift(r, 5, 0.75, 1)), c ? 0.014 : 0.03); // steht links
    put(o, swing(tones(n, S, [[110, 1], [220, 0.6], [330, 0.25], [440, 0.12]], r), drift(r, 6, 0.6, 1)), c ? 0.006 : 0.016);
  });
  return finish(out, K, 45, 4600, 0.3);
}

// Kinderzimmer, sehr still: hinter der Wand brummt der Kühlschrank, die Heizung gluckert, draußen ist irgendwo eine Straße
function nursery() {
  const K = 4, S = 20, n = len(S / K), r = rng(63), at = (s) => s / K * SR, out = distance(n, K, r, { deep: 0.55, lid: 180, hum: 0.022, wind: 0.008, from: 240, to: 420 });
  const hum = swing(tones(n, S, [[55, 0.6], [110, 1], [165, 0.12], [220, 0.42], [330, 0.12], [440, 0.05]], r), drift(r, 5, 0.75, 1));
  out.forEach((o, c) => {
    put(o, hum, c ? 0.028 : 0.038);
    put(o, swing(round(noise(n / SR, r), (q) => filter(filter(q, 'hp', 150 * K), 'lp', 480 * K)), drift(r, 6, 0.75, 1)), 0.013); // die Luft im Zimmer
  });
  for (let k = 0; k < 9; k++) lay(out, filter(fade(play('gluck', { rate: range(r, 0.45, 0.66) * K, from: range(r, 0, 1.9), sec: range(r, 0.4, 0.9) / K, fade: 0.25 / K }), 0.08 / K, 0), 'lp', 700 * K), range(r, 0.05, 0.1), at((k + r() * 0.8) * S / 9), range(r, 0.2, 0.7));
  return finish(out, K, 45, 5000, 0.3);
}

// Strand an der Küstenstraße: lange Brandung, warmer Wind in den Palmen, tief darunter D und A, als hätte jemand den Synthesizer angelassen
function beach() {
  const K = 3, S = 27, n = len(S / K), r = rng(80), at = (s) => s / K * SR, out = pair(n), swell = new Float32Array(n), sea = pair(n);
  // Jede Welle rollt an, bricht und zieht sich zurück: [ab, Aufnahme, Tempo, Stärke, Ort]
  for (const [t, name, rate, g, p] of [[0, 'welle1', 0.44, 1, -0.35], [5.8, 'welle3', 0.4, 0.6, 0.5], [9.6, 'welle4', 0.42, 1, 0.25], [15.6, 'welle1', 0.52, 0.55, -0.5], [19, 'welle3', 0.32, 0.95, -0.1]]) {
    const x = filter(play(name, { rate: rate * K, fade: 1.6 / K }), 'hp', 80 * K); fade(x, 1 / K, 0);
    lay(sea, x, g * 0.12 / loud(x), at(t), p);
  }
  for (let i = 0, e = 0, b = 0, d = Math.exp(-K / (0.9 * SR)); i < 2 * n; i++) { const a = Math.abs(sea[0][i % n]) + Math.abs(sea[1][i % n]); e = a > e ? e + (a - e) * 0.0008 : e * d; b += (e - b) * 0.0012; if (i >= n) swell[i - n] = b; }
  const gust = drift(r, 6, 0.3, 1), bed = round(weave(play('welle1', { rate: 0.6 * K }), n, r, 2.4 / K, 3), (q) => filter(filter(q, 'hp', 140 * K), 'high', 1200 * K, 0.6, -5));
  const foam = round(weave(play('rauschen', { rate: 0.75 * K }), n, r, 0.8 / K, 3), (q) => filter(q, 'hp', 1500 * K)), leaf = round(weave(play('laub', { rate: 0.6 * K }), n, r, 1 / K, 4), (q) => filter(filter(q, 'hp', 500 * K), 'lp', 3200 * K));
  sea.forEach((s, c) => {
    const o = out[c]; add(o, s, 1);
    put(o, side(bed, c), 0.018);
    // Schaum: folgt jeder Welle und zischt noch, wenn sie schon zurückläuft
    const fizz = side(foam, c), k = 0.26 / loud(fizz), late = n - Math.round(at(0.5 + c * 0.06));
    for (let i = 0; i < n; i++) o[i] += fizz[i] * k * swell[(i + late) % n];
    put(o, swing(side(leaf, c), (u) => gust(u - c * 0.03)), 0.007);
    // Zwei fast gleiche Töne schweben langsam gegeneinander
    put(o, swing(tones(n, S, [[73.4, 1], [73.55, 0.9], [110, 0.7], [109.85, 0.6], [146.8, 0.5], [147.05, 0.5], [220, 0.22], [220.3, 0.2], [293.7, 0.12], [294.1, 0.12], [370, 0.05]], r), drift(r, 5, 0.6, 1)), 0.036);
  });
  return finish(out, K, 45, 7200, 0.45);
}

/* ------------------------------------------ An einem Ort: Mono, trocken, nah */
const one = (x, K, lo, hi, k) => finish([x], K, lo, hi, k)[0];
// Leuchtröhre: zündet hundertzehnmal in der Sekunde neu (A2, das passt zur Musik, echte Netze liegen einen Hauch tiefer). Zweimal je Runde flackert sie
function neon() {
  const K = 2, S = 15, n = len(S / K), r = rng(3), x = new Float32Array(n), f = 110 * S, live = drift(r, 13, 0.75, 1), off = [[4.02, 4.09], [4.16, 4.2], [4.34, 4.43], [11.71, 11.75]];
  let spark = 0, low = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n, p = u * f % 1, s = Math.sin(Math.PI * p), t = u * S;
    let on = live(u); for (const [a, b] of off) if (t > a && t < b) on *= 0.06; else if (t >= b && t < b + 0.35) on *= 1 + 0.9 * Math.exp((b - t) / 0.07);
    if (r() < 26 * K / SR) spark = r() ** 3 * 0.9; spark *= 0.986;
    const w = r() * 2 - 1; low += (on - low) * 0.02;
    x[i] = ((s - 0.637) * 0.55 + Math.exp(-p * 22) * (0.75 + 0.25 * w) + 0.05 * w) * low + spark * w * 0.35 * low;
  }
  for (const [, b] of off) wrap(x, bars(0.2 / K, [[1890 * K, 0.03 / K, 0.5], [3120 * K, 0.02 / K, 0.35], [5230 * K, 0.012 / K, 0.2]], 0.0004), 0.5, b / K * SR); // die Röhre pingt beim Zünden
  return one(round(x, (q) => filter(filter(filter(q, 'peak', 880 * K, 1.2, 5), 'peak', 2350 * K, 1.4, 6), 'high', 5200 * K, 0.6, -8)), K, 85, 9500, 0);
}
// Lüfter: Luftstrom, darin der Ton der Flügel (A2) und eine leichte Unwucht
function fan() {
  const K = 2, S = 6, n = len(S / K), r = rng(12), x = new Float32Array(n), turn = 22 * S, wob = (u) => 1 + 0.1 * Math.sin(TAU * turn * u) + 0.05 * Math.sin(TAU * 2 * turn * u + 1);
  put(x, round(weave(play('pumpe', { rate: 1.35 * K }), n, r, 0.8 / K, 3), (q) => filter(q, 'hp', 90 * K)), 0.1);
  put(x, tones(n, S, [[110, 1], [220, 0.55], [330, 0.4], [440, 0.2], [550, 0.13], [660, 0.1], [880, 0.05]], r), 0.055);
  const air = round(noise(n / SR, r), (q) => filter(filter(filter(q, 'bp', 760 * K, 0.5), 'lp', 3600 * K), 'hp', 250 * K)), a = loud(air);
  for (let i = 0; i < n; i++) { const u = i / n; x[i] = (x[i] + air[i] / a * 0.06 * (1 + 0.35 * Math.sin(TAU * 110 * S * u))) * wob(u); }
  return one(x, K, 70, 7000);
}
// Getränkeautomat: Verdichter und Trafo, ab und zu klirrt leise eine Flasche mit
function fridge() {
  const K = 2, S = 8, n = len(S / K), r = rng(18), x = new Float32Array(n);
  put(x, round(weave(play('kuehl', { rate: 1.1 * K }), n, r, 1.2 / K, 2), (q) => filter(filter(filter(filter(q, 'notch', 110 * K, 1.2), 'notch', 220 * K, 2), 'hp', 70 * K), 'high', 700 * K, 0.6, 3)), 0.05);
  put(x, swing(tones(n, S, [[110, 1], [220, 0.8], [330, 0.3], [440, 0.34], [660, 0.14], [880, 0.08], [1320, 0.04]], r), drift(r, 5, 0.8, 1)), 0.08);
  put(x, round(noise(n / SR, r), (q) => filter(filter(q, 'hp', 900 * K), 'lp', 3000 * K)), 0.008);
  for (let k = 0; k < 9; k++) { const f = range(r, 1900, 3300), t = [0.9, 0.98, 1.09, 3.6, 3.66, 5.9, 6.0, 6.07, 6.2][k]; wrap(x, bars(0.25 / K, [[f * K, 0.05 / K, 1], [f * 2.31 * K, 0.025 / K, 0.5]], 0.0008), range(r, 0.006, 0.013), t / K * SR); }
  return one(x, K, 60, 7500, 0.5);
}
// Garküche: es brutzelt, spritzt und zischt, darunter faucht die Gasflamme
function sizzle() {
  const K = 1, S = 7, n = len(S), r = rng(25), x = new Float32Array(n), hot = play('brutzel'), pop = play('spritz', { rate: 0.9 }), stir = drift(r, 9, 0.45, 1);
  put(x, swing(weave(hot, n, r, 0.5, 3), stir), 0.1);
  for (let k = 0; k < 46; k++) { const w = len(range(r, 0.03, 0.09)), a = Math.floor(r() * (pop.length - w)); wrap(x, env(pop.slice(a, a + w), [[0, 0], [0.002, 1], [w / SR, 0, 2.5]]), range(r, 0.1, 0.5) ** 1.6, r() * n); }
  put(x, swing(round(noise(S, r), (q) => filter(filter(q, 'lp', 260), 'hp', 70)), drift(r, 14, 0.5, 1)), 0.035);
  return one(x, K, 80, 11000, 0.6);
}
// Große Standuhr: ein Schlag je Sekunde, tick und tack im Wechsel. Tief und hölzern, damit niemand sie für den Wecker am Eilpaket hält
function clock() {
  const K = 2, S = 8, n = len(S / K), r = rng(9), x = new Float32Array(n);
  for (let k = 0; k < 8; k++) {
    const odd = k % 2, beat = play('uhr', { rate: (odd ? 0.5 : 0.57) * range(r, 0.985, 1.015) * K, from: 0.25, sec: 0.42 / K, fade: 0.2 / K }), pre = play('uhr', { rate: 0.6 * K, sec: 0.14 / K, fade: 0.08 / K }), t = (k + 0.05) / K * SR;
    filter(filter(beat, 'lp', 1500 * K), 'peak', (odd ? 235 : 290) * K, 1.4, 8); filter(pre, 'lp', 1100 * K);
    wrap(x, norm(beat), odd ? 0.9 : 0.8, t); wrap(x, pre, 0.1, t - 0.12 / K * SR);
    wrap(x, bars(0.5 / K, [[(odd ? penta(0) : penta(1)) * K, 0.07 / K, 0.5], [(odd ? 233 : 262) * K, 0.05 / K, 0.35], [(odd ? 402 : 455) * K, 0.03 / K, 0.2]], 0.003), 0.7, t); // der Kasten schwingt mit
  }
  return one(x, K, 60, 3200, 0);
}
// Spieluhr: Zähne eines Stahlkamms. Der erste Oberton liegt gut zweieinhalb Oktaven höher, das macht das Gläserne
const tooth = (f, K, sec = 1.6) => bars(sec / K, [[f * K, 0.5 * (600 / f) ** 0.4 / K, 1], [f * 2.003 * K, 0.18 / K, 0.1], [f * 6.27 * K, 0.07 / K, 0.16], [f * 9.4 * K, 0.02 / K, 0.06]], 0.0006);
// Die Melodie hüpft: tiefer Ton, hoher Ton, dazwischen. Dreivierteltakt, acht Takte. [Schlag, Ton nach penta]
const HOPSER = [[0, 10], [1, 13], [2, 12], [3, 11], [4, 14], [5, 13], [6, 12], [7, 15], [8, 14], [9, 13], [11, 16], [12, 14], [13, 12], [14, 13], [15, 11], [16, 13], [17, 12], [18, 10], [19, 11], [20, 12], [21, 11], [22.5, 13]];
const BASS = [[0, 5], [3, 8], [6, 9], [9, 5], [12, 9], [15, 8], [18, 5], [21, 8]];
function box() {
  const K = 2, beat = 0.6, S = 24 * beat, n = len(S / K), r = rng(71), x = new Float32Array(n), put1 = ([b, k], g) => wrap(x, tooth(penta(k), K), g * range(r, 0.8, 1), (b * beat + range(r, 0, 0.02)) / K * SR);
  for (const q of HOPSER) put1(q, 0.8); for (const q of BASS) put1(q, 0.4);
  // Walze und Windflügel surren
  put(x, swing(round(noise(n / SR, r), (q) => filter(filter(q, 'hp', 900 * K), 'lp', 2600 * K)), (u) => 0.7 + 0.3 * Math.sin(TAU * 24 * u * 6)), 0.0035);
  return one(x, K, 180, 9500, 0);
}

/* ----------------------------------------------------- Fahrend: gleichmäßig */
// Einzelne Schienenstöße aus den Aufnahmen: [Aufnahme, ab, Sekunden], abwechselnd leicht und schwer: ta, tam
const JOINTS = [['stoss2', 0.016, 0.17], ['stoss1', 0.132, 0.2], ['stoss3', 0.014, 0.2], ['stoss1', 0.348, 0.17], ['stoss4', 0.014, 0.2], ['stoss3', 0.292, 0.16]];
const joint = (k, rate, K) => { const [name, from, sec] = JOINTS[k % 6]; return norm(play(name, { rate: rate * K, from, sec: sec / rate / K, fade: 0.11 / rate / K })); };
// Zug: Rollen, darunter Druck. An jedem Stoß poltern zwei Drehgestelle mit je zwei Achsen: ta-tam, ta-tam
function train() {
  const K = 2, S = 6, n = len(S / K), r = rng(33), x = new Float32Array(n), many = 5, roll = play('gueter', { rate: 0.95 * K });
  put(x, round(weave(roll, n, r, 1 / K, 3), (q) => filter(filter(q, 'hp', 70 * K), 'high', 1800 * K, 0.6, 3)), 0.075);
  put(x, swing(round(noise(n / SR, r), (q) => filter(filter(q, 'lp', 95 * K), 'hp', 38 * K)), drift(r, 12, 0.6, 1)), 0.06);
  put(x, tones(n, S, [[110, 1], [220, 0.6], [330, 0.35], [440, 0.3], [660, 0.12]], r), 0.012);
  for (let k = 0; k < many; k++) for (const [q, d] of [0, 0.17, 0.47, 0.64].entries()) {
    const y = joint(k * 4 + q, range(r, 0.82, 0.88), K), t = (k * S / many + d + range(r, -0.005, 0.005)) / K * SR, g = (q % 2 ? 0.95 : 0.6) * range(r, 0.9, 1.05);
    wrap(x, y, g, t); wrap(x, bars(0.25 / K, [[72 * K, 0.045 / K, 1]], 0.004), g * 0.4, t);
  }
  return one(x, K, 40, 7500, 0.5);
}
// Auto: Reifen rauschen, der Motor brummt mit 73 Hz (D2) darunter
function car() {
  const K = 2, S = 5, n = len(S / K), r = rng(37), x = new Float32Array(n);
  put(x, round(weave(play('auto', { rate: 1.05 * K }), n, r, 1 / K, 3), (q) => filter(q, 'hp', 60 * K)), 0.09);
  put(x, swing(round(noise(n / SR, r), (q) => filter(filter(filter(q, 'hp', 420 * K), 'peak', 950 * K, 0.9, 6), 'high', 1900 * K, 0.6, -11)), drift(r, 11, 0.8, 1)), 0.07);
  put(x, swing(tones(n, S, [[36.7, 0.35], [73.4, 1], [110.1, 0.4], [146.8, 0.55], [220.2, 0.25], [293.6, 0.2], [440.4, 0.08]], r), drift(r, 8, 0.75, 1)), 0.05);
  return one(x, K, 40, 6500);
}

/* ----------------------------------------------------- Ereignisse in der Ferne */
// Doppelt so schnell gerechnet, was dumpf ist (nichts über 4500 Hz), sogar vierfach. Diese Helfer nehmen echte Sekunden und Hertz
let Z = 2; const quick = (make) => (v) => { Z = 4; try { return make(v); } finally { Z = 2; } };
const rec = (name, rate, { from = 0, sec = 9, fade: f = 0.04 } = {}) => play(name, { rate: typeof rate === 'function' ? (t) => rate(t * Z) * Z : rate * Z, from, sec: sec / Z, fade: f / Z });
const cut = (x, type, hz, ...q) => filter(x, type, hz * Z, ...q), shape = (x, list) => env(x, list.map(([t, ...a]) => [t / Z, ...a]));
const at = (sec, list) => { const o = buf(sec / Z); for (const [t, g, x] of list) mix(o, x, g, t / Z); return o; };
// Die lauteste Achtelsekunde ist bei allen Varianten gleich laut (nach Gehör gewogen), sonst erschrickt man bei der einen und überhört die andere. Spitze höchstens 0,95
function done(x) {
  x = norm(trim(norm(x), 0.002), 0.95);
  const y = filter(filter(x.slice(), 'hp', 60), 'high', 1500, 0.7, 4), w = len(0.125); let top = 0, e = 0;
  for (let i = 0; i < y.length; i++) { e += y[i] * y[i] - (i >= w ? y[i - w] ** 2 : 0); if (e > top) top = e; }
  const g = Math.min(1, 0.24 / Math.sqrt(top / w)); for (let i = 0; i < x.length; i++) x[i] *= g;
  return x;
}
const ring = (sec, list, strike = 0.001) => bars(sec / Z, list.map(([f, t, g]) => [f * Z, t / Z, g]), strike / Z);
const long = (name, rate, sec, r, piece = 1.6) => weave(play(name, { rate: rate * Z }), len(sec / Z), r, piece / Z, 2); // länger als das Band
// Weit weg: Höhen weg, ein paar Rückwürfe, dann verschwimmt alles
function away(x, { lp = 3000, sec = 1.6, hall = 0.35, t60 = 2, echo = [[0.13, 0.26], [0.21, 0.2], [0.37, 0.13]], seed = 3 } = {}) {
  const out = buf(x.length / SR + sec / Z), dull = cut(x.slice(), 'lp', lp * 0.6);
  mix(out, cut(x, 'lp', lp, 0.6));
  for (const [t, g] of echo) mix(out, dull, g, t / Z);
  return done(up(mix(out, reverb(dull, { t60: t60 / Z, sec: out.length / SR, size: 1.6 / Z, damp: 0.4, pre: 0.04 / Z, seed })[0], hall), Z));
}

// Durchsage: Drei-Ton-Gong (A Fis D), dann der Satz aus dem Lautsprecher unter dem Dach. Die Nachbarn den Bahnsteig hinunter kommen später und dumpfer an
function durchsage(v) {
  const word = rec('satz' + (v + 1), 1), T = 1.7, o = buf((T + 2.4) / Z + word.length / SR), chime = buf(3 / Z);
  for (const [t, k] of [[0, 8], [0.42, 7], [0.84, 5]]) mix(chime, ring(2.6, [[penta(k), 0.6, 1], [penta(k) * 2, 0.3, 0.16], [penta(k) * 3.98, 0.14, 0.2]], 0.002), 1, t / Z);
  const pa = cut(cut(cut(cut(mix(mix(buf(o.length / SR), norm(chime), 0.42), word, 1, T / Z), 'hp', 330), 'peak', 1000, 1.6, 2), 'peak', 2600, 1.1, 6), 'lp', 5000);
  drive(norm(pa), 1.6);
  mix(o, pa); for (const [t, g, f] of [[0.075, 0.2, 2600], [0.165, 0.14, 1900], [0.28, 0.09, 1400], [0.42, 0.06, 1000]]) mix(o, cut(pa.slice(), 'lp', f), g, t / Z); // mehr davon, und man versteht die Worte nicht mehr
  return done(up(mix(o, reverb(pa, { t60: 2.6 / Z, sec: o.length / SR, size: 1.6 / Z, damp: 0.5, pre: 0.06 / Z })[0], 0.08), Z));
}
// Ein Zug in der Ferne. 0 und 1 Güterzug rumpelt über Weichen, 2 einer rauscht ohne Halt durch
function freight(v) {
  const r = rng(v + 11);
  if (v === 2) return away(shape(rec('durch', 0.8), [[0, 0], [1.6, 0.8], [2.6, 1], [4, 0.6], [6.1, 0]]), { lp: 2200, sec: 2.2, hall: 0.4, t60: 2.8 });
  const sec = [7.6, 6.6][v], beat = [1.24, 1.02][v], rate = [0.56, 0.64][v], hump = (t) => Math.sin(Math.PI * Math.min(1, t / sec)) ** 1.3, x = long('gueter', rate, sec, r);
  norm(cut(x, 'high', 450, 0.6, -7)); for (let i = 0; i < x.length; i++) x[i] *= 0.45;
  for (let t = 0.5, k = v * 2; t < sec - 0.8; t += beat * range(r, 0.97, 1.03)) for (const d of [0, 0.2, 0.52, 0.71]) mix(x, joint(k++, rate * range(r, 0.92, 1.05), Z), range(r, 0.6, 1), (t + d + range(r, -0.012, 0.012)) / Z);
  for (let i = 0; i < x.length; i++) x[i] *= hump(i * Z / SR);
  return away(x, { lp: 1500, sec: 2.4, hall: 0.4, t60: 3, seed: v + 5 });
}
// Pressluft: eine Bremse löst sich
const BRAKES = [
  () => at(2.6, [[0, 0.7, rec('druck', 0.75)], [0.55, 1, rec('zischen', 0.62, { fade: 0.9 })]]),
  () => at(2.4, [[0, 1, rec('zischen', 0.5, { fade: 1.2 })]]),
  () => at(2.6, [[0, 0.6, rec('druck', 0.9)], [0.3, 0.5, rec('druck', 0.8)], [0.75, 1, rec('zischen', 0.75, { fade: 0.8 })]]),
];
const brake = (v) => away(BRAKES[v](), { lp: 3600, sec: 2, hall: 0.4, t60: 2.4, seed: v + 7 });
// Schienen singen, bevor ein Zug kommt: Im Stahl laufen hohe Töne schneller als tiefe, jeder Schlag von weit her kommt als kleines Piu an. Davon nur ein Glitzern, sonst wäre es eine Laserpistole. Der Rest ist ein Flirren, das anschwillt
function rails(v) {
  const r = rng(v + 31), sec = [4.6, 3.6, 5.2][v], o = buf(sec / Z), swell = (t) => Math.sin(Math.PI * Math.min(1, t / sec) ** 1.5) ** 1.5;
  for (const [k, q, g] of [[15, 60, 1], [18, 80, 0.8], [20, 90, 0.55], [22, 100, 0.35]]) mix(o, norm(svf(noise(sec / Z, r), 'bp', penta(k) * Z, q)), g * 0.22);
  for (let i = 0; i < o.length; i++) o[i] *= swell(i * Z / SR);
  for (let k = 0, many = [15, 11, 18][v]; k < many; k++) {
    const t0 = (k + r()) / many * (sec - 0.4), f1 = range(r, 850, 1300), f0 = range(r, 3200, 5200), tau = range(r, 0.014, 0.026), g = swell(t0) * range(r, 0.08, 0.26);
    const x = buf(0.2 / Z); for (let i = 0; i < x.length; i++) { const t = i * Z / SR; x[i] = Math.sin(TAU * (f1 * t + (f0 - f1) * tau * (1 - Math.exp(-t / tau)))) * Math.exp(-t / 0.035) * Math.min(1, t / 0.002); }
    mix(o, x, g, t0 / Z);
  }
  return away(o, { lp: 4200, sec: 2.2, hall: 0.6, t60: 2.6, echo: [[0.11, 0.3], [0.26, 0.2]], seed: v + 8 });
}
// Tauben unter dem Dach: 0 und 1 flattern auf (doppelt so schnell wie die Möwe), 2 und 3 gurren
function pigeon(v) {
  const r = rng(v + 41);
  if (v < 2) {
    const o = buf(2.4 / Z);
    for (let b = 0; b < [3, 2][v]; b++) for (let k = 0, t = b * range(r, 0.13, 0.3), n = 11 - b * 2; k < n; k++) {
      const gap = range(r, 0.1, 0.118) + k * 0.002, x = rec('fluegel', range(r, 1.35, 1.7), { sec: gap }), g = (1 - k / n) ** 0.7 * range(r, 0.7, 1) * (1 - b * 0.2);
      for (let i = 0; i < x.length; i++) x[i] *= Math.sin(Math.PI * (i / x.length) ** 0.6);
      mix(o, x, g, t / Z); t += gap;
    }
    return away(cut(o, 'hp', 260), { lp: 3400, sec: 1.8, hall: 0.35, t60: 2.4, seed: v + 9 });
  }
  // ruu, gu, guuu, gu: ein fast reiner Ton, am Anfang gerollt. [ab, Dauer, Hz von, Mitte, bis, Rollen]
  const o = buf(3.4 / Z), song = [[0, 0.36, 330, 372, 366, 0.8], [0.44, 0.13, 370, 392, 376, 0], [0.62, 0.62, 372, 440, 368, 0.5], [1.32, 0.2, 370, 372, 330, 0]];
  for (const [start, tune] of v === 2 ? [[0, 1], [1.72, 1.02]] : [[0, 0.9]]) for (const [t0, d, a, b, c, roll] of song) {
    const x = buf(d / Z); let p = 0;
    for (let i = 0; i < x.length; i++) { const u = i / x.length, t = i * Z / SR, f = (u < 0.5 ? a + (b - a) * Math.sin(Math.PI * u) : c + (b - c) * Math.sin(Math.PI * u)) * tune; p += f * Z / SR; x[i] = (Math.sin(TAU * p) + 0.14 * Math.sin(2 * TAU * p) + 0.05 * (r() * 2 - 1)) * Math.sin(Math.PI * u) ** 0.6 * (1 - roll * (1 - u) * (0.5 + 0.5 * Math.sin(TAU * 21 * t))); }
    mix(o, x, d > 0.3 ? 1 : 0.7, (start + t0) / Z);
  }
  return away(o, { lp: 1500, sec: 1.8, hall: 0.35, t60: 2.2, seed: v + 9 });
}
function trolley(v) { return away(rolling([5.2, 4.4, 5.8][v], Z, rng(v + 51), [0.121, 0.134, 0.112][v]), { lp: 2600, sec: 2, hall: 0.35, t60: 2.4, seed: v + 10 }); }
// Eine Lok fährt an. Ihre Stromrichter schalten in Stufen hoch, deshalb singt sie dabei die Tonleiter. Das tun manche wirklich
function loco(v) {
  const r = rng(v + 61), run = [[5, 6, 7, 8, 9, 10, 11, 12], [3, 5, 6, 8, 10, 11]][v], step = [0.3, 0.36][v], sec = run.length * step + 2.2, o = buf(sec / Z); let p = 0, f = penta(run[0]);
  for (let i = 0; i < o.length; i++) {
    const t = i * Z / SR, k = Math.min(run.length - 1, Math.floor(t / step)), goal = penta(run[k]) * (k === run.length - 1 ? 1 + 0.03 * Math.max(0, t - k * step) : 1);
    f += (goal - f) * 0.004; p += f * Z / SR;
    const s = Math.sin(TAU * p); o[i] = (Math.tanh(3 * s) * 0.5 + 0.3 * Math.sin(3 * TAU * p) + 0.2 * Math.sin(5 * TAU * p)) * Math.min(1, t / 0.4) * Math.max(0, 1 - t / sec) ** 0.8;
  }
  mix(o, shape(norm(cut(long('gueter', 0.5, sec, r), 'lp', 260)), [[0, 0], [sec * 0.6, 1], [sec, 0]]), 0.8);
  return away(cut(o, 'hp', 120), { lp: 1500, sec: 2.2, hall: 0.55, t60: 2.8, seed: v + 12 });
}

// Hochbahn zwei Straßen weiter: leichter und schneller als der Güterzug, dazu ein leises Jaulen der Motoren
function metro(v) {
  const r = rng(v + 71), sec = [6, 5.2, 6.6][v], rate = [0.95, 1.08, 0.86][v], x = long('durch', rate, sec, r, 1.8), hump = (t) => Math.sin(Math.PI * Math.min(1, t / sec)) ** 1.6;
  for (let t = 0.6, k = v * 2; t < sec - 0.6; t += [0.72, 0.62, 0.8][v]) for (const d of [0, 0.13, 0.33, 0.46]) mix(x, joint(k++, rate * range(r, 0.85, 1), Z), 0.7 * range(r, 0.6, 1), (t + d) / Z);
  norm(x, 1); let p = 0; const down = v === 1; // fährt an oder bremst
  for (let i = 0; i < x.length; i++) { const t = i * Z / SR, u = t / sec, f = 330 + 260 * (down ? 1 - u : u) ** 0.7; p += f * Z / SR; x[i] = (x[i] + 0.09 * Math.tanh(2 * Math.sin(TAU * p))) * hump(t); }
  return away(x, { lp: 1700, sec: 2, hall: 0.4, t60: 2.2, seed: v + 13 });
}
// Katze auf irgendeinem Dach. 3: Sie bekommt Antwort
const CATS = [() => rec('katze1', 0.94), () => rec('katze2', 0.96), () => rec('katze3', 0.92), () => at(2.7, [[0, 0.9, rec('katze1', 1.06)], [1.35, 0.55, rec('katze3', 1.12)]])];
const cat = (v) => away(fade(cut(CATS[v](), 'hp', 380), 0.05 / Z, 0.05 / Z), { lp: 3000, sec: 1.5, hall: 0.3, t60: 1.6, echo: [[0.16, 0.3], [0.31, 0.2], [0.52, 0.1]], seed: v + 14 });
// Hupen, ein paar Straßen weiter: tut-tut, einmal tief, zwei streiten sich
const HORNS = [() => rec('hupe1', 0.83), () => rec('hupe2', 0.62, { sec: 0.85, fade: 0.06 }), () => at(2.6, [[0, 0.8, rec('hupe1', 0.93)], [1.15, 1, rec('hupe2', 0.7, { sec: 0.62, fade: 0.05 })]])];
const honk = (v) => away(fade(cut(HORNS[v](), 'hp', 300), 0.02 / Z, 0.03 / Z), { lp: 1500, sec: 1.8, hall: 0.55, t60: 2.4, echo: [[0.19, 0.35], [0.36, 0.25], [0.6, 0.14]], seed: v + 15 });
// Martinshorn ganz weit draußen: A und D im Wechsel, eine Quarte. Der Wind trägt es mal mehr, mal weniger her
function siren(v) {
  const r = rng(v + 81), sec = [7.5, 6.4][v], o = buf(sec / Z), blow = drift(r, 6, 0.4, 1), beat = [0.46, 0.5][v]; let p = 0, f = 440;
  for (let i = 0; i < o.length; i++) { const t = i * Z / SR, u = t / sec; f += ((Math.floor(t / beat) % 2 ? 587.33 : 440) * (1 + [0.012, -0.012][v] * (0.5 - u)) - f) * 0.004; p += f * Z / SR; const s = p % 1; o[i] = (s * 2 - 1 + Math.sin(TAU * p)) * blow(u) * Math.sin(Math.PI * u) ** 1.3; }
  return away(cut(cut(o, 'hp', 350), 'peak', 900, 1.2, 5), { lp: 1000, sec: 2.6, hall: 0.8, t60: 3.2, echo: [[0.23, 0.4], [0.47, 0.3], [0.8, 0.2]], seed: v + 16 });
}
// Rollladen: Lamellen rattern herunter, unten schlägt die Leiste auf. 1 fährt hoch und bleibt stecken
function shutter(v) {
  const r = rng(v + 91), o = buf(2.6 / Z), many = [34, 26][v];
  for (let k = 0, t = 0; k < many; k++) {
    const x = rec('blech' + k % 6, range(r, 0.7, 0.85), { from: 0, sec: 0.07, fade: 0.05 }), u = k / many;
    mix(o, norm(cut(x, 'hp', 350)), range(r, 0.35, 0.7) * (v ? 1 - 0.4 * u : 0.6 + 0.4 * u), t / Z); t += (v ? 0.045 + 0.04 * u : 0.068 - 0.03 * u) * range(r, 0.85, 1.15);
  }
  const end = v ? 1.75 : 1.88; mix(o, rec('riegel', 0.75, { from: v ? 0 : 0.2 }), v ? 0.5 : 1, end / Z); if (!v) mix(o, norm(cut(rec('riegel', 0.4, { from: 0.2, sec: 0.5, fade: 0.2 }), 'lp', 300)), 0.7, end / Z);
  return away(o, { lp: 2300, sec: 1.4, hall: 0.35, t60: 1.8, seed: v + 17 });
}

// Die Standuhr im Flur schlägt: zwei, drei oder vier. Zwei Tonstäbe, D und A, durch die geschlossene Tür
function strike(v) {
  const many = v + 2, o = buf((many * 1.35 + 2.6) / Z), rod = (f) => ring(3.6, [[f * 0.5, 1.2, 0.3], [f, 1.1, 1], [f * 1.51, 0.5, 0.22], [f * 2.02, 0.6, 0.4], [f * 2.99, 0.35, 0.22], [f * 4.23, 0.16, 0.12]], 0.003), hi = rod(penta(5)), lo = rod(penta(3));
  for (let k = 0; k < many; k++) { mix(o, hi, 0.8, k * 1.35 / Z); mix(o, lo, 0.7, (k * 1.35 + 0.02) / Z); }
  return away(o, { lp: 1100, sec: 1.6, hall: 0.35, t60: 1.5, echo: [[0.09, 0.2]], seed: v + 18 });
}
// Quietscheente: drücken quiekt, loslassen zieht Luft. Eine Zunge aus Blech, deshalb die vielen Obertöne. [ab, Dauer, Hz von, Mitte, bis, Stärke]
const DUCKS = [[[0, 0.2, 760, 1130, 900, 1], [0.27, 0.13, 1200, 1420, 1100, 0.4]], [[0, 0.13, 800, 1080, 940, 0.9], [0.17, 0.1, 1180, 1350, 1150, 0.35], [0.36, 0.24, 780, 1170, 860, 1], [0.66, 0.15, 1150, 1390, 1000, 0.4]], [[0, 0.42, 640, 980, 610, 1], [0.52, 0.2, 1050, 1240, 880, 0.35]]];
function squeak(v) {
  const r = rng(v + 101), o = buf(1.4 / Z);
  for (const [t0, d, a, b, c, g] of DUCKS[v]) {
    const x = buf(d / Z); let p = 0;
    for (let i = 0; i < x.length; i++) { const u = i / x.length, h = Math.sin(Math.PI * u), f = ((u < 0.5 ? a : c) * (1 - h) + b * h) * (1 + 0.012 * (r() * 2 - 1)); p += f * Z / SR; x[i] = (Math.tanh(5 * Math.sin(TAU * p) + 2) * 0.6 + 0.25 * (r() * 2 - 1)) * h ** 0.4; }
    mix(o, cut(cut(cut(x, 'hp', 600), 'peak', 2300, 2, 9), 'lp', 5200), g, t0 / Z);
  }
  return away(o, { lp: 3600, sec: 0.9, hall: 0.22, t60: 1, echo: [[0.05, 0.2], [0.11, 0.12]], seed: v + 19 });
}
// Eine Spieluhr läuft kurz an und bleibt wieder stehen, immer mit ein paar Tönen aus derselben Melodie. [erster Ton, Anzahl, Sekunden je Schlag]
const TUNES = [[0, 6, 0.42], [6, 5, 0.46], [12, 6, 0.4], [18, 5, 0.5]];
function tune(v) {
  const r = rng(v + 111), [a, n, beat] = TUNES[v], part = HOPSER.slice(a, a + n), o = buf(6 / Z);
  let t = 0; part.forEach(([b, k], i) => { mix(o, tooth(penta(k), Z), range(r, 0.7, 1), t / Z); t += ((part[i + 1]?.[0] ?? b + 1) - b) * beat * (1 + 0.5 * (i / n) ** 3); }); // am Ende geht ihr die Feder aus
  return away(o, { lp: 4200, sec: 1.2, hall: 0.3, t60: 1.3, echo: [[0.06, 0.15]], seed: v + 20 });
}
// Vögel vor dem geschlossenen Fenster
const BIRDS = [['fink', 0, 1.05, 0.92], ['spatz', 0, 1.2, 0.62], ['fink', 1.05, 1.3, 0.85], ['spatz', 1.1, 1.3, 0.58]];
function birds(v) {
  const [name, from, sec, rate] = BIRDS[v], x = norm(cut(cut(rec(name, rate, { from, sec }), 'hp', 900), 'hp', 900)), d = Math.exp(-1 / (0.012 * SR));
  let first = -1; for (let i = 0, e = 0; i < x.length; i++) { const a = Math.abs(x[i]); e = a > e ? a : e * d; if (e < 0.14) x[i] *= (e / 0.14) ** 2; else if (first < 0) first = i; }
  return away(fade(x.slice(Math.max(0, first - len(0.02 / Z))), 0.02 / Z, 0), { lp: 2300, sec: 0.8, hall: 0.18, t60: 0.9, echo: [[0.07, 0.15]], seed: v + 21 });
}
// Ein Erwachsener geht oben durchs Zimmer: langsam, nur Bauch und Diele, nichts über 200 Hz. So kann es kein Gegner sein
const HEEL = [0.03, 0.575, 1.16, 1.715];
function upstairs(v) {
  const r = rng(v + 121), many = [5, 4, 6][v], o = buf((many * 0.84 + 0.8) / Z);
  for (let k = 0; k < many; k++) mix(o, rec('treppe', range(r, 0.78, 0.88), { from: HEEL[(k + v) % 4], sec: 0.5, fade: 0.25 }), (0.65 + 0.35 * Math.sin(Math.PI * (k + 0.7) / many)) * (k % 2 ? 0.85 : 1), k * range(r, 0.8, 0.84) / Z);
  cut(cut(o, 'lp', 130), 'lp', 190);
  if (v !== 1) mix(o, cut(shape(rec('knarz', 0.34, { sec: 1.4 }), [[0, 0], [0.3, 1], [1.4, 0]]), 'lp', 420), 0.05, [1.5, 0, 2.6][v] / Z);
  return away(o, { lp: 420, sec: 0.8, hall: 0.12, t60: 0.7, echo: [], seed: v + 22 });
}
// Murmel: fällt, hüpft immer schneller, rollt aus und stößt an
function marble(v) {
  const r = rng(v + 131), o = buf(4.2 / Z), tick = (f, g, t) => mix(o, ring(0.12, [[f, 0.006, 0.8], [f * 0.43, 0.012, 0.5], [430, 0.018, 0.9], [780, 0.012, 0.5]], 0.0003), g, t / Z), f = [2900, 3300, 2600][v];
  let t = 0, gap = [0.36, 0.28, 0.42][v], g = 1;
  while (gap > 0.022) { tick(f * range(r, 0.97, 1.03), g, t); t += gap; gap *= 0.74; g *= 0.8; }
  const sec = [1.9, 1.5, 2.2][v], x = noise(sec / Z, r); let low = 0;
  for (let i = 0; i < x.length; i++) { const u = i / x.length; low += (r() * 2 - 1 - low) * 0.02; x[i] *= (0.3 + Math.min(1.5, Math.abs(low) * 12)) * (1 - u) ** 1.2 * Math.min(1, u * 12); }
  mix(o, norm(cut(cut(cut(x, 'peak', 620, 3, 12), 'hp', 260), 'lp', 1500)), 0.36, t / Z); tick(f * 0.9, 0.22, t + sec * 0.86);
  return away(o, { lp: 3600, sec: 0.8, hall: 0.2, t60: 0.9, echo: [[0.05, 0.15]], seed: v + 23 });
}

// Eine größere Welle: rollt an, bricht, läuft den Strand hoch
function wave(v) {
  const r = rng(v + 141), [name, rate] = [['welle1', 0.46], ['welle4', 0.44], ['welle3', 0.34]][v], x = norm(cut(rec(name, rate, { fade: 2 }), 'hp', 70)), sec = x.length * Z / SR, o = buf((sec + 1.6) / Z); fade(x, 1 / Z, 0);
  mix(o, x); mix(o, norm(cut(rec('welle1', rate * 0.6, { sec, fade: 2 }), 'lp', 260)), 0.4);
  const fizz = cut(cut(noise(o.length / SR, r), 'hp', 1500), 'high', 3500, 0.6, -6), d = Math.exp(-Z / (0.7 * SR));
  for (let i = 0, e = 0; i < o.length; i++) { const a = Math.abs(o[i]); e = a > e ? e + (a - e) * 0.003 : e * d; o[i] += fizz[i] * e * 0.4; }
  return done(up(fade(cut(o, 'lp', 5200, 0.6), 0, 1 / Z), Z));
}
// Küstenstraße: Einer fährt vorbei. 1 hat die Anlage aufgedreht, draußen kommt nur der Bass an
function cruise(v) {
  const r = rng(v + 151), sec = [5.4, 6.4, 4.8][v], rate = [0.95, 0.82, 1.12][v], hump = (t) => Math.exp(-(((t - sec * 0.48) / (sec * 0.2)) ** 2)), o = norm(long('auto', rate, sec, r, 1.4));
  mix(o, norm(cut(cut(noise(sec / Z, r), 'bp', 900, 0.8), 'lp', 2600)), 0.3);
  if (v === 1) { const f = [0, 0, 3, 0, 0, 5, 3, 1]; for (let k = 0; k * 0.27 < sec - 0.3; k++) { const hz = penta(f[k % 8] - 5) * (1.02 - 0.04 * k * 0.27 / sec); mix(o, shape(ring(0.25, [[hz, 0.12, 1], [hz * 2, 0.08, 0.5], [hz * 3, 0.05, 0.25]], 0.006), [[0, 1], [0.2, 1], [0.25, 0]]), 0.9, k * 0.27 / Z); } }
  for (let i = 0; i < o.length; i++) o[i] *= hump(i * Z / SR);
  return away(o, { lp: 1900, sec: 0.8, hall: 0.1, t60: 1, echo: [[0.09, 0.15]], seed: v + 24 });
}
// Grillen in den Dünen: eine zirpt, eine zweite fällt ein
const CHIRPS = [[[0, 0, 1], [0.8, 1, 0.9], [1.6, 2, 0.8]], [[0, 1, 0.9], [0.45, 0, 0.4], [0.85, 2, 1], [1.3, 1, 0.45], [1.7, 0, 0.8]], [[0, 2, 1], [0.75, 0, 0.9]]];
const cricket = (v) => away(at(2.4, CHIRPS[v].map(([t, k, g]) => [t, g, fade(rec('grille', g < 0.5 ? 1.09 : [0.97, 1, 0.94][v], { from: k * 0.78, sec: 0.6, fade: 0.1 }), 0.05 / Z, 0)])), { lp: 3600, sec: 0.5, hall: 0.08, t60: 0.8, echo: [], seed: v + 25 });

// Nur die Schleifen der Karten sind Stereo. Der Rest kommt von einem Ort und wird beim Abspielen geortet
export const STADT = {
  'amb.station': { n: 1, gain: 0.068, loop: true, make: station },
  'amb.night': { n: 1, gain: 0.065, loop: true, make: night },
  'amb.nursery': { n: 1, gain: 0.059, loop: true, make: nursery },
  'amb.beach': { n: 1, gain: 0.059, loop: true, make: beach },
  // Bahnhof
  'amb.durchsage': { n: 4, gain: 0.071, make: quick(durchsage) },
  'amb.freight': { n: 3, gain: 0.061, make: quick(freight) },
  'amb.brake': { n: 3, gain: 0.059, make: brake },
  'amb.rails': { n: 3, gain: 0.059, make: rails },
  'amb.pigeon': { n: 4, gain: 0.065, make: pigeon },
  'amb.trolley': { n: 3, gain: 0.096, make: trolley },
  'amb.loco': { n: 2, gain: 0.06, make: quick(loco) },
  // Nachtschicht
  'amb.metro': { n: 3, gain: 0.06, make: quick(metro) },
  'amb.stray': { n: 4, gain: 0.059, make: cat },
  'amb.honk': { n: 3, gain: 0.06, make: honk },
  'amb.siren': { n: 2, gain: 0.059, make: quick(siren) },
  'amb.shutter': { n: 2, gain: 0.067, make: shutter },
  // Kinderzimmer
  'amb.strike': { n: 3, gain: 0.061, make: quick(strike) },
  'amb.squeak': { n: 3, gain: 0.059, make: squeak },
  'amb.tune': { n: 4, gain: 0.059, make: tune },
  'amb.window': { n: 4, gain: 0.059, make: birds },
  'amb.upstairs': { n: 3, gain: 0.061, make: quick(upstairs) },
  'amb.marble': { n: 3, gain: 0.11, make: marble },
  // Neonwelle
  'amb.wave': { n: 3, gain: 0.06, make: wave },
  'amb.cruise': { n: 3, gain: 0.062, make: quick(cruise) },
  'amb.cricket': { n: 3, gain: 0.059, make: cricket },
  // An einem Ort und fahrend
  'amb.neon': { n: 1, gain: 0.14, loop: true, make: neon },
  'amb.fan': { n: 1, gain: 0.064, loop: true, make: fan },
  'amb.fridge': { n: 1, gain: 0.052, loop: true, make: fridge },
  'amb.sizzle': { n: 1, gain: 0.18, loop: true, make: sizzle },
  'amb.clock': { n: 1, gain: 0.059, loop: true, make: clock },
  'amb.box': { n: 1, gain: 0.047, loop: true, make: box },
  'amb.train': { n: 1, gain: 0.26, loop: true, make: train },
  'amb.car': { n: 1, gain: 0.14, loop: true, make: car },
};
