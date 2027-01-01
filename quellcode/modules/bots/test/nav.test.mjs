// Prüft das Wegenetz: Bauzeit, Startpunkte, Pfade, Speichern und Laden.
// node modules/bots/test/nav.test.mjs [modules/maps/freibad.js]
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { World, makeBrush } from '../../../js/world.js';
import { buildNav, loadNav, navSteps, openNav, KIND, TRICK } from '../nav.js';
import { HOOK } from '../tricks.js';
import { createRng } from '../core.js';
import { NAVS } from '../baked/index.js';
import { loadMap } from './arena.mjs';

const map = await loadMap(process.argv[2] ? pathToFileURL(resolve(process.argv[2])).href : undefined), world = new World(map.solids, map.water?.y);
let bad = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}  ${info}`); if (!cond) bad++; };
// Rechenzeit dieses Threads, wenn Node sie hergibt. Auf der Uhr stünde auch, wie lange andere Prozesse den Kern hatten.
const now = () => { const u = process.threadCpuUsage?.(); return u ? (u.user + u.system) / 1000 : performance.now(); };
const ms = (fn) => { const t = now(), r = fn(); return [r, now() - t]; };
const count = (nav) => { const n = {}; for (const l of nav.edges) for (const e of l) n[KIND[e.kind]] = (n[KIND[e.kind]] ?? 0) + 1; return JSON.stringify(n); };

const [nav, t1] = ms(() => buildNav(map, world)), slices = [], it = navSteps(map, world);
for (let r; !r?.done;) { const t = performance.now(); r = it.next(); slices.push(performance.now() - t); }
const tBuild = Math.min(t1, ms(() => buildNav(map, world))[1], ms(() => buildNav(map, world))[1]); // andere Prozesse stören, der schnellste zählt
slices.sort((a, b) => a - b);
console.log(`     ${slices.length} Portionen, Median ${slices[slices.length >> 1].toFixed(2)} ms, 99 % unter ${slices[Math.floor(slices.length * 0.99)].toFixed(2)} ms`);
ok('Bauzeit unter 0,5 s', tBuild < 500, `${tBuild.toFixed(0)} ms, ${nav.n} Zellen, ${nav.nodes.length} Knoten, davon ${nav.home.length} im Hauptteil, Kanten ${count(nav)}`);
const lost = map.spawns.filter((s) => { const c = nav.cellAt(s.x, s.y, s.z); return c < 0 || nav.comp[nav.own[c]] !== nav.mainPart; });
ok('Alle Startpunkte im Hauptteil', !lost.length, `${map.spawns.length} Startpunkte`);

const file = nav.save(), [first, tFirst] = ms(() => loadNav(map, world, file)), times = [];
let twin = first;
for (let i = 0; i < 9; i++) { const [n, t] = ms(() => loadNav(map, world, file)); times.push(t); twin = n; }
times.sort((a, b) => a - b);
ok('Laden geht schnell', tFirst < 100 && times[4] < 25, `beim ersten Mal ${tFirst.toFixed(1)} ms, danach ${times[4].toFixed(1)} ms, Datei ${(file.data.length / 1024).toFixed(0)} KB`);
ok('Datei unter 300 KB', file.data.length < 300 * 1024);
ok('Niemand steht auf den Randwänden', !nav.y.some((y) => y > (map.max?.[1] ?? 1e9) + 12), `höchste Zelle ${Math.max(...nav.y).toFixed(1)}, Karte bis ${map.max?.[1].toFixed(1)}`);
const same = ['start', 'y', 'clear', 'ix', 'iz', 'pad', 'nb', 'wall', 'drop', 'own', 'nodes', 'comp', 'home'].filter((k) => nav[k].length !== twin[k].length || nav[k].some((v, i) => v !== twin[k][i]));
ok('Geladene Zellen gleichen den gebauten', !same.length, same.join(' '));

const pairs = (n) => { const r = createRng(5), out = []; for (let i = 0; i < n; i++) out.push([Math.floor(r.next() * nav.n), Math.floor(r.next() * nav.n)]); return out; };
const list = pairs(3000), rules = [undefined, (e) => (e.kind === TRICK ? Infinity : e.kind === 3 ? 0.35 : 0)];
let diff = 0, none = 0, len = 0;
for (const [a, b] of list) for (const allow of rules) {
  const p = nav.path(a, b, allow), q = twin.path(a, b, allow);
  if (!p || !q) { none++; if (!!p !== !!q) diff++; continue; }
  len += p.length;
  if (p.length !== q.length || p.time !== q.time || p.some((e, i) => e.from !== q[i].from || e.to !== q[i].to || e.kind !== q[i].kind)) diff++;
}
ok('Gleiche Wege im gebauten und geladenen Netz', diff === 0, `${list.length * 2} Wege verglichen, ${none} davon ohne Verbindung`);
const [, tPath] = ms(() => { for (const [a, b] of list) twin.path(a, b, rules[1]); });
console.log(`     ${(tPath / list.length).toFixed(3)} ms pro Weg, Ø ${(len / (list.length * 2 - none)).toFixed(1)} Kanten`);

const other = { ...map, solids: map.solids.slice(1) };
ok('Andere Karte: Datei wird abgelehnt', loadNav(other, new World(other.solids), file) === null);
ok('openNav nimmt fertige Netze, Dateien und gar nichts', openNav(map, world, nav) === nav && openNav(map, world, { default: file }).n === nav.n && openNav(map, world, { ...file, hash: 1 }).n === nav.n);
ok('Abgeschnittene Datei wird abgelehnt', loadNav(map, world, { ...file, data: file.data.slice(0, 5000) }) === null);

// Kleine Bühne: ein Steg zwischen zwei Plätzen, von einer Sprungplatte ganz ausgefüllt, darüber ein Körper nur für Strahlen, außen eine Randwand
{
  const box = (x0, y0, z0, x1, y1, z1, o = {}) => makeBrush([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], o);
  const air = box(-14, 1, -2, -10, 2, 2, { air: true }), wall = box(-20, -1, 8, 20, 45, 10, { clip: true }), low = box(-19, 0, -7, -15, 1.5, -4, { clip: true });
  const solids = [box(-20, -1, -8, -5, 0, 8), box(-5, -1, -1.4, 5, 0, 1.4), box(5, -1, -8, 20, 0, 8), air, wall, low], set = (pads) => ({ solids, pads, spawns: [{ x: -12, y: 0, z: -5 }], min: [-20, -1, -8], max: [20, 12, 8], killY: -6 });
  const free = buildNav(set([]), new World(solids)), full = buildNav(set([{ x: 0, y: 0, z: 0, r: 1.6, vx: 0, vy: 16, vz: 0 }]), new World(solids)), at = (n, x, y, z) => n.cellAt(x, y, z, 0.3, 0);
  ok('Körper mit air tragen niemanden', !free.y.some((y, c) => Math.abs(y - 2) < 0.1 && Math.abs(free.X(c) + 12) < 2.4) && free.y[at(free, -12, 0, 0)] === 0 && free.clear[at(free, -12, 0, 0)] > 20);
  ok('Randwand trägt niemanden, niedriger unsichtbarer Körper schon', !free.y.some((y) => y > 12) && at(free, -17, 1.5, -5.5) >= 0);
  ok('Haken halten an air, nicht an Randwand und Glattem', free.holds(air) && !free.holds(wall) && free.holds(low) && !free.holds({ ...low, slick: true }));
  const [a, b] = [free, full].map((n) => n.path(at(n, -8, 0, 0), at(n, 8, 0, 0), (e) => (e.kind === 0 ? 0 : Infinity)));
  ok('Über eine Platte kommt man nicht zu Fuß', a?.length > 0 && b === null);
  ok('Neben der Platte ist es eng', full.wall[at(full, -2.5, 0, 0)] < 2 && free.wall[at(free, -2.5, 0, 0)] >= 2);
}

// Vorberechnete Datei dieser Karte: Tricks überstehen das Speichern und kleine Umbauten an der Karte
const baked = Object.hasOwn(NAVS, map.id) ? (await NAVS[map.id]()).default : null, full = loadNav(map, world, baked);
// Ältere Dateien haben noch Haken an den Randwänden und Ziele darauf, die sollen beim Umziehen wegfallen
const fair = (n, p) => { let ok = false; n.world._each(p.x - 0.2, p.y - 0.2, p.z - 0.2, p.x + 0.2, p.y + 0.2, p.z + 0.2, (b) => { ok ||= n.holds(b); }); return ok; };
const tricks = (n) => n.edges.flat().filter((e) => e.kind === TRICK), moves = (n) => tricks(n).filter((e) => e.acts.length && Math.max(n.y[e.from], n.y[e.to]) < n.roof && e.acts.every((a) => a.kind !== HOOK || fair(n, a))).length;
if (!baked) console.log('     keine vorberechnete Datei für diese Karte');
else if (!full) console.log('     Die vorberechnete Datei passt nicht zur Karte. Neu rechnen: node modules/bots/tools/bake.mjs');
else {
  ok('Gebackenes Netz überlebt Speichern und Laden', full.save().data === baked.data, `${tricks(full).length} Tricks, ${full.ropes.length} Rettungsleinen, ${full.peaks.length} Plätze nur mit Tricks`);
  const b = map.solids[map.solids.length >> 1], built = { ...map, solids: map.solids.filter((x) => x !== b) }, W = new World(built.solids, map.water?.y), n = buildNav(built, W, baked);
  ok('Karte umgebaut: Tricks ziehen mit um', moves(n) > moves(full) * 0.9 && n.ropes.length >= full.ropes.filter((p) => fair(full, p)).length * 0.9, `${moves(n)} von ${moves(full)}, Rettungsleinen ${n.ropes.length} von ${full.ropes.filter((p) => fair(full, p)).length}`);
}
console.log(bad ? `\n${bad} Fehler` : '\nalles grün');
process.exit(bad ? 1 : 0);
