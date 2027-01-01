// Prüft server/judge.js und server/clean.js. Start: node --test modules/net/test/judge.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { REWIND, SLACK, maxDamage, newRate, spend, gap, miss, judge } from '../server/judge.js';
import { MOVES, clean } from '../server/clean.js';
import { FLAG } from '../shared/proto.js';
import { Track } from '../shared/track.js';
import { random } from './lab/net.mjs';
import { createBus } from '../../../js/bus.js';
import { createGame } from '../../../js/game.js';
import { buildMap } from '../../../js/map.js';
import { createKit } from '../../../js/mapkit.js';
import { M } from '../../../js/move.js';
import { MOTIFS } from '../../../js/sticker-art.js';
import { World } from '../../../js/world.js';
import { buildNav, createBots } from '../../bots/index.js';
import * as logic from '../../weapons/logic.js';

// Der Bus verschluckt Ausnahmen und schreibt sie nur in die Konsole. Deshalb gilt hier jede Zeile dort als Fehler.
const errors = [];
console.error = (...a) => { errors.push(a.map((x) => x?.stack ?? String(x)).join(' ')); };
const check = (name, fn) => test(name, () => { errors.length = 0; fn(); assert.deepEqual(errors, []); });

const { WEAPONS } = logic, AR = 0, SHOTGUN = 1, SNIPER = 2, ROCKET = 3, MELEE = 4;
const kit = createKit();
kit.B(-60, -5, -60, 60, 0, 60);
const map = { solids: kit.solids, spawns: [], pads: [], killY: -9 }, world = new World(map.solids);
const same = (a) => JSON.parse(JSON.stringify(a, (k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v))); // so kommt es übers Netz an

/* ------------------------------------------------------------- Schaden */
check('Schaden: Was die echten Waffen machen, geht durch, und viel Luft nach oben bleibt nicht', () => {
  const bus = createBus(), G = createGame({ map, world, bus, weapons: logic, rng: random(1) }), top = {};
  const a = G.add({ id: 'a', kind: 'me' }), b = G.add({ id: 'b', kind: 'net' });
  bus.on('hit', (h) => {
    if (h.to !== 'b') return;
    assert.ok(h.dmg >= 1 && h.dmg <= maxDamage(h.slot, h.head) + 1, JSON.stringify(h));
    const k = `${h.slot} ${h.head ? 'Kopf' : 'Körper'}`;
    top[k] = Math.max(top[k] ?? 0, h.dmg / maxDamage(h.slot, h.head));
  });
  for (const slot of [AR, SHOTGUN, SNIPER, ROCKET, MELEE]) for (const far of [1.6, 6, 25, 50]) for (const y of [1.62, 1]) for (const yaw of [0, Math.PI]) {
    G.spawn(a, { x: 0, y: 0, z: 0, yaw: 0, fixed: true }); G.spawn(b, { x: 0, y: 0, z: -far, yaw, fixed: true });
    a.protect = b.protect = 0; a.hp = b.hp = 1e6;
    for (let i = 0; i < 128 * 1.5; i++) {
      b.s.x = b.s.vx = 0; a.s.x = a.s.z = a.s.vx = a.s.vz = 0;
      G.tick(M.tick, new Map([['a', { f: 0, r: 0, yaw: 0, pitch: Math.atan2(y - M.eye, far), fire: true, fireTap: i % 16 === 0, ads: slot !== MELEE, slot }]]));
    }
  }
  assert.deepEqual(Object.keys(top).sort(), ['0 Kopf', '0 Körper', '1 Kopf', '1 Körper', '2 Kopf', '2 Körper', '3 Körper', '4 Körper']);
  for (const [k, v] of Object.entries(top)) assert.ok(v > 0.7, `${k}: höchstens ${(v * 100).toFixed(0)} % der Grenze`);
});

