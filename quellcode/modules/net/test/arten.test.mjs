// Prüft Waffenleiter, Eilpaket, Nur Sniper und Heiße Kartoffel online. Start: node --test modules/net/test/arten.test.mjs
// Echte Clients an einem echten Match, Zeit und Netz sind künstlich. Bei jedem Bild vom Match muss jeder Client genau das wissen, was das Match beim Abschicken wusste.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBus } from '../../../js/bus.js';
import { createGame } from '../../../js/game.js';
import { createKit } from '../../../js/mapkit.js';
import { LADDER, MODES, POTATO } from '../../../js/modes.js';
import { M } from '../../../js/move.js';
import { World } from '../../../js/world.js';
import { buildNav } from '../../bots/index.js';
import * as logic from '../../weapons/logic.js';
import { Client } from '../client/client.js';
import { createNet } from '../index.js';
import { Match } from '../server/match.js';
import { wishes } from '../server/options.js';
import { Room } from '../server/room.js';
import { NETS, Sim, drive, wire } from './lab/net.mjs';
import { Player } from './lab/player.mjs';

LADDER.each = 500; // feste Zahl für die Probe, im Spiel darf sie sich ändern

// Der Bus verschluckt Ausnahmen und schreibt sie nur in die Konsole. Deshalb gilt hier jede Zeile dort als Fehler.
const errors = [];
console.error = (...a) => { errors.push(a.map((x) => x?.stack ?? String(x)).join(' ')); };
const check = (name, fn) => test(name, async (t) => { errors.length = 0; await fn(t); assert.deepEqual(errors, []); });
const near = (a, b, eps, what = '') => assert.ok(Math.abs(a - b) <= eps, `${what} ${a} statt ${b}`);

const kit = createKit();
kit.B(-40, -5, -40, 40, 0, 40); kit.B(-40, 0, -40, -38, 4, 40); // Boden und eine Wand
for (const [x, z] of [[-20, -20], [20, -20], [-20, 20], [20, 20], [0, 30], [0, -30]]) kit.spawn(x, 0, z);
const map = { id: 'platte', name: 'Platte', solids: kit.solids, decor: [], labels: [], pads: [], spawns: kit.spawns, killY: -2.6, mode: 'ffa', min: [-40, -5, -40], max: [40, 10, 40], water: null };
const world = new World(map.solids), plate = { map, world, nav: buildNav(map, world) };

/* ------------------------------------------------------------- Werkzeug */
const AR = 0, SHOTGUN = 1, SNIPER = 2, ROCKET = 3, MELEE = 4, DMG = [21, 110, 100, 82, 55];
const IDLE = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };
const TOLD = new Set(['ladder', 'call', 'parcel', 'potato', 'kill']);
const round = (k, x) => (typeof x === 'number' ? Math.round(x * 1000) / 1000 : x);
const toward = (s, to) => Math.atan2(s.x - to.x, s.z - to.z);

// Alles, was überall gleich sein muss, auch was bei me in der Zeile unter der Uhr steht. name: So heißt jemand im Match
function view(G, me, name = (id) => id ?? null) {
  const { hud, parcel: P, potatoes: L, goal } = G.mode, { twist } = G, h = P?.state === 'wait' || L || twist ? null : hud?.(me); // solange kein Paket da ist, steht da nur ein fester Satz. Bei der Kartoffel hängt sie am Abstand, siehe look(), und bei der Sonderschicht am eigenen Tempo
  return [
    `${G.match.phase}, Sieger ${name(G.match.winner)}`, h && `${h.title}: ${h.text}, ${h.hot}`,
    P && `Paket ${P.state} ${name(P.by)} ${P.hot}, Ring ${goal.on} ${goal.x.toFixed(2)} ${goal.y.toFixed(2)} ${goal.z.toFixed(2)} ${goal.r}`,
    L?.map((q) => `Kartoffel ${['by', 'from', 'last', 'prey'].map((k) => name(q[k]))}, ${round('', q.total)}`),
    twist && `Regeln ${twist.ids}, bei allen ${G.fighters.every((f) => f.twist === twist)}`,
    ...G.fighters.map((f) => `${name(f.id)} ${f.alive ? 'lebt' : 'tot'}, ${f.score} Punkte ${f.kills} ${f.deaths}, Stufe ${f.step}, Pakete ${f.parcels}, Waffen ${twist ? '' : f.allow}`).sort(), // die Waffen der Sonderschicht verteilt jeder selbst mit dem nächsten Tick
  ].join('\n');
}

// Zeile unter der Uhr bei der Kartoffel, und wie weit die brennenden weg sind, die nächste zuerst
function line(G, f) {
  const { at, ...h } = G.mode.hud(f);
  return { ...h, at: at && { x: at.x, z: at.z }, far: G.mode.potatoes.filter((q) => q.by).map((q) => Math.hypot(q.x - f.s.x, (q.y - f.s.y) * 1.5, q.z - f.s.z)).sort((a, b) => a - b) };
}

