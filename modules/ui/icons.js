// Zeichen und Waffen-Silhouetten. Alle Zeichen nehmen die Farbe ihres Textes an.
import { svg, h } from './dom.js';

const draw = (box, body) => () => svg(`<svg viewBox="0 0 ${box}" fill="currentColor" aria-hidden="true">${body}</svg>`);

export const ICONS = {
  // Verbandskasten
  aid: draw('46 46', '<path d="M0 0h46v46H0z" stroke="#1a2229" stroke-width="6" paint-order="stroke"/><path d="M17 8h12v9h9v12h-9v9H17v-9H8V17h9z" fill="#fff"/>'),
  dice: draw('34 34', '<path fill-rule="evenodd" d="M5 2h24l3 3v24l-3 3H5l-3-3V5zm5 5a3 3 0 1 0 .1 0zm14 0a3 3 0 1 0 .1 0zM17 14a3 3 0 1 0 .1 0zm-7 7a3 3 0 1 0 .1 0zm14 0a3 3 0 1 0 .1 0z"/>'),
  full: draw('32 32', '<path d="M2 2h11v5H7v6H2zm17 0h11v11h-5V7h-6zM2 19h5v6h6v5H2zm23 0h5v11H19v-5h6z"/>'),
  skull: draw('30 30', '<path fill-rule="evenodd" d="M15 1C7 1 2 6 2 13c0 5 2 8 5 9v6h4v-4h2v4h4v-4h2v4h4v-6c3-1 5-4 5-9C28 6 23 1 15 1zM9.500 10a3.800 3.800 0 1 1-.1 0zm11 0a3.800 3.800 0 1 1-.1 0zM15 16l2 4h-4z"/>'),
  water: draw('48 30', '<path d="M1 12c5 0 5-6 11.500-6S18 12 24 12s5-6 11.500-6S42 12 47 12v6c-5 0-5-6-11.500-6S30 18 24 18s-5-6-11.500-6S6 18 1 18zm0 11c5 0 5-6 11.500-6S18 23 24 23s5-6 11.500-6S42 23 47 23v6c-5 0-5-6-11.500-6S30 29 24 29s-5-6-11.500-6S6 29 1 29z"/>'),
  up: draw('24 16', '<path d="M12 0l12 12-4 4-8-8-8 8-4-4z"/>'),
};

// Ersatz, bis die echten Modelle fotografiert sind: grobe Umrisse, Lauf nach rechts
const SHAPES = [
  '0 40h12l6-10h16l-4 16h10l5-14h18l3 12h9V30h14v-6h31v-6H92l-2-5H46l-3 5H14L0 24z',
  '0 40h14l10-9h18l-4 10h9l6-10h60v-6h7v-9H40l-8 5H16L0 30z',
  '0 40h16l8-9h16l-3 11h8l5-11h22v-6h48v-5H72v-5h6V8H38v7h5v5H14L0 30z',
  '0 33h30l-2 13h9l4-13h20l-2 13h9l4-13h36l12 5V8L108 13H12L0 8z',
  '0 30c6 4 16 2 22-3l66 3c4 8 12 13 24 11l8-7-12-1-4-7 5-7 12 1-6-9c-12-3-21 1-26 8l-67 0C16 13 6 11 0 17z',
];
const url = (markup) => `url("data:image/svg+xml,${encodeURIComponent(markup)}")`;
const shapes = SHAPES.map((d) => url(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 122 48"><path d="M${d}"/></svg>`));

// Die Bilder hängen als Maske an --g0 bis --g4, so färbt jede Stelle ihre Waffe selbst ein
export function gunVars(el, slot, image) { el.style.setProperty('--g' + slot, image ?? shapes[slot] ?? shapes[0]); }
export const gun = (slot, cls = '') => { const el = h('i', 'hu-gun ' + cls); el.style.setProperty('--g', `var(--g${slot})`); return el; };
export const setGun = (el, slot) => { if (el._g !== slot) { el._g = slot; el.style.setProperty('--g', `var(--g${slot})`); } };
