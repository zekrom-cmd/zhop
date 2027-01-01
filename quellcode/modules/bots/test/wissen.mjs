// Wissen die Bots nur, was sie wissen dürfen? Gegenprobe mit zwei Läufen, die bis zu einem Moment bitgleich sind:
// Dann ist der Gegner hinter einer Wand und macht keinen Mucks, in Lauf A steht er still, in Lauf B woanders (anderes Tempo, Leben, andere Waffe).
// Solange er in beiden Läufen verdeckt bleibt, muss der Bot in jedem Tick genau dasselbe tun. Tut er es nicht, liest irgendwo jemand heimlich mit.
// Gegengeprüft mit eingebauten Lecks (Gedächtnis läuft mit, Schauabstand nach wahrem Abstand): Beide fallen auf.
// node modules/bots/test/wissen.mjs [läufe je stufe=8] [seed=1] [stufen]
import { M } from '../../../js/move.js';
import { createArena, loadMap, navOf } from './arena.mjs';

const KEYS = ['f', 'r', 'yaw', 'pitch', 'jump', 'slide', 'hook', 'fire', 'fireTap', 'ads', 'reload', 'slot'];
const IDLE = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };

// Plätze mitten in massiven Körpern, die nächsten zuerst: Dort sieht ihn garantiert niemand, auch wenn der Bot nachschauen geht
function inside(map, W, x, z) {
  const shut = (a) => [0.15, 0.9, 1.62].every((h) => [[9, 0], [-9, 0], [0, 9], [0, -9], [6, 6], [-6, 6], [6, -6], [-6, -6]].every(([dx, dz]) => !W.sees(a[0] + dx, a[1] + h + 3, a[2] + dz, a[0], a[1] + h, a[2])));
  const mid = map.solids.map((b) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of b.verts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], v[k]); hi[k] = Math.max(hi[k], v[k]); } return { c: [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2), m: Math.min(...[0, 1, 2].map((k) => hi[k] - lo[k])) }; });
  return mid.filter((b) => b.c[1] > 0 && b.m > 2.2).map((b) => [b.c[0], b.c[1] - 0.9, b.c[2]]).filter(shut).sort((a, b) => Math.hypot(a[0] - x, a[2] - z) - Math.hypot(b[0] - x, b[2] - z));
}

function run({ map, nav, seed, level, other, never }) {
  const A = createArena({ map, nav, seed, levels: [level, level] }), W = A.world, [f, g] = A.fighters, b = A.bots.bots.get(f.id), R = { log: [], open: Infinity, t0: null };
  const sees = (x, y, z) => { const e = f.s.y + (f.s.h < M.tall ? M.eyeLow : M.eye); return W.sees(f.s.x, e, f.s.z, x, y + 1.62, z) || W.sees(f.s.x, e, f.s.z, x, y + 0.9, z) || W.sees(f.s.x, e, f.s.z, x, y + 0.15, z); };
  let quiet = 0;
  if (!never) {
    // Normal spielen, bis der Bot den anderen gerade aus den Augen verloren hat
    for (;;) {
      A.step();
      if (A.time > 60) return null;
      const c = b.senses.list.get(g.id);
      if (!f.alive || !g.alive || !c || !c.sure || A.time - c.lastT > 0.35 || c.vis || sees(g.s.x, g.s.y, g.s.z)) { quiet = 0; continue; }
      if (++quiet > 6 && g.w.rockets.length === 0) break;
    }
  }
  // Beide Plätze sind verdeckt, der eine nah am letzten bekannten Ort, der andere ein Stück weiter
  const spot = inside(map, W, g.s.x, g.s.z)[other ? 4 : 0];
  R.t0 = A.time;
  // Der andere ist eine stumme Puppe: tut nichts, und was die Physik mit ihm anstellt (Landen, Schritte), hört niemand
  const doll = A.bots.bots.get(g.id);
  doll.yaw = doll.pitch = 0; doll.tick = () => ({ ...IDLE });
  b.senses.hear = () => false;
  const tick = b.tick.bind(b);
  b.tick = (...a) => { const o = tick(...a); R.log.push(KEYS.map((k) => +o[k])); (R.info ??= []).push(`${b.mode}/${b.brain.why ?? ''}`); return o; };
  const put = () => { const s = g.s; [s.x, s.y, s.z] = spot; s.vx = other ? 6 : 0; s.vz = other ? -4 : 0; s.vy = 0; s.ground = true; g.yaw = other ? 2 : -1; g.hp = other ? 100 : 35; g.slot = other ? 2 : 0; };
  for (let n = 0, end = never ? 128 * 20 : 128 * 6; n < end && f.alive && g.alive; n++) {
    put(); A.step(); put();
    if (sees(...spot)) { R.open = n; break; }
  }
  return R;
}

export function probe(o) {
  const a = run({ ...o, other: false }), b = a && run({ ...o, other: true });
  if (!a || !b) return null;
  const n = Math.min(a.log.length, b.log.length, a.open, b.open);
  if (a.t0 !== b.t0) throw new Error('Läufe waren schon vorher verschieden');
  for (let i = 0; i < n; i++) for (let k = 0; k < KEYS.length; k++) if (a.log[i][k] !== b.log[i][k]) return { n, at: i, key: KEYS[k], was: [a.log[i][k], b.log[i][k]], info: `${a.info[i]} – ${b.info[i]}`, t0: a.t0 };
  return { n, at: -1 };
}

if (process.argv[1]?.endsWith('wissen.mjs')) {
  const runs = Number(process.argv[2] ?? 8), seed = Number(process.argv[3] ?? 1), levels = (process.argv[4] ?? 'chillig,normal,schwitzer,gottlos').split(',');
  const map = await loadMap(), nav = await navOf(map);
  let bad = 0;
  for (const never of [true, false]) for (const level of levels) {
    let n = 0, ticks = 0; const leaks = [];
    for (let i = 0; i < (never ? 2 : runs); i++) { const r = probe({ map, nav, seed: seed * 100 + i, level, never }); if (!r) continue; n++; ticks += r.n; if (r.at >= 0) leaks.push({ seed: seed * 100 + i, ...r }); }
    if (ticks < 128 * n || !n) { console.log(`✗ ${level}: kaum etwas verglichen, die Probe beweist nichts`); bad++; }
    bad += leaks.length;
    console.log(`${level.padEnd(9)} ${never ? 'nie bemerkt' : 'gerade verloren'}: ${n} Proben, ${(ticks / 128).toFixed(1)} s verglichen, ${leaks.length ? `${leaks.length} verraten sich` : 'kein Unterschied'}`);
    for (const l of leaks.slice(0, 3)) console.log(`   Seed ${l.seed}: nach ${(l.at / 128).toFixed(2)} s anders, ${l.key} ${l.was.map((x) => x.toFixed(3)).join(' statt ')}, ${l.info}, ab ${l.t0.toFixed(2)} s`);
  }
  console.log(bad ? `✗ ${bad} Proben zeigen verbotenes Wissen` : 'Alles sauber: kein verbotenes Wissen.');
  process.exitCode = bad ? 1 : 0;
}
