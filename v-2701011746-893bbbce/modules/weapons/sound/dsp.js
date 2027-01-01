// Klang-Baukasten: reine Funktionen auf Float32Array, ohne Web Audio. Läuft im Worker, im Browser und in Node.
// Mono ist ein Float32Array, Stereo ein Paar [L, R]. Zeiten in Sekunden, Frequenzen in Hz.
export const SR = 44100;
const TAU = Math.PI * 2;

export function rng(seed = 1) {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const range = (r, a, b) => a + (b - a) * r();
export const db = (x) => 10 ** (x / 20);
export const len = (sec) => Math.max(1, Math.round(sec * SR));
export const buf = (sec) => new Float32Array(len(sec));
export const num = (f, t) => (typeof f === 'function' ? f(t) : f);

/* ------------------------------------------------------------- Erzeugen */
export function gen(sec, fn) { const o = buf(sec); for (let i = 0; i < o.length; i++) o[i] = fn(i / SR, i); return o; }
export function noise(sec, r) { const o = buf(sec); for (let i = 0; i < o.length; i++) o[i] = r() * 2 - 1; return o; }
export function pink(sec, r) {
  const o = buf(sec); let a = 0, b = 0, c = 0;
  for (let i = 0; i < o.length; i++) { const w = r() * 2 - 1; a = 0.99765 * a + w * 0.099046; b = 0.963 * b + w * 0.2965164; c = 0.57 * c + w * 1.0526913; o[i] = (a + b + c + w * 0.1848) * 0.22; }
  return o;
}
export function brown(sec, r) { const o = buf(sec); let a = 0; for (let i = 0; i < o.length; i++) { a = a * 0.996 + (r() * 2 - 1) * 0.09; o[i] = a; } return o; }
// Schwingung mit fester oder gleitender Tonhöhe: osc(0.3, (t) => 50 + 120 * Math.exp(-t / 0.03))
export function osc(sec, f, { shape = 'sine', phase = 0 } = {}) {
  const o = buf(sec); let p = phase;
  for (let i = 0; i < o.length; i++) {
    p += num(f, i / SR) / SR; p -= Math.floor(p);
    o[i] = shape === 'sine' ? Math.sin(p * TAU) : shape === 'tri' ? 1 - 4 * Math.abs(p - 0.5) : shape === 'saw' ? 2 * p - 1 : p < 0.5 ? 1 : -1;
  }
  return o;
}
// Druckwelle (Friedlander): schlagartig hoch, kurzer Unterdruck. dur = Länge der Überdruckphase.
export function blast(sec, dur = 0.001, b = 1.4) { return gen(sec, (t) => (1 - t / dur) * Math.exp(-b * t / dur)); }
// Resonierender Körper: modes = [[Hz, Abklingzeit tau, Lautstärke], ...], angeregt durch einen kurzen Schlag. Metall, Holz, Glas.
export function modal(sec, modes, { r = null, spread = 0, strike = 0.0006 } = {}) {
  const o = buf(sec);
  for (const [f0, tau, amp] of modes) {
    const f = f0 * (r ? 1 + (r() * 2 - 1) * spread : 1), w = TAU * f / SR, d = Math.exp(-1 / (tau * SR)), ph = r ? r() * TAU : 0;
    if (f > SR * 0.46) continue;
    let e = amp;
    for (let i = 0; i < o.length && e > 1e-5; i++) { o[i] += Math.sin(w * i + ph) * e * Math.min(1, i / (strike * SR)); e *= d; }
  }
  return o;
}
// Zufällige Knackser: rate(t) pro Sekunde
export function crackle(sec, rate, r, { tau = 0.0012, amp = (x) => x } = {}) {
  const o = buf(sec); let e = 0;
  const d = Math.exp(-1 / (tau * SR));
  for (let i = 0; i < o.length; i++) { if (r() < num(rate, i / SR) / SR) e = Math.max(e, amp(r())); o[i] = e * (r() * 2 - 1); e *= d; }
  return o;
}

/* -------------------------------------------------------------- Formen */
export function each(x, fn) { for (let i = 0; i < x.length; i++) x[i] = fn(x[i], i / SR, i); return x; }
// Was ständig vorkommt (norm, drive, perc, env), rechnet in einer eigenen engen Schleife statt über each: gleiche Zahlen, ein Bruchteil der Zeit
const scale = (x, k) => { for (let i = 0; i < x.length; i++) x[i] *= k; return x; };
export const gain = (x, g) => (typeof g === 'function' ? each(x, (v, t) => v * g(t)) : scale(x, g));
// Hüllkurve aus Punkten [[t, Wert, Kurve?], ...]. Kurve > 1 fällt erst schnell, dann langsam.
export function env(x, pts) {
  const last = pts.length - 1;
  for (let k = 0, i = 0; i < x.length; k++) {
    const [t0, v0] = pts[k], [t1, v1, c = 1] = pts[Math.min(k + 1, last)], end = k < last - 1 ? pts[k + 1][0] : Infinity;
    for (; i < x.length; i++) {
      const t = i / SR;
      if (t >= end) break;
      const q = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 1;
      x[i] *= v0 + (v1 - v0) * (c === 1 ? q : 1 - (1 - q) ** c);
    }
  }
  return x;
}
// Anstieg a, dann exponentielles Abklingen mit tau, wahlweise mit zweiter, langsamer Stufe
export function perc(x, tau, { a = 0, tau2 = 0, mix2 = 0 } = {}) {
  for (let i = 0; i < x.length; i++) {
    const t = i / SR, u = -Math.max(0, t - a);
    x[i] = x[i] * (a > 0 ? Math.min(1, t / a) : 1) * ((1 - mix2) * Math.exp(u / tau) + (mix2 ? mix2 * Math.exp(u / tau2) : 0));
  }
  return x;
}
export function fade(x, i = 0.001, o = 0.01) {
  const n = x.length, a = Math.min(n, len(i)), b = Math.min(n, len(o));
  if (i > 0) for (let k = 0; k < a; k++) x[k] *= k / a;
  if (o > 0) for (let k = 0; k < b; k++) x[n - 1 - k] *= k / b;
  return x;
}
export function drive(x, k) { const n = Math.tanh(k); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k) / n; return x; }
export const clip = (x, lim = 1) => each(x, (v) => Math.max(-lim, Math.min(lim, v)));
export const crush = (x, bits = 8, hold = 1) => { const q = 2 ** (bits - 1); let h = 0; return each(x, (v, t, i) => (i % hold ? h : (h = Math.round(v * q) / q))); };
export function peak(x) { let m = 0; for (const c of Array.isArray(x) ? x : [x]) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > m) m = a; } return m; }
export function norm(x, p = 1) { const k = p / (peak(x) || 1); for (const c of Array.isArray(x) ? x : [x]) scale(c, k); return x; }
export function pitch(x, ratio) { const o = new Float32Array(Math.max(1, Math.floor(x.length / ratio))); for (let i = 0; i < o.length; i++) { const p = i * ratio, k = Math.floor(p), f = p - k; o[i] = (x[k] ?? 0) * (1 - f) + (x[k + 1] ?? 0) * f; } return o; }
export const reverse = (x) => x.slice().reverse();

