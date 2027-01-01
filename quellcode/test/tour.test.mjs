// Tagestour: 63 Tage bauen und beweisen. Der Autopilot kommt an, die Strecke ist lang genug, nichts liegt übereinander, niemand startet in einer Wand.
// Ansehen, was an einem Tag los ist: node tools/tour.mjs 2026-12-31
import { createHash } from 'node:crypto';
import { plan, buildMap, today, hardOf, GHOST } from '../js/tour.js';
import { PARTS, fallTime } from '../js/tour-parts.js';
import { createRun } from '../js/tour-run.js';
import { MEDALS, medalOf, squares, resultText, openDay } from '../js/tour-card.js';
import { World } from '../js/world.js';
import { unpack, pose, newGhost } from '../js/ghost.js';
import { quick, gather, finish } from '../js/tour-light.js';
import { buildMesh } from '../js/meshgen.js';
import { lightOf } from '../js/light.js';

let bad = 0;
const ok = (n, c, t = '') => { console.log(c ? 'ok  ' : 'FAIL', n, t); if (!c) bad++; };
const DAYS = 63, first = new Date('2026-12-28T12:00:00'), dayAt = (i) => { const d = new Date(first); d.setDate(d.getDate() + i); return today(d); };
const meets = (a, b, m = 0) => a[0] - m < b[2] && a[2] + m > b[0] && a[1] - m < b[3] && a[3] + m > b[1];
const boxOf = (b) => [0, 2].map((k) => Math.min(...b.verts.map((v) => v[k]))).concat([0, 2].map((k) => Math.max(...b.verts.map((v) => v[k]))));

