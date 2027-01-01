// Prüft die Schnittstelle nach außen: node --test modules/bots/test/index.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createBus } from '../../../js/bus.js';
import { M, newState } from '../../../js/move.js';
import { createBots, DIFFICULTIES, NAVS, navFor } from '../index.js';
import { NAMES } from '../names.js';
import { createRng } from '../core.js';
import { loadNav } from '../nav.js';
import { loadMap, navOf, worldOf } from './arena.mjs';
import { Run } from './fuzz.mjs';
import { realMaps } from './worlds.mjs';

const map = await loadMap(), nav = await navOf(map);
const make = (o = {}) => createBots({ map, world: worldOf(map), rng: 3, nav, onError() {}, ...o });
const fighter = (p, more = {}) => ({ id: p.id, name: p.name, kind: 'bot', s: newState(map.spawns[0].x, 0, map.spawns[0].z), yaw: 0, pitch: 0, hp: 100, alive: true, slot: 0, protect: 0, score: 0, kills: 0, ...more });
const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;

test('Namen: 60, einmalig, höchstens 14 Zeichen', () => {
  assert.ok(NAMES.length >= 60);
  assert.equal(new Set(NAMES.map((n) => n.toLowerCase())).size, NAMES.length);
  for (const n of NAMES) assert.ok([...n].length >= 4 && [...n].length <= 14 && n === n.trim(), n);
});

test('DIFFICULTIES: vier Stufen und auto, alle mit Name und Info', () => {
  assert.deepEqual(DIFFICULTIES.map((d) => d.id), ['chillig', 'normal', 'schwitzer', 'gottlos', 'auto']);
  for (const d of DIFFICULTIES) assert.ok(d.name && d.info && d.s >= 0 && d.s <= 1);
});

test('add: eigene id und Name, sonst freie, nie doppelt', () => {
  const B = make(), seen = new Set();
  assert.equal(B.add({ id: 'bot1', name: 'Chef' }).name, 'Chef');
  for (let i = 0; i < 80; i++) { const p = B.add(); assert.ok(!seen.has(p.name) && !seen.has(p.id)); seen.add(p.name); seen.add(p.id); assert.notEqual(p.id, 'bot1'); }
  assert.equal(B.size, 81);
});

test('Stufen: leicht gemischt, im Schnitt richtig, auch nach Kommen und Gehen', () => {
  for (const d of DIFFICULTIES) {
    const B = make({ difficulty: d.id }), r = createRng(5);
    B.fill(9);
    for (let i = 0; i < 40; i++) { B.remove(r.pick([...B.bots.keys()])); B.fill(9); }
    const l = [...B.bots.values()].map((b) => b.level);
    assert.ok(Math.abs(mean(l) - d.s) < 0.035, `${d.id}: ${mean(l)}`);
    assert.ok(Math.max(...l) - Math.min(...l) > ({ chillig: 0.05, gottlos: 0.05, auto: 0.3 }[d.id] ?? 0.1), d.id); // an den Enden der Skala ist weniger Platz
  }
});

test('fill: Tote zuerst, dann der schlechteste, Namen nie wie ein Mensch', () => {
  const B = make(), { added } = B.fill(6), list = added.map((p, i) => fighter(p, { score: 100 * i }));
  B.update(M.tick, list, 1);
  list[4].alive = false;
  assert.deepEqual(B.fill(4).removed, [list[4].id, list[0].id]);
  assert.deepEqual(B.fill(3, { worst: (id) => -list.find((f) => f.id === id).score }).removed, [list[5].id]);
  // Ein Mensch kommt und heißt wie ein Bot: Dieser Bot geht, auch wenn sonst alle bleiben dürfen
  const me = fighter({ id: 'me', name: ` ${list[2].name.toUpperCase()} ` }, { kind: 'me' }), now = [...list.filter((f) => B.bots.has(f.id)), me];
  const R = B.fill(3, { fighters: now });
  assert.deepEqual(R.removed, [list[2].id]);
  assert.equal(R.added.length, 1);
  assert.notEqual(R.added[0].name, list[2].name);
  assert.equal(B.fill(-3).removed.length, 3);
  assert.equal(B.fill(NaN).added.length, 0);
  // Alle Namen, die Menschen schon haben, sind tabu
  const humans = NAMES.slice(0, 55).map((name, i) => fighter({ id: `h${i}`, name }, { kind: 'net' })), C = make().fill(12, { fighters: humans });
  for (const p of C.added) assert.ok(!humans.some((h) => h.name === p.name), p.name);
  assert.equal(new Set(C.added.map((p) => p.name)).size, 12);
});

