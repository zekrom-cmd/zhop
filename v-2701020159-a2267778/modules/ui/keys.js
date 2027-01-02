// Tasten: Aktionen, Beschriftung, Belegung. Baut kein DOM und läuft deshalb auch in Node.
// Ein Code meint die Stelle auf der Tastatur, nicht das Zeichen: KeyboardEvent.code, dazu 'Mouse0' bis 'Mouse4', 'WheelUp', 'WheelDown'.
import { PAD, PAD_KEYS, padCap } from '../../js/pad.js';

export const ACTIONS = [
  { id: 'forward', name: 'Vorwärts', group: 'Bewegen' },
  { id: 'back', name: 'Rückwärts', group: 'Bewegen' },
  { id: 'left', name: 'Links', group: 'Bewegen' },
  { id: 'right', name: 'Rechts', group: 'Bewegen' },
  { id: 'jump', name: 'Springen', group: 'Bewegen' },
  { id: 'slide', name: 'Sliden', group: 'Bewegen' },
  { id: 'hook', name: 'Greifhaken', group: 'Bewegen' },
  { id: 'fire', name: 'Schießen', group: 'Kämpfen' },
  { id: 'ads', name: 'Zielen', group: 'Kämpfen' },
  { id: 'reload', name: 'Nachladen', group: 'Kämpfen' },
  { id: 'slot1', name: 'Waffe 1', group: 'Waffen' },
  { id: 'slot2', name: 'Waffe 2', group: 'Waffen' },
  { id: 'slot3', name: 'Waffe 3', group: 'Waffen' },
  { id: 'slot4', name: 'Waffe 4', group: 'Waffen' },
  { id: 'slot5', name: 'Waffe 5', group: 'Waffen' },
  { id: 'last', name: 'Letzte Waffe', group: 'Waffen' },
  { id: 'next', name: 'Nächste Waffe', group: 'Waffen' },
  { id: 'prev', name: 'Vorherige Waffe', group: 'Waffen' },
  { id: 'inspect', name: 'Waffe inspizieren', group: 'Waffen' },
  { id: 'scores', name: 'Rangliste', group: 'Sonstiges' },
  { id: 'sticker', name: 'Aufkleber kleben', group: 'Sonstiges' },
];
// Diese Aktionen hält man gedrückt. Das Mausrad kennt kein Loslassen und taugt dafür nicht.
const HOLD = new Set(['forward', 'back', 'left', 'right', 'slide', 'hook', 'ads', 'scores']);

// Ereignis -> Code. Leer, wenn der Browser die Taste nicht erkennt.
export function codeOf(e) {
  if ('deltaY' in e) {
    const d = e.deltaY || (e.shiftKey ? e.deltaX : 0); // Shift (Slide) macht aus dem Rollen eins zur Seite
    return d ? (d > 0 ? 'WheelDown' : 'WheelUp') : '';
  }
  if (e.button >= 0) return e.button < 5 ? 'Mouse' + e.button : '';
  return e.code && e.code !== 'Unidentified' ? e.code : '';
}

