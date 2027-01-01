// Prüft, was beim Gegenlesen auffiel: Abriss, Tab im Hintergrund und neue Runde dicht hintereinander, und was ein verbogener Client anstellen könnte.
// Start: node --test modules/net/test/blick.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '../client/client.js';
import { createNetGame } from '../client/game.js';
import { Match } from '../server/match.js';
import { FLAG, PROTO, packMe, readAll } from '../shared/proto.js';
import { createBus } from '../../../js/bus.js';
import { M } from '../../../js/move.js';
import { World } from '../../../js/world.js';
import { buildNav } from '../../bots/index.js';
import * as logic from '../../weapons/logic.js';
import { Sim, random, wire } from './lab/net.mjs';
import { box } from './lab/stunts.mjs';

// Leere Platte, bei z = 5 steht eine Wand
const map = { id: 't', solids: [box(-60, -2, -60, 60, 0, 60), box(-4, 0, 4.8, 4, 4, 5.2)], pads: [], spawns: [[-30, -30], [30, -30], [-30, 30], [30, 30]].map(([x, z]) => ({ x, y: 0, z, yaw: 0 })), killY: -9, min: [-60, -2, -60], max: [60, 9, 60] };
const world = new World(map.solids), nav = buildNav(map, world), STEP = 1000 / 60, TICK = M.tick * 1000;
const [AR, SHOTGUN, SNIPER, ROCKET, MELEE] = [0, 1, 2, 3, 4], NONE = new Map();
const newMatch = (options) => new Match({ map, world, nav, code: 'TEST', rng: random(1), options: { fill: 0, ...options } });

/* -------------------------------------------------- Client: das echte Spiel */
// Mit einem Client aus Papier. T = Matchzeit, sent = was rausging, urgent = wie oft es eilig war
function bench(t, { hidden = false } = {}) {
  const was = globalThis.document, bus = createBus(), B = { T: 5000, sent: [], log: [], urgent: 0, doc: { hidden, addEventListener() {}, removeEventListener() {} } };
  const card = (id, idx) => ({ id, idx, name: id, skin: 1, bot: false, life: 1, alive: true, hp: 100, x: 0, y: 0, z: 10, yaw: 0, slot: 0, s: [id, 0, 0, 0, 0, 0] });
  const paper = (more) => ({
    welcome: { id: 'p1', name: 'Ich', skin: 1, start: { x: 0, y: 0, z: 0, yaw: 0 }, rules: {}, at: B.T, phase: 'play', left: 300, ...more }, hurry: false, clock: { ready: true, now: () => B.T, step() {} },
    event(type, d) { B.sent.push([type, d]); }, beat() { if (this.hurry) B.urgent++; this.hurry = false; },
  });
  globalThis.document = B.doc; t.after(() => { globalThis.document = was; });
  bus.on('*', (d, type) => B.log.push([type, d]));
  // Einsteigen, beim zweiten Mal nach einem Abriss
  B.come = (more) => {
    const c = B.c = paper(more), { at, phase, left } = c.welcome;
    if (B.G) B.G.enter(c); else B.G = createNetGame({ client: c, map, world, weapons: logic, bus, rng: random(1) });
    B.me = B.G.byId.get('me');
    B.say('roster', { at, phase, left, fighters: [card('p1', 1), card('p2', 2)] }); B.say('spawn', { id: 'p1', x: 0, y: 0, z: 0, yaw: 0, life: 1, at });
  };
  B.say = (type, d) => B.c.onevent(type, d);
  B.run = (ms) => { for (const end = B.T + ms; B.T < end;) { B.T += TICK; B.G.tick(M.tick, NONE); B.G.smooth(0); } };
  B.asked = () => B.sent.filter((e) => e[0] === 'again').length;
  B.come();
  return B;
}

