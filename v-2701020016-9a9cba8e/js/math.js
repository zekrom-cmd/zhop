// Kleine Helfer ohne DOM und three. Logik für Bots, Waffen und Server importiert nur von hier.
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
export const TAU = Math.PI * 2;
// Länge eines Vektors. Rechnet (für endliche Zahlen) Bit für Bit wie Math.hypot in Chrome und Node, legt dabei aber nichts auf dem Speicher ab.
// Physik nimmt nur diese beiden: Math.sqrt(x * x + z * z) ist in jedem dritten Fall in der letzten Stelle anders.
export function len2(x, z) {
  x = Math.abs(x); z = Math.abs(z);
  const m = x > z ? x : z;
  if (!(m > 0)) return x + z;
  x /= m; z /= m;
  return Math.sqrt(x * x + z * z) * m;
}
export function len3(x, y, z) {
  x = Math.abs(x); y = Math.abs(y); z = Math.abs(z);
  let m = x > y ? x : y;
  if (z > m) m = z;
  if (!(m > 0)) return x + y + z;
  x /= m; y /= m; z /= m;
  const a = x * x, b = y * y, sum = a + b, rest = (sum - a) - b; // Rundungsfehler der ersten Summe (Kahan)
  return Math.sqrt(sum + (z * z - rest)) * m;
}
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
