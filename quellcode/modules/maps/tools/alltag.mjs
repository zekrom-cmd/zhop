// Was im Spiel nervt und keine andere Prüfung sieht:   node modules/maps/tools/alltag.mjs <map.js> [--alle]
//  1. Treppen und Rampen: Kommt man nur mit W hoch, ohne zu springen? (auch schräg und mit Shift)
//  2. Deko, die Gegner verdeckt, aber keinen Schuss aufhält. Und Unsichtbares, das Schüsse aufhält.
//  3. Startpunkte: Kommt man in der Richtung, in die das Spiel den Blick dreht (G.facing), 1,2 s lang mit W voran?
//  4. Haken und Schüsse in den freien Himmel: Bleibt etwas in der Luft hängen?
import { resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { World } from '../../../js/world.js';
import { M, newState, step } from '../../../js/move.js';
import { applyFields } from '../rules.js';

const file = process.argv[2], alle = process.argv.includes('--alle');
const map = (await import(pathToFileURL(resolve(file)).href)).buildMap(), W = new World(map.solids), DT = M.tick;
const inp = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false };
const f1 = (v) => (Array.isArray(v) ? '(' + v.map((x) => x.toFixed(1)).join(', ') + ')' : v.toFixed(1));
let seed = 7; const rnd = (a = 1, b) => { seed = (seed * 16807) % 2147483647; const u = seed / 2147483647; return b === undefined ? u * a : a + u * (b - a); };
const mid = (b) => [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2), size = (b) => [0, 1, 2].map((k) => b.max[k] - b.min[k]);
console.log(`\n${map.name}: ${map.solids.length} Körper, ${map.decor.length} Deko`);

/* 1. Treppen und Rampen */
{
  const rows = [];
  for (const b of map.solids) {
    if (b.sky || b.slick) continue;
    b.faces.forEach((f, i) => {
      const n = b.normals[i];
      if (n[1] < Math.max(M.walk, 0.62) + 0.01 || n[1] > 0.975) return;
      const l = Math.hypot(n[0], n[2]), u = [-n[0] / l, -n[2] / l], s = [-u[1], u[0]], v = f.map((k) => b.verts[k]);
      const y0 = Math.min(...v.map((p) => p[1])), y1 = Math.max(...v.map((p) => p[1])); if (y1 - y0 < 0.9) return;
      const at = (p) => p[0] * u[0] + p[2] * u[1], side = (p) => p[0] * s[0] + p[2] * s[1];
      const a0 = Math.min(...v.map(at)), a1 = Math.max(...v.map(at)), s0 = Math.min(...v.map(side)), s1 = Math.max(...v.map(side)); if (s1 - s0 < 0.9) return;
      let good = 0, all = 0; const stuck = [];
      for (const q of [0.25, 0.5, 0.75]) for (const turn of [-0.06, 0, 0.06]) for (const slide of [false, true]) {
        const w = s0 + M.r + 0.05 + (s1 - s0 - 2 * M.r - 0.1) * q; let start = null;
        for (const back of [1.4, 0.9, 0.45]) { // Anlauf unten, wenn dort Platz und Boden ist
          const x = u[0] * (a0 - back) + s[0] * w, z = u[1] * (a0 - back) + s[1] * w, H = W.ray(x, y0 + 0.9, z, 0, -1, 0, 1.6);
          if (H.brush && !W.solid(x, y0 + 0.9 - H.t + 0.03, z, M.r, M.tall)) { start = [x, y0 + 0.9 - H.t + 0.03, z]; break; }
        }
        if (!start) continue;
        all++;
        const st = newState(...start); st.ground = true; st.h = M.tall; const yaw = Math.atan2(-u[0], -u[1]) + turn; let ok = false;
        for (let t = 0; t < ((a1 - a0) / 5 + 1.6) / DT; t++) { step(st, { ...inp, f: 1, yaw, slide: slide && t > 20 }, DT, W); applyFields(st, map); if (st.y > y1 - 0.3) { ok = true; break; } }
        if (ok) for (let t = 0; t < 0.5 / DT; t++) { step(st, { ...inp, f: 1, yaw, slide }, DT, W); applyFields(st, map); if (st.y < y1 - 1) { ok = false; break; } } // oben auch wirklich ankommen
        if (ok) good++; else stuck.push([st.x, st.y, st.z]);
      }
      if (all && good / all < 0.7) rows.push({ clip: !!b.clip, good, all, lo: [u[0] * a0 + s[0] * (s0 + s1) / 2, y0, u[1] * a0 + s[1] * (s0 + s1) / 2], y1, stuck: stuck[stuck.length >> 1], deg: Math.acos(n[1]) * 180 / Math.PI });
    });
  }
  const T = rows.filter((r) => r.clip), R = rows.filter((r) => !r.clip);
  console.log(`1. Treppen, die mit W nicht gehen: ${T.length}${T.map((r) => `\n   ${r.good}/${r.all} unten ${f1(r.lo)} hoch bis ${f1(r.y1)}, hängt bei ${f1(r.stuck)}`).join('')}`);
  console.log(`   Rampen, die mit W nicht gehen: ${R.length}${(alle ? R : R.slice(0, 12)).map((r) => `\n   ${r.good}/${r.all} unten ${f1(r.lo)} hoch bis ${f1(r.y1)} (${r.deg.toFixed(0)}°), hängt bei ${f1(r.stuck)}`).join('')}${!alle && R.length > 12 ? '\n   … mit --alle' : ''}`);
}