/* ----------------------------------------------------------- Beschriftung */
// Ein Name, oder zwei: lang und kurz
const NAMES = {
  Space: 'Leertaste', Tab: 'Tab', Enter: ['Eingabetaste', 'Eingabe'], Backspace: 'Rücktaste', CapsLock: 'Feststelltaste', Escape: 'Esc',
  ShiftLeft: 'Shift', ShiftRight: 'Shift rechts', ControlLeft: ['Strg links', 'Strg'], ControlRight: 'Strg rechts',
  AltLeft: 'Alt', AltRight: 'Alt Gr', MetaLeft: ['Windows links', 'Windows'], MetaRight: 'Windows rechts', ContextMenu: 'Menütaste',
  ArrowUp: 'Pfeil hoch', ArrowDown: 'Pfeil runter', ArrowLeft: 'Pfeil links', ArrowRight: 'Pfeil rechts',
  Insert: 'Einfg', Delete: 'Entf', Home: 'Pos1', End: 'Ende', PageUp: 'Bild hoch', PageDown: 'Bild runter',
  PrintScreen: 'Druck', ScrollLock: 'Rollen', Pause: 'Pause', NumLock: 'Num Lock',
  Mouse0: ['Linke Maustaste', 'Maus links'], Mouse1: ['Mittlere Maustaste', 'Maus Mitte'], Mouse2: ['Rechte Maustaste', 'Maus rechts'],
  Mouse3: 'Daumentaste', Mouse4: 'Daumentaste 2', WheelUp: ['Mausrad hoch', 'Rad hoch'], WheelDown: ['Mausrad runter', 'Rad runter'],
};
const NUMPAD = { Add: 'Plus', Subtract: 'Minus', Multiply: 'Mal', Divide: 'Geteilt', Decimal: 'Komma', Enter: 'Eingabe' };

// Zeichentasten: amerikanisch und, wo es anders ist, deutsch
const US = {
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'",
  Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<',
};
for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') US['Key' + c] = c;
const DE = {
  KeyY: 'Z', KeyZ: 'Y', Backquote: '^', Minus: 'ß', Equal: '´', BracketLeft: 'Ü', BracketRight: '+', Backslash: '#', Semicolon: 'Ö', Quote: 'Ä', Slash: '-',
};
// Allein auf einer Taste kaum zu erkennen
const WORDS = { ',': 'Komma', '.': 'Punkt', '-': 'Minus', '+': 'Plus', '#': 'Raute', "'": 'Apostroph', '´': 'Akzent', '`': 'Akzent' };

const seen = new Map(); // Code -> Zeichen, vom Browser gemeldet oder aus Tastendrücken gelernt
let qwertz = null;      // null = Y und Z noch nie gesehen, dann rät die Sprache des Browsers

function german() {
  const n = globalThis.navigator;
  return qwertz ?? [n?.language, ...(n?.languages ?? [])].some((l) => /^de\b/i.test(l));
}
const charOf = (code) => seen.get(code) ?? ((german() && DE[code]) || US[code]);

// Merkt sich, was eine Taste schreibt. true = Beschriftungen haben sich geändert.
function note(code, key) {
  if (!US[code] || [...(key ?? '')].length !== 1) return false; // tote Tasten melden 'Dead'
  if (/\p{L}/u.test(key) && !/\p{Script=Latin}/u.test(key)) return false; // kyrillisch oder griechisch: W steht dort trotzdem auf der Taste
  const big = key.toUpperCase(), c = big.length === 1 ? big : key; // ß bleibt ß
  const before = charOf(code);
  if (seen.has(code) && seen.get(code) !== c) { seen.clear(); qwertz = null; } // Tastatur umgeschaltet
  seen.set(code, c);
  if (code === 'KeyY' || code === 'KeyZ') qwertz = c === DE[code];
  return charOf(code) !== before;
}

// Chrome kennt die Belegung, rückt sie im Rahmen einer fremden Seite aber nicht raus. Dann bleibt es beim Raten und Lernen.
export const layoutReady = (async () => {
  let changed = false;
  try {
    for (const [code, key] of await navigator.keyboard.getLayoutMap()) changed = note(code, key) || changed;
  } catch { /* fehlt oder gesperrt */ }
  return changed;
})();

// Lernt aus einem echten Tastendruck. true = Beschriftungen haben sich geändert.
export function learn(e) {
  const on = (m) => e.getModifierState?.(m);
  if (e.ctrlKey || e.altKey || e.metaKey || on('AltGraph')) return false;
  if ((e.shiftKey || on('CapsLock')) && !(/^Key/.test(e.code) && /\p{L}/u.test(e.key))) return false; // nur bei Buchstaben harmlos
  return note(e.code, e.key);
}

