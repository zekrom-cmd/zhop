// Draufsicht einzelner Kämpfe: Laufwege, Blick, Modus und Treffer eines Zeitfensters als PNG, dazu ein Protokoll.
// node modules/bots/test/skizze.mjs seed=1 stufe=gottlos bot=1 von=10 bis=16 [mit=2,5] [bild=/tmp/kampf/s.png] [log=1] [duell=neu:neu-alt:alt]
import { M, speedOf } from '../../../js/move.js';
import { Canvas } from '../tools/draw.mjs';
import { createArena, loadMap, navOf } from './arena.mjs';
import { equip } from './duell.mjs';

const arg = Object.fromEntries(process.argv.slice(2).map((x) => x.split('=')).map(([k, ...v]) => [k, v.join('=')]));
const COL = { roam: [150, 150, 160], hunt: [80, 170, 255], push: [255, 170, 60], fight: [255, 80, 70], flee: [90, 230, 120], heal: [60, 200, 200], heilen: [60, 200, 200] };

export function sketch({ nav, frames, ids, shots, file, scale = 14, pad = 5 }) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const F of frames) for (const id of ids) { const p = F.p.get(id); if (!p) continue; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  x0 -= pad; z0 -= pad; x1 += pad; z1 += pad;
  scale = Math.min(scale, 1500 / (x1 - x0), 1100 / (z1 - z0));
  const C = new Canvas(Math.ceil((x1 - x0) * scale), Math.ceil((z1 - z0) * scale)), X = (x) => (x - x0) * scale, Z = (z) => (z - z0) * scale;
  const cells = [];
  for (let c = 0; c < nav.n; c++) { const x = nav.X(c), z = nav.Z(c); if (x > x0 - 1 && x < x1 + 1 && z > z0 - 1 && z < z1 + 1) cells.push(c); }
  cells.sort((a, b) => nav.y[a] - nav.y[b]);
  for (const c of cells) { const t = Math.min(1, Math.max(0, (nav.y[c] + 1) / 11)), k = nav.wall[c] === 0 ? 0.7 : 1; C.rect(Math.floor(X(nav.X(c) - 0.25)), Math.floor(Z(nav.Z(c) - 0.25)), Math.ceil(scale / 2), Math.ceil(scale / 2), [(38 + 95 * t) * k, (44 + 85 * t) * k, (56 + 80 * t) * k]); }
  ids.forEach((id, n) => {
    let last = null, k = 0;
    for (const F of frames) {
      const p = F.p.get(id);
      if (!p) { last = null; continue; }
      if (last && Math.hypot(p.x - last.x, p.z - last.z) < 3) C.line(X(last.x), Z(last.z), X(p.x), Z(p.z), COL[p.mode] ?? [255, 255, 255], p.ground ? 1 : 0.55, n === 0 ? 4 : 2.4);
      if (k++ % 32 === 0) { C.line(X(p.x), Z(p.z), X(p.x - Math.sin(p.yaw) * 1.6), Z(p.z - Math.cos(p.yaw) * 1.6), [255, 255, 255], 0.7); C.disc(X(p.x), Z(p.z), n === 0 ? 3.4 : 2.4, n === 0 ? [255, 255, 255] : [255, 230, 120]); }
      last = p;
    }
    const a = frames.find((F) => F.p.get(id))?.p.get(id);
    if (a) C.disc(X(a.x), Z(a.z), 7, n === 0 ? [255, 255, 255] : [255, 230, 120], 0.6);
  });
  for (const s of shots) { C.line(X(s.x), Z(s.z), X(s.tx), Z(s.tz), s.kill ? [255, 0, 0] : [255, 60, 200], s.kill ? 0.9 : 0.35); if (s.kill) C.disc(X(s.tx), Z(s.tz), 8, [255, 0, 0], 0.8); }
  C.save(file);
  return [C.w, C.h];
}

if (process.argv[1]?.endsWith('skizze.mjs')) {
  const map = await loadMap(), nav = await navOf(map);
  const lv = (arg.stufe ?? 'gottlos').split(','), levels = lv.length > 1 ? lv : Array(Number(arg.bots ?? 8)).fill(lv[0]);
  const A = createArena({ map, nav, seed: Number(arg.seed ?? 1), levels }), from = Number(arg.von ?? 5), to = Number(arg.bis ?? 12);
  if (arg.duell) A.fighters.forEach((f, i) => equip(A.bots.bots.get(f.id), arg.duell.split('-')[i % 2]));
  const me = A.fighters[Number(arg.bot ?? 1) - 1], ids = [me.id, ...(arg.mit ? arg.mit.split(',').map((x) => A.fighters[Number(x) - 1].id) : [])], auto = !arg.mit;
  const frames = [], shots = [], by = (id) => A.game.byId.get(id), name = (id) => by(id)?.name ?? id;
  A.bus.on('hurt', (e) => {
    if (A.time < from || (e.from !== me.id && e.to !== me.id)) return;
    const a = by(e.from), b = by(e.to); if (!a || a === b) return;
    shots.push({ x: a.s.x, z: a.s.z, tx: b.s.x, tz: b.s.z, kill: e.hp <= 0 });
    if (auto && !ids.includes(a.id)) ids.push(a.id); if (auto && !ids.includes(b.id)) ids.push(b.id);
    if (arg.log) console.log(`${A.time.toFixed(2)}   ${a.name} trifft ${b.name} mit ${e.dmg}, bleibt ${e.hp}${e.hp <= 0 ? '  TOT' : ''}`);
  });
  let was = '';
  while (A.time < to) {
    A.step();
    if (A.time < from) continue;
    const p = new Map();
    for (const f of A.fighters) if (f.alive) { const b = A.bots.bots.get(f.id); p.set(f.id, { x: f.s.x, y: f.s.y, z: f.s.z, yaw: f.yaw, ground: f.s.ground, mode: b.brain.why === 'heilen' ? 'heilen' : b.mode }); }
    frames.push({ t: A.time, p });
    if (arg.log && me.alive) {
      const b = A.bots.bots.get(me.id), T = b.target, line = `${b.mode}/${b.brain.why ?? ''}/${b.fight.kind ?? ''}${b.fight.m?.out ? ' raus' : ''} Ziel ${T ? `${T.f.name}${T.vis ? '' : ' (weg)'}` : '-'}`;
      if (line !== was) { was = line; console.log(`${A.time.toFixed(2)} ${line.padEnd(56)} ${T ? `${T.dist.toFixed(0)} m` : ''}  hp ${me.hp.toFixed(0)}  v ${speedOf(me.s).toFixed(1)}  ${me.s.x.toFixed(1)}/${me.s.y.toFixed(1)}/${me.s.z.toFixed(1)}  Waffe ${me.slot} ${me.w.rel ? 'lädt' : ''}`); }
    } else if (arg.log && was !== 'tot') { was = 'tot'; console.log(`${A.time.toFixed(2)} TOT`); }
  }
  const file = arg.bild ?? '/tmp/kampf/skizze.png';
  console.log(file, sketch({ nav, frames, ids, shots, file }), ids.map(name).join(', '), '(weiß = Hauptfigur; Farbe: rot Kampf, orange ran, blau suchen, grün Flucht, türkis heilen, grau umher)');
}