Math.random = () => { throw new Error('Die Tagestour darf nicht würfeln, sonst bekommt jeder eine andere'); };
// Ein Abschnitt für sich, aus dem Stand vom Checkpoint, wie nach einem Sturz. hands(A, q, i) sind Augen und Finger
function alone({ list, course: C, kit }, k, hands) {
  const at = [C.start, ...C.checkpoints, C.finish], L = C.lessons[k], R = createRun({ course: { start: at[k], checkpoints: [at[k + 1]], finish: { x: 1e9, y: 0, z: 0, r: 1 }, lessons: [L, L] }, pads: [], killY: -2.6 });
  PARTS.hand = { drive: () => (A) => hands(A, A.q, A.i) }; R.begin();
  const ok = R.drive(0, 'hand', list[k].p, list[k].y, list[k].F, kit.solids, kit.pads); delete PARTS.hand;
  return ok && R.me.s;
}
const wrong = { zeit: [], enge: [], raus: [], start: [], wand: [], marken: [], zahl: [], halten: [], platte: [] }, times = [], kinds = {}, moods = new Set(); let skims = 0, flights = 0;
for (let i = 0; i < DAYS; i++) {
  const day = dayAt(i), T = plan(day), { list, course, kit, R } = T, t = R.time;
  times.push(t); moods.add(T.mood.id); for (const s of list) kinds[s.id] = (kinds[s.id] ?? 0) + 1;
  if (!(t >= 25 && t <= 60)) wrong.zeit.push(`${day} ${t}`);
  if (list.length < 7 || list.length > 9 || course.checkpoints.length !== list.length - 1 || course.lessons.length !== list.length) wrong.zahl.push(day);
  // Gemessen an den Körpern selbst, nicht an den geplanten Grundflächen. Nachbarn berühren sich an ihrer Plattform
  const real = T.bodies.map((b) => b.solids.map(boxOf));
  for (const [k, s] of list.entries()) {
    if (real[k].some((q) => ![...s.boxes, s.end].some((f) => meets(q, f)))) wrong.raus.push(`${day} ${k + 1} ${s.id}`);
    for (let j = 0; j < k - 1; j++) if (real[k].some((q) => real[j].some((p) => meets(p, q, 1)))) wrong.enge.push(`${day} ${j + 1} ${list[j].id} und ${k + 1} ${s.id}`);
  }
  const w = new World(kit.solids, -2.2);
  for (const c of [course.start, ...course.checkpoints, course.finish]) if (w.solid(c.x, c.y + 0.1, c.z, 0.4, 1.8) || !w.solid(c.x, c.y - 0.4, c.z, 0.2, 0.3)) wrong.start.push(`${day} ${c.x} ${c.z}`);
  // Der Vorläufer auf der ganzen Strecke: steckt nirgends drin (an Stufen sinken die Füße zwischen zwei Zeilen kurz ein), berührt jeden Checkpoint
  const tape = unpack(R.guide()), f = newGhost(tape, 'r', 0);
  for (let q = 0; q < tape.time; q += 0.05) { pose(tape, q, f); if (w.solid(f.s.x, f.s.y + 0.32, f.s.z, 0.25, 0.6)) { wrong.wand.push(`${day} ${q.toFixed(2)} s`); break; } }
  if (tape.marks.length !== course.checkpoints.length || tape.marks.some((m, k) => { pose(tape, m, f); const c = course.checkpoints[k]; return m <= (tape.marks[k - 1] ?? 0) || Math.hypot(f.s.x - c.x, f.s.z - c.z) > c.r + 0.8; })) wrong.marken.push(day);
  if (day < '2027') continue; // die neuen Regeln gelten erst ab 1.1.2027
  for (const [k, s] of list.entries()) {
    if (s.id === 'flitschen' && ++skims && !alone(T, k, (A, q, i) => { i.f = 1; A.look(q.u + 9, 0); i.jump = q.u > 4.7; })) wrong.halten.push(`${day} ${s.p.gap} m aus ${s.y} m Höhe`);
    // Mit W, mit S und ohne Taste landet man am selben Fleck, auch wenn man die Platte nur am Rand erwischt: 2,5 m vor der Mitte, damit zum Abbiegen Platz bleibt
    if (s.id === 'platte') for (const [f, v] of [[1, 0], [1, 1.2], [-1, -1.2], [0, 0]]) {
      const e = alone(T, k, (A, q, i) => { i.f = q.ground ? 1 : f; A.look(q.u + 6, q.ground ? v : q.v); }), fly = e && fallTime(e.vy, e.y - s.y1), [u, w] = e ? s.F.to(e.x + e.vx * fly, e.z + e.vz * fly) : []; flights++;
      if (!e || Math.hypot(u - s.plan.end[0] + 2.5, w) > 0.6) wrong.platte.push(`${day} Taste ${f}`);
    }
  }
}
const list = (a) => a.slice(0, 4).join(' | ');
ok(`${DAYS} Tage: im Ziel nach 25 bis 60 s`, !wrong.zeit.length, list(wrong.zeit) || `${Math.min(...times).toFixed(1)} bis ${Math.max(...times).toFixed(1)} s`);
ok('Sieben bis neun Abschnitte, ein Checkpoint dazwischen', !wrong.zahl.length, list(wrong.zahl));
ok('Abschnitte überschneiden sich nicht', !wrong.enge.length, list(wrong.enge)); ok('Jeder Körper liegt in der Grundfläche seines Abschnitts', !wrong.raus.length, list(wrong.raus));
ok('Kein Startpunkt im Körper, überall Boden', !wrong.start.length, list(wrong.start));
ok('Vorläufer steckt nirgends in der ganzen Strecke', !wrong.wand.length, list(wrong.wand)); ok('Vorläufer läuft durch jeden Checkpoint', !wrong.marken.length, list(wrong.marken));
ok('Ab 2027: FLITSCHEN reicht aus dem Stand mit gehaltener Leertaste', skims > 20 && !wrong.halten.length, list(wrong.halten) || `${skims} Tage`); ok('Ab 2027: Platten landen mit jeder Taste am selben Fleck', flights > 80 && !wrong.platte.length, list(wrong.platte) || `${flights} Flüge`);
ok('Alle zehn Abschnitte und alle Stimmungen kommen vor', Object.keys(kinds).length === 10 && moods.size === 6, Object.entries(kinds).map(([k, n]) => `${k} ${n}`).join(', '));
ok('Montag leicht, Sonntag schwer', hardOf('2026-12-28') === 0 && hardOf('2027-01-03') === 1 && hardOf('2026-12-30') > 0);

