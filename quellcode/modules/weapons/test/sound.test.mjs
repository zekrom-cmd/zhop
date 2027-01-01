// Klang-Maschine ohne Browser: node --test modules/weapons/test/sound.test.mjs
// Der nachgebaute AudioContext klingt nicht, merkt sich aber jeden Knoten, jede Verbindung und jede Zeit und ist so streng wie ein echter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSound } from '../sound/index.js';
import { TIMING, SKY, LOOK } from '../timing.js';
import { WEAPONS } from '../logic.js';
import { rng, norm, gain, env, perc, drive, peak } from '../sound/dsp.js';
import { newState, M } from '../../../js/move.js';
import { World } from '../../../js/world.js';
import { createKit } from '../../../js/mapkit.js';

/* ---------------------------------------------------------------- Nachbau */
const num = (x) => { if (typeof x !== 'number' || !Number.isFinite(x)) throw new TypeError(`ungültige Zahl: ${x}`); return x; };
class Param {
  constructor(v) { this.v = v; this.goal = v; this.log = []; }
  get value() { return this.v; }
  set value(x) { this.v = this.goal = num(x); }
  setTargetAtTime(x, t, tau) { num(t); if (num(tau) < 0) throw new RangeError('tau'); this.goal = num(x); this.log.push([x, t]); }
  setValueAtTime(x) { this.value = x; }
  cancelScheduledValues(t) { num(t); this.log.length = 0; }
}
class Knot {
  constructor(ctx, art) { this.ctx = ctx; this.art = art; this.to = new Set(); this.channelCount = 2; this.channelCountMode = 'max'; ctx.nodes.add(this); }
  connect(n) { if (!(n instanceof Knot)) throw new TypeError('kein Knoten'); this.to.add(n); return n; }
  disconnect() { this.to.clear(); this.ctx.nodes.delete(this); }
}
class Source extends Knot {
  constructor(ctx) { super(ctx, 'src'); this.playbackRate = new Param(1); this.loop = false; this.t0 = null; this.end = Infinity; this.onended = null; }
  start(t = 0, offset = 0) {
    if (this.t0 !== null) throw new Error('schon gestartet');
    if (num(t) < 0 || num(offset) < 0) throw new RangeError('Zeit');
    this.t0 = Math.max(t, this.ctx.currentTime);
    if (!this.loop) this.end = this.t0 + this.buffer.duration / this.playbackRate.value;
    this.info = read(this); // jetzt lesen, nach dem Ausklingen sind die Knoten getrennt
    this.ctx.played.push(this);
  }
  stop(t = 0) { if (this.t0 === null) throw new Error('nie gestartet'); this.end = Math.min(this.end, Math.max(num(t), this.ctx.currentTime)); }
}
class Context {
  constructor() {
    this.nodes = new Set(); this.played = []; this.currentTime = 0; this.sampleRate = 44100; this.state = 'running';
    this.destination = new Knot(this, 'ausgang'); this.listener = {};
    for (const k of ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ']) this.listener[k] = new Param(0);
  }
  make(art, params) { const n = new Knot(this, art); for (const k in params) n[k] = new Param(params[k]); return n; }
  createGain() { return this.make('gain', { gain: 1 }); }
  createBiquadFilter() { return this.make('filter', { frequency: 350, Q: 1, gain: 0 }); }
  createPanner() { return this.make('panner', { positionX: 0, positionY: 0, positionZ: 0 }); }
  createStereoPanner() { return this.make('stereo', { pan: 0 }); }
  createConvolver() { return this.make('hall', {}); }
  createWaveShaper() { return this.make('kennlinie', {}); }
  createDynamicsCompressor() { return this.make('kompressor', { threshold: -24, knee: 30, ratio: 12, attack: 0.003, release: 0.25 }); }
  createBufferSource() { return new Source(this); }
  createBuffer(n, length, rate) { const ch = Array.from({ length: n }, () => new Float32Array(length)); return { length, duration: length / rate, sampleRate: rate, numberOfChannels: n, getChannelData: (i) => ch[i], copyToChannel: (d, i) => ch[i].set(d) }; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
  advance(sec) {
    this.currentTime += sec;
    for (const s of this.played) if (s.end <= this.currentTime && !s.over) { s.over = true; s.onended?.(); }
  }
  linked() { let n = 0; for (const k of this.nodes) if (k.to.size) n++; return n; } // wie viele Knoten hängen noch am Netz?
  running() { return this.played.filter((s) => !s.over); }
}

// Alle Namen aus dem Bauplan: [Varianten, Lautstärke, Sekunden, Schleife, Vorlauf]. Der erste Wert im Puffer verrät später, welcher Klang es ist.
const NAMES = {
  'ar.shot': [5, 0.8, 0.6], 'shotgun.shot': [4, 1, 0.9], 'sniper.shot': [3, 1, 1.2], 'rocket.shot': [3, 0.8, 0.7], 'ar.far': [3, 0.6, 0.8], 'shotgun.far': [2, 0.7, 0.9], 'sniper.far': [3, 0.8, 1.4], 'rocket.far': [2, 0.6, 0.9],
  boom: [3, 1, 1.5], 'boom.far': [2, 0.8, 1.6], 'rocket.fly': [1, 0.4, 0, 1], 'melee.swing': [4, 0.5], 'melee.body': [3, 0.7], 'melee.metal': [3, 0.7], 'melee.stone': [2, 0.6], 'melee.wood': [2, 0.6],
  'ar.out': [1, 0.4], 'ar.in': [1, 0.4], 'ar.bolt': [1, 0.4], 'sniper.out': [1, 0.4], 'sniper.in': [1, 0.4], 'sniper.bolt': [2, 0.4, 0.6], 'sniper.slam': [1, 0.4], 'shotgun.pump': [2, 0.4], 'shotgun.roll': [1, 0.4], 'shotgun.shell': [4, 0.4], 'shotgun.rack': [1, 0.4],
  'rocket.open': [1, 0.4], 'rocket.in': [1, 0.4], 'rocket.close': [1, 0.4], 'ar.draw': [1, 0.4], 'shotgun.draw': [1, 0.4], 'sniper.draw': [1, 0.4], 'rocket.draw': [1, 0.4], 'melee.draw': [1, 0.4], 'gun.dry': [2, 0.4], 'gun.ads': [2, 0.2], 'scope.in': [1, 0.3], 'casing.brass': [5, 0.3], 'casing.shell': [3, 0.3],
  'step.stone': [6, 0.25], 'step.metal': [6, 0.25], 'step.wood': [5, 0.25], 'step.sand': [5, 0.25], jump: [3, 0.3], perfect: [1, 0.5], 'land.stone': [3, 0.4], 'land.metal': [3, 0.4], 'land.wood': [2, 0.4], 'land.sand': [2, 0.4], 'land.hard': [2, 0.6], 'slide.start': [2, 0.4], 'slide.stone': [1, 0.35, 0, 1], 'slide.metal': [1, 0.35, 0, 1],
  walljump: [3, 0.5], 'wallrun.start': [2, 0.35], 'wallrun.loop': [1, 0.25, 0, 1], mantle: [2, 0.35], 'hook.fire': [2, 0.5], 'hook.hit': [2, 0.5], 'hook.loop': [1, 0.3, 0, 1], 'hook.off': [2, 0.4], 'hook.miss': [1, 0.4], 'hook.no': [1, 0.3], pad: [2, 0.7], 'wind.loop': [1, 0.35, 0, 1], splash: [2, 0.6], spawn: [1, 0.4],
  'hit.body': [3, 0.55], 'hit.head': [2, 0.6], 'hit.kill': [1, 0.6], hurt: [3, 0.7], die: [1, 0.8], 'impact.stone': [4, 0.5], 'impact.metal': [5, 0.5], 'impact.wood': [3, 0.5], 'impact.sand': [3, 0.5], 'impact.body': [3, 0.5], ricochet: [4, 0.4], whizz: [4, 0.5],
  'surf.loop': [1, 0.3, 0, 1], 'surf.start': [2, 0.4], skim: [3, 0.5], ...Object.fromEntries([0, 1, 2, 3, 4].map((i) => ['look.' + i, [1, 0.4, LOOK.t]])),
  'sky.rise': [3, 0.5, 0.6], 'sky.burst': [4, 1, 2], 'sky.rain': [2, 0.5, 2], 'sky.crackle': [3, 0.5, 2],
  'musik.spiel.a': [1, 0.2, 8, 1], 'musik.spiel.b': [1, 0.4, 8, 1], 'musik.spiel.c': [1, 0.3, 8, 1], 'musik.spiel.glocke': [1, 0.3], 'musik.menu.a': [1, 0.2, 10, 1], 'musik.menu.b': [1, 0.2, 12, 1], 'ansage.moin': [1, 0.5, 1], 'ansage.kill': [2, 0.5, 1.5],
  'ui.hover': [1, 0.2], 'ui.click': [1, 0.3], 'ui.back': [1, 0.3], 'ui.start': [1, 0.4], 'ui.count': [1, 0.4], 'match.start': [1, 0.7], 'match.end': [1, 0.6], 'amb.harbour': [1, 0.12, 0, 1], 'amb.gull': [4, 0.12, 2], 'amb.horn': [2, 0.14, 4], 'amb.creak': [3, 0.09, 2],
  // Runde 3: Spielarten, Belohnungen, Leben auf der Karte
  'parcel.drop': [1, 0.5, 2], 'parcel.land': [2, 0.5], 'parcel.grab': [2, 0.5], 'parcel.tick': [2, 0.4, 0.15], 'parcel.hot': [2, 0.4, 0.15], 'parcel.lose': [1, 0.4], 'parcel.deliver': [2, 0.5, 0.8], 'parcel.mine': [1, 0.5, 1], 'parcel.burst': [2, 0.6, 0.8], 'parcel.wet': [1, 0.5],
  'ladder.up': [1, 0.5, 0.5], 'ladder.last': [1, 0.5, 1], 'ladder.down': [1, 0.4], deed: [2, 0.5, 0.5], 'ui.stamp': [4, 0.5, 0.15], 'ui.license': [1, 0.6, 1], 'flow.1': [1, 0.4, 0.5], 'flow.2': [1, 0.4, 0.5], 'flow.3': [1, 0.4, 0.6], 'flow.4': [1, 0.5, 1.2], 'flow.down': [1, 0.2], radar: [2, 0.5, 0.6],
  'course.start': [1, 0.5], 'course.checkpoint': [1, 0.5], 'course.finish': [1, 0.6, 1], 'course.record': [1, 0.6, 1.5], 'course.slow': [1, 0.4], 'course.fall': [1, 0.3], 'bird.hit': [2, 0.4, 0.5], 'bird.flee': [2, 0.4, 0.8], 'bird.drop': [1, 0.3], 'bird.splat': [2, 0.4], 'bird.miss': [1, 0.3],
  'hit.kill2': [1, 0.6, 0.5], 'hit.kill3': [1, 0.7, 0.7], 'sticker.metal': [2, 0.4], 'sticker.wood': [2, 0.4], 'sticker.stone': [2, 0.4], 'impact.water': [3, 0.4], 'amb.pool': [1, 0.12, 0, 1], 'amb.sparrow': [3, 0.1, 1], 'amb.open': [1, 0.1, 0, 1],
  // Silvester
  'eve.bang': [4, 0.1, 3], 'eve.crackle': [3, 0.1, 3], 'eve.tick': [11, 0.2, 1.5], 'year.horn': [5, 0.15, 8], 'year.bells': [1, 0.1, 0, 1], 'year.cheer': [1, 0.1, 7], ...Object.fromEntries(['neujahr', 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => [n > 0 ? `sag.n${n}` : 'sag.neujahr', [1, 0.6, n > 0 ? 1.1 : 2]])),
  // Runde 5: Heiße Kartoffel, Scheibenjagd
  'potato.light': [2, 0.5, 0.6], 'potato.pass': [3, 0.5, 0.35], 'potato.mine': [1, 0.5, 0.6], 'potato.free': [1, 0.5, 0.5], 'potato.tick': [4, 0.4, 0.14], 'potato.hot': [3, 0.4, 0.14], 'potato.fuse': [1, 0.3, 0, 1], 'potato.boom': [2, 0.6, 1.4],
  'target.hit': [4, 0.5, 0.34], 'target.bull': [2, 0.5, 0.45], 'target.air': [2, 0.4, 0.45], 'target.split': [1, 0.5, 0.9], 'target.next': [2, 0.5, 0.35], 'target.gold': [1, 0.6, 2.2], 'target.silber': [1, 0.6, 1.6], 'target.bronze': [1, 0.6, 1.2], 'target.record': [1, 0.6, 1.4],
  // Klänge an Orten, amb.pfeife ist erfunden und hat keine eigene Zeile
  'amb.neon': [1, 0.1, 0, 1], 'amb.fan': [1, 0.1, 0, 1], 'amb.fall': [1, 0.1, 0, 1], 'amb.train': [1, 0.3, 0, 1], 'amb.pfeife': [1, 0.1, 0, 1],
};
const KEYS = Object.keys(NAMES);
const kitchen = (names = NAMES, order = []) => ({
  list: () => Object.entries(names).map(([name, [n, gain, , loop, lead = 0]]) => ({ name, n, gain, loop: !!loop, lead, bus: name.startsWith('sag.') ? 'ansage' : /^musik|^ansage/.exec(name)?.[0] })),
  render(name, v) {
    order.push(name);
    const c = new Float32Array(Math.round((names[name]?.[2] || (names[name]?.[3] ? 2 : 0.3)) * 44100));
    c[0] = (KEYS.indexOf(name) + 1) / 1024; c[1] = v / 1024;
    return /shot$|harbour|wind/.test(name) ? [c, c.slice()] : [c];
  },
});

// Bus, der Fehler durchlässt, statt sie zu schlucken wie der echte
function createBus() {
  const map = new Map();
  return { on(t, fn) { map.set(t, [...(map.get(t) ?? []), fn]); return () => map.set(t, map.get(t).filter((f) => f !== fn)); }, emit(t, d) { for (const k of [t, '*']) for (const fn of map.get(k) ?? []) fn(d, t); }, types: () => [...map.keys()].filter((t) => map.get(t).length) };
}
const fighter = (id, x = 0, y = 0, z = 0, more = {}) => ({ id, kind: id === 'me' ? 'me' : 'bot', alive: true, slot: 0, ads: 0, yaw: 0, pitch: 0, s: Object.assign(newState(x, y, z), { ground: true, brush: { foot: 'stone' } }), w: { rockets: [] }, ...more });

async function setup({ names, order, ...more } = {}) {
  const bus = createBus(), ctx = new Context(), me = fighter('me'), all = [me];
  const S = createSound({ bus, me: () => T.me, context: ctx, recipes: kitchen(names, order), staff: {}, rnd: rng(7), eager: true, ...more });
  const T = {
    S, bus, ctx, me, all,
    frame(dt = 1 / 60) { ctx.advance(dt); S.update(dt, T.me, T.all); },
    run(sec, fn, dt = 1 / 60) { for (let t = 0; t < sec - 1e-9; t += dt) { fn?.(dt); T.frame(dt); } },
    // Was wurde seit dem letzten Aufruf gestartet?
    seen: 0,
    heard(like = /./) { const l = ctx.played.slice(T.seen); T.seen = ctx.played.length; return l.map((s) => s.info).filter((h) => like.test(h.name)); },
    walk(f, vx, vz, sec) { f.s.vx = vx; f.s.vz = vz; T.run(sec, (dt) => { f.s.x += vx * dt; f.s.z += vz * dt; }); f.s.vx = f.s.vz = 0; },
  };
  S.unlock();
  while (S.ready < 1) await new Promise((r) => setTimeout(r, 2));
  T.frame(); T.heard();
  return T;
}
// Geplantes geht erst kurz vor dem Einsatz hinaus. Lässt sec vergehen und sagt, was seit dem letzten heard() wirklich erklang. at = Sekunden ab jetzt
function out(T, sec, like = /./, fn, dt) { const t0 = T.ctx.currentTime; T.run(sec, fn, dt); return T.heard(like).filter((h) => h.src.end > h.src.t0).map((h) => Object.assign(h, { at: h.src.t0 - t0 })); }
// Aus der Quelle lesen, was man hören würde: Name, Variante, Zeit, Tempo, Lautstärke, Ortung
function read(src) {
  const d = src.buffer.getChannelData(0), h = { src, name: KEYS[Math.round(d[0] * 1024) - 1], v: Math.round(d[1] * 1024), t: src.t0, rate: src.playbackRate.value, gain: 1, where: 'stereo', lowpass: 0, first: [...src.to][0] };
  for (let n = src; n; n = n.art === 'src' || n.art === 'filter' ? [...n.to][0] : null) {
    if (n.art === 'filter') h.lowpass = n.frequency.value;
    if (n.art !== 'gain') continue;
    h.gain = n.gain.value; h.level = n.gain;
    for (const q of n.to) if (q.art === 'panner') { h.where = 'hrtf'; h.panner = q; } else if (q.art === 'stereo') { h.where = 'seite'; h.pan = q.pan.value; h.side = q.pan; }
  }
  return h;
}
const near = (a, b, eps, text) => assert.ok(Math.abs(a - b) <= eps, `${text ?? ''} ${a} statt ${b}`);
const shot = (id, o, rays = [], slot = 0, more = {}) => ({ id, slot, ox: o[0], oy: o[1], oz: o[2], rays: rays.map(([x, y, z, foot = 'stone']) => ({ x, y, z, nx: 0, ny: 1, nz: 0, foot })), ...more });

/* ------------------------------------------------------------------ Tests */
test('ohne AudioContext passiert nichts, und nichts geht kaputt', () => {
  const bus = createBus(), S = createSound({ bus, me: fighter('me') });
  S.unlock(); S.setVolume(0.5); S.setVolume(0.5, 'waffen'); S.listener(0, 0, 0, 0, 0); S.loops({ speed: 20 }); S.loops(); S.update(0.016, fighter('me'), []); S.play('ar.shot'); S.play('gibtsnicht', { pos: { x: 1, y: 1, z: 1 } });
  assert.equal(S.ready, 1); assert.deepEqual(bus.types(), []); S.dispose();
  createSound({}).dispose(); createSound().update(0.016, null, []);
});

test('rechnet das Wichtigste zuerst, Umgebung zuletzt', async () => {
  const order = [], T = await setup({ order }), first = (n) => order.indexOf(n);
  assert.equal(T.S.ready, 1);
  assert.equal(order.length, Object.values(NAMES).reduce((a, [n]) => a + n, 0) + 1); // plus Hall
  for (const n of ['ar.shot', 'hit.body', 'step.stone', 'ui.click', 'hurt']) assert.ok(first(n) < 20, n);
  assert.ok(first('jump') < 40 && first('amb.harbour') > first('hook.loop') && order.filter((n) => !/^(musik|ansage|sag)/.test(n)).at(-1).match(/^(sky|eve|year)/), 'Seltenes kommt nach dem Wichtigen');
  assert.ok(T.ctx.nodes.size && [...T.ctx.nodes].find((n) => n.art === 'hall').buffer.numberOfChannels === 2);
});

test('fehlende und kaputte Rezepte werden still übersprungen', async () => {
  const names = { 'ar.shot': [2, 1], 'hit.body': [1, 1] }, K = kitchen(names), warn = console.warn;
  console.warn = () => {};
  const T = await setup({ recipes: { list: K.list, render: (n, v) => { if (n === 'ar.shot' && v === 0) throw new Error('kaputt'); return K.render(n, v); } } });
  console.warn = warn;
  T.bus.emit('shot', shot('me', [0, 1.6, 0], [[0, 1, -9]])); T.bus.emit('shot', shot('me', [0, 1.6, 0])); T.bus.emit('boom', { id: 'me', x: 1, y: 1, z: 1 });
  assert.deepEqual(T.heard().map((h) => [h.name, h.v]), [['ar.shot', 1], ['ar.shot', 1]]);
});

test('jedes Ereignis geht durch, auch mit Lücken in den Daten', async () => {
  const T = await setup(), b = fighter('b', 5, 0, -5), n = { id: 'n', kind: 'net', s: { x: 9, y: 0, z: 3 } };
  let slot0 = 0; T.all.push(b, n);
  const moves = ['jump', 'perfect', 'land', 'slide', 'walljump', 'wallrun', 'wallrunEnd', 'hook', 'unhook', 'hookMiss', 'hookNo', 'mantle', 'pad', 'surf', 'surfEnd', 'skim', 'quatsch'];
  for (const id of ['me', 'b', 'n', 'fremd', undefined]) {
    for (let slot = -1; slot < 6; slot++) {
      T.bus.emit('shot', shot(id, [3, 1.6, -4], [[0, 1, 5], [2, 0, -9, 'metal'], [1, 0, -9, 'body'], [1, 30, -9, null]], slot));
      T.bus.emit('shot', { id, slot, ox: 0, oy: 1, oz: 0 }); T.bus.emit('swing', { id, slot, t: 0.5 }); T.bus.emit('switch', { id, slot, t: 0.3 }); T.bus.emit('dry', { id, slot, t: 0 }); T.bus.emit('inspect', { id, slot });
      for (const part of ['mag', 'open', 'shell', 'close', undefined, 'x']) for (const t of [1, undefined, NaN]) T.bus.emit('reload', { id, slot, t, part });
    }
    T.bus.emit('shot', shot(id, [1, 1, 1], [], 3, { n: 4, dx: 0, dy: 0, dz: -1, v: 46, life: 3.2 })); T.frame(); T.bus.emit('boom', { id, slot: 3, n: 4, x: 0, y: 0, z: -9, r: 5 }); T.bus.emit('boom', { id, slot: 3, n: 2e6 + slot0++, x: 0, y: 20, z: -9, foot: null }); T.bus.emit('boom', { id, sky: true });
    for (const what of moves) for (const v of [undefined, 0, 1, 20, { x: 1, y: 5, z: 2 }]) T.bus.emit('move', { id, what, v, x: 1, y: 0, z: 1, foot: what === 'land' ? 'lava' : 'metal' });
    T.bus.emit('move', { id, what: 'hook' }); T.bus.emit('move', { id }); T.bus.emit('splash', { id, x: 1, y: 0, z: 1 }); T.bus.emit('spawn', { id, x: 1, y: 0, z: 1 });
    for (const to of ['me', 'b', undefined]) { T.bus.emit('hit', { from: id, to, dmg: 20, head: true, slot: 0, x: 0, y: 0, z: 0 }); T.bus.emit('hit', { from: id, to }); T.bus.emit('hurt', { from: id, to, dmg: 20, hp: 5 }); T.bus.emit('hurt', { from: id, to }); T.bus.emit('kill', { from: id, to, slot: 0, x: 0, y: 0, z: 0 }); T.bus.emit('kill', { from: null, to }); }
    T.run(0.3);
  }
  for (const what of ['hover', 'click', 'back', 'start', 'count', 'x', undefined]) T.bus.emit('ui', { what });
  for (const what of ['get', 'pass', 'tick', 'boom', undefined]) for (const to of ['me', 'b', undefined]) { T.bus.emit('potato', { what, to }); T.bus.emit('potato', { what, to, from: 'me', x: 1, y: 1, z: 1, left: NaN }); T.frame(); }
  for (const what of ['hit', 'next', 'done', undefined]) { T.bus.emit('target', { what }); T.bus.emit('target', { what, n: NaN, of: 20, x: NaN, medal: 'blech', bull: true, air: true }); T.frame(); }
  for (const phase of ['play', 'end', undefined]) T.bus.emit('match', { phase });
  T.bus.emit('boom', { id: 'b', slot: 3 }); T.bus.emit('shot', shot('b', [NaN, 1, 1], [[1, 1, 1]])); T.bus.emit('shot', null);
  T.S.update(0.016, null, []); T.S.update(0, T.me, T.all); T.S.update(NaN, T.me, [{ id: 'leer' }, { id: 'kaputt', s: { x: NaN } }]); T.S.listener(NaN, 0, 0); T.S.listener(1, 2, 3, 0.5);
  assert.ok(T.heard().length > 80);
});

test('eigener Schuss sofort und in Stereo, fremder verortet, verzögert und überblendet', async () => {
  const T = await setup(), t = T.ctx.currentTime;
  T.bus.emit('shot', shot('me', [0, 1.62, 0]));
  const [own] = T.heard(/shot/);
  assert.equal(own.where, 'stereo'); near(own.t, t, 1e-6); near(own.gain, 0.8, 1e-6);
  const at = (d) => { T.run(2); T.heard(); T.bus.emit('shot', shot('b', [d, 1.62, 0])); const l = T.heard(/\.(shot|far)$/), t1 = T.ctx.currentTime; return Object.fromEntries(l.map((h) => [h.name, { ...h, late: h.t - t1 }])); };
  const a = at(10), b = at(34), c = at(60), d = at(118);
  assert.deepEqual([a, b, c, d].map((x) => Object.keys(x).join()), ['ar.shot', 'ar.shot,ar.far', 'ar.far', 'ar.far']);
  assert.equal(a['ar.shot'].where, 'hrtf'); near(a['ar.shot'].late, 0, 1e-6); near(b['ar.shot'].late, 34 / 343, 1e-3); near(c['ar.far'].late, 60 / 343, 1e-3);
  assert.equal(c['ar.far'].where, 'seite'); assert.ok(c['ar.far'].pan > 0.8); near(b['ar.shot'].panner.positionX.value, 34, 1e-6);
  assert.ok(a['ar.shot'].gain > b['ar.shot'].gain && c['ar.far'].gain > d['ar.far'].gain * 3, 'wird mit der Entfernung leiser');
  assert.ok(d['ar.far'].lowpass < 11000 && d['ar.far'].lowpass > 2000, 'fern fehlen die Höhen');
  assert.deepEqual(at(130), {});
  assert.equal(a['ar.shot'].first.channelCount, 1); assert.equal(a['ar.shot'].first.channelCountMode, 'explicit'); // auf Mono gemischt
});

test('verdeckte Klänge sind dumpfer und leiser', async () => {
  const get = async (occluded) => { const T = await setup({ occluded }); T.bus.emit('shot', shot('b', [0, 1.62, -12])); return T.heard(/shot/)[0]; };
  const free = await get(() => false), wall = await get(() => true), half = await get(() => 0.5);
  assert.ok(wall.gain < half.gain && half.gain < free.gain); assert.ok(wall.lowpass < 6000 && (free.lowpass === 0 || free.lowpass > 10000));
});

test('nie zweimal dieselbe Variante, Verstimmung höchstens 3 %', async () => {
  const T = await setup(), l = [];
  for (let i = 0; i < 120; i++) { T.bus.emit('shot', shot('me', [0, 1.62, 0])); T.run(0.1); }
  for (const h of T.heard(/ar\.shot/)) l.push(h);
  assert.equal(l.length, 120);
  for (let i = 1; i < l.length; i++) assert.notEqual(l[i].v, l[i - 1].v);
  assert.equal(new Set(l.map((h) => h.v)).size, 5);
  assert.ok(l.every((h) => Math.abs(h.rate - 1) <= 0.0301) && new Set(l.map((h) => h.rate)).size > 100);
});

test('Dauerfeuer klingt gleichmäßig, obwohl es im Takt der Bilder ankommt', async () => {
  const T = await setup(), rate = 0.091; let next = T.ctx.currentTime + 0.02, late = 0;
  T.run(3, () => { if (T.ctx.currentTime >= next) { next += rate; const t = T.ctx.currentTime; T.bus.emit('shot', shot('me', [0, 1.62, 0])); late = Math.max(late, T.ctx.played.at(-1).t0 - t); } });
  const t = T.heard(/ar\.shot/).map((h) => h.t), gaps = t.slice(1).map((x, i) => x - t[i]);
  assert.ok(gaps.slice(8).every((g) => Math.abs(g - rate) < 0.002), gaps.map((g) => g.toFixed(3)).join(' ')); assert.ok(late < 0.02);
});

test('höchstens 40 Stimmen, Wichtiges setzt sich durch', async () => {
  const T = await setup();
  for (let i = 0; i < 24; i++) T.all.push(fighter('b' + i, 3 + i * 2, 0, -4));
  let most = 0;
  T.run(2, () => {
    for (const f of T.all.slice(1)) {
      const { x, z } = f.s, at = { id: f.id, x, y: 0, z, foot: 'metal' };
      T.bus.emit('shot', shot(f.id, [x, 1.6, z], [[1, 0, 3], [2, 0, 5, 'metal']], 1)); T.bus.emit('move', { ...at, what: 'jump' }); T.bus.emit('boom', { ...at, slot: 3, n: 1 }); T.S.play('step.metal', { pos: f.s });
    }
    most = Math.max(most, T.S.voices.length); assert.ok(T.S.voices.length <= 40);
  });
  assert.equal(most, 40);
  T.heard(); T.bus.emit('hit', { from: 'me', to: 'b1', dmg: 20 }); T.bus.emit('shot', shot('me', [0, 1.62, 0]));
  assert.deepEqual(T.heard(/hit|shot/).map((h) => h.name), ['hit.body', 'ar.shot']);
  assert.ok(T.S.voices.filter((v) => v.name === 'shotgun.shot' && !v.own).length <= 6); assert.ok(T.S.voices.length <= 40);
});

test('keine Lecks: nach dem Ausklingen hängt nur noch die feste Kette', async () => {
  const T = await setup(); T.all.push(fighter('b', 6, 0, -6));
  T.run(1.5); const rest = T.ctx.linked();
  for (let i = 0; i < 40; i++) { for (const id of ['me', 'b']) { T.bus.emit('shot', shot(id, [1, 1.6, -3], [[0, 0, -9, 'metal']], i % 5)); T.bus.emit('reload', { id, slot: 1, t: 0.4, part: 'shell' }); T.bus.emit('move', { id, what: 'land', v: 9, x: 0, y: 0, z: 0, foot: 'wood' }); } T.run(0.05); }
  assert.ok(T.ctx.linked() > rest + 20);
  T.run(6, () => { for (const v of T.S.voices) if (v.kind.bus === 'umgebung') T.gull = true; });
  T.S.voices.filter((v) => v.kind.bus !== 'umgebung').forEach((v) => assert.fail(v.name));
  const amb = T.S.voices.reduce((a, v) => a + v.nodes.length, 0);
  assert.equal(T.ctx.linked() - amb, rest);
  T.S.dispose(); assert.equal(T.S.voices.length, 0);
});

test('Nachladen läuft nach Plan und bricht bei Wechsel, Tod, Schuss und Abpfiff ab', async () => {
  const T = await setup(), R = TIMING, load = (slot, t, part, sec = t + 0.1) => { T.heard(); T.bus.emit('reload', { id: 'me', slot, t, part }); return out(T, sec).map((h) => [h.name, +(h.at / t).toFixed(3)]); };
  assert.deepEqual(load(0, 1.55, 'mag'), [['ar.out', R.ar.mag.out], ['ar.in', R.ar.mag.in], ['ar.bolt', R.ar.mag.bolt]]); assert.deepEqual(load(2, 1.95, 'mag'), [['sniper.out', R.sniper.mag.out], ['sniper.in', R.sniper.mag.in], ['sniper.slam', R.sniper.mag.bolt]]);
  assert.deepEqual(load(1, 0.36, 'shell'), [['shotgun.shell', R.shotgun.shell.in]]); assert.deepEqual(load(1, 0.24, 'close'), [['shotgun.rack', R.shotgun.close.rack]]); assert.deepEqual(load(1, 0.28, 'open'), [['shotgun.roll', R.shotgun.open.roll]]);
  assert.deepEqual(load(3, 1.85, 'mag'), [['rocket.open', R.rocket.mag.open], ['rocket.in', R.rocket.mag.in], ['rocket.close', R.rocket.mag.close]]);
  // Abbruch nach sec: Was schon klang, klang, der Rest kommt nie. Auch nicht, was schon an der Audio-Uhr hängt (die Patrone nach 0,2 s)
  const cut = (slot, t, part, sec, type, e) => { T.heard(); T.bus.emit('reload', { id: 'me', slot, t, part }); T.run(sec); T.bus.emit(type, e); return names(out(T, 2.5, /^(ar|sniper|shotgun|rocket)\.(out|in|bolt|slam|shell|rack|open|close)$/)); };
  assert.deepEqual(cut(0, 1.55, 'mag', 0.5, 'switch', { id: 'me', slot: 2, t: 0.4 }), ['ar.out']); assert.deepEqual(cut(2, 1.95, 'mag', 1.1, 'kill', { from: 'b', to: 'me', slot: 0 }), ['sniper.out', 'sniper.in']);
  assert.deepEqual(cut(1, 0.36, 'shell', 0.2, 'reload', { id: 'me', slot: 1, t: 0.24, part: 'close' }), ['shotgun.rack'], 'Klick bricht ab: die Patrone kommt nicht mehr hinein');
  assert.deepEqual(cut(3, 1.85, 'mag', 0.3, 'shot', shot('me', [0, 1.6, 0], [], 3)), ['rocket.open']); assert.deepEqual(cut(0, 1.55, 'mag', 0.1, 'match', { phase: 'end' }), []);
});

test('Pumpen und Repetieren nach dem Schuss, fremdes Nachladen läuft mit', async () => {
  const T = await setup(), b = fighter('b', 4, 0, 0); T.all.push(b); T.frame(); T.heard();
  for (const [slot, name, at] of [[1, 'shotgun.pump', TIMING.shotgun.cycle.at], [2, 'sniper.bolt', TIMING.sniper.cycle.at]]) { T.bus.emit('shot', shot('me', [0, 1.6, 0], [], slot)); const [h, ...more] = out(T, 1.2, new RegExp(name)); near(h.at, at, 1e-6); assert.equal(more.length, 0); }
  T.bus.emit('reload', { id: 'b', slot: 0, t: 1.55, part: 'mag' }); T.run(0.78);
  const h = T.heard(/ar\.in/)[0]; assert.equal(h.where, 'seite'); const pan = h.side.goal;
  b.s.x = -4; T.frame(); assert.ok(pan > 0.5 && h.side.goal < -0.5, 'der Klang geht mit dem Kämpfer mit');
  T.run(2); T.heard(); T.bus.emit('reload', { id: 'b', slot: 0, t: 1.55, part: 'mag' }); T.run(0.5); assert.equal(T.heard(/^ar/).length, 1); T.all.pop(); assert.equal(out(T, 3, /^ar/).length, 0, 'wer weg ist, lädt nicht zu Ende');
  T.all.push(b); T.frame(); b.s.x = 60; T.heard(); T.bus.emit('reload', { id: 'b', slot: 0, t: 1.55, part: 'mag' }); assert.equal(out(T, 2, /^ar/).length, 0);
});

/* Das Spiel im Kleinen: 128 Schritte je Sekunde, egal wie viele Bilder. slow = Tempo, halt = Pause */
function playing(T, { slow = 1, halt = false } = {}) {
  const G = { slow, halt, rest: 0, step(dt) { if (G.halt) return; for (G.rest += dt * G.slow; G.rest >= 1 / 128; G.rest -= 1 / 128) for (const f of T.all) if (f.kind !== 'net') f.s.time += 1 / 128; } };
  return G;
}
const MAG = { id: 'me', slot: 0, t: 1.55, part: 'mag' }, BEATS = ['out', 'in', 'bolt'].map((k) => TIMING.ar.mag[k] * 1.55);
test('Geplantes sitzt bei 20, 30, 60, 144 und 240 Bildern auf die Millisekunde, und keins fehlt', async () => {
  for (const fps of [20, 30, 60, 144, 240]) {
    const T = await setup(), G = playing(T); T.run(1, G.step, 1 / fps);
    for (let i = 0; i < 6; i++) { T.run(0.1 + i * 0.013, G.step, 1 / fps); T.heard(); T.bus.emit('reload', MAG); const l = out(T, 1.6, /^ar\./, G.step, 1 / fps); assert.deepEqual(names(l), ['ar.out', 'ar.in', 'ar.bolt'], fps); l.forEach((h, k) => near(h.at, BEATS[k], 0.001, `${fps} Bilder, ${h.name}`)); }
    T.heard(); T.bus.emit('dry', { id: 'me' }); near(T.heard(/dry/)[0].t, T.ctx.currentTime, 1e-9, 'Sofortiges kommt sofort'); T.bus.emit('switch', { id: 'me', slot: 1, t: 0.4 }); near(T.heard(/draw/)[0].t, T.ctx.currentTime, 1e-9);
  }
});
test('Pause mitten im Nachladen: Im Menü klickt nichts, danach geht es weiter, wo es war', async () => {
  for (const fps of [30, 60, 240]) for (const at of [0.4, 0.7, 0.74, 1.2]) {
    const T = await setup(), G = playing(T), b = fighter('b', 4, 0, 0), n = { id: 'n', kind: 'net', alive: true, slot: 0, s: { x: -4, y: 0, z: 0, vx: 0, vz: 0, time: 3 } }, say = `${fps} Bilder, Pause nach ${at} s`; T.all.push(b, n); T.run(1, G.step, 1 / fps); T.heard();
    const t0 = T.ctx.currentTime; for (const id of ['me', 'b', 'n']) T.bus.emit('reload', { ...MAG, id }); T.bus.emit('shot', shot('me', [0, 1.6, 0])); T.bus.emit('reload', MAG); T.run(at, G.step, 1 / fps); const t1 = T.ctx.currentTime;
    G.halt = true; T.run(4, G.step, 1 / fps); G.halt = false; const t2 = T.ctx.currentTime; T.run(2, G.step, 1 / fps);
    const all = T.heard(/^(ar\.(out|in|bolt)|casing)/).filter((h) => h.src.end > h.src.t0), of = (id) => all.filter((h) => h.name !== 'casing.brass' && (id === 'me' ? h.where === 'stereo' : id === 'b' ? h.pan > 0 : h.pan < 0)); assert.ok(all.every((h) => h.t < t1 + 0.07 || h.t >= t2 || h.pan < 0), `${say}: Stille im Menü`);
    for (const id of ['me', 'b']) { const l = of(id); assert.deepEqual(names(l), ['ar.out', 'ar.in', 'ar.bolt'], `${say}, ${id}`); l.forEach((h, k) => near(h.t - t0 - (h.t > t2 ? t2 - t1 : 0), BEATS[k], 0.003, `${say}, ${id}, ${h.name}`)); }
    assert.equal(all.filter((h) => h.name === 'casing.brass').length, 1, say); of('n').forEach((h, k) => near(h.t - t0, BEATS[k], 0.001, 'im Netz gibt es keine Pause'));
  }
});
test('Pause wie am Schießstand: Solange niemand gezeigt wird, steht alles, und wer das Bild verlässt, lädt nicht zu Ende', async () => {
  for (const clock of [true, false]) { // auch ohne laufende s.time
    const T = await setup(), G = playing(T), step = clock ? G.step : null, all = T.all, me = T.me; T.run(1, step); T.heard(); const t0 = T.ctx.currentTime; T.bus.emit('reload', MAG); T.run(0.7, step); const t1 = T.ctx.currentTime; for (let i = 0; i < 30; i++) { T.ctx.advance(0.16); T.S.update(0.1, null, []); } const t2 = T.ctx.currentTime;
    const l = [...T.heard(/^ar/), ...out(T, 2, /^ar/, step)].filter((h) => h.src.end > h.src.t0); assert.deepEqual(names(l), ['ar.out', 'ar.in', 'ar.bolt']); assert.ok(l[1].t >= t2); l.forEach((h, i) => near(h.t - t0 - (i ? t2 - t1 : 0), BEATS[i], 0.003)); assert.equal(T.me, me); assert.equal(T.all, all);
    T.bus.emit('reload', MAG); T.run(0.3, step); T.S.forget(); T.heard(); assert.deepEqual(names(out(T, 2, /^ar/, step)), [], 'forget() räumt alles Wartende weg');
  }
});
test('Pause: Wer währenddessen stirbt, wechselt oder neu anfängt, hört vom Alten nichts mehr', async () => {
  for (const go of [(T) => T.bus.emit('switch', { id: 'me', slot: 0, t: 0.4 }), (T) => T.bus.emit('kill', { from: 'b', to: 'me' }), (T) => T.bus.emit('match', { phase: 'play', left: 300 }), (T) => T.S.setWorld({ map: { id: 'kran' } }), (T) => { T.all = [replay('r:b', 0, 0)]; T.me = null; T.frame(); T.all = [T.old]; T.me = T.old; }]) {
    const T = await setup(), G = playing(T); T.old = T.me; T.run(1, G.step); T.heard(); T.bus.emit('reload', MAG); T.run(0.3, G.step); assert.equal(T.heard(/^ar/).length, 1); G.halt = true; T.run(1, G.step); go(T); G.halt = false; assert.deepEqual(names(out(T, 3, /^ar\.(out|in|bolt)/, G.step)), []);
  }
});
test('Ruckler: Hängt das Bild, wartet auch der Ton, und zu spät kommt er lieber gar nicht', async () => {
  const T = await setup(), G = playing(T); T.run(1, G.step); T.heard(); T.bus.emit('reload', MAG); T.run(0.4, G.step); T.ctx.advance(0.5); G.step(0.1); T.S.update(0.1, T.me, T.all); // ein halbe Sekunde Stillstand, das Spiel holt davon nur 0,1 s auf
  const l = out(T, 2, /^ar/, G.step); near(l.at(-2).at, BEATS[1] - 0.5, 0.012); near(l.at(-1).at, BEATS[2] - 0.5, 0.012);
  const N = await setup(); N.heard(); N.bus.emit('reload', MAG); N.run(0.3); N.ctx.advance(1.3); assert.deepEqual(names(out(N, 1, /^ar/)), ['ar.out'], 'eine Sekunde verschlafen: kein Klicken im Nachhinein'); assert.equal(N.S.voices.filter((v) => /^ar/.test(v.name)).length, 0);
});
test('Ohne update(): Die alte Schnittstelle hört alles, und ganz ohne Bilder bleibt nichts hängen', async () => {
  const T = await setup(); T.ctx.advance(1); const t0 = T.ctx.currentTime; T.heard(); T.bus.emit('reload', MAG); const l = T.heard(/^ar/); assert.deepEqual(names(l), ['ar.out', 'ar.in', 'ar.bolt'], 'zeichnet niemand, geht alles sofort hinaus'); l.forEach((h, i) => near(h.t - t0, BEATS[i], 1e-6)); T.bus.emit('switch', { id: 'me', slot: 0, t: 0.4 }); assert.ok(l.every((h) => h.src.end <= h.src.t0));
  T.heard(); for (let i = 0; i < 6; i++) { T.ctx.advance(1 / 60); T.S.loops(); } T.heard(); const t1 = T.ctx.currentTime; T.bus.emit('reload', MAG); assert.equal(T.heard(/^ar/).length, 0); for (let i = 0; i < 100; i++) { T.ctx.advance(1 / 60); T.S.loops(); } const m = T.heard(/^ar/); assert.deepEqual(names(m), ['ar.out', 'ar.in', 'ar.bolt']); m.forEach((h, i) => near(h.t - t1, BEATS[i], 0.001));
});

test('Treffer: einer pro Bild, Kopf sticht, Serien steigen', async () => {
  const T = await setup(), hit = (more) => T.bus.emit('hit', { from: 'me', to: 'b', dmg: 20, ...more });
  hit(); hit(); hit({ head: true }); hit();
  const l = T.heard(/hit/); assert.deepEqual(l.map((h) => h.name), ['hit.body', 'hit.head']); assert.ok(l[0].src.end <= l[0].src.t0);
  T.frame(); hit(); assert.equal(T.heard(/hit\.body/).length, 1);
  T.frame(); hit({ from: 'b', to: 'me' }); hit({ to: 'me' }); assert.equal(T.heard().length, 0, 'an mir macht das hurt');
  T.bus.emit('hurt', { from: 'b', to: 'me', dmg: 30 }); assert.deepEqual(T.heard().map((h) => h.name), ['hurt']);
  const kill = () => { T.bus.emit('kill', { from: 'me', to: 'b' }); return T.heard(/kill/)[0].rate; };
  const r = [kill()]; T.run(1); r.push(kill()); T.run(3); r.push(kill()); T.run(4.5); r.push(kill());
  assert.ok(r[0] === 1 && r[1] > r[0] && r[2] > r[1] && r[3] === 1, r.join());
  T.bus.emit('kill', { from: 'b', to: 'me' }); assert.deepEqual(T.heard().map((h) => h.name), ['die']);
  T.bus.emit('kill', { from: 'b', to: 'c' }); assert.equal(T.heard().length, 0);
});

test('perfekte Hops klettern die Tonleiter hoch und bleiben gleich laut', async () => {
  const T = await setup(), r = [];
  for (let v = 1; v <= 14; v++) {
    T.bus.emit('move', { id: 'me', what: v % 3 ? 'perfect' : 'skim', v, x: 0, y: 0, z: 0, foot: 'stone' }); const [h] = T.heard(/perfect/); r.push(h.rate); T.run(0.7); T.heard();
    near(h.gain / 0.375, h.rate ** 0.25, 1e-6, 'schneller abgespielt ist der Ton kürzer, das gleicht die Lautstärke aus (gemessen)');
  }
  for (let i = 1; i < 9; i++) assert.ok(r[i] > r[i - 1]);
  assert.ok(r.every((x) => Math.abs(12 * Math.log2(x) - Math.round(12 * Math.log2(x))) < 1e-6 && x <= 3.01)); assert.notEqual(r[12], r[13]);
});

test('Schritte: alle 2,3 m, bei Tempo weiter, Wand und Untergrund stimmen, Slide schweigt', async () => {
  const T = await setup(), b = fighter('b', 3, 0, -3); T.all.push(b); T.frame(); T.heard();
  T.walk(T.me, 9.6, 0, 2.4); // rund 23 m
  const own = T.heard(/step/); assert.ok(own.length >= 9 && own.length <= 11, `${own.length}`); assert.ok(own.every((h) => h.name === 'step.stone' && h.where === 'seite' && Math.abs(h.pan) < 0.2));
  T.me.s.x = 0; T.me.s.brush = { foot: 'metal' }; T.run(0.1); T.walk(T.me, 0, -20, 2); const fast = T.heard(/step/); assert.ok(fast.length >= 10 && fast.length <= 14, `${fast.length}`); assert.ok(fast.every((h) => h.name === 'step.metal'));
  T.me.s.z = 0; T.run(0.1); T.me.s.sliding = true; T.heard(); T.walk(T.me, 12, 0, 1); assert.deepEqual([...new Set(T.heard().map((h) => h.name))].filter((n) => !n.startsWith('amb')), ['slide.metal']);
  T.me.s.x = 0; T.me.s.sliding = false; T.run(0.2); T.me.s.ground = false; T.heard(); T.walk(T.me, 9, 0, 1); assert.equal(T.heard(/step/).length, 0, 'in der Luft');
  T.me.s.x = 0; T.run(0.1); T.me.s.run = { x: 1, z: 0, side: 1 }; T.me.s.wall = { brush: { foot: 'wood' } }; T.heard(); T.walk(T.me, 0, -11, 1);
  const wall = T.heard(/step/); assert.ok(wall.length >= 5 && wall.every((h) => h.name === 'step.wood' && h.pan < 0), `${wall.length}`);
  T.me.s = fighter('me').s; T.run(0.1); T.heard(); T.walk(b, 0, -9, 1); const foe = T.heard(/step/); assert.ok(foe.length >= 3 && foe.every((h) => h.where === 'hrtf'));
  b.s.x = 40; T.run(0.1); T.walk(b, 0, 9, 1); assert.equal(T.heard(/step/).length, 0, 'zu weit weg');
});

test('Netz-Kämpfer ohne Angabe zum Boden: Schritte beim Laufen und auf Rampen, nicht im Sprung', async () => {
  const T = await setup(), n = { id: 'n', kind: 'net', alive: true, s: { x: 2, y: 0, z: -2 } }; T.all.push(n); T.run(0.3); T.heard();
  T.run(1, (dt) => { n.s.x += 9 * dt; }); assert.ok(T.heard(/step/).length >= 3);
  T.run(1, (dt) => { n.s.x -= 9 * dt; n.s.y += 3.5 * dt; }); assert.ok(T.heard(/step/).length >= 3, 'Rampe');
  let vy = 8.7; T.run(0.68, (dt) => { n.s.x += 9 * dt; vy -= 25 * dt; n.s.y += vy * dt; }); assert.ok(T.heard(/step/).length <= 1, 'Sprung');
});

test('Kugel knapp am Kopf vorbei: richtige Seite, und sie fliegt hörbar vorbei statt stehenzubleiben', async () => {
  const T = await setup(), whizz = (o, r) => { T.run(0.5); T.heard(); T.bus.emit('shot', shot('b', o, [r])); return T.heard(/whizz/)[0]; };
  const left = whizz([-1, 1.7, -20], [-1, 1.7, 30]), right = whizz([0.8, 1.7, -20], [0.8, 1.7, 30]);
  assert.ok(left.where === 'seite' && left.pan < -0.5 && right.pan > 0.5); near(left.t, T.ctx.currentTime, 1);
  assert.notEqual(left.first.channelCountMode, 'explicit', 'bleibt Stereo');
  for (let i = 0; i < 6; i++) { assert.equal(whizz([-20, 1.7, -0.8], [30, 1.7, -0.8]).v % 2, 0, 'von links nach rechts'); assert.equal(whizz([20, 1.7, -0.8], [-30, 1.7, -0.8]).v % 2, 1, 'von rechts nach links'); }
  assert.equal(whizz([-3, 1.7, -20], [-3, 1.7, 30]), undefined, 'zu weit daneben'); assert.equal(whizz([0, 1.7, -20], [0.2, 1.6, -0.3, 'body']), undefined, 'getroffen statt vorbei');
  assert.equal(whizz([1, 1.7, -20], [1, 1.7, -8]), undefined, 'schlägt vor mir ein'); assert.equal(whizz([1, 1.7, 1], [1, 1.7, 30]), undefined, 'Schütze steht neben mir');
  T.run(1); T.heard(); T.bus.emit('shot', shot('me', [0, 1.6, 0], [[0.5, 1.6, -30]])); assert.equal(T.heard(/whizz/).length, 0);
});

test('Einschläge: höchstens drei pro Schrotschuss, Himmel und ich selbst zählen nicht', async () => {
  const T = await setup(), rays = Array.from({ length: 10 }, (_, i) => [i * 0.2, 1, -9, 'metal']);
  T.bus.emit('shot', shot('me', [0, 1.6, 0], rays, 1)); assert.equal(T.heard(/impact/).length, 3); T.run(1); T.heard();
  T.bus.emit('shot', shot('me', [0, 1.6, 0], [[0, 9, -90, null]])); T.bus.emit('shot', shot('b', [0, 1.6, -9], [[0, 1.2, -0.3, 'body']])); assert.equal(T.heard(/impact/).length, 0);
  let ping = 0; for (let i = 0; i < 300; i++) { T.bus.emit('shot', shot('me', [0, 1.6, 0], [[0, 1, -9, 'stone']])); T.run(0.1); } ping = T.heard(/ricochet/).length; assert.ok(ping > 25 && ping < 70, `${ping} von 300`);
  T.bus.emit('shot', shot('me', [0, 1.6, 0], [[0, 1, -1, 'metal']], 4)); assert.deepEqual(T.heard().map((h) => h.name).filter((n) => /melee|impact/.test(n)), ['melee.metal']);
});

test('Rakete: Zischen fliegt mit, bis boom mit derselben Nummer kommt', async () => {
  const T = await setup(), n = { id: 'n', kind: 'net', alive: true, s: newState(0, 0, -30) }, fire = (id, k) => T.bus.emit('shot', shot(id, [0, 1.62, -30], [], 3, { n: k, dx: 0, dy: 0, dz: 1, v: 46, life: 3.2 }));
  T.all.push(n, fighter('b', 0, 0, -30)); T.frame(); T.heard(); fire('n', 7); T.frame();
  const h = T.heard(/fly/)[0]; assert.ok(h.src.loop && h.where === 'hrtf'); assert.ok(h.src.playbackRate.goal > 1.08, 'kommt näher, klingt höher');
  T.run(0.4); near(h.panner.positionZ.value, -30 + 46 * 0.42, 1.5); T.bus.emit('boom', { id: 'n', slot: 3, n: 6, x: 0, y: 0, z: 0 }); T.frame(); assert.equal(h.src.end, Infinity);
  T.run(0.5); assert.ok(h.src.playbackRate.goal < 0.92, 'entfernt sich, klingt tiefer'); T.bus.emit('boom', { id: 'n', slot: 3, n: 7, x: 0, y: 1, z: 12 }); assert.ok(h.src.end < T.ctx.currentTime + 0.6);
  assert.ok(T.heard(/boom/).length); fire('n', 8); T.frame(); const lost = T.heard(/fly/)[0]; T.run(3.8); assert.ok(lost.src.over, 'ohne boom endet sie mit life');
  T.all[2].w.rockets = [{ n: 1, x: 5, y: 1, z: -3 }]; fire('b', 1); T.frame(); const real = T.heard(/fly/)[0]; near(real.panner.positionX.value, 5, 1e-6, 'Bots kennen den echten Ort'); T.all[2].w.rockets = []; T.run(0.5); assert.ok(real.src.over);
});

test('Schleifen: Wind ab 12 m/s, weich ein und aus, alte Schnittstelle geht weiter', async () => {
  const T = await setup(); T.me.s.ground = false; T.walk(T.me, 11, 0, 0.5); assert.equal(T.heard(/wind/).length, 0);
  T.me.s.x = 0; T.frame(); T.me.s.vx = 26; T.run(0.5, (dt) => { T.me.s.x += 26 * dt; }); const w = T.heard(/wind/)[0]; assert.ok(w.src.loop && w.gain === 0 && w.level.goal > 0.15 && w.src.playbackRate.goal > 1.1);
  T.run(0.5); assert.equal(w.level.goal, 0, 'Pause: Tempo steht noch da, aber nichts bewegt sich'); T.run(2); assert.ok(w.src.over);
  const U = await setup(), go = (sec, sliding, vx) => { for (let i = 0; i < sec * 60; i++) { U.me.s.vx = vx; U.me.s.x += vx / 60; U.me.s.sliding = sliding; U.me.s.hook = sliding ? {} : null; U.ctx.advance(1 / 60); U.S.listener(0, 1, 0, 0); U.S.loops(); } }; U.ctx.advance(1);
  go(0.5, true, 15); const l = U.heard(/loop|slide/); assert.deepEqual(l.map((h) => h.name).sort(), ['hook.loop', 'slide.stone', 'wind.loop']); go(1, false, 9); assert.ok(l.every((h) => h.src.over)); assert.ok(U.heard(/step/).length >= 3, 'eigene Schritte hört man auch so');
});

test('Zielen, Oberfläche, Runde, Lautstärke, Ducken', async () => {
  const T = await setup(); T.me.slot = 2;
  T.run(0.2, () => { T.me.ads = Math.min(1, T.me.ads + 0.1); }); assert.deepEqual(T.heard(/ads|scope/).map((h) => h.name), ['gun.ads', 'scope.in']); T.run(0.3); assert.equal(T.heard(/ads|scope/).length, 0);
  for (const what of ['hover', 'click', 'back', 'start', 'count']) T.bus.emit('ui', { what }); assert.equal(T.heard(/ui/).length, 5);
  T.bus.emit('match', { phase: 'play' }); T.bus.emit('match', { phase: 'end' }); const me = T.me; T.me = null; T.all = [fighter('b', 9)]; T.bus.emit('match', { phase: 'play' }); T.frame(); T.bus.emit('match', { phase: 'end' }); assert.deepEqual(T.heard(/match/).map((h) => h.name), ['match.start', 'match.end'], 'im Menü läutet niemand'); T.me = me; T.all = [me]; T.bus.emit('match', { phase: 'play' }); T.frame(); T.heard();
  const lane = (n) => { T.S.play(n); return [...T.ctx.played.at(-1).to][0]; }, out = [...T.ctx.nodes].find((n) => n.to.has(T.ctx.destination)); // Lautstärke der Stimme -> Bus -> Ducken
  T.S.setVolume(0.5); near(out.gain.goal, 0.25, 1e-9); T.S.setVolume(9); assert.equal(out.gain.goal, 1); T.S.setVolume(0.5, 'waffen'); T.S.setVolume(NaN); T.S.setVolume(1, 'gibtsnicht');
  const bus = (n) => [...lane(n).to].find((q) => q.art === 'gain' && [...q.to].some((r) => r.art === 'gain')); near(bus('ar.shot').gain.goal, 0.25, 1e-9); assert.equal(bus('hit.body').gain.goal, 1);
  const ducks = ['step.stone', 'amb.creak', 'hit.body'].map((n) => [...bus(n).to][0].gain); T.S.update(0.016, T.me, T.all); T.bus.emit('shot', shot('me', [0, 1.6, 0]));
  assert.ok(ducks[0].log[0][0] < 0.9 && ducks[0].log[0][0] > 0.8 && ducks[1].log[0][0] < 0.7 && ducks[0].log[1][0] === 1, 'Schritte nur einen Hauch, die Umgebung deutlich'); assert.equal(ducks[2].log.length, 0, 'Treffer werden nie geduckt');
});

test('Vorlauf: der Schlag im Klang sitzt auf dem Bild, nicht der Anfang', async () => {
  const names = { ...NAMES, 'ar.out': [1, 0.4, 0.3, 0, 0.05], 'ar.in': [1, 0.4, 0.3, 0, 0.1], 'shotgun.pump': [2, 0.4, 0.3, 0, 0.04], 'rocket.open': [1, 0.4, 0.3, 0, 0.5] }, T = await setup({ names });
  T.bus.emit('reload', { id: 'me', slot: 0, t: 1.55, part: 'mag' }); const l = out(T, 1.6);
  near(l[0].at, TIMING.ar.mag.out * 1.55 - 0.05, 1e-6); near(l[1].at, TIMING.ar.mag.in * 1.55 - 0.1, 1e-6); near(l[2].at, TIMING.ar.mag.bolt * 1.55, 1e-6);
  T.bus.emit('shot', shot('me', [0, 1.6, 0], [], 1)); near(out(T, 0.5, /pump/)[0].at, TIMING.shotgun.cycle.at - 0.04, 1e-6);
  T.bus.emit('reload', { id: 'me', slot: 3, t: 1, part: 'mag' }); near(T.heard(/rocket\.open/)[0].t, T.ctx.currentTime, 1e-6, 'mehr Vorlauf als Zeit: sofort');
});

test('Kutter: jede Patrone klickt höher, je voller das Rohr', async () => {
  const T = await setup(), load = (id) => { T.heard(); T.bus.emit('reload', { id, slot: 1, t: 0.36, part: 'shell' }); const [h] = out(T, 0.4, /shell/); return h.v * 1.7 + 12 * Math.log2(h.rate); }, open = () => { T.bus.emit('reload', { id: 'n', slot: 1, t: 0.28, part: 'open' }); T.run(0.4); }, mag = WEAPONS[1].mag;
  const up = (l) => l.slice(1).forEach((x, i) => assert.ok(x > l[i] + 0.4, l.map((y) => y.toFixed(1)).join(' ')));
  T.me.w.ammo = [28, 0, 5, 1]; const l = []; for (let n = 0; n < mag; n++) { T.me.w.ammo[1] = n; l.push(load('me')); } up(l);
  T.me.w.ammo[1] = 4; near(load('me'), l[4], 0.6, 'nachladen mitten im Magazin fängt mitten in der Leiter an'); T.run(1);
  T.all.push({ id: 'n', kind: 'net', s: { x: 2, y: 0, z: 0 } }); T.frame(); open();
  const q = []; for (let i = 0; i < 4; i++) q.push(load('n')); up(q);
  open(); near(load('n'), q[0], 0.6, 'neu geöffnet zählt von vorn');
});

test('Haken: der Einschlag ist auch am Ende der Reichweite zu hören', async () => {
  const T = await setup(), hit = (d) => { T.run(1); T.heard(); T.bus.emit('move', { id: 'me', what: 'hook', v: { x: 0, y: 1.62, z: -d }, x: 0, y: 0, z: 0 }); return T.heard(/hook\.hit/)[0]; };
  const a = hit(6), b = hit(M.hookLen); assert.ok(b.gain > 0.25 && a.gain > b.gain * 1.4, `${a.gain} ${b.gain}`); near(b.t - T.ctx.currentTime, 0.12, 1e-6);
});

test('Surfen: eigene Schleife, auf Blech heller, keine Schritte, Kante mit Jacke', async () => {
  const T = await setup(), s = T.me.s, surf = (foot, v, sec = 0.6) => { s.brush = { foot }; s.surf = 0.5; s.surfX = -0.7; s.surfY = 0.7; s.surfZ = 0; s.ground = false; T.walk(T.me, 0, -v, sec); s.vz = -v; const l = T.heard(); return l; };
  s.surf = M.surfMin * 0.5; s.ground = false; T.walk(T.me, 0, -15, 0.3); assert.equal(T.heard(/surf/).length, 0, 'zu kurz berührt');
  T.bus.emit('move', { id: 'me', what: 'surf', v: { x: -0.7, y: 0.7, z: 0 }, x: 0, y: 0, z: 0 }); assert.deepEqual(T.heard().map((h) => h.name), ['surf.start']);
  const stone = surf('stone', 18), loop = stone.find((h) => h.name === 'surf.loop'); assert.ok(loop.src.loop && loop.level.goal > 0.2, 'laut genug'); assert.deepEqual(stone.filter((h) => /step|metal/.test(h.name)), []); const dark = loop.src.playbackRate.goal;
  surf('metal', 18); assert.ok(loop.src.playbackRate.goal > dark * 1.1, 'Blech ist heller');
  T.S.setWorld({ world: { sees: () => true, ray: (x, y, z, dx, dy) => { assert.ok(dx > 0.6 && dy < -0.6, 'senkrecht in die Schräge'); return { brush: { foot: 'stone' } }; } } }); surf('metal', 18); near(loop.src.playbackRate.goal, dark, 0.01, 'was unter mir liegt, zählt, nicht worauf ich zuletzt stand');
  s.surf = 0; T.walk(T.me, 0, -18, 0.2); assert.equal(loop.level.goal, 0); T.heard();
  const end = (v, more) => { Object.assign(s, { ground: false, time: 9, jumpWallT: -9 }, more); T.bus.emit('move', { id: 'me', what: 'surfEnd', v, x: 0, y: 0, z: 0 }); return T.heard().map((h) => h.name); };
  assert.deepEqual(end(1), ['jump']); assert.deepEqual(end(0.2), [], 'nur gestreift'); assert.deepEqual(end(1, { ground: true }), []); assert.deepEqual(end(1, { jumpWallT: 8.95 }), [], 'Absprung klingt schon selbst');
  const b = fighter('b', 4, 0, -80); T.all.push(b); s.x = s.z = 0; T.run(0.2); b.s.z = -3; b.s.ground = false; b.s.surf = 0.5; T.heard(); T.walk(b, 0, -9, 0.3);
  const foe = T.heard(); assert.deepEqual(foe.filter((h) => !h.name.startsWith('amb')).map((h) => [h.name, h.where]), [['surf.loop', 'hrtf']], 'andere hört man von dort, wo sie surfen'); near(foe[0].panner.positionZ.value, b.s.z, 0.3); b.s.surf = 0; T.run(0.6); assert.ok(foe[0].src.over);
  const n = { id: 'n', kind: 'net', alive: true, s: { x: 3, y: 9, z: 0, surf: 0.5 } }; T.all.push(n); T.run(1, (dt) => { n.s.z -= 12 * dt; n.s.y -= 4 * dt; }); assert.deepEqual(T.heard(/step|surf/).map((h) => h.name), ['surf.loop'], 'wer gleichmäßig die Schräge hinabgleitet, läuft nicht');
});

test('Flitschen über Wasser, Kette 0 ohne Glocke', async () => {
  const T = await setup(), skim = (v) => { T.bus.emit('move', { id: 'me', what: 'skim', v, x: 0, y: 0, z: 0 }); return T.heard().map((h) => h.name); };
  assert.deepEqual(skim(0), ['skim']); assert.deepEqual(skim(3), ['skim', 'perfect']);
});

test('Waffe anschauen: klingt je Waffe, jede Aktion bricht ab', async () => {
  const T = await setup(), look = (slot) => { T.run(0.2); T.heard(); T.bus.emit('inspect', { id: 'me', slot }); const [h] = T.heard(); assert.equal(h.name, `look.${slot}`); T.run(0.5); return h.src; }, cut = (src) => assert.ok(src.end <= T.ctx.currentTime + 0.09, 'bricht ab');
  const a = look(0); T.run(0.5); assert.ok(a.end > T.ctx.currentTime + 1, 'läuft von allein durch');
  T.bus.emit('shot', shot('me', [0, 1.6, 0])); cut(a);
  const b = look(1); T.bus.emit('reload', { id: 'me', slot: 1, t: 0.3, part: 'open' }); cut(b); const c = look(2); T.bus.emit('switch', { id: 'me', slot: 0, t: 0.3 }); cut(c); const d = look(4); T.bus.emit('swing', { id: 'me', slot: 4 }); cut(d);
  const e = look(3); T.me.ads = 0.5; T.frame(); cut(e); const f = look(0); T.bus.emit('inspect', { id: 'me', slot: 0 }); cut(f);
  T.bus.emit('shot', shot('me', [0, 1.6, 0], [], 2)); T.heard(); T.me.ads = 0; T.frame(); T.me.ads = 1; T.frame(); T.run(1); assert.equal(T.S.voices.filter((v) => v.name === 'sniper.bolt').length + T.ctx.played.filter((s) => s.info.name === 'sniper.bolt' && s.end > s.t0).length > 0, true, 'Zielen bricht das Repetieren nicht ab');
});

test('Großes Feuerwerk: steigt, platzt nach SKY.rise, der Schall braucht seine Zeit', async () => {
  const T = await setup(), go = (n, more) => { T.run(1); T.heard(); const t = T.ctx.currentTime; T.bus.emit('boom', { id: 'r:sieger0', slot: 3, n: 2e6 + n, x: 0, y: 30, z: -40, foot: null, ...more }); return T.heard().map((h) => [h.name, h.t - t]); };
  const way = Math.hypot(40, 30 - 1.62) / 343, rise = Math.hypot(40, 24 - 1.62) / 343;
  for (let n = 1; n <= SKY.types.length; n++) {
    const l = go(n), tail = SKY.types[(2e6 + n) % SKY.types.length].tail; assert.deepEqual(l.map(([x]) => x), ['sky.rise', 'sky.burst', ...(tail ? ['sky.' + tail] : [])]);
    near(l[0][1], rise, 1e-3); near(l[1][1], SKY.rise + way, 1e-3); if (tail) near(l[2][1], SKY.rise + way + 0.18, 1e-3);
  }
  assert.ok(go(5, { n: 7, sky: true }).some(([x]) => x === 'sky.burst')); assert.deepEqual(go(5, { foot: 'stone' }).map(([x]) => x), ['boom', 'boom.far'], 'eine Rakete am Boden bleibt eine Rakete');
});

/* ------------------------------------------------------- Szene, Musik, Ansage */
// Regie von Hand: levels sagt, was klingen soll. calls sammelt, was die Maschine meldet
const band = () => { const M = { calls: [], out: { level: {}, lowpass: 20000 }, play: null }; M.createMusic = ({ play }) => { M.play = play; return { update(dt, s) { M.calls.push({ ...s }); return M.out; } }; }; return M; };
const replay = (id, x, z, more) => fighter(id, x, 0, z, { kind: 'replay', w: null, ...more });
const lane = (T, h) => [...h.level ? T.ctx.nodes : []].find((n) => n.gain === h.level); // Lautstärke-Knoten einer Stimme
const after = (n) => [...n.to][0];

test('Szene: Menü, Spiel, Wiederholung, Siegerehrung, und zurück', async () => {
  const T = await setup(), me = T.me, at = () => { T.frame(); return T.S.scene; }; assert.equal(at(), 'spiel');
  T.me = null; T.all = [fighter('b', 9)]; assert.equal(at(), 'menu'); T.me = me; T.all = [me, fighter('b', 9)]; T.bus.emit('match', { phase: 'play', left: 300 }); assert.equal(at(), 'spiel'); T.me.alive = false; assert.equal(at(), 'spiel', 'tot ist noch im Spiel'); T.S.update(0.016, null, []); assert.equal(T.S.scene, 'spiel', 'Pause: es kommt niemand, aber es gibt mich noch');
  T.bus.emit('match', { phase: 'end' }); T.me = null; T.all = []; assert.equal(at(), 'spiel', 'ein Bild ohne Kämpfer zählt nicht'); T.all = [replay('r:me', 0, 0)]; assert.equal(at(), 'wiederholung'); T.all = [replay('r:sieger0', 0, 0, { cheer: 1 })]; assert.equal(at(), 'ende');
  T.me = null; T.all = [fighter('b', 9)]; T.bus.emit('match', { phase: 'play' }); assert.equal(at(), 'menu');
  const U = await setup(); U.ctx.advance(1); U.S.loops(); assert.equal(U.S.scene, 'spiel'); U.bus.emit('match', { phase: 'end' }); U.S.loops(); assert.equal(U.S.scene, 'ende', 'auch über die alte Schnittstelle'); U.me = null; U.bus.emit('match', { phase: 'play' }); U.S.loops(); assert.equal(U.S.scene, 'menu');
});

test('im Menü kämpfen die Bots leise und dumpf im Hintergrund, die Oberfläche bleibt klar', async () => {
  const T = await setup(), b = fighter('b', 6, 0, -6), me = T.me, get = () => { T.run(1); T.heard(); T.bus.emit('shot', shot('b', [6, 1.6, -6])); T.S.play('ui.click'); T.bus.emit('move', { id: 'b', what: 'jump', x: 6, y: 0, z: -6 }); const l = Object.fromEntries(T.heard(/shot|ui|jump/).map((h) => [h.name, h])); for (const k in l) l[k].lane = after(after(lane(T, l[k]))).gain.goal; return l; };
  T.all = [me, b]; const a = get(); T.me = null; T.all = [b]; const m = get();
  assert.ok(m['ar.shot'].lane < a['ar.shot'].lane * 0.35 && m.jump.lane < a.jump.lane * 0.4, 'leiser'); for (const n of ['ar.shot', 'jump']) assert.ok(m[n].lowpass > 0 && m[n].lowpass <= 1000, 'dumpfer'); assert.equal(m['ui.click'].lane, a['ui.click'].lane); assert.equal(m['ui.click'].lowpass, 0);
  T.me = me; T.all = [me, b]; const c = get(); near(c['ar.shot'].lane, a['ar.shot'].lane, 1e-9); assert.equal(c['ar.shot'].lowpass, a['ar.shot'].lowpass);
});

test('Musik: alle Spuren einer Szene starten auf dasselbe Sample und kreisen stumm mit', async () => {
  const M = band(), T = await setup({ staff: M }); M.out.level = { 'musik.spiel.a': 1, 'musik.spiel.b': 0.5 }; T.heard(); T.frame();
  const l = T.heard(/musik/); assert.deepEqual(l.map((h) => h.name), ['musik.spiel.a', 'musik.spiel.b', 'musik.spiel.c'], 'auch die stumme läuft mit'); assert.ok(l.every((h) => h.src.loop && h.t === l[0].t && h.t > T.ctx.currentTime && h.gain === 0)); assert.equal(T.S.voices.filter((v) => /musik/.test(v.name)).length, 0, 'nimmt niemandem eine Stimme weg');
  near(l[0].level.goal, 0.2, 1e-9); near(l[1].level.goal, 0.2, 1e-9); assert.equal(l[2].level.goal, 0); M.out.level = { 'musik.spiel.a': 1, 'musik.spiel.b': 0, 'musik.spiel.c': 1 }; T.run(1); assert.equal(l[1].level.goal, 0); near(l[2].level.goal, 0.3, 1e-9); assert.equal(T.heard(/musik/).length, 0, 'nichts startet neu');
  near(M.calls.at(-1).pos, T.ctx.currentTime - l[0].t, 1e-6, 'pos zählt ab dem gemeinsamen Start'); near(T.ctx.nodes.size, T.ctx.linked() + 2, 3);
  M.out.level = { 'musik.menu.a': 1, 'musik.menu.b': 1, 'musik.spiel.a': 0.2 }; T.me = null; T.frame(); const m = T.heard(/musik/); assert.deepEqual(m.map((h) => h.name), ['musik.menu.a', 'musik.menu.b']); T.run(1.5); assert.equal(l[0].src.over, undefined, 'überblendet: die alte klingt noch'); near(M.calls.at(-1).pos, T.ctx.currentTime - m[0].t, 1e-6);
  M.out.level = { 'musik.menu.a': 1 }; T.run(1.5); assert.ok(l.every((h) => h.src.over), 'ganz still: die Gruppe hört auf'); assert.ok(m.every((h) => !h.src.over));
  T.S.setVolume(0, 'musik'); T.run(1.5); assert.ok(m.every((h) => h.src.over), 'Regler auf 0 spart die Arbeit'); T.S.setVolume(0.5, 'musik'); T.frame(); assert.equal(T.heard(/musik/).length, 2);
});

test('Musik: Tiefpass, Einzelnes, Zustand, und bei Schüssen nur ein Hauch leiser', async () => {
  const M = band(), T = await setup({ staff: M }); M.out.level = { 'musik.spiel.a': 1 }; T.frame(); const [h] = T.heard(/musik/), out = after(lane(T, h)), bus = after(out), tone = after(bus), duck = after(tone);
  assert.equal(tone.art, 'filter'); M.out.lowpass = 600; T.frame(); assert.equal(tone.frequency.goal, 600); M.out.lowpass = 20000; T.frame(); assert.equal(tone.frequency.goal, 22050, 'offen');
  assert.ok(![...duck.to].some((n) => n.art === 'kompressor'), 'Dauerfeuer drückt die Musik nicht über den Kompressor'); T.bus.emit('shot', shot('me', [0, 1.6, 0])); assert.ok(duck.gain.log[0][0] < 1 && duck.gain.log[0][0] > 0.8 && duck.gain.log[1][0] === 1);
  T.S.setVolume(0.5, 'musik'); near(bus.gain.goal / (T.S.setVolume(1, 'musik'), bus.gain.goal), 0.25, 1e-9);
  T.heard(); const t = T.ctx.currentTime; M.play('musik.spiel.glocke', { delay: 0.2, gain: 0.5, rate: 2 }); const [g] = T.heard(); near(g.t, t + 0.2, 1e-9); near(g.gain, 0.15, 1e-9); assert.equal(g.rate, 2); assert.equal(after(lane(T, g)), bus, 'auf demselben Bus');
  T.bus.emit('match', { phase: 'play', left: 120 }); T.me.s.vx = 3; T.me.s.vz = 4; T.me.kills = 2; T.me.hp = 40; T.me.s.chain = 5; T.run(1, (dt) => { T.me.s.x += 3 * dt; T.me.s.time += dt; }); const c = M.calls.at(-1); near(c.speed, 5, 1e-9); near(c.left, 119, 0.05); assert.deepEqual([c.scene, c.chain, c.kills, c.hp, c.alive], ['spiel', 5, 2, 40, true]);
  T.run(0.5); assert.equal(M.calls.at(-1).speed, 0, 'Pause'); near(M.calls.at(-1).left, 119, 0.05, 'in der Pause steht die Uhr'); T.S.update(0.016, T.me, T.all, { left: 7, timed: true }); assert.equal(M.calls.at(-1).left, 7); T.S.update(0.016, T.me, T.all, { left: 7, timed: false }); assert.equal(M.calls.at(-1).left, 0);
});

test('Musik: eine fehlende Spur hält die anderen nicht auf, eine kaputte Regie stört niemanden', async () => {
  const K = kitchen(), M = band(), warn = console.warn; console.warn = () => {};
  const T = await setup({ staff: M, recipes: { list: K.list, render: (n, v) => { if (n === 'musik.spiel.b') throw new Error('kaputt'); return K.render(n, v); } } }); M.out.level = { 'musik.spiel.a': 1, 'musik.spiel.b': 1 }; T.frame(); assert.deepEqual(T.heard(/musik/).map((h) => h.name), ['musik.spiel.a', 'musik.spiel.c']);
  M.out = null; T.frame(); T.run(1.5); assert.equal(T.ctx.running().filter((s) => /musik/.test(s.info.name)).length, 0);
  const U = await setup({ staff: { createMusic: () => ({ update() { throw new Error('kaputt'); } }), createAnnouncer: () => ({ event() { throw new Error('kaputt'); }, update() { throw new Error('kaputt'); } }) } }); U.bus.emit('shot', shot('me', [0, 1.6, 0])); U.run(0.1); assert.ok(U.heard(/shot/).length);
  const V = await setup({ staff: { createMusic() { throw new Error('kaputt'); }, createAnnouncer() { throw new Error('kaputt'); } } }); V.bus.emit('shot', shot('me', [0, 1.6, 0])); V.run(0.1); assert.ok(V.heard(/shot/).length);
  let n = 0; const X = await setup({ staff: { createAnnouncer: () => ({ event(type) { n++; if (type === 'spawn') throw new Error('krumm'); }, update() {} }) } }); for (let i = 0; i < 4; i++) X.bus.emit('spawn', { id: 'b' }); X.bus.emit('kill', { from: 'me', to: 'b' }); assert.equal(n, 5, 'ein krummes Ereignis bringt ihn nicht zum Schweigen'); for (let i = 0; i < 9; i++) X.bus.emit('spawn', { id: 'b' }); assert.equal(n, 6, 'dauernd kaputt schon'); console.warn = warn;
});

test('die echten Regien aus music.js und voice.js laufen an der Maschine', async () => {
  const cards = (await import('../sound/worker.js')).list(), load = async (f) => { try { return await import(f); } catch { return {}; } }, { createMusic } = await load('../sound/music.js'), { createAnnouncer } = await load('../sound/voice.js'), warn = console.warn, said = []; console.warn = (...a) => said.push(a.join(' '));
  let out = { level: {} }; const T = await setup({ recipes: { list: () => cards, render: (n) => [Float32Array.of((cards.findIndex((c) => c.name === n) + 1) / 1024, 0)] }, staff: { createMusic: createMusic && ((o) => { const M = createMusic(o); return { update: (dt, s) => (out = M.update(dt, s)) }; }), createAnnouncer } }), me = T.me;
  const name = (src) => cards[Math.round(src.buffer.getChannelData(0)[0] * 1024) - 1].name, plays = (g) => { const l = T.ctx.running().filter((q) => q.loop && name(q).startsWith(g)); assert.deepEqual(l.map(name).sort(), cards.filter((c) => c.bus && c.loop && c.name.startsWith(g)).map((c) => c.name).sort()); assert.ok(l.every((q) => q.t0 === l[0].t0), 'gleichzeitig'); };
  T.bus.emit('match', { phase: 'play', left: 300 }); T.walk(me, 0, -20, 3); plays('musik.spiel.'); T.bus.emit('kill', { from: 'me', to: 'b', slot: 0, head: true, tags: ['head', 'air'], points: 175, streak: 1, vx: 0, vy: 12, vz: 0 }); me.kills = 1; T.walk(me, 0, 20, 3); T.bus.emit('match', { phase: 'end' });
  T.me = null; T.all = [replay('r:me', 0, 0)]; T.run(2); plays('musik.spiel.'); T.all = [replay('r:sieger0', 0, 0, { cheer: 1 })]; T.run(9); T.all = [fighter('b', 9)]; T.bus.emit('match', { phase: 'play' }); T.run(4); plays('musik.menu.'); assert.equal(T.ctx.running().filter((q) => name(q).startsWith('musik.spiel')).length, 0);
  console.warn = warn; for (const n in out.level) assert.ok(cards.some((c) => c.name === n && c.loop && c.bus === 'musik'), n); assert.deepEqual(said, []);
});

test('Ansage: immer nur eine, Wichtiges fällt ins Wort, Musik und Umgebung treten zurück, Hall vom Hafen', async () => {
  let say = null; const seen = [], ticks = [], T = await setup({ staff: { createAnnouncer: (o) => { say = o.say; assert.equal(typeof o.rnd(), 'number'); return { event: (type, e, ctx) => seen.push([type, e, ctx.scene]), update: (dt, ctx) => ticks.push(ctx.me) }; } } });
  T.S.play('musik.spiel.glocke'); const amb = after(lane(T, (T.S.play('amb.creak'), T.heard()).at(-1))), mus = after(lane(T, (T.S.play('musik.spiel.glocke'), T.heard()).at(-1))), full = [amb.gain.goal, mus.gain.goal]; T.heard();
  near(say('ansage.moin'), 1, 1e-6, 'gibt die Dauer zurück'); const [a] = T.heard(); assert.equal(a.where, 'stereo'); assert.ok(amb.gain.goal < full[0] * 0.6 && mus.gain.goal < full[1] * 0.6); const duck = after(after(lane(T, a))); assert.ok(![...duck.to].some((n) => n.art === 'kompressor')); assert.equal(lane(T, a).to.size, 2, 'dazu der Abzweig in den Hall');
  const dip = [...T.ctx.nodes].find((n) => n.type === 'peaking'); assert.ok(dip.gain.goal < -2, 'Waffen machen in den Höhen der Sprache Platz'); T.bus.emit('shot', shot('me', [0, 1.6, 0])); T.heard(); assert.ok(duck.gain.log[0][0] > 1.2 && duck.gain.log[1][0] === 1, 'gegen Schüsse redet er lauter an');
  assert.equal(say('ansage.kill'), 0, 'es redet schon jemand'); assert.equal(T.heard().length, 0); near(say('ansage.kill', { prio: 2, delay: 0.1 }), 1.6, 1e-6); assert.ok(a.src.end < T.ctx.currentTime + 0.3, 'fällt ins Wort'); T.run(1.5); assert.ok(mus.gain.goal < full[1] * 0.6, 'spricht noch'); T.run(0.3); assert.equal(dip.gain.goal, 0); near(amb.gain.goal, full[0], 1e-9); near(mus.gain.goal, full[1], 1e-9); assert.ok(say('ansage.moin') > 0, 'danach ist der Weg frei');
  T.run(1.2); assert.equal(say('ansage.gibtsnicht'), 0); near(mus.gain.goal, full[1], 1e-9, 'fehlt der Klang, tritt niemand zurück'); T.S.setVolume(0, 'ansage'); assert.equal(say('ansage.moin'), 0);
  T.bus.emit('kill', { from: 'me', to: 'b' }); T.bus.emit('hop', { id: 'me' }); assert.deepEqual(seen.slice(-2).map(([t, , s]) => [t, s]), [['kill', 'spiel'], ['hop', 'spiel']], 'hört alle Ereignisse'); assert.equal(ticks.at(-1), T.me);
  T.me = null; T.all = [fighter('b', 9)]; T.frame(); T.me = fighter('me'); T.bus.emit('match', { phase: 'play', left: 300 }); assert.equal(seen.at(-1)[2], 'spiel', 'beim Start ist die Szene schon das Spiel');
  const n = seen.length; T.all = [T.me]; T.frame(); T.bus.emit('match', { phase: 'end' }); assert.equal(seen.length, n, 'wer die anderen nicht kennt, weiß nicht, wer gewonnen hat'); T.all = [T.me, fighter('b', 9)]; T.frame(); T.bus.emit('match', { phase: 'end' }); assert.equal(seen.length, n + 1);
});

test('Zeitlupe: Waffen und Schritte werden tiefer, länger und dumpfer, Treffer und Musik nicht', async () => {
  const M = band(), T = await setup({ staff: M }), hero = replay('r:me', 0, -3.4), foe = replay('r:b', 0, -16); M.out.level = { 'musik.spiel.a': 1 }; T.me = null; T.all = [hero, foe]; T.S.listener(0, 2, 0, 0);
  const go = (sec, k) => T.run(sec, (dt) => { hero.s.time = foe.s.time = foe.s.time + dt * k; T.S.listener(0, 2, 0, 0); }), fire = () => { T.heard(); T.bus.emit('shot', shot('r:me', [0, 1.6, -3.4], [], 2)); return T.heard(/sniper/)[0]; };
  go(0.5, 1); const [mus] = T.heard(/musik/); let t0 = T.ctx.currentTime, a = fire(); go(0.4, 1); near(T.heard(/bolt/)[0].t - t0, TIMING.sniper.cycle.at, 1e-6); a = fire(); go(0.1, 1); assert.equal(a.src.playbackRate.goal, a.rate);
  go(0.2, 0.26); assert.ok(a.src.playbackRate.goal < a.rate * 0.5 && a.src.playbackRate.goal > a.rate * 0.35, 'was schon klingt, sackt mit ab'); assert.equal(mus.src.playbackRate.goal, 1);
  T.bus.emit('switch', { id: 'r:me', slot: 2, t: 0.4 }); t0 = T.ctx.currentTime; const b = fire(); assert.ok(b.rate < 0.5); go(1.1, 0.26); near(T.heard(/bolt/)[0].t - t0, TIMING.sniper.cycle.at / 0.26, 0.001, 'Geplantes dauert länger'); const haze = [...T.ctx.nodes].find((n) => n.art === 'filter' && [...n.to].some((x) => x.art === 'kompressor')); assert.ok(haze.frequency.goal < 4000);
  T.bus.emit('hit', { from: 'r:me', to: 'r:b', dmg: 90, head: true, slot: 2 }); T.bus.emit('kill', { from: 'r:me', to: 'r:b', slot: 2 }); const l = T.heard(/hit/); assert.deepEqual(l.map((h) => h.name), ['hit.head', 'hit.kill'], 'dem Helden über die Schulter geschaut: sein Treffer klingt'); assert.ok(l.every((h) => h.rate > 0.98));
  T.bus.emit('hit', { from: 'r:b', to: 'r:me', dmg: 9 }); assert.equal(T.heard(/hit/).length, 0, 'der des Gegners nicht'); go(0.3, 1); assert.ok(b.src.playbackRate.goal > 0.97); near(haze.frequency.goal, 22050, 0.01); go(0.3, 0); near(haze.frequency.goal, 22050, 0.01, 'das Ende der Aufnahme ist keine Zeitlupe');
  fire(); T.all = [replay('r:sieger0', 0, -3, { cheer: 1 })]; assert.equal(out(T, 1, /bolt/).length, 0, 'was in der Wiederholung noch geplant war, klingt nicht in die Siegerehrung');
  T.me = fighter('me'); T.all = [T.me]; T.S.setTime(0.5); T.frame(); T.bus.emit('shot', shot('me', [0, 1.6, 0])); near(T.heard(/shot/)[0].rate, 0.5 ** 0.65, 0.03, 'von außen gesetzt'); T.S.setTime(1); T.frame(); assert.equal(haze.frequency.goal, 22050);
  T.run(0.4, () => T.S.setTime(0.3)); assert.ok(haze.frequency.goal < 4000, 'gilt, solange es jemand sagt'); T.run(0.3); assert.equal(haze.frequency.goal, 22050, 'vergisst es jemand, läuft die Welt von selbst wieder normal');
});

test('Zeitlupe: Geplantes trifft das Bild auf 3 ms, auch wenn sich das Tempo gerade ändert', async () => {
  const lead = 0.03, NAMED = { ...NAMES, 'ar.out': [1, 0.4, 0.3, 0, lead], 'ar.in': [1, 0.4, 0.3, 0, lead], 'ar.bolt': [1, 0.4, 0.3, 0, lead] };
  for (const fps of [30, 60, 240]) for (const begin of [0, 0.2, 0.55, 0.9, 1.1]) { // wie js/show.js: Das Tempo fällt um den Treffer herum auf 0,26 und steigt danach wieder
    const T = await setup({ names: NAMED }), hero = replay('r:me', 0, -3), foe = replay('r:b', 0, -16), line = []; T.me = null; T.all = [hero, foe]; T.S.listener(0, 2, 0, 0); let slow = 1, now = 5; const kill = 5.5 + begin + 0.5;
    const film = (dt) => { const near = now > kill - 0.2 && now < kill + 0.22; slow += ((near ? 0.26 : 1) - slow) * (1 - Math.exp(-(near ? 18 : 6) * dt)); now += dt * slow; hero.s.time = foe.s.time = now; T.S.listener(0, 2, 0, 0); line.push([T.ctx.currentTime + dt, now]); };
    T.run(0.5, film, 1 / fps); film(1 / fps); T.heard(); T.bus.emit('reload', { ...MAG, id: 'r:me' }); const from = now; T.frame(1 / fps); T.run(4, film, 1 / fps);
    const l = T.heard(/^ar/); assert.deepEqual(names(l), ['ar.out', 'ar.in', 'ar.bolt']); l.forEach((h, i) => { // wann war die Aufnahme genau dort?
      const at = from + BEATS[i], k = line.findIndex(([, x]) => x >= at), [t0, x0] = line[k - 1], [t1, x1] = line[k], due = t0 + (t1 - t0) * (at - x0) / (x1 - x0), speed = line.map(([, x], j) => (j ? (x - line[j - 1][1]) * fps : 1)).filter((_, j) => j <= k && line[j][0] > h.t - 2.1 / fps), calm = Math.max(...speed) - Math.min(...speed);
      if (process.env.ZEIGE) console.log(fps, begin, h.name, ((h.t + lead / h.rate - due) * 1000).toFixed(1), 'ms, Änderung', calm.toFixed(2), 'Tempo', speed.at(-1).toFixed(2));
      near(h.t + lead / h.rate, due, calm < 0.05 ? 0.003 : 0.06, `${fps} Bilder, Treffer nach ${begin + 0.5} s, ${h.name}`); });
  }
});

test('Dauerlauf: zwei Minuten Gefecht mit 8 Bots durch alle Szenen, danach hängt keine Stimme und kein Knoten', async () => {
  const M = band(), T = await setup({ staff: M }), me = T.me, r = rng(11), any = (l) => l[Math.floor(r() * l.length)], bots = Array.from({ length: 8 }, (_, i) => fighter('b' + i, 4 + i * 3, 0, -6)); let n = 0, most = 0;
  const all = Object.fromEntries(KEYS.filter((k) => /^musik/.test(k) && NAMES[k][3]).map((k) => [k, 1])), group = (g) => { M.out.level = Object.fromEntries(Object.entries(all).filter(([k]) => k.includes(g))); };
  const storm = (f) => { // irgendetwas tut hier jeder: schießen, nachladen, springen, sterben
    const { x, y, z } = f.s, id = f.id, slot = Math.floor(r() * 5), at = { id, slot, x, y, z, t: 0.2 + r() * 2, foot: any(['stone', 'metal', 'wood', 'sand']) }, to = any(T.all).id, fire = () => T.bus.emit('shot', shot(id, [x, y + 1.6, z], [[0, 0, 5, 'metal'], [1, 0, -9, 'body']], slot, slot === 3 ? { n: ++n, dx: 0, dy: 0, dz: -1, v: 46, life: 3 } : {}));
    any([fire, fire, fire, () => T.bus.emit('boom', { ...at, slot: 3, n }), () => T.bus.emit('boom', { ...at, sky: true, n: 2e6 + n, foot: null }), () => T.bus.emit('reload', { ...at, part: any(['mag', 'open', 'shell', 'close']) }), () => T.bus.emit(any(['switch', 'inspect', 'swing', 'dry', 'splash', 'spawn']), at), () => T.bus.emit('hit', { from: id, to, slot, dmg: 30, head: r() < 0.3 }), () => T.bus.emit('hurt', { from: id, to, dmg: 30 }), () => T.bus.emit('kill', { from: id, to, slot }),
      () => T.bus.emit('move', { ...at, what: any(['jump', 'perfect', 'land', 'slide', 'walljump', 'wallrun', 'hook', 'unhook', 'hookMiss', 'mantle', 'pad', 'surf', 'surfEnd', 'skim']), v: any([0, 3, 20, { x, y: 9, z }]) }), () => { f.s.surf = r() < 0.5 ? 1 : 0; f.s.sliding = r() < 0.5; f.s.hook = r() < 0.5 ? { x: 0, y: 9, z: 0 } : null; f.s.run = r() < 0.5 ? { side: 1 } : null; f.ads = r() < 0.5 ? 1 : 0; f.s.vx = r() * 30 - 15; }])();
  };
  const go = (sec, tempo = 1) => T.run(sec, (dt) => { for (const f of T.all) { f.s.x += f.s.vx * dt; if (Math.abs(f.s.x) > 25) f.s.vx = -Math.sign(f.s.x) * 9; f.s.time += dt * tempo; if (r() < 0.12) storm(f); } most = Math.max(most, T.S.voices.length); for (const v of T.S.voices) assert.ok(v.src.end > T.ctx.currentTime - 0.05, v.name); if (r() < 0.02) T.ctx.played = T.ctx.running(); });
  const rest = () => { T.me = me; T.all = [me]; Object.assign(me.s, { surf: 0, sliding: false, hook: null, run: null, vx: 0 }); me.ads = 0; group('spiel'); T.run(15); return T.ctx.nodes.size - T.S.voices.reduce((a, v) => a + v.nodes.length, 0); }, before = rest();
  for (let k = 0; k < 3; k++) {
    T.all = [me, ...bots]; T.bus.emit('match', { phase: 'play', left: 300 }); go(22); T.bus.emit('match', { phase: 'end' }); T.me = null; T.all = [replay('r:me', 0, 0), replay('r:b', 6, -9)]; go(3); go(2, 0.26); go(1);
    group('menu'); T.all = [replay('r:sieger0', 0, 0, { cheer: 1 })]; go(4); T.all = bots; T.bus.emit('match', { phase: 'play' }); go(6);
  }
  assert.equal(most, 40, 'voll war es, aber nie voller'); assert.equal(rest(), before, 'kein Knoten bleibt am Netz'); assert.deepEqual(T.S.voices.filter((v) => !/^amb/.test(v.name)).map((v) => v.name), []);
  assert.deepEqual(T.ctx.running().filter((s) => s.loop).map((s) => s.info.name).sort(), ['amb.harbour', 'musik.spiel.a', 'musik.spiel.b', 'musik.spiel.c']);
});

test('Ansage und Musik werden zuletzt gerechnet, die Musik der Szene zuerst', async () => {
  const order = []; await setup({ order }); const at = (re) => order.findIndex((n) => re.test(n)); assert.ok(at(/^ansage/) > at(/^amb\.harbour/)); assert.ok(at(/^musik/) > order.findLastIndex((n) => /^ansage/.test(n))); assert.deepEqual(order.slice(-6).map((n) => n.split('.')[1]), ['menu', 'menu', 'spiel', 'spiel', 'spiel', 'spiel']);
});

test('neue Klänge fehlen noch: Ersatz oder Stille, nichts kracht', async () => {
  const names = Object.fromEntries(Object.entries(NAMES).filter(([n]) => !/^(surf|skim|look|sky)/.test(n))), T = await setup({ names }), go = (type, e) => { T.run(1); T.heard(); T.bus.emit(type, { id: 'me', x: 0, y: 0, z: 0, ...e }); return T.heard().map((h) => h.name); };
  assert.deepEqual(go('inspect', { slot: 0 }), []); assert.deepEqual(go('move', { what: 'surf', v: { x: 1, y: 0, z: 0 } }), ['slide.start']); assert.deepEqual(go('move', { what: 'skim', v: 0 }), ['splash']); assert.deepEqual(go('boom', { sky: true, n: 1, y: 20 }), ['boom.far']);
  T.me.s.surf = 1; T.me.s.ground = false; T.walk(T.me, 0, -15, 0.3); assert.ok(T.heard().some((h) => h.name === 'slide.metal' && h.src.loop)); assert.equal(T.S.has('ar.shot'), true); assert.equal(T.S.has('look.0'), false);
});

test('mit der Welt schlucken Wände den Klang, auch ohne occluded', async () => {
  const T = await setup(), get = () => { T.run(1); T.heard(); T.bus.emit('shot', shot('b', [0, 1.62, -12])); return T.heard(/shot/)[0]; }, free = get();
  T.S.setWorld({ world: { sees: (x, y, z, a, b, c) => { near(z - c, 12, 0.5); return false; }, ray: () => ({}) } }); const wall = get(); assert.ok(wall.gain < free.gain * 0.8 && wall.lowpass < 6000); T.S.setWorld({}); near(get().gain, free.gain, 1e-6);
});

test('was später dazukommt, wird zuletzt gerechnet, und so lange ist ready unter 1', async () => {
  const order = [], K = kitchen(NAMES, order), first = { 'ar.shot': [2, 1], 'hit.body': [1, 1], 'amb.gull': [1, 0.1] }; let ok; const wait = new Promise((r) => { ok = r; });
  const S = createSound({ bus: createBus(), me: fighter('me'), context: new Context(), recipes: { list: kitchen(first).list, later: () => wait.then(kitchen({ 'hurt': [2, 0.5] }).list), render: K.render } }); S.unlock();
  await new Promise((r) => setTimeout(r, 60)); assert.equal(order.length, 1 + 4); assert.ok(S.ready > 0.9 && S.ready < 1); assert.equal(S.has('hurt'), false); ok(); while (S.ready < 1) await new Promise((r) => setTimeout(r, 2)); assert.equal(S.has('hurt'), true); assert.deepEqual(order.slice(-2), ['hurt', 'hurt']); S.dispose();
});

test('enge Schleifen in dsp.js rechnen bitgleich wie zuvor', () => {
  const x = Float32Array.from({ length: 4001 }, ((r) => () => r() * 3 - 1.5)(rng(3))), T = (i) => i / 44100, same = (a, b, n) => { for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) assert.fail(`${n} bei ${i}: ${a[i]} statt ${b[i]}`); }, old = (fn) => Float32Array.from(x, (v, i) => fn(v, T(i), i));
  let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); assert.equal(peak(x), m);
  same(norm(x.slice()), old((v) => v * (1 / m)), 'norm'); same(norm(x.slice(), 0.5), old((v) => v * (0.5 / m)), 'norm 0,5'); same(gain(x.slice(), 0.37), old((v) => v * 0.37), 'gain'); same(gain(x.slice(), (t) => 1 - t), old((v, t) => v * (1 - t)), 'gain mit Verlauf');
  assert.ok(norm(new Float32Array(9)).every((v) => v === 0), 'Stille bleibt Stille');
});

