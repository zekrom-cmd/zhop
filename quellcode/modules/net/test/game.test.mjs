// Prüft client/game.js: Bild der Gegner, Ereignisse, Kämpferliste. Wie glatt alles läuft, misst lang/labor.test.mjs. Start: node --test modules/net/test/game.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNetGame } from '../client/game.js';
import { FLAG } from '../shared/proto.js';
import { createBus } from '../../../js/bus.js';
import { M } from '../../../js/move.js';
import { World } from '../../../js/world.js';
import * as logic from '../../weapons/logic.js';
import { box } from './lab/stunts.mjs';
import { random } from './lab/net.mjs';

const TICK = M.tick * 1000, near = (a, b, eps, what = '') => assert.ok(Math.abs(a - b) <= eps, `${what} ${a} statt ${b}`);
const map = { id: 't', solids: [box(-500, -2, -500, 900, 0, 500)], pads: [], spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }], killY: -30 }, world = new World(map.solids);
const card = (id, idx, more = {}) => ({ id, idx, name: id.toUpperCase(), skin: 2, bot: id.startsWith('b'), life: 1, alive: true, hp: 100, x: 0, y: 0, z: 10, yaw: 0, slot: 0, s: [id, 0, 0, 0, 0, 0], ...more });
const pose = (idx, t, more = {}) => ({ idx, life: 1, hp: 100, t, x: 0, y: 0, z: 10, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, flags: FLAG.alive | FLAG.ground, slot: 0, ads: 0, hx: 0, hy: 0, hz: 0, nx: 0, ny: 0, nz: 0, ...more });

// Das Spiel mit einem Client aus Papier. T = Matchzeit, sent = was rausging, log = was auf dem Bus war
function bench({ fps = 144, fighters = [card('b1', 7)] } = {}) {
  const bus = createBus(), B = { T: 5000, acc: 0, sent: [], beats: [], log: [], bus, inputs: new Map() };
  const c = B.client = {
    welcome: { id: 'p1', name: 'Ich', skin: 1, start: { x: 0, y: 0, z: 0, yaw: 0 }, rules: {}, at: B.T, phase: 'play', left: 300 }, hurry: false, urgent: 0,
    clock: { ready: true, now: () => B.T, step() {} }, onevent: null, onstate: null,
    event(type, data, urgent = false) { B.sent.push([type, data, urgent]); }, beat(p) { if (c.hurry) c.urgent++; c.hurry = false; B.beats.push(p && { ...p }); },
  };
  bus.on('*', (d, type) => B.log.push([type, d, B.T]));
  const G = B.G = createNetGame({ client: c, map, world, weapons: logic, bus, rng: random(1) });
  B.me = G.byId.get('me');
  B.say = (type, d) => c.onevent(type, d);
  B.see = (...list) => c.onstate(list, {});
  B.frame = (dt = 1000 / fps) => {
    B.T += dt; B.acc += Math.min(dt, 100) / 1000;
    const n = Math.min(16, Math.floor(B.acc / M.tick + 1e-9));
    for (let i = 0; i < n; i++) { G.tick(M.tick, B.inputs); B.acc -= M.tick; }
    G.smooth(Math.max(0, B.acc / M.tick));
    B.each?.();
  };
  B.run = (ms, each) => { for (const end = B.T + ms; B.T < end;) { B.frame(); each?.(); } };
  B.say('roster', { at: B.T, phase: 'play', left: 300, fighters: [card('p1', 1), ...fighters] });
  B.say('spawn', { id: 'p1', x: 0, y: 0, z: 0, yaw: 0, life: 1, at: B.T });
  return B;
}
// Lässt b1 mit v m/s nach +x laufen: alle gap ms eine Probe, line ms unterwegs
function runner(B, { v = 12, gap = 1000 / 30, line = 45, idx = 7 } = {}) {
  let next = B.T;
  const from = B.T, way = (t) => v * (t - from) / 1000, wire = [];
  B.each = () => { while (next <= B.T) { wire.push(next); next += gap; } while (wire[0] <= B.T - line) { const t = wire.shift(); B.see(pose(idx, t, { x: way(t), vx: v })); } };
  return way;
}
const names = (B) => B.log.map((e) => e[0]);