/* ----------------------------------------------------------- Feuerrate */
// Wie viele Treffer zu den Zeiten list (ms) durchgehen
const pass = (slot, list, rate = newRate()) => list.filter((at) => spend(rate, slot, at, 'b')).length;
const every = (ms, n, from = 0) => Array.from({ length: n }, (_, i) => from + i * ms);

check('Feuerrate: Dauerfeuer aus dem echten Spiel geht komplett durch, auch mit gezerrter Uhr', () => {
  const bus = createBus(), G = createGame({ map, world, bus, weapons: logic, rng: random(2) }), a = G.add({ id: 'a', kind: 'me' }), times = [];
  bus.on('shot', () => times.push(G.time * 1000));
  for (const W of WEAPONS) {
    if (W.melee) continue;
    G.spawn(a, { x: 0, y: 0, z: 0, yaw: 0, fixed: true }); times.length = 0;
    for (let i = 0; i < 128 * 20; i++) G.tick(M.tick, new Map([['a', { f: 0, r: 0, yaw: 0, pitch: 0, fire: true, fireTap: i % 16 === 0, slot: W.slot }]]));
    assert.ok(times.length > 5, W.id);
    // Der Client zieht seine Uhr um bis zu 5 % schneller nach
    for (const k of [1, 1.05, 0.95]) assert.equal(pass(W.slot, times.map((t) => t / k)), times.length, `${W.id} mal ${k}`);
  }
});

check('Feuerrate: fünfmal so schnell wird auf das Erlaubte gekürzt, jede Waffe zählt für sich', () => {
  for (const W of WEAPONS) {
    const list = every(W.rate * 200, 500), secs = list.at(-1) / 1000, n = pass(W.slot, list);
    assert.ok(n <= secs / W.rate / 0.9 + 6 && n >= secs / W.rate, `${W.id}: ${n} statt ${Math.round(secs / W.rate)}`);
  }
  for (const W of WEAPONS) assert.equal(pass(W.slot, every(W.rate * 950, 300)), 300, `${W.id}: Eine Uhr, die 5 % vorgeht, ist noch kein Mogeln`);
  const rate = newRate();
  pass(AR, every(1, 100), rate);
  assert.equal(pass(AR, [101], rate), 0);
  assert.equal(pass(SNIPER, [101], rate), 1);
});

check('Feuerrate: Ein Schuss kann mehrere treffen, aber jeden nur einmal', () => {
  const rate = newRate(), hit = (...to) => to.map((t) => spend(rate, SHOTGUN, 1000, t));
  assert.deepEqual(hit('b', 'c', 'd'), [true, true, true]);
  assert.deepEqual(hit('b', 'b', 'b'), [true, false, false], 'einen zweiten Schuss gibt der Vorrat her, mehr nicht');
  // Vier Raketen, die lange geflogen sind, schlagen im selben Tick ein
  const r = newRate(), many = [];
  for (let i = 0; i < 4; i++) for (const to of ['b', 'c']) many.push(spend(r, ROCKET, 5000, to));
  assert.ok(many.every(Boolean), JSON.stringify(many));
});

check('Feuerrate: Zeiten, die rückwärts laufen oder springen, machen den Eimer nicht kaputt', () => {
  const rate = newRate(), r = random(3);
  for (let i = 0; i < 5000; i++) spend(rate, AR, 1e5 + (r() - 0.5) * 1e5, 'b' + (i % 3));
  assert.ok(rate[AR].left >= 0 && rate[AR].left <= 6 && Number.isFinite(rate[AR].at) && rate[AR].hit.length <= 3);
  assert.equal(pass(AR, every(91, 20, 2e5), rate), 20, 'danach geht es normal weiter');
  assert.ok(pass(AR, every(0, 200).map((_, i) => 5e5 + (i % 2) * 1000)) < 30, 'Hin und her füllt nichts auf');
});

