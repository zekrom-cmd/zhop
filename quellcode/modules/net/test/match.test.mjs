// Prüft server/match.js. Start: node --test modules/net/test/match.test.mjs
// Mitspieler von Hand auf einer leeren Platte: jede Regel für sich, dann viele zufällig durcheinander. Echte Clients spielen in lang/runden.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES, TAGS } from '../../../js/game.js';
import { buildMap } from '../../../js/map.js';
import { createKit } from '../../../js/mapkit.js';
import { M } from '../../../js/move.js';
import { World } from '../../../js/world.js';
import { buildNav } from '../../bots/index.js';
import { Match } from '../server/match.js';
import { FLAG, MAX_IN, PROTO, packMe, readAll } from '../shared/proto.js';
import { random } from './lab/net.mjs';

// Der Bus verschluckt Ausnahmen und schreibt sie nur in die Konsole. Deshalb gilt hier jede Zeile dort als Fehler.
const errors = [];
console.error = (...a) => { errors.push(a.map((x) => x?.stack ?? String(x)).join(' ')); };
const check = (name, fn) => test(name, async (t) => { errors.length = 0; await fn(t); assert.deepEqual(errors, []); });

const kit = createKit();
kit.B(-40, -5, -40, 40, 0, 40);
for (const [x, z] of [[-20, -20], [20, -20], [-20, 20], [20, 20], [0, 30], [0, -30]]) kit.spawn(x, 0, z);
const flat = { id: 'platte', name: 'Platte', solids: kit.solids, decor: [], labels: [], pads: [], spawns: kit.spawns, killY: -2.6, mode: 'ffa', min: [-40, -5, -40], max: [40, 10, 40], water: null };
const plate = { map: flat, world: new World(flat.solids) };
plate.nav = buildNav(flat, plate.world);
const port = { map: buildMap() };
port.world = new World(port.map.solids, port.map.water?.y); port.nav = buildNav(port.map, port.world);

/* ------------------------------------------------------------- Werkzeug */
const STEP = 1000 / 60, SEEN = 60; // so alt (ms) ist das Bild, auf das hier geschossen wird
const AR = 0, SHOTGUN = 1, SNIPER = 2, ROCKET = 3, MELEE = 4;

// Ein Match und seine Uhr
class Table {
  constructor(options = {}, { seed = 1, set = plate, from = 5000 } = {}) {
    this.t = from; this.all = [];
    this.match = new Match({ ...set, code: 'TEST', rng: random(seed), options: { fill: 0, ...options } });
  }
  // Die Bots laufen nur herum: für alles, wo sie zwar da sein, aber niemanden umlegen sollen
  peace() {
    const { bots } = this.match, update = bots.update;
    bots.update = (...x) => { const inputs = update(...x); for (const o of inputs.values()) o.fire = o.fireTap = false; return inputs; };
    return this;
  }
  get G() { return this.match.G; }
  get time() { return this.t - (this.match.start ?? this.t); }
  get bots() { return this.G.fighters.filter((f) => f.kind === 'bot'); }
  run(ms, each = null, step = STEP) {
    for (const end = this.t + ms - 1e-6; this.t < end;) { this.t += step; each?.(); for (const h of this.all) h.beat(); this.match.tick(this.t); }
  }
  open() { const h = new Hand(this); this.match.open(h.conn, this.t); return h; }
  // Kompletter Einstieg. more: für hello
  join(name = 'Anna', more = {}) { const h = this.open(); h.hello(name, more); this.run(20); h.say(['ready', {}]); this.run(40); return h; }
  // Zwei Leute, 10 m auseinander, ohne Spawnschutz
  duel(more = []) {
    const list = ['Anna', 'Bert', ...more].map((n) => this.join(n));
    list.forEach((h, i) => h.place(i > 1 ? i * 2 : 0, 0, i ? 0 : 10));
    this.run(1500);
    return list;
  }
}

// Ein Mitspieler von Hand: schickt 30-mal pro Sekunde, wo er steht, und führt Buch über das, was er gesagt bekommt
class Hand {
  constructor(table) {
    this.T = table; this.got = []; this.states = []; this.why = null; this.seq = 0; this.n = 0; this.auto = true; this.p = {}; this.alive = false; this.list = new Map();
    this.ack = null; // Nummer des Bildes, das er zu kennen behauptet. null = das neueste
    this.conn = {
      send: (state, events) => { if (state) { this.states.push(readAll(state)); if (this.states.length > 90) this.states.shift(); } if (events) for (const e of JSON.parse(events)) { this.got.push(e); this.note(...e); } },
      close: (why) => { this.why = why ?? 'closed'; },
    };
    table.all.push(this);
  }
  note(type, d) {
    const { list } = this, count = (s) => { const c = list.get(s[0]); if (c) c.s = s.slice(0, 7); };
    if (type === 'welcome') { this.w = d; this.id = d.id; }
    if (type === 'roster') { list.clear(); for (const c of d.fighters) list.set(c.id, { alive: c.alive, life: c.life, s: c.s }); }
    if (type === 'join') { assert.ok(!list.has(d.id), 'kommt zweimal'); list.set(d.id, { alive: d.alive, life: d.life, s: d.s }); }
    if (type === 'leave') assert.ok(list.delete(d.id), 'geht, war aber nie da');
    if (type === 'spawn') { const c = list.get(d.id); c.alive = true; c.life = d.life; c.s[4] = 0; if (d.id === this.id) { this.p = { life: d.life, x: d.x, y: d.y, z: d.z }; this.alive = true; } }
    if (type === 'kill' || type === 'hide') { list.get(d.to ?? d.id).alive = false; if ((d.to ?? d.id) === this.id) this.alive = false; }
    if (type === 'potato') d.s?.forEach(count);
    if (type === 'kill') { d.s.forEach(count); list.get(d.to).s[4] = 0; } // wie im Client: Mit dem Tod ist die Serie vorbei, und was danach noch trifft, gilt nur bis zum nächsten Start
    if (type === 'match' && d.phase === 'play') { this.alive = false; for (const [id, c] of list) { c.alive = false; c.s = [id, 0, 0, 0, 0, 0, 0]; } }
    if (type === 'sync') d.list.forEach(count);
  }
  get W() { return this.T.match.who.get(this.id); }
  get f() { return this.W?.f; }
  get P() { return this.T.match.peers.get(this.conn); }
  of(type) { return this.got.filter((e) => e[0] === type).map((e) => e[1]); }
  get types() { return this.got.map((e) => e[0]); }
  forget() { this.got.length = 0; }
  // So sieht er einen anderen im neuesten Bild
  sees(h) { return this.states.at(-1)?.list.find((p) => p.idx === h.W?.idx) ?? null; }

  body(more) { return { t: this.T.time, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, flags: FLAG.ground | FLAG.alive, slot: 0, ads: 0, hx: 0, hy: 0, hz: 0, nx: 0, ny: 0, nz: 0, ...this.p, ...more }; }
  // Gleich ganz woanders. Das Match glaubt so einen Sprung sonst nicht, siehe FAST
  place(x, y, z, more) { Object.assign(this.p, { x, y, z }, more); const { W } = this; if (W?.last) W.last = { ...W.last, x, y, z }; else if (W) Object.assign(W.f.s, { x, y, z }); }
  raw(state, events) { this.T.match.receive(this.conn, state, events, this.T.t); }
  send(p, ...events) {
    const ack = this.ack ?? this.states.at(-1)?.head.seq;
    this.raw(packMe({ seq: ++this.seq, ack: ack ?? 0, ackAge: ack === undefined ? 8191 : 0 }, p), events.length ? JSON.stringify(events) : null);
  }
  say(...events) { this.raw(null, JSON.stringify(events)); }
  hello(name = 'Anna', more = {}) { this.say(['hello', { v: PROTO, name, skin: 1, token: '', ...more }]); }
  beat() { if (this.auto && !this.why && this.id && ++this.n % 2) this.send(this.alive ? this.body() : null); }
  leave() { this.why ??= 'weg'; this.T.match.closed(this.conn, this.T.t); }

  // Ein Treffer, wie ihn der echte Client meldet: in einem Frame mit dem eigenen Zustand und allem, was in diesem Tick davor war. Gibt das Urteil zurück.
  hit(to, more = {}, push = null, first = []) {
    const { T } = this, V = T.match.verdicts, before = { ...V }, t = more.t ?? T.time - SEEN, q = to.W?.track.at(t) ?? { x: 0, y: 0, z: 0 }, me = this.body();
    const x = more.x ?? q.x, y = more.y ?? q.y + 1, z = more.z ?? q.z + 0.37;
    const e = { to: to.id, dmg: 21, head: false, slot: AR, x, y, z, dist: Math.hypot(x - me.x, y - me.y - M.eye, z - me.z), tags: [], t, at: T.time, ...more };
    this.send(this.alive ? me : null, ...first, ['hit', e], ...(push ? [['push', { to: to.id, ...push }]] : []));
    return Object.keys(V).find((k) => V[k] !== before[k]) ?? null;
  }
  kill(to, more) { return this.hit(to, { slot: SNIPER, dmg: 100, ...more }); }
}

// Stimmt das Bild, das sich jeder aus den Ereignissen macht, mit dem Match überein?
function agree(T, where = '') {
  const { match, G } = T, ids = [...match.who.keys()].sort(), idx = new Set([...match.who.values()].map((W) => W.idx));
  assert.deepEqual(G.fighters.map((f) => f.id).sort(), ids, where); assert.equal(idx.size, ids.length, where);
  if (match.round) assert.equal(match.bots.size, Math.max(0, match.o.fill - match.humans), where); // davor war noch niemand da
  assert.equal(ids.length, match.humans + match.bots.size, where);
  for (const h of T.all) {
    if (!h.P?.ready || h.P.out.length) continue;
    assert.deepEqual([...h.list.keys()].sort(), ids, `${where} Liste von ${h.id}`);
    for (const W of match.who.values()) assert.deepEqual({ id: W.id, ...h.list.get(W.id) }, { id: W.id, alive: W.f.alive, life: W.life, s: match.tally(W.f) }, `${where} ${W.id} bei ${h.id}`);
  }
}

/* ------------------------------------------------------------- Einstieg */
check('Einstieg: hello, welcome, ready, roster, spawn', () => {
  const T = new Table({ fill: 3 }), a = T.join('Anna'), b = T.open();
  assert.equal(T.bots.length, 2);
  a.forget(); b.hello('Bert', { skin: 7 }); T.run(20);
  assert.deepEqual(a.types.slice(0, 2), ['join', 'leave'], 'ein Bot macht Platz');
  a.send(a.body(), ['move', { what: 'jump', x: 0, y: 0, z: 0, speed: 5 }], ['reload', { slot: 0, t: 1 }]); T.run(1500);

  assert.deepEqual(b.types, ['welcome'], 'vor ready kommt sonst nichts');
  assert.ok(b.states.length > 60, 'aber Bilder, damit sich die Uhr stellen kann');
  const { token, start, at, left, ...w } = b.w;
  assert.deepEqual(w, { v: PROTO, id: 'p2', room: 'TEST', map: 'platte', mode: 'ffa', fill: 3, level: 'normal', max: 12, rate: 30, name: 'Bert', skin: 7, rules: { hp: 100, respawn: RULES.respawn, protect: RULES.protect }, phase: 'play' });
  assert.match(token, /^[a-z0-9]{24}$/); assert.ok(at > 0 && at <= T.time && left > 290 && left < 300);
  assert.equal(b.f.alive, false); assert.equal(b.sees(b), null, 'steht noch nicht auf dem Feld');

  b.forget(); a.forget(); b.say(['ready', {}]); T.run(17);
  assert.deepEqual(b.types.slice(0, 2), ['roster', 'spawn']);
  const [roster] = b.of('roster'), [spawn] = b.of('spawn');
  assert.deepEqual(roster.fighters.map((c) => c.id).sort(), [...T.match.who.keys()].sort());
  assert.deepEqual(Object.keys(roster.fighters[0]).sort(), ['alive', 'bot', 'hp', 'id', 'idx', 'life', 'name', 's', 'skin', 'slot', 'x', 'y', 'yaw', 'z']);
  assert.deepEqual({ x: spawn.x, y: spawn.y, z: spawn.z, yaw: spawn.yaw, fixed: true }, start, 'genau da, wo der Client schon steht');
  assert.equal(spawn.life, 1); assert.equal(spawn.id, 'p2');
  assert.deepEqual(a.of('spawn'), [spawn], 'die anderen erfahren es auch');
  b.say(['reload', { slot: 0, t: 1 }]); T.run(17); assert.equal(a.of('reload').length, 1); assert.equal(b.of('reload').length + b.of('join').length, 0, 'von sich selbst hört niemand');
  T.run(100); assert.equal(a.sees(b).life, 1); agree(T);
  // Laden kann dauern, und der erste Zustand kommt nicht sofort
  const c = T.open(); c.auto = false; c.hello('Cleo'); T.run(8000); c.say(['ready', {}]); T.run(1500); assert.equal(c.f.alive, true); assert.equal(c.of('hide').length, 0);
});

check('Einstieg: Doppeltes und falsche Reihenfolge schaden nicht', () => {
  const T = new Table(), a = T.join('Anna'), b = T.open();
  T.match.open(b.conn, T.t);
  b.say(['ready', {}], ['hit', { to: a.id, dmg: 100 }], ['again', {}], ['away', { on: true }], ['reload', { slot: 0, t: 1 }], ['push', {}]);
  b.send(b.body()); T.run(20);
  assert.equal(T.match.humans, 1); assert.equal(b.got.length, 0); assert.deepEqual(a.of('reload'), []);
  b.say(['hello', { v: PROTO, name: 'Bert' }], ['hello', { v: PROTO, name: 'Doppelt' }], ['ready', {}], ['ready', {}]); T.run(20);
  assert.deepEqual(b.types.filter((t) => t !== 'sync'), ['welcome', 'roster', 'spawn']);
  b.hello('Nochmal'); T.run(20);
  T.match.open(b.conn, T.t);
  assert.equal(T.match.humans, 2); assert.equal(T.match.peers.size, 2); assert.equal(b.f.name, 'Bert'); agree(T);
});