test('auto: Kills der Menschen machen Bots stärker, Tode schwächer, Zuschauer zählen nicht', () => {
  const B = make({ difficulty: 'auto' }), { added } = B.fill(4), list = added.map((p) => fighter(p)), me = fighter({ id: 'me', name: 'Du' }, { kind: 'me' });
  list.push(me);
  let t = 1;
  const go = (x) => { me.s.x = x; for (let i = 0; i < 4; i++) B.update(M.tick, list, t += M.tick); };
  go(0); go(5);
  const at = B.level;
  B.onKill(list[0].id, 'me'); assert.ok(B.level > at);
  for (let i = 0; i < 3; i++) B.onKill('me', list[1].id);
  const low = B.level; assert.ok(low < at);
  B.onKill(list[0].id, list[1].id); B.onKill('me', null); B.onKill('me', 'me'); B.onKill('weg', 'auch'); assert.equal(B.level, low);
  me.alive = false; go(5); me.alive = true; go(5); B.onKill('me', list[0].id); assert.equal(B.level, low, 'wer nur dasteht, zählt nicht');
  // Nächste Runde: Stand mitnehmen
  assert.ok(Math.abs(make({ difficulty: 'auto', level: B.level }).level - low) < 1e-9);
});

test('Rundenende: niemand schießt, alle machen etwas, danach geht es weiter', () => {
  const R = new Run({ map, seed: 4, nav, levels: Array(8).fill('normal') }).run(5);
  R.bus.emit('match', { phase: 'end', left: 0 }); R.game.match.phase = 'end';
  const busy = new Map(R.list.map((f) => [f.id, { jump: 0, slide: 0, turn: 0, from: null }]));
  R.run(1.5);
  R.run(8, () => { for (const f of R.list) { const i = f.inp, b = busy.get(f.id); if (!i || !f.alive) continue; assert.ok(!i.fire && !i.fireTap); b.from ??= [f.s.x, f.s.z, f.alive]; b.jump += i.jumpTap; b.slide += i.slide; b.turn += Math.abs(f.yaw - (b.yaw ?? f.yaw)); b.yaw = f.yaw; } });
  for (const f of R.list) { const b = busy.get(f.id); if (!f.alive) continue; assert.ok(b.jump + b.slide > 0 || b.turn > 0.5, `${f.name} steht nur da`); assert.ok(Math.hypot(f.s.x - b.from[0], f.s.z - b.from[1]) < 6, `${f.name} läuft weg`); }
  R.game.restart(0);
  const kills = R.stat.kills; R.run(25);
  assert.ok(R.stat.kills > kills); assert.deepEqual(R.bots.errors, []);
});

test('Bus: Bots hören mit, nach close() nicht mehr', () => {
  const bus = createBus(), B = make().listen(bus), a = fighter(B.add()), b = fighter(B.add(), { s: newState(map.spawns[0].x + 3, 0, map.spawns[0].z) });
  for (let i = 1; i < 40; i++) B.update(M.tick, [a, b], i * M.tick);
  const heard = () => { const c = B.bots.get(a.id).senses.list.get(b.id); return c?.shotT ?? -1; };
  bus.emit('shot', { id: b.id, ox: b.s.x, oy: 1.5, oz: b.s.z });
  const t = heard();
  assert.ok(t > 0);
  // Raketen: fliegen ab shot, bis boom mit derselben Nummer kommt oder ihre Zeit um ist
  const air = () => B.bots.get(a.id).env.rockets.map((r) => r.n), fire = (n, life) => bus.emit('shot', { id: b.id, slot: 3, n, ox: 0, oy: 1.5, oz: 0, dx: 1, dy: 0, dz: 0, v: 46, life, rays: [] });
  fire(1, 3); fire(2, 3); fire(3, 0.1); bus.emit('shot', { id: b.id, slot: 3, n: 4, ox: NaN, oy: 0, oz: 0, v: 46 });
  assert.deepEqual(air(), [1, 2, 3]);
  bus.emit('boom', { id: b.id, n: 2, x: 9, y: 0, z: 0, r: 4 }); assert.deepEqual(air(), [1, 3]);
  for (let i = 40; i < 60; i++) B.update(M.tick, [a, b], i * M.tick);
  assert.deepEqual(air(), [1]);
  B.close();
  for (let i = 60; i < 80; i++) B.update(M.tick, [a, b], i * M.tick);
  bus.emit('shot', { id: b.id, ox: b.s.x, oy: 1.5, oz: b.s.z }); bus.emit('match', { phase: 'end' });
  assert.equal(heard(), t);
});