/* --------------------------------------------------------- Zurückspulen */
const probe = (t, x, more) => ({ t, life: 1, x, y: 0, z: 0, vx: 10, vy: 0, vz: 0, yaw: 0, pitch: 0, flags: FLAG.ground | FLAG.alive, slot: 0, ads: 0, hx: 0, hy: 0, hz: 0, nx: 0, ny: 0, nz: 0, hp: 100, ...more });
// Läuft mit 10 m/s nach rechts, eine Probe alle 33 ms, bis zur Zeit t
const runner = (t, from = 0) => { const T = new Track(); for (let q = from; q <= t; q += 33) T.push(probe(q, q / 100)); return T; };
const at = (x, y = 1, z = 0) => ({ x, y, z });

check('Abstand zur Körperbox: innen null, geduckt endet sie tiefer', () => {
  const p = probe(0, 5);
  assert.equal(gap(p, 5.3, 1.7, -0.3), 0);
  assert.ok(Math.abs(gap(p, 7.4, 1, 0) - 2) < 1e-9);
  assert.ok(Math.abs(gap(p, 5, 2.8, 0) - 1) < 1e-9);
  assert.ok(Math.abs(gap({ ...p, flags: FLAG.low }, 5, 2, 0) - 1) < 1e-9);
  assert.ok(Math.abs(gap(p, 5, -2, 0) - 2) < 1e-9);
});

check('Zurückspulen: Es zählt, wo das Ziel zu sehen war, nicht wo es jetzt ist', () => {
  const T = runner(2000);
  assert.equal(miss(at(17), T, 1700, [], world), 0);
  assert.ok(miss(at(17), T, 1980, [], world) > 2);
  assert.ok(miss(at(19.8), T, 1700, [], world) > 2);
  assert.equal(miss(at(500), new Track(), 1700, [], world), 0, 'ohne Verlauf gibt es nichts zu vergleichen');
});

check('Zurückspulen: Wer Geratenes gesehen hat, darf auch darauf schießen', () => {
  // Der Schütze kennt nur Bilder bis 990 ms, danach lief das Ziel bei ihm geradeaus weiter. In Wahrheit hat es kehrtgemacht.
  const T = runner(990);
  for (let t = 1023; t <= 1500; t += 33) T.push(probe(t, 9.9 - (t - 990) / 100, { vx: -10 }));
  const shown = at(9.9 + 1.4);
  assert.ok(miss(shown, T, 1400, [], world) > 4);
  assert.ok(miss(shown, T, 1400, [990], world) < 0.5);
  assert.ok(miss(at(9.9 - 4.1), T, 1400, [990], world) < 0.5, 'die Wahrheit zählt auch weiterhin');
  assert.ok(miss(at(25), T, 1400, [990], world) > 4, 'irgendwo hin schießen zählt nicht');
});

check('Zurückspulen: vor dem Anfang des Verlaufs im Zweifel für den Schützen', () => {
  const T = runner(3000, 1600);
  assert.ok(miss(at(12.1), T, 1200, [], world) < 1);
  assert.ok(miss(at(-9), T, 1200, [], world) > 10);
});

