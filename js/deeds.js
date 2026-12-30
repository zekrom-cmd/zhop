// Stempelkarte: Kunststücke, die man einmal geschafft haben muss. Hört nur auf den Bus, rechnet nichts am Spiel und zeichnet nichts.
// Jeder Auftrag: need = so oft oder so viel, und eine Prüfung je Ereignis, die den neuen Stand zurückgibt (oder nichts).
import { LEVELS } from './flow.js';
import { speedOf } from './move.js';

const kmh = (f) => (f.s.hook ? 0 : speedOf(f.s) * 3.6);
const killWith = (tag) => ({ kill: (d, C) => d.tags.includes(tag) && C.has + 1 });

export const DEEDS = [
  // Movement
  { id: 'hops5', group: 'Movement', name: 'Rhythmusgefühl', text: '5 perfekte Hops am Stück', need: 5, move: (d) => d.what === 'perfect' && d.v },
  { id: 'hops15', group: 'Movement', name: 'Metronom', text: '15 perfekte Hops am Stück', need: 15, move: (d) => d.what === 'perfect' && d.v },
  { id: 'kmh60', group: 'Movement', name: 'Blitzer', text: '60 km/h schnell sein, ohne am Haken zu hängen', need: 60, unit: 'km/h', tick: kmh },
  { id: 'kmh100', group: 'Movement', name: 'Führerschein weg', text: '100 km/h schnell sein, ohne am Haken zu hängen', need: 100, unit: 'km/h', tick: kmh },
  { id: 'walls4', group: 'Movement', name: 'Pingpong', text: '4 Walljumps, ohne den Boden zu berühren', need: 4, tick: (f) => f.run.walls },
  { id: 'skim3', group: 'Movement', name: 'Flitschstein', text: '3-mal übers Wasser springen, ohne unterzugehen', need: 3, tick: (f) => f.run.skims },
  { id: 'surf3', group: 'Movement', name: 'Wellenreiter', text: '3 Sekunden am Stück surfen', need: 3, unit: 's', tick: (f) => f.s.surf },
  { id: 'air3', group: 'Movement', name: 'Vielflieger', text: '3 Sekunden in der Luft bleiben', need: 3, unit: 's', tick: (f) => (f.s.ground || f.s.hook ? 0 : f.s.time - f.s.leftT) },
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
  { id: 'noscope', group: 'Kills', name: 'Aus dem Bauch', text: '3 Kills mit dem Lotsen ohne Zielfernrohr', need: 3, ...killWith('noscope') },
  { id: 'direct', group: 'Kills', name: 'Einschreiben', text: '3 Volltreffer mit der Silvesterrakete', need: 3, ...killWith('direct') },
  { id: 'back', group: 'Kills', name: 'Klempner von hinten', text: 'Ein Kill mit der Zange von hinten', need: 1, ...killWith('back') },
  { id: 'triplemult', group: 'Kills', name: 'Dreifach hält besser', text: 'Ein Kill mit dreifachen Punkten', need: 1, kill: (d) => d.mult >= 3 && 1 },
  // Runden
  { id: 'win', group: 'Runden', name: 'Geliefert', text: 'Eine Runde gegen mindestens 5 Gegner gewinnen', need: 1, end: (R) => R.place === 1 && R.count >= 6 && 1 },
  { id: 'winhard', group: 'Runden', name: 'Chef vom Kai', text: 'Eine Runde gegen Bots auf „Gottlos“ gewinnen', need: 1, end: (R) => R.place === 1 && R.count >= 6 && R.level === 'gottlos' && 1 },
  { id: 'score3000', group: 'Runden', name: 'Akkordarbeit', text: '3000 Punkte in einer Runde', need: 3000, unit: 'Punkte', end: (R) => R.score, kill: (d, C) => C.score },
];

const KEY = 'hops-stempel';

// info() liefert den Stand der Runde: { me, fighters, level }
export function createDeeds({ bus, store, info }) {
  const have = {}, D = { list: DEEDS, fresh: [] };
  try { for (const [id, v] of Object.entries(JSON.parse(store?.getItem(KEY) ?? '{}'))) if (DEEDS.some((d) => d.id === id) && v > 0) have[id] = Number(v); } catch { /* von vorn */ }
  const C = { has: 0, quick: 0, quick3: 0, score: 0 };
  let kills = [], dirty = false, clock = 0;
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
    bus.emit('deed', { id: d.id, name: d.name, text: d.text, n: D.count, of: DEEDS.length });
  }
  const each = (kind, fn) => { for (const d of DEEDS) if (d[kind] && !isDone(d)) { C.has = have[d.id] ?? 0; offer(d, fn(d)); } };
  Object.defineProperty(D, 'count', { get: () => DEEDS.filter(isDone).length });
  D.done = (id) => isDone(DEEDS.find((d) => d.id === id) ?? { need: 1 });
  D.value = (id) => have[id] ?? 0;
  D.reset = () => { for (const k of Object.keys(have)) delete have[k]; D.fresh.length = 0; save(); };
  const off = [
    bus.on('move', (d) => { if (d.id === 'me' && !d.replay) each('move', (x) => x.move(d, C)); }),
    bus.on('flow', (d) => { if (d.id === 'me') each('flow', (x) => x.flow(d, C)); }),
    bus.on('kill', (d) => {
      if (d.from !== 'me' || d.to === 'me' || d.replay) return;
      const t = info().time;
      kills = kills.filter((k) => t >= k && t - k < 6); kills.push(t);
      C.quick = kills.filter((k) => t - k < 4).length; C.quick3 = kills.length; C.score = info().me?.score ?? 0;
      each('kill', (x) => x.kill(d, C));
    }),
    bus.on('match', (d) => {
      if (d.phase !== 'end') { kills = []; return; }
      const I = info(), me = I.me;
      if (!me) return;
      const R = { place: 1 + I.fighters.filter((f) => f !== me && f.score > me.score).length, count: I.fighters.length, score: me.score, level: I.level };
      each('end', (x) => x.end(R, C));
      if (dirty) save();
    }),
  ];
  // Pro Bild, reicht für Tempo, Flugzeit und Surfen
  D.update = (dt, f) => {
    if (f?.alive) each('tick', (x) => x.tick(f, C));
    if ((clock += dt) > 5) { clock = 0; if (dirty) save(); }
  };
  D.dispose = () => { off.forEach((fn) => fn?.()); if (dirty) save(); };
  return D;
}