// Nachgebaute Arbeiter: nehmen Aufträge an und rechnen erst auf Zuruf. big sammelt die langen Puffer, ctx ist der AudioContext
function workshop(fn) {
  const K = kitchen(), made = [], big = [], W = { K, made, big, bite: 0, ctx: null }; // bite = so viele Werte kopiert er bei den langen höchstens auf einmal
  globalThis.Worker = class { constructor(url) { this.url = String(url); this.jobs = []; this.said = []; made.push(this); } postMessage(m) { if (typeof m === 'string') this.said.push(m); else this.jobs.push(...m); } terminate() { this.dead = true; }
    get(data) { this.onmessage({ data }); } work(n = 1) { for (const [name, v] of this.jobs.splice(0, n)) this.get({ name, v, ch: name === '#hall' ? [new Float32Array(9), new Float32Array(9)] : K.render(name, v) }); } };
  globalThis.AudioBuffer = class { constructor(o) { Object.assign(this, o, { duration: o.length / o.sampleRate, ch: [] }); if (o.length > 4e5) big.push(this); } copyToChannel(d, i, at = 0) { if (this.length > 4e5) W.bite = Math.max(W.bite, d.length); if (d.length === this.length) this.ch[i] = d; else (this.ch[i] ??= new Float32Array(this.length)).set(d, at); } getChannelData(i) { return this.ch[i]; } };
  globalThis.AudioContext = class extends Context { constructor() { super(); W.ctx = this; } }; Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4, configurable: true });
  try { fn(W); } finally { delete globalThis.Worker; delete globalThis.AudioBuffer; delete globalThis.AudioContext; delete navigator.hardwareConcurrency; }
}
test('Arbeiter: jeder bekommt seinen Anteil auf einmal, Eiliges vorgezogen, ein toter wird ersetzt', () => workshop(({ K, made }) => {
  const S = createSound({ bus: createBus(), me: fighter('me'), staff: {}, eager: true }); assert.equal(made.length, 2); assert.ok(made[0].url.endsWith('/sound/worker.js')); made[0].onerror({}); assert.ok(made[0].dead && made[1].dead && made.length === 4 && made[2].url.startsWith('blob:'), 'zweiter Versuch über eine Blob-Adresse');
  const [, , a, b] = made, core = K.list().filter((s) => !s.bus), many = core.reduce((n, s) => n + s.n, 0) + 1; a.get({ list: core }); b.get({ list: core });
  assert.equal(a.jobs.length + b.jobs.length, many, 'alles ist verteilt, niemand muss auf die Seite warten'); assert.ok(Math.abs(a.jobs.length - b.jobs.length) < 2); for (const n of ['ar.shot', 'hit.body', 'step.stone', 'jump']) assert.ok([a, b].some((w) => w.jobs.findIndex((j) => j[0] === n) < 11 && w.jobs.some((j) => j[0] === n)), n);
  S.unlock(); S.update(0.016, fighter('me'), []); S.play('sky.rain'); S.play('sky.rain'); assert.deepEqual([...a.said, ...b.said].filter((n) => n === 'sky.rain').length, [a, b].filter((w) => w.jobs.some((j) => j[0] === 'sky.rain')).length, 'einmal bestellt'); assert.equal(S.has('ar.shot'), false);
  a.work(5); assert.ok(S.ready > 0 && S.ready < 0.2); const left = b.jobs.length; b.work(3); a.get({ more: K.list() }); b.get({ more: K.list() }); assert.ok(S.ready < 1); const before = a.jobs.length; b.onerror({ message: 'tot' }); assert.ok(b.dead); assert.ok(a.jobs.length >= before + left - 3, 'der andere übernimmt den Rest');
  a.work(1e4); assert.equal(S.ready, 1); assert.ok(a.dead, 'fertig, Feierabend'); assert.ok(S.has('ar.shot') && S.has('musik.menu.a') && S.has('ansage.moin')); S.dispose();
}));