/* -------------------------------------------------------------- Urteil */
// Schütze steht 10 m vor dem Läufer, alles ist in Ordnung, bis ein Fall etwas ändert
function verdict(h = {}, c = {}) {
  return judge({ to: 'b', dmg: 21, head: false, slot: AR, x: 19, y: 1, z: 0.37, dist: 9.6, tags: [], ...h }, {
    S: { f: { alive: true }, deadAt: -1e9 }, T: { f: { alive: true }, spawnAt: 0, track: runner(2000) }, from: probe(1990, 19, { z: 10, vx: 0 }),
    at: 1990, seen: 1900, knew: [], time: 2000, blind: false, rate: newRate(), world, ...c,
  });
}
check('Urteil: jeder Grund, und knapp daneben zählt noch', () => {
  assert.equal(verdict(), '');
  assert.equal(verdict({}, { from: null }), '', 'ohne eigenen Zustand im Zweifel ja');
  // Ziel
  const born = (spawnAt, alive = true) => ({ T: { f: { alive }, spawnAt, track: runner(2000) } });
  assert.equal(verdict({}, { T: undefined }), 'dead');
  assert.equal(verdict({}, born(0, false)), 'dead');
  assert.equal(verdict({}, born(1990)), 'dead', 'das war noch das Leben davor');
  assert.equal(verdict({}, born(1900 + SLACK - 1)), '');
  // Zeit
  for (const seen of [NaN, Infinity, 2000 + SLACK + 1]) assert.equal(verdict({}, { seen }), 'time', String(seen));
  assert.equal(verdict({}, { seen: 1900, time: 1900 + REWIND }), '');
  assert.equal(verdict({}, { seen: 1900, time: 1901 + REWIND }), 'late');
  // Schaden
  assert.equal(verdict({ dmg: 22 }), '');
  assert.equal(verdict({ dmg: 23 }), 'damage');
  assert.equal(verdict({ dmg: 35, head: true }), '');
  assert.equal(verdict({ dmg: 37, head: true }), 'damage');
  assert.equal(verdict({ dmg: 0 }), 'damage');
  // Ort
  assert.equal(verdict({ x: 19 + M.r + 3.9 }), '');
  assert.equal(verdict({ x: 19 + M.r + 4.2 }), 'off');
  // Reichweite
  assert.equal(verdict({ slot: MELEE, dmg: 55 }), 'reach', 'mit der Zange über 10 m');
  assert.equal(verdict({ slot: MELEE, dmg: 110, dist: 2 }, { from: probe(1990, 19, { z: 2.4 }) }), '');
  assert.equal(verdict({ dist: 60 }), 'reach');
  assert.equal(verdict({ slot: ROCKET, dmg: 80, dist: 60 }), '', 'eine Explosion kann überall sein');
  // Rate
  const rate = newRate();
  pass(AR, every(1, 50, 1940), rate);
  assert.equal(verdict({}, { rate }), 'rate');
});

check('Urteil: Wer gerade gestorben ist', () => {
  const dead = (ago, more = {}, h = {}) => verdict(h, { S: { f: { alive: false }, deadAt: 1990 - ago }, ...more });
  assert.equal(dead(-5), '', 'vor dem Tod geschossen, kam nur später an');
  assert.equal(dead(SLACK), '', 'gleichzeitig');
  assert.equal(dead(SLACK + 1), 'ghost');
  assert.equal(dead(400, { blind: true }), '', 'wusste noch nichts davon');
  assert.equal(dead(600, { blind: true }), 'ghost', 'aber nicht ewig');
  assert.equal(dead(1500, {}, { slot: ROCKET, dmg: 80 }), '', 'die Rakete war noch unterwegs');
  assert.equal(dead(5000, {}, { slot: ROCKET, dmg: 80 }), 'ghost');
});

/* -------------------------------------------------------------- Säubern */
// Keine null, wo eine Zahl hingehört, keine Riesen, nichts Unbekanntes
const KEYS = new Set('what v x y z foot speed slot ox oy oz rays nx ny nz n dx dy dz life r t part to dmg head dist tags motif a'.split(' '));
function proper(x, key = '') {
  if (x === null) assert.equal(key, 'foot');
  else if (typeof x === 'number') assert.ok(Math.abs(x) <= 1e6, `${key} ${x}`);
  else if (typeof x === 'string') assert.ok(x.length <= 12, x);
  else if (Array.isArray(x)) { assert.ok(x.length <= 12); x.forEach((y) => proper(y, key)); }
  else if (typeof x === 'object') for (const k of Object.keys(x)) { assert.ok(KEYS.has(k), k); proper(x[k], k); }
  else assert.equal(typeof x, 'boolean', `${key} ${typeof x}`);
}

