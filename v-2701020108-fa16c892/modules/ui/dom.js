// Kleine Helfer für den Seitenaufbau. Fremder Text landet immer als Text im Baum, nie als HTML.
export function h(tag, cls, ...kids) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) el.append(k);
  return el;
}
export function button(cls, text, fn) {
  const el = h('button', cls, text);
  el.type = 'button';
  if (fn) el.addEventListener('click', fn);
  return el;
}
// Eigene, feste SVG-Bausteine
export function svg(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild;
}
// Schreibt nur bei Änderung, damit pro Bild nichts neu berechnet wird. Steht schon ein Text da, bekommt er neuen Inhalt: textContent würde ihn
// austauschen, das gilt als Umbau der Seite, und wegen :has() in style.js rechnet der Browser danach die Stile im halben HUD neu.
export function text(el, v) {
  if (el._t === v) return;
  el._t = v;
  const t = el.firstChild;
  if (t?.nodeType === 3 && t === el.lastChild && typeof v === 'string' && v) t.data = v; else el.textContent = v;
}
export function on(el, cls, v) { const k = '_' + cls; if (el[k] !== !!v) { el[k] = !!v; el.classList.toggle(cls, !!v); } }
export function css(el, name, v) { const k = '_s' + name; if (el[k] !== v) { el[k] = v; el.style.setProperty(name, v); } }

const formats = [];
export const num = (v, d = 0) => (formats[d] ??= new Intl.NumberFormat('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: 'min2' })).format(v);
// Faktor so kurz wie möglich: ×2, ×1,5, ×1,25
export const times = (v) => `×${num(v, v % 1 ? (v * 10 % 1 ? 2 : 1) : 0)}`;
export const hex = (c, fallback = '#8b98a1') => (Number.isFinite(c) ? '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6) : fallback);
export const clock = (s) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
export const lap = (s) => { const t = Math.max(0, s), m = Math.floor(t / 60); return `${m}:${(t - m * 60).toFixed(2).padStart(5, '0').replace('.', ',')}`; };
// true = liegt in der Zwischenablage. In fremden Rahmen ist sie oft gesperrt, der alte Weg über ein Textfeld klappt dort manchmal noch.
export async function copyText(v) {
  try { await navigator.clipboard.writeText(v); return true; } catch { /* gesperrt */ }
  const was = document.activeElement, f = h('textarea');
  f.value = v; f.readOnly = true; f.style.cssText = 'position:fixed;top:0;opacity:0';
  document.body.append(f); f.select();
  try { return document.execCommand('copy'); } catch { return false; } finally { f.remove(); was?.focus?.({ preventScroll: true }); }
}
export const still = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
// Macht zu lange Zeilen kleiner statt sie abzuschneiden oder umzubrechen. Die Schriftgröße im CSS rechnet mit --k.
export function fit(el, least = 0.5) {
  el.style.setProperty('--k', 1);
  // scrollWidth ist gerundet. Ragt der Text nur ein Stück Bildpunkt über, sieht man das erst an seiner echten Breite, abgeschnitten würde er trotzdem.
  const text = document.createRange(); text.selectNodeContents(el);
  const k = Math.min(el.clientWidth / el.scrollWidth, el.getBoundingClientRect().width / text.getBoundingClientRect().width);
  if (k < 1) el.style.setProperty('--k', Math.max(least, k * 0.985).toFixed(3));
}
