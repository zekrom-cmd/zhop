// Bots für das Game. Kein DOM, kein three, kein Zustand auf Modulebene, Zufall nur aus rng.
//
//   const bots = createBots({ map, world, rng, weapons: WEAPONS, nav }).listen(bus);  // nav: vorberechnete Datei, darf fehlen
//   const { id, name } = bots.add({ difficulty: 'normal' });     // Kämpfer mit dieser id anlegt der Hauptcode
//   const inputs = bots.update(dt, fighters);                    // einmal pro Tick, Map id -> inp
//
// Diese Datei ist auch die Brandmauer: Kaputte Kämpfer, krumme Uhren und Fehler in einem einzelnen Bot kommen hier nicht durch.
import { World } from '../../js/world.js';
import { clamp, clamp01, createRng, hyp2 } from './core.js';
import { Nav, buildNav, loadNav, loadSteps, navSteps } from './nav.js';
import { NAVS } from './baked/index.js';
import { legsSteps } from './route.js';
import { Bot } from './bot.js';
import { Tracks } from './senses.js';
import { NAMES, STYLES } from './names.js';
import { DIFFICULTIES as LEVELS, levelOf, rollSkill, setLevel } from './skill.js';
import { Auto, freeRung, offsetOf } from './auto.js';
import { Legs } from './start.js';
import { Party } from './party.js';

export { buildNav, NAVS };
// Fertiges Netz samt Tricks, für Server und Ladebildschirm: einmal je Karte holen, an jedes Match geben. Auf derselben Welt findet es createBots von selbst.
// map.nav = id einer anderen Karte mit genau denselben Körpern, etwa der Kranplatz für die Nacht.
export const navFor = async (map, world) => { const id = map.nav ?? map.id; return createBots({ map, world, nav: Object.hasOwn(NAVS, id) ? await NAVS[id]().catch(() => null) : null }).prepare().nav; };
export const DIFFICULTIES = [...LEVELS, { id: 'auto', name: 'Passt sich an', info: 'Merkt sich, wie es bei dir läuft, und hält dagegen', s: 0.3 }];

// Falls niemand die echte Waffenliste mitgibt
const FALLBACK = [
  { slot: 0, best: [6, 45], range: 300, mag: 32 }, { slot: 1, best: [0, 12], range: 90, mag: 6 },
  { slot: 2, best: [22, 200], range: 300, mag: 5, scope: true }, { slot: 3, best: [6, 40], range: 200, mag: 4, rocket: { v: 46 } },
  { slot: 4, best: [0, 2.4], range: 2.7, mag: 0, melee: {} },
];
const SLICES = 5;                           // so viele Portionen Wegenetz pro Tick, solange es noch entsteht (zusammen rund 1 ms)
const WAIT = 0.6;                           // so lange auf die vorberechnete Datei warten (Sekunden), dann selbst bauen
const WALKS = { roam: 1, hunt: 1, push: 1 }; // in diesen Zuständen sollte ein Bot vorankommen
const isAuto = (d) => String(d).toLowerCase() === 'auto';
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

