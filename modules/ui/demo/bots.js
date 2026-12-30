// Autopilot und einfache Gegner für die Testseite. Ohne DOM und three, läuft auch in Node.
// Beide drücken nur Tasten und bewegen die Maus, den Rest macht js/move.js. Vor jedem Sprung rechnen sie
// ein paar Möglichkeiten mit derselben Physik voraus und nehmen die beste.
import { M, step, speedOf } from '../../../js/move.js';
import { headOf } from '../../../js/hit.js';
import { clamp, wrap, TAU } from '../../../js/math.js';
import { WEAPONS, leadTime, eyeOf } from '../../weapons/logic.js';

// Zufall mit festem Startwert, damit jeder Lauf gleich ist
export function rngOf(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COARSE = 1 / 64; // Vorausrechnen darf gröber sein als das Spiel
const copy = (s) => ({ ...s, run: s.run && { ...s.run }, hook: s.hook && { ...s.hook }, mantle: s.mantle && { ...s.mantle } });
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function turn(v, yaw, rate, dt) { v.yaw += clamp(wrap(yaw - v.yaw) * (1 - Math.exp(-13 * dt)), -rate * dt, rate * dt); }
function tilt(v, pitch, rate, dt) { v.pitch += clamp((pitch - v.pitch) * (1 - Math.exp(-13 * dt)), -rate * dt, rate * dt); }

// Plan P für einen Sprung -> Eingabe für einen Tick. Läuft beim Vorausrechnen und im Spiel gleich.
// how: 'strafe' = nur A oder D und die Maus mitziehen, 'go' = W zum Blickwinkel yaw, 'coast' = nichts drücken.
// slide: so lange rutschen, dann springen. late: so spät nach der Landung springen. hook: Blick zum Ankerpunkt.
// aim: Blick auf einen Gegner. Die Laufrichtung bleibt trotzdem beim Plan.
function act(P, s, v, dt, W, aim) {
  const o = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false };
  const speed = speedOf(s), dir = speed > 1.5 ? Math.atan2(-s.vx, -s.vz) : v.yaw, off = wrap(dir - v.yaw), h = P.hook;
  let go = null;
  if (h && !h.done) {
    turn(v, h.yaw, 12, dt); tilt(v, h.pitch, 8, dt);
    if (Math.abs(wrap(h.yaw - v.yaw)) < 0.04 && Math.abs(h.pitch - v.pitch) < 0.04) { o.hook = o.hookTap = true; h.done = true; }
  } else if (s.hook) {
    const k = s.hook;
    o.hook = Math.hypot(k.x - s.x, k.y - s.y - 1, k.z - s.z) > 4.5 && s.time - k.t < 0.9;
    turn(v, dir, 4, dt); tilt(v, 0, 2.5, dt);
  } else {
    const fast = !s.ground || speed > 8;
    if (aim) { turn(v, aim.yaw, aim.rate, dt); tilt(v, aim.pitch, aim.rate, dt); } else tilt(v, -0.04, 3, dt);
    if (!fast) { go = P.yaw; if (!aim) turn(v, P.yaw, 7, dt); }
    else if (P.how === 'strafe' && !aim) {
      if (Math.abs(off) > 0.35) turn(v, dir, 9, dt);
      else { v.yaw += P.side * P.rate * dt; o.r = -P.side; }
    } else if (P.how === 'go') {
      if (!aim) turn(v, P.yaw, 5, dt);
      if (Math.abs(wrap(dir - P.yaw)) < 1.3) go = aim ? P.yaw : v.yaw;
    } else if (!aim) turn(v, dir, 5, dt);
  }
  if (go !== null) { const a = wrap(go - v.yaw); o.f = Math.abs(a) < 0.02 ? 1 : Math.cos(a); o.r = Math.abs(a) < 0.02 ? 0 : -Math.sin(a); }
  o.yaw = v.yaw; o.pitch = v.pitch;

  if (s.hook) return o;
  if (s.ground) {
    const on = s.time - s.landT;
    if (P.slide && on < P.slide && speed > M.slideEnd + 0.6) o.slide = true;
    else if (speed > (P.min ?? 7.8) && on >= (P.late ?? 0) && s.time - s.tapT > 0.1) o.jumpTap = true;
  } else {
    if (s.vy < 0 && !P.late) {
      const H = W.box(s.x, s.y, s.z, 0, -0.5, 0, M.r, s.h);
      if (H.t < 1 && H.ny >= M.walk && H.t * 0.5 < -s.vy * 0.035) {
        if (P.slide) o.slide = true; else if (s.time - s.tapT > 0.2) o.jumpTap = true;
      }
    }
    // Walljump gleich nach dem Aufprall
    if (s.time - s.bumpT < 0.05 && s.time - s.tapT > 0.1 && Math.hypot(s.bumpX, s.bumpZ) > 7) o.jumpTap = true;
  }
  return o;
}