/* 2. Sicht gegen Schuss */
const spots = [];
{
  const [x0, , z0] = map.min, [x1, , z1] = map.max; // Standplätze: von einem Startpunkt aus mit zufälligen Läufen
  for (let i = 0; i < 90; i++) {
    const p = map.spawns[i % map.spawns.length], s = newState(p.x, p.y + 0.01, p.z); s.ground = true; s.h = M.tall; let yaw = rnd(6.283), last = 0;
    for (let t = 0; t < 24 / DT; t++) {
      if (t % 60 === 0) yaw += rnd(-1.1, 1.1);
      if (Math.hypot(s.vx, s.vz) < 1.5 && t % 20 === 0) yaw = rnd(6.283);
      const hop = t % 1100 < 380; // mal laufen, mal hüpfen, damit auch Dächer und Kisten vorkommen
      step(s, { ...inp, f: 1, yaw, jump: hop, jumpTap: hop && s.ground && t % 7 === 0 }, DT, W); applyFields(s, map);
      if (s.y < map.killY || s.x < x0 - 3 || s.x > x1 + 3 || s.z < z0 - 3 || s.z > z1 + 3) break;
      if (s.ground && t - last > 70) { last = t; spots.push([s.x, s.y, s.z]); }
    }
  }
}
{
  console.log('   (' + spots.length + ' Standplätze)');
  const seen = (b) => !(b.mat === 'glass' || b.mat === 'paint' || b.mats?.every((m) => m === 'glass') || b.faces.length < 4 || size(b).filter((v) => v < 0.12).length > 1); // Glas, Aufgemaltes und dünne Stangen zählen nicht
  const D = new World(map.decor.filter((b) => !b.clip && seen(b))), V = new World(map.solids.filter((b) => !b.clip));
  let free = 0, hid = 0, ghost = 0; const top = new Map(), air = new Map(), N = 26000, count = (m, b, g) => m.set(b, (m.get(b) ?? 0) + 1);
  for (let i = 0; i < N; i++) {
    const a = spots[Math.floor(rnd(spots.length))], b = spots[Math.floor(rnd(spots.length))]; if (!a || !b) break;
    const e = [a[0], a[1] + 1.62, a[2]], d0 = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (d0 < 4 || d0 > 60) continue;
    const cast = (w, h) => { const q = [b[0] - e[0], b[1] + h - e[1], b[2] - e[2]], l = Math.hypot(...q), H = w.ray(...e, q[0] / l, q[1] / l, q[2] / l, l - 0.35); return H.brush; };
    const s1 = cast(W, 1.15), s2 = cast(W, 1.6);
    if (!s1 && !s2) { free++; const d1 = cast(D, 1.15), d2 = d1 && cast(D, 1.6); if (d1 && d2) { hid++; count(top, d1); } }
    else if (s1?.clip && !s1.sky && s2?.clip && !s2.sky && !cast(V, 1.15) && !cast(V, 1.6) && !cast(D, 1.15) && !cast(D, 1.6)) { ghost++; count(air, s1); }
  }
  const list = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, alle ? 60 : n).map(([b, k]) => `\n   ${String(k).padStart(4)}×  Mitte ${f1(mid(b))}, Größe ${f1(size(b))}, ${b.mat}, 0x${(b.col ?? 0).toString(16).padStart(6, '0')}`).join('');
  console.log(`2. Deko verdeckt den Gegner auf ${(hid / Math.max(1, free) * 100).toFixed(1)} % der freien Schusslinien (Kranplatz 0,7 %, Ziel unter 2 %), schlimmste Teile:${list(top, 14)}`);
  console.log(`   Unsichtbares hält Schüsse auf: ${(ghost / Math.max(1, free) * 100).toFixed(1)} %${list(air, 6)}`);
}

