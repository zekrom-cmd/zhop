// Prüft einen Parcours Abschnitt für Abschnitt mit dem echten Movement:
//   node modules/maps/tools/course.mjs <map.js> [--only=<Nr. ab 1>] [--skill=easy|normal|pro] [--bild=<bild.jpg>] [--weg] [--geist=easy|normal]
// Die Map exportiert dazu `run = [{ name, via: [[x,y,z,r?], ...], hooks?, slide?, tmax?, pro?: { via, hooks } }, ...]`, ein Eintrag je Abschnitt
// (Start -> Checkpoint 1, Checkpoint 1 -> Checkpoint 2, ..., letzter Checkpoint -> Ziel).
//  1. Stand: Jeder Abschnitt muss aus dem Stand vom Checkpoint aus gehen, denn dort steht man nach einem Sturz.
//  2. Kette: der ganze Lauf am Stück, jeder Abschnitt startet mit dem Tempo, mit dem der vorige endet. Einmal je Können.
//  --geist schreibt den ganzen Lauf als Vorläufer nach <map>.ghost.js (Feld ghost in index.js), Format aus js/ghost.js.
//  3. Zonen stehen auf Boden, Schild und Blickrichtung zeigen zum nächsten Abschnitt, Stürze dauern nicht ewig.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { writeFileSync } from 'node:fs';
import { loadMap, play, solve, trace, wrap } from './sim.mjs';
import { newTape, pack } from '../../../js/ghost.js';
import { M } from '../../../js/move.js';
import { film } from './film.mjs';

const argv = isMainThread ? process.argv.slice(2) : workerData.argv, file = argv.find((a) => !a.startsWith('--')), val = (n) => argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1];
const { map, W } = await loadMap(file), mod = await import(pathToFileURL(resolve(file)).href), run = mod.run ?? [];
const C = map.course, zones = [C.start, ...C.checkpoints, C.finish];
const inside = (s, z) => Math.hypot(s.x - z.x, s.z - z.z) < z.r && s.y > z.y - 0.7 && s.y < z.y + (z.h ?? 3);

function section(i, skill, from) {
  const a = zones[i], b = zones[i + 1], q = skill === 'pro' && run[i].pro ? { ...run[i], ...run[i].pro } : run[i], own = { ...map, killY: a.low ?? map.killY };
  const route = { tmax: 24, drop: 60, ...q, from: [a.x, a.y + 0.02, a.z], yaw: a.yaw, to: [b.x, b.y + 0.4, b.z], r: b.r, dy: (b.h ?? 3) + 0.4, land: false, skill };
  return solve(W, own, route, from ? { skill, state: from.s, yaw: from.yaw } : { skill });
}
const short = (r) => ({ ok: r.ok, time: r.time, speed: r.speed, end: r.end, wp: r.wp, closest: r.closest });
function chain(skill) {
  let from = null, all = 0, out = [], lead = 0, path = [];
  for (let i = 0; i + 1 < zones.length; i++) {
    const r = section(i, skill, from); out.push(short(r));
    const t = trace(W, map, r, 4); if (!i) lead = t.find((p) => !inside({ x: p[1], y: p[2], z: p[3] }, C.start))?.[0] ?? 0;
    path.push(...t.map((p) => [p[0] + all, ...p.slice(1)]));
    if (!r.ok) return { skill, ok: false, at: i, out, path };
    all += r.time; from = r.final;
  }
  return { skill, ok: true, time: all - lead, out, path };
}

// Ganzen Lauf Tick für Tick aufnehmen. Der Blick wird geglättet, sonst zuckt die Figur.
function record(skill, meta) {
  const tape = newTape(); let from = null, t0 = null, t = 0, look = C.start.yaw ?? 0, pitch = 0, n = 0, end = null;
  for (let i = 0; i + 1 < zones.length; i++) {
    const r = section(i, skill, from); if (!r.ok) throw new Error(`Lauf mit ${skill} scheitert in Abschnitt ${i + 1}`);
    let st = r.start;
    for (const act of r.acts) st = play(st, act, r.block, W, map, (s, inp, yaw) => {
      if (end !== null) return;
      if (t0 === null) { if (inside(s, C.start)) { look = yaw; return; } t0 = s.time; }
      t = s.time - t0; look += wrap(yaw - look) * 0.09; pitch += ((inp.pitch || -0.04) - pitch) * 0.06;
      if (C.checkpoints[n] && inside(s, C.checkpoints[n])) { tape.marks.push(t); n++; }
      tape.put(t, s, look, pitch);
      if (n === C.checkpoints.length && inside(s, C.finish)) end = t;
    });
    from = r.final;
  }
  return pack(tape.done(end ?? t, meta));
}

