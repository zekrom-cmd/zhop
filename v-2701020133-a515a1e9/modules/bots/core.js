// Zufall mit Seed und kleine Mathe-Helfer. Ohne DOM, ohne three, ohne Math.random:
// Mit demselben Seed läuft jedes Testmatch gleich ab.
import { M } from '../../js/move.js';

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const remap = (v, a, b, c, d) => c + (d - c) * clamp01((v - a) / (b - a));
export const wrap = (a) => a - TAU * Math.round(a / TAU);
export const hyp2 = (x, z) => Math.sqrt(x * x + z * z);
export const hyp3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const approach = (a, b, max) => (Math.abs(b - a) <= max ? b : a + Math.sign(b - a) * max);

// So hoch sitzen die Augen über den Füßen. Das Spiel sagt es in view.eye (in der Schicht „Zwergenaufstand“ sitzen sie tiefer), und genau
// von dort fliegen auch die Schüsse los (eyeOf in modules/weapons/logic.js). Ohne view, im reinen Rechentest, gilt die normale Höhe.
export const eyeOf = (me) => me.view?.eye ?? (me.s.h < M.tall ? M.eyeLow : M.eye);

// Blickrichtung des Spiels: yaw 0 schaut nach -z, yaw wächst nach links.
export const yawTo = (dx, dz) => Math.atan2(-dx, -dz);

export function createRng(seed = 1) {
  let a = (seed >>> 0) || 1;
  let spare = NaN;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rng = {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    chance: (p) => next() < p,
    sign: () => (next() < 0.5 ? -1 : 1),
    pick: (list) => list[Math.floor(next() * list.length)],
    gauss(mean = 0, sd = 1) {
      if (spare === spare) { const s = spare; spare = NaN; return mean + sd * s; }
      let u = 0;
      while (u < 1e-12) u = next();
      const r = Math.sqrt(-2 * Math.log(u)), th = TAU * next();
      spare = r * Math.sin(th);
      return mean + sd * r * Math.cos(th);
    },
    // Reaktionszeiten: Median med, schiefe Streuung sig
    logNormal: (med, sig) => med * Math.exp(rng.gauss(0, sig)),
    weighted(w) {
      let sum = 0;
      for (const v of w) sum += Math.max(0, v);
      if (sum <= 0) return Math.floor(next() * w.length);
      let r = next() * sum;
      for (let i = 0; i < w.length; i++) { r -= Math.max(0, w[i]); if (r < 0) return i; }
      return w.length - 1;
    },
    shuffle(list) {
      for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
      return list;
    },
    fork: () => createRng((next() * 4294967296) >>> 0),
  };
  return rng;
}

// Binärer Heap für A* und Dijkstra: Schlüssel sind Zahlen, Werte sind ganze Zahlen.
export class Heap {
  constructor(cap = 1024) { this.k = new Float64Array(cap); this.v = new Int32Array(cap); this.n = 0; }
  clear() { this.n = 0; }
  push(key, val) {
    if (this.n === this.k.length) {
      const k = new Float64Array(this.n * 2), v = new Int32Array(this.n * 2);
      k.set(this.k); v.set(this.v); this.k = k; this.v = v;
    }
    const K = this.k, V = this.v;
    let i = this.n++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (K[p] <= key) break;
      K[i] = K[p]; V[i] = V[p]; i = p;
    }
    K[i] = key; V[i] = val;
  }
  pop() { // Schlüssel steht danach in this.top
    const K = this.k, V = this.v, out = V[0];
    this.top = K[0];
    const key = K[--this.n], val = V[this.n], n = this.n;
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= n) break;
      if (c + 1 < n && K[c + 1] < K[c]) c++;
      if (K[c] >= key) break;
      K[i] = K[c]; V[i] = V[c]; i = c;
    }
    K[i] = key; V[i] = val;
    return out;
  }
}