const shape = (m) => JSON.stringify([m.solids, m.decor].map((l) => l.map((b) => [b.verts, b.col]))) + JSON.stringify(m.course);
const m1 = buildMap('2026-12-31'), one = shape(m1), g1 = GHOST.data; ok('Zweimal gefragt, dieselbe Karte', buildMap('2026-12-31') === m1);
// Prüfsumme auf Millimeter: Wer die Regeln ändert, ändert keine Strecke, auf der schon Bestzeiten stehen
const sum = (...x) => createHash('sha256').update(JSON.stringify(x, (k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 + 0 : v))).digest('hex').slice(0, 16), old = sum(m1.solids.map((b) => b.verts), m1.pads, m1.course);
ok('Der 31.12.2026 bleibt, wie er war', old === '486219e7ca9f6045', old);
// Am 1. Januar heißt sie Neujahrslauf. Neu sind nur die Schilder und die Raketen im Ziel (test/silvester.test.mjs), die Strecke bleibt die gewürfelte
const title = (m) => m.labels.map((l) => l.text).filter((t) => /TOUR|LAUF/.test(t)).join(', '), next = buildMap('2028-01-01'), nextYear = [title(next), next.salute].join(), ny = buildMap('2027-01-01');
ok('Am 1. Januar steht Neujahrslauf auf den Schildern, jedes Jahr', title(ny) === 'NEUJAHRSLAUF 2027, NEUJAHRSLAUF 2027, NEUJAHRSLAUF' && ny.name === 'Neujahrslauf' && ny.salute === 2027 && nextYear === 'NEUJAHRSLAUF 2028, NEUJAHRSLAUF 2028, NEUJAHRSLAUF,2028', title(ny));
ok('und an jedem anderen Tag Tagestour', title(m1) === 'TAGESTOUR 31.12., TAGESTOUR 31.12., TAGESTOUR' && m1.name === 'Tagestour' && !('salute' in m1), title(m1));
const nySum = sum(ny.solids.map((b) => b.verts), ny.pads, ny.course); ok('Körper, Platten und Checkpoints am 1.1.2027 wie vor der Umbenennung', nySum === '1f8f0db01e2d16fa', nySum);
// Pfeile auf dem Boden sind flache Dreiecke mit sechs Ecken
const arrows = buildMap('2027-01-01').decor.filter((b) => b.verts.length === 6 && b.thin).map((b) => ({ q: boxOf(b), y: b.verts[0][1] }));
ok('Bodenpfeile liegen nie übereinander', arrows.length > 9 && !arrows.some((a, i) => arrows.some((b, j) => j < i && Math.abs(a.y - b.y) < 0.05 && meets(a.q, b.q, -0.02))), `${arrows.length} Pfeile`);
const other = shape(buildMap('2027-01-01')); ok('Gleicher Tag, gleiche Strecke, anderer Tag, andere', shape(buildMap('2026-12-31')) === one && GHOST.data === g1 && other !== one);
const map = buildMap('2026-12-31'), C = map.course;
ok('Schlüssel und Ufer passen', map.water.shore.length <= 24 && map.key === 'tour:2026-12-31');

