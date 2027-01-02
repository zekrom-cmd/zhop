// Klänge zum Movement: Schritte, Sprung, Slide, Surfen, Wand, Haken, Wind, Wasser.
// Prinzip: Echte Aufnahmen (tools/tape/moves.mjs) geben Material und Zufall, das Gerechnete gibt Druck, Anschlag und Tonhöhe.
import { SR, rng, range, buf, len, gen, osc, perc, env, each, filter, svf, mix, norm, fade, trim, drive, gain, limit } from './dsp.js';
import { tape } from './tape.js';
import { TAPES } from './data/moves.js';

const TAU = Math.PI * 2, play = tape(TAPES);

/* ------------------------------------------------------------- Bausteine */
// Schicht mit bekanntem Pegel: erst auf Spitze 1, dann mit g dazu
const lay = (o, x, g, at = 0) => mix(o, norm(x), g, at);
// Dasselbe, aber der Anschlag der Aufnahme sitzt genau auf at. So werden aus drei Schichten ein Schlag und kein Matsch.
const beat = (o, x, g, at = 0.0012) => { norm(x); let i = 0; while (Math.abs(x[i]) < 0.35) i++; return mix(o, x, g, at - i / SR); };
// Aufnahme mit Tempo und Filtern [[Art, Hz, Güte, dB], ...]
const eq = (x, list) => list.reduce((y, [type, f, q, g]) => filter(y, type, f, q, g), x);
const rec = (name, rate = 1, list = [], o) => eq(play(name, { rate, ...o }), list);
// So laut, wie man es hört: K-Filter, lauteste 125 ms, wie in tools/mix.mjs
function loud(x) {
  const y = filter(filter(x.slice(), 'high', 1682, 0.707, 4), 'hp', 38, 0.5), w = len(0.125); let s = 0, best = 1e-12;
  for (let i = 0; i < y.length; i++) { s += y[i] * y[i]; if (i >= w) s -= y[i - w] * y[i - w]; if (s > best) best = s; }
  return 10 * Math.log10(best / w);
}
// Abschluss: unter 48 Hz ist nur Gewummer, danach wird mit hot leicht übersteuert, das macht dicht. Alle Varianten kommen auf dieselbe Lautheit db, nicht auf dieselbe Spitze.
function done(o, sec, out = 0.02, hot = 1.4, db = -14) {
  const x = drive(norm(filter(fade(o.slice(0, len(sec)), 0, out), 'hp', 48)), hot);
  return trim(limit(gain(x, 10 ** ((db - loud(x)) / 20)), 0.96, 0.03));
}
// Kraftstoß eines Kontakts, T = Dauer
const press = (T) => gen(T, (t) => Math.sin(Math.PI * t / T) ** 2 * 2 / (T * SR));
// Körper: Resonatoren [Hz, Abklingzeit, Lautstärke], angeregt von x. bend = so viel höher klingt dünnes Blech im ersten Moment, weil es sich spannt.
function ring(x, modes, sec, p = 1, bend = 0) {
  const o = buf(sec);
  for (const [f, tau, a] of modes) {
    const w = TAU * f * p / SR, d = Math.exp(-1 / (tau * SR)), dd = d * d, g = a * Math.sin(w);
    let c = 2 * d * Math.cos(w), y1 = 0, y2 = 0;
    for (let i = 0; i < o.length; i++) {
      if (bend && !(i & 15)) c = 2 * d * Math.cos(w * (1 + bend * Math.exp(-i / (0.028 * SR))));
      const y = (i < x.length ? x[i] * g : 0) + c * y1 - dd * y2; y2 = y1; y1 = y; o[i] += y;
    }
  }
  return o;
}
const thump = (sec, f0, f1, tau, drop = 0.012) => perc(osc(sec, (t) => f1 + (f0 - f1) * Math.exp(-t / drop)), tau, { a: 0.0015 });

