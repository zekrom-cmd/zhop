// Löser: läuft Routen mit dem echten Movement (js/move.js) ab. So ist jede Route bewiesen schaffbar.
//   easy   = W, Leertaste halten, Walljump, Wallrun, Slide, Haken. Kein Air-Strafe, keine perfekten Hops.
//   normal = dazu perfekte Hops und Air-Strafes, wie sie ein geübter Spieler schafft
//   pro    = feinere Eingaben und mehr Suchbreite
import { World } from '../../../js/world.js';
import { M, newState, step, speedOf } from '../../../js/move.js';
import { applyFields } from '../rules.js';

export const DT = M.tick;
export const TAU = Math.PI * 2;
export const wrap = (a) => a - TAU * Math.round(a / TAU);
const NONE = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false };

export const copy = (s) => {
  const c = { ...s };
  if (s.run) c.run = { ...s.run };
  if (s.hook) c.hook = { ...s.hook };
  return c;
};

export const yawTo = (ax, az, bx, bz) => Math.atan2(ax - bx, az - bz);

// Ein Eingabe-Block: eine Handlung für n Ticks. n0 ist der Spielzustand samt Blick.
export function play(n0, act, ticks, W, map, onTick) {
  const s = copy(n0.s);
  let yaw = n0.yaw, side = n0.side;
  if (act.strafe && side !== act.strafe) { yaw = speedOf(s) > 1 ? Math.atan2(-s.vx, -s.vz) : yaw; }
  const inp = { ...NONE };
  let alive = true, k = 0;
  for (; k < ticks; k++) {
    inp.jumpTap = false; inp.hookTap = false;
    if (act.strafe) {
      yaw += act.strafe * act.w * DT;
      inp.f = 0; inp.r = -act.strafe;
    } else {
      const d = wrap(act.yaw - yaw), m = 14 * DT;
      yaw += Math.max(-m, Math.min(m, d));
      inp.f = act.f ?? 1; inp.r = act.r ?? 0;
    }
    inp.yaw = yaw; inp.pitch = 0; inp.slide = !!act.slide;
    inp.jump = !!act.hold;
    if (act.perfect && s.ground && s.time - s.landT < 0.03 && s.time - s.tapT > 0.15) inp.jumpTap = true;
    if (act.tap && k === 0) inp.jumpTap = true;
    if (act.perfect && W.water !== undefined && s.vy < 0 && s.y > W.water && s.y + s.vy * DT * 3 < W.water && s.time - s.tapT > 0.15) inp.jumpTap = true;
    // Absprung im letzten Moment an der Kante
    if (act.edge && s.ground && speedOf(s) > 3 && W.box(s.x + s.vx * DT * 3, s.y + 0.05, s.z + s.vz * DT * 3, 0, -0.75, 0, M.r, s.h).t >= 1) inp.jumpTap = true;
    // Reflex im Schacht: abspringen, sobald eine neue Wand da ist, nicht erst am Anfang des nächsten Blocks
    if (act.kick && !s.ground && !s.run && s.wall && s.time - s.wallT < 0.02 && s.time - s.jumpWallT > 0.13 && s.time - s.tapT > 0.13) inp.jumpTap = true;
    inp.hook = act.hook !== undefined ? act.hook : !!s.hook;
    if (act.aim && k === 0) {
      const ey = s.y + (s.h < M.tall ? M.eyeLow : M.eye), dx = act.aim[0] - s.x, dy = act.aim[1] - ey, dz = act.aim[2] - s.z;
      inp.yaw = Math.atan2(-dx, -dz); inp.pitch = Math.atan2(dy, Math.hypot(dx, dz)); inp.hook = inp.hookTap = true;
    }
    const before = act.plain && !s.ground && !s.run && !s.hook ? Math.max(M.run, speedOf(s)) : 0;
    step(s, inp, DT, W);
    if (before && !s.run && s.time - s.jumpWallT > 0.05 && !s.mantle) { const v = speedOf(s); if (v > before) { s.vx *= before / v; s.vz *= before / v; } }
    applyFields(s, map);
    if (onTick) onTick(s, inp, yaw);
    if (s.y < map.killY) { alive = false; break; }
  }
  return { s, yaw, side: act.strafe ?? 0, alive, ticks: k };
}

// Eben an einer Wand gewesen oder von einer abgesprungen
const inShaft = (s) => s.time - s.jumpWallT < 0.9 || (!!s.wall && s.time - s.wallT < 0.15);