/* --------------------------------------------------------------- Filter */
// Fester Biquad. type: lp, hp, bp, notch, peak, low, high (die letzten drei mit g in dB)
export function filter(x, type, f, q = 0.707, g = 0) {
  const w = TAU * Math.min(f, SR * 0.47) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (g / 40), R = 2 * Math.sqrt(A) * al;
  let b0, b1, b2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
  if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = -b1 / 2; } else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; } else if (type === 'notch') { b0 = b2 = 1; b1 = -2 * c; }
  else if (type === 'peak') { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; }
  else if (type === 'low') { b0 = A * (A + 1 - (A - 1) * c + R); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - R); a0 = A + 1 + (A - 1) * c + R; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - R; }
  else { b0 = A * (A + 1 + (A - 1) * c + R); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - R); a0 = A + 1 - (A - 1) * c + R; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - R; }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  return x;
}
// Filter mit gleitender Frequenz: svf(x, 'lp', (t) => 9000 * Math.exp(-t / 0.05) + 300, 1.2)
export function svf(x, type, f, q = 0.707) {
  let a = 0, b = 0, g = 0;
  const k = 1 / q;
  for (let i = 0; i < x.length; i++) {
    if (i % 16 === 0) g = Math.tan(Math.PI * Math.min(Math.max(8, num(f, i / SR)), SR * 0.46) / SR);
    const h = 1 / (1 + g * (g + k)), v3 = x[i] - b, v1 = h * a + g * h * v3, v2 = b + g * v1;
    a = 2 * v1 - a; b = 2 * v2 - b;
    x[i] = type === 'lp' ? v2 : type === 'bp' ? v1 * k : type === 'hp' ? x[i] - k * v1 - v2 : x[i] - k * v1;
  }
  return x;
}