/* ------------------------------------------------------------- Schleifen */
const LOOP = 1 << 17; // 2,97 s, Zweierpotenz für through()
// Aus einem kurzen Stück Aufnahme wird ein langer Klang ohne Naht und ohne Wiederholung: Zufällige Stücke blenden im Kreis ineinander,
// mit gleicher Leistung, weil sie nichts miteinander zu tun haben. grain = Länge eines Stücks in Sekunden
function weave(x, n, r, grain = 0.24) {
  const k = Math.round(n / (grain * SR / 2)), g = Math.round(n / k * 2), o = new Float32Array(n), w = Float32Array.from({ length: g }, (_, i) => Math.sin(Math.PI * (i + 0.5) / g)), far = x.length - g;
  for (let j = 0, last = -1e9; j < k; j++) {
    let from = 0; for (let q = 0; q < 6; q++) { from = Math.floor(r() * far); if (Math.abs(from - last - g / 2) > g * 0.3) break; } // nicht dieselbe Stelle weiterspielen, das flanscht
    const at = Math.round(j * n / k); last = from;
    for (let i = 0; i < g; i++) { const p = at + i; o[p < n ? p : p - n] += x[from + i] * w[i]; }
  }
  return o;
}
// Das Ende der Schleife läuft als Vorlauf voraus, so sind Filter am Anfang schon eingeschwungen
const lap = (x, fn, pre = 0.25) => { const k = len(pre), e = new Float32Array(x.length + k); e.set(x.subarray(x.length - k)); e.set(x, k); return fn(e).slice(k); };
// Langsame Zufallskurve 0..1 mit n Stützen, die am Ende wieder am Anfang ankommt
function drift(r, n, sec) {
  const p = Array.from({ length: n }, () => r());
  return (t) => { const x = (t / sec % 1) * n, i = Math.floor(x), k = x - i, s = k * k * (3 - 2 * k); return p[i % n] * (1 - s) + p[(i + 1) % n] * s; };
}
// Langsame Lautstärke: nur alle 64 Werte neu rechnen, dazwischen gerade
function swell(x, fn) {
  for (let i = 0, a = fn(0); i < x.length; i += 64) { const b = fn((i + 64) / SR); for (let k = 0; k < 64 && i + k < x.length; k++) x[i + k] *= a + (b - a) * k / 64; a = b; }
  return x;
}
const COS = new Float64Array(LOOP / 2), SIN = new Float64Array(LOOP / 2);
function fft(re, im) {
  const n = LOOP; if (!COS[0]) for (let i = 0; i < n / 2; i++) { COS[i] = Math.cos(TAU * i / n); SIN[i] = Math.sin(TAU * i / n); }
  for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let h = 1; h < n; h <<= 1) {
    const step = n / 2 / h;
    for (let at = 0; at < n; at += 2 * h) for (let i = at, j = at + h, k = 0; i < at + h; i++, j++, k += step) { const c = COS[k], s = SIN[k], a = re[j] * c + im[j] * s, b = im[j] * c - re[j] * s; re[j] = re[i] - a; im[j] = im[i] - b; re[i] += a; im[i] += b; }
  }
}
// Reibung auf einem echten Körper: x klingt durch h (Faltung). Gerechnet wird im Kreis, darum passt das Ende von selbst an den Anfang.
function through(x, h) {
  const n = LOOP, re = Float64Array.from(x), im = new Float64Array(n), a = new Float64Array(n), b = new Float64Array(n);
  im.set(h); fft(re, im);
  for (let k = 0; k < n; k++) { const j = (n - k) & (n - 1), xr = (re[k] + re[j]) / 2, xi = (im[k] - im[j]) / 2, hr = (im[k] + im[j]) / 2, hi = (re[j] - re[k]) / 2; a[k] = xr * hr - xi * hi; b[k] = -(xr * hi + xi * hr); }
  fft(a, b); return Float32Array.from(a);
}
const round = (x, hot = 1.2) => norm(drive(norm(lap(x, (y) => filter(y, 'hp', 60))), hot), 0.95);

