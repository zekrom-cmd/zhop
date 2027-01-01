// Echte Aufnahmen für die Rezepte. Sie liegen klein gepackt als Text in sound/data/*.js (4 Bit je Wert), gepackt von tools/tape.mjs.
// Woher jede stammt, steht in sound/AUFNAHMEN.md, alle sind CC0.
//   import { tape } from './tape.js';  import { TAPES } from './data/guns.js';
//   const play = tape(TAPES);  const x = play('knall', { rate: 0.9, from: 0.01, sec: 0.4 });   // Float32Array mit 44,1 kHz, Spitze 1
import { SR } from './dsp.js';

/* ------------------------------------------------------------- Auspacken */
// 4-Bit-ADPCM: Schrittweiten wie bei IMA, aber die Vorhersage aus den letzten vier Werten lernt mit. Rauscht 6 dB weniger bei gleicher Größe.
// tools/tape.mjs und tools/voice/build.mjs packen mit genau diesen Funktionen.
export const STEP = [7];
while (STEP.length < 89) STEP.push(Math.max(STEP.at(-1) + 1, Math.round(STEP.at(-1) * 1.1)));
export const MOVE = [-1, -1, -1, -1, 2, 4, 6, 8], SCALE = 32000;
export const fresh = () => ({ k: 20, h: [0, 0, 0, 0], w: [1, 0, 0, 0] });
export const guess = ({ h, w }) => w[0] * h[0] + w[1] * h[1] + w[2] * h[2] + w[3] * h[3];
export function next(s, code) {
  const { h, w } = s, d = STEP[s.k] * ((code & 7) + 0.5) / 4 * (code & 8 ? -1 : 1), y = Math.max(-32768, Math.min(32767, guess(s) + d)), m = 0.02 * Math.max(-1, Math.min(1, d / 200));
  for (let i = 0; i < 4; i++) w[i] += m * Math.sign(h[i]);
  h[3] = h[2]; h[2] = h[1]; h[1] = h[0]; h[0] = y;
  s.k = Math.max(0, Math.min(88, s.k + MOVE[code & 7]));
  return y;
}
export function unpack(code, n) {
  const raw = atob(code), s = fresh(), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = next(s, (raw.charCodeAt(i >> 1) >> (i & 1 ? 4 : 0)) & 15) / SCALE;
  return x;
}

/* ----------------------------------------------------------- Umrechnen */
// Gefensterter Sinc mit 256 Zwischenstellen. cut < 1 nimmt die Höhen weg, die beim Schnellerspielen als Fiepen zurückkämen.
const FINE = 256, sinc = new Map();
function kernel(cut) {
  const c = Math.max(0.05, Math.round(cut * 32) / 32);
  let K = sinc.get(c);
  if (!K) {
    const half = Math.ceil(9 / c), t = new Float32Array((FINE + 1) * 2 * half);
    for (let p = 0; p <= FINE; p++) {
      let sum = 0;
      for (let i = 0; i < 2 * half; i++) { const d = i - half + 1 - p / FINE, u = Math.PI * d, w = Math.abs(d) < half ? 0.5 + 0.5 * Math.cos(u / half) : 0; sum += t[p * 2 * half + i] = (d === 0 ? c : Math.sin(u * c) / u) * w; }
      for (let i = 0; i < 2 * half; i++) t[p * 2 * half + i] /= sum;
    }
    sinc.set(c, K = { half, t });
  }
  return K;
}
// Spielt x (aufgenommen mit hz) mit Geschwindigkeit rate ab. rate darf eine Funktion der Zeit sein, dann gleitet die Tonhöhe
export function respeed(x, hz, rate = 1, from = 0, sec = Infinity) {
  const fixed = typeof rate !== 'function', end = x.length - 1, out = [], max = Number.isFinite(sec) ? Math.round(sec * SR) : 1e9;
  let pos = from * hz, step = (fixed ? rate : rate(0)) * hz / SR, K = kernel(Math.min(1, 1 / step));
  const n = fixed ? Math.min(max, Math.max(1, Math.floor((end - pos) / step))) : 0, o = fixed ? new Float32Array(n) : out;
  for (let i = 0; fixed ? i < n : i < max && pos < end; i++, pos += step) {
    if (!fixed && i % 64 === 0) { step = Math.max(0.01, rate(i / SR)) * hz / SR; K = kernel(Math.min(1, 1 / step)); }
    const a = Math.floor(pos), f = (pos - a) * FINE, p = Math.floor(f), q = f - p, { half, t } = K, w = 2 * half, b0 = p * w, first = a - half + 1;
    let y = 0;
    for (let k = Math.max(0, -first), m = Math.min(w, x.length - first); k < m; k++) y += x[first + k] * (t[b0 + k] + (t[b0 + w + k] - t[b0 + k]) * q);
    o[i] = y;
  }
  return fixed ? o : Float32Array.from(out);
}

/* ------------------------------------------------------------- Abspielen */
// TAPES = { Name: [Hz, Anzahl Werte, Daten] oder [Hz, Anzahl, Daten links, Daten rechts] }. Stereo kommt als [L, R] zurück.
// rate = Geschwindigkeit und Tonhöhe, from/sec = Ausschnitt in Sekunden (from zählt auf dem Band, sec im Ergebnis), fade = Sekunden zum Ausblenden am Schnitt
export function tape(TAPES) {
  let last = null; // das letzte Band bleibt ausgepackt liegen, die Varianten eines Klangs nehmen oft dasselbe
  return function play(name, { rate = 1, from = 0, sec = Infinity, fade = 0.005 } = {}) {
    const T = TAPES[name];
    if (!T) throw new Error(`Aufnahme fehlt: ${name}`);
    if (last?.name !== name) last = { name, ch: T.slice(2).map((d) => unpack(d, T[1])) };
    const ch = last.ch.map((x) => respeed(x, T[0], rate, from, sec));
    let top = 0; for (const c of ch) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > top) top = a; }
    const n = Math.min(ch[0].length, Math.round(fade * SR));
    for (const c of ch) { for (let i = 0; i < c.length; i++) c[i] /= top || 1; for (let i = 0; i < n; i++) c[c.length - 1 - i] *= i / n; }
    return ch.length > 1 ? ch : ch[0];
  };
}
