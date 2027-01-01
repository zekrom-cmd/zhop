// Messlabor für Augen und Hände: ein Bot, ein gestelltes Ziel, echte Waffenlogik, keine Taktik, der Bot steht.
// node modules/bots/test/aimlab.mjs [--waffe ar] [--ziel steht,quer,adad,hop,vorbei,ecke,hinten,still] [--dist 15] [--stufe chillig,normal,...]
//                                   [--n 60] [--seed 1] [--alles] [--maus] [--set latency=0.1,lag=0.05]
// Zeiten zählen ab dem Moment, in dem das Ziel wirklich zu sehen ist (freie Linie und im Blickfeld).
import { World, makeBrush } from '../../../js/world.js';
import { M, newState, step } from '../../../js/move.js';
import { createGame } from '../../../js/game.js';
import { createBus } from '../../../js/bus.js';
import { HIT } from '../../../js/hit.js';
import * as weapons from '../../weapons/logic.js';
import { Bot } from '../bot.js';
import { buildNav } from '../nav.js';
import { Tracks } from '../senses.js';
import { DEG, createRng, hyp2, hyp3, wrap, yawTo } from '../core.js';
import { DIFFICULTIES, curve, levelOf, skillFrom } from '../skill.js';

const BOX = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
const box = (x0, y0, z0, x1, y1, z1) => makeBrush([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], BOX, { foot: 'stone' });
export const WEAPON = Object.fromEntries(weapons.WEAPONS.map((W) => [W.id, W.slot]));
const HOP = (t) => { const u = ((t % 0.696) + 0.696) % 0.696; return [M.jump * u - M.gravity * u * u / 2, M.jump - M.gravity * u]; };

// Ziele. Der Bot steht im Ursprung und schaut grob nach -z. at(t) setzt Ort und Tempo, t = 0 ist der erste Tick.
const orbit = (v, hop) => ({
  init: (c) => { c.dir = c.rng.sign(); c.a0 = c.rng.range(-0.3, 0.3); c.hopT = c.rng.range(0, 0.7); },
  at: (t, dt, c) => {
    const s = c.foe.s, a = c.a0 + c.dir * v / c.d * t, [y, vy] = hop ? HOP(t + c.hopT) : [0, 0];
    s.x = Math.sin(a) * c.d; s.z = -Math.cos(a) * c.d; s.y = y; s.vx = Math.cos(a) * c.dir * v; s.vz = Math.sin(a) * c.dir * v; s.vy = vy; s.ground = !hop;
  },
});
const adad = (t, dt, c, lo = -1e9, hi = 1e9) => {
  const s = c.foe.s;
  if (c.turnT === undefined || t >= c.turnT) { c.key = -(c.key ?? c.rng.sign()); c.turnT = t + c.rng.range(0.25, 0.6); }
  if (s.x < lo) c.key = 1; else if (s.x > hi) c.key = -1;
  step(s, { f: 0, r: c.key * (c.flip ?? 1), yaw: yawTo(c.me.s.x - s.x, c.me.s.z - s.z), pitch: 0 }, dt, c.world);
};
export const SCENES = {
  steht: { info: 'steht still', init: (c) => { c.a0 = c.rng.range(-0.3, 0.3); }, at: (t, dt, c) => { const s = c.foe.s; s.x = Math.sin(c.a0) * c.d; s.z = -Math.cos(c.a0) * c.d; s.ground = true; } },
  quer: { info: 'läuft quer, 9,6 m/s', ...orbit(9.6, false) },
  adad: { info: 'wechselt links-rechts, 0,25 bis 0,6 s', at: adad, flip: -1 },
  hop: { info: 'hoppt quer mit 16 m/s', ...orbit(16, true) },
  vorbei: {
    info: 'springt mit 14 m/s vorbei', limit: (c) => Math.min(2.6 * c.d, 60) / 14,
    init: (c) => { c.dir = c.rng.sign(); c.hopT = c.rng.range(0, 0.7); },
    at: (t, dt, c) => { const s = c.foe.s, [y, vy] = HOP(t + c.hopT), L = Math.min(1.3 * c.d, 30); s.x = c.dir * (14 * t - L); s.z = -c.d; s.y = y; s.vx = c.dir * 14; s.vz = 0; s.vy = vy; s.ground = false; },
  },
  ecke: {
    info: 'kommt um die Ecke und wechselt dann links-rechts', wall: true,
    init: (c) => { c.foe.s.x = -3 - c.rng.range(0, 1); c.key = 1; c.turnT = c.rng.range(0.75, 1); },
    at: (t, dt, c) => adad(t, dt, c, 0.8, 7), flip: -1,
  },
  hinten: { info: 'steht im Rücken und trifft den Bot', back: true, shoots: true, at: (t, dt, c) => { c.foe.s.z = c.d; c.foe.s.ground = true; } },
  still: { info: 'steht still im Rücken, kein Laut', back: true, limit: () => 6, at: (t, dt, c) => { c.foe.s.z = c.d; c.foe.s.ground = true; } },
};

