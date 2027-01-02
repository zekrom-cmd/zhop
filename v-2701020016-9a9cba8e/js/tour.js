// Die Tagestour: jeden Tag ein neuer Parcours, für alle derselbe. Aus dem Datum wird gewürfelt, wie die Abschnitte (js/tour-parts.js) aufeinander folgen,
// wie weit, hoch und schwer sie sind und welches Licht herrscht. Der Autopilot (js/tour-run.js) fährt jeden Abschnitt sofort ab. Schafft er einen nicht, kommt die nächste Variante dran.
import './steady.js'; // zuerst, auch der Arbeiter baut damit
import { createKit, COL } from './mapkit.js';
import { PARTS, WATER, P, frame, local, mix } from './tour-parts.js';
import { createRun } from './tour-run.js';
import { scenery } from './tour-props.js';
import { hire, inWorker } from './tour-work.js';

const wish = /[?&]tag=(\d{4}-\d\d-\d\d)/.exec(globalThis.location?.search ?? '')?.[1]; // ?tag=2026-12-31 öffnet einen bestimmten Tag
export const today = (d) => (!d && wish) || ((t) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`)(d ?? new Date()); // Ortszeit
const cm = (x) => Math.round(x * 100) / 100;

// Eigener Zufall: gleicher Text, gleiche Zahlen, auf jedem Rechner
export function dice(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  const r = () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r(); r();
  r.int = (a, b) => a + Math.floor(r() * (b - a + 1));
  r.grid = (a, b, s) => cm(Math.round((a + r() * (b - a)) / s) * s);
  r.pick = (list) => list[Math.floor(r() * list.length)];
  r.mix = (list) => { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  return r;
}
// Montag 0, Sonntag 1
export const hardOf = (day) => ((new Date(`${day}T12:00:00`).getDay() + 6) % 7) / 6;

/* ------------------------------------------------------------- Stimmungen */
// Fünf, sechs Arten von Licht über demselben Hafen. sun = Richtung zur Sonne, light siehe js/light.js, boxes = Farben der Container
export const MOODS = [
  { id: 'nachmittag', sun: [-0.52, 0.6, 0.6], boxes: ['red', 'white', 'blue', 'yellow', 'teal'], hull: 0x7d3426, roof: 'teal' },
  { id: 'morgen', sun: [0.9, 0.44, 0.42], boxes: ['white', 'teal', 'yellow', 'white', 'plum'], hull: 0x24505c, roof: 'plum',
    light: { sun: [2.42, 1.62, 0.98], zenith: [0.30, 0.47, 0.76], horizon: [1.0, 0.76, 0.58], sea: [0.08, 0.24, 0.31], haze: [1.0, 0.82, 0.66], mid: [0.74, 0.76, 0.84], high: [0.26, 0.47, 0.76], deep: [0.09, 0.27, 0.58] } },
  { id: 'mittag', sun: [0.34, 0.86, 0.36], boxes: ['yellow', 'red', 'white', 'red', 'blue'], hull: 0x1d4f86, roof: 'blue',
    light: { sun: [2.16, 1.98, 1.62], zenith: [0.18, 0.50, 0.92], horizon: [0.74, 0.88, 0.94], sea: [0.02, 0.40, 0.44], haze: [0.80, 0.93, 0.97], mid: [0.36, 0.72, 0.96], high: [0.07, 0.42, 0.86], deep: [0.02, 0.21, 0.62] } },
  { id: 'abend', sun: [-0.86, 0.36, -0.36], boxes: ['blue', 'teal', 'plum', 'white', 'red'], hull: 0x3a2b45, roof: 'red',
    light: { sun: [2.62, 1.34, 0.60], zenith: [0.34, 0.36, 0.66], horizon: [1.04, 0.60, 0.42], sea: [0.13, 0.17, 0.30], haze: [1.10, 0.66, 0.42], mid: [0.92, 0.52, 0.50], high: [0.34, 0.32, 0.62], deep: [0.10, 0.14, 0.42] } },
  { id: 'dunst', sun: [0.42, 0.7, -0.52], boxes: ['red', 'teal', 'red', 'white', 'yellow'], hull: 0x56636b, roof: 'red', fog: [18, 330],
    light: { sun: [1.42, 1.34, 1.18], zenith: [0.60, 0.68, 0.74], horizon: [0.82, 0.86, 0.87], sea: [0.16, 0.30, 0.32], haze: [0.84, 0.88, 0.89], mid: [0.72, 0.80, 0.84], high: [0.56, 0.67, 0.74], deep: [0.44, 0.56, 0.66] } },
  { id: 'gewitter', sun: [-0.62, 0.5, -0.5], boxes: ['yellow', 'white', 'yellow', 'red', 'teal'], hull: 0x7d3426, roof: 'yellow',
    light: { sun: [2.50, 2.06, 1.30], zenith: [0.24, 0.32, 0.44], horizon: [0.52, 0.60, 0.64], sea: [0.04, 0.17, 0.20], haze: [0.66, 0.72, 0.70], mid: [0.34, 0.43, 0.50], high: [0.15, 0.22, 0.31], deep: [0.07, 0.11, 0.18] } },
];

/* ----------------------------------------------------------------- Plan */
const COUNT = [8, 9, 9, 9, 9, 9, 9], REACH = 165, TOP = 11, SHORT = 26, LONG = 58; // Sekunden, die der Autopilot brauchen darf
const meets = (a, b, m) => a[0] - m < b[2] && a[2] + m > b[0] && a[1] - m < b[3] && a[3] + m > b[1];
const around = (F, u, v) => F.box(u - P, v - P, u + P, v + P);

// Hängt Abschnitte an, bis die Strecke voll ist, ohne dass sich zwei in die Quere kommen. Geht es nicht weiter, nimmt er den letzten zurück
function grow(seed, hard, list, salt) {
  const N = COUNT[Math.round(hard * 6)], neu = seed >= '2027'; let left = 1500; // neu: Ab 1.1.2027 ist FLITSCHEN nie zu breit, Platten kennen ihr Ziel, HOCHZIEHEN malt keine Pfeile übereinander. Ältere Tage bleiben, wie sie waren
  const clash = (foot, end) => list.some((s, i) => {
    const last = i === list.length - 1;
    return s.boxes.some((b) => foot.some((f) => meets(f, b, last ? 0.4 : 3)) || meets(end, b, 3)) || (!last && (foot.some((f) => meets(f, s.end, 3)) || meets(end, s.end, 3)));
  }) || (list.length > 1 && meets(end, list[0].from, 3)) || (list.length > 1 && foot.some((f) => meets(f, list[0].from, 3)));
  function next() {
    const k = list.length;
    if (k === N) return list.some((s) => s.y1 >= 5) && list.some((s) => s.id === 'surf' || s.id === 'flitschen') && list.reduce((t, s) => t + PARTS[s.id].takes, 0) * mix(0.9, 1.05, hard) > SHORT + 1;
    const l = list[k - 1], x = l ? l.x1 : 0, z = l ? l.z1 : 0, h = l ? l.h1 : dice(seed).int(0, 3), y = l ? l.y1 : 0, r = dice(`${seed}/${k}/${salt[k] ?? 0}/${list.map((s) => s.id[0]).join('')}`);
    const ids = r.mix(Object.keys(PARTS)).filter((id) => PARTS[id].fits(y) && list.filter((s) => s.id === id).length < (PARTS[id].many ?? 1) && l?.id !== id && !(k === N - 1 && PARTS[id].slow));
    for (const id of ids) {
      const p = { ...PARTS[id].vary(r, hard, y, neu), neu }, pl = PARTS[id].plan(p, y), y1 = cm(y + pl.dy);
      if (y1 < -1.05 || y1 > TOP) continue;
      for (const t of l ? r.mix([1, -1]).concat(0) : [0]) for (const s of r.mix([1, -1])) {
        if (--left < 0) return false;
        if (l && l.t === 0 && t === 0 && !pl.turn) continue; // nie lange geradeaus
        const F = frame(x, z, h + t, s), boxes = pl.foot.map((f) => F.box(...f)), end = around(F, ...pl.end);
        const all = [...boxes, end, ...list.flatMap((q) => [...q.boxes, q.end])], ext = (i, j) => Math.max(...all.map((b) => b[j])) - Math.min(...all.map((b) => b[i]));
        if (ext(0, 2) > REACH || ext(1, 3) > REACH || clash(boxes, end)) continue;
        const [x1, z1] = F.at(...pl.end);
        list.push({ id, p, y, y1, F, boxes, end, from: around(F, 0, 0), x1, z1, h1: F.h + pl.turn * s, t, plan: pl });
        if (next()) return true;
        list.pop();
      }
    }
    return false;
  }
  return next() ? list : null;
}

/* ------------------------------------------------------------ Strecke bauen */
const LOW = { flitschen: 99, haken: 4.5, surf: 1.7 }; // so weit darf man in einem Abschnitt unter seinen tiefsten Boden geraten, sonst 2,2 m
function zone(k, list) {
  const s = list[k], e = list[k - 1], x = s ? s.F.x : e.x1, z = s ? s.F.z : e.z1, y = s ? s.y : e.y1, low = s ? cm(Math.min(s.y, s.y1) - (LOW[s.id] ?? 2.2)) : -9;
  return { x, y, z, r: k ? 4.9 : 3.2, h: 8, yaw: s ? s.F.yaw() : e.F.yaw(e.plan.turn ? 0 : 1, e.plan.turn), ...(low > -2.5 ? { low } : {}) };
}

// Erster Entwurf, der ganz fahrbar ist und lang genug dauert
function build(day) {
  for (let n = 0; n < 30; n++) { const T = attempt(day, n); if (T && T.R.time >= SHORT && T.R.time <= LONG) return T; }
  throw new Error(`Tagestour ${day}: keine Strecke gefunden`);
}
function attempt(day, round) {
  const seed = `${day}#${round}`;
  const hard = hardOf(day), r = dice(day + '*'), mood = r.pick(MOODS), look = { boxes: r.mix(mood.boxes), hull: mood.hull, deck: COL.asphalt, mark: COL.signal, roof: mood.roof };
  const kit = createKit(), shore = [], salt = [], course = { start: null, checkpoints: [], finish: null, lessons: [] }, pads = [];
  let list = null;
  while (!(list = grow(seed, hard, [], salt))) if ((salt[0] = (salt[0] ?? 0) + 1) > 40) return null;
  const R = createRun({ course, pads, killY: WATER - 0.4 });
  const raise = (fn) => { const k = createKit(), wet = []; fn((F) => local(k, F, look, wet)); return { ...k, wet }; }, keep = (k) => { for (const what of ['solids', 'decor', 'labels', 'pads']) kit[what].push(...k[what]); shore.push(...k.wet); };
  const far = { x: 1e9, y: 0, z: 0, r: 1 };
  Object.assign(course, { start: zone(0, list), finish: far });
  const first = raise((K) => K(list[0].F).deck(-P, -P, P, P, 0));
  keep(first); R.add(first.solids);
  const bodies = [], fails = [];
  let tries = 0; const whys = [];
  R.begin();
  for (let k = 0; k < list.length;) {
    const s = list[k], last = k === list.length - 1, body = raise((K) => { const L = K(s.F), [u, v] = s.plan.end; for (let i = 0; i < k * 2; i++) L.colour(); PARTS[s.id].build(L, s.p, s.y); L.floor(u - P, v - P, u + P, v + P, s.y1); });
    course.lessons[k] = { id: s.id, title: PARTS[s.id].name, text: '', allow: [4], ...(PARTS[s.id].hook ? { hook: true } : {}) };
    Object.assign(k ? course.checkpoints[k - 1] : course.start, zone(k, list));
    course.checkpoints.length = k; course.finish = far;
    if (last) course.finish = { ...zone(k + 1, list), r: 4.7 }; else course.checkpoints[k] = zone(k + 1, list);
    if (R.drive(k, s.id, s.p, s.y, s.F, body.solids, body.pads)) { bodies[k++] = body; continue; }
    whys.push(`${list[k - 1]?.id ?? 'start'} > ${R.why}`);
    // Nächste Variante: alles bis hierher bleibt stehen, der Rest wird neu gewürfelt. Klappt das viermal nicht, liegt es am Abschnitt davor
    for (list = list.slice(0, k); ;) {
      if (++tries > 40) return null;
      if ((fails[k] = (fails[k] ?? 0) + 1) % 4 === 0 && k) { k--; R.rewind(k); list.pop(); }
      salt[k] = (salt[k] ?? 0) + 1;
      const next = grow(seed, hard, list.slice(), salt);
      if (next) { list = next; break; }
    }
  }
  for (const b of bodies) keep(b);
  return { day, hard, mood, look, list, bodies, whys, kit, shore, course, R, tries, raise, keep, r };
}
export { build as plan };

