// Schifferklavier und Hafenkapelle, komplett gerechnet.
// Im Akkordeon schwingt je Ton eine Stahlzunge durch ihren Rahmen und zerhackt die Luft aus dem Balg. Alles Lebendige kommt vom Balgdruck:
// Er macht die Töne lauter, heller und eine Spur tiefer. Darum spielen Ton, Akkord, Fläche und Melodie auf derselben Maschine, nur mit anderer Druckkurve.
import { SR, TAU, hz, rng, range, clamp, len, duo, noise, filter, svf, struck, perc, env, gain, limit, mix, norm, peak, fade } from './dsp.js';

const N = 2048, K = 16, STEP = K / SR; // Werte je Schwingung in den Tabellen, Werte je Schritt der Steuerkurven
const cents = (c) => 2 ** (c / 1200), grid = (sec) => Math.ceil(len(sec) / K) + 3;
const curve = (sec, fn) => Float32Array.from({ length: grid(sec) }, (_, k) => fn(k * STEP));
const push = (u, t = 0.045) => (u > 0 ? u / t * Math.exp(1 - u / t) : 0); // Druckstoß mit Höhepunkt nach t Sekunden
const ease = (x) => { const q = clamp(x, 0, 1); return q * q * (3 - 2 * q); };
// Nichts, was Menschen halten oder drücken, steht ganz still: Drei langsame Wellen mit krummen Tempi ergeben ein ruhiges Wandern.
const drift = (r, a) => { const w = [range(r, 3, 7), range(r, 11, 19), range(r, 27, 45)], p = w.map(() => r() * TAU); return (t) => a * (Math.sin(p[0] + w[0] * t) + 0.6 * Math.sin(p[1] + w[1] * t) + 0.35 * Math.sin(p[2] + w[2] * t)); };
const memo = (fn) => { const m = new Map(); return (...a) => { const k = a.join(); if (!m.has(k)) m.set(k, fn(...a)); return m.get(k); }; };

