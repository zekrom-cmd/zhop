// Zufall mit festem Startwert, in Node und in der Seite derselbe. So läuft jede Szene in jedem Durchgang gleich.
export function strom(a = 1) {
  const f = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.seed = (s) => { a = s | 0; };
  return f;
}
// Tasten eines Ticks als Bits, Reihenfolge wie in js/move.js
export const TASTEN = ['jump', 'jumpTap', 'slide', 'hook', 'hookTap', 'fire', 'fireTap', 'ads', 'reload'];
export const packe = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
export const lies = (s, Art) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Art(u.buffer); };
