// Klänge zum Movement: Schritte, Sprung, Slide, Wand, Haken, Wind, Wasser. Alles gerechnet, keine Samples.
// Prinzip: Ein kurzer Kontakt regt einen Körper an (Resonatoren), darüber liegt das Material als viele kleine Körner.
import { SR, rng, range, buf, len, gen, noise, pink, osc, perc, env, each, filter, svf, mix, norm, peak, fade, trim, drive } from './dsp.js';

const TAU = Math.PI * 2;

/* ------------------------------------------------------------- Bausteine */
// Schicht mit bekanntem Pegel: erst auf Spitze 1, dann mit g dazu
const lay = (o, x, g, at = 0) => mix(o, norm(x), g, at);
// Abschluss: unter 48 Hz ist nur Gewummer, danach wird mit hot leicht übersteuert. Das macht kurze Klänge dicht, ohne die Spitze zu heben.
const done = (o, sec, out = 0.02, hot = 1.5) => trim(norm(drive(norm(filter(fade(o.slice(0, len(sec)), 0, out), 'hp', 48)), hot), 0.95));
// Kraftstoß eines Kontakts, T = Dauer. Weiche Sohle = langer Stoß = die hohen Moden bleiben von selbst stumm.
const press = (T) => gen(T, (t) => Math.sin(Math.PI * t / T) ** 2 * 2 / (T * SR));
// Körper: Resonatoren [Hz, Abklingzeit, Lautstärke], angeregt von x. p verstimmt alle zusammen,
// bend = so viel höher klingt dünnes Blech im ersten Moment, weil es sich beim Tritt spannt.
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
// Viele winzige Schläge: one(q) mit q = 0..1 liefert [Zeit, Hz, Abklingzeit, Lautstärke, Gleiten Hz/s]. Sand, Schotter, Kette, Tropfen.
// wrap = im Kreis, für Schleifen
function grains(sec, n, r, one, wrap = false) {
  const o = buf(sec), N = o.length;
  for (let k = 0; k < n; k++) {
    const [t, f, tau, a, up = 0] = one(k / n), s = Math.round(t * SR), d = Math.exp(-1 / (tau * SR)), m = Math.round(tau * 7 * SR);
    let p = r(), e = a;
    for (let i = 0; i < m; i++) { const j = s + i; if (j >= N && !wrap) break; o[j % N] += Math.sin(p * TAU) * e; p += (f + up * i / SR) / SR; e *= d; }
  }
  return o;
}
// Harter Anschlag: ein Rauschstoß je Band [Hz, Abklingzeit, Lautstärke]. Echter Beton hat unzählige krumme Moden, einzelne Töne hört man da nicht.
// Kein Tritt trifft wie der andere, darum schwanken die Bänder
function knock(r, bands, p = 1, w = 1) {
  const o = buf(0.12);
  for (const [f, tau, a] of bands) lay(o, puff(Math.min(0.12, tau * w * 8), r, f * p, 0.8, tau * w), a * range(r, 0.6, 1.25));
  return o;
}
// Ein Körnchen: anderthalb Schwingungen, also ein breiter Knacks und kein Ton
const grit = (r, t, f, a) => [t, f, range(r, 0.35, 0.9) / f, a];
// Zufällige Zeit, meistens früh: so streuen Körner nach einem Aufprall
const soon = (r, tau) => -Math.log(1 - r() * 0.97) * tau;
const thump = (sec, f0, f1, tau, drop = 0.012) => perc(osc(sec, (t) => f1 + (f0 - f1) * Math.exp(-t / drop)), tau, { a: 0.0015 });
const puff = (sec, r, f, q, tau, a = 0.0004) => perc(filter(noise(sec, r), 'bp', f, q), tau, { a });
// Bewegte Luft: gefiltertes Rauschen, dessen Band mit f(t) wandert
const swish = (sec, r, f, q, pts) => env(svf(noise(sec, r), 'bp', f, q), pts);
const times = (x, y) => each(x, (v, t, i) => v * y[i]);
// Stoff: wie Luft, aber er reißt in Falten, und obenrum ist er stumpf
function cloth(sec, r, f, pts, q = 0.8) {
  const fold = filter(noise(sec, r), 'lp', 70), k = 1 / peak(fold);
  return env(filter(svf(times(noise(sec, r), each(fold, (v) => 0.25 + Math.abs(v) * k)), 'bp', f, q), 'lp', 4200), pts);
}

/* ------------------------------------------------------------- Schleifen */
// Ohne Naht: Zufall liegt im Kreis, und das Ende der Schleife läuft als Vorlauf voraus. So sind Filter und Nachklang am Anfang schon eingeschwungen.
const lap = (x, fn, pre = 0.3) => { const k = len(pre), e = new Float32Array(x.length + k); e.set(x.subarray(x.length - k)); e.set(x, k); return fn(e).slice(k); };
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
// Ruckgleiten: Die Reibung hält und reißt wieder los, rate mal pro Sekunde. wild = Unregelmäßigkeit, lo = schwächster Ruck
function judder(sec, r, rate, tau, wild, lo) {
  const o = buf(sec), N = o.length, n = Math.round(sec * rate), hit = new Float32Array(N), d = Math.exp(-1 / (tau * SR));
  for (let k = 0; k < n; k++) hit[Math.floor((k + wild * r()) / n % 1 * N)] = range(r, lo, 1);
  for (let i = 0, e = 0, s = 0; i < N * 2; i++) { e = Math.max(e * d, hit[i % N]); s += (e - s) * 0.025; if (i >= N) o[i - N] = s; }
  return o;
}
const floor = (g, lo) => each(g.slice(), (v) => lo + (1 - lo) * v);
const round = (x) => norm(drive(norm(lap(x, (y) => filter(y, 'hp', 60))), 1.4), 0.95);