/* --------------------------------------------------------- Schilder und Beiwerk */
const INK = '#20262c', SIGNBLUE = 0x1c56a6;
export const dateOf = (day) => day.split('-').reverse().slice(0, 2).map(Number).join('.') + '.'; // 2026-12-30 -> 30.12.
const isNewYear = (day) => day.endsWith('-01-01'); // Am 1. Januar heißt sie Neujahrslauf, und wer ins Ziel kommt, bekommt Raketen (map.salute, siehe js/silvester.js)
const deco = (mat, col, cell = 1.6) => ({ decor: true, mat, col, cell });

// Tafel mit Nummer und Name an der linken Kante der Plattform
function board(K, n, name, y) {
  for (const v of [-4.55, -1.45]) K.B(3.9, y, v - 0.06, 4.02, y + 3.3, v + 0.06, deco('steel', COL.steel, 3));
  K.B(3.84, y + 2.2, -4.7, 3.98, y + 3.3, -1.3, deco('paint', COL.white)); K.B(3.82, y + 2.27, -4.62, 3.9, y + 3.23, -1.38, deco('paint', SIGNBLUE));
  K.label(`${n}  ${name}`, 3.8, y + 2.75, -3, [-1, 0], 3, 0.72);
}
// Tor über der Bahn, Schrift auf beiden Seiten
function arch(K, u, y, text, { check = false, col = COL.yellow, ink = INK } = {}) {
  for (const v of [-4.7, 4.7]) { K.B(u - 0.2, y, v - 0.2, u + 0.2, y + 6.4, v + 0.2, deco('steel', COL.steel, 3)); K.B(u - 0.45, y, v - 0.45, u + 0.45, y + 0.5, v + 0.45, deco('hazard', COL.signal)); }
  K.B(u - 0.28, y + 4.9, -5.6, u + 0.28, y + 6.8, 5.6, deco('plain', col, 2.4));
  if (check) for (let i = 0; i < 20; i++) for (let k = 0; k < 2; k++) K.B(u - 0.06, y + 3.9 + k * 0.5, -5 + i * 0.5, u + 0.06, y + 4.4 + k * 0.5, -4.5 + i * 0.5, { ...deco('paint', (i + k) % 2 ? COL.white : COL.dark, 3), thin: true });
  for (const s of [-1, 1]) K.label(text, u + s * 0.3, y + 5.85, 0, [s, 0], 10.4, 1.5, ink, true);
}
// Kleinkram in den Ecken, an denen niemand vorbeiläuft
function corner(K, r, u, v, y) {
  const what = r.int(0, 4), inn = (a) => a - Math.sign(a) * 0.1;
  if (what === 0) { K.bollard(inn(u), inn(v), y); return; }
  if (what === 1) { K.R(inn(u), y, inn(v), 0.95, 0.95, 0.95, r.int(-20, 20), deco('wood', COL.wood, 2)); return; }
  if (what === 2) { for (const [a, b] of [[0, 0], [-0.62, 0.05], [-0.05, -0.62]]) K.O(inn(u) + a * Math.sign(u), y, inn(v) + b * Math.sign(v), 0.29, 0.29, 0.86, 9, deco('steel', K.look.hull, 2)); return; }
  if (what === 3) { K.O(inn(u), y, inn(v), 0.07, 0.06, 4.2, 6, deco('steel', COL.dark, 3)); K.O(inn(u), y + 4.2, inn(v), 0.2, 0.26, 0.34, 7, deco('lamp', 0xfff0d0, 3)); return; }
  K.cone(inn(u), inn(v), y);
}

