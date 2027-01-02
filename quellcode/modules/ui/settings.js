// Einstellungen und Fortschritt: Vorgaben, Grenzen, Laden, Speichern. Baut kein DOM und wirft nie, auch nicht ohne localStorage.
import { check, checkPad } from './keys.js';
import { PAD_KEYS } from '../../js/pad.js';

export const DEFAULTS = {
  name: '', map: 'kranplatz', rules: 'ffa' /* Spielart */, slot: 0, skin: 0, sticker: '' /* Motiv, leer = jedes Mal ein anderer */, mode: 'solo', bots: 7, difficulty: 'chillig' /* gegen Normal kommt am Anfang keiner an */,
  sens: 1.6 /* wie in CS: 0,022 Grad pro Punkt */, adsSens: 1 /* Faktor beim Zielen */, scopeSens: 1 /* Faktor im Zielfernrohr, statt adsSens */, invert: false,
  padSens: 1 /* 1 = 220 Grad pro Sekunde */, padScope: 1 /* Faktor im Zielfernrohr */, padInvert: false, padAim: 1 /* Zielhilfe, 0 = aus */, padRumble: 1 /* Vibration, 0 = aus */, padDead: 0.1 /* so weit darf der Stick von selbst wandern */,
  fov: 105 /* waagerecht bei 16:9 */, quality: 'mittel', shake: 1, fps: false,
  volume: 0.7 /* alles zusammen */, music: 0.5, voice: 1 /* der Ansager, so laut ist er abgemischt. Bei beiden heißt 0 aus */,
  hudSize: 1, feed: true, numbers: true, tips: true, flashes: true, strafe: false /* Strafe-Hilfe unter dem Fadenkreuz */,
  crosshair: { style: 'kreuz', color: '#ffffff', size: 8, gap: 4, width: 2, dot: true, outline: true, dynamic: true },
  keys: {
    forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
    jump: ['Space'], slide: ['ShiftLeft', 'KeyC'], hook: ['KeyE', 'Mouse3'], fire: ['Mouse0'], ads: ['Mouse2'], reload: ['KeyR'],
    slot1: ['Digit1'], slot2: ['Digit2'], slot3: ['Digit3'], slot4: ['Digit4'], slot5: ['Digit5'],
    last: ['KeyQ'], next: ['WheelDown'], prev: ['WheelUp'], scores: ['Tab'], sticker: ['KeyT'], inspect: [],
  },
  padKeys: structuredClone(PAD_KEYS) /* Knöpfe am Controller, 'Pad0' ... wie in js/pad.js */,
};

// Zahlen: Grenzen und Schritt. Auswahl: erlaubte Werte. Wie viele Figuren es wirklich gibt, weiß nur die Oberfläche.
export const RANGES = {
  slot: { min: 0, max: 4, step: 1 }, skin: { min: 0, max: 63, step: 1 }, mode: ['solo', 'online'],
  bots: { min: 0, max: 15, step: 1 }, difficulty: ['chillig', 'normal', 'schwitzer', 'gottlos', 'auto'],
  sens: { min: 0.1, max: 10, step: 0.01 }, adsSens: { min: 0.1, max: 2, step: 0.01 }, scopeSens: { min: 0.1, max: 2, step: 0.01 },
  padSens: { min: 0.2, max: 3, step: 0.05 }, padScope: { min: 0.1, max: 2, step: 0.05 }, padAim: { min: 0, max: 1, step: 0.05 }, padRumble: { min: 0, max: 1, step: 0.05 }, padDead: { min: 0.02, max: 0.4, step: 0.01 },
  fov: { min: 70, max: 120, step: 1 }, quality: ['niedrig', 'mittel', 'hoch'], shake: { min: 0, max: 1, step: 0.05 },
  volume: { min: 0, max: 1, step: 0.05 }, music: { min: 0, max: 1, step: 0.05 }, voice: { min: 0, max: 1, step: 0.05 },
  hudSize: { min: 0.7, max: 1.4, step: 0.05 },
  crosshair: {
    style: ['kreuz', 'punkt', 'kreis', 'winkel'], size: { min: 2, max: 30, step: 1 }, gap: { min: 0, max: 20, step: 1 }, width: { min: 1, max: 6, step: 0.5 },
  },
};

