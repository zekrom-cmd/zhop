// Rechenkern der Musik: reine Funktionen auf Float32Array, ohne Web Audio. Läuft im Worker, im Browser und in Node.
// Mono ist ein Float32Array, Stereo ein Paar [L, R]. Zeiten in Sekunden, Frequenzen in Hz, Lautstärken als Faktor (db(-6) = 0,5).
export const SR = 44100;
export const TAU = Math.PI * 2;

export function rng(seed = 1) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const range = (r, a, b) => a + (b - a) * r();
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const db = (x) => 10 ** (x / 20);
export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
export const len = (sec) => Math.max(1, Math.round(sec * SR));
export const buf = (sec) => new Float32Array(len(sec));
export const duo = (sec) => [buf(sec), buf(sec)];
export const num = (f, t) => (typeof f === 'function' ? f(t) : f);
const chans = (x) => (Array.isArray(x) ? x : [x]);

/* ------------------------------------------------------------- Erzeugen */
export function noise(sec, r) { const o = buf(sec); for (let i = 0; i < o.length; i++) o[i] = r() * 2 - 1; return o; }
export function pink(sec, r) {
  const o = buf(sec); let a = 0, b = 0, c = 0;
  for (let i = 0; i < o.length; i++) { const w = r() * 2 - 1; a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; o[i] = (a + b + c + w * 0.1848) * 0.22; }
  return o;
}
// Schwingung ohne Spiegeltöne (PolyBLEP). f = Zahl oder f(t), wird alle 16 Werte neu gelesen. shape: sine, tri, saw, pulse (width = Tastverhältnis, Zahl oder w(t))
export function osc(sec, f, { shape = 'sine', phase = 0, width = 0.5 } = {}) {
  const o = buf(sec), blep = (p, d) => { if (p < d) { const q = p / d; return q + q - q * q - 1; } if (p > 1 - d) { const q = (p - 1) / d; return q * q + q + q + 1; } return 0; };
  let p = phase - Math.floor(phase), d = num(f, 0) / SR, w = num(width, 0);
  for (let i = 0; i < o.length; i++) {
    if (!(i & 15)) { d = num(f, i / SR) / SR; w = num(width, i / SR); }
    p += d; if (p >= 1) p -= Math.floor(p);
    if (shape === 'sine') o[i] = Math.sin(p * TAU);
    else if (shape === 'tri') o[i] = 1 - 4 * Math.abs(p - 0.5);
    else if (shape === 'saw') o[i] = 2 * p - 1 - blep(p, d);
    else { let q = p + 1 - w; if (q >= 1) q -= 1; o[i] = (p < w ? 1 : -1) + blep(p, d) - blep(q, d); }
  }
  return o;
}
// Stimme aus n Obertönen: freq(t) = Grundton in Hz, amp(h, f, t) = Stärke des h-ten Tons bei der Frequenz f. Beide alle 64 Werte neu, dazwischen gerade.
export function voice(sec, n, freq, amp, phase = 0) {
  const o = buf(sec), S = 64, a = new Float64Array(n + 1), d = new Float64Array(n + 1), top = SR * 0.45;
  let p = phase * TAU, f = num(freq, 0);
  for (let h = 1; h <= n; h++) a[h] = h * f < top ? amp(h, h * f, 0) : 0;
  for (let i = 0; i < o.length; i += S) {
    const t = (i + S) / SR, g = num(freq, t), df = (g - f) / S;
    for (let h = 1; h <= n; h++) d[h] = ((h * g < top ? amp(h, h * g, t) : 0) - a[h]) / S;
    for (let j = i, m = Math.min(i + S, o.length); j < m; j++) {
      p += TAU * f / SR; f += df;
      const c = 2 * Math.cos(p);
      let s0 = 0, s = Math.sin(p), y = 0;
      for (let h = 1; h <= n; h++) { a[h] += d[h]; y += s * a[h]; const q = c * s - s0; s0 = s; s = q; }
      o[j] = y;
    }
    p %= TAU; f = g;
  }
  return o;
}
// Klangkörper aus Eigentönen: modes = [[Hz, Abklingzeit tau, Lautstärke, Phase?], ...]. Metall, Holz, Glocke.
export function modal(sec, modes, { strike = 0.0005 } = {}) {
  const o = buf(sec);
  for (const [f, tau, amp, ph = 0] of modes) {
    if (f > SR * 0.45) continue;
    const w = TAU * f / SR, d = Math.exp(-1 / (tau * SR)), n = Math.min(o.length, Math.ceil(tau * 9 * SR)), c = 2 * d * Math.cos(w), dd = d * d;
    let y2 = amp * Math.sin(ph - 2 * w) / dd, y1 = amp * Math.sin(ph - w) / d;
    for (let i = 0; i < n; i++) { const y = c * y1 - dd * y2; y2 = y1; y1 = y; o[i] += y * Math.min(1, i / (strike * SR)); }
  }
  return o;
}
// Dieselben Eigentöne, aber angeregt von einem Klang x (Schlag, Rauschen, Reiben)
export function struck(x, sec, modes) {
  const o = buf(sec);
  for (const [f, tau, a] of modes) {
    if (f > SR * 0.45) continue;
    const w = TAU * f / SR, d = Math.exp(-1 / (tau * SR)), c = 2 * d * Math.cos(w), dd = d * d, g = a * Math.sin(w);
    let y1 = 0, y2 = 0;
    for (let i = 0; i < o.length; i++) { const y = (i < x.length ? x[i] * g : 0) + c * y1 - dd * y2; y2 = y1; y1 = y; o[i] += y; }
  }
  return o;
}

