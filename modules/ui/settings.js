// Einstellungen und Fortschritt: Vorgaben, Grenzen, Laden, Speichern. Baut kein DOM und wirft nie, auch nicht ohne localStorage.
import { check } from './keys.js';

export const DEFAULTS = {
  name: '', map: 'kranplatz', slot: 0, skin: 0, mode: 'solo', bots: 7, difficulty: 'normal',
  sens: 1.6 /* wie in CS: 0,022 Grad pro Punkt */, adsSens: 1 /* Faktor beim Zielen */, invert: false,
  fov: 105 /* waagerecht bei 16:9 */, quality: 'mittel', shake: 1, fps: false,
  volume: 0.7,
  hudSize: 1, feed: true, numbers: true, tips: true, flashes: true,
  crosshair: { style: 'kreuz', color: '#ffffff', size: 8, gap: 4, width: 2, dot: true, outline: true, dynamic: true },
  keys: {
    forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
    jump: ['Space'], slide: ['ShiftLeft', 'KeyC'], hook: ['KeyE', 'Mouse3'], fire: ['Mouse0'], ads: ['Mouse2'], reload: ['KeyR'],
    slot1: ['Digit1'], slot2: ['Digit2'], slot3: ['Digit3'], slot4: ['Digit4'], slot5: ['Digit5'],
    last: ['KeyQ'], next: ['WheelDown'], prev: ['WheelUp'], scores: ['Tab'],
  },
};

// Zahlen: Grenzen und Schritt. Auswahl: erlaubte Werte. Wie viele Figuren es wirklich gibt, weiß nur die Oberfläche.
export const RANGES = {
  slot: { min: 0, max: 4, step: 1 }, skin: { min: 0, max: 63, step: 1 }, mode: ['solo', 'online'],
  bots: { min: 0, max: 15, step: 1 }, difficulty: ['chillig', 'normal', 'schwitzer', 'gottlos'],
  sens: { min: 0.1, max: 10, step: 0.01 }, adsSens: { min: 0.1, max: 2, step: 0.01 },
  fov: { min: 70, max: 120, step: 1 }, quality: ['niedrig', 'mittel', 'hoch'], shake: { min: 0, max: 1, step: 0.05 },
  volume: { min: 0, max: 1, step: 0.05 },
  hudSize: { min: 0.7, max: 1.4, step: 0.05 },
  crosshair: {
    style: ['kreuz', 'punkt', 'kreis', 'winkel'], size: { min: 2, max: 30, step: 1 }, gap: { min: 0, max: 20, step: 1 }, width: { min: 1, max: 6, step: 0.5 },
  },
};

const GROUPS = {
  maus: ['sens', 'adsSens', 'invert'], tasten: ['keys'], bild: ['fov', 'quality', 'shake', 'fps'], ton: ['volume'],
  hud: ['hudSize', 'feed', 'numbers', 'tips', 'flashes'], fadenkreuz: ['crosshair'],
};

// Zahl in die Grenzen und auf einen Schritt bringen, ohne Reste wie 1.4000000000000001
export function fit({ min, max, step }, v) {
  return Math.min(max, Math.max(min, Number((min + Math.round((v - min) / step) * step).toFixed(4))));
}

/* --------------------------------------------------------------- Speicher */
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// Schon der Zugriff auf localStorage kann werfen (gesperrte Cookies, Rahmen ohne eigenen Ursprung), also erst im try anfassen
function read(key, storage) {
  try {
    const data = JSON.parse((storage === undefined ? localStorage : storage).getItem(key));
    return isObj(data) ? data : {};
  } catch { return {}; }
}
function write(key, data, storage) {
  try { (storage === undefined ? localStorage : storage).setItem(key, JSON.stringify(data)); return true; } catch { return false; }
}

/* ---------------------------------------------------------- Einstellungen */
// Nimmt aus saved nur, was zur Vorgabe passt: gleicher Typ, erlaubter Wert. Zahlen rücken in ihre Grenzen.
function fill(defs, ranges, saved) {
  const out = {};
  for (const [k, def] of Object.entries(defs)) {
    const v = saved[k], range = ranges[k];
    if (isObj(def)) out[k] = fill(def, range, isObj(v) ? v : {});
    else if (typeof def === 'number') out[k] = isNum(v) ? fit(range, v) : def;
    else if (range) out[k] = range.includes(v) ? v : def;
    else out[k] = typeof v === typeof def ? v : def;
  }
  return out;
}

// Jede Taste gehört nur einer Aktion. Neue oder kaputte Aktionen bekommen ihre Vorgabe, aber nur mit Tasten, die noch frei sind.
function fillKeys(saved) {
  const keys = {}, used = new Set();
  const add = (id, list) => {
    for (const c of list) if (keys[id].length < 2 && !used.has(c) && !check(c, id)) { used.add(c); keys[id].push(c); }
  };
  for (const id in DEFAULTS.keys) { keys[id] = []; if (Array.isArray(saved[id])) add(id, saved[id]); }
  for (const id in DEFAULTS.keys) {
    const cleared = Array.isArray(saved[id]) && !saved[id].length; // absichtlich leer geräumt
    if (!keys[id].length && !cleared) add(id, DEFAULTS.keys[id]);
  }
  return keys;
}