/* ------------------------------------------------- Mischen, Raum, Stereo */
// Addiert x ab Zeit at auf out (Mono auf Mono, Stereo auf Stereo oder Mono auf beide Seiten)
export function mix(out, x, g = 1, at = 0) {
  if (Array.isArray(out)) { const [l, r] = Array.isArray(x) ? x : [x, x]; mix(out[0], l, g, at); mix(out[1], r, g, at); return out; }
  const o = Math.round(at * SR), n = Math.min(x.length, out.length - o);
  for (let i = Math.max(0, -o); i < n; i++) out[i + o] += x[i] * g;
  return out;
}
export const pan = (x, p = 0) => { const a = (p + 1) * Math.PI / 4; return [each(x.slice(), (v) => v * Math.cos(a) * 1.414), each(x.slice(), (v) => v * Math.sin(a) * 1.414)]; };
// Einzelne Rückwürfe: taps = [[Sekunden, Lautstärke, Pan, Tiefpass Hz], ...] -> Stereo
export function echoes(x, taps, sec) {
  const o = [buf(sec), buf(sec)];
  for (const [t, g, p = 0, lp = 0] of taps) { let c = x.slice(); if (lp) c = filter(c, 'lp', lp); mix(o, pan(c, p), g, t); }
  return o;
}
// Hall aus acht verkoppelten Verzögerungen -> Stereo, nur der Nachhall. t60 = Nachhallzeit, damp = Tiefpass in der Schleife (0..1)
export function reverb(x, { t60 = 1, sec = t60, size = 1, damp = 0.35, pre = 0.005, seed = 3 } = {}) {
  const r = rng(seed), base = [29.7, 37.1, 41.1, 43.7, 53.3, 59.9, 67.3, 73.9], N = 8, D = base.map((m) => Math.max(8, Math.round(m * size * (0.96 + r() * 0.08) / 1000 * SR)));
  const L = D.map((n) => new Float32Array(n)), P = new Int32Array(N), F = new Float32Array(N), G = D.map((n) => 10 ** (-3 * n / SR / t60)), oL = buf(sec), oR = buf(sec), p0 = Math.round(pre * SR), S = new Float32Array(N);
  for (let i = 0; i < oL.length; i++) {
    let sum = 0;
    for (let k = 0; k < N; k++) { const v = L[k][P[k]]; F[k] = v * (1 - damp) + F[k] * damp; S[k] = F[k] * G[k]; sum += S[k]; }
    const inp = i >= p0 && i - p0 < x.length ? x[i - p0] : 0;
    for (let k = 0; k < N; k++) { L[k][P[k]] = inp * (k % 2 ? -0.5 : 0.5) + S[k] - sum * 0.25; P[k] = (P[k] + 1) % D[k]; }
    oL[i] = (S[0] - S[2] + S[4] - S[6]) * 0.7; oR[i] = (S[1] - S[3] + S[5] - S[7]) * 0.7;
  }
  return [oL, oR];
}
// Mono breit machen, ohne die Mitte auszulöschen
export function widen(x, amt = 0.5, seed = 5) {
  const r = rng(seed), ap = (c, d, g) => { const o = new Float32Array(c.length), n = Math.max(1, Math.round(d * SR)); for (let i = 0; i < c.length; i++) o[i] = -g * c[i] + (i >= n ? c[i - n] + g * o[i - n] : 0); return o; };
  const one = () => { let c = x; for (let k = 0; k < 3; k++) c = ap(c, 0.0009 + r() * 0.0045, 0.55); return c; }, a = one(), b = one();
  return [x.map((v, i) => v * (1 - amt * 0.5) + a[i] * amt * 0.6), x.map((v, i) => v * (1 - amt * 0.5) + b[i] * amt * 0.6)];
}
// Einfacher Begrenzer: macht laut, ohne hart zu clippen
export function limit(x, thr = 0.9, rel = 0.05) {
  const ch = Array.isArray(x) ? x : [x], n = ch[0].length, look = Math.round(0.0015 * SR), d = Math.exp(-1 / (rel * SR)), g = new Float32Array(n);
  let e = 0;
  for (let i = 0; i < n; i++) { let m = 0; for (const c of ch) m = Math.max(m, Math.abs(c[Math.min(n - 1, i + look)])); e = Math.max(m, e * d); g[i] = e > thr ? thr / e : 1; }
  for (const c of ch) { let s = 1; for (let i = 0; i < n; i++) { s += (g[i] - s) * (g[i] < s ? 0.06 : 0.002); c[i] *= Math.min(s, thr / Math.max(thr, Math.abs(c[i]))); } }
  return x;
}
// Nahtlose Schleife: blendet das Ende über den Anfang. Länge danach = Länge - x
export function loopable(x, cross = 0.15) {
  const one = (c) => { const k = len(cross), n = c.length - k, o = c.slice(0, n); for (let i = 0; i < k; i++) { const q = i / k; o[i] = c[i] * Math.sqrt(q) + c[n + i] * Math.sqrt(1 - q); } return o; };
  return Array.isArray(x) ? x.map(one) : one(x);
}
// Stille am Ende abschneiden
export function trim(x, floor = 0.0006) {
  const ch = Array.isArray(x) ? x : [x]; let n = 1;
  for (const c of ch) for (let i = c.length - 1; i >= n; i--) if (Math.abs(c[i]) > floor) { n = i + 1; break; }
  const o = ch.map((c) => fade(c.slice(0, n), 0, 0.006));
  return Array.isArray(x) ? o : o[0];
}
