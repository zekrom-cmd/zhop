// Spielarten: node test/modes.test.mjs
import { World, makeBrush } from '../js/world.js';
import { createBus } from '../js/bus.js';
import { createGame } from '../js/game.js';
import { MODES, LADDER, PARCEL, POTATO, ringSpots } from '../js/modes.js';
import { RULES } from '../js/game.js';
import { M } from '../js/move.js';
import { createRecorder } from '../js/show.js';
import * as logic from '../modules/weapons/logic.js';

LADDER.each = 500; // feste Zahl für die Probe, im Spiel darf sie sich ändern
let bad = 0;
const ok = (c, t, x = '') => { if (!c) bad++; console.log(c ? 'ok    ' : 'FEHLER', t, x); };
console.error = (...a) => { bad++; console.log('FEHLER', 'Ausnahme in einem Ereignis:', ...a.map(String)); }; // js/bus.js schluckt sie sonst
const near = (a, b, e = 0.05) => Math.abs(a - b) <= e;
const box = (x0, y0, z0, x1, y1, z1) => makeBrush([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], { foot: 'stone' });

// Platz von 120 mal 120 Metern, ringsum Wasser
const PLACES = [[-40, -40], [40, -40], [40, 40], [-40, 40], [0, -45], [0, 45], [-45, 0], [45, 0]];
function setup(rules, { people = 4, seed = 7, floor = [-60, -60, 60, 60], weapons = null, places = PLACES, more = {}, extra = [], late = false, settings } = {}) {
  let r = seed;
  const rng = () => (r = (r * 16807) % 2147483647) / 2147483647;
  const solids = [box(floor[0], -1, floor[1], floor[2], 0, floor[3]), ...extra];
  const spawns = places.map(([x, z]) => ({ x, y: 0, z, yaw: 0 }));
  const map = { id: 'probe', solids, spawns, killY: -4, water: { y: -2 }, min: [-60, -5, -60], max: [60, 10, 60], ...more };
  const bus = createBus(), log = [], G = createGame({ map, world: new World(solids, -2), bus, weapons, rules, rng, settings });
  bus.on('*', (d, type) => log.push([type, d]));
  G.add({ id: 'me', name: 'Ich', kind: 'me' });
  for (let i = 1; i < people; i++) G.add({ id: 'b' + i, name: 'Bot ' + i, kind: 'bot' });
  G.restart();
  if (!late) for (const f of G.fighters) if (!f.alive) G.spawn(f); // die meisten Prüfungen brauchen gleich alle
  const inp = (f, more = {}) => ({ f: 0, r: 0, yaw: f.yaw, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1, ...more });
  const run = (sec, more = {}) => { for (let i = 0; i < sec / M.tick; i++) G.tick(M.tick, new Map(G.fighters.map((f) => [f.id, inp(f, f.id === 'me' ? more : {})]))); };
  const put = (f, x, z, y = 0) => { Object.assign(f.s, { x, y, z, vx: 0, vy: 0, vz: 0 }); };
  const last = (type, what) => log.filter(([t, d]) => t === type && (!what || d.what === what)).at(-1)?.[1];
  return { G, bus, log, run, put, last, me: G.byId.get('me'), b: G.byId.get('b1') };
}
const kill = (G, k, f, slot = 0) => { if (!f.alive) G.spawn(f); f.protect = 0; f.streak = 0; G.damage({ from: k.id, to: f.id, dmg: 500, slot, head: false }); };