const worlds = new Map();
function setup(d, wall) {
  const key = wall ? d : 0;
  if (!worlds.has(key)) {
    const solids = [box(-64, -1, -64, 64, 0, 64)];
    if (wall) solids.push(box(-14, 0, -d + 0.9, -0.6, 4, -d + 1.4));
    const world = new World(solids), map = { solids, min: [-4, -1, -4], max: [4, 2, 4], spawns: [], pads: [], killY: -20 };
    worlds.set(key, { world, map, nav: buildNav(map, world) });
  }
  return worlds.get(key);
}

// Ein Duell. Gibt Zeiten, Schüsse und die Mausbewegung zurück.
export function duel({ scene, d, slot, level, seed, limit = 12, traits, set, onTick }) {
  const S = SCENES[scene], { world, map, nav } = setup(d, S.wall), rng = createRng(seed), bus = createBus();
  const game = createGame({ map, world, bus, weapons, rng: rng.next });
  game.match.timed = false;
  const env = { map, world, nav, rng, weapons: weapons.WEAPONS };
  const skill = skillFrom(traits ?? { aim: level, move: level, sense: level });
  const bot = new Bot('bot', { name: 'bot', style: { want: [1, 1, 1, 1, 1], near: 0.5, roam: 1 }, skill, level }, env);
  // Einzelwerte zum Ausprobieren, als Zahl oder als Kurve durch die vier Stufen. Erst nach dem Spawn, weil dort die Form ausgewürfelt wird.
  const reset = bot.hands.reset;
  if (set) bot.hands.reset = (time) => { reset.call(bot.hands, time); for (const k in set) for (const part of ['aim', 'sense']) if (k in skill[part]) skill[part][k] = Array.isArray(set[k]) ? curve(skill.traits[part], ...set[k]) : set[k]; };
  const me = game.add({ id: 'bot', name: 'bot', kind: 'bot' }), foe = game.add({ id: 'foe', name: 'foe', kind: 'net' });
  game.spawn(me, { x: 0, y: 0, z: 0, yaw: 0 }); me.protect = 0;
  me.yaw = S.back ? Math.PI + rng.range(-0.3, 0.3) + Math.PI : rng.range(-0.35, 0.35);
  if (S.back) me.yaw = rng.range(-0.4, 0.4);
  me.slot = slot;
  const c = { rng, d, me, foe, world, dir: 1, flip: S.flip };
  const R = { first: Infinity, kill: Infinity, seen: Infinity, shots: 0, hits: 0, heads: 0, w: [], a: [], over: null, off: [], turn: Infinity };
  const tracks = new Tracks();

  // Kopf nur zum Zielwählen, im Takt des echten Kopfs
  let think = 0;
  bot.brain.update = (s, time) => {
    if (time >= think) {
      think = time + bot.skill.sense.think * bot.rng.range(0.8, 1.2);
      const k = bot.senses.list.get('foe'), old = bot.target;
      if (k && foe.alive && k.vis && k.spotted) { if (old !== k) { bot.target = k; bot.hands.newTarget(); } } else if (old && (!foe.alive || time - old.lastT > 1.6)) bot.target = null;
    }
    const k = bot.senses.list.get('foe');
    bot.watch = !bot.target && k && foe.alive && time - k.lastT < bot.skill.sense.memory && (time - k.hurtT < 1.2 || hyp2(k.x, k.z) < 16) ? k : null;
  };
  bot.motor.travel = () => {}; bot.fight.move = () => {};
  bot.hands.choose = () => slot;

  let t0 = Infinity, sawAt = -1;
  bus.on('shot', (e) => {
    if (e.id !== 'bot') return;
    R.shots++; if (R.first === Infinity) R.first = game.time - t0;
    bot.senses.hear(game.time, me, foe, 0, 0, 0, 0);
  });
  bus.on('hit', (e) => { if (e.from === 'bot' && e.to === 'foe') { R.hits++; if (e.head) R.heads++; foe.lastHit = game.time; } });
  bus.on('kill', (e) => { if (e.to === 'foe') R.kill = game.time - t0; });

  // Anlauf: Der Bot steht schon da, das Ziel gibt es noch nicht
  const dt = M.tick, warm = rng.range(0.3, 0.7), all = [me, foe], inputs = new Map();
  let vy = 0, vp = 0, vw = 0, t = -1, start = 0, u = null, best = 0;
  for (let n = 0; n < 128 * 40; n++) {
    if (t < 0 && game.time >= warm) {
      foe.s = newState(0, 0, -d); foe.s.time = game.time; foe.alive = true; foe.hp = 100; foe.protect = 0;
      start = game.time; t = 0; S.init?.(c);
      if (S.shoots) { t0 = start; shotAt(); }
    }
    if (foe.alive) {
      t = game.time - start;
      S.at(t, dt, c);
      foe.yaw = yawTo(-foe.s.x, -foe.s.z); // schaut zum Bot
      if (foe.hp < 100 && game.time - (foe.lastHit ?? 0) > game.rules.regenWait) foe.hp = Math.min(100, foe.hp + game.rules.regen * dt);
      if (S.shoots && t > c.next) shotAt();
    } else if (t >= 0) break;
    // Erster Moment, in dem man das Ziel sehen könnte
    if (t0 === Infinity && foe.alive) {
      const s = foe.s, off = Math.abs(wrap(yawTo(s.x, s.z) - bot.yaw)), ey = M.eye;
      if (off < bot.skill.sense.fov / 2 && (world.sees(0, ey, 0, s.x, s.y + s.h - 0.18, s.z) || world.sees(0, ey, 0, s.x, s.y + s.h / 2, s.z))) t0 = game.time;
    }
    tracks.record(game.time + dt, all);
    const y0 = me.yaw, p0 = me.pitch, inp = bot.tick(dt, game.time + dt, me, all, tracks);
    inp.f = inp.r = 0; inp.jump = inp.jumpTap = inp.slide = inp.hookTap = false;
    inputs.set('bot', inp);
    game.tick(dt, inputs); game.smooth(1);
    me.s.x = me.s.z = 0; me.s.y = 0; me.s.vx = me.s.vy = me.s.vz = 0; // der Rückstoß der Schrotflinte schiebt den Bot nicht weg

    // Maus: Tempo und Beschleunigung
    const wy = wrap(me.yaw - y0) / dt * Math.cos(me.pitch), wp = (me.pitch - p0) / dt, w = hyp2(wy, wp), acc = hyp2(wy - vy, wp - vp) / dt;
    if (foe.alive || R.kill < Infinity) { R.w.push(w / DEG); R.a.push(acc / DEG); }
    vy = wy; vp = wp; vw = w;
    if (foe.alive && t >= 0) {
      const s = foe.s, dx = s.x, dz = s.z, fl = hyp2(dx, dz), ey = wrap(yawTo(dx, dz) - me.yaw - me.w.ky), dd = hyp3(dx, s.y + 1 - M.eye, dz);
      const top = Math.atan2(s.y + HIT.headY + HIT.headR - M.eye, fl), low = Math.atan2(s.y + 0.1 - M.eye, fl), p = me.pitch + me.w.kp;
      const ep = p > top ? top - p : p < low ? low - p : 0, half = HIT.bodyR / dd;
      R.off.push(Math.max(0, hyp2(ey, ep) - 0) / half);
      if (S.shoots && R.turn === Infinity && Math.abs(ey) < 0.5) R.turn = game.time - t0;
      // Überschwinger beim ersten großen Weg zum Ziel
      if (!u && t0 < Infinity && w > 20 * DEG && Math.abs(ey) > 0.12) { u = { s: Math.sign(ey), a: Math.abs(ey), t: game.time }; }
      if (u && game.time - u.t < 0.9) { best = Math.max(best, -ey * u.s); R.over = { rel: best / u.a, half: best / half }; }
    }
    onTick?.({ bot, me, foe, t: game.time - t0, inp, game });
    if (t0 < Infinity && game.time - t0 > (S.limit?.(c) ?? limit)) break;
    if (t0 === Infinity && t > 4 && !S.back) break;
    if (scene === 'still' && t > 6) break;
  }
  game.dispose();
  return R;

  function shotAt() { // Das Ziel schießt den Bot an, damit er es merkt
    c.next = t + 0.7;
    bot.time = game.time; bot.me = me;
    bot.senses.hear(game.time, me, foe, foe.s.x || 0, M.eye, d, 62);
    if (bot.live) { bot.senses.hurt(game.time, me, foe, 21); bot.hands.aim.hurt(0.5); }
  }
}

