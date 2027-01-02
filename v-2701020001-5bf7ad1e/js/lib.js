// three.js kommt vom CDN. Fällt eines aus, springt das andere ein, zuletzt die Kopie in js/vendor.
// Nur für Bild-Code. Reine Logik nimmt js/math.js, damit sie auch in Node und auf einem Server läuft.
const V = '0.170.0';
const FROM = [`https://cdn.jsdelivr.net/npm/three@${V}/build/three.module.min.js`, `https://unpkg.com/three@${V}/build/three.module.min.js`, './vendor/three.module.min.js'];
let lib = null;
for (const url of FROM) {
  try { lib = await import(url); break; } catch (e) { if (url === FROM.at(-1)) throw e; }
}
export const THREE = lib;
export * from './math.js';