check('Säubern: Echte Ereignisse aus einer Runde kommen unverändert durch', () => {
  const port = buildMap(), W = new World(port.solids, port.water?.y), nav = buildNav(port, W), rng = random(5), seen = {};
  const missing = () => ['jump', 'land', 'slide', 'shot', 'hit', 'push', 'reload', 'switch', 'boom'].filter((k) => !seen[k]);
  // Welche Waffen sie mögen, würfeln die Bots beim Start. Deshalb kommen neue, bis alles dran war.
  for (let n = 0; n < 2 || (n < 12 && missing().length); n++) {
    const bus = createBus(), G = createGame({ map: port, world: W, bus, weapons: logic, rng }), bots = createBots({ map: port, world: W, nav, rng, weapons: logic.WEAPONS, difficulty: 'schwitzer' }).listen(bus);
    bus.on('*', (d, type) => {
      if (!clean[type]) return;
      const { id, from, ...e } = same(d);
      assert.deepEqual(clean[type](e), e, type);
      seen[type === 'move' ? d.what : type] = true;
    });
    for (const b of bots.fill(8).added) G.spawn(G.add({ id: b.id, name: b.name, kind: 'bot' }));
    for (let i = 0; i < 128 * 15; i++) G.tick(M.tick, bots.update(M.tick, G.fighters, G.time));
  }
  assert.deepEqual(missing(), [], 'kam gar nicht vor');
});

check('Säubern: Müll wirft oder wird sauber', () => {
  const p = { x: 1, y: 2, z: 3 }, good = {
    move: { what: 'jump', v: 0, ...p, foot: 'metal', speed: 9 },
    shot: { slot: 3, ox: 1, oy: 2, oz: 3, rays: [{ ...p, nx: 0, ny: 1, nz: 0, foot: 'wood' }], n: 4, dx: 0, dy: 0, dz: 1, v: 46, life: 3 },
    boom: { slot: 3, n: 4, ...p, r: 5, nx: 0, ny: 1, nz: 0, foot: null }, swing: { slot: 4, t: 0.5 }, reload: { slot: 0, t: 1, part: 'mag' }, switch: { slot: 1, t: 0.3 }, dry: { slot: 0, t: 0 },
    hit: { to: 'bot1', dmg: 20, head: true, slot: 0, ...p, dx: 0, dy: 0, dz: 0, dist: 4, tags: ['noscope'] }, push: { to: 'bot1', ...p },
    sticker: { motif: 'digga', ...p, nx: 0, ny: 0, nz: 1, a: 3.2 },
  };
  const evil = [undefined, null, NaN, Infinity, -Infinity, 1e300, -1e300, -1, 1.5, 99, '', '1', 'x'.repeat(5000), true, [], [[]], {}, { valueOf: 1, toString: 1 }, [1, 2], ['noscope', 'noscope', 'x'], Array(5000).fill({}), Array(9).fill(NaN), { x: 1 }, { x: NaN, y: 1, z: 1 }, JSON.parse('{"__proto__":{"x":1}}'), () => 1, Symbol('x')];
  let thrown = 0, kept = 0;
  for (const [type, d] of Object.entries(good)) {
    assert.deepEqual(clean[type](d), d);
    for (const key of [...Object.keys(d), 'extra', '__proto__', 'id', 'from', 'at']) for (const bad of evil) {
      let e;
      try { e = clean[type]({ ...d, [key]: bad }); } catch { thrown++; continue; }
      kept++; proper(e);
      assert.ok(JSON.stringify(e).length < 1000);
      assert.ok(!('id' in e || 'from' in e || 'at' in e || 'extra' in e));
    }
    for (const bad of evil) { let e; try { e = clean[type](bad); } catch { continue; } proper(e); }
  }
  assert.ok(thrown > 300 && kept > 300);
  assert.equal(({}).x, undefined, 'niemand hat sich an Object vergriffen');
});

