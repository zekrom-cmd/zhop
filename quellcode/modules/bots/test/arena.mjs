// Bot-Arena ohne Grafik: echte Regeln (js/game.js), echte Physik, echte Waffen. Misst alles, was man von außen nicht sieht.
// node modules/bots/test/arena.mjs [sekunden] [stufen, z. B. chillig,normal,schwitzer,gottlos] [seed] [karte]
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { World } from '../../../js/world.js';
import { M, speedOf } from '../../../js/move.js';
import { createGame } from '../../../js/game.js';
import { createBus } from '../../../js/bus.js';
import * as weapons from '../../weapons/logic.js';
import { createBots, NAVS } from '../index.js';
import { openNav } from '../nav.js';
import { createRng } from '../core.js';
import { wache } from './wache.mjs';

// path: wie auf der Kommandozeile getippt (modules/maps/bahnhof.js), als file:-Adresse oder relativ zu diesem Ordner
export async function loadMap(path = '../../../js/map.js') { return (await import(existsSync(resolve(path)) ? pathToFileURL(resolve(path)).href : path)).buildMap(); }
// Wie im Hauptcode: Über der Wasserfläche flitscht man, das braucht die Welt
export const worldOf = (map) => new World(map.solids, map.water?.y);
// Wegenetz wie im Spiel: die vorberechnete Datei, nur darin stecken die Tricks (Walljump, Haken ...). Ohne Datei frisch gebaut.
export const navOf = async (map) => openNav(map, worldOf(map), await NAVS[map.id]?.());

export function createArena({ map, seed = 1, levels = [], nav, styles, rules } = {}) { // rules: Spielart aus js/modes.js
  const world = worldOf(map), rng = createRng(seed ^ 0x5bd1e995), bus = createBus();
  const game = createGame({ map, world, bus, weapons, rules, rng: rng.next });
  game.match.timed = false;
  const bots = createBots({ map, world, rng: seed, weapons: weapons.WEAPONS, nav }).listen(bus).prepare();
  const A = { map, world, bots, bus, game, fighters: game.fighters, busy: 0, worst: 0, ticks: [], get time() { return game.time; } };
  A.join = (level, style) => {
    const p = bots.add({ difficulty: level, style });
    const f = game.add({ id: p.id, name: p.name, kind: 'bot', level });
    f.stat = { shots: 0, hits: 0, dmg: 0, dist: 0, air: 0, live: 0, fast: 0, falls: 0, speed: 0, heads: 0, slots: [0, 0, 0, 0, 0], kills: [0, 0, 0, 0, 0], ev: {} };
    game.spawn(f);
    return f;
  };
  const by = (id) => game.byId.get(id);
  bus.on('shot', (e) => { const f = by(e.id); if (e.slot !== 4) { f.stat.shots++; f.stat.slots[e.slot]++; } });
  bus.on('hit', (e) => { if (e.from === e.to) return; const f = by(e.from); f.stat.hits++; f.stat.dmg += e.dmg; if (e.head) f.stat.heads++; });
  bus.on('kill', (e) => { const k = by(e.from); if (k && e.slot >= 0) k.stat.kills[e.slot]++; });
  bus.on('splash', (e) => { const f = by(e.id); if (f) f.stat.falls++; }); // auch das Paket kann ins Wasser fallen
  bus.on('move', (e) => { const f = by(e.id); f.stat.ev[e.what] = (f.stat.ev[e.what] ?? 0) + 1; });
  const last = new Map(), zu = wache(() => `Arena, Seed ${seed}, ${game.fighters.map((f) => f.level).join(',')}, bei ${game.time.toFixed(2)} s`);
  A.step = (dt = M.tick) => zu(() => {
    for (const f of game.fighters) last.set(f.id, [f.s.x, f.s.z]);
    const t0 = performance.now();
    const inputs = bots.update(dt, game.fighters, game.time + dt);
    const ms = performance.now() - t0;
    A.busy += ms; if (game.time > 1) { A.ticks.push(ms); if (ms > A.worst) A.worst = ms; }
    game.tick(dt, inputs);
    game.smooth(1); // Augenhöhe beim Sliden, sonst schießt die Waffenlogik aus Stehhöhe
    for (const f of game.fighters) {
      if (!f.alive) continue;
      const [x, z] = last.get(f.id), s = f.s, d = Math.hypot(s.x - x, s.z - z), st = f.stat, v = speedOf(s);
      if (d < 2) st.dist += d;
      st.live += dt; if (!s.ground) st.air += dt; if (v > 12) st.fast += dt; st.speed = Math.max(st.speed, v);
      if (!Number.isFinite(s.x + s.y + s.z + f.yaw + f.pitch)) throw new Error(`NaN bei ${f.name}`);
    }
  });
  levels.forEach((l, i) => A.join(l, styles?.[i]));
  return A;
}

export function report(A) {
  console.table(A.fighters.map((f) => {
    const S = f.stat, b = A.bots.bots.get(f.id), m = b.motor.stats;
    return {
      name: f.name.slice(0, 14), stufe: f.level, stil: b.style.id, kills: f.kills, tode: f.deaths, wasser: S.falls,
      treffer: `${(100 * S.hits / Math.max(1, S.shots)).toFixed(0)}%`, schuss: S.slots.slice(0, 4).join('/'),
      'm/s': (S.dist / S.live).toFixed(1), max: S.speed.toFixed(0), luft: `${(100 * S.air / S.live).toFixed(0)}%`, 'v>12': `${(100 * S.fast / S.live).toFixed(0)}%`,
      steckt: m.stuck, kanten: `${m.links - m.fail}/${m.links}`, perfekt: S.ev.perfect ?? 0, slide: S.ev.slide ?? 0, tricks: (S.ev.walljump ?? 0) + (S.ev.wallrun ?? 0) + (S.ev.hook ?? 0),
    };
  }));
  const n = A.fighters.length, T = Float64Array.from(A.ticks).sort(), q = (p) => T[Math.floor((T.length - 1) * p)] ?? 0;
  console.log(`${A.time.toFixed(0)} s, ${n} Bots, ${(A.fighters.reduce((a, f) => a + f.kills, 0) / A.time * 60).toFixed(1)} Kills/min, Rechenzeit ${(A.busy / A.time / 10).toFixed(2)} % eines Kerns (${(A.busy / (A.time / M.tick) / n * 1000).toFixed(1)} µs pro Bot-Tick)`);
  console.log(`Tick für alle: Median ${q(0.5).toFixed(2)} ms, 99 % ${q(0.99).toFixed(2)} ms, längster ${A.worst.toFixed(1)} ms, ${T.filter((t) => t > 2).length} über 2 ms${A.bots.errors.length ? `, FEHLER: ${A.bots.errors.map((e) => `${e.message} (${e.n}x)`).join(', ')}` : ''}${A.bots.rescues ? `, ${A.bots.rescues} Rettungen` : ''}`);
}

if (process.argv[1]?.endsWith('arena.mjs')) {
  const secs = Number(process.argv[2] ?? 60), levels = (process.argv[3] ?? 'chillig,chillig,normal,normal,schwitzer,schwitzer,gottlos,gottlos').split(','), seed = Number(process.argv[4] ?? 1);
  const map = await loadMap(process.argv[5]), A = createArena({ map, nav: await navOf(map), seed, levels });
  const t0 = performance.now();
  while (A.time < secs) A.step();
  report(A);
  console.log(`simuliert in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