class Table {
  constructor(rules, { net = { ms: 40 }, seed = 1, ...options } = {}) {
    const sim = this.sim = new Sim(seed), match = this.match = new Match({ ...plate, code: 'TEST', rng: sim.rng, options: { fill: 0, rules, ...options } }), { flush } = match, G = this.G = match.G, { tick } = G;
    Object.assign(this, { net, checks: 0, lines: 0, snaps: [], path: [], told: [], P: G.mode.parcel, goal: G.mode.goal, L: G.mode.potatoes });
    // Was wusste das Match, als dieses Bild rausging?
    match.flush = (time) => {
      flush.call(match, time);
      const all = [...match.who.values()].filter((W) => W.peer), each = (fn) => Object.fromEntries(all.map((W) => [W.id, fn(W.f)]));
      this.snaps[match.seq & 255] = { hot: this.P?.hot && this.P.left - G.match.left, view: each((f) => view(G, f)), left: this.L?.map((q) => q.left - G.match.left), line: this.L && each((f) => line(G, f)) };
    };
    G.tick = (dt, inputs) => { tick(dt, inputs); if (this.P) this.path.push([match.sim, this.P.x, this.P.y, this.P.z]); };
    match.bus.on('*', (d, type) => { if (TOLD.has(type)) this.told.push([type, JSON.parse(JSON.stringify(d, round))]); });
    drive(sim, match);
  }
  run(ms) { this.sim.run(this.sim.t + ms); }
  until(fn, ms = 5000) { for (const end = this.sim.t + ms; !fn();) { assert.ok(this.sim.t < end, `nach ${ms} ms immer noch nicht: ${fn}`); this.run(10); } }
  // Neuer Mitspieler. Er steht still, bis in p.does etwas anderes steht
  join(name, { token = '', pilot = (time, me, G, p) => ({ ...IDLE, yaw: me.yaw, ...p.does }) } = {}) {
    const p = new Player(this.sim, this.link(), { ...plate, name, token, fps: 60, pilot });
    p.onstart = () => {
      p.keep = [p.G.mode.parcel, p.G.mode.goal, p.G.mode.potatoes]; this.watch(p);
      p.bus.on('potato', (d) => assert.ok(!/get|pass/.test(d.what) || p.G.mode.potatoes.some((q) => q.by === d.to && q.from === d.from), 'Beim Ereignis hat er sie schon'));
    };
    p.ontick = () => assert.ok(!p.me.alive || !p.me.allow || p.me.allow.includes(p.me.slot), `${name} hält Waffe ${p.me.slot}, erlaubt ${p.me.allow}`);
    p.onframe = () => { this.look(p); p.eye?.(); };
    return p;
  }
  link() { return wire(this.sim, () => this.match, this.net); }
  watch(p) {
    const c = p.client, { onevent, onstate } = c, wid = c.welcome.id;
    p.id = wid; p.there = false; p.posts = 0;
    c.onevent = (type, d) => { onevent(type, d); if (type === 'roster') p.there = true; if (type === 'post') p.posts++; if (type === 'sync') assert.deepEqual([!!d.post, !!d.potatoes], [!!this.P, !!this.L]); };
    c.onstate = (list, head) => {
      onstate(list, head);
      if (!p.there) return;
      const S = p.snap = this.snaps[head.seq & 255];
      this.checks++; assert.equal(view(p.G, p.me, (id) => (id === 'me' ? wid : id === wid ? 'nicht übersetzt' : id ?? null)), S.view[wid], `${p.name} bei ${this.sim.t.toFixed(0)} ms`);
    };
  }
  // Was im Bild ist: Das Paket sitzt am Träger, und seine Zeit läuft gleichmäßig mit der Rundenzeit ab
  look({ G, me, id, there, snap, keep }) {
    const { parcel: P, goal, potatoes: L } = G.mode, sits = (q) => { const { view: v } = G.byId.get(q.by); assert.deepEqual([q.x, q.y, q.z], [v.x, v.y + 1.05, v.z]); };
    if (!there || !snap || G.match.phase !== 'play') return;
    assert.ok(P === keep[0] && goal === keep[1] && L === keep[2], 'dieselben Objekte');
    if (P?.by) sits(P);
    if (P?.hot && P.state !== 'wait' && P.left && G.match.left) near(P.left - G.match.left, snap.hot, 0.02, 'Restzeit');
    if (!L || !me.alive) return;
    // Kartoffeln: Auch die Zeile unter der Uhr ist die vom Match. Nur welche von zweien näher liegt und ob das schon nah ist, hängt am Bild.
    L.forEach((q, i) => { if (q.by) { sits(q); if (q.left && G.match.left) near(q.left - G.match.left, snap.left[i], 0.02, 'Zünder'); } });
    const h = line(G, me), want = snap.line[id], [d, more] = want.far;
    if (!want.hot && more - d < 12) return;
    this.lines++;
    assert.deepEqual([h.title, h.hot], [want.title, want.hot]);
    if (want.hot || !(Math.abs(d - POTATO.near) < 6)) assert.equal(h.text, want.text);
    if (want.at) { near(h.part, want.part, 0.03, 'Balken'); assert.ok(Math.hypot(h.at.x - want.at.x, h.at.z - want.at.z) < 6, 'Marke'); }
  }
  // Leitung weg und wieder da, das Spiel läuft weiter, wie again() in index.js. Das Match merkt den Abriss nach ms
  back(p, ms = 500) {
    const { token } = p.client.welcome;
    p.there = false; p.link.cut(ms); p.client = { over: null, welcome: { id: p.id } };
    this.sim.after(900, () => { const link = this.link(), c = new Client(link, { name: p.name, token, now: () => this.sim.t }); c.onwelcome = () => { p.client = c; p.link = link; p.G.enter(c); this.watch(p); }; });
    this.run(1500);
  }
  // Seite neu geladen
  reload(p) { p.stop = true; p.link.cut(100); this.run(300); const q = this.join(p.name, { token: p.client.welcome.token }); this.run(600); return q; }
  fighter(p) { return this.match.who.get(p.id).f; }
  // Punktestand setzen, ohne dass jemand etwas dafür tut
  score(p, score) { const f = this.fighter(p); f.score = score; this.G.mode.join(f); this.match.everySecond(this.match.time); this.run(this.net.ms + 60); }
  // Gleich ganz woanders. Das Match glaubt so einen Sprung sonst nicht, siehe FAST in server/match.js
  put(p, x, z) { Object.assign(p.me.s, { x, y: 0, z, vx: 0, vz: 0 }); const W = this.match.who.get(p.id); if (W.last) W.last = { ...W.last, x, y: 0, z }; else Object.assign(W.f.s, { x, y: 0, z }); }
  drop(x, y, z, more) { Object.assign(this.P, { state: 'free', by: null, x, y, z, vx: 0, vy: 0, vz: 0, rest: false, hot: false, left: 20, t: 0 }, more); Object.assign(this.goal, { x: 20, y: 0, z: 20, on: true }); this.match.mailed = ''; }
  // a trifft b, so wie es die Waffenlogik meldet. Gibt das Urteil zurück
  hit(a, b, slot, { dead = true, wait = 2 * this.net.ms + 60 } = {}) {
    const V = this.match.verdicts, was = { ...V }, f = this.fighter(b), { x, y, z } = a.G.byId.get(b.id).view, { s } = a.me;
    f.protect = 0; if (dead) f.hp = 1;
    a.G.ctx.emit('hit', { from: 'me', to: b.id, dmg: DMG[slot], head: false, slot, x, y: y + 1, z, dist: Math.hypot(x - s.x, z - s.z), tags: [] });
    this.run(wait);
    return Object.keys(V).filter((k) => V[k] !== was[k]).join();
  }
}
const heard = (p, type) => p.log.filter((e) => e[1] === type).map((e) => e[2]);

/* ----------------------------------------------------- Raum und Beitritt */
check('Raum: Die Spielart steht in der Adresse, offene Räume bleiben Frei für alle', async () => {
  const wish = (code, q) => wishes(code, new URLSearchParams(q));
  for (const { id, solo, online } of MODES) { assert.equal(wish('TREFF', `rules=${id}`).rules, solo || online === false ? 'ffa' : id, 'neue Spielart? Erst online einbauen, siehe options.js, oder in js/modes.js online: false'); assert.equal(wish('OPEN3', `rules=${id}`).rules, 'ffa'); }
  for (const q of ['rules=quatsch', 'rules=', 'fill=3']) assert.equal(wish('TREFF', q).rules, 'ffa');
  assert.equal(wish('TREFF', ''), null);

  const room = new Room({ code: 'TREFF', now: () => 0 }), ask = async (q) => { await room.prepare(new URLSearchParams(q)); return room.match; };
  const first = await ask('rules=leiter&fill=0');
  assert.deepEqual([first.G.mode.id, room.info().rules], ['leiter', 'leiter']);
  assert.equal(await ask(''), first); assert.equal(await ask('rules=leiter&fill=0'), first);
  assert.notEqual(await ask('rules=lotse&fill=0'), first); assert.equal(room.info().rules, 'lotse');
});

check('Beitreten: Wunsch in der Adresse, Antwort nennt die Spielart des Raums, nach einem Abriss dieselbe', async () => {
  let mode = 'leiter';
  const calls = [], bus = createBus(), said = [], until = async (fn) => { for (let i = 0; !fn(); i++) { assert.ok(i < 1000, String(fn)); await new Promise((r) => setTimeout(r, 1)); } };
  const link = (url) => {
    const L = {
      ask: new URL(url).searchParams.get('rules'), close() {},
      send(state, events) {
        if (events?.startsWith('[["hello"')) setImmediate(() => L.onframe(null, JSON.stringify([['welcome', { id: 'p1', token: 'schein-schein', room: 'TREFF', map: 'platte', mode, start: { x: 0, y: 0, z: 0, yaw: 0, fixed: true }, rules: {}, at: 0, phase: 'play', left: 300 }]])));
      },
    };
    setImmediate(() => L.onopen());
    calls.push(L);
    return L;
  };
  const net = createNet({ bus, settings: { map: 'platte', rules: 'paket' }, server: 'https://hops.example', link, fetch: async () => ({ ok: true, json: async () => [] }) });
  bus.on('net', (d) => { if (d.state !== said.at(-1)?.[0]) said.push([d.state, d.error]); });

  assert.equal((await net.join({ name: 'Anna', room: 'TREFF', rules: 'leiter' })).rules, 'leiter');
  const G = net.game({ map, world, weapons: logic });
  assert.deepEqual([calls[0].ask, G.mode.id], ['leiter', 'leiter']);
  calls[0].onclose('lost'); assert.equal(net.state, 'lost'); await until(() => net.state === 'online');
  assert.deepEqual([calls.length, calls[1].ask], [2, 'leiter']);
  // Inzwischen läuft dort eine andere Spielart: Wir spielen mit, das Spiel muss nur noch einmal game() rufen
  const next = []; bus.on('next', (d) => next.push(d));
  mode = 'paket'; calls[1].onclose('lost'); await until(() => next.length);
  assert.deepEqual([said.slice(-2), next, net.at], [[['lost', undefined], ['online', undefined]], [{ map: 'platte', rules: 'paket' }], { map: 'platte', rules: 'paket' }]);
  assert.equal(net.game({ map, world, weapons: logic }).mode.id, 'paket');

  // Es gilt die Spielart des Raums. In offenen Runden wird gar nicht erst gefragt, und aus settings kommt nichts.
  assert.equal((await net.join({ name: 'Anna', room: 'TREFF' })).rules, 'paket'); assert.equal(calls.at(-1).ask, null);
  mode = 'ffa'; assert.equal((await net.join({ name: 'Anna', rules: 'leiter' })).rules, 'ffa'); assert.equal(calls.at(-1).ask, null);
  net.dispose();
});