export const quant = (list, q) => { if (!list.length) return NaN; const a = [...list].sort((x, y) => x - y), i = (a.length - 1) * q, k = Math.floor(i); return a[k] === a[Math.ceil(i)] ? a[k] : a[k] + (a[Math.ceil(i)] - a[k]) * (i - k); };

export function cell(o, n = 60, seed = 1) {
  const T = { first: [], kill: [], shots: 0, hits: 0, heads: 0, w: [], wMax: [], aMax: [], a: [], over: 0, overN: 0, overH: [], turn: [], fired: 0, n };
  for (let i = 0; i < n; i++) {
    const r = duel({ ...o, seed: seed * 7919 + i * 104729 + o.slot * 31 });
    T.first.push(r.first); T.kill.push(r.kill); T.shots += r.shots; T.hits += r.hits; T.heads += r.heads; T.turn.push(r.turn); if (r.shots) T.fired++;
    if (r.w.length) { T.wMax.push(Math.max(...r.w)); T.aMax.push(quant(r.a, 0.99)); for (let k = 0; k < r.w.length; k += 7) { T.w.push(r.w[k]); T.a.push(r.a[k]); } }
    if (r.over) { T.overN++; if (r.over.half > 0.35) T.over++; T.overH.push(r.over.rel); }
  }
  return T;
}