check('Einstieg: Absagen sagen, warum, und lassen nichts zurück', () => {
  const T = new Table({ max: 2 }), a = T.join('Anna'), refuse = (h, why) => {
    T.run(20); assert.deepEqual(h.got, [['no', { why }]]); assert.equal(h.why, why); assert.equal(T.match.peers.size, T.match.humans);
  };
  for (const v of [PROTO + 1, 0, String(PROTO), null, undefined]) { const b = T.open(); b.hello('Bert', { v }); refuse(b, 'version'); }
  const b = T.join('Bert'), c = T.open(); c.hello('Cleo'); refuse(c, 'full');
  a.forget(); b.leave(); const d = T.join('Dora'); assert.equal(d.why, null, 'sobald Platz ist, geht es');
  assert.deepEqual(a.types.filter((t) => t !== 'sync'), ['leave', 'join', 'spawn'], 'von den Abgewiesenen hat niemand gehört');
  const still = T.open(); T.run(9000); assert.equal(still.why, null);
  T.run(3000); refuse(still, 'timeout'); agree(T);
  const crowd = Array.from({ length: 80 }, () => T.open()); // ohne Ende Leitungen, die nichts sagen
  assert.equal(T.match.peers.size, 64); assert.equal(crowd.filter((h) => h.why === 'full').length, 18);
});

check('Einstieg: Wer eine andere Fassung vom Spiel hat, kommt nicht rein und erfährt, wer neu laden muss', () => {
  const OURS = '2612312142-1a2b3c4d', knock = (ours, build) => { const T = new Table({}, { set: { ...plate, build: ours } }), h = T.open(); h.hello('Bert', { build }); T.run(20); return h.why; };
  assert.equal(knock(OURS, OURS), null);
  assert.equal(knock(OURS, '2701010000-1a2b3c4d'), null, 'nur noch mal gebaut, drin steckt dasselbe');
  for (const build of [undefined, null, '']) assert.equal(knock(OURS, build), null, 'nicht aus einem Paket, da gibt es nichts zu vergleichen');
  assert.equal(knock('', OURS), null, 'hier ebenso');
  for (const build of ['2612312141-ffffffff', '2501010000-00000000']) assert.equal(knock(OURS, build), 'old', build);
  for (const build of ['2612312143-00000000', '2701010000-ffffffff']) assert.equal(knock(OURS, build), 'ahead', build);
  for (const build of ['2612312142-ffffffff', 'ffffffff', 'quatsch', '-', {}, [], 7, true]) assert.equal(knock(OURS, build), 'version', `verschieden, aber wer ist weiter? ${JSON.stringify(build)}`);
  assert.equal(knock('1a2b3c4d', 'ffffffff'), 'version'); assert.equal(knock('1a2b3c4d', '1a2b3c4d'), null);
});

check('Einstieg: Hat jemand schon eine neuere Fassung, erfährt es jeder im Raum. Neu laden müssen dann sie', () => {
  const T = new Table({}, { set: { ...plate, build: '2612312142-1a2b3c4d' } }), a = T.join('Anna'), b = T.join('Bert'), late = T.open(); late.hello('Lara'); T.run(5000); a.forget(); b.forget(); late.forget();
  const knock = (build) => { T.open().hello('Cleo', { build }); T.run(50); return [a, b, late].map((h) => h.of('call')); };
  assert.deepEqual(knock('2612310900-ffffffff'), [[], [], []], 'wer selbst die alte hat, stört niemanden');
  const [[x], [y], none] = knock('2612312300-ffffffff');
  assert.deepEqual([x.to, y.to, none], [a.id, b.id, []], 'groß in der Mitte steht nur, was an einen selbst geht. Wer noch lädt, sieht nichts');
  assert.deepEqual([x.big, x.mid], ['Lade die Seite neu', 'Cleo kommt nicht rein, weil du noch die alte Version offen hast']);
  assert.equal(T.match.humans, 3); agree(T);
});

check('Einstieg: Namen sind sauber und einmalig, die Figur gibt es wirklich', () => {
  const T = new Table({ max: 16 }), name = (n, more) => T.join(n, more).f.name;
  assert.deepEqual([name('Max'), name('max'), name('  Max '), name(''), name(null), name({ toString: 1 }), name('x'.repeat(90))], ['Max', 'max 2', 'Max 3', 'Gast', 'Gast 2', 'Gast 3', 'x'.repeat(16)]);
  for (const [skin, is] of [[3, 3], ['4', 4], [-5, 0], [1e9, 63], [2.4, 2], [null, 0], ['x', 0], [{}, 0]]) { const h = T.join('Figur', { skin }); assert.equal(h.f.skin, is, String(skin)); h.leave(); }
});

check('Einstieg nach dem Rundenende: herumlaufen ja, Punkte nein, und dann normal mit in die nächste Runde', () => {
  const T = new Table({ time: 20, end: 5 }), a = T.join('Anna'); T.run(20500);
  assert.equal(T.G.match.phase, 'end');
  const b = T.join('Bert'); T.run(1500);
  assert.equal(b.w.phase, 'end'); assert.equal(b.of('roster')[0].phase, 'end'); assert.equal(b.f.alive, true);
  assert.equal(b.kill(a), 'over'); assert.equal(b.f.score, 0);
  b.forget(); T.run(4000);
  assert.deepEqual(b.types.filter((t) => t !== 'sync'), ['match', 'spawn', 'spawn'], 'erst die Runde, dann die Startplätze');
  assert.equal(b.f.alive && a.f.alive, true); agree(T);
});

/* ----------------------------------------------------------------- Bots */
check('Bots: füllen auf, der schlechteste macht zuerst Platz, und wer geht, wird ersetzt', () => {
  const T = new Table({ fill: 5 }).peace(), a = T.join('Anna'), id = (list) => list.map((f) => f.id);
  T.run(2500);
  const [w, x, y, z] = T.bots; [w.score, x.score, y.score, z.score] = [300, 50, 200, 100];
  const b = T.join('Bert'); assert.deepEqual(id(T.bots), id([w, y, z]));
  const c = T.join('Cleo'); assert.deepEqual(id(T.bots), id([w, y]));
  b.leave(); assert.equal(T.bots.length, 3); c.leave(); T.run(1000); assert.equal(T.bots.length, 4);
  assert.ok(T.bots.every((f) => f.alive)); assert.equal(new Set(T.bots.map((f) => f.name)).size, 4); agree(T);
  for (let i = 0; i < 6; i++) T.join('G' + i);
  assert.equal(T.bots.length, 0); assert.equal(T.match.info().players, 7); agree(T);
});

check('Bots: Angaben zum Raum bleiben in Grenzen, voller geht es nicht', () => {
  for (const [o, is] of [[{ fill: 99, max: 99, time: 1, end: 0 }, [16, 16, 20, 1]], [{ fill: -5, max: 0, time: 1e9, end: 1e9 }, [0, 1, 3600, 600]], [{ fill: '6', max: 'x', time: NaN, end: null }, [6, 12, RULES.time, RULES.endTime]]]) {
    const { o: r } = new Table(o).match; assert.deepEqual([r.fill, r.max, r.time, r.end], is);
  }
  const T = new Table({ fill: 16, max: 16 });
  for (let i = 0; i < 18; i++) { T.join('G' + i); assert.ok(T.match.who.size <= 20 && T.match.who.size >= 16); }
  assert.equal(T.match.humans, 16); assert.equal(T.match.info().bots, 0); agree(T);
});

/* ------------------------------------------------------------- Zustände */
check('Zustände: Nur der neueste aus diesem Leben zählt', () => {
  const T = new Table(), [a, b] = T.duel(), x = () => { T.run(17); return b.sees(a).x; };
  const put = (seq, more) => a.raw(packMe({ seq, ack: 0, ackAge: 8191 }, a.body(more)), null);
  a.auto = false; T.run(20);
  put(1000, { x: 1 }); assert.equal(x(), 1);
  put(999, { x: 2 }); assert.equal(x(), 1, 'überholt');
  put(1000, { x: 2 }); assert.equal(x(), 1, 'doppelt');
  put(1001, { x: 3, life: a.p.life + 1 }); assert.equal(x(), 1, 'falsches Leben');
  put(1002, { x: 3, t: T.time - 6000 }); assert.equal(x(), 1, 'uralt');
  put(33000, { x: 4 }); assert.equal(x(), 4);
  put(65535, { x: 5 }); assert.equal(x(), 5); put(0, { x: 6 }); assert.equal(x(), 6, 'die Nummer läuft über');
  put(65535, { x: 7 }); assert.equal(x(), 6);
  put(1, { x: 7, t: 1e300 }); assert.equal(x(), 7, 'Zeit aus der Zukunft wird gestutzt');
  assert.ok(b.sees(a).t <= T.time + 50); T.run(60);
  put(2, { x: 8 }); assert.equal(x(), 8, 'und sperrt niemanden aus');
  a.W.life = 255; b.kill(a); T.run(1000); a.say(['again', {}]); T.run(20); assert.equal(a.p.life, 0, 'auch die Leben laufen über');
  a.place(9, 0, 0); put(3, { x: 9 }); assert.equal(x(), 9);
});

check('Zustände: Quer über die Karte springen geht nicht, schneller als alle anderen laufen auch nicht', () => {
  const T = new Table(), [a, b] = T.duel(), at = () => b.sees(a), { x } = at(), near = (m, n) => assert.ok(Math.abs(m - n) < 0.01, `${m} statt ${n}`);
  // Wer 80 m weit springt, steht für die anderen erst da, wenn er mit Tempo 430 dort sein könnte
  a.p.x = x + 80; T.run(300); near(at().x, x); assert.ok(T.match.far > 5); T.run(500); near(at().x, x + 80);
  a.p.x = x; const from = T.time; while (Math.abs(at().x - x) > 1) T.run(17); assert.ok(T.time - from > 550, `${T.time - from}`);
  // In die Wolken kommt niemand, und nach drei Sekunden ohne brauchbaren Zustand ist er weg
  a.p.x = x; T.run(700); const { far } = T.match; a.p.y = 500; T.run(6000); assert.ok(T.match.far > far + 60); assert.equal(at(), null); assert.equal(a.f.alive, false);
  // Schnell sein darf man: 60 m/s, und auch nach einem Aussetzer von einer halben Sekunde kommt alles an
  const c = T.join('Cora'); T.run(100); c.place(0, 0, 0); T.run(100); const was = T.match.far;
  for (let i = 0; i < 30; i++) { c.p.x = i % 2 * 2; T.run(34); }
  c.auto = false; T.run(500); c.auto = true; c.p.x = 30; T.run(100); assert.deepEqual([T.match.far, b.sees(c).x], [was, 30]);
});

check('Zustände: Unmögliches fällt weg, und tot ist tot', () => {
  const T = new Table(), [a, b] = T.duel(), P = a.P, { x, y, z } = a.f.s;
  a.auto = false;
  const evil = [{ x: NaN }, { y: Infinity }, { z: -Infinity }, { t: NaN }, { t: -Infinity }, { x: 2001 }, { y: -1e30 }, { flags: FLAG.hook, hx: 1e30 }, { slot: 5 }, { slot: 200 }];
  for (const more of evil) a.send(a.body(more));
  for (const junk of [new Uint8Array(0), new Uint8Array(3), new Uint8Array(500).fill(255), packMe({ seq: 9999, ack: 0, ackAge: 0 }, a.body()).subarray(0, 30)]) a.raw(junk, null);
  assert.equal(P.bad, evil.length + 4); assert.deepEqual([a.f.s.x, a.f.s.y, a.f.s.z], [x, y, z]);
  T.run(40); a.send(a.body({ vx: 1e9, yaw: 1e9, pitch: -99, ads: 40, flags: 65535, hx: 5 })); T.run(17); // passt ins Format, sieht nur komisch aus
  const p = b.sees(a); assert.equal(p.vx, 32767 / 256); assert.ok(Object.values(p).every(Number.isFinite)); assert.equal(p.flags & (FLAG.away | FLAG.safe), 0);
  a.auto = true; T.run(200);
  assert.equal(b.kill(a), 'ok'); T.run(20);
  assert.equal(b.sees(a), null, 'Tote sind nicht im Bild');
  a.send(a.body({ x: 5 })); assert.notEqual(a.f.s.x, 5); T.run(20); assert.equal(b.sees(a), null); agree(T);
  const c = T.open(); c.auto = false; c.hello('Cleo'); c.say(['ready', {}]); T.run(20);
  for (const t of [-1e300, T.time - 6000]) { c.send(c.body({ t })); T.run(20); assert.equal(b.sees(c), null, 'gleich der erste Zustand ist uralt'); }
  c.send(c.body()); T.run(20); assert.ok(b.sees(c));
});

check('Zustände: Leben, Schutz und Tempo kommen bei den anderen richtig an', () => {
  const T = new Table(), a = T.join('Anna'), b = T.join('Bert'); T.run(100);
  assert.ok(a.sees(b).flags & FLAG.safe); T.run(1500); assert.equal(a.sees(b).flags & FLAG.safe, 0);
  b.place(0, 0, 0, { vx: 9, yaw: 1, slot: 2, ads: 1 }); T.run(1400); a.hit(b); T.run(50);
  const p = a.sees(b);
  assert.equal(p.hp, 79); assert.equal(p.slot, 2); assert.ok(Math.abs(p.vx - 9) < 0.01 && Math.abs(p.yaw - 1) < 0.001 && T.time - p.t < 60);
});

/* -------------------------------------------------------------- Treffer */
check('Treffer: zählt, alle erfahren es, und nur dann gibt es den Stoß', () => {
  const T = new Table(), [a, b, c] = T.duel(['Cleo']);
  assert.equal(a.hit(b, { head: true, dmg: 35, tags: ['noscope'], dx: 0.123456, dy: 0, dz: -0.992 }, { x: 1, y: 2, z: -3 }), 'ok'); T.run(20);
  const [h] = b.of('hurt');
  assert.deepEqual({ ...h, x: 0, y: 0, z: 0, at: 0, dist: 0 }, { from: a.id, to: b.id, dmg: 35, hp: 65, x: 0, y: 0, z: 0, head: true, slot: AR, dist: 0, tags: ['noscope'], dx: 0.123, dy: 0, dz: -0.992, at: 0 });
  assert.deepEqual(a.of('hurt'), [h]); assert.deepEqual(c.of('hurt'), [h]);
  assert.deepEqual(b.of('push'), [{ from: a.id, to: b.id, x: 1, y: 2, z: -3 }]); assert.equal(a.of('push').length + c.of('push').length, 0, 'den Stoß rechnet nur der Getroffene');
  // Ohne gezählten Treffer kein Stoß, auch nicht zweimal oder an jemand anderen
  a.say(['push', { to: b.id, x: 9, y: 9, z: 9 }]);
  a.hit(b, { x: 30 }, { x: 9, y: 9, z: 9 }); a.hit(b); a.hit(b, { x: 30 }, { x: 9, y: 9, z: 9 });
  T.run(100); a.hit(b); a.say(['push', { to: c.id, x: 9, y: 9, z: 9 }], ['push', { to: b.id, x: 9, y: 9, z: 9 }]);
  T.run(20); assert.equal(b.of('push').length, 1); assert.equal(c.of('push').length, 0);
});

