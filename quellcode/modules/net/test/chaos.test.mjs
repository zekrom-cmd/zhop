// Was der Dauertest (lab/chaos.mjs) gefunden hat, jeder Fehler kurz und für sich. Start: node --test modules/net/test/chaos.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '../client/client.js';
import { Clock, Delay } from '../client/clock.js';
import { createNetGame } from '../client/game.js';
import { Match } from '../server/match.js';
import { FLAG, PROTO } from '../shared/proto.js';
import { createBus } from '../../../js/bus.js';
import { M } from '../../../js/move.js';
import { World } from '../../../js/world.js';
import { buildNav } from '../../bots/index.js';
import * as logic from '../../weapons/logic.js';
import { run } from './lab/chaos.mjs';
import { Sim, random, wire } from './lab/net.mjs';
import { box } from './lab/stunts.mjs';

const map = { id: 't', solids: [box(-60, -2, -60, 60, 0, 60)], pads: [], spawns: [[-30, -30], [30, 30]].map(([x, z]) => ({ x, y: 0, z, yaw: 0 })), killY: -9, min: [-60, -2, -60], max: [60, 9, 60] };
const world = new World(map.solids), nav = buildNav(map, world), NONE = new Map();

// Das Spiel mit einem Client aus Papier. T = Matchzeit, sent = was rausging
function paper() {
  const bus = createBus(), B = { T: 5000, sent: [] }, card = (id, idx, s) => ({ id, idx, name: id, skin: 1, bot: false, life: 1, alive: true, hp: 100, x: 0, y: 0, z: 10, yaw: 0, slot: 0, s: [id, ...s] });
  const client = () => (B.c = {
    welcome: { id: 'p1', name: 'Ich', skin: 1, start: { x: 0, y: 0, z: 0, yaw: 0 }, rules: {}, at: B.T, phase: 'play', left: 300 }, hurry: false,
    clock: { ready: true, now: () => B.T, step() {} }, event: (type) => { B.sent.push(type); }, beat() {},
  });
  B.say = (type, d) => B.c.onevent(type, d);
  // Einsteigen, beim zweiten Mal nach einem Abriss. s: eigene Punkte
  B.come = (s = [0, 0, 0, 0, 0]) => {
    if (B.G) B.G.enter(client()); else B.G = createNetGame({ client: client(), map, world, weapons: logic, bus, rng: random(1) });
    B.me = B.G.byId.get('me');
    B.say('roster', { at: B.T, phase: 'play', left: 300, round: 7, fighters: [card('p1', 1, s)] }); B.say('spawn', { id: 'p1', x: 0, y: 0, z: 0, yaw: 0, life: 1, at: B.T });
  };
  B.meet = (at) => { B.say('join', { ...card('p2', 2, [0, 0, 0, 0, 0]), life: 0, alive: false }); B.say('spawn', { id: 'p2', x: 0, y: 0, z: 10, yaw: 0, life: 1, at }); return B.G.byId.get('p2'); };
  B.see = (t) => B.c.onstate([{ idx: 2, life: 1, hp: 100, t, x: 0, y: 0, z: 10, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, flags: FLAG.alive | FLAG.ground, slot: 0, ads: 0, hx: 0, hy: 0, hz: 0, nx: 0, ny: 0, nz: 0 }], {});
  B.run = (ms, each) => { for (const end = B.T + ms; B.T < end;) { B.T += M.tick * 1000; each?.(); B.G.tick(M.tick, NONE); B.G.smooth(0); } };
  B.come();
  return B;
}