/* -------------------------------------------------------------- Formen */
export function each(x, fn) { for (const c of chans(x)) for (let i = 0; i < c.length; i++) c[i] = fn(c[i], i / SR, i); return x; }
export function gain(x, g) { return typeof g === 'function' ? each(x, (v, t) => v * g(t)) : each(x, (v) => v * g); }
// Hüllkurve aus Punkten [[t, Wert, Kurve?], ...]. Kurve > 1 geht erst schnell, dann langsam.
export function env(x, pts) {
  for (const c of chans(x)) {
    let k = 0;
    for (let i = 0; i < c.length; i++) {
      const t = i / SR;
      while (k < pts.length - 2 && t >= pts[k + 1][0]) k++;
      const [t0, v0] = pts[k], [t1, v1, b = 1] = pts[Math.min(k + 1, pts.length - 1)], q = t1 > t0 ? clamp((t - t0) / (t1 - t0), 0, 1) : 1;
      c[i] *= v0 + (v1 - v0) * (b === 1 ? q : 1 - (1 - q) ** b);
    }
  }
  return x;
}
// Anstieg a, dann exponentielles Abklingen mit tau
export const perc = (x, tau, a = 0) => each(x, (v, t) => v * (a > 0 ? Math.min(1, t / a) : 1) * Math.exp(-Math.max(0, t - a) / tau));
export function fade(x, i = 0.001, o = 0.01) {
  for (const c of chans(x)) {
    const n = c.length, a = Math.min(n, len(i)), b = Math.min(n, len(o));
    if (i > 0) for (let k = 0; k < a; k++) c[k] *= k / a;
    if (o > 0) for (let k = 0; k < b; k++) c[n - 1 - k] *= k / b;
  }
  return x;
}
export function peak(x) { let m = 0; for (const c of chans(x)) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > m) m = a; } return m; }
export function rms(x) { let s = 0, n = 0; for (const c of chans(x)) { for (let i = 0; i < c.length; i++) s += c[i] * c[i]; n += c.length; } return Math.sqrt(s / (n || 1)); }
export function norm(x, p = 0.95) { const k = p / (peak(x) || 1); return gain(x, k); }
export const copy = (x) => (Array.isArray(x) ? x.map((c) => c.slice()) : x.slice());
export const reverse = (x) => (Array.isArray(x) ? x.map(reverse) : x.slice().reverse());

