// Verlauf eines Kämpfers in Matchzeit. Client: glattes Bild zwischen zwei Proben. Match: Ziel dorthin zurückspulen, wo der Schütze es gesehen hat.
// Eine Probe ist ein Kämpfer im Bild aus proto.js: { t, life, x,y,z, vx,vy,vz, yaw, pitch, flags, slot, ads, hx,hy,hz, hp? }
import { FLAG, LOW, HIGH } from './proto.js';
import { M } from '../../../js/move.js';

const KEEP = 72;             // gut eine Sekunde bei 60 Proben pro Sekunde
const FALL = M.gravity, R = M.r, STEP = M.step;
export const AHEAD = 150;    // so viele Millisekunden Weg wird höchstens weitergerechnet
const SOFT = 50;             // ms: ab AHEAD - SOFT wird er dabei langsamer und steht nach AHEAD + SOFT
const HOLD = 0.05;           // s: so lange gilt die letzte Beschleunigung weiter
const SPIN = 0.03;           // s: und so lange die letzte Drehung
const OFF = 0.002;           // m: so viel Abstand hält er beim Raten von Flächen
const TAU = Math.PI * 2;
const wrap = (a) => a - TAU * Math.round(a / TAU);
const mix = (a, b, u) => a + (b - a) * u;
const CUT = 0, SMOOTH = 1, KINK = 2, LINE = 3;
const KIND = FLAG.ground | FLAG.slide | FLAG.low | FLAG.run | FLAG.hook | FLAG.surf | FLAG.mantle;

const copy = (p, o) => {
  o.t = p.t; o.life = p.life; o.x = p.x; o.y = p.y; o.z = p.z; o.vx = p.vx; o.vy = p.vy; o.vz = p.vz; o.yaw = p.yaw; o.pitch = p.pitch;
  o.flags = p.flags; o.slot = p.slot; o.ads = p.ads; o.hx = p.hx; o.hy = p.hy; o.hz = p.hz; o.nx = p.nx; o.ny = p.ny; o.nz = p.nz; o.hp = p.hp;
  return o;
};
// Eigene Kopien mit dem, was join() herausfindet: Art der Verbindung zur Probe davor, Zeit und halbe Lücke des Knicks, Beschleunigung und Drehung am Ende
const blank = () => ({ mode: CUT, k: 0, mx: 0, my: 0, mz: 0, ax: 0, ay: 0, az: 0, wy: 0, wp: 0 });
// So stark zieht es ihn gerade nach unten
const fall = (f, pull) => (f & (FLAG.ground | FLAG.run | FLAG.surf) ? 0 : f & FLAG.hook ? FALL * 0.45 : FALL) * pull;

export class Track {
  constructor(world = null) { this.list = []; this.world = world; } // world nur für die Schwerkraft, das Admin-Panel kann sie verstellen
  get pull() { return this.world?.pull ?? 1; }
  clear() { this.list.length = 0; }
  get last() { return this.list.length ? this.list[this.list.length - 1] : null; }
  // Wann der Knick war (Absprung, Landung, Stoß), den die neueste Probe verrät, sonst null
  get kink() { const L = this.list, b = L[L.length - 1]; return b?.mode === KINK ? L[L.length - 2].t + b.k * 1000 : null; }

  // true, wenn die Probe neu ist. Dieselbe Probe kommt oft zweimal, weil der Spieler langsamer sendet als das Match.
  push(p) {
    const L = this.list, z = this.last;
    if (z && p.t < z.t + 0.5) { if (p.t > z.t - 0.5) { z.hp = p.hp; z.flags = p.flags; } return false; }
    const o = copy(p, L.length < KEEP ? blank() : L.shift());
    L.push(o);
    if (z) join(z, o, this.pull); else { o.mode = CUT; o.ax = o.ay = o.az = o.wy = o.wp = 0; }
    return true;
  }