export function label(code, short = false) {
  if (!code) return '';
  const name = NAMES[code];
  if (name) return Array.isArray(name) ? name[short ? 1 : 0] : name;
  if (US[code]) return WORDS[charOf(code)] ?? charOf(code);
  if (/^Digit\d$/.test(code)) return code[5];
  if (/^Numpad./.test(code)) return (short ? 'Num ' : 'Ziffernblock ') + (NUMPAD[code.slice(6)] ?? code.slice(6));
  return code;
}

// Aufschrift für eine Aktion: der Knopf am Controller, solange damit gespielt wird, sonst die erste Taste. Leer, wenn es keine gibt.
export const capOf = ({ keys }, act, short = false) => (PAD.on ? padCap(act) : label(keys?.[act]?.[0], short));

// Tastenhilfe für Menü und Pause: [was es tut, Aufschriften der Tasten, true = macht zuerst Platz, wenn es eng wird].
// Zwischen zwei Aufschriften kann „bis“ stehen. Es zählt immer die erste Taste. Was keine hat, fehlt.
export function hints({ keys }) {
  if (PAD.on) {
    return [['Laufen', 'Linker Stick'], ['Hüpfen', padCap('jump')], ['Sliden', padCap('slide')], ['Greifhaken', padCap('hook')], ['Schießen', padCap('fire'), true], ['Zielen', padCap('ads'), true],
      ['Waffen', padCap('next')], ['Nachladen', padCap('reload')], ['Aufkleber', padCap('sticker'), true]].filter(([, cap]) => cap).map(([what, cap, spare]) => [what, [cap], ...(spare ? [true] : [])]);
  }
  const caps = (...ids) => {
    const codes = ids.map((id) => keys[id]?.[0]).filter(Boolean), names = codes.map((c) => label(c, true)), row = codes.join();
    if (row === 'KeyW,KeyA,KeyS,KeyD' && names.every((n) => n.length === 1)) return [names.join('')]; // in Frankreich ZQSD
    if (row === 'ArrowUp,ArrowLeft,ArrowDown,ArrowRight') return ['Pfeiltasten'];
    const nr = codes.map((c) => /^(Digit|Numpad|F)(\d+)$/.exec(c));
    return nr.length === 5 && nr.every((m, i) => m && m[1] === nr[0][1] && m[2] - nr[0][2] === i) ? [names[0], 'bis', names[4]] : names;
  };
  return [
    ['Laufen', caps('forward', 'left', 'back', 'right')], ['Hüpfen', caps('jump')], ['Sliden', caps('slide')],
    ['Greifhaken', caps('hook')], ['Schießen', caps('fire'), true], ['Zielen', caps('ads'), true],
    ['Waffen', caps('slot1', 'slot2', 'slot3', 'slot4', 'slot5')], ['Nachladen', caps('reload')], ['Aufkleber', caps('sticker'), true],
  ].filter(([, list]) => list.length);
}

/* --------------------------------------------------------------- Belegung */
// Gehört dem Browser oder dem System
const RESERVED = {
  Escape: 'Esc öffnet immer das Menü und bleibt deshalb fest.',
  F5: 'F5 lädt die Seite neu und geht deshalb nicht.',
  F11: 'F11 schaltet das Vollbild um und geht deshalb nicht.',
  F12: 'F12 öffnet die Entwicklertools und geht deshalb nicht.',
  ContextMenu: 'Die Menütaste öffnet das Kontextmenü und geht deshalb nicht.',
};

// null oder ein Satz, warum die Taste nicht geht. Mit action auch, ob sie zu dieser Aktion passt.
export function check(code, action) {
  if (typeof code !== 'string' || !/^[A-Z][A-Za-z0-9]*$/.test(code)) return 'Diese Taste erkennt dein Browser nicht.';
  if (/^Control/.test(code)) return 'Strg geht nicht, denn Strg+W schließt den ganzen Tab.';
  if (/^(Meta|OS)/.test(code)) return 'Diese Taste gehört dem System und geht hier nicht.';
  if (/^Wheel/.test(code) && HOLD.has(action)) return 'Das Mausrad kannst du nicht gedrückt halten. Nimm dafür eine Taste.';
  return RESERVED[code] ?? null;
}

