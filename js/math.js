// Kleine Helfer ohne DOM und three. Logik für Bots, Waffen und Server importiert nur von hier.
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const TAU = Math.PI * 2;
export const wrap = (a) => a - TAU * Math.round(a / TAU);
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = (list) => list[Math.floor(Math.random() * list.length)];

// 0xRRGGBB -> lineares RGB
const cache = new Map();
export function lin(hex) {
  let c = cache.get(hex);
  if (!c) {
    const f = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    c = [f(((hex >> 16) & 255) / 255), f(((hex >> 8) & 255) / 255), f((hex & 255) / 255)];
    cache.set(hex, c);
  }
  return c;
}
