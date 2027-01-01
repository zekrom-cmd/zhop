// Scheibenjagd: Plätze auf allen Kampfkarten und die Regeln. node test/scheiben.test.mjs
import { World, makeBrush } from '../js/world.js';
import { M, speedOf } from '../js/move.js';
import { createBus } from '../js/bus.js';
import { createGame } from '../js/game.js';
import { DISC, findDiscs, miss, standsOf, times } from '../js/scheiben.js';
import { navFor } from '../modules/bots/index.js';
import { MAPS } from '../modules/maps/index.js';
import * as logic from '../modules/weapons/logic.js';

let bad = 0;
const ok = (n, c, t = '') => { if (!c) bad++; console.log(c ? 'ok    ' : 'FEHLER', n, t); };
console.error = (...a) => { bad++; console.log('FEHLER', 'Ausnahme in einem Ereignis:', ...a.map(String)); }; // js/bus.js schluckt sie sonst
const far = (a, b, up = 0) => Math.hypot(a.x - b.x, a.y + up - b.y, a.z - b.z), EYE = M.eye;
const at = (p) => `(${[p.x, p.y, p.z].map((v) => v.toFixed(1)).join(', ')})`;
const inp = (o) => ({ f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1, ...o });
const look = (s, T, eye = EYE) => { const dx = T.x - s.x, dy = T.y - s.y - eye, dz = T.z - s.z; return { yaw: Math.atan2(-dx, -dz), pitch: Math.asin(dy / Math.hypot(dx, dy, dz)) }; };

function setup(map, world, { slot = 0, store } = {}) {
  const bus = createBus(), log = [], G = createGame({ map, world, bus, weapons: logic, rules: 'scheiben', rng: () => 0.5, settings: {} });
  for (const type of ['target', 'call', 'boom', 'kill']) bus.on(type, (d) => log.push([type, d]));
  const me = G.add({ id: 'me', name: 'Ich', kind: 'me' }); me.slot = slot; G.restart(0);
  const run = (sec, more = {}) => { for (let i = 0; i < Math.round(sec / M.tick); i++) { G.tick(M.tick, new Map([['me', inp({ yaw: me.yaw, pitch: me.pitch, ...(typeof more === 'function' ? more(i) : more) })]])); me.view.eye = me.s.h < M.tall ? M.eyeLow : M.eye; } };
  const put = (p, v = {}) => Object.assign(me.s, { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, ...v });
  // Einmal hinschauen und abdrücken. off = so viele Radiant daneben
  const shoot = (T, off = 0) => { const a = look(me.s, T); run(M.tick, { ...a, yaw: a.yaw + off, fire: true, fireTap: true }); };
  return { G, S: G.mode.discs, C: () => me.course, bus, me, log, run, put, shoot, of: (type, what) => log.filter(([t, d]) => t === type && (!what || d.what === what)).map(([, d]) => d) };
}