// So kommt eine vorberechnete Datei an: als Import, der irgendwann fertig ist
const tricks = (n) => n.edges.flat().filter((e) => e.style > 0).length;
const pause = () => new Promise((r) => setTimeout(r, 20));
const under = async (id, load, fn) => { NAVS[id] = load; try { await fn({ map: { ...map, id }, world: worldOf(map), rng: 1, onError() {} }); } finally { delete NAVS[id]; } };

test('Netz: die vorberechnete Datei passt noch zur Karte', async () => {
  assert.ok(loadNav(map, worldOf(map), await NAVS[map.id]()), 'veraltet, neu rechnen mit: node modules/bots/tools/bake.mjs');
});

test('Netz: übergeben, nachgeladen, veraltet oder gar nicht da', async () => {
  const file = nav.save(), stale = { ...file, hash: 1 }, many = tricks(nav);
  assert.ok(many > 100);
  assert.ok(make({ nav: file }).ready && tricks(make({ nav: file }).nav) === many);
  // Kommt von selbst nach
  await under('da', async () => ({ default: file }), async (o) => {
    const B = createBots(o); assert.ok(!B.ready); B.update(M.tick, []);
    await pause(); B.update(M.tick, []); B.prepare();
    assert.equal(tricks(B.nav), many);
  });
  // Passt nicht mehr: neu gebaut, Tricks ziehen um. Direkt übergeben geht auch
  await under('alt', async () => ({ default: stale }), async (o) => {
    for (const B of [createBots(o), createBots({ ...o, world: worldOf(map), nav: stale })]) { await pause(); B.prepare(); assert.ok(tricks(B.nav) > many * 0.9, `${tricks(B.nav)} von ${many}`); }
  });
  // Lahme Leitung: Die Bots haben schon ein eigenes Netz, die Tricks kommen trotzdem noch dazu
  let come;
  await under('lahm', () => new Promise((r) => { come = r; }), async (o) => {
    const B = createBots(o).prepare(), list = B.fill(2).added.map((p) => fighter(p)), own = B.nav;
    assert.equal(tricks(own), 0);
    come(file); await pause();
    for (let i = 0; i < 90; i++) B.update(M.tick, list);
    assert.equal(tricks(B.nav), many); assert.deepEqual(B.errors, []);
    for (const b of B.bots.values()) assert.equal(b.nav, B.nav);
  });
  // Datei kaputt: Fehler melden, selbst bauen
  await under('kaputt', async () => ({ default: { ...file, data: '!'.repeat(file.size) } }), async (o) => {
    const B = createBots(o); await pause(); B.prepare();
    assert.deepEqual([...B.nav.own], [...nav.own]); assert.equal(B.errors.length, 1);
  });
  // Leitung weg
  await under('weg', () => Promise.reject(new Error('offline')), async (o) => { const B = createBots(o); B.fill(1); await pause(); B.update(M.tick, []); assert.ok(o.world.botJob); assert.equal(B.prepare().nav.n, nav.n); });
});

test('Netz: navFor gibt Server und Ladebildschirm das fertige Netz, mit Tricks, wenn es eine Datei gibt', async () => {
  const file = nav.save();
  await under('server', async () => ({ default: file }), async ({ map: m, world }) => {
    const n = await navFor(m, world);
    assert.equal(tricks(n), tricks(nav)); assert.ok(n.legs);
    for (const B of [createBots({ map: m, world }), createBots({ map: m, world: worldOf(map), nav: n })]) assert.ok(B.ready && B.nav === n);
  });
  await under('weg', () => Promise.reject(new Error('offline')), async ({ map: m, world }) => assert.equal((await navFor(m, world)).n, nav.n));
  assert.equal((await navFor({ ...map, id: 'nirgends' }, worldOf(map))).n, nav.n);
});