check('Säubern: Einzelheiten, an denen Punkte und Leben hängen', () => {
  const h = { to: 'b', dmg: 20, head: false, slot: 0, x: 0, y: 0, z: 0, tags: [] };
  assert.deepEqual(clean.hit({ ...h, tags: ['noscope', 'noscope', 'direct', 'noscope', 'quatsch'] }).tags, ['noscope', 'direct'], 'jeder Zusatz bringt Punkte, also nur einmal');
  assert.deepEqual(clean.hit({ ...h, tags: ['direct', 'airshot'] }).tags, ['direct', 'airshot'], 'in der Reihenfolge stehen sie auch auf dem Bildschirm');
  for (const tags of [null, undefined, 5, 'noscope', {}, [null, ['direct'], {}]]) assert.deepEqual(clean.hit({ ...h, tags }).tags, []);
  for (const dmg of [-1, 401, NaN, '20', null, undefined]) assert.throws(() => clean.hit({ ...h, dmg }), String(dmg));
  for (const to of ['', 5, null, undefined, {}, 'x'.repeat(13)]) assert.throws(() => clean.hit({ ...h, to }), String(to));
  for (const slot of [-1, 5, 1.5, '0', null, undefined]) assert.throws(() => clean.hit({ ...h, slot }), String(slot));
  assert.equal(clean.hit({ ...h, head: 1 }).head, false);
  for (const what of MOVES) assert.equal(clean.move({ what, x: 0, y: 0, z: 0 }).what, what);
  for (const what of ['', 'JUMP', '__proto__', 'constructor', null, 5]) assert.throws(() => clean.move({ what, x: 0, y: 0, z: 0 }));
  assert.throws(() => clean.shot({ slot: 0, ox: 0, oy: 0, oz: 0, rays: Array(13).fill({ x: 0, y: 0, z: 0 }) }));
  assert.throws(() => clean.move({ what: 'jump', x: 0, y: 0, z: 0, speed: -5 }));
  const p = { x: 0, y: 0, z: 0 }, rocket = { slot: 3, ox: 0, oy: 0, oz: 0, rays: [], n: 0, dx: 0, dy: 0, dz: 1, v: 46, life: 3 };
  for (const [type, d, k, lim] of [['move', { what: 'jump', ...p }, 'x', 3000], ['hit', h, 'z', 3000], ['push', { to: 'b', ...p }, 'y', 60], ['boom', { slot: 3, r: 5, ...p }, 'r', 20], ['shot', rocket, 'v', 200]]) {
    assert.equal(clean[type]({ ...d, [k]: lim })[k], lim);
    for (const far of [lim * 1.01, -lim * 1.01]) assert.throws(() => clean[type]({ ...d, [k]: far }), `${type} ${k} ${far}`);
  }
  assert.equal(clean.shot(rocket).life, 3, 'auch Rakete Nummer null fliegt');
  assert.throws(() => clean.boom({ slot: 3, r: 5, n: -1, ...p }), 'Nummer -1 ist der Knall der Kartoffel, der kommt nur vom Match');
  const paper = { motif: 'digga', ...p, nx: 0, ny: 0, nz: 1, a: 0 };
  for (const motif of ['', 'Digga', 'mit leer', 'x'.repeat(13), '__proto__', 'ä', 'a\n', 5, null, undefined, ['digga']]) assert.throws(() => clean.sticker({ ...paper, motif }), String(motif));
  for (const { id } of MOTIFS) assert.equal(clean.sticker({ ...paper, motif: id }).motif, id, 'jedes echte Motiv kommt durch');
  for (const k of Object.keys(paper)) assert.throws(() => clean.sticker({ ...paper, [k]: undefined }), k);
  for (const [k, lim] of [['x', 3000], ['nx', 2], ['a', 7]]) { assert.equal(clean.sticker({ ...paper, [k]: -lim })[k], -lim); assert.throws(() => clean.sticker({ ...paper, [k]: lim * 1.01 }), k); }
});