/* ------------------------------------------------------------ Untergründe */
// Ein Fuß trifft auf. Je Untergrund andere echte Schritte, dazu die Sohle: ein kurzer Klick zwischen 1 und 4 kHz, danach ortet man Gegner.
// v = Aufnahme, p = Tonhöhe, w = Wucht (1 Schritt, 2 Landung)
const sole = (r, p, list = []) => rec('tack', p * range(r, 1.15, 1.45), [['hp', 900], ...list], { sec: 0.03, fade: 0.02 });
const scuff = (r, p, sec) => env(rec(r() < 0.5 ? 'reissen' : 'schaben', p, [['hp', 1300], ['lp', 7500]], { from: 0.02 + 0.1 * r(), sec, fade: 0.01 }), [[0, 0.2], [0.004, 1], [sec * 0.3, 0.45], [sec, 0]]);
// Höhen klingen schneller aus als Tiefen, sonst bleibt nach dem Schritt das Rauschen des Raums stehen, in dem er aufgenommen wurde
const dull = (x, tau) => svf(x, 'lp', (t) => 2600 + 16000 * Math.exp(-t / tau), 0.6);
const HIT = {
  stone(r, v, p, w) {
    const o = buf(0.16 + 0.06 * w);
    beat(o, dull(rec('stein' + v, p, [['high', 1400, 0.7, [9, 9, 6, 13, 11, 8][v]], ['low', 220, 0.7, -3]]), 0.018 * w), 1); beat(o, sole(r, p), 0.42);
    lay(o, thump(0.06 * w, 150 * p, 98 * p, 0.009 * w), 0.16 * w); lay(o, scuff(r, p, 0.045 + 0.02 * w), 0.24, 0.003);
    return o;
  },
  // Containerdach: dünnes Blech beult ein und dröhnt hohl nach
  metal(r, v, p, w) {
    const o = buf(0.24 + 0.1 * w), k = p * [1, 0.92, 1.1, 0.96, 1.05, 1.18, 1.12][v];
    beat(o, rec('blech' + v, k, [['low', 130, 0.7, -5], ['peak', 1900, 0.8, 4]]), 1); beat(o, rec('stein' + (v + 3) % 6, p * 1.1, [['hp', 300]], { sec: 0.05, fade: 0.03 }), 0.4); beat(o, sole(r, p), 0.3);
    lay(o, ring(press(0.002), [[104, 0.05, 1], [147, 0.045, 0.9], [221, 0.04, 0.8], [318, 0.034, 0.6], [467, 0.028, 0.45], [683, 0.022, 0.35]].map(([f, t, a]) => [f * range(r, 0.96, 1.04), t * (0.7 + 0.3 * w), a * range(r, 0.6, 1)]), o.length / SR, p, 0.07), 0.42);
    return o;
  },
  // Kiste und Steg: dumpf und hohl, ein loses Brett klappert kurz nach
  wood(r, v, p, w) {
    const o = buf(0.18 + 0.06 * w);
    beat(o, dull(rec('diele' + v, p, [['high', 1300, 0.7, 10], ['low', 180, 0.7, -3]]), 0.02 * w), 0.9); beat(o, rec('brett' + v, p * [1.1, 1, 1.2, 1.05, 0.95][v], [['peak', 420, 0.8, 4], ['low', 120, 0.7, -4], ['high', 1500, 0.7, 5]]), 0.7); beat(o, sole(r, p * 0.92, [['lp', 5200]]), 0.6);
    beat(o, rec('brett' + (v + 2) % 5, p * 1.7, [['hp', 300]], { sec: 0.05, fade: 0.03 }), 0.16, range(r, 0.045, 0.07));
    return o;
  },
  // Weich: erst gibt der Sand nach, dann reiben hunderte Körner aneinander
  sand(r, v, p, w) {
    const o = buf(0.18 + 0.05 * w);
    lay(o, rec('sand' + v, p, [['high', 1500, 0.7, 11], ['low', 300, 0.7, -3]]), 1); beat(o, rec('schippe', p * range(r, 0.8, 1.1), [['lp', 6500]], { sec: 0.09, fade: 0.05 }), 0.3); lay(o, rec('halm', p * range(r, 0.9, 1.15), [['high', 1500, 0.7, 6]]), 0.3, range(r, 0.004, 0.02)); beat(o, sole(r, 0.9 * p, [['lp', 4500]]), 0.3);
    lay(o, thump(0.07 * w, 118 * p, 84 * p, 0.012 * w, 0.01), 0.12 * w);
    return o;
  },
};
const SEED = { stone: 100, metal: 200, wood: 300, sand: 400 };
// Tonhöhe je Variante, dazu bei manchen der Ballen kurz nach der Ferse [Abstand, Lautstärke]. Wer mit 9,6 m/s rennt, rollt kaum ab.
const FEET = [[1, 0, 0], [0.94, 0.03, 0.3], [1.08, 0, 0], [1.04, 0.026, 0.36], [0.9, 0, 0], [1.13, 0.034, 0.26]];
function step(on, v, sec, db) {
  const r = rng(SEED[on] + v), [p, gap, ball] = FEET[v], o = mix(buf(0.36), HIT[on](r, v, p, 1));
  if (ball) mix(o, HIT[on](r, (v + 2) % 5, p * 1.25, 0.8), ball, gap);
  return done(env(o, [[0, 1], [sec * 0.35, 1], [sec, 0, 1.6]]), sec, 0.02, 1.3, db);
}
// Landung: beide Füße fast zugleich, darunter das Körpergewicht, darüber die Jacke. Danach verrät sich der Boden: Blech dröhnt, Bretter klappern, Sand rieselt.
const BODY = { stone: [122, 74, 0.02, 0.34], metal: [104, 82, 0.036, 0.34], wood: [160, 104, 0.02, 0.38], sand: [98, 60, 0.027, 0.46] };
const AFTER = {
  stone: (r, p) => env(rec('schippe', 0.9 * p, [['bp', 3000, 0.6]]), [[0, 0], [0.02, 1], [0.1, 0]]),
  metal: (r, p, v) => perc(rec('halle' + v % 2, 0.95 * p, [['hp', 90], ['lp', 2600]], { sec: 0.4, fade: 0.1 }), 0.11),
  wood: (r, p) => { const x = buf(0.2); beat(x, rec('brett3', 1.5 * p, [['hp', 220]], { sec: 0.07, fade: 0.04 }), 1, range(r, 0.05, 0.06)); return beat(x, rec('brett1', 1.75 * p, [['hp', 260]], { sec: 0.06, fade: 0.04 }), 0.6, range(r, 0.09, 0.11)); },
  sand: (r, p) => env(rec('halm', 0.7 * p, [['high', 1500, 0.7, 8]]), [[0, 0], [0.03, 1], [0.18, 0]]),
};
function land(on, v, db) {
  const r = rng(SEED[on] + 50 + v), [f0, f1, tau, g] = BODY[on], p = [0.84, 0.76, 0.92][v], o = buf(0.5);
  mix(o, HIT[on](r, v, p, 2)); mix(o, HIT[on](r, v + 2, p * 1.15, 2), 0.7, 0.009 + v * 0.004);
  if (on === 'metal') beat(o, rec('platte' + v, p * 1.1, [['low', 110, 0.7, -4], ['high', 1500, 0.7, 4]]), 0.8);
  lay(o, thump(0.2, f0, f1, tau, 0.016), g * 1.6); beat(o, rec('koerper', 1.1 * p, [['lp', 900]]), 0.45);
  lay(o, AFTER[on](r, p * 1.1, v), { stone: 0.22, metal: 0.4, wood: 0.34, sand: 0.36 }[on]);
  lay(o, rec('fallen', p * 1.25, [['hp', 260], ['high', 2000, 0.7, 6]]), 0.32, 0.004);
  return done(o, on === 'metal' ? 0.36 : 0.27, 0.08, 1.5, db);
}

/* ------------------------------------------------------------------- Töne */
// Ein kleines Metallstäbchen auf Holz. Alles, was schlägt, ist echt: das Metall einmal eine Oktave über dem Grundton und leise zwei darüber, dazu ein Holzklotz.
// Gerechnet ist nur der Bauch, damit der Ton auch dreimal so schnell abgespielt noch Körper hat. Kein langer reiner Sinus, der klingt nach Telefon.
const BAR = [[1, 0.045, 1], [1.004, 0.1, 0.22], [2.003, 0.055, 0.55], [4.02, 0.02, 0.2]];
function pluck(f, sec = 0.32, shine = 0.32) {
  const o = buf(sec), k = f / 587.33;
  beat(o, rec('glanz', 0.5012 * k, [['hp', 800 * k], ['notch', 1693 * k, 25], ['lp', 6500]]), 0.7); beat(o, rec('stab', 1.023 * k), 0.85); beat(o, rec('glanz', 1.0024 * k, [['hp', 1500 * k]]), shine);
  lay(o, ring(press(0.0004), BAR.map(([q, t, a]) => [q * f, t, a]), sec, 1, 0.015), 0.62);
  return o;
}
const P = [1, 0.88, 1.12];