/* ------------------------------------------------------------ Waffenleiter */
check('Waffenleiter: rauf und runter, die alte Waffe zählt noch kurz, Raketen länger', () => {
  const T = new Table('leiter', { net: { ms: 120 } }), [a, b, c] = ['Anna', 'Bert', 'Cora'].map((n) => T.join(n)), hand = (p) => [p.me.step, p.me.allow, p.me.slot];
  T.run(2000);
  T.put(a, 0, 0); T.put(b, 0, -4); T.put(c, 4, 0); T.run(400);
  assert.deepEqual(hand(a), [0, [AR, MELEE], AR]);

  // Ein Kill bringt ihn auf die zweite Stufe. Bis er das erfährt, schießt er noch mit der alten Waffe.
  T.score(a, 450);
  assert.equal(T.hit(a, b, AR, { wait: 200 }), 'ok'); assert.equal(a.me.step, 0);
  assert.equal(T.hit(a, c, AR, { dead: false }), 'ok');
  assert.deepEqual(hand(a), [1, [SHOTGUN, MELEE], SHOTGUN]); assert.deepEqual(b.G.byId.get('p1').allow, [SHOTGUN, MELEE]);
  assert.deepEqual([a, b, c].map((p) => heard(p, 'ladder')), ['me', 'p1', 'p1'].map((id) => [{ id, step: 2, of: 5, slot: SHOTGUN, up: true }]));
  const told = (big) => [a, b, c].map((p) => heard(p, 'call').filter((d) => d.big === big).map((d) => [d.to, d.sec]));
  assert.deepEqual(told('Kutter'), [[['me', undefined]], [], []]);
  // Wie lange eine Ansage stehen bleibt, sagt die Spielart manchmal dazu
  T.match.bus.emit('call', { to: 'p3', big: 'Probe', mid: '', small: '', tone: '', sec: 4 }); T.run(200);
  assert.deepEqual(told('Probe'), [[], [], [['me', 4]]]);
  T.run(1000);
  const { hp } = T.fighter(c);
  assert.deepEqual([T.hit(a, c, AR, { dead: false }), T.fighter(c).hp], ['slot', hp]);
  assert.equal(T.hit(a, c, SHOTGUN, { dead: false }), 'ok');

  // Eine Rakete, die noch fliegt, darf einschlagen
  T.score(a, 1450); T.run(3000);
  assert.deepEqual(hand(a), [2, [ROCKET, MELEE], ROCKET]);
  assert.equal(T.hit(a, c, ROCKET), 'ok'); assert.deepEqual(hand(a), [3, [SNIPER, MELEE], SNIPER]);
  T.run(2500); assert.equal(T.hit(a, b, ROCKET, { dead: false }), 'ok');
  T.run(3000); assert.equal(T.hit(a, b, ROCKET, { dead: false }), 'slot');

  // Rückstufung mitten im Leben, und durch einen Treffer mit der Rohrzange
  T.score(a, 1200); assert.ok(a.me.alive); assert.deepEqual(hand(a), [2, [ROCKET, MELEE], ROCKET]);
  T.score(a, 1950); assert.equal(T.hit(a, b, SNIPER), 'ok'); assert.deepEqual([...hand(a), a.me.score], [4, [MELEE], MELEE, 2000]);
  T.run(3000); T.score(b, 2000); T.put(b, 0, -4); T.put(c, 0, -7); T.run(400); assert.equal(b.me.slot, MELEE);
  assert.equal(T.hit(c, b, MELEE), 'ok');
  assert.deepEqual([b.me.alive, b.me.score, ...hand(b)], [false, 1750, 3, [SNIPER, MELEE], SNIPER]);
  assert.deepEqual(heard(a, 'ladder').at(-1), { id: 'p2', step: 4, of: 5, slot: SNIPER, up: false });
  T.run(3000); assert.deepEqual([b.me.alive, ...hand(b)], [true, 3, [SNIPER, MELEE], SNIPER]);
  assert.ok(T.checks > 2000);
});

check('Waffenleiter: Sieg mit der Rohrzange, neue Runde, Rückkehr und Einstieg auf jeder Stufe', () => {
  const T = new Table('leiter', { end: 3 }), [a, b] = ['Anna', 'Bert'].map((n) => T.join(n)), hand = (p) => [p.G.match.phase, p.me.score, p.me.step, p.me.allow, p.me.slot];
  T.run(2000);
  T.score(a, 2000); T.score(b, 700);
  T.back(a); assert.deepEqual(hand(a), ['play', 2000, 4, [MELEE], MELEE]);
  let q = T.reload(a); assert.deepEqual(hand(q), ['play', 2000, 4, [MELEE], MELEE]);
  T.run(1000); T.put(q, 0, 0); T.put(b, 0, -3); T.run(400);

  // Die Endtafel liest den Stand in dem Augenblick, in dem match kommt
  const ends = {};
  for (const p of [q, b]) p.bus.on('match', (d) => { ends[p.id + d.phase] = [p.G.match.winner, p.G.ranking().map((f) => f.score)]; });
  assert.equal(T.hit(q, b, MELEE), 'ok');
  const { score } = T.fighter(q); assert.ok(score >= 2100);
  assert.deepEqual(ends, { p1end: ['me', [score, 700]], p2end: ['p1', [score, 700]] });
  // Wer jetzt kommt, sieht den Sieger und hat trotzdem die richtige Waffe in der Hand
  const c = T.join('Cora'); q = T.reload(q);
  assert.deepEqual([c.G.match.winner, q.G.match.winner, b.G.match.winner], ['p1', 'me', 'p1']);
  assert.deepEqual([hand(q), hand(c)], [['end', score, 4, [MELEE], MELEE], ['end', 0, 0, [AR, MELEE], AR]]);
  T.run(3000);
  for (const p of [q, b, c]) { assert.deepEqual([...hand(p), p.me.alive, p.G.match.winner], ['play', 0, 0, [AR, MELEE], AR, true, null]); assert.ok(p.G.fighters.every((f) => f.step === 0)); }
});

/* ---------------------------------------------------------------- Eilpaket */
const box = (p) => p.G.mode.parcel, last = (p, type) => heard(p, type).at(-1);

