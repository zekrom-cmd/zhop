// Klang-Maschine ohne Browser: node --test modules/weapons/test/sound.test.mjs
// Der nachgebaute AudioContext klingt nicht, merkt sich aber jeden Knoten, jede Verbindung und jede Zeit und ist so streng wie ein echter.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSound } from '../sound/index.js';
import { TIMING } from '../timing.js';
import { rng } from '../sound/dsp.js';
import { newState } from '../../../js/move.js';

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
  disconnect() { this.to.clear(); }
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
}

// Alle Namen aus dem Bauplan: [Varianten, Lautstärke, Sekunden]. Der erste Wert im Puffer verrät später, welcher Klang es ist.
const NAMES = {
  'ar.shot': [5, 0.8, 0.6], 'shotgun.shot': [4, 1, 0.9], 'sniper.shot': [3, 1, 1.2], 'rocket.shot': [3, 0.8, 0.7], 'ar.far': [3, 0.6, 0.8], 'shotgun.far': [2, 0.7, 0.9], 'sniper.far': [3, 0.8, 1.4], 'rocket.far': [2, 0.6, 0.9],
  boom: [3, 1, 1.5], 'boom.far': [2, 0.8, 1.6], 'rocket.fly': [1, 0.4, 0, 1], 'melee.swing': [4, 0.5], 'melee.body': [3, 0.7], 'melee.metal': [3, 0.7], 'melee.stone': [2, 0.6], 'melee.wood': [2, 0.6],
  'ar.out': [1, 0.4], 'ar.in': [1, 0.4], 'ar.bolt': [1, 0.4], 'sniper.out': [1, 0.4], 'sniper.in': [1, 0.4], 'sniper.bolt': [2, 0.4, 0.6], 'sniper.slam': [1, 0.4], 'shotgun.pump': [2, 0.4], 'shotgun.roll': [1, 0.4], 'shotgun.shell': [4, 0.4], 'shotgun.rack': [1, 0.4],
  'rocket.open': [1, 0.4], 'rocket.in': [1, 0.4], 'rocket.close': [1, 0.4], 'ar.draw': [1, 0.4], 'shotgun.draw': [1, 0.4], 'sniper.draw': [1, 0.4], 'rocket.draw': [1, 0.4], 'melee.draw': [1, 0.4], 'gun.dry': [2, 0.4], 'gun.ads': [2, 0.2], 'scope.in': [1, 0.3], 'casing.brass': [5, 0.3], 'casing.shell': [3, 0.3],
  'step.stone': [6, 0.25], 'step.metal': [6, 0.25], 'step.wood': [5, 0.25], 'step.sand': [5, 0.25], jump: [3, 0.3], perfect: [1, 0.5], 'land.stone': [3, 0.4], 'land.metal': [3, 0.4], 'land.wood': [2, 0.4], 'land.sand': [2, 0.4], 'land.hard': [2, 0.6], 'slide.start': [2, 0.4], 'slide.stone': [1, 0.35, 0, 1], 'slide.metal': [1, 0.35, 0, 1],
  walljump: [3, 0.5], 'wallrun.start': [2, 0.35], 'wallrun.loop': [1, 0.25, 0, 1], mantle: [2, 0.35], 'hook.fire': [2, 0.5], 'hook.hit': [2, 0.5], 'hook.loop': [1, 0.3, 0, 1], 'hook.off': [2, 0.4], 'hook.miss': [1, 0.4], 'hook.no': [1, 0.3], pad: [2, 0.7], 'wind.loop': [1, 0.35, 0, 1], splash: [2, 0.6], spawn: [1, 0.4],
  'hit.body': [3, 0.55], 'hit.head': [2, 0.6], 'hit.kill': [1, 0.6], hurt: [3, 0.7], die: [1, 0.8], 'impact.stone': [4, 0.5], 'impact.metal': [5, 0.5], 'impact.wood': [3, 0.5], 'impact.sand': [3, 0.5], 'impact.body': [3, 0.5], ricochet: [4, 0.4], whizz: [4, 0.5],
  'ui.hover': [1, 0.2], 'ui.click': [1, 0.3], 'ui.back': [1, 0.3], 'ui.start': [1, 0.4], 'ui.count': [1, 0.4], 'match.start': [1, 0.7], 'match.end': [1, 0.6], 'amb.harbour': [1, 0.12, 0, 1], 'amb.gull': [4, 0.12, 2], 'amb.horn': [2, 0.14, 4], 'amb.creak': [3, 0.09, 2],
};
const KEYS = Object.keys(NAMES);
const kitchen = (names = NAMES, order = []) => ({
  list: () => Object.entries(names).map(([name, [n, gain, , loop]]) => ({ name, n, gain, loop: !!loop })),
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
  return { on(t, fn) { map.set(t, [...(map.get(t) ?? []), fn]); return () => map.set(t, map.get(t).filter((f) => f !== fn)); }, emit(t, d) { for (const fn of map.get(t) ?? []) fn(d, t); }, types: () => [...map.keys()].filter((t) => map.get(t).length) };
}
const fighter = (id, x = 0, y = 0, z = 0, more = {}) => ({ id, kind: id === 'me' ? 'me' : 'bot', alive: true, slot: 0, ads: 0, yaw: 0, pitch: 0, s: Object.assign(newState(x, y, z), { ground: true, brush: { foot: 'stone' } }), w: { rockets: [] }, ...more });

async function setup({ names, order, ...more } = {}) {
  const bus = createBus(), ctx = new Context(), me = fighter('me'), all = [me];
  const S = createSound({ bus, me: () => me, context: ctx, recipes: kitchen(names, order), rnd: rng(7), ...more });
  S.unlock();
  while (S.ready < 1) await new Promise((r) => setTimeout(r, 2));
  const T = {
    S, bus, ctx, me, all,
    frame(dt = 1 / 60) { ctx.advance(dt); S.update(dt, me, all); },
    run(sec, fn, dt = 1 / 60) { for (let t = 0; t < sec - 1e-9; t += dt) { fn?.(dt); T.frame(dt); } },
    // Was wurde seit dem letzten Aufruf gestartet?
    seen: 0,
    heard(like = /./) { const l = ctx.played.slice(T.seen); T.seen = ctx.played.length; return l.map((s) => s.info).filter((h) => like.test(h.name)); },
    walk(f, vx, vz, sec) { f.s.vx = vx; f.s.vz = vz; T.run(sec, (dt) => { f.s.x += vx * dt; f.s.z += vz * dt; }); f.s.vx = f.s.vz = 0; },
  };
  T.frame(); T.heard();
  return T;
}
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
  assert.ok(first('amb.harbour') > first('hook.loop') && order.at(-1).startsWith('amb'));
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
  T.all.push(b, n);
  const moves = ['jump', 'perfect', 'land', 'slide', 'walljump', 'wallrun', 'wallrunEnd', 'hook', 'unhook', 'hookMiss', 'hookNo', 'mantle', 'pad', 'quatsch'];
  for (const id of ['me', 'b', 'n', 'fremd', undefined]) {
    for (let slot = -1; slot < 6; slot++) {
      T.bus.emit('shot', shot(id, [3, 1.6, -4], [[0, 1, 5], [2, 0, -9, 'metal'], [1, 0, -9, 'body'], [1, 30, -9, null]], slot));
      T.bus.emit('shot', { id, slot, ox: 0, oy: 1, oz: 0 }); T.bus.emit('swing', { id, slot, t: 0.5 }); T.bus.emit('switch', { id, slot, t: 0.3 }); T.bus.emit('dry', { id, slot, t: 0 });
      for (const part of ['mag', 'open', 'shell', 'close', undefined, 'x']) T.bus.emit('reload', { id, slot, t: 1, part });
    }
    T.bus.emit('shot', shot(id, [1, 1, 1], [], 3, { n: 4, dx: 0, dy: 0, dz: -1, v: 46, life: 3.2 })); T.frame(); T.bus.emit('boom', { id, slot: 3, n: 4, x: 0, y: 0, z: -9, r: 5 });
    for (const what of moves) for (const v of [undefined, 0, 1, 20, { x: 1, y: 5, z: 2 }]) T.bus.emit('move', { id, what, v, x: 1, y: 0, z: 1, foot: what === 'land' ? 'lava' : 'metal' });
    T.bus.emit('move', { id, what: 'hook' }); T.bus.emit('move', { id }); T.bus.emit('splash', { id, x: 1, y: 0, z: 1 }); T.bus.emit('spawn', { id, x: 1, y: 0, z: 1 });
    for (const to of ['me', 'b', undefined]) { T.bus.emit('hit', { from: id, to, dmg: 20, head: true, slot: 0, x: 0, y: 0, z: 0 }); T.bus.emit('hit', { from: id, to }); T.bus.emit('hurt', { from: id, to, dmg: 20, hp: 5 }); T.bus.emit('hurt', { from: id, to }); T.bus.emit('kill', { from: id, to, slot: 0, x: 0, y: 0, z: 0 }); T.bus.emit('kill', { from: null, to }); }
    T.run(0.3);
  }
  for (const what of ['hover', 'click', 'back', 'start', 'count', 'x', undefined]) T.bus.emit('ui', { what });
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
  T.run(3, () => { if (T.ctx.currentTime >= next) { next += rate; const t = T.ctx.currentTime; T.bus.emit('shot', shot('me', [0, 1.62, 0])); late = Math.max(late, T.ctx.played.at(-2).t0 - t); } });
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

test('Nachladen läuft nach Plan und bricht bei Wechsel, Tod und Schuss ab', async () => {
  const T = await setup(), go = (slot, t, part) => { T.heard(); const t0 = T.ctx.currentTime; T.bus.emit('reload', { id: 'me', slot, t, part }); return T.heard().map((h) => [h.name, +((h.t - t0) / t).toFixed(3), h.src]); };
  const names = (l) => l.map((x) => x.slice(0, 2)), R = TIMING;
  const a = go(0, 1.55, 'mag'); assert.deepEqual(names(a), [['ar.out', R.ar.mag.out], ['ar.in', R.ar.mag.in], ['ar.bolt', R.ar.mag.bolt]]);
  T.run(0.5); T.bus.emit('switch', { id: 'me', slot: 2, t: 0.4 }); // out klang schon, in und bolt noch nicht
  assert.deepEqual(a.map(([, , s]) => s.end < T.ctx.currentTime + 0.01), [false, true, true].map((x, i) => (i ? x : a[0][2].end < T.ctx.currentTime)));
  assert.ok(T.heard().some((h) => h.name === 'sniper.draw')); T.run(2); assert.ok(a.slice(1).every(([, , s]) => s.end <= s.t0), 'nie erklungen');
  const s = go(2, 1.95, 'mag'); assert.deepEqual(names(s), [['sniper.out', R.sniper.mag.out], ['sniper.in', R.sniper.mag.in], ['sniper.slam', R.sniper.mag.bolt]]);
  T.run(1); T.bus.emit('kill', { from: 'b', to: 'me', slot: 0 }); T.run(1); assert.ok(s[2][2].end <= s[2][2].t0);
  const q = go(1, 0.36, 'shell'); assert.deepEqual(names(q), [['shotgun.shell', R.shotgun.shell.in]]);
  T.run(0.1); assert.deepEqual(names(go(1, 0.24, 'close')), [['shotgun.rack', R.shotgun.close.rack]]); assert.ok(q[0][2].end <= q[0][2].t0, 'Klick bricht ab: die Patrone kommt nicht mehr hinein');
  assert.deepEqual(names(go(1, 0.28, 'open')), [['shotgun.roll', R.shotgun.open.roll]]);
  const k = go(3, 1.85, 'mag'); assert.deepEqual(names(k), [['rocket.open', R.rocket.mag.open], ['rocket.in', R.rocket.mag.in], ['rocket.close', R.rocket.mag.close]]);
  T.run(0.3); T.bus.emit('shot', shot('me', [0, 1.6, 0], [], 3)); T.run(2); assert.ok(k.slice(1).every(([, , x]) => x.end <= x.t0));
});

test('Pumpen und Repetieren nach dem Schuss, fremdes Nachladen läuft mit', async () => {
  const T = await setup(), b = fighter('b', 4, 0, 0); T.all.push(b); T.frame(); T.heard();
  for (const [slot, name, at] of [[1, 'shotgun.pump', TIMING.shotgun.cycle.at], [2, 'sniper.bolt', TIMING.sniper.cycle.at]]) { const t = T.ctx.currentTime; T.bus.emit('shot', shot('me', [0, 1.6, 0], [], slot)); near(T.heard(new RegExp(name))[0].t - t, at, 1e-6); }
  T.bus.emit('reload', { id: 'b', slot: 0, t: 1.55, part: 'mag' });
  const h = T.heard(/ar\.in/)[0]; assert.equal(h.where, 'seite'); const pan = h.side.goal;
  b.s.x = -4; T.frame(); assert.ok(pan > 0.5 && h.side.goal < -0.5, 'der Klang geht mit dem Kämpfer mit');
  T.run(2); b.s.x = 60; T.heard(); T.bus.emit('reload', { id: 'b', slot: 0, t: 1.55, part: 'mag' }); assert.equal(T.heard().length, 0);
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

test('perfekte Hops klettern die Tonleiter hoch', async () => {
  const T = await setup(), r = [];
  for (let v = 1; v <= 14; v++) { T.bus.emit('move', { id: 'me', what: 'perfect', v, x: 0, y: 0, z: 0, foot: 'stone' }); r.push(T.heard(/perfect/)[0].rate); T.run(0.7); T.heard(); }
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

test('Kugel knapp am Kopf vorbei pfeift auf der richtigen Seite', async () => {
  const T = await setup(), whizz = (o, r) => { T.run(0.5); T.heard(); T.bus.emit('shot', shot('b', o, [r])); return T.heard(/whizz/)[0]; };
  const left = whizz([-1, 1.7, -20], [-1, 1.7, 30]), right = whizz([0.8, 1.7, -20], [0.8, 1.7, 30]);
  assert.ok(left.panner.positionX.value < -0.8 && right.panner.positionX.value > 0.6); near(left.t, T.ctx.currentTime, 1);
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
  const U = await setup(); U.ctx.advance(1); for (let i = 0; i < 30; i++) { U.ctx.advance(1 / 60); U.S.listener(0, 1, 0, 0); U.S.loops({ speed: 15, sliding: true, wallrun: false, hook: true }); }
  const l = U.heard(/loop|slide/); assert.deepEqual(l.map((h) => h.name).sort(), ['hook.loop', 'slide.stone', 'wind.loop']); U.S.loops({ speed: 0 }); U.ctx.advance(2); assert.ok(l.every((h) => h.src.over));
});

test('Zielen, Oberfläche, Runde, Lautstärke, Ducken', async () => {
  const T = await setup(); T.me.slot = 2;
  T.run(0.2, () => { T.me.ads = Math.min(1, T.me.ads + 0.1); }); assert.deepEqual(T.heard(/ads|scope/).map((h) => h.name), ['gun.ads', 'scope.in']); T.run(0.3); assert.equal(T.heard(/ads|scope/).length, 0);
  for (const what of ['hover', 'click', 'back', 'start', 'count']) T.bus.emit('ui', { what }); assert.equal(T.heard(/ui/).length, 5);
  T.bus.emit('match', { phase: 'play' }); T.bus.emit('match', { phase: 'end' }); T.S.update(0.016, null, []); T.bus.emit('match', { phase: 'play' }); assert.deepEqual(T.heard(/match/).map((h) => h.name), ['match.start', 'match.end'], 'im Menü kein Startsignal');
  const lane = (n) => { T.S.play(n); return [...T.ctx.played.at(-1).to][0]; }, out = [...T.ctx.nodes].find((n) => n.to.has(T.ctx.destination)); // Lautstärke der Stimme -> Bus -> Ducken
  T.S.setVolume(0.5); near(out.gain.goal, 0.25, 1e-9); T.S.setVolume(9); assert.equal(out.gain.goal, 1); T.S.setVolume(0.5, 'waffen'); T.S.setVolume(NaN); T.S.setVolume(1, 'gibtsnicht');
  const bus = (n) => [...lane(n).to].find((q) => q.art === 'gain' && [...q.to].some((r) => r.art === 'gain')); near(bus('ar.shot').gain.goal, 0.25, 1e-9); assert.equal(bus('hit.body').gain.goal, 1);
  const ducks = ['step.stone', 'amb.creak', 'hit.body'].map((n) => [...bus(n).to][0].gain); T.S.update(0.016, T.me, T.all); T.bus.emit('shot', shot('me', [0, 1.6, 0]));
  assert.ok(ducks[0].log[0][0] < 0.8 && ducks[1].log[0][0] < 0.7 && ducks[0].log[1][0] === 1); assert.equal(ducks[2].log.length, 0, 'Treffer werden nie geduckt');
});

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