/* ------------------------------------------------------------ Untergründe */
// Ein Fuß trifft auf: p = Tonhöhe, b = Helligkeit (0 Ferse, 1 Ballen), w = Wucht (1 Schritt, 2 Landung)
const HIT = {
  // Trocken und hart, zwischen Sohle und Beton knirscht feiner Sand
  stone(r, p, b, w) {
    const sec = 0.09 + 0.06 * w, o = buf(sec);
    lay(o, thump(sec, 148 * p, 100 * p, 0.0085 * w), (0.27 - 0.1 * b) * (0.5 + 0.5 * w)); mix(o, press(0.0005), 5);
    lay(o, knock(r, [[165, 0.009, 0.36], [310, 0.0085, 0.58], [590, 0.0055, 0.9], [1130, 0.0034, 1], [2250, 0.0025, 0.8 + 0.2 * b], [4400, 0.003, 0.38 + 0.12 * b]], p, 0.7 + 0.3 * w), 0.65 + 0.2 * w);
    lay(o, env(filter(filter(noise(sec, r), 'bp', 3700 * p, 0.7), 'hp', 1500), [[0, 0.2], [0.005, 1], [0.012, 0.5], [0.028 * w, 0]]), 0.12);
    lay(o, grains(sec, 46 * w, r, () => grit(r, 0.002 + soon(r, 0.0085 * w), range(r, 1800, 5600) * p, r() ** 2)), 0.3 + 0.08 * b);
    return o;
  },
  // Containerdach: dünnes Blech beult unter dem Tritt ein, dröhnt hohl und schlägt noch ein paar Mal auf den Rahmen
  metal(r, p, b, w) {
    const sec = 0.17 + 0.1 * w, x = buf(0.08), o = buf(sec), t0 = 0.8 + 0.2 * w;
    mix(x, press(0.0021 - 0.0007 * b)); mix(x, puff(0.005, r, 2600, 0.5, 0.001), 0.12 + 0.06 * b);
    for (let k = 0, t = range(r, 0.007, 0.011), g = 0.09; k < 5; k++, t += range(r, 0.006, 0.013), g *= 0.66) mix(x, puff(0.003, r, 3000, 0.7, 0.0006), g, t);
    const low = [96, 137, 174, 218, 267, 322, 384, 455, 541, 640, 762], high = [905, 1080, 1270, 1490, 1760, 2080, 2470, 2930, 3480, 4250];
    lay(o, ring(x, low.map((f, i) => [f, (0.056 - i * 0.0022) * t0, range(r, 0.35, 1) * Math.min(1, 0.5 + 0.2 * i)]), sec, p, 0.07), 1);
    lay(o, ring(x, high.map((f, i) => [f * range(r, 0.98, 1.02), (0.037 - i * 0.0024) * t0, range(r, 0.3, 1)]), sec, p), 0.36 + 0.2 * w + 0.08 * b);
    lay(o, knock(r, [[700, 0.004, 0.7], [1500, 0.0028, 1], [3100, 0.002, 0.7]], p), 0.3);
    return o;
  },
  // Stegplanke: dumpf und hohl, ein loses Brett klappert kurz nach
  wood(r, p, b, w) {
    const sec = 0.12 + 0.08 * w, x = buf(0.03), o = buf(sec);
    mix(x, press(0.0013 - 0.0004 * b)); mix(x, puff(0.01, r, 900, 0.5, 0.0025), 0.05); mix(x, press(0.0006), 0.24 + 0.1 * b, range(r, 0.008, 0.013));
    const hz = [148, 196, 251, 317, 389, 468, 563, 672, 801, 962, 1170, 1430, 1770, 2240], amp = [0.45, 0.7, 0.9, 1, 1, 1, 1, 0.95, 0.85, 0.7, 0.55, 0.42, 0.32, 0.22];
    lay(o, ring(x, hz.map((f, i) => [f * range(r, 0.94, 1.06), 0.024 - i * 0.0014, range(r, 0.32, 1) * amp[i]]), sec, p), 1);
    lay(o, knock(r, [[420, 0.008, 1], [950, 0.005, 0.8], [2000, 0.0028, 0.4]], p, w), 0.26);
    return o;
  },
  // Weich: erst gibt der Sand nach, dann reiben hunderte Körner aneinander, einzelne brechen laut. Die Ferse sinkt kurz ein, der Ballen schiebt länger.
  sand(r, p, b, w) {
    const sec = 0.1 + 0.08 * w, o = buf(sec), D = 0.012 * w + 0.01 * b, k = w * (0.7 + 0.3 * b);
    lay(o, thump(sec, 118 * p, 84 * p, 0.012 * w, 0.01), 0.24 - 0.12 * b);
    lay(o, env(filter(filter(noise(sec, r), 'lp', 1300 * p, 0.6), 'hp', 260), [[0, 0.3], [0.007, 1], [0.022 * k, 0.4], [0.075 * k, 0, 2]]), 0.42);
    lay(o, env(filter(noise(sec, r), 'bp', 2700 * p, 0.55), [[0, 0.35], [0.008, 1], [0.026 * k, 0.36], [0.08 * k, 0, 2]]), 0.3);
    lay(o, grains(sec, 220 * w, r, () => grit(r, soon(r, D), range(r, 1500, 5200) * p, r() ** 3)), 0.5);
    lay(o, grains(sec, 14 * w, r, () => { const t = soon(r, D * 1.3); return grit(r, t, range(r, 800, 2600) * p, range(r, 0.4, 1) * Math.exp(-t / D / 2)); }), 0.42);
    return o;
  },
};
const SEED = { stone: 100, metal: 200, wood: 300, sand: 400 }, SCUFF = { stone: 1, metal: 0.4, wood: 0.25, sand: 1 }; // Schlurfen braucht Sand unter der Sohle
// Tonhöhe, Abstand Ferse zu Ballen, Lautstärke des Ballens, Schlurfen dazwischen: bewusst weit gestreut, sonst klingt es nach Maschinengewehr
const FEET = [[1, 0.034, 0.62, 0], [0.87, 0.047, 0.5, 0.2], [1.13, 0.028, 0.7, 0.06], [0.94, 0.056, 0.44, 0.12], [1.07, 0.041, 0.56, 0], [0.81, 0.038, 0.66, 0.16]];
function step(on, v, sec) {
  const r = rng(SEED[on] + v), [p, gap, ball, drag] = FEET[v], o = buf(0.4);
  lay(o, HIT[on](r, p, 0, 1), 1); lay(o, HIT[on](r, p * 1.3, 1, 1), ball, gap);
  if (drag) lay(o, cloth(gap + 0.02, r, () => 2100 * p, [[0, 0], [gap * 0.7, 1], [gap + 0.015, 0]]), drag * SCUFF[on]);
  return done(o, sec);
}
// Was nach der Landung noch zu hören ist, verrät den Boden: rieselnder Sand, scheppernder Rahmen, klappernde Planke, Sandfontäne
const AFTER = {
  stone: (r, p) => grains(0.3, 90, r, () => { const t = 0.02 + soon(r, 0.065); return [t, range(r, 1600, 4600) * p, range(r, 0.0002, 0.0008), r() ** 2 * Math.exp(-t / 0.07)]; }),
  metal(r, p) {
    const x = buf(0.2);
    for (let k = 0, t = 0.03, g = 1; k < 6; k++, t += range(r, 0.012, 0.03), g *= 0.7) mix(x, press(0.0005), g, t);
    return ring(x, [[690, 0.022, 0.6], [1130, 0.02, 1], [1720, 0.016, 1], [2540, 0.012, 0.8], [3650, 0.008, 0.6]], 0.3, p);
  },
  wood(r, p) {
    const x = buf(0.2);
    mix(x, press(0.0009), 1, range(r, 0.045, 0.055)); mix(x, press(0.0007), 0.6, range(r, 0.082, 0.1)); mix(x, press(0.0007), 0.3, range(r, 0.12, 0.135));
    return ring(x, [[395, 0.018, 0.8], [640, 0.013, 1], [980, 0.008, 0.9], [1490, 0.005, 0.7]], 0.3, p);
  },
  sand: (r, p) => grains(0.3, 320, r, () => grit(r, 0.03 + 0.2 * r() ** 1.6, range(r, 1800, 5600) * p, r() ** 3)),
};
// Beide Füße fast zugleich, darunter das Körpergewicht, darüber die Jacke
// Tonhöhe, dann der Schlag darunter: von Hz, bis Hz, Abklingzeit, Lautstärke
const BODY = { stone: [1, 122, 74, 0.02, 0.34], metal: [0.92, 104, 84, 0.034, 0.3], wood: [1.16, 176, 118, 0.017, 0.4], sand: [1, 98, 60, 0.027, 0.46] };
function land(on, v) {
  const r = rng(SEED[on] + 50 + v), [q, f0, f1, tau, g] = BODY[on], p = q * [0.84, 0.75, 0.93][v], o = buf(0.5);
  lay(o, HIT[on](r, p, 0, 2), 1); lay(o, HIT[on](r, p * 1.17, 0.4, 2), 0.72, 0.009 + v * 0.004);
  lay(o, thump(0.2, f0, f1, tau, 0.016), g);
  lay(o, AFTER[on](r, p * 1.1), { stone: 0.2, metal: 0.24, wood: 0.3, sand: 0.2 }[on]);
  lay(o, cloth(0.24, r, (t) => 1150 - 2600 * t, [[0, 0], [0.02, 1], [0.08, 0.4], [0.17, 0]], 1), 0.13, 0.008);
  return done(o, on === 'metal' ? 0.3 : 0.26, 0.07);
}
/* ------------------------------------------------------------ Stahl, Ton */
// Geschmiedeter Haken: dichte, krumme Teiltöne, die schnell ersticken. Hz als Vielfache vom Grundton.
const STEEL = [[1, 0.034, 0.7], [1.37, 0.03, 0.8], [1.83, 0.028, 1], [2.41, 0.025, 0.9], [3.08, 0.021, 0.8], [3.92, 0.018, 0.75], [4.77, 0.014, 0.6], [6.1, 0.011, 0.5], [7.9, 0.008, 0.4]];
const steel = (x, r, f, long, sec) => ring(x, STEEL.map(([k, t, a]) => [k * f * range(r, 0.97, 1.03), t * long, a * range(r, 0.6, 1)]), sec);
// Kettenglied
const link = (r, p = 1) => ring(press(0.0003), [[range(r, 2100, 2900) * p, 0.006, 1], [range(r, 3300, 4400) * p, 0.005, 0.8], [range(r, 5200, 6800) * p, 0.003, 0.5]], 0.045);
// Warmer Holzton wie von einer kleinen Marimba: Holzstäbe haben ihre Obertöne beim Vierfachen und Zehnfachen.
// Der Grundton liegt doppelt: einer schlägt, einer schwingt nach, damit der Ton auch dreimal so schnell abgespielt noch über dem Wind steht.
const BAR = [[1, 0.044, 0.75], [1.004, 0.14, 0.45], [2.003, 0.045, 0.4], [3.97, 0.025, 0.36], [6.2, 0.01, 0.16], [9.7, 0.005, 0.16]];
function pluck(f, r, sec = 0.32) {
  const o = buf(sec);
  lay(o, ring(press(0.0002), BAR.map(([k, t, a]) => [k * f, t, a]), sec, 1, 0.012), 1);
  lay(o, thump(0.06, 0.46 * f, 0.36 * f, 0.009), 0.22); lay(o, puff(0.02, r, 2500, 0.6, 0.002), 0.36);
  lay(o, swish(sec, r, (t) => 2200 + 5000 * t, 1.1, [[0, 0.2], [0.012, 1], [0.12, 0.25], [sec, 0]]), 0.055);
  return o;
}

