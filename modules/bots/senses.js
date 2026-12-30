// Augen und Ohren des Bots. Er weiß nur, was er sieht, hört oder abkriegt, und merkt sich das eine Weile.
import { M } from '../../js/move.js';
import { clamp01, hyp2, hyp3, remap, wrap, yawTo } from './core.js';

// Kurze Bewegungsgeschichte aller Kämpfer, einmal für alle Bots. Damit sehen Bots Gegner leicht verzögert, wie Menschen.
export class Tracks {
  constructor() { this.map = new Map(); this.n = 64; this.step = 0; }
  record(time, fighters) {
    if (this.step++ & 1) return;
    for (const f of fighters) {
      let t = this.map.get(f.id);
      if (!t) this.map.set(f.id, t = { d: new Float64Array(this.n * 8), i: 0, c: 0 });
      const s = f.s, k = t.i * 8, d = t.d;
      // Respawn oder Teleport: Geschichte wegwerfen
      if (t.c) { const p = ((t.i + this.n - 1) % this.n) * 8; if (hyp3(d[p + 1] - s.x, d[p + 2] - s.y, d[p + 3] - s.z) > 4) t.c = 0; }
      d[k] = time; d[k + 1] = s.x; d[k + 2] = s.y; d[k + 3] = s.z; d[k + 4] = s.vx; d[k + 5] = s.vy; d[k + 6] = s.vz; d[k + 7] = s.h;
      t.i = (t.i + 1) % this.n; t.c = Math.min(this.n, t.c + 1);
    }
    if (this.map.size > fighters.length + 8) { const ids = new Set(fighters.map((f) => f.id)); for (const id of this.map.keys()) if (!ids.has(id)) this.map.delete(id); }
  }
  // Zustand zum Zeitpunkt t (nächster älterer Eintrag)
  at(id, t, out) {
    const T = this.map.get(id);
    if (!T || !T.c) return false;
    let k = (T.i + this.n - 1) % this.n;
    for (let j = 1; j < T.c && T.d[k * 8] > t; j++) k = (k + this.n - 1) % this.n;
    const d = T.d, o = k * 8;
    out.t = d[o]; out.x = d[o + 1]; out.y = d[o + 2]; out.z = d[o + 3]; out.vx = d[o + 4]; out.vy = d[o + 5]; out.vz = d[o + 6]; out.h = d[o + 7];
    return true;
  }
}

export class Senses {
  constructor(world, skill, rng) { this.world = world; this.K = skill.sense; this.A = skill.aim; this.rng = rng; this.list = new Map(); }
  reset() { this.list.clear(); }
  get(f) {
    let c = this.list.get(f.id);
    if (!c) {
      this.list.set(f.id, c = {
        id: f.id, f, vis: false, head: false, body: false, aware: 0, spotted: false, reactT: 0, since: 0, next: 0,
        lastT: -99, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, err: 0, hurtT: -99, dist: 99,
      });
    }
    c.f = f;
    return c;
  }

  // Sieht der Bot jemanden? Läuft pro Gegner nur alle paar Hundertstel, versetzt über die Bots.
  update(time, me, yaw, pitch, fighters, target) {
    const s = me.s, ey = s.y + (s.h < M.tall ? M.eyeLow : M.eye), K = this.K, W = this.world;
    for (const f of fighters) {
      if (f === me || f.id === me.id) continue;
      const c = this.get(f);
      if (!f.alive) { if (c.vis || c.spotted) { c.vis = c.spotted = c.head = c.body = false; c.aware = 0; } c.lastT = -99; continue; }
      if (time < c.next) continue;
      const o = f.s, dx = o.x - s.x, dz = o.z - s.z, dy = o.y + o.h * 0.7 - ey, d = hyp3(dx, dy, dz) || 0.01;
      const dt = Math.min(0.2, time - (c.lookT ?? time)); c.lookT = time;
      c.dist = d;
      c.next = time + (c === target ? 0.03 : d < 30 ? 0.07 : 0.11) * this.rng.range(0.85, 1.15);
      const off = Math.abs(wrap(yawTo(dx, dz) - yaw)), half = K.fov / 2;
      const was = c.vis;
      c.vis = false;
      if (off < half || (c.spotted && off < half * 1.15) || d < 2.2) {
        c.head = W.sees(s.x, ey, s.z, o.x, o.y + o.h - 0.18, o.z);
        c.body = W.sees(s.x, ey, s.z, o.x, o.y + o.h * 0.5, o.z);
        c.vis = c.head || c.body;
      }
      if (c.vis) {
        if (!was) c.since = time;
        if (!c.spotted) {
          // Nah, mittig, schnell bewegt oder schießend fällt früher auf
          const slow = 1 + (K.edge - 1) * clamp01(off / half) ** 2;
          const far = remap(d, 8, 90, 0.8, 2.6);
          const move = hyp2(o.vx, o.vz) > 4 ? 0.8 : 1.25;
          const hint = time - Math.max(c.hurtT, c.lastT) < 3 ? 0.35 : 1;
          const shot = time - (c.shotT ?? -9) < 0.4 ? 0.45 : 1;
          c.aware += dt / (K.notice * slow * far * move * hint * shot);
          if (c.aware >= 1) {
            c.spotted = true;
            c.reactT = time + this.rng.logNormal(this.A.reaction, this.A.reactionVar) * (hint < 1 ? 0.7 : 1);
          }
        }
        if (c.spotted) { c.lastT = time; c.x = o.x; c.y = o.y; c.z = o.z; c.vx = o.vx; c.vy = o.vy; c.vz = o.vz; c.err = 0; c.sure = true; }
      } else {
        c.aware = Math.max(0, c.aware - dt * 0.8);
        if (c.spotted && time - c.lastT > 0.5) { c.spotted = false; c.aware = 0.6; }
      }
    }
    if (this.list.size > fighters.length + 4) { const ids = new Set(fighters.map((f) => f.id)); for (const id of this.list.keys()) if (!ids.has(id)) this.list.delete(id); }
  }

  // Geräusch: ungefähre Stelle merken
  hear(time, me, f, x, y, z, loud) {
    if (!f || f.id === me.id || !f.alive) return false;
    const c = this.get(f), s = me.s, d = hyp3(x - s.x, y - s.y, z - s.z);
    if (c.spotted || d > loud * this.K.hear) return false;
    if (time - c.lastT < 0.35 && c.sure) return false;
    const e = d * this.K.hearErr;
    c.lastT = time; c.sure = false; c.err = e;
    c.x = x + this.rng.gauss(0, e); c.y = y; c.z = z + this.rng.gauss(0, e);
    c.vx = c.vy = c.vz = 0;
    return true;
  }
  hurt(time, me, f) {
    if (!f || f.id === me.id) return;
    const c = this.get(f), s = me.s, o = f.s;
    c.hurtT = time;
    if (c.spotted) return;
    const e = 1 + hyp2(o.x - s.x, o.z - s.z) * this.K.hearErr * 0.6;
    c.lastT = time; c.sure = false; c.err = e;
    c.x = o.x + this.rng.gauss(0, e); c.y = o.y; c.z = o.z + this.rng.gauss(0, e);
    c.vx = c.vy = c.vz = 0;
    c.aware = Math.max(c.aware, 0.5);
  }
}