check('Treffer: Zurückgespult wird auf das gesehene Bild', () => {
  const T = new Table(), [a, b] = T.duel(); let t0 = T.time;
  T.run(1500, () => b.place((T.time - t0) / 1000 * 12 - 9, 0, 0, { vx: 12 })); // läuft quer vorbei
  const x = (ms) => b.W.track.at(T.time - ms).x;
  assert.equal(a.hit(b, { t: T.time - 500, x: x(0) }), 'off', 'da war es damals noch nicht');
  assert.equal(a.hit(b, { x: x(600) }), 'off', 'und da ist es nicht mehr');
  assert.equal(a.hit(b, { t: T.time - 400, x: x(400) }), 'ok'); T.run(100);
  assert.equal(a.hit(b, { t: T.time - 1400, x: x(1400) }), 'ok', 'nach einem langen Hänger'); T.run(100);
  assert.equal(a.hit(b, { t: T.time - 1600 }), 'late'); T.run(100);
  assert.equal(a.hit(b, { t: T.time + 200 }), 'time'); assert.equal(a.hit(b, { t: null }), 'dead', 'ganz am Anfang gab es ihn noch nicht'); assert.equal(a.hit(b, { t: 'x', x: 0, y: 1, z: 0 }), 'time');
});

check('Treffer: Hing die Leitung, zählt auch das, was der Schütze weitergerechnet gesehen hat', () => {
  // b läuft nach rechts und kehrt um, davon weiß a nichts. knows: Bilder, die er kennt, erst beim vorigen Frame und dann beim Schuss
  for (const [knows, is] of [[['alt', 'alt'], 'ok'], [['alt', 'neu'], 'ok'], [['neu', 'neu'], 'off']]) {
    const T = new Table(), [a, b] = T.duel(), t0 = T.time; T.run(1000, () => b.place((T.time - t0) * 0.012 - 6, 0, 0, { vx: 12 }));
    const seq = { alt: a.states.at(-1).head.seq }, last = a.sees(b), { x } = b.p, t1 = T.time; a.auto = false;
    T.run(500, () => b.place(x - (T.time - t1) * 0.012, 0, 0, { vx: -12 })); seq.neu = a.states.at(-1).head.seq;
    a.ack = seq[knows[0]]; a.send(a.body()); T.run(17); a.ack = seq[knows[1]];
    assert.equal(a.hit(b, { t: last.t + 400, x: last.x + 1.8 }), is, knows.join()); // 150 ms wird weitergerechnet, dann steht er
  }
});

check('Treffer: Spawnschutz hält, bis man selbst schießt', () => {
  const T = new Table(), [a] = T.duel(), c = T.join('Cleo');
  assert.equal(a.hit(c, {}, { x: 5, y: 5, z: 5 }), 'safe'); T.run(100); assert.equal(c.f.hp, 100); assert.equal(c.of('push').length, 0);
  c.send(c.body(), ['shot', { slot: 0, ox: 0, oy: 1, oz: 0, rays: [] }]);
  assert.equal(a.hit(c), 'ok');
  const e = T.join('Emil'), shove = () => { T.match.bus.emit('push', { from: 'bot1', to: e.id, x: 1, y: 1, z: 1 }); T.run(17); return e.of('push').length; }; // so macht es ein Bot
  assert.equal(shove(), 0, 'kein Stoß im Schutz'); T.run(1300); assert.equal(shove(), 1); assert.equal(a.kill(e), 'ok'); assert.equal(shove(), 1, 'Tote schubst niemand');
  const d = T.join('Dora'); T.run(RULES.protect * 1000 + 20); assert.equal(a.hit(d), 'ok');
});

check('Treffer: AR-Dauerfeuer zählt auch nach einem Stau in der Leitung, fünffaches Tempo nicht', () => {
  const T = new Table(), [a, b] = T.duel(); T.G.rules.hp = 1e6; b.f.hp = 1e6;
  // Drei Sekunden Feuer. Zwischendurch hängt die Leitung 800 ms, dann kommt alles auf einmal.
  const fire = (ms, rate) => {
    const from = T.time, V = { ...T.match.verdicts }, late = []; let next = T.time, sent = 0;
    T.run(ms, () => {
      const now = T.time - from, stuck = now > 1000 && now < 1800;
      while (T.time >= next) { late.push(['hit', { to: b.id, dmg: 21, head: false, slot: AR, x: 0, y: 1, z: 0.37, dist: 9.6, tags: [], t: next - SEEN, at: next }]); next += rate; sent++; }
      if (!stuck) while (late.length) a.send(a.body(), ...late.splice(0, 30)); // mehr passt nicht in einen Frame
    });
    return { sent, ok: T.match.verdicts.ok - (V.ok ?? 0), rate: (T.match.verdicts.rate ?? 0) - (V.rate ?? 0) };
  };
  a.auto = false; const honest = fire(3000, 91); assert.equal(honest.ok, honest.sent, JSON.stringify(honest));
  T.run(500); const five = fire(3000, 91 / 5);
  assert.ok(five.ok < five.sent * 0.26 && five.rate === five.sent - five.ok, JSON.stringify(five));
});

check('Treffer: Eine Schrotladung trifft mehrere auf einmal, aber niemanden doppelt', () => {
  const T = new Table(), [a, b, c, d] = T.duel(['Cleo', 'Dora']), at = T.time, shot = (h) => a.hit(h, { slot: SHOTGUN, dmg: 33, at });
  assert.deepEqual([b, c, d].map(shot), ['ok', 'ok', 'ok']); T.run(20);
  assert.deepEqual([b, c, d].map((h) => h.f.hp), [67, 67, 67]);
  assert.deepEqual([b, b].map(shot), ['ok', 'rate'], 'ein zweiter Schuss sofort danach geht gerade noch, ein dritter nicht');
});

check('Treffer: Kopf und Körper haben ihre Grenzen', () => {
  const T = new Table(), [a, b] = T.duel(); T.G.rules.hp = 1e6; b.f.hp = 1e6;
  for (const [slot, dmg, head, is] of [[AR, 21, false, 'ok'], [AR, 35, false, 'damage'], [AR, 35, true, 'ok'], [AR, 60, true, 'damage'], [SHOTGUN, 110, false, 'ok'], [SHOTGUN, 143, false, 'damage'], [SHOTGUN, 143, true, 'ok'],
    [SNIPER, 100, false, 'ok'], [SNIPER, 200, false, 'damage'], [SNIPER, 200, true, 'ok'], [ROCKET, 100, false, 'ok'], [ROCKET, 200, true, 'damage'], [AR, 0, false, 'damage']]) {
    T.run(1500); assert.equal(a.hit(b, { slot, dmg, head }), is, `Waffe ${slot}, ${dmg}, Kopf ${head}`);
  }
  const { bad } = a.P; for (const dmg of [-50, 1e9, null, '21']) a.hit(b, { dmg });
  assert.equal(a.P.bad, bad + 4, 'das ist gar keine Zahl für Schaden');
});

check('Treffer: Eine Rakete trifft mehrere und fliegt auch nach dem eigenen Tod weiter', () => {
  const T = new Table(), [a, b, c] = T.duel(['Cleo']), boom = (h, more) => a.hit(h, { slot: ROCKET, dmg: 50, ...more });
  const at = T.time; assert.deepEqual([boom(b, { at }), boom(c, { at })], ['ok', 'ok']);
  T.run(1000); assert.equal(b.kill(a), 'ok'); assert.equal(a.f.alive, false);
  T.run(1500); assert.equal(boom(b, { dmg: 100 }), 'ok', 'war noch unterwegs'); assert.equal(b.f.deaths, 1); assert.equal(a.f.kills, 1);
  T.run(3000); assert.equal(boom(c), 'ghost', 'so lange fliegt keine'); agree(T);
});

check('Treffer: Schaden an sich selbst macht nur die eigene Rakete, nach oben und unten begrenzt', () => {
  const T = new Table(), [a, b] = T.duel(), self = (more) => { a.send(a.body(), ['hit', { to: 'me', dmg: 28, head: false, slot: ROCKET, x: 0, y: 0, z: 10, dist: 0, tags: ['self'], t: T.time, at: T.time, ...more }]); return a.f.hp; };
  assert.equal(self({ slot: AR }), 100); assert.equal(self({ dmg: 90 }), 100); assert.equal(self({ dmg: -90 }), 100);
  assert.equal(self(), 72); assert.equal(self({ to: a.id }), 44, 'auch mit der eigenen Nummer'); T.run(20);
  assert.deepEqual(b.of('hurt').map((h) => [h.from, h.to, h.dmg, h.tags]), [[a.id, a.id, 28, ['self']], [a.id, a.id, 28, ['self']]]);
  b.hit(a); assert.equal(self(), 0, 'mit der eigenen Rakete hochgejagt'); T.run(20);
  const [k] = b.of('kill'); assert.equal(k.from, null); assert.equal(k.points, 0); assert.equal(b.f.score, 0); assert.equal(a.f.deaths, 1); assert.equal(a.f.score, 0);
});

check('Treffer: Gleichzeitig getroffen heißt, beide sterben. Zu spät ist zu spät.', () => {
  let T = new Table(), [a, b] = T.duel();
  const t = T.time; assert.equal(a.kill(b), 'ok');
  T.t += 40; assert.equal(b.kill(a, { at: t + 10, t: t - 50 }), 'ok', 'abgedrückt, bevor er davon wissen konnte'); T.run(20);
  assert.deepEqual([a.f.alive, b.f.alive, a.f.kills, b.f.kills, a.f.deaths, b.f.deaths], [false, false, 1, 1, 1, 1]);
  assert.deepEqual(a.of('kill').map((k) => k.from), [a.id, b.id]); agree(T);
  // Leitung hängt: Er spielt noch 300 ms weiter, ohne es zu wissen. Das verrät seine Quittung.
  for (const [ago, knows, is] of [[300, false, 'ok'], [300, true, 'ghost'], [700, false, 'ghost']]) {
    T = new Table(); [a, b] = T.duel(); T.run(50);
    const old = b.states.at(-1).head.seq; b.auto = false; assert.equal(a.kill(b), 'ok'); T.run(ago);
    b.alive = true; if (!knows) b.ack = old;
    assert.equal(b.hit(a), is, `${ago} ms, weiß es: ${knows}`);
  }
});

check('Treffer: Von hinten mit der Zange, und aufs falsche Ziel gibt es nichts', () => {
  const T = new Table(), [a, b] = T.duel(); T.G.match.first = true;
  assert.equal(a.hit(b, { slot: MELEE, dmg: 110, dist: 2 }), 'reach', 'über 10 m reicht die Zange nicht');
  a.place(0, 0, 1.8); T.run(300);
  assert.equal(a.hit(b, { slot: MELEE, dmg: 110, tags: ['backstab', 'backstab'] }), 'ok'); T.run(20);
  const [k] = b.of('kill'); assert.deepEqual([k.slot, k.tags, k.points], [MELEE, ['melee', 'back'], 175]);
  assert.equal(a.hit(b, { slot: MELEE, dmg: 55 }), 'dead');
  for (const to of ['p99', 'bot1', '__proto__', 'constructor']) assert.equal(a.hit({ id: to }), 'dead', to);
  assert.equal(a.f.kills, 1); agree(T);
});

/* ------------------------------------------------------------- Abschüsse */
check('Abschuss: Punkte, Serie, Rache und wer es war', () => {
  const T = new Table(), [a, b] = T.duel(), again = (h) => { T.run(500); h.say(['again', {}]); T.run(20); h.place(0, 0, h === a ? 10 : 0); T.run(1500); };
  assert.equal(a.kill(b, { head: true, dmg: 200 }), 'ok'); T.run(20);
  const [k] = b.of('kill');
  assert.deepEqual({ ...k, x: 0, y: 0, z: 0, at: 0 }, { from: a.id, to: b.id, slot: SNIPER, head: true, tags: ['head', 'first'], points: 175, mult: 1, streak: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, dx: 0, dy: 0, dz: 0, at: 0, s: [[b.id, 0, 0, 1, 0, 0, 0], [a.id, 175, 1, 0, 1, 1, 0]] });
  again(b); b.forget(); assert.equal(b.kill(a), 'ok'); T.run(20); assert.deepEqual(b.of('kill')[0].tags, ['revenge']); again(a);
  b.forget(); for (let i = 0; i < 5; i++) { assert.equal(b.kill(a), 'ok'); again(a); }
  assert.equal(b.f.streak, 6); a.forget(); assert.equal(a.kill(b), 'ok'); T.run(20);
  assert.deepEqual(a.of('kill')[0].tags, ['revenge', 'stop']); assert.equal(b.f.streak, 0); assert.equal(b.f.best, 6); agree(T);
});

check('Abschuss: Schwung vervielfacht die Punkte, und Unsinn als Stufe tut niemandem weh', () => {
  const T = new Table(), [a, b] = T.duel(); T.G.match.first = true;
  for (const [level, mult, points] of [[4, 3, 300], [2, 1.5, 150], [0, 1, 100], [7, 3, 300]]) {
    a.place(0, 0, 10, { flags: FLAG.ground | FLAG.alive | level << 13 }); T.run(100); b.forget(); assert.equal(b.sees(a).flags >> 13, level, 'die anderen sehen ihn golden');
    assert.equal(a.kill(b), 'ok'); T.run(20);
    const [k] = b.of('kill'); assert.deepEqual([k.mult, k.points], [mult, points]);
    T.run(500); b.say(['again', {}]); T.run(20); b.place(0, 0, 0); T.run(1500);
  }
  b.place(0, 0, 0, { flags: FLAG.ground | FLAG.alive | 3 << 13 }); T.run(100); b.forget(); a.kill(b); T.run(20);
  assert.deepEqual(b.of('kill')[0].tags, ['joy'], 'jemanden mit viel Schwung erwischt'); agree(T);
});

