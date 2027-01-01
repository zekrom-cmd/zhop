// Prüft eine Map: node modules/maps/tools/check.mjs <map.js> [--routes] [--only=name] [--nogeo] [--noflood]
//  - Ecken, Körper, Startpunkte (Boden, Platz, Abstand, Sichtkontakt)
//  - Flimmern: übereinanderliegende Flächen in derselben Ebene
//  - Erreichbarkeit: läuft und springt mit dem echten Movement die ganze Map ab, findet Gruben ohne Ausweg und Lecks
//  - Sprungplatten: wohin wirft sie dich?
//  - --routes: jede Route aus `export const routes = [...]` mit dem Löser ablaufen
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { cpus } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { World } from '../../../js/world.js';
import { buildMesh, pointIn, frame } from '../../../js/meshgen.js';
import { M, newState, step, speedOf } from '../../../js/move.js';
import { applyFields } from '../rules.js';
import { solve } from './sim.mjs';

const DT = M.tick, argv = isMainThread ? process.argv.slice(2) : workerData.argv;
const file = argv.find((a) => !a.startsWith('--')), flag = (n) => argv.some((a) => a === '--' + n), val = (n) => argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1];
const mod = await import(pathToFileURL(resolve(file)).href), map = mod.buildMap(), W = new World(map.solids), routes = mod.routes ?? [];
const inp0 = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false };
const HOOKS = []; for (let i = 0; i < 8; i++) for (const p of [0.45, 0.95]) HOOKS.push([i * Math.PI / 4, p]); HOOKS.push([0, 1.5]);

// Von einem Standpunkt aus alles probieren, was jeder kann. kind 0 = laufen/springen/hochziehen, 1 = Walljump, 2 = Haken
function moves([x, y, z], withHook) {
  const out = [];
  const go = (kind, yaw, v, fn, max = 3.2) => {
    const s = newState(x, y + 0.005, z); s.vx = -Math.sin(yaw) * v; s.vz = -Math.cos(yaw) * v; s.ground = true; s.h = M.tall;
    if (W.solid(s.x, s.y, s.z, M.r, M.tall)) s.h = M.low;
    let left = false;
    for (let i = 0; i < max / DT; i++) {
      const o = fn(i, s);
      step(s, { ...inp0, yaw, f: 1, ...o }, DT, W); applyFields(s, map);
      if (s.y < map.killY) return;
      if (!s.ground) left = true;
      if (o.stop && s.ground || (left && s.ground && i > 12)) break;
    }
    if (s.ground) out.push([kind, s.x, s.y, s.z]);
  };
  for (let d = 0; d < 8; d++) {
    const yaw = d * Math.PI / 4;
    go(0, yaw, 4, (i) => ({ stop: i > 34 }));
    go(0, yaw, 9.2, (i) => ({ jumpTap: i === 0 }));
    go(0, yaw, 6, (i) => ({ slide: true, stop: i > 50 }), 1.2);
    if (withHook) {
      let turned = 0; // Walljump: an der ersten Wand abspringen, an der nächsten wieder
      go(1, yaw, 9.2, (i, s) => {
        const tap = i === 0 || (!s.ground && s.time - s.bumpT < 0.03 && s.time - s.jumpWallT > 0.2);
        if (tap && i) turned++;
        const back = turned % 2 ? Math.PI : 0;
        return { yaw: yaw + back, jumpTap: tap };
      }, 5);
    }
  }
  if (withHook) for (const [yaw, pitch] of HOOKS) go(2, yaw, 0, (i, s) => ({ pitch, hookTap: i === 2, hook: i > 1 && i < 170 && !(s.hook && Math.hypot(s.hook.x - s.x, s.hook.y - s.y - 1, s.hook.z - s.z) < 3), jumpTap: false, stop: false }), 4);
  return out;
}