  // Zustand zur Zeit t in out, oder null ohne Proben. out.ahead = wie weit (ms) geraten ist. Mit world rutscht Geratenes an Wänden entlang.
  at(t, out = {}, world = null) {
    const L = this.list, n = L.length;
    if (!n) return null;
    let i = n - 1;
    while (i > 0 && L[i].t > t) i--;
    const a = L[i];
    copy(a, out);
    out.ahead = 0;
    if (t <= a.t) return out;
    if (i === n - 1) return ahead(a, t, out, world, this.pull);

    const b = L[i + 1], h = (b.t - a.t) / 1000, s = (t - a.t) / 1000, u = s / h;
    if (b.mode === CUT) return out;
    let late = u >= 0.5;
    if (b.mode === KINK) {
      late = s >= b.k;
      const p = late ? b : a, d = late ? s - h : s, g = fall(p.flags, this.pull), w = late ? (h - s) / (h - b.k) : s / b.k, q = late ? -w * w : w * w;
      out.x = p.x + p.vx * d + b.mx * q; out.y = p.y + p.vy * d - g * d * d / 2 + b.my * q; out.z = p.z + p.vz * d + b.mz * q;
      out.vx = p.vx; out.vy = p.vy - g * d; out.vz = p.vz;
    } else {
      if (b.mode === SMOOTH) {
        // Hermite: Ort und Tempo stimmen an beiden Enden, die Kurve ist die echte Flugbahn
        const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = (u3 - 2 * u2 + u) * h, h01 = 3 * u2 - 2 * u3, h11 = (u3 - u2) * h;
        out.x = h00 * a.x + h10 * a.vx + h01 * b.x + h11 * b.vx;
        out.y = h00 * a.y + h10 * a.vy + h01 * b.y + h11 * b.vy;
        out.z = h00 * a.z + h10 * a.vz + h01 * b.z + h11 * b.vz;
      } else { out.x = mix(a.x, b.x, u); out.y = mix(a.y, b.y, u); out.z = mix(a.z, b.z, u); }
      out.vx = mix(a.vx, b.vx, u); out.vy = mix(a.vy, b.vy, u); out.vz = mix(a.vz, b.vz, u);
    }
    out.yaw = wrap(a.yaw + wrap(b.yaw - a.yaw) * u); out.pitch = mix(a.pitch, b.pitch, u); out.ads = mix(a.ads, b.ads, u);
    if (late) { out.flags = b.flags; out.slot = b.slot; out.hx = b.hx; out.hy = b.hy; out.hz = b.hz; out.nx = b.nx; out.ny = b.ny; out.nz = b.nz; }
    out.t = t;
    return out;
  }

  // Nur die Blickrichtung zur Zeit t, in out
  look(t, out) {
    const L = this.list, n = L.length;
    let i = n - 1;
    if (i < 0) return out;
    while (i > 0 && L[i].t > t) i--;
    const a = L[i], b = L[i + 1], s = (t - a.t) / 1000;
    if (s <= 0 || (b && b.mode === CUT)) { out.yaw = a.yaw; out.pitch = a.pitch; return out; }
    if (b) { const u = s * 1000 / (b.t - a.t); out.yaw = wrap(a.yaw + wrap(b.yaw - a.yaw) * u); out.pitch = mix(a.pitch, b.pitch, u); return out; }
    const h = Math.min(s, SPIN);
    out.yaw = wrap(a.yaw + a.wy * h); out.pitch = Math.max(-1.57, Math.min(1.57, a.pitch + a.wp * h));
    return out;
  }
}