check('Treffer: Wer getroffen wird, erfährt es sofort und nicht erst mit dem nächsten Takt', () => {
  const T = new Table(), [a, b] = T.duel(); a.forget(); b.forget();
  assert.equal(a.hit(b), 'ok'); assert.deepEqual([b.types, a.types], [['hurt'], ['hurt']]);
  T.run(20); assert.deepEqual([b.of('hurt').length, a.of('hurt').length], [1, 1]);
  const n = b.states.length; assert.equal(a.hit(b, { dmg: 399 }), 'damage'); assert.equal(b.states.length, n, 'nur was zählt, ist eilig');
});

check('Einstieg: Wer im selben Augenblick kommt, startet nicht auf demselben Fleck', () => {
  for (let seed = 1; seed < 9; seed++) {
    const T = new Table({}, { seed, set: port }), all = Array.from({ length: 8 }, (_, i) => { const h = T.open(); h.hello(`Gast ${i}`); return h; });
    T.run(20);
    assert.equal(new Set(all.map((h) => `${h.w.start.x} ${h.w.start.z}`)).size, 8, `${seed}`);
    assert.ok(all.every((h) => !h.f.alive)); for (const h of all) h.say(['ready', {}]); T.run(200); assert.ok(all.every((h) => h.f.alive)); agree(T);
  }
});

check('Abschuss heilt, und Wunden heilen erst nach einer Weile', () => {
  const T = new Table(), [a, b, c] = T.duel(['Cleo']);
  for (const dmg of [21, 21, 20]) { c.hit(a, { dmg }); T.run(100); }
  assert.equal(a.f.hp, 38); a.kill(b); assert.equal(a.f.hp, 68, '30 für den Abschuss');
  T.run(RULES.regenWait * 1000 - 200); assert.equal(a.f.hp, 68);
  T.run(300 + 500); assert.ok(a.f.hp > 75 && a.f.hp < 85, `${a.f.hp}`);
  T.run(1500); assert.equal(a.f.hp, 100); assert.equal(b.f.hp, 0, 'Tote heilen nicht'); T.run(20); assert.equal(b.sees(a).hp, 100);
});

// Ein Schuss mitten in einem Kunststück. steps: [ms bis dahin, neuer Zustand, Ereignisse...], beim letzten fällt der Schuss, im selben Frame. Gibt die Zusatzpunkte zurück.
function trick(...steps) {
  const T = new Table(), [a, b] = T.duel(); T.G.match.first = true; a.auto = false; a.send(a.body());
  steps.forEach(([ms, state, ...events], i) => {
    T.run(ms); Object.assign(a.p, state);
    const v = { hook: { x: 0, y: 9, z: 0 }, surf: { x: 0.7, y: 0.7, z: 0 } }, moves = events.map((e) => {
      const [what, ago] = [e, 0].flat(); // so viele ms vor dem Zustand ist es passiert
      return ['move', { what, v: v[what] ?? 0, x: 0, y: 1, z: 10, speed: Math.hypot(a.p.vx ?? 0, a.p.vz ?? 0), at: T.time - ago }];
    });
    if (i < steps.length - 1) a.send(a.body(), ...moves); else assert.equal(a.hit(b, { slot: SNIPER, dmg: 100 }, null, moves), 'ok');
  });
  T.run(20);
  return a.of('kill')[0].tags.join(' ');
}
check('Zusatzpunkte: Zeiten und Rangfolge wie in js/game.js', () => {
  const on = FLAG.alive | FLAG.ground, ground = { flags: on, y: 0 }, slide = { flags: on | FLAG.slide | FLAG.low, y: 0 }, air = { flags: FLAG.alive, y: 1 };
  const hook = { flags: FLAG.alive | FLAG.hook, y: 1, hx: 0, hy: 9, hz: 0 }, surf = { flags: FLAG.alive | FLAG.surf, y: 1, nx: 0.7, ny: 0.7 }, run = { flags: FLAG.alive | FLAG.run | FLAG.left, y: 1, vx: 9 }, same = {};
  for (const [is, ...steps] of [
    ['', [30, ground]], ['', [30, air, 'jump'], [90, same]], ['air', [30, air, 'jump'], [130, same]], ['', [30, air, 'jump'], [300, same], [20, ground, 'land']],
    ...['jump', 'perfect', 'pad'].map((what) => ['air', [30, air, [what, 30]], [100, same]]), // Das Ereignis weiß es genauer als der nächste Zustand
    ['slide', [30, ground], [20, slide, 'slide']], ['', [30, slide, 'slide'], [30, ground], [30, same]],
    ['wall', [30, air, 'jump'], [200, same, 'walljump'], [600, same]], ['air', [30, air, 'jump'], [200, same, 'walljump'], [800, same]],
    ['wall', [30, ground], [20, run, 'wallrun']], ['wall', [30, run, 'wallrun'], [500, same]], ['air', [30, run, 'wallrun'], [500, air, 'wallrunEnd']],
    ['water', [30, air, 'skim'], [700, same]], ['air', [30, air, 'skim'], [900, same]],
    ['hook', [30, ground], [20, hook, 'hook']], ['hook', [30, hook, 'hook'], [300, same]], ['air', [30, hook, 'hook'], [300, air, 'unhook']],
    ['surf', [30, ground], [20, surf, 'surf']], ['surf', [30, surf, 'surf'], [200, same]], ['surf', [30, surf, 'surf'], [200, air, 'surfEnd'], [350, same]], ['air', [30, surf, 'surf'], [200, air, 'surfEnd'], [550, same]],
    ['wall', [30, surf, 'surf'], [200, air, 'walljump', 'surfEnd'], [100, same]], // Absprung von der Schräge
    ['hook', [30, air, 'walljump'], [100, hook, 'hook'], [50, same]], ['wall', [30, air, 'skim'], [100, same, 'walljump'], [50, same]],
    ['', [30, { ...ground, vx: 13.5 }], [30, same]], ['fast', [30, { ...ground, vx: 15 }], [30, same]], ['faster', [30, { ...ground, vx: 20 }], [30, same]],
    ['fast', [30, { ...ground, vx: 13 }], [20, { ...air, vx: 15 }, 'perfect']], ['air faster', [30, { ...air, vx: 12, vz: 16 }, 'jump'], [200, same]],
  ]) assert.equal(trick(...steps), is, JSON.stringify(steps));
});

check('Zusatzpunkte: Ein neues Leben fängt bei null an', () => {
  const T = new Table(), [a, b] = T.duel(); T.G.match.first = true; a.auto = false;
  a.place(0, 1, 10, { flags: FLAG.alive }); a.send(a.body(), ['move', { what: 'walljump', v: 0, x: 0, y: 1, z: 10, speed: 0, at: T.time }]); b.kill(a); T.run(500);
  a.say(['again', {}]); T.run(20); assert.equal(a.W.track.last, null, 'der Verlauf fängt neu an');
  a.place(0, 0.05, 10, { flags: FLAG.alive }); a.send(a.body()); T.run(60); assert.equal(a.kill(b), 'ok'); T.run(20);
  assert.deepEqual(a.of('kill').at(-1).tags, ['revenge'], 'weder an der Wand noch lange in der Luft');
});

/* ------------------------------------------------------------- Ertrinken */
check('Ertrinken: Der letzte Angreifer bekommt den Punkt, aber nur kurz', () => {
  const fall = (h, more) => { h.place(0, -3, 0, more); h.T.run(40); };
  let T = new Table(), [a, b] = T.duel(); a.hit(b); T.run(1000); fall(b); T.run(20);
  assert.equal(a.of('splash').length, 1); assert.deepEqual(a.of('splash')[0], { id: b.id, x: 0, y: -2.6, z: 0 });
  const [k] = a.of('kill'); assert.deepEqual([k.from, k.to, k.slot], [a.id, b.id, -1]); assert.equal(a.f.kills, 1); assert.equal(b.f.deaths, 1); agree(T);
  T = new Table(); [a, b] = T.duel(); a.hit(b); T.run(5200); fall(b); T.run(20);
  assert.equal(a.of('kill')[0].from, null); assert.equal(a.f.score, 0); assert.equal(b.f.deaths, 1);
  T = new Table(); [a, b] = T.duel(); fall(b); T.run(20); assert.equal(a.of('kill')[0].from, null); assert.equal(a.of('kill').length, 1, 'einmal reicht'); agree(T);
  // Im selben Frame mit der eigenen Rakete gestorben und untergegangen: ein Tod, nicht zwei
  T = new Table(); [a, b] = T.duel(); b.f.hp = 20; b.send(b.body({ y: -3 }), ['hit', { to: 'me', dmg: 28, head: false, slot: ROCKET, x: 0, y: 0, z: 0, dist: 0, tags: [], t: T.time, at: T.time }]);
  T.run(20); assert.equal(b.f.deaths, 1); assert.equal(a.of('kill').length, 1); agree(T);
  // Karte zu Ende
  for (const [x, z, alive] of [[129, 0, true], [131, 0, false], [0, -129, true], [0, -131, false]]) { T = new Table(); [a, b] = T.duel(); b.place(x, 0, z); T.run(40); assert.equal(b.f.alive, alive, `${x} ${z}`); }
});

check('Ertrinken nach dem Rundenende kostet nichts, man steht wieder an Land', () => {
  const T = new Table({ time: 20, end: 9 }), [a, b] = T.duel(); T.run(18000); a.hit(b); T.run(1000);
  assert.equal(T.G.match.phase, 'end'); const { life } = b.W; b.place(0, -3, 0); T.run(40);
  assert.equal(b.f.alive, true); assert.equal(b.W.life, life + 1); assert.equal(b.f.deaths, 0); assert.equal(a.f.score, 0); assert.ok(b.f.s.y >= 0); agree(T);
});

/* ---------------------------------------------------------------- Runden */
check('Runde: Ende, Pause, Neustart. Punkte weg, alle leben, und jeder erfährt es in der richtigen Reihenfolge', () => {
  const T = new Table({ fill: 4, time: 20, end: 4 }).peace(), [a, b] = T.duel(); a.kill(b); T.run(20000);
  assert.deepEqual(a.of('match').map((m) => m.phase), ['end']); assert.equal(T.match.info().phase, 'end');
  const { score } = a.f; assert.ok(score > 0); b.f.alive || b.say(['again', {}]); T.run(50); assert.equal(b.f.alive, false, 'nach Schluss steht niemand mehr auf');
  a.forget(); b.forget(); T.run(3000);
  for (const h of [a, b]) {
    const list = h.got.filter(([type]) => type === 'match' || type === 'spawn');
    assert.deepEqual([list[0][0], list[0][1].phase, list[0][1].left], ['match', 'play', 20]);
    assert.deepEqual(list.slice(1).map(([, d]) => d.id).sort(), [...T.match.who.keys()].sort(), 'jeder startet genau einmal');
  }
  assert.ok(T.G.fighters.every((f) => f.alive && f.hp === 100)); assert.ok([a, b].every((h) => h.f.score === 0 && h.f.deaths === 0));
  assert.ok(T.G.match.left > 17 && T.G.match.left < 20); agree(T);
  T.run(24000); assert.equal(a.of('match').length, 3, 'und so weiter');
  // Wer lange tot war, steht jetzt auch wieder und wird nicht gleich weggenommen, nur weil sein erster Zustand noch fehlt
  const [c, d] = new Table({ time: 20, end: 4 }).duel(); d.T.run(500); assert.equal(c.kill(d), 'ok'); d.auto = false; while (d.T.match.round < 2) d.T.run(100);
  d.T.run(1500); assert.equal(d.f.alive, true); assert.equal(c.of('hide').length, 0);
});

check('Runde: Die Restzeit läuft mit der Matchzeit, sync hält alle auf dem Laufenden', () => {
  const T = new Table({ time: 60 }), a = T.join('Anna'); a.forget(); T.run(10050);
  const list = a.of('sync'); assert.ok(list.length === 10 || list.length === 11);
  for (const s of list) assert.ok(Math.abs(s.at / 1000 + s.left - 60) < 0.05, `${s.at} ${s.left}`);
  const [[...s]] = list.at(-1).list, ping = s.pop(); assert.deepEqual(s, [a.id, 0, 0, 0, 0, 0, 0]); assert.ok(ping > 0 && ping < 40, `Ping ${ping}`);
});

/* ------------------------------------------------------- Neuer Name */
check('Umbenennen: Alle erfahren es, der Name ist sauber und einmalig, und die Punkte bleiben', () => {
  const T = new Table(), [a, b] = T.duel(); a.kill(b); T.run(50);
  const { score } = a.f; a.forget(); b.forget();
  a.say(['rename', { name: '  Anni \u202e ' }]); T.run(20);
  for (const h of [a, b]) assert.deepEqual(h.of('rename'), [{ id: a.id, name: 'Anni' }]);
  assert.deepEqual([a.f.name, a.f.score, a.id], ['Anni', score, 'p1']); assert.ok(score > 0);
  const c = T.join('Cleo'); assert.equal(c.of('roster')[0].fighters.find((x) => x.id === a.id).name, 'Anni', 'auch wer später kommt');
  T.run(1000); b.say(['rename', { name: 'anni' }]); T.run(20); assert.equal(b.f.name, 'anni 2');
  T.run(1000); b.forget(); b.say(['rename', { name: 'Anni 2' }]); T.run(20); assert.equal(b.f.name, 'Anni 2', 'der eigene alte Name ist nicht vergeben');
  // Dasselbe noch einmal ist keine Nachricht wert, und Unsinn lässt den Namen, wie er ist
  T.run(1000); b.forget(); for (const name of ['Anni 2', '', null, {}, '\u200b']) { b.say(['rename', { name }]); T.run(1100); }
  assert.deepEqual([b.of('rename'), b.f.name], [[], 'Anni 2']); agree(T);
});