test('Arbeiter: Musik drängelt nie vor die Klänge des Spiels, lange Stücke kopiert er über viele Bilder verteilt um, erst dann geht sie los', () => workshop((W) => {
  const M = band(), S = createSound({ bus: createBus(), me: null, staff: M, eager: true }), [a, b] = W.made, all = W.K.list(), frame = () => { W.ctx.advance(0.016); S.update(0.016, null, [fighter('b', 9)]); }, music = () => W.ctx.played.filter((q) => /musik/.test(q.info.name));
  M.out.level = { 'musik.menu.a': 1, 'musik.menu.b': 1 }; for (const w of [a, b]) w.get({ list: all.filter((s) => !s.bus) }); for (const w of [a, b]) w.get({ more: all });
  S.unlock(); frame(); assert.equal(S.scene, 'menu'); assert.deepEqual([...a.said, ...b.said].filter((n) => /musik/.test(n)), [], 'erst alles, was das Spiel braucht');
  for (const w of [a, b]) w.work(w.jobs.findIndex(([n]) => /musik/.test(n))); frame(); frame(); assert.deepEqual([...a.said, ...b.said].filter((n) => /musik/.test(n)).sort(), ['musik.menu.a', 'musik.menu.b'], 'dann die der Szene, einmal bestellt');
  for (const w of [a, b]) w.work(1e4); assert.equal(S.ready, 1); let frames = 0; while (!music().length && frames < 99) { frame(); frames++; } assert.equal(W.big.length, 2); assert.equal(frames, W.big.reduce((n, B) => n + Math.ceil(B.length / 2 ** 17), 0), 'ein Stück je Bild'); assert.equal(W.bite, 2 ** 17);
  for (const B of W.big) { const [name] = Object.keys(M.out.level).filter((n) => { const ch = W.K.render(n, 0); return ch[0].length === B.length && ch.every((c, i) => c.every((v, k) => v === B.ch[i][k])); }); assert.ok(name, 'kommt vollständig an'); } assert.deepEqual(music().map((q) => q.t0), [music()[0].t0, music()[0].t0]); S.dispose();
}));