check('Eilpaket: fällt bei allen gleich, sitzt am Träger, Einstieg mittendrin, Abgeben', () => {
  const T = new Table('paket'), [a, b] = ['Anna', 'Bert'].map((n) => T.join(n)), seen = [], go = (p, to) => { p.does = { f: 1, yaw: toward(p.me.s, to) }; };
  T.run(1500); T.put(a, -12, 0); T.put(b, 12, 12);

  // Zwischen den Meldungen rechnet jeder selbst weiter, auch das Aufprallen
  const end = T.match.sim + T.G.match.left * 1000;
  for (const p of [a, b]) p.eye = () => { const { state, rest, x, y, z } = box(p); if (state === 'free' && !rest) seen.push([end - p.G.match.left * 1000, x, y, z]); };
  T.drop(-33, 4, 5, { vx: -12, vz: 3 }); T.run(4000); assert.ok(T.P.rest && T.P.x > -37, 'prallt von der Wand ab');
  T.drop(0, 12, 0, { vx: 4, vz: -3 }); a.posts = 0; T.run(1000); near(a.posts, 20, 3, 'Meldungen pro Sekunde'); T.run(3000);
  assert.ok(seen.length > 200, `${seen.length}`);
  for (const [t, x, y, z] of seen) assert.ok(T.path.some((q) => q[0] < t + 0.7 && q[0] > t - 8.5 && Math.hypot(q[1] - x, q[2] - y, q[3] - z) < 0.005), `${t}: ${x} ${y} ${z}`);
  for (const p of [a, b]) { assert.ok(box(p).rest); for (const k of ['x', 'y', 'z']) near(box(p)[k], T.P[k], 0.001, k); }

  // Zugreifen macht verwundbar
  T.fighter(a).protect = T.G.time + 9; a.me.protect = a.G.time + 9;
  go(a, T.P); T.until(() => box(a).by === 'me'); T.run(100);
  assert.deepEqual([a.me.protect, T.fighter(a).protect, box(b).by, last(a, 'parcel').id, last(b, 'parcel').id], [0, 0, 'p1', 'me', 'p1']);
  assert.ok(a.G.mode.hud(a.me).at === a.G.mode.goal && b.G.mode.hud(b.me).at === box(b));
  const c = T.join('Cora'); T.run(500);
  assert.deepEqual([box(c).by, box(c).hot], ['p1', true]);

  go(a, T.goal); T.until(() => box(a).state === 'wait'); a.does = null; T.run(100);
  const { score } = T.fighter(a), { what, id, points } = last(a, 'parcel');
  assert.ok(score >= 250); assert.deepEqual([what, id, points], ['deliver', 'me', score]); assert.equal(last(b, 'parcel').id, 'p1');
  assert.deepEqual([a, b, c].map((p) => p.G.byId.get(p === a ? 'me' : 'p1').parcels), [1, 1, 1]);
  assert.deepEqual([a.me.flow.last, b.me.flow.last], ['kill', ''], 'Abgeben gibt Schwung, aber nur einem');
});

check('Eilpaket: Platzen, Wasser, und wenn der Träger stirbt, geht, schläft oder die Leitung verliert', () => {
  const T = new Table('paket', { end: 1 }), all = ['Anna', 'Bert', 'Cora', 'Dora'].map((n) => T.join(n)), [a, b, c, d] = all, spots = [[0, 0], [3, 0], [0, -5], [6.5, 0]];
  const give = (p, left = 9) => { T.drop(p.me.s.x, 1, p.me.s.z, { state: 'held', by: p.id, hot: true, left }); T.run(200); assert.ok(all.every((q) => q.stop || box(q).by === (q === p ? 'me' : p.id))); };
  const lost = (...who) => { assert.deepEqual([T.P.state, T.P.by, box(a).by], ['free', null, null]); assert.deepEqual(heard(a, 'parcel').filter((d) => d.what === 'lose').map((d) => d.id), who.map((p) => p.id)); };
  T.run(2000); all.forEach((p, i) => T.put(p, ...spots[i])); T.run(300);

  // Der Stoß ist derselbe wie offline
  const off = createGame({ map, world, bus: createBus(), weapons: logic, rules: 'paket' }), flung = new Map();
  spots.forEach(([x, z], i) => off.spawn(off.add({ id: `x${i}`, name: 'X', kind: 'bot' }), { x, y: 0, z, yaw: 0, fixed: true }));
  off.mode.goal.x = 30; Object.assign(off.mode.parcel, { state: 'held', by: 'x0', hot: true, left: 0 }); off.mode.tick(M.tick);
  for (const p of all) { const { ontick } = p; p.ontick = () => { ontick(); const { vx, vy, vz } = p.me.s; if (vy > 3 && !flung.has(p)) flung.set(p, [vx, vy + M.gravity * M.tick, vz]); }; }
  give(a, 0.3); T.run(400);
  all.forEach((p, i) => { const { vx, vy, vz } = off.byId.get(`x${i}`).s; (flung.get(p) ?? [0, 0, 0]).forEach((v, k) => near(v, [vx, vy, vz][k], 0.01, p.name)); });
  assert.deepEqual([flung.size, last(a, 'parcel').what, last(a, 'parcel').id], [3, 'burst', 'me']);

  T.run(1500); all.forEach((p, i) => T.put(p, ...spots[i])); T.run(300);
  give(b); assert.equal(T.hit(c, b, AR), 'ok'); lost(b); assert.ok(last(c, 'kill').tags.includes('parcel'));
  T.run(3000); give(b); b.stop = true; b.client.leave(); T.run(200); lost(b, b);
  assert.ok(a.log.findLastIndex((e) => e[1] === 'parcel') < a.log.findLastIndex((e) => e[1] === 'leave'));
  // Tab im Hintergrund
  give(c); const { frame } = c; c.frame = () => {}; c.there = false; T.run(4500); lost(b, b, c);
  c.frame = frame; c.last = T.sim.t; c.frame(); T.until(() => T.fighter(c).alive); T.run(100); c.there = true;
  T.fighter(d).parcels = 2; T.match.everySecond(T.match.time); give(d); T.back(d); lost(b, b, c, d); assert.deepEqual([box(d).by, d.me.parcels], [null, 2]);

  T.drop(60, 3, 0); T.run(1000); assert.deepEqual([last(a, 'parcel').what, last(a, 'splash').id, box(a).state], ['wet', null, 'wait']);
  T.drop(-30, 1, -30, { t: 13.9 }); T.run(300); assert.equal(last(a, 'parcel').what, 'gone');
  give(a); T.G.finish(); T.run(500); assert.deepEqual([box(d).by, box(d).left], ['p1', a.G.mode.parcel.left]);
  T.run(1500); assert.deepEqual([d.G.match.phase, box(d).state, box(d).by, d.me.parcels], ['play', 'wait', null, 0]);
});

/* -------------------------------------------------------------- Nur Sniper */
check('Nur Sniper: jeder startet damit, und andere Waffen zählen nicht', () => {
  const T = new Table('lotse', { end: 1 }), [a, b] = ['Anna', 'Bert'].map((n) => T.join(n));
  const armed = () => { for (const p of [a, b]) for (const f of p.G.fighters) assert.deepEqual([f.allow, f.slot, f.exact], [[SNIPER, MELEE], SNIPER, true]); };
  T.run(1500); armed();
  a.me.slot = AR; T.run(50); assert.equal(a.me.slot, SNIPER);
  assert.deepEqual([T.hit(a, b, AR, { dead: false }), T.fighter(b).hp], ['slot', 100]);
  assert.equal(T.hit(a, b, SNIPER, { dead: false }), 'ok'); assert.equal(b.me.alive, false);
  T.G.finish(); T.run(2000); assert.deepEqual([a.G.match.phase, a.me.score], ['play', 0]); armed();
});