// Wie geht es von a nach b? Meist glatt. Absprung, Landung, Walljump und Stöße sind Knicke: Von beiden Enden aus läuft die Flugbahn weiter,
// der Knick liegt da, wo sich die zwei Bahnen am nächsten kommen. mx,my,mz ist die halbe Lücke, die dort bleibt.
function join(a, b, pull) {
  const h = (b.t - a.t) / 1000, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  b.ax = b.ay = b.az = b.wy = b.wp = 0;
  if (b.life !== a.life || Math.hypot(dx, dy, dz) > 60 * h + 3) { b.mode = CUT; return; } // neues Leben oder versetzt: nicht quer durch die Karte ziehen
  if (h < 0.08) { b.wy = wrap(b.yaw - a.yaw) / h; b.wp = (b.pitch - a.pitch) / h; }
  const ga = fall(a.flags, pull), gb = fall(b.flags, pull), wx = a.vx - b.vx, wz = a.vz - b.vz, both = a.flags & b.flags & FLAG.ground;
  let k = h / 2, ex = 0, ey = 0, ez = 0, q = 0;
  for (let i = 0; i < 4; i++) {
    const r = h - k, wy = a.vy - ga * k - b.vy - gb * r;
    ex = a.vx * k + b.vx * r - dx; ez = a.vz * k + b.vz * r - dz; ey = a.vy * k - ga * k * k / 2 + b.vy * r + gb * r * r / 2 - dy;
    q = wx * wx + wy * wy + wz * wz;
    if (i === 3 || q < 1) break;
    k = Math.min(h, Math.max(0, k - (ex * wx + ey * wy + ez * wz) / q));
  }
  const jump = Math.sqrt(q), turn = Math.hypot(wx, wz), lift = Math.sqrt(Math.max(0, q - turn * turn));
  // Mehr Tempowechsel, als Laufen und Lenken hergeben (180 m/s², senkrecht in der Luft kaum etwas), und beide Bahnen treffen sich: Knick
  if ((turn > 2.5 + 180 * h || lift > 2.5 + (both ? 180 : 60) * h) && Math.hypot(ex, ey, ez) < 0.04 + jump * h * 0.12) {
    b.mode = KINK; b.k = Math.min(h - 1e-6, Math.max(1e-6, k)); b.mx = -ex / 2; b.my = -ey / 2; b.mz = -ez / 2;
    return;
  }
  const miss = Math.hypot(dx - (a.vx + b.vx) / 2 * h, dy - (a.vy + b.vy) / 2 * h, dz - (a.vz + b.vz) / 2 * h);
  b.mode = miss < 0.05 + 3 * h && h < 0.26 ? SMOOTH : LINE;
  if (b.mode === SMOOTH && h < 0.08 && !((a.flags ^ b.flags) & KIND)) { b.ax = -wx / h; b.az = -wz / h; b.ay = both ? 0 : gb - (a.vy - b.vy) / h; }
}

// Kein Nachschub: Flugbahn weiterrechnen, Kurven noch kurz mitnehmen, dann weich stehen bleiben
function ahead(a, t, o, world, pull) {
  const late = t - a.t, x = late - AHEAD + SOFT, slow = x <= 0 ? 1 : Math.max(0, 1 - x / (2 * SOFT)), h = (x <= 0 ? late : AHEAD - slow * slow * SOFT) / 1000;
  const c = Math.min(h, HOLD), k = c * (h - c / 2), g = fall(a.flags, pull), ground = a.flags & FLAG.ground;
  let dx = a.vx * h + a.ax * k, dy = a.vy * h - g * h * h / 2 + a.ay * k, dz = a.vz * h + a.az * k;
  o.t = t; o.ahead = late;
  o.x = a.x; o.y = a.y; o.z = a.z;
  o.vx = (a.vx + a.ax * c) * slow; o.vy = (a.vy - g * h + a.ay * c) * slow; o.vz = (a.vz + a.az * c) * slow;
  o.yaw = wrap(a.yaw + a.wy * Math.min(h, SPIN)); o.pitch = Math.max(-1.57, Math.min(1.57, a.pitch + a.wp * Math.min(h, SPIN)));
  if (!world) { o.x += dx; o.y += dy; o.z += dz; return o; }
  const up = ground ? STEP : 0, tall = (a.flags & FLAG.low ? LOW : HIGH) - up; // am Boden steigt er über Stufen, wie groundMove() in move.js
  for (let i = 0; i < 3 && dx * dx + dy * dy + dz * dz > 1e-8; i++) {
    const H = world.box(o.x, o.y + up, o.z, dx, dy, dz, R, tall), f = H.t, nx = H.nx, ny = H.ny, nz = H.nz;
    o.x += dx * f; o.y += dy * f; o.z += dz * f;
    if (f >= 1) break;
    o.x += nx * OFF; o.y += ny * OFF; o.z += nz * OFF; // sonst bleibt er an einer Schräge kleben, an der er genau entlanggleitet
    dx *= 1 - f; dy *= 1 - f; dz *= 1 - f;
    const d = Math.min(0, dx * nx + dy * ny + dz * nz), v = Math.min(0, o.vx * nx + o.vy * ny + o.vz * nz);
    dx -= nx * d; dy -= ny * d; dz -= nz * d;
    o.vx -= nx * v; o.vy -= ny * v; o.vz -= nz * v;
  }
  if (ground) {
    const H = world.box(o.x, o.y + up, o.z, 0, -2 * STEP, 0, R, tall);
    if (H.t < 1 && H.ny >= M.walk) o.y += up - 2 * STEP * H.t;
  }
  return o;
}
