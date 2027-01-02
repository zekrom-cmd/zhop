// Stempelkarte: Kunststücke, die man einmal geschafft haben muss. Hört nur auf den Bus, rechnet nichts am Spiel und zeichnet nichts.
// Jeder Auftrag: need = so oft oder so viel, und eine Prüfung je Ereignis, die den neuen Stand zurückgibt (oder nichts).
import { LEVELS } from './flow.js';
import { speedOf } from './move.js';

const kmh = (f) => (f.s.hook ? 0 : speedOf(f.s) * 3.6);
const killWith = (tag) => ({ kill: (d, C) => d.tags?.includes(tag) && C.has + 1 });

export const DEEDS = [
  // Movement
  { id: 'hops5', group: 'Movement', name: 'Rhythmusgefühl', text: '5 perfekte Hops am Stück', need: 5, move: (d) => d.what === 'perfect' && d.v },
  { id: 'hops15', group: 'Movement', name: 'Metronom', text: '15 perfekte Hops am Stück', need: 15, move: (d) => d.what === 'perfect' && d.v },
  { id: 'kmh60', group: 'Movement', name: 'Blitzer', text: '60 km/h schnell sein, ohne am Haken zu hängen', need: 60, unit: 'km/h', tick: kmh },
  { id: 'kmh100', group: 'Movement', name: 'Führerschein weg', text: '100 km/h schnell sein, ohne am Haken zu hängen', need: 100, unit: 'km/h', tick: kmh },
  { id: 'walls4', group: 'Movement', name: 'Pingpong', text: '4 Walljumps, ohne den Boden zu berühren', need: 4, tick: (f) => f.run.walls },
  { id: 'skim3', group: 'Movement', name: 'Flitschstein', text: '3-mal übers Wasser springen, ohne unterzugehen', need: 3, tick: (f) => f.run.skims },
  { id: 'surf3', group: 'Movement', name: 'Wellenreiter', text: '3 Sekunden am Stück surfen', need: 3, unit: 's', tick: (f) => f.s.surf },
  { id: 'air3', group: 'Movement', name: 'Vielflieger', text: '3 Sekunden in der Luft bleiben', need: 3, unit: 's', tick: (f, C) => (f.s.ground || f.s.hook ? 0 : f.s.time - Math.max(f.s.leftT, C.off)) },
  { id: 'rausch', group: 'Movement', name: 'Volle Pulle', text: `Schwung bis zum ${LEVELS.at(-1).name}`, need: 1, flow: (d) => d.up && d.level === LEVELS.length - 1 && 1 },
  // Kills
  { id: 'first', group: 'Kills', name: 'Erste Lieferung', text: 'Ein Kill', need: 1, kill: () => 1 },
  { id: 'double', group: 'Kills', name: 'Doppelpack', text: '2 Kills in 4 Sekunden', need: 2, kill: (d, C) => C.quick },
  { id: 'triple', group: 'Kills', name: 'Sammelbestellung', text: '3 Kills in 6 Sekunden', need: 3, kill: (d, C) => C.quick3 },
  { id: 'streak5', group: 'Kills', name: 'Schichtführer', text: '5 Kills ohne zu sterben', need: 5, kill: (d) => d.streak },
  { id: 'heads10', group: 'Kills', name: 'Helmpflicht', text: '10 Kopftreffer-Kills', need: 10, ...killWith('head') },
  { id: 'fast', group: 'Kills', name: 'Im Vorbeiflug', text: 'Ein Kill mit über 68 km/h', need: 1, ...killWith('faster') },
  { id: 'slide', group: 'Kills', name: 'Rutschpartie', text: '3 Kills im Slide', need: 3, ...killWith('slide') },
  { id: 'wall', group: 'Kills', name: 'An die Wand gespielt', text: '5 Kills aus Wallrun oder Walljump', need: 5, ...killWith('wall') },
  { id: 'hook', group: 'Kills', name: 'Am Haken', text: '3 Kills am Greifhaken', need: 3, ...killWith('hook') },
  { id: 'surf', group: 'Kills', name: 'Surfkurs', text: '3 Kills beim Surfen', need: 3, ...killWith('surf') },
  { id: 'water', group: 'Kills', name: 'Seenotrettung', text: 'Ein Kill beim Springen übers Wasser', need: 1, ...killWith('water') },
  { id: 'noscope', group: 'Kills', name: 'Aus dem Bauch', text: '3 Kills mit dem Lotsen ohne Zielfernrohr, „Nur Sniper“ zählt nicht', need: 3, ...killWith('noscope') },
  { id: 'direct', group: 'Kills', name: 'Einschreiben', text: '3 Volltreffer mit der Silvesterrakete', need: 3, ...killWith('direct') },
  { id: 'back', group: 'Kills', name: 'Klempner von hinten', text: 'Ein Kill mit der Rohrzange von hinten', need: 1, ...killWith('back') },
  { id: 'triplemult', group: 'Kills', name: 'Dreifach hält besser', text: 'Ein Kill mit dreifachen Punkten', need: 1, kill: (d) => d.mult >= 3 && 1 },
  // Spielarten, siehe js/modes.js
  { id: 'parcel1', group: 'Spielarten', name: 'Zugestellt', text: 'Ein Eilpaket abliefern', need: 1, parcel: () => 1 },
  { id: 'parcel10', group: 'Spielarten', name: 'Paketbote des Monats', text: '10 Eilpakete abliefern', need: 10, parcel: (d, C) => C.has + 1 },
  { id: 'parcellast', group: 'Spielarten', name: 'Auf den letzten Drücker', text: 'Ein Eilpaket abliefern, keine 2 Sekunden, bevor es platzt', need: 1, parcel: (d) => d.left < 2 && 1 },
  { id: 'robber', group: 'Spielarten', name: 'Postraub', text: '3 Gegner erwischen, die ein Eilpaket tragen', need: 3, ...killWith('parcel') },
  { id: 'ladder', group: 'Spielarten', name: 'Karriereleiter', text: 'Eine Waffenleiter gewinnen', need: 1, end: (R) => R.rules === 'leiter' && R.place === 1 && R.count >= 4 && 1 },
  { id: 'lotse', group: 'Spielarten', name: 'Lotsenpatent', text: '10 Kills in einer Runde „Nur Sniper“', need: 10, kill: (d, C) => C.rules === 'lotse' && C.kills },
  // Parcours
  { id: 'course', group: 'Parcours', name: 'Angekommen', text: 'Einen Parcours bis ins Ziel schaffen', need: 1, course: () => 1 },
  { id: 'clean', group: 'Parcours', name: 'Ohne Netz', text: 'Einen Parcours ohne Sturz schaffen', need: 1, course: (d, C) => C.falls === 0 && 1 },
  { id: 'ghost', group: 'Parcours', name: 'Geisterstunde', text: 'Schneller sein als der Geist deiner Bestzeit', need: 1, course: (d) => d.record && d.delta !== null && 1 },
  // Unterwegs
  { id: 'rocket', group: 'Unterwegs', name: 'Selbstversand', text: 'Mit der eigenen Silvesterrakete 9 Meter hochfliegen', need: 9, unit: 'm', tick: (f, C) => C.rise },
  { id: 'gull', group: 'Unterwegs', name: 'Bringt Glück', text: 'Eine Möwe ärgern und dafür etwas auf den Kopf bekommen', need: 1, bird: () => 1 },
  { id: 'bath', group: 'Unterwegs', name: 'Mann über Bord', text: '5-mal ins Wasser fallen', need: 5, lost: (d, C) => C.has + 1 },
  // Runden
  { id: 'win', group: 'Runden', name: 'Geliefert', text: 'Eine Runde gegen mindestens 5 Gegner gewinnen', need: 1, end: (R) => R.place === 1 && R.count >= 6 && 1 },
  { id: 'winhard', group: 'Runden', name: 'Chef vom Kai', text: 'Eine Runde gegen Bots auf „Gottlos“ gewinnen', need: 1, end: (R) => R.place === 1 && R.count >= 6 && R.level === 'gottlos' && 1 },
  { id: 'score3000', group: 'Runden', name: 'Akkordarbeit', text: '3000 Punkte in einer Runde', need: 3000, unit: 'Punkte', end: (R) => (R.rules === 'leiter' ? 0 : R.score), kill: (d, C) => (C.rules === 'leiter' ? 0 : C.score) }, // in der Waffenleiter bekommt jeder so viele Punkte
];