test('Tab im Hintergrund schläft, danach geht es weiter', async () => {
  const listeners = {}, made = []; globalThis.document = { hidden: false, addEventListener: (t, f) => { listeners[t] = f; }, removeEventListener: (t) => { delete listeners[t]; } };
  globalThis.AudioContext = class extends Context { constructor(o) { super(); this.state = 'suspended'; this.options = o; made.push(this); } };
  try {
    const bus = createBus(), S = createSound({ bus, me: fighter('me'), recipes: kitchen() }); bus.emit('shot', shot('me', [0, 1, 0])); while (S.ready < 1) await new Promise((r) => setTimeout(r, 2));
    assert.equal(made.length, 0, 'vor dem ersten Klick gibt es keinen AudioContext'); S.unlock(); S.unlock(); const [ctx] = made; assert.equal(made.length, 1); assert.equal(ctx.options.sampleRate, 44100); assert.equal(ctx.state, 'running');
    bus.emit('shot', shot('me', [0, 1, 0])); assert.equal(ctx.played.length, 1 + 1); // Schuss und Hülse
    document.hidden = true; listeners.visibilitychange(); bus.emit('shot', shot('me', [0, 1, 0])); assert.equal(ctx.played.length, 2, 'im Hintergrund still'); await new Promise((r) => setTimeout(r, 120)); assert.equal(ctx.state, 'suspended');
    document.hidden = false; listeners.visibilitychange(); assert.equal(ctx.state, 'running'); bus.emit('shot', shot('me', [0, 1, 0])); assert.ok(ctx.played.length > 2);
    S.dispose(); assert.equal(ctx.state, 'closed'); assert.deepEqual(listeners, {}); bus.emit('shot', shot('me', [0, 1, 0])); S.update(0.016, fighter('me'), []); S.unlock(); assert.equal(made.length, 1);
    globalThis.AudioContext = class { constructor() { throw new Error('verboten'); } }; const warn = console.warn; console.warn = () => {}; const N = createSound({ bus, recipes: kitchen() }); N.unlock(); N.update(0.016, null, []); console.warn = warn; assert.equal(N.ready, 1);
  } finally { delete globalThis.document; delete globalThis.AudioContext; }
});