// Vorgaben plus Gespeichertes, immer vollständig und immer ein eigenes Objekt
export function loadSettings(storage) {
  let saved = read('hops.settings', storage);
  // Das erste Übergangsmenü hat unter 'hops' gespeichert. Wer dort schon etwas eingestellt hat, behält es.
  if (!Object.keys(saved).length) { const { sens, fov, volume, bots } = read('hops', storage); saved = { sens, fov, volume, bots }; }
  const s = fill({ ...DEFAULTS, keys: {} }, RANGES, saved);
  s.name = cleanName(s.name) || randomName();
  s.map ||= DEFAULTS.map;
  if (!/^#[0-9a-f]{6}$/i.test(s.crosshair.color)) s.crosshair.color = DEFAULTS.crosshair.color;
  s.keys = fillKeys(isObj(saved.keys) ? saved.keys : {});
  return s;
}

// true = wirklich gespeichert
export const saveSettings = (settings, storage) => write('hops.settings', settings, storage);

// Setzt eine Gruppe im selben Objekt zurück und nennt die Felder, etwa für onSettings(settings, key)
export function resetSettings(settings, group) {
  const fields = [...(GROUPS[group] ?? [])];
  for (const k of fields) {
    const v = structuredClone(DEFAULTS[k]);
    if (isObj(v)) Object.assign(settings[k], v); else settings[k] = v; // crosshair und keys behalten, andere merken sie sich
  }
  return fields;
}

// Zentimeter Mausweg für eine ganze Drehung
export const cm360 = (sens, dpi = 800) => 360 / (0.022 * sens) / dpi * 2.54;

/* ------------------------------------------------------------------ Namen */
// Höchstens 16 Zeichen und nicht aus der Liste der Bots, sonst gibt es im Match zwei davon
const NAMES = [
  'Möwe Mike', 'Kaispringer', 'Bojenboss', 'Stapler Klaus', 'Kranfred', 'Qualle Ralle', 'Fischbrötchen', 'Flinke Flunder',
  'Krabbenkalle', 'Matjes Matze', 'Flut Frieda', 'Seebär Susi', 'Doktor Dock', 'Fender Fiete', 'Backbord Bernd', 'Hubwagen Heike',
  'Leinen Lotte', 'Ann Leger', 'Tiden Hubert', 'Landratte', 'Hafenhase', 'Nebelhorn', 'Rostlaube', 'Wellenbrecher',
];

// Würfelt einen Namen, auf Wunsch einen anderen als not
export function randomName(not) {
  const list = NAMES.filter((n) => n !== not);
  return list[Math.floor(Math.random() * list.length)];
}
export const isRandomName = (name) => NAMES.includes(name);

// Zerlegt Text in das, was man als ein Zeichen sieht. Ein Emoji aus mehreren Teilen bleibt ein Stück.
const segmenter = globalThis.Intl?.Segmenter ? new Intl.Segmenter('de', { granularity: 'grapheme' }) : null;
const signs = (text) => (segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : [...text]);
const EMOJI = /\p{Extended_Pictographic}|\u20e3/u;
// Steuerzeichen, halbe Emojis und alles Unsichtbare, darunter die Richtungszeichen
const HIDDEN = /[\p{Cc}\p{Cs}\p{Default_Ignorable_Code_Point}]/gu;

// Auch für Namen, die übers Netz kommen. Leer heißt: kein brauchbarer Name.
export function cleanName(text) {
  if (typeof text !== 'string') return '';
  const plain = signs(text.normalize('NFC').replace(/[\t-\r\u2800]/g, ' ').replace(/(\p{M}{3})\p{M}+/gu, '$1')) // höchstens drei Akzente übereinander
    .map((c) => (EMOJI.test(c) ? c : c.replace(HIDDEN, ''))).join('').replace(/\s+/g, ' ').trim();
  let name = '';
  for (const c of signs(plain)) { if (name.length + c.length > 16) break; name += c; }
  return name.trim();
}

// Raumcode aus Eingabe, Adress-Hash oder einem eingefügten Einladungslink, von dem nur der Teil hinter # zählt
export function cleanRoom(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/^.*:\/\/[^#\s]*#?(\S*).*$/s, '$1').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 12);
}

/* ------------------------------------------------------------ Fortschritt */
export function loadProgress(storage) {
  const saved = read('hops.progress', storage), p = { tips: {}, best: { speed: 0, chain: 0, streak: 0, walls: 0, air: 0, surf: 0, flow: 0 }, times: {} };
  const good = (v) => isNum(v) && v > 0;
  for (const k in p.best) if (good(saved.best?.[k])) p.best[k] = saved.best[k];
  for (const [k, v] of Object.entries(isObj(saved.tips) ? saved.tips : {})) if (v === true || good(v)) p.tips[k] = v;
  for (const [k, v] of Object.entries(isObj(saved.times) ? saved.times : {})) if (good(v)) p.times[k] = v;
  return p;
}
export const saveProgress = (progress, storage) => write('hops.progress', progress, storage);