/* ------------------------------------------------- Mischen und Stereo */
// Addiert x ab Zeit at (Sekunden) auf out. pan -1..1 gilt für Mono auf Stereo. Was über das Ende ragt, fällt weg.
export function mix(out, x, g = 1, at = 0, pan = 0) {
  if (Array.isArray(out)) {
    if (Array.isArray(x)) { mix(out[0], x[0], g * Math.min(1, 1 - pan), at); mix(out[1], x[1], g * Math.min(1, 1 + pan), at); return out; }
    const a = (pan + 1) * Math.PI / 4;
    mix(out[0], x, g * Math.cos(a) * Math.SQRT2, at); mix(out[1], x, g * Math.sin(a) * Math.SQRT2, at);
    return out;
  }
  if (Array.isArray(x)) { mix(out, x[0], g / 2, at); return mix(out, x[1], g / 2, at); }
  const o = Math.round(at * SR), n = Math.min(x.length, out.length - o);
  for (let i = Math.max(0, -o); i < n; i++) out[i + o] += x[i] * g;
  return out;
}
export const mono = (x) => (Array.isArray(x) ? x[0].map((v, i) => (v + x[1][i]) / 2) : x);
export const stereo = (x) => (Array.isArray(x) ? x : [x.slice(), x.slice()]);
// Mono breit machen, ohne dass in der Summe etwas verschwindet: zwei verschiedene Allpass-Ketten
export function widen(x, amt = 0.5, seed = 5) {
  const r = rng(seed);
  const one = () => { let c = x; for (let k = 0; k < 3; k++) { const n = Math.round(range(r, 0.0009, 0.0054) * SR), o = new Float32Array(c.length), g = 0.55; for (let i = 0; i < c.length; i++) o[i] = -g * c[i] + (i >= n ? c[i - n] + g * o[i - n] : 0); c = o; } return c; }, a = one(), b = one();
  return [x.map((v, i) => v * (1 - amt * 0.5) + a[i] * amt * 0.6), x.map((v, i) => v * (1 - amt * 0.5) + b[i] * amt * 0.6)];
}
// Seitensignal lauter oder leiser (w = 0 mono, 1 wie vorher, 1.5 breiter), unter hz immer mono
export function width(x, w = 1, hzLow = 0) {
  const n = x[0].length, S = new Float32Array(n), M = new Float32Array(n);
  for (let i = 0; i < n; i++) { M[i] = (x[0][i] + x[1][i]) / 2; S[i] = (x[0][i] - x[1][i]) / 2 * w; }
  if (hzLow) filter(S, 'hp', hzLow);
  for (let i = 0; i < n; i++) { x[0][i] = M[i] + S[i]; x[1][i] = M[i] - S[i]; }
  return x;
}
// Wiedergabe mit anderer Geschwindigkeit: ratio = Zahl oder r(t), kubisch gelesen
export function pitch(x, ratio) {
  if (Array.isArray(x)) return x.map((c) => pitch(c, ratio));
  const fix = typeof ratio === 'number', o = new Float32Array(fix ? Math.max(1, Math.floor(x.length / ratio)) : x.length * 4);
  let p = 0, i = 0;
  for (; i < o.length && p < x.length - 1; i++) {
    const k = Math.floor(p), q = p - k, a = x[k - 1] ?? 0, b = x[k], c = x[k + 1] ?? 0, d = x[k + 2] ?? 0;
    o[i] = b + 0.5 * q * (c - a + q * (2 * a - 5 * b + 4 * c - d + q * (3 * (b - c) + d - a)));
    p += fix ? ratio : ratio(i / SR);
  }
  return fix ? o : o.slice(0, i);
}

/* --------------------------------------------------------------- Filter */
// Fester Biquad, verändert x. type: lp, hp, bp, notch, peak, low, high (die letzten drei mit g in dB)
export function filter(x, type, f, q = 0.707, g = 0) {
  const w = TAU * Math.min(f, SR * 0.47) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (g / 40), R = 2 * Math.sqrt(A) * al;
  let b0, b1, b2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
  if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = -b1 / 2; } else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; } else if (type === 'notch') { b0 = b2 = 1; b1 = -2 * c; }
  else if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; }
  else if (type === 'low') { b0 = A * (A + 1 - (A - 1) * c + R); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - R); a0 = A + 1 + (A - 1) * c + R; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - R; }
  else { b0 = A * (A + 1 + (A - 1) * c + R); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - R); a0 = A + 1 - (A - 1) * c + R; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - R; }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  for (const y of chans(x)) {
    let z1 = 0, z2 = 0;
    for (let i = 0; i < y.length; i++) { const v = y[i], o = b0 * v + z1; z1 = b1 * v - a1 * o + z2; z2 = b2 * v - a2 * o; y[i] = o; }
  }
  return x;
}
// Filter mit gleitender Frequenz und Güte: svf(x, 'lp', (t) => 9000 * Math.exp(-t / 0.05) + 300, 1.2)
export function svf(x, type, f, q = 0.707) {
  for (const y of chans(x)) {
    let a = 0, b = 0, g = 0, k = 1;
    for (let i = 0; i < y.length; i++) {
      if (!(i & 15)) { g = Math.tan(Math.PI * clamp(num(f, i / SR), 8, SR * 0.46) / SR); k = 1 / num(q, i / SR); }
      const h = 1 / (1 + g * (g + k)), v = y[i], v3 = v - b, v1 = h * a + g * h * v3, v2 = b + g * v1;
      a = 2 * v1 - a; b = 2 * v2 - b;
      y[i] = type === 'lp' ? v2 : type === 'bp' ? v1 * k : type === 'hp' ? v - k * v1 - v2 : v - k * v1;
    }
  }
  return x;
}

