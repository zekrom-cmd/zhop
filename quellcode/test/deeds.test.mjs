// Stempelkarte: zählt sie richtig, und nur einmal? Aufruf: node test/deeds.test.mjs
import { createBus } from '../js/bus.js';
import { createDeeds, DEEDS } from '../js/deeds.js';
import { TAGS, createGame } from '../js/game.js';
import { M, newState } from '../js/move.js';
import { World, makeBrush } from '../js/world.js';
import * as logic from '../modules/weapons/logic.js';

let bad = 0;
const ok = (n, c, t = '') => { console.log(c ? 'ok    ' : 'FEHLER', n, t); if (!c) bad++; };
console.error = (...a) => { bad++; console.log('FEHLER', 'Ausnahme in einem Ereignis:', ...a.map(String)); }; // js/bus.js schluckt sie sonst
const mem = new Map(), store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
const bus = createBus(), me = { id: 'me', alive: true, score: 0, s: newState(0, 0, 0), run: { walls: 0, skims: 0 } }, fighters = [me, ...Array.from({ length: 7 }, (_, i) => ({ id: 'b' + i, score: i * 100 }))];
let time = 10, level = 'normal', rules = 'ffa';
const make = () => createDeeds({ bus, store, info: () => ({ me, fighters, level, time, rules }) });
let D = make();
const got = []; bus.on('deed', (d) => got.push(d.id));
const kill = (tags = [], more = {}) => bus.emit('kill', { from: 'me', to: 'b1', tags, streak: 1, mult: 1, points: 100, ...more });

