// Dauertest mit Zufall und Chaos. Prüft, dass das Modul nirgends abstürzt, keinen Unsinn liefert und niemand dumm herumsteht.
//   node modules/bots/test/fuzz.mjs                         alles einmal, rund 70 s auf ruhigem Rechner, auf vollem bis 130 s
//   node modules/bots/test/fuzz.mjs --fall karten --seed 7  nur ein Fall
//   node modules/bots/test/fuzz.mjs --fall karten --nur gassen:12   genau eine Zufallskarte (Art:Seed)
//   --mal 10    zehnmal so lang (Nachtlauf), --laut zeigt jeden Lauf, --liste zeigt die Fälle
// Am Ende steht zu jedem Problem der Befehl, der es wiederholt. Rückgabewert 1, wenn etwas kaputt ist. Endlosschleifen meldet wache.mjs.
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { World } from '../../../js/world.js';
import { M, newState, step as physics, speedOf } from '../../../js/move.js';
import { createGame } from '../../../js/game.js';
import { createBus } from '../../../js/bus.js';
import * as weapons from '../../weapons/logic.js';
import { createBots, navFor } from '../index.js';
import { createRng } from '../core.js';
import { loadMap, navOf, worldOf } from './arena.mjs';
import { KINDS, foreignMaps, randomMap, realMaps } from './worlds.mjs';
import { wache } from './wache.mjs';

const LEVELS = ['chillig', 'normal', 'schwitzer', 'gottlos'];
const STAND = { secs: 5, box: 1.3, calm: 11 }; // so lange auf so engem Raum (Meter) gilt als dumm herumstehen, länger nur beim Heilen in Deckung und auf dem Ausguck
const TURN = 0.36;                          // mehr Drehung pro Tick (rad, das sind 2600 Grad pro Sekunde) schafft keine Hand
const SLOW = 8;                             // ms, so lange darf auf einer echten Karte kein Tick rechnen
// Reine Rechenzeit dieses Threads in ms. Die Uhr würde auf einer vollen Maschine auch alles mitzählen, was die anderen gerade rechnen.
const cpu = () => { const c = process.threadCpuUsage?.(); return c ? (c.user + c.system) / 1000 : performance.now(); };
const KEYS = ['jump', 'jumpTap', 'slide', 'hook', 'hookTap', 'fire', 'fireTap', 'ads', 'reload'];

/* ------------------------------------------------------------- Mitspieler */
// Unberechenbarer Mensch: rennt, springt, schießt, dreht sich, steht auch mal herum
export class Human {
  constructor(rng, aim = 0.5) { this.r = rng; this.aim = aim; this.t = 0; this.inp = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 }; this.spin = 0; }
  tick(dt, f, list) {
    const r = this.r, i = this.inp;
    i.jumpTap = i.hookTap = i.fireTap = false; i.slot = -1;
    this.t -= dt;
    if (this.t <= 0) {
      this.t = r.range(0.15, 1.1);
      i.f = r.pick([1, 1, 1, 0, -1]); i.r = r.pick([-1, 0, 0, 1]); i.jump = r.chance(0.4); i.slide = r.chance(0.2); i.hook = r.chance(0.3); i.hookTap = i.hook; i.jumpTap = r.chance(0.5);
      i.fire = r.chance(0.5); i.fireTap = i.fire; i.ads = r.chance(0.2); this.spin = r.gauss(0, 2.2); if (r.chance(0.12)) i.slot = r.int(0, 4);
      this.prey = r.chance(this.aim) ? r.pick(list) : null;
    }
    const p = this.prey;
    if (p?.alive && p !== f) { i.yaw = Math.atan2(f.s.x - p.s.x, f.s.z - p.s.z); i.pitch = Math.atan2(p.s.y - f.s.y - 0.5, Math.hypot(p.s.x - f.s.x, p.s.z - f.s.z) + 0.1); }
    else i.yaw += this.spin * dt;
    return i;
  }
}

// Gegner aus dem Netz. Die echte Figur läuft versteckt, Bots sehen nur das, was online ankommt (prev und view braucht js/game.js).
function netFighter(id, mode) {
  return { id, kind: 'net', s: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, h: M.tall, ground: true, sliding: false }, yaw: 0, pitch: 0, alive: false, protect: 0, mode, prev: { x: 0, y: 0, z: 0 }, view: {} };
}

