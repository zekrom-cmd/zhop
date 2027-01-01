// Trefferzonen: Kopf = Kugel, Körper = stehender Zylinder, im Slide dazu die Beine = Kapsel. Ohne DOM und three.
// Die Figuren (modules/characters) stehen nach denselben Werten da. Deshalb trifft man, was man sieht.
import { M } from './move.js';

export const HIT = { headR: 0.24, bodyR: 0.37, headY: 1.62, headLow: 0.84, bodyH: 1.44, bodyLow: 0.72, legR: 0.19, legY: 0.21, legs: 0.83 };

const { abs, min, max, sqrt, hypot } = Math;
const soft = (t) => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
const go = (v, to, d) => (v < to ? min(to, v + d) : max(to, v - d));

// Weiche Werte im Zustand eines Kämpfers, läuft in jedem Tick (js/game.js):
// duck = geduckt, slip = Slide (beide 0 bis 1, dauern 0,1 s), sag = so viel tiefer steht der Körper als die Kollisionsbox.
// Auf Schrägen liegt von ihr nur eine Kante auf, unter der Mitte ist Luft. Die Neigung steht in gx, gy, gz. Mitspieler aus
// dem Netz und Wiederholungen bringen sie nicht mit: Mit look wird sie an der Karte nachgesehen.
export function settle(s, dt, world = null, look = false) {
  const low = s.h < M.tall, slide = s.sliding ? 1 : 0;
  if (s.duck === undefined) { s.duck = low ? 1 : 0; s.slip = slide; s.sag = 0; }
  if (look && world && s.ground) {
    const H = world.box(s.x, s.y + 0.04, s.z, 0, -0.12, 0, M.r, s.h), on = H.t < 1 && H.ny >= M.walk;
    s.gx = on ? H.nx : 0; s.gy = on ? H.ny : 1; s.gz = on ? H.nz : 0;
  }
  if (low) s.slip = s.duck > 0 ? go(s.slip, slide, dt * 10) : slide; // aus dem Stand direkt in den Slide, beim Aufstehen bleibt die Haltung
  s.duck = go(s.duck, low ? 1 : 0, dt * 10);
  s.sag = go(s.sag, s.ground && s.gy > 0 ? gap(s, world) : 0, dt * 4);
}

// Luft unter der Mitte der Box. Am Fuß einer Rampe und hinter ihrer Kuppe ist es weniger als mitten darauf.
// Über Stufen und Kanten zählt sie nicht, da steht er weiter oben.
const under = (x, y, z) => min((abs(x) + abs(z)) * M.r / y, 0.45);
function gap(s, world) {
  const here = under(s.gx, s.gy, s.gz);
  if (!world) return here;
  const H = world.ray(s.x, s.y + 0.05, s.z, 0, -1, 0, 0.55), d = max(0, H.t - 0.05);
  return d < max(here, H.ny >= M.walk ? under(H.nx, H.ny, H.nz) : 0) + 0.03 ? d : here;
}

const duckOf = (s) => (s.duck === undefined ? (s.h < M.tall ? 1 : 0) : soft(s.duck));

// Sonderschicht (js/sonder.js): f.twist macht den ganzen Kerl kleiner (size) oder den Kopf größer (head). Ein großer Kopf wächst vom Hals nach oben.
// Dieselbe Rechnung steht in modules/characters/rig.js (resize). Ohne twist ist beides 1.
const sizeOf = (f) => f.twist?.size ?? 1, skullOf = (f) => f.twist?.head ?? 1;

// Kopfmitte eines Kämpfers (für Bots zum Zielen) und ihr Radius
export function headOf(f) {
  const s = f.s, m = sizeOf(f), n = skullOf(f);
  return { x: s.x, y: s.y - (s.sag ?? 0) + (mix(HIT.headY, HIT.headLow, duckOf(s)) + HIT.headR * (n - 1)) * m, z: s.z, r: HIT.headR * n * m };
}

// Richtung der Füße im Slide: dahin, wo er hinrutscht. Rutscht er rückwärts, zeigen sie nach vorn zum Blick.
const L = { x: 0, z: 0 };
function feet(f) {
  const s = f.s, v = hypot(s.vx ?? 0, s.vz ?? 0), yaw = f.yaw ?? 0, lx = -Math.sin(yaw), lz = -Math.cos(yaw);
  if (v < 0.3) { L.x = lx; L.z = lz; return L; }
  const k = (s.vx * lx + s.vz * lz) / v < -0.2 ? -1 / v : 1 / v;
  L.x = s.vx * k; L.z = s.vz * k;
  return L;
}

