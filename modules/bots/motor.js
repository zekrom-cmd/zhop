// Beine des Bots: macht aus "da will ich hin" Tastendrücke. Kennt nur W, A, S, D, Leertaste, Slide und die Maus.
import { M } from '../../js/move.js';
import { DEG, approach, clamp, hyp2, wrap, yawTo } from './core.js';
import { DX, DZ, WALK, DROP, CLIMB, JUMP, PAD, TRICK } from './nav.js';
import { Route } from './route.js';

const G = M.gravity;

export class Motor {
  constructor(nav, world, skill, rng) {
    this.nav = nav; this.world = world; this.skill = skill; this.rng = rng;
    this.route = new Route(nav);
    this.bad = new Map();        // Kanten, an denen der Bot gescheitert ist -> Zeitpunkt
    this.reset();
  }

  reset() {
    this.route.clear();
    this.cell = -1; this.aim = null; this.aimT = -9;
    this.side = this.rng.sign(); this.sideT = 0;
    this.hopErr = 0; this.hopSkip = false; this.lastTap = -9; this.slideNow = false;
    this.link = null; this.linkT = 0;
    this.stuckT = 0; this.px = 0; this.pz = 0; this.py = 0; this.stuckN = 0; this.freeT = -9;
    this.yaw = null; this.tapped = false;
    this.stats ??= { stuck: 0, fail: 0, links: 0, water: 0 };
  }

  /* ------------------------------------------------------------- Zielsuche */
  allow = (e) => {
    if (e.kind === TRICK && this.skill.move.trickUse < 0.3) return Infinity;
    if (e.kind === JUMP && (e.v > 9.7 || this.skill.traits.move < 0.2)) return Infinity;
    const b = this.bad.get(e);
    if (b !== undefined) { if (this.time - b.t < 25) return b.n * 4; this.bad.delete(e); }
    return e.kind === JUMP ? 0.35 : 0;
  };
  goTo(s, cell) {
    this.time = s.time;
    if (this.route.goal === cell && !this.route.done) return true;
    const from = this.here(s);
    this.link = null; this.aim = null;
    return this.route.plan(from, cell, this.allow);
  }
  here(s) {
    const c = this.nav.cellAt(s.x, s.y, s.z);
    if (c >= 0) this.cell = c;
    return this.cell;
  }

  /* --------------------------------------------------------------- Tasten */
  // Wunschrichtung (Welt) in W/A/S/D relativ zum Blick
  keys(out, yaw, wx, wz) {
    const l = hyp2(wx, wz);
    if (l < 1e-4) { out.f = out.r = 0; return; }
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    const f = (-sy * wx - cy * wz) / l, r = (cy * wx - sy * wz) / l;
    out.f = f > 0.383 ? 1 : f < -0.383 ? -1 : 0;
    out.r = r > 0.383 ? 1 : r < -0.383 ? -1 : 0;
  }
  tap(out, s) {
    if (s.time - this.lastTap < 0.05) return;
    out.jumpTap = true; this.lastTap = s.time;
  }

  // Sekunden bis zur Landung (nur kurz davor genau), sonst 9
  landing(s) {
    if (s.ground) return 0;
    if (s.vy > -2) return 9;
    const reach = -s.vy * 0.14 + 0.1;
    const H = this.world.box(s.x, s.y, s.z, s.vx * 0.14, -reach, s.vz * 0.14, M.r, s.h);
    return H.t < 1 && H.ny >= M.walk ? H.t * 0.14 : 9;
  }

  // Wo lande ich mit dieser Geschwindigkeit? Rechnet nur übers Raster, ist also billig.
  predict(x, y, z, vx, vy, vz) {
    const nav = this.nav, dt = 0.05;
    let prev = y;
    for (let t = dt; t < 2.4; t += dt) {
      const h = y + vy * t - G * t * t / 2, px = x + vx * t, pz = z + vz * t;
      if (h < nav.killY) return -1;
      const i = Math.round((px - nav.x0) / 0.5), j = Math.round((pz - nav.z0) / 0.5);
      if (i < 0 || j < 0 || i >= nav.nx || j >= nav.nz) return -1;
      const q = j * nav.nx + i;
      for (let c = nav.start[q], e = nav.start[q + 1]; c < e; c++) if (prev >= nav.y[c] - 0.05 && h <= nav.y[c] + 0.05 && vy - G * t < 0) return c;
      prev = h;
    }
    return -1;
  }