/* ---------------------------------------------------- Ereignisse der anderen */
test('Ereignisse warten, bis das Bild so weit ist: jedes genau einmal, in der Reihenfolge, wie sie kamen', () => {
  const B = bench(), rng = random(4), f = B.G.byId.get('b1'), sent = [];
  runner(B);
  B.run(1500);
  B.log.length = 0;
  const seen = [];
  B.bus.on('move', (d) => { seen.push(d.x); assert.equal(d.at, undefined); assert.ok(f.nt >= sent[d.x].at || B.T - sent[d.x].T >= 390, `Nummer ${d.x} zu früh: ${f.nt} vor ${sent[d.x].at}`); assert.ok(B.T - sent[d.x].T < 420, 'hängt'); });
  B.run(4000, () => {
    if (rng() > 0.3) return;
    // Meist gerade erst passiert, manchmal schon länger her, manchmal weit in der Zukunft (Uhr des Absenders geht falsch)
    const at = B.T - 45 + (rng() < 0.1 ? -200 : 0) + (rng() < 0.05 ? 900 : 0), n = sent.push({ at, T: B.T }) - 1;
    B.say('move', { id: 'b1', what: 'jump', v: 0, x: n, y: 0, z: 0, foot: 'stone', speed: 12, at });
  });
  B.run(500);
  assert.ok(sent.length > 100);
  assert.deepEqual(seen, sent.map((e, i) => i));
});

test('Schuss kommt aus der gezeigten Waffe, in dem Bild, in dem die Figur dort ist', () => {
  for (const fps of [60, 240]) for (const v of [12, 40]) {
    const B = bench({ fps }), f = B.G.byId.get('b1'), way = runner(B, { v }), old = B.each;
    B.each = () => { const m = f.muzzle ??= {}; m.x = f.view.x + 0.3; m.y = f.view.y + 1.2; m.z = f.view.z; old(); }; // das macht chars.update nach G.smooth
    B.run(1500);
    let shots = 0;
    B.bus.on('shot', (d) => {
      shots++;
      near(f.muzzle.x - f.view.x, 0.3, 1e-6, 'Mündung'); near(f.muzzle.y - f.view.y, 1.2, 1e-6);
      near(f.view.x, way(d.ox), v / fps + 0.03, `Ort beim Schuss, ${fps} Bilder, ${v} m/s:`);
    });
    for (let i = 0; i < 20; i++) { const at = B.T - 45; B.say('shot', { id: 'b1', slot: 0, ox: at, oy: 0, oz: 0, rays: [], at }); B.run(130); }
    assert.equal(shots, 20);
  }
});

test('Erst der letzte Schuss, dann Treffer und Tod', () => {
  const B = bench({ fighters: [card('b1', 7), card('b2', 8)] });
  runner(B);
  B.run(1000);
  B.log.length = 0;
  B.say('shot', { id: 'b1', slot: 0, ox: 0, oy: 0, oz: 0, rays: [], at: B.T });
  B.say('hurt', { from: 'b1', to: 'p1', dmg: 30, hp: 70, x: 0, y: 1, z: 0, head: false, slot: 0, dist: 5, tags: [], at: B.T });
  assert.deepEqual(names(B), ['shot', 'hit', 'hurt']);
  assert.deepEqual([B.me.hp, B.me.hitBy, B.log[2][1].from, B.log[2][1].to], [70, 'b1', 'b1', 'me']);
  B.log.length = 0;
  B.say('shot', { id: 'b1', slot: 0, ox: 1, oy: 0, oz: 0, rays: [], at: B.T });
  B.say('hurt', { from: 'b1', to: 'b2', dmg: 99, hp: 0, x: 0, y: 1, z: 0, head: true, slot: 0, dist: 5, tags: [], at: B.T });
  B.say('move', { id: 'b2', what: 'land', v: 3, x: 0, y: 0, z: 0, foot: 'stone', speed: 1, at: B.T });
  assert.deepEqual(names(B), []); // das passiert im Bild erst gleich
  B.say('kill', { from: 'b1', to: 'b2', slot: 0, head: true, tags: [], points: 100, streak: 1, x: 0, y: 0, z: 0, at: B.T, s: [['b1', 100, 1, 0, 1, 1], ['b2', 0, 0, 1, 0, 0]] });
  assert.deepEqual(names(B), ['shot', 'hit', 'hurt', 'move', 'kill']);
  const b1 = B.G.byId.get('b1'), b2 = B.G.byId.get('b2');
  assert.deepEqual([b1.score, b1.kills, b2.alive, b2.hp, b2.deaths, B.log[4][1].s], [100, 1, false, 0, 1, undefined]);
  B.run(600);
  assert.equal(names(B).filter((t) => t !== 'match').length, 5, 'nichts kommt noch einmal');
});

