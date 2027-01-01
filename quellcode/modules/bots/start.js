// Beine ohne Wegenetz: laufen, wo Platz ist. Für die ersten Sekunden, solange das Netz noch entsteht,
// und als Rettung, wenn jemand festhängt. Braucht nur ein paar Strahlen, keine Vorbereitung.
import { M } from '../../js/move.js';
import { clamp, hyp2, wrap, yawTo } from './core.js';

const FAR = 9, DEEP = 14;                   // so weit wird vorausgeschaut, so tief darf es runtergehen (Fallschaden gibt es nicht)

export class Legs {
  constructor(world, killY, rng) { this.world = world; this.killY = killY; this.rng = rng; this.reset(); }
  reset() { this.dir = null; this.t = -9; this.room = 0; this.hop = false; this.slow = 0; this.lookT = -9; this.brake = false; }

  // free: Der Blick gehört der Bewegung. foe: Gegner im Visier, dann lieber seitlich laufen.
  run(s, out, yaw, dt, free, turn = 7, foe = null) {
    const v = hyp2(s.vx, s.vz);
    this.slow = s.ground && v < 2 ? this.slow + dt : 0;
    if (this.dir === null || s.time >= this.t || this.slow > 0.3) this.pick(s, yaw, foe);
    if (free) { out.yaw = yaw + clamp(wrap(this.dir - yaw), -turn * dt, turn * dt); out.pitch += (-0.05 - out.pitch) * Math.min(1, dt * 5); }
    let a = this.dir;
    if (s.ground) { // Kante voraus: auf der Stelle bremsen und eine neue Richtung suchen
      const k = v > 1 ? 0.16 + 0.55 / v : 0;
      this.brake = k > 0 && !this.floor(s, s.vx * k, s.vz * k);
      if (this.brake) this.t = Math.min(this.t, s.time + 0.04);
    } else if (s.time >= this.lookT) { // Lande ich im Nichts? Dann gegenlenken, solange es noch geht
      this.lookT = s.time + 0.06;
      const t = Math.max(0.1, (s.vy + Math.sqrt(Math.max(0, s.vy * s.vy + 2 * M.gravity * 0.5))) / M.gravity);
      this.brake = v > 3 && !this.floor(s, s.vx * t, s.vz * t) && !this.floor(s, s.vx * t * 0.8, s.vz * t * 0.8);
    }
    if (this.brake) a = yawTo(-s.vx, -s.vz);
    a = wrap(a - out.yaw);
    const c = Math.cos(a), q = -Math.sin(a);
    out.f = c > 0.383 ? 1 : c < -0.383 ? -1 : 0;
    out.r = q > 0.383 ? 1 : q < -0.383 ? -1 : 0;
    if (s.ground && this.hop && !this.brake && v > 7 && s.time - s.landT > 0.02 && this.floor(s, s.vx * 0.72, s.vz * 0.72) && this.floor(s, s.vx * 0.85, s.vz * 0.85)) {
      out.jump = out.jumpTap = true; this.hop = this.room > FAR - 2 && this.rng.chance(0.6);
    }
  }

  // Sechzehn Richtungen: Wo ist am meisten Platz mit Boden darunter? Am liebsten ungefähr geradeaus.
  pick(s, yaw, foe) {
    const r = this.rng, stuck = this.slow > 0.3, old = this.dir ?? yaw, base = r.range(0, Math.PI / 8);
    let best = old + (stuck ? Math.PI : 0), top = -1e9, room = 0;
    for (let i = 0; i < 16; i++) {
      const a = base + i * Math.PI / 8, d = this.free(s, -Math.sin(a), -Math.cos(a));
      let v = d + Math.cos(a - old) * (stuck ? -2 : 2.4) + r.range(0, 1.4);
      if (foe) v += Math.abs(Math.sin(a - yawTo(foe.x - s.x, foe.z - s.z))) * 3;
      if (v > top) { top = v; best = a; room = d; }
    }
    this.dir = wrap(best); this.room = room; this.slow = 0;
    this.t = s.time + (room < 4 ? 0.1 : s.ground ? r.range(0.2, 0.36) : 0.15);
    this.hop = !stuck && room > 6 && r.chance(0.45);
  }

  // Boden, auf dem man landen will, neben dem Fußpunkt?
  floor(s, dx, dz) {
    const F = this.world.ray(s.x + dx, s.y + 1, s.z + dz, 0, -1, 0, DEEP);
    return F.brush !== null && s.y + 1 - F.t > this.killY + 0.3;
  }
  // Freie Strecke in eine Richtung, bis Wand, Abgrund oder Wasser
  free(s, dx, dz) {
    const H = this.world.box(s.x, s.y + 0.5, s.z, dx * FAR, 0, dz * FAR, M.r, 1.2), slope = H.t < 1 && H.ny >= M.walk;
    let d = H.t * FAR;
    if (slope) d = Math.min(FAR, d + 2.5);
    for (const q of [0.8, 1.7, 2.8, 4.2, 6, 8]) {
      if (q > d) break;
      if (!this.floor(s, dx * q, dz * q)) return Math.max(0, q - 1.5) * 0.7;
    }
    return d;
  }
}