  /* --------------------------------------------------------------- Laufen */
  // Ein Tick auf der Route. free: Der Blick gehört der Bewegung (kein Gegner im Visier).
  travel(s, out, yaw, dt, free, turnRate) {
    this.time = s.time;
    const nav = this.nav, R = this.route;
    out.f = out.r = 0;
    if (s.ground || s.time - this.aimT > 0.12) { this.here(s); }
    if (R.done || this.cell < 0) { this.yaw = null; return false; }

    this.advance(s);
    if (R.done) return false;
    if (this.watch(s, out, dt)) { this.steer(out, yaw, free, dt, turnRate, this.freeYaw); return true; }

    const p = R.pts[R.i];
    if (this.link) return this.runLink(s, out, yaw, dt, free, turnRate);
    if (p.link && this.startLink(s, p)) return this.runLink(s, out, yaw, dt, free, turnRate);

    if (!this.aim || s.time - this.aimT > (s.ground ? 0.1 : 0.16)) {
      this.aimT = s.time;
      const j = R.ahead(this.cell);
      if (j > R.i) R.i = j;
      this.aim = R.pts[R.i];
      this.free = this.straight(s);
    }
    const a = this.aim, dx = a.x - s.x, dz = a.z - s.z, d = hyp2(dx, dz) || 1;
    this.move(s, out, yaw, dt, free, turnRate, dx / d, dz / d, this.free);
    return true;
  }

  // Wie weit ist die Bahn in Zielrichtung frei?
  straight(s) {
    const a = this.aim;
    let d = hyp2(a.x - s.x, a.z - s.z);
    const n = this.route.pts[this.route.i + 1];
    // Geht es dahinter fast gerade weiter, zählt das mit
    if (n && !a.link) {
      const ux = (a.x - s.x) / (d || 1), uz = (a.z - s.z) / (d || 1), e = hyp2(n.x - a.x, n.z - a.z) || 1;
      if ((ux * (n.x - a.x) + uz * (n.z - a.z)) / e > 0.8) d += e;
    }
    return d;
  }

  move(s, out, yaw, dt, free, turnRate, hx, hz, clear) {
    const K = this.skill.move, v = hyp2(s.vx, s.vz), head = yawTo(hx, hz);
    const toLand = this.landing(s);
    const align = v > 1 ? (s.vx * hx + s.vz * hz) / v : 1;
    const reach = Math.max(v, 9) * 0.72;
    const wantHop = clear > K.hopFrom && clear > reach * 0.8 && align > 0.55 && this.nav.drop[this.cell] !== 0;

    // Leertaste: kurz vor oder nach der Landung, je nach Können mit Fehler
    if (s.ground) {
      const late = s.time - s.landT;
      if (wantHop && !this.hopSkip && late >= Math.max(0, this.hopErr) && v > 6 && this.safe(s, hx, hz, v)) { this.tap(out, s); this.newHop(s); }
      else if (this.hopSkip && late > 0.35) { this.hopSkip = false; this.hopErr = 0; }
    } else if (toLand < 9 && this.hopErr < 0 && toLand <= -this.hopErr && wantHop && !this.hopSkip && s.time - this.lastTap > 0.2 && this.safe(s, hx, hz, v)) {
      this.tap(out, s); this.newHop(s);
    }
    // Slide in die Landung gibt Schub
    out.slide = this.slideNow && (toLand < 0.05 || (s.ground && s.time - s.landT < 0.06)) && v < 16.5 && s.time - s.slideT > 1.02;

    if (!free) { this.keys(out, yaw, hx, hz); if (!s.ground && out.f <= 0 && !out.r) out.f = out.f || 0; return; }

    let want = head, rate = turnRate;
    if (!s.ground && v > 7 && K.strafe > 0.3 && clear > 7 && align > 0.5) {
      // Air-Strafe: Der Blick läuft der Flugrichtung hinterher, alle paar Zehntel wird die Seite gewechselt.
      const vy = yawTo(s.vx, s.vz), off = wrap(vy - head); // > 0: fliege links vom Ziel
      const swing = this.swing * Math.min(1, 6 / Math.max(3, clear * 0.25));
      if (off > swing) this.side = -1; else if (off < -swing) this.side = 1; // 1 = nach links ziehen
      const best = Math.asin(Math.min(0.9, 0.47 / v));
      want = vy - this.side * best * (0.4 + 0.6 * K.strafe) + this.wob * (1 - K.strafe) * 6 * DEG;
      out.f = 0; out.r = -this.side;
      rate = Math.max(rate, 9);
      this.steerTo(out, yaw, want, rate, dt);
      return;
    }
    this.steerTo(out, yaw, want, rate, dt);
    out.f = 1;
    // Beim Umdrehen nicht in die falsche Richtung rennen
    if (Math.abs(wrap(head - out.yaw)) > 1.0) this.keys(out, out.yaw, hx, hz);
  }
  newHop(s) {
    const K = this.skill.move, r = this.rng;
    this.hopErr = r.gauss(0, K.hopError);
    this.hopSkip = r.chance(K.hopMiss);
    this.slideNow = r.chance(K.slideUse);
    this.swing = (8 + 14 * (1 - K.strafe) + r.range(0, 8)) * DEG;
    this.wob = r.gauss();
  }
  // Landet der nächste Hop auf festem Boden, der noch zur Route passt?
  safe(s, hx, hz, v) {
    const w = Math.max(v, 9);
    const c = this.predict(s.x, s.y + 0.02, s.z, hx * w, M.jump, hz * w);
    return c >= 0 && this.nav.y[c] > s.y - 1.2;
  }
  steerTo(out, yaw, want, rate, dt) { out.yaw = yaw + clamp(wrap(want - yaw), -rate * dt, rate * dt); }
  steer(out, yaw, free, dt, rate, want) { if (free && want !== undefined) this.steerTo(out, yaw, want, rate, dt); }

