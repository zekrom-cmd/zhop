// Hände des Bots: bewegt die Maus wie ein Mensch.
// Große Wege sind ein schneller Flick mit etwas Fehler, danach wird mit träger Hand nachgeführt.
// Je schneller das Ziel quer durchs Bild zieht, desto ungenauer wird es.
import { clamp, hyp2, wrap } from './core.js';

const jerk = (t) => t * t * t * (10 + t * (-15 + 6 * t));

export class Aim {
  constructor(skill, rng) { this.K = skill.aim; this.rng = rng; this.reset(); }
  reset() {
    this.vy = 0; this.vp = 0; this.flick = null; this.nextFlick = 0;
    this.ny = 0; this.np = 0; this.settle = 0; this.shake = 0;
  }
  // Neues Ziel im Visier
  fresh() { this.settle = 0; this.nextFlick = 0; }
  hurt(k) { this.shake = Math.min(1.5, this.shake + k * this.K.flinch); }

  // goal: { yaw, pitch, ry, rp (Winkeltempo), width (Zielbreite in rad) } -> schreibt out.yaw, out.pitch
  update(dt, time, yaw, pitch, goal, out, own = 0) {
    const K = this.K, rng = this.rng;
    this.settle = Math.min(1, this.settle + dt * 1.6);
    this.shake = Math.max(0, this.shake - dt * 2.4);
    const rate = hyp2(goal.ry, goal.rp);

    // Wandernder Zielfehler (Ornstein-Uhlenbeck)
    const sd = (K.wander * (1.7 - 0.7 * this.settle) + K.blur * rate) * (1 + own * 0.018 + this.shake * 1.3);
    const keep = Math.exp(-dt / K.wanderTau), add = Math.sqrt(1 - keep * keep);
    this.ny = this.ny * keep + rng.gauss() * add;
    this.np = this.np * keep + rng.gauss() * add;
    const gy = goal.yaw + this.ny * sd, gp = goal.pitch + this.np * sd * 0.6;

    let ey = wrap(gy - yaw), ep = gp - pitch;
    const miss = hyp2(ey, ep), width = Math.max(goal.width, 0.02);
    if (!this.flick && miss > Math.max(0.09, width * 1.6) && time >= this.nextFlick) {
      const T = K.flickA + K.flickB * Math.log2(miss / width + 1);
      this.flick = { t: 0, T: T * rng.range(0.9, 1.15), y: yaw, p: pitch, k: 1 + rng.gauss(K.flickBias, K.flickErr), side: rng.gauss(0, K.flickErr * 0.35) };
    }
    if (this.flick) {
      const F = this.flick;
      F.t += dt;
      const s = jerk(Math.min(1, F.t / F.T)) * F.k, dy = wrap(gy - F.y), dp = gp - F.p;
      const y = F.y + dy * s - dp * s * F.side, p = F.p + dp * s + dy * s * F.side;
      const my = K.maxTurn * 1.5 * dt;
      out.yaw = yaw + clamp(wrap(y - yaw), -my, my);
      out.pitch = clamp(pitch + clamp(p - pitch, -my, my), -1.5, 1.5);
      if (F.t >= F.T) { this.flick = null; this.nextFlick = time + rng.range(0.07, 0.16); this.vy = goal.ry * K.ff; this.vp = goal.rp * K.ff; }
      return;
    }
    const w = K.freq, z = 1.7 * w;
    this.vy = clamp(this.vy + (w * w * ey + z * (goal.ry * K.ff - this.vy)) * dt, -K.maxTurn, K.maxTurn);
    this.vp = clamp(this.vp + (w * w * ep + z * (goal.rp * K.ff - this.vp)) * dt, -K.maxTurn, K.maxTurn);
    out.yaw = yaw + this.vy * dt;
    out.pitch = clamp(pitch + this.vp * dt, -1.5, 1.5);
  }

  // Ohne Gegner: ruhig dorthin schauen
  look(dt, yaw, pitch, ty, tp, out, speed = 7) {
    const z = 1.9 * speed;
    this.vy = clamp(this.vy + (speed * speed * wrap(ty - yaw) - z * this.vy) * dt, -9, 9);
    this.vp = clamp(this.vp + (speed * speed * (tp - pitch) - z * this.vp) * dt, -6, 6);
    out.yaw = yaw + this.vy * dt;
    out.pitch = clamp(pitch + this.vp * dt, -1.5, 1.5);
    this.flick = null;
  }
}