test('Vom Feld genommen, dann reißt die Leitung: Nach der Rückkehr ist das vergessen', (t) => {
  const B = bench(t);
  B.run(500); B.say('hide', { id: 'p1' }); B.come(); B.sent.length = 0;
  B.run(2000); assert.equal(B.asked(), 0, 'steht ja schon wieder');
  B.say('kill', { from: null, to: 'p1', slot: 0, tags: [], points: 0, mult: 1, streak: 0, s: [] });
  B.run(2000); assert.equal(B.asked(), 0, 'und nach dem Tod gilt die normale Wartezeit');
});

test('Allein im Raum, die Leitung ist weg: Das Match wartet solange, danach geht dieselbe Runde weiter', () => {
  const sim = new Sim(1), match = newMatch(), bus = createBus(), rounds = [];
  let G = null, me = null, c = null, link = null;
  const dial = () => {
    link = wire(sim, () => match, { ms: 20 }); c = new Client(link, { name: 'Ich', token: c?.welcome.token, now: () => sim.t });
    c.onwelcome = () => { if (G) G.enter(c); else { G = createNetGame({ client: c, map, world, weapons: logic, bus }); me = G.byId.get('me'); } };
  };
  const run = (ms) => { for (const end = sim.t + ms; sim.t < end;) { sim.run(sim.t + STEP); if (match.peers.size) match.tick(sim.t); if (G) { G.tick(M.tick, NONE); G.tick(M.tick, NONE); G.smooth(0); } } }; // ein leerer Raum hat keinen Takt, siehe room.js
  const away = (ms) => { link.cut(50); run(ms); dial(); run(500); };
  bus.on('match', (d) => rounds.push(d.phase));
  dial(); run(2000); me.stats.hops = 7; me.top = 20; me.w.rockets = [{ n: 1 }];
  away(8000);
  assert.deepEqual([rounds, match.round, me.alive], [['play'], 1, true], 'dieselbe Runde, also kein neues match: Es löscht Killfeed und Aufnahme');
  assert.ok(Math.abs(G.match.left - match.G.match.left) < 0.1); assert.deepEqual([me.stats.hops, me.top], [7, 20]);
  // Und jetzt hat inzwischen wirklich eine neue angefangen
  me.w.rockets = [{ n: 2 }]; link.cut(50); run(1000); match.restart(); dial(); run(500);
  assert.deepEqual(rounds, ['play', 'play']);
  assert.deepEqual([me.stats.hops, me.top, me.w.rockets], [0, 0, []], 'Bestwerte und Raketen der alten Runde gehören nicht in die neue');
});

test('Server neu gestartet: Die Matchzeit fängt bei null an, Knicke gehen trotzdem weiter sofort raus', (t) => {
  const B = bench(t), kick = () => { B.urgent = 0; B.me.s.vy = 9; B.me.s.ground = false; B.run(100); return B.urgent; };
  B.T = 900e3; B.run(500); assert.ok(kick() > 0); B.run(2000);
  B.T = 100; B.come(); B.run(500); assert.ok(kick() > 0);
});

test('Tab im Hintergrund beim Wiederkommen: Das Match erfährt es', (t) => {
  const B = bench(t), told = () => B.sent.filter((e) => e[0] === 'away').map((e) => e[1].on);
  assert.deepEqual(told(), []);
  B.doc.hidden = true; B.come();
  assert.deepEqual(told(), [true]); assert.equal(B.sent.at(-1)[0], 'away', 'nach ready, vorher hört das Match nicht zu');
});

test('Neue Runde: Wer nicht mit anfängt, verschwindet, ohne zu zerplatzen', (t) => {
  const B = bench(t), f = B.G.byId.get('p2');
  B.say('match', { phase: 'play', left: 300, at: B.T });
  assert.deepEqual([f.alive, f.ghost !== undefined], [false, true]); // chars.update lässt als ghost niemanden zerplatzen
  B.say('spawn', { id: 'p2', x: 1, y: 0, z: 1, yaw: 0, life: 2, at: B.T }); assert.deepEqual([f.alive, f.ghost], [true, undefined]);
  assert.equal(B.me.ghost, undefined);
});