/* ------------------------------------------------- Runde 3: Spielarten, Klangbilder, Regal */
const names = (l) => l.map((h) => h.name);
const crowd = async (more) => { const T = await setup(more), b = fighter('b', 8); T.all.push(b); T.run(0.1); T.heard(); T.b = b; T.say = (type, e) => { T.heard(); T.bus.emit(type, e); return T.heard(); }; return T; };

test('Eilpaket: Der Wecker tickt beim Träger, mir im Nacken, und trägt so weit, wie er soll', async () => {
  const T = await crowd(), say = (what, id, x = 0, more) => { T.run(0.4); return T.say('parcel', { what, id, x, y: 1, z: 0, ...more }); };
  const [far] = say('tick', 'b', 8, { left: 12 }), [own] = say('tick', 'me', 0, { left: 12 }), [hot] = say('tick', 'b', 8, { left: 5 });
  assert.equal(far.name, 'parcel.tick'); assert.equal(far.where, 'hrtf'); assert.equal(far.rate, 1, 'nie verstimmt'); assert.equal(own.where, 'stereo'); assert.equal(own.pan, undefined); assert.equal(hot.name, 'parcel.hot');
  assert.equal(say('tick', 'b', 42).length, 1); assert.equal(say('tick', 'b', 46).length, 0); assert.equal(say('drop', null, 120).length, 1); assert.equal(say('drop', null, 135).length, 0);
  assert.deepEqual(names(say('land', null, 5)), ['parcel.land']); assert.deepEqual(names(say('grab', 'b', 8)), ['parcel.grab']); assert.deepEqual(names(say('lose', 'b', 8)), ['parcel.lose']); assert.ok(say('gone', null, 8)[0].gain < say('lose', 'b', 8)[0].gain);
  assert.deepEqual(names(say('deliver', 'b', 8)), ['parcel.deliver']); assert.deepEqual(names(say('deliver', 'me')), ['parcel.deliver', 'parcel.mine']); assert.deepEqual(say('deliver', 'me', 0, { replay: true }), []);
  T.ctx.nodes.clear(); assert.deepEqual(names(say('burst', 'b', 8)), ['parcel.burst']);
  T.run(1); T.heard(); T.bus.emit('splash', { id: null, x: 6, y: 0, z: 0 }); T.bus.emit('parcel', { what: 'wet', id: null, x: 6, y: 0, z: 0 }); assert.deepEqual(names(T.heard()), ['parcel.wet'], 'ein Bad, ein Platschen'); assert.deepEqual(say('gibtsnicht', 'b', 8), []);
});

test('Kette: Waffen gehen durch den Kompressor, Schritte, Wecker und Treffer daran vorbei', async () => {
  const T = await crowd(), way = (n, seen = new Set()) => { if (!seen.has(n)) { seen.add(n); if (n.art !== 'hall') for (const q of n.to) way(q, seen); } return seen; }, arts = (h) => new Set([...way(h.src)].map((n) => n.art)); // ohne den Hall, der hat seinen eigenen Weg
  const [gun] = T.say('shot', shot('b', [8, 1.5, 0])), [tick] = T.say('parcel', { what: 'tick', id: 'b', x: 8, y: 1, z: 0, left: 9 }), [hit] = T.say('hit', { from: 'me', to: 'b', dmg: 20 });
  for (const [h, yes] of [[gun, true], [tick, false], [hit, false]]) { assert.equal(arts(h).has('kompressor'), yes, h.name); assert.ok(arts(h).has('kennlinie'), 'aber immer durch die Begrenzung'); }
});