const HEAD = { easy: [0, 0.4, -0.4, 0.95, -0.95], normal: [0, 0.35, -0.35, 0.9, -0.9], pro: [0, 0.25, -0.25, 0.6, -0.6, 1.2, -1.2] };

function actions(n, aimYaw, skill, hooks, W, slideOk, habits) {
  const s = n.s, out = [], heads = HEAD[skill];
  const skilled = skill !== 'easy', perfect = skilled;
  if (s.hook) {
    out.push({ yaw: aimYaw, hook: true }, { yaw: aimYaw, hook: false, hold: true }, { yaw: aimYaw, hook: true, tap: true });
    if (skilled) out.push({ yaw: aimYaw, hook: true, f: 0, r: 1 }, { yaw: aimYaw, hook: true, f: 0, r: -1 });
    return out;
  }
  for (const h of heads) out.push({ yaw: aimYaw + h, hold: true, perfect, plain: !skilled });
  out.push({ yaw: aimYaw, hold: false });
  if (slideOk || skilled || (s.ground && s.gy < 0.985)) out.push({ yaw: aimYaw, slide: true, edge: true }, { yaw: aimYaw, slide: true, hold: true, perfect });
  if (s.run) { // aus dem Wallrun abspringen
    out.push({ yaw: aimYaw, tap: true, hold: true }, { yaw: aimYaw + 0.5, tap: true, hold: true }, { yaw: aimYaw - 0.5, tap: true, hold: true });
    const along = Math.atan2(-s.vx, -s.vz);
    out.push({ yaw: along });
  } else if (!s.ground && s.wall && s.time - s.wallT < 0.15) {
    const away = Math.atan2(-s.wall.x, -s.wall.z);
    out.push({ yaw: aimYaw, tap: true, hold: true }, { yaw: away, tap: true, hold: true });
    out.push({ yaw: aimYaw + 0.8, tap: true, hold: true }, { yaw: aimYaw - 0.8, tap: true, hold: true });
  } else if (s.ground) out.push({ yaw: aimYaw, tap: true, hold: true }, { yaw: aimYaw, edge: true });
  if (skilled) {
    const w = skill === 'pro' ? [2.1, 3.2] : [2.1];
    for (const q of w) out.push({ strafe: 1, w: q, hold: true, perfect }, { strafe: -1, w: q, hold: true, perfect });
  }
  if (s.time - s.surfT < 0.12) { // auf der Surf-Rampe: Taste zur Schräge halten, mit der Maus etwas rauf oder runter, oder abspringen
    const along = Math.atan2(-s.vx, -s.vz), left = s.surfX * Math.cos(along) - s.surfZ * Math.sin(along) > 0 ? 1 : -1;
    for (const w of [0, 0.3, -0.3, 0.9, -0.9]) out.push({ strafe: left, w, hold: true });
    out.push({ yaw: aimYaw, tap: true, hold: true }, { yaw: along, tap: true, hold: true }, { strafe: left, w: 0, tap: true, hold: true });
  } else if (!s.ground && (skilled || W.box(s.x, s.y, s.z, 0, -1.2, 0, M.r, s.h).t < 1)) { // Anflug auf eine Rampe
    out.push({ strafe: 1, w: 0, hold: true, plain: !skilled }, { strafe: -1, w: 0, hold: true, plain: !skilled });
  }
  // So klettern Menschen zwischen zwei Wänden, egal wo das Ziel liegt: weg von der Wand schauen, stur geradeaus,
  // dahin schauen, wohin man fliegt, oder den Blick lassen und seitwärts drücken
  if (habits && !s.ground && !s.run && inShaft(s)) {
    const wall = s.time - s.jumpWallT < 0.15 || !s.wall || s.time - s.wallT > 0.15 ? s.lastWall : s.wall, plain = !skilled;
    if (wall) out.push({ yaw: Math.atan2(-wall.x, -wall.z), hold: true, kick: true, plain });
    out.push({ yaw: n.yaw, hold: true, kick: true, plain }, { yaw: Math.atan2(-s.vx, -s.vz), hold: true, kick: true, plain });
    out.push({ yaw: n.yaw, f: 0, r: 1, hold: true, kick: true, plain }, { yaw: n.yaw, f: 0, r: -1, hold: true, kick: true, plain });
  }
  if (hooks && s.time >= s.hookReady) {
    for (const h of hooks) {
      const ey = s.y + (s.h < M.tall ? M.eyeLow : M.eye), dx = h[0] - s.x, dy = h[1] - ey, dz = h[2] - s.z, d = Math.hypot(dx, dy, dz);
      if (d > M.hookLen + 1 || d < 5) continue;
      const H = W.ray(s.x, ey, s.z, dx / d, dy / d, dz / d, M.hookLen);
      if (H.brush && Math.abs(H.t - d) < 1.5) out.push({ yaw: aimYaw, aim: h, hook: true });
    }
  }
  return out;
}