/* ---- Frei für alle bleibt, wie es war */
{
  const { G, me, b, last } = setup('ffa');
  ok(G.mode.id === 'ffa' && me.allow === null && !G.mode.tick, 'Frei für alle ohne Sonderregeln');
  kill(G, me, b);
  ok(me.score === last('kill').points && me.score >= 100, 'Punkte wie im Ereignis', me.score);
  ok(new Set(MODES.map((m) => m.id)).size === 7 && MODES.every((m) => m.name && m.text), 'Sieben Spielarten mit Namen und Text');
}
/* ---- Kill: Was in der Meldung steht und was danach kommt */
{
  const { G, bus, me, b, run, last } = setup('ffa'); let seen = null;
  bus.on('kill', () => { seen = me.hp; }); me.hp = 40; kill(G, me, b);
  ok(seen === 40 && me.hp === 40 + RULES.killHeal, 'Das Todesbild zeigt das Leben beim Schuss, geheilt wird danach', `${seen}, dann ${me.hp}`);
  me.alive = false; me.hp = 0; kill(G, me, b); ok(me.hp === 0, 'Wer beim Treffer schon tot ist, wird nicht geheilt', me.hp); me.alive = true;
  // „Beim Surfen“: nur für echtes Surfen und kurz danach, nicht fürs Streifen einer Schräge. Online kennt der Server nur surfT
  const surfed = (st, kind = 'me') => { const t = me.s.time = 50; Object.assign(me.s, { surf: st.surf ?? 0, surfT: t - (st.last ?? 99), surfGone: t - (st.gone ?? 99), jumpWallT: -9 }); me.kind = kind; kill(G, me, b); me.kind = 'me'; return last('kill').tags.includes('surf'); };
  const list = [{ surf: 1, last: 0 }, { last: 0.3, gone: 0.24 }, { last: 0 }, { surf: 0.05, last: 0 }, { last: 0.2 }, { last: 0.9, gone: 0.84 }].map((x) => surfed(x));
  ok(list.join() === 'true,true,false,false,false,false' && surfed({ last: 0.3 }, 'net'), 'Beim Surfen heißt gesurft, nicht gestreift', list.join());
  Object.assign(me.s, { x: 0, y: 8, z: 0, vx: 12, vy: 0, vz: 0, ground: false, surf: 2, surfT: me.s.time }); me.stats.surf = 0; run(M.tick); kill(G, b, me);
  ok(near(me.stats.surf, 2), 'Mitten im Surfen gestorben: Die Zeit steht trotzdem auf dem Lieferschein', me.stats.surf.toFixed(2));
}
/* ---- Rundenstart: Du stehst sofort, die Bots kommen einzeln dazu. Ohne Spieler (Menü) sind gleich alle da */
{
  const { G, me, run } = setup('ffa', { people: 8, late: true }), there = () => G.fighters.filter((f) => f.alive).length, seen = [];
  ok(me.alive && there() === 1 && G.fighters.length === 8, 'Zum Start steht nur der Spieler, in der Liste sind aber alle');
  for (let i = 0; i < 8; i++) { run(RULES.enter); seen.push(there()); }
  ok(seen.join() === '2,3,4,5,6,7,8,8', 'Dann kommt alle 1,2 s einer dazu', seen.join());
  ok(G.fighters.every((f) => f.ghost === undefined), 'Und ist ein ganz normaler Kämpfer');
  G.remove('me'); G.restart(0); ok(there() === 7, 'Im Menü sind sofort alle da', there());
}
/* ---- Im Tod umgeschaltet: mit der neuen Waffe aufstehen, aber nur mit einer erlaubten */
{
  const { G, me, b, run } = setup('ffa', { weapons: logic }), die = (g) => { const x = g.byId.get('me'); x.protect = 0; g.damage({ from: 'b1', to: 'me', dmg: 500, slot: 0 }); };
  die(G); run(0.3, { slot: 3 }); run(0.1); G.spawn(me); run(0.1);
  ok(me.slot === 3, 'Im Tod die Waffe gewechselt: Damit steht man auf', me.slot);
  const L = setup('lotse', { weapons: logic }); die(L.G); L.run(0.005, { slot: 0 }); const z = L.me.slot; L.run(0.005, { slot: 0 });
  ok(z === 4 && L.me.slot === 2 && b.slot === 0, 'Verbotene Waffen bleiben auch dabei verboten', `${z}, ${L.me.slot}`);
}
/* ---- Startschutz: Kein Schaden, also auch kein Treffer (sonst knallt und zählt es wie ein echter), danach zählt er wieder */
{
  const { G, me, b, put, run, last, log } = setup('ffa', { weapons: logic, people: 2 });
  const shoot = () => { put(me, 0, 0); put(b, 0, -10); log.length = 0; for (let i = 0; i < 60; i++) { put(b, 0, -10); run(M.tick, { yaw: 0, fire: true, fireTap: i === 0 }); } return last('hit'); };
  run(0.5); b.protect = G.time + 9; const a = shoot();
  ok(last('shot') && !a && !last('hurt') && b.hp === 100, 'Schuss auf Startschutz: kein Treffer, kein Schaden', JSON.stringify(a));
  run(1); b.protect = 0; const c = shoot(); ok(c?.dmg > 0 && last('hurt'), 'Ohne Schutz ein ganz normaler Treffer', JSON.stringify(c));
}
/* ---- Jede Spielart stellt sich einmal vor, Frei für alle nicht */
for (const { id, name, intro } of MODES) {
  const { G, run, log } = setup(id, { settings: { keys: { ads: ['KeyV'] } } }), said = () => log.filter(([t, d]) => t === 'call' && d.big === name).map(([, d]) => d);
  ok(!said().length, `${id}: vor dem ersten Tick ist es still`); run(20);
  const a = said();
  ok(id === 'ffa' ? !a.length : a.length === 1 && a[0].to === 'me' && a[0].mid === intro && a[0].sec === 4, `${id}: Vorstellung genau einmal und nur für den Spieler`, JSON.stringify(a));
  if (id === 'lotse') {
    ok(a[0].small === 'V: Zielfernrohr', 'Mit der Taste, die wirklich eingestellt ist', a[0].small);
    G.byId.get('me').ads = 1; run(0.05); G.restart(); run(0.05); ok(said().length === 2 && said()[1].small === '', 'Wer das Zielfernrohr schon kennt, liest es nicht noch mal');
  } else if (id !== 'ffa') { G.restart(); run(0.05); ok(said().length === 2, 'In der nächsten Runde wieder'); }
}
/* ---- Waffenleiter */
{
  const { G, me, b, last, log } = setup('leiter');
  ok(me.allow.join() === '0,4' && me.slot === 0, 'Leiter fängt mit dem Gewehr an');
  let n = 0;
  while (me.score < LADDER.each && n++ < 20) kill(G, me, b);
  ok(me.step === 1 && me.allow.join() === '1,4', 'Nach 500 Punkten kommt die Schrotflinte', me.score);
  ok(last('ladder')?.id === 'me' && last('ladder').up && last('ladder').step === 2 && last('ladder').slot === 1, 'Ereignis ladder');
  ok(last('call')?.to === 'me' && last('call').mid === 'Stufe 2 von 5', 'Ansage in der Mitte', JSON.stringify(last('call')));
  b.score = 620; b.step = 1; const was = me.score;
  kill(G, me, b, 4);
  ok(b.score === 370 && b.step === 0 && b.allow[0] === 0, 'Zange klaut 250 Punkte und eine Stufe', b.score);
  ok(me.score > was, 'Und bringt selbst Punkte');
  n = 0; while (me.step < 4 && n++ < 60) kill(G, me, b, me.allow[0]);
  ok(me.score === 2000 && me.allow.join() === '4', 'Oben bleibt es bei 2000 Punkten, nur noch Zange', me.score);
  ok(log.some(([t, d]) => t === 'call' && d.to === null && d.big === 'Ich hat die Rohrzange'), 'Alle erfahren es');
  kill(G, me, b, 3);
  ok(G.match.phase === 'play' && me.score === 2000, 'Eine späte Rakete gewinnt nicht');
  b.score = 1900;
  kill(G, me, b, 4);
  ok(G.match.phase === 'end' && G.match.winner === 'me' && last('match').phase === 'end', 'Zangentreffer beendet die Runde');
  ok(G.ranking()[0] === me && me.score > 2000, 'Und steht oben', me.score);
  G.restart();
  ok(me.step === 0 && me.score === 0 && me.allow.join() === '0,4' && G.match.phase === 'play', 'Neue Runde fängt unten an');
  ok(G.mode.hud(me).title === 'Noch 500 Punkte bis Schrotflinte' && G.mode.hud(me).text === 'Stufe 1 von 5', 'Zeile fürs HUD', JSON.stringify(G.mode.hud(me)));
}
/* ---- Nur Sniper, mit echter Waffenlogik */
{
  const { G, me, b, run } = setup('lotse', { weapons: logic });
  ok(me.slot === 2 && b.slot === 2 && me.allow.join() === '2,4', 'Alle starten mit dem Lotsen');
  run(0.005, { slot: 0 }); ok(me.slot === 4, 'Andere Waffentaste nimmt die Zange', me.slot);
  run(0.005, { slot: 0 }); ok(me.slot === 2, 'Und wieder zurück', me.slot);
  G.tick(M.tick, new Map([['b1', { f: 0, r: 0, yaw: 0, pitch: 0, slot: 1 }]])); ok(b.slot === 2, 'Bots bleiben beim Lotsen');
  ok([me, b].every((f) => logic.spreadOf(f) === 0 && logic.hudInfo(f, G.time).spread === 0), 'Er trifft auch ohne Zielfernrohr genau, und das Fadenkreuz steht eng');
  G.restart(); ok([me, b].every((f) => f.exact && logic.spreadOf(f) === 0), 'In der nächsten Runde auch');
  const ffa = setup('ffa', { weapons: logic }).me; ffa.slot = 2; ok(!ffa.exact && logic.spreadOf(ffa) > 0.1, 'In den anderen Spielarten bleibt es ein Glücksschuss');
}
/* ---- Eilpaket */
{
  const { G, me, b, run, put, last, log } = setup('paket');
  const P = G.mode.parcel, Z = G.mode.goal;
  for (const f of G.fighters) put(f, 55, 55);
  run(2.9); ok(P.state === 'wait' && !Z.on, 'Am Anfang kurz Pause');
  run(0.3); ok(P.state === 'free' && P.y > 5 && Z.on, 'Dann fällt es vom Himmel', P.y.toFixed(1));
  ok(near(Math.hypot(P.x - Z.x, P.z - Z.z), PARCEL.far, 25), 'Ring steht in guter Entfernung', Math.hypot(P.x - Z.x, P.z - Z.z).toFixed(0) + ' m');
  run(2.5); ok(P.rest && near(P.y, 0.25, 0.1), 'Liegt auf dem Boden', P.y.toFixed(2));
  ok(P.left === PARCEL.time, 'Uhr läuft erst ab dem Zugreifen');
  ok(G.fighters.filter((f) => f.errand && !f.errand.must).length === PARCEL.hunters, 'Bots wollen es haben, aber nicht alle auf einmal');
  put(me, P.x + 0.8, P.z); run(0.02);
  ok(P.state === 'held' && P.by === 'me' && last('parcel', 'grab').id === 'me', 'Zugreifen durch Berühren');
  ok(log.some(([t, d]) => t === 'call' && d.to === 'me' && d.big === 'Du hast das Paket'), 'Ansage beim Zugreifen');
  run(2); ok(near(P.left, 18, 0.1) && near(P.x, me.s.x, 0.01), 'Uhr läuft, Paket wandert mit', P.left.toFixed(1));
  put(me, Z.x + 1, Z.z); me.flow.level = 2; me.flow.v = 0.7; const s0 = me.score; run(0.02);
  const d = last('parcel', 'deliver');
  ok(d?.id === 'me' && d.points === Math.round((250 + 17 * 20) * 1.5 / 5) * 5 && me.score === s0 + d.points, 'Abliefern gibt Punkte nach Restzeit mal Schwung', d?.points);
  ok(P.state === 'wait' && me.parcels === 1 && !Z.on, 'Danach Pause');
  // Fallen lassen
  put(me, 55, 55); run(6); put(b, P.x, P.z); run(0.02);
  ok(P.by === 'b1' && b.errand?.must && near(b.errand.x, Z.x, 0.01), 'Bot mit Paket rennt zum Ring');
  b.protect = 0; kill(G, me, b);
  ok(P.state === 'free' && P.by === null && last('kill').tags.includes('parcel'), 'Wer stirbt, verliert es', last('kill').tags.join());
  const left = P.left; put(me, -55, 55); run(1); ok(near(P.left, left - 1, 0.05), 'Uhr läuft am Boden weiter');
  // Platzen lassen
  put(me, P.x, P.z); run(0.02); ok(P.by === 'me', 'Wieder aufgehoben');
  const hp = me.hp; let up = 0, boom = false;
  for (let i = 0; i < 40 && !boom; i++) { run(0.5); boom = !!last('parcel', 'burst'); up = Math.max(up, me.s.vy); }
  ok(boom && me.alive && me.hp >= hp && P.state === 'wait', 'Nach 20 Sekunden platzt es, ohne Schaden');
  ok(up > 5 || me.s.y > 0.5, 'Aber es wirft dich hoch', up.toFixed(1));
  ok(log.filter(([t, x]) => t === 'parcel' && x.what === 'tick').length > 20, 'Es tickt');
  G.restart(); ok(P.state === 'wait' && P.by === null && !Z.on && me.parcels === 0, 'Neue Runde räumt auf');
}
/* ---- Wo Pakete fallen: nicht auf hohen Dächern, aber auf jedem Stockwerk */
{
  const drops = (places, extra) => {
    const { G, me, put } = setup('paket', { people: 1, extra, more: { spawns: places.map(([x, z, y = 0]) => ({ x, y, z, yaw: 0 })) } }), P = G.mode.parcel, seen = places.map(() => 0); put(me, 55, 55); // wo jemand steht, fällt sonst kaum eins
    for (let i = 0; i < 400; i++) { while (P.state !== 'free') G.mode.tick(0.1); seen[places.findIndex(([x, z]) => x === P.x && z === P.z)]++; P.t = PARCEL.lost; G.mode.tick(M.tick); } // keiner holt es
    return seen;
  };
  const round = (r, high) => high.map((y, i) => [Math.round(r * Math.cos(i * Math.PI / 4)), Math.round(r * Math.sin(i * Math.PI / 4)), y]), tops = (list) => list.filter((p) => p[2]).map(([x, z, y]) => box(x - 5, 0, z - 5, x + 5, y, z + 5));
  const yard = [...round(40, Array(8).fill(0)), [12, 0, PARCEL.roof + 1], [-12, 0, 14]], floors = round(40, [0, 7, 0, 14, 0, 7, 0, 14]), a = drops(yard, tops(yard)), b = drops(floors, tops(floors));
  ok(a[8] + a[9] === 0 && a.slice(0, 8).every((n) => n > 20), 'Auf ein Dach weit über dem üblichen Boden fällt keins, sonst überall hin', a.join(', '));
  ok(b.every((n) => n > 20), 'Sind hohe Plätze auf einer Karte üblich, fällt es auch dort', b.join(', '));
  // Auf Chillig fällt es öfter in deiner Nähe, sonst sind die Bots immer schneller dort. Zu zweit, tot und auf jeder anderen Stufe ist es überall gleich wahrscheinlich
  const nearMe = (difficulty, { two = false, dead = false } = {}) => {
    const { G, me, b, put } = setup('paket', { people: 2, settings: { difficulty } }), P = G.mode.parcel; let n = 0; if (two) b.kind = 'net'; put(me, 30, -30); put(b, 55, 55); if (dead) me.alive = false;
    for (let i = 0; i < 400; i++) { while (P.state !== 'free') G.mode.tick(0.1); if (Math.hypot(P.x - 30, P.z + 30) < 25) n++; P.t = PARCEL.lost; G.mode.tick(M.tick); }
    return n / 400;
  }, easy = nearMe('chillig'), other = [nearMe('normal'), nearMe('chillig', { two: true }), nearMe('chillig', { dead: true })];
  ok(other.every((v) => v === other[0]) && easy > other[0] * 1.4 && easy < 0.8, 'Auf Chillig fällt es öfter in deiner Nähe, aber nicht immer', `${easy.toFixed(2)}, sonst ${other.map((v) => v.toFixed(2)).join(', ')}`);
}
/* ---- Was das Eilpaket sagt */
{
  const { G, me, b, run, put, log } = setup('paket'), P = G.mode.parcel, said = (big) => log.filter(([t, d]) => t === 'call' && d.big === big && d.to === null).length;
  const away = () => { for (const f of G.fighters) if (f.alive) put(f, 55, 55); };
  ok(G.mode.hud(me).text === 'Das erste kommt gleich', 'Vor dem ersten Paket', G.mode.hud(me).text);
  for (let i = 0; i < 200; i++) { away(); run(0.1); } ok(said('Keiner wollte das Paket') === 1, 'Bleibt es liegen, sagt es das');
  while (P.state !== 'free' || !P.rest) { away(); run(0.1); } put(b, P.x, P.z); run(0.02);
  for (let i = 0; i < 205 && P.by; i++) { run(0.1); } ok(said('Bei Bot 1 ist es geplatzt') === 1 && !said('Das Paket ist geplatzt'), 'Platzt es, steht dabei, bei wem');
  ok(P.state === 'wait' && G.mode.hud(me).text === 'Gleich kommt das nächste', 'Danach kommt das nächste');
  G.restart(); ok(G.mode.hud(me).text === 'Das erste kommt gleich', 'Neue Runde, wieder das erste');
}
/* ---- Im Hüpfen aufheben. Randwände halten Paket und Ring auf der Karte, obwohl Strahlen sonst hindurchgehen */
{
  const lie = (y) => { const { G, me, run, put } = setup('paket', { people: 1 }), P = G.mode.parcel; run(3.2); Object.assign(P, { state: 'free', by: null, x: 0, y: 0.25, z: 0, vx: 0, vy: 0, vz: 0, rest: true }); put(me, 0.5, 0, y); run(M.tick); return P.by; };
  ok(lie(1.5) === 'me' && lie(2.4) === null, 'Paket: Oben im Sprung drüber reicht, weit darüber nicht');
  const wall = (...a) => Object.assign(box(...a), { sky: true }), { G, run } = setup('paket', { people: 1, extra: [wall(20, 0, -60, 21, 30, 60)] }), P = G.mode.parcel;
  run(3.2); Object.assign(P, { state: 'free', by: null, x: 10, y: 4, z: 0, vx: 30, vy: 0, vz: 0, rest: false }); run(1);
  ok(P.x < 20, 'Paket prallt an der Randwand ab', P.x.toFixed(1));
  const face = setup('ffa', { extra: [wall(-60, 0, -4, 60, 30, -3)], places: [[0, 0]] }).G; ok(Math.cos(face.facing(face.map.spawns[0])) < 0.5, 'Beim Start schaust du nicht gegen die Randwand', face.facing(face.map.spawns[0]).toFixed(2));
  // Zwischen Klotz und Randwand ist kein Platz für den Ring, dahinter schon. Da käme aber keiner hin
  const solids = [box(-60, -1, -60, 60, 0, 60), box(-60, 0, -60, -2, 3, 60), wall(4, 0, -60, 4.5, 30, 60)], from = { x: 0, y: 0, z: 0 }, spots = ringSpots({ spawns: [from] }, new World(solids), PARCEL.ring);
  ok(spots.length === 1 && spots[0].x === 0, 'Kein Ring hinter der Randwand', spots.map((p) => p.x.toFixed(1)).join(' '));
}
/* ---- Paket im Wasser und auf der ganzen Karte nie verloren */
{
  const { G, run, put, last, me } = setup('paket', { seed: 99 });
  const P = G.mode.parcel;
  for (const f of G.fighters) put(f, 55, 55);
  run(6); put(me, P.x, P.z); run(0.02);
  put(me, 59.5, 0); me.s.vx = 30; me.protect = 0; kill(G, G.byId.get('b1'), me);
  run(1.5); ok(last('parcel', 'wet'), 'Fällt es ins Wasser, kommt ein neues');
  run(2); ok(P.state === 'free' && Math.abs(P.x) < 50, 'Und zwar an Land');
  for (const f of G.fighters) put(f, 55, 55);
  run(16); ok(last('parcel', 'gone'), 'Holt es keiner, zieht es um');
}
/* ---- Rundenende: Zeit um, Gleichstand, danach zählt nichts mehr */
{
  const { G, me, b, run, last, log, put } = setup('leiter'), c = G.byId.get('b2');
  for (const f of [me, b, c]) { f.score = 1990; f.step = 3; kill(G, f, G.byId.get('b3'), 2); }
  ok(me.score === 2000 && b.score === 2000 && G.match.phase === 'play', 'Drei stehen oben, keiner hat gewonnen');
  b.kills = 9; c.kills = me.kills = 5; c.deaths = 1; me.deaths = 4;
  G.match.left = 0.05; run(0.2);
  ok(G.match.phase === 'end' && G.match.winner === null && G.match.left === 0, 'Zeit um: Ende ohne Zangensieger');
  ok(G.ranking().map((f) => f.id).join() === 'b1,b2,me,b3', 'Bei gleichen Punkten zählen Kills, dann weniger Tode', G.ranking().map((f) => f.id).join());
  kill(G, me, b, 4); G.finish(me);
  ok(b.alive && me.score === 2000 && G.match.winner === null && log.filter(([t, d]) => t === 'match' && d.phase === 'end').length === 1, 'Danach zählt kein Treffer, und es endet nur einmal');
  c.protect = 0; c.hitBy = 'me'; c.hitByT = G.time; const was = me.score; put(c, 90, 0, -3.9); run(0.1);
  ok(!c.alive && last('kill').slot === -1, 'Ins Wasser fällt man auch dann noch');
  ok(me.score === was && last('kill').from === null, 'Aber daran verdient keiner mehr', `Kill für ${last('kill').from}`);
}
/* ---- Kill der Runde: Beendet der beste Kill die Runde, muss die Wiederholung ihn noch zeigen */
for (const rules of ['leiter', 'ffa']) {
  const { G, bus, run, me, b } = setup(rules), rec = createRecorder({ bus, G: () => G }); let clip = null;
  bus.on('match', (d) => { if (d.phase === 'end') clip = rec.stop(); }); // so macht es js/main.js. Läuft das Spiel dort künftig kurz weiter, dann auch hier
  rec.start(); for (let i = 0; i < 200; i++) { run(M.tick * 3); G.smooth(0.5); rec.sample(G.time - M.tick / 2); }
  if (rules === 'leiter') Object.assign(me, { score: 2000, step: 4, allow: [4], slot: 4 });
  run(M.tick); kill(G, me, b, rules === 'leiter' ? 4 : 0); if (rules === 'ffa') { G.match.left = 0; run(M.tick); }
  ok(G.match.phase === 'end' && clip?.by === 'me' && clip.to === 'b1' && clip.T.length > 150, `${rules}: Der letzte Schlag ist der Kill der Runde`);
  ok(clip.T.at(-1) > clip.t && clip.log.some((e) => e[1] === 'kill'), 'Und er ist auch zu sehen', `vom Kill bis zum letzten Bild ${((clip.T.at(-1) - clip.t) * 1000).toFixed(0)} ms`);
}
/* ---- Leiter: große Sprünge, Selbstmord, Wasser, Rückstufung */
{
  const { G, me, b, run, last, log, put } = setup('leiter');
  me.score = 490; me.flow.level = 4; b.protect = 0; G.damage({ from: 'me', to: 'b1', dmg: 500, slot: 0, head: true });
  ok(me.score > 1000 && me.step === 2 && me.allow.join() === '3,4' && log.filter(([t]) => t === 'ladder').length === 1, 'Ein großer Kill überspringt eine Stufe', me.score);
  const was = me.score; me.protect = 0; G.damage({ from: 'me', to: 'me', dmg: 500, slot: 3 });
  ok(!me.alive && me.score === was && me.kills === 1 && last('kill').from === null && last('kill').points === 0, 'Selbstmord kostet nichts und bringt keinem etwas');
  G.spawn(me); ok(me.step === 2 && me.allow.includes(me.slot), 'Nach dem Respawn auf derselben Stufe', me.slot);
  G.spawn(b); b.protect = 0; G.damage({ from: 'me', to: 'b1', dmg: 10, slot: 3 }); put(b, 90, 0, -3.9); run(0.1);
  ok(!b.alive && me.kills === 2 && me.score > was && last('kill').slot === -1, 'Ins Wasser gestoßen zählt als Kill');
  b.score = 120; b.step = 0; kill(G, me, b, 4); ok(b.score === 0 && b.step === 0, 'Unter null geht es nicht');
  // Von ganz oben zurück: Die neue Waffe muss erlaubt sein, auch wenn du gerade die Zange hattest
  me.score = 2000; me.step = 4; me.allow = [4]; me.slot = 4; kill(G, b, me, 4);
  ok(me.score === 1750 && me.step === 3 && me.allow.join() === '2,4', 'Die Zange holt auch den Führenden herunter');
  G.spawn(me); ok(me.allow.includes(me.slot), 'Und er darf benutzen, was er in der Hand hat');
  ok(me.slot === 2, 'Nach der Rückstufung hat er das Gewehr in der Hand, nicht die Zange', me.slot);
  Object.assign(me, { score: 2000, step: 4, allow: [4], slot: 4 }); G.spawn(b); b.protect = 0; G.damage({ from: 'me', to: 'b1', dmg: 55, slot: 4 }); put(b, 90, 0, -3.9); run(0.1);
  ok(!b.alive && last('kill').from === 'me', 'Mit der Zange ins Wasser gestoßen ist ein Kill'); ok(G.match.phase === 'end' && G.match.winner === 'me', 'Und gewinnt die Leiter wie ein Zangentreffer an Land');
}
{
  const { G, me, b } = setup('ffa'); me.protect = 0; G.damage({ from: 'b1', to: 'me', dmg: 500, slot: 0 }); kill(G, me, b, 3);
  ok(!me.alive && me.kills === 1 && b.kills === 1, 'Eine Rakete zählt auch noch, wenn ihr Schütze schon tot ist'); ok(me.hp <= 0, 'Sie heilt ihn aber nicht', `${me.hp} Leben`);
}
{ // Die Rückstufung muss man lesen können: nicht im Tod, sondern beim Aufstehen
  const { G, me, b, run, last, log } = setup('leiter'), said = () => log.filter(([t, d]) => t === 'call' && d.big === 'Zurückgestuft').map(([, d]) => d);
  run(0.05); me.score = 620; me.step = 1; kill(G, b, me, 4); run(1);
  ok(last('ladder')?.id === 'me' && !last('ladder').up && !said().length, 'Im Tod kommt nur das Ereignis');
  G.spawn(me); run(0.05); run(1);
  ok(said().length === 1 && said()[0].to === 'me' && said()[0].small === 'Wieder Stufe 1 von 5: Gewehr', 'Beim Aufstehen steht es groß da, einmal', JSON.stringify(said()));
}
/* ---- Startwaffe aus dem Menü (js/main.js setzt slot zwischen add und restart) */
for (const [rules, want] of [['leiter', 0], ['lotse', 2]]) for (const slot of [0, 1, 2, 3, 4]) {
  const { G, me } = setup(rules); me.slot = slot; G.restart();
  ok(me.slot === want, `${rules}: im Menü Waffe ${slot + 1} gewählt, los geht es mit ${want + 1}`, me.slot + 1);
}
/* ---- Eine neue Runde ist wie ein neues Spiel, in jeder Spielart */
for (const { id } of MODES) {
  const snap = (G) => JSON.stringify([G.fighters.map((f) => [f.score, f.kills, f.deaths, f.streak, f.best, f.top, f.allow, f.errand, f.step, f.parcels, f.stats, f.flow, f.nemesis, f.alive]), G.match, G.mode.potatoes, G.mode.parcel && [G.mode.parcel.state, G.mode.parcel.by, G.mode.parcel.t, G.mode.parcel.hot, G.mode.goal.on]]);
  const fresh = snap(setup(id, { late: true }).G), { G, me, b, run, put } = setup(id), P = G.mode.parcel;
  run(id === 'paket' || id === 'kartoffel' ? 6 : 1); if (P) { put(b, P.x, P.z); run(0.3); }
  for (let i = 0; i < 9; i++) { kill(G, me, b, i % 2 * 4); kill(G, b, me, 0); }
  me.streak = 7; me.flow.v = 0.9; G.match.left = 0; run(0.5); G.restart();
  ok(snap(G) === fresh, `Neustart räumt auf: ${id}`, snap(G) === fresh ? '' : `\n${snap(G)}\n${fresh}`);
}
{
  const { G, me, run } = setup('ffa', { weapons: logic });
  run(1, { slot: 3 }); run(0.02, { pitch: 1.2, fire: true, fireTap: true }); const n = me.w.rockets.length;
  G.restart(); ok(n === 1, 'Eine Rakete ist noch in der Luft'); ok(me.w.rockets.length === 0, 'Sie fliegt nicht in die nächste Runde');
}
/* ---- Eilpaket: Träger fällt ins Wasser, geht weg, oder die Zeit ist um */
{
  const { G, me, b, run, put, last, log } = setup('paket'), P = G.mode.parcel, Z = G.mode.goal;
  const away = () => { for (const f of G.fighters) if (f.alive) put(f, 55, 55); }, grab = (f) => { away(); while (P.state !== 'free' || !P.rest) { run(0.1); away(); } put(f, P.x, P.z); run(0.02); };
  grab(me); b.protect = 0; me.protect = 0; G.damage({ from: 'b1', to: 'me', dmg: 5, slot: 0 }); put(me, 90, 0, -3.9); run(0.1);
  ok(!me.alive && b.kills === 1 && last('kill').tags.includes('parcel') && P.by === null, 'Träger ins Wasser gestoßen: Kill mit Zusatz');
  run(1); ok(P.state === 'wait' && !Z.on && last('parcel', 'wet'), 'Und das Paket ist weg');
  G.spawn(me); grab(b); ok(P.by === 'b1' && b.errand.must, 'Der Nächste hat es');
  b.protect = 0; kill(G, me, b); run(0.5); ok(!b.errand, 'Wer tot ist, hat keinen Auftrag mehr', JSON.stringify(b.errand));
  G.spawn(b); run(0.3); ok(!b.errand?.must, 'Nach dem Respawn rennt er nicht mehr zum Ring');
  if (P.state === 'free') { put(me, P.x, P.z); run(0.02); } else grab(me);
  const left = P.left; G.remove('me'); ok(G.mode.hud(b).text === 'Hol es dir' && G.mode.hud(b).title === 'Jemand hat das Paket', 'Träger geht aus dem Spiel, die Zeile hält das aus');
  run(0.5); ok(P.state === 'free' && P.by === null && P.left < left && [P.x, P.y, P.z].every(Number.isFinite), 'Es fällt zu Boden, die Uhr läuft weiter');
  put(b, P.x, P.z); run(0.02); ok(P.by === 'b1', 'Und der Nächste darf es nehmen');
  G.match.left = 0.01; run(0.02); const n = log.filter(([t]) => t === 'parcel').length, s = b.score;
  put(b, Z.x, Z.z); run(25); ok(G.match.phase === 'end' && b.score === s && log.filter(([t]) => t === 'parcel').length === n, 'Nach dem Ende kein Abliefern, kein Ticken, kein Knall');
}
{
  const { G, me, run } = setup('paket', { places: [[0, 0]] }); run(8);
  ok(G.mode.parcel.state === 'wait' && !G.mode.goal.on && G.mode.hud(me).title === 'Eilpaket', 'Nur ein Startpunkt: kein Paket, aber auch kein Absturz');
  const course = { start: { x: 0, y: 0, z: 0, r: 2 }, finish: { x: 9, y: 0, z: 0, r: 2 } };
  for (const { id } of MODES) { const g = setup(id, { more: { course } }); ok(g.G.mode.id === 'ffa' && !g.G.mode.tick && g.me.allow === null, `Parcours kennt keine Spielart: ${id}`); }
  ok(setup('quatsch').G.mode.id === 'ffa' && setup(undefined).G.mode.id === 'ffa', 'Unbekannte Spielart wird Frei für alle');
}
/* ---- Alles durcheinander: Die Regeln dürfen nie aus dem Tritt kommen */
for (const { id } of MODES) {
  const { G, run, put, log } = setup(id, { people: 6, seed: 4711 }), P = G.mode.parcel, wrong = new Set();
  let r = 99, n = 6; const rnd = (k) => (r = (r * 48271) % 2147483647) % k, one = () => G.fighters[rnd(G.fighters.length)];
  for (let i = 0; i < 1600; i++) {
    const what = rnd(14), a = one(), b = one();
    if (what < 5) { b.protect = 0; if (a !== b) G.damage({ from: a.id, to: b.id, dmg: 20 + rnd(120), slot: a.allow ? a.allow[0] : rnd(5), head: !rnd(4) }); }
    else if (what < 8 && P && P.state === 'free' && a.alive) put(a, P.x, P.z, Math.max(0, P.y - 1)); else if (what === 8 && P?.by && !rnd(12)) { const c = G.byId.get(P.by); if (c?.alive) put(c, G.mode.goal.x, G.mode.goal.z); }
    else if (what < 8 && G.mode.potatoes?.[0]?.by && a.alive) { const k = G.mode.potatoes[0]; put(a, k.x, k.z, Math.max(0, k.y - 1)); } else if (what === 9 && !rnd(4)) put(b, 90, 0, -3.9); else if (what === 10 && !rnd(20)) G.restart(40); else if (what === 11 && !a.alive) G.spawn(a);
    else if (what === 12 && !rnd(12) && G.fighters.length > 3) G.remove(a.id); else if (what === 13 && !rnd(12) && G.fighters.length < 9) G.spawn(G.add({ id: 'n' + n, name: 'Neu ' + n++, kind: 'bot' }));
    run(rnd(3) ? 0.04 : 0.3);
    for (const f of G.fighters) {
      const h = G.mode.hud?.(f), step = Math.min(4, Math.floor(f.score / 500));
      if (![f.score, f.hp, f.s.x, f.s.y, f.s.z, f.flow.v].every(Number.isFinite) || f.score < 0) wrong.add('Zahlen');
      if (id === 'leiter' && G.match.phase === 'play' && (f.step !== step || f.allow[0] !== LADDER.steps[step] || f.score > 2000)) wrong.add(`Stufe ${f.step} bei ${f.score}`);
      if (f.allow && f.alive && G.match.phase === 'play' && f.allow.at(-1) !== 4) wrong.add('Ohne Zange');
      if (h && (!h.title || /undefined|NaN/.test(h.title + h.text) || (h.part !== undefined && !(h.part >= -1e-9 && h.part <= 1)) || (h.left != null && !(h.left > -0.02 && h.left <= PARCEL.time)))) wrong.add('Zeile ' + JSON.stringify(h));
      if (f.errand && ![f.errand.x, f.errand.y, f.errand.z].every(Number.isFinite)) wrong.add('Auftrag');
    }
    if (P && ![P.x, P.y, P.z, P.vx, P.vy, P.vz, P.left].every(Number.isFinite)) wrong.add('Paket');
    const hot = (G.mode.potatoes ?? []).filter((k) => k.by && G.match.phase === 'play');
    if (new Set(hot.map((k) => k.by)).size < hot.length || hot.some((k) => !G.byId.get(k.by)?.alive || ![k.x, k.y, k.z, k.left].every(Number.isFinite) || k.left > k.total)) wrong.add('Kartoffel ' + JSON.stringify(hot));
    if (P && G.match.phase === 'play' && ((P.state === 'held') !== (P.by !== null) || (P.by && !G.byId.get(P.by)) || (P.state === 'wait') === G.mode.goal.on)) wrong.add(`Zustand ${P.state} ${P.by} ${G.mode.goal.on}`);
  }
  const c = (t, w) => log.filter(([x, d]) => x === t && (!w || d.what === w)).length;
  ok(!wrong.size && (id === 'kartoffel' ? c('potato', 'boom') > 5 && c('potato', 'pass') > 20 : c('kill') > 100), `Durcheinander: ${id}`, [...wrong].slice(0, 4).join('; ') || `${c('kill')} Kills, ${c('match') - 1} Rundenwechsel${P ? `, ${c('parcel', 'grab')}-mal gegriffen, ${c('parcel', 'deliver')} abgeliefert, ${c('parcel', 'burst')} geplatzt` : ''}${id === 'kartoffel' ? `, ${c('potato', 'pass')}-mal weitergegeben, ${c('potato', 'boom')}-mal hochgegangen` : ''}`);
}
/* ---- Heiße Kartoffel: einer hat sie, Berühren gibt sie weiter, der Zünder läuft durch */
const spread = (S, except = []) => S.G.fighters.forEach((f, i) => { if (f.alive && !except.includes(f)) S.put(f, PLACES[i % 8][0], PLACES[i % 8][1]); });
{
  const S = setup('kartoffel', { weapons: logic }), { G, me, b, run, put, last, log } = S, P = () => G.mode.potatoes[0], c = G.byId.get('b2'), n = (what) => log.filter(([t, d]) => t === 'potato' && d.what === what).length;
  spread(S); run(POTATO.first - 0.2); ok(!P().by && G.mode.hud(me).text === 'Gleich bekommt sie jemand', 'Am Anfang kurz Ruhe', G.mode.hud(me).text);
  run(0.4); ok(P().by && n('get') === 1 && P().total >= 14 && P().total <= 22, 'Dann hat sie einer, der Zünder brennt 14 bis 22 s', `${P().by}, ${P().total.toFixed(1)} s`);
  ok(G.fighters.every((f) => f.allow.join() === '4' && f.slot === 4), 'Alle haben nur die Zange');
  Object.assign(P(), { by: 'b1', from: null, got: G.time - 9, total: 20, left: 20 }); spread(S); run(0.25);
  const h = G.mode.hud(b), o = G.mode.hud(me);
  ok(h.hot && h.title === 'Gib sie weiter' && h.at && !('left' in h) && o.title === 'Bot 1 hat die Kartoffel' && o.at === P() && !('left' in o), 'Der Träger liest, was zu tun ist, alle anderen, wer sie hat. Die Zeit verrät keiner', JSON.stringify([h, o.title, o.text]));
  ok(b.errand.must && [me, c, G.byId.get('b3')].some((f) => near(f.s.x, b.errand.x, 0.5) && near(f.s.z, b.errand.z, 0.5)), 'Bot mit Kartoffel rennt zu einem anderen', JSON.stringify(b.errand));
  const left = P().left; put(me, b.s.x + 1, b.s.z); run(M.tick * 2);
  ok(P().by === 'me' && last('potato', 'pass').from === 'b1' && last('potato', 'pass').to === 'me', 'Berühren gibt sie weiter');
  ok(near(P().left, left, 0.05) && P().total === 20, 'Und der Zünder läuft dabei weiter', P().left.toFixed(2));
  ok(log.some(([t, d]) => t === 'call' && d.to === 'me' && d.big === 'Du hast die Kartoffel' && d.mid === 'Mit Gruß von Bot 1'), 'Groß in der Mitte steht, von wem');
  put(c, me.s.x + 1, me.s.z); run(POTATO.hold - 0.1); ok(P().by === 'me', 'Kurz klebt sie, sonst wandert sie im Gedränge sofort weiter'); run(0.2); ok(P().by === 'b2', 'Danach geht sie an den Nächsten');
  spread(S, [me]); Object.assign(P(), { by: 'me', from: 'b1', got: G.time }); put(b, me.s.x + 1, me.s.z); run(POTATO.back - 0.1); ok(P().by === 'me', 'Zurückgeben geht erst nach 2 s'); run(0.2); ok(P().by === 'b1', 'Dann aber schon');
  // Zange: Der Träger gibt sie damit weiter, ein Freier schubst nur. Leben kostet beides nicht
  const hit = (k, f) => { spread(S, [k, f]); put(k, 0, 0); put(f, 0, -2.2); k.protect = f.protect = 0; log.length = 0; for (let i = 0; i < 40; i++) G.tick(M.tick, new Map([[k.id, { f: 0, r: 0, yaw: 0, pitch: 0, fire: true, fireTap: !i, slot: -1 }], [f.id, { f: 0, r: 0, yaw: 0, pitch: 0, slot: -1 }]])); return last('hit'); };
  Object.assign(P(), { by: 'me', from: null, got: G.time - 9 });
  ok(hit(me, b)?.to === 'b1' && P().by === 'b1' && b.hp === 100 && !last('hurt'), 'Zangentreffer gibt sie weiter und tut nicht weh', b.hp);
  Object.assign(P(), { by: 'b3', from: null, got: G.time - 9 }); const z = b.s.z;
  ok(hit(me, b)?.to === 'b1' && P().by === 'b3' && b.hp === 100 && last('push') && b.s.z < -2.4, 'Wer sie nicht hat, schubst nur', (b.s.z).toFixed(1));
}
/* ---- Knapp vor dem Knall weitergegeben: Weil sie an einem klebt, brennt sie noch so lange, dass man sie loswerden kann. Einmal, dann ist Schluss */
{
  const S = setup('kartoffel', { people: 5 }), { G, me, b, run, put } = S, P = () => G.mode.potatoes[0], [c, d] = ['b2', 'b3'].map((id) => G.byId.get(id)), bar = (f) => G.mode.hud(f).part;
  const give = (from, to, left, more) => { spread(S, [from]); if (more) Object.assign(P(), { by: from.id, from: null, got: G.time - 9, total: 20, left, ...more }); P().left = left; P().got = G.time - 9; const was = bar(from); put(to, from.s.x + 1, from.s.z); run(M.tick * 2); return bar(to) - was; };
  run(POTATO.first + 0.1); const jump = give(b, me, 0.3, { spared: false });
  ok(P().by === 'me' && near(P().left, POTATO.spare, 0.03) && POTATO.late > POTATO.hold && POTATO.spare > POTATO.hold + 1, 'Mit 0,3 s Rest übergeben: Der Nächste hat noch Zeit', `${P().left.toFixed(2)} s`);
  ok(jump >= 0 && jump < 0.01, 'Der Balken springt dabei nicht zurück', jump.toFixed(3));
  spread(S, [me]); put(c, me.s.x + 1, me.s.z); let t = 0; while (P().by === 'me' && t < 9) { run(M.tick); t += M.tick; }
  ok(P().by === 'b2' && near(t, POTATO.hold, 0.05), 'Steht einer daneben, wird man sie los', `nach ${t.toFixed(2)} s`);
  give(c, d, 0.3); ok(P().by === 'b3' && P().left < 0.3, 'Beim zweiten Mal gibt es nichts mehr dazu, sonst ginge sie im Gedränge nie hoch', `${P().left.toFixed(2)} s`);
  run(0.35); ok(!P().by && !d.alive, 'Und sie geht hoch'); run(POTATO.pause + 0.1); ok(P().by && !P().spared && P().total <= POTATO.fuse[1], 'Die nächste fängt von vorn an');
  const f = G.byId.get(P().by), o = f === me ? b : me; if (!o.alive) G.spawn(o); give(f, o, POTATO.late + 0.1); ok(P().by === o.id && near(P().left, POTATO.late + 0.1, 0.03) && !P().spared, 'Ist noch genug Zeit, läuft der Zünder einfach weiter', `${P().left.toFixed(2)} s`);
}
/* ---- Sie geht hoch */
{
  const S = setup('kartoffel', { people: 5 }), { G, me, b, run, put, last, log } = S, P = () => G.mode.potatoes[0], c = G.byId.get('b2'), d = G.byId.get('b3');
  run(POTATO.first + 0.1); spread(S); put(b, 0, 0); put(c, 3, 0); for (const f of G.fighters) f.score = 0;
  Object.assign(P(), { by: 'b1', from: 'me', got: G.time, total: 20, left: 0.05 }); me.protect = c.protect = 0; run(0.06);
  ok(!b.alive && last('kill').from === 'me' && last('kill').to === 'b1' && last('kill').tags.includes('potato') && me.kills === 1, 'Der Träger ist raus, der Kill gehört dem, der sie ihm gab', last('kill').tags.join());
  ok(me.score > d.score && d.score === POTATO.alive && c.score === d.score && b.score === 0, 'Alle Überlebenden bekommen Punkte, er am meisten', [me, b, c, d].map((f) => f.score).join());
  ok(c.hp === 100 && c.s.vx > 5 && c.s.vy > 3 && Math.hypot(d.s.vx, d.s.vz) < 0.1, 'Wer nah dran steht, fliegt weg, ohne Schaden', c.s.vx.toFixed(1));
  ok(last('potato', 'boom').to === 'b1' && last('potato', 'boom').from === 'me' && last('potato', 'boom').left === 0 && last('boom'), 'Ereignisse für Bild und Ton');
  ok(log.some(([t, x]) => t === 'call' && x.to === 'me' && x.big === 'Untergejubelt') && !P().by, 'Ansage für ihn, dann Pause');
  const who = new Set(); let t = 0; while (!P().by) { run(M.tick); t += M.tick; } ok(near(t, POTATO.pause, 0.1), 'Nach 3 s bekommt sie der Nächste', t.toFixed(2));
  for (let i = 0; i < 60; i++) { const x = P().by; P().left = 0; P().got = G.time; run(M.tick * 2); if (P().last !== x) who.add('falsch'); P().t = 0; for (const f of G.fighters) if (!f.alive) G.spawn(f); run(M.tick * 2); if (P().by === x) who.add('zweimal'); who.add(P().by); }
  ok(who.size === 5 && !who.has('zweimal') && !who.has('falsch'), 'Nie zweimal hintereinander derselbe, aber jeder kommt mal dran', [...who].join());
  // Ins Wasser hilft nicht, und wer geht, nimmt sie nicht mit
  spread(S); Object.assign(P(), { by: 'b1', from: 'b2', got: G.time - 8, total: 20, left: 9 }); run(0.05); const k = c.kills; put(b, 90, 0, -3.9); run(0.1);
  ok(!b.alive && c.kills === k + 1 && last('kill').tags.includes('potato') && !P().by, 'Damit ins Wasser springen hilft nicht, der Kill gehört trotzdem dem anderen');
  spread(S); run(3.2); Object.assign(P(), { by: 'b2', from: null, got: G.time }); G.remove('b2'); ok(G.mode.hud(me).title === 'Jemand hat die Kartoffel', 'Träger geht aus dem Spiel, die Zeile hält das aus'); run(1.2); ok(P().by && P().by !== 'b2', 'Ein anderer bekommt sie', P().by);
  G.match.left = 0; run(0.05); const m = log.length; put(d, P().x, P().z); run(20); ok(!log.slice(m).some(([x]) => x === 'potato'), 'Nach dem Ende kein Ticken, kein Knall');
}
/* ---- Wer sie hat, ist schneller und hat den Haken sofort wieder, aber nur solange */
{
  const S = setup('kartoffel', { weapons: logic }), { G, me, b, put } = S, P = () => G.mode.potatoes[0]; S.run(POTATO.first + 0.1);
  const dash = (hot, hop) => { spread(S); put(me, 0, 50); Object.assign(P(), { by: hot ? 'me' : 'b3', from: null, got: G.time, total: 22, left: 22 }); me.s.hookReady = me.s.time + 3; let was = true; for (let i = 0; i < 2.5 / M.tick; i++) { const g = me.s.ground; S.run(M.tick * 0.9, { f: 1, yaw: 0, jump: hop, jumpTap: hop && g && !was }); was = g; } return Math.hypot(me.s.vx, me.s.vz); };
  const run0 = dash(false, false), run1 = dash(true, false), hop0 = dash(false, true), hop1 = dash(true, true);
  ok(run1 > run0 + 1.5 && hop1 > hop0 + 3 && hop1 < POTATO.top + 1.5, 'Mit der Kartoffel läuft und hüpft man schneller', [run0, run1, hop0, hop1].map((v) => v.toFixed(1)).join(' '));
  ok(me.s.hookReady <= me.s.time, 'Und der Haken ist sofort wieder da');
  P().got = G.time - 9; put(b, me.s.x + 1, me.s.z); b.protect = 0; S.run(0.05); ok(P().by === 'b1' && me.s.speedMul < 1.2, 'Danach läuft man wieder normal', me.s.speedMul);
}
/* ---- Ab 7 Kämpfern zwei Kartoffeln, nie beide bei einem. Einfache Läufer: Übergabe im Schnitt nach 4 bis 9 s (zu fünft über 17 Startwerte 4,7 s), niemand steht herum */
for (const [people, two] of [[5, 1], [8, 2]]) {
  let sum = 0, held = 0, passes = 0, still = 0, longest = 0, both = 0, most = 0, booms = 0, oldest = 0; const away = [];
  for (const seed of [3, 11, 29]) {
    const { G, bus } = setup('kartoffel', { people, seed, floor: [-60, -60, 60, 60], weapons: logic }), slow = new Map();
    G.byId.get('me').kind = 'bot'; G.restart(1e5);
    bus.on('potato', (d) => { if (d.what === 'pass') passes++; if (d.what === 'boom') booms++; });
    const lit = new Map(); // seit wann sie brennt
    for (let i = 0; i < 150 / M.tick; i++) {
      for (const p of G.mode.potatoes) { if (!p.by) lit.delete(p); else if (!lit.has(p)) lit.set(p, G.time); else oldest = Math.max(oldest, G.time - lit.get(p)); }
      const hot = G.mode.potatoes.filter((p) => p.by); most = Math.max(most, hot.length); held += hot.length * M.tick; if (hot.length === 2 && hot[0].by === hot[1].by) both++;
      G.tick(M.tick, new Map(G.fighters.map((f) => {
        const e = f.errand ?? { x: 0, z: 0 }, tap = f.s.ground && !f.wasG; f.wasG = f.s.ground;
        return [f.id, { f: 1, r: 0, yaw: Math.atan2(f.s.x - e.x, f.s.z - e.z), pitch: 0, jump: true, jumpTap: tap, slot: -1 }];
      })));
      for (const p of hot) { const f = G.byId.get(p.by); if (!f?.alive) continue; const k = Math.hypot(f.s.vx, f.s.vz) < 3 ? (slow.get(f.id) ?? 0) + M.tick : 0; slow.set(f.id, k); longest = Math.max(longest, k); }
      if (i % 64 === 0) for (const f of G.fighters) if (f.alive && f.errand && !hot.some((p) => p.by === f.id)) { const p = hot.map((q) => G.byId.get(q.by)?.s).filter(Boolean).sort((u, v) => Math.hypot(u.x - f.s.x, u.z - f.s.z) - Math.hypot(v.x - f.s.x, v.z - f.s.z))[0]; if (p) away.push(Math.hypot(f.errand.x - p.x, f.errand.z - p.z) > 20); }
    }
  }
  ok(most === two && !both, `${people} Kämpfer: ${two} ${two > 1 ? 'Kartoffeln' : 'Kartoffel'}, nie beide bei einem`, most);
  ok(held / passes > 4 && held / passes < 9, 'Im Schnitt ist man sie nach 4 bis 9 s los', `${(held / passes).toFixed(1)} s, ${passes} Übergaben, ${booms}-mal hochgegangen`);
  ok(oldest > POTATO.fuse[0] && oldest < POTATO.fuse[1] + POTATO.spare + 0.1, 'Keine geht endlos hin und her', `spätestens nach ${oldest.toFixed(1)} s hochgegangen`);
  ok(longest < 1, 'Der Träger steht nie herum', `${longest.toFixed(2)} s`);
  ok(away.filter(Boolean).length > away.length * 0.9, 'Die anderen laufen weg von ihm', `${(away.filter(Boolean).length / away.length * 100).toFixed(0)} %`);
}
/* ---- Auf den echten Karten: Paket und Ring liegen weit auseinander und auf festem Boden */
for (const [name, file] of [['Kranplatz', '../js/map.js'], ['Freibad', '../modules/maps/freibad.js']]) {
  const map = (await import(file)).buildMap(), world = new World(map.solids, map.water?.y), bus = createBus(), all = [], none = new Map(); let r = 5, gone = 0;
  const G = createGame({ map, world, bus, rules: 'paket', rng: () => (r = (r * 16807) % 2147483647) / 2147483647 }), P = G.mode.parcel, Z = G.mode.goal;
  const bare = new Set(), ring = (x, y, z) => { for (let a = 0; a < 6.28; a += 0.1) for (const k of [0, 0.5, 1]) { const px = x + Math.cos(a) * k * Z.r, pz = z + Math.sin(a) * k * Z.r, H = world.ray(px, y + 1.5, pz, 0, -1, 0, 4); if (!H.brush || H.ny < 0.98 || Math.abs(H.t - 1.5) > 0.1) return false; } return true; };
  bus.on('parcel', (d) => { if (d.what === 'drop' && !ring(Z.x, Z.y, Z.z)) bare.add(`${Z.x.toFixed(1)}, ${Z.z.toFixed(1)}`); if (d.what === 'drop') all.push({ far: Math.hypot(P.x - Z.x, P.z - Z.z), x: P.x, z: P.z }); if (d.what === 'wet' || d.what === 'burst') gone++; if (d.what === 'gone') Object.assign(all.at(-1), { rest: P.rest, off: Math.hypot(P.x - all.at(-1).x, P.z - all.at(-1).z), foot: !!world.ray(P.x, P.y, P.z, 0, -1, 0, 0.6).brush }); });
  G.restart(1e5); for (let i = 0; i < 128 * 320; i++) G.tick(M.tick, none);
  const done = all.filter((d) => 'rest' in d), far = Math.min(...all.map((d) => d.far));
  ok(done.length > 15 && !gone && far > 40 && done.every((d) => d.rest && d.foot && d.off < 3), `${name}: ${done.length} Pakete liegen sauber`, `kürzester Weg ${far.toFixed(0)} m`);
  ok(!bare.size && new Set(map.rings.map((p) => p.from)).size >= 7, `${name}: Der Ring liegt immer ganz auf ebenem, freiem Boden`, bare.size ? [...bare].join(' | ') : `${map.rings.length} Plätze`);
  if (name !== 'Kranplatz') continue;
  // Nur Sniper mit echten Bots: Schießt überhaupt jemand?
  const { createBots } = await import('../modules/bots/index.js'), bus2 = createBus(), g = createGame({ map, world, bus: bus2, weapons: logic, rules: 'lotse' }), bots = createBots({ map, world, weapons: logic.WEAPONS, difficulty: 'schwitzer' });
  let shots = 0; bus2.on('shot', (d) => { shots += d.slot === 2; });
  for (let i = 0; i < 7; i++) g.add({ ...bots.add({ difficulty: 'schwitzer' }), kind: 'bot' });
  g.restart(); for (let i = 0; i < 128 * 25; i++) g.tick(M.tick, bots.update(M.tick, g.fighters, g.time) ?? none);
  ok(shots > 5, 'Nur Sniper: Die Bots schießen auch', `${shots} Schüsse in 25 s`);
}
console.log(bad ? `\n${bad} Fehler` : '\nalles grün');
process.exit(bad ? 1 : 0);