// Strahl gegen Kapsel a-b, o = Start relativ zu a. Liefert die Entfernung oder Infinity.
function capsule(ox, oy, oz, dx, dy, dz, bx, by, bz, r) {
  const bb = bx * bx + by * by + bz * bz, bd = bx * dx + by * dy + bz * dz, bo = bx * ox + by * oy + bz * oz, dO = dx * ox + dy * oy + dz * oz, oo = ox * ox + oy * oy + oz * oz;
  const near = max(0, min(1, bo / bb)); // Start schon in der Kapsel?
  if (oo - 2 * near * bo + near * near * bb < r * r) return 0;
  const a = bb - bd * bd, b = bb * dO - bo * bd, c = bb * oo - bo * bo - r * r * bb;
  if (a > 1e-9) {
    const h = b * b - a * c;
    if (h < 0) return Infinity;
    const t = (-b - sqrt(h)) / a, y = bo + t * bd;
    if (y > 0 && y < bb) return t >= 0 ? t : Infinity;
  }
  let best = Infinity;
  for (let i = 0; i < 2; i++) { // die runden Enden
    const x = ox - bx * i, y = oy - by * i, z = oz - bz * i, q = x * dx + y * dy + z * dz, h = q * q - (x * x + y * y + z * z - r * r);
    if (h >= 0) { const t = -q - sqrt(h); if (t >= 0 && t < best) best = t; }
  }
  return best;
}

// Strahl gegen einen Kämpfer. d ist normiert, grow macht die Zonen etwas großzügiger (Meter).
export function hitFighter(f, ox, oy, oz, dx, dy, dz, most, grow = 0) {
  const m = sizeOf(f), n = skullOf(f), s = f.s, k = duckOf(s), x = (ox - s.x) / m, y = (oy - s.y + (s.sag ?? 0)) / m, z = (oz - s.z) / m; // gerechnet wird in seiner Größe
  most /= m; grow /= m;

  // Kopf. Beginnt der Schuss schon darin, zählt er sofort.
  let head = Infinity;
  {
    const cy = y - mix(HIT.headY, HIT.headLow, k) - HIT.headR * (n - 1), r = HIT.headR * n + grow, b = x * dx + cy * dy + z * dz, c = x * x + cy * cy + z * z - r * r, q = b * b - c;
    if (c < 0) head = 0; else if (q >= 0 && b < 0) head = -b - sqrt(q);
  }

  // Körper: runder Pfosten, aus jeder Richtung gleich breit
  let body = Infinity;
  {
    const r = HIT.bodyR + grow, h = mix(HIT.bodyH, HIT.bodyLow, k), a = dx * dx + dz * dz, b = x * dx + z * dz, c = x * x + z * z - r * r;
    let lo = 0, hi = Infinity;
    if (a > 1e-9) { const q = b * b - a * c; if (q >= 0) { const w = sqrt(q); lo = max(lo, (-b - w) / a); hi = (-b + w) / a; } else hi = -1; } else if (c > 0) hi = -1;
    if (abs(dy) > 1e-9) { const t0 = -y / dy, t1 = (h - y) / dy; lo = max(lo, min(t0, t1)); hi = min(hi, max(t0, t1)); } else if (y < 0 || y > h) hi = -1;
    if (lo <= hi) body = lo;
  }

  // Beine im Slide, auf Schrägen folgen sie dem Boden
  const slip = s.slip === undefined ? (s.sliding ? 1 : 0) : soft(s.slip) * k;
  if (slip > 0.05) {
    const l = feet(f), u = s.ground && s.gy > 0 ? -(s.gx * l.x + s.gz * l.z) / s.gy : 0, a = 0.2, b = (HIT.legs - a) * slip;
    body = min(body, capsule(x - l.x * a, y - HIT.legY - u * a, z - l.z * a, dx, dy, dz, l.x * b, u * b, l.z * b, HIT.legR + grow));
  }

  // Von unten kommt der Schuss erst durch die Brust und dann ins Gesicht: Dann zählt der Kopf
  const ok = head < body + 0.5, t = ok ? min(head, body) : body;
  return t < most ? { t: t * m, head: ok } : null;
}

// Erster Treffer eines Schusses: Welt oder Kämpfer. Wer tot ist oder Spawnschutz hat, zählt nicht.
export function trace(world, fighters, shooterId, ox, oy, oz, dx, dy, dz, max = 300, grow = 0) {
  const H = world.ray(ox, oy, oz, dx, dy, dz, max);
  const out = { t: Math.min(H.t, max), fighter: null, head: false, brush: H.brush, nx: H.nx, ny: H.ny, nz: H.nz, foot: H.brush?.foot ?? null };
  for (const f of fighters) {
    if (!f.alive || f.id === shooterId) continue;
    const r = hitFighter(f, ox, oy, oz, dx, dy, dz, out.t, grow);
    if (r) { out.t = r.t; out.fighter = f; out.head = r.head; out.brush = null; out.foot = 'body'; out.nx = -dx; out.ny = -dy; out.nz = -dz; }
  }
  out.x = ox + dx * out.t; out.y = oy + dy * out.t; out.z = oz + dz * out.t;
  return out;
}
