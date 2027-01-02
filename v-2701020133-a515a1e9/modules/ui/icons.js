// Zeichen und Waffen-Silhouetten. Alle Zeichen nehmen die Farbe ihres Textes an.
import { svg, h } from './dom.js';

const draw = (box, body) => () => svg(`<svg viewBox="0 0 ${box}" fill="currentColor" aria-hidden="true">${body}</svg>`);

// Zeichen der Menüliste: Linien in einer Stärke, damit alle gleich schwer wirken
const line = (body) => () => svg(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`);

export const ICONS = {
  play: draw('24 24', '<path d="M6 3.200a1.600 1.600 0 0 1 2.400-1.400l13 8.800a1.600 1.600 0 0 1 0 2.800l-13 8.800A1.600 1.600 0 0 1 6 20.800z"/>'),
  friends: line('<circle cx="9" cy="8" r="3.800"/><path d="M2 20.500c0-4 3-6.500 7-6.500s7 2.500 7 6.500M15.500 4.500a3.800 3.800 0 0 1 0 7M18.500 14.600c2.200.9 3.500 3 3.500 5.900"/>'),
  person: line('<circle cx="12" cy="7.500" r="4.500"/><path d="M3.500 21.500c0-4.700 3.600-7.500 8.500-7.500s8.500 2.800 8.500 7.500"/>'),
  map: line('<path d="M2.500 6l6-3 7 3 6-3v15l-6 3-7-3-6 3zM8.500 3v15M15.500 6v15"/>'),
  flag: line('<path d="M5 22V3M5 4h14l-3.500 5L19 14H5"/>'),
  bot: line('<path d="M4 8.500h16V20H4zM12 8.500V4M1.500 12.500v4M22.500 12.500v4M9 16.500h6"/><circle cx="12" cy="3" r="1"/><path d="M8.500 12.500v.1M15.500 12.500v.1"/>'),
  gun: line('<path d="M2 6h19.500v5H13l-1 3.500H8.500L7 20.500H2.500l2-9.500H2zM9 11v3.500"/>'),
  shirt: line('<path d="M8.500 3L2 6.500l2 5 2.500-1V21h11V10.500l2.500 1 2-5L15.500 3c-.7 1.700-1.900 2.500-3.500 2.500S9.200 4.700 8.500 3z"/>'),
  sticker: line('<path d="M3 3h18v11l-7 7H3zM21 14h-7v7M8 8.500v.1M14.500 8.500v.1M8 12.500c1.500 2 5 2 6.500 0"/>'),
  medal: line('<circle cx="12" cy="15" r="6.500"/><path d="M8.500 9.300L5 2h14l-3.500 7.300M12 12.300v5.400"/>'),
  gear: line('<circle cx="12" cy="12" r="3.200"/><path d="M10 2h4l.6 3 2.100 1.200 2.900-1 2 3.500-2.300 2v2.600l2.300 2-2 3.500-2.900-1-2.100 1.200-.6 3h-4l-.6-3-2.100-1.200-2.900 1-2-3.500 2.300-2v-2.600l-2.300-2 2-3.500 2.900 1L9.400 5z"/>'),
  exit: line('<path d="M14 3H4v18h10M9.500 12H22M17.500 7.500L22 12l-4.500 4.500"/>'),
  school: line('<path d="M12 4L1.500 9 12 14l10.500-5zM5.500 11.500V17c3.500 3 9.500 3 13 0v-5.500M22.500 9v6"/>'),
  admin: line('<path d="M4 3v8M4 16v5M12 3v3M12 11v10M20 3v10M20 18v3M1.500 13.500h5M9.500 8.500h5M17.500 15.500h5"/>'),
  link: line('<path d="M10 14a5 5 0 0 0 7 0l3.500-3.500a5 5 0 0 0-7-7L12 5M14 10a5 5 0 0 0-7 0l-3.500 3.500a5 5 0 0 0 7 7L12 19"/>'),
  // Verbandskasten
  aid: draw('46 46', '<path d="M0 0h46v46H0z" stroke="#1a2229" stroke-width="6" paint-order="stroke"/><path d="M17 8h12v9h9v12h-9v9H17v-9H8V17h9z" fill="#fff"/>'),
  dice: draw('34 34', '<path fill-rule="evenodd" d="M5 2h24l3 3v24l-3 3H5l-3-3V5zm5 5a3 3 0 1 0 .1 0zm14 0a3 3 0 1 0 .1 0zM17 14a3 3 0 1 0 .1 0zm-7 7a3 3 0 1 0 .1 0zm14 0a3 3 0 1 0 .1 0z"/>'),
  full: draw('32 32', '<path d="M2 2h11v5H7v6H2zm17 0h11v11h-5V7h-6zM2 19h5v6h6v5H2zm23 0h5v11H19v-5h6z"/>'),
  skull: draw('30 30', '<path fill-rule="evenodd" d="M15 1C7 1 2 6 2 13c0 5 2 8 5 9v6h4v-4h2v4h4v-4h2v4h4v-6c3-1 5-4 5-9C28 6 23 1 15 1zM9.500 10a3.800 3.800 0 1 1-.1 0zm11 0a3.800 3.800 0 1 1-.1 0zM15 16l2 4h-4z"/>'),
  water: draw('48 30', '<path d="M1 12c5 0 5-6 11.500-6S18 12 24 12s5-6 11.500-6S42 12 47 12v6c-5 0-5-6-11.500-6S30 18 24 18s-5-6-11.500-6S6 18 1 18zm0 11c5 0 5-6 11.500-6S18 23 24 23s5-6 11.500-6S42 23 47 23v6c-5 0-5-6-11.500-6S30 29 24 29s-5-6-11.500-6S6 29 1 29z"/>'),
  // Spielarten und Zielmarke. Pink ist alles rund ums Eilpaket.
  ladder: draw('48 48', '<path d="M11 2h6v44h-6zM31 2h6v44h-6zM17 7h14v5H17zm0 10h14v5H17zm0 10h14v5H17zm0 10h14v5H17z"/>'),
  scope: draw('48 48', '<path fill-rule="evenodd" d="M24 2a22 22 0 1 0 .1 0zm0 6a16 16 0 1 1-.1 0z"/><path d="M22 8h4v11h-4zm0 21h4v11h-4zM8 22h11v4H8zm21 0h11v4H29z"/>'),
  parcel: draw('48 48', '<path d="M6 17h36v26H6zM3 7h42v11H3z" stroke="#1a2229" stroke-width="6" paint-order="stroke" stroke-linejoin="round"/><path d="M6 17h36v26H6zM3 7h42v11H3z" fill="#ff3d8b"/><path d="M6 18h36v3H6z" fill="#1a2229" opacity=".28"/><path d="M20 7h8v22l-4-4-4 4z" fill="#fff"/>'),
  ring: draw('48 48', '<ellipse cx="24" cy="33" rx="20" ry="10" fill="none" stroke="#1a2229" stroke-width="14"/><ellipse cx="24" cy="33" rx="20" ry="10" fill="none" stroke="#ff3d8b" stroke-width="8"/><path d="M19 0h10v13h9L24 30 10 13h9z" fill="#ff3d8b" stroke="#1a2229" stroke-width="6" paint-order="stroke" stroke-linejoin="round"/>'),
  // Orangerot gehört der heißen Kartoffel
  potato: draw('48 48', '<path d="M24 13c10-2 19 5 19 16S34 46 23 46 5 40 5 30s8-15 19-17z" fill="#ff5a1f" stroke="#1a2229" stroke-width="6" paint-order="stroke"/><path d="M24 13C23 7 27 3 34 4" fill="none" stroke="#1a2229" stroke-width="8"/><path d="M24 13C23 7 27 3 34 4" fill="none" stroke="#fff" stroke-width="3"/><circle cx="36" cy="5" r="4" fill="#fff"/><path d="M14 27h6v4h-6zm14 8h6v4h-6zm2-14h5v4h-5z" fill="#6b1f08"/>'),
  prey: draw('48 48', '<path d="M16 6h16v18h11L24 44 5 24h11z" fill="#ff5a1f" stroke="#1a2229" stroke-width="6" paint-order="stroke" stroke-linejoin="round"/>'),
  // Zielscheibe der Scheibenjagd
  target: draw('48 48', '<circle cx="24" cy="24" r="21" fill="#ffc02e" stroke="#1a2229" stroke-width="6" paint-order="stroke"/><circle cx="24" cy="24" r="17" fill="#e04a2f"/><circle cx="24" cy="24" r="12" fill="#fdf9f2"/><circle cx="24" cy="24" r="6.500" fill="#e04a2f"/>'),
  arrow: draw('20 24', '<path d="M3 3l14 9L3 21z" fill="#ff3d8b" stroke="#1a2229" stroke-width="5" paint-order="stroke" stroke-linejoin="round"/>'),
  note: draw('24 24', '<path d="M8 3.500L22 .5v17.300a4.200 3.400 0 1 1-3-3.200V6.800l-8 1.700v11.800a4.200 3.400 0 1 1-3-3.200z"/>'),
  pen: draw('24 24', '<path d="M2 22l1.500-6.500L15 4l5 5L8.500 20.500zM16.500 2.500L18 1a1.500 1.500 0 0 1 2 0l3 3a1.500 1.500 0 0 1 0 2l-1.500 1.500z"/>'),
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