check('Nur Sniper: Wer ohne Zielfernrohr auf ihn hält, trifft mit jedem Schuss, und das Match glaubt es. Frei für alle bleibt das ein Glücksschuss', () => {
  const duel = (rules) => {
    const T = new Table(rules, { end: 1 }), [a, b] = ['Anna', 'Bert'].map((n) => T.join(n)), R = { shots: 0, hits: 0, ads: 0 };
    T.run(1500); T.put(a, 0, 0); T.put(b, -25, -30); T.run(300);
    const V = T.match.verdicts, was = V.ok ?? 0;
    b.pilot = (time, { s }) => ({ ...IDLE, f: 1, yaw: toward(s, { x: -25 + 50 * (Math.floor(time / 4) % 2), z: -30 }), jump: true, jumpTap: s.ground }); // hüpft quer vor ihr hin und her
    a.pilot = (time, { s }, G) => {
      const o = G.byId.get(b.id), v = o.view, d = Math.hypot(v.x - s.x, v.z - s.z), on = o.alive && o.protect < G.time;
      return { ...IDLE, slot: a.me.slot === SNIPER ? -1 : SNIPER, yaw: toward(s, v), pitch: Math.atan2(v.y + 1 - s.y - M.eye, d), fire: on && Math.floor(time * 20) % 2 > 0, fireTap: on && Math.floor(time * 20) % 2 > 0, reload: a.me.w.ammo[SNIPER] < 2 };
    };
    a.bus.on('shot', (d) => { if (d.id === 'me' && d.slot === SNIPER) { R.shots++; R.ads = Math.max(R.ads, a.me.ads); } });
    a.bus.on('hit', (d) => { if (d.from === 'me') { R.hits++; R.tags = [...(R.tags ?? []), ...d.tags]; } });
    T.run(40000);
    return { ...R, ok: (V.ok ?? 0) - was, all: Object.values(V).reduce((x, y) => x + y, 0) - was, kills: T.fighter(a).kills };
  };
  const only = duel('lotse'), all = duel('ffa');
  assert.ok(only.shots >= 8 && only.ads === 0, JSON.stringify(only));
  assert.ok(only.hits === only.shots && only.ok === only.all && only.kills === only.hits && !only.tags.includes('noscope'), JSON.stringify(only));
  assert.ok(all.shots >= 8 && all.hits < all.shots * 0.3, JSON.stringify(all));
});

/* ---------------------------------------------------------- Heiße Kartoffel */
const hot = (p) => p.G.mode.potatoes.find((q) => q.by) ?? {}, kinds = (p, what) => heard(p, 'potato').filter((d) => d.what === what);
// Jemand hat sie, und schon lange genug, um sie weiterzugeben
Table.prototype.burn = function (p, left = 15) { Object.assign(this.L[0], { by: p.id, from: null, last: null, prey: null, total: 20, left, got: this.G.time - 3, beep: 0.3 }); this.fighter(p).protect = 0; this.run(this.net.ms + 40); };

check('Heiße Kartoffel: Wer sie hat, läuft und springt online genauso schnell wie offline', () => {
  const T = new Table('kartoffel'), [a, b] = ['Anna', 'Bert'].map((n) => T.join(n)), way = [], KEYS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'speedMul', 'hookReady', 'time'], rng = new Sim(3).rng;
  T.run(1500); T.put(a, 0, 0); T.put(b, -30, 30); T.run(500);
  // Rennt kreuz und quer, hüpft, rutscht und hängt sich an die Wand. walk: bleibt am Boden, denn da zählt jeder Tick
  let next = 0, turn = 0, keys = {}, walk = false;
  a.pilot = (time, { s, yaw }, G) => {
    if (time > next) { next = time + 0.3 + rng(); turn = (rng() - 0.5) * 4; keys = { f: rng() < 0.8 ? 1 : 0, r: Math.floor(rng() * 3) - 1, slide: rng() < 0.2, hook: rng() < 0.4 }; }
    const far = Math.max(Math.abs(s.x), Math.abs(s.z)) > 16, inp = { ...IDLE, ...(far ? { f: 1 } : keys), jump: true, jumpTap: s.ground, hookTap: !!keys.hook && !s.hook, yaw: far ? toward(s, { x: 0, z: 0 }) : yaw + turn * M.tick, pitch: 0.05, ...(walk && { jump: false, jumpTap: false, slide: false, hook: false, hookTap: false }) };
    way.push({ inp: { ...inp }, mine: hot(a).by === 'me', over: G.match.phase === 'end', from: { ...s } });
    return inp;
  };
  const { ontick } = a; a.ontick = () => { ontick(); way.at(-1).to = KEYS.map((k) => a.me.s[k]); };
  const pass = () => T.G.authority(T.fighter(b), { from: a.id, slot: MELEE });
  T.run(3000); T.burn(a); T.run(9000); pass(); T.run(2000);
  walk = true; T.burn(a); T.run(1000); pass(); T.run(500); walk = false; T.burn(a); T.run(1500); T.G.finish(); T.run(1000);

  const bus = createBus(), off = createGame({ map, world, bus, weapons: logic, rules: 'kartoffel' }), me = off.add({ id: 'me', name: 'Anna', kind: 'me' }), foe = off.add({ id: 'foe', name: 'Bert', kind: 'net' }), Q = off.mode.potatoes;
  for (const f of [me, foe]) { off.spawn(f, { x: f === me ? 0 : -30, y: 0, z: f === me ? 0 : 30, yaw: 0, fixed: true }); f.protect = 0; }
  Object.assign(me.s, way[0].from);
  let had = false, fast = 0, got = 0;
  way.forEach(({ inp, mine, over, to }, n) => {
    if (mine && !had) { got++; Object.assign(Q[0], { by: 'me', from: null, total: 20, left: 20, got: off.time - 3 }); }
    if (!mine && had) { off.authority(foe, { from: 'me', slot: MELEE }); assert.equal(Q[0].by, 'foe'); }
    had = mine; if (over) { off.online = true; off.finish(); } // online: Nach dem Abpfiff schwingt nur offline die Waffe aus, online sind da schon alle Tasten los (js/main.js)
    off.tick(M.tick, new Map([['me', inp]]));
    if (!mine) Object.assign(Q[0], { t: 99, left: 20 });
    KEYS.forEach((k, i) => assert.ok(Math.abs(me.s[k] - to[i]) < 1e-9, `Tick ${n}: ${k} ist online ${to[i]}, offline ${me.s[k]}`));
    if (mine) fast = Math.max(fast, Math.hypot(me.s.vx, me.s.vz));
  });
  assert.deepEqual([got, had, way.at(-1).over], [3, true, true]); assert.ok(fast > 15, `${fast}`);
});