check('Umbenennen: Wer schnell hintereinander umbenennt, hat am Ende den letzten Namen, und die anderen bekommen höchstens einen pro Sekunde', () => {
  const T = new Table(), [a, b] = T.duel(); b.forget();
  for (let i = 1; i <= 30; i++) { a.say(['rename', { name: 'A' + i }]); T.run(50); }
  T.run(1100);
  const names = b.of('rename').map((d) => d.name);
  assert.equal(names[0], 'A1', 'der erste gilt sofort'); assert.equal(names.at(-1), 'A30'); assert.ok(names.length <= 4, names.join());
  const c = T.open(); c.say(['rename', { name: 'Niemand' }]); T.run(1100); assert.equal(T.match.humans, 2, 'wer noch gar nicht drin ist, stört nicht');
});

/* ------------------------------------------------------- Abstimmen */
const harbor = { ...port, mapId: 'kranplatz' }, SETS = { platte: { ...plate, mapId: 'platte' }, kranplatz: harbor }, POLLS = { maps: ['platte', 'kranplatz'], modes: ['ffa', 'leiter', 'paket'] };
// Kurze Runden in einem Raum, der abstimmen lässt. Die Karte ist nach wait ms da, mit wait = null nie
function poll(names, { wait = 0, ...options } = {}, seed = 1) {
  const T = new Table({ time: 20, end: 4, polls: POLLS, ...options }, { seed });
  T.asked = [];
  T.match.onmove = (next) => { T.asked.push(next); if (wait !== null) T.load = { at: T.t + wait, next }; };
  const { run } = T;
  T.run = (ms) => run.call(T, ms, () => { if (T.load && T.t >= T.load.at) { const { next } = T.load; T.load = null; T.match.move(next, SETS[next.map]); } });
  const all = names.map((n) => T.join(n)); T.over = () => { while (T.G.match.phase === 'play') T.run(100); };
  return [T, ...all];
}
const last = (h) => h.of('votes').at(-1);

check('Abstimmen: Gleich nach der Runde bekommt jeder den ganzen Stand, und jede Stimme sehen alle', () => {
  const [T, a, b] = poll(['Anna', 'Bert']);
  a.say(['vote', { map: 'kranplatz' }]); T.run(50); assert.deepEqual(a.of('votes'), [], 'mitten in der Runde gibt es nichts abzustimmen');
  T.over();
  for (const h of [a, b]) {
    const types = h.types.filter((t) => t === 'match' || t === 'votes'); assert.deepEqual(types, ['match', 'votes'], 'erst der Abpfiff');
    const { left, ...rest } = last(h); assert.deepEqual(rest, { ...POLLS, map: {}, rules: {}, voters: 2, next: null }); assert.ok(left > 19.8 && left <= 20, `${left}`);
  }
  T.run(5000); a.say(['vote', { map: 'kranplatz' }]); b.say(['vote', { rules: 'leiter', map: 'kranplatz' }]); T.run(50);
  for (const h of [a, b]) { const { left, map, rules } = last(h); assert.deepEqual([map, rules], [{ kranplatz: [a.id, b.id] }, { leiter: [b.id] }]); assert.ok(Math.abs(left - 15) < 0.3, `${left}`); }
  // Umentscheiden, zurücknehmen und Unsinn
  a.say(['vote', { map: 'platte' }]); b.say(['vote', { rules: '' }]); T.run(50); assert.deepEqual([last(a).map, last(a).rules], [{ kranplatz: [b.id], platte: [a.id] }, {}]);
  for (const d of [{ map: 'mond' }, { map: 7 }, { map: null }, {}, { rules: 'scheiben' }, { rules: ['ffa'] }]) b.say(['vote', d]);
  T.run(50); assert.deepEqual([last(a).map, last(a).rules], [{ kranplatz: [b.id], platte: [a.id] }, {}], 'was es nicht gibt, ändert nichts'); agree(T);
});

check('Abstimmen: Haben alle beides gewählt, geht es nach drei Sekunden weiter. Wer weg ist oder den Tab nicht sieht, hält niemanden auf', () => {
  const [T, a, b, c] = poll(['Anna', 'Bert', 'Cleo']); T.over();
  a.say(['vote', { map: 'platte', rules: 'ffa' }]); T.run(50); b.say(['vote', { map: 'platte' }]); T.run(50); assert.ok(last(a).left > 19);
  c.say(['away', { on: true }]); T.run(50); assert.ok(last(a).left > 19, 'bei Bert fehlt noch die Spielart');
  b.say(['vote', { rules: 'ffa' }]); T.run(50); assert.ok(last(a).left > 2.8 && last(a).left <= 3, `${last(a).left}`);
  T.run(3100); assert.deepEqual(last(a).next, { map: 'platte', rules: 'ffa' });
  T.over(); // schon wieder Runde zwei
  T.run(1); const [U, d, e] = poll(['Dora', 'Emil']); U.over();
  d.say(['vote', { map: 'platte', rules: 'ffa' }]); U.run(50); e.leave(); U.run(50);
  assert.deepEqual([last(d).voters, last(d).map], [1, { platte: [d.id] }]); assert.ok(last(d).left <= 3, 'der Letzte, auf den alle warteten, ist gegangen');
});

check('Abstimmen: Wer in der Pause dazukommt, bekommt den Stand und darf mit abstimmen', () => {
  const [T, a] = poll(['Anna']); T.over(); a.say(['vote', { map: 'kranplatz' }]); T.run(3000);
  const b = T.join('Bert'); assert.deepEqual([last(b).voters, last(b).map, last(b).next], [2, { kranplatz: [a.id] }, null]); assert.ok(last(b).left < 17.2);
  assert.ok(b.types.indexOf('votes') > b.types.indexOf('roster')); assert.equal(last(a).voters, 2);
  b.say(['vote', { map: 'platte' }]); T.run(50); assert.deepEqual(last(a).map, { kranplatz: [a.id], platte: [b.id] });
  // Auch wenn schon entschieden ist und alle nur noch auf die Karte warten
  const [U, d] = poll(['Dora'], { wait: 8000 }); U.over(); d.say(['vote', { map: 'kranplatz', rules: 'leiter' }]); U.run(3500); assert.deepEqual(last(d).next, { map: 'kranplatz', rules: 'leiter' });
  const e = U.join('Emil'); assert.deepEqual([e.w.map, last(e).next, last(e).map], ['platte', last(d).next, { kranplatz: [d.id] }]); U.run(8000);
  assert.deepEqual([d.w.map, e.w.map, U.match.humans], ['kranplatz', 'kranplatz', 2]); U.run(200); agree(U);
});

check('Abstimmen: Stimmt niemand ab oder gewinnt, was gerade läuft, geht es ohne Umweg weiter', () => {
  const [T, a, b] = poll(['Anna', 'Bert'], { fill: 4 }); T.over(); a.forget(); T.run(19900); assert.equal(last(a)?.next ?? null, null);
  T.run(200); assert.deepEqual(last(a).next, { map: 'platte', rules: 'ffa' }); assert.ok(last(a).left > 1.8 && last(a).left <= 2); assert.equal(T.G.match.phase, 'end', 'das Ergebnis steht noch kurz da');
  b.say(['vote', { map: 'kranplatz' }]); T.run(2000); assert.deepEqual(last(a).map, {}, 'zu spät');
  assert.deepEqual([T.G.match.phase, T.asked, a.of('welcome').length, T.match.round], ['play', [], 0, 2]); T.run(500); agree(T);
  T.over(); assert.deepEqual(last(a).map, {}, 'neue Runde, neue Abstimmung');
});

check('Abstimmen: Die meisten Stimmen gewinnen, bei Gleichstand das Los, und gelost wird nur zwischen den Besten', () => {
  const won = { platte: 0, kranplatz: 0 }, rules = new Set();
  for (let seed = 1; seed <= 24; seed++) {
    const [T, a, b, c] = poll(['Anna', 'Bert', 'Cleo'], { wait: null }, seed); T.over();
    a.say(['vote', { map: 'platte', rules: 'paket' }]); b.say(['vote', { map: 'kranplatz', rules: 'leiter' }]); c.say(['vote', { rules: 'paket' }]); T.run(20100);
    const { next } = last(a); won[next.map]++; rules.add(next.rules);
  }
  assert.deepEqual([...rules], ['paket']); assert.ok(won.platte > 4 && won.kranplatz > 4, JSON.stringify(won));
});

check('Abstimmen: Neue Karte und neue Spielart mit denselben Leuten, alle fangen bei null an', () => {
  const [T, a, b] = poll(['Anna', 'Bert'], { fill: 4, wait: 700 }); T.peace(); a.place(0, 0, 10); b.place(0, 0, 0); T.run(1500); a.kill(b); assert.ok(a.f.score > 0);
  T.over(); for (const h of [a, b]) h.say(['vote', { map: 'kranplatz', rules: 'leiter' }]); T.run(100);
  a.say(['rename', { name: 'Anni' }]); T.run(3100); assert.deepEqual(T.asked, [{ map: 'kranplatz', rules: 'leiter' }]); assert.equal(T.match.mapId, 'platte');
  T.run(600); assert.equal(T.match.mapId, 'platte', 'die Karte ist da, aber das Ergebnis steht noch keine zwei Sekunden');
  const was = [a, b].map((h) => [h.id, h.w.token]); for (const h of [a, b]) { h.forget(); h.alive = false; } T.run(1500);
  assert.deepEqual([T.match.mapId, T.G.mode.id, T.G.match.phase, T.match.humans, T.bots.length, T.match.info().map], ['kranplatz', 'leiter', 'play', 2, 2, 'kranplatz']);
  for (const [i, h] of [a, b].entries()) {
    assert.equal(h.types.at(-1), 'welcome', 'bis er die Karte geladen hat, kommt sonst nichts'); h.got = h.got.slice(-1);
    const { w } = h; assert.deepEqual([w.id, w.token, w.map, w.mode, w.name, w.phase, w.room], [...was[i], 'kranplatz', 'leiter', ['Anni', 'Bert'][i], 'play', 'TEST']);
    assert.ok(w.left > 18); h.say(['ready', {}]);
  }
  T.run(200); agree(T);
  for (const h of [a, b]) { assert.deepEqual(h.types.slice(0, 4), ['welcome', 'roster', 'admin', 'spawn']); assert.equal(h.f.alive, true); assert.deepEqual(T.match.tally(h.f).slice(1, 4), [0, 0, 0]); assert.ok(h.states.length > 60); }
  a.place(0, 3, 10); b.place(0, 3, 0); T.run(1500); a.forget(); b.say(['move', { what: 'jump', x: 0, y: 3, z: 0, speed: 5 }]); T.run(50); assert.equal(a.of('move').length, 1, 'und alles kommt an wie vorher');
  T.over(); assert.equal(last(a).voters, 2, 'auch die nächste Abstimmung'); agree(T);
});

check('Abstimmen: Braucht die Karte lange, dauert die Pause so lange. Kommt sie nie oder gibt es sie nicht, geht es auf der alten weiter', () => {
  const [T, a] = poll(['Anna'], { wait: 6000 }); T.over(); a.say(['vote', { map: 'kranplatz', rules: 'ffa' }]); T.run(8900); assert.deepEqual([T.G.match.phase, T.match.mapId, T.match.votes.left], ['end', 'platte', 0]);
  T.run(400); assert.equal(T.match.mapId, 'kranplatz');
  const [U, b] = poll(['Bert'], { wait: null }); U.over(); b.say(['vote', { map: 'kranplatz', rules: 'paket' }]); U.run(3100); U.match.move(U.asked[0], null); U.run(2100);
  assert.deepEqual([U.match.mapId, U.G.mode.id, U.G.match.phase, b.of('welcome').length], ['platte', 'ffa', 'play', 1]); agree(U);
  const [V, c] = poll(['Cleo'], { wait: null }); V.over(); c.say(['vote', { map: 'kranplatz', rules: 'paket' }]); V.run(3100 + 22100);
  assert.deepEqual([V.match.mapId, V.G.match.phase, V.match.round], ['platte', 'play', 2], 'so lange wartet niemand');
  V.match.move(V.asked[0], SETS.kranplatz); V.run(100); assert.deepEqual([V.match.mapId, V.G.mode.id], ['platte', 'ffa'], 'und jetzt ist es zu spät'); agree(V);
});

check('Abstimmen: Gehen alle, während die Karte lädt, ist der Raum danach trotzdem in Ordnung', () => {
  const [T, a] = poll(['Anna'], { fill: 3, wait: 1000 }); T.over(); a.say(['vote', { map: 'kranplatz', rules: 'ffa' }]); T.run(3100); a.leave(); T.run(3000);
  const b = T.join('Bert'); assert.deepEqual([b.w.map, b.w.phase, T.bots.length], ['kranplatz', 'play', 2]); T.run(500); agree(T);
});