/* 3. Startpunkte */
{
  const bad = [];
  map.spawns.forEach((p, i) => {
    let best = 0, dir = p.yaw, top = -1e9; // wie G.facing in js/game.js
    for (let k = 0; k < (p.fixed ? 1 : 32); k++) {
      const a = p.yaw + k / 32 * Math.PI * 2, off = Math.abs(a - p.yaw - (k > 16 ? Math.PI * 2 : 0)); let free = 1e9;
      for (const d of [-0.16, 0, 0.16]) free = Math.min(free, W.ray(p.x, p.y + 1.3, p.z, -Math.sin(a + d), 0, -Math.cos(a + d), 26, true).t, 26);
      for (let q = 2; q < free; q += 2) if (!W.ray(p.x - Math.sin(a) * q, p.y + 1.3, p.z - Math.cos(a) * q, 0, -1, 0, 5).brush) free = q;
      const v = free - off * 2.4; if (v > top) { top = v; best = free; dir = a; }
    }
    const s = newState(p.x, p.y + 0.01, p.z); s.ground = true; s.h = M.tall; for (let t = 0; t < 1.2 / DT; t++) { step(s, { ...inp, f: 1, yaw: dir }, DT, W); applyFields(s, map); }
    const far = Math.hypot(s.x - p.x, s.z - p.z); if (best < 8 || far < 7) bad.push(`\n   Start ${i} ${f1([p.x, p.y, p.z])}: Blick beim Start ${best.toFixed(0)} m frei (${(dir * 180 / Math.PI).toFixed(0)}°), nach 1,2 s mit W ${far.toFixed(1)} m weit`);
  });
  console.log(`3. Startpunkte mit wenig Platz: ${bad.length}${bad.join('')}`);
}

/* 4. Haken in den Himmel */
{
  const V = new World([...map.solids, ...map.decor].filter((b) => !b.clip)); let sky = 0, hold = 0; const where = new Map();
  for (let i = 0; i < 6000 && spots.length; i++) {
    const p = spots[Math.floor(rnd(spots.length))], a = rnd(6.283), e = rnd(0.12, 1.2), d = [Math.cos(e) * Math.sin(a), Math.sin(e), Math.cos(e) * Math.cos(a)], o = [p[0], p[1] + 1.62, p[2]];
    if (V.ray(...o, ...d, 36).brush) continue; sky++;
    const H = W.ray(...o, ...d, 36); if (H.brush && !H.brush.slick) { hold++; where.set(H.brush, (where.get(H.brush) ?? 0) + 1); }
  }
  console.log(`4. Haken in den freien Himmel hält in ${(hold / Math.max(1, sky) * 100).toFixed(1)} % der Würfe${[...where].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([b, k]) => `\n   ${k}×  Mitte ${f1(mid(b))}, Größe ${f1(size(b))}`).join('')}`);
}