/* ------------------------------------------------- Schwingungen als Tabelle */
// Eine Schwingung aus Obertönen: part(h) = [Stärke, Phase]. Gleicher Energie-Pegel für alle, damit nur der Balg über die Lautstärke bestimmt.
function wave(n, part, level = null) {
  const t = new Float32Array(N + 1); let e = 0, one = 0;
  for (let h = 1; h <= n; h++) {
    const [a, p] = part(h), w = TAU * h / N, c = 2 * Math.cos(w); e += a * a / 2; if (h === 1) one = a;
    for (let i = 0, y1 = a * Math.sin(p - w), y0 = a * Math.sin(p); i < N; i++) { t[i] += y0; const y = c * y0 - y1; y1 = y0; y0 = y; }
  }
  const k = level ?? e ** -0.4; for (let i = 0; i < N; i++) t[i] *= k; t[N] = t[0]; t.one = one * k; return t;
}
// Holzkasten mit Verdeck: breite Buckel und Senken, [Hz, Breite in Oktaven, dB]
const BOX = [[270, 0.35, 2], [520, 0.3, 3], [820, 0.22, -3], [1180, 0.28, 3.5], [1750, 0.25, -3], [2500, 0.25, 0.5], [3500, 0.35, -5]];
const box = (f) => { let d = 0; for (const [c, w, g] of BOX) d += g * Math.exp(-((Math.log2(f / c) / w) ** 2)); return 10 ** (d / 20); };
// Luftstrom: Die Zunge öffnet den Spalt je Schwingung zweimal, erst außen (halber Winkel a), dann innen (b). slit = h-ter Oberton einer Öffnung.
// Daraus kommt das Kammmuster im Klang, das mit dem Druck wandert. Über 5 kHz macht der Kasten zu, dort liegt im Spiel anderes.
const si = (h, a) => (h ? Math.sin(h * a) / h : a), slit = (h, a) => (si(h - 1, a) + si(h + 1, a)) / 2 - Math.cos(a) * si(h, a);
const reed = memo((midi, side) => {
  const f = hz(midi), r = rng(100 + midi * 4 + side), s = [1, 0.94, 1.07][side], odd = range(r, 0.92, 1.08), n = Math.min(56, Math.floor(9000 / f)), out = [], thin = clamp(Math.log2(f / 480) * 0.7, 0, 1);
  const own = Array.from({ length: n + 1 }, () => [range(r, 0.65, 1.45), range(r, -0.25, 0.25)]);
  for (let lv = 1; lv < 4; lv++) {
    const a = [0, 1.85, 1.78, 1.74][lv] * odd, b = [0, 0.35, 0.62, 0.8][lv] * odd, fc = [0, 930, 1500, 2050][lv];
    out[lv] = wave(n, (h) => {
      const F = h * f, q = slit(h, a) + (h % 2 ? -0.85 : 0.85) * slit(h, b), z = 0.3 / (h * h);
      return [Math.hypot(q, z) * h ** (2 - thin) * own[h][0] * box(F * s) / (1 + (170 / F) ** 2) / Math.sqrt(1 + (F / fc) ** 2) ** 1.3 / (1 + (F / 5100) ** 12), Math.atan2(z, q) + own[h][1] + 0.35 * h * h * Math.PI / n];
    });
  }
  // Ganz leise schwingt die Zunge noch frei im Rahmen, dann gibt es fast nur den Grundton
  out[0] = wave(n, (h) => [h === 1 ? 1 : h === 2 ? 0.25 : 0.04 / Math.sqrt(h), own[h][1] + 1.4], out[2].one);
  return out;
});
// Register: welche Zungen eine Taste öffnet, [Tonhöhe, Stärke, Seite -1..1, Tabelle, Halbtöne]
const REG = {
  musette: (f) => { const c = clamp(1200 * Math.log2(1 + 3.8 / f), 8, 14), g = clamp(0.2 + f / 1100, 0.3, 0.6); return [[1, 1, 0, 0, 0], [cents(c), g, 0.7, 1, 0], [cents(-0.94 * c), g * 0.94, -0.7, 2, 0]]; },
  bandoneon: () => [[cents(4), 0.75, 0.2, 0, 0], [cents(-4), 0.5, 0, 0, -12]],
  pikkolo: () => [[cents(-1.5), 1, -0.3, 0, 0], [cents(11), 0.45, 0.5, 2, 0], [cents(1), 0.4, 0.4, 1, 12]],
  still: (f) => { const c = clamp(1200 * Math.log2(1 + 1.9 / f), 4, 9); return [[1, 1, 0, 0, 0], [cents(c), 0.3, 0.8, 1, 0], [cents(-c), 0.27, -0.8, 2, 0]]; },
};
// Grundhelligkeit und Flimmern je Register. Echte Zungen antworten nie gleich auf den Balg, jede wird von selbst etwas heller und dunkler. Ohne das klingt ein gehaltener Ton nach Orgel.
const TONE = { musette: [0, 0.55], bandoneon: [-0.4, 0.55], pikkolo: [0.15, 0.2], still: [-0.7, 0.1] };
// Liest eine Tabellenreihe und blendet nach Helligkeit. amp, hell und tone sind Kurven im Raster K, Beginn beim Wert at.
function sing(o, T, f, at, amp, hell, tone, g, pan, ph) {
  const a = (pan + 1) * Math.PI / 4, gl = g * Math.cos(a) * Math.SQRT2, gr = g * Math.sin(a) * Math.SQRT2, [L, R] = o, end = L.length, top = T.length - 1.001;
  let p = (ph - Math.floor(ph)) * N, i = at;
  for (let k = 0; k < amp.length - 1 && i < end; k++) {
    const b0 = clamp(hell[k], 0, top), b1 = clamp(hell[k + 1], 0, top), j = (b0 + b1) / 2 | 0, A = T[j], B = T[j + 1], d = f * tone[k] * N / SR, dv = (amp[k + 1] - amp[k]) / K; let v = amp[k], u = clamp(b0 - j, 0, 1); const du = (clamp(b1 - j, 0, 1) - u) / K;
    if (v === 0 && dv === 0) { p = (p + d * K) % N; i += K; continue; }
    for (const e = Math.min(i + K, end); i < e; i++) {
      p += d; if (p >= N) p -= N;
      const z = p | 0, w = p - z, x = A[z] + (A[z + 1] - A[z]) * w, s = (x + (B[z] + (B[z + 1] - B[z]) * w - x) * u) * v; v += dv; u += du;
      if (i >= 0) { L[i] += s * gl; R[i] += s * gr; }
    }
  }
}