if (!isMainThread) parentPort.on('message', (m) => {
  const t0 = performance.now();
  if (m.chain) return parentPort.postMessage({ id: m.id, res: { ...chain(m.chain), ms: performance.now() - t0 } });
  const tries = m.skill ? [m.skill] : ['easy', 'normal']; let r, skill;
  for (skill of tries) { r = section(m.i, skill); if (r.ok) break; }
  parentPort.postMessage({ id: m.id, res: { ...short(r), skill, path: trace(W, map, r, 4), ms: performance.now() - t0 } });
});
else {
  const f = (v) => (+v).toFixed(1), errors = [], warns = [], only = val('only'), skill = val('skill');
  if (run.length !== zones.length - 1) { console.error(`run hat ${run.length} Einträge, es gibt aber ${zones.length - 1} Abschnitte`); process.exit(1); }
  zones.forEach((z, i) => {
    const n = i ? (i === zones.length - 1 ? 'Ziel' : `Checkpoint ${i}`) : 'Start';
    if (W.solid(z.x, z.y + 0.03, z.z, M.r, M.tall)) errors.push(`${n} steckt in einem Körper`);
    else if (i < zones.length - 1 && W.box(z.x, z.y + 0.1, z.z, 0, -0.6, 0, M.r, M.tall).t >= 1) errors.push(`${n} schwebt, dort steht man nach einem Sturz`);
    const q = run[i]?.via?.[0] ?? (zones[i + 1] && [zones[i + 1].x, 0, zones[i + 1].z]);
    if (q) { const d = Math.abs(wrap(Math.atan2(z.x - q[0], z.z - q[2]) - (z.yaw ?? 0))) * 180 / Math.PI; if (d > 40) warns.push(`${n} schaut ${d.toFixed(0)} Grad am ersten Wegpunkt vorbei`); }
    if (z.r < 2.5) warns.push(`${n} ist nur ${f(z.r * 2)} m breit, bei Tempo leicht zu verfehlen`);
  });
  const pool = Array.from({ length: Number(process.env.CORES ?? 4) }, () => new Worker(fileURLToPath(import.meta.url), { workerData: { argv } }));
  let seq = 0; const wait = new Map(); for (const w of pool) { w.on('message', (m) => { wait.get(m.id)(m.res); }); w.on('error', (e) => { console.error(e); process.exit(1); }); }
  const jobs = [], list = only ? [Number(only) - 1] : run.map((_, i) => i);
  if (!only) for (const k of skill ? [skill] : ['pro', 'normal', 'easy']) jobs.push({ chain: k });
  for (const i of list) jobs.push({ i, skill });
  const res = []; let n = 0;
  await Promise.all(pool.map(async (w) => { while (n < jobs.length) { const j = n++; res[j] = await new Promise((done) => { const id = ++seq; wait.set(id, done); w.postMessage({ ...jobs[j], id }); }); } }));
  console.log('Aus dem Stand vom Checkpoint:');
  jobs.forEach((j, k) => {
    if (j.chain) return; const r = res[k], q = run[j.i], low = zones[j.i].low ?? map.killY, fall = Math.max(...r.path.map((p) => Math.sqrt(2 * Math.max(0, p[2] - low) / M.gravity)));
    console.log(`${r.ok ? 'ok  ' : 'FEHL'} ${j.i + 1}. ${q.name}: ${r.ok ? `${r.time.toFixed(1)} s, Ankunft ${f(r.speed)} m/s, mit „${r.skill}“` : `nur bis (${r.end}), Wegpunkt ${r.wp}, noch ${f(r.closest)} m`}, Sturz dauert bis ${f(fall)} s  (${Math.round(r.ms)} ms)`);
    if (!r.ok) errors.push(`Abschnitt ${j.i + 1} geht nicht aus dem Stand`); else if (r.skill !== 'easy' && !skill) warns.push(`Abschnitt ${j.i + 1} geht aus dem Stand nur mit Können (Air-Strafe oder perfekte Hops)`);
    if (fall > 1.6) warns.push(`Abschnitt ${j.i + 1}: nach einem Sturz fällt man ${f(fall)} s, zone.low höher setzen`);
  });
  const best = {};
  jobs.forEach((j, k) => {
    if (!j.chain) return; const r = res[k];
    console.log(`Am Stück, ${j.chain}: ${r.ok ? `${r.time.toFixed(1)} s` : `scheitert in Abschnitt ${r.at + 1} bei (${r.out.at(-1).end})`}   ${r.out.map((o) => `${o.time?.toFixed(1)}s/${f(o.speed)}`).join('  ')}  (${(r.ms / 1000).toFixed(0)} s Rechenzeit)`);
    if (r.ok) best[j.chain] = r.time; else errors.push(`Ganzer Lauf mit „${j.chain}“ scheitert in Abschnitt ${r.at + 1}`);
  });
  if (best.normal) console.log(`Vorschlag für par (Zielzeit für gute Spieler): ${Math.round(best.normal * 1.3)} s`);
  if (argv.includes('--weg') && only) { let last = -1; for (const p of res[0].path) if (p[0] - last >= 0.2) { last = p[0]; console.log(`  ${p[0].toFixed(1)} s  (${p[1].toFixed(1)}, ${p[2].toFixed(1)}, ${p[3].toFixed(1)})  ${p[5].toFixed(1)} m/s  ${p[6]}`); } }
  if (val('bild')) { const r = only ? res[0] : res.find((x, k) => jobs[k].chain && x.ok); if (r) console.log(film(file, r.path, val('bild'), only ? {} : { shots: 23, cols: 4 })); }
  if (val('geist')) {
    const g = record(val('geist'), { skin: 0, name: mod.ghostName ?? 'Vorläufer' }), out = resolve(file).replace(/\.js$/, '.ghost.js');
    writeFileSync(out, `// Erzeugt von modules/maps/tools/course.mjs --geist: Vorläufer, der neuen Spielern den Weg zeigt. Nicht von Hand ändern.\nexport const GHOST = ${JSON.stringify(g)};\n`);
    console.log(`Vorläufer: ${g.time.toFixed(1)} s, Checkpoints bei ${g.marks.map((m) => m.toFixed(1)).join(', ')} s, ${(JSON.stringify(g).length / 1024).toFixed(0)} KB -> ${out}`);
  }
  if (warns.length) console.log('\nHinweise:\n  - ' + warns.join('\n  - '));
  console.log(errors.length ? '\nFEHLER:\n  - ' + errors.join('\n  - ') : '\nKeine Fehler.');
  process.exit(errors.length ? 1 : 0);
}