test('Was mich trifft, wartet nicht. Was ich treffe, auch nicht.', () => {
  const B = bench();
  runner(B); B.run(800); B.log.length = 0;
  B.say('hurt', { from: 'p1', to: 'b1', dmg: 21, hp: 79, x: 0, y: 1, z: 0, head: false, slot: 0, dist: 5, tags: [], at: B.T });
  B.say('push', { from: 'b1', to: 'p1', x: 1, y: 2, z: 3 });
  assert.deepEqual(names(B), ['hurt', 'push']); // hit hat das eigene Spiel schon gemeldet
  assert.equal(B.log[1][1].to, 'me');
});

/* ---------------------------------------------------------- Eigene Ereignisse */
test('Eigene Ereignisse gehen genau einmal raus, Wiederholungen und fremde nie', () => {
  const B = bench();
  runner(B); B.run(1000); B.sent.length = 0;
  const say = { move: { what: 'jump' }, shot: { slot: 0, rays: [] }, boom: { slot: 3 }, swing: { slot: 4 }, reload: { slot: 0 }, switch: { slot: 1 }, dry: { slot: 0 } };
  for (const [type, d] of Object.entries(say)) {
    B.bus.emit(type, { id: 'me', ...d });
    B.bus.emit(type, { id: 'me', ...d, replay: true });
    B.bus.emit(type, { id: 'b1', ...d });
    B.say(type, { id: 'b1', ...d, at: B.T }); // vom Match, wird gleich auf demselben Bus gespielt
  }
  B.run(300);
  assert.deepEqual(B.sent.map((e) => e[0]), Object.keys(say));
  for (const [type, d, urgent] of B.sent) { assert.equal(d.id, undefined); near(d.at, B.T - 300, 25, type); assert.equal(urgent, type === 'shot'); }

  B.sent.length = 0;
  const nt = B.G.byId.get('b1').nt;
  B.bus.emit('hit', { from: 'me', to: 'b1', dmg: 21, slot: 0, x: 1, y: 1, z: 1 });
  B.bus.emit('push', { from: 'me', to: 'b1', x: 1, y: 0, z: 0 });
  B.bus.emit('hit', { from: 'me', to: 'b1', dmg: 21, slot: 0, x: 1, y: 1, z: 1, replay: true });
  B.bus.emit('hit', { from: 'b1', to: 'me', dmg: 21, slot: 0, x: 1, y: 1, z: 1 });
  B.bus.emit('push', { from: 'me', to: 'me', x: 1, y: 0, z: 0 }); // eigener Rückstoß, den kennt nur das eigene Spiel
  assert.deepEqual(B.sent.map((e) => [e[0], e[1].to, e[2]]), [['hit', 'b1', true], ['push', 'b1', true]]);
  assert.equal(B.sent[0][1].t, nt); // gezeigte Zeit des Ziels
  near(B.sent[0][1].at, B.T, 12);
  assert.equal(B.sent[0][1].from, undefined);
});

test('Eigene Zeit: folgt den Ticks, holt nach einem Hänger sofort auf, Absprünge gehen sofort raus', () => {
  const B = bench({ fps: 60 });
  B.run(2000);
  const L = B.beats.slice(-60);
  for (let i = 1; i < L.length; i++) { const d = L[i].t - L[i - 1].t, n = Math.round(d / TICK); near(d, n * TICK, 0.06 * d + 1e-6, 'Zeitschritt'); }
  near(L.at(-1).t, B.T, 9);
  assert.equal(B.client.urgent, 0);
  B.frame(700); B.frame();
  near(B.beats.at(-1).t, B.T, 12, 'nach 700 ms Hänger');
  B.run(300);
  B.inputs.set('me', { f: 1, r: 0, yaw: 0, pitch: 0, jump: true, jumpTap: true });
  B.frame(); B.frame();
  assert.ok(B.client.urgent >= 1, 'Absprung wartet nicht auf den nächsten Frame');
  const before = B.client.urgent;
  B.inputs.set('me', { f: 1, r: 0, yaw: 0, pitch: 0 });
  B.run(400);
  assert.equal(B.client.urgent, before, 'Fliegen ist nicht eilig');
});