function dress(T) {
  const { list, r, raise, keep, day } = T, boxes = [...list.flatMap((s) => [...s.boxes, s.end]), list[0].from];
  const min = [0, 1].map((i) => Math.min(...boxes.map((b) => b[i]))), max = [2, 3].map((i) => Math.max(...boxes.map((b) => b[i])));
  keep(raise((K) => {
    for (const [k, s] of list.entries()) {
      const L = K(s.F), y = s.y;
      board(L, k + 1, PARTS[s.id].name, y);
      for (const u of k ? [0.6, 2.4] : [2.6]) L.arrow(u, 0, y, 0.8);
      // Woher man kommt: in den Koordinaten dieses Abschnitts. Freie Ecken liegen links und rechts hinten
      const from = k ? s.F.to(...list[k - 1].F.at(...list[k - 1].plan.end.map((n, i) => n - (list[k - 1].plan.turn ? [0, list[k - 1].plan.turn][i] : [1, 0][i]) * 9))) : [-9, 0];
      for (const [u, v] of [[-4.4, -4.4], [-4.4, 4.4], ...(k ? [[4.4, 4.4]] : [])]) if (r() < 0.8 && Math.hypot(u - from[0], v - from[1]) > 6) corner(L, r, u, v, y);
    }
    const S = K(list[0].F), e = list.at(-1), E = K(frame(e.x1, e.z1, e.h1, e.F.s)), [title, date] = isNewYear(day) ? ['NEUJAHRSLAUF', day.slice(0, 4)] : ['TAGESTOUR', dateOf(day)];
    arch(S, 3.3, 0, `${title} ${date}`);
    for (const v of [1.45, 4.55]) S.B(3.9, 0, v - 0.06, 4.02, 3.3, v + 0.06, deco('steel', COL.steel, 3)); // Tafel mit dem Datum, rechts vom Start
    S.B(3.84, 1.75, 1.3, 3.98, 3.3, 4.7, deco('paint', COL.white)); S.B(3.82, 1.82, 1.38, 3.9, 3.23, 4.62, deco('paint', COL.signal));
    S.label(title, 3.8, 2.88, 3, [-1, 0], 2.9, 0.56, INK); S.label(date, 3.8, 2.24, 3, [-1, 0], 2.9, 0.78, INK, true);
    for (const v of [-3.4, 3.4]) for (const u of [-3.4, -1.4]) S.cone(u, v, 0);
    arch(E, 1.6, e.y1, 'ZIEL', { check: true, col: COL.red, ink: '#fbfaf4' });
    for (const v of [-4.3, 4.3]) { E.O(4.2, e.y1, v, 0.05, 0.05, 5.4, 6, deco('steel', COL.white, 3)); E.B(4.22, e.y1 + 4.1, v, 4.26, e.y1 + 5.3, v + 1.7 * Math.sign(-v), { ...deco('paint', COL.signal), thin: true }); }
  }));
  // Bojen entlang der Strecke, dann der Hafen drumherum
  const free = (q, m) => !boxes.some((b) => meets(q, b, m));
  keep(raise((K) => { const L = K(frame(0, 0, 0)); for (let i = 0, n = 0; i < 200 && n < 16; i++) { const x = r.grid(min[0] - 14, max[0] + 14, 1), z = r.grid(min[1] - 14, max[1] + 14, 1); if (free([x, z, x, z], 2) && !free([x, z, x, z], 12)) { n++; L.buoy(x, z, r.pick([COL.red, COL.yellow, COL.white])); } } }));
  scenery(T.kit, r, T.look, free, [...min, ...max], T.shore);
  return { min, max };
}