export function createBots({ map, world, rng, weapons, nav, difficulty = 'normal', level: start, onError = (e, id) => console.error('Bots:', id ?? '', e) }) {
  const R = createRng(typeof rng === 'function' ? Math.floor(rng() * 4294967296) : typeof rng === 'number' ? rng : 1);
  // plans: so viele Wegsuchen liefen in diesem Tick schon. Der Kopf wartet damit einen Augenblick, statt dass zwei auf einmal einen Tick lang machen.
  // rockets: was gerade fliegt, aus den Ereignissen shot und boom. Ausweichen darf nur, wer den Schützen gesehen hat (fight.js).
  const env = { map: { ...map, pads: map.pads ?? [], spawns: map.spawns ?? [], killY: map.killY ?? -1e9 }, world, rng: R, weapons: weapons ?? FALLBACK, nav: null, plans: 0, rockets: [] };
  const bots = new Map(), inputs = new Map(), list = [], people = new Map(), errors = [], ears = [];
  const auto = new Auto(start ?? DIFFICULTIES[4].s);
  let tracks = new Tracks(), time = 0, count = 0, level = difficulty, phase = 'play', tuneT = 0;
  const pool = R.shuffle(NAMES.slice());

  /* ------------------------------------------------------------ Wegenetz */
  // Fertig übergeben, als vorberechnete Datei, oder schon von einer früheren Runde auf derselben Welt gebaut: dann ist es sofort da.
  // Sonst wird die passende Datei aus baked/ nachgeladen, und wenn es keine gibt, entsteht das Netz in Portionen über die ersten Ticks.
  // Bis dahin haben die Bots ein leeres Netz: sehen, zielen, schießen geht, die Beine kommen aus start.js.
  // Eine Datei, die nicht mehr zur Karte passt (old), hilft beim Bauen noch: Alle Tricks, deren Stelle sich nicht geändert hat, ziehen um.
  const read = (f) => { try { const n = f ? loadNav(map, world, f) : null; if (f && !n) old = f; return n; } catch (e) { fault(e); return null; } };
  let file = null, old = null, wait = 0, job = null;
  const open = () => {
    const n = nav instanceof Nav ? nav : read(nav) ?? world.botNav;
    if (n) return n;
    const id = map.nav ?? map.id;
    if (Object.hasOwn(NAVS, id)) { wait = WAIT; NAVS[id]().then((f) => { file = f; }, () => { wait = 0; }); }
    return null;
  };
  // Alles in Portionen, cost sagt, wie viele der SLICES eine davon kostet
  function* parts(it, cost) { let r; while (!(r = it.next()).done) yield cost; return r.value; }
  function* build() {
    let n = null;
    if (file) { old = file; file = null; n = yield* parts(loadSteps(map, world, old), SLICES); world.botJob = null; }
    if (!n) { n = world.botNav ?? (yield* parts(world.botJob ??= navSteps(env.map, world, old), 1)) ?? world.botNav; world.botJob = null; }
    world.botNav = n;
    if (!n.legs) yield* parts(legsSteps(n), SLICES);
    env.nav = n; api.ready = true;
  }
  const work = (portions, dt = 9) => {
    wait -= dt;
    if (file) job = null;
    else if (!job && (api.ready || (wait > 0 && !world.botNav))) return;
    job ??= build();
    try {
      while (portions > 0) { const r = job.next(); if (r.done) { job = null; return; } portions -= r.value; }
    } catch (e) { job = world.botJob = null; if (old) old = null; else api.ready = true; fault(e); }  // erst ohne die Datei noch mal, sonst bleibt es beim einfachen Laufen
  };
  // Ist das Netz da, wird pro Tick ein Bot darauf umgebaut. Alle auf einmal wäre im Browser ein sichtbarer Ruckler.
  const renew = () => { for (const [id, b] of bots) if (b.nav !== env.nav) { bots.set(id, make(id, b, b.care)); return true; } return false; };
  const make = (id, { name, style, skill, level: lv, difficulty: d }, care) => {
    const b = new Bot(id, { name, style, skill, level: lv }, env);
    b.difficulty = d; b.care = care;
    return b;
  };

  /* -------------------------------------------------------------- Helfer */
  function fault(e, b) {
    const old = errors.find((x) => x.message === e.message);
    if (old) old.n++;
    else if (errors.length < 20) { errors.push({ message: e.message, stack: e.stack, id: b?.id ?? null, time, n: 1 }); onError(e, b?.id); }
  }
  const byId = (id) => { for (const f of list) if (f.id === id) return f; return null; };
  const taken = (name, also) => { for (const b of bots.values()) if (same(b.name, name)) return true; for (const f of also) if (same(f.name, name)) return true; return false; };
  const freeName = (also) => {
    for (let i = 0; i < pool.length; i++) { const n = pool.shift(); pool.push(n); if (!taken(n, also)) return n; }
    for (let i = 2; ; i++) if (!taken(`Matrose ${i}`, also)) return `Matrose ${i}`;
  };
  // Wunschlevel eines Bots: Stufe plus sein Platz in der Mischung
  const aimFor = (c) => { const l = c.auto ? auto.level : c.base; return clamp01(l + offsetOf(c.rung, l, c.auto ? 0.2 : 0.07)); };
  // Können langsam nachziehen, nach dem Tod darf der Schritt etwas größer sein. So merkt niemand einen Sprung.
  const tune = (b, max) => {
    const d = clamp(aimFor(b.care) - b.level, -max, max);
    if (Math.abs(d) < 0.002) return;
    b.level += d; setLevel(b.skill, b.level);
  };
  const blank = (o, f) => {
    o.f = o.r = 0; o.slot = -1; o.jump = o.jumpTap = o.slide = o.hook = o.hookTap = o.fire = o.fireTap = o.ads = o.reload = false;
    o.yaw = finite(f.yaw) ? wrapped(f.yaw) : 0; o.pitch = finite(f.pitch) ? clamp(f.pitch, -1.5, 1.5) : 0;
    return o;
  };

  // Ein Bot, ein Tick. Fehler treffen nur ihn: Er steht einen Augenblick, fängt neu an, und beim dritten Mal wird er ganz neu gebaut.
  const drive = (b, f, dt) => {
    const c = b.care, s = f.s;
    // Neuer Körper, Teleport oder länger nicht in der Liste gewesen: Alles, was er wusste, ist alt
    if (c.body !== s || Math.abs(s.x - c.px) + Math.abs(s.y - c.py) + Math.abs(s.z - c.pz) > 4 + 90 * dt || time - c.seen > 0.3) {
      b.live = false; c.body = s; c.legs.reset(); c.party.move = null; c.ax = s.x; c.ay = s.y; c.az = s.z; c.idle = 0; c.rescue = 0; c.off = 0; c.lookT = 0;
      tune(b, 0.06);
    }
    c.px = s.x; c.py = s.y; c.pz = s.z; c.seen = time;
    try {
      if (!finite(f.yaw)) f.yaw = 0;
      if (phase === 'end' && f.alive && c.party.t0 !== null && b.live && c.party.run(s, blank(b.inp, f), b.yaw, b.pitch, time, dt, c.rank)) { b.yaw = wrapped(b.inp.yaw); b.pitch = b.inp.pitch; b.inp.yaw = b.yaw; return b.inp; }
      const n = b.motor.route.run, o = b.tick(dt, time, f, list, tracks);
      env.plans += b.motor.route.run - n;
      if (phase === 'end') o.fire = o.fireTap = o.ads = o.hook = o.hookTap = false;
      if (f.alive) help(b, c, s, o, dt);
      if (!finite(o.yaw) || !finite(o.pitch)) throw new Error('Blick ist keine Zahl');
      return o;
    } catch (e) {
      fault(e, b);
      b.live = false; b.yaw = b.pitch = 0;
      if (++c.faults % 3 === 0) { b = make(b.id, b, c); bots.set(b.id, b); }
      return blank(b.inp, f);
    }
  };

  // Einfache Beine: solange es kein Netz gibt, für jeden, der daneben steht, und als Rettung, wenn jemand unterwegs sein sollte und nicht vom Fleck kommt
  const help = (b, c, s, o, dt) => {
    const see = b.target?.vis ? b.target : null;
    if (time >= c.lookT) { c.lookT = time + 0.2; c.off = s.ground && b.nav.cellAt(s.x, s.y, s.z) < 0 ? c.off + 1 : 0; }
    if (b.nav.n > 0 && c.off < 2) {
      if (hyp2(s.x - c.ax, s.z - c.az) > 1.2 || Math.abs(s.y - c.ay) > 2 || see || !WALKS[b.mode]) { c.ax = s.x; c.ay = s.y; c.az = s.z; c.idle = 0; if (see) c.rescue = 0; }
      else if ((c.idle += dt) > 2.5 && !c.rescue) { c.rescue = time + b.rng.range(1, 2); api.rescues++; api.onRescue?.(b); }
      if (!c.rescue) return;
      if (time > c.rescue) { c.rescue = 0; c.idle = 0; b.motor.reset(); return; }
    }
    o.slide = false;
    c.legs.run(s, o, b.yaw, dt, !b.target && !b.watch, b.skill.move.turn, see);
    b.yaw = o.yaw = wrapped(o.yaw); b.pitch = o.pitch;
  };

  const api = {
    bots, errors, DIFFICULTIES, ready: false, rescues: 0,
    get nav() { return env.nav; },
    get size() { return bots.size; },
    // Stufe „auto“: aktueller Stand 0..1. Wer ihn sich merkt und bei der nächsten Runde als level mitgibt, fängt dort wieder an.
    get level() { return auto.level; },
    // Netz sofort zu Ende bauen (Server beim Start, Tests)
    prepare() { while (!api.ready) work(1e9); if (!env.nav.legs) for (const _ of legsSteps(env.nav)); while (renew()); return api; },
    setDifficulty(d) { level = d; for (const b of bots.values()) { b.difficulty = d; b.care.auto = isAuto(d); b.care.base = levelOf(d); } },
    // Legt einen Bot an. Gibt { id, name, difficulty, style } zurück, daraus baut der Hauptcode den Kämpfer.
    add({ id, name, difficulty: d = level, style, fighters = list } = {}) {
      const st = STYLES.find((x) => x.id === style) ?? R.pick(STYLES);
      if (id === undefined || id === null) do id = `bot${++count}`; while (bots.has(id) || byId(id));
      const rung = freeRung([...bots.values()].map((b) => b.care.rung));
      const care = { auto: isAuto(d), base: levelOf(d), rung, body: null, px: 0, py: 0, pz: 0, seen: -9, ax: 0, ay: 0, az: 0, idle: 0, rescue: 0, off: 0, lookT: 0, faults: 0, rank: 0.5, legs: new Legs(world, env.map.killY, R.fork()), party: new Party(R.fork()) };
      const lv = aimFor(care);
      const bot = make(id, { name: name ?? freeName(fighters), style: st, skill: rollSkill(lv, R, st), level: lv, difficulty: d }, care);
      if (phase === 'end') care.party.start(time);
      bots.set(id, bot);
      return { id, name: bot.name, difficulty: d, style: st.id };
    },
    remove(id) { inputs.delete(id); return bots.delete(id); },
    // Auf n Bots auffüllen oder kürzen. Zurück kommt, was sich geändert hat. Zuerst geht, wer heißt wie ein Mensch, dann Tote, dann der Letzte
    // auf der Punkteliste. worst(id) kann eine eigene Reihenfolge vorgeben (kleinste Zahl zuerst). fighters: aktuelle Liste, sonst die vom letzten Tick.
    fill(n, { difficulty: d = level, worst, fighters = list } = {}) {
      const added = [], removed = [], of = new Map(), drop = (id) => { api.remove(id); removed.push(id); };
      n = Math.max(0, Math.floor(n) || 0);
      for (const f of fighters) of.set(f.id, f);
      for (const [id, b] of [...bots]) for (const f of fighters) if (f.kind !== 'bot' && !bots.has(f.id) && same(f.name, b.name)) { drop(id); break; }
      if (bots.size > n) {
        const age = [...bots.keys()], rate = (id) => { const f = of.get(id); return worst ? worst(id) : !f ? -2e9 : (f.alive ? 1e9 : 0) + (f.score ?? 0) + (f.kills ?? 0) * 0.01; };
        const order = age.map((id, i) => [rate(id), -i, id]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        for (const [, , id] of order.slice(0, bots.size - n)) drop(id);
      }
      while (bots.size < n) added.push(api.add({ difficulty: d, fighters }));
      return { added, removed };
    },
    // Ein Tick. fighters: alle Kämpfer (f.s, f.yaw, f.pitch, f.alive, f.slot, f.w ...). Gibt Map id -> inp zurück.
    update(dt, fighters, clock) {
      dt = dt > 0 ? Math.min(dt, 0.1) : 0;
      const t = finite(clock) ? clock : time + dt;
      if (t < time - 0.001 || t > time + 1.5) { tracks = new Tracks(); people.clear(); env.rockets.length = 0; tuneT = t; for (const b of bots.values()) { b.live = false; b.care.seen = -9; b.care.rescue = 0; if (b.care.party.t0 !== null) b.care.party.start(t); } } // neue Runde, Uhr springt
      time = t;
      if (bots.size && (!api.ready || file || job)) work(SLICES, dt); else renew(); // für niemanden (Parcours, volles Haus) wird auch nichts gebaut
      list.length = 0;
      let humans = 0;
      for (const f of fighters) {
        const s = f?.s;
        if (!s || f.id === undefined || f.id === null || !finite(s.x + s.y + s.z + s.vx + s.vy + s.vz)) continue;
        list.push(f);
        if (f.kind !== 'bot' && !bots.has(f.id)) { humans++; follow(f, s); }
      }
      api.humans = humans;
      tracks.record(time, list);
      inputs.clear(); env.plans = 0;
      for (let i = env.rockets.length - 1; i >= 0; i--) if (!(env.rockets[i].end > time)) env.rockets.splice(i, 1);
      if (time >= tuneT) { tuneT = time + 1; for (const b of bots.values()) tune(b, 0.006); }
      for (const f of list) {
        let b = bots.get(f.id);
        if (!b) { if (f.kind !== 'bot') continue; api.add({ id: f.id, name: f.name, difficulty: f.difficulty ?? level, style: f.style }); b = bots.get(f.id); }
        inputs.set(f.id, drive(b, f, dt));
      }
      return inputs;
    },
    // Geräusche. art: 'shot', 'boom', 'land', 'jump', 'slide', 'walljump', 'hook', 'reload', 'step'
    onSound(pos, art, fromId) {
      const loud = LOUD[art] ?? 0, f = byId(fromId);
      if (!loud || !f || !pos || !finite(pos.x + pos.y + pos.z)) return;
      for (const b of bots.values()) if (b.id !== fromId && b.live && b.me) {
        try {
          b.senses.hear(time, b.me, f, pos.x, pos.y, pos.z, loud);
          if (art === 'shot') { const c = b.senses.list.get(fromId); if (c) c.shotT = time; }
        } catch (e) { fault(e, b); }
      }
    },
    onDamage(victimId, attackerId, dmg = 20) {
      const b = bots.get(victimId), f = byId(attackerId);
      if (!b || !b.live || !b.me || !f || victimId === attackerId) return;
      try { b.senses.hurt(time, b.me, f); b.hands.aim.hurt(Math.min(1, (dmg > 0 ? dmg : 20) / 40)); } catch (e) { fault(e, b); }
    },
    // Für die Stufe „auto“: Wer hat wen erwischt? Zählt nur zwischen Menschen und Bots, und nur, wenn der Mensch auch wirklich gespielt hat.
    onKill(victimId, killerId) {
      const v = bots.get(victimId), k = bots.get(killerId);
      if (!v === !k || killerId === undefined || killerId === null) return;
      if (v) { if (byId(killerId)) auto.score(true, api.humans); } else if ((people.get(victimId)?.far ?? 0) > 2) auto.score(false, api.humans);
    },
    // 'end': aufhören zu kämpfen, feiern oder schmollen. 'play': weiter.
    setPhase(p) {
      p = p === 'end' ? 'end' : 'play';
      if (p === phase) return;
      phase = p;
      const order = [...bots.values()].map((b) => [byId(b.id)?.score ?? 0, b]).sort((a, b) => b[0] - a[0]);
      order.forEach(([, b], i) => { b.care.rank = order.length > 1 ? i / (order.length - 1) : 0; if (p === 'end') b.care.party.start(time); else b.care.party.stop(); b.live = false; });
    },
    // Bequemer: hängt sich selbst an den Ereignis-Bus vom Hauptcode. close() hört wieder auf, falls der Bus länger lebt als diese Bots.
    listen(bus) {
      const on = (type, fn) => ears.push(bus.on(type, fn));
      on('shot', (e) => {
        api.onSound({ x: e.ox, y: e.oy, z: e.oz }, 'shot', e.id);
        if (e.v > 0 && finite(e.ox + e.oy + e.oz + e.dx + e.dy + e.dz)) env.rockets.push({ id: e.id, n: e.n, x: e.ox, y: e.oy, z: e.oz, dx: e.dx, dy: e.dy, dz: e.dz, v: e.v, t0: time, end: time + (e.life ?? 4) });
      });
      on('boom', (e) => { env.rockets = env.rockets.filter((r) => r.id !== e.id || r.n !== e.n); api.onSound(e, 'boom', e.id); });
      on('move', (e) => api.onSound(e, e.what === 'land' && e.v < 5 ? 'step' : e.what, e.id));
      on('reload', (e) => { const f = byId(e.id); if (f) api.onSound(f.s, 'reload', e.id); });
      on('hurt', (e) => api.onDamage(e.to, e.from, e.dmg));
      on('kill', (e) => api.onKill(e.to, e.from));
      on('match', (e) => api.setPhase(e.phase));
      return api;
    },
    close() { for (const off of ears.splice(0)) if (typeof off === 'function') off(); },
  };

  // Wie weit ist ein Mensch in diesem Leben gekommen? Wer nur am Startpunkt steht, spielt gerade nicht.
  function follow(f, s) {
    let p = people.get(f.id);
    if (!p) people.set(f.id, p = { alive: false, x: 0, z: 0, far: 0 });
    if (f.alive && !p.alive) { p.x = s.x; p.z = s.z; p.far = 0; }
    p.alive = !!f.alive;
    if (p.alive) p.far = Math.max(p.far, hyp2(s.x - p.x, s.z - p.z));
    if (people.size > 64) for (const id of people.keys()) if (!byId(id)) people.delete(id);
  }

  env.nav = open();
  if (env.nav) { world.botNav ??= env.nav; api.ready = true; } else env.nav = buildNav({ solids: [], pads: [], spawns: [] }, new World([]));
  return api;
}

const finite = (v) => v - v === 0;
const wrapped = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));

// Wie weit man etwas hört (Meter)
const LOUD = { shot: 62, boom: 70, land: 15, jump: 9, perfect: 9, slide: 16, walljump: 14, wallrun: 12, surf: 12, skim: 16, hook: 24, mantle: 11, pad: 28, reload: 9, step: 8 };