/* ---------------------------------------------------------------- Kämpferliste */
test('Kommen, starten, sterben, verschwinden, gehen, neue Runde: Die Liste stimmt', () => {
  const B = bench({ fighters: [card('b1', 7), card('b2', 8, { alive: false, s: ['b2', 50, 1, 2, 0, 1] })] }), { G } = B, ids = () => G.fighters.map((f) => f.id).sort();
  assert.deepEqual(ids(), ['b1', 'b2', 'me']);
  assert.deepEqual([G.byId.get('b2').alive, G.byId.get('b2').score, G.byId.get('b1').alive, G.byId.get('b1').view.z, B.me.alive], [false, 50, true, 10, true]);

  B.say('join', card('p5', 9, { alive: false }));
  B.say('join', card('p1', 1)); // ich selbst
  assert.deepEqual(ids(), ['b1', 'b2', 'me', 'p5']);
  assert.deepEqual(B.log.filter((e) => e[0] === 'join').map((e) => e[1]), [{ id: 'p5', name: 'P5', bot: false }]);
  const f = G.byId.get('p5');
  B.see(pose(9, B.T, { x: 50 })); B.frame();
  assert.equal(f.alive, false); // Bilder allein wecken niemanden auf

  B.say('spawn', { id: 'p5', x: 20, y: 0, z: 5, yaw: 1, life: 2, at: B.T });
  assert.deepEqual([f.alive, f.view.x, f.view.z, f.hp], [true, 20, 5, 100]);
  B.see(pose(9, B.T - 30, { life: 1, x: 90 })); B.frame(); B.frame();
  near(f.view.x, 20, 1e-6, 'altes Leben zählt nicht:');
  B.see(pose(9, B.T, { life: 2, x: 20, z: 5, hp: 55 }));
  assert.equal(f.hp, 55);

  B.say('hide', { id: 'p5' });
  assert.deepEqual([f.alive, ids().includes('p5'), names(B).includes('kill')], [false, true, false]);
  B.say('kill', { from: 'b1', to: 'p1', slot: 0, head: false, tags: [], points: 100, streak: 1, x: 0, y: 0, z: 0, at: B.T, s: [['p1', 0, 0, 1, 0, 0]] });
  assert.deepEqual([B.me.alive, B.me.hp, B.me.deaths], [false, 0, 1]);
  B.frame();
  assert.equal(B.beats.at(-1), null, 'tot: nur Lebenszeichen');
  B.sent.length = 0; B.run(700); G.spawn(B.me); G.spawn(B.me);
  assert.deepEqual(B.sent.map((e) => e[0]), ['again']); // fragen, nicht einfach aufstehen
  B.say('spawn', { id: 'p1', x: 3, y: 0, z: 4, yaw: 0, life: 2, at: B.T });
  B.frame();
  assert.deepEqual([B.me.alive, B.me.hp, B.beats.at(-1).life], [true, 100, 2]);

  B.say('leave', { id: 'p5' }); B.say('leave', { id: 'niemand' });
  assert.deepEqual(ids(), ['b1', 'b2', 'me']);
  assert.equal(names(B).filter((t) => t === 'leave').length, 1);

  B.say('match', { phase: 'end', left: 0, at: B.T });
  assert.deepEqual([G.match.phase, G.byId.get('b2').score, G.byId.get('b1').alive], ['end', 50, true]);
  B.say('match', { phase: 'play', left: 120, at: B.T });
  assert.deepEqual([G.match.phase, G.byId.get('b2').score, G.fighters.some((x) => x.alive)], ['play', 0, false]);
  B.run(1000);
  near(G.match.left, 119, 0.05, 'Restzeit');
  B.say('sync', { at: B.T, left: 60, list: [['b2', 75, 1, 0, 1, 1], ['p1', 25, 0, 0, 0, 0]] });
  assert.deepEqual([G.byId.get('b2').score, B.me.score, G.match.left], [75, 25, 60]);

  // Nach einem Abriss: neue Leitung, neue Liste, dieselbe eigene Figur
  const again = { ...B.client, welcome: { ...B.client.welcome, start: { x: 9, y: 0, z: 0, yaw: 0 } } };
  G.enter(again);
  assert.deepEqual(ids(), ['me']);
  again.onevent('roster', { at: B.T, phase: 'play', left: 50, fighters: [card('p1', 1), card('b3', 2)] });
  assert.deepEqual([ids(), B.me === G.byId.get('me'), B.me.view !== undefined], [['b3', 'me'], true, true]);
});