test('Waffenleiter: nur ich, jede Stufe höher, die letzte besonders', async () => {
  const T = await crowd(), up = (step, id = 'me', more) => { T.run(1.2); return T.say('ladder', { id, step, of: 5, up: true, ...more }); }, l = [2, 3, 4].map((n) => up(n)[0]);
  assert.deepEqual(names(l), ['ladder.up', 'ladder.up', 'ladder.up']); [0, 2, 7].forEach((n, i) => near(l[i].rate, 2 ** (n / 12), 1e-9)); assert.deepEqual(names(up(5)), ['ladder.last']); assert.deepEqual(names(up(1, 'me', { up: false })), ['ladder.down']);
  assert.deepEqual(up(3, 'b'), []); assert.deepEqual(up(3, 'me', { replay: true }), []);
});

test('Schwung: vier Stufen, der Verlust leise und selten', async () => {
  const T = await crowd(), go = (level, up = true, id = 'me') => T.say('flow', { id, level, up });
  for (const n of [1, 2, 3, 4]) { T.run(1); assert.deepEqual(names(go(n)), [`flow.${n}`]); } T.run(1);
  assert.deepEqual(names(go(3, false)), ['flow.down']); T.run(2); assert.deepEqual(go(2, false), []); T.run(2.1); assert.deepEqual(names(go(1, false)), ['flow.down']); assert.deepEqual(go(1, true, 'b'), []);
  T.run(5); T.me.alive = false; T.frame(); assert.deepEqual(go(0, false), [], 'im Tod ist er sowieso weg');
});

test('Belohnungen klingen nacheinander, und was zu spät käme, fällt aus', async () => {
  const T = await crowd(), t = T.ctx.currentTime;
  T.heard(); T.bus.emit('kill', { from: 'me', to: 'b', slot: 0 }); T.bus.emit('ladder', { id: 'me', step: 2, of: 5, up: true }); T.bus.emit('flow', { id: 'me', level: 2, up: true });
  const l = T.heard(); assert.deepEqual(names(l), ['hit.kill', 'ladder.up', 'flow.2']); assert.ok(l[1].t - l[0].t > 0.15 && l[2].t - l[1].t > 0.3); assert.ok(l[2].t - t < 1);
  for (let i = 0; i < 9; i++) T.bus.emit('ladder', { id: 'me', step: 3, of: 5, up: true }); assert.ok(T.heard().every((h) => h.t - t < 1.5));
});

test('Stempel: Er fällt, wenn der Zettel fällt. Ohne Menü kommt er von selbst', async () => {
  const T = await crowd(); assert.deepEqual(T.say('deed', { id: 'x' }), []); T.run(0.3); assert.deepEqual(names(T.say('ui', { what: 'stamp' })), ['deed']); T.run(1); assert.deepEqual(names(T.say('ui', { what: 'stamp' })), ['ui.stamp'], 'ein anderer Stempel klingt wie im Büro');
  const Q = await crowd(); Q.say('ui', { what: 'start' }); Q.say('deed', { id: 'x' }); Q.heard(); Q.run(3); assert.deepEqual(names(Q.heard(/deed|stamp/)), [], 'steht der erste Stempel in der Schlange, bleibt es still, bis man ihn sieht'); assert.deepEqual(names(Q.say('ui', { what: 'stamp' })), ['deed']);
  const B = await crowd(); B.say('ui', { what: 'count' }); B.say('deed', { id: 'x' }); B.heard(); B.run(1); assert.deepEqual(names(B.heard(/deed/)), ['deed'], 'ohne Menü kommt er von selbst');
  const t = T.ctx.currentTime, [L] = T.say('ui', { what: 'license' }); assert.equal(L.name, 'ui.license'); near(L.t - t, 1.85, 1e-6);
  T.say('deed', { id: 'x', replay: true }); T.run(1); assert.deepEqual(T.heard(/deed/), []);
  const N = await crowd(); N.say('deed', { id: 'x' }); N.run(0.6); assert.deepEqual(N.heard(), []); N.run(0.2); assert.deepEqual(names(N.heard()), ['deed']);
});

test('Blitzer, Möwen, Aufkleber: am Ort, für mich direkt', async () => {
  const T = await crowd(), at = { x: 9, y: 2, z: 0 };
  assert.deepEqual(T.say('radar', { id: 'b', v: 30, limit: 20, ...at }).map((h) => [h.name, h.where]), [['radar', 'hrtf']]); const [own] = T.say('radar', { id: 'me', v: 30, limit: 20, ...at }); assert.equal(own.where, 'seite'); assert.ok(own.pan > 0.2);
  T.run(1); assert.deepEqual(T.say('bird', { what: 'hit', ...at }).map((h) => [h.name, h.where]), [['bird.hit', 'hrtf']]); assert.deepEqual(T.say('bird', { what: 'splat', ...at }).map((h) => [h.name, h.where]), [['bird.splat', 'stereo']]);
  T.run(1); T.heard(); for (let i = 0; i < 9; i++) T.bus.emit('bird', { what: 'flee', ...at }); assert.equal(T.heard(/flee/).length, 4, 'ein Schwarm, kein Sturm');
  const put = (foot, id = 'b') => { let seen = null; T.run(0.5); T.S.setWorld({ world: { sees: () => true, ray: (...a) => { seen = a; return { brush: foot && { foot } }; } } }); const l = T.say('sticker', { id, motif: 0, x: 3, y: 1, z: 0, nx: -1, ny: 0, nz: 0, a: 0 }); assert.deepEqual(seen.map((v) => v + 0), [2.8, 1, 0, 1, 0, 0, 0.5], 'von vorn in die Wand'); return l; };
  assert.deepEqual(['metal', 'wood', 'stone', 'sand', null].map((f) => put(f)[0].name), ['sticker.metal', 'sticker.wood', 'sticker.stone', 'sticker.stone', 'sticker.metal']); assert.equal(put('wood', 'me')[0].where, 'seite');
  T.S.setWorld({}); assert.deepEqual(names(T.say('sticker', { id: 'b', x: 3, y: 1, z: 0 })), ['sticker.metal']);
});

test('Parcours: Zu langsam geht vor Sturz, und der Sturz ersetzt den Klang vom Einstieg', async () => {
  const T = await crowd(), go = (what, more) => T.say('course', { what, n: 1, of: 3, time: 9, ...more }); for (const w of ['start', 'checkpoint', 'finish']) assert.deepEqual(names(go(w)), [`course.${w}`]);
  assert.deepEqual(names(go('finish', { record: true })), ['course.record']); T.run(1); assert.deepEqual(names(go('slow')), ['course.slow']); T.bus.emit('spawn', { id: 'me' }); const [spawn] = T.heard(); assert.equal(spawn.name, 'spawn'); assert.deepEqual(go('fall'), []); T.run(0.1); assert.ok(spawn.src.over, 'der Einstieg schweigt dazu');
  T.run(1); T.bus.emit('spawn', { id: 'me' }); T.heard(); assert.deepEqual(names(go('fall')), ['course.fall']); T.run(1); assert.deepEqual(names(go('restart')), ['course.fall'], 'Ersatz, solange restart fehlt');
});

test('Kills mit Schwung klingen größer, fehlt der Klang, der nächstkleinere', async () => {
  const T = await crowd(), kill = (mult) => { T.run(5); return names(T.say('kill', { from: 'me', to: 'b', slot: 0, mult })); }; assert.deepEqual([undefined, 1, 2, 3].map(kill), [['hit.kill'], ['hit.kill'], ['hit.kill2'], ['hit.kill3']]);
  const { 'hit.kill3': _, ...two } = NAMES, { 'hit.kill2': __, ...one } = two; for (const [names2, want] of [[two, 'hit.kill2'], [one, 'hit.kill']]) { const N = await crowd({ names: names2 }); assert.deepEqual(names(N.say('kill', { from: 'me', to: 'b', slot: 0, mult: 3 })), [want]); }
});

test('Wasser: Kugeln platschen, Raketen klingen dumpf und spritzen, wo keins ist, bleibt es still', async () => {
  const T = await crowd(); assert.ok(names(T.say('shot', shot('b', [8, 1.5, 0], [[5, 0, 5, 'water']]))).includes('impact.water')); T.run(2);
  const boom = (foot) => { T.run(2); return T.say('boom', { id: 'b', slot: 3, n: 1, x: 9, y: 0, z: 0, r: 5, foot }); }, dry = boom('stone'), wet = boom('water'), of = (l, n) => l.find((h) => h.name === n);
  assert.equal(of(dry, 'splash'), undefined); assert.ok(of(wet, 'splash')); assert.ok(of(wet, 'boom').lowpass <= 700 && of(wet, 'boom').rate < 0.85 && !(of(dry, 'boom').lowpass && of(dry, 'boom').lowpass < 5000));
  T.run(2); const fall = () => names(T.say('splash', { id: 'me', x: 0, y: -8, z: 0 })); assert.deepEqual(fall(), ['splash']); T.S.setWorld({ map: { id: 'hoch' } }); assert.deepEqual(fall(), [], 'Karte ohne Wasser'); T.S.setWorld({ map: { id: 'hafen', water: { y: -5 } } }); assert.deepEqual(fall(), ['splash']);
});

test('Runde 3: halbe und kaputte Ereignisse werfen nichts', async () => {
  const T = await crowd(), types = { parcel: ['drop', 'land', 'grab', 'tick', 'lose', 'deliver', 'burst', 'wet', 'gone'], ladder: [], deed: [], flow: [], radar: [], course: ['start', 'checkpoint', 'finish', 'slow', 'fall', 'restart'], bird: ['hit', 'flee', 'drop', 'splat', 'miss'], sticker: [], ui: ['stamp', 'license'], splash: [], boom: [], kill: [] };
  T.S.setWorld({ world: { sees: () => true, ray: () => ({}) }, map: {} }); // ohne Treffer, ohne Namen
  for (const [type, l] of Object.entries(types)) for (const what of [...l, undefined, 'quatsch']) for (const id of ['me', 'b', 'r:b', null, undefined, 7]) for (const more of [{}, { x: NaN, y: 0, z: 0 }, { x: 3, y: 1, z: 2, up: true, level: 9, step: 99, of: 5, mult: 9, foot: 'water' }, { up: false, left: NaN, step: undefined }, { x: '1', nx: null }]) T.bus.emit(type, { what, id, from: id, to: 'c', ...more });
  T.run(2); for (const v of T.S.voices) assert.ok(Number.isFinite(v.level + v.t0));
});

const PLACES = { kran: { loop: 'amb.harbour', far: [{ name: 'amb.gull', every: [1, 2], r: [20, 30], y: [5, 9] }] }, bad: { loop: 'amb.pool', far: [{ name: 'amb.sparrow', every: [1, 2], r: [10, 20], y: [4, 9], gain: 0.5 }, { name: 'amb.gibtsnicht' }, null, {}] }, '*': { loop: 'amb.open' } };
test('Klangbild: jede Karte hat ihre Schleife und ihre Ferne, der Wechsel ist weich', async () => {
  const T = await setup({ places: PLACES }), beds = () => T.ctx.running().filter((q) => q.loop && /^amb/.test(q.info.name)).map((q) => q.info.name).sort(), go = (id) => { T.S.setWorld({ map: { id, water: {} } }); T.run(0.1); };
  T.run(1); assert.deepEqual(beds(), ['amb.harbour'], 'ohne Karte wie bisher'); go('bad'); assert.deepEqual(beds(), ['amb.harbour', 'amb.pool'], 'beide, während sie überblenden'); T.run(8); assert.deepEqual(beds(), ['amb.pool']);
  T.heard(); T.run(12); const far = T.heard(/^amb/); assert.ok(far.length > 4 && far.every((h) => h.name === 'amb.sparrow')); go('kran'); T.run(8); T.heard(); T.run(12); assert.ok(T.heard(/^amb/).every((h) => h.name === 'amb.gull')); assert.deepEqual(beds(), ['amb.harbour']);
  go('mond'); T.run(8); assert.deepEqual(beds(), ['amb.open']); T.heard(); T.run(30); assert.deepEqual(T.heard(/^amb/), []); const N = await setup(); N.S.setWorld({ map: { id: 'bad' } }); N.run(1); assert.deepEqual(N.ctx.running().filter((q) => q.loop).map((q) => q.info.name), ['amb.harbour'], 'ohne places.js überall Hafen');
});

const wait = async (T, ok) => { for (let i = 0; i < 400 && !ok(); i++) { await new Promise((r) => setTimeout(r, 2)); T.frame(0.002); } assert.ok(ok(), 'kam nie an'); };
test('Regal: Seltenes wird erst gerechnet, wenn es soweit ist, und danach aufgeräumt', async () => {
  const order = [], T = await setup({ eager: false, places: PLACES, order }), has = (n) => T.S.has(n), left = ['parcel.tick', 'ladder.up', 'course.start', 'ui.license', 'sky.burst', 'amb.pool', 'amb.open', 'ansage.moin'];
  assert.equal(T.S.ready, 1); for (const n of ['ar.shot', 'hit.kill3', 'ui.stamp', 'deed', 'flow.4', 'bird.hit', 'amb.harbour', 'amb.gull']) assert.ok(has(n) || n === 'amb.gull', n); for (const n of left) assert.ok(!has(n) && !order.includes(n), n);
  T.me.parcels = 0; T.frame(); assert.ok(T.S.ready < 1); await wait(T, () => T.S.ready === 1); assert.ok(has('parcel.tick') && has('parcel.mine') && !has('ladder.up')); T.me.step = 0; T.frame(); await wait(T, () => has('ladder.last'));
  T.S.setWorld({ map: { id: 'bad', course: {} } }); await wait(T, () => has('course.record') && has('amb.pool') && has('amb.sparrow')); assert.ok(!has('amb.harbour') && !has('amb.gull') && !has('parcel.tick'), 'die alte Karte ist weg'); await wait(T, () => has('ladder.up')); T.S.setWorld({ map: { id: 'kran' } }); await wait(T, () => has('amb.harbour')); assert.ok(!has('amb.pool'));
  T.bus.emit('match', { phase: 'play' }); T.bus.emit('match', { phase: 'end' }); await wait(T, () => has('sky.burst')); assert.ok(!has('ui.license')); T.S.dispose();
  const N = await setup({ eager: false, places: PLACES }); N.me.course = {}; N.S.setWorld({ map: { id: 'bad', course: {} } }); N.run(0.2); assert.ok(!N.S.has('sky.burst')); N.S.setWorld({ map: { id: 'bad', course: {}, salute: 2027 } }); await wait(N, () => N.S.has('sky.burst') && N.S.has('sky.rise')); N.S.dispose(); // Neujahrslauf: Die Raketen im Ziel liegen schon beim Start bereit
});

test('Regal: Kommt ein Ereignis unangekündigt, spielt der Klang ein paar Hundertstel später, aber nie als Nachzügler', async () => {
  const T = await setup({ eager: false }); T.heard(); T.bus.emit('parcel', { what: 'drop', id: null, x: 9, y: 9, z: 0 }); assert.deepEqual(T.heard(), []); await wait(T, () => T.S.has('parcel.drop')); assert.deepEqual(names(T.heard()), ['parcel.drop']);
  const t = T.ctx.currentTime; T.bus.emit('ui', { what: 'license' }); await wait(T, () => T.S.has('ui.license')); const [L] = T.heard(/license/); near(L.t - t, 1.85, 1e-6, 'der Stempel sitzt trotzdem auf dem Bild');
  T.bus.emit('course', { what: 'start' }); T.ctx.currentTime += 1; await wait(T, () => T.S.has('course.start')); assert.deepEqual(T.heard(/course/), []);
  T.S.load('ladder.up'); T.S.load('gibtsnicht'); await wait(T, () => T.S.has('ladder.up')); assert.deepEqual(T.heard(/ladder/), [], 'auf Vorrat heißt still');
});

test('Regal: Durchsagen kommen auf Zuruf, wechseln sich ab und geben ihren Speicher zurück', async () => {
  let say; const T = await setup({ eager: false, staff: { createAnnouncer: (o) => ({ update() { say = o.say; } }) } }), told = []; await wait(T, () => say); T.heard();
  for (let i = 0; i < 4; i++) { assert.ok(say('ansage.kill', { prio: 2 }) > 0, 'angenommen'); assert.equal(say('ansage.moin', { prio: 1 }), 0, 'die wartende geht vor'); await wait(T, () => T.S.voices.some((v) => v.name === 'ansage.kill')); told.push(T.heard(/ansage/)[0].v); assert.ok(T.S.has('ansage.kill')); T.run(2.5); assert.ok(!T.S.has('ansage.kill'), 'danach wieder weg'); }
  for (let i = 1; i < 4; i++) assert.notEqual(told[i], told[i - 1]); say('ansage.kill', { prio: 1 }); say('ansage.moin', { prio: 3 }); await wait(T, () => T.S.voices.some((v) => v.name === 'ansage.moin')); assert.deepEqual(names(T.heard(/ansage/)), ['ansage.moin'], 'Wichtigeres fällt auch der wartenden ins Wort');
  T.run(3); T.S.setVolume(0, 'ansage'); assert.equal(say('ansage.kill', { prio: 5 }), 0); assert.equal(say('ansage.gibtsnicht'), 0);
});

test('Regal: Von den Arbeitern bleibt einer, der rechnet auf Zuruf', () => workshop(({ K, made }) => {
  const bus = createBus(), S = createSound({ bus, me: fighter('me'), staff: {} }), [a, b] = made, all = K.list(), out = (w) => w.jobs.map((j) => j[0]); for (const w of made) w.get({ list: all.filter((s) => !s.bus) }); for (const w of made) w.get({ more: all.filter((s) => s.bus !== 'musik') });
  assert.ok(![...out(a), ...out(b)].some((n) => /^(parcel|ladder|course|sky|ansage|ui\.license|amb\.(pool|open|sparrow))/.test(n))); assert.ok(out(a).concat(out(b)).includes('amb.harbour')); a.work(1e4); b.work(1e4); assert.equal(S.ready, 1); assert.ok(!a.dead && b.dead, 'einer macht Feierabend, einer bleibt');
  S.unlock(); S.update(0.016, fighter('me'), []); bus.emit('parcel', { what: 'land', id: null, x: 3, y: 0, z: 0 }); assert.equal(out(a).length, 16); assert.equal(a.said.at(-1), 'parcel.land', 'und der Gesuchte zuerst'); assert.ok(S.ready < 1); a.work(1e4); assert.equal(S.ready, 1); assert.ok(S.voices.some((v) => v.name === 'parcel.land')); assert.ok(!a.dead); S.dispose(); assert.ok(a.dead);
}));

test('Vor dem ersten Klick: kein Eingang für die Musik, aber die Regler merken sich ihren Stand', () => workshop((W) => {
  let say; const S = createSound({ bus: createBus(), me: fighter('me'), staff: { createAnnouncer: (o) => ({ update() { say = o.say; } }) }, eager: true }), all = W.K.list(), lane = (name) => { const [gain] = W.ctx.played.findLast((q) => q.info.name === name).to; return [...gain.to][0].gain; };
  assert.equal(S.context, null); assert.equal(S.music, null); S.setVolume(0, 'ansage'); S.setVolume(0.5, 'umgebung'); S.setVolume(NaN, 'ansage'); S.setVolume(0.5, 'gibtsnicht'); for (const w of W.made) w.get({ list: all.filter((s) => !s.bus) }); for (const w of W.made) { w.get({ more: all }); w.work(1e4); }
  S.unlock(); assert.equal(S.context, W.ctx); assert.ok(S.music instanceof Knot && S.music.to.size === 1, 'der Eingang hängt an der Kette'); const go = () => { W.ctx.advance(0.016); S.update(0.016, fighter('me'), []); }; go(); go(); near(lane('amb.harbour').goal, 0.25 * 0.21, 1e-9, 'Umgebung halb'); S.setVolume(0, 'umgebung'); assert.equal(lane('amb.harbour').goal, 0);
  assert.equal(say('ansage.moin', { prio: 5 }), 0, 'Ansage aus'); S.setVolume(0.5, 'ansage'); assert.ok(say('ansage.moin', { prio: 5 }) > 0); near(lane('ansage.moin').goal, 0.25 * 0.65, 1e-9, 'Ansage leiser'); S.dispose(); assert.equal(S.context, null); assert.equal(S.music, null);
}));

/* ------------------------------------------------------- Räume: Hall und Außenwelt */
// Ein Platz mit einer Halle um (0, -40), 28 x 9 x 22 m, Tor 4 x 4 m nach Süden
const LAND = (() => { const { B, solids } = createKit(); B(-100, -1, -100, 100, 0, 100); B(-14.2, 0, -51, -14, 9, -29); B(14, 0, -51, 14.2, 9, -29); B(-14, 0, -51.2, 14, 9, -51); B(-14.2, 9, -51.2, 14.2, 9.2, -28.8); B(-14, 0, -29, -2, 9, -28.8); B(2, 0, -29, 14, 9, -28.8); B(-2, 4, -29, 2, 9, -28.8); return new World(solids); })();
const ECHO = (t60, wet, z = 20) => ({ min: [-3, 0, z], max: [3, 3, z + 30], t60, wet });
const into = (T, n) => [...T.ctx.nodes].filter((q) => q.to.has(n));
// Alle Hallgeräte: das erste ist der Hafen, dann die Räume mit Eingang, Seiteneingang und Ausgang
const rooms = (T) => { const [port, ...l] = [...T.ctx.nodes].filter((n) => n.art === 'hall'); return { port: [...port.to][0].gain, l: l.map((n) => { const [send, side] = into(T, n); return { n, send: send.gain, side, out: [...n.to][0].gain }; }) }; };
const veil = (T) => { const comp = [...T.ctx.nodes].find((n) => n.art === 'kompressor'), g = into(T, comp).find((n) => into(T, n).some((f) => f.art === 'filter')); return { gain: g.gain, hz: into(T, g).find((f) => f.art === 'filter').frequency }; };
const settled = async (T) => { while (T.S.ready < 1) await new Promise((r) => setTimeout(r, 2)); T.run(0.2); };
const house = async (map = {}, more) => { const T = await setup(more); T.go = (x, z, y = 0) => { Object.assign(T.me.s, { x, y, z }); T.run(0.4); }; T.S.setWorld({ world: LAND, map: { id: 'x', water: {}, ...map } }); await settled(T); return T; };

