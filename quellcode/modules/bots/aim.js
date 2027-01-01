// Mausbewegung. Zwei Anteile überlagern sich, wie bei einer echten Hand:
//  1. Folgen: Die Hand läuft mit dem geschätzten Tempo des Ziels mit, etwas träge und nie ganz richtig.
//  2. Rucke: Ist der gesehene Abstand zu groß, gleicht ihn eine kurze Bewegung aus, erst schnell, dann langsam (Glockenkurve).
//     Der erste große Ruck ist der Flick, danach kommen kleine Korrekturen mit Pausen dazwischen.
// Überschwinger, Hinterherziehen und Danebenliegen entstehen daraus von selbst, und zwar umso mehr,
// je schneller das Ziel quer durchs Bild zieht und je überraschender es die Richtung wechselt.
import { DEG, clamp, hyp2, wrap } from './core.js';

// Weg-Anteil nach dem Zeit-Anteil u. Die Spitze liegt etwas vor der Mitte, das Abbremsen dauert länger als das Anreißen.
const bell = (u) => { u *= 1.2 - 0.2 * u; return u * u * u * (10 + u * (-15 + 6 * u)); };
const PEAK = 2.05; // höchstes Tempo eines Rucks, geteilt durch Weg / Dauer

export class Aim {
  constructor(skill, rng) { this.K = skill.aim; this.rng = rng; this.reset(); }
  reset() {
    const r = this.rng;
    this.vy = 0; this.vp = 0;                                   // Folgetempo
    // Laufende Rucke. Zwei dürfen sich überlagern: Schlägt das Ziel einen Haken, beginnt der nächste, bevor der alte fertig ist.
    this.jerks ??= [0, 1].map(() => ({ on: false, t: 0, T: 1, s: 0, y: 0, p: 0 }));
    for (const j of this.jerks) j.on = false;
    this.next = 0; this.soon = 0;                               // frühester nächster Ruck: in Ruhe, und wenn es eilig ist
    this.ny = r.gauss();                                        // wie falsch das Tempo gerade eingeschätzt wird, benutzt hands.js
    this.nx = r.gauss(); this.np = r.gauss();                   // Drift der Hand
    this.cy = 0; this.cp = 0; this.sy = 0; this.sp = 0;         // Rückstoß: ausgeglichener und gesehener Anteil
    this.my = 0; this.mp = 0;                                   // und geglättet: Die Hand zieht gleichmäßig dagegen, nicht bei jedem Schuss
    this.shake = 0; this.panic = 0; this.ph = r.range(0, 6); this.jy = 0; this.jp = 0;
  }
  // Neues Ziel. panic 0..1: So überraschend kam es
  fresh(panic = 0) { this.next = this.soon = 0; this.panic = panic; }
  hurt(k) { this.shake = Math.min(1.2, this.shake + k * this.K.flinch); const d = k * this.K.flinch * 1.1 * DEG / this.K.lag; this.vy += this.rng.gauss(0, d); this.vp += this.rng.gauss(0, d * 0.6); }
  get busy() { return this.jerks[0].on || this.jerks[1].on; }

  // Rückstoß ausgleichen: Ein geübter Teil geht fast von allein, den Rest sieht der Bot erst mit Verzögerung.
  recoil(dt, ky, kp, out) {
    const K = this.K, q = 1 - Math.exp(-dt / K.recoilLag), l = 1 - Math.exp(-dt / K.latency), m = 1 - Math.exp(-dt / 0.05);
    this.my += (ky * K.recoil - this.my) * m; this.mp += (kp * K.recoil - this.mp) * m;
    const dy = (this.my - this.cy) * q, dp = (this.mp - this.cp) * q;
    this.cy += dy; this.cp += dp; out.yaw -= dy; out.pitch -= dp;
    this.sy += (ky - this.sy) * l; this.sp += (kp - this.sp) * l;
  }