/* ------------------------------------------------------------- Geräusche */
// Ein Vorrat an leisem Rauschen, aus dem Balgluft und Bläseratem lesen
const AIR = memo(() => { const x = noise(3, rng(911)); filter(x, 'hp', 450); filter(x, 'peak', 1300, 0.9, 5); filter(x, 'lp', 2600); return norm(filter(x, 'lp', 4600), 1); });
function air(o, P, g, seed) {
  const A = AIR(), r = rng(seed), a = Math.floor(r() * 60000), b = Math.floor(r() * 60000), [L, R] = o;
  for (let i = 0; i < L.length; i++) { const k = i / K, j = k | 0, p = (P[j] + (P[j + 1] - P[j]) * (k - j)) * g; L[i] += A[(i + a) % A.length] * p; R[i] += A[(i + b) % A.length] * p; }
}
// Tastenklappern: Finger auf Kunststoff, dann das Ventil mit Filz auf Holz
const KEY = memo((v) => { const hard = v > 7, r = rng(920 + v), x = perc(filter(noise(0.006, r), 'lp', hard ? 5000 : 3800), hard ? 0.0007 : 0.0012); return norm(fade(struck(x, 0.05, [[range(r, 190, 230), 0.011, hard ? 0.6 : 1.4], [range(r, 390, 450), 0.009, hard ? 0.5 : 1], [range(r, 700, 860), 0.006, 0.8], [range(r, 1350, 1600), 0.004, hard ? 1.6 : 0.6], [range(r, 2400, 2900), 0.0025, hard ? 1.8 : 0.35]]), 0, 0.01), 1); });

/* ---------------------------------------------------------- Spielmaschine */
// Eine Taste von t bis t + d unter der Druckkurve P. Vorbild sind echte Zungen: Der Grundton steht nach gut 10 ms, die Obertöne kommen bis 60 ms nach,
// und die Tonhöhe startet knapp einen Viertelton zu tief und zieht sich hoch. Tiefe Zungen brauchen für alles länger. on macht das Einschwingen kürzer oder länger.
function press(o, P, midi, t, d, { register = 'musette', on = 1, off = 0.05, g = 1, tone = null, hell = 0, flat = 40, key = 1, seed = 1 } = {}) {
  const f = hz(midi), [tint, shine] = TONE[register], r = rng(seed * 131 + midi), at = Math.round(t * SR), n = grid(d + off), k0 = at / K, ph = r();
  for (const [ratio, lv, pan, side, oct] of REG[register](f)) {
    const F = f * 2 ** (oct / 12), slow = clamp((330 / F) ** 0.6, 0.55, 1.9) * on, late = r() * 0.004 * on, wander = drift(r, 1.1), glim = drift(r, shine);
    const amp = new Float32Array(n), H = new Float32Array(n), W = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const u = k * STEP - late, q = k0 + k, j = q | 0, p = q >= 0 && j + 1 < P.length ? P[j] + (P[j + 1] - P[j]) * (q - j) : 0, x = k * STEP - d;
      const e = x <= 0 ? 1 : Math.max(0, 1 - x / off) ** 2, a = u <= 0 ? 0 : 1 - Math.exp(-((u / (0.013 * slow)) ** 1.3)), up = Math.min(1, Math.exp((u / (0.062 * slow) - 1) * 3.6));
      amp[k] = a * e * p ** 1.15 * (1 + 0.3 * glim(u)); H[k] = (0.35 + 1.75 * p + glim(u) + hell + tint) * up * (0.4 + 0.6 * e);
      W[k] = cents(-flat * Math.exp(-Math.max(0, u) / (0.04 * slow)) - 4 * (p - 0.8) + wander(u)) * (tone ? tone(k * STEP) : 1);
    }
    amp[n - 1] = 0; sing(o, reed(midi + oct, side), F * ratio, at, amp, H, W, g * lv, pan, ph + range(r, -0.05, 0.05));
  }
  if (key) { const pan = clamp((midi - 68) / 40, -0.4, 0.4); mix(o, KEY(seed & 3), 0.09 * key, t, pan); mix(o, KEY(4 + (seed & 3)), 0.07 * key, t + d, pan); }
}