/* ----------------------------------------------------------------- Karte */
// Der Lauf des Autopiloten gibt die Zeiten vor. Wer jeden Hop 0,12 s zu spät drückt, nie die Strafe-Tasten nutzt und jeden Abschnitt aus dem Stand beginnt, braucht nur das 1,04-fache (Fahrschule: 1,07).
// Teuer sind die Stürze mit je drei, vier Sekunden: Silber verzeiht etwa vier, Bronze einen je Abschnitt
export const TIMES = { hopfen: 0.97, gold: 1.1, silber: 1.6, bronze: 2.5 };
export let GHOST = null; // der Vorläufer des zuletzt gebauten Tages
const done = new Map();

export function buildMap(day = today()) {
  if (!done.has(day)) {
    done.clear(); // nur ein Tag bleibt im Speicher
    const T = build(day), { kit, course, R, mood } = T, { min, max } = dress(T), top = Math.max(...T.list.map((s) => s.y1)), ghost = R.guide();
    for (const c of [course.start, ...course.checkpoints]) kit.spawns.push({ x: c.x, y: c.y + 0.05, z: c.z, yaw: c.yaw });
    const a = T.list[0], [mx, mz] = a.F.at(9, 0);
    const map = {
      id: 'tour', name: 'Tagestour', ...(isNewYear(day) ? { name: 'Neujahrslauf', salute: +day.slice(0, 4) } : {}), day, key: 'tour:' + day, solids: kit.solids, decor: kit.decor, labels: kit.labels, pads: kit.pads, spawns: kit.spawns, lamps: [], radars: [], killY: WATER - 0.4, mode: 'parkour', course,
      min: [min[0] - 8, -5, min[1] - 8], max: [max[0] + 8, top + 9, max[1] + 8], sun: mood.sun, ...(mood.light ? { light: mood.light } : {}), ...(mood.fog ? { fog: mood.fog } : {}), far: 'harbour', life: { birds: { n: 14 } },
      menu: { at: [mx, 4, mz], r: 30, up: 6 }, water: { y: WATER, shore: T.shore.slice().sort((p, q) => (q[2] - q[0]) * (q[3] - q[1]) - (p[2] - p[0]) * (p[3] - p[1])).slice(0, 24) },
      tour: { day, mood: mood.id, hard: T.hard, parts: T.list.map((s) => s.id), pilot: ghost.time, marks: [...ghost.marks, ghost.time], medals: Object.fromEntries(Object.entries(TIMES).map(([k, f]) => [k, Math.round(ghost.time * f * 100) / 100])) },
    };
    done.set(day, { map, ghost });
  }
  GHOST = done.get(day).ghost;
  return done.get(day).map;
}

// Im Spiel würfelt und fährt ein Arbeiter, damit das Menü nicht stockt. Danach liegt der Tag bereit. Kommt nichts, rechnet buildMap() eben selbst
let work = null;
export function load(day = today()) {
  if (work?.day !== day) work = { day, ready: done.has(day) ? Promise.resolve() : new Promise((go) => {
    const w = hire(new URL('./tour.js', import.meta.url), (d) => { if (d.ready) { w.send({ day }); return; } done.clear(); done.set(day, d); end(); }, go), late = setTimeout(() => end(), 9000), end = () => { clearTimeout(late); w.end(); go(); };
  }) };
  return work.ready.then(() => ({ buildMap }));
}
if (inWorker) {
  onmessage = ({ data }) => { const map = buildMap(data.day); postMessage({ map, ghost: GHOST }); };
  postMessage({ ready: true });
}