test('Schwung: Die Stufe der anderen kommt mit dem Bild, ein eigener Abschuss füllt den eigenen, der Tod leert ihn', () => {
  const B = bench(), f = B.G.byId.get('b1'), flows = () => B.log.filter((e) => e[0] === 'flow').map((e) => e[1]), lv = (n) => pose(7, B.T, { flags: FLAG.alive | FLAG.ground | n << 13 });
  for (const n of [2, 4, 4, 1]) { B.see(lv(n)); B.run(200); assert.equal(f.flow.level, n); }
  assert.deepEqual(flows(), [{ id: 'b1', level: 2, up: true }, { id: 'b1', level: 4, up: true }, { id: 'b1', level: 1, up: false }]);
  B.see(lv(7)); B.run(200); assert.equal(f.flow.level, 4, 'mehr Stufen gibt es nicht');

  const kill = (from, to) => B.say('kill', { from, to, slot: 0, head: false, tags: [], points: 300, mult: 3, streak: 1, x: 0, y: 0, z: 0, at: B.T, s: [] });
  B.log.length = 0; B.me.s.hookReady = B.me.s.time + 5; kill('p1', 'b1');
  assert.ok(B.me.flow.v > 0.19 && B.me.s.hookReady <= B.me.s.time);
  assert.deepEqual(B.log.map((e) => [e[0], e[1].mult ?? e[1].level]), [['kill', 3], ['flow', 0]]);
  assert.equal(f.flow.level, 0);

  Object.assign(B.me.flow, { v: 1, level: 3 }); B.frame(); assert.equal(B.beats.at(-1).flags >> 13, 3, 'meine Stufe geht mit raus');
  B.log.length = 0; kill('b1', 'p1');
  assert.deepEqual([B.me.flow.v, B.me.flow.level, flows()], [0, 0, [{ id: 'me', level: 0, up: false }]]);
});

test('Einstieg und Wiederkehr: match kommt genau dann, wenn eine Runde anfängt, die das Spiel noch nicht kennt', () => {
  const B = bench(), rounds = () => { const L = B.log.filter((e) => e[0] === 'match').map((e) => `${e[1].phase} ${Math.round(e[1].left)}`); B.log.length = 0; return L; };
  assert.deepEqual(rounds(), ['play 300'], 'beim Einstieg');
  const back = (phase, left) => {
    const c = { ...B.client, welcome: { ...B.client.welcome, phase, left, at: B.T } };
    B.G.enter(c); assert.equal(B.G.known, false); c.onevent('roster', { at: B.T, phase, left, fighters: [card('p1', 1)] }); assert.equal(B.G.known, true, 'jetzt wissen wir, wer alles da ist');
    return rounds();
  };
  B.run(5000); assert.deepEqual(back('play', 295), [], 'dieselbe Runde');
  B.run(1000); assert.deepEqual(back('end', 0), ['end 0'], 'inzwischen vorbei');
  B.run(1000); assert.deepEqual(back('play', 300), ['play 300'], 'inzwischen läuft die nächste');
  B.run(9000); assert.deepEqual(back('play', 300), ['play 300'], 'oder eine ganz neue');
});