/* ---------------------------------------------------------------- Phrase */
const SCALE = [1, 2, 4, 6, 7, 9, 11], above = (m) => { do m++; while (!SCALE.includes(m % 12)); return m; };
// Triller und Mordent werden zu echten Tasten: schnelle Wechsel mit der nächsten Leiterstufe. Der Triller zieht dabei an.
function keys([t, d, m, v = 1, orn]) {
  const up = above(m), a = [];
  if (orn === 'mo') { const s = Math.min(0.05, d / 5); return [[t, s, m, v], [t + s, s, up, v], [t + 2 * s, d - 2 * s, m, v]]; }
  if (orn !== 'tr') return [[t, d, m, v, orn]];
  let x = t, s = Math.min(0.08, d / 4);
  while (x + s * 2.2 < t + d) { a.push([x, s, a.length % 2 ? up : m, v]); x += s; s = Math.max(0.054, s * 0.93); }
  if (a.length % 2) { a.push([x, s * 0.9, up, v]); x += s * 0.9; }
  a.push([x, t + d - x, m, v]); return a;
}
// Balgdruck der ganzen Phrase: ein Bogen von Pause zu Pause, hohe Töne bekommen mehr, Betonungen einen Druck, lange Töne schwellen und pulsieren in Achteln
function bellows(notes, sec) {
  const P = new Float32Array(grid(sec)), shake = drift(rng(77), 0.025), mean = notes.reduce((s, x) => s + x[2], 0) / notes.length;
  for (let a = 0, b = 0; a < notes.length; a = ++b) {
    while (b + 1 < notes.length && notes[b + 1][0] - notes[b][0] - notes[b][1] < 0.12) b++;
    const t0 = notes[a][0], t1 = notes[b][0] + notes[b][1];
    for (let i = a; i <= b; i++) {
      const [t, d, m, v = 1, orn] = notes[i], to = i < b ? notes[i + 1][0] : t1 + 0.12, long = clamp((d - 0.25) / 0.35, 0, 1);
      for (let k = Math.max(0, Math.ceil((t - (i === a ? 0.03 : 0)) / STEP)); k < P.length && k * STEP < to; k++) {
        const u = Math.max(0, k * STEP - t), x = clamp((k * STEP - t0) / (t1 - t0 + 0.01), 0, 1);
        let p = (0.66 + 0.3 * Math.sin(Math.PI * x ** 0.75)) * (0.5 + 0.5 * v) * (1 + 0.008 * (m - mean)) + 0.26 * v * push(u);
        p += long * v * (0.24 * Math.sin(Math.PI * clamp((u - 0.08) / (d - 0.08), 0, 1) ** 1.4) + 0.08 * ease((u - 0.2) / 0.2) * Math.sin(TAU * u * 5.8 - 1.5));
        if (orn === 'vb') { const s = u / 0.086207; p = (p + 0.12) * (0.12 + 0.98 * Math.min(1, s % 1 / 0.14) * (1 - 0.95 * (s % 1) ** 2.5)); }
        P[k] = p * (1 + shake(k * STEP));
      }
    }
  }
  for (let k = 1, y = P[0]; k < P.length; k++) P[k] = y += (P[k] - y) * (P[k] > y ? 0.083 : 0.051); // Der Balg ist träge, darum wird alles rund
  return P;
}
export function phrase(notes, sec, { register = 'musette' } = {}) {
  const o = duo(sec), P = bellows(notes, sec), all = notes.flatMap(keys), r = rng(notes.length);
  all.forEach(([t, d, m, v = 1, orn], i) => {
    const a = all[i - 1], z = all[i + 1], tied = a && t - a[0] - a[1] < 0.012 && a[2] !== m, slur = z && z[0] - t - d < 0.012, late = i ? range(r, 0, 0.004) : 0;
    // Gebunden bleibt die alte Taste kurz liegen, bis die neue Zunge spricht. Für denselben Ton muss sie erst hoch.
    const D = slur ? (z[2] === m ? Math.max(0.03, d - 0.026) : d + 0.003) : Math.max(0.03, d - 0.008), slide = orn === 'gl' ? (u) => cents(-210 * (1 - ease(u / 0.13))) : null;
    press(o, P, m, t + late, Math.min(D, sec - t - 0.03), { register, on: 1.1, off: slur ? 0.04 : 0.055, flat: tied ? 34 : 40, key: tied ? 0.7 : 1, seed: i + 1, tone: slide });
  });
  air(o, P, 0.08, 7); filter(o, 'hp', 110);
  return norm(fade(o, 0, 0.02), 0.9);
}