/* ------------------------------------------------- Plätze auf jeder Kampfkarte */
const list = [['kranplatz', () => import('../js/map.js')], ['nacht', () => import('../js/night.js')], ...MAPS.filter((m) => m.mode === 'ffa' && m.id !== 'kranplatz').map((m) => [m.id, m.load])];
for (const [id, load] of list) {
  const { buildMap } = await load(), map = { ...buildMap(), id }, world = new World(map.solids, map.water?.y), nav = await navFor(map, world), t0 = performance.now(), F = findDiscs(map, world), ms = performance.now() - t0;
  ok(`${id}: ${DISC.n} Scheiben gefunden`, F?.list.length === DISC.n, `${ms.toFixed(0)} ms, ${F?.len.toFixed(0)} m kürzester Weg, Gold bis ${F && times(F.len).gold} s`);
  if (!F) continue;
  const again = { ...buildMap(), id }, W2 = new World(again.solids, again.water?.y); await navFor(again, W2);
  ok(`${id}: beim nächsten Mal genau dieselben`, JSON.stringify(findDiscs(again, W2).list) === JSON.stringify(F.list));

  const { P, ways } = standsOf(map, nav), home = ways(0), near = (p) => P.findIndex((q) => q.x === p.x && q.y === p.y && q.z === p.z);
  const inside = [], lost = [], dist = [], ground = [], blind = [], long = [], g = setup(map, world);
  F.list.forEach((T, i) => {
    const k = near(T.from), d = far(T.from, T, EYE), name = `${i + 1} ${T.kind} ${at(T)}`;
    // Rundum 0,55 m Luft, sonst steckt sie in der Wand, wenn sie sich zum Spieler dreht
    if (world.solid(T.x, T.y - 0.55, T.z, 0.4, 1.1)) inside.push(name);
    if (k < 0 || !(home[k] < 1e8)) lost.push(name); // from gehört zum Teil des Netzes, in dem man von überall nach überall kommt
    if (d < DISC.near || d > DISC.far) dist.push(`${name} ${d.toFixed(1)} m`);
    if (world.solid(T.from.x, T.from.y + 0.01, T.from.z, M.r, M.tall) || !world.solid(T.from.x, T.from.y - 0.05, T.from.z, M.r, M.tall) || T.from.y < map.killY || T.from.y + 1.2 < (map.water?.y ?? -1e9)) ground.push(name); // Platz für den Körper und Boden unter den Füßen. Durch flaches Wasser waten geht (Tempelschlucht)
    if (T.way < DISC.way[0] || T.way > DISC.way[1]) long.push(`${name} ${T.way.toFixed(0)} m`);
    // Der Beweis: hinstellen, zielen, ein Schuss aus dem Gewehr
    Object.assign(g.S, { up: [T], n: 0, k: 2 }); g.me.w.bloom = g.me.w.kp = g.me.w.ky = g.me.w.tp = g.me.w.ty = 0; g.me.w.ammo[0] = 32; g.me.w.next[0] = g.me.w.ready = 0;
    g.put({ x: T.from.x, y: T.from.y + 0.01, z: T.from.z }); g.me.ads = 1; g.run(M.tick, { ...look(g.me.s, T), ads: true, fire: true, fireTap: true });
    if (g.S.n !== 1) blind.push(name);
  });
  ok(`${id}: Jede Scheibe ist von ihrem Platz aus mit einem Schuss zu treffen`, !blind.length, blind.join('; '));
  ok(`${id}: Dorthin kommt man zu Fuß und wieder weg`, !lost.length, lost.join('; '));
  ok(`${id}: Der Platz ist ${DISC.near} bis ${DISC.far} m entfernt`, !dist.length, dist.join('; '));
  ok(`${id}: und trocken`, !ground.length, ground.join('; '));
  ok(`${id}: Keine steckt in einem Körper`, !inside.length, inside.join('; '));
  ok(`${id}: Von Scheibe zu Scheibe sind es ${DISC.way.join(' bis ')} m`, !long.length, long.join('; '));
  const lead = F.list.filter((T) => T.lead < 8).length, span = (L, k) => Math.max(...L.map((p) => p[k])) - Math.min(...L.map((p) => p[k])), froms = F.list.map((T) => T.from);
  ok(`${id}: Fast nie sieht man die nächste schon von da, wo man die letzte getroffen hat`, lead <= 3, `${lead} Mal`);
  ok(`${id}: Der Weg führt über die ganze Karte`, span(F.list, 'x') > span(P, 'x') * 0.6 && span(F.list, 'z') > span(P, 'z') * 0.6, `${span(F.list, 'x').toFixed(0)} × ${span(F.list, 'z').toFixed(0)} m`);
  ok(`${id}: auch nach oben`, span(froms, 'y') > 3, `${span(froms, 'y').toFixed(1)} m Unterschied`);
  ok(`${id}: Alle drei Arten kommen vor`, new Set(F.list.map((T) => T.kind)).size === 3);
}