check('Heiße Kartoffel: mit der Zange weitergeben, Mensch an Mensch, an Bot und zurück, bei 100 ms Ping', () => {
  const T = new Table('kartoffel', { net: { ms: 50 }, fill: 4 }), all = ['Anna', 'Bert', 'Cora'].map((n) => T.join(n)), [a, b, c] = all, { bots } = T.match, think = bots.update;
  bots.update = () => new Map(); // der Bot steht still
  T.run(2000); const bot = { id: T.G.fighters.find((f) => f.kind === 'bot').id, name: 'Bot' }; all.forEach((p, i) => T.put(p, i * 4, 0)); Object.assign(T.fighter(bot).s, { x: 4, y: 0, z: 4 }); T.run(400);
  const has = (p) => all.every((q) => hot(q).by === (q === p ? 'me' : p.id)), hit = (p, q, more) => { for (const x of all) x.log.length = 0; T.fighter(q).protect = 0; return T.hit(p, q, MELEE, { dead: false, ...more }); };
  T.burn(a); assert.ok(has(a)); b.me.protect = b.G.time + 9;
  assert.equal(hit(a, b), 'ok'); assert.ok(has(b)); assert.equal(b.me.protect, 0);
  assert.deepEqual([hot(a).from, hot(b).from, hot(c).from], ['me', 'p1', 'p1']); assert.deepEqual([a, b, c].map((p) => p.me.flow.last), ['kill', '', '']);
  assert.deepEqual(all.map((p) => kinds(p, 'pass').map((d) => [d.from, d.to])), [[['me', 'p2']], [['p1', 'me']], [['p1', 'p2']]]);
  // Wehgetan hat es nicht, gesehen haben es trotzdem alle, jeder einmal
  assert.deepEqual(all.map((p) => [heard(p, 'hurt').length, heard(p, 'hit').map((d) => [d.from, d.to, d.slot])]), [[0, [['me', 'p2', MELEE]]], [0, [['p1', 'me', MELEE]]], [0, [['p1', 'p2', MELEE]]]]);
  // Eine Sekunde klebt sie, und zwei Sekunden nimmt sie der nicht zurück, von dem sie kam
  assert.equal(hit(b, c), 'ok'); assert.ok(has(b)); assert.deepEqual(kinds(b, 'pass'), []);
  T.run(900); assert.equal(hit(b, a), 'ok'); assert.ok(has(b)); assert.equal(hit(b, bot), 'ok'); assert.ok(has(bot));
  assert.deepEqual([kinds(b, 'pass').map((d) => [d.from, d.to]), kinds(c, 'pass').map((d) => [d.from, d.to])], [[['me', bot.id]], [['p2', bot.id]]]);
  // Ein Bot trifft wie die Waffenlogik auf dem Match
  T.run(1100); for (const p of all) p.log.length = 0; T.match.bus.emit('hit', { from: bot.id, to: c.id, dmg: 55, head: false, slot: MELEE, x: 8, y: 1, z: 0, dx: 0, dy: 0, dz: -1, dist: 1, tags: [] }); T.run(200);
  assert.ok(has(c)); assert.deepEqual(heard(c, 'hit').map((d) => [d.from, d.to, d.dz]), [[bot.id, 'me', -1]]); assert.equal(heard(a, 'hit').length, 1);
  // Und wenn er selber denkt, rennt er dem Nächsten hinterher
  T.burn(bot); bots.update = think; T.until(() => all.some(has), 8000);
  for (const P of T.match.peers.values()) assert.equal(P.bad, 0);
});

check('Heiße Kartoffel: Kurz vor dem Knall weitergegeben, bleiben dem Nächsten bei allen drei Sekunden, aber nur einmal', () => {
  const T = new Table('kartoffel', { net: { ms: 40 } }), all = ['Anna', 'Bert', 'Cora'].map((n) => T.join(n)), [a, b, c] = all;
  const pass = (p, q) => { T.fighter(q).protect = 0; assert.equal(T.hit(p, q, MELEE, { dead: false }), 'ok'); };
  const same = (q) => { for (const p of all) { assert.equal(hot(p).by, p === q ? 'me' : q.id); near(hot(p).left, T.L[0].left, 0.1, p.name); near(hot(p).total, T.L[0].total, 0.001, p.name); } };
  T.run(2000); all.forEach((p, i) => T.put(p, i * 4, 0)); T.run(300);
  T.burn(a, POTATO.late - 0.5); pass(a, b); near(T.L[0].left, POTATO.spare, 0.3); assert.ok(T.L[0].total > 20); same(b);
  T.run(1600); const { left, total } = T.L[0]; assert.ok(left < POTATO.late); pass(b, c); assert.ok(T.L[0].left < left); assert.equal(T.L[0].total, total); same(c);
});

check('Heiße Kartoffel: Wen der Träger bei sich im Bild berührt, der hat sie, auch bei hohem Ping', () => {
  for (const ms of [8, 40, 75]) {
    const T = new Table('kartoffel', { net: { ms } }), [a, b] = ['Anna', 'Bert'].map((n) => T.join(n));
    T.run(1500); T.put(a, -36, 0); T.put(b, -31, 0.5); T.run(3000); T.burn(a); // nach so einem Sprung läuft das Bild erst eine Weile später als sonst
    let seen = 0, got = 0;
    a.bus.on('potato', (d) => { if (d.what === 'pass') got = T.sim.t; });
    a.eye = () => { const v = b.id && a.G.byId.get(b.id).view, { s } = a.me; if (!seen && Math.hypot(v.x - s.x, v.z - s.z) < POTATO.reach) seen = T.sim.t; };
    for (const p of [a, b]) p.does = { f: 1, yaw: -Math.PI / 2 }; // beide rennen geradeaus, der Träger holt auf
    T.until(() => got); assert.ok(seen && got - seen < 2 * ms + 100, `Ping ${2 * ms}: ${(got - seen).toFixed(0)} ms nach der Berührung`);
  }
});

check('Heiße Kartoffel: Sie geht hoch. Alle hören es, jeder fliegt so weit wie offline, und die Punkte stimmen sofort', () => {
  const T = new Table('kartoffel'), all = ['Anna', 'Bert', 'Cora', 'Dora'].map((n) => T.join(n)), [a, b, c, d] = all, spots = [[0, 0], [3, 0], [0, -5], [7.5, 0]], flung = new Map(), bang = new Map(), { onEvent } = T.match, sent = [];
  T.run(2000); all.forEach((p, i) => T.put(p, ...spots[i])); T.run(300);
  const off = createGame({ map, world, bus: createBus(), weapons: logic, rules: 'kartoffel' });
  spots.forEach(([x, z], i) => off.spawn(off.add({ id: `x${i}`, name: 'X', kind: 'bot' }), { x, y: 0, z, yaw: 0, fixed: true }));
  off.mode.tick(M.tick); Object.assign(off.mode.potatoes[0], { by: 'x0', from: 'x1', left: 0, got: -3 }); off.mode.tick(M.tick);
  for (const p of all) {
    const { ontick } = p; p.ontick = () => { ontick(); const { vx, vy, vz } = p.me.s; if (vy > 3 && !flung.has(p)) flung.set(p, [vx, vy + M.gravity * M.tick, vz]); };
    p.bus.on('potato', (e) => { if (e.what === 'boom') bang.set(p, all.map((q) => p.G.byId.get(q === p ? 'me' : q.id).score)); });
  }
  T.match.onEvent = function (P, type, ...more) { sent.push(type); return onEvent.call(this, P, type, ...more); };
  T.burn(a, 0.3); T.L[0].from = b.id; for (const p of all) p.log.length = 0; T.run(400);
  all.forEach((p, i) => { const { vx, vy, vz } = off.byId.get(`x${i}`).s; (flung.get(p) ?? [0, 0, 0]).forEach((v, k) => near(v, [vx, vy, vz][k], 0.01, p.name)); });
  assert.deepEqual([...flung.keys()], [b, c]); assert.equal(off.byId.get('x0').alive, false);

  const more = off.fighters.map((f) => f.score); assert.deepEqual([more[0], more[2], more[3]], [0, POTATO.alive, POTATO.alive]); assert.ok(more[1] > 250);
  for (const p of all) assert.deepEqual(bang.get(p), [0, T.fighter(b).score, POTATO.alive, POTATO.alive]);
  for (const p of all) {
    const id = p === a ? 'me' : 'p1', by = p === b ? 'me' : 'p2', told = p.log.filter((e) => ['kill', 'potato', 'boom', 'hurt'].includes(e[1]) && e[2].what !== 'tick');
    assert.deepEqual(told.map(([, type, e]) => [type, e.id ?? e.to, e.from ?? null, e.what ?? e.n ?? e.dy]), [['kill', id, by, 1], ['potato', id, by, 'boom'], ['boom', id, null, -1]]);
    assert.ok(told[0][2].tags.includes('potato')); assert.deepEqual(hot(p), {}); assert.equal(p.G.mode.potatoes[0].last, id);
  }
  assert.deepEqual([a.me.alive, a.me.hitBy], [false, 'p2']);
  T.run(700); assert.ok(sent.includes('move') && !sent.includes('boom'), `den Knall schickt niemand zurück: ${sent}`);
});

