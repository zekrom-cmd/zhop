// Bots für das Game. Kein DOM, kein three, kein Zustand auf Modulebene, Zufall nur aus rng.
//
//   const bots = createBots({ map, world, rng, weapons: WEAPONS });
//   const { id, name } = bots.add({ difficulty: 'normal' });     // Kämpfer mit dieser id anlegt der Hauptcode
//   const inputs = bots.update(dt, fighters);                    // einmal pro Tick, Map id -> inp
import { createRng } from './core.js';
import { buildNav } from './nav.js';
import { Bot } from './bot.js';
import { Tracks } from './senses.js';
import { NAMES, STYLES } from './names.js';
import { DIFFICULTIES, levelOf, rollSkill } from './skill.js';

export { DIFFICULTIES, buildNav };

// Falls niemand die echte Waffenliste mitgibt
const FALLBACK = [
  { slot: 0, best: [6, 45], range: 300, mag: 32 }, { slot: 1, best: [0, 12], range: 90, mag: 6 },
  { slot: 2, best: [22, 200], range: 300, mag: 5, scope: true }, { slot: 3, best: [6, 40], range: 200, mag: 4, rocket: { v: 46 } },
  { slot: 4, best: [0, 2.4], range: 2.7, mag: 0, melee: {} },
];

export function createBots({ map, world, rng, weapons, nav, difficulty = 'normal' }) {
  const R = createRng(typeof rng === 'function' ? Math.floor(rng() * 4294967296) : typeof rng === 'number' ? rng : 1);
  const env = { map, world, rng: R, weapons: weapons ?? FALLBACK, nav: nav ?? buildNav(map, world) };
  const bots = new Map(), tracks = new Tracks(), inputs = new Map();
  let time = 0, count = 0, level = difficulty;
  let pool = R.shuffle(NAMES.slice());

  const freeName = (taken) => {
    for (let i = 0; i < pool.length; i++) { const n = pool.shift(); pool.push(n); if (!taken.has(n)) return n; }
    return `Bot ${count + 1}`;
  };
  const byId = (list, id) => { for (const f of list) if (f.id === id) return f; return null; };

  const api = {
    nav: env.nav, bots, DIFFICULTIES,
    get size() { return bots.size; },
    setDifficulty(d) { level = d; },
    // Legt einen Bot an. Gibt { id, name, difficulty, style } zurück, daraus baut der Hauptcode den Kämpfer.
    add({ id, name, difficulty: d = level, style } = {}) {
      const taken = new Set([...bots.values()].map((b) => b.name));
      const st = STYLES.find((x) => x.id === style) ?? R.pick(STYLES);
      const lv = levelOf(d);
      count++;
      id ??= `bot${count}`;
      const bot = new Bot(id, { name: name ?? freeName(taken), style: st, skill: rollSkill(lv, R, st), level: lv }, env);
      bot.difficulty = d;
      bots.set(id, bot);
      return { id, name: bot.name, difficulty: d, style: st.id };
    },
    remove(id) { inputs.delete(id); return bots.delete(id); },
    // Auf n Bots auffüllen oder kürzen. Zurück kommt, was sich geändert hat. worst(id) kann bestimmen, wer zuerst geht.
    fill(n, { difficulty: d = level, worst } = {}) {
      const added = [], removed = [];
      while (bots.size < n) added.push(api.add({ difficulty: d }));
      if (bots.size > n) {
        const ids = [...bots.keys()];
        if (worst) ids.sort((a, b) => worst(a) - worst(b)); else ids.reverse();
        for (const id of ids.slice(0, bots.size - n)) { api.remove(id); removed.push(id); }
      }
      return { added, removed };
    },
    // Ein Tick. fighters: alle Kämpfer (f.s, f.yaw, f.pitch, f.alive, f.slot, f.w ...). Gibt Map id -> inp zurück.
    update(dt, fighters, clock) {
      time = clock ?? time + dt;
      tracks.record(time, fighters);
      inputs.clear();
      for (const f of fighters) {
        let b = bots.get(f.id);
        if (!b) { if (f.kind !== 'bot') continue; api.add({ id: f.id, name: f.name, difficulty: f.difficulty ?? level }); b = bots.get(f.id); }
        inputs.set(f.id, b.tick(dt, time, f, fighters, tracks));
      }
      last = fighters;
      return inputs;
    },
    // Geräusche. art: 'shot', 'boom', 'land', 'jump', 'slide', 'walljump', 'hook', 'reload', 'step'
    onSound(pos, art, fromId) {
      const loud = LOUD[art] ?? 0, f = byId(last, fromId);
      if (!loud || !f) return;
      for (const b of bots.values()) if (b.id !== fromId && b.live && b.me) {
        b.senses.hear(time, b.me, f, pos.x, pos.y, pos.z, loud);
        if (art === 'shot') { const c = b.senses.list.get(fromId); if (c) c.shotT = time; }
      }
    },
    onDamage(victimId, attackerId, dmg = 20) {
      const b = bots.get(victimId), f = byId(last, attackerId);
      if (!b || !b.live || !b.me || !f || victimId === attackerId) return;
      b.senses.hurt(time, b.me, f); b.aim.hurt(Math.min(1, dmg / 40));
    },
    // Bequemer: hängt sich selbst an den Ereignis-Bus vom Hauptcode
    listen(bus) {
      bus.on('shot', (e) => api.onSound({ x: e.ox, y: e.oy, z: e.oz }, 'shot', e.id));
      bus.on('boom', (e) => api.onSound(e, 'boom', e.id));
      bus.on('move', (e) => api.onSound(e, e.what === 'land' && e.v < 5 ? 'step' : e.what, e.id));
      bus.on('reload', (e) => { const f = byId(last, e.id); if (f) api.onSound(f.s, 'reload', e.id); });
      bus.on('hurt', (e) => api.onDamage(e.to, e.from, e.dmg));
      return api;
    },
  };
  let last = [];
  return api;
}

// Wie weit man etwas hört (Meter)
const LOUD = { shot: 62, boom: 70, land: 15, jump: 9, perfect: 9, slide: 16, walljump: 14, wallrun: 12, hook: 24, mantle: 11, pad: 28, reload: 9, step: 8 };