  // g: { yaw, pitch, ry, rp (Winkeltempo), rate (Tempo, das man falsch einschätzen kann), width (Zielbreite), fine (Zoom macht ruhiger) }
  track(dt, time, yaw, pitch, g, out) {
    const K = this.K, r = this.rng;
    this.shake = Math.max(0, this.shake - dt * 2.2); this.panic = Math.max(0, this.panic - dt * 1.7);
    const loose = 1 + this.shake * 0.7 + this.panic * 0.7;
    const slow = Math.exp(-dt / K.blurTau), quick = Math.exp(-dt / 0.25), add = Math.sqrt(1 - quick * quick);
    this.ny = this.ny * slow + r.gauss() * Math.sqrt(1 - slow * slow); this.nx = this.nx * quick + r.gauss() * add; this.np = this.np * quick + r.gauss() * add;
    const x = g.rate / K.rateMax, gain = K.follow / (1 + x * x), noise = K.drift * g.fine * loose;
    this.follow(dt, g.ry * gain + this.nx * noise, g.rp * gain + this.np * noise * 0.7, K.lag, out);
    if (time >= this.soon) {
      // Was fehlt noch, wenn die laufenden Rucke fertig sind?
      // Gedreht wird auf dem kurzen Weg. Nur wer schon in vollem Schwung ist, dreht zu einem Ziel fast genau hinter ihm in derselben Richtung weiter.
      const left = this.left('y'); let n = wrap(g.yaw - yaw - this.sy);
      if (n * left < 0 && Math.abs(left) > 0.3 && Math.abs(n) > 2.8) n += left > 0 ? 2 * Math.PI : -2 * Math.PI;
      const ey = n - left, np = g.pitch - pitch - this.sp, ep = np - this.left('p'), e = hyp2(ey * Math.cos(pitch), ep), w = Math.max(g.width, 0.012);
      if (e > (time >= this.next && !this.busy ? Math.max(K.dead * w * 0.5, 0.0015) : w * 1.2 + 0.01)) {
        // Kleine Korrekturen macht man in Ruhe, nur große Fehler hektisch
        const T = Math.max((K.flickA + K.flickB * Math.log2(e / w + 1)) * r.range(0.88, 1.16), e < w * 1.5 ? 0.095 : 0.05), lag = K.lag * (1 - Math.exp(-T / K.lag)) * K.predict, k = Math.min(1, hyp2(n, np) / e);
        this.jerk(time, ey + (g.ry - this.vy) * lag, ep + (g.rp - this.vp) * lag, T, K.gap, K.flickErr * loose * k, K.base * g.fine * loose, K.flickBias * k);
      }
    }
    this.run(dt, out);
    // Leichtes Zittern, rund 9 Hz
    this.ph += dt * (52 + 14 * this.nx);
    const a = K.tremor * g.fine * loose, jy = Math.sin(this.ph) * a, jp = Math.sin(this.ph * 1.31 + 1) * a * 0.7;
    out.yaw += jy - this.jy; out.pitch += jp - this.jp; this.jy = jy; this.jp = jp;
    this.end(yaw, pitch, out, dt);
  }

  // Umschauen ohne Gegner im Visier: gleiche Hand, nur ruhiger und ungenauer
  look(dt, time, yaw, pitch, g, out, hurry = 0) {
    const K = this.K, r = this.rng;
    this.shake = Math.max(0, this.shake - dt * 2.2); this.panic = Math.max(0, this.panic - dt * 1.7);
    this.follow(dt, g.ry * 0.9, g.rp * 0.9, 0.09, out);
    if (time >= this.next && !this.busy) {
      const ey = wrap(g.yaw - yaw), ep = g.pitch - pitch, e = hyp2(ey, ep);
      if (e > g.width) {
        const T = (K.flickA * 1.4 + 0.05 + (K.flickB * 0.7 + 0.035) * Math.log2(e / 0.09 + 1)) * (1.25 - 0.4 * hurry) * r.range(0.9, 1.2);
        this.jerk(time, ey, ep, T, 0.16, 0.1, 0.012, -0.04);
      }
    }
    this.run(dt, out);
    this.end(yaw, pitch, out, dt);
  }

  // Niemand steuert: die Hand kommt zur Ruhe
  coast(dt, time, yaw, pitch, out) { this.follow(dt, 0, 0, 0.07, out); this.run(dt, out); this.end(yaw, pitch, out, dt); }
  // Die Bewegung hat den Blick gerade selbst gedreht: mit diesem Schwung geht es weiter, wenn die Hände übernehmen
  rest() { this.vy = this.vp = 0; this.jy = this.jp = 0; for (const j of this.jerks) j.on = false; }
  handover(vy, vp) { this.vy = clamp(vy, -9, 9); this.vp = clamp(vp, -5, 5); for (const j of this.jerks) j.on = false; this.jy = this.jp = 0; }

  follow(dt, ty, tp, lag, out) {
    const q = 1 - Math.exp(-dt / lag);
    this.vy += (ty - this.vy) * q; this.vp += (tp - this.vp) * q;
    out.yaw += this.vy * dt; out.pitch += this.vp * dt;
  }
  left(k) { const [a, b] = this.jerks; return (a.on ? a[k] * (1 - a.s) : 0) + (b.on ? b[k] * (1 - b.s) : 0); }
  jerk(time, ay, ap, T, gap, rel, base, bias) {
    const r = this.rng, j = this.jerks[0].on ? this.jerks[1] : this.jerks[0];
    if (j.on) return;
    const a = hyp2(ay, ap) || 1e-6, err = hyp2(rel * a, base), k = (bias * a + r.gauss() * err) / a, q = r.gauss() * err * 0.5 / a;
    j.y = ay + ay * k - ap * q; j.p = ap + ap * k + ay * q;
    j.T = Math.max(T, PEAK * a / this.K.maxTurn, 0.05); j.t = 0; j.s = 0; j.on = true;
    const f = r.range(0.7, 1.4);
    this.soon = time + gap * f; this.next = time + j.T + gap * f;
  }
  run(dt, out) {
    for (const j of this.jerks) {
      if (!j.on) continue;
      j.t += dt;
      const s = bell(Math.min(1, j.t / j.T));
      out.yaw += j.y * (s - j.s); out.pitch += j.p * (s - j.s); j.s = s;
      if (j.t >= j.T) j.on = false;
    }
  }
  // Mehr als ein kräftiger Schwung geht nicht, auch wenn sich zwei Rucke überlagern. Was fehlt, holt der nächste nach.
  end(yaw, pitch, out, dt) {
    const m = this.K.maxTurn * 1.3 * dt, d = wrap(out.yaw - yaw);
    if (d > m || d < -m) out.yaw = yaw + clamp(d, -m, m);
    out.pitch = clamp(clamp(out.pitch, pitch - m * 0.7, pitch + m * 0.7), -1.5, 1.5);
  }
}
