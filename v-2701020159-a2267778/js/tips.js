// Tipps fürs Movement: zeigt unten immer nur die nächste Technik, bis sie dir wirklich etwas gebracht hat. Danach kommt sie nie wieder.
// Gezählt wird immer und alles, auch ohne Tipp und in der Fahrschule: Was du schon kannst, muss dir keiner mehr erklären.
import { KEYS } from './input.js';
import { speedOf } from './move.js';
import { PAD, padCap } from './pad.js';

const NAMES = { Space: 'Leertaste', ShiftLeft: 'Shift', ShiftRight: 'Shift', Mouse0: 'Linke Maustaste', Mouse1: 'Mausrad', Mouse2: 'Rechte Maustaste', Mouse3: 'Daumentaste', Mouse4: 'Daumentaste', AltLeft: 'Alt', Tab: 'Tab', WheelUp: 'Mausrad', WheelDown: 'Mausrad' };
export const keyName = (settings, act) => (PAD.on && padCap(act)) || nameOf([settings.keys?.[act] ?? KEYS[act]].flat().find(Boolean) ?? '?');
let other = (c) => c.replace(/^(Key|Digit|Numpad|Arrow)/, '');
const nameOf = (c) => NAMES[c] ?? other(c);
// Mit dem Controller gibt es keine Maus
export const forPad = (text) => (PAD.on ? text.replace('Mit der Maus', 'Mit dem rechten Stick').replaceAll('mit der Maus', 'mit dem rechten Stick').replaceAll('die Maus', 'den rechten Stick').replaceAll(' Maus nach', ' rechter Stick nach') : text);
export const useLabels = (fn) => { other = fn; }; // das Menü kennt die echte Tastatur: Auf einer deutschen sitzt Y auf KeyZ

// need: so oft muss es klappen, solange der Tipp steht. Ohne Tipp einmal öfter, einmal kann Zufall sein.
// Jeder Text klappt auch wörtlich genommen, das prüft test/tips.test.mjs mit einem Spieler, der genau das tut.
// Der Haken kommt gleich als Zweites: Er kostet nur eine Taste und macht sofort Spaß. Weiter hinten sieht ihn ein Neuling erst nach über einer Minute.
const TIPS = [
  { id: 'hop', name: 'Hüpfen', need: 4, sec: 10, text: '{jump} halten, dann hüpfst du weiter, ohne zu bremsen' },
  { id: 'hook', name: 'Greifhaken', need: 1, text: '{hook} halten: Der Greifhaken zieht dich dahin, wo du hinguckst' },
  { id: 'slide', name: 'Slide', need: 2, text: '{jump} und {slide} zusammen halten: Beim Landen kriegst du Schub' },
  { id: 'strafe', name: 'Strafen', need: 2, sec: 22, text: '{forward} loslassen, im Sprung {right} halten und die Maus den ganzen Sprung lang ruhig nach rechts ziehen. Nächster Sprung: {left} und links.' },
  { id: 'walljump', name: 'Walljump', need: 1, text: 'Gegen eine Wand springen und dort noch mal {jump} drücken: Walljump' },
  { id: 'wallrun', name: 'Wallrun', need: 1, text: 'Schräg an eine Wand springen und {forward} halten: Wallrun' },
  { id: 'perfect', name: 'Perfekter Hop', need: 3, text: '{jump} genau bei der Landung antippen statt halten: perfekter Hop, noch mehr Tempo' },
];
// Passen nur in einen bestimmten Moment und kommen genau einmal
const MOMENTS = {
  surf: 'Du surfst! {left} oder {right} zur Schräge halten, an ihr entlang gucken. Zu hoch? Leicht weg gucken, das macht schneller.',
  flow: 'Läuft! Je mehr Tricks du aneinanderreihst, desto mehr zählt jeder Kill, bis zu dreifach.',
  skim: 'Mit Anlauf aufs Wasser springen und {jump} halten, dann flitschst du drüber.',
  sprint: '{slide} ist der Slide, kein Sprint. Lass los, du rennst schon.',
  sticker: 'Aufkleber brauchen eine Wand: Geh dicht ran und drück {sticker}.',
  reload: '{reload} lädt nach, auch wenn noch etwas im Magazin ist. Am besten, wenn gerade keiner da ist.',
};
// Tagestour: Ohne die passende Technik geht es an diesen Abschnitten nicht weiter. Der Satz steht deshalb sofort da und bleibt, bis du drüben bist, danach kommt er nie wieder.
// Sonst fällt ein Neuling am Greifhaken zehnmal ins Wasser, bevor er von {hook} erfährt. Wer nur geradeaus läuft und hüpft, kommt an keinem davon durch.
const PART = {
  haken: 'Erst auf die rote Boje gucken, dann abspringen und sofort {hook} halten. Loslassen, sobald du drunter durch bist',
  wandlauf: 'Schräg an die Wand springen, {forward} halten und an ihr entlang gucken. Am Ende mit {jump} abspringen',
  schacht: 'Mit {left} an die linke Wand springen, dort {jump} und mit {right} rüber, drüben wieder {jump}. Hin und her, bis du oben bist',
  slide: 'Vor den Containern {slide} halten, unten durchrutschen und an der Kante abspringen',
  surf: 'Neben dem First auf die Dachschräge springen, {forward} loslassen und {left} oder {right} zum First hin halten',
  flitschen: 'Anlauf nehmen, erst an der Kante abspringen und {jump} halten: So flitschst du übers Wasser',
};
const SHOW = 15, READ = 6, LOUD = 2.5, FIGHT = 2, CALM = 1.5; // Sekunden: so lange steht ein Tipp, ist er sicher gelesen, steht eine große Meldung, zählt ein Treffer als Kampf, muss danach Ruhe sein

