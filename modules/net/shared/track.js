// Verlauf eines Kämpfers in Matchzeit. Client: glattes Bild zwischen zwei Proben. Match: Ziel dorthin zurückspulen, wo der Schütze es gesehen hat.
// Eine Probe ist ein Kämpfer im Bild aus proto.js: { t, life, x,y,z, vx,vy,vz, yaw, pitch, flags, slot, ads, hx,hy,hz, hp? }
import { FLAG, LOW, HIGH } from './proto.js';

const KEEP = 72;             // gut eine Sekunde bei 60 Proben pro Sekunde
const FALL = 25, R = 0.4;    // M.gravity und M.r
export const AHEAD = 150;    // so viele Millisekunden wird höchstens weitergerechnet
const TAU = Math.PI * 2;
const wrap = (a) => a - TAU * Math.round(a / TAU);
const mix = (a, b, u) => a + (b - a) * u;

const copy = (p, o) => {
  o.t = p.t; o.life = p.life; o.x = p.x; o.y = p.y; o.z = p.z; o.vx = p.vx; o.vy = p.vy; o.vz = p.vz; o.yaw = p.yaw; o.pitch = p.pitch;
  o.flags = p.flags; o.slot = p.slot; o.ads = p.ads; o.hx = p.hx; o.hy = p.hy; o.hz = p.hz; o.hp = p.hp;
  return o;
};

export class Track {
  constructor() { this.list = []; }
  clear() { this.list.length = 0; }
  get last() { return this.list.length ? this.list[this.list.length - 1] : null; }

  // true, wenn die Probe neu ist. Dieselbe Probe kommt oft zweimal, wenn der Spieler langsamer sendet als das Match.
  push(p) {
    const L = this.list, z = this.last;
    if (z && p.t < z.t + 0.5) { if (p.t > z.t - 0.5) z.hp = p.hp; return false; }
    L.push(p);
    if (L.length > KEEP) L.shift();
    return true;
  }

  // Zustand zur Zeit t in out, oder null ohne Proben. out.ahead = wie weit (ms) geraten ist. Mit world bleibt Geratenes vor Wänden stehen.
  at(t, out = {}, world = null) {
    const L = this.list, n = L.length;
    if (!n) return null;
    let i = n - 1;
    while (i > 0 && L[i].t > t) i--;
    const a = L[i];
    copy(a, out);
    out.ahead = 0;
    if (t <= a.t) return out;
    if (i === n - 1) return ahead(a, t, out, world);

    const b = L[i + 1], ms = b.t - a.t, h = ms / 1000, u = (t - a.t) / ms;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    // Neues Leben oder versetzt: nicht quer durch die Karte ziehen
    if (b.life !== a.life || Math.hypot(dx, dy, dz) > 60 * h + 3) return out;
    const ex = dx - (a.vx + b.vx) / 2 * h, ey = dy - (a.vy + b.vy) / 2 * h, ez = dz - (a.vz + b.vz) / 2 * h;
    if (Math.hypot(ex, ey, ez) < 0.05 + 3 * h && ms < 260) {
      // Hermite: Ort und Tempo stimmen an beiden Enden, die Kurve ist die echte Flugbahn
      const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = (u3 - 2 * u2 + u) * h, h01 = 3 * u2 - 2 * u3, h11 = (u3 - u2) * h;
      out.x = h00 * a.x + h10 * a.vx + h01 * b.x + h11 * b.vx;
      out.y = h00 * a.y + h10 * a.vy + h01 * b.y + h11 * b.vy;
      out.z = h00 * a.z + h10 * a.vz + h01 * b.z + h11 * b.vz;
    } else { out.x = a.x + dx * u; out.y = a.y + dy * u; out.z = a.z + dz * u; }
    out.vx = mix(a.vx, b.vx, u); out.vy = mix(a.vy, b.vy, u); out.vz = mix(a.vz, b.vz, u);
    out.yaw = wrap(a.yaw + wrap(b.yaw - a.yaw) * u); out.pitch = mix(a.pitch, b.pitch, u); out.ads = mix(a.ads, b.ads, u);
    if (u >= 0.5) { out.flags = b.flags; out.slot = b.slot; out.hx = b.hx; out.hy = b.hy; out.hz = b.hz; }
    out.t = t;
    return out;
  }
}

// Kein Nachschub: Flugbahn weiterrechnen, nach AHEAD stehen bleiben
function ahead(a, t, o, world) {
  const late = t - a.t, h = Math.min(late, AHEAD) / 1000;
  const air = !(a.flags & (FLAG.ground | FLAG.run | FLAG.hook | FLAG.mantle));
  let dx = a.vx * h, dy = a.vy * h - (air ? FALL * h * h / 2 : 0), dz = a.vz * h;
  o.t = t; o.ahead = late;
  if (world && dx * dx + dy * dy + dz * dz > 1e-6) {
    const tall = a.flags & FLAG.low ? LOW : HIGH;
    if (air) {
      const H = world.box(a.x, a.y, a.z, dx, dy, dz, R, tall), k = H.t;
      if (k < 1) { if (H.ny > 0.7) dy *= k; else { dx *= k; dy *= k; dz *= k; } }
    } else {
      const k = world.box(a.x, a.y + 0.3, a.z, dx, Math.max(0, dy), dz, R, tall - 0.3).t; // 0,3 höher, damit kein Bordstein stört
      dx *= k; dy *= k; dz *= k;
    }
  }
  o.x = a.x + dx; o.y = a.y + dy; o.z = a.z + dz;
  if (air) o.vy = a.vy - FALL * h;
  if (late > AHEAD) o.vx = o.vy = o.vz = 0;
  return o;
}
