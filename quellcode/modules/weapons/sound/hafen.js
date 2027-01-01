// Fundstücke am Kranplatz: Im Partycontainer spielt die Hafenkapelle das Lied des Spiels als Humppa aus einer leicht kaputten Box, auf dem Klo pfeift einer dasselbe Lied.
// Beides mono, trocken und nah. Raum, Entfernung und die dumpfe Containerwand macht die Klang-Maschine.
import { SR, rng, range, len, buf, noise, env, fade, filter, svf, mix, reverb, peak, trim, drive } from './dsp.js';
import { up, finish } from './natur.js';
import { tape } from './tape.js';
import { TAPES } from './data/kneipe.js';

const play = tape(TAPES), TAU = Math.PI * 2, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), midi = (m) => 440 * 2 ** ((m - 69) / 12);
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

/* ------------------------------------------------------- Die Hafenkapelle */
// Viermal so schnell gerechnet, up streckt das Ganze am Ende (siehe natur.js). Mehr als 5,5 kHz kann die Box ohnehin nicht. Alle Töne liegen im Kreis, die Runde hat keine Naht.
const K = 4, STEP = 0.125, BEATS = 40; // 120 Schläge in der Minute: 32 Viertel Lied, 8 Viertel nur umm-pa, zusammen 20 s
// Das Lied steht in modules/music/score.js (PODIUM). Hier hat jeder Ton eine zweite Stimme darunter, wie es sich für eine Dorfkapelle gehört: [Schritt, Länge, Ton, zweite Stimme, Stärke, Verzierung]
const SONG = [
  [0, 5.8, 62, 57, 0.9], [6, 5.9, 69, 66, 1], [12, 3.8, 71, 67, 1, 'mo'], [16, 3.9, 69, 66, 0.85], [20, 1.9, 67, 64, 0.75], [22, 1.9, 66, 62, 0.7], [24, 3.9, 67, 64, 0.85], [28, 3.4, 69, 66, 0.9],
  [32, 5.9, 71, 67, 1], [38, 5.8, 67, 62, 0.85], [44, 3.8, 62, 59, 0.8], [48, 3.9, 64, 59, 0.8], [52, 3.9, 66, 62, 0.85], [56, 6.8, 67, 62, 0.95],
  [64, 5.8, 73, 69, 1], [70, 5.8, 69, 64, 0.85], [76, 3.8, 64, 61, 0.8], [80, 3.9, 66, 62, 0.8], [84, 3.9, 67, 64, 0.85], [88, 3.9, 69, 64, 0.9], [92, 3.8, 73, 67, 0.95],
  [96, 7.7, 74, 66, 1, 'tr'], [104, 3.8, 69, 66, 0.85], [108, 3.8, 66, 62, 0.8], [112, 11, 62, 57, 1, 'vb'],
];
const BACK = [[152, 1.8, 69], [154, 1.8, 67], [156, 1.8, 64], [158, 1.7, 61]]; // das Akkordeon führt allein zurück an den Anfang
const TUBA = [38, 45, 38, 45, 38, 45, 38, 42, 43, 38, 43, 50, 43, 38, 43, 47, 45, 40, 45, 40, 45, 52, 45, 49, 50, 45, 38, 45, 38, 45, 38, 45, 38, 45, 45, 40, 38, 42, 45, 47]; // je Viertel ein Ton: Grundton, Quinte, am Ende ein Schritt zum nächsten Akkord
const D = [57, 62, 66, 69], G = [59, 62, 67, 71], A = [57, 61, 64, 67], PUMP = [...[D, G, A, D].flatMap((c) => Array(8).fill(c)), D, D, A, A, D, D, A, A]; // je Viertel ein Akkord
// Eine Schwingung als Tabelle, Obertöne nach spec(Hz) bis zum Rand der Box
const T = 1024;
function wave(hz, spec) {
  const o = new Float32Array(T + 1);
  for (let h = 1; h * hz < 5300; h++) { const g = spec(h * hz, h), w = TAU * h / T, c = 2 * Math.cos(w), q = h * h * 0.37; if (g < 1e-3) continue; let a = Math.sin(q - w), b = Math.sin(q - 2 * w); for (let i = 0; i <= T; i++) { const y = c * a - b; o[i] += y * g; b = a; a = y; } }
  let e = 0; for (const v of o) e += v * v; e = Math.sqrt(T / e); for (let i = 0; i <= T; i++) o[i] *= e;
  return o;
}
const bump = (f, list) => 10 ** (list.reduce((s, [c, w, g]) => s + g * Math.exp(-((Math.log2(f / c) / w) ** 2)), 0) / 20);
const CASE = [[270, 0.35, 2], [520, 0.3, 4], [820, 0.22, -3], [1180, 0.28, 4], [1750, 0.25, -3], [2500, 0.25, 2], [3500, 0.35, -4]]; // Kasten des Akkordeons: Hz, Breite in Oktaven, dB
const REED = (f, h) => (h === 1 ? 0.75 : 1) / (1 + (f / 1300) ** 1.7) * bump(f, CASE), TREBLE = (f, h) => (h === 1 ? 0.4 : 1) / (1 + (f / 3000) ** 2) * bump(f, CASE), HORN = (edge, slope, thin = 200) => (f) => Math.min(1, (f / thin) ** 0.7) / (1 + (f / edge) ** slope);
// Einen Ton in den Kreis legen. a und b = leise und laute Wellenform, dazwischen blendet loud(t) (0 bis 1), cent(t) = wie weit daneben
function tone(out, at, sec, hz, a, b, cent, loud, g, p = 0) {
  const n = out.length, m = len(sec / K), k = hz * K / SR * T, dt = K / SR;
  let j = ((Math.round(at / K * SR) % n) + n) % n, v = loud(0);
  for (let i = 0; i < m; i += 16) {
    const d = k * 2 ** (cent(i * dt) / 1200), e = Math.min(16, m - i), w = loud((i + 16) * dt), s = (w - v) / 16;
    for (let q = 0; q < e; q++) { p += d; if (p >= T) p -= T; const z = p | 0, f = p - z, x = a[z] + (a[z + 1] - a[z]) * f, y = b[z] + (b[z + 1] - b[z]) * f; out[j] += (x + (y - x) * v) * v * g; v += s; if (++j === n) j = 0; }
    v = w;
  }
}
// Bevor ein Blech klingt, zischt die Luft
function puff(out, at, g, r) { const n = out.length; for (let i = 0, m = len(0.05 / K), j = ((Math.round(at / K * SR) % n) + n) % n; i < m; i++) { const u = i / m; out[j] += (r() * 2 - 1) * g * Math.min(1, u * 6) * (1 - u) ** 2; if (++j === n) j = 0; } }
// Anschlag, Halten, Loslassen
const held = (sec, a, r, sag = 0) => (t) => smooth(t / a) * smooth((sec - t) / r) * (1 - sag * smooth(t / 0.25));
function band() {
  const n = len(BEATS * 4 * STEP / K), r = rng(611), out = new Float32Array(n), low = new Float32Array(n), kept = new Map(), jit = (x) => range(r, -x, x);
  const table = (kind, m, spec) => { const k = kind + m; if (!kept.has(k)) kept.set(k, wave(midi(m), spec)); return kept.get(k); };
  const reed = (at, sec, m, g, spread, a, rel, spec = REED) => { const w = table(spec === REED ? 'r' : 'h', m, spec); for (const c of spread) { const o = c + jit(2); tone(out, at + jit(0.003), sec, midi(m), w, w, () => o, held(sec, a, rel, 0.15), g / Math.sqrt(spread.length), r() * T); } };
  // Umm: die Tuba. Rutscht in den Ton, die Kante ist beim Anblasen hell
  const tuba = (step, l, m, g) => { const sec = l * STEP * range(r, 0.94, 1.04), lip = jit(9), rise = held(sec, 0.028, 0.1); tone(low, step * STEP + jit(0.009), sec, midi(m), table('t', m, HORN(260, 3)), table('T', m, HORN(620, 2.6)), (t) => lip - 70 * Math.exp(-t / 0.022), (t) => rise(t) * (0.66 + 0.34 * Math.exp(-t / 0.08)), g, r() * T); puff(out, step * STEP, g * 0.3, r); };
  TUBA.forEach((m, i) => tuba(i * 4, i === 39 ? 1.9 : 2.7, m, (i % 2 ? 0.34 : 0.4) * range(r, 0.92, 1.06))); tuba(158, 1.9, 49, 0.36);
  // Pa: Akkordeon und kleine Trommel, eine Spur nach der Mitte
  const skin = [0, 1, 2].map(() => { const x = noise(0.16 / K, r); filter(filter(x, 'bp', 1500 * K, 0.5), 'lp', 3200 * K); for (let i = 0; i < x.length; i++) { const t = i * K / SR; x[i] = x[i] * Math.min(1, t / 0.005) * Math.exp(-t / 0.038) + 0.16 * Math.sin(TAU * 205 * t) * Math.min(1, t / 0.004) * Math.exp(-t / 0.045); } return x; });
  const drum = (step, g) => { const x = skin[Math.floor(r() * 3)]; for (let i = 0, j = Math.round((step * STEP + jit(0.005)) / K * SR + n) % n; i < x.length; i++) { out[j] += x[i] * g; if (++j === n) j = 0; } };
  PUMP.forEach((chord, i) => {
    const at = (i * 4 + 2.12) * STEP + jit(0.007), sec = range(r, 0.12, 0.145), g = (i % 2 ? 0.19 : 0.165) * range(r, 0.9, 1.08);
    chord.forEach((m, k) => reed(at + k * 0.002, sec, m, g, [-5, 6], 0.014, 0.05));
    drum(i * 4 + 2.1, i % 2 ? 0.62 : 0.5);
  });
  for (const [s, g] of [[30.9, 0.15], [31.4, 0.18], [62.9, 0.15], [63.4, 0.18], [94.9, 0.15], [95.4, 0.18], [126.4, 0.14], [126.9, 0.17], [127.4, 0.2]]) drum(s, g); for (let k = 0; k < 8; k++) drum(156 + k / 2, 0.09 + 0.024 * k);
  // Die Melodie: zwei Trompeten, die sich nicht ganz einig sind, eine dritte darunter, und das Akkordeon spielt eine Oktave höher mit
  const horn = (at, sec, m, g, off, how) => {
    const lip = off + jit(7), rise = held(sec, range(r, 0.02, 0.034), 0.07), top = m === 66 || m === 73 ? 1 : 2, w = how === 'vb' ? 0.35 : 0.1;
    const orn = how === 'mo' ? (t) => (t > 0.075 && t < 0.15 ? top * 100 : 0) : how === 'tr' ? (t) => (t > 0.22 && t < sec - 0.16 && Math.sin(TAU * 6.6 * (t - 0.22)) > 0 ? 200 : 0) : () => 0;
    tone(out, at, sec, midi(m), table('l', m, HORN(900, 3, 1100)), table('L', m, HORN(2200, 3, 1100)), (t) => lip + orn(t) - 45 * Math.exp(-t / 0.02) + 17 * smooth((t - 0.22) / 0.3) * Math.sin(TAU * 5.4 * t), (t) => rise(t) * (0.7 + 0.3 * Math.exp(-t / 0.09) + w * smooth((t - 0.2) / 0.5)), g, r() * T);
    puff(out, at - 0.004, g * 0.5, r);
  };
  for (const [s, l, m, second, v, how] of SONG) {
    const at = s * STEP + jit(0.012), sec = l * STEP + 0.03;
    horn(at, sec, m, 0.17 * v, -9, how); horn(at + range(r, 0.006, 0.022), sec * range(r, 0.92, 0.99), m, 0.1 * v, 7, how === 'vb' ? how : ''); horn(at + range(r, 0.008, 0.024), sec * 0.97, second, 0.075 * v, 11);
    reed(at + 0.004, sec, m + 12, 0.055 * v, [-11, 0, 12], 0.03, 0.06, TREBLE);
  }
  for (const [s, l, m] of BACK) { reed(s * STEP + jit(0.006), l * STEP, m + 12, 0.085, [-11, 0, 12], 0.022, 0.05, TREBLE); reed(s * STEP + jit(0.006), l * STEP, m, 0.1, [-8, 9], 0.022, 0.05); }
  return [out, low];
}
// Filter mit Anlauf aus dem eigenen Ende, damit die Runde rund bleibt
const circle = (x, fn, pre = 4000) => { const n = x.length, y = new Float32Array(n + pre); y.set(x.subarray(n - pre)); y.set(x, pre); return fn(y).subarray(pre); };
// Ein altes Band: Es leiert langsam und flattert schnell, beides ganze Male je Runde. list = [[Hz, Abweichung, Phase], ...]
function worn(x, sec, list) {
  const n = x.length, o = new Float32Array(n), S = list.map(([f, dev, ph]) => { const w = TAU * Math.round(f * sec) / n; return [w, dev / w, ph]; });
  for (let i = 0; i < n; i++) { let p = i; for (const [w, a, ph] of S) p += a * Math.sin(w * i + ph); const k = Math.floor(p), f = p - k, a = x[(k - 1 + n) % n], b = x[(k + n) % n], c = x[(k + 1) % n], d = x[(k + 2) % n]; o[i] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }
  return o;
}
function party() {
  const [air, low] = band(), n = air.length, x = new Float32Array(n), rattle = new Float32Array(n);
  // Der Saal, in dem die Kapelle damals aufgenommen wurde
  const all = air.map((v, i) => v + low[i] * 0.5), hall = circle(all, (q) => reverb(filter(q, 'hp', 250 * K), { t60: 0.7 / K, sec: q.length / SR, size: 0.75 / K, damp: 0.45, pre: 0.012 / K, seed: 31 })[0], 9000);
  // Die Membran: Die Tuba bringt sie an den Anschlag, dann schnarrt sie, und alles andere wackelt mit
  const push = circle(low, (q) => filter(q, 'hp', 95 * K)), e = peak(push);
  for (let i = 0; i < n; i++) { const v = push[i] / e; rattle[i] = Math.max(0, v - 0.5) * 2; x[i] = (air[i] + hall[i] * 0.3) * (1 - 0.22 * v) + 0.62 * Math.tanh(v * 1.8) * e; }
  const buzz = circle(rattle, (q) => filter(filter(q, 'hp', 900 * K), 'lp', 3400 * K)); for (let i = 0; i < n; i++) x[i] += buzz[i] * 0.7 * e;
  const box = circle(worn(x, BEATS * 4 * STEP, [[0.55, 0.0034, 0], [1.3, 0.0014, 2], [6.9, 0.0009, 1]]), (q) => { for (const [f, w, g] of [[185, 2.2, 5], [430, 1.2, -3], [920, 1.8, 3], [1500, 1.6, -2], [2500, 1.8, 6]]) filter(q, 'peak', f * K, w, g); return filter(q, 'hp', 120 * K); });
  const p = peak(box); for (let i = 0; i < n; i++) box[i] /= p;
  return finish([drive(box, 1.5)], K, 120, 5000, 0.25)[0];
}