/* ------------------------------------------------------------------- Lauf */
let fall = '?'; // nur für die Meldung, wenn sich etwas aufhängt
export class Run {
  constructor({ map, seed = 1, levels = [], humans = 0, nets = 0, netMode = 'glatt', nav, botMap = map, clock = 'an', strict = false, rules, options = {} }) {
    this.map = map; this.seed = seed; this.clock = clock; this.strict = strict;
    this.world = worldOf(map); this.bus = createBus(); this.rng = createRng(seed * 31 + 5);
    const spots = map.spawns?.length ? map.spawns : [{ x: 0, y: 2, z: 0, yaw: 0 }];
    this.game = createGame({ map: { ...map, spawns: spots, killY: map.killY ?? -60, pads: map.pads ?? [] }, world: this.world, bus: this.bus, weapons, rules, rng: createRng(seed ^ 0x5bd1e995).next });
    this.game.match.timed = false;
    this.bots = createBots({ map: botMap, world: this.world, rng: seed, weapons: weapons.WEAPONS, nav, onError() {}, ...options }).listen(this.bus);
    this.problems = []; this.watch = new Map(); this.hidden = new Map(); this.humans = new Map();
    this.stat = { live: 0, stand: 0, stands: 0, dist: 0, water: 0, kills: 0, ticks: 0, nan: 0, busy: 0, worst: 0, slow: 0, out: 0, rescues: 0 };
    this.zu = wache(() => `node modules/bots/test/fuzz.mjs --fall ${fall} --seed ${seed}, Karte ${map.id}, bei ${this.time.toFixed(2)} s`);
    this.bus.on('splash', (e) => { if (this.game.byId.get(e.id)?.kind === 'bot') this.stat.water++; });
    this.bus.on('kill', () => { this.stat.kills++; });
    this.bots.onRescue = (b) => { this.stat.rescues++; if (map.kind === 'echt' && b.me) this.hint('Rettung: kam 2,5 s nicht vom Fleck', b.me, this.about(b.me)); };
    this.bus.on('match', (e) => { this.quiet = e.phase === 'end'; this.watch.clear(); }); // nach dem Schluss darf jeder feiern und schmollen, wo er will
    this.bus.on('hit', (h) => { const n = this.hidden.get(h.to); if (n && n.f.alive) { n.hp -= h.dmg; if (n.hp <= 0) { n.f.alive = false; n.back = this.time + 2.4; this.bus.emit('kill', { from: h.from, to: h.to, slot: h.slot, head: h.head, tags: [], points: 100 }); } } });
    levels.forEach((l) => this.join(l));
    for (let i = 0; i < humans; i++) this.human(`mensch${i}`);
    for (let i = 0; i < nets; i++) this.net(`netz${i}`, netMode);
  }
  get time() { return this.game.time; }
  get list() { return this.game.fighters; }