/* ----------------------------------------------------------- Regeln im Kasten */
const box = (x0, y0, z0, x1, y1, z1) => makeBrush([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], { foot: 'stone' });
// Platz mit einer Mauer bei z = -30, davor eine Reihe Scheiben. Die sechste (x = 25) hängt hinter einem Pfeiler
const spots = Array.from({ length: DISC.n }, (_, i) => ({ x: -25 + (i % 10) * 10, y: 1.62 + (i > 9 ? 2 : 0), z: -29, kind: 'wand', nx: 0, nz: 1, from: { x: 0, y: 0, z: -10 }, way: 30 }));
function yard() {
  const solids = [box(-60, -1, -60, 80, 0, 60), box(-60, 0, -31, 80, 12, -30), box(23, 0, -27, 27, 12, -26)];
  return { id: 'hof' + Math.random(), solids, pads: [], spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 40, y: 0, z: 30, yaw: 0 }], killY: -4, water: { y: -2 }, min: [-60, -5, -60], max: [80, 12, 60], discs: { start: { x: 0, y: 0, z: 0, yaw: 0, fixed: true }, list: spots, len: 300, id: 7 } };
}
const fresh = (o) => { const map = yard(); return setup(map, new World(map.solids, -2), o); };
{
  const { S, C, me, run, put, shoot, of } = fresh(), [a, b, c, d] = spots;
  run(1, { yaw: 0.6, pitch: 0.2 });
  ok('Umschauen kostet keine Zeit', C().t0 === null && C().home && S.n === 0);
  run(0.1, { f: 1 }); ok('Mit dem ersten Schritt läuft die Uhr', C().t0 !== null && !C().home);
  put({ x: a.x, y: 0, z: -10 }); run(0.1); shoot(a);
  ok('Treffer zählt, die nächste ist dran', S.n === 1 && S.up[0] === b && S.up[1] === c && of('target', 'hit')[0].x === a.x && of('target', 'hit')[0].n === 1 && of('target', 'next')[0].x === b.x, JSON.stringify(of('target')));
  run(1); put({ x: c.x, y: 0, z: -10 }); run(0.05); shoot(c);
  ok('Die blasse zuerst getroffen: zählt, und die übernächste rückt nach', S.n === 2 && S.up[0] === b && S.up[1] === d && of('target', 'next').length === 1);
  run(1); put({ x: d.x + 10, y: 0, z: -10 }); run(0.05); shoot(spots[4]); ok('Eine, die noch nicht dran ist, zählt nicht', S.n === 2);
  run(1); put({ x: b.x, y: 0, z: -10 }); run(0.05); shoot(b, Math.atan(0.8 / 19)); const beside = S.n; run(1); shoot(b, Math.atan(0.35 / 19)); ok('0,8 m daneben ist daneben, 0,35 m ist getroffen', beside === 2 && S.n === 3 && !of('target', 'hit').at(-1).bull, `${beside}, ${S.n}`);
}
{ // Eine Wand davor zählt
  const { S, run, put, shoot } = fresh(), T = spots[5];
  S.up = [T]; put({ x: T.x, y: 0, z: -10 }); run(0.05); shoot(T); const blocked = S.n; run(1); put({ x: T.x + 12, y: 0, z: -20 }); run(0.05); shoot(T);
  ok('Hinter dem Pfeiler ist sie sicher, daneben vorbei nicht', blocked === 0 && S.n === 1, `${blocked}, ${S.n}`);
  ok('Der Strahl zählt nur bis zu seinem Ende', miss(T, T.x, T.y, -10, T.x, T.y, -26) === Infinity && miss(T, T.x, T.y, -10, T.x, T.y, -30) < 1e-9 && miss(T, T.x, T.y, -10, T.x, T.y, 5) === Infinity);
}
{ // Gutschriften
  const time = (go) => { const g = fresh(); g.put({ x: spots[0].x, y: 0, z: -10 }); g.run(0.05); const t = go(g), d = g.of('target', 'hit')[0]; return { gain: +(g.C().t0 - t).toFixed(3), d }; };
  const start = (g) => { g.run(1.5, { fire: false }); g.C().t0 = g.G.time - 5; g.C().home = false; return g.C().t0; };
  const bull = time((g) => { const t = start(g); g.shoot(spots[0], 0); return t; });
  // Aus der Hüfte streut das Gewehr 0,55 Grad, auf 19 m sind das 0,18 m: Die Mitte kann, muss aber nicht
  ok('Im Stehen gibt es höchstens die Mitte', !bull.d.air && Math.abs(bull.gain - (bull.d.bull ? DISC.mid : 0)) < 1e-6, JSON.stringify(bull));
  const air = time((g) => { const t = start(g); g.put({ x: spots[0].x, y: 1.5, z: -10 }, { vy: 2 }); g.me.s.ground = false; g.shoot({ ...spots[0], x: spots[0].x + 0.35 }, 0); return t; });
  ok('In der Luft 0,3 s', air.d.air && Math.abs(air.gain - DISC.air) < 1e-6, JSON.stringify(air));
  const fast = time((g) => { const t = start(g); g.put({ x: spots[0].x, y: 0, z: -14 }, { vz: -14 }); g.shoot({ ...spots[0], x: spots[0].x + 0.35 }, 0); return t; });
  ok('Und mit 50 km/h am Boden auch', fast.d?.air && Math.abs(fast.gain - DISC.air) < 1e-6, JSON.stringify(fast));
}
{ // Jede Waffe
  for (const [slot, name, from] of [[1, 'Schrotflinte', -20], [2, 'Scharfschützengewehr', -10]]) {
    const g = fresh({ slot }), T = spots[0]; g.put({ x: T.x, y: 0, z: from }); g.run(1.2, { ads: true, ...look(g.me.s, T) }); g.run(0.1, { ads: true, fire: true, fireTap: true, ...look(g.me.s, T) });
    ok(`${name}: ein Schuss reicht`, g.S.n === 1);
  }
  const g = fresh({ slot: 3 }), T = { ...spots[0], z: -20 }; g.S.up = [T, spots[1]]; g.put({ x: T.x, y: 0, z: -2 }); g.run(0.6); g.shoot(T); g.run(0.2); const early = g.S.n; g.run(0.35);
  ok('Rakete: trifft im Flug und platzt an der Scheibe', early === 0 && g.S.n === 1 && far(g.of('boom')[0] ?? {}, T) < 1.2 && g.of('target', 'hit')[0].bull, JSON.stringify(g.of('boom')[0]));
  g.S.up = [spots[1]]; g.put({ x: 0, y: 0, z: -12 }); g.run(1.2); g.shoot({ x: spots[1].x + 2.4, y: 1.6, z: -30 }); g.run(0.8); ok('Rakete: Der Knall daneben reicht auch, eine Mitte ist das nicht', g.S.n === 2 && !g.of('target', 'hit')[1].bull);
  g.S.up = [spots[5]]; g.put({ x: 25, y: 0, z: -12 }); g.run(1.2); g.shoot({ x: 25, y: 1.6, z: -26 }); g.run(0.8); ok('Aber nicht durch den Pfeiler', g.S.n === 2 && g.of('boom').length === 3);
  const z = fresh({ slot: 4 }), Z = spots[2]; Object.assign(z.S, { up: [Z], k: 10 }); z.put({ x: Z.x - 9, y: 0, z: -27.6 }); z.run(0.4);
  z.run(1.1, (i) => ({ f: 1, yaw: -Math.PI / 2, fire: z.me.s.x > Z.x - 3.4, fireTap: false })); ok('Rohrzange: im Vorbeirennen', z.S.n === 1 && z.me.s.x > Z.x - 3, `${z.S.n}, noch ${(Z.x - z.me.s.x).toFixed(1)} m`);
  const q = fresh({ slot: 4 }); q.S.up = [Z]; q.put({ x: Z.x, y: 0, z: -22 }); q.run(0.4); q.run(0.5, { fire: true }); ok('Aus sieben Metern nicht', q.S.n === 0);
}
{ // Ganze Runde: Zeit, Medaille, Bestzeit, Zwischenzeiten, noch mal
  const map = yard(), world = new World(map.solids, -2), key = {}; map.id = 'runde';
  const round = (wait) => {
    const g = setup(map, world); g.run(0.1, { f: 1 });
    for (let i = 0; i < DISC.n; i++) { const T = g.S.up[0], x = T.x + (T === spots[5] || T === spots[15] ? 18 : 0); g.put({ x, y: 0, z: -16 }); g.run(wait); g.me.w.ammo[0] = 32; g.me.w.bloom = g.me.w.kp = g.me.w.ky = g.me.w.tp = g.me.w.ty = 0; g.shoot(T); }
    return g;
  };
  const A = round(1), last = A.S.last, done = A.of('target', 'done')[0];
  ok('Nach der letzten steht die Uhr', A.S.n === DISC.n && !A.S.up.length && A.C().t0 === null && !A.C().home && A.C().time === last.time, `${last?.time.toFixed(2)} s`);
  ok('Zeit und Medaille stehen im Ereignis', done?.time === last.time && done.medal === 'gold' && done.record && A.of('target', 'hit').length === DISC.n && A.of('target', 'next').length === DISC.n - 1);
  ok('Drei Zwischenzeiten, nach 5, 10 und 15', A.S.best.marks.length === 3 && A.S.best.marks.every((v, i, l) => !i || v > l[i - 1]), A.S.best.marks.map((v) => v.toFixed(1)).join());
  A.run(3); ok('Danach läuft nichts weiter', A.S.last === last && A.G.match.phase === 'play');
  const B = round(1.2); ok('Die Bestzeit ist gespeichert', B.C().best === last.time && !B.S.last.record && B.S.best.time === last.time, `${B.S.last.time.toFixed(2)} gegen ${B.C().best?.toFixed(2)}`);
  ok('Rückstand bei jeder fünften', B.of('call').filter((d) => d.tone === 'nach' && d.big.startsWith('+')).length === 3, B.of('call').map((d) => d.big).join(' | '));
  const D = round(0.8); ok('Schneller: neue Bestzeit', D.S.last.record && D.S.last.old === last.time && D.of('call').at(-1).tone === 'vor' && D.of('call').some((d) => d.tone === 'vor' && d.big.startsWith('−')) && D.S.last.was.join() === [...A.S.best.marks, last.time].join() && D.S.last.marks.at(-1) === D.S.last.time, D.of('call').at(-1).small);
  D.G.backToCheckpoint(D.me, true); D.run(0.1); ok('R: wieder am Start, alles auf null', D.S.n === 0 && D.S.up[0] === spots[0] && !D.S.last && D.C().t0 === null && D.C().home && far(D.me.s, map.discs.start) < 0.1);
  D.run(0.2, { f: 1 }); const t0 = D.C().t0; D.G.backToCheckpoint(D.me); ok('R unterwegs nur kurz gedrückt: nichts passiert, die Waffe lädt nach', t0 !== null && D.C().t0 === t0);
  const E = (() => { const m = yard(); m.id = 'runde'; m.discs.id = 8; return setup(m, new World(m.solids, -2)); })(); ok('Andere Plätze: Die alte Bestzeit gilt nicht mehr', E.S.best === null && E.C().best === null);
}
{ // Sturz ins Wasser, Ende
  const g = fresh(); g.run(0.1, { f: 1 }); const t0 = g.C().t0; g.put({ x: 90, y: -1, z: 30 }); g.run(0.6); const wet = g.of('kill').length; g.run(0.6);
  ok('Ins Wasser gefallen: gleich weiter am nächsten Startpunkt, die Uhr läuft', wet === 1 && g.me.alive && far(g.me.s, { x: 40, y: 0, z: 30 }) < 0.1 && g.C().t0 === t0);
  g.G.dispose(); const n = g.of('target').length; g.put({ x: spots[0].x, y: 0, z: -10 }); g.shoot(spots[0]); ok('Nach dem Spiel hört keiner mehr zu', g.of('target').length === n);
  const m = yard(); delete m.discs; m.spawns = [{ x: 0, y: 0, z: 0, yaw: 0 }, { x: 30, y: 0, z: 10, yaw: 0 }, { x: -30, y: 0, z: 10, yaw: 0 }, { x: 0, y: 0, z: 40, yaw: 0 }];
  const e = setup(m, new World(m.solids, -2)); ok('Ohne Wegenetz reichen die Startpunkte', e.S.list.length === DISC.n && e.S.up.length === 2, e.S.list.length); e.run(1);
}
console.log(bad ? `\n${bad} Fehler` : '\nalles grün');
process.exit(bad ? 1 : 0);