export function createTips({ bus, settings }) {
  const el = document.body.appendChild(document.createElement('div'));
  el.id = 'tips';
  let done = new Set();
  try { done = new Set(JSON.parse(localStorage.getItem('hops-tips') ?? '[]')); } catch { /* ohne Speicher geht es auch */ }
  if (!done.has('v2')) { done.delete('strafe'); done.delete('slide'); done.add('v2'); } // galten früher schon als gekonnt, ohne dass man es konnte
  const keep = () => { try { localStorage.setItem('hops-tips', JSON.stringify([...done])); } catch { /* egal */ } };
  const know = (id) => { if (!id || done.has(id)) return; done.add(id); keep(); }, forget = (id) => { if (done.delete(id)) keep(); };
  const T = {}, n = {}, seen = new Set(); // n = wie oft es geklappt hat, seen = in dieser Runde schon gezeigt
  let tip = null, ok = false, t = 2.5, note = null, ask = null, on = null;
  let now = 0, loud = 0, fight = 0, over = false, me = null, landT = -9, slideT = -9, sync = 0, pulled = false, from = null, crawl = 0;

  /* ---------------------------------------- Mitzählen: Was hat etwas gebracht? */
  function count(id, good = true) {
    n[id] = good ? (n[id] ?? 0) + 1 : 0;
    const k = TIPS.find((x) => x.id === id), shown = k === tip;
    if (done.has(id) || n[id] < k.need + (shown ? 0 : 1)) return;
    know(id);
    if (shown) { ok = true; t = 1.8; bus.emit('ui', { what: 'count' }); } // kurzer Glockenton, denn beim Üben guckt man aufs Fadenkreuz
  }
  bus.on('hop', (d) => { if (d.id === 'me') sync = d.sync; });
  bus.on('move', (d) => {
    if (d.id !== 'me') return;
    const w = d.what, hop = w === 'jump' || w === 'perfect';
    // hop kommt direkt vor dem Absprung und beschreibt den Flug davor. Haken, Schräge und Wand machen auch ohne Strafen schneller.
    if (hop || w === 'skim') { count('strafe', sync > 0.7 && !pulled); sync = 0; pulled = false; }
    if (hop) { count('hop', now - landT < 0.2 && d.speed > 8); if (now - slideT < 0.35) count('slide'); slideT = -9; }
    if (w === 'land') landT = now;
    if (w === 'slide' && d.v >= 1) slideT = now; // zählt erst, wenn der Schub in einen Sprung geht
    if (w === 'perfect') count('perfect');
    if (w === 'walljump' && d.speed > 9) count('walljump');
    if (w === 'hook' || w === 'surf' || w === 'wallrun') pulled = true;
    if (w === 'hook' || w === 'wallrun') from = { id: w, x: d.x, y: d.y, z: d.z }; // ob es dich weit genug trägt, zeigt sich in update()
    else if (w === 'unhook' || w === 'wallrunEnd' || w === 'walljump' || (w === 'land' && from?.id === 'wallrun')) from = null;
    if (w === 'surf') want('surf', 8, 0.5); // später passt der Satz nicht mehr
    if (w === 'skim' && (n.skim = (n.skim ?? 0) + 1) > 1) know('skim');
  });
  // Woanders gelernt, zum Beispiel in der Fahrschule: nicht noch mal erklären
  T.learn = (id) => { know(id); if (tip?.id === id && !ok) { tip = null; t = 1; } };

  /* ------------------------------------------------------- Der richtige Moment */
  // Wartet bis zu left Sekunden auf eine ruhige Sekunde. Passt es bis dahin nicht, kommt der Satz beim nächsten Mal.
  function want(id, sec, left = 8) { if (!done.has(id) && !T.quiet && settings.tips !== false) ask = { id, sec, left }; }
  T.want = want; // js/main.js: T gedrückt, aber keine Wand in der Nähe
  bus.on('kill', (d) => { if (d.from === 'me' && d.to !== 'me') loud = LOUD; });
  bus.on('call', (d) => { if (d.to === 'me') loud = Math.max(LOUD, d.sec ?? 0); });
  bus.on('course', (d) => { if (d.what === 'checkpoint' || d.what === 'finish') { loud = LOUD; if (tip?.part) know(tip.id); } }); // Zwischenzeit und Ergebnis stehen, wo ein langer Tipp hinreicht
  bus.on('hit', (d) => { if (d.from === 'me' && d.to !== 'me') fight = FIGHT; });
  bus.on('hurt', (d) => { if (d.to === 'me' && d.from && d.from !== 'me') fight = FIGHT; });
  bus.on('flow', (d) => { if (d.id === 'me' && d.up) want('flow', 7); });
  bus.on('splash', (d) => { if (d.id === 'me' && !me?.course && globalThis.HOPS?.map?.water) want('skim', 7); });
  bus.on('reload', (d) => {
    if (d.id !== 'me' || d.part === 'shell' || d.part === 'close') return;
    if (me?.w?.ammo[d.slot] > 0) know('reload'); else if ((n.empty = (n.empty ?? 0) + 1) > 1) want('reload', 7); // zweimal leergeschossen, nie selbst nachgeladen
  });
  bus.on('spawn', (d) => { if (d.id === 'me') { from = null; sync = 0; } });
  bus.on('match', (d) => {
    if (d.replay) return;
    over = d.phase !== 'play';
    if (!over) { seen.clear(); tip = note = ask = null; ok = false; t = 2.5; loud = fight = 0; }
  });

  /* --------------------------------------------------------------- Anzeigen */
  // {jump} wird zu der Taste, die gerade eingestellt ist
  const fill = (text) => el.replaceChildren(...forPad(text).split(/(\{\w+\})/).filter(Boolean).map((x) => Object.assign(document.createElement(x[0] === '{' ? 'kbd' : 'span'), { textContent: x[0] === '{' ? keyName(settings, x.slice(1, -1)) : x })));
  function paint(text, cls = 'an') {
    if (text && text !== on) fill(text);
    on = text;
    if (el.className !== (text ? cls : '')) el.className = text ? cls : '';
  }
  bus.on('device', () => { on = null; }); // andere Knopfnamen: Der Satz wird neu geschrieben
  // Kurze Nachricht außer der Reihe, zum Beispiel nach einer Windows-Abfrage
  T.say = (text, sec = 9) => { note = { text, sec }; };
  T.update = (dt, f, playing) => {
    me = f;
    const dead = !!f && !f.alive && !over, off = T.quiet || settings.tips === false; // im Tod ist Ruhe zum Lesen, also bleibt der Tipp stehen
    if (!playing && !dead) return paint(null);
    now += dt; loud -= dt; fight = dead ? -9 : fight - dt;
    if (from && f && Math.hypot(f.s.x - from.x, f.s.y - from.y, f.s.z - from.z) > 5) { count(from.id); from = null; }
    crawl = playing && f?.inp?.slide && f.inp.f > 0 && f.s.ground && speedOf(f.s) < 7 ? crawl + dt : 0;
    if (crawl > 0.6) want('sprint', 6);
    if (ask && (off || (ask.left -= dt) < 0)) ask = null;
    if (ask && !note && !ok && loud <= 0 && fight <= 0) { know(ask.id); note = { id: ask.id, text: MOMENTS[ask.id], sec: ask.sec }; ask = null; }
    if (loud > 0) return paint(null); // eine große Meldung reicht
    if (dead && note?.id === 'surf') { if (note.sec > 3) forget('surf'); note = null; } // „Du surfst!“ neben „Baden gegangen“ glaubt keiner. Kaum gelesen? Dann kommt der Satz beim nächsten Mal wieder
    if (note) { if ((note.sec -= dt) > 0) return paint(note.text, dead ? 'an tot' : 'an'); note = null; loud = 1.2; return paint(null); }
    if (off) return paint(null);
    const busy = !dead && fight > -CALM; // mitten im Kampf liest das keiner
    const M = globalThis.HOPS?.map, c = f?.course, at = M?.tour && c && (c.home || c.t0 !== null) ? M.course.lessons[c.n]?.id : null, part = PART[at] && !done.has('tour-' + at) ? at : null; // im Startfeld gilt schon der erste Abschnitt, im Ziel keiner mehr
    if (part && tip?.part !== part) { tip = { id: 'tour-' + part, part, text: PART[part] }; t = Infinity; ok = false; } else if (!part && tip?.part) { tip = null; t = 3; }
    if (tip) { // Die Restzeit überlebt Kampf und Tod. War er schon lange genug zu lesen, kommt nach dem Kampf aber der nächste
      if (ok || (!dead && !busy)) t -= dt;
      if (t <= 0 || (busy && !ok && (tip.sec ?? SHOW) - t > READ)) { t = ok ? 3 : 5; tip = null; ok = false; }
    } else if ((t -= dt) <= 0 && !busy && (tip = TIPS.find((k) => !done.has(k.id) && !seen.has(k.id) && !(k.id === 'hook' && (f?.course?.locked || globalThis.HOPS?.map?.id === 'neonwelle'))) ?? null)) { seen.add(tip.id); t = tip.sec ?? SHOW; }
    paint(tip && (ok ? `${tip.name} sitzt` : !busy && tip.text), ok ? 'an ok' : dead ? 'an tot' : 'an');
  };
  T.reset = () => { done = new Set(['v2']); seen.clear(); for (const k in n) n[k] = 0; tip = note = ask = null; ok = false; t = 1; try { localStorage.removeItem('hops-tips'); } catch { /* egal */ } };
  return T;
}