  join(difficulty, more = {}) {
    const p = this.bots.add({ difficulty, ...more });
    const f = this.game.add({ id: p.id, name: p.name, kind: 'bot', level: difficulty });
    this.game.spawn(f);
    return f;
  }
  leave(id) { this.bots.remove(id); this.game.remove(id); this.watch.delete(id); }
  human(id, name = id) { const f = this.game.add({ id, name, kind: 'me' }); this.humans.set(id, new Human(this.rng.fork())); this.game.spawn(f); return f; }
  net(id, mode) {
    const f = netFighter(id, mode), n = { f, s: newState(), hp: 100, back: 0, brain: new Human(this.rng.fork()), next: 0 };
    this.game.fighters.push(f); this.game.byId.set(id, f); this.hidden.set(id, n);
    return n;
  }
  stepNets(dt) {
    for (const n of this.hidden.values()) {
      const f = n.f;
      if (!f.alive) {
        if (this.time < n.back) continue;
        const p = this.rng.pick(this.game.map.spawns);
        n.s = newState(p.x, p.y, p.z); n.hp = 100; f.alive = true; f.protect = this.time + 1.3; n.next = 0;
      }
      const inp = n.brain.tick(dt, { s: n.s }, this.list);
      physics(n.s, inp, dt, this.world);
      if (n.s.y < this.game.map.killY) { f.alive = false; n.back = this.time + 1; continue; }
      // glatt: jeden Tick neu. takt: 30-mal pro Sekunde. ruckelt: dazu Aussetzer bis 0,5 s
      if (f.mode !== 'glatt' && this.time < n.next) continue;
      n.next = this.time + 1 / 30 + (f.mode === 'ruckelt' && this.rng.chance(0.06) ? this.rng.range(0.1, 0.5) : 0);
      for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'h', 'ground', 'sliding']) f.s[k] = n.s[k];
      f.yaw = inp.yaw; f.pitch = inp.pitch;
    }
  }

  problem(what, f, more = {}) {
    const same = this.problems.find((p) => p.what === what);
    if (same) { same.n++; return; }
    this.problems.push({ what, n: 1, t: +this.time.toFixed(2), id: f?.id, ...more });
  }
  // Nur ein Hinweis: steht am Ende dabei, macht den Lauf aber nicht rot
  hint(what, f, more) { this.problem(what, f, { hinweis: true, ...more }); }

  // view: Liste, die die Bots sehen (für verschwundene Kämpfer). dt darf seltsam sein, botDt noch seltsamer.
  step(dt = M.tick, { view = this.list, botDt = dt, clock } = {}) {
    const g = this.game, before = new Map();
    this.stepNets(dt);
    for (const f of view) if (f.kind === 'bot') before.set(f.id, [f.yaw, f.alive]);
    const time = clock ?? (this.clock === 'aus' ? undefined : g.time + dt);
    let inputs;
    const t0 = cpu();
    try { inputs = this.zu(() => this.bots.update(botDt, view, time)); } catch (e) { this.problem(`Ausnahme: ${e.message}`, null, { stack: String(e.stack).split('\n').slice(1, 4).map((l) => l.trim().replace(/file:\/\/.*\/modules\//, '')).join(' < ') }); inputs = new Map(); }
    const ms = cpu() - t0;
    this.stat.busy += ms; this.stat.ticks++; if (ms > this.stat.worst && this.stat.ticks > 60) this.stat.worst = ms;
    if (ms > SLOW && this.stat.ticks > 60 && this.map.kind === 'echt') { this.stat.slow++; this.hint(`Tick über ${SLOW} ms`, null, { ms: +ms.toFixed(1) }); }
    for (const f of view) if (f.kind === 'bot') this.check(f, inputs.get(f.id), before.get(f.id), botDt);
    for (const [id, h] of this.humans) { const f = g.byId.get(id); if (!f) continue; if (f.alive) inputs.set(id, h.tick(dt, f, this.list)); else if (g.time - f.deadT > 1) g.spawn(f); }
    g.tick(dt, inputs); g.smooth(1);
    if (view.length < g.fighters.length) for (const f of g.fighters) if (!view.includes(f)) this.watch.delete(f.id); // wer nicht dabei ist, darf stehen
    for (const f of g.fighters) if (f.kind === 'bot') { this.standing(f, dt); if (this.map.kind === 'echt' && f.alive) this.outside(f, dt); }
  }

  // Steht hinter dem Kartenrand oder oben auf einer unsichtbaren Wand, oder ist an einer Randwand vorbei nach draußen geraten
  outside(f, dt) {
    const s = f.s, { min, max } = this.map, far = Math.max(min[0] - s.x, s.x - max[0], min[2] - s.z, s.z - max[2]);
    this.walled ??= this.map.solids.some((b) => b.max[1] > max[1] + 5);
    f.out = far > (s.ground ? 0.5 : 1.5) && (s.ground || this.walled) || s.ground && (s.brush?.sky || s.y > max[1] + 0.5) ? (f.out ?? 0) + dt : 0;
    if (f.out < 0.25) return;
    this.stat.out += dt;
    this.problem(!s.ground ? 'fliegt außerhalb der Karte' : far > 0.5 ? 'steht außerhalb der Karte' : 'steht oben auf einer unsichtbaren Wand', f, this.about(f));
  }

  check(f, i, was, dt) {
    if (!i) { if (this.bots.bots.has(f.id) || f.s) this.problem('Bot ohne Eingabe', f); return; }
    if (![-1, 0, 1].includes(i.f) || ![-1, 0, 1].includes(i.r)) this.problem(`f/r ungültig: ${i.f}/${i.r}`, f);
    if (!Number.isFinite(i.yaw) || !Number.isFinite(i.pitch)) { this.problem(`Blick ungültig: ${i.yaw}/${i.pitch}`, f); this.stat.nan++; return; }
    if (Math.abs(i.yaw) > Math.PI + 1e-6) this.problem('yaw nicht in -π..π', f);
    if (Math.abs(i.pitch) > 1.5 + 1e-6) this.problem('pitch über 1,5', f);
    if (!Number.isInteger(i.slot) || i.slot < -1 || i.slot > 4) this.problem(`slot ungültig: ${i.slot}`, f);
    if (f.allow && i.slot >= 0 && !f.allow.includes(i.slot)) this.problem('will eine verbotene Waffe', f, { slot: i.slot, erlaubt: f.allow.join() });
    for (const k of KEYS) if (typeof i[k] !== 'boolean') this.problem(`${k} ist ${typeof i[k]}`, f);
    if (was?.[1] && f.alive) {
      const d = Math.abs(i.yaw - was[0]) % (2 * Math.PI), turn = Math.min(d, 2 * Math.PI - d);
      if (turn > TURN * Math.max(1, Math.min(dt || 0, 0.1) / M.tick) && this.time - (f.spawnT ?? 0) > 0.05) this.problem('Kopf dreht sich zu schnell', f, { turn: +turn.toFixed(2), mode: this.bots.bots.get(f.id)?.mode });
    }
  }

  // Steht jemand dumm herum? Alle 0,25 s die Stelle merken und die Ausdehnung der letzten Sekunden messen.
  standing(f, dt) {
    let w = this.watch.get(f.id);
    if (!w || !f.alive || w.spawn !== f.spawnT) { this.watch.set(f.id, w = { spawn: f.spawnT, t: 0, p: [], x: f.s.x, z: f.s.z, r: 0 }); return; }
    const s = f.s;
    if (!Number.isFinite(s.x + s.y + s.z + s.vx + s.vy + s.vz)) { this.problem('NaN in der Position', f); return; }
    this.stat.live += dt; this.stat.dist += Math.min(1, Math.hypot(s.x - w.x, s.z - w.z)); w.x = s.x; w.z = s.z;
    w.t += dt;
    if (w.t < 0.25) return;
    const why = this.bots.bots.get(f.id)?.brain?.why, calm = why === 'heilen' || why === 'lauern', secs = calm ? STAND.calm : STAND.secs;
    if (w.calm && !calm) w.p.length = 0; // gerade fertig damit: die Uhr fängt von vorn an
    w.calm = calm; w.t = 0; w.p.push([s.x, s.y, s.z]);
    if (w.p.length <= secs * 4) return;
    while (w.p.length > secs * 4) w.p.shift();
    let a = 1e9, b = -1e9, c = 1e9, d = -1e9, e = 1e9, g = -1e9;
    for (const [x, y, z] of w.p) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z); e = Math.min(e, y); g = Math.max(g, y); }
    if (Math.max(b - a, d - c) > STAND.box || g - e > 2.2 || this.quiet) return;
    this.stat.stand += secs; this.stat.stands++; w.p.length = 0;
    if (!this.excused(f)) this.problem('steht herum', f, this.about(f));
  }
  // Wer auf einer winzigen Insel steht, kann nichts dafür
  excused(f) {
    const nav = this.bots.nav;
    if (!nav?.nodes) return false;
    const c = nav.cellAt(f.s.x, f.s.y, f.s.z);
    return c >= 0 && nav.n < 60;
  }
  about(f) {
    const b = this.bots.bots.get(f.id), nav = this.bots.nav, s = f.s, c = nav?.cellAt?.(s.x, s.y, s.z) ?? -1;
    return {
      bei: [s.x, s.y, s.z].map((v) => +v.toFixed(1)).join(' '), stufe: f.level, stil: b?.style?.id, mode: b?.mode, warum: b?.brain?.why, ziel: b?.target?.id ?? null, sieht: b?.target?.vis ?? null,
      route: b?.motor?.route ? `${b.motor.route.i}/${b.motor.route.pts.length}` : null, zelle: c, hauptteil: c >= 0 && nav.comp ? nav.comp[nav.own[c]] === nav.mainPart : null, waffe: f.slot,
      tasten: `f${f.inp?.f} r${f.inp?.r}${f.inp?.jump ? ' jump' : ''}${f.inp?.slide ? ' slide' : ''}`, tempo: +speedOf(s).toFixed(1),
    };
  }

  // Fingerabdruck des ganzen Matches
  hash() {
    let h = this._h ?? 2166136261;
    const F = new Float64Array(8), I = new Int32Array(F.buffer);
    for (const f of this.list) {
      F[0] = f.s.x; F[1] = f.s.y; F[2] = f.s.z; F[3] = f.yaw; F[4] = f.pitch; F[5] = f.hp ?? 0; F[6] = f.kills ?? 0; F[7] = f.slot ?? 0;
      for (const v of I) h = Math.imul(h ^ v, 16777619);
    }
    return (this._h = h) >>> 0;
  }
  run(secs, each) { const n = Math.round(secs / M.tick); for (let i = 0; i < n; i++) { each?.(this, i); this.step(); } return this; }
}

const mix = (n, r) => Array.from({ length: n }, (_, i) => LEVELS[(i + (r?.int(0, 3) ?? 0)) % 4]);
const gc = () => { if (!globalThis.gc) { setFlagsFromString('--expose_gc'); globalThis.gc = runInNewContext('gc'); } globalThis.gc(); globalThis.gc(); };

/* ------------------------------------------------------------------ Fälle */
// Jeder Fall bekommt { seed, mal, only, hafen, nav, note(run, name) } und meldet seine Läufe selbst.
// nav ist das vorberechnete Netz vom Hafen mit allen Tricks. Ohne nav baut createBots selbst, in Portionen.
const CASES = {
  async hafen({ seed, mal, hafen, nav, note }) {
    for (let k = 0; k < mal; k++) for (const n of [nav, undefined]) note(new Run({ map: hafen, nav: n, seed: seed + k, levels: mix(8) }).run(n ? 40 : 20), n ? 'mit Datei' : 'ohne Datei');
  },
  // Viele Zufallskarten, jede kurz
  async karten({ seed, mal, only, note }) {
    const jobs = only ? [only] : [];
    if (!only) for (let k = 0; k < 2 * mal; k++) for (const kind of KINDS) jobs.push(`${kind}:${seed + k}`);
    for (const j of jobs) {
      const [kind, s] = j.split(':'), map = randomMap(+s, { kind });
      note(new Run({ map, seed: +s, levels: mix(kind === 'winzig' ? 4 : 8) }).run(only ? 40 : kind === 'riesig' ? 10 : 20), j);
    }
  },
  async fremd({ seed, mal, only, note }) {
    for (const map of await foreignMaps()) {
      if (only && only !== map.id) continue;
      for (let k = 0; k < mal; k++) note(new Run({ map, seed: seed + k, levels: mix(8) }).run(30), map.id);
    }
  },
  // Bots kommen und gehen ständig, auffüllen und kürzen
  async kommen({ seed, mal, only, note }) {
    for (let k = 0; k < 2 * mal; k++) {
      const s = only ? +only : seed + k, r = createRng(s), map = randomMap(s, { kind: r.pick(['platz', 'huegel', 'turm']) });
      const R = new Run({ map, seed: s, levels: mix(4), humans: 1, nets: 1 });
      R.run(25, () => {
        if (r.chance(0.02)) R.join(r.pick([...LEVELS, r.next(), 'unfug', undefined]), r.chance(0.3) ? { style: r.pick(['rusher', 'gibtsnicht']) } : {});
        if (r.chance(0.02) && R.bots.size) R.leave(r.pick([...R.bots.bots.keys()]));
        if (r.chance(0.004)) {
          const { added, removed } = R.bots.fill(r.int(0, 14), { difficulty: r.pick(LEVELS) });
          for (const id of removed) R.game.remove(id);
          for (const p of added) R.game.spawn(R.game.add({ id: p.id, name: p.name, kind: 'bot' }));
        }
        // Ein Bot, den nur der Hauptcode kennt
        if (r.chance(0.003)) R.game.spawn(R.game.add({ id: `fremd${r.int(0, 1e6)}`, name: 'Fremdbot', kind: 'bot', difficulty: r.pick(LEVELS) }));
        const names = R.list.filter((f) => f.kind === 'bot' && !f.id.startsWith('fremd')).map((f) => f.name);
        if (new Set(names).size !== names.length) R.problem('Name doppelt', null, { names: names.sort().join() });
      });
      note(R, `${s}`);
      if (only) break;
    }
  },
  // Gegner aus dem Netz, denen Felder fehlen
  async netz({ seed, mal, hafen, nav, note }) {
    for (let k = 0; k < mal; k++) for (const mode of ['glatt', 'takt', 'ruckelt']) note(new Run({ map: hafen, nav, seed: seed + k, levels: mix(6), nets: 5, netMode: mode }).run(20), mode);
  },
  // Lesen Bots Felder, die sie online nicht bekommen oder nicht wissen dürfen?
  async spicken({ seed, hafen, nav, note }) {
    const R = new Run({ map: hafen, nav, seed, levels: mix(6), nets: 2, humans: 1 }), okF = new Set(['id', 'name', 'kind', 's', 'yaw', 'pitch', 'hp', 'alive', 'protect', 'slot']), okS = new Set(['x', 'y', 'z', 'vx', 'vy', 'vz', 'h', 'ground', 'sliding', 'sag']);
    const found = new Map(), seen = new WeakMap();
    let who = null;
    const guard = (o, ok, path, id) => seen.get(o) ?? (seen.set(o, new Proxy(o, {
      get(t, p) {
        if (who !== null && who !== id && typeof p === 'string' && !ok.has(p)) { const at = new Error().stack.split('\n')[2]?.trim().replace(/.*\/modules\/bots\//, '').replace(')', ''); found.set(`${path}${p} in ${at}`, (found.get(`${path}${p} in ${at}`) ?? 0) + 1); }
        const v = t[p];
        return p === 's' && v ? guard(v, okS, 's.', id) : v;
      },
    })), seen.get(o));
    const wrapBot = (b) => { if (b._probe) return; b._probe = true; const go = b.tick; b.tick = function (...a) { who = this.id; try { return go.apply(this, a); } finally { who = null; } }; };
    R.run(15, () => {
      for (const b of R.bots.bots.values()) if (b.tick) wrapBot(b);
    });
    const real = R.bots.update;
    R.bots.update = (dt, list, t) => real(dt, list.map((f) => guard(f, okF, 'f.', f.id)), t);
    R.run(12, () => { for (const b of R.bots.bots.values()) if (b.tick) wrapBot(b); });
    for (const [k, n] of found) R.problem(`Bot liest beim Gegner ${k}`, null, { mal: n });
    note(R, 'proxy');
  },
  // Kämpfer verschwinden aus der Liste und kommen wieder, ohne dass jemand remove() ruft
  async weg({ seed, mal, hafen, nav, note }) {
    for (let k = 0; k < mal; k++) {
      const R = new Run({ map: hafen, nav, seed: seed + k, levels: mix(7), nets: 2, humans: 1 }), r = createRng(seed + k), gone = new Map();
      for (let i = 0; i < 25 / M.tick; i++) {
        if (r.chance(0.01)) gone.set(r.pick(R.list).id, i + r.int(1, 700));
        for (const [id, t] of gone) if (t <= i) gone.delete(id);
        const view = gone.size ? R.list.filter((f) => !gone.has(f.id)) : R.list;
        R.step(M.tick, { view: r.chance(0.002) ? [] : r.chance(0.01) ? r.shuffle(view.slice()) : view });
      }
      note(R, `${seed + k}`);
    }
  },
  async beamen({ seed, mal, hafen, nav, note }) {
    for (let k = 0; k < mal; k++) {
      const R = new Run({ map: hafen, nav, seed: seed + k, levels: mix(8), nets: 1 }), r = createRng(seed + k);
      R.run(25, () => {
        if (!r.chance(0.02)) return;
        const f = r.pick(R.list), p = r.chance(0.7) ? r.pick(hafen.spawns) : { x: r.range(-70, 70), y: r.range(-6, 40), z: r.range(-60, 60) }, s = R.hidden.get(f.id)?.s ?? f.s;
        s.x = p.x; s.y = p.y + r.range(0, 3); s.z = p.z; if (r.chance(0.3)) { s.vx = r.range(-60, 60); s.vy = r.range(-40, 40); s.vz = r.range(-60, 60); }
      });
      note(R, `${seed + k}`);
    }
  },
  // Alle tot, alle wieder da, tot geboren, ganz allein, leere Liste
  async tot({ seed, hafen, nav, note }) {
    const R = new Run({ map: hafen, nav, seed, levels: mix(8) }), r = createRng(seed);
    for (let i = 0; i < 30 / M.tick; i++) {
      if (i % 900 === 899) for (const f of R.list) if (f.alive) R.game.die(f, r.chance(0.5) ? r.pick(R.list).id : null, 0, false);
      if (i % 1300 === 1299) for (const f of R.list) { f.alive = false; f.hp = 0; f.deadT = R.time + 3; }
      R.step();
    }
    note(R, 'alle tot');
    const Q = new Run({ map: hafen, seed, levels: mix(3) });
    for (const f of Q.list) { f.alive = false; f.deadT = 1e9; }
    note(Q.run(3), 'tot geboren');
    const E = createBots({ map: hafen, world: worldOf(hafen), rng: seed });
    for (let i = 0; i < 200; i++) E.update(M.tick, []);
    E.add(); E.fill(3); for (let i = 0; i < 200; i++) E.update(M.tick, []);
    E.fill(0); E.remove('gibtsnicht'); E.onSound({ x: 0, y: 0, z: 0 }, 'shot', 'weg'); E.onDamage('a', 'b', 10);
  },
  async allein({ seed, mal, hafen, nav, note }) {
    for (let k = 0; k < mal; k++) for (const l of LEVELS) note(new Run({ map: hafen, nav, seed: seed + k, levels: [l] }).run(30), l);
  },
  async sechzehn({ seed, mal, hafen, nav, note }) {
    for (let k = 0; k < mal; k++) note(new Run({ map: hafen, nav, seed: seed + k, levels: mix(16) }).run(20), '16 Bots');
    note(new Run({ map: randomMap(seed, { kind: 'winzig' }), seed, levels: mix(16) }).run(10), '16 auf 10 m');
  },
  // Seltsame Zeitschritte
  async dt({ seed, mal, hafen, nav, note }) {
    for (let k = 0; k < mal; k++) {
      const r = createRng(seed + k);
      for (const [name, pick] of [['144 Hz', () => 1 / 144], ['60 Hz', () => 1 / 60], ['30 Hz', () => 1 / 30], ['wild', () => r.pick([0, 1e-9, 1 / 1000, M.tick, M.tick, M.tick, 1 / 60, 0.05, 0.1])]]) {
        const R = new Run({ map: hafen, nav, seed: seed + k, levels: mix(5), nets: 1 });
        while (R.time < 15) R.step(pick());
        note(R, name);
      }
      const R = new Run({ map: hafen, nav, seed: seed + k, levels: mix(5) });
      R.run(8, (_, i) => { if (i % 50 === 0) R.step(M.tick, { botDt: r.pick([NaN, undefined, -1, -M.tick, 0, 5, 1e9, Infinity]) }); });
      note(R, 'kaputt');
    }
  },
  // Uhr fehlt, beginnt irgendwo, springt vor oder zurück (neue Runde auf dem Server)
  async uhr({ seed, hafen, nav, note }) {
    note(new Run({ map: hafen, seed, levels: mix(6), clock: 'aus' }).run(15), 'ohne Uhr');
    for (const start of [1e5, 3e6]) { const R = new Run({ map: hafen, nav, seed, levels: mix(6) }); R.game.time = start; note(R.run(12), `ab ${start}`); }
    for (const [name, jump] of [['zurück auf 0', () => 0], ['vor um 100', (t) => t + 100], ['NaN', () => NaN]]) {
      const R = new Run({ map: hafen, nav, seed, levels: mix(6) });
      R.run(10); const at = jump(R.time);
      if (at === at) { R.game.time = at; for (const f of R.list) { f.protect = 0; f.hitT = -99; f.w.next.fill(0); f.w.ready = 0; f.w.lastT = f.w.tapT = f.w.drawT = -9; f.w.rel = null; f.spawnT = at; if (!f.alive) R.game.spawn(f); } R.watch.clear(); R.run(12); }
      else for (let i = 0; i < 6 / M.tick; i++) R.step(M.tick, { clock: i % 200 < 3 ? NaN : undefined });
      note(R, name);
    }
  },
  // Karten, denen etwas fehlt
  async karg({ seed, only, note }) {
    const base = randomMap(seed, { kind: 'platz' }), un = (k) => { const m = { ...base }; delete m[k]; return m; };
    const list = {
      'ohne pads': un('pads'), 'ohne spawns': un('spawns'), 'leere spawns': { ...base, spawns: [] }, 'ohne killY': un('killY'), 'ohne min/max': { ...un('min'), max: undefined }, 'min/max zu klein': { ...base, min: [-5, -1, -5], max: [5, 3, 5] },
      'hoch oben': randomMap(seed, { kind: 'platz', lift: 120 }), 'tief unten': randomMap(seed, { kind: 'turm', lift: -75 }), 'nur ein Spawn': { ...base, spawns: base.spawns.slice(0, 1) }, 'pads im Nichts': { ...base, pads: [{ x: 500, y: 3, z: 0, r: 1, vx: 0, vy: 20, vz: 0 }, { x: 0, y: 90, z: 0, r: 1, vx: 0, vy: 20, vz: 0 }] },
    };
    for (const [name, map] of Object.entries(list)) {
      if (only && only !== name) continue;
      const R = new Run({ map: { ...base, ...map, spawns: map.spawns?.length ? map.spawns : base.spawns, min: base.min, max: base.max }, botMap: map, seed, levels: mix(5) });
      note(R.run(12), name);
    }
    // Gar kein Boden: darf nur nicht abstürzen
    if (!only || only === 'leer') {
      const E = createBots({ map: { solids: [], spawns: [], pads: [], min: [-5, 0, -5], max: [5, 5, 5], killY: -5 }, world: new World([]), rng: seed }), f = { id: 'bot1', kind: 'bot', s: newState(0, 0, 0), yaw: 0, pitch: 0, alive: true, hp: 100, slot: 0 };
      E.add();
      for (let i = 0; i < 1500; i++) E.update(M.tick, [f]);
    }
  },
  // Krumme Ereignisse auf dem Bus
  async bus({ seed, hafen, note }) {
    const R = new Run({ map: hafen, seed, levels: mix(6), nets: 1 }), r = createRng(seed), bad = [];
    const err = console.error; console.error = (...a) => bad.push(a.map((x) => x?.message ?? x).join(' '));
    R.run(15, () => {
      if (!r.chance(0.1)) return;
      const id = r.pick([...R.list.map((f) => f.id), 'weg', null, undefined]), at = r.pick([{ x: 0, y: 0, z: 0 }, { x: NaN, y: 0, z: 0 }, {}]);
      const [type, data] = r.pick([['shot', { id, ox: at.x, oy: at.y, oz: at.z, rays: [] }], ['shot', {}], ['boom', { id, ...at }], ['boom', { id: null }], ['move', { id, what: r.pick(['land', 'jump', 'quatsch', undefined]), v: 9, ...at }], ['reload', { id }], ['reload', {}],
        ['hurt', { from: r.pick(['weg', null, undefined, id]), to: id, dmg: r.pick([5, NaN, undefined, 500]) }], ['kill', { from: null, to: id }], ['kill', { from: 'weg', to: 'auch weg' }], ['match', { phase: r.pick(['play', 'quatsch']) }], ['spawn', { id }]]);
      R.bus.emit(type, data);
    });
    console.error = err;
    for (const b of new Set(bad)) R.problem(`Fehler im Ereignis: ${b}`);
    note(R, 'krumm');
  },
  // Rundenende und neue Runde
  async ende({ seed, hafen, nav, note }) {
    const R = new Run({ map: hafen, nav, seed, levels: mix(8) });
    for (let k = 0; k < 3; k++) {
      R.run(8);
      R.game.match.phase = 'end'; R.bus.emit('match', { phase: 'end', left: 0 });
      const at = R.list.map((f) => [f.s.x, f.s.z]); let fire = 0, hop = 0;
      R.run(6, (q, i) => { if (i > 64) for (const f of q.list) { if (f.inp?.fire && f.alive) fire++; if (f.inp?.jumpTap) hop++; } });
      if (fire) R.problem('schießt nach Rundenende', null, { ticks: fire });
      if (!hop) R.problem('niemand feiert', null, { weg: at.length });
      R.game.restart(0);
    }
    const n = R.stat.kills; R.run(20);
    if (R.stat.kills === n) R.problem('nach der Pause kämpft niemand mehr');
    note(R, '3 Runden');
  },
  // Spielarten mit erlaubten Waffen (f.allow) und Aufträgen (f.errand), siehe js/modes.js im Hauptcode. Ältere Stände haben die Datei nicht.
  async modi({ seed, mal, only, hafen, nav, note }) {
    const { MODES = [] } = await import('../../../js/modes.js').catch(() => ({}));
    for (let k = 0; k < mal; k++) for (const { id } of MODES) {
      if (id === 'ffa' || (only && only !== id)) continue;
      const R = new Run({ map: hafen, nav, seed: seed + k, levels: mix(8), humans: 1, rules: id });
      let given = 0; R.bus.on('parcel', (e) => { if (e.what === 'deliver') given++; });
      R.game.restart(0); R.run(id === 'paket' ? 100 : 45); // rund zwei Pakete kommen je 45 s an, in so kurzer Zeit aber manchmal zufällig keins
      if (id === 'paket' && !given) R.problem('niemand liefert das Paket ab');
      note(R, id);
    }
  },
  // Alle echten Karten aus diesem Ordner mit allen Spielarten und Regeln. Mittendrin kommen und gehen Bots, wechselt die Regel, endet die Runde und fängt neu an.
  // Welche Karte mit welcher Spielart läuft, wandert mit dem Seed: Nach drei Seeds war jedes Paar dran. Eins allein: --nur tempel:sonder
  async echt({ seed, mal, only, note }) {
    const { MODES = [] } = await import('../../../js/modes.js').catch(() => ({})), { TWISTS = [], PAIRS = [] } = await import('../../../js/sonder.js').catch(() => ({}));
    const [karte, art] = only?.split(':') ?? [], modes = MODES.filter((m) => !m.solo).map((m) => m.id), laws = [...TWISTS.map((t) => [t.id]), ...PAIRS];
    for (const [i, map] of (await realMaps(karte)).entries()) {
      const nav = await navFor(map, worldOf(map));
      for (let k = seed; k < seed + mal; k++) for (const [j, mode] of modes.entries()) {
        if (art ? art !== mode : (i + j + k) % 3) continue;
        const r = createRng(k * 101 + map.id.length * 7 + j), R = new Run({ map, nav, seed: k, levels: mix(r.int(2, 15), r), humans: r.int(0, 1), nets: r.chance(0.3) ? 1 : 0, rules: mode }), G = R.game;
        const rule = () => { if (G.mode.apply) { R.rule = r.pick(laws); G.mode.apply(R.rule); } }, fresh = () => { G.restart(0); rule(); R.watch.clear(); };
        fresh();
        R.run(16, (_, n) => { // Schluss bei 11 s, neue Runde bei 12,5 s
          if (n === 1408) return G.finish();
          if (n === 1600) return fresh();
          if (G.match.phase === 'end') return;
          if (r.chance(0.003)) rule();
          if (r.chance(0.001)) fresh();
          if (r.chance(0.006)) R.join(r.pick(LEVELS));
          if (r.chance(0.006) && R.bots.size > 2) R.leave(r.pick([...R.bots.bots.keys()]));
          if (r.chance(0.002)) { const { added, removed } = R.bots.fill(r.int(2, 15), { fighters: R.list }); for (const id of removed) G.remove(id); for (const p of added) G.spawn(G.add({ id: p.id, name: p.name, kind: 'bot' })); }
        });
        note(R, `${map.id}:${mode}`);
      }
    }
  },
  // Gleicher Seed, gleiches Match. Zwei Matches nebeneinander stören sich nicht.
  async gleich({ seed, mal, hafen, nav: datei, note }) {
    for (let k = 0; k < mal; k++) {
      const s = seed + k, map = k % 2 ? randomMap(s) : hafen, nav = map === hafen ? datei : await navOf(map), mk = (q, nav) => new Run({ map, seed: q, levels: mix(6), nets: 1, humans: 1, nav });
      const trace = (R, other) => { const h = []; for (let i = 0; i < 12 / M.tick; i++) { R.step(); if (i % 16 === 0) h.push(R.hash()); other?.step(); } return h; };
      const A = mk(s), a = trace(A), b = trace(mk(s)), O = mk(s + 1000), c = trace(mk(s), O);
      const diff = (x, y) => x.findIndex((v, i) => v !== y[i]);
      if (diff(a, b) >= 0) A.problem('gleicher Seed, anderes Match', null, { ab: `${(diff(a, b) / 8).toFixed(1)} s` });
      if (diff(a, c) >= 0) A.problem('zweites Match im Prozess stört', null, { ab: `${(diff(a, c) / 8).toFixed(1)} s` });
      if (diff(a, trace(mk(s + 1))) < 0) A.problem('anderer Seed, gleiches Match');
      // Server: ein Netz für viele Matches. Kein Match darf darauf etwas verändern, sonst hängt das nächste davon ab.
      const used = await navOf(hafen), fresh = await navOf(hafen);
      const e = trace(mk(s, fresh)); trace(mk(s + 2000, used)); const g = trace(mk(s, used), mk(s + 3000, used)), clean = await navOf(hafen);
      if (diff(e, g) >= 0) A.problem('gemeinsames Netz: Matches stören sich', null, { ab: `${(diff(e, g) / 8).toFixed(1)} s` });
      const plain = (o) => JSON.stringify(Object.entries(o).filter(([k, v]) => k !== 'near' && typeof v !== 'object' && typeof v !== 'function').sort()); // near schreibt tricks.js, gelesen wird es nirgends
      used.edges.forEach((l, a) => l.forEach((x, i) => { const y = clean.edges[a][i]; if (plain(x) !== plain(y)) A.problem('Match verändert das gemeinsame Netz', null, { felder: Object.keys(x).filter((q) => typeof x[q] !== 'object' && x[q] !== y?.[q]).join() }); }));
      note(A, `${s}`);
    }
  },
  // Bleibt der Speicher stabil? Ein Match mit viel Kommen und Gehen, gemessen nach dem Aufräumen.
  async speicher({ seed, mal, hafen, nav, note }) {
    const R = new Run({ map: hafen, seed, nav, levels: mix(8), nets: 2 }), r = createRng(seed), size = [];
    for (let k = 0; k < 6; k++) {
      R.run(12 * mal, () => { if (r.chance(0.01)) { R.leave(r.pick([...R.bots.bots.keys()])); R.join(r.pick(LEVELS)); } });
      gc(); size.push(process.memoryUsage().heapUsed / 1048576);
    }
    const grow = (size[5] - size[1]) / (4 * 12 * mal) * 3600; // MB pro Stunde Spielzeit
    if (grow > 60 && size[5] - size[1] > 1.5) R.problem('Speicher wächst', null, { mb: size.map((v) => v.toFixed(1)).join(' '), proStunde: `${grow.toFixed(0)} MB` });
    note(R, `${size[5].toFixed(1)} MB`);
  },
};

/* ------------------------------------------------------------------ Start */
export async function fuzz({ cases = Object.keys(CASES), seed = 1, mal = 1, only, loud = false } = {}) {
  const hafen = await loadMap(), nav = await navOf(hafen), rows = [], problems = [];
  for (const name of cases) {
    fall = name;
    const t0 = performance.now(), sum = { live: 0, stand: 0, water: 0, dist: 0, kills: 0, n: 0, bad: 0, busy: 0, live2: 0 };
    const note = (R, label) => {
      const S = R.stat;
      sum.n++; for (const k of ['live', 'stand', 'water', 'dist', 'kills', 'busy']) sum[k] += S[k];
      const err = R.bots.errors ?? [];
      for (const e of err) R.problem(`Fehler im Bot: ${e.message}`, null, { stack: String(e.stack).split('\n').slice(1, 4).map((l) => l.trim().replace(/file:\/\/.*\/modules\//, '')).join(' < ') });
      for (const p of R.problems) { if (!p.hinweis) sum.bad++; problems.push({ fall: name, lauf: label, seed: R.seed, ...p, karte: R.map.id }); }
      if (loud) console.log(`  ${name} ${label}: ${R.time.toFixed(0)} s, ${S.kills} Kills, steht ${S.stand} s, Wasser ${S.water}${R.problems.length ? '  ' + R.problems.map((p) => `${p.what} (${p.n}x ab ${p.t} s)`).join('; ') : ''}`);
    };
    try { await CASES[name]({ seed, mal, only, hafen, nav, note }); } catch (e) { problems.push({ fall: name, lauf: '-', seed, what: `Absturz im Fall: ${e.message}`, n: 1, stack: String(e.stack).split('\n').slice(1, 5).join(' < ') }); sum.bad++; }
    const min = sum.live / 60 || 1;
    rows.push({ fall: name, läufe: sum.n, 'Bot-min': +min.toFixed(1), 'm/s': +(sum.dist / (sum.live || 1)).toFixed(1), 'steht s/min': +(sum.stand / min).toFixed(2), 'wasser/min': +(sum.water / min).toFixed(2), 'kills/min': +(sum.kills / min).toFixed(1), 'µs/Bot-Tick': +(sum.busy * 1000 / (sum.live / M.tick || 1)).toFixed(1), probleme: sum.bad, dauer: `${((performance.now() - t0) / 1000).toFixed(1)} s` });
    if (loud) console.log(name, 'fertig');
  }
  return { rows, problems };
}

if (process.argv[1]?.endsWith('fuzz.mjs')) {
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; };
  if (process.argv.includes('--liste')) { console.log(Object.keys(CASES).join(' ')); process.exit(0); }
  const seed = Number(arg('seed', 1)), { rows, problems } = await fuzz({ cases: arg('fall')?.split(','), seed, mal: Number(arg('mal', 1)), only: arg('nur'), loud: process.argv.includes('--laut') });
  const hard = problems.filter((p) => !p.hinweis);
  console.table(rows);
  if (!hard.length) console.log('Alles sauber.');
  // Gleiche Probleme zusammenfassen, dazu der Befehl zum Wiederholen
  const by = new Map();
  for (const p of problems) { const k = p.what.replace(/[\d.,-]+/g, '#'); if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
  for (const [, list] of by) {
    const p = list[0], { what, n, t, fall, lauf, seed: s, karte, hinweis, ...more } = p;
    console.log(`\n${hinweis ? 'Hinweis:' : '✗'} ${what}: ${list.reduce((a, q) => a + q.n, 0)}x in ${list.length} Läufen (${[...new Set(list.map((q) => `${q.fall} ${q.lauf}`))].slice(0, 6).join(', ')})`);
    console.log(`  zuerst bei ${t} s auf ${karte}: ${JSON.stringify(more)}`);
    console.log(`  node modules/bots/test/fuzz.mjs --fall ${fall} --seed ${s}${['karten', 'fremd', 'karg', 'modi', 'echt'].includes(fall) ? ` --nur '${lauf}'` : fall === 'speicher' ? ` --mal ${arg('mal', 1)}` : ''} --laut`);
  }
  process.exit(hard.length ? 1 : 0);
}