/* ------------------------------------------------- Einer pfeift auf dem Klo */
const Z = 2, C = 32; // halbe Abtastrate reicht bis 11 kHz. Tonhöhe und Luft werden alle C Werte neu gesetzt
// Lippen und Luft: ein fast reiner Ton, der sucht, statt zu treffen. list = [[Sekunde, Länge, Ton, Cent daneben, wohin er am Ende rutscht (Halbtöne)], ...], breath = wie viel Luft daneben geht
function whistle(r, sec, list, breath = 1) {
  const n = len(sec / Z), m = Math.ceil(n / C) + 1, dt = C * Z / SR, P = new Float32Array(m), L = new Float32Array(m), B = new Float32Array(m);
  let now = list[0][2] - 1.6, slow = 0, quick = 0, q = 0, lip = 0;
  for (let i = 0; i < m; i++) {
    const t = i * dt; while (q < list.length - 1 && t >= list[q + 1][0]) q++;
    const [at, d, note, off = 0, end = 0] = list[q], u = t - at, last = list[q - 1], tied = last && at - last[0] - last[1] < 0.09;
    slow += (range(r, -1, 1) - slow) * 0.008; quick += (range(r, -1, 1) - quick) * 0.12;
    const goal = u < 0 ? note - 1.6 : note + off / 100 + end * smooth((u - d * 0.6) / (d * 0.5));
    now += (goal - now) * (1 - Math.exp(-dt / (tied ? 0.03 : 0.024)));
    P[i] = now + slow * 1.5 + quick * 0.13 + 0.32 * smooth((u - 0.24) / 0.35) * Math.sin(TAU * (5.3 + 0.25 * Math.sin(at * 9)) * u);
    // Zwischen gebundenen Tönen setzt die Luft nur kurz nach, vor einem neuen Atemzug hört sie auf
    const swell = u < 0 ? 0 : smooth(u / 0.055) * smooth((d - u) / 0.08) * (0.82 + 0.18 * smooth(u / 0.22)), glue = tied && u < 0.06 ? 0.28 * (1 - smooth(u / 0.06)) : 0, hold = list[q + 1] && list[q + 1][0] - at - d < 0.09 && u > d - 0.08 ? 0.28 * smooth((u - d + 0.08) / 0.08) : 0;
    lip += (range(r, -1, 1) - lip) * 0.05;
    L[i] = Math.max(swell, glue, hold) * (1 + lip * 0.5);
    const early = u < 0 && u > -0.06 ? smooth((u + 0.06) / 0.05) : 0; B[i] = Math.max(early * 0.8, L[i] * 0.55 + 0.5 * (u >= 0 && !tied ? Math.exp(-u / 0.05) : 0)); // erst Luft, dann Ton
  }
  const mid = (X, i) => { const k = i / C | 0, f = i / C - k; return X[k] + (X[k + 1] - X[k]) * f; }, out = new Float32Array(n), hz = (i) => midi(mid(P, i));
  let p = 0; for (let i = 0; i < n; i++) { p += hz(i) * Z / SR; p -= Math.floor(p); const a = p * TAU, l = mid(L, i); out[i] = l * (Math.sin(a) + (0.028 + 0.03 * l) * Math.sin(2 * a + 0.6) + 0.008 * Math.sin(3 * a)); }
  const white = noise(sec / Z, r), near = svf(white.slice(), 'bp', (t) => hz(Math.min(n - 1, t * SR)) * Z, 5), wide = filter(filter(white, 'hp', 1800 * Z, 0.6), 'lp', 6500 * Z, 0.6);
  for (let i = 0; i < n; i++) { const b = mid(B, i) * breath; out[i] += near[i] * b * 0.42 + wide[i] * b * 0.055; }
  return out;
}
// Die Plastikkabine: Wände auf Armlänge, darum klingt es hohl. Danach ein kurzer Rest
function cabin(x, wet = 1) {
  const o = buf(x.length / SR + 0.3 / Z); mix(o, x);
  for (const [t, g] of [[0.0031, 0.24], [0.0047, -0.17], [0.0064, 0.18], [0.0083, 0.13], [0.0117, 0.11]]) mix(o, x, g * wet, t / Z);
  for (const [f, g] of [[340, 5], [510, 4], [1040, 3]]) filter(o, 'peak', f * Z, 5, g);
  mix(o, reverb(filter(x.slice(), 'lp', 5200 * Z), { t60: 0.3 / Z, sec: o.length / SR, size: 0.2 / Z, damp: 0.3, pre: 0.009 / Z, seed: 23 })[0], 0.5 * wet);
  return filter(filter(o, 'hp', 150 * Z), 'lp', 7000 * Z, 0.6);
}
const rec = (name, rate, sec = 9, f = 0.02) => play(name, { rate: rate * Z, sec: sec / Z, fade: f / Z });
const line = (list, s, from, tune = 24) => list.map(([a, l, m, ...x]) => [0.08 + (a - from) * s, l * s, m + tune, ...x]);
const VISIT = [
  // Der Anfang vom Lied, bleibt auf dem G hängen
  (r) => cabin(whistle(r, 3.95, line([[0, 5.7, 62], [6.15, 5.6, 69, 8], [12.05, 0.8, 71], [12.85, 0.7, 73], [13.55, 2.2, 71], [15.9, 3.9, 69], [20.15, 1.8, 67], [22, 1.9, 66, -34], [24.2, 6.4, 67, 0, 0.55]], 0.122, 0))),
  // Der Aufstieg zum Cis, der nie ankommt: tief, mit viel Luft
  (r) => cabin(whistle(r, 3.35, line([[70, 5.7, 69, -6], [76.2, 3.7, 64], [80, 3.8, 66, 5], [84.25, 3.7, 67], [88, 3.8, 69, -30], [92.3, 7, 73, -12, 0.45]], 0.105, 70, 12), 1.4)),
  // Das Hauptthema, eiliger und auch tief
  (r) => cabin(whistle(r, 3.6, line([[0, 5.6, 64], [6, 5.8, 71, -5], [12.1, 0.8, 73], [12.9, 0.8, 74], [13.7, 2, 73], [16, 3.8, 71], [19.9, 1.9, 69, 28], [21.9, 1.9, 67], [24, 3.7, 69], [28.2, 6, 71, -8, -0.6]], 0.1, 0, 12), 2.4)),
  // Zeitung umblättern, räuspern
  (r) => { const o = buf(2.6 / Z); mix(o, rec('zeitung1', 0.72), 1.7, 0.05 / Z); mix(o, rec('zeitung2', 0.8), 1.5, 0.5 / Z); mix(o, rec('hrm2', 0.55), 0.75, 1.4 / Z); mix(o, rec('hrm1', 0.7, 9, 0.06), 0.9, 1.68 / Z); return cabin(o); },
  // Spülung, danach zwei zufriedene Töne
  (r) => { const o = buf(4 / Z); mix(o, env(rec('spuelung', 1.12, 2.8, 0.5), [[0, 0.62], [0.35 / Z, 0.62], [0.6 / Z, 1], [2.8 / Z, 1]]), 0.9); mix(o, whistle(r, 1.4, [[0.12, 0.34, 93], [0.5, 0.72, 98, 0, -0.2]]), 0.4, 2.55 / Z); return cabin(o); },
];
// Alle Varianten gleich laut: die lauteste Achtelsekunde, gewichtet wie das Gehör (Höhen +4 dB) und wie Chromes 3D-Ton (unter 700 Hz +6 dB, aus jeder Richtung gemessen)
function visit(v) {
  const x = VISIT[v](rng(700 + v)), y = filter(filter(filter(x.slice(), 'hp', 120 * Z), 'low', 700 * Z, 0.7, 6), 'high', 1500 * Z, 0.7, 4), w = len(0.125 / Z);
  let e = 0, top = 0; for (let i = 0; i < y.length; i++) { e += y[i] * y[i]; if (i >= w) e -= y[i - w] * y[i - w]; if (e > top) top = e; }
  const k = Math.min(0.24 / Math.sqrt(top / w), 0.95 / peak(x)); for (let i = 0; i < x.length; i++) x[i] *= k;
  return trim(up(fade(x, 0.004 / Z, 0.05 / Z), Z), 0.001);
}

export const HAFEN = {
  'amb.party': { n: 1, loop: true, gain: 0.069, make: party },
  'amb.loo': { n: 5, gain: 0.135, make: visit },
};