/* ----------------------------------------------------------------- Klänge */
export const MOVES = {
  'step.stone': { n: 6, gain: 0.20, make: (v) => step('stone', v, 0.13, -17.7) },
  'step.metal': { n: 6, gain: 0.16, make: (v) => step('metal', v, 0.24, -15.4) },
  'step.wood': { n: 5, gain: 0.17, make: (v) => step('wood', v, 0.15, -16.4) },
  'step.sand': { n: 5, gain: 0.15, make: (v) => step('sand', v, 0.16, -15) },
  'land.stone': { n: 3, gain: 0.32, make: (v) => land('stone', v, -13.6) },
  'land.metal': { n: 3, gain: 0.27, make: (v) => land('metal', v, -12) },
  'land.wood': { n: 2, gain: 0.30, make: (v) => land('wood', v, -13) },
  'land.sand': { n: 2, gain: 0.26, make: (v) => land('sand', v, -12) },
  // Zusatzschicht für tiefe Stürze: Schlag, die Jacke atmet aus, Schotter rollt nach
  'land.hard': { n: 2, gain: 0.30, make(v) {
    const r = rng(540 + v), p = [1, 0.92][v], o = buf(0.55), t2 = 0.07 + 0.018 * v;
    lay(o, drive(thump(0.3, 122 * p, 62 * p, 0.05, 0.02), 3), 0.8); beat(o, rec('sturz' + v, 0.82 * p, [['low', 90, 0.7, -3]]), 0.95); beat(o, rec('koerper', 0.8 * p), 0.5, t2);
    beat(o, rec('fallen', 0.8 * p, [['high', 1800, 0.7, 5]]), 0.45, 0.02); lay(o, env(rec('stoff3', 0.85 * p, [['hp', 200]]), [[0, 0], [0.03, 1], [0.24, 0]]), 0.3, 0.05); lay(o, env(rec('schippe', 0.7, [['lp', 5000]]), [[0, 0], [0.03, 1], [0.15, 0]]), 0.2, 0.08 + 0.02 * r());
    return done(o, 0.48, 0.16, 1.6, -10);
  } },
  // Die Sohle drückt sich ab, dann reißt der Stoff nach oben
  jump: { n: 3, gain: 0.19, make(v) {
    const r = rng(500 + v), p = P[v], o = buf(0.24);
    beat(o, rec('stein' + [3, 0, 4][v], 1.12 * p, [['high', 1400, 0.7, 6]], { sec: 0.05, fade: 0.03 }), 0.5); lay(o, scuff(r, 1.1 * p, 0.05), 0.42); lay(o, thump(0.06, 178 * p, 118 * p, 0.0085), 0.35);
    lay(o, env(rec('stoff' + v, 1.2 * p, [['hp', 220], ['high', 1500, 0.7, 7]], { from: [0, 0.04, 0][v] }), [[0, 0.3], [0.025, 1], [0.08, 0.6], [0.17, 0]]), 0.75, 0.004);
    lay(o, env(rec('wusch1', 0.75 * p, [['hp', 400]]), [[0, 0.3], [0.03, 1], [0.13, 0]]), 0.3, 0.012);
    return done(o, 0.18, 0.05, 1.3, -14);
  } },
  // Die Belohnung fürs Timing, D5. Wird mit jeder Kette höher abgespielt (bis Tempo 3), darum sitzt über 5 kHz nur der Anschlag.
  perfect: { n: 1, gain: 0.40, make() { const o = pluck(587.33); lay(o, env(svf(rec('druck', 1.4), 'bp', (t) => 1800 + 14000 * t, 1.2), [[0, 0.3], [0.02, 1], [0.12, 0]]), 0.1); return done(o, 0.28, 0.1, 0.6, -13); } },
  // Hüfte und Sohle setzen auf, dann zieht es dich über den Boden. Geht in die Schleife über.
  'slide.start': { n: 2, gain: 0.16, make(v) {
    const r = rng(560 + v), p = P[v], o = buf(0.46);
    beat(o, rec('stein' + (v + 4), 0.85 * p, [['high', 1400, 0.7, 5]]), 0.6); beat(o, rec('fallen', p, [['hp', 120]]), 0.5); lay(o, thump(0.12, 138 * p, 82 * p, 0.018), 0.4);
    lay(o, env(rec('rutschen', (t) => (1.05 + 0.6 * Math.exp(-t / 0.09)) * p, [['high', 1500, 0.7, 8], ['hp', 150]], { from: 0.3 + 0.7 * v, sec: 0.44 }), [[0, 0.15], [0.02, 1], [0.14, 0.6], [0.42, 0]]), 0.85);
    lay(o, env(rec('reissen', 0.9 * p, [['hp', 900]], { from: 0.1 + 0.15 * v, sec: 0.36 }), [[0, 0], [0.03, 1], [0.34, 0, 1.5]]), 0.3);
    return done(o, 0.42, 0.16, 1.3, -10);
  } },
  // Raues Reißen über Beton
  'slide.stone': { n: 1, gain: 0.064, loop: true, make() {
    const r = rng(580), sec = LOOP / SR, a = drift(r, 11, sec), b = drift(r, 7, sec), o = buf(sec);
    lay(o, lap(weave(rec('rutschen', 1.1), LOOP, r, 0.3), (x) => eq(x, [['hp', 110], ['high', 1600, 0.7, 7]])), 1);
    lay(o, swell(lap(weave(rec('reissen', 0.85, [['hp', 700]]), LOOP, r, 0.18), (x) => filter(x, 'lp', 7500)), (t) => 0.45 + 0.55 * a(t)), 0.5);
    return round(swell(o, (t) => 0.8 + 0.2 * b(t)));
  } },
  // Die Rippen vom Containerblech rattern unter dir durch, darunter dröhnt der Kasten. Reibung und Rippen gehen durch einen echten Blechschlag.
  'slide.metal': { n: 1, gain: 0.12, loop: true, make() {
    const r = rng(590), sec = LOOP / SR, n = 113, o = buf(sec), b = drift(r, 9, sec), rub = weave(rec('rutschen', 1.25, [['hp', 200], ['high', 1500, 0.7, 8]]), LOOP, r, 0.26), x = gain(rub.slice(), 0.05);
    const beats = buf(sec), rib = gen(0.03, (q) => Math.min(1, q / 0.0012) * Math.exp(-q / 0.006));
    for (let k = 0; k < n; k++) { const t = (k + 0.75 * r()) * sec / n, g = range(r, 0.25, 1) * (0.7 + 0.3 * b(t)), at = Math.round(t * SR); x[at % LOOP] += g * 2; for (let i = 0; i < rib.length; i++) beats[(at + i) % LOOP] += rib[i] * g; }
    lay(o, through(x, perc(rec('blech6', 1.03, [['low', 160, 0.7, -8], ['peak', 1480, 8, -5], ['high', 1500, 0.7, 6]]), 0.012, { tau2: 0.1, mix2: 0.22 })), 1);
    lay(o, each(rub, (v, t, i) => v * (0.08 + beats[i])), 0.8);
    return round(o);
  } },
  // Harter Tritt, dann reißt es dich nach oben
  walljump: { n: 3, gain: 0.29, make(v) {
    const r = rng(600 + v), p = P[v], o = buf(0.42);
    beat(o, rec('stein' + [5, 1, 4][v], 0.85 * p, [['high', 1400, 0.7, 6]]), 0.85); beat(o, rec('blech' + [5, 6, 0][v], 0.9 * p, [['low', 140, 0.7, -5]], { sec: 0.2, fade: 0.1 }), 0.6); beat(o, rec('koerper', 1.15 * p), 0.5); lay(o, thump(0.16, 148 * p, 74 * p, 0.027, 0.014), 0.6); beat(o, sole(r, 0.9 * p), 0.5);
    lay(o, rec('wusch0', 0.8 * p, [['high', 2000, 0.7, 3]]), 0.62); lay(o, env(rec('stoff' + v, 1.05 * p, [['hp', 250], ['high', 1500, 0.7, 6]]), [[0, 0.2], [0.05, 1], [0.2, 0]]), 0.4, 0.03);
    return done(o, 0.36, 0.1, 1.4, -13);
  } },
  // Hand und Sohle greifen nacheinander
  'wallrun.start': { n: 2, gain: 0.23, make(v) {
    const r = rng(620 + v), p = P[v], o = buf(0.3), t2 = 0.046 + 0.012 * v;
    beat(o, rec('hand' + v, 1.05 * p, [['lp', 4500]]), 0.75); beat(o, rec('stein' + (v + 2), 1.1 * p, [['high', 1400, 0.7, 4]]), 0.6, t2); beat(o, sole(r, p), 0.22, t2); lay(o, scuff(r, 0.9 * p, 0.12), 0.45, t2);
    lay(o, env(rec('stoff' + (v ? 1 : 3), 1.1 * p, [['hp', 250], ['high', 1500, 0.7, 6]]), [[0, 0.2], [0.05, 1], [0.21, 0]]), 0.55, 0.01);
    return done(o, 0.25, 0.08, 1.3, -14);
  } },
  // Nur Reibung und Luft: Die Schritte an der Wand spielt index.js dazu, ein eigener Takt würde dagegen stolpern.
  // Leise und ohne Tiefen, sonst verschluckt die Schleife genau diese Schritte
  'wallrun.loop': { n: 1, gain: 0.059, loop: true, make() {
    const r = rng(632), sec = LOOP / SR, a = drift(r, 13, sec), b = drift(r, 9, sec), o = buf(sec);
    lay(o, swell(lap(weave(rec('zischen', 0.5, [['peak', 4400, 4, -8]]), LOOP, r, 0.3), (x) => eq(x, [['hp', 380], ['lp', 3400]])), (t) => 0.5 + 0.5 * a(t)), 0.8); lay(o, lap(weave(rec('schaben', 0.55), LOOP, r, 0.13), (x) => eq(x, [['hp', 350], ['lp', 3000]])), 0.4);
    lay(o, swell(lap(weave(rec('rauschen', 1), LOOP, r, 0.4), (x) => svf(filter(x, 'hp', 300), 'lp', (t) => 1200 + 1600 * b(t), 0.5)), (t) => 0.4 + 0.6 * b(t)), 0.5);
    return round(o);
  } },
  // Beide Hände auf die Kante, dann zieht sich der Körper hoch
  mantle: { n: 2, gain: 0.21, make(v) {
    const p = P[v], o = buf(0.44), t2 = 0.052 + 0.014 * v;
    beat(o, rec('hand' + v, 0.95 * p, [['lp', 3200]]), 0.7); beat(o, rec('hand2', 1.1 * p, [['lp', 3600]]), 0.5, t2); beat(o, rec('griff', p), 0.4, t2 + 0.012);
    lay(o, env(rec('stoff1', 0.8 * p, [['hp', 200], ['high', 1500, 0.7, 4]]), [[0, 0.4], [0.06, 0.8], [0.14, 1], [0.3, 0]]), 0.85, 0.03); lay(o, env(rec('leder', 0.7 * p), [[0, 0], [0.08, 1], [0.2, 0]]), 0.3, 0.12);
    return done(o, 0.4, 0.13, 1.3, -14);
  } },
  // Druckluft wirft den Haken, das Seil surrt von der Trommel und wird dabei langsamer
  'hook.fire': { n: 2, gain: 0.37, make(v) {
    const p = [1, 0.92][v], o = buf(0.44);
    lay(o, thump(0.12, 190 * p, 84 * p, 0.024, 0.012), 0.75); beat(o, rec('stahl', 0.85 * p, [['low', 200, 0.7, 3]]), 0.65); beat(o, rec('hebel', p, [['lp', 9000]]), 0.45);
    lay(o, perc(rec('druck', 0.9 * p, [['lp', 7000]], { sec: 0.2 }), 0.03), 0.55);
    lay(o, env(rec('seil', (t) => (1.75 - 2 * t) * p, [['hp', 500], ['lp', 8000]], { sec: 0.36 }), [[0, 0], [0.03, 1], [0.16, 0.6], [0.35, 0]]), 0.5, 0.008);
    lay(o, env(rec('peitsche', 1.1 * p, [['hp', 700], ['lp', 6000]], { sec: 0.25 }), [[0, 0], [0.03, 1], [0.24, 0]]), 0.22, 0.01);
    return done(o, 0.38, 0.12, 1.4, -13);
  } },
  // Der Haken schlägt ein, die Klauen beißen zu, der Stahlkasten dröhnt nach
  'hook.hit': { n: 2, gain: 0.29, make(v) {
    const p = [1, 0.9][v], o = buf(0.5), t2 = 0.018 + 0.005 * v;
    beat(o, perc(rec('halle' + v, 1.2 * p, [['hp', 110], ['high', 900, 0.7, 6]], { sec: 0.46, fade: 0.12 }), 0.12), 0.85); beat(o, rec('hammer1', 0.8 * p, [['lp', 6500]]), 0.65); beat(o, rec('hammer0', 0.95 * p, [['lp', 9000]]), 0.4, t2); lay(o, thump(0.08, 210 * p, 112 * p, 0.014), 0.5);
    lay(o, rec('kette1', 0.62 * p, [['notch', 6600 * p, 3], ['lp', 5000]]), 0.16, 0.045);
    return done(o, 0.42, 0.16, 1.5, -11);
  } },
  // Motorwinde: Der Motor zieht, die Sperrklinke rattert über das Zahnrad
  'hook.loop': { n: 1, gain: 0.094, loop: true, make() {
    const r = rng(700), sec = LOOP / SR, n = 84, o = buf(sec), x = buf(sec), w = drift(r, 7, sec), teeth = [rec('rast0', 0.8, [['low', 500, 0.7, 4]]), rec('rast1', 0.7, [['lp', 7000]]), rec('klick', 0.7, [['lp', 7000]], { sec: 0.03, fade: 0.01 })];
    for (let k = 0; k < n; k++) { const at = Math.round((k + 0.04 * r()) * LOOP / n), t = teeth[k % 2 ? 0 : k % 4 ? 1 : 2], g = (k % 4 ? 0.75 : 1) * range(r, 0.88, 1); for (let i = 0; i < t.length; i++) x[(at + i) % LOOP] += t[i] * g; }
    lay(o, x, 0.8); lay(o, swell(lap(weave(rec('motor', 0.55), LOOP, r, 0.3), (y) => eq(y, [['hp', 180], ['lp', 3200]])), (t) => 0.75 + 0.25 * w(t)), 0.5);
    return round(o);
  } },
  // Klinke auf, das Seil peitscht zurück
  'hook.off': { n: 2, gain: 0.18, make(v) {
    const p = [1, 0.9][v], o = buf(0.42), T = 0.1 + 0.012 * v;
    beat(o, rec('riegel', 0.75 * p, [['lp', 9000]]), 0.75); beat(o, rec('stahl', 1.3 * p, [], { sec: 0.08, fade: 0.05 }), 0.45);
    lay(o, env(rec('seil', (t) => (0.9 + 4 * t) * p, [['hp', 450], ['lp', 8000]], { sec: 0.3 }), [[0, 0], [0.03, 0.6], [T, 1], [0.29, 0, 1.5]]), 0.55, 0.006); beat(o, rec('peitsche', 1.1 * p, [['lp', 7500]]), 0.45, T); beat(o, rec('wusch2', p), 0.35, T); beat(o, rec('klick', 0.8 * p, [], { sec: 0.03, fade: 0.01 }), 0.35, T + 0.012);
    return done(o, 0.36, 0.14, 1.3, -11);
  } },
  // Nichts getroffen: Das Seil fällt klirrend zusammen
  'hook.miss': { n: 1, gain: 0.19, make() {
    const o = buf(0.56);
    lay(o, rec('kette0', 0.72, [['notch', 6800, 3], ['notch', 7838, 6], ['lp', 5600]]), 0.75); beat(o, rec('fallen', 1.1, [['hp', 150]]), 0.5, 0.05); beat(o, rec('riegel', 0.6, [['lp', 7000]]), 0.5); beat(o, rec('rast0', 0.7), 0.4, 0.19);
    return done(o, 0.48, 0.18, 1.4, -11);
  } },
  // Haken lädt noch: trockener Doppelklick, kein Piepsen
  'hook.no': { n: 1, gain: 0.46, make() {
    const o = buf(0.12); lay(o, rec('klick', 0.78, [['lp', 7000], ['low', 700, 0.7, 5]]), 0.8);
    for (const [t, g] of [[0.001, 0.5], [0.042, 0.6]]) lay(o, ring(press(0.0007), [[430, 0.0055, 1], [760, 0.0045, 0.8], [1390, 0.003, 0.5]], 0.04), g, t);
    return done(o, 0.09, 0.02, 1.2, -19);
  } },
  // Sprungplatte: Ventil auf, die Platte schlägt an, die große Feder schwingt aus, die Luft trägt dich nach oben
  pad: { n: 2, gain: 0.33, make(v) {
    const p = [1, 0.91][v], o = buf(0.72);
    lay(o, drive(thump(0.3, 172 * p, 66 * p, 0.05, 0.02), 2.6), 0.8); beat(o, perc(rec('halle1', 0.95 * p, [['lp', 3000]], { sec: 0.4 }), 0.08), 0.5);
    lay(o, perc(rec('druck', 0.7 * p, [['lp', 6000]]), 0.09), 0.42);
    // Boing: Die Feder schwingt mit 13 Hz, dabei wandern Tonhöhe und Helligkeit auf und ab
    const w = (t) => Math.sin(TAU * 13 * t + 0.6) * Math.exp(-t / 0.22), f = (t) => 146.83 * p * (1 + 0.5 * Math.exp(-t / 0.05) + 0.16 * w(t) + 0.25 * t);
    lay(o, perc(svf(osc(0.7, f, { shape: 'saw' }), 'lp', (t) => 900 + 700 * w(t), 2.2), 0.17, { a: 0.004 }), 0.6);
    beat(o, perc(rec('feder1', (t) => 0.6 * p * (1 + 0.45 * Math.exp(-t / 0.06) + 0.14 * w(t) + 0.2 * t), [['hp', 200], ['lp', 5000]], { sec: 0.65, fade: 0.2 }), 0.26), 0.8); beat(o, rec('feder0', 0.5 * p, [['hp', 200]], { sec: 0.6, fade: 0.2 }), 0.4);
    lay(o, env(rec('sog', 0.42 * p, [['hp', 300]]), [[0, 0.2], [0.25, 1], [0.5, 0]]), 0.4, 0.03);
    return done(o, 0.62, 0.2, 1.4, -10);
  } },
  // Fahrtwind im Ohr: unten Grollen und Flattern, darüber Rauschen in Böen, ganz leise ein Heulen. Jedes Ohr hat eigene Wirbel, die großen Böen ziehen von links nach rechts durch.
  'wind.loop': { n: 1, gain: 0.11, loop: true, make() {
    // Jede Schicht wird nur einmal gewoben, das rechte Ohr hört sie um 2,3 s versetzt: Für Rauschen ist das so gut wie ein zweites Mikrofon
    const sec = 5, n = len(sec), r = rng(779), gust = drift(r, 11, sec), low = lap(weave(rec('brausen', 1.3, [], { sec: 2 }), n, r, 0.5), (y) => filter(y, 'hp', 90)), mid = lap(weave(rec('rauschen', 1.05, [], { sec: 2 }), n, r, 0.45), (y) => filter(y, 'hp', 160)), howl = weave(rec('heulen', 1.1, [], { sec: 2.4 }), n, r, 0.8);
    const ear = (seed, late) => {
      const r = rng(seed), own = drift(r, 17, sec), flap = drift(r, 61, sec), o = buf(sec), g = (t) => 0.6 * gust(t + sec - late) + 0.4 * own(t), k = late ? len(2.3) : 0, turn = (x) => { const y = new Float32Array(n); y.set(x.subarray(k)); y.set(x.subarray(0, k), n - k); return y; };
      lay(o, swell(turn(low), (t) => (0.6 + 0.4 * g(t)) * (0.55 + 0.45 * flap(t))), 0.42);
      lay(o, swell(lap(turn(mid), (y) => svf(y, 'lp', (t) => 1500 + 2000 * g(t + sec - 0.25), 0.6)), (t) => (0.55 + 0.45 * g(t)) * (0.75 + 0.25 * flap(t))), 0.75);
      lay(o, swell(turn(howl), (t) => g(t) ** 1.5), 0.2);
      return o;
    };
    return norm(norm([ear(780, 0), ear(781, 0.14)]).map((c) => drive(c, 1.3)), 0.95);
  } },
  // Ein ganzer Mensch ins Hafenbecken: Aufschlag, Fontäne, das Loch im Wasser fällt gluckernd zu, Blasen steigen, Tropfen fallen
  splash: { n: 2, gain: 0.41, make(v) {
    const p = [1, 0.9][v], o = buf(1.35);
    lay(o, drive(thump(0.3, 150 * p, 62 * p, 0.045, 0.02), 2), 0.7); beat(o, rec('sturz1', 0.9 * p, [['lp', 1800]], { sec: 0.2, fade: 0.1 }), 0.5); beat(o, rec('klaps', 0.7 * p, [['lp', 5000]]), 0.5);
    lay(o, rec('platsch1', [0.82, 0.63][v], [['low', 500, 0.7, 5]]), 0.8, 0.006); if (!v) lay(o, rec('platsch0', 0.6, [['low', 500, 0.7, 4]]), 0.35, 0.05); lay(o, env(rec('schwall', 1.05 * p, [['lp', 7000]]), [[0, 0.3], [0.08, 1], [0.4, 0.9], [1.15, 0, 1.4]]), 0.95, 0.02);
    lay(o, rec('gluck', 0.55 * p), 0.45, 0.17); lay(o, rec('blasen', [0.5, 0.68][v], [['lp', 2500]]), 0.27, 0.3 + 0.05 * v); lay(o, rec('tropfen', 0.9 * p, [['lp', 8000]]), 0.16, 0.62);
    return done(o, 1.3, 0.4, 1.4, -11);
  } },
  // Willkommen zurück: A, D, Fis aus der Familie vom perfekten Hop, dazu Luft nach oben
  spawn: { n: 1, gain: 0.39, make() {
    const o = buf(0.6);
    [440, 587.33, 739.99].forEach((f, k) => lay(o, pluck(f, 0.4, 0.2), 0.62 + 0.12 * k, k * 0.07));
    lay(o, env(rec('sog', 0.55, [['hp', 500]]), [[0, 0], [0.2, 0.8], [0.4, 1], [0.43, 0]]), 0.14);
    return done(o, 0.56, 0.2, 0.5, -11);
  } },
  // Man trifft leicht auf die Schräge, die Sohlen fangen an zu gleiten: Das Blech zischt auf und geht in die Schleife über
  'surf.start': { n: 2, gain: 0.18, make(v) {
    const r = rng(840 + v), p = [1, 1.08][v], o = buf(0.6);
    beat(o, rec('blech' + (v ? 4 : 2), 1.15 * p, [['low', 180, 0.7, -8]], { sec: 0.16, fade: 0.1 }), 0.6); beat(o, sole(r, 1.1 * p), 0.35); beat(o, sole(r, 1.3 * p), 0.25, 0.028);
    lay(o, perc(rec('halle2', 1.18 * p, [['hp', 400], ['lp', 5000]], { sec: 0.5, fade: 0.2 }), 0.16), 0.5); lay(o, env(rec('klinge' + v, 0.5 * p, [['lp', 7000]], { sec: 0.3, fade: 0.2 }), [[0, 0.2], [0.12, 1]]), 0.3, 0.012);
    lay(o, env(rec('zischen', 0.72 * p, [['hp', 450], ['peak', 6300 * p, 4, -7], ['lp', 6500]], { from: 0.25 * v, sec: 0.56 }), [[0, 0.15], [0.2, 1], [0.32, 0.9], [0.55, 0]]), 0.5); lay(o, env(rec('rutschen', 1.5 * p, [['hp', 200], ['lp', 2200]], { from: 0.4 + 0.5 * v, sec: 0.56 }), [[0, 0.5], [0.1, 1], [0.55, 0]]), 0.32);
    return done(o, 0.56, 0.24, 1.3, -11);
  } },
  // Gleiten auf Blech bei hohem Tempo: seidiges Zischen, darunter singt die lange Stahlwand. Kein Rattern, das gehört slide.metal.
  'surf.loop': { n: 1, gain: 0.084, loop: true, make() {
    const r = rng(850), sec = LOOP / SR, a = drift(r, 11, sec), b = drift(r, 8, sec), c = drift(r, 14, sec), o = buf(sec), silk = weave(rec('zischen', 0.72, [['peak', 6300, 4, -7]]), LOOP, r, 0.4);
    lay(o, lap(silk, (x) => swell(svf(filter(x, 'hp', 450), 'lp', (t) => 4200 + 3800 * a(t), 0.6), (t) => 0.7 + 0.3 * c(t))), 0.8);
    lay(o, swell(through(gain(silk, 0.2), rec('halle2', 0.94, [['hp', 260], ['peak', 587, 8, -4], ['high', 900, 0.7, 6]])), (t) => 0.5 + 0.5 * b(t)), 0.26);
    lay(o, swell(lap(weave(rec('rutschen', 1.6), LOOP, r, 0.3), (x) => eq(x, [['hp', 380], ['lp', 2200]])), (t) => 0.6 + 0.4 * a(t)), 0.25);
    return round(o);
  } },
  // Flitscht wie ein flacher Stein übers Wasser: kurzer Klatscher, das Loch schnappt mit steigendem Ton zu, ein Fächer Tropfen
  skim: { n: 3, gain: 0.30, make(v) {
    const p = [1, 0.9, 1.12][v], o = buf(0.44);
    beat(o, rec('spritzer', [0.8, 0.66, 0.95][v], [['lp', 9500]], { sec: 0.46, fade: 0.2 }), 1, 0.004); beat(o, rec('nass' + v, 1.05 * p, [['low', 300, 0.7, -3]]), 0.5); lay(o, rec('platsch' + (v ? 0 : 1), [0.95, 0.8, 1.1][v], [['hp', 250]], { sec: 0.3, fade: 0.2 }), 0.3, 0.02); beat(o, rec('klaps', 0.8 * p, [['lp', 2600]], { sec: 0.06, fade: 0.04 }), 0.25);
    lay(o, perc(osc(0.12, (t) => (420 + 9000 * t) * p), 0.03, { a: 0.006 }), 0.3, 0.012); lay(o, thump(0.05, 230 * p, 130 * p, 0.012), 0.3); lay(o, rec('tropfen', 1.3 * p, [['lp', 9000]], { sec: 0.26, fade: 0.12 }), 0.3, 0.1);
    return done(o, 0.42, 0.18, 1.3, -11);
  } },
};