test('Räume: Drinnen hallt es, der Hafen und die Außenwelt treten zurück, draußen steht jeder Eingang auf genau 0', async () => {
  const T = await house(), calm = (text) => { const { port, l } = rooms(T); assert.equal(l.length, 3, 'Container, Gang, Halle'); for (const r of l) assert.deepEqual([r.send.goal, r.out.goal], [0, 0], text); assert.equal(port.goal, 1.6); assert.deepEqual([veil(T).gain.goal, veil(T).hz.goal], [1, 22050]); assert.deepEqual({ ...T.S.room }, { t60: 0, wet: 0, k: 0 }); };
  calm('von Anfang an'); T.go(0, -40); const { port, l } = rooms(T), on = l.filter((r) => r.send.goal > 0), { t60, wet, k } = T.S.room; assert.ok(t60 === 2.2 && k > 0.9 && wet >= 0.3 && wet <= 0.45); assert.equal(on.length, 1);
  near(on[0].send.goal, wet / (1 - wet), 0.011); near(on[0].out.goal, k, 0.041); near(port.goal, 1.6 * (1 - 0.75 * k), 0.05); near(veil(T).gain.goal, 1 - k / 2, 0.021); near(veil(T).hz.goal, 1500, 200); assert.equal(on[0].n.normalize, false); assert.equal(on[0].n.buffer.numberOfChannels, 2);
  assert.equal(T.S.room, T.S.room, 'kein neues Objekt bei jedem Blick'); T.go(0, 0); calm('wieder draußen'); T.go(0, -40); T.S.setWorld({}); T.run(5); assert.equal(rooms(T).l.length, 0, 'ohne Karte keine Räume'); assert.equal(rooms(T).port.goal, 1.6); assert.equal(T.S.room.k, 0);
});

test('Räume: map.echo geht vor, wet 0 heißt keiner, echo() geht vor allem', async () => {
  const T = await house({ echo: [ECHO(2.4, 0.5), { min: [-14, 0, -51], max: [14, 9, -29], t60: 1, wet: 0 }] }), on = () => rooms(T).l.filter((r) => r.send.goal > 0).map((r) => +r.send.goal.toFixed(3)); assert.equal(rooms(T).l.length, 4, 'drei übliche und der eigene, für wet 0 keiner');
  T.go(0, 30); assert.deepEqual({ ...T.S.room }, { t60: 2.4, wet: 0.5, k: 1 }); assert.deepEqual(on(), [1], 'so viel Hall wie Direktschall'); near(veil(T).hz.goal, 1500, 1); T.go(0, -40); assert.equal(T.S.room.k, 0, 'in der Halle ausdrücklich keiner'); assert.deepEqual(on(), []);
  T.S.echo(1.7, 0.4); await settled(T); assert.deepEqual({ ...T.S.room }, { t60: 1.7, wet: 0.4, k: 1 }); assert.deepEqual(on(), [0.667]); T.S.echo(2.2, 0.25); T.run(0.2); assert.deepEqual(on(), [0.333], 'gibt es schon, gilt sofort'); T.S.echo(1, 0); T.run(0.2); assert.deepEqual(on(), []); assert.equal(T.S.room.k, 0);
  for (const v of [null, undefined, NaN, 0, -2, 'x']) { T.S.echo(1.7, 0.4); T.S.echo(v); assert.equal(T.S.room.k, 0); } T.go(0, 30); assert.equal(T.S.room.t60, 2.4, 'wieder selbst erkannt'); T.run(4); assert.equal(rooms(T).l.length, 4, 'der von Hand ist wieder weg');
  const N = await setup(); N.S.echo(1.2, 0.5); await settled(N); assert.deepEqual({ ...N.S.room }, { t60: 1.2, wet: 0.5, k: 1 }, 'auch ohne Welt'); assert.equal(rooms(N).l.length, 1);
});

test('Räume: Der Kartenwechsel holt, was die neue Karte braucht, blendet aus und räumt auf', async () => {
  const T = await house({ echo: [ECHO(2.4, 0.5), ECHO(3, 0.4, 60)] }); assert.equal(rooms(T).l.length, 5); T.go(0, 30); const bare = () => { T.run(4); return T.ctx.nodes.size - T.S.voices.reduce((n, v) => n + v.nodes.length, 0); }, old = rooms(T).l.find((r) => r.send.goal > 0), n = bare();
  T.S.setWorld({ world: LAND, map: { id: 'y', water: {}, echo: [ECHO(2.4, 0.3), ECHO(0.9, 0.4, 60)] } }); assert.ok(T.S.ready < 1); assert.ok(T.ctx.nodes.has(old.n)); await settled(T); near(T.S.room.wet, 0.3, 1e-9); assert.equal(bare(), n, 'nichts bleibt liegen'); assert.equal(rooms(T).l.length, 5);
  T.S.setWorld({ world: LAND, map: { id: 'z', water: {} } }); T.frame(); assert.ok(T.ctx.nodes.has(old.n) && old.out.goal === 0, 'erst ausblenden'); T.run(5); assert.ok(!T.ctx.nodes.has(old.n)); assert.equal(rooms(T).l.length, 3); T.S.dispose(); T.S.echo(1, 0.5); T.S.setWorld({ world: LAND, map: { echo: [ECHO(1, 0.5)] } });
});

test('Räume: Waffen, Schritte und Nachladen hallen, Treffer, Menü, Musik und Ansage bleiben trocken', async () => {
  const M = band(), T = await house({}, { staff: M }); T.go(0, -40); const [room] = rooms(T).l.filter((r) => r.send.goal > 0), reach = (n, seen = new Set()) => { if (!seen.has(n)) { seen.add(n); for (const q of n.to) reach(q, seen); } return seen; };
  const wet = (name, o) => { T.heard(); T.S.play(name, o); const [h] = T.heard(); assert.ok(h, name); const r = reach(h.src).has(room.n); T.run(1); return r; };
  for (const n of ['ar.shot', 'shotgun.pump', 'step.stone', 'jump', 'slide.start', 'land.metal']) assert.ok(wet(n), n); assert.ok(wet('boom', { pos: { x: 5, y: 1, z: -35 } })); for (const n of ['hit.body', 'hit.kill', 'hurt', 'ui.click', 'match.start', 'ansage.moin', 'musik.menu.a']) assert.ok(!wet(n), n);
  assert.ok(!reach(T.S.music).has(room.n)); T.run(3); assert.equal([...T.ctx.running()].filter((q) => q.info.name === 'amb.harbour').some((q) => reach(q).has(room.n)), false, 'die Außenwelt hallt nicht');
});

test('Räume: Schritte in der Unterführung bringen von draußen deren Hall mit', async () => {
  const T = await house({ echo: [ECHO(2.4, 0.5)] }), step = (z) => { T.heard(); T.S.play('step.stone', { pos: { x: 0, y: 0, z } }); const [h] = T.heard(); return rooms(T).l.find((r) => [...h.src.to][0].to.has(r.side) || [...[...h.src.to][0].to].some((g) => g.to.has(r.side)) || [...h.src.to].some((f) => [...f.to].some((g) => [...g.to].some((q) => q.to.has(r.side))))); };
  T.go(0, 12); assert.equal(T.S.room.k, 0); assert.equal(step(5), undefined, 'draußen trocken'); const r = step(24); assert.ok(r, 'aus dem Kasten'); assert.equal(r.out.goal, 1); assert.equal(r.send.goal, 0, 'meine eigenen nicht'); assert.ok([...T.ctx.nodes].some((n) => n.art === 'gain' && n.to.has(r.side) && n.gain.value > 0.1));
  T.go(0, 24); assert.equal(step(26), undefined, 'drinnen geht es schon über den Bus'); T.go(0, 12); assert.equal(rooms(T).l.find((q) => q.n === r.n).out.goal, 0); assert.equal(step(24), undefined, 'solange mein eigener Nachhall noch läuft'); T.run(2.5); assert.ok(step(24));
});