/* ------------------------------------------------------------------ Klänge */
const P = [1, 0.87, 1.13];
export const MOVES = {
  'step.stone': { n: 6, gain: 0.24, make: (v) => step('stone', v, 0.13) },
  'step.metal': { n: 6, gain: 0.21, make: (v) => step('metal', v, 0.24) },
  'step.wood': { n: 5, gain: 0.24, make: (v) => step('wood', v, 0.15) },
  'step.sand': { n: 5, gain: 0.21, make: (v) => step('sand', v, 0.16) },
  'land.stone': { n: 3, gain: 0.47, make: (v) => land('stone', v) },
  'land.metal': { n: 3, gain: 0.35, make: (v) => land('metal', v) },
  'land.wood': { n: 2, gain: 0.5, make: (v) => land('wood', v) },
  'land.sand': { n: 2, gain: 0.34, make: (v) => land('sand', v) },
  // Zusatzschicht für tiefe Stürze: Schlag, die Jacke atmet aus, Schotter rollt nach
  'land.hard': { n: 2, gain: 0.46, make(v) {
    const r = rng(540 + v), p = [1, 0.9][v], o = buf(0.55), t2 = 0.07 + 0.018 * v;
    lay(o, drive(thump(0.3, 122 * p, 66 * p, 0.046, 0.02), 3.2), 0.85); lay(o, thump(0.15, 130 * p, 78 * p, 0.024), 0.5, t2);
    lay(o, puff(0.08, r, 560 * p, 0.5, 0.014), 0.85); lay(o, puff(0.06, r, 850 * p, 0.5, 0.01), 0.45, t2);
    lay(o, swish(0.32, r, (t) => 520 + 700 * Math.exp(-t / 0.05), 1.3, [[0, 0], [0.016, 1], [0.07, 0.55], [0.24, 0]]), 0.5, 0.01);
    lay(o, cloth(0.3, r, (t) => 1500 - 2200 * t, [[0, 0], [0.03, 1], [0.12, 0.4], [0.28, 0]]), 0.3, 0.012);
    lay(o, grains(0.55, 150, r, () => { const t = 0.03 + soon(r, 0.1); return [t, range(r, 900, 3800), range(r, 0.0003, 0.0014), r() ** 3 * Math.exp(-t / 0.16)]; }), 0.42);
    return done(o, 0.5, 0.14);
  } },
  // Die Sohle drückt sich ab, dann reißt der Stoff nach oben
  jump: { n: 3, gain: 0.17, make(v) {
    const r = rng(500 + v), p = P[v], o = buf(0.21);
    lay(o, thump(0.06, 178 * p, 118 * p, 0.0085), 0.5); mix(o, press(0.0006), 3); lay(o, knock(r, [[320, 0.007, 0.7], [680, 0.006, 1], [1500, 0.005, 0.9], [3100, 0.004, 0.45]], p), 0.6);
    lay(o, grains(0.05, 26, r, () => grit(r, r() * 0.02, range(r, 1800, 5000) * p, r() ** 2)), 0.2);
    lay(o, cloth(0.18, r, (t) => (700 + 8000 * t) * p, [[0, 0.3], [0.03, 1], [0.075, 0.5], [0.17, 0]]), 0.62);
    return done(o, 0.17, 0.05);
  } },
  // Die Belohnung fürs Timing. Wird mit jeder Kette höher abgespielt (bis Tempo 3), darum sitzt über 5 kHz nur der Anschlag.
  perfect: { n: 1, gain: 0.54, make: () => done(pluck(523.25, rng(7)), 0.32, 0.08, 0.5) },
  // Hüfte und Sohle setzen auf, dann zieht es dich über den Boden. Geht in die Schleife über.
  'slide.start': { n: 2, gain: 0.27, make(v) {
    const r = rng(560 + v), p = P[v], o = buf(0.42), grip = judder(0.42, r, 60, 0.012, 1.4, 0.15);
    lay(o, thump(0.12, 138 * p, 82 * p, 0.018), 0.6); lay(o, puff(0.06, r, 780 * p, 0.5, 0.009), 0.55);
    lay(o, times(swish(0.42, r, (t) => (1000 + 1900 * Math.exp(-t / 0.1)) * p, 0.6, [[0, 0.25], [0.022, 1], [0.13, 0.55], [0.4, 0]]), floor(grip, 0.3)), 0.85);
    lay(o, grains(0.4, 170, r, () => grit(r, 0.004 + soon(r, 0.08), range(r, 1300, 4800), r() ** 3)), 0.36);
    return done(o, 0.4, 0.15);
  } },
  // Raues Reißen über Beton: Zischen, Körper und Rumpeln hängen am selben Ruckeln, sonst klingt es nach Radio ohne Sender
  'slide.stone': { n: 1, gain: 0.25, loop: true, make() {
    const sec = 1.6, r = rng(580), o = buf(sec), a = drift(r, 7, sec), b = drift(r, 5, sec), grip = judder(sec, r, 46, 0.014, 1.6, 0.12), rub = times(noise(sec, r), floor(grip, 0.13));
    lay(o, lap(rub, (x) => swell(filter(svf(x, 'bp', (t) => 1700 + 1000 * a(t), 0.7), 'lp', 7500), (t) => 0.55 + 0.45 * b(t))), 0.7);
    lay(o, lap(rub, (x) => svf(x, 'bp', (t) => 560 + 320 * b(t), 1)), 0.6); lay(o, lap(rub, (x) => filter(filter(x, 'lp', 230), 'hp', 85)), 0.42);
    lay(o, times(grains(sec, 900, r, () => grit(r, r() * sec, range(r, 1200, 5000), r() ** 4), true), floor(grip, 0.4)), 0.4);
    return round(o);
  } },
  // Die Rippen vom Containerblech rattern unter dir durch, darüber singt das Blech
  'slide.metal': { n: 1, gain: 0.38, loop: true, make() {
    const sec = 1.6, r = rng(590), o = buf(sec), n = 64, rib = buf(sec), beat = buf(sec), a = drift(r, 6, sec), b = drift(r, 5, sec), c = drift(r, 7, sec);
    // Jede Rippe gibt dem Blech einen Schlag und reißt kurz an der Sohle
    for (let k = 0; k < n; k++) {
      const t = (k + 0.2 * r()) * sec / n, g = range(r, 0.4, 1) * (0.55 + 0.45 * b(t));
      mix(rib, press(0.0008), g, t); mix(rib, puff(0.008, r, 2400, 0.5, 0.002), 0.12 * g, t);
      mix(beat, gen(0.03, (q) => Math.min(1, q / 0.0008) * Math.exp(-q / 0.0065)), g, t);
    }
    const rub = times(noise(sec, r), floor(beat, 0.2));
    const sheet = [[151, 0.014, 0.5], [214, 0.0135, 0.8], [293, 0.013, 1], [387, 0.0125, 1], [498, 0.012, 1], [642, 0.011, 0.95], [838, 0.01, 0.9], [1090, 0.009, 0.8], [1460, 0.0075, 0.7], [1980, 0.006, 0.6], [2760, 0.0045, 0.5]];
    lay(o, lap(rib, (y) => ring(y, sheet, sec + 0.3)), 0.95);
    lay(o, lap(rub, (y) => filter(svf(y, 'bp', (t) => 1900 + 1200 * a(t), 0.7), 'lp', 7000)), 0.5);
    lay(o, lap(rub, (y) => swell(svf(y, 'bp', (t) => 760 + 260 * c(t), 20), (t) => 0.12 + 0.88 * a(t) ** 2)), 0.32); lay(o, lap(rub, (y) => swell(svf(y, 'bp', (t) => 1840 + 520 * a(t), 24), (t) => 0.08 + 0.92 * c(t) ** 2)), 0.17);
    return round(o);
  } },
  // Harter Tritt, dann reißt es dich nach oben
  walljump: { n: 3, gain: 0.49, make(v) {
    const r = rng(600 + v), p = P[v], o = buf(0.4);
    lay(o, thump(0.16, 148 * p, 74 * p, 0.027, 0.014), 0.8);
    mix(o, press(0.0005), 6); lay(o, knock(r, [[210, 0.017, 0.8], [380, 0.014, 0.9], [720, 0.01, 1], [1350, 0.0065, 1], [2600, 0.0042, 0.75], [5000, 0.003, 0.4]], p), 1.25);
    lay(o, ring(press(0.0011), [[287, 0.026, 1], [421, 0.02, 1], [633, 0.014, 0.9], [955, 0.009, 0.7]], 0.15, p), 0.4);
    lay(o, grains(0.12, 44, r, () => grit(r, soon(r, 0.016), range(r, 1500, 5000) * p, r() ** 2)), 0.26);
    lay(o, swish(0.36, r, (t) => (430 + 6800 * t) * p, 1.6, [[0, 0.05], [0.09, 1], [0.17, 0.5], [0.35, 0]]), 0.58);
    return done(o, 0.36, 0.09);
  } },
  // Hand und Sohle greifen nacheinander
  'wallrun.start': { n: 2, gain: 0.33, make(v) {
    const r = rng(620 + v), p = P[v], o = buf(0.26), t2 = 0.046 + 0.012 * v;
    mix(o, press(0.0007), 4); lay(o, knock(r, [[230, 0.012, 0.7], [450, 0.01, 1], [900, 0.0065, 1], [1800, 0.004, 0.7], [3600, 0.003, 0.35]], p), 1);
    lay(o, thump(0.08, 176 * p, 118 * p, 0.012), 0.35, t2); lay(o, puff(0.06, r, 950 * p, 0.6, 0.009), 0.42, t2);
    lay(o, cloth(0.22, r, (t) => (1500 - 3200 * t) * p, [[0, 0.1], [0.05, 1], [0.1, 0.6], [0.21, 0]]), 0.55, 0.01);
    return done(o, 0.24, 0.08);
  } },
  // Nur Reibung und Luft: Die Schritte an der Wand spielt index.js dazu, ein eigener Takt würde dagegen stolpern.
  // Leise und ohne Tiefen, sonst verschluckt die Schleife genau diese Schritte
  'wallrun.loop': { n: 1, gain: 0.11, loop: true, make() {
    const sec = 1.6, r = rng(632), a = drift(r, 6, sec), b = drift(r, 7, sec), c = drift(r, 9, sec), o = buf(sec), rub = times(noise(sec, r), floor(judder(sec, r, 30, 0.017, 1.7, 0.1), 0.16));
    lay(o, lap(rub, (x) => swell(filter(svf(x, 'bp', (t) => 950 + 750 * a(t), 0.7), 'lp', 3800), (t) => 0.45 + 0.55 * c(t))), 0.7); lay(o, lap(rub, (x) => filter(filter(x, 'bp', 330, 0.8), 'hp', 120)), 0.2);
    lay(o, lap(noise(sec, r), (x) => swell(svf(x, 'bp', (t) => 520 + 520 * b(t), 1.5), (t) => 0.25 + 0.75 * b(t))), 0.32);
    return round(o);
  } },
  // Beide Hände auf die Kante, dann zieht sich der Körper hoch
  mantle: { n: 2, gain: 0.35, make(v) {
    const r = rng(640 + v), p = P[v], o = buf(0.42), hand = (q) => mix(knock(r, [[190, 0.013, 0.8], [370, 0.011, 1], [760, 0.007, 0.9], [1500, 0.0045, 0.65], [2900, 0.003, 0.3]], p * q), press(0.0009), 4);
    lay(o, hand(1), 0.9); lay(o, hand(1.16), 0.7, 0.052 + 0.014 * v);
    lay(o, cloth(0.4, r, (t) => (520 + 1700 * Math.min(1, t / 0.25)) * p, [[0, 0.1], [0.05, 0.6], [0.15, 1], [0.23, 0.45], [0.38, 0]]), 0.42);
    return done(o, 0.4, 0.13);
  } },
  // Druckluft wirft den Haken, die Kette rasselt hinterher und wird leiser
  'hook.fire': { n: 2, gain: 0.43, make(v) {
    const r = rng(660 + v), p = [1, 0.92][v], o = buf(0.42), chain = buf(0.42);
    lay(o, thump(0.12, 190 * p, 88 * p, 0.022, 0.012), 0.8); lay(o, ring(press(0.0012), [[238, 0.024, 1], [476, 0.016, 0.8], [742, 0.011, 0.7], [1210, 0.006, 0.5]], 0.14, p), 0.6);
    lay(o, perc(svf(noise(0.2, r), 'lp', (t) => 600 + 6500 * Math.exp(-t / 0.018), 0.8), 0.024), 0.75);
    for (let t = 0.022; t < 0.34; t += range(r, 0.85, 1.15) * (0.006 + 0.022 * t)) mix(chain, link(r, p * (1.1 - 0.6 * t)), range(r, 0.5, 1), t);
    lay(o, env(filter(chain, 'lp', 7000), [[0, 0], [0.04, 1], [0.18, 0.5], [0.36, 0]]), 0.4);
    lay(o, swish(0.36, r, (t) => 2900 - 4200 * t, 1.6, [[0, 0], [0.03, 1], [0.15, 0.4], [0.34, 0]]), 0.2);
    return done(o, 0.36, 0.1);
  } },
  // Der Haken schlägt ein, die Klauen beißen zu, die Kette strafft sich
  'hook.hit': { n: 2, gain: 0.64, make(v) {
    const r = rng(680 + v), p = [1, 0.89][v], o = buf(0.42), x = buf(0.06), t2 = 0.018 + 0.005 * v;
    mix(x, press(0.0004)); mix(x, puff(0.006, r, 3600, 0.5, 0.0012), 0.3); mix(x, press(0.0004), 0.6, t2); mix(x, puff(0.004, r, 4200, 0.5, 0.0008), 0.2, t2);
    lay(o, steel(x, r, 760 * p, 1.5, 0.4), 1);
    lay(o, ring(press(0.0012), [[205, 0.036, 1], [318, 0.03, 0.9], [471, 0.024, 0.8]], 0.25, p), 0.5); lay(o, thump(0.08, 210 * p, 120 * p, 0.013), 0.5);
    lay(o, knock(r, [[520, 0.008, 0.8], [1300, 0.005, 1], [3000, 0.0035, 0.9], [6500, 0.0025, 0.5]], p), 0.6); lay(o, knock(r, [[900, 0.005, 1], [2600, 0.003, 0.8]], p), 0.3, t2);
    for (let k = 0, t = 0.05; k < 5; k++, t += range(r, 0.016, 0.034)) lay(o, link(r), 0.13 * 0.8 ** k, t);
    return done(o, 0.38, 0.14);
  } },
  // Motorwinde: Sperrklinke auf dem Zahnrad, jeder vierte Zahn schlägt härter
  'hook.loop': { n: 1, gain: 0.27, loop: true, make() {
    const sec = 1.28, r = rng(700), n = 36, rate = n / sec, x = buf(sec), o = buf(sec), w = drift(r, 5, sec);
    for (let k = 0; k < n; k++) { const g = (k % 4 ? 0.62 : 1) * range(r, 0.85, 1), t = k * sec / n; mix(x, press(0.0005), g, t); mix(x, puff(0.004, r, 3000, 0.6, 0.0008), 0.25 * g, t); mix(x, press(0.0004), 0.35 * g, t + 0.0115 * range(r, 0.94, 1.06)); }
    lay(o, lap(x, (y) => ring(y, [[286, 0.014, 0.7], [655, 0.01, 0.8], [1140, 0.008, 0.9], [1890, 0.006, 1], [2740, 0.005, 0.9], [4150, 0.003, 0.7]], sec + 0.3)), 0.85);
    const hum = gen(sec, (t) => { const q = TAU * rate * 6 * t + 0.6 * Math.sin(TAU * rate * t); return Math.sin(q) + 0.5 * Math.sin(2 * q + 1) + 0.4 * Math.sin(3 * q + 2) + 0.2 * Math.sin(5 * q); });
    lay(o, swell(hum, (t) => 0.6 + 0.4 * w(t)), 0.13);
    lay(o, times(lap(noise(sec, r), (y) => filter(filter(y, 'bp', 1500, 0.6), 'hp', 300)), floor(judder(sec, r, rate, 0.012, 0, 0.8), 0.35)), 0.24);
    return round(o);
  } },
  // Klinke auf, die Kette peitscht zurück
  'hook.off': { n: 2, gain: 0.28, make(v) {
    const r = rng(720 + v), p = [1, 0.9][v], o = buf(0.36), T = 0.105 + 0.012 * v;
    lay(o, steel(press(0.0004), r, 980 * p, 0.6, 0.12), 0.7); lay(o, puff(0.03, r, 2200, 0.5, 0.004), 0.4); lay(o, thump(0.05, 240, 160, 0.008), 0.4);
    lay(o, swish(0.34, r, (t) => (520 + 2700 * Math.min(1, t / T) ** 2 * Math.exp(-Math.max(0, t - T) / 0.06)) * p, 1.7, [[0, 0], [0.02, 0.15], [T, 1], [T + 0.03, 0.35], [0.31, 0]]), 0.75);
    lay(o, puff(0.04, r, 2600 * p, 0.5, 0.005), 0.6, T); for (let k = 0; k < 3; k++) lay(o, link(r, 0.9), 0.16 * 0.7 ** k, T + 0.01 + k * range(r, 0.02, 0.035));
    return done(o, 0.32, 0.1);
  } },
  // Nichts getroffen: Die Kette fällt klirrend zusammen
  'hook.miss': { n: 1, gain: 0.31, make() {
    const r = rng(740), o = buf(0.52);
    for (let k = 0, t = 0, g = 1; k < 13; k++, t += range(r, 0.012, 0.05), g *= 0.86) { lay(o, link(r, range(r, 0.72, 1.05)), g * range(r, 0.45, 0.8), t); if (r() < 0.5) lay(o, steel(press(0.0004), r, range(r, 900, 1300), 0.45, 0.1), g * 0.3, t + 0.004); }
    lay(o, puff(0.02, r, 2400, 0.5, 0.003), 0.35);
    return done(o, 0.46, 0.16);
  } },
  // Haken lädt noch: trockener Doppelklick, kein Piepsen
  'hook.no': { n: 1, gain: 0.45, make() {
    const r = rng(750), o = buf(0.1), tk = (p) => { const x = buf(0.05); lay(x, ring(press(0.0007), [[430, 0.0055, 1], [760, 0.0045, 1], [1390, 0.003, 0.8], [2300, 0.0018, 0.6]], 0.05, p), 0.8); return lay(x, puff(0.02, r, 2600 * p, 0.7, 0.0016), 0.4); };
    lay(o, tk(1.12), 0.85); lay(o, tk(0.86), 1, 0.04);
    return done(o, 0.085, 0.02);
  } },
  // Sprungplatte: Ventil auf, die Platte schlägt an, die Luft trägt dich nach oben
  pad: { n: 2, gain: 0.52, make(v) {
    const r = rng(760 + v), p = [1, 0.91][v], o = buf(0.66), up = (t) => (t / 0.6) ** 1.3;
    lay(o, drive(thump(0.3, 172 * p, 70 * p, 0.05, 0.02), 2.8), 0.9); lay(o, puff(0.08, r, 640 * p, 0.45, 0.014), 0.8);
    lay(o, steel(press(0.0008), r, 420 * p, 1.1, 0.25), 0.4);
    lay(o, env(svf(noise(0.5, r), 'lp', (t) => 1100 + 5200 * Math.exp(-t / 0.05), 0.7), [[0, 0.7], [0.01, 1], [0.1, 0.4, 2], [0.45, 0, 2]]), 0.6);
    lay(o, swish(0.62, r, (t) => (230 + 1500 * up(t)) * p, 6, [[0, 0], [0.05, 0.6], [0.2, 1], [0.6, 0]]), 0.6);
    lay(o, swish(0.62, r, (t) => (460 + 3000 * up(t)) * p, 5, [[0, 0], [0.08, 0.6], [0.24, 1], [0.6, 0]]), 0.24);
    // Pfeifende Düse: sehr schmales Rauschen, ein Ton aus dem Oszillator klänge hier nach Spielautomat
    lay(o, swish(0.62, r, (t) => (160 + 640 * up(t)) * p, 15, [[0, 0], [0.05, 0.7], [0.18, 1], [0.56, 0]]), 0.34);
    return done(o, 0.62, 0.18);
  } },
  // Fahrtwind im Ohr: tiefes Brausen, darüber Böen, jedes Ohr mit eigenem Wirbel. Die großen Böen ziehen von links nach rechts durch.
  'wind.loop': { n: 1, gain: 0.25, loop: true, make() {
    const sec = 4, gust = drift(rng(779), 9, sec);
    const ear = (seed, late) => {
      const r = rng(seed), own = drift(r, 13, sec), flap = drift(r, 29, sec), b = drift(r, 8, sec), o = buf(sec), g = (t) => 0.6 * gust(t + sec - late) + 0.4 * own(t), x = pink(sec, r);
      lay(o, lap(x, (y) => swell(filter(filter(y, 'lp', 340), 'hp', 85), (t) => (0.45 + 0.55 * g(t)) * (0.55 + 0.45 * flap(t)))), 0.8);
      lay(o, lap(x, (y) => swell(filter(svf(y, 'bp', (t) => 360 + 460 * g(t), 1.2), 'lp', 2400), (t) => 0.2 + 0.8 * g(t))), 0.62);
      lay(o, lap(x, (y) => swell(filter(svf(y, 'bp', (t) => 850 + 900 * b(t), 1.8), 'lp', 5000), (t) => 0.06 + 0.94 * g(t) ** 2)), 0.2);
      return o;
    };
    return norm(norm([ear(780, 0), ear(781, 0.14)]).map((c) => drive(c, 1.4)), 0.95);
  } },
  // Ins Hafenbecken: Aufschlag, Fontäne, das Loch im Wasser fällt gluckernd zu, Blasen steigen, Tropfen fallen
  splash: { n: 2, gain: 0.48, make(v) {
    const r = rng(800 + v), p = [1, 0.88][v], sec = 1.25, o = buf(sec);
    lay(o, thump(0.3, 150 * p, 74 * p, 0.036, 0.02), 0.7); lay(o, perc(svf(noise(0.3, r), 'lp', (t) => 1000 + 6500 * Math.exp(-t / 0.03), 0.6), 0.04), 0.95);
    lay(o, cloth(1, r, (t) => 1100 + 2400 * Math.exp(-t / 0.16), [[0, 0], [0.028, 1], [0.2, 0.42, 2], [0.85, 0, 2]], 0.5), 0.55);
    lay(o, grains(sec, 5, r, (q) => [0.1 + 0.16 * q + 0.02 * r(), range(r, 130, 230) * p, 0.045, 0.6 + 0.4 * r(), 900]), 0.5);
    lay(o, grains(sec, 110, r, (q) => { const f = range(r, 320, 1500) * (0.8 + 0.8 * q); return [0.05 + 0.85 * q ** 1.4 + r() * 0.07, f, 7 / f + 0.003, (1 - 0.85 * q) * r() ** 2, f * 6]; }), 0.6);
    lay(o, grains(sec, 170, r, () => [0.1 + 0.95 * r(), range(r, 2000, 5600), range(r, 0.001, 0.004), r() ** 4, 9000]), 0.22);
    return done(o, 1.2, 0.35);
  } },
  // Willkommen zurück: drei Töne aus der Familie vom perfekten Hop, dazu Luft nach oben
  spawn: { n: 1, gain: 0.41, make() {
    const r = rng(820), o = buf(0.56);
    [392, 523.25, 659.25].forEach((f, k) => lay(o, pluck(f, r), 0.62 + 0.12 * k, k * 0.07));
    lay(o, swish(0.5, r, (t) => 500 + 3400 * t, 1.2, [[0, 0.05], [0.2, 1], [0.5, 0]]), 0.2);
    return done(o, 0.54, 0.18, 0.5);
  } },
};