// Rechnet einen Plan bis kurz nach der nächsten Landung voraus und benotet ihn
function rate(P, s0, v0, W, goal, aim) {
  const s = copy(s0), v = { yaw: v0.yaw, pitch: v0.pitch }, p = { ...P, hook: P.hook && { ...P.hook } }, from = speedOf(s0);
  let wall = 0, hook = 0, end = P.hook ? 1.7 : 1.1, low = 0;
  const ev = (what) => { if (what === 'walljump') wall++; else if (what === 'hook') hook++; else if (what === 'land') end = Math.min(end, low + 0.3); };
  for (let t = 0; t < end; t += COARSE) {
    low = t;
    step(s, act(p, s, v, COARSE, W, aim), COARSE, W, ev);
    if (s.y < -1.4) return -1e3;
  }
  const speed = speedOf(s), k = speed > 0.5 ? 9 / speed : 0;
  const room = 9 * W.box(s.x, s.y + 0.6, s.z, s.vx * k, 0, s.vz * k, M.r, 1).t;
  let note = speed + room * 0.35 - Math.max(0, from - speed) * 1.1;
  if (goal) note += (flat(s0, goal) - flat(s, goal)) * 0.4;
  // Am Rand wartet das Wasser, und in der Mitte ist mehr los
  note -= 1.3 * (Math.max(0, Math.abs(s.x) - 28) + Math.max(0, Math.abs(s.z) - 22));
  for (const t of [0.3, 0.6, 0.9]) if (W.ray(s.x + s.vx * t, s.y + 3, s.z + s.vz * t, 0, -1, 0, 14).t > 13) note -= 20;
  if (wall) note += P.wall ?? 0;
  if (P.hook) note += hook ? 5 : -20;
  return note;
}