test('Räume: Der Arbeiter für das Regal rechnet sie auch noch, wenn alles andere fertig ist', () => workshop(({ K, made }) => {
  const S = createSound({ bus: createBus(), me: fighter('me'), staff: {}, eager: true }), [a, b] = made, all = K.list(), rooms = () => a.jobs.map((j) => j[0]).filter((n) => /^#raum/.test(n)); S.setWorld({ world: LAND, map: { echo: [ECHO(2.4, 0.5)] } }); for (const w of made) w.get({ list: all.filter((s) => !s.bus) }); for (const w of made) w.get({ more: all });
  for (const w of [a, b]) w.work(1e4); assert.equal(S.ready, 1); assert.ok(!a.dead && b.dead); S.unlock(); S.setWorld({ world: LAND, map: { echo: [ECHO(2.4, 0.5), ECHO(3, 0.5, 60)] } }); assert.deepEqual(rooms(), ['#raum:3:6x3x30'], 'nur der neue'); S.echo(1.5); assert.deepEqual(rooms(), ['#raum:3:6x3x30', '#raum:1.5']); a.work(9); assert.equal(S.ready, 1); S.dispose(); assert.ok(a.dead);
}));

test('Räume: prepare() bestellt sie, sobald die Karte steht, settled() baut sie vor dem ersten Bild ein', async () => {
  const T = await setup(), map = { id: 'x', water: {}, echo: [ECHO(2.4, 0.5), ECHO(1, 0)] }; T.S.prepare({ map }); assert.ok(T.S.ready < 1); await T.S.settled(9000); assert.equal(rooms(T).l.length, 1, 'der eigene, für wet 0 keiner');
  T.S.setWorld({ world: LAND, map }); await T.S.settled(9000); assert.equal(rooms(T).l.length, 4, 'dazu die drei üblichen, ohne ein Bild dazwischen'); const n = T.ctx.nodes.size; T.S.prepare({ map }); await T.S.settled(); assert.equal(T.ctx.nodes.size, n, 'nichts doppelt');
  T.S.setWorld({ world: LAND, map: { id: 'y', water: {}, echo: [ECHO(3, 0.5)] } }); await T.S.settled(0); assert.equal(rooms(T).l.length, 4, 'wer trödelt, hält die Runde nicht auf'); await settled(T); assert.equal(rooms(T).l.length, 5);
  for (const v of [undefined, {}, { map: null }, { map: { echo: 'x' } }]) T.S.prepare(v); T.S.dispose(); T.S.prepare({ map }); await T.S.settled();
});

test('Räume: settled() zieht sie beim Arbeiter vor', () => workshop(({ K, made }) => {
  const S = createSound({ bus: createBus(), me: fighter('me'), staff: {}, eager: true }), [a, b] = made; for (const w of made) w.get({ list: K.list().filter((s) => !s.bus) });
  S.unlock(); S.prepare({ map: { echo: [ECHO(3, 0.5, 60)] } }); S.settled(0); assert.deepEqual([...a.said, ...b.said], ['#raum:3:6x3x30']); S.dispose();
}));

/* ------------------------------------------------------------- Klänge an Orten */
const HUM = /^amb\.(neon|fan|fall|train|pfeife)$/, humming = (T) => T.ctx.running().filter((q) => HUM.test(q.info.name) && !(q.end < Infinity)).map((q) => q.info); // was gerade klingt und nicht schon ausblendet
const street = (map = {}, more = {}, set = {}) => setup(set).then((T) => { T.S.setWorld({ world: null, map: { id: 'x', water: {}, ...map }, ...more }); T.go = (x, z, sec = 1) => { T.me.s.x = x; T.me.s.z = z; T.run(sec); }; T.run(1); return T; });
const sign = (name, x, z, gain) => ({ name, at: [x, 2, z], ...(gain === undefined ? {} : { gain }) });

test('Klänge an Orten: Nur was in Hörweite ist, hat eine Quelle, näher ist lauter und heller, sie zählen zur Umgebung', async () => {
  const T = await street({ sounds: [sign('amb.neon', 4, 0), sign('amb.neon', 40, 0), sign('amb.fall', 40, 0, 2), sign('amb.pfeife', 0, 25)] }), at = (name) => humming(T).filter((h) => h.name === name);
  assert.deepEqual(names(humming(T)).sort(), ['amb.fall', 'amb.neon', 'amb.pfeife'], 'das ferne Schild schweigt, unbekannte Namen tragen 30 m'); const [n] = at('amb.neon'); assert.ok(n.src.loop && n.where === 'hrtf'); const g = n.level.goal, hz = [...n.src.to][0].frequency.goal; assert.ok(g > 0.02);
  T.go(-5, 0); assert.ok(n.level.goal < g * 0.6 && n.level.goal > 0); assert.ok([...n.src.to][0].frequency.goal < hz); T.go(-20, 0); assert.equal(at('amb.neon').length, 0); T.go(40, 0); assert.equal(at('amb.neon').length, 1); assert.notEqual(at('amb.neon')[0].src, n.src);
  const lane = [...at('amb.neon')[0].panner.to]; assert.equal(lane.length, 1); const [vol] = lane, was = vol.gain.goal; T.S.setVolume(0.5, 'umgebung'); near(vol.gain.goal, was / 4, 1e-9); T.S.setVolume(0, 'umgebung'); assert.equal(vol.gain.goal, 0); assert.ok(T.S.voices.every((v) => !HUM.test(v.name)), 'sie nehmen niemandem den Platz weg');
  T.S.setWorld({ map: { id: 'y', water: {} } }); T.run(2); assert.deepEqual(humming(T), []); T.S.dispose();
});

test('Klänge an Orten: höchstens acht zugleich, die nächsten, und wer klingt, wird nicht dauernd ausgetauscht', async () => {
  const T = await street({ sounds: Array.from({ length: 40 }, (_, i) => sign('amb.fan', i * 1.5, 0)) }), xs = () => humming(T).map((h) => h.panner.positionX.value).sort((a, b) => a - b); assert.deepEqual(xs(), [0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5]);
  T.go(30, 0); assert.equal(xs().length, 8); assert.ok(xs().every((x) => Math.abs(x - 30) <= 6.1), xs().join(' ')); T.heard(); for (let i = 0; i < 300; i++) { T.me.s.x = 30 + Math.sin(i / 9) * 0.5; T.frame(); } assert.equal(T.heard(HUM).length, 0, 'auf der Stelle treten startet nichts neu'); const starts = new Set(T.ctx.played.filter((q) => HUM.test(q.info.name)).map((q) => q.buffer)); assert.equal(starts.size, 1);
});

test('Klänge an Orten: Hinter einer Wand dumpf und leiser, weich, und wer in der Wand steckt, zählt als sichtbar', async () => {
  let wall = false; const asked = [], world = { sees: (...a) => { asked.push(a); return !wall; }, ray: () => ({}) }, T = await street({ sounds: [sign('amb.neon', 4, 0)] }, { world }), [h] = humming(T), tone = [...h.src.to][0].frequency, g = h.level.goal, hz = tone.goal;
  const [, , , x, y, z] = asked.at(-1); near(Math.hypot(4 - x, 2 - y, z), 0.6, 1e-6, 'gefragt wird ein Stück davor'); assert.ok(x < 4); asked.length = 0; T.run(2); assert.ok(asked.length >= 9 && asked.length <= 12, `${asked.length} Strahlen in 2 s`);
  wall = true; h.level.log.length = 0; T.run(1.5); near(h.level.goal / g, 0.55, 0.03); assert.ok(tone.goal < 2000 && tone.goal > 1200, tone.goal); assert.ok(h.level.log.length > 4, 'gleitet'); wall = false; T.run(1.5); near(h.level.goal, g, 0.03 * g); near(tone.goal / hz, 1, 0.05);
});

test('Fahrende Klänge: Ort und Tonhöhe kommen jedes Bild von der Karte, die zwei nächsten Kopien, off schweigt', async () => {
  const train = { sound: 'amb.train', at: [{ x: -80, y: 1, z: 10, on: true }, { x: 300, y: 1, z: 10, on: true }, { x: 60, y: 1, z: 10, on: true }, { x: 5, y: 1, z: 10, on: false }] }, T = await street({ env: { movers: [train, { mesh: 'stumm', at: [{ x: 0, y: 0, z: 0, on: true }] }] } }), xs = () => humming(T).map((h) => h.panner.positionX.value).sort((a, b) => a - b);
  assert.deepEqual(xs(), [-80, 60], 'zwei von vieren'); const h = humming(T).find((q) => q.panner.positionX.value === -80), rate = h.src.playbackRate, drive = (sec, v) => T.run(sec, (dt) => { train.at[0].x += v * dt; }); near(rate.goal, 1, 1e-9); drive(2, 25); const near1 = rate.goal; assert.ok(near1 > 1.06 && near1 < 1.09, `kommt: ${near1}`); near(h.panner.positionX.value, -30, 1);
  drive(3, 25); assert.ok(rate.goal > 0.92 && rate.goal < 0.95, `fährt weg: ${rate.goal}`); T.run(1.5); near(rate.goal, 1, 0.004, 'steht'); train.at[0].x = -60; T.frame(); near(rate.goal, 1, 0.004, 'ein Sprung ist keine Fahrt'); train.at[0].on = false; T.run(0.5); assert.deepEqual(xs(), [60]); train.at[0].on = true; T.run(0.5); assert.deepEqual(xs(), [-60, 60]);
  train.at.length = 0; T.run(0.5); assert.deepEqual(xs(), []); delete train.at; T.run(0.5); assert.deepEqual(xs(), []); train.at = [{ x: 9, y: 0, z: 0 }]; T.run(0.5); assert.deepEqual(xs(), [9], 'on darf fehlen');
});

test('Klänge an Orten: kommen erst mit der Karte aus dem Regal und verschwinden mit ihr, auch wenn die Schleife bleibt', async () => {
  const T = await setup({ eager: false, places: PLACES }), has = (n) => T.S.has(n); assert.ok(!has('amb.neon') && !has('amb.train')); T.S.setWorld({ map: { id: 'kran', sounds: [sign('amb.neon', 2, 0)], env: { movers: [{ sound: 'amb.train' }] } } }); assert.ok(T.S.ready < 1); await wait(T, () => has('amb.neon') && has('amb.train')); assert.ok(!has('amb.fan')); T.run(0.5); assert.deepEqual(names(humming(T)), ['amb.neon']);
  T.S.setWorld({ map: { id: 'kran', sounds: [sign('amb.fan', 2, 0)] } }); await wait(T, () => has('amb.fan')); assert.ok(!has('amb.neon') && !has('amb.train') && has('amb.harbour')); T.run(1.5); assert.deepEqual(names(humming(T)), ['amb.fan']); T.S.setWorld({}); assert.ok(!has('amb.fan'));
});

test('Klänge an Orten: Bringt die Karte keine mit, gelten die aus places.js, eigene gehen vor, auch eine leere Liste', async () => {
  const T = await setup({ places: { ...PLACES, kran: { ...PLACES.kran, spots: [sign('amb.fan', 3, 0)] } } }), go = (map) => { T.S.setWorld({ map: { water: {}, ...map } }); T.run(2); return names(humming(T)); };
  assert.deepEqual(go({ id: 'kran' }), ['amb.fan']); assert.deepEqual(go({ id: 'kran', sounds: [sign('amb.neon', 3, 0)] }), ['amb.neon']); assert.deepEqual(go({ id: 'kran', sounds: [] }), []); assert.deepEqual(go({ id: 'kran', env: { movers: [{ sound: 'amb.train', at: [{ x: 5, y: 1, z: 0 }] }] } }).sort(), ['amb.fan', 'amb.train'], 'Fahrendes kommt dazu'); assert.deepEqual(go({ id: 'mond' }), []);
});

test('Klänge an Orten: Mit every meldet sich etwas ab und zu, nur in Hörweite und dann bald, immer vom selben Fleck', async () => {
  const T = await street({ sounds: [{ ...sign('amb.pfeife', 0, 6, 0.5), every: [10, 12] }, { ...sign('amb.neon', 60, 0), every: 'oft' }] }, {}, { rnd: () => 0.5 }), calls = () => T.heard(/^amb\.pfeife$/); T.heard();
  T.run(4); const [h, ...more] = calls(); assert.ok(h && !more.length, 'einmal'); assert.ok(!h.src.loop); assert.deepEqual([h.panner.positionX.value, h.panner.positionY.value, h.panner.positionZ.value], [0, 2, 6]);
  T.run(9); assert.equal(calls().length, 0); T.run(3); assert.equal(calls().length, 1, 'alle 11 s'); T.go(0, -40, 30); assert.equal(calls().length, 0, 'zu weit weg'); T.go(0, 0, 1); assert.equal(calls().length, 1, 'wer vorbeikommt, hört es gleich');
  T.go(60, 2, 2); assert.equal(humming(T).length, 1, 'ein kaputtes every ist ein Dauerklang'); T.S.setWorld({ map: { id: 'y', water: {} } }); T.go(0, 0, 14); assert.equal(calls().length, 0);
});

test('Klänge an Orten: Im Hafen gibt es jeden Klang, keiner steckt in einer Wand, und zu jedem kann man sich danebenstellen', async () => {
  const { PLACES: P } = await import('../sound/places.js'), { list, later } = await import('../sound/worker.js'), { buildMap } = await import('../../../js/map.js'), have = new Map([...list(), ...await later()].map((c) => [c.name, c]));
  for (const id of ['kranplatz', 'nacht']) {
    const map = buildMap({ night: id === 'nacht' }), W = new World(map.solids, map.water?.y), l = P[id].spots; assert.ok(l.length > 15);
    for (const { name, at: [x, y, z], gain, every } of l) {
      const wo = `${name} auf ${id} bei ${[x, y, z]}`; assert.ok(have.has(name), wo + ' gibt es nicht'); assert.ok(gain > 0 && gain <= 1.5, wo); assert.equal(!every, !!have.get(name).loop, wo + ': Schleifen ohne every, alles andere mit');
      if (name === 'amb.loo') { assert.ok(W.solid(x, y - 0.05, z, 0.05, 0.1), wo + ': soll im Klohäuschen sitzen, sonst klingt es nicht dumpf'); continue; }
      assert.ok(!W.solid(x, y - 0.05, z, 0.05, 0.1), wo + ' steckt in einem Körper'); let near = 0;
      for (let i = 0; i < 48; i++) for (const r of [1.5, 3, 5]) { // auf dem Boden daneben: frei stehen und hinsehen
        const a = i / 48 * Math.PI * 2, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r, H = W.ray(X, y + 1.2, Z, 0, -1, 0, 16), Y = y + 1.2 - H.t; if (!H.brush || Y < (map.water?.y ?? -9) + 0.5 || W.solid(X, Y + 0.05, Z, 0.35, 1.7)) continue;
        const dx = X - x, dy = Y + 1.62 - y, dz = Z - z, k = every ? 0 : Math.min(0.6, Math.hypot(dx, dy, dz) / 2) / Math.hypot(dx, dy, dz); if (W.sees(X, Y + 1.62, Z, x + dx * k, y + dy * k, z + dz * k)) near++;
      }
      assert.ok(near > 2, wo + ' hört man nur durch die Wand');
    }
  }
});

test('Räume und Orte: kaputte Kartenfelder werfen nichts', async () => {
  const bad = [null, undefined, 7, 'x', {}, [], NaN, { name: 'amb.neon' }, { name: 'amb.neon', at: null }, { name: 'amb.neon', at: [1, 2] }, { name: 'amb.neon', at: [NaN, 0, 0] }, { name: 'amb.neon', at: ['a', 'b', 'c'] }, { name: 'gibtsnicht', at: [1, 1, 1] }, { name: 5, at: [1, 1, 1] }, { name: '', at: [1, 1, 1] }, { at: [1, 1, 1] }, { name: 'amb.fan', at: [1, 1, 1], gain: 0 }, { name: 'amb.fan', at: [1, 1, 1], gain: -3 }];
  const cars = [null, 3, 'x', {}, { sound: null }, { sound: 9 }, { sound: 'gibtsnicht', at: [{ x: 1, y: 1, z: 1 }] }, { sound: 'amb.train' }, { sound: 'amb.train', at: null }, { sound: 'amb.train', at: 5 }, { sound: 'amb.train', at: {} }, { sound: 'amb.train', at: [null, undefined, 4, {}, { x: NaN, y: 0, z: 0 }, { x: 1, y: 0, z: '2' }, { on: true }] }];
  const T = await street(); for (const world of [null, LAND, { sees: () => true, ray: () => ({}) }]) for (const map of [{ echo: bad, sounds: bad, env: { movers: cars } }, { echo: 5, sounds: 'abc', env: 7 }, { echo: {}, sounds: {}, env: { movers: {} } }, { env: null }, null]) { T.S.setWorld({ world, map }); T.run(0.6); assert.deepEqual(humming(T), []); }
  T.S.setWorld({ map: { sounds: [{ name: 'amb.neon', at: [1, 1, 1], gain: NaN }, { name: 'amb.pool', at: [2, 1, 1] }], env: { movers: [{ sound: 'amb.train', at: [{ x: 3, y: 0, z: 0 }] }] } } }); T.run(0.6); assert.equal(humming(T).length, 2, 'was heil ist, klingt trotzdem'); for (const n of T.ctx.nodes) if (n.gain) assert.ok(Number.isFinite(n.gain.goal));
  const S = createSound({ bus: createBus() }); S.setWorld({ world: LAND, map: { echo: [ECHO(1, 0.5)], sounds: [sign('amb.neon', 1, 1)], env: { movers: [{ sound: 'amb.train' }] } } }); S.echo(2, 0.5); S.update(0.016, null, []); S.echo(null); assert.equal(S.ready, 1, 'ohne Web Audio passiert nichts'); S.dispose();
});

/* ------------------------------------------- Heiße Kartoffel, Scheibenjagd */
const SCALE = [0, 2, 4, 7, 9], pitchOf = (h) => Math.round(12 * Math.log2(h.rate)), fuses = (T) => T.ctx.running().filter((s) => s.info.name === 'potato.fuse' && s.end === Infinity);
async function hot() { // Ich und drei andere, von ihnen einer weit weg. pass(was, von, an, Hitze)
  const T = await setup(), at = { me: 0, b: 6, c: -8, d: 60 }; for (const id of ['b', 'c', 'd']) T.all.push(fighter(id, at[id])); T.run(0.1); T.heard();
  T.it = (what, from, to, left = 1, more) => { T.heard(); T.bus.emit('potato', { what, from, to, x: at[String(to).replace('r:', '')] ?? 0, y: 1, z: 0, left, ...more }); return T.heard(); };
  return T;
}
test('Kartoffel: Wer sie bekommt, hört es bei sich, wer sie los ist, atmet auf, alle anderen hören den Ort', async () => {
  const T = await hot(), it = (...a) => { const l = T.it(...a); T.run(0.5); return l.map((h) => [h.name, h.where !== 'stereo']); };
  assert.deepEqual(it('get', null, 'b'), [['potato.light', true]]); assert.deepEqual(it('get', null, 'me'), [['potato.light', false], ['potato.mine', false]]); assert.deepEqual(it('pass', 'me', 'b'), [['potato.pass', true], ['potato.free', false]]);
  assert.deepEqual(it('pass', 'b', 'me'), [['potato.pass', false], ['potato.mine', false]]); assert.deepEqual(it('pass', 'b', 'c'), [['potato.pass', true]]); assert.deepEqual(it('boom', null, 'c'), [['potato.boom', true]]); assert.deepEqual(it('boom', null, 'me'), [['potato.boom', false]]); assert.deepEqual(it('gibtsnicht', null, 'b'), []);
  const [p] = T.it('pass', 'b', 'c'); assert.ok(p.panner.positionX.value < -7, 'von links');
  T.all.push(replay('r:me', 0, 0), replay('r:b', 6, 0)); for (const [what, from, to, l] of [['get', null, 'r:me', ['potato.light']], ['pass', 'r:b', 'r:me', ['potato.pass']], ['pass', 'r:me', 'r:b', ['potato.pass']]]) assert.deepEqual(names(T.it(what, from, to, 1, { replay: true })), l, 'in der Wiederholung nur, was am Ort klingt');
});
test('Kartoffel: Das Ticken klettert mit der Hitze die Tonleiter hoch', async () => {
  const T = await hot(), l = []; for (let left = 1; left > 0; left -= 0.02) { l.push(T.it('tick', null, 'b', left)[0]); T.run(0.12); }
  const up = l.map(pitchOf); assert.ok(up.every((x, i) => SCALE.includes(x) && x >= (up[i - 1] ?? 0)), up.join(' ')); assert.equal(up[0], 0); assert.equal(up.at(-1), 9); l.forEach((h, i) => assert.equal(h.name, 1 - i * 0.02 < 0.33 ? 'potato.hot' : 'potato.tick')); assert.ok(l.every((h) => h.where === 'hrtf')); assert.equal(T.it('tick', null, 'me', 0.5)[0].where, 'stereo');
});
test('Kartoffel: Der Docht zischt beim Träger, läuft mit, wird mit der Hitze lauter und schneller und wandert beim Weitergeben', async () => {
  const T = await hot(), b = T.all[1]; assert.equal(fuses(T).length, 0); T.it('get', null, 'b'); T.run(0.3); const [f, ...more] = fuses(T); assert.equal(more.length, 0); assert.ok(f.loop && f.info.panner); near(f.info.panner.positionX.value, 6, 0.01); const cool = [f.info.level.goal, f.playbackRate.goal];
  b.s.z = -3; T.frame(); near(f.info.panner.positionZ.value, -3, 0.01, 'läuft mit'); b.s.z = 0; T.it('tick', null, 'b', 0.1); T.run(0.2); assert.ok(f.info.level.goal > cool[0] * 1.3 && f.playbackRate.goal > cool[1] * 1.05 && f.playbackRate.goal < 1.3, `${cool} ${f.info.level.goal} ${f.playbackRate.goal}`);
  T.it('pass', 'b', 'c', 0.6); T.run(0.1); assert.ok(f.end < Infinity); const [g] = fuses(T); assert.equal(fuses(T).length, 1); near(g.info.panner.positionX.value, -8, 0.01); T.it('tick', null, 'c', 0.5); T.run(0.1); const there = g.info.level.goal; T.it('pass', 'c', 'me', 0.5); T.run(0.3); const [me] = fuses(T); assert.equal(fuses(T).length, 1); assert.equal(me.info.where, 'stereo'); assert.ok(me.info.level.goal > 0.02 && me.info.level.goal < there * 0.8, 'bei mir leise');
  T.it('boom', null, 'me', 0); T.run(0.1); assert.equal(fuses(T).length, 0);
});
test('Kartoffel: Zwei gleichzeitig, und jede geht für sich aus', async () => {
  const T = await hot(), G = playing(T); T.run(0.5, G.step); T.it('get', null, 'b'); T.it('get', null, 'me'); T.run(0.3, G.step); assert.equal(fuses(T).length, 2); T.it('pass', 'b', 'c', 0.8); T.run(0.2, G.step); assert.equal(fuses(T).length, 2); T.it('boom', null, 'c', 0); T.run(0.1, G.step); assert.equal(fuses(T).length, 1);
  const again = () => { for (const id of ['b', 'me']) T.it('tick', null, id, 0.7); T.run(0.1, G.step); assert.equal(fuses(T).length, 2); }, none = (n, why) => { T.run(0.4, G.step); assert.equal(fuses(T).length, n, why); };
  again(); T.all[1].alive = false; none(1, 'tot'); T.all[1].alive = true; none(1); again(); T.me.alive = false; none(1, 'ich bin tot'); T.me.alive = true; again(); const b = T.all.splice(1, 1); none(1, 'weg'); T.all.push(...b); T.run(0.1, G.step); again();
  G.halt = true; none(0, 'Pause'); T.run(5, G.step); G.halt = false; none(2, 'nach der Pause zischt es weiter'); T.run(1.5, G.step); assert.equal(fuses(T).length, 0, 'lange kein Ticken: ihr Träger ist fort'); again(); T.bus.emit('match', { phase: 'end' }); none(0, 'Abpfiff'); T.bus.emit('match', { phase: 'play', left: 60 }); again(); T.S.setWorld({ map: { id: 'kran' } }); none(0, 'andere Karte');
  again(); T.old = T.all; T.all = [replay('r:me', 0, 0)]; T.me = null; T.run(0.2); assert.equal(fuses(T).length, 0, 'andere Szene'); T.run(8); T.all = T.old; for (const e of [{}, { what: 'tick' }, { what: 'pass', to: null, left: NaN }, { what: 'tick', to: 'b', left: 'x', x: NaN }, { what: 'boom', to: 'weg' }]) T.bus.emit('potato', e); T.run(2); assert.equal(fuses(T).length, 0);
});
test('Scheiben: Fünf Treffer sind eine Tonleiter, dazu Volltreffer, Flug und nach jeder fünften der Zwischenton', async () => {
  const T = await crowd(), hit = (n, more) => { T.heard(); const t = T.ctx.currentTime; T.bus.emit('target', { what: 'hit', n, of: 20, x: 9, y: 2, z: 9, ...more }); const l = T.heard(); T.run(0.7); return l.map((h) => Object.assign(h, { at: +(h.t - t).toFixed(3) })); }, l = Array.from({ length: 20 }, (_, i) => hit(i + 1));
  assert.deepEqual(l.map(([h]) => pitchOf(h)), [...SCALE, ...SCALE, ...SCALE, ...SCALE]); assert.ok(l.every(([h]) => h.name === 'target.hit' && h.where === 'stereo' && h.at === 0)); assert.deepEqual(l.map((q) => q.length), Array.from({ length: 20 }, (_, i) => (i % 5 === 4 && i < 19 ? 2 : 1))); assert.deepEqual(l[4].map((h) => [h.name, h.at]), [['target.hit', 0], ['target.split', 0.12]]);
  assert.deepEqual(hit(3, { bull: true, air: true }).map((h) => [h.name, h.at]), [['target.hit', 0], ['target.bull', 0], ['target.air', 0.022]]); assert.deepEqual(names(hit(5, { air: true })), ['target.hit', 'target.air', 'target.split']); assert.deepEqual(hit(3, { replay: true }), []);
  const done = (more) => { T.run(3); T.heard(); const t = T.ctx.currentTime; T.bus.emit('target', { what: 'done', n: 20, of: 20, ...more }); return T.heard().map((h) => [h.name, +(h.t - t).toFixed(3)]); };
  for (const medal of ['gold', 'silber', 'bronze']) assert.deepEqual(done({ medal }), [[`target.${medal}`, 0.15]]); assert.deepEqual(done({ medal: 'silber', record: true }), [['target.silber', 0.15], ['target.record', 0.6]]); for (const e of [{}, { what: 'hit' }, { what: 'hit', n: 'x', of: 0 }, { what: 'next' }, { what: 'done' }, { what: 'done', medal: 'holz' }]) T.bus.emit('target', e);
});
test('Scheiben: Die nächste ruft von dort, wo sie hängt, auch von hinter der Wand', async () => {
  const T = await setup({ occluded: () => true }), next = (x, z, y = 1.6) => { T.run(1); T.heard(); const t = T.ctx.currentTime; T.bus.emit('target', { what: 'next', n: 2, of: 20, x, y, z }); const [h] = T.heard(); near(h.t - t, 0.2, 1e-6); return h; };
  const O = await setup(), open = (x, z) => { O.run(1); O.heard(); O.bus.emit('target', { what: 'next', x, y: 1.6, z }); return O.heard()[0]; };
  for (const [x, z] of [[8, 0], [-20, -9], [0, -45], [40, 40]]) { const h = next(x, z), o = open(x, z); assert.equal(h.name, 'target.next'); assert.equal(h.where, 'hrtf', 'genau geortet, auch weit weg'); near(h.panner.positionX.value, x, 1e-6); assert.ok(h.gain > o.gain * 0.95 && (h.lowpass || 2e4) > (o.lowpass || 2e4) * 0.85, `${h.gain} ${o.gain} ${h.lowpass} ${o.lowpass}`); assert.ok((h.lowpass || 2e4) > 6000, 'hell genug zum Orten'); }
  T.run(1); T.heard(); T.bus.emit('move', { id: 'x', what: 'jump', x: 8, y: 0, z: 0 }); const [j] = T.heard(); assert.ok(j.lowpass < 5000, 'andere Klänge schluckt die Wand wie immer'); assert.ok(next(8, 0).gain / next(60, 0).gain < 5, 'und trägt über die ganze Karte');
});
test('Regal: Kartoffel und Scheiben liegen bereit, bevor es losgeht, auch auf der nächsten Karte', async () => {
  const T = await setup({ eager: false }), has = (n) => T.S.has(n), hof = { id: 'hof' }; T.run(0.2); assert.ok(!has('potato.tick') && !has('target.hit'));
  T.S.setWorld({ map: hof }); T.me.allow = [3, 4]; T.run(0.1); T.me.allow = [4]; T.me.step = 7; T.run(0.1); T.me.step = undefined; T.me.course = { n: 0 }; T.S.setWorld({ map: { id: 'schule', course: {} } }); T.run(0.1); await wait(T, () => has('course.start') && T.S.ready === 1); assert.ok(!has('potato.tick') && !has('target.hit'), 'Raketenbetrieb, Leiter und Fahrschule sind keine Kartoffel und keine Scheibenjagd');
  T.S.setWorld({ map: hof }); T.me.course = undefined; T.run(0.1); await wait(T, () => has('potato.light') && has('potato.fuse') && has('potato.boom')); assert.ok(!has('target.hit')); T.S.setWorld({ map: { id: 'kran' } }); assert.ok(!has('potato.light'), 'mit der Karte geräumt'); T.run(0.1); await wait(T, () => has('potato.light') && has('potato.tick'));
  T.me.allow = null; T.me.course = { n: 0, of: 20 }; T.run(0.1); await wait(T, () => has('target.hit') && has('target.next') && has('target.gold')); T.S.setWorld({ map: hof }); assert.ok(!has('target.hit') && !has('potato.light')); T.run(0.1); await wait(T, () => has('target.hit') && has('target.record')); assert.ok(!has('potato.light'), 'die braucht hier niemand');
  const order = [], E = await setup({ eager: false, order }), at = (n) => order.indexOf(n); E.me.parcels = 0; E.me.allow = [4]; E.frame(); await wait(E, () => E.S.ready === 1); assert.ok(at('potato.light') >= 0 && ['potato.pass', 'potato.tick', 'potato.boom'].every((n) => at(n) > at('potato.light') && at(n) < at('parcel.drop')), 'die Spielart geht vor, der erste Klang zuerst');
});

/* --------------------------------------------------------------- Silvester */
const YEAR = Array.from({ length: 11 }, (_, i) => 10 - i);
test('Silvester: Jeder Knall kommt so spät wie sein Schall, kleine leiser, und was knistert, knistert hinterher', async () => {
  const T = await setup(), t = T.ctx.currentTime, bang = (form, big, wait = 0.97, x = 200) => T.bus.emit('sky', { x, y: 90, z: -250, big, n: 1, wait, form });
  bang('kugel', true); bang('ring', false, 0.9, -200); const [a, b, ...none] = T.heard(/eve/); assert.deepEqual([a.name, b.name, none.length], ['eve.bang', 'eve.bang', 0]); near(a.t - t, 0.97, 1e-6); near(b.t - t, 0.9, 1e-6); assert.ok(a.level.goal > b.level.goal * 1.1 && a.rate < b.rate && a.pan > 0.3 && b.pan < -0.3, 'groß ist lauter und tiefer, jeder aus seiner Richtung');
  bang('knister', false); bang('weide', true); const l = T.heard(/eve/); assert.deepEqual(names(l), ['eve.bang', 'eve.crackle', 'eve.bang', 'eve.crackle']); near(l[1].t - l[0].t, 0.6, 1e-6);
  for (let i = 0; i < 60; i++) { bang(['kugel', 'knister', 'herz'][i % 3], i % 2 === 0); T.run(0.15); } assert.ok(T.S.voices.filter((v) => v.name.startsWith('eve')).length <= 12, 'im Finale kommen sechs je Sekunde, das bleibt begrenzt'); T.bus.emit('shot', shot('me', [0, 1.6, 0])); assert.ok(T.heard(/^ar.shot/).length, 'und nimmt keinem Schuss den Platz');
  for (const e of [{}, { x: NaN, y: 1, z: 1, form: 'kugel' }, { x: 1, y: 1, z: 1, wait: 'bald' }, { x: 1, y: 1, z: 1, wait: -3 }]) T.bus.emit('sky', e);
});
test('Silvester: Der Ansager zählt auf die Sekunde mit, dann tuten alle Schiffe, eine Minute lang läuten die Glocken', async () => {
  const T = await setup(), at = [], t0 = T.ctx.currentTime; for (const left of YEAR) { T.bus.emit('year', { left }); if (left) T.run(1); }
  const l = T.heard(/eve|sag/), tick = l.filter((h) => h.name === 'eve.tick'), said = l.filter((h) => h.name.startsWith('sag')); assert.deepEqual(tick.map((h) => h.v), YEAR.map((_, i) => i), 'jede Zahl ihr Ton'); assert.deepEqual(names(said), YEAR.map((n) => (n ? `sag.n${n}` : 'sag.neujahr'))); said.forEach((h, i) => near(h.t - t0, i, 0.03, 'genau auf der Zahl'));
  T.run(4); const horns = T.heard(/year.horn/); assert.equal(new Set(horns.map((h) => h.v)).size, 5, 'alle fünf Schiffe'); assert.equal(new Set(horns.map((h) => Math.round(h.pan * 10))).size, 5, 'aus fünf Richtungen'); for (const h of horns) at.push(h.level.goal); const bells = T.ctx.running().find((s) => s.info.name === 'year.bells'); assert.ok(bells?.loop && bells.info.level.goal > 0.01);
  T.run(60); assert.ok(T.heard(/year.horn/).length > 4 && !T.ctx.running().some((s) => s.info.name === 'year.bells'), 'sie antworten einander, dann ist Ruhe');
  T.bus.emit('year', { left: 0 }); T.ctx.advance(40); T.S.update(1 / 60, T.me, T.all); assert.ok(T.heard(/year.horn/).length <= 1, 'aus dem Hintergrund zurück kommen nicht alle auf einmal'); for (const e of [{}, { left: 'x' }, { left: 99 }, { left: -4 }]) T.bus.emit('year', e); T.run(1);
});
test('Silvester: Im Regal liegt nur, was der Abend braucht, und mit der Karte ist alles weg', async () => {
  const T = await setup({ eager: false }), has = (n) => T.S.has(n); assert.ok(!has('eve.bang') && !has('eve.tick') && !has('year.horn'));
  T.bus.emit('sky', { x: 200, y: 90, z: -250, big: true, wait: 0.9, form: 'kugel' }); await wait(T, () => has('eve.bang') && has('eve.tick') && has('sag.n10')); assert.ok(!has('year.horn') && !has('sag.n5'));
  T.heard(); T.bus.emit('year', { left: 10 }); assert.deepEqual(names(T.heard(/eve|sag/)).sort(), ['eve.tick', 'sag.n10'], 'beide liegen bereit'); await wait(T, () => has('year.horn') && has('year.bells') && has('sag.n9')); T.bus.emit('year', { left: 0 }); T.run(3); T.S.setWorld({ map: { id: 'kran' } });
  assert.deepEqual(['eve.bang', 'eve.tick', 'year.horn', 'year.bells', 'sag.n9', 'sag.n10'].filter(has), []); T.run(4); assert.ok(!T.ctx.running().some((s) => s.info.name.startsWith('year')), 'nichts läutet weiter');
});
