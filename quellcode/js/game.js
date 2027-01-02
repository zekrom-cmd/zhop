// Regeln: Kämpfer, Schaden, Punkte, Respawn, Rundenzeit. Ohne DOM und three.
import { M, newState, step, speedOf, push } from './move.js';
import { LEVELS, newFlow, trick, flowStep } from './flow.js';
import { createMode } from './modes.js';
import { settle } from './hit.js';
import { createLaw } from './admin.js';
import { len2, len3 } from './math.js';

// Zusatzpunkte: Wer krasses Movement zeigt, bekommt mehr.
export const TAGS = {
  head: ['Kopftreffer', 50], air: ['Aus der Luft', 25], slide: ['Im Slide', 25], wall: ['Von der Wand', 50], hook: ['Am Haken', 50], water: ['Übers Wasser', 75], surf: ['Beim Surfen', 75],
  fast: ['Mit Tempo', 25], faster: ['Mit Vollgas', 50], noscope: ['Noscope', 50], far: ['Fernschuss', 25], bird: ['Vom Himmel geholt', 25],
  melee: ['Rohrzange', 50], back: ['Von hinten', 25], direct: ['Volltreffer', 50], revenge: ['Rache', 25], first: ['Erster Kill', 25], stop: ['Serie beendet', 50], joy: ['Spaßbremse', 50],
  parcel: ['Paket abgefangen', 50], courier: ['Paket unterm Arm', 50], potato: ['Untergejubelt', 150], edge: ['Über die Kante', 100],
};
// So nennt die Waffenlogik ihre Zusätze
const FROM_LOGIC = { noscope: 'noscope', longshot: 'far', airshot: 'bird', direct: 'direct', backstab: 'back' };
const ONLY_MELEE = Object.freeze([4]);
const IDLE = Object.freeze({ f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 });
export const RULES = { hp: 100, regenWait: 4.5, regen: 24, killHeal: 30, respawn: 2.4, protect: 1.3, time: 300, endTime: 14, enter: 1.2 };

const newStats = () => ({ hops: 0, chain: 0, walls: 0, skims: 0, air: 0, surf: 0, flow: 0 }); // Bestwerte der Runde