// route = { name, from: [x,y,z], yaw?, speed?, via: [[x,y,z,r?],...], to: [x,y,z], r?, tmax?, skill?, hooks?, land? }
// Erst die gewohnte Suche. Kommt sie 2,5 s lang nicht näher ans Ziel und sind Wände im Spiel, ist kurz die Suche mit den
// Klettergewohnheiten dran (immer zuerst mit einfachen Eingaben, die kann jeder). Findet auch die nichts, läuft die erste zu
// Ende. So geht jede Route weiter, die schon ging, und wer nie an einer Wand hängt, merkt von alldem nichts.
export function solve(W, map, route, opt = {}) {
  const skill = opt.skill ?? route.skill ?? 'normal', seen = { walls: false }, first = search(W, map, route, opt, false, seen);
  let a = first.next();
  if ((a.done && a.value.ok) || !seen.walls) return a.done ? a.value : first.next().value;
  let near = null;
  for (const k of new Set(['easy', skill])) {
    const b = search(W, map, route, { ...opt, skill: k }, true, seen).next().value;
    if (b.ok) return b;
    if (!near || b.closest < near.closest) near = b;
  }
  if (!a.done) a = first.next();
  return a.value.ok || a.value.closest <= near.closest ? a.value : near;
}

function* search(W, map, route, opt, habits, walls) {
  const skill = opt.skill ?? route.skill ?? 'normal';
  const K = opt.beam ?? { easy: 130, normal: 170, pro: 420 }[skill];
  const block = opt.block ?? { easy: 14, normal: 11, pro: 9 }[skill];
  const pts = [...(route.via ?? []), route.to], tmax = opt.tmax ?? route.tmax ?? 10;
  const rest = new Array(pts.length).fill(0); // Restweg ab Wegpunkt i
  for (let i = pts.length - 2; i >= 0; i--) rest[i] = rest[i + 1] + Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1], pts[i + 1][2] - pts[i][2]);
  const s0 = opt.state ? copy(opt.state) : newState(...route.from);
  const yaw0 = opt.yaw ?? route.yaw ?? yawTo(s0.x, s0.z, pts[0][0], pts[0][2]);
  if (route.speed && !opt.state) { s0.vx = -Math.sin(yaw0) * route.speed; s0.vz = -Math.cos(yaw0) * route.speed; }
  const lowest = Math.min(s0.y, ...pts.map((p) => p[1])) - (route.drop ?? 14);
  let beam = [{ s: s0, yaw: yaw0, side: 0, wp: 0, prev: null, act: null, n: 0 }];
  const t0 = s0.time;
  let best = null, closest = Infinity, near = null;
  const rTo = route.r ?? 1.6;
  const reach = (n) => {
    const s = n.s;
    while (n.wp < pts.length - 1) {
      const p = pts[n.wp], r = p[3] ?? 3.2, q = pts[n.wp + 1];
      const dx = s.x - p[0], dz = s.z - p[2], dy = s.y - p[1];
      const past = dx * (q[0] - p[0]) + dz * (q[2] - p[2]) > 0 && Math.hypot(dx, dz) < r * 2.2;
      if (Math.abs(dy) < Math.max(2.6, r) && (Math.hypot(dx, dz) < r || past)) n.wp++; else break;
    }
    if (n.wp < pts.length - 1) return false;
    if (route.hit) return route.hit(s); // eigene Zielprüfung, z. B. eine Zone samt Höhe
    const p = pts[n.wp], near = Math.hypot(s.x - p[0], s.z - p[2]) < rTo && Math.abs(s.y - p[1]) < (route.dy ?? 1.6);
    return near && (route.land === false || s.ground || opt.touch);
  };
  const maxBlocks = Math.ceil(tmax / (block * DT)), patience = Math.ceil(2.5 / (block * DT));
  let gain = 0, paused = habits;
  for (let b = 0; b < maxBlocks && beam.length && !best; b++) {
    if (!paused && walls.walls && b - gain > patience) { paused = true; yield null; }
    const seen = new Map();
    for (const n of beam) {
      const p = pts[n.wp], aim = yawTo(n.s.x, n.s.z, p[0], p[2]);
      if (!n.s.ground && inShaft(n.s)) walls.walls = true;
      for (const act of actions(n, aim, skill, route.hooks, W, route.slide, habits)) {
        const m = play(n, act, block, W, map);
        if (!m.alive || m.s.y < lowest) continue;
        m.wp = n.wp; m.prev = n; m.act = act; m.n = n.n + 1;
        const done = reach(m);
        if (done) { if (!best || m.s.time < best.s.time || speedOf(m.s) > speedOf(best.s)) best = m; continue; }
        const s = m.s, q = pts[m.wp], d = Math.hypot(q[0] - s.x, (q[1] - s.y) * 1.2, q[2] - s.z) + rest[m.wp];
        const toward = (s.vx * (q[0] - s.x) + s.vz * (q[2] - s.z)) / (Math.hypot(q[0] - s.x, q[2] - s.z) || 1);
        m.d = d;
        m.score = d - 0.32 * toward - (s.vy < 0 && !s.ground ? 0 : 0.05 * s.vy) - (s.y < q[1] - 1 ? -0.6 * (q[1] - 1 - s.y) : 0);
        if (d < closest) { if (d < closest - 0.05) gain = b; closest = d; near = m; }
        const key = `${Math.round(s.x / 0.7)},${Math.round(s.y / 0.7)},${Math.round(s.z / 0.7)},${Math.round(Math.atan2(s.vx, s.vz) * 2.5)},${Math.round(speedOf(s) / 1.6)},${Math.round(s.vy / 3)},${s.ground ? 1 : 0}${s.run ? 1 : 0}${s.hook ? 1 : 0}${m.side}`;
        const o = seen.get(key);
        if (!o || m.score < o.score) seen.set(key, m);
      }
    }
    // Vielfalt: Boden, Luft, Wand und Haken haben eigene Plätze, pro 2,5-m-Zelle nur einige Zustände
    const list = [...seen.values()].sort((a, c) => a.score - c.score), cells = new Map(), kind = (s) => (s.hook ? 3 : s.run || s.time - s.jumpWallT < 0.35 || s.time - s.wallT < 0.1 ? 2 : s.ground ? 0 : 1);
    const room = [K * 0.34, K * 0.36, K * 0.2, K * 0.1], late = [];
    beam = [];
    for (const m of list) {
      const q = kind(m.s), c = `${q},${Math.round(m.s.x / 2.5)},${Math.round(m.s.y / 2.5)},${Math.round(m.s.z / 2.5)}`, k = cells.get(c) ?? 0;
      if (k >= Math.max(4, K / 12)) continue;
      if (room[q] < 1) { late.push(m); continue; }
      room[q]--; cells.set(c, k + 1);
      beam.push(m);
      if (beam.length >= K) break;
    }
    for (const m of late) { if (beam.length >= K) break; beam.push(m); }
  }
  const end = best ?? near;
  const acts = [];
  for (let n = end; n && n.prev; n = n.prev) acts.push(n.act);
  acts.reverse();
  return {
    ok: !!best, time: end ? end.s.time - t0 : null, speed: end ? speedOf(end.s) : 0, closest, end: end && [end.s.x, end.s.y, end.s.z].map((v) => +v.toFixed(2)),
    wp: end?.wp, acts, block, start: { s: s0, yaw: yaw0, side: 0 }, final: end && { s: end.s, yaw: end.yaw, side: end.side },
  };
}

// Spielt eine Lösung nach und gibt jeden n-ten Tick aus: [t, x, y, z, yaw, tempo, zustand]
export function trace(W, map, sol, every = 4) {
  let n = sol.start, i = 0;
  const out = [], t0 = n.s.time;
  for (const act of sol.acts) {
    const m = play(n, act, sol.block, W, map, (s, inp, yaw) => {
      if (i++ % every === 0) out.push([s.time - t0, s.x, s.y, s.z, yaw, speedOf(s), s.hook ? 'hook' : s.surf > M.surfMin ? 'surf' : s.run ? 'run' : s.sliding ? 'slide' : s.ground ? 'ground' : 'air', s.h]);
    });
    n = m;
  }
  return out;
}

export async function loadMap(file) {
  const { pathToFileURL } = await import('node:url');
  const { resolve } = await import('node:path');
  const mod = await import(pathToFileURL(resolve(file)).href);
  const map = mod.buildMap();
  return { map, W: new World(map.solids, map.water?.y) };
}