  /* --------------------------------------------------- Punkte abhaken */
  advance(s) {
    const R = this.route;
    while (!R.done) {
      const p = R.pts[R.i];
      if (p.link || this.link) return;
      const v = hyp2(s.vx, s.vz), near = R.i === R.pts.length - 1 ? 1.1 : clamp(v * 0.13, 0.9, 2.4);
      if (hyp2(p.x - s.x, p.z - s.z) < near && Math.abs(p.y - s.y) < 2) { R.i++; this.aim = null; } else return;
    }
  }

  /* -------------------------------------------- Hängen geblieben? */
  watch(s, out, dt) {
    if (s.time < this.freeT) { out.f = this.freeKeys[0]; out.r = this.freeKeys[1]; if (this.freeJump && s.ground) this.tap(out, s); return true; }
    this.stuckT += dt;
    if (this.stuckT < 0.6) return false;
    const moved = hyp2(s.x - this.px, s.z - this.pz) + Math.abs(s.y - this.py) * 0.7;
    this.px = s.x; this.py = s.y; this.pz = s.z; this.stuckT = 0;
    if (moved > 1.1) { this.stuckN = Math.max(0, this.stuckN - 1); return false; }
    this.stuckN++;
    this.stats.stuck++;
    this.onStuck?.(s, this);
    if (this.link) this.fail(s);
    const r = this.rng;
    if (this.stuckN === 1) { this.tap(out, s); return false; }
    // Kurz freilaufen, dann neu planen
    this.freeT = s.time + r.range(0.25, 0.5); this.freeKeys = [r.pick([1, -1, 0]), r.pick([1, -1])]; this.freeJump = r.chance(0.6);
    this.freeYaw = r.range(-Math.PI, Math.PI);
    if (this.stuckN > 2) { const goal = this.route.goal; this.route.clear(); if (this.stuckN < 6) { this.here(s); this.route.plan(this.cell, goal, this.allow); } }
    return true;
  }
  fail(s) {
    const e = this.link?.e;
    this.stats.fail++;
    if (e) { const b = this.bad.get(e); this.bad.set(e, { t: s.time, n: (b?.n ?? 0) + 1 }); }
    const goal = this.route.goal;
    this.link = null; this.aim = null;
    this.here(s);
    this.route.plan(this.cell, goal, this.allow);
  }