/* ------------------------------------------- Match: was ein Client schickt, von Hand */
class Hand {
  constructor(T, x, z) {
    Object.assign(this, { T, got: [], seq: 0, auto: true, lag: 0, p: { x, y: 0, z }, seen: null });
    this.conn = { send: (state, events) => { if (state) this.seen = readAll(state); if (events) for (const [type, d] of JSON.parse(events)) { this.got.push([type, d]); if (type === 'welcome') this.id = d.id; if (type === 'spawn' && d.id === this.id) this.life = d.life; } }, close: (why) => { this.why = why; } };
    T.match.open(this.conn, T.t); this.say(['hello', { v: PROTO, name: 'Gast' }]); T.match.tick(T.t); this.say(['ready', {}]);
  }
  get W() { return this.T.match.who.get(this.id); }
  get f() { return this.W.f; }
  body(more) { return { t: this.T.time - this.lag, life: this.life ?? 1, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, flags: FLAG.ground | FLAG.alive, slot: 0, ads: 0, ...this.p, ...more }; }
  send(p, ...events) { this.T.match.receive(this.conn, packMe({ seq: ++this.seq, ack: 0, ackAge: 8191 }, p), events.length ? JSON.stringify(events) : null, this.T.t); }
  say(...events) { this.T.match.receive(this.conn, null, JSON.stringify(events), this.T.t); }
  count(type, fn = () => true) { return this.got.filter((e) => e[0] === type && fn(e[1])).length; }
  // So steht ein anderer bei ihm im Bild
  sees(h) { return this.seen?.list.find((p) => p.idx === h.W.idx) ?? null; }
  // Meldet einen Treffer auf das, was er gerade sieht. Gibt das Urteil zurück
  hit(to, more = {}) {
    const { T } = this, V = T.match.verdicts, was = { ...V }, me = this.body(), q = to.W.last ?? to.f.s, x = q.x, y = q.y + 1, z = q.z;
    this.send(me, ['hit', { to: to.id, dmg: 21, head: false, slot: AR, x, y, z, dist: Math.hypot(x - me.x, y - me.y - M.eye, z - me.z), tags: [], t: (to.W.last?.t ?? T.time) + 20, at: T.time, ...more }]);
    return Object.keys(V).find((k) => V[k] !== was[k]);
  }
}
class Table {
  constructor(...places) { this.t = 5000; this.match = newMatch(); this.all = places.map(([x, z]) => new Hand(this, x, z)); this.run(1500); }
  get time() { return this.t - this.match.start; }
  run(ms, each) { for (const end = this.t + ms - 1e-6; this.t < end;) { this.t += STEP; for (const h of this.all) if (h.auto) h.send(h.body()); each?.(); this.match.tick(this.t); } }
}

test('Nur Zustände aus diesem Leben halten einen auf dem Feld. Wer nie zu sehen ist, trifft auch nicht', () => {
  const T = new Table([0, 0], [10, 0]), [a, b] = T.all;
  a.auto = false; T.match.G.spawn(a.f); T.run(20); // neues Leben, aber seine Zustände tragen eine falsche Nummer
  const lie = () => a.send(a.body({ life: a.life + 1 }));
  const hits = () => { const { ok = 0 } = T.match.verdicts; lie(); a.say(['hit', { to: b.id, dmg: 21, slot: AR, x: 10, y: 1, z: 0, dist: 10, t: T.time - 50, at: T.time }]); return (T.match.verdicts.ok ?? 0) - ok; };
  T.run(1400, lie); assert.equal(b.sees(a), null, 'niemand sieht ihn'); assert.equal(hits(), 0);
  T.run(3000, lie); assert.deepEqual([a.f.alive, b.count('hide')], [false, 1]);
});