// Lieferschein
const tour = map.tour, M = tour.medals, N = tour.marks.length;
ok('Medaillen der Reihe nach', M.hopfen < tour.pilot && tour.pilot < M.gold && M.gold < M.silber && M.silber < M.bronze, JSON.stringify(M));
ok('Medaille nach Zeit', medalOf(M.hopfen, M)[0] === 'hopfen' && medalOf(tour.pilot, M)[0] === 'gold' && medalOf(M.bronze + 1, M) === null && MEDALS.length === 4);
const run = { time: 41.32, marks: tour.marks.map((t, i) => (i ? t + 5 : t - 1)), falls: tour.marks.map((_, i) => (i === 2 ? 2 : 0)) }, text = resultText(run, tour, 'https://x.de/hops').split('\n');
ok('Kopierter Text: vier Zeilen, ein Quadrat je Abschnitt', text.length === 4 && text[0] === 'HOPS Tagestour 31.12.' && text[1].endsWith('0:41,32 · 2 Stürze') && [...text[2]].length === N && text[3] === 'https://x.de/hops', text.slice(0, 3).join(' / '));
ok('Grün schneller, gelb ohne Sturz, rot gestürzt', squares(run, tour).slice(0, 3).join() === 'gruen,gelb,rot');
const bag = new Map([['hops.progress', JSON.stringify({ times: { tour: 30, fahrschule: 50 } })]]), store = { getItem: (k) => bag.get(k) ?? null, setItem: (k, v) => bag.set(k, v), removeItem: (k) => bag.delete(k) };
for (const d of ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30']) { openDay(store, d); bag.set('hops-geist:tour:' + d, 'x'); }
const Clock = Date; globalThis.Date = class extends Clock { constructor(...a) { super(...(a.length ? a : ['2026-12-31T12:00:00'])); } }; // openDay() schaut nach, ob der Tag heute ist
const book = openDay(store, '2026-12-31'), saved = book.save(run), slower = book.save({ ...run, time: 50 });
ok('Nur die letzten drei Tage bleiben, auch die Geister', Object.keys(JSON.parse(bag.get('hops-tour'))).join() === '2026-12-29,2026-12-30,2026-12-31' && !bag.has('hops-geist:tour:2026-12-28') && bag.has('hops-geist:tour:2026-12-29'));
ok('Bestzeit des Tages', saved.record && !slower.record && openDay(store, '2026-12-31').time === 41.32); ok('Bestzeit von gestern ist weg, die der Fahrschule bleibt', JSON.stringify(JSON.parse(bag.get('hops.progress')).times) === '{"fahrschule":50}');
globalThis.Date = Clock;
for (const [name, text] of Object.entries({ Zahl: '5', Text: '"abc"', wahr: 'true', Müll: '{abc', 'Zahl als Tag': '{"2026-12-31":41.2}', 'Zeit als Text': '{"2026-12-31":{"time":"x"}}' })) { const m = new Map([['hops-tour', text]]), broken = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
  let e = null; try { e = openDay(broken, '2026-12-31').save(run); } catch (err) { e = String(err); } ok(`Kaputter Eintrag (${name}) hält das Spiel nicht auf`, e?.time === run.time && e.tries === 1, JSON.stringify(e)); }

// Licht: ein paar Ecken rechnen, Löcher füllen
const mesh = buildMesh(map), L = lightOf(map), len = Math.hypot(...map.sun), J = { W: mesh.hide, L, sun: map.sun.map((v) => v / len), pos: mesh.pos, nor: mesh.nor }, E = new Float32Array(mesh.count * 3).fill(-1);
E.set(gather(J, 0, 600, 16)); const light = finish(E, mesh.idx, mesh.count, L.max), plain = quick(map, mesh);
const mean = (a, n) => a.slice(0, n).reduce((s, v) => s + v, 0) / n;
ok('Netz bleibt klein genug', mesh.count < 48000, `${mesh.count} Ecken`); ok('Licht: hell, aber nicht überall gleich', mean(light, 1800) > 60 && mean(light, 1800) < 240 && new Set(light.slice(0, 1800)).size > 30 && Math.abs(mean(plain, 1800) - mean(light, 1800)) < 70, `${mean(light, 1800).toFixed(0)}, vorher ${mean(plain, 1800).toFixed(0)}`);
console.log(bad ? `${bad} Fehler` : 'Tagestour: alles in Ordnung'); process.exit(bad ? 1 : 0);
