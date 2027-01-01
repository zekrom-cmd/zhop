// Rundenende: Niemand kämpft mehr. Wer vorne liegt, feiert, wer hinten liegt, schmollt. Alle im selben Takt, wie Spieler, die auf die nächste Runde warten.
import { M } from '../../js/move.js';
import { clamp, hyp2, wrap } from './core.js';

const BEAT = 60 / 124;                      // ein Schlag in Sekunden
// Jede Nummer bekommt den Schlag n, die Stelle im Schlag k (0..1) und schreibt Tasten und Wunschblick.
const MOVES = {
  // Hüpfen auf jeden Schlag, dabei im Kreis drehen
  huepfen(o, n, k, P) { P.hop = k < 0.2; P.spin = 5.2 * P.side; P.pitch = 0.1; },
  // Ducken im Takt, der Klassiker
  ducken(o, n, k, P) { o.slide = k < 0.5; P.spin = 0; P.pitch = -0.25; },
  // Schnelle Drehung, alle vier Schläge die andere Richtung, am Ende ein Sprung
  kreisel(o, n, k, P) { P.spin = (n & 4 ? -1 : 1) * 9 * P.side; P.hop = (n & 3) === 3 && k < 0.2; P.pitch = 0; },
  // Kopfnicken, jeden zweiten Schlag links und rechts
  nicken(o, n, k, P) { P.spin = 0; P.pitch = Math.sin(k * Math.PI * 2) * 0.35; P.look = (n & 2 ? 0.5 : -0.5); },
  // Schmollen: Blick auf den Boden, langsames Kopfschütteln, ab und zu ein trauriger Hüpfer
  schmollen(o, n, k, P) { P.spin = 0; P.pitch = -1.1; P.look = Math.sin((n + k) * Math.PI / 2) * 0.35; P.hop = (n % 16) === P.off && k < 0.15; },
  // Trotzig in die Hocke und wegdrehen
  hocken(o, n, k, P) { o.slide = (n % 12) > 2; P.spin = (n % 12) < 2 ? 2.5 * P.side : 0; P.pitch = -0.7; },
};
const GOOD = ['huepfen', 'ducken', 'kreisel', 'huepfen', 'nicken'], BAD = ['schmollen', 'hocken', 'schmollen', 'nicken'];

export class Party {
  constructor(rng) { this.rng = rng; this.t0 = null; this.move = null; }
  start(time) { this.t0 = time; this.move = null; }
  stop() { this.t0 = null; }

  // rank: 0 = Erster .. 1 = Letzter. Gibt false zurück, solange der Bot noch in der Luft hängt und erst sicher landen muss.
  run(s, out, yaw, pitch, time, dt, rank) {
    if (!s.ground && !this.move) return false;
    const r = this.rng;
    if (!this.move) { // erst mal verschnaufen, dann geht es auf den nächsten Schlag los
      this.move = 'warten'; this.from = time + r.range(0.3, 1.1); this.side = r.sign(); this.off = r.int(0, 15); this.look = 0; this.home = yaw; this.next = 0;
    }
    const b = (time - this.t0) / BEAT, n = Math.floor(b), k = b - n;
    if (time >= this.from && n >= this.next) { // alle acht Schläge etwas Neues
      this.move = r.pick(r.chance(rank < 0.34 ? 0.95 : rank < 0.67 ? 0.5 : 0.08) ? GOOD : BAD); this.next = (n & ~7) + 8; this.home = yaw; this.look = 0;
    }
    this.hop = false; this.spin = 0; this.pitch = -0.1;
    out.f = out.r = 0; out.slide = false;
    MOVES[this.move]?.(out, n, k, this);
    out.yaw = this.spin ? yaw + this.spin * dt : yaw + clamp(wrap(this.home + this.look - yaw), -4 * dt, 4 * dt);
    if (this.spin) this.home = out.yaw;
    out.pitch = pitch + (this.pitch - pitch) * Math.min(1, dt * 9);
    // Erst ausrollen, sonst rutscht einer feiernd ins Wasser
    const v = hyp2(s.vx, s.vz);
    if (s.ground && v > 1.5) { const sy = Math.sin(out.yaw), cy = Math.cos(out.yaw), f = (-sy * -s.vx - cy * -s.vz) / v, q = (cy * -s.vx - sy * -s.vz) / v; out.f = f > 0.383 ? 1 : f < -0.383 ? -1 : 0; out.r = q > 0.383 ? 1 : q < -0.383 ? -1 : 0; out.slide = false; }
    else if (this.hop && s.ground && s.time - s.landT > 0.12 && s.h >= M.tall) out.jump = out.jumpTap = true;
    return true;
  }
}
