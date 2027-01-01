// Rechenzeit und Müll. Dasselbe Match läuft mehrmals (gleicher Seed, also jedes Mal genau dieselbe Arbeit), pro Tick zählt das Minimum.
// So bleiben fremde Prozesse und Müllabfuhr draußen, und man sieht, was der Code wirklich kostet. Jede Runde bekommt ein frisches Wegenetz wie im
// Spiel: Was sich das Netz merkt (route.js, tactics.js), ist beim zweiten Mal sonst schon da, und teure Stellen fallen nicht auf.
// node modules/bots/test/perf.mjs [bots, z. B. 8,15] [sekunden=60] [seed=1] [--karte platz:3 oder freibad] [--spielart paket] [--runden 4, mehr bei voller Maschine]
// Darunter: die teuersten Ticks mit Aufteilung, dann wer wie viel Speicher wegwirft (KB pro Sekunde Spielzeit).
import { Session } from 'node:inspector';
import { PerformanceObserver } from 'node:perf_hooks';
import { M } from '../../../js/move.js';
import { createArena, loadMap, navOf } from './arena.mjs';
import { foreignMaps, randomMap } from './worlds.mjs';

const LV = ['chillig', 'normal', 'schwitzer', 'gottlos'];
const args = process.argv.slice(2).filter((a, i, l) => !a.startsWith('--') && !l[i - 1]?.startsWith('--')), at = process.argv.indexOf('--karte');
const sizes = (args[0] ?? '8,15').split(',').map(Number), secs = Number(args[1] ?? 60), seed = Number(args[2] ?? 1), RUNS = Number(process.argv[process.argv.indexOf('--runden') + 1 || 1e9] ?? 4);
const [kind, no] = at > 0 ? process.argv[at + 1].split(':') : [], map = no ? randomMap(+no, { kind }) : kind ? (await foreignMaps()).find((m) => m.id === kind) : await loadMap();
const mode = process.argv.includes('--spielart') ? process.argv[process.argv.indexOf('--spielart') + 1] : undefined;
const start = async (n) => createArena({ map, seed, nav: await navOf(map), rules: mode, levels: Array.from({ length: n }, (_, i) => LV[i % 4]) });
const ticks = Math.round(secs / M.tick), rows = [];
const pause = [], po = new PerformanceObserver((l) => { for (const e of l.getEntries()) pause.push(e.duration); });
po.observe({ entryTypes: ['gc'] });

for (const n of sizes) {
  const best = new Float64Array(ticks).fill(1e9);
  let raw = 0, gcs = 0, gcMax = 0;
  for (let k = 0; k < RUNS; k++) {
    const A = await start(n), up = A.bots.update;
    let i = 0;
    A.bots.update = (...a) => { const t = performance.now(), r = up(...a), ms = performance.now() - t; if (ms < best[i]) best[i] = ms; if (ms > raw && k) raw = ms; i++; return r; };
    pause.length = 0;
    for (let j = 0; j < ticks; j++) A.step();
    await new Promise((r) => setTimeout(r, 5));
    if (k) { gcs += pause.length; gcMax = Math.max(gcMax, ...pause); }
  }
  const S = Float64Array.from(best).sort(), q = (p) => +S[Math.floor((ticks - 1) * p)].toFixed(3), sum = best.reduce((a, b) => a + b, 0);
  rows.push({ bots: n, '% eines Kerns': +(sum / secs / 10).toFixed(2), 'µs/Bot-Tick': +(sum / ticks / n * 1000).toFixed(1), 'Median ms': q(0.5), '99 %': q(0.99), '99,9 %': q(0.999), längster: q(1), 'über 1 ms': S.filter((v) => v > 1).length, 'über 2 ms': S.filter((v) => v > 2).length, 'längster mit Störung': +raw.toFixed(1), 'GC/min': +(gcs / (RUNS - 1) / secs * 60).toFixed(1), 'GC max ms': +gcMax.toFixed(1) });

  // Noch einmal mit Stoppuhren in den Teilen, nur für die teuersten Ticks
  const top = Array.from(best, (ms, i) => [ms, i]).sort((a, b) => b[0] - a[0]).slice(0, 8), want = new Map(top.map(([ms, i]) => [i, ms]));
  const A = await start(n), cost = new Map(), path = A.bots.nav.path;
  const clock = (o, k, name) => { if (!o || typeof o[k] !== 'function' || Object.hasOwn(o, `_${k}`)) return; const go = o[k]; o[`_${k}`] = true; o[k] = function (...a) { const t = performance.now(); try { return go.apply(this, a); } finally { cost.set(name, (cost.get(name) ?? 0) + performance.now() - t); cost.set(`#${name}`, (cost.get(`#${name}`) ?? 0) + 1); } }; };
  clock(A.bots.nav, 'path', 'Wegsuche');
  for (const b of A.bots.bots.values()) { clock(b.senses, 'update', 'Sinne'); clock(b.brain, 'update', 'Kopf'); clock(b.motor, 'travel', 'Beine'); clock(b.fight, 'move', 'Kampf'); clock(b.hands, 'update', 'Hände'); }
  const lines = [];
  for (let i = 0; i < ticks; i++) {
    cost.clear(); A.step();
    if (want.has(i)) lines.push([want.get(i), `  ${want.get(i).toFixed(2)} ms bei ${(i * M.tick).toFixed(2)} s: ${[...cost].filter(([k]) => k[0] !== '#').sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(2)}${cost.get('#' + k) !== n ? ` (${cost.get('#' + k)}x)` : ''}`).join(', ')}`]);
  }
  A.bots.nav.path = path; delete A.bots.nav._path;
  console.log(`${n} Bots, teuerste Ticks (Kopf enthält Wegsuche):\n${lines.sort((a, b) => b[0] - a[0]).map((l) => l[1]).join('\n')}`);

  // Müll je Funktion
  const S2 = new Session(), post = (m, p) => new Promise((ok, no) => S2.post(m, p, (e, r) => (e ? no(e) : ok(r))));
  S2.connect();
  const B = await start(n);
  for (let i = 0; i < 128 * 5; i++) B.step();
  await post('HeapProfiler.startSampling', { samplingInterval: 2048, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  const span = Math.min(20, secs), inputs = B.bots.update, own = new Map();
  for (let i = 0; i < span / M.tick; i++) B.step();
  const { profile } = await post('HeapProfiler.stopSampling');
  S2.disconnect(); B.bots.update = inputs;
  // Nur was unter bots.update liegt, der Rest gehört anderen
  const walk = (node, inside) => {
    const f = node.callFrame, here = inside || (f.functionName === 'update' && f.url.endsWith('bots/index.js'));
    if (here && node.selfSize) { const k = `${f.functionName || '(anonym)'} ${f.url.replace(/.*\/(modules\/bots|js|modules)\//, '')}:${f.lineNumber + 1}`; own.set(k, (own.get(k) ?? 0) + node.selfSize); }
    for (const c of node.children) walk(c, here);
  };
  walk(profile.head, false);
  const all = [...own.values()].reduce((a, b) => a + b, 0) / 1024 / span;
  rows[rows.length - 1]['Müll KB/s'] = +all.toFixed(0);
  console.log(`  Müll ${all.toFixed(0)} KB/s: ${[...own].sort((a, b) => b[1] - a[1]).slice(0, 9).map(([k, v]) => `${k} ${(v / 1024 / span).toFixed(0)}`).join(', ')}`);
}
console.table(rows);
po.disconnect();