check('Heiße Kartoffel: Der Träger geht, schläft oder verliert die Leitung, jemand steigt mittendrin ein, die Runde ist um', () => {
  const T = new Table('kartoffel', { end: 1 }), all = ['Anna', 'Bert', 'Cora', 'Dora'].map((n) => T.join(n)), [a, b, c, d] = all;
  const booms = () => T.told.filter(([type, e]) => type === 'potato' && e.what === 'boom').length;
  // Weg ist sie sofort, und nach einer Sekunde hat sie jemand anderes. Hochgehen soll sie dabei nicht.
  const next = (gone) => { assert.equal(hot(a).by, undefined); T.run(1100); assert.ok(T.L[0].by && T.L[0].by !== gone.id); assert.equal(hot(a).by === 'me' ? a.id : hot(a).by, T.L[0].by); assert.equal(booms(), 0); };
  T.run(2000); all.forEach((p, i) => T.put(p, i * 5, 0)); T.run(300);
  T.burn(b); b.stop = true; b.client.leave(); T.run(150); next(b);
  // Tab im Hintergrund
  T.burn(c); const { frame } = c; c.frame = () => {}; c.there = false; T.run(3000); assert.equal(hot(a).by, c.id); T.until(() => !T.fighter(c).alive); T.run(100); next(c);
  c.frame = frame; c.last = T.sim.t; c.frame(); T.until(() => T.fighter(c).alive); T.run(100); c.there = true;
  // Leitung weg: Er läuft solange weiter wie der Träger, und wenn er wiederkommt, weiß er es besser
  T.burn(d); T.back(d); assert.notEqual(T.L[0].by, d.id); T.run(1000); assert.equal(booms(), 0);
  // Ein Neuer weiß, wer sie hat und wie lange noch
  T.burn(a, 9); const e = T.join('Emma'); T.run(300); assert.deepEqual([hot(e).by, hot(e).total], ['p1', 20]); near(hot(e).left, T.L[0].left, 0.1);

  T.G.finish(); T.run(200); const { left } = T.L[0]; T.run(400);
  for (const p of [a, c, d, e]) { assert.equal(p.G.match.phase, 'end'); near(hot(p).left, left, 0.001); assert.equal(hot(p).by, p === a ? 'me' : 'p1'); }
  T.run(1000); assert.deepEqual([a.G.match.phase, a.G.mode.potatoes.map((q) => q.by), a.me.alive], ['play', [null], true]);
  T.run(300); assert.equal(a.me.s.speedMul, logic.WEAPONS[MELEE].speed);
  T.run(POTATO.first * 1000); assert.ok(hot(a).by); assert.equal(booms(), 0);
});

check('Heiße Kartoffel: Macht ein Bot Platz, der sie gerade hat, geht sie nicht hoch', () => {
  const T = new Table('kartoffel', { fill: 3 }), a = T.join('Anna'); T.run(2000);
  T.G.fighters.forEach((f) => { f.score = f.id === T.G.fighters.find((g) => g.kind === 'bot').id ? 0 : 90; });
  const bot = { id: T.G.fighters.find((f) => f.kind === 'bot').id }; T.burn(bot); assert.equal(hot(a).by, bot.id);
  T.join('Bert'); T.run(400); assert.equal(T.match.who.has(bot.id), false); assert.deepEqual([kinds(a, 'boom').length, T.fighter(a).score], [0, 90]);
});

/* ------------------------------------------------ Trefferrichtung, Aufkleber */
check('Trefferrichtung: Alle sehen denselben Treffer wie der Schütze, auch woher er kam', () => {
  const T = new Table('ffa'), all = ['Anna', 'Bert', 'Cora'].map((n) => T.join(n)), [a, b, c] = all, KEYS = ['dmg', 'head', 'slot', 'x', 'y', 'z', 'dx', 'dy', 'dz', 'dist', 'tags'];
  T.run(2000); T.put(a, -9, 3); T.put(b, 0, 0); T.put(c, 9, 9); T.run(300); for (const p of all) p.log.length = 0;
  a.does = { fire: true, yaw: toward(a.me.s, b.me.s), pitch: -0.04 }; T.until(() => !b.me.alive); T.run(100);
  const [mine, ...seen] = all.map((p) => heard(p, 'hit').map((d) => JSON.stringify(KEYS.map((k) => d[k]), round))), n = seen[0].length;
  assert.ok(n > 2); for (const list of seen) assert.deepEqual(list, mine.slice(0, n)); // was nach dem letzten noch traf, zählt nicht
  const { dx, dy, dz } = heard(b, 'hit').at(-1); near(Math.hypot(dx, dy, dz), 1, 0.002); assert.ok(dx > 0.9 && dz < 0);
  for (const p of all) assert.deepEqual(heard(p, 'kill').map((d) => [d.dx, d.dy, d.dz]), [[dx, dy, dz]]);
});

check('Aufkleber: Er klebt bei den anderen genau dann, wenn die Figur dort im Bild so weit ist', () => {
  const T = new Table('ffa', { net: NETS.wlan }), [a, b] = ['Anna', 'Bert'].map((n) => T.join(n)), seen = [], sent = [];
  T.run(1500); T.put(a, -30, 0); T.put(b, 0, 9); T.run(500); a.does = { f: 1, yaw: -Math.PI / 2 };
  b.bus.on('sticker', (d) => { near(b.G.byId.get(d.id).view.x, d.x, 0.3, 'Ort der Figur:'); seen.push(d); });
  let n = 0; const { ontick } = a;
  a.ontick = () => { ontick(); if (++n % 64 || n > 640) return; const d = { id: 'me', motif: 'digga', x: round('', a.me.s.x), y: 1, z: 2, nx: 0, ny: 0, nz: 1, a: 0.1 }; sent.push({ ...d, id: a.id }); a.bus.emit('sticker', d); }; // so schnell klebt js/sticker.js höchstens
  T.run(6000); assert.equal(sent.length, 10); assert.deepEqual(seen, sent); assert.equal(heard(a, 'sticker').length, 10, 'der eigene kommt nicht zurück');
});

/* ------------------------------------------------------------ Sonderschicht */
// Fängt eine neue Runde an, in der genau das gilt
Table.prototype.shift = function (...ids) { const { mode } = this.G, { start } = mode; mode.start = () => { start(); mode.apply(ids); }; this.match.restart(); mode.start = start; this.run(this.net.ms + 60); };
const lines = (p) => heard(p, 'call').filter((d) => d.to === 'me').map((d) => d.big);

check('Sonderschicht: Jeder kennt die Regeln der Runde, auch wer mittendrin kommt, und hört sie genau einmal', () => {
  const T = new Table('sonder', { fill: 3, time: 20, end: 1 }), a = T.join('Anna'), same = () => { for (const p of T.all ?? [a]) assert.deepEqual([p.G.twist.ids, p.G.fighters.every((f) => f.twist === p.G.twist)], [T.G.twist.ids, true]); };
  T.run(3000); same(); assert.deepEqual(lines(a), ['Sonderschicht', T.G.twist.name]);
  T.shift('dick', 'zwerge'); T.run(5000); same(); assert.deepEqual(lines(a).slice(2), ['Sonderschicht', 'Dickschädel und Zwergenaufstand']); assert.match(a.G.mode.hud(a.me).title, /^Doppelschicht: /);
  const b = T.join('Bert'); T.all = [a, b]; T.run(3000); same(); assert.deepEqual([lines(a).length, lines(b)], [4, ['Sonderschicht', 'Dickschädel und Zwergenaufstand']]);
  T.back(b); T.run(3000); same(); assert.equal(lines(b).length, 2, 'nach einem Abriss kennt er sie noch');
  const { ids } = T.G.twist; T.until(() => T.G.twist.ids !== ids, 30e3); T.run(3000); same(); assert.deepEqual([lines(a).length, lines(b).length, lines(a).at(-1)], [6, 4, T.G.twist.name]);
});