test('Vom Feld genommen: Andere verschwinden, ohne zu zerplatzen, ich selbst bleibe im Bild und frage nach einem Platz', () => {
  const B = bench(), f = B.G.byId.get('b1'), asked = () => B.sent.filter((e) => e[0] === 'again').length;
  B.run(1000); B.say('hide', { id: 'b1' });
  assert.deepEqual([f.alive, f.ghost !== undefined], [false, true]); // chars.update lässt als ghost niemanden zerplatzen
  B.say('spawn', { id: 'b1', x: 1, y: 0, z: 1, yaw: 0, life: 2, at: B.T });
  assert.deepEqual([f.alive, f.ghost], [true, undefined]);

  B.sent.length = 0; B.say('hide', { id: 'p1' }); assert.equal(B.me.alive, true, 'kein Todesbild');
  B.run(1200); assert.equal(asked(), 3, 'nicht öfter als alle halbe Sekunde');
  B.say('spawn', { id: 'p1', x: 7, y: 0, z: 7, yaw: 0, life: 2, at: B.T }); assert.deepEqual([B.me.alive, B.me.s.x], [true, 7]);
  B.run(1200); assert.equal(asked(), 3);
});

test('Umbenennen: Der neue Name steht am Kämpfer, und die Oberfläche erfährt auch den alten', () => {
  const B = bench({ fighters: [card('b1', 7), card('p2', 8)] }), P = B.G.byId.get('p2'); B.log.length = 0;
  B.say('rename', { id: 'p2', name: 'Uwe' }); B.say('rename', { id: 'p1', name: 'Ich 2' }); B.say('rename', { id: 'weg', name: 'Wer' });
  assert.deepEqual([P.name, B.me.name], ['Uwe', 'Ich 2']);
  assert.deepEqual(B.log.map((e) => e.slice(0, 2)), [['rename', { id: 'p2', name: 'Uwe', was: 'P2' }], ['rename', { id: 'me', name: 'Ich 2', was: 'P1' }]]);
  // Wer gerade neu verbindet, erfährt seinen Namen aus der Liste
  B.say('roster', { at: B.T, phase: 'play', left: 200, fighters: [card('p1', 1, { name: 'Ich 3' }), card('p2', 8, { name: 'Ute' })] });
  assert.deepEqual([B.me.name, B.G.byId.get('p2').name], ['Ich 3', 'Ute']);
});

test('Abstimmen: Der Stand kommt an, und die eigene Stimme steht unter me', () => {
  const B = bench(), votes = { maps: ['t', 'u'], modes: ['ffa', 'leiter'], map: { t: ['p2', 'p1'] }, rules: { leiter: ['p1'], ffa: [] }, voters: 2, left: 12.5, next: null };
  B.log.length = 0; B.say('votes', votes);
  assert.deepEqual(B.log.map((e) => e.slice(0, 2)), [['votes', { ...votes, map: { t: ['p2', 'me'] }, rules: { leiter: ['me'], ffa: [] } }]]);
});

test('Neue Runde: Raketen, Spitzentempo und Bestwerte sind weg', () => {
  const B = bench(), f = B.G.byId.get('b1'), keys = Object.keys(B.me.stats);
  runner(B, { v: 20 }); B.run(1000); near(f.top, 20, 0.2, 'Spitzentempo der anderen');
  B.me.stats.flow = 3; B.me.w.rockets = [{}];
  B.say('match', { phase: 'play', left: 120, at: B.T });
  assert.deepEqual([f.top, B.me.w.rockets, Object.keys(B.me.stats), Object.values(B.me.stats).some(Boolean)], [0, [], keys, false]);
});

test('G.dispose räumt auf: nichts geht mehr raus, nichts kommt mehr an', () => {
  const doc = { hidden: false, on: new Set(), addEventListener(type, fn) { if (type === 'visibilitychange') this.on.add(fn); }, removeEventListener(type, fn) { this.on.delete(fn); } }, was = globalThis.document;
  globalThis.document = doc;
  try {
    const B = bench();
    assert.equal(doc.on.size, 1); B.run(100); assert.ok(B.beats.length);
    B.sent.length = 0; doc.hidden = true; for (const fn of doc.on) fn();
    assert.deepEqual(B.sent.pop().slice(0, 2), ['away', { on: true }]);
    B.G.dispose();
    B.bus.emit('shot', { id: 'me', slot: 0 }); B.bus.emit('hit', { from: 'me', to: 'b1' });
    assert.deepEqual([doc.on.size, B.sent.length, B.client.onevent, B.client.onstate], [0, 0, null, null]);
    B.beats.length = 0; B.run(200); assert.equal(B.beats.length, 0, 'Zieht der Raum um, bleibt das alte Spiel im Bild, bis die neue Karte da ist. Das Match hört davon nichts mehr.');
  } finally { globalThis.document = was; }
});