// Legt code auf Platz 0 oder 1 der Aktion. Lag er woanders, verschwindet er dort, taken sagt wo.
export function bind(settings, action, index, code) {
  const error = ACTIONS.some((a) => a.id === action) ? check(code, action) : 'Diese Aktion gibt es nicht.';
  if (error) return { ok: false, error, taken: null };
  return { ok: true, error: null, taken: put(settings.keys, action, index, code).taken };
}
function put(keys, action, index, code) {
  let taken = null;
  for (const id in keys) {
    const at = id === action ? -1 : keys[id].indexOf(code);
    if (at >= 0) { keys[id].splice(at, 1); taken ??= id; }
  }
  const list = keys[action], at = list.indexOf(code), i = index > 0 ? 1 : 0, old = at < 0 ? list[i] ?? null : null;
  if (at < 0) list[Math.min(i, list.length)] = code;
  else if (list.length > 1) [list[at], list[i]] = [list[i], code]; // liegt schon hier: Plätze tauschen
  return { taken, old };
}

/* -------------------------------------------------- Belegung am Controller */
// null oder ein Satz, warum der Knopf nicht geht. 32 Knöpfe sind mehr, als ein Browser meldet.
export function checkPad(code) {
  return typeof code === 'string' && /^Pad(\d|[12]\d|3[01])$/.test(code) ? null : 'Diesen Knopf kennt das Spiel nicht.';
}
// Wie bind(), nur tauscht es: Ginge die andere Aktion leer aus, bekommt sie den Knopf, der hier lag (swapped). Ein Controller hat zu wenige, um welche zu verschenken.
export function bindPad({ padKeys }, action, index, code) {
  const error = padKeys[action] ? checkPad(code) : 'Diese Aktion gibt es nicht.';
  if (error) return { ok: false, error, taken: null, swapped: null };
  // Ohne Pause käme keiner mehr aus der Runde
  if (padKeys.pause.join() === code && action !== 'pause' && !padKeys[action][index > 0 ? 1 : 0]) return { ok: false, error: 'Auf dem Knopf liegt die Pause, und die braucht einen. Leg sie erst auf einen anderen.', taken: null, swapped: null };
  const { taken, old } = put(padKeys, action, index, code), swap = taken && old && !padKeys[taken].length;
  if (swap) padKeys[taken].push(old);
  return { ok: true, error: null, taken, swapped: swap ? old : null };
}
// Aktionen, die am Controller gerade fehlen. Waffe 1 bis 5 und Inspizieren zählen nicht, die liegen dort von Haus aus nirgends.
export const missingPad = ({ padKeys }) => Object.keys(PAD_KEYS).filter((id) => PAD_KEYS[id].length && !padKeys[id].length);

// Leert einen Platz und gibt den Code zurück, der dort lag
export function unbind(settings, action, index) {
  return settings.keys[action]?.[index] ? settings.keys[action].splice(index, 1)[0] : null;
}

// Aktionen, die gerade keine Taste haben. Inspizieren geht ohne eigene auch mit Nachladen
export const missing = (settings) => ACTIONS.filter((a) => a.id !== 'inspect' && !settings.keys[a.id].length).map((a) => a.id);

// Umkehrtabelle Code -> Aktion. Jeder Treffer wird kurz gegengeprüft, bei Fehlanzeige bauen wir neu.
// So ist sie nie veraltet, auch wenn jemand settings.keys an bind() vorbei ändert.
let table = new Map();

export function actionOf({ keys }, code) {
  const hit = table.get(code);
  if (hit && keys[hit].includes(code)) return hit;
  table = new Map();
  for (const { id } of ACTIONS) for (const c of keys[id]) table.set(c, id);
  return table.get(code) ?? null;
}