function table(rows) {
  const keys = [...new Set(rows.flatMap((r) => Object.keys(r)))], w = keys.map((k) => Math.max(k.length, ...rows.map((r) => String(r[k] ?? '').length)));
  const line = (f) => keys.map((k, i) => String(f(k)).padStart(w[i])).join('  ');
  console.log(line((k) => k)); for (const r of rows) console.log(line((k) => r[k] ?? ''));
}
const f2 = (x) => (x === Infinity ? '  – ' : Number.isNaN(x) ? '    ' : x.toFixed(2));
const pc = (a, b) => (b ? `${Math.round(100 * a / b)}%` : '–');

if (process.argv[1]?.endsWith('aimlab.mjs')) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1] ?? d; }, has = (k) => process.argv.includes('--' + k);
  const all = has('alles');
  const guns = arg('waffe', all ? 'ar,shotgun,sniper,rocket,melee' : 'ar').split(','), scenes = arg('ziel', Object.keys(SCENES).join(',')).split(',');
  const dists = arg('dist', all ? '6,15,30,50' : '15').split(',').map(Number), n = Number(arg('n', all ? 24 : 60)), seed = Number(arg('seed', 1));
  const set = Object.fromEntries(arg('set', '').split(',').filter(Boolean).map((x) => x.split('=')).map(([k, v]) => [k, Number(v)]));
  const levels = arg('stufe', DIFFICULTIES.map((x) => x.id).join(',')).split(',');
  const t0 = performance.now();
  let duels = 0;
  for (const gun of guns) {
    const rows = [], mouse = [];
    for (const scene of scenes) for (const d of gun === 'melee' ? [2, 6] : dists) {
      const row = { Ziel: scene, m: d }, mr = { Ziel: scene, m: d };
      for (const l of levels) {
        const L = levelOf(Number.isNaN(Number(l)) ? l : Number(l)), T = cell({ scene, d, slot: WEAPON[gun], level: L, set }, n, seed), k = l.slice(0, 4);
        duels += n;
        row[`${k} Schuss`] = f2(quant(T.first, 0.5));
        row[`${k} Kill`] = `${f2(quant(T.kill, 0.5))} (${f2(quant(T.kill, 0.1)).trim()}-${f2(quant(T.kill, 0.9)).trim()})`;
        row[`${k} Tr/Kopf`] = `${pc(T.hits, T.shots)} ${pc(T.heads, T.hits)}`;
        mr[`${k} max/typ °/s`] = `${quant(T.wMax, 0.5).toFixed(0)}/${quant(T.w, 0.5).toFixed(0)}`;
        mr[`${k} max/typ k°/s²`] = `${(quant(T.aMax, 0.5) / 1000).toFixed(1)}/${(quant(T.a, 0.5) / 1000).toFixed(1)}`;
        mr[`${k} drüber`] = `${pc(T.over, T.overN)} ${(100 * quant(T.overH, 0.8)).toFixed(0)}%`;
        if (SCENES[scene].back) mr[`${k} umgedreht`] = f2(quant(T.turn, 0.5));
      }
      rows.push(row); mouse.push(mr);
    }
    console.log(`\n${gun}: Zeit bis zum ersten Schuss, Zeit bis zum Kill (Median, 10 und 90 %), Trefferquote und Anteil Kopf`);
    table(rows);
    if (has('maus') || all) { console.log(`${gun}: Mausbewegung`); table(mouse); }
  }
  console.log(`${duels} Duelle in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