if (!isMainThread) {
  parentPort.on('message', (m) => {
    if (m.nodes) parentPort.postMessage({ id: m.id, res: m.nodes.map((n) => moves(n, m.hook)) });
    else {
      const r = routes[m.route], t0 = performance.now();
      let sol = null, skill = null;
      const tries = r.skill === 'easy' ? ['easy'] : r.skill === 'pro' ? ['normal', 'pro'] : ['easy', 'normal'];
      for (const k of tries) { skill = k; sol = solve(W, map, r, { skill: k }); if (sol.ok) break; }
      parentPort.postMessage({ id: m.id, res: { ok: sol.ok, skill, time: sol.time, speed: sol.speed, closest: sol.closest, end: sol.end, wp: sol.wp, ms: performance.now() - t0 } });
    }
  });
} else {
  const errors = [], warns = [], say = (...a) => console.log(...a);
  const f = (v) => (+v).toFixed(1), at = (p) => `(${f(p[0])}, ${f(p[1])}, ${f(p[2])})`;
  const t0 = performance.now();
  const pool = Array.from({ length: Number(process.env.CORES ?? cpus().length) }, () => new Worker(fileURLToPath(import.meta.url), { workerData: { argv } }));
  let seq = 0; const wait = new Map();
  for (const w of pool) { w.setMaxListeners(0); w.on('message', (m) => { const k = wait.get(m.id); wait.delete(m.id); k(m.res); }); w.on('error', (e) => { console.error(e); process.exit(1); }); }
  const ask = (w, m) => new Promise((done) => { const id = ++seq; wait.set(id, done); w.postMessage({ ...m, id }); });

  // --- Mengen
  if (!flag('nogeo')) {
    const mesh = buildMesh(map);
    say(`${map.name}: ${map.solids.length} Körper, ${map.decor.length} Deko, ${mesh.count} Ecken, ${mesh.idx.length / 3} Dreiecke, ${map.spawns.length} Startpunkte, ${map.pads.length} Platten, ${map.labels.length} Schilder`);
    if (mesh.count > 80000) errors.push(`${mesh.count} Ecken, höchstens 80000 (cell größer stellen)`);
    if (map.solids.length > 600) warns.push(`${map.solids.length} Körper, empfohlen höchstens 600`);
    for (let k = 0; k < 3; k++) for (const b of map.solids) if (b.min[k] < map.min[k] - 0.6 && k !== 1 || b.max[k] > map.max[k] + 0.6 && k !== 1) { warns.push(`Körper ragt aus min/max: ${at(b.min)} bis ${at(b.max)}`); break; }
    // --- Flimmern
    const all = [...map.solids, ...map.decor].filter((b) => !b.clip), hide = new World([...all.filter((b) => !b.thin), ...map.solids.filter((b) => b.sky)]), groups = new Map(); // clip ist unsichtbar und flimmert nicht. Was in der Himmelswand liegt, sieht niemand
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (const b of all) b.faces.forEach((q, i) => {
      const n = b.normals[i]; if (n[1] < -0.9 && b.min[1] < -1) return;
      const d = dot(n, b.verts[q[0]]);
      for (const e of [0, 1]) { const key = n.map((v) => Math.round(v * 200)).join() + '|' + (Math.floor(d / 0.008 + e * 0.5)) + '|' + e; let g = groups.get(key); if (!g) groups.set(key, g = []); g.push({ b, i, n, d, q }); }
    });
    const clip = (P, Q) => { let o = P; for (let i = 0; i < Q.length && o.length; i++) { const a = Q[i], b = Q[(i + 1) % Q.length], s = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), r = []; for (let k = 0; k < o.length; k++) { const p = o[k], q = o[(k + 1) % o.length], x = s(p), y = s(q); if (x >= 0) r.push(p); if ((x > 0 && y < 0) || (x < 0 && y > 0)) { const t = x / (x - y); r.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } } o = r; } return o; };
    const area = (P) => { let s = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; }); return s / 2; };
    const seen = new Set(), flick = [];
    for (const g of groups.values()) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const A = g[i], B = g[j]; if (A.b === B.b || Math.abs(A.d - B.d) > 0.004) continue;
      if ([0, 1, 2].some((k) => A.b.min[k] > B.b.max[k] + 0.01 || B.b.min[k] > A.b.max[k] + 0.01)) continue;
      const id = `${all.indexOf(A.b)},${A.i},${all.indexOf(B.b)},${B.i}`; if (seen.has(id)) continue; seen.add(id);
      const [U, V] = frame(A.n), P = (F) => { let p = F.q.map((k) => [dot(F.b.verts[k], U), dot(F.b.verts[k], V)]); if (area(p) < 0) p = p.reverse(); return p; };
      const o = clip(P(A), P(B)); if (o.length < 3) continue; const ar0 = Math.abs(area(o)); if (ar0 < 0.03) continue;
      // Oft verdeckt ein dritter Körper nur einen Teil. Darum viele Punkte der gemeinsamen Fläche ansehen, nicht nur die Mitte
      const lo = [0, 1].map((k) => Math.min(...o.map((p) => p[k]))), hi = [0, 1].map((k) => Math.max(...o.map((p) => p[k]))), N = [0, 1].map((k) => Math.max(1, Math.min(24, Math.ceil((hi[k] - lo[k]) / 0.25))));
      const drin = (x, y) => o.every((p, i) => { const q = o[(i + 1) % o.length]; return (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]) >= 0; }), frei = []; let alle = 0;
      for (let i = 0; i < N[0]; i++) for (let j = 0; j < N[1]; j++) { const x = lo[0] + (i + 0.5) / N[0] * (hi[0] - lo[0]), y = lo[1] + (j + 0.5) / N[1] * (hi[1] - lo[1]); if (!drin(x, y)) continue; alle++; const p = [0, 1, 2].map((k) => U[k] * x + V[k] * y + A.n[k] * (A.d + 0.02)); if (!pointIn(hide, p[0], p[1], p[2])) frei.push(p); }
      const c = [0, 1].map((k) => o.reduce((s, p) => s + p[k], 0) / o.length); if (!alle) { alle = 1; const p = [0, 1, 2].map((k) => U[k] * c[0] + V[k] * c[1] + A.n[k] * (A.d + 0.02)); if (!pointIn(hide, p[0], p[1], p[2])) frei.push(p); }
      if (ar0 * frei.length / alle < 0.03) continue; const ar = ar0 * frei.length / alle, w = frei[frei.length >> 1];
      const mat = (F) => (F.b.mats && F.b.mats[F.i]) || F.b.mat, same = A.b.col === B.b.col && mat(A) === mat(B);
      flick.push({ ar, w, same, a: `${mat(A)} #${A.b.col.toString(16)}`, b: `${mat(B)} #${B.b.col.toString(16)}`, n: A.n });
    }
    flick.sort((a, b) => (a.same - b.same) || b.ar - a.ar);
    const hard = flick.filter((x) => !x.same);
    if (hard.length) errors.push(`${hard.length} Stellen flimmern (zwei verschiedene Flächen in einer Ebene):\n` + hard.slice(0, 14).map((x) => `      ${at(x.w)}  ${f(x.ar)} m²  ${x.a} / ${x.b}  Normale ${x.n.map((v) => v.toFixed(2)).join(',')}`).join('\n'));
    if (flick.length > hard.length) warns.push(`${flick.length - hard.length} Überlappungen gleicher Farbe und gleichen Musters (Licht kann leicht flackern), größte: ` + flick.filter((x) => x.same).slice(0, 5).map((x) => `${at(x.w)} ${f(x.ar)} m²`).join('  '));
  }

  // --- Startpunkte
  const S = map.spawns, seesAll = [];
  S.forEach((s, i) => {
    const H = W.box(s.x, s.y + 0.1, s.z, 0, -0.6, 0, M.r, M.tall);
    if (W.solid(s.x, s.y + 0.02, s.z, M.r, M.tall)) errors.push(`Startpunkt ${i} ${at([s.x, s.y, s.z])} steckt in einem Körper`);
    else if (H.t >= 1) errors.push(`Startpunkt ${i} ${at([s.x, s.y, s.z])} schwebt`);
    const fw = W.ray(s.x, s.y + 1.2, s.z, -Math.sin(s.yaw), 0, -Math.cos(s.yaw), 60).t;
    if (fw < 5) warns.push(`Startpunkt ${i} ${at([s.x, s.y, s.z])} schaut nach ${f(fw)} m gegen eine Wand`);
    for (let j = i + 1; j < S.length; j++) {
      const o = S[j], d = Math.hypot(s.x - o.x, s.y - o.y, s.z - o.z);
      if (d < 7 && map.mode !== 'parkour') warns.push(`Startpunkte ${i} und ${j} nur ${f(d)} m auseinander`);
      if (W.sees(s.x, s.y + 1.5, s.z, o.x, o.y + 1.5, o.z)) seesAll.push([i, j, d]);
    }
  });
  if (S.length > 1 && map.mode !== 'parkour') { const all = S.length * (S.length - 1) / 2; say(`Startpunkte sehen sich: ${seesAll.length} von ${all} Paaren (${Math.round(seesAll.length / all * 100)} %)${seesAll.length ? ', nächste ' + seesAll.sort((a, b) => a[2] - b[2]).slice(0, 4).map((x) => `${x[0]}-${x[1]} ${f(x[2])} m`).join(', ') : ''}`); }

  // --- Erreichbarkeit
  if (!flag('noflood')) {
    const C = map.mode === 'parkour' ? 1.8 : 1.4, nodes = [], idx = new Map(), edges = [];
    const key = (x, y, z) => `${Math.round(x / C)},${Math.round(y / 0.9)},${Math.round(z / C)}`;
    const add = (x, y, z) => { const k = key(x, y, z); let i = idx.get(k); if (i === undefined) { i = nodes.length; idx.set(k, i); nodes.push([x, y, z]); edges.push([]); } return i; };
    const starts = (map.mode === 'parkour' && map.course ? [map.spawns[0], ...map.course.checkpoints.map((c) => c.respawn ?? c)] : S).filter(Boolean).map((s) => add(s.x, s.y, s.z));
    const flood = async (from, hook, limit) => {
      let front = from;
      while (front.length && nodes.length < limit) {
        const parts = pool.map(() => []); front.forEach((n, i) => parts[i % parts.length].push(n));
        const res = await Promise.all(pool.map((w, i) => ask(w, { nodes: parts[i].map((n) => nodes[n]), hook })));
        const next = [];
        parts.forEach((p, i) => p.forEach((n, k) => { for (const [kind, x, y, z] of res[i][k]) { const c = nodes.length, m = add(x, y, z); edges[n].push([m, kind]); if (m === c) next.push(m); } }));
        front = next;
      }
    };
    await flood(starts, false, 26000);
    const basic = nodes.length;
    const back = (kinds) => { // wer kommt zurück zu einem Startpunkt?
      const rev = nodes.map(() => []); edges.forEach((e, a) => e.forEach(([b, k]) => { if (kinds.includes(k)) rev[b].push(a); }));
      const ok = new Uint8Array(nodes.length), st = [...starts]; st.forEach((i) => { ok[i] = 1; });
      while (st.length) for (const a of rev[st.pop()]) if (!ok[a]) { ok[a] = 1; st.push(a); }
      return ok;
    };
    const cluster = (list) => { const left = new Set(list), out = []; while (left.size) { const a = left.values().next().value; left.delete(a); const st = [a], c = [a]; while (st.length) { const n = nodes[st.pop()]; for (const b of [...left]) { const m = nodes[b]; if (Math.hypot(m[0] - n[0], m[2] - n[2]) < C * 2.3 && Math.abs(m[1] - n[1]) < 1.6) { left.delete(b); st.push(b); c.push(b); } } } out.push(c); } return out.sort((a, b) => b.length - a.length); };
    if (map.mode !== 'parkour') {
      const ok = back([0]), trap = nodes.map((_, i) => i).filter((i) => !ok[i]);
      say(`Zu Fuß erreichbar: ${basic} Zellen, rund ${Math.round(basic * C * C)} m² Lauffläche`);
      const lost = starts.filter((s, i) => i && !ok[s]); if (lost.length) errors.push(`Startpunkte ohne Fußweg zu den anderen: ${lost.map((i) => at(nodes[i])).join(' ')}`);
      if (trap.length) {
        await flood(trap, true, nodes.length + 9000); // mit Walljump und Haken weiterprobieren
        const okAll = back([0, 1, 2]), okWall = back([0, 1]);
        for (const c of cluster(trap)) {
          const none = c.filter((i) => !okAll[i]).length, wall = c.filter((i) => okWall[i]).length, m = [0, 1, 2].map((k) => c.reduce((s, i) => s + nodes[i][k], 0) / c.length);
          const txt = `${at(m)} rund ${Math.round(c.length * C * C)} m²`;
          if (none > c.length * 0.3) errors.push(`Falle, da kommt man nicht mehr raus: ${txt}`);
          else if (c.length > 1) warns.push(`Raus nur per ${wall > c.length * 0.6 ? 'Walljump' : 'Haken'}: ${txt}`);
        }
      }
    } else say(`Stehflächen ab Start und Checkpoints: ${basic} Zellen`);
    const leak = nodes.filter((n) => n[0] < map.min[0] - 1 || n[0] > map.max[0] + 1 || n[2] < map.min[2] - 1 || n[2] > map.max[2] + 1);
    if (leak.length) errors.push(`${leak.length} erreichbare Zellen außerhalb von min/max, z. B. ${leak.slice(0, 3).map(at).join(' ')}`);
    // Sichtweiten
    if (map.mode !== 'parkour') {
      let see = 0, all = 0; const ds = []; let seed = 5; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      for (let i = 0; i < 6000; i++) { const a = nodes[Math.floor(r() * basic)], b = nodes[Math.floor(r() * basic)], d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (d < 3) continue; all++; if (W.sees(a[0], a[1] + 1.5, a[2], b[0], b[1] + 1.5, b[2])) { see++; ds.push(d); } }
      ds.sort((a, b) => a - b);
      say(`Sicht: ${(see / all * 100).toFixed(0)} % der Punktpaare sehen sich, Kampfweite Median ${f(ds[ds.length >> 1])} m, 90 % unter ${f(ds[Math.floor(ds.length * 0.9)])} m, Maximum ${f(ds.at(-1))} m`);
      const ys = nodes.slice(0, basic).map((n) => n[1]), h = {}; ys.forEach((y) => { const k = Math.round(y / 2.5) * 2.5; h[k] = (h[k] ?? 0) + 1; });
      say('Ebenen (Höhe: Anteil): ' + Object.entries(h).sort((a, b) => a[0] - b[0]).filter((e) => e[1] / basic > 0.01).map(([k, v]) => `${k} m: ${Math.round(v / basic * 100)} %`).join(', '));
    }
  }

  // --- Sprungplatten
  map.pads.forEach((p, i) => {
    const s = newState(p.x, p.y + 0.01, p.z); let top = p.y;
    step(s, inp0, DT, W);
    for (let k = 0; k < 6 / DT; k++) { applyFields(s, map); step(s, inp0, DT, W); top = Math.max(top, s.y); if (s.ground && k > 40) break; if (s.y < map.killY) break; }
    const txt = `Platte ${i} ${at([p.x, p.y, p.z])}: ohne Lenken bis ${f(top)} m hoch, Landung ${at([s.x, s.y, s.z])}`;
    if (s.y < map.killY) warns.push(txt + ' -> Abgrund'); else say(txt);
  });

  // --- Routen
  if (flag('routes')) {
    const only = val('only'), list = routes.map((r, i) => i).filter((i) => !only || routes[i].name.includes(only)), res = [];
    let n = 0;
    await Promise.all(pool.map(async (w) => { while (n < list.length) { const i = list[n++]; res[i] = await ask(w, { route: i }); } }));
    for (const i of list) {
      const r = routes[i], x = res[i];
      const line = `${x.ok ? 'ok  ' : 'FEHL'} ${r.name} [${r.skill ?? 'normal'}] ${x.ok ? `${x.time.toFixed(2)} s, Ankunft ${f(x.speed)} m/s, gelöst mit „${x.skill}“` : `kommt nur bis ${at(x.end)}, noch ${f(x.closest)} m, Wegpunkt ${x.wp}`}  (${Math.round(x.ms)} ms)`;
      say(line); if (!x.ok) errors.push(`Route nicht schaffbar: ${r.name}`);
    }
  }
  if (warns.length) say('\nHinweise:\n' + warns.map((w) => '  - ' + w).join('\n'));
  if (errors.length) say('\nFEHLER:\n' + errors.map((w) => '  - ' + w).join('\n')); else say('\nKeine Fehler.');
  say(`(${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  process.exit(errors.length ? 1 : 0);
}