ok('Jeder Auftrag hat alles, was die Karte braucht', DEEDS.every((d) => d.id && d.group && d.name && d.text && d.need > 0) && new Set(DEEDS.map((d) => d.id)).size === DEEDS.length, `${DEEDS.length} Aufträge`);
for (const t of ['head', 'faster', 'slide', 'wall', 'hook', 'surf', 'water', 'noscope', 'direct', 'back']) if (!TAGS[t]) ok(`Tag ${t} gibt es wirklich`, false);
bus.emit('kill', { from: 'b1', to: 'b2', tags: ['head'], streak: 9, mult: 3 });
kill(['head'], { replay: true });
ok('Fremde Kills und Wiederholungen zählen nicht', D.count === 0);
kill();
ok('Erster Kill', got.join() === 'first' && D.done('first'));
time += 3; kill(['slide']);
ok('Doppelpack in 4 Sekunden', D.done('double') && !D.done('triple') && D.value('slide') === 1);
time += 2; kill(['slide']); time += 9; kill(['slide']);
ok('Zähler laufen weiter, Stempel gibt es einmal', D.done('slide') && got.filter((x) => x === 'slide').length === 1 && D.done('triple'));
bus.emit('move', { id: 'me', what: 'perfect', v: 4 }); bus.emit('move', { id: 'b1', what: 'perfect', v: 30 });
ok('Hops zählen nur für mich', D.value('hops5') === 4 && !D.done('hops5'));
bus.emit('move', { id: 'me', what: 'perfect', v: 5 });
ok('Fünf am Stück', D.done('hops5') && D.value('hops15') === 5);
Object.assign(me.s, { vx: 20, ground: false, time: 5, leftT: 1.5, surf: 1.2 }); me.run.walls = 4;
D.update(0.016, me);
ok('Tempo, Flugzeit und Walljumps', D.done('kmh60') && D.done('air3') && D.done('walls4') && !D.done('kmh100') && Math.abs(D.value('surf3') - 1.2) < 1e-9);
me.s.hook = {}; me.s.vx = 39; D.update(0.016, me);
ok('Am Haken zählt Tempo nicht', !D.done('kmh100')); me.s.hook = null;
bus.emit('match', { phase: 'end' });
ok('Letzter Platz ist kein Sieg', !D.done('win'));
me.score = 3100; level = 'gottlos'; bus.emit('match', { phase: 'end' });
ok('Sieg auf Gottlos', D.done('win') && D.done('winhard') && D.done('score3000'));
// Spielarten, Parcours und Unsinn
bus.emit('parcel', { what: 'deliver', id: 'b1', left: 1 }); bus.emit('parcel', { what: 'grab', id: 'me', left: 20 });
ok('Fremde Pakete zählen nicht', !D.done('parcel1'));
bus.emit('parcel', { what: 'deliver', id: 'me', left: 9 });
ok('Erstes Paket zugestellt', D.done('parcel1') && D.value('parcel10') === 1 && !D.done('parcellast'));
bus.emit('parcel', { what: 'deliver', id: 'me', left: 1.4 });
ok('Auf den letzten Drücker', D.done('parcellast') && D.value('parcel10') === 2);
time += 20; kill(['parcel']); kill(['courier']);
ok('Postraub zählt nur, wenn der andere das Paket hatte', D.value('robber') === 1);
me.kills = 10; kill(); ok('Lotsenpatent nur in der richtigen Spielart', !D.done('lotse'));
rules = 'lotse'; me.kills = 9; kill(); ok('Neun Kills reichen nicht', D.value('lotse') === 9 && !D.done('lotse'));
me.kills = 10; kill(); ok('Lotsenpatent', D.done('lotse'));
ok('Frei für alle gewonnen ist keine Karriereleiter', !D.done('ladder'));
rules = 'leiter'; bus.emit('match', { phase: 'end' }); ok('Karriereleiter', D.done('ladder'));
rules = 'ffa'; bus.emit('match', { phase: 'play' });
bus.emit('course', { what: 'start' }); bus.emit('course', { what: 'fall' }); bus.emit('course', { what: 'finish', record: true, delta: null });
ok('Angekommen, aber gestürzt und ohne alte Bestzeit', D.done('course') && !D.done('clean') && !D.done('ghost'));
bus.emit('course', { what: 'restart' }); bus.emit('course', { what: 'start' }); bus.emit('course', { what: 'finish', record: false, delta: 2 });
ok('Ohne Sturz, aber langsamer', D.done('clean') && !D.done('ghost'));
bus.emit('course', { what: 'start' }); bus.emit('course', { what: 'finish', record: true, delta: -0.4 });
ok('Bestzeit geschlagen', D.done('ghost'));
bus.emit('bird', { what: 'hit', id: 'me' }); ok('Möwe getroffen reicht nicht', !D.done('gull'));
bus.emit('bird', { what: 'splat' }); ok('Bringt Glück', D.done('gull'));
const bath = { from: null, to: 'me', slot: -1, tags: [] };
bus.emit('kill', { ...bath, to: 'b1' }); bus.emit('kill', { ...bath, slot: 3 }); ok('Nur eigene Bäder zählen', D.value('bath') === 0);
for (let i = 0; i < 5; i++) bus.emit('kill', { ...bath, from: i ? null : 'b2' });
ok('Mann über Bord', D.done('bath'));
Object.assign(me.s, { x: 0, y: 4, z: 0, vx: 0, ground: true, hook: null }); D.update(0.016, me);
me.s.ground = false; me.s.y = 14; D.update(0.016, me); ok('Hoch hinaus ohne Rakete', D.value('rocket') === 0);
me.s.ground = true; me.s.y = 4; D.update(0.016, me); bus.emit('boom', { id: 'me', x: 0, y: 30, z: 0 }); bus.emit('boom', { id: 'b1', x: 0, y: 4, z: 0 });
me.s.ground = false; me.s.y = 14; D.update(0.016, me); ok('Rakete zu weit weg oder fremd', D.value('rocket') === 0);
me.s.ground = true; me.s.y = 4; D.update(0.016, me); me.s.ground = false; me.s.y = 4.3; D.update(0.016, me); bus.emit('boom', { id: 'me', x: 0, y: 4, z: 0 });
me.s.y = 9; D.update(0.016, me); ok('Fünf Meter', Math.abs(D.value('rocket') - 5) < 1e-9);
me.s.hook = {}; me.s.y = 20; D.update(0.016, me); me.s.hook = null; D.update(0.016, me); ok('Am Haken gilt nicht', !D.done('rocket'));
me.s.ground = true; me.s.y = 4; D.update(0.016, me); bus.emit('boom', { id: 'me', x: 0, y: 4, z: 0 }); D.update(0.016, me); me.s.ground = false; me.s.y = 13.1; D.update(0.016, me);
ok('Selbstversand', D.done('rocket'));
const n = D.count; D.dispose(); D = make();
ok('Bleibt nach dem Neuladen', D.count === n && D.value('hops15') === 5);
D.reset(); ok('Zurücksetzen', D.count === 0 && D.value('hops15') === 0);
D.dispose(); D = createDeeds({ bus, store, skip: ['Parcours'], info: () => ({ me, fighters, level, time, rules }) });
ok('Ohne Parcours-Karte fehlen auch deren Felder', D.list.length === DEEDS.length - 3 && !D.list.some((d) => d.group === 'Parcours'));
mem.set('hops-stempel', '{kaputt'); D.dispose(); D = make(); ok('Kaputter Speicher stört nicht', D.count === 0);
/* ---- Speicher gesperrt, voll oder voller Unsinn */
{
  const quiet = console.error; let threw = 0; console.error = () => { threw++; };
  for (const [name, st] of [['kein Speicher', null], ['Lesen verboten', { getItem() { throw Error('gesperrt'); }, setItem() { throw Error('gesperrt'); } }], ['Speicher voll', { getItem: () => null, setItem() { throw Error('voll'); } }],
    ...['null', '[]', '7', '"x"', '{"first":"abc","double":-3,"triple":null,"gibtsnicht":5,"hops5":{"a":1}}', '{"heads10":"3"}', ''].map((v) => [`gespeichert ist ${v || 'nichts'}`, { getItem: () => v, setItem() {} }])]) {
    const b = createBus(); let n = 0, X = null, err = '', sane = false; b.on('deed', () => n++);
    try { X = createDeeds({ bus: b, store: st, info: () => ({ me, fighters, level, time, rules }) }); b.emit('kill', { from: 'me', to: 'b1', tags: ['head'], streak: 1, mult: 1 }); sane = DEEDS.every((d) => Number.isFinite(X.value(d.id)) && X.value(d.id) >= 0); X.update(6, me); X.reset(); X.dispose(); } catch (e) { err = e.message; }
    ok(`Hält aus: ${name}`, !err && !threw && n >= 1 && sane, err);
  }
  console.error = quiet;
}
/* ---- Jeder Stempel ist zu schaffen, und jeder genau einmal */
{
  const b = createBus(), had = [], held = { getItem: () => null, setItem() {} }, f = { id: 'me', score: 3200, kills: 10, deaths: 0, alive: true, s: newState(), run: { walls: 4, skims: 3 } }, foes = Array.from({ length: 7 }, (_, i) => ({ id: 'b' + i, score: 5, kills: 0, deaths: 3 }));
  let t = 50, R = 'ffa'; const X = createDeeds({ bus: b, store: held, info: () => ({ me: f, fighters: [f, ...foes], level: 'gottlos', time: t, rules: R }) }); b.on('deed', (d) => had.push(d));
  const all = () => {
    for (const v of [5, 15]) b.emit('move', { id: 'me', what: 'perfect', v });
    Object.assign(f.s, { ground: true, hook: null, x: 0, y: 0, z: 0, vx: 0, time: 1, leftT: 1 }); X.update(0.016, f); b.emit('boom', { id: 'me', x: 0, y: 0, z: 0 });
    Object.assign(f.s, { ground: false, y: 9.5, vx: 28, time: 4.1, surf: 3.1 }); X.update(0.016, f);
    b.emit('flow', { id: 'me', up: true, level: 4 });
    for (let i = 0; i < 10; i++) { t += 1; b.emit('kill', { from: 'me', to: 'b1', slot: 0, streak: i + 1, mult: 3, points: 300, tags: ['head', 'faster', 'slide', 'wall', 'hook', 'surf', 'water', 'noscope', 'direct', 'back', 'parcel'] }); b.emit('parcel', { what: 'deliver', id: 'me', left: 1 }); b.emit('kill', { from: null, to: 'me', slot: -1, tags: [] }); }
    b.emit('course', { what: 'start' }); b.emit('course', { what: 'finish', record: true, delta: -1 }); b.emit('bird', { what: 'splat' });
    for (R of ['ffa', 'leiter', 'lotse']) { b.emit('kill', { from: 'me', to: 'b1', slot: 0, streak: 1, mult: 1, tags: [] }); b.emit('match', { phase: 'end' }); b.emit('match', { phase: 'play' }); }
  };
  all(); const open = DEEDS.filter((d) => !X.done(d.id)).map((d) => d.id); ok('Alle Stempel sind zu schaffen', !open.length && had.length === DEEDS.length, open.join() || `${had.length} von ${DEEDS.length}`);
  all(); all(); ok('Und jeder kommt genau einmal', had.length === DEEDS.length && new Set(had.map((d) => d.id)).size === had.length && X.fresh.length === had.length);
  ok('Der Zähler im Ereignis stimmt', had.every((d, i) => d.n === i + 1 && d.of === DEEDS.length && d.name && d.text));
  ok('Kein Stand über dem Ziel', DEEDS.every((d) => X.value(d.id) === d.need));
  X.dispose(); X.reset(); X.update = () => {}; all(); ok('Abgemeldet hört er auf nichts mehr', DEEDS.every((d) => X.value(d.id) === 0) && had.length === DEEDS.length);
}
/* ---- Was nicht zählen darf */
{
  const b = createBus(), f = { id: 'me', score: 0, kills: 0, deaths: 0, alive: true, s: newState(), run: { walls: 0, skims: 0 } }, foes = Array.from({ length: 5 }, (_, i) => ({ id: 'b' + i, score: 10, kills: 0, deaths: 0 }));
  let t = 298, R = 'ffa', lv = 'normal', who = [f, ...foes]; const neu = () => createDeeds({ bus: b, store: null, info: () => ({ me: f, fighters: who, level: lv, time: t, rules: R }) }); let X = neu();
  const hit = (more) => b.emit('kill', { from: 'me', to: 'b1', slot: 0, streak: 1, mult: 1, tags: [], ...more }), end = () => { b.emit('match', { phase: 'end' }); b.emit('match', { phase: 'play' }); };
  hit(); hit(); end(); hit(); ok('Kills der alten Runde zählen in der neuen nicht mit', X.value('triple') === 2);
  X.dispose(); X = neu(); t = 200; hit(); t = 0.5; hit(); ok('Auch dann nicht, wenn die Uhr einfach von vorn läuft', X.value('double') === 1);
  hit({ to: 'me' }); hit({ from: null, to: 'b1' }); ok('Selbstmord und Badeunfälle der anderen sind keine Kills', X.value('double') === 1);
  b.emit('flow', { id: 'b1', up: true, level: 4 }); b.emit('flow', { id: 'me', up: false, level: 4 }); b.emit('flow', { id: 'me', up: true, level: 3 }); ok('Volle Pulle nur für mich und nur beim Aufstieg', !X.done('rausch'));
  b.emit('move', { id: 'me', what: 'perfect', v: 20, replay: true }); ok('Hops in der Wiederholung zählen nicht', !X.done('hops5'));
  for (const what of ['drop', 'land', 'tick', 'lose', 'gone', 'wet', 'burst']) b.emit('parcel', { what, id: 'me', left: 0.5 }); ok('Nur Abliefern zählt als Paket', X.value('parcel10') === 0);
  for (const what of ['flee', 'hit', 'drop', 'miss']) b.emit('bird', { what, id: 'me' }); ok('Nur der Klecks bringt Glück', !X.done('gull'));
  Object.assign(f.s, { vx: 50, time: 9, leftT: 1, surf: 9 }); f.run.walls = 9; X.update(0.1, null); X.update(0.1, { ...f, alive: false }); ok('Tot, in der Pause und in der Wiederholung zählt kein Tempo', !X.done('kmh60') && !X.done('air3') && !X.done('surf3') && !X.done('walls4'));
  f.score = 11; who = [f, ...foes.slice(0, 4)]; lv = 'gottlos'; end(); ok('Vier Gegner sind zu wenig', !X.done('win') && !X.done('winhard'));
  who = [f, foes[0], foes[1]]; R = 'leiter'; end(); ok('Waffenleiter zu dritt auch', !X.done('ladder'));
  who = [f, ...foes]; R = 'paket'; lv = 'schwitzer'; end(); ok('Sieg im Eilpaket gegen Schwitzer', X.done('win') && !X.done('winhard') && !X.done('ladder'));
  X.dispose(); X = neu(); R = 'leiter'; lv = 'gottlos'; f.score = 2000; f.kills = 5; Object.assign(foes[2], { score: 2000, kills: 9 }); end();
  ok('Gleich viele Punkte, aber weniger Kills: Die Tafel zeigt Platz 2, also kein Sieg', X.count === 0, X.fresh.join());
}
/* ---- Mit dem echten Spiel: Raketenflug, Sprungfeld, Haken */
{
  const box = (x0, y0, z0, x1, y1, z1) => makeBrush([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], { foot: 'stone' });
  const flat = [box(-60, -1, -60, 60, 0, 60)], stairs = [...flat, ...Array.from({ length: 11 }, (_, i) => box(-20, -1, -20 - (i + 1) * 5, 20, (i + 1) * 0.8, -20 - i * 5))], roof = [...flat, box(-60, 24, -60, 60, 25, 60)];
  // plan(t) = Eingabe zur Zeit t, Stempel sehen nur jedes zweite Tick wie bei 64 Bildern
  function fly(solids, sec, plan, { rules = 'ffa', pads = [], z = 0, foes = 0, course, each } = {}) {
    const bus = createBus(), seen = [], map = { id: 'p', solids, pads, course, spawns: [[0, z], [50, 50], [-50, 50]].map(([x, z]) => ({ x, y: 0, z, yaw: 0 })), killY: -30, min: [-60, -30, -80], max: [60, 60, 60] };
    const G = createGame({ map, world: new World(solids), bus, weapons: logic, rules }), me = G.add({ id: 'me', name: 'Du', kind: 'me' }), X = createDeeds({ bus, store: null, info: () => ({ me, fighters: G.fighters, level: 'gottlos', rules: G.mode.id, time: G.time }) });
    for (let i = 0; i < foes; i++) G.add({ id: 'b' + i, name: 'Bot ' + i, kind: 'bot' });
    bus.on('course', (d) => seen.push(d.what)); G.restart(0); if (rules === 'ffa') { me.slot = 3; Object.assign(me.s, { x: 0, y: 0, z }); }
    for (let i = 0; i < sec / M.tick; i++) { const t = i * M.tick; G.tick(M.tick, new Map([['me', { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1, ...plan(t, me) }]])); each?.(G, me, t); if (i % 2) X.update(M.tick * 2, me.alive ? me : null); }
    return { G, me, X, bus, seen };
  }
  const at = (t, x) => Math.abs(t - x) < M.tick / 2, down = -1.56, pads = [{ x: 0, y: 0, z: 0, r: 1.15, vx: 0, vy: 22, vz: 0 }];
  const jump = fly(flat, 2.5, (t) => ({ jump: t > 0.5 && t < 0.6, jumpTap: at(t, 0.5), pitch: down, fire: t >= 0.5 && t < 0.52, fireTap: at(t, 0.5) }));
  ok('Selbstversand ist mit einem sauberen Raketensprung zu schaffen', jump.X.done('rocket'), jump.X.value('rocket').toFixed(1));
  ok('Das Sprungfeld allein zählt nicht', fly(flat, 2, () => ({}), { pads }).X.value('rocket') === 0);
  const both = fly(flat, 2.5, (t) => ({ pitch: down, fire: t > 0.05 && t < 0.07, fireTap: at(t, 0.0547) }), { pads }).X; ok('Sprungfeld mit Rakete hinterher ist kein Selbstversand', !both.done('rocket'), both.value('rocket').toFixed(1));
  const climb = fly(stairs, 8.6, (t) => ({ f: 1, jump: true, pitch: t < 0.6 ? -1.5 : 0, fire: t > 0.4 && t < 0.5, fireTap: at(t, 0.4531) }), { z: 10 }).X; ok('Eine Rakete am Anfang und dann die Treppe hochhüpfen auch nicht', !climb.done('rocket'), climb.value('rocket').toFixed(1));
  let free = 0, most = 0; const swing = fly(roof, 5, (t) => ({ pitch: 1.2, hookTap: at(t, 0.5), hook: t > 0.49 && t < 1.8 }), { each: (G, f) => { free = f.s.ground || f.s.hook ? 0 : free + M.tick; most = Math.max(most, free); } }).X;
  ok('Vielflieger: Zeit am Haken zählt auch nach dem Loslassen nicht', swing.value('air3') < most + 0.05, `${swing.value('air3').toFixed(1)} statt ${most.toFixed(1)} s`);
  // Blitzer: erst zu Fuß hinein und zurückgeschickt, dann bis ins Ziel. Gefallen ist dabei niemand
  const lane = { start: { x: 0, y: 0, z: 0, r: 3 }, checkpoints: [{ x: 0, y: 0, z: -10, r: 3 }, { x: 0, y: 0, z: -22, r: 4, min: 14 }], finish: { x: 0, y: 0, z: -40, r: 4 } };
  const trap = fly(flat, 8, () => ({ f: 1 }), { course: lane, each: (G, f, t) => { if (t > 3) lane.checkpoints[1].min = 0; } });
  ok('Zu langsam am Blitzer heißt zurück, danach geht es bis ins Ziel', trap.seen.includes('slow') && trap.seen.includes('finish') && trap.X.done('course'), trap.seen.join(' '));
  ok('Und ist kein Sturz: Ohne Netz gibt es trotzdem', trap.X.done('clean'));
  const eaves = { ...lane, checkpoints: [lane.checkpoints[0], { ...lane.checkpoints[1], min: 0, surf: 1 }] }, skip = fly(flat, 8, () => ({ f: 1 }), { course: eaves, each: (G, f, t) => { if (t > 3) eaves.checkpoints[1].surf = 0; } });
  ok('Zurückgeschickt, weil nicht gesurft: auch kein Sturz', skip.seen.includes('slow') && skip.X.done('clean'), skip.seen.join(' '));
  /* Spielarten von vorn bis hinten: echte Kills, echtes Paket, echtes Ende */
  const zap = (G, a, b, slot) => { const x = G.byId.get(a), y = G.byId.get(b); if (!x.alive) G.spawn(x); if (!y.alive) G.spawn(y); y.protect = 0; G.damage({ from: a, to: b, dmg: 500, slot, head: false }); };
  const L = fly(flat, 0.1, () => ({}), { rules: 'leiter', foes: 5 }); for (let i = 0; i < 90 && L.G.match.phase === 'play'; i++) zap(L.G, 'me', 'b' + (i % 5), L.me.allow[0]);
  ok('Waffenleiter durchgespielt: Karriereleiter und Sieg', L.G.match.winner === 'me' && L.X.done('ladder') && L.X.done('win') && L.X.done('winhard') && !L.X.done('lotse'), L.X.fresh.join());
  const O = fly(flat, 0.1, () => ({}), { rules: 'lotse', foes: 5 }); for (let i = 0; i < 9; i++) zap(O.G, 'me', 'b' + (i % 5), 2); const nine = O.X.done('lotse'); zap(O.G, 'me', 'b0', 2);
  ok('Lotsenpatent beim zehnten Kill der Runde', !nine && O.X.done('lotse')); O.G.restart(); O.X.reset(); zap(O.G, 'me', 'b0', 2); ok('Neue Runde fängt bei eins an', O.X.value('lotse') === 1);
  const E = fly(flat, 7, () => ({}), { rules: 'paket', foes: 5, each: (G, f, t) => { const P = G.mode.parcel, Z = G.mode.goal; if (P.by === 'me') Object.assign(f.s, { x: Z.x, y: Z.y, z: Z.z }); else if (P.state === 'free') Object.assign(f.s, { x: P.x, y: P.y, z: P.z, vx: 0, vy: 0, vz: 0 }); } });
  ok('Eilpaket: Zugestellt', E.X.done('parcel1') && E.X.value('parcel10') === E.me.parcels && !E.X.done('parcellast'), `${E.me.parcels} Pakete`);
  const P = E.G.mode.parcel, b0 = E.G.byId.get('b0'); while (P.state !== 'free') E.G.tick(M.tick, new Map()); Object.assign(b0.s, { x: P.x, y: Math.max(0, P.y - 0.5), z: P.z }); E.G.tick(M.tick, new Map()); const got = P.by; zap(E.G, 'me', 'b0', 0);
  ok('Postraub: Träger erwischt', got === 'b0' && E.X.value('robber') === 1);
}
console.log(bad ? `${bad} Fehler` : 'alles grün');
process.exit(bad ? 1 : 0);