/* ------------------------------------------------- Ton, Skank und Fläche */
export function note(midi, sec, { vel = 1, bend = 0, register = 'musette' } = {}) {
  const T = sec + 0.07, o = duo(T), shake = drift(rng(midi), 0.035), P = curve(T, (t) => (0.5 + 0.5 * vel) * (0.8 + 0.18 * push(t) + 0.18 * Math.sin(Math.PI * clamp(t / sec, 0, 1) ** 1.3)) * (1 + shake(t)));
  press(o, P, midi, 0, sec, { register, off: 0.06, seed: midi, tone: bend ? (u) => 1 + bend * Math.exp(-u / 0.03) : null });
  air(o, P, 0.08, midi); filter(o, 'hp', 90);
  return norm(fade(o, 0, 0.004), 0.9 * vel);
}
// Skank: Balgstoß, alles sofort da, nach dem Schluss sofort still. Das Klappern liegt genau auf dem Anschlag und die Helligkeit fällt schnell, so bleibt er auch leise zackig.
export function stab(midis, sec = 0.09, { vel = 1, v = 0 } = {}) {
  const T = sec + 0.045, o = duo(T), P = curve(T, (t) => (0.6 + 0.4 * vel) * (0.58 + 0.62 * Math.exp(-t / 0.02)));
  midis.forEach((m, i) => press(o, P, m, 0, sec, { on: 0.055, off: 0.026, flat: 18, hell: 0.3, seed: m + i + v * 17, key: 0 }));
  const k = peak(o); air(o, curve(T, (t) => Math.min(1, t / 0.0008) * Math.exp(-t / 0.0045)), 1.05 * k, 3 + v);
  mix(o, KEY(8 + v % 4), 0.65 * k, 0, -0.25); mix(o, KEY(12 + v % 3), 0.48 * k, 0.0015, 0.3); mix(o, KEY(5), 0.05 * k, sec, 0.1);
  filter(o, 'hp', 190);
  return norm(fade(o, 0, 0.008), 0.9 * vel);
}
// Fläche: ein Atemzug je Akkord. Sie ist sec + swell lang, der Ausklang liegt also genau unter dem Anstieg der nächsten, wenn man sie im Abstand sec setzt.
export function pad(midis, sec, { swell = 0.4 } = {}) {
  const T = sec + swell, o = duo(T), breath = (t) => Math.sin(Math.PI / 2 * ease(t / swell)) * Math.cos(Math.PI / 2 * ease((t - sec) / swell));
  midis.forEach((m, i) => {
    const w = TAU * (0.21 + 0.05 * i), late = 0.05 * i * Math.min(1, swell);
    press(o, curve(T, (t) => breath(t) * (0.52 + 0.24 * Math.sin(Math.PI * clamp(t / T, 0, 1)) + 0.08 * Math.sin(w * t + i * 2.1) + 0.008 * Math.sin(t * 13 + i))), m, late, T - late, { register: 'still', on: 2.2, off: 0.001, flat: 28, seed: m + i, key: 0 });
  });
  air(o, curve(T, (t) => breath(t) * (0.6 + 0.8 * Math.exp(-t / swell / 0.7))), 0.25 * midis.length ** 0.5, 5); filter(filter(o, 'hp', 90), 'high', 2600, 0.7, -8);
  return norm(fade(o, 0, 0.01), 0.9);
}
// Dem Balg geht die Luft aus: Erst sackt der höchste Ton weg, dann einer nach dem anderen, der tiefste flattert als letzter aus. Übrig bleiben ein Schnaufer und der zuklappende Balg.
export function sag(midis, sec = 1.2) {
  const T = sec + 0.12, o = duo(T), low = [...midis].sort((a, b) => b - a), n = low.length;
  low.forEach((m, i) => {
    const q = n > 1 ? i / (n - 1) : 1, t0 = sec * (0.18 + 0.32 * q), d = sec * (0.3 + 0.06 * q), x = (t) => clamp((t - t0) / d, 0, 1), w = range(rng(m), 95, 125);
    const P = curve(T, (t) => (1 + 0.15 * push(t) - 0.12 * ease(t / t0) - 0.5 * x(t)) * (1 - 0.5 * ease((x(t) - 0.4) / 0.4) * (0.5 + 0.5 * Math.sin(w * t + 2.2 * Math.sin(t * 27)))) * (1 - ease((x(t) - 0.72) / 0.28)));
    press(o, P, m, 0, t0 + d, { off: 0.02, seed: m, key: 0.6, tone: (u) => cents(-(550 + 450 * q) * x(u) ** 1.7 + 12 * x(u) * Math.sin(u * 38 + i)) });
  });
  const puff = filter(svf(noise(0.24, rng(31)), 'bp', (t) => 500 + 1500 * Math.exp(-t / 0.07), 0.8), 'lp', 3400), t = sec * 0.84; // Der Schnaufer sinkt mit
  mix(o, env(puff, [[0, 0], [0.03, 1, 2], [0.09, 0.7], [0.24, 0, 2]]), 3 * n ** 0.5, t); mix(o, KEY(2), 1.2 * n ** 0.5, t + 0.17, -0.2); mix(o, KEY(6), 0.9 * n ** 0.5, t + 0.19, 0.25);
  return norm(fade(filter(o, 'hp', 90), 0, 0.03), 0.9);
}