check('Sonderschicht: Schaden, Stöße, Waffen, Munition, Haken und Durst gelten online wie offline', () => {
  const T = new Table('sonder', { net: { ms: 50 } }), [a, b] = ['Anna', 'Bert'].map((n) => T.join(n)), hp = () => T.fighter(b).hp, peer = (p) => [...T.match.peers.values()].find((P) => P.id === p.id);
  const next = (...ids) => { T.shift(...ids); T.run(1500); T.put(a, 0, 0); T.put(b, 0, -4); T.run(400); T.fighter(b).hp = 100; };
  T.run(1500);
  next('glas'); assert.deepEqual([T.hit(a, b, AR, { dead: false }), T.fighter(b).alive], ['ok', false], 'jeder Treffer ist ein Kill');
  next('tempo'); T.hit(a, b, AR, { dead: false }); assert.equal(hp(), 96, 'im Stehen 20 %');
  a.me.s.vx = 20; a.G.ctx.emit('hit', { from: 'me', to: b.id, dmg: 100, head: false, slot: SNIPER, x: 0, y: 1, z: -4, dist: 4, tags: [] }); T.run(200); assert.equal(T.fighter(b).alive, false, 'schnell das Doppelte');
  next('flipper'); T.hit(a, b, AR, { dead: false }); assert.equal(hp(), 89); b.log.length = 0;
  a.G.ctx.emit('hit', { from: 'me', to: b.id, dmg: 80, head: false, slot: ROCKET, x: 0, y: 1, z: -4, dist: 4, tags: [] }); a.G.ctx.emit('push', { from: 'me', to: b.id, x: 0, y: 5, z: -14 }); T.run(200);
  assert.ok(heard(b, 'push')[0].z < -28, 'der Stoß ist doppelt so stark'); assert.deepEqual([hp(), peer(a).bad], [49, 0]);
  next('raketen'); assert.deepEqual([a.me.allow, a.me.slot, T.fighter(a).allow, a.me.w.ammo[ROCKET]], [[ROCKET, MELEE], ROCKET, [ROCKET, MELEE], 4]);
  assert.equal(T.hit(a, b, ROCKET, { dead: false }), 'ok'); a.G.ctx.emit('hit', { from: 'me', to: 'me', dmg: 40, head: false, slot: ROCKET, x: 0, y: 0, z: 0, dist: 0, tags: ['self'] }); T.run(200); assert.equal(T.fighter(a).hp, 100, 'die eigene tut nicht weh');
  a.does = { fire: true, fireTap: true, pitch: 1.2 }; T.run(6000); a.does = {}; assert.ok(heard(b, 'shot').filter((d) => d.id === a.id && d.slot === ROCKET).length >= 5, 'Raketen ohne Ende'); // ohne Nachladen
  next('haken'); T.put(a, 30, 0); T.run(300); a.does = { hook: true, hookTap: true, yaw: Math.PI / 2 }; T.run(300); assert.ok(a.me.s.hook, 'die Wand ist 68 m weg'); assert.ok(b.G.byId.get(a.id).s.hook); a.does = {};
  next('durst'); T.fighter(a).hp = 100; const t0 = T.G.time; T.run(8000); const want = 100 - (T.G.time - t0) * 2.5; near(T.fighter(a).hp, want, 0.5, 'Leben im Match'); near(a.me.hp, want, 1.5, 'Leben im Bild');
  assert.equal(T.hit(a, b, SNIPER), 'ok'); near(T.fighter(a).hp, 100, 1, 'nach dem Kill'); near(a.me.hp, 100, 2, 'nach dem Kill im Bild');
  next('zwerge'); assert.deepEqual([a.G.rules.regen, T.G.rules.regen > 0], [0, true]); // danach heilt man wieder, und zwar nur auf dem Match
  for (const P of T.match.peers.values()) assert.equal(P.bad, 0);
});

check('Ansage der Spielart: Wer in der ersten Runde oder mittendrin kommt, bekommt sie auch, nach einem Abriss nicht noch einmal', () => {
  for (const { id, name, intro, solo, online } of MODES) {
    if (solo || online === false || id === 'sonder') continue;
    const T = new Table(id, { fill: 3, time: 60 }), said = (p) => heard(p, 'call').filter((d) => d.big === name).map((d) => [d.to, d.mid, d.sec]), once = intro ? [['me', intro, 4]] : [];
    const a = T.join('Anna'); T.run(1500); assert.deepEqual(said(a), once, id);
    const b = T.join('Bert'); T.run(1500); T.back(b); T.run(1000); assert.deepEqual([said(a), said(b)], [once, once], id);
  }
});

/* ------------------------------------------------------------ Ganze Runden */
// Rennt zum Paket oder zum Ring, sonst auf den Nächsten zu, und schießt auf ihn
function rush(time, me, G) {
  const { parcel: P, goal } = G.mode, { s } = me, far = (o) => Math.hypot(o.x - s.x, o.z - s.z), foe = G.fighters.filter((f) => f !== me && f.alive).map((f) => f.view).sort((p, q) => far(p) - far(q))[0] ?? { x: 0, y: 0, z: 0 };
  const yaw = toward(s, foe), turn = toward(s, P?.by === 'me' ? goal : P && P.state !== 'wait' ? P : foe) - yaw;
  return { ...IDLE, yaw, pitch: Math.atan2(foe.y - s.y - 0.5, far(foe)), f: Math.cos(turn), r: -Math.sin(turn), fire: true, fireTap: true, ads: me.slot === SNIPER };
}
for (const [rules, net] of [['leiter', 'mies'], ['paket', 'hotspot'], ['lotse', 'wlan'], ['kartoffel', 'mies'], ['sonder', 'hotspot']]) check(`Ganze Runden, ${rules}, Netz ${net}: jeder weiß dasselbe wie das Match`, () => {
  const T = new Table(rules, { net: NETS[net], seed: 5, fill: rules === 'kartoffel' ? 8 : 5, time: 20, end: 1 }), [a, b] = ['Anna', 'Bert'].map((n) => T.join(n)); // ab sieben Leuten gibt es zwei Kartoffeln
  T.run(1000);
  if (rules === 'leiter') { T.score(a, 1400); T.score(b, 1900); } // mit Vorsprung, damit in der kurzen Runde viele Stufen vorkommen. Noch hat niemand geschossen
  a.pilot = b.pilot = rush;
  T.run(7e3); T.join('Cora', { pilot: rush }); T.run(4e3); T.back(b); T.run(12e3);
  assert.ok(T.checks > 3000 && (!T.L || T.lines > 1000), `${T.checks}, ${T.lines}`); assert.equal(heard(a, 'match').filter((d) => d.phase === 'play').length, 2);
  assert.ok(T.match.verdicts.ok > (rules === 'sonder' ? 3 : 10), `${T.match.verdicts.ok}`); /* zieht die Sonderschicht „nur Raketen“, trifft kaum jemand */ assert.equal(T.match.verdicts.slot, undefined, 'wer ehrlich spielt, verliert keinen Treffer'); assert.equal(T.match.far, 0, 'und wird nicht gebremst');
  if (rules === 'sonder') return; // die sagt sich jeder selbst an
  // Alle Ansagen kommen an, in derselben Reihenfolge
  const want = T.told.filter(([type, d]) => type !== 'call' || !d.to || d.to === a.id), got = a.log.filter((e) => TOLD.has(e[1])).map(([, type, d]) => { const e = { ...d }; for (const k of ['id', 'from', 'to']) if (e[k] === 'me') e[k] = a.id; return [type, e]; });
  const from = want.findIndex((e) => JSON.stringify(e) === JSON.stringify(got[0]));
  assert.ok(got.length > 10 && got.length > want.length - 6, `${got.length} von ${want.length}`);
  assert.deepEqual(got, want.slice(from, from + got.length));
});