test('Wieder da: match kommt genau dann, wenn eine andere Runde läuft. An der Restzeit sieht man das nicht', () => {
  const sim = new Sim(1), bus = createBus(), rounds = [], fresh = () => new Match({ map, world, nav, rng: random(1), options: { fill: 0, time: 30, end: 1 } });
  let match = fresh(), c = null, link = null, G = null;
  const dial = () => {
    link = wire(sim, () => match, { ms: 20 }); c = new Client(link, { name: 'Ich', token: c?.welcome.token, now: () => sim.t });
    c.onwelcome = () => { if (G) G.enter(c); else G = createNetGame({ client: c, map, world, weapons: logic, bus }); };
  };
  // server, tab: wer gerade läuft
  const pass = (ms, { server = true, tab = true } = {}) => { for (const end = sim.t + ms; sim.t < end;) { sim.run(sim.t + 1000 / 60); if (server) match.tick(sim.t); if (tab && G) { G.tick(M.tick, NONE); G.tick(M.tick, NONE); G.smooth(0); } } };
  bus.on('match', (d) => rounds.push(d.phase));
  dial(); pass(4000); assert.deepEqual(rounds, ['play']);
  link.cut(50); pass(5000, { server: false }); dial(); pass(500);
  assert.deepEqual(rounds, ['play'], 'Der Server stand, danach geht dieselbe Runde weiter');
  link.cut(50); match = fresh(); pass(1000); dial(); pass(500);
  assert.deepEqual(rounds, ['play', 'play'], 'Der Server ist neu gestartet, da läuft wieder eine erste Runde');
  // Noch jemand ist da, sonst finge der Raum für uns neu an
  const guest = { send() {}, close() {} }, { left } = G.match;
  match.open(guest, sim.t); match.receive(guest, null, JSON.stringify([['hello', { v: PROTO, name: 'Gast' }]]), sim.t);
  link.cut(50); pass(36e3, { tab: false }); dial(); pass(500);
  assert.ok(match.round === 2 && G.match.left < left); assert.deepEqual(rounds, ['play', 'play', 'play'], 'Der Tab hat das Rundenende verschlafen, und die nächste Runde ist auch schon älter');
  pass(left * 1000); link.cut(50); pass(1000); dial(); pass(500);
  assert.deepEqual(rounds.slice(3), ['end', 'play'], 'Diese Runde kennen wir, weil wir bei ihrem Anfang dabei waren');
});

test('Ein Neuer, dessen Bilder viel zu spät kommen: Seine Zeit bleibt stehen, rückwärts läuft sie nicht', () => {
  const B = paper(), late = 560, f = B.meet(B.T - late);
  let was = -1e9, n = 0;
  B.run(2000, () => { assert.ok(f.nt >= was, `${(f.nt - was).toFixed(0)} ms`); was = f.nt; if (++n % 4 === 0) B.see(B.T - late); });
  assert.ok(B.T - f.nt > late && B.T - f.nt < late + 60);
  B.T -= 5000; B.run(50); assert.ok(f.nt < B.T, 'Nur wenn die Uhr selbst springt, springt er mit');
});

test('Tab stand länger, und die letzte eigene Nachricht kam spät an: Was in der Schlange lag, verstellt die Uhr nicht', () => {
  let t = 0;
  const C = new Clock(() => t), far = 9e5; // Matchzeit = t + far, 20 ms je Weg
  for (; t < 5000; t += 33) { C.add(t - 40, t, t - 20 + far, 0); C.step(); }
  const sent = t, there = sent + 2400;
  t += 6000;
  for (let at = there + 20; at < t; at += 17) C.add(sent, t, at - 20 + far, at - 20 - there);
  C.step();
  assert.ok(Math.abs(C.now() - t - far) < 3, `${C.now() - t - far} ms daneben`);
});

test('Rechner hat geschlafen, seine Uhr auch: Bilder aus der Zukunft machen die Leitung nicht schneller, als sie ist', () => {
  const D = new Delay(), see = (n, line) => { while (n--) { D.add(line + 33, 33, 0, line); D.step(33); } };
  see(100, 320); const was = D.now;
  see(5, -7000); see(60, 320);
  assert.ok(was > 320 && Math.abs(D.now - was) < 3, `${was.toFixed(0)} ms, danach ${D.now.toFixed(0)} ms`);
});

test('Einstieg: Wir stehen da schon, trotzdem beginnt ein neues Leben', () => {
  const B = paper();
  B.come([125, 1, 1, 1, 1]); // Sein Gegner ist ertrunken, während er noch lud
  assert.deepEqual([B.me.score, B.me.streak], [125, 0]);
  // Vom Feld genommen, und dann reißt auch noch die Leitung
  B.run(1000); B.say('hide', { id: 'p1' }); B.come(); B.sent.length = 0; B.run(2000);
  assert.deepEqual(B.sent, [], 'sonst bittet er weiter um einen Startplatz und steht nach dem nächsten Tod sofort wieder auf');
});

test('Der Dauertest selbst läuft und findet nichts', async () => {
  const lab = await run(7, { secs: 20 }); // Jede Änderung an den Bots ändert den Lauf. Dieser hat viele Treffer, so ist er nicht gleich leer.
  assert.deepEqual(lab.finds, []); assert.ok(lab.looks > 1000 && lab.checks > 20 && lab.kills.length > 0);
});