test('Netz: ohne Datei in Portionen, die nächste Runde auf derselben Welt hat es gleich', () => {
  const world = worldOf(map), B = createBots({ map: { ...map, id: 'neu' }, world, rng: 1 }), list = B.fill(3).added.map((p) => fighter(p));
  let n = 0;
  while (!B.ready && n < 5000) { B.update(M.tick, list); n++; }
  assert.ok(B.ready && n > 50, `${n} Ticks`);
  assert.equal(B.nav.nodes.length, nav.nodes.length); assert.deepEqual([...B.nav.own], [...nav.own]);
  // Alle drei ziehen um, aber nicht im selben Tick
  for (const want of [1, 2, 3, 3]) { B.update(M.tick, list); assert.equal([...B.bots.values()].filter((b) => b.nav === B.nav).length, want); }
  const next = createBots({ map, world, rng: 1 });
  assert.ok(next.ready && next.nav === B.nav);
  // Zwei Runden bauen gleichzeitig an derselben Welt
  const w = worldOf(map), two = [1, 2].map((rng) => createBots({ map: { ...map, id: 'neu' }, world: w, rng }));
  for (n = 0; n < 9; n++) two[0].update(M.tick, []);
  assert.ok(!w.botJob, 'ohne Bots braucht niemand ein Netz');
  for (const b of two) b.fill(1);
  for (n = 0; n < 5000 && !(two[0].ready && two[1].ready); n++) for (const b of two) b.update(M.tick, []);
  assert.ok(two[0].ready && two[1].ready && two[0].nav === two[1].nav); assert.deepEqual([...two[0].errors, ...two[1].errors], []);
});

test('Brandmauer: ein kaputter Bot stört die anderen nicht und erholt sich', () => {
  const R = new Run({ map, seed: 2, nav, levels: ['normal', 'normal', 'normal'] }).run(2), id = R.list[0].id, b = R.bots.bots.get(id), go = b.brain.update;
  let n = 0;
  b.brain.update = function (...a) { if (n++ < 2) throw new Error('Sabotage'); return go.apply(this, a); };
  R.list[0].yaw = 40; // Startpunkte dürfen jeden Winkel haben, raus kommt trotzdem nur -π..π
  R.run(3);
  assert.equal(R.bots.errors.length, 1); assert.equal(R.bots.errors[0].n, 2);
  assert.equal(R.bots.bots.get(id).live, R.list[0].alive); assert.deepEqual(R.problems, []);
  for (const bad of [{ id: 'x' }, { id: 'y', s: null }, null, { id: 'z', kind: 'net', s: { x: NaN, y: 0, z: 0, vx: 0, vy: 0, vz: 0 } }]) assert.ok(R.bots.update(M.tick, [...R.list, bad], R.time + M.tick).size >= 3);
});

test('Regeln im Quelltext: kein Zustand auf Modulebene, keine fremden Importe, keine Uhr, kein Zufall, kein DOM', () => {
  const dir = new URL('../', import.meta.url);
  assert.deepEqual(readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile() && !/\.(js|md)$/.test(f.name)).map((f) => f.name), [], 'liegt nur aus Versehen hier');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const code = readFileSync(new URL(file, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1');
    const bad = code.match(/Math\.random|performance\.|\bDate\b|setTimeout|setInterval|\bdocument\b|\bwindow\b|\bprocess\b|console\.(?!error)/g) ?? [];
    assert.deepEqual(bad, [], file);
    assert.deepEqual(code.match(/^(let|var)\s.*$/gm) ?? [], [], `${file}: veränderlicher Zustand auf Modulebene`);
    for (const [, from] of code.matchAll(/(?:from|import)\s*\(?'([^']+)'/g)) assert.match(from, /^(\.\/[\w./-]+|\.\.\/\.\.\/js\/(move|world|math|hit)\.js)$/, file);
  }
});

// Ein Worker hat weder Fenster noch process. Alles, was ein Bot trotzdem anfasst, fällt hier auf.
test('Server: läuft ohne DOM, ohne Uhr und ohne fremden Zufall', () => {
  const names = ['document', 'window', 'navigator', 'performance', 'process', 'Date', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'localStorage', 'fetch', 'Buffer'];
  const old = names.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]), used = new Set(), random = Math.random;
  const alone = (fn) => (...a) => {
    for (const k of names) Object.defineProperty(globalThis, k, { configurable: true, get() { used.add(k); } });
    Math.random = () => { used.add('Math.random'); return 0.5; };
    try { return fn(...a); } finally { for (const [k, d] of old) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; Math.random = random; }
  };
  const R = new Run({ map, seed: 9, nav, levels: ['chillig', 'normal', 'schwitzer', 'gottlos', 'auto', 'auto'], nets: 2, netMode: 'takt', options: { difficulty: 'auto' } });
  for (const k of ['update', 'add', 'remove', 'fill', 'setPhase', 'onSound', 'onDamage', 'onKill']) R.bots[k] = alone(R.bots[k]);
  R.run(15); R.leave(R.list[0].id); R.join('auto'); R.bots.setPhase('end'); R.run(3);
  alone(() => createBots({ map, world: worldOf(map), rng: 1, weapons: [] }).prepare())();
  assert.deepEqual([...used], []); assert.deepEqual(R.bots.errors, []);
});