// Steuert einen Kämpfer. skill 1 = Autopilot mit allem, was das Movement hergibt, darunter: Gegner mit Streuung.
export function createPilot({ map, world: W, rng, skill = 1 }) {
  const pro = skill >= 1, v = { yaw: 0, pitch: 0 };
  const goals = map.spawns.filter((p) => Math.abs(p.y) < 0.2 && Math.abs(p.x) < 31 && (!pro || Math.abs(p.z) < 24));
  let P = null, planT = -9, wasAir = false, goal = null, goalT = -9, seed = rng() * 99;
  let foe = null, lookT = 0, seenT = 0, next = 0, slotT = 0, burst = 0, hooks = 3 + rng() * 3, slides = 2, trip = 6 + rng() * 6;
  let life = null, still = { x: 0, z: 0, t: 0 };

  function plan(s, aim, time) {
    const speed = speedOf(s), dir = speed > 1.5 ? Math.atan2(-s.vx, -s.vz) : v.yaw;
    const want = Math.atan2(s.x - goal.x, s.z - goal.z), late = pro ? 0 : 0.03 + rng() * 0.1, list = [];
    const wall = !pro ? 0 : s.time - s.jumpWallT > 5 ? 5 : -7;
    for (const yaw of [want, ...[0, 0.5, -0.5, 1.1, -1.1, 1.9, -1.9, 2.8].slice(0, pro ? 8 : 5).map((a) => dir + a)]) list.push({ how: 'go', yaw, late, wall });
    if (pro && speed > 8) {
      list.push({ how: 'coast', yaw: dir, wall });
      if (!aim) for (const side of [1, -1]) for (const r of [0.5, 1.1, 1.9, 2.9]) list.push({ how: 'strafe', side, rate: r, yaw: dir, wall });
      if (time > slides) for (const p of list.slice(0, 4)) list.push({ ...p, slide: 0.3, bonus: 9 });
      if (time > hooks && s.time > s.hookReady && !aim) for (const a of [0, 0.4, -0.4, 0.9, -0.9]) for (const q of [0.3, 0.6]) {
        const yaw = dir + a, H = W.ray(s.x, s.y + M.eye, s.z, -Math.sin(yaw) * Math.cos(q), Math.sin(q), -Math.cos(yaw) * Math.cos(q), 28);
        if (H.t > 9 && H.t < 27) list.push({ how: 'go', yaw, hook: { yaw, pitch: q, done: false }, bonus: 6 });
      }
    }
    let best = null, top = -1e9;
    for (const p of list) {
      const n = rate(p, s, v, W, goal, aim) + (p.bonus ?? 0) + rng() * 2;
      if (n > top) { top = n; best = p; }
    }
    if (best.slide) slides = time + 3.5 + rng() * 4;
    if (best.hook) hooks = time + 6 + rng() * 5;
    if (pro && time > trip) { trip = time + 7 + rng() * 9; return { how: 'go', yaw: best.yaw, late: 0.26 }; } // auch Profis verpatzen mal einen Hop
    return best;
  }

  // Nächster Gegner, den man sieht und der ungefähr vorn ist
  function look(f, fighters) {
    let best = null, near = pro ? 48 : 38;
    const ey = eyeOf(f);
    for (const o of fighters) {
      if (o === f || !o.alive) continue;
      const d = Math.hypot(o.s.x - f.s.x, o.s.y - f.s.y, o.s.z - f.s.z) * (o === foe ? 0.7 : 1);
      if (d > near || Math.abs(wrap(Math.atan2(f.s.x - o.s.x, f.s.z - o.s.z) - v.yaw)) > (pro ? 1.5 : 1.9)) continue;
      const h = headOf(o);
      if (W.sees(f.s.x, ey, f.s.z, h.x, h.y - 0.2, h.z)) { near = d; best = o; }
    }
    return best;
  }

  return (f, fighters, dt, time) => {
    const s = f.s;
    if (life !== s) { life = s; v.yaw = f.yaw; v.pitch = 0; P = null; goal = null; foe = null; still = { x: s.x, z: s.z, t: time }; next = time + 0.4; }
    if (!goal || flat(s, goal) < 5 || time - goalT > 8) { goal = goals[Math.floor(rng() * goals.length)]; goalT = time; }
    if (flat(s, still) > 2.5) still = { x: s.x, z: s.z, t: time };
    else if (time - still.t > 2) { goal = null; still.t = time; P = { how: 'go', yaw: rng() * TAU, min: 1 }; planT = time + 0.5; return idle(); }

    // Gegner suchen, nach einer kurzen Reaktionszeit zielen
    if (time >= lookT) {
      lookT = time + 0.1;
      const o = look(f, fighters);
      if (o && o !== foe) seenT = time + (pro ? 0.12 : 0.3 + rng() * 0.35);
      foe = o;
    }
    let aim = null, dist = 0, near = false;
    if (foe) {
      const h = headOf(foe), t = leadTime(f.slot, dist = Math.hypot(foe.s.x - s.x, foe.s.y - s.y, foe.s.z - s.z));
      const miss = pro ? 0.012 : 0.09 * (1 - skill), e = seed + time;
      const at = (k) => { // Blickwinkel auf den Gegner in k Sekunden
        const x = h.x - s.x + foe.s.vx * (t + k) - s.vx * k, z = h.z - s.z + foe.s.vz * (t + k) - s.vz * k;
        return [Math.atan2(-x, -z), Math.atan2(h.y - (pro ? 0.12 : 0.45) - eyeOf(f) + (foe.s.vy - s.vy) * k, Math.hypot(x, z))];
      };
      const [yaw, pitch] = at(0), [yaw2, pitch2] = at(1 / 13); // so weit hängt die Maus sonst hinterher
      aim = { yaw: yaw2 + (Math.sin(e * 1.7) + Math.sin(e * 3.3)) * miss, pitch: pitch2 + (Math.sin(e * 2.1) + Math.sin(e * 4.1)) * miss * 0.5, rate: pro ? 9 : 4.5 };
      near = Math.hypot(wrap(yaw - v.yaw), pitch - v.pitch) < Math.atan2(0.5, dist) + (pro ? 0.004 : 0.05);
    }

    const air = !s.ground;
    if (!P || (air && !wasAir) || (!P.hook && time - planT > (air ? 0.3 : 0.6))) { P = plan(s, aim, time); planT = time; }
    if (P.hook?.done && !s.hook) P = { how: 'go', yaw: P.yaw };
    wasAir = air;
    const o = act(P, s, v, dt, W, aim);

    // Waffe nach Entfernung, aber nicht ständig wechseln
    const w = f.w, A = WEAPONS[f.slot];
    o.slot = -1; o.fire = o.fireTap = o.ads = o.reload = false;
    if (time > slotT && !w.rel) {
      const r = rng(), want = !foe ? (pro && r < 0.1 ? 4 : f.slot) : dist < 9 ? (r < 0.7 ? 1 : 4) : dist > 26 ? (r < 0.6 ? 2 : 0) : r < 0.72 ? 0 : 3;
      slotT = time + 2.2 + rng() * 2;
      if (want !== f.slot && (want !== 4 || dist < 5)) o.slot = want;
    }
    if (foe && time > seenT) {
      o.ads = f.slot === 2 || (f.slot === 0 && dist > 20);
      if (near && time > next && (f.slot !== 2 || f.ads > 0.9) && (f.slot !== 4 || dist < 3)) {
        o.fire = true;
        if (!A.auto) o.fireTap = true;
        if (f.slot === 0 && (burst += dt) > (pro ? 0.7 : 0.45)) { burst = 0; next = time + 0.18 + rng() * (pro ? 0.15 : 0.7); }
        else if (f.slot !== 0 && !pro) next = time + A.rate + rng() * 0.8;
      }
    } else if (!foe && A.mag && w.ammo[f.slot] < A.mag * 0.5 && !w.rel) o.reload = true;
    return o;

    function idle() { return { f: 1, r: 0, yaw: v.yaw, pitch: v.pitch, jump: true, jumpTap: true, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 }; }
  };
}

// Alle Gegner zusammen: update() -> Map id -> Eingabe
export function createBots({ map, world, rng }) {
  const pilots = new Map(), inputs = new Map();
  return {
    inputs,
    add(id, skill = 0.4) { pilots.set(id, createPilot({ map, world, rng, skill })); },
    clear() { pilots.clear(); inputs.clear(); },
    update(dt, fighters, time) {
      for (const f of fighters) { const p = pilots.get(f.id); if (p && f.alive) inputs.set(f.id, p(f, fighters, dt, time)); }
      return inputs;
    },
  };
}