/* ---------------------------------------------------- Sättigung, Dynamik */
// Halbband-Filter für doppelte Abtastung: so faltet Verzerrung keine schrägen Töne zurück
const HALF = (() => { const N = 31, h = new Float64Array(N), m = (N - 1) / 2; let s = 0; for (let i = 0; i < N; i++) { const k = i - m, w = 0.42 - 0.5 * Math.cos(TAU * i / (N - 1)) + 0.08 * Math.cos(2 * TAU * i / (N - 1)); h[i] = (k === 0 ? 0.5 : Math.sin(Math.PI * k / 2) / (Math.PI * k)) * w; s += h[i]; } return h.map((v) => v / s); })();
// Kennlinie fn auf doppelter Rate, z. B. shape(x, (v) => Math.tanh(v * 3))
export function shape(x, fn) {
  const N = HALF.length, m = (N - 1) / 2;
  for (const c of chans(x)) {
    const n = c.length, up = new Float32Array(2 * n);
    // Hochrechnen: gerade Werte sind das Original (Mitte des Filters), ungerade werden gefiltert
    for (let i = 0; i < n; i++) {
      up[2 * i] = fn(c[i]);
      let s = 0;
      for (let k = 0; k < N; k += 2) { const j = i + ((k - m + 1) >> 1); if (j >= 0 && j < n) s += c[j] * HALF[k]; }
      up[2 * i + 1] = fn(s * 2);
    }
    for (let i = 0; i < n; i++) {
      let s = up[2 * i] * HALF[m];
      for (let k = 0; k < N; k += 2) { const j = 2 * i + k - m; if (j >= 0 && j < 2 * n) s += up[j] * HALF[k]; }
      c[i] = s;
    }
  }
  return x;
}
// Röhre: k = Ansteuerung, bias > 0 macht sie unsymmetrisch (gerade Obertöne, wärmer)
export function drive(x, k = 2, bias = 0) {
  const z = Math.tanh(bias), n = Math.max(Math.tanh(k + bias) - z, z - Math.tanh(bias - k));
  shape(x, (v) => (Math.tanh(v * k + bias) - z) / n);
  return bias ? filter(x, 'hp', 12) : x;
}
// Kompressor, Stereo gekoppelt. thr und gain in dB, Zeiten in s. key = fremdes Steuersignal (Sidechain)
export function comp(x, { thr = -18, ratio = 4, attack = 0.005, release = 0.09, knee = 6, makeup = 0, key = null } = {}) {
  const ch = chans(x), k = chans(key ?? x), n = ch[0].length, ga = Math.exp(-1 / (attack * SR)), gr = Math.exp(-1 / (release * SR)), up = db(makeup), S = 8;
  let e = 0, g = 1, dg = 0;
  for (let i = 0; i < n; i += S) {
    let m = 0;
    for (const c of k) for (let j = i; j < i + S && j < c.length; j++) { const a = Math.abs(c[j]); if (a > m) m = a; }
    const L = 20 * Math.log10(m + 1e-9) - thr, want = L < -knee / 2 ? 0 : L > knee / 2 ? L * (1 / ratio - 1) : (1 / ratio - 1) * (L + knee / 2) ** 2 / (2 * knee);
    e = want < e ? want + (e - want) * ga ** S : want + (e - want) * gr ** S;
    const to = 10 ** (e / 20); dg = (to - g) / S;
    for (let j = i; j < i + S && j < n; j++) { g += dg; for (const c of ch) c[j] *= g * up; }
  }
  return x;
}
// Anschlag und Ausklang getrennt lauter oder leiser (dB), unabhängig vom Pegel
export function transient(x, { attack = 0, sustain = 0, fast = 0.001, slow = 0.03 } = {}) {
  const ch = chans(x), n = ch[0].length, af = Math.exp(-1 / (fast * SR)), as = Math.exp(-1 / (slow * SR)), rel = Math.exp(-1 / (0.06 * SR));
  let f = 0, s = 0;
  for (let i = 0; i < n; i++) {
    let m = 0; for (const c of ch) m = Math.max(m, Math.abs(c[i]));
    f = m > f ? m + (f - m) * af : m + (f - m) * rel; s = m > s ? m + (s - m) * as : m + (s - m) * rel;
    const q = clamp((f - s) / (f + 1e-6), 0, 1), g = 10 ** ((attack * q + sustain * (1 - q)) / 20);
    for (const c of ch) c[i] *= g;
  }
  return x;
}
// Begrenzer mit Vorausschau: macht laut, ohne zu kratzen
export function limit(x, top = 0.95, release = 0.06, look = 0.002) {
  const ch = chans(x), n = ch[0].length, L = len(look), d = Math.exp(-1 / (release * SR)), g = new Float32Array(n + L).fill(1);
  for (let i = 0; i < n; i++) { let m = 0; for (const c of ch) m = Math.max(m, Math.abs(c[i])); g[i] = m > top ? top / m : 1; }
  // Minimum über das Fenster, dann glätten
  const q = new Int32Array(n + L); let a = 0, b = 0, s = 1; const out = new Float32Array(n), box = new Float32Array(L); let sum = L, w = 0; box.fill(1);
  for (let i = 0; i < n + L; i++) {
    while (b > a && g[q[b - 1]] >= g[i]) b--; q[b++] = i; while (q[a] < i - L) a++;
    const low = g[q[a]]; s = low < s ? low : 1 + (s - 1) * d; if (s > low) s = low;
    sum += s - box[w]; box[w] = s; w = (w + 1) % L;
    if (i >= L) out[i - L] = sum / L;
  }
  for (const c of ch) for (let i = 0; i < n; i++) c[i] = clamp(c[i] * out[i], -top, top);
  return x;
}