// Der Online-Server lädt Regeln, Spielarten, Waffenlogik, Karten und Bots. Alles, was daran hängt, muss ohne three und ohne Browser auskommen.
test('Server: Regeln, Spielarten und Karten ohne three, DOM und neuen Zustand auf Modulebene', () => {
  const root = new URL('../../../', import.meta.url), todo = ['js/game.js', 'js/map.js', 'js/night.js', 'modules/weapons/logic.js', 'modules/bots/index.js', 'modules/maps/index.js'], seen = new Set(), odd = [];
  const known = { 'js/modes.js': ['scoped'], 'js/sonder.js': ['last'] }; // scoped ändert nur einen Hinweistext, last merkt sich die letzten Regeln über mehrere Spiele (dem Hauptcode gemeldet)
  while (todo.length) {
    const file = todo.pop();
    // Licht, Vorläufer und Netze sind reine Daten. tips.js hängt nur wegen keyName an modes.js und fasst den Browser erst beim Aufruf an.
    if (seen.has(file) || /\.(bake|ghost|nav)\.js$/.test(file) || file === 'js/tips.js' || !existsSync(new URL(file, root))) continue;
    seen.add(file);
    const code = readFileSync(new URL(file, root), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"])\/\/.*$/gm, '$1');
    for (const w of code.match(/\b(document|window|localStorage|navigator|requestAnimationFrame)\b\s*[.([]/g) ?? []) odd.push(`${file}: ${w}`);
    for (const [, name] of code.matchAll(/^(?:let|var)\s+(\w+)/gm)) if (!known[file]?.includes(name)) odd.push(`${file}: let ${name}`);
    for (const [, from] of code.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*'([^']+)'/g)) { if (!from.startsWith('.') || /vendor|three/.test(from)) odd.push(`${file}: ${from}`); else todo.push(new URL(from, new URL(file, root)).href.slice(root.href.length)); }
  }
  assert.deepEqual(odd, []); assert.ok(seen.size > 20, `${seen.size} Dateien`);
});

test('Server: zwei Matches auf verschiedenen Karten stören sich nicht, gleicher Seed gibt dasselbe Match, auch in der Sonderschicht', async () => {
  const other = (await realMaps('tempel'))[0] ?? (await realMaps()).at(-1), navs = [nav, await navFor(other, worldOf(other))];
  const make = (i, ids) => { const R = new Run({ map: i ? other : map, nav: navs[i], seed: 3 + i, levels: ['chillig', 'normal', 'schwitzer', 'gottlos'], nets: 1, rules: ids ? 'sonder' : 'ffa' }); R.game.restart(0); if (ids) R.game.mode.apply?.(ids); return R; };
  const trace = (...L) => { const h = L.map(() => []); for (let i = 0; i < 6 / M.tick; i++) L.forEach((R, k) => { R.step(); if (i % 64 === 0) h[k].push(R.hash()); }); assert.deepEqual(L.flatMap((R) => R.bots.errors), []); return h; };
  for (const [a, b] of [[null, null], [['tempo'], ['haken', 'raketen']], [['dick', 'zwerge'], ['durst']], [['flipper'], ['haken', 'glas']]]) {
    const one = [...trace(make(0, a)), ...trace(make(1, b))];
    assert.deepEqual(trace(make(0, a), make(1, b)), one, `${a ?? 'ffa'} neben ${b ?? 'ffa'}`);
  }
});

test('Sonderschicht: gleicher Seed zieht dieselbe Regel, egal was vorher im Prozess lief', () => {
  const ids = () => { const R = new Run({ map, nav, seed: 5, rules: 'sonder' }); R.game.restart(0); return R.game.twist?.ids.join(); };
  assert.equal(new Set([ids(), ids(), ids()]).size, 1);
});