const KEY = 'hops-stempel';

// info() liefert den Stand der Runde: { me, fighters, level, rules, time }. skip = Gruppen, für die es gerade keine Karte gibt
export function createDeeds({ bus, store, info, skip = [] }) {
  const list = DEEDS.filter((d) => !skip.includes(d.group)), have = {}, D = { list, fresh: [] };
  try { for (const [id, v] of Object.entries(JSON.parse(store?.getItem(KEY) ?? '{}'))) if (DEEDS.some((d) => d.id === id) && v > 0) have[id] = Number(v); } catch { /* von vorn */ }
  const C = { has: 0, quick: 0, quick3: 0, score: 0, kills: 0, rules: 'ffa', falls: 0, rise: 0, off: -9 }; // off = wann der Haken zuletzt los war
  let kills = [], dirty = false, clock = 0, floor = 0, blast = null, pad = false; // floor = Höhe beim letzten Bodenkontakt, blast = Zeit der letzten eigenen Rakete unter mir
  const save = () => { dirty = false; try { store?.setItem(KEY, JSON.stringify(have)); } catch { /* gilt dann nur für heute */ } };
  const isDone = (d) => (have[d.id] ?? 0) >= d.need;
  // Zähler laufen über Runden weiter, Bestwerte zählen den höchsten Stand
  function offer(d, v) {
    if (!v || isDone(d)) return;
    const was = have[d.id] ?? 0, now = Math.min(d.need, v);
    if (now <= was) return;
    have[d.id] = now; dirty = true;
    if (now < d.need) return;
    D.fresh.push(d.id); save();
    bus.emit('deed', { id: d.id, name: d.name, text: d.text, n: D.count, of: list.length });
  }
  const each = (kind, fn) => { if (info().me?.twist?.stamps === false || info().me?.god) return; for (const d of list) if (d[kind] && !isDone(d)) { C.has = have[d.id] ?? 0; offer(d, fn(d)); } };
  Object.defineProperty(D, 'count', { get: () => list.filter(isDone).length });
  D.done = (id) => isDone(DEEDS.find((d) => d.id === id) ?? { need: 1 });
  D.value = (id) => have[id] ?? 0;
  D.reset = () => { for (const k of Object.keys(have)) delete have[k]; D.fresh.length = 0; save(); };
  const off = [
    bus.on('move', (d) => {
      if (d.id !== 'me' || d.replay) return;
      // Beim Hüpfen sieht kein Bild den Bodenkontakt, deshalb zählt hier das Ereignis. Das Sprungfeld fliegt nicht mit der Rakete.
      if (['land', 'jump', 'perfect', 'pad'].includes(d.what)) { floor = d.y; pad = d.what === 'pad'; if (info().time - blast > 0.2) blast = null; }
      if (d.what === 'unhook') C.off = info().me?.s.time ?? -9;
      each('move', (x) => x.move(d, C));
    }),
    bus.on('flow', (d) => { if (d.id === 'me') each('flow', (x) => x.flow(d, C)); }),
    bus.on('kill', (d) => {
      if (d.replay) return;
      if (d.to === 'me' && d.slot === -1) each('lost', (x) => x.lost(d, C));
      if (d.from !== 'me' || d.to === 'me') return;
      const I = info(), t = I.time;
      kills = kills.filter((k) => t >= k && t - k < 6); kills.push(t);
      C.quick = kills.filter((k) => t - k < 4).length; C.quick3 = kills.length; C.score = I.me?.score ?? 0; C.kills = I.me?.kills ?? 0; C.rules = I.rules ?? 'ffa';
      each('kill', (x) => x.kill(d, C));
    }),
    bus.on('parcel', (d) => { if (d.what === 'deliver' && d.id === 'me') each('parcel', (x) => x.parcel(d, C)); }),
    bus.on('course', (d) => {
      if (d.what === 'slow') C.falls--; else if (d.what === 'fall') C.falls++; else if (d.what === 'start' || d.what === 'restart') C.falls = 0;
      else if (d.what === 'finish') each('course', (x) => x.course(d, C));
    }),
    bus.on('bird', (d) => { if (d.what === 'splat') each('bird', (x) => x.bird(d, C)); }),
    bus.on('boom', (d) => {
      const I = info(), s = I.me?.s;
      if (d.id === 'me' && !d.replay && s && Math.hypot(d.x - s.x, d.y - s.y, d.z - s.z) < 5) blast = I.time;
    }),
    bus.on('match', (d) => {
      if (d.phase !== 'end') { kills = []; C.off = -9; return; }
      const I = info(), me = I.me;
      if (!me) return;
      const R = { place: 1 + I.fighters.filter((f) => f !== me && (f.score - me.score || f.kills - me.kills || me.deaths - f.deaths) > 0).length, count: I.fighters.length, score: me.score, level: I.level, rules: I.rules ?? 'ffa' };
      each('end', (x) => x.end(R, C));
      if (dirty) save();
    }),
  ];
  // Pro Bild, reicht für Tempo, Flugzeit und Surfen
  D.update = (dt, f) => {
    if (f?.alive) {
      const s = f.s, t = info().time;
      if (s.ground || s.hook) { floor = s.y; if (s.hook || t - blast > 0.2) blast = null; }
      C.rise = blast === null || pad || s.ground ? 0 : s.y - floor;
      each('tick', (x) => x.tick(f, C));
    } else blast = null;
    if ((clock += dt) > 5) { clock = 0; if (dirty) save(); }
  };
  D.dispose = () => { off.forEach((fn) => fn?.()); if (dirty) save(); };
  return D;
}