const GROUPS = {
  maus: ['sens', 'adsSens', 'scopeSens', 'invert'], tasten: ['keys'], pad: ['padSens', 'padScope', 'padInvert', 'padAim', 'padRumble', 'padDead', 'padKeys'], bild: ['fov', 'quality', 'shake', 'fps'], ton: ['volume', 'music', 'voice'],
  hud: ['hudSize', 'feed', 'numbers', 'tips', 'flashes', 'strafe'], fadenkreuz: ['crosshair'],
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
function fillKeys(saved, defs = DEFAULTS.keys, check_ = check) {
  const keys = {}, used = new Set();
  const add = (id, list) => {
    for (const c of list) if (keys[id].length < 2 && !used.has(c) && !check_(c, id)) { used.add(c); keys[id].push(c); }
  };
  for (const id in defs) { keys[id] = []; if (Array.isArray(saved[id])) add(id, saved[id]); }
  if (defs.pause && !keys.pause.length) { for (const id in keys) keys[id] = keys[id].filter((c) => !defs.pause.includes(c)); keys.pause = [...defs.pause]; defs.pause.forEach((c) => used.add(c)); } // ohne Pause käme keiner mehr aus der Runde
  for (const id in defs) {
    const cleared = Array.isArray(saved[id]) && !saved[id].length; // absichtlich leer geräumt
    if (!keys[id].length && !cleared) add(id, defs[id]);
  }
  return keys;
}

// Vorgaben plus Gespeichertes, immer vollständig und immer ein eigenes Objekt
export function loadSettings(storage) {
  let saved = read('hops.settings', storage);
  // Das erste Übergangsmenü hat unter 'hops' gespeichert. Wer dort schon etwas eingestellt hat, behält es, und die Bots von damals auch.
  const old = read('hops', storage);
  if (!Object.keys(saved).length && Object.keys(old).length) { const { sens, fov, volume, bots } = old; saved = { sens, fov, volume, bots, difficulty: 'normal' }; }
  // Bis zum 2.1.2027 galt adsSens auch im Zielfernrohr. Wer daran gedreht hat, soll dort nichts merken
  if (isNum(saved.adsSens)) { saved.scopeSens ??= saved.adsSens; saved.padScope ??= saved.adsSens; }
  const s = fill({ ...DEFAULTS, keys: {}, padKeys: {} }, RANGES, saved);
  s.name = cleanName(s.name) || randomName();
  s.map ||= DEFAULTS.map;
  if (!/^#[0-9a-f]{6}$/i.test(s.crosshair.color)) s.crosshair.color = DEFAULTS.crosshair.color;
  s.keys = fillKeys(isObj(saved.keys) ? saved.keys : {});
  s.padKeys = fillKeys(isObj(saved.padKeys) ? saved.padKeys : {}, DEFAULTS.padKeys, checkPad);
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

// Raumcode aus Eingabe, Adress-Hash oder Einladungslink, gelesen wie codeOf in modules/net: Von einem Link zählt nur, was hinter # steht, auch wenn das https davor fehlt
export function cleanRoom(text) {
  if (typeof text !== 'string') return '';
  const code = text.includes('#') ? text.split('#').pop().trim().split(/\s/)[0] : /\/|\w\.\w/.test(text) ? '' : text.replace(/^\W*(?:raumcode|raum|code)[\s:]+(?=.*[a-z0-9])/is, '');
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}
// Sieht das aus wie ein Code, den das Spiel vergibt? Fünf Zeichen ohne 0, O, 1 und I, siehe modules/net/shared/names.js
export const isCode = (x) => typeof x === 'string' && /^[A-HJ-NP-Z2-9]{5}$/i.test(x);

// Läuft diese Spielart auch online? Alles, was man nicht allein spielt. Mit online: true oder false kann js/modes.js es selbst sagen.
export const playsOnline = (m) => !!m && (m.online ?? !m.solo);

/* ------------------------------------------------------------ Fortschritt */
const DAY = /^\d{4}-\d\d-\d\d$/;
export function loadProgress(storage) {
  const saved = read('hops.progress', storage), p = { tips: {}, best: { speed: 0, chain: 0, streak: 0, walls: 0, air: 0, surf: 0, flow: 0, parcels: 0 }, times: {}, played: { maps: {}, rules: {} } };
  const good = (v) => isNum(v) && v > 0, all = (v) => Object.entries(isObj(v) ? v : {}), { maps, rules } = p.played;
  for (const k in p.best) if (good(saved.best?.[k])) p.best[k] = k === 'air' || k === 'surf' ? Math.round(saved.best[k] * 10) / 10 : saved.best[k]; // Zeiten wie sie dastehen, auch die aus alten Ständen
  for (const [k, v] of all(saved.tips)) if (v === true || good(v)) p.tips[k] = v;
  for (const [k, v] of all(saved.times)) if (good(v)) p.times[k] = v;
  if (isObj(saved.played)) {
    for (const [k, v] of all(saved.played.maps)) if (v === true || (typeof v === 'string' && DAY.test(v))) maps[k] = v;
    for (const [k, v] of all(saved.played.rules)) if (v === true) rules[k] = v;
  } else if (Object.keys({ ...p.tips, ...p.times }).length || Object.values(p.best).some(Boolean)) { // hat gespielt, bevor es gemerkt wurde
    for (const k of ['kranplatz', 'freibad', ...Object.keys(p.times)]) maps[k] = true;
    rules.ffa = true;
  }
  for (const k in maps) if (maps[k] !== true && maps[k] !== today()) delete p.times[k]; // die Bestzeit der Tagestour von gestern
  return p;
}
export const saveProgress = (progress, storage) => write('hops.progress', progress, storage);

// played = was man schon gestartet hat: { maps, rules }, je id true. Bei der Tagestour steht der Tag da, an dem man sie zuletzt gestartet hat.
export const today = () => { const t = new Date(), two = (n) => String(n).padStart(2, '0'); return `${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}`; }; // Ortszeit, wie in js/tour.js
// Eine Runde läuft. true = das gab es noch nicht, also speichern
export function notePlayed({ played, times }, map, rules, day = true) {
  const news = played.maps[map] !== day, more = !!rules && !played.rules[rules];
  if (news) { played.maps[map] = day; if (day !== true) delete times[map]; }
  if (more) played.rules[rules] = true;
  return news || more;
}
// Noch nie gestartet. Vor der ersten Runde gilt das für alles, dann sagt es nichts.
export const unplayed = (list, id) => !list[id] && Object.keys(list).length > 0;
// Trägt im Menü „Neu“. Die Tagestour jeden Tag wieder.
export const isNew = (list, id, day = today()) => unplayed(list, id) || (typeof list[id] === 'string' && list[id] !== day);