/* ------------------------------------------------------------------ Raum */
// Nachhall aus acht verkoppelten Verzögerungen, vorher verschmiert, leicht schwebend. Gibt nur den Hall zurück, Stereo, sec lang.
// t60 = Nachhallzeit, size = Raumgröße, damp = Höhenverlust 0..1, pre = Abstand zum Klang, hp/lp = Farbe
export function reverb(x, { t60 = 1.2, sec = null, size = 1, damp = 0.35, pre = 0.01, hp = 120, lp = 0, mod = 0.3, seed = 3 } = {}) {
  const src = chans(x), n0 = src[0].length, r = rng(seed), N = 8, base = [31.1, 37.9, 41.7, 47.3, 53.9, 59.3, 67.1, 73.3], out = [new Float32Array(sec ? len(sec) : n0 + len(t60)), null], n = out[0].length;
  out[1] = new Float32Array(n);
  const D = base.map((m) => m * size * (0.96 + r() * 0.08) / 1000 * SR), line = D.map((d) => new Float32Array(Math.ceil(d) + 40)), F = new Float32Array(N), G = D.map((d) => 10 ** (-3 * d / SR / t60)), P = new Int32Array(N), S = new Float32Array(N);
  const rate = D.map(() => TAU * range(r, 0.3, 1.1) / SR), ph = D.map(() => r() * TAU), amt = mod * 12, frac = new Float32Array(N);
  // Vier Allpässe machen aus jedem Schlag erst eine dichte Wolke
  const ap = [4.77, 3.59, 12.73, 9.31].map((m) => new Float32Array(Math.max(1, Math.round(m * Math.sqrt(size) / 1000 * SR)))), ai = [0, 0, 0, 0], ag = [0.7, 0.7, 0.6, 0.6], p0 = Math.round(pre * SR), two = src.length > 1;
  const diffuse = (v, k) => { const b = ap[k], i = ai[k], z = b[i], w = v - ag[k] * z; b[i] = w; ai[k] = i + 1 < b.length ? i + 1 : 0; return z + ag[k] * w; };
  for (let i = 0; i < n; i++) {
    if (!(i & 31)) for (let k = 0; k < N; k++) frac[k] = D[k] - amt + Math.sin(ph[k] + i * rate[k]) * amt * 0.5;
    let sum = 0;
    for (let k = 0; k < N; k++) {
      const L = line[k], q = P[k] - Math.max(2, frac[k]), a = q < 0 ? q + L.length : q, j = Math.floor(a), u = a - j, v = L[j] * (1 - u) + L[j + 1 < L.length ? j + 1 : 0] * u;
      F[k] = v * (1 - damp) + F[k] * damp; S[k] = F[k] * G[k]; sum += S[k];
    }
    const j = i - p0, on = j >= 0 && j < n0, l = on ? src[0][j] : 0, rr = on ? (two ? src[1][j] : l) : 0;
    const a = diffuse(diffuse(l, 0), 2), b = diffuse(diffuse(rr, 1), 3);
    for (let k = 0; k < N; k++) { line[k][P[k]] = (k & 1 ? b : a) * (k & 2 ? -0.5 : 0.5) + S[k] - sum * 0.25; P[k] = P[k] + 1 < line[k].length ? P[k] + 1 : 0; }
    out[0][i] = (S[0] - S[2] + S[4] - S[6]) * 0.7; out[1][i] = (S[1] - S[3] + S[5] - S[7]) * 0.7;
  }
  if (hp) filter(out, 'hp', hp); if (lp) filter(out, 'lp', lp);
  return out;
}
// Einzelne Rückwürfe: taps = [[Sekunden, Lautstärke, Pan, Tiefpass Hz], ...] -> Stereo, ohne das Original
export function echoes(x, taps, sec) {
  const o = duo(sec), m = mono(x);
  for (const [t, g, p = 0, lp = 0] of taps) mix(o, lp ? filter(m.slice(), 'lp', lp) : m, g, t, p);
  return o;
}
// Echo mit Rückkopplung, springt zwischen links und rechts, wird mit jeder Runde dumpfer
export function delay(x, { time = 0.25, fb = 0.45, lp = 2600, hp = 250, sec = null, n = 8 } = {}) {
  let m = filter(filter(mono(x).slice(), 'hp', hp), 'lp', lp);
  const o = duo(sec ?? m.length / SR + time * n);
  for (let k = 1, g = 1; k <= n && g > 0.01; k++, g *= fb) { mix(o, m, g, time * k, k % 2 ? -0.7 : 0.7); if (k < n) m = filter(m, 'lp', lp * 0.92 ** k); }
  return o;
}
// Drei leicht wandernde Kopien: macht eine Stimme breit und dick
export function chorus(x, { ms = 14, depth = 2.2, rate = 0.6, amt = 0.5, seed = 9 } = {}) {
  const m = mono(x), r = rng(seed), n = m.length, o = [m.slice(), m.slice()];
  for (let v = 0; v < 4; v++) {
    const c = o[v & 1], w = TAU * rate * range(r, 0.7, 1.3) / SR, p = r() * TAU, b = (ms + v * 3.1) / 1000 * SR, d = depth / 1000 * SR;
    for (let i = 0; i < n; i++) { const q = i - b - Math.sin(p + i * w) * d; if (q < 1) continue; const j = Math.floor(q), u = q - j; c[i] += (m[j] * (1 - u) + m[j + 1] * u) * amt; }
  }
  return o;
}
// Wegdrücken im Takt: bei jeder Zeit in hits geht die Lautstärke kurz auf 1 - depth und kommt in rel Sekunden zurück
export function pump(x, hits, depth = 0.7, rel = 0.12, attack = 0.004) {
  const ch = chans(x), n = ch[0].length, g = new Float32Array(n).fill(1);
  for (const h of hits) {
    const [t, k = 1] = Array.isArray(h) ? h : [h], a = Math.round((t - attack) * SR), A = attack * SR, m = Math.round((attack + rel * 1.6) * SR);
    for (let i = Math.max(0, -a); i < m && a + i < n; i++) { const q = i < A ? i / A : Math.max(0, 1 - (i - A) / (m - A)) ** 1.6; g[a + i] = Math.min(g[a + i], 1 - depth * k * q); }
  }
  for (const c of ch) for (let i = 0; i < n; i++) c[i] *= g[i];
  return x;
}
// Stille am Ende abschneiden
export function trim(x, floor = 0.0008) {
  const ch = chans(x); let n = 1;
  for (const c of ch) for (let i = c.length - 1; i >= n; i--) if (Math.abs(c[i]) > floor) { n = i + 1; break; }
  const o = ch.map((c) => fade(c.slice(0, n), 0, 0.004));
  return Array.isArray(x) ? o : o[0];
}
