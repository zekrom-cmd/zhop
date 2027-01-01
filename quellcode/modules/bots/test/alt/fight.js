// Beine im Kampf: seitlich ausweichen, Abstand halten, springen, sliden. Der Blick bleibt beim Gegner.
import { clamp, hyp2 } from '../../core.js';

export class Fight {
  constructor(bot) { this.b = bot; this.reset(); }
  reset() { this.dir = null; this.dirT = 0; this.dirSet = -9; this.jumpT = 0; }

  move(s, out, time) {
    const b = this.b, nav = b.nav, T = b.target;
    if (!T) return;
    const c = b.motor.here(s);
    if (c < 0) return;
    b.motor.time = time;
    const slow = s.ground && this.dir && hyp2(s.vx, s.vz) < 2 && time - this.dirSet > 0.18;
    if (!this.dir || time >= this.dirT || slow) this.pick(s, c, time);
    const d = this.dir;
    if (s.ground && d && time - this.dirSet > 0.1 && nav.walkLine(c, s.x + d.x * 1.4, s.z + d.z * 1.4) < 0) this.pick(s, c, time);
    if (!this.dir) return;
    b.motor.keys(out, b.yaw, this.dir.x, this.dir.z);
    if (this.jumpT && time >= this.jumpT && s.ground) { b.motor.tap(out, s); this.jumpT = 0; }
    if (this.dir.slide && s.ground && time - this.dirSet < 0.7 && hyp2(s.vx, s.vz) > 6) out.slide = true;
  }

  // Zwölf Richtungen bewerten: seitlich ist gut, der Abstand soll zur Waffe passen, Kanten und Wände sind schlecht.
  pick(s, c, time) {
    const b = this.b, T = b.target, nav = b.nav, r = b.rng, K = b.skill.move, W = b.env.weapons[b.me.slot ?? 0];
    const dx = T.x - s.x, dz = T.z - s.z, d = hyp2(dx, dz) || 1, ux = dx / d, uz = dz / d;
    const lo = W?.best?.[0] ?? 5, hi = Math.min(W?.best?.[1] ?? 40, 38);
    const ideal = lo + (hi - lo) * (0.62 - b.style.near * 0.45), pull = clamp((d - ideal) / 9, -1, 1);
    let best = null, top = -1e9;
    const base = r.range(0, Math.PI / 6);
    for (let i = 0; i < 12; i++) {
      const a = base + i * Math.PI / 6, x = Math.cos(a), z = Math.sin(a);
      const to = nav.walkLine(c, s.x + x * 3, s.z + z * 3, 0, 1);
      if (to < 0 && nav.walkLine(c, s.x + x * 1.5, s.z + z * 1.5) < 0) continue;
      let v = (x * ux + z * uz) * pull * 1.2 + Math.abs(x * -uz + z * ux) * 0.9 + r.range(0, 0.9) - (to < 0 ? 1 : 0);
      if (this.dir && x * this.dir.x + z * this.dir.z < -0.4) v += 0.25; // gern mal die Seite wechseln
      if (to >= 0 && nav.wall[to] < 1) v -= 0.3;
      if (v > top) { top = v; best = { x, z, slide: false }; }
    }
    this.dir = best; this.dirSet = time; this.dirT = time + K.dodge * r.range(0.55, 1.5);
    if (best) best.slide = r.chance(K.slideUse * 0.35);
    this.jumpT = r.chance(K.jump) ? time + r.range(0, 0.25) : 0;
  }
}
