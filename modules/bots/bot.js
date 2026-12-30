// Ein Bot: Kopf (was will ich?), Augen, Hände und Beine. Heraus kommt pro Tick nur eine Eingabe wie von Tastatur und Maus.
import { M } from '../../js/move.js';
import { HIT } from '../../js/hit.js';
import { clamp, clamp01, hyp2, hyp3, remap, wrap, yawTo } from './core.js';
import { Aim } from './aim.js';
import { Motor } from './motor.js';
import { Senses } from './senses.js';

const P = { t: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, h: 0 };

export class Bot {
  constructor(id, { name, style, skill, level }, env) {
    this.id = id; this.name = name; this.style = style; this.skill = skill; this.level = level;
    this.env = env; this.nav = env.nav; this.world = env.world; this.rng = env.rng.fork();
    this.senses = new Senses(env.world, skill, this.rng);
    this.motor = new Motor(env.nav, env.world, skill, this.rng);
    this.aim = new Aim(skill, this.rng);
    this.inp = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };
    this.goal = { yaw: 0, pitch: 0, ry: 0, rp: 0, width: 0.05, dist: 20 };
    this.live = false;
    this.mode = 'roam';
  }

  spawn(me, time) {
    this.live = true;
    this.yaw = me.yaw ?? 0; this.pitch = 0;
    this.senses.reset(); this.motor.reset(); this.aim.reset();
    this.target = null; this.mode = 'roam'; this.thinkT = time + this.rng.range(0, 0.15);
    this.goalCell = -1; this.dir = null; this.dirT = 0; this.jumpT = 0;
    this.trig = { on: false, since: -1, stop: 0, pause: 0, clickT: 0 };
    this.headshot = false; this.slotT = time - 1; this.wantSlot = -1; this.lookSide = 0; this.spawnT = time;
  }

  tick(dt, time, me, fighters, tracks) {
    const out = this.inp, s = me.s;
    out.f = out.r = 0; out.jump = out.jumpTap = out.slide = out.hook = out.hookTap = out.fire = out.fireTap = out.ads = out.reload = false; out.slot = -1;
    if (!me.alive) { this.live = false; return out; }
    if (!this.live) this.spawn(me, time);
    this.me = me; this.time = time; this.fighters = fighters; this.tracks = tracks;

    this.senses.update(time, me, this.yaw, this.pitch, fighters, this.target);
    if (time >= this.thinkT) { this.thinkT = time + this.skill.sense.think * this.rng.range(0.8, 1.2); this.think(time, me); }

    const T = this.target, see = T && T.vis && T.spotted;
    out.yaw = this.yaw; out.pitch = this.pitch;
    const K = this.skill.move;

    // Beine
    if (this.mode === 'fight') this.fightMove(s, out, time, dt, me);
    else {
      const free = !T && !this.watchPoint(s, time);
      this.motor.travel(s, out, this.yaw, dt, free, K.turn);
    }

    // Hände
    if (T && time >= T.reactT && time - T.lastT < 1.6) this.aimAt(T, me, out, dt, time, see);
    else if (this.mode !== 'fight') {
      const w = this.watch;
      if (w) this.aim.look(dt, this.yaw, this.pitch, yawTo(w.x - s.x, w.z - s.z), Math.atan2(w.y + 1.3 - s.y - M.eye, hyp2(w.x - s.x, w.z - s.z) || 1), out, 9);
      else {
        // Beim Rennen leicht nach unten schauen, beim Fallen etwas mehr
        const tp = clamp(-0.05 - Math.max(0, -s.vy - 4) * 0.02 + Math.max(0, s.vy - 6) * 0.02, -0.35, 0.25);
        out.pitch = this.pitch + (tp - this.pitch) * Math.min(1, dt * 5);
        this.aim.vy = 0; this.aim.vp = 0;
      }
      this.trig.on = false;
    }
    this.weapons(me, out, time, see);

    this.yaw = wrap(out.yaw); this.pitch = clamp(out.pitch, -1.5, 1.5);
    out.yaw = this.yaw; out.pitch = this.pitch;
    out.jump = out.jump || out.jumpTap;
    return out;
  }

  /* ---------------------------------------------------------------- Denken */
  think(time, me) {
    const s = me.s, list = this.senses.list, mem = this.skill.sense.memory;
    let best = null, top = -1e9, trace = null, fresh = -1e9;
    for (const c of list.values()) {
      const f = c.f;
      if (!f.alive) continue;
      const age = time - c.lastT;
      if (c.spotted && c.vis) {
        let v = 60 - c.dist + (c === this.target ? 14 : 0) + (time - c.hurtT < 2 ? 18 : 0) + (100 - f.hp) * 0.12 * this.skill.traits.sense;
        v -= Math.abs(wrap(yawTo(c.x - s.x, c.z - s.z) - this.yaw)) * 9;
        if (f.protect && f.protect > time) v -= 45;
        if (v > top) { top = v; best = c; }
      } else if (age < mem) {
        const v = -age * 6 - hyp2(c.x - s.x, c.z - s.z) * 0.35 + (c === this.target ? 12 : 0) + (time - c.hurtT < 3 ? 10 : 0);
        if (v > fresh) { fresh = v; trace = c; }
      }
    }
    if (best !== this.target) {
      if (best) { this.aim.fresh(); this.headshot = this.rng.chance(this.skill.aim.head); this.dir = null; }
      if (best || (this.target && time - this.target.lastT > 1.2) || (this.target && !this.target.f.alive)) this.target = best;
    }
    const T = this.target;
    if (T && !T.f.alive) this.target = null;

    if (this.target && time >= this.target.reactT) {
      const seen = this.target.vis, d = this.target.dist, W = this.env.weapons[me.slot ?? 0], far = Math.max(14, (W?.best?.[1] ?? 40) * 0.95);
      // Zu weit weg oder nicht mehr zu sehen: auf dem Weg näher ran, sonst Nahkampf mit den Beinen
      if (seen && d < far && !(this.style.near > 0.8 && d > 16)) { this.mode = 'fight'; return; }
      if (this.mode !== 'push' || time > this.planT) {
        const c = this.nav.cellAt(this.target.x + this.target.vx * 0.4, this.target.y + 0.1, this.target.z + this.target.vz * 0.4, 0.6, 2);
        if (c >= 0) this.motor.goTo(s, c);
        this.planT = time + 0.7;
      }
      this.mode = 'push';
      return;
    }
    if (trace) {
      const c = this.nav.cellAt(trace.x, trace.y + 0.1, trace.z, 1.5, 3);
      if (c >= 0 && (this.mode !== 'hunt' || time > this.planT || this.trace !== trace)) {
        this.motor.goTo(s, c); this.planT = time + 1.2; this.trace = trace;
      }
      if (hyp2(trace.x - s.x, trace.z - s.z) < 2.5 + trace.err * 0.5 && Math.abs(trace.y - s.y) < 3) { trace.lastT = -99; this.motor.route.clear(); }
      this.mode = 'hunt';
      if (c >= 0) return;
    }
    this.trace = null;
    if (this.mode !== 'roam' || this.motor.route.done) { this.mode = 'roam'; this.wander(s); }
  }

  // Zielloses Laufen gibt es nicht: Bots pendeln zwischen Orten, an denen viel los ist.
  wander(s) {
    const nav = this.nav, r = this.rng, pick = nav.home;
    let best = -1, top = -1e9;
    for (let i = 0; i < 9; i++) {
      const c = nav.nodes[pick[Math.floor(r.next() * pick.length)]];
      const d = hyp2(nav.X(c) - s.x, nav.Z(c) - s.z), heat = this.env.heat ? this.env.heat(nav.own[c]) : 0;
      const v = -Math.abs(d - 34 * this.style.roam) * 0.05 + heat + r.range(0, 1.2);
      if (v > top) { top = v; best = c; }
    }
    if (best >= 0) this.motor.goTo(s, best);
  }

  // Auf dem Weg zu einem Verdacht: Blick schon mal dorthin richten
  watchPoint(s, time) {
    this.watch = null;
    if (this.mode === 'hunt' && this.trace) {
      const c = this.trace, d = hyp2(c.x - s.x, c.z - s.z);
      if (d < 16 && d > 1.5 && !this.motor.link) this.watch = c;
      if (time - c.hurtT < 1.2) this.watch = c;
    } else if (this.mode === 'push' && this.target) this.watch = this.target;
    return this.watch;
  }

  /* ---------------------------------------------------------- Kampf: Beine */
  fightMove(s, out, time, dt, me) {
    const T = this.target, K = this.skill.move, nav = this.nav, r = this.rng;
    if (!T) return;
    const c = this.motor.here(s);
    if (c < 0) return;
    this.motor.time = time;
    const slow = s.ground && time > this.dirT - 0.9 && this.dir && hyp2(s.vx, s.vz) < 2 && time - this.dirSet > 0.18;
    if (!this.dir || time >= this.dirT || slow) this.pickDir(s, c, time, me);
    const d = this.dir;
    if (s.ground && d && nav.walkLine(c, s.x + d.x * 1.4, s.z + d.z * 1.4, 0, 0) < 0 && time - this.dirSet > 0.1) this.pickDir(s, c, time, me);
    if (!this.dir) return;
    this.motor.keys(out, this.yaw, this.dir.x, this.dir.z);
    if (this.jumpT && time >= this.jumpT && s.ground) { this.motor.tap(out, s); this.jumpT = 0; }
    if (this.dir.slide && s.ground && time - this.dirSet < 0.7 && hyp2(s.vx, s.vz) > 6) out.slide = true;
  }
  pickDir(s, c, time, me) {
    const T = this.target, nav = this.nav, r = this.rng, K = this.skill.move, W = this.env.weapons[me.slot ?? 0];
    const dx = T.x - s.x, dz = T.z - s.z, d = hyp2(dx, dz) || 1, ux = dx / d, uz = dz / d;
    const lo = W?.best?.[0] ?? 5, hi = Math.min(W?.best?.[1] ?? 40, 38);
    const ideal = lo + (hi - lo) * (0.62 - this.style.near * 0.45), pull = clamp((d - ideal) / 9, -1, 1);
    let best = null, top = -1e9;
    const base = r.range(0, Math.PI / 4);
    for (let i = 0; i < 12; i++) {
      const a = base + i * Math.PI / 6, x = Math.cos(a), z = Math.sin(a);
      const to = nav.walkLine(c, s.x + x * 3, s.z + z * 3, 0, 1);
      if (to < 0 && nav.walkLine(c, s.x + x * 1.5, s.z + z * 1.5, 0, 0) < 0) continue;
      const toward = x * ux + z * uz, side = Math.abs(x * -uz + z * ux);
      let v = toward * pull * 1.2 + side * 0.9 + r.range(0, 0.9) - (to < 0 ? 1 : 0);
      if (this.dir) v += (x * this.dir.x + z * this.dir.z) < -0.4 ? 0.25 : 0; // gern mal die Seite wechseln
      if (to >= 0 && nav.wall[to] < 1) v -= 0.3;
      if (v > top) { top = v; best = { x, z }; }
    }
    this.dir = best; this.dirSet = time;
    this.dirT = time + K.dodge * r.range(0.55, 1.5);
    if (best) { best.slide = r.chance(K.slideUse * 0.35); }
    this.jumpT = r.chance(K.jump) ? time + r.range(0, 0.25) : 0;
  }

  /* ---------------------------------------------------------- Kampf: Hände */
  aimAt(T, me, out, dt, time, see) {
    const K = this.skill.aim, s = me.s, W = this.env.weapons[me.slot ?? 0], g = this.goal;
    const eye = s.y + (s.h < M.tall ? M.eyeLow : M.eye);
    let tx, ty, tz, vx = 0, vy = 0, vz = 0, h = M.tall;
    if (see && this.tracks.at(T.id, time - K.latency, P)) {
      const L = (time - P.t) * K.predict;
      vx = P.vx; vy = P.vy; vz = P.vz; h = P.h;
      tx = P.x + vx * L; tz = P.z + vz * L; ty = P.y + (Math.abs(vy) > 1 ? vy * L - M.gravity * L * L / 2 : 0);
    } else { const L = Math.min(0.5, time - T.lastT) * K.predict; tx = T.x + T.vx * L; ty = T.y; tz = T.z + T.vz * L; }
    let dx = tx - s.x, dz = tz - s.z, d = hyp3(dx, ty - s.y, dz) || 0.1;
    const lead = W?.rocket ? d / W.rocket.v : 0;
    if (lead) {
      const q = lead * (0.35 + 0.65 * K.predict);
      tx += vx * q; tz += vz * q;
      if (Math.abs(vy) > 1) ty += vy * q - M.gravity * q * q / 2;
      dx = tx - s.x; dz = tz - s.z;
    }
    const low = h < M.tall, head = this.headshot && T.head && !W?.rocket;
    let aimY = head ? (low ? HIT.headLow : HIT.headY) : low ? 0.4 : 1.02;
    if (!T.body && T.head) aimY = low ? HIT.headLow : HIT.headY;
    if (W?.rocket && Math.abs(vy) < 1 && s.y > ty - 1) aimY = 0.15;
    const flat = hyp2(dx, dz) || 0.1, dy = ty + aimY - eye;
    const rvx = vx - s.vx, rvz = vz - s.vz, rvy = vy - s.vy;
    g.yaw = yawTo(dx, dz); g.pitch = Math.atan2(dy, flat); g.dist = d;
    // Winkeltempo des Ziels im Bild
    g.ry = clamp((dz * -rvx + dx * rvz) / (flat * flat), -14, 14);
    g.rp = clamp((rvy * flat - dy * (dx * rvx + dz * rvz) / flat) / (flat * flat + dy * dy), -8, 8);
    g.width = 2 * Math.atan((head ? HIT.headR : HIT.bodyR) / d);
    // Rückstoß gegenlenken
    const w = me.w, ky = w?.ky ?? 0, kp = w?.kp ?? 0;
    const y0 = g.yaw, p0 = g.pitch;
    g.yaw -= ky * K.recoil; g.pitch -= kp * K.recoil;
    this.aim.update(dt, time, this.yaw, this.pitch, g, out, hyp2(s.vx, s.vz) * (s.ground ? 0.6 : 1));
    // So weit liegt das Fadenkreuz aus Sicht des Bots daneben
    this.off = hyp2(wrap(out.yaw + ky - y0) * Math.cos(out.pitch), out.pitch + kp - p0);
    g.yaw = y0; g.pitch = p0;
  }

  weapons(me, out, time, see) {
    const T = this.target, K = this.skill.aim, W = this.env.weapons[me.slot ?? 0], w = me.w, tr = this.trig, r = this.rng;
    if (!W) return;
    const ammo = W.mag ? w?.ammo?.[me.slot] ?? 1 : 1, idle = !T || time - T.lastT > 1;
    // Waffe wählen
    if (time - this.slotT > (idle ? 1.5 : 0.7)) { this.slotT = time; this.chooseSlot(me, time, idle); }
    if (this.wantSlot >= 0 && this.wantSlot !== me.slot) { out.slot = this.wantSlot; tr.on = false; return; }
    if (idle) {
      tr.on = false;
      if (W.mag && ammo < W.mag * (0.35 + 0.4 * this.skill.sense.tactics) && !w?.rel) out.reload = true;
      return;
    }
    const d = this.goal.dist, half = this.goal.width / 2;
    if (time < T.reactT) return;
    if (W.scope || (me.slot === 0 && d > 26 && this.skill.traits.aim > 0.3)) out.ads = see || time - T.lastT < 0.5;
    const seeing = see || (time - T.lastT < K.suppress && me.slot === 0);
    if (!seeing || (T.f.protect && T.f.protect > time && this.skill.traits.sense > 0.3)) { tr.on = false; tr.since = -1; return; }
    if (W.melee) { out.fire = d < W.range + 0.3; return; }
    if (d > W.range * 0.95 || (me.slot === 1 && d > 24)) return;
    if (W.rocket && d < 3.4 && me.hp < 60) return;
    const tol = W.rocket ? Math.max(half * 1.5, 0.05) : me.slot === 1 ? half * 0.9 + 0.035 : half * K.tol + 0.008;
    const on = this.off < tol;
    if (W.scope) {
      if (me.ads > 0.9 && on) { if (tr.since < 0) tr.since = time + K.click * r.range(0.8, 2.4); } else tr.since = -1;
      if (tr.since >= 0 && time >= tr.since && (w?.next?.[me.slot] ?? 0) <= time) { out.fire = out.fireTap = true; tr.since = -1; }
      return;
    }
    if (!tr.on) {
      if (on && time >= tr.pause) { if (tr.since < 0) tr.since = time + K.click * r.range(0.7, 1.5); } else if (!on) tr.since = -1;
      if (tr.since >= 0 && time >= tr.since) {
        tr.on = true; tr.since = -1; tr.lost = 0;
        // Weit weg kurze Stöße, nah dran durchziehen
        tr.stop = time + (d > 34 ? r.range(0.25, 0.5) : d > 18 ? r.range(0.45, 0.95) : r.range(1.2, 2.6));
      }
    }
    if (tr.on) {
      out.fire = true;
      tr.lost = this.off > tol * 2.6 + 0.02 ? tr.lost + 1 : 0;
      if (time > tr.stop || tr.lost > 26) { tr.on = false; tr.pause = time + (d > 18 ? r.range(0.16, 0.36) : 0.06); }
    }
  }

  chooseSlot(me, time, idle) {
    const list = this.env.weapons, T = this.target, w = me.w, d = idle ? 16 : T.dist, skill = this.skill.traits.aim;
    let best = me.slot, top = -1;
    for (const W of list) {
      let v = this.style.want[W.slot] ?? 0.5;
      const [lo, hi] = W.best ?? [5, 40];
      v *= d < lo ? remap(d, lo * 0.3, lo, 0.25, 1) : d > hi ? remap(d, hi, hi * 2, 1, 0.1) : 1;
      if (W.scope) v *= idle ? 0.5 : skill < 0.25 ? 0.35 : 0.85;
      if (W.melee) v *= d < 3 ? 1.1 : 0;
      if (W.mag && (w?.ammo?.[W.slot] ?? 1) <= 0) v *= idle ? 0.8 : 0.25;
      if (W.slot === me.slot) v *= 1.35;
      if (v > top) { top = v; best = W.slot; }
    }
    this.wantSlot = best;
  }
}