/* ---------------------------------------------------------- Hafenkapelle */
// Tuba, Posaune, Trompete: [bis Midi, Buckel unten Hz, Kante leise Hz, Kante laut Hz, Steilheit, Einsatz s, Seite, Vibrato Cent]
const BAND = [[47, 70, 190, 620, 4.6, 0.035, 0, 0], [63, 260, 420, 1550, 5.2, 0.027, 0.4, 7], [127, 420, 750, 2700, 6, 0.019, -0.35, 16]];
const horn = memo((midi, kind, who) => {
  const [, lo, soft, loud, slope] = BAND[kind], f = hz(midi), r = rng(700 + midi + 200 * who), n = Math.min(60, Math.floor(8000 / f)), own = Array.from({ length: n + 1 }, () => [range(r, 0.75, 1.3), range(r, -0.3, 0.3)]);
  // Je lauter geblasen, desto steiler die Welle im Rohr: Die obere Kante wandert hoch
  return [0, 1, 2, 3, 4].map((l) => { const fc = soft * (loud / soft) ** (l / 4); return wave(n, (h) => { const F = h * f; return [own[h][0] / (1 + (lo / F) ** 1.6) / (1 + (F / fc) ** slope) / (1 + (F / 5600) ** 8), own[h][1] + 1.2 + 0.8 * h * h * Math.PI / n]; }); });
});
export function brass(midis, sec, { vel = 1, v = 0 } = {}) {
  const T = sec + 0.15, o = duo(T), r = rng(midis.length * 7 + midis[0] + v * 101), n = grid(T), top = Math.max(...midis), low = Math.min(...midis), long = sec > 0.5, rel = clamp(sec * 0.4, 0.045, 0.09);
  for (const m of midis) for (let who = 0, lean = (r() < 0.5 ? -1 : 1) * range(r, 5, 10); who < 2; who++) {
    const kind = BAND.findIndex((b) => m <= b[0]), [, , , , , quick, side, vib] = BAND[kind], on = quick * (who ? 1.4 : 1) * clamp(sec / 0.4, 0.55, 1), wp = r() * TAU, w = range(r, 4.8, 5.8), tune = drift(r, 3), push = drift(r, 0.09);
    // Der Zweite kommt bis 15 ms später und liegt etwas daneben. Bei langen Akkorden kiekst die zweite Trompete beim Einsatz kurz weg, und der Bass merkt das Ende zu spät.
    const late = who ? range(r, 0.005, 0.015) : range(r, 0, 0.003), end = sec + (long && who && m === low ? 0.05 : range(r, -0.012, 0.012)), off = lean * (who ? 1 : -0.2), scoop = range(r, 25, 60), oops = long && who && m === top && kind === 2;
    const amp = new Float32Array(n), H = new Float32Array(n), W = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      const u = k * STEP - late, x = k * STEP - end, a = u <= 0 ? 0 : 1 - Math.exp(-((u / on * 1.5) ** 1.7)), hump = Math.exp(-(((u - 0.05 - on) / (0.03 + on)) ** 2)), e = x <= 0 ? 1 : Math.max(0, 1 - x / rel) ** 2;
      const vb = vib * ease((u - 0.25) / 0.35) * Math.sin(wp + TAU * w * u), s = a * (0.78 + 0.18 * hump + 0.08 * ease(u / Math.max(0.4, sec))) * e * (1 + push(u) + 0.006 * vb); amp[k] = s * (0.35 + 0.65 * vel);
      H[k] = 4 * clamp((0.36 + 0.5 * vel) * s ** 1.5 + 0.2 * hump * vel, 0, 1);
      W[k] = cents(off + tune(u) + vb - scoop * Math.exp(-Math.max(0, u) / (on * 1.2)) + 8 * hump - (x > 0 ? 260 * x : 0) - (oops ? 316 * (1 - ease((u - 0.05) / 0.012)) : 0));
    }
    amp[n - 1] = 0; sing(o, horn(m, kind, who), hz(m), 0, amp, H, W, (who ? 0.42 : 1) * (kind ? 1 : 0.8), kind ? clamp(side + (who ? 0.28 : -0.2), -0.8, 0.8) : 0, r());
  }
  // Zungenstoß: ein kurzes T vor jedem Taa
  air(o, curve(T, (t) => Math.exp(-(((t - 0.007) / 0.006) ** 2)) + 0.05 * (t < sec ? 1 : 0)), 0.35 * vel * midis.length ** 0.5, 9);
  return gain(limit(norm(fade(o, 0, 0.03), 1.25), 0.9), vel);
}
