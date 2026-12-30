// Bot-Arena ohne Grafik: lässt Matches mit echter Physik und echten Waffen laufen und misst alles.
// node test/arena.mjs [sekunden] [stufen, z. B. chillig,normal,schwitzer,gottlos] [seed]
import { World } from '../../../js/world.js';
import { M, newState, push, speedOf, step } from '../../../js/move.js';
import { WEAPONS, newWeapons, refill, tick } from '../../weapons/logic.js';
import { createBots } from '../index.js';
import { createRng } from '../core.js';

export async function loadMap(path = '../../../js/map.js') { return (await import(path)).buildMap(); }

export function createArena({ map, seed = 1, levels = [], nav, respawn = 1.6, onEvent } = {}) {
  const world = new World(map.solids), rng = createRng(seed ^ 0x5bd1e995);
  const listeners = {}, bus = { on: (t, f) => (listeners[t] ??= []).push(f), emit: (t, d) => { onEvent?.(t, d); for (const f of listeners[t] ?? []) f(d); } };
  const bots = createBots({ map, world, rng: seed, weapons: WEAPONS, nav }).listen(bus);
  const fighters = [], A = { map, world, bots, fighters, bus, time: 0, busy: 0 };
  const byId = new Map();
  const place = (f) => {
    // Startpunkt, der am weitesten von allen anderen weg ist (mit etwas Zufall)
    let best = map.spawns[0], top = -1;
    for (const p of map.spawns) {
      let d = 60;
      for (const o of fighters) if (o !== f && o.alive) d = Math.min(d, Math.hypot(o.s.x - p.x, o.s.z - p.z));
      d += rng.range(0, 14);
      if (d > top) { top = d; best = p; }
    }
    f.s = newState(best.x, best.y, best.z); f.yaw = best.yaw; f.pitch = 0; f.hp = 100; f.alive = true; f.protect = A.time + 1.2;
    if (f.w) refill(f); else f.w = newWeapons();
    f.slot ??= 0; f.ads = 0; f.lastPad = -9;
  };
  A.join = (level) => {
    const p = bots.add({ difficulty: level });
    const f = { id: p.id, name: p.name, kind: 'bot', level, slot: 0, score: 0, kills: 0, deaths: 0, stat: { shots: 0, hits: 0, dmg: 0, dist: 0, air: 0, live: 0, fast: 0, falls: 0, speed: 0, heads: 0, slots: [0, 0, 0, 0, 0], ev: {} } };
    fighters.push(f); byId.set(f.id, f);
    place(f);
    return f;
  };
  const die = (f, from, why) => {
    f.alive = false; f.deaths++; f.back = A.time + respawn;
    if (from && from !== f) { from.kills++; from.score += 100; }
    bus.emit('kill', { from: from?.id ?? f.id, to: f.id, why });
  };
  bus.on('shot', (e) => { const f = byId.get(e.id); if (e.slot !== 4) { f.stat.shots++; f.stat.slots[e.slot]++; } });
  bus.on('hit', (e) => {
    const f = byId.get(e.to), by = byId.get(e.from);
    if (!f.alive || f.protect > A.time) return;
    if (by !== f) { by.stat.hits++; by.stat.dmg += e.dmg; if (e.head) by.stat.heads++; }
    f.hp -= e.dmg;
    bus.emit('hurt', { from: e.from, to: e.to, dmg: e.dmg, hp: f.hp });
    if (f.hp <= 0) die(f, by, e.slot);
  });
  bus.on('push', (e) => { const f = byId.get(e.to); if (f?.alive) push(f.s, e.x, e.y, e.z); });
  A.step = (dt = M.tick) => {
    A.time += dt;
    const t0 = performance.now();
    const inputs = bots.update(dt, fighters);
    A.busy += performance.now() - t0;
    for (const f of fighters) {
      if (!f.alive) { tick(f, inputs.get(f.id), dt, { world, fighters, emit: bus.emit, rng: rng.next, time: A.time }); if (A.time >= f.back) place(f); continue; }
      const inp = inputs.get(f.id), s = f.s, x = s.x, z = s.z;
      f.yaw = inp.yaw; f.pitch = inp.pitch;
      step(s, inp, dt, world, (what, v) => { f.stat.ev[what] = (f.stat.ev[what] ?? 0) + 1; bus.emit('move', { id: f.id, what, v, x: s.x, y: s.y, z: s.z }); });
      for (const p of map.pads ?? []) if (Math.hypot(s.x - p.x, s.z - p.z) < p.r && Math.abs(s.y - p.y) < 0.4 && A.time - f.lastPad > 0.4) {
        f.lastPad = A.time; s.vx += p.vx; s.vz += p.vz; push(s, 0, p.vy - s.vy, 0); f.stat.ev.pad = (f.stat.ev.pad ?? 0) + 1;
      }
      tick(f, inp, dt, { world, fighters, emit: bus.emit, rng: rng.next, time: A.time });
      const d = Math.hypot(s.x - x, s.z - z), st = f.stat;
      st.dist += d; st.live += dt; if (!s.ground) st.air += dt; if (speedOf(s) > 12) st.fast += dt; st.speed = Math.max(st.speed, speedOf(s));
      if (s.y < map.killY) { st.falls++; die(f, null, 'water'); }
    }
  };
  levels.forEach((l) => A.join(l));
  return A;
}

export function report(A) {
  const rows = A.fighters.map((f) => {
    const S = f.stat, b = A.bots.bots.get(f.id), m = b.motor.stats;
    return {
      name: f.name.slice(0, 14), stufe: f.level, stil: b.style.id, kills: f.kills, tode: f.deaths, wasser: S.falls, treffer: `${(100 * S.hits / Math.max(1, S.shots)).toFixed(0)}%`, schuss: S.shots,
      'm/s': (S.dist / S.live).toFixed(1), max: S.speed.toFixed(0), luft: `${(100 * S.air / S.live).toFixed(0)}%`, 'schnell>12': `${(100 * S.fast / S.live).toFixed(0)}%`,
      steckt: m.stuck, 'kante ok/fail': `${m.links - m.fail}/${m.fail}`, perfekt: S.ev.perfect ?? 0, slides: S.ev.slide ?? 0,
    };
  });
  console.table(rows);
  const n = A.fighters.length;
  console.log(`${A.time.toFixed(0)} s Match, ${n} Bots, ${(A.fighters.reduce((a, f) => a + f.kills, 0) / A.time * 60).toFixed(1)} Kills/min, Bot-Rechenzeit ${(A.busy / A.time / 10).toFixed(2)} % eines Kerns (${(A.busy / (A.time / M.tick) / n * 1000).toFixed(1)} µs pro Bot-Tick)`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const secs = Number(process.argv[2] ?? 60), levels = (process.argv[3] ?? 'chillig,chillig,normal,normal,schwitzer,schwitzer,gottlos,gottlos').split(','), seed = Number(process.argv[4] ?? 1);
  const map = await loadMap(process.argv[5]);
  const A = createArena({ map, seed, levels });
  const t0 = performance.now();
  while (A.time < secs) A.step();
  report(A);
  console.log(`Simuliert in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