/* ------------------------------------------------------- Admin */
const ruled = (h) => h.of('admin').at(-1);
// Schließt mit einer Unterschrift auf. Hier zählt nur, was das Match damit macht, die echten Unterschriften prüft test/chef.test.mjs
const fits = async (sig, room, ask) => sig === `${room} ${ask}`, unlock = async (T, h, sig = `TEST ${h.w.ask}`) => { T.match.check = fits; h.say(['key', { sig }]); await new Promise((r) => setTimeout(r)); T.run(60); };
check('Admin: Nur wer den Schlüssel hat, und nur im eigenen Raum', async () => {
  const [T, a, b] = poll(['Anna', 'Bert']); assert.equal(ruled(b).boss, null);
  a.say(['admin', { do: 'set', rules: { pace: 2 } }]); T.run(100); assert.equal(T.match.world.pace, 1, 'den Raum aufmachen reicht nicht');
  await unlock(T, b, `TEST ${a.w.ask}`); await unlock(T, b); assert.equal(ruled(b).boss, null, 'fremde Unterschrift, und einen zweiten Versuch gibt es nicht'); for (const sig of [null, 5, {}, 'x'.repeat(5000)]) b.say(['key', { sig }]);
  await unlock(T, a); assert.equal(ruled(b).boss, a.id);
  b.say(['admin', { do: 'set', rules: { pace: 2 } }], ['admin', { do: 'kick', id: a.id }], ['admin', { do: 'end' }], ['admin', { do: 'god', id: b.id, on: true }]); T.run(100);
  assert.deepEqual([T.match.world.pace, a.why, T.G.match.phase, b.f.god ?? false], [1, null, 'play', false]);
  const U = new Table(), c = U.join('Cleo'); assert.equal(c.w.ask, undefined); await unlock(U, c); c.say(['admin', { do: 'set', rules: { pace: 2 } }]); U.run(100); assert.deepEqual([U.match.world.pace, c.of('admin')], [1, []], 'offene Runde');
  for (const d of [null, 5, {}, { do: '__proto__' }, { do: 'constructor' }, { do: 'set', rules: 5 }, { do: 'set', rules: { pace: 99, x: 1 } }, { do: 'bots', n: 1e9 }, { do: 'bots', n: NaN, level: 'auto' }, { do: 'time', add: 1e9 }, { do: 'go', map: 'mond' }, { do: 'here', id: 'x' }, { do: 'god' }, { do: 'say', text: {} }]) a.say(['admin', d]);
  T.run(200); assert.equal(a.why, null); assert.equal(T.G.match.phase, 'play'); agree(T);
});
check('Admin: Regeln gelten sofort, auch in der nächsten Runde und auf der nächsten Karte, und alle erfahren es', async () => {
  const [T, a, b] = poll(['Anna', 'Bert']); await unlock(T, a); T.run(1500); b.forget();
  a.say(['admin', { do: 'set', rules: { hp: 200, pull: 0.3 } }]); T.run(100);
  assert.deepEqual([b.f.hp, T.match.world.pull, ruled(b).rules.hp, ruled(b).rules.pace], [200, 0.3, 200, 1]); assert.match(b.of('call')[0].big, /Anna: .*Mond/);
  a.say(['admin', { do: 'set', rules: { damage: 9 } }]); T.over(); T.run(25000); assert.deepEqual([T.match.round, b.f.hp, T.match.world.pull], [2, 200, 0.3]);
  a.say(['admin', { do: 'go', map: 'kranplatz', rules: 'leiter' }]); T.run(2500); assert.deepEqual([b.w.map, b.w.mode, b.w.rules.hp], ['kranplatz', 'leiter', 200]);
  for (const h of [a, b]) h.say(['ready', {}]); T.run(200); assert.deepEqual([T.match.world.pull, T.G.rules.hp, ruled(b).rules.damage, ruled(b).boss], [0.3, 200, 9, a.id]); agree(T);
  a.say(['admin', { do: 'set', rules: null }]); T.run(100); assert.deepEqual([T.match.world.pull, b.f.hp], [1, 100]);
});
check('Admin: Karte mitten in der Runde. Lädt sie nicht, läuft die Runde weiter', async () => {
  const [T, a, b] = poll(['Anna', 'Bert'], { wait: null, time: 60 }); await unlock(T, a); a.say(['admin', { do: 'go', map: 'kranplatz' }]); T.run(100); T.match.move(T.asked[0], null); T.run(3000);
  assert.deepEqual([T.match.mapId, T.G.match.phase, T.match.round, b.of('welcome').length], ['platte', 'play', 1, 1]); agree(T);
  a.say(['admin', { do: 'again' }]); T.run(100); assert.equal(T.match.round, 2);
});
check('Admin: Was in einem Raum verstellt ist, gilt nicht im Nachbarraum auf derselben Karte', async () => {
  const [T, a] = poll(['Anna', 'Bert']), [U] = poll(['Cleo', 'Dora']), now = ({ match: { world } }) => [world.pace, world.pull, world.leap]; await unlock(T, a);
  a.say(['admin', { do: 'set', rules: { pace: 2, pull: 0.3, leap: 4 } }]); T.run(100); assert.deepEqual([now(T), now(U)], [[2, 0.3, 2], [1, 1, 1]]);
  poll(['Emil', 'Fritz']); assert.deepEqual(now(T), [2, 0.3, 2], 'auch ein neuer Raum stellt nichts zurück');
  assert.equal(T.match.world.node, U.match.world.node, 'gebaut ist die Karte trotzdem nur einmal');
});
check('Admin: Rauswerfen gilt, bis der Raum zu ist. Geht der Admin, wird alles wieder normal', async () => {
  const [T, a, b, c] = poll(['Anna', 'Bert', 'Cleo']), { token } = c.w; await unlock(T, b); b.say(['admin', { do: 'kick', id: b.id }], ['admin', { do: 'kick', id: c.id }], ['admin', { do: 'set', rules: { pace: 2 } }], ['admin', { do: 'god', id: a.id, on: true }]); T.run(100);
  assert.deepEqual([b.why, c.why, T.match.humans, T.match.world.pace, a.f.god], [null, 'kicked', 2, 2, true]); const d = T.open(); d.hello('Cleo', { token }); T.run(50); assert.equal(d.why, 'kicked');
  b.say(['bye', {}]); T.run(100); assert.deepEqual([ruled(a).boss, T.match.world.pace, a.f.god], [null, 1, false], 'niemand rückt nach');
  const [U, e, f] = poll(['Dora', 'Emil'], { time: 300 }), t = e.w.token; await unlock(U, e); e.say(['admin', { do: 'set', rules: { pull: 0.3 } }]); U.run(100); e.leave(); U.run(2000); assert.deepEqual([ruled(f).boss, U.match.world.pull], [null, 0.3], 'nur die Leitung weg');
  const x = U.join('Dora', { token: t }); x.say(['admin', { do: 'set', rules: null }]); U.run(100); assert.equal(U.match.world.pull, 0.3, 'der Schein allein reicht nicht'); await unlock(U, x); assert.equal(ruled(x).boss, x.id); x.leave(); U.run(92000); assert.deepEqual([ruled(f).boss, U.match.world.pull], [null, 1]); agree(U);
});
check('Admin: Bots, Uhr, Herholen, Unverwundbar, Ansage, Beenden', async () => {
  const [T, a, b] = poll(['Anna', 'Bert'], { time: 120 }); await unlock(T, a); T.peace(); a.place(0, 0, 0); b.place(0, 0, 20); T.run(1500);
  a.say(['admin', { do: 'bots', n: 5 }]); T.run(100); assert.equal(T.bots.length, 5); a.say(['admin', { do: 'bots', n: 0 }]); T.run(100); assert.equal(T.bots.length, 0);
  const was = T.G.match.left; a.say(['admin', { do: 'time', add: 60 }]); T.run(50); assert.ok(Math.abs(T.G.match.left - was - 60) < 0.2);
  b.forget(); a.say(['admin', { do: 'here', id: b.id }], ['admin', { do: 'god', id: b.id, on: true }], ['admin', { do: 'say', text: '  Hallo\n alle  ' }]); T.run(100);
  assert.equal(b.of('spawn').length, 1); assert.ok(Math.hypot(b.f.s.x - a.f.s.x, b.f.s.z - a.f.s.z) < 5); assert.deepEqual(ruled(b).god, [b.id]); assert.ok(b.of('call').some((d) => d.big === 'Hallo alle' && d.to === b.id));
  T.run(1500); T.G.damage({ from: a.id, to: b.id, dmg: 50, slot: 0, x: 0, y: 0, z: 0 }); assert.equal(b.f.hp, 100);
  a.say(['admin', { do: 'end' }]); T.run(50); assert.equal(T.G.match.phase, 'end'); agree(T);
});

/* ------------------------------------------------------- Gehen und kommen */
check('Wiederkommen: In derselben Runde bleiben Punkte und Platz, in der nächsten nicht', () => {
  const T = new Table({ time: 60, end: 2 }), [a, b] = T.duel(), { token } = a.w; a.kill(b); const was = T.match.tally(a.f); was[4] = 0;
  a.leave(); T.run(500); assert.equal(T.match.who.size, 1); assert.equal(b.of('leave')[0].id, a.id); b.forget();
  const c = T.join('Anna', { token }); assert.equal(c.id, a.id); assert.equal(c.w.token, token);
  assert.deepEqual(b.of('join')[0].s, was, 'auch die anderen sehen die alten Punkte'); assert.deepEqual(T.match.tally(c.f), was); agree(T);
  c.leave(); T.run(62000); assert.equal(T.match.round, 2);
  const d = T.join('Anna', { token }); assert.equal(d.f.score, 0); assert.equal(d.f.kills, 0); d.f.score = 70; d.leave();
  T.t += 91000; assert.equal(T.join('Anna', { token }).f.score, 0, 'nach anderthalb Minuten ist alles vergessen');
});

check('Wiederkommen: Als einziger Mensch geht dieselbe Runde weiter, für jemand Neuen fängt eine frische an', () => {
  const T = new Table({ fill: 3, time: 100 }), a = T.join('Anna'), { token } = a.w; T.run(9000); a.f.score = 325; T.bots[0].score = 50;
  a.leave(); T.t += 20000; // leer wird nicht getickt
  const b = T.join('Anna', { token }); assert.equal(b.f.score, 325); assert.equal(T.match.round, 1); assert.equal(b.of('match').length, 0);
  assert.ok(Math.abs(T.G.match.left - 91) < 1, `${T.G.match.left}`);
  assert.ok(Math.abs(b.w.at / 1000 + b.w.left - T.time / 1000 - T.G.match.left) < 0.2, 'die Restzeit stimmt von Anfang an');
  b.leave(); T.t += 5000; const c = T.join('Cleo');
  assert.equal(T.match.round, 2); assert.ok(T.G.match.left > 99.8 && c.w.left > 99.8); assert.ok(T.bots.every((f) => f.alive)); assert.ok(T.G.fighters.every((f) => !f.score)); agree(T);
});

check('Wiederkommen: Dieselbe Person zweimal, dann gilt die neue Leitung', () => {
  const T = new Table({ fill: 4 }), a = T.join('Anna'), b = T.join('Bert'), { token } = a.w; T.run(1500); a.f.score = 80; b.forget();
  const c = T.join('Anna', { token });
  assert.equal(a.why, 'replaced'); assert.deepEqual(a.got.at(-1), ['no', { why: 'replaced' }]); assert.equal(a.P, undefined);
  assert.equal(c.id, a.id); assert.equal(c.f.score, 80); assert.equal(c.f.name, 'Anna');
  assert.deepEqual(b.got.filter(([t]) => ['join', 'leave', 'spawn'].includes(t)).map(([t, d]) => `${t} ${d.id}`), ['leave p1', 'join p1', 'spawn p1'], 'kein Bot springt kurz ein');
  a.auto = false; a.say(['hit', {}], ['bye', {}]); a.leave(); T.run(100); assert.equal(c.f.alive, true, 'die alte Leitung kann nichts mehr anrichten'); agree(T);
});

check('Wiederkommen: Sind viele weg, werden die zuerst vergessen, die am längsten weg sind', () => {
  const T = new Table(), z = T.join('Zoe'), a = T.join('Anna'), { token } = a.w;
  const rush = () => { for (let i = 0; i < 40; i++) { const h = T.open(); h.hello('Kurz'); h.leave(); T.all.pop(); } };
  a.leave(); rush(); const b = T.join('Anna', { token }); b.f.score = 90; b.leave(); rush();
  assert.equal(T.match.gone.size, 64); assert.equal(T.join('Anna', { token }).f.score, 90); assert.equal(z.why, null);
});

check('Wiederkommen: Erfundene Token öffnen nichts', () => {
  const T = new Table(), a = T.join('Anna'); a.f.score = 80;
  for (const token of ['', 'kurz', 'x'.repeat(24), 'x'.repeat(500), 5, null, {}, ['a'], '__proto__', 'constructor']) {
    const h = T.join('Fremd', { token }); assert.equal(h.f.score, 0); assert.notEqual(h.id, a.id); assert.ok(h.w.token.length >= 12 && h.w.token.length <= 40); h.leave();
  }
  assert.equal(new Set(a.of('join').map((c) => c.idx)).size, 10, 'eine freie Nummer bekommt nicht gleich der Nächste');
  assert.equal(a.why, null); T.run(1000); agree(T);
});

check('Gehen: bye räumt sofort auf, auch wenn im selben Frame noch mehr steht', () => {
  const T = new Table({ fill: 2 }), a = T.join('Anna'), b = T.join('Bert'); a.forget();
  b.auto = false; b.say(['bye', {}], ['ready', {}], ['again', {}], ['shot', { slot: 0, ox: 0, oy: 0, oz: 0, rays: [] }]);
  assert.equal(b.why, 'closed'); T.run(20); b.leave(); b.send(b.body());
  assert.deepEqual(a.types.filter((t) => t !== 'sync'), ['leave', 'join', 'spawn']); assert.equal(T.match.peers.size, 1); assert.equal(T.bots.length, 1); agree(T);
});

/* ------------------------------------------------------------ Schlechte Leitung */
check('Leitung: Wirft send oder close, fliegt nur dieser eine', () => {
  const T = new Table(), a = T.join('Anna'), b = T.join('Bert'), c = T.join('Cleo'), boom = () => { throw new Error('Absicht'); };
  b.f.score = 40; b.conn.send = boom; b.conn.close = boom; T.run(40);
  assert.equal(b.P, undefined); assert.equal(a.of('leave')[0].id, b.id); assert.equal(T.match.humans, 2);
  assert.equal(T.join('Bert', { token: b.w.token }).f.score, 40);
  c.conn.close = boom; c.say(['bye', {}]); T.run(20); assert.equal(T.match.humans, 2);
  // Adapter dürfen closed auch mitten in send oder close rufen
  const d = T.join('Dora'), shut = d.conn.close; d.conn.close = (why) => { T.match.closed(d.conn, T.t); shut(why); };
  a.conn.send = () => { T.match.closed(a.conn, T.t); T.match.closed(d.conn, T.t); }; T.run(40); assert.equal(T.match.humans, 1); agree(T);
});

check('Leitung: Müll und Flut fliegen raus, ein Schwall nach einem Hänger nicht', () => {
  const T = new Table(), junk = [[null, '?'], [null, '{}'], [null, '5'], [new Uint8Array(4), null], [null, '[["move",{"what":"x"}]]'], [null, `["${'x'.repeat(MAX_IN)}"]`], [null, 5]];
  for (const [state, events] of junk) {
    const h = T.join('Müll'); h.auto = false;
    for (let i = 0; i < 60; i++) h.raw(state, events); assert.equal(h.why, null, `${events}`);
    h.raw(state, events); assert.equal(h.why, 'garbage', `${events}`);
  }
  const s = T.join('Selten'); T.run(60000, () => { for (let i = 0; i < 3; i++) s.raw(null, '?'); }, 1000); assert.equal(s.why, null, 'ab und zu etwas Kaputtes ist egal'); s.leave();
  const h = T.join('Flut'); h.auto = false; let n = 0;
  while (!h.why && n < 1e4) { h.raw(null, null); n++; }
  assert.equal(h.why, 'flood'); assert.ok(n > 1000);
  // 60 Frames pro Sekunde mit Dauerfeuer sind normal, und nach 8 s Stau kommt alles davon auf einmal
  const a = T.join('Hänger'); a.auto = false; T.run(3000);
  for (let i = 0; i < 480; i++) a.send(a.body(), ...(i % 5 ? [] : [['shot', { slot: 0, ox: 0, oy: 1, oz: 0, rays: [] }], ['reload', { slot: 0, t: 1 }]]));
  assert.equal(a.why, null);
});