test('Kommt von jemandem nichts Neues, ist er zu treffen, solange er zu sehen ist', () => {
  const T = new Table([0, 0], [10, 0], [20, 0]), [a, b, c] = T.all;
  b.auto = false; T.run(2500); // sein Tab ist im Hintergrund, oder die Leitung hängt
  assert.ok(a.sees(b)); assert.equal(a.hit(b), 'ok');
  while (b.f.alive) T.run(100); assert.equal(a.hit(b), 'dead');
  // Stempelt seine Zustände immer zwei Sekunden zurück
  c.lag = 2000; T.run(3000); assert.ok(a.sees(c)); assert.equal(a.hit(c), 'ok');
  T.match.G.spawn(c.f); Object.assign(c.f.s, c.p); T.run(1500); assert.ok(a.sees(c)); assert.equal(a.hit(c), 'ok', 'auch kurz nach dem Start');
});

test('Eine Kugel und ein Schlag treffen einen, nur Schrot und Explosionen mehrere', () => {
  for (const [slot, dmg, most] of [[AR, 21, 5], [SNIPER, 100, 2], [MELEE, 55, 2], [SHOTGUN, 22, 7], [ROCKET, 50, 7]]) { // zwei bis fünf Schüsse Vorrat gibt es nach einem Stau
    const T = new Table([0, 0], ...Array.from({ length: 7 }, (_, i) => [Math.sin(i) * 2, Math.cos(i) * 2])), [a, ...rest] = T.all, at = T.time;
    assert.equal(rest.filter((h) => a.hit(h, { slot, dmg, at }) === 'ok').length, most, `Waffe ${slot}`);
  }
});

test('Durch Wände trifft niemand', () => {
  const T = new Table([0, 0], [0, 10], [9, 10]), [a, b, c] = T.all;
  const from = (y, flags = 0) => { Object.assign(a.p, { y, flags: FLAG.ground | FLAG.alive | flags }); T.run(200); return a.hit(b); };
  assert.equal(from(0), 'wall'); assert.equal(a.hit(c), 'ok', 'daneben vorbei');
  assert.equal(from(5), 'wall'); assert.equal(from(6), 'ok', 'oben drüber');
  assert.equal(from(6, FLAG.low), 'ok', 'geduckt ginge es nicht, aber ob er das beim Schuss schon war, weiß das Match nicht genau');
  for (const [x, why] of [[4.01, 'ok'], [3.98, 'ok'], [3.9, 'wall']]) { a.p.x = b.p.x = x; assert.equal(from(0), why, `an der Kante, ${x}`); } // auf zwei Zentimeter genau entscheidet das Runden, da zählt es
});

test('Mehr Schüsse, Schläge und Explosionen, als die Waffe hergibt, sieht und hört niemand', () => {
  const T = new Table([0, 0], [10, 0]), [a, b] = T.all, p = { x: 10, y: 0, z: 0 };
  a.auto = false; b.got.length = 0;
  T.run(1000, () => a.send(a.body(), ['shot', { slot: ROCKET, ox: 0, oy: 1, oz: 0, rays: [], n: 1, dx: 1, dy: 0, dz: 0, v: 46, life: 3 }], ['boom', { slot: ROCKET, n: 1, r: 5, ...p }], ['hit', { to: 'me', dmg: 1, slot: ROCKET, ...p, dist: 0, t: T.time, at: T.time }]));
  for (const type of ['shot', 'boom', 'hurt']) assert.ok(b.count(type) >= 5 && b.count(type) <= 7, `${type}: ${b.count(type)} in einer Sekunde`);
  a.say(['hit', { to: 'me', dmg: 0, slot: ROCKET, ...p, dist: 0, t: T.time, at: T.time + 40 }]); const n = b.count('hurt'); T.run(20); assert.equal(b.count('hurt'), n, 'kein Schaden ist kein Treffer');
});