export function createGame({ map, world, bus, weapons, rules = 'ffa', rng = Math.random, settings }) {
  const fighters = [], byId = new Map();
  const G = { map, world, bus, fighters, byId, time: 0, match: { phase: 'play', left: RULES.time, first: false }, rules: { ...RULES }, authority: () => true };
  const mode = G.mode = createMode(map.course ? 'ffa' : rules, G, { rng, weapons, settings }); // Spielart, siehe js/modes.js

  G.add = ({ id, name, kind, skin = 0, ...more }) => {
    const f = {
      id, name, kind, skin, s: newState(), yaw: 0, pitch: 0, hp: 0, alive: false, slot: 0, ads: 0, w: weapons?.newWeapons?.() ?? null,
      score: 0, kills: 0, deaths: 0, streak: 0, best: 0, flow: newFlow(), protect: 0, deadT: -99, hitT: -99, hitBy: null, hitByT: -99, hitSlot: -1, padT: 0, spawnT: 0, nemesis: null, lastSpawn: null, ghost: undefined, ev: null, course: null,
      top: 0, stats: newStats(), run: { walls: 0, skims: 0, v: 0, t: 0, up: 0, n: 0 }, inp: null, prev: { x: 0, y: 0, z: 0 }, view: { x: 0, y: 0, z: 0, h: M.tall, eye: M.eye, vx: 0, vy: 0, vz: 0 }, ...more,
    };
    fighters.push(f);
    byId.set(id, f);
    f.allow = f.errand = null; f.exact = false;
    mode.join?.(f);
    f.twist = G.law.twist;
    return f;
  };
  G.clear = () => { fighters.length = 0; byId.clear(); };
  G.remove = (id) => {
    const i = fighters.findIndex((f) => f.id === id);
    if (i >= 0) fighters.splice(i, 1);
    byId.delete(id);
  };

  // Startpunkt weit weg von Gegnern und möglichst außer Sicht
  G.spawnPoint = (f) => {
    if (map.course && f.kind === 'me') { const p = map.course.start; return { x: p.x, y: p.y + 0.05, z: p.z, yaw: p.yaw ?? 0, fixed: true }; }
    let best = null, score = -1e9;
    for (const p of map.spawns) {
      let near = 60, seen = 0;
      for (const o of fighters) {
        if (o === f || !o.alive) continue;
        const d = len3(o.s.x - p.x, o.s.y - p.y, o.s.z - p.z);
        near = Math.min(near, d);
        if (d < 45 && world.sees(p.x, p.y + 1.5, p.z, o.s.x, o.s.y + 1.5, o.s.z)) seen += 14;
      }
      const v = Math.min(near, 24) - seen + rng() * 16 - (f.lastSpawn === p ? 20 : 0);
      if (v > score) { score = v; best = p; }
    }
    return best;
  };
  // Blick dahin, wo Platz ist, am liebsten zur Mitte. Niemand startet mit der Nase am Container.
  const facing = new Map();
  G.facing = (p) => {
    if (facing.has(p)) return facing.get(p);
    let best = p.yaw, top = -1e9;
    for (let i = 0; i < 32; i++) {
      const a = p.yaw + i / 32 * Math.PI * 2, off = Math.abs(a - p.yaw - (i > 16 ? Math.PI * 2 : 0));
      let free = 1e9;
      for (const d of [-0.16, 0, 0.16]) free = Math.min(free, world.ray(p.x, p.y + 1.3, p.z, -Math.sin(a + d), 0, -Math.cos(a + d), 26, true).t, 26);
      for (let q = 2; q < free; q += 2) if (!world.ray(p.x - Math.sin(a) * q, p.y + 1.3, p.z - Math.cos(a) * q, 0, -1, 0, 5).brush) free = q; // Wasser zählt nicht
      const v = free - off * 2.4;
      if (v > top) { top = v; best = a; }
    }
    facing.set(p, best);
    return best;
  };
  G.spawn = (f, at) => {
    const p = at ?? G.spawnPoint(f);
    f.lastSpawn = p;
    const time = f.s.time;
    f.s = newState(p.x, p.y, p.z);
    f.s.time = time; f.s.leftT = time; f.s.landT = time - 1; f.s.hookReady = time;
    f.yaw = p.fixed ? p.yaw : G.facing(p); f.pitch = 0;
    f.hp = G.rules.hp; f.alive = true; f.streak = 0; f.flow = newFlow(); f.run.t = 0; f.hitBy = null; f.spawnT = G.time; f.ghost = undefined;
    f.protect = G.time + G.rules.protect;
    if (f.allow && !f.allow.includes(f.slot)) f.slot = f.allow[0];
    f.prev.x = f.view.x = p.x; f.prev.y = f.view.y = p.y; f.prev.z = f.view.z = p.z;
    weapons?.refill?.(f);
    bus.emit('spawn', { id: f.id, x: p.x, y: p.y, z: p.z });
  };

  function die(f, from, slot, head, info = {}) {
    f.alive = false; f.hp = 0; f.deadT = G.time; if (G.match.phase === 'play') f.deaths++;
    const k = from && from !== f.id ? byId.get(from) : null, tags = [];
    let points = 0, mult = 1;
    if (k) {
      const s = k.s, v = speedOf(s), air = !s.ground && s.time - s.leftT > 0.12;
      if (head) tags.push('head');
      if (slot === 4) tags.push('melee');
      for (const t of info.tags ?? []) if (FROM_LOGIC[t]) tags.push(FROM_LOGIC[t]);
      if (s.hook) tags.push('hook');
      else if (s.surf > M.surfMin || (s.time - s.surfT < 0.5 && (s.surfT < s.surfGone || k.kind === 'net'))) tags.push('surf'); // nicht schon fürs Streifen einer Schräge. Online meldet der Client nur echtes Surfen
      else if (s.run || s.time - s.jumpWallT < 0.7) tags.push('wall');
      else if (s.time - s.skimT < 0.8) tags.push('water');
      else if (s.sliding) tags.push('slide');
      else if (air) tags.push('air');
      if (v > 19) tags.push('faster'); else if (v > 14) tags.push('fast');
      if (k.nemesis === f.id) { tags.push('revenge'); k.nemesis = null; }
      if (!G.match.first) { G.match.first = true; tags.push('first'); }
      if (f.streak >= 5) tags.push('stop');
      if (f.flow.level >= 3) tags.push('joy'); // jemanden mit viel Schwung erwischt
      mode.tags?.(k, f, tags);
      mult = LEVELS[k.flow.level].mult;
      points = Math.round((100 + tags.reduce((a, t) => a + TAGS[t][1], 0)) * mult / 5) * 5;
      trick(k.flow, 'kill');
      k.kills++; k.streak++; k.best = Math.max(k.best, k.streak); k.score += points;
      if (!s.hook) s.hookReady = Math.min(s.hookReady, s.time); // Kill lädt den Haken sofort, damit der Schwung weitergeht
      f.nemesis = k.id;
    }
    bus.emit('kill', { from: k ? k.id : null, to: f.id, slot, head: !!head, tags, points, mult, streak: k ? k.streak : 0, x: f.s.x, y: f.s.y, z: f.s.z, vx: f.s.vx, vy: f.s.vy, vz: f.s.vz, dx: info.dx ?? 0, dy: info.dy ?? 0, dz: info.dz ?? 0 });
    if (k?.alive) k.hp = Math.min(G.rules.hp, k.hp + G.rules.killHeal); // erst nach der Meldung, das Todesbild zeigt sonst 30 zu viel
    f.streak = 0;
    if (f.flow.level) bus.emit('flow', { id: f.id, level: 0, up: false });
    f.flow = newFlow();
    mode.died?.(f, k);
    if (k) mode.scored?.(k, f, slot < 0 ? f.hitSlot ?? -1 : slot); // ins Wasser gestoßen: die Waffe, die ihn getroffen hat
  }
  G.die = die;
  // Die Runde ist vorbei: Zeit um, oder jemand hat das Ziel der Spielart erreicht
  G.finish = (winner = null) => {
    if (G.match.phase !== 'play') return;
    G.match.phase = 'end'; G.match.endT = G.time; G.match.winner = winner?.id ?? null;
    bus.emit('match', { phase: 'end', left: G.match.left });
  };

  G.damage = (h) => {
    const f = byId.get(h.to);
    if (!f || !f.alive || G.match.phase !== 'play') return;
    if (f.god || (G.time < f.protect && h.from !== h.to)) return; // god: unverwundbar, siehe js/admin.js
    if (!G.authority(f, h)) return;
    const dmg = Math.round(h.dmg);
    f.hp -= dmg; f.hitT = G.time;
    if (h.from !== h.to) { f.hitBy = h.from; f.hitByT = G.time; f.hitSlot = h.slot; }
    bus.emit('hurt', { from: h.from, to: h.to, dmg, hp: Math.max(0, f.hp), x: h.x, y: h.y, z: h.z });
    if (f.hp <= 0) die(f, h.from, h.slot, h.head, h);
  };
  const off = [
    bus.on('hit', (h) => G.damage(h)),
    bus.on('push', (e) => { const f = byId.get(e.to); if (f?.alive && f.kind !== 'net' && G.time >= f.protect) push(f.s, e.x, e.y, e.z); }),
  ];
  G.dispose = () => off.forEach((fn) => fn());

  // Untergegangen, oder übers Wasser viel zu weit rausgeflitscht
  const FAR = 90, lost = (s) => s.y < map.killY || (map.min && (s.x < map.min[0] - FAR || s.x > map.max[0] + FAR || s.z < map.min[2] - FAR || s.z > map.max[2] + FAR));
  G.lost = lost;

  const moveEvents = (f) => (what, v) => {
    const s = f.s;
    if (what === 'land' || what === 'jump' || what === 'perfect') s.groundY = s.y;
    skill(f, what, v);
    bus.emit('move', { id: f.id, what, v: typeof v === 'object' && v ? { x: v.x, y: v.y ?? 0, z: v.z } : v ?? 0, x: s.x, y: s.y, z: s.z, foot: s.brush?.foot ?? 'stone', speed: speedOf(s) });
  };

  // Zählt mit, was du mit dem Movement anstellst. f.stats = Bestwerte der Runde.
  // Nach jedem Hop kommt 'hop' { id, gain, speed, sync, chain }: gain = Tempo gewonnen in m/s, sync = Anteil der Flugzeit mit Tempogewinn.
  function skill(f, what, v) {
    const R = f.run, S = f.stats, s = f.s, now = speedOf(s);
    if (what === 'jump' || what === 'perfect' || what === 'skim') {
      if (R.t && s.time - R.t < 1.6 && R.n > 20) {
        bus.emit('hop', { id: f.id, gain: now - R.v, speed: now, sync: R.up / R.n, chain: s.chain });
        if (now - R.v > 0.9) trick(f.flow, 'strafe', Math.min(1.5, now - R.v));
      }
      R.v = now; R.t = s.time; R.up = R.n = 0;
      S.hops++;
    }
    if (what === 'perfect' || what === 'walljump' || what === 'wallrun' || what === 'skim' || (what === 'unhook' && now > 14)) trick(f.flow, what === 'unhook' ? 'hook' : what);
    if (what === 'slide' && v > 1.5) trick(f.flow, 'slide');
    if (what === 'perfect') S.chain = Math.max(S.chain, s.chain);
    if (what === 'walljump') S.walls = Math.max(S.walls, ++R.walls);
    if (what === 'skim') S.skims = Math.max(S.skims, ++R.skims);
    if (what === 'surfEnd') S.surf = Math.max(S.surf, v);
    if (what === 'land') { S.air = Math.max(S.air, s.airBefore); R.walls = R.skims = 0; if (s.airBefore > 1.6) R.t = 0; }
  }

  // Ein Tick. inputs: Map id -> Eingabe
  G.tick = (dt, inputs) => {
    G.time += dt;
    if (G.match.phase === 'play' && G.match.timed !== false) {
      G.match.left -= dt;
      if (G.match.left <= 0) { G.match.left = 0; G.finish(); }
    }
    const play = G.match.phase === 'play';
    if (G.law.on) G.law.tick();
    for (const f of fighters) {
      f.prev.x = f.s.x; f.prev.y = f.s.y; f.prev.z = f.s.z;
      if (f.kind === 'net') { settle(f.s, dt, world, true); continue; }
      const inp = inputs.get(f.id);
      if (!f.alive) {
        const want = f.allow ? pick(f, inp?.slot ?? -1) : inp?.slot ?? -1;
        if (want >= 0) f.slot = want; // im Tod umgeschaltet: mit der neuen Waffe aufstehen
        f.s.time += dt; weapons?.tick?.(f, IDLE, dt, ctx);
        if (play && f.kind === 'bot' && G.time - f.deadT > G.rules.respawn) G.spawn(f);
        continue;
      }
      if (!inp) continue;
      mode.input?.(f, inp);
      f.inp = inp; f.yaw = inp.yaw; f.pitch = inp.pitch;
      f.ev ??= moveEvents(f);
      const v0 = speedOf(f.s);
      step(f.s, inp, dt, world, f.ev);
      if (f.s.surf > M.surfMin && f.s.surf > f.stats.surf) f.stats.surf = f.s.surf; // zählt auch, wenn man mitten im Surfen stirbt
      settle(f.s, dt, world);
      if (!f.s.ground) { f.run.n++; if (speedOf(f.s) > v0 + 1e-4) f.run.up++; }
      const lv = f.flow.level;
      if (flowStep(f.flow, f.s, dt)) { f.stats.flow = Math.max(f.stats.flow, f.flow.level); bus.emit('flow', { id: f.id, level: f.flow.level, up: f.flow.level > lv }); }
      triggers(f);
      if (map.course && f.kind === 'me') course(f, dt);
      f.top = Math.max(f.top, speedOf(f.s));
      const gone = lost(f.s) || (map.course && f.s.y < (f.course?.at?.low ?? -Infinity)); // low = so tief darf man ab diesem Checkpoint fallen
      if (gone && map.course) { bus.emit('splash', { id: f.id, x: f.s.x, y: map.killY, z: f.s.z }); G.backToCheckpoint(f); continue; }
      if (gone) {
        const by = G.match.phase === 'play' && f.hitBy && G.time - (f.hitByT ?? -99) < 5 ? f.hitBy : null;
        bus.emit('splash', { id: f.id, x: f.s.x, y: map.killY, z: f.s.z });
        die(f, by, -1, false, {});
        continue;
      }
      if (G.time - f.hitT > G.rules.regenWait && f.hp < G.rules.hp) f.hp = Math.min(G.rules.hp, f.hp + G.rules.regen * dt);
      if (play && weapons?.tick) {
        if (inp.fire && f.protect > G.time) f.protect = 0;
        if (f.allow) inp.slot = pick(f, inp.slot);
        weapons.tick(f, inp, dt, ctx);
      } else if (!play && !G.online) weapons?.tick?.(f, IDLE, dt, ctx);
    }
    if (G.match.phase === 'play') mode.tick?.(dt);
  };
  // In manchen Spielarten sind nur bestimmte Waffen erlaubt. Jede andere Waffentaste schaltet bei Menschen auf die nächste erlaubte.
  function pick(f, want) {
    if (!f.allow.includes(f.slot)) return f.allow[0];
    if (want < 0 || f.allow.includes(want)) return want;
    return f.kind === 'me' ? f.allow[(f.allow.indexOf(f.slot) + 1) % f.allow.length] : -1;
  }
  // Was die Waffen melden. Die Sonderschicht hängt sich mit ctx.emit = … davor, das Admin-Panel noch eins weiter vorn.
  let raw = bus.emit;
  const bent = (type, e) => G.law.emit(type, e, raw);
  const ctx = { world, fighters, get emit() { return G.law.on ? bent : raw; }, set emit(fn) { raw = fn; }, rng, get time() { return G.time; } };
  G.ctx = ctx;
  G.law = createLaw(G, weapons?.WEAPONS ?? []); // was das Admin-Panel verstellt, siehe js/admin.js

  function triggers(f) {
    const s = f.s;
    for (const p of map.pads ?? []) {
      if (s.time < f.padT || Math.abs(s.x - p.x) > p.r + 0.2 || Math.abs(s.z - p.z) > p.r + 0.2 || s.y < p.y - 0.2 || s.y > p.y + 0.35 || s.vy > 3) continue;
      if (p.t) { s.vx = p.vx + (p.x - s.x) / p.t; s.vz = p.vz + (p.z - s.z) / p.t; } // Platte mit Ziel, t = Flugzeit: Alle landen am selben Fleck, egal wo sie draufgetreten sind
      else if (p.vx || p.vz) { s.vx = p.vx; s.vz = p.vz; }
      else if (p.max) { const k = Math.min(1, p.max / (speedOf(s) || 1)); s.vx *= k; s.vz *= k; } // enge Luke darüber: Mit vollem Lauftempo käme man daneben an
      s.vy = p.vy; s.ground = false; s.hopped = true; s.sliding = false; s.leftT = s.time; s.noStick = s.time + 0.1; s.hook = null; s.run = null; s.mantle = null; s.padFree = p.t && f.kind !== 'bot' ? s.time + p.t : -9;
      f.padT = s.time + 0.35;
      f.ev('pad', 0);
    }
    for (const b of map.boosts ?? []) {
      if (s.x < b.x0 || s.x > b.x1 || s.z < b.z0 || s.z > b.z1 || Math.abs(s.y - b.y) > 0.6 || s.time < f.padT) continue;
      push(s, b.vx ?? 0, b.vy ?? 0, b.vz ?? 0);
      f.padT = s.time + 0.5;
      f.ev('pad', 1);
    }
  }

  // Parcours: Die Uhr startet, wenn du die Startzone verlässt. Stürze kosten nur Zeit, du landest am letzten Checkpoint.
  // Zone = { x,y,z, r, h = 3, yaw }, map.course = { start, checkpoints: [], finish }
  const inside = (s, z) => len2(s.x - z.x, s.z - z.z) < z.r && s.y > z.y - 0.7 && s.y < z.y + (z.h ?? 3);
  function course(f, dt) {
    // G.courseBest = { time, marks } ist die gespeicherte Bestzeit. delta: Vorsprung (minus) oder Rückstand darauf in Sekunden
    const C = map.course, s = f.s, B = G.courseBest, c = f.course ??= { n: 0, t0: null, best: B?.time ?? null, home: true, at: C.start };
    const of = C.checkpoints?.length ?? 0, say = (what, time) => bus.emit('course', { what, n: c.n, of, time, best: c.best, delta: what === 'checkpoint' && B?.marks?.[c.n - 1] ? time - B.marks[c.n - 1] : null });
    // Übungskurs: Jede Station erlaubt nur, was sie üben soll. Sonst nimmt man den Haken oder die Rakete und lernt nichts.
    const L = C.lessons?.[inside(s, C.start) ? 0 : c.n];
    if (L) { f.allow = L.allow ?? ONLY_MELEE; if (L.hook) { if (c.locked) { c.locked = false; s.hookReady = s.time; } } else { c.locked = true; if (!s.hook) s.hookReady = s.time + M.hookCd + 9; } } // so weit weg, dass das HUD auch keinen Ladering zeigt
    if (inside(s, C.start)) { c.n = 0; c.t0 = c.time = null; c.at = C.start; c.home = true; c.free = false; return; }
    if (c.home) { c.home = false; c.t0 = G.time; say('start', 0); }
    if (c.t0 === null) return;
    const next = C.checkpoints?.[c.n];
    if (s.surf > M.surfMin && f.inp?.r) c.surf = (c.surf ?? 0) + dt; // nur mit A oder D: Mit W und Leertaste rutscht man fast genauso lange am Dach entlang, ohne es zu lernen
    if (next && inside(s, next)) {
      // min = so schnell (m/s) musst du hier durch, sonst geht es zurück. back = wo du danach nach einem Sturz stehst, wenn es nicht der Checkpoint selbst ist
      const v = speedOf(s);
      const min = next.min && next.min * (c.slow > 2 ? 0.85 : 1); // nach drei Fehlversuchen drückt der Blitzer ein Auge zu
      if (min && v < min) { c.slow = (c.slow ?? 0) + 1; bus.emit('course', { what: 'slow', n: c.n, of, time: G.time - c.t0, best: c.best, v, min }); return G.backToCheckpoint(f); }
      if (next.surf && !(c.surf >= next.surf)) { say('slow', G.time - c.t0); return G.backToCheckpoint(f); } // surf = so lange (s) musst du seit dem letzten Checkpoint oder Sturz zusammen gesurft sein, ein Absprung dazwischen ist erlaubt. Gemeldet wird es wie zu langsam, nur ohne min
      c.n++; c.surf = c.slow = 0; c.at = next.back ?? next; say('checkpoint', G.time - c.t0);
    }
    if (c.n >= of && inside(s, C.finish)) {
      const t = G.time - c.t0;
      if (c.free) { c.t0 = null; c.time = t; bus.emit('course', { what: 'through', n: c.n, of, time: t, best: c.best }); return; } // mit ausgelassener Station zählt es nicht als Ziel
      const record = c.best === null || t < c.best, delta = c.best === null ? null : t - c.best;
      if (record) c.best = t;
      c.t0 = null; c.time = t; // bleibt auf der Uhr stehen, bis es wieder losgeht
      bus.emit('course', { what: 'finish', n: c.n, of, time: t, best: c.best, record, delta });
    }
  }
  G.backToCheckpoint = (f, start = false) => {
    const c = f.course, p = (!start && c?.at) || map.course.start;
    if (start && c) { c.t0 = c.time = null; c.n = 0; c.home = true; c.at = map.course.start; }
    G.spawn(f, { x: p.x, y: p.y + 0.05, z: p.z, yaw: p.yaw ?? 0, fixed: true });
    if (c) c.surf = 0;
    if (c?.locked) f.s.hookReady = f.s.time + M.hookCd + 9; // sonst ist der gesperrte Haken nach dem Sturz einen Tick lang frei
    bus.emit('course', { what: start ? 'restart' : 'fall', n: c?.n ?? 0, of: map.course.checkpoints?.length ?? 0, time: c?.t0 != null ? G.time - c.t0 : 0, best: c?.best ?? null });
  };

  // Übungskurs: Station auslassen. Du stehst gleich an der nächsten, dafür zählt der Lauf bis zum nächsten Start nicht mehr (keine Bestzeit, kein Führerschein, kein Stempel)
  G.skip = (f) => {
    const c = f.course, next = c && map.course?.checkpoints?.[c.n];
    if (!next || (!c.home && c.t0 === null)) return;
    Object.assign(c, { t0: c.t0 ?? G.time, home: false, free: true, n: c.n + 1, slow: 0, at: next.back ?? next });
    G.backToCheckpoint(f);
  };

  // Zwischen zwei Ticks glätten
  G.smooth = (a) => {
    for (const f of fighters) {
      if (f.kind === 'net') continue;
      const v = f.view, s = f.s, p = f.prev;
      v.x = p.x + (s.x - p.x) * a; v.y = p.y + (s.y - p.y) * a; v.z = p.z + (s.z - p.z) * a;
      v.vx = s.vx; v.vy = s.vy; v.vz = s.vz; v.h = s.h;
      v.eye = (s.h < M.tall ? M.eyeLow : M.eye) * (f.twist?.size ?? 1); // Zwerge gucken nicht über jede Deckung
    }
  };
  G.restart = (time = G.rules.time) => {
    G.match = { phase: 'play', left: time, first: false, timed: time > 0 };
    for (const f of fighters) { f.score = f.kills = f.deaths = f.streak = f.best = f.top = 0; f.nemesis = null; f.stats = newStats(); f.flow = newFlow(); f.alive = false; f.deadT = -99; f.allow = f.errand = null; f.exact = false; if (f.w) f.w.rockets = []; mode.join?.(f); }
    mode.start?.();
    // Du stehst sofort, die Bots steigen einer nach dem anderen ein. Sonst stehst du beim Start allen auf einmal vor der Flinte. Ohne dich (Menü) sind gleich alle da.
    const me = fighters.some((f) => f.kind === 'me');
    let late = G.time - G.rules.respawn;
    for (const f of fighters) {
      if (me && f.kind === 'bot') { f.deadT = late += G.rules.enter; f.ghost = 0; } // unsichtbar statt tot, sonst platzt zum Start die Figur, die im Menü noch so hieß
      else if (f.kind !== 'net') G.spawn(f);
    }
    bus.emit('match', { phase: 'play', left: G.match.left });
  };
  G.ranking = () => [...fighters].sort((a, b) => b.score - a.score || b.kills - a.kills || a.deaths - b.deaths);
  return G;
}