check('Tab im Hintergrund: nach drei Sekunden vom Feld, und zurück', () => {
  const T = new Table({ time: 60, end: 1 }), [a, b] = T.duel(), quiet = () => { if (T.t % 1000 < STEP) b.send(null); };
  b.auto = false; b.say(['away', { on: true }]); T.run(2500, quiet); assert.equal(b.f.alive, true); T.run(2000, quiet);
  assert.equal(b.f.alive, false); assert.deepEqual(a.of('hide'), [{ id: b.id }]); assert.deepEqual(b.of('hide'), [{ id: b.id }]); assert.equal(b.f.deaths, 0); assert.equal(a.sees(b), null);
  assert.equal(a.kill(b), 'dead'); while (T.match.round < 2) T.run(100, quiet); assert.equal(b.f.alive, false, 'auch in der neuen Runde nicht'); assert.equal(a.f.alive, true); agree(T);
  b.say(['away', { on: false }], ['again', {}]); b.auto = true; T.run(100); assert.equal(b.f.alive, true); assert.ok(a.sees(b)); T.run(5000); assert.equal(b.f.alive, true); agree(T);
});

check('Wieder aufstehen: nur wer tot ist, nicht sofort und nur in der Runde', () => {
  const T = new Table({ time: 30, end: 5 }), [a, b] = T.duel(), again = () => { b.say(['again', {}]); return b.f.alive; }, { life } = b.W;
  again(); assert.equal(b.W.life, life, 'lebt ja noch'); a.kill(b); T.run(200); assert.equal(again(), false); T.run(300); assert.equal(again(), true); assert.equal(b.W.life, life + 1);
  T.run(1500); a.kill(b); T.run(4000); assert.equal(again(), true); b.auto = false; T.run(1500); assert.equal(b.f.alive, true, 'der erste Zustand darf auf sich warten lassen'); b.auto = true;
  T.run(100); a.kill(b); T.run(22000); assert.equal(T.G.match.phase, 'end'); assert.equal(again(), false); T.run(5000); assert.equal(b.f.alive, true); agree(T);
});

check('Untätig: Nach fünf Minuten ist der Platz frei, auch wenn man dabei immer wieder beschossen wird', () => {
  const T = new Table({ time: 3600 }), [a, b, c] = T.duel(['Cleo']); let n = 0;
  c.auto = false; // ganz ohne Nachricht
  T.run(330e3, () => {
    a.place(0, 0, 10 + (T.t / 1000 % 2)); n++;
    if (b.why) return;
    if (n % 40 === 0 && b.alive) a.hit(b, { dmg: 21 }, { x: 4, y: 2, z: 0 });
    if (b.of('push').length) { b.forget(); b.place(b.p.x + 1, 0, 0); } // der Stoß schiebt ihn weg
    if (!b.alive && n % 40 === 20) b.say(['again', {}]); // das macht js/main.js von allein
  }, 100);
  assert.equal(b.why, 'idle'); assert.equal(c.why, 'timeout'); assert.equal(a.why, null); assert.ok(a.f.kills > 5, `${a.f.kills}`); agree(T);
});

check('Leitung: Wer nichts abholt oder nur einen Teil schickt, staut nichts auf', () => {
  const T = new Table(), a = T.join('Anna'), b = T.join('Bert'), shot = ['shot', { slot: 0, ox: 0, oy: 1, oz: 0, rays: [] }];
  a.auto = false; for (let i = 0; i < 20; i++) { T.t += 500; a.send(a.body(), ...Array(80).fill(shot)); } // Takt steht, Frames kommen
  assert.ok(b.P.out.length <= 600); T.run(20); assert.equal(b.why, null); assert.equal(a.why, null); agree(T);
  for (let i = 0; i < 1100; i++) { const h = T.open(); h.hello('Kurz'); h.say(['ready', {}]); assert.ok(h.P.W.idx !== a.W.idx && h.P.W.idx !== b.W.idx); h.leave(); T.all.pop(); } // so viel nachzuholen lohnt nicht mehr
  assert.ok(b.P.out.length <= 3000); T.run(20); assert.equal(b.why, 'lost'); assert.equal(a.why, 'lost');
});

check('Leitung: Was zu alt ist, will niemand mehr sehen, und Tote spuken nicht ewig', () => {
  const T = new Table(), [a, b] = T.duel(), shot = ['shot', { slot: 0, ox: 0, oy: 1, oz: 0, rays: [] }], boom = ['boom', { slot: 3, x: 0, y: 0, z: 0, r: 5 }];
  b.forget(); a.send(a.body(), ['reload', { slot: 0, t: 1, at: T.time - 1200 }], ['reload', { slot: 1, t: 1, at: T.time - 100 }]); T.run(20); assert.deepEqual(b.of('reload').map((r) => r.slot), [1]);
  const t = T.time; b.kill(a); T.run(800); b.forget(); a.say(['shot', { ...shot[1], at: t - 50 }], ['shot', { ...shot[1], at: T.time }], boom); T.run(20);
  assert.equal(b.of('shot').length, 1, 'davor geschossen, kam nur später an'); assert.equal(b.of('boom').length, 1, 'die Rakete war noch unterwegs');
  T.run(6000); b.forget(); a.say(shot, boom); T.run(20); assert.deepEqual(b.types.filter((t) => t !== 'sync'), []);
});

check('Aufkleber: Alle anderen sehen ihn, höchstens alle halbe Sekunde einen, und Tote kleben nicht', () => {
  const T = new Table(), [a, b] = T.duel(), spot = { x: 1, y: 2, z: 3, nx: 0, ny: 0, nz: -1, a: 0.1 }, stick = (at = T.time, motif = 'digga') => a.say(['sticker', { motif, ...spot, at }]), seen = () => { T.run(20); const n = b.of('sticker').length; b.forget(); return n; };
  const at = T.time; stick(); T.run(20); assert.deepEqual(b.of('sticker'), [{ id: a.id, motif: 'digga', ...spot, at: Math.round(at * 1000) / 1000 }]); assert.equal(a.of('sticker').length, 0); b.forget();
  T.run(1000); T.run(10e3, () => { if (T.t % 500 < STEP) stick(T.time - 20 * (T.t % 3)); }); assert.equal(seen(), 20, 'im erlaubten Takt kommt jeder an, auch wenn die Uhr etwas zittert');
  T.run(1000); T.run(10e3, () => { stick(); stick(T.time + 1e4); }); const n = seen(); assert.ok(n >= 20 && n <= 23, `${n}`);
  assert.deepEqual([a.P.bad, a.why], [0, null], 'wer schneller schickt, fliegt deshalb nicht');
  T.run(1000); for (const motif of ['Digga', 'zu lang für alles', '', 5]) stick(T.time, motif); assert.deepEqual([seen(), a.P.bad], [0, 4]);
  const t = T.time; b.kill(a); T.run(600); stick(t - 50); assert.equal(seen(), 1, 'davor geklebt, kam nur später an'); T.run(600); stick(); assert.equal(seen(), 0);
});

check('Pause: Zehn Sekunden ohne Takt, danach geht es weiter, als wäre nichts gewesen', () => {
  for (const first of ['Takt', 'Frames']) {
    const T = new Table({ fill: 4, time: 100 }).peace(), [a, b] = T.duel(), left = T.G.match.left, queue = [];
    for (let i = 0; i < 330; i++) { T.t += 10000 / 330; for (const h of [a, b]) queue.push([h, packMe({ seq: ++h.seq, ack: 0, ackAge: 8191 }, h.body())]); }
    if (first === 'Takt') T.match.tick(T.t);
    for (const [h, state] of queue) h.raw(state, null);
    T.run(1500);
    assert.deepEqual([a.why, b.why, a.of('hide').length], [null, null, 0], first); assert.ok(left - T.G.match.left < 2, 'die Pause zählt nicht');
    assert.equal(a.f.alive && b.f.alive, true); assert.equal(a.hit(b), 'ok', first); assert.ok(T.time - T.match.sim < 10); agree(T);
    T.t += 600e3; T.match.tick(T.t); T.run(1500); assert.deepEqual([a.why, b.why], [null, null], 'auch wenn der Rechner zehn Minuten geschlafen hat'); agree(T);
  }
});

check('Uhr: Kaputte und rückwärts laufende Zeiten ändern nichts', () => {
  const T = new Table({ fill: 3 }).peace(), [a, b] = T.duel(), { match } = T;
  for (const now of [NaN, undefined, null, 'x', -1e9, T.t - 5000, 0]) { match.tick(now); match.receive(a.conn, null, '[]', now); assert.ok(Math.abs(match.time - T.time) < 1, String(now)); }
  T.run(500); assert.equal(a.hit(b), 'ok'); assert.ok(Object.values(b.sees(a)).every(Number.isFinite)); agree(T);
});

test('Fehler in KI oder Regeln: Für die Menschen geht es weiter, die Bots werden ausgetauscht', () => {
  errors.length = 0;
  const T = new Table({ fill: 5 }).peace(), [a, b] = T.duel(), old = T.bots.map((f) => f.id), { bots } = T.match, update = bots.update;
  let broken = true; bots.update = (...x) => { if (broken) throw new Error('Absicht'); return update(...x); };
  T.run(300); assert.equal(a.hit(b), 'ok'); assert.equal(a.why, null); T.run(2000);
  assert.ok(errors.length >= 1 && errors.length <= 3, `${errors.length} Meldungen`);
  assert.ok(T.bots.length === 3 && T.bots.every((f) => !old.includes(f.id))); agree(T);
  broken = false; errors.length = 0; T.run(2500); assert.ok(T.bots.every((f) => f.alive)); assert.deepEqual(errors, []);
});

check('Fehler in der KI: Blickt ein Bot nach NaN, kommt bei den Spielern trotzdem eine Zahl an', () => {
  const T = new Table({ fill: 5 }), a = T.join(), bot = T.bots[1], { bots } = T.match, update = bots.update;
  bots.update = (...x) => { const inputs = update(...x); inputs.get(bot.id).yaw = NaN; return inputs; };
  bot.score = 5; T.run(100); assert.ok(Number.isNaN(bot.yaw)); // mit Punkten macht er Bert nicht Platz
  const b = T.join('Bert'), card = b.of('roster')[0].fighters.find((c) => c.id === bot.id);
  assert.equal(card.yaw, 0); assert.equal(a.sees({ W: T.match.who.get(bot.id) }).yaw, 0);
});

/* ---------------------------------------------------------------- Chaos */
// Viele Leute tun ständig irgendetwas, auch in unsinniger Reihenfolge
class Chaos {
  constructor(options, seed, set = plate) {
    this.r = random(seed); this.tokens = [];
    this.T = new Table({ time: 20, end: 2, ...options }, { seed: seed + 1, set });
  }
  pick(list) { return list[Math.floor(this.r() * list.length)]; }
  come() {
    const { T } = this;
    return this.pick([() => T.open(), () => T.join('Neu'), () => T.join('Alt', { token: this.pick(this.tokens) })])();
  }
  act(h, to) {
    const { r } = this, k = r();
    if (k < 0.01) h.leave();
    else if (k < 0.02) h.say(['bye', {}]);
    else if (k < 0.06) h.hello(this.pick(['Uwe', 'Ina', '']), { token: this.pick(['', ...this.tokens]) });
    else if (k < 0.14) h.say(['ready', {}]);
    else if (k < 0.34) h.say(['again', {}]);
    else if (k < 0.36) h.say(['away', { on: r() < 0.5 }]);
    else if (k < 0.37) h.auto = !h.auto;
    else if (k < 0.38) h.place(r() * 60 - 30, r() < 0.2 ? -5 : 0, r() * 60 - 30);
    else if (h.alive && to?.W) this.pick([() => h.kill(to), () => h.hit(to, {}, { x: 3, y: 3, z: 0 }), () => h.hit(h, { slot: ROCKET, dmg: 40 }), () => h.say(['reload', { slot: 0, t: 1 }])])();
  }
  step() {
    const { T } = this, h = this.pick(T.all);
    if (h?.w && !this.tokens.includes(h.w.token)) this.tokens.push(h.w.token);
    if (T.all.length < 8 && this.r() < 0.06) this.come(); else if (h) this.act(h, this.pick(T.all.filter((x) => x.id)));
    T.run(STEP);
    T.all = T.all.filter((x) => !x.why);
  }
}

check('Chaos: Zu jeder Zeit sehen alle dieselben Leute, Leben und Punkte wie das Match', () => {
  let kills = 0, rounds = 0;
  for (const [seed, fill] of [[1, 5], [2, 0], [3, 12]]) {
    const C = new Chaos({ fill }, seed), { match } = C.T;
    match.bus.on('kill', () => kills++);
    for (let i = 0; i < 60 * 50; i++) { C.step(); agree(C.T, `Lauf ${seed}, Takt ${i}:`); }
    rounds += match.round;
    for (const h of C.T.all) h.leave();
    assert.equal(match.humans, 0); assert.equal(match.peers.size, 0); assert.ok(match.gone.size <= 64);
  }
  assert.ok(kills > 100 && rounds > 6, `${kills} Abschüsse, ${rounds} Runden`);
});

