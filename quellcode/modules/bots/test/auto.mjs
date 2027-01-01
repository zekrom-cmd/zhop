// Stufe „auto“: Ein Mensch fester Stärke (gesteuert von einem zweiten Bot-Manager) gegen Bots, die sich anpassen.
// Gemessen wird, wo sich das Level einpendelt, wie schnell, und welche K/D der Mensch dabei hat. Ziel: ungefähr 1,2.
// node modules/bots/test/auto.mjs [minuten=10] [matches=3] [bots=7] [menschen, z. B. 0.1,0.4,0.7,0.96] [stufe=auto]
import { M } from '../../../js/move.js';
import { createGame } from '../../../js/game.js';
import { createBus } from '../../../js/bus.js';
import * as weapons from '../../weapons/logic.js';
import { createBots } from '../index.js';
import { createRng } from '../core.js';
import { loadMap, navOf, worldOf } from './arena.mjs';

export function autoMatch({ map, nav, seed, human, bots: n = 7, minutes = 10, humans = 1, difficulty = 'auto', level, each }) {
  const world = worldOf(map), bus = createBus(), game = createGame({ map, world, bus, weapons, rng: createRng(seed * 77 + 1).next });
  game.match.timed = false;
  const bots = createBots({ map, world, nav, rng: seed, weapons: weapons.WEAPONS, difficulty, level }).listen(bus);
  const hands = createBots({ map, world, nav, rng: seed + 500, weapons: weapons.WEAPONS }).listen(bus);
  bots.fill(n).added.forEach((p) => game.spawn(game.add({ id: p.id, name: p.name, kind: 'bot' })));
  const people = [];
  for (let i = 0; i < humans; i++) {
    const f = game.add({ id: `me${i}`, name: `Mensch ${i}`, kind: 'me' });
    hands.add({ id: f.id, name: f.name, difficulty: human }); people.push(f); game.spawn(f);
  }
  // Der zweite Manager sieht alle anderen als Net-Gegner, damit er sie nicht für seine Bots hält
  const masks = new Map(), mask = (f) => { if (!masks.has(f)) masks.set(f, Object.create(f, { kind: { value: 'net' } })); return masks.get(f); };
  const log = [];
  for (let i = 0; i < minutes * 60 / M.tick; i++) {
    const t = game.time + M.tick, inputs = bots.update(M.tick, game.fighters, t);
    const mine = hands.update(M.tick, game.fighters.map((f) => (people.includes(f) ? f : mask(f))), t);
    for (const f of people) { if (f.alive) inputs.set(f.id, mine.get(f.id)); else if (game.time - f.deadT > 2.4) game.spawn(f); }
    game.tick(M.tick, inputs); game.smooth(1);
    if (i % (30 / M.tick) === 0) log.push({ t: game.time, level: bots.level, k: people.reduce((a, f) => a + f.kills, 0), d: people.reduce((a, f) => a + f.deaths, 0) });
    each?.({ game, bots, i });
  }
  log.push({ t: game.time, level: bots.level, k: people.reduce((a, f) => a + f.kills, 0), d: people.reduce((a, f) => a + f.deaths, 0) });
  return { log, bots, game, people };
}

if (process.argv[1]?.endsWith('auto.mjs')) {
  const [minutes, runs, n] = [2, 3, 4].map((i) => Number(process.argv[i] ?? [0, 0, 10, 3, 7][i])), levels = (process.argv[5] ?? '0.1,0.4,0.7,0.96').split(',').map(Number), difficulty = process.argv[6] ?? 'auto';
  const map = await loadMap(), nav = await navOf(map), rows = [];
  for (const human of levels) {
    const L = [];
    for (let k = 0; k < runs; k++) L.push(autoMatch({ map, nav, seed: 10 + k, human, bots: n, minutes, difficulty }).log);
    const kd = (from, to) => { let k = 0, d = 0; for (const l of L) { const a = l.findLast((x) => x.t <= from * 60 + 1) ?? l[0], b = l.findLast((x) => x.t <= to * 60 + 1); k += b.k - a.k; d += b.d - a.d; } return (k / Math.max(1, d)).toFixed(2); };
    const lv = (min) => (L.reduce((a, l) => a + l.findLast((x) => x.t <= min * 60 + 1).level, 0) / runs).toFixed(2);
    const third = minutes / 3;
    rows.push({ mensch: human, 'Level nach 1 min': lv(1), '2 min': lv(2), '4 min': lv(4), Ende: lv(minutes), [`K/D 0-2 min`]: kd(0, 2), '2 min bis Mitte': kd(2, minutes / 2), 'zweite Hälfte': kd(minutes / 2, minutes), 'Kills/min': (L.reduce((a, l) => a + l.at(-1).k, 0) / runs / minutes).toFixed(1), 'Tode/min': (L.reduce((a, l) => a + l.at(-1).d, 0) / runs / minutes).toFixed(1) });
  }
  console.log(`${runs} Matches zu ${minutes} min, ${n} Bots, Stufe ${difficulty}`);
  console.table(rows);
}