/* --------------------------------------------------------------- Bild der Gegner */
test('Lange nichts gezeichnet: danach steht jeder gleich am richtigen Platz und läuft weiter, und es knallt nicht alles auf einmal', () => {
  const B = bench(), f = B.G.byId.get('b1'), way = runner(B, { v: 10 });
  B.run(2000);
  const hidden = () => { for (const end = B.T + 20000; B.T < end;) { B.T += 100; B.each(); B.say('shot', { id: 'b1', slot: 0, ox: 0, oy: 0, oz: 0, rays: [], at: B.T - 45 }); } B.log.length = 0; }; // Tab im Hintergrund: Es kommt alles an, aber niemand zeichnet
  const shots = () => names(B).filter((t) => t === 'shot').length;
  hidden();
  B.say('kill', { from: 'b1', to: 'p1', slot: 0, head: false, tags: [], points: 100, streak: 1, x: 0, y: 0, z: 0, at: B.T, s: [] });
  assert.ok(shots() > 0 && shots() < 10, `${shots()} Schüsse auf einmal beim Kill`);
  hidden();
  B.frame(); B.frame();
  assert.ok(shots() > 0 && shots() < 6, `${shots()} Schüsse auf einmal beim Zurückkommen`);
  near(f.view.x, way(f.nt), 0.02, 'kein Nachziehen über die Karte:');
  near(f.nt, B.T - 70, 40);
  let last = f.view.x;
  B.run(1000, () => { const w = f.view.x - last; assert.ok(w > 0.03 && w < 0.11, `Schritt ${w.toFixed(3)}`); last = f.view.x; });
});

test('Aussetzer: Er läuft aus, steht, und holt danach ohne Sprung auf, nie rückwärts', () => {
  const B = bench(), f = B.G.byId.get('b1'), way = runner(B, { v: 15 }), each = B.each;
  B.run(3000);
  let last = f.view.x, top = 0, still = 0;
  const watch = () => { const w = f.view.x - last; last = f.view.x; assert.ok(w > -1e-6, `rückwärts ${w}`); top = Math.max(top, w * 144); if (w < 0.002) still++; };
  B.each = () => {}; B.run(450, watch);
  assert.ok(still / 144 > 0.15, `stand nur ${(still / 0.144).toFixed(0)} ms`);
  assert.ok(f.view.x - way(B.T - 450 - 45) < 15 * 0.15 + 0.1, 'nicht auf Verdacht durch die halbe Karte');
  B.each = each; B.run(4000, watch);
  assert.ok(top < 15 * 1.5, `holt mit ${top.toFixed(1)} m/s auf`);
  near(f.view.x, way(f.nt), 0.01);
  near(B.T - f.nt, 65, 25, 'Verzug wieder normal:');
});

test('Sekundenlang weg: ein Sprung an die richtige Stelle statt Vorspulen, und Treffer zählen gleich wieder', () => {
  const B = bench(), f = B.G.byId.get('b1'), way = runner(B, { v: 15 }), each = B.each;
  B.run(3000);
  B.each = () => {}; B.run(3000);
  B.each = each; B.run(100);
  near(B.T - f.nt, 65, 25, 'Verzug:'); near(f.view.x, way(f.nt), 0.05);
});

test('Rechenzeit: 12 Gegner in weit unter 0,3 ms pro Bild', () => {
  const B = bench({ fighters: Array.from({ length: 12 }, (_, i) => card(`b${i}`, i + 2, { z: i * 3 })) });
  let ms = 0, n = 0;
  for (let i = 0; i < 3000; i++) {
    B.T += 1000 / 144;
    if (i % 5 === 0) B.see(...Array.from({ length: 12 }, (_, k) => pose(k + 2, B.T - 45, { x: k * 3 * (B.T - 45) / 1000 % 50, vx: k * 3, z: k * 3 })));
    const t = performance.now(); B.G.smooth(0.5);
    if (i > 500) { ms += performance.now() - t; n++; }
  }
  assert.ok(ms / n < 0.3, `${(ms / n).toFixed(3)} ms`);
});