check('Chaos mit Abstimmen: Karte und Spielart wechseln, und trotzdem stimmt zu jeder Zeit alles', () => {
  const seen = new Set(); let named = 0;
  for (const [seed, fill] of [[4, 5], [5, 0]]) {
    const C = new Chaos({ fill, polls: POLLS }, seed), { T, r } = C, { match } = T; let load = null;
    match.onmove = (next) => { load = { next, at: T.t + r() * 4000, set: r() < 0.9 ? SETS[next.map] : null }; };
    for (let i = 0; i < 60 * 300; i++) {
      if (load && T.t >= load.at) { match.move(load.next, load.set); load = null; }
      const h = C.pick(T.all);
      if (h && r() < 0.1) h.say(['vote', C.pick([{ map: C.pick(['platte', 'kranplatz', '', 'mond']) }, { rules: C.pick(['ffa', 'leiter', 'paket', '', 7]) }, { map: 'platte', rules: 'ffa' }])]);
      if (h && r() < 0.01) { h.say(['rename', { name: C.pick(['Uwe', 'Ina', 'Ute', '']) }]); named += h.of('rename').length; }
      const was = match.G; C.step();
      if (match.G !== was) { seen.add(`${match.mapId} ${match.G.mode.id}`); for (const o of T.all) { o.alive = false; o.states.length = 0; } }
      agree(T, `Lauf ${seed}, Takt ${i}:`);
      const names = match.names(); assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length, 'kein Name doppelt');
    }
  }
  assert.ok(seen.size >= 3 && named > 5, `${[...seen].join(', ')}; ${named} neue Namen`);
});

check('Zwei Matches im selben Programm stören sich nicht', () => {
  const log = (C) => JSON.stringify([C.T.all.map((h) => [h.id, h.got, h.states.at(-1)]), C.T.G.fighters.map((f) => [f.id, f.s, f.score])]);
  const alone = new Chaos({ fill: 6 }, 11);
  for (let i = 0; i < 900; i++) alone.step();
  const one = new Chaos({ fill: 6 }, 11), two = new Chaos({ fill: 10, level: 'schwitzer', time: 30 }, 12, port);
  for (let i = 0; i < 900; i++) { one.step(); if (i % 3) two.step(); }
  assert.ok(log(alone) === log(one)); assert.ok(log(one) !== log(two));
});

/* ---------------------------------------------------------------- Müll */
// Was andere zu sehen bekommen, muss sauber sein: bekannte Felder, richtige Typen, keine null, wo eine Zahl hingehört
const num = (x) => Number.isFinite(x) && Math.abs(x) < 1e7;
const id = (x) => /^(p|bot)\d+$/.test(x);
const bool = (x) => typeof x === 'boolean';
const text = (n) => (x) => typeof x === 'string' && x.length <= n;
const one = (...a) => (x) => a.includes(x);
const may = (f) => (x) => x === null || f(x);
const many = (f, n) => (x) => Array.isArray(x) && x.length <= n && x.every(f);
const shape = (S) => (d) => typeof d === 'object' && d !== null && Object.keys(d).every((k) => S[k]?.(d[k]));

const xyz = { x: num, y: num, z: num }, normal = { nx: num, ny: num, nz: num }, dir = { dx: num, dy: num, dz: num };
const slot = one(0, 1, 2, 3, 4), foot = may(text(12)), tags = many(text(12), 12), own = { id, at: num };
const score = (x) => Array.isArray(x) && (x.length === 7 || x.length === 8) && id(x[0]) && x.slice(1).every(num);
const clock = { at: num, phase: one('play', 'end'), left: num };
const card = { id, idx: num, name: (x) => typeof x === 'string' && [...x].length <= 16, skin: num, bot: bool, life: num, alive: bool, hp: num, ...xyz, yaw: num, slot, s: score };
const SHAPE = {
  roster: { ...clock, fighters: many(shape(card), 20) }, sync: { ...clock, list: many(score, 20) }, match: clock,
  join: card, leave: { id }, hide: { id }, spawn: { ...own, ...xyz, yaw: num, life: num }, splash: { id, ...xyz }, push: { from: id, to: id, ...xyz },
  hurt: { from: id, to: id, dmg: num, hp: num, ...xyz, ...dir, head: bool, slot, dist: num, tags, at: num },
  kill: { from: may(id), to: id, slot: one(-1, 0, 1, 2, 3, 4), head: bool, tags: many((t) => t in TAGS, 12), points: num, mult: num, streak: num, ...xyz, vx: num, vy: num, vz: num, ...dir, at: num, s: many(score, 2) },
  move: { ...own, ...xyz, what: text(12), v: (v) => num(v) || shape(xyz)(v), foot, speed: num },
  shot: { ...own, slot, ox: num, oy: num, oz: num, rays: many(shape({ ...xyz, ...normal, foot }), 12), n: num, ...dir, v: num, life: num },
  boom: { ...own, slot, n: num, ...xyz, r: num, ...normal, foot },
  swing: { ...own, slot, t: num }, reload: { ...own, slot, t: num, part: text(12) }, switch: { ...own, slot, t: num }, dry: { ...own, slot, t: num },
  sticker: { ...own, ...xyz, ...normal, motif: text(12), a: num },
};
// Bei der Heißen Kartoffel tut nichts weh: hit statt hurt, dazu ihr Zustand, ihre Ereignisse und die Ansagen
const { hurt: { hp, ...hit }, ...rest } = SHAPE, potatoes = { at: num, list: many(shape({ by: may(id), from: may(id), last: may(id), prey: may(id), total: num, left: num }), 2) };
const HOT = {
  ...rest, hit, potatoes, roster: { ...rest.roster, potatoes: shape(potatoes) }, sync: { ...rest.sync, potatoes: shape(potatoes) }, push: { ...rest.push, from: may(id) },
  potato: { what: one('get', 'pass', 'tick', 'boom'), from: may(id), to: id, ...xyz, left: num, s: many(score, 20) }, call: { to: may(id), big: text(60), mid: text(60), small: text(60), tone: text(12), sec: num },
};

// Baut kaputte und halb gültige Frames. 1e999 wird beim Lesen zu Infinity, so kommt auch das über JSON herein.
const EVIL = [
  'null', 'true', '0', '-0', '-1', '1.5', '3', '1e999', '-1e999', '1e308', '65536', '""', '"x"', '"me"', '"p1"', '"bot1"', `"${'ä😀'.repeat(400)}"`, '[]', '{}', '[1,2]',
  `${'['.repeat(900)}${']'.repeat(900)}`, '{"__proto__":{"x":1},"constructor":1}', '{"valueOf":1,"toString":1}', '{"x":1e999,"y":null,"z":[]}', `[${Array(300).fill('{"x":1}').join()}]`,
];
class Junk {
  constructor(T, seed) { this.T = T; this.r = random(seed); }
  pick(list) { return list[Math.floor(this.r() * list.length)]; }
  odd(p, bad, good) { return this.r() < p ? this.pick(bad) : good; }
  // Ein Ereignis, wie es ein echter Client schicken könnte
  good(type) {
    const { r, T } = this, { who } = T.match, p = { x: r() * 80 - 40, y: r() * 3, z: r() * 80 - 40 }, slot = Math.floor(r() * 5), at = T.time - r() * 200;
    const to = this.pick([...who.keys(), 'me', 'weg']), s = who.get(to)?.f.s ?? p, n = { nx: 0, ny: 1, nz: 0, foot: null };
    return {
      hello: { v: PROTO, name: 'Fies', skin: 3, token: this.pick(['', 'x'.repeat(20)]) }, away: { on: r() < 0.3 },
      hit: { to, dmg: this.pick([5, 21, 100]), head: r() < 0.5, slot, x: s.x, y: s.y + 1, z: s.z, dist: 9, tags: ['noscope', 'direct'], t: at, at }, push: { to, x: 3, y: 4, z: 5 },
      move: { what: this.pick(['jump', 'land', 'hook', 'surf', 'surfEnd', 'walljump', 'wallrun', 'unhook', 'skim', 'pad']), v: this.pick([0, p]), ...p, foot: 'metal', speed: 12, at },
      shot: { slot, ox: 0, oy: 1, oz: 0, rays: [{ ...p, ...n }], at, ...(slot === ROCKET && { n: 5, dx: 0, dy: 0, dz: 1, v: 46, life: 3 }) }, boom: { slot: 3, n: 5, ...p, r: 5, ...n, at },
      swing: { slot: 4, t: 0.5, at }, reload: { slot, t: 1, part: 'mag', at }, switch: { slot, t: 1, at }, dry: { slot, at }, sticker: { motif: this.pick(['digga', 'quatsch', 'Oben']), ...p, nx: 0, ny: 1, nz: 0, a: 0.1, at },
    }[type] ?? {};
  }
  event() {
    const type = this.pick(['hello', 'ready', 'again', 'away', 'push', 'move', 'shot', 'boom', 'swing', 'reload', 'switch', 'dry', 'sticker', 'hit', 'hit', 'quatsch', 'constructor', '__proto__', ...(this.r() < 0.05 ? ['bye'] : [])]);
    const fields = Object.entries(this.good(type)).filter(() => this.r() > 0.03).map(([k, v]) => `"${k}":${this.odd(0.1, EVIL, JSON.stringify(v))}`);
    if (this.r() < 0.05) fields.push(`"__proto__":${this.pick(EVIL)}`);
    return this.odd(0.02, EVIL, `[${this.odd(0.02, EVIL, JSON.stringify(type))},${this.odd(0.02, EVIL, `{${fields.join()}}`)}]`);
  }
  events() {
    if (this.r() < 0.03) return this.pick([...EVIL, '?', '[', ']', '\0', undefined, 5, {}]);
    const n = Math.floor(this.r() * 4);
    return n ? `[${Array.from({ length: n }, () => this.event()).join()}]` : null;
  }
  state(h) {
    const { r } = this, n = () => this.odd(0.02, [NaN, Infinity, 1e30, -1e30, 1999, 0], r() * 60 - 30);
    if (r() < 0.3) return null;
    if (r() < 0.05) return Uint8Array.from({ length: Math.floor(r() * 80) }, () => r() * 256);
    const p = {
      t: this.odd(0.03, [NaN, 1e300, -1e300, 0], this.T.time - r() * 100), life: h.W?.life ?? 0, x: n(), y: this.odd(0.01, [-9], r() * 3), z: n(), vx: n(), vy: n(), vz: n(), yaw: n(), pitch: n(),
      flags: r() * 65536, slot: this.odd(0.03, [5, 200], r() * 5), ads: r(), hx: n(), hy: n(), hz: n(), nx: r(), ny: r(), nz: r(),
    };
    const b = packMe({ seq: this.odd(0.02, [r() * 65536], ++h.seq), ack: r() * 65536, ackAge: r() * 9000 }, r() < 0.05 ? null : p);
    if (r() < 0.05) b[Math.floor(r() * b.length)] ^= 1 << (r() * 8);
    return r() < 0.03 ? b.subarray(0, r() * b.length) : b;
  }
}

for (const [rules, S, fill] of [['ffa', SHAPE, 3], ['kartoffel', HOT, 8]]) check(`Zufall, ${rules}: Zehntausende kaputte Frames werfen nie, stauen nichts auf und kommen bei niemandem an`, (t) => {
  const T = new Table({ rules, fill, time: 40, end: 2, max: 8 }, { seed: 3 }), { match } = T, junk = new Junk(T, 4), { r } = junk;
  const honest = [T.join('Ehrlich'), T.join('Zuschauer')], seen = {}, wrong = [];
  let fake = [], frames = 0, big = 0, most = 0;
  // Nur sammeln: Würfe send, flöge der Spieler raus
  for (const h of honest) {
    const { send } = h.conn;
    h.conn.send = (state, events) => {
      h.forget(); send(state, events); big = Math.max(big, events?.length ?? 0);
      for (const [type, d] of h.got) { seen[type] = (seen[type] ?? 0) + 1; if (!S[type] || !shape(S[type])(d)) wrong.push(`${type} ${JSON.stringify(d).slice(0, 600)}`); }
      for (const p of h.states.at(-1).list) if (!Object.values(p).every(num)) wrong.push(JSON.stringify(p));
    };
  }
  const missing = () => Object.keys(S).filter((type) => !seen[type] && !['roster', 'hide'].includes(type));
  while (frames < 40000 || (frames < 200000 && missing().length)) {
    fake = fake.filter((h) => !h.why);
    if (fake.length < 5) { const h = T.open(); h.auto = false; if (r() < 0.8) h.say(['hello', { v: PROTO, name: 'Fies' }], ['ready', {}]); fake.push(h); }
    T.all = [...honest, ...fake];
    for (let i = 0; i < 12; i++, frames++) {
      const h = junk.pick(fake);
      match.receive(h.conn, junk.state(h), junk.events(), junk.odd(0.01, [NaN, -5, null], T.t));
      if (h.P) { h.P.load = 0; if (r() < 0.9) h.P.bad = 0; } // sonst fliegt er raus, bevor es spannend wird
    }
    T.run(STEP);
    assert.deepEqual(wrong, []);
    for (const h of honest) if (!h.f.alive) h.say(['again', {}]);
    for (const P of match.peers.values()) most = Math.max(most, P.out.length);
    if (frames % 1200 === 0) for (const f of T.G.fighters) for (const [k, v] of Object.entries(f.s)) assert.ok(typeof v !== 'number' || Number.isFinite(v), `${f.id}.s.${k} = ${v}`);
  }
  assert.deepEqual(honest.map((h) => h.why), [null, null]); agree(T);
  assert.deepEqual(missing(), [], 'kam nie vor');
  assert.ok(most < 600 && big < 60000, `${most} ${big}`);
  assert.ok(match.gone.size <= 64 && match.peers.size <= 7 && Object.keys(match.verdicts).length <= 12);
  for (const W of match.who.values()) assert.ok(W.track.list.length <= 100);
  // Danach ist alles beim Alten
  for (const h of fake) h.leave();
  assert.equal(match.humans, 2); assert.equal(({}).x, undefined);
  const [a, b] = honest; match.o.fill = 0; match.balance(); match.restart(); T.run(20);
  a.place(0, 0, 3); b.place(0, 0, 0); T.run(1500); assert.equal(a.hit(b, { slot: MELEE }), 'ok'); agree(T);
  t.diagnostic(`${frames} Frames, größtes Paket ${big} Zeichen, Urteile ${JSON.stringify(match.verdicts)}`);
});

check('Rechenzeit mit 8 und 16 Kämpfern', (t) => {
  for (const fill of [8, 8, 16]) { // der erste Lauf wärmt nur auf
    const T = new Table({ fill, time: 3600 }, { set: port });
    T.join('Anna'); T.run(2000);
    const t0 = performance.now(); T.run(4000);
    const ms = (performance.now() - t0) / 4;
    t.diagnostic(`${fill} Kämpfer: ${ms.toFixed(1)} ms pro Sekunde Match`);
    assert.ok(ms < 400, `${ms} ms`);
  }
});