  /* ------------------------------------- Kanten: fallen, klettern, springen */
  startLink(s, p) {
    const e = p.link, d = hyp2(p.x - s.x, p.z - s.z);
    const near = e.kind === CLIMB ? 7 : e.kind === JUMP ? 5 : e.kind === PAD ? 6 : 4;
    if (d > near) return false;
    if (this.nav.walkLine(this.cell, p.x, p.z) < 0 && d > 1) return false;
    this.link = { e, t0: s.time, up: false, to: this.route.pts[this.route.i + 1] };
    this.stats.links++;
    return true;
  }
  endLink(s) {
    this.route.i++; this.link = null; this.aim = null; this.stuckN = 0;
    this.here(s);
  }
  runLink(s, out, yaw, dt, free, turnRate) {
    const L = this.link, e = L.e, nav = this.nav, to = L.to, v = hyp2(s.vx, s.vz);
    const fx = nav.X(e.from), fz = nav.Z(e.from), fy = nav.y[e.from];
    if (s.time - L.t0 > (e.kind === PAD ? 5 : 3)) { this.fail(s); return true; }
    const dtx = to.x - s.x, dtz = to.z - s.z, dd = hyp2(dtx, dtz);
    if (s.ground && Math.abs(s.y - to.y) < 0.7 && (dd < 1.4 || (this.cell !== e.from && nav.own[this.cell] === e.b))) { this.endLink(s); out.f = 1; return true; }

    let hx = dtx / (dd || 1), hz = dtz / (dd || 1);
    if (e.kind === CLIMB) {
      const ex = DX[e.dir], ez = DZ[e.dir];
      const along = (fx - s.x) * ex + (fz - s.z) * ez, sideX = fx - s.x - ex * along, sideZ = fz - s.z - ez * along;
      const lat = hyp2(sideX, sideZ), vd = Math.max(2, s.vx * ex + s.vz * ez);
      if (s.ground && s.y < to.y - 0.6) {
        // erst seitlich in die Spur, dann gerade auf die Kante
        const tx = fx - ex * Math.min(1.2, Math.max(0, along)) - s.x, tz = fz - ez * Math.min(1.2, Math.max(0, along)) - s.z;
        const w = Math.max(0, 1 - lat * 0.8);
        hx = ex * w + tx * (1 - w); hz = ez * w + tz * (1 - w);
        if (lat < 0.8 && (along / vd < 0.34 || along < 0.7) && v > 1.5) this.tap(out, s);
        if (s.time - L.t0 > 1.2 && lat < 1 && along < 0.8) this.tap(out, s);
      } else { hx = ex; hz = ez; }
    } else if (e.kind === JUMP) {
      const along = (fx - s.x) * e.dx + (fz - s.z) * e.dz, lat = hyp2(fx - s.x - e.dx * along, fz - s.z - e.dz * along);
      if (s.ground && !L.up) {
        const vd = s.vx * e.dx + s.vz * e.dz;
        // Anlauf: Punkt auf der Sprunglinie hinter der Kante
        const back = lat > 0.6 && along < 2 ? 2.2 : 0;
        hx = fx - e.dx * back - s.x + e.dx * 0.6; hz = fz - e.dz * back - s.z + e.dz * 0.6;
        if (along < Math.max(0.35, vd * 0.045) && lat < 0.75) {
          if (vd > e.v * 0.8 || along < 0.1) { this.tap(out, s); L.up = true; }
        }
        if (Math.abs(s.y - fy) > 1.2) { this.fail(s); return true; }
      } else if (s.ground && L.up && s.time - s.landT < 0.1 && Math.abs(s.y - to.y) > 0.9) { this.fail(s); return true; }
      else this.flyTo(s, out, to), hx = out.hx, hz = out.hz;
    } else if (e.kind === PAD) {
      if (s.ground && !L.up) { hx = fx - s.x; hz = fz - s.z; }
      else { L.up = true; this.flyTo(s, out, to); hx = out.hx; hz = out.hz; }
      if (s.vy > 12) L.up = true;
      if (L.up && s.ground) { this.fail(s); return true; }
    } else if (e.kind === DROP) {
      const ex = DX[e.dir], ez = DZ[e.dir];
      if (s.y > to.y + 0.8 && s.ground) { hx = to.x + ex * 0.6 - s.x; hz = to.z + ez * 0.6 - s.z; }
      if (s.y < to.y - 1.2) { this.fail(s); return true; }
    }
    const l = hyp2(hx, hz) || 1; hx /= l; hz /= l;
    if (free) {
      this.steerTo(out, yaw, yawTo(hx, hz), Math.max(turnRate, 7), dt);
      this.keys(out, out.yaw, hx * (out.brake ? -1 : 1), hz * (out.brake ? -1 : 1));
    } else this.keys(out, yaw, hx * (out.brake ? -1 : 1), hz * (out.brake ? -1 : 1));
    out.brake = false;
    return true;
  }
  // In der Luft so lenken, dass man auf dem Punkt landet
  flyTo(s, out, to) {
    const dx = to.x - s.x, dz = to.z - s.z, d = hyp2(dx, dz) || 1, h = s.y - to.y;
    const disc = s.vy * s.vy + 2 * G * h;
    const t = disc > 0 ? Math.max(0.05, (s.vy + Math.sqrt(disc)) / G) : 0.3;
    const vd = (s.vx * dx + s.vz * dz) / d;
    out.hx = dx / d; out.hz = dz / d;
    out.brake = vd * t > d + 0.5;
  }
}
