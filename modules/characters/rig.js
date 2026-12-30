// Skelett der Spielzeugfigur. Reine Zahlen, ohne three und ohne DOM.
//
// Jedes Teil ist starr und gehört zu genau einem Knochen. Der Ursprung eines Knochens ist sein Gelenk.
// Grundstellung: Figur steht, Arme hängen gerade nach unten, Blick nach -z, rechts ist +x, y ist oben.
// Alle Knochen sind in der Grundstellung ungedreht, Knochen-Koordinaten sind also nur verschoben.

export const BONES = [
  'hips', 'chest', 'head', 'hat',
  'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
  'back', 'weapon',
  'dyn0', 'dyn1', 'dyn2', 'dyn3', 'dyn4', 'dyn5',
];
export const NB = BONES.length;
export const BONE = Object.fromEntries(BONES.map((n, i) => [n, i]));

// Maße in Metern (Figur ist mit Helm 1,86 m hoch, die Kopfmitte liegt auf 1,62 m wie die Trefferkugel)
export const DIM = {
  hipY: 0.77,        // Hüftgelenk über dem Boden
  hipX: 0.115,       // Hüftgelenk seitlich
  pelvis: 0.80,      // Ursprung Becken
  waist: 0.90,       // Ursprung Brustkorb
  neck: 1.38,        // Ursprung Kopf
  head: 0.24,        // Kopfmitte über dem Kopf-Ursprung
  shoulderY: 1.275, shoulderX: 0.275,
  arm: 0.235, fore: 0.205, hand: 0.055, // hand = Mitte der Faust unter dem Handgelenk
  thigh: 0.355, shin: 0.315,            // Hüfte -> Knie -> Knöchel
  ankle: 0.10,
};
const D = DIM;

// Gelenke in der Grundstellung
export const BIND = {
  hips: [0, D.pelvis, 0], chest: [0, D.waist, 0], head: [0, D.neck, 0], hat: [0, D.neck, 0],
  armL: [-D.shoulderX, D.shoulderY, 0], foreL: [-D.shoulderX, D.shoulderY - D.arm, 0], handL: [-D.shoulderX, D.shoulderY - D.arm - D.fore, 0],
  armR: [D.shoulderX, D.shoulderY, 0], foreR: [D.shoulderX, D.shoulderY - D.arm, 0], handR: [D.shoulderX, D.shoulderY - D.arm - D.fore, 0],
  thighL: [-D.hipX, D.hipY, 0], shinL: [-D.hipX, D.hipY - D.thigh, 0], footL: [-D.hipX, D.ankle, 0],
  thighR: [D.hipX, D.hipY, 0], shinR: [D.hipX, D.hipY - D.thigh, 0], footR: [D.hipX, D.ankle, 0],
  back: [0, D.waist, 0], weapon: [0.12, 1.1, -0.3],
  dyn0: [0, 1, 0], dyn1: [0, 1, 0], dyn2: [0, 1, 0], dyn3: [0, 1, 0], dyn4: [0, 1, 0], dyn5: [0, 1, 0],
};

/* ------------------------------------------------------------ Rechnen mit Quaternionen in flachen Feldern */

export function qMul(o, i, ax, ay, az, aw, bx, by, bz, bw) {
  o[i] = aw * bx + ax * bw + ay * bz - az * by;
  o[i + 1] = aw * by - ax * bz + ay * bw + az * bx;
  o[i + 2] = aw * bz + ax * by - ay * bx + az * bw;
  o[i + 3] = aw * bw - ax * bx - ay * by - az * bz;
}

// Reihenfolge wie bei einer Kamera: erst rollen (z), dann nicken (x), dann drehen (y)
export function qEuler(o, i, pitch, yaw, roll) {
  const a = Math.sin(pitch / 2), b = Math.cos(pitch / 2), c = Math.sin(yaw / 2), d = Math.cos(yaw / 2), e = Math.sin(roll / 2), f = Math.cos(roll / 2);
  o[i] = d * a * f + c * b * e;
  o[i + 1] = c * b * f - d * a * e;
  o[i + 2] = d * b * e - c * a * f;
  o[i + 3] = d * b * f + c * a * e;
}

// Drehung, bei der -y des Knochens nach d zeigt und seine Rückseite (+z) möglichst nach b
export function qLimb(o, i, dx, dy, dz, bx, by, bz) {
  const yx = -dx, yy = -dy, yz = -dz;
  let k = bx * yx + by * yy + bz * yz;
  let zx = bx - yx * k, zy = by - yy * k, zz = bz - yz * k;
  let l = Math.hypot(zx, zy, zz);
  if (l < 1e-5) { // Rückseite liegt genau auf der Achse: irgendeine Richtung nehmen
    zx = Math.abs(yx) < 0.9 ? 1 : 0; zy = 0; zz = Math.abs(yx) < 0.9 ? 0 : 1;
    k = zx * yx + zz * yz; zx -= yx * k; zy -= yy * k; zz -= yz * k;
    l = Math.hypot(zx, zy, zz);
  }
  zx /= l; zy /= l; zz /= l;
  const xx = yy * zz - yz * zy, xy = yz * zx - yx * zz, xz = yx * zy - yy * zx;
  qBasis(o, i, xx, xy, xz, yx, yy, yz, zx, zy, zz);
}

// Quaternion aus drei Achsen (Spalten einer Drehmatrix)
export function qBasis(o, i, xx, xy, xz, yx, yy, yz, zx, zy, zz) {
  const t = xx + yy + zz;
  let s;
  if (t > 0) {
    s = 0.5 / Math.sqrt(t + 1);
    o[i + 3] = 0.25 / s; o[i] = (yz - zy) * s; o[i + 1] = (zx - xz) * s; o[i + 2] = (xy - yx) * s;
  } else if (xx > yy && xx > zz) {
    s = 2 * Math.sqrt(1 + xx - yy - zz);
    o[i + 3] = (yz - zy) / s; o[i] = 0.25 * s; o[i + 1] = (yx + xy) / s; o[i + 2] = (zx + xz) / s;
  } else if (yy > zz) {
    s = 2 * Math.sqrt(1 + yy - xx - zz);
    o[i + 3] = (zx - xz) / s; o[i] = (yx + xy) / s; o[i + 1] = 0.25 * s; o[i + 2] = (zy + yz) / s;
  } else {
    s = 2 * Math.sqrt(1 + zz - xx - yy);
    o[i + 3] = (xy - yx) / s; o[i] = (zx + xz) / s; o[i + 1] = (zy + yz) / s; o[i + 2] = 0.25 * s;
  }
}

export function qSlerp(o, i, ax, ay, az, aw, bx, by, bz, bw, t) { // kurze Wege: normiertes Mischen reicht
  const s = ax * bx + ay * by + az * bz + aw * bw < 0 ? -1 : 1, u = 1 - t, v = t * s;
  const x = ax * u + bx * v, y = ay * u + by * v, z = az * u + bz * v, w = aw * u + bw * v, l = 1 / Math.hypot(x, y, z, w);
  o[i] = x * l; o[i + 1] = y * l; o[i + 2] = z * l; o[i + 3] = w * l;
}

const T = new Float64Array(3);
// Vektor drehen, Ergebnis steht im gemeinsamen Feld T (sofort auslesen)
export function rot(Q, q, x, y, z) {
  const a = Q[q], b = Q[q + 1], c = Q[q + 2], w = Q[q + 3];
  const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  T[0] = x + w * tx + b * tz - c * ty;
  T[1] = y + w * ty + c * tx - a * tz;
  T[2] = z + w * tz + a * ty - b * tx;
  return T;
}

/* ------------------------------------------------------------ Gelenkpunkte */

export class Rig {
  constructor() {
    this.P = new Float64Array(NB * 3); // Gelenk
    this.Q = new Float64Array(NB * 4); // Drehung
    this.K = new Float64Array(NB * 3); // letzte Knickrichtung von Knie und Ellbogen
    this.turn = 9;                     // so weit darf sie sich in diesem Bild drehen (Radiant)
    for (let b = 0; b < NB; b++) { this.Q[b * 4 + 3] = 1; this.P.set(BIND[BONES[b]], b * 3); }
  }

  // Zwei-Knochen-IK: Wurzel a, Ziel t, Längen l1 und l2, Knick in Richtung pole, near = so nah darf das Ende höchstens kommen.
  // Schreibt beide Knochen und gibt das erreichte Ende in this.end zurück.
  limb(b1, b2, ax, ay, az, tx, ty, tz, l1, l2, px, py, pz, flip, near = Math.abs(l1 - l2) + 0.02) {
    const P = this.P;
    let dx = tx - ax, dy = ty - ay, dz = tz - az, d = Math.hypot(dx, dy, dz) || 1e-6;
    const max = (l1 + l2) * 0.999, e = d > max ? max : d < near ? near : d;
    dx /= d; dy /= d; dz /= d; d = e;
    // Knickrichtung senkrecht zur Verbindung
    let k = px * dx + py * dy + pz * dz;
    let ex = px - dx * k, ey = py - dy * k, ez = pz - dz * k, l = Math.hypot(ex, ey, ez);
    if (l < 1e-5) { ex = 0; ey = 0; ez = 1; k = dz; ex -= dx * k; ey -= dy * k; ez -= dz * k; l = Math.hypot(ex, ey, ez) || 1; }
    ex /= l; ey /= l; ez /= l;
    // Gelenke klappen nie in einem Bild auf die andere Seite, sie schwenken herum
    const K = this.K, o = b1 * 3; let ux = K[o], uy = K[o + 1], uz = K[o + 2];
    k = ux * dx + uy * dy + uz * dz; ux -= dx * k; uy -= dy * k; uz -= dz * k; l = Math.hypot(ux, uy, uz);
    if (l > 0.05) {
      ux /= l; uy /= l; uz /= l;
      const co = ux * ex + uy * ey + uz * ez, wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux, si = wx * ex + wy * ey + wz * ez;
      const w = Math.atan2(si, co);
      if (Math.abs(w) > this.turn) { const q = Math.sign(w) * this.turn, cq = Math.cos(q), sq = Math.sin(q); ex = ux * cq + wx * sq; ey = uy * cq + wy * sq; ez = uz * cq + wz * sq; }
    }
    K[o] = ex; K[o + 1] = ey; K[o + 2] = ez;
    const c = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), s = Math.sqrt(Math.max(0, 1 - c * c));
    const mx = ax + (dx * c + ex * s) * l1, my = ay + (dy * c + ey * s) * l1, mz = az + (dz * c + ez * s) * l1;
    const fx = ax + dx * d, fy = ay + dy * d, fz = az + dz * d;
    P[b1 * 3] = ax; P[b1 * 3 + 1] = ay; P[b1 * 3 + 2] = az;
    P[b2 * 3] = mx; P[b2 * 3 + 1] = my; P[b2 * 3 + 2] = mz;
    // flip -1: Knick zeigt nach vorn (Knie), +1: nach hinten (Ellbogen)
    qLimb(this.Q, b1 * 4, (mx - ax) / l1, (my - ay) / l1, (mz - az) / l1, ex * flip, ey * flip, ez * flip);
    qLimb(this.Q, b2 * 4, (fx - mx) / l2, (fy - my) / l2, (fz - mz) / l2, ex * flip, ey * flip, ez * flip);
    this.ex = fx; this.ey = fy; this.ez = fz;
  }

  set(b, x, y, z) { const P = this.P; P[b * 3] = x; P[b * 3 + 1] = y; P[b * 3 + 2] = z; }

  copy(b, from) {
    const P = this.P, Q = this.Q;
    for (let k = 0; k < 3; k++) P[b * 3 + k] = P[from * 3 + k];
    for (let k = 0; k < 4; k++) Q[b * 4 + k] = Q[from * 4 + k];
  }
}

// Alle Knochen als 3x4-Matrizen (Zeilen) in der Welt: gedreht um yaw, verschoben nach (x,y,z)
export function writeMatrices(rig, out, o, x, y, z, yaw) {
  const { P, Q } = rig, sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2), s = Math.sin(yaw), c = Math.cos(yaw);
  for (let b = 0; b < NB; b++) {
    const q = b * 4, p = b * 3, m = o + b * 12;
    // yaw * Q
    const ax = Q[q], ay = Q[q + 1], az = Q[q + 2], aw = Q[q + 3];
    const qx = cy * ax + sy * az, qy = cy * ay + sy * aw, qz = cy * az - sy * ax, qw = cy * aw - sy * ay;
    const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
    const xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2, wx = qw * x2, wy = qw * y2, wz = qw * z2;
    out[m] = 1 - yy - zz; out[m + 1] = xy - wz; out[m + 2] = xz + wy; out[m + 3] = x + c * P[p] + s * P[p + 2];
    out[m + 4] = xy + wz; out[m + 5] = 1 - xx - zz; out[m + 6] = yz - wx; out[m + 7] = y + P[p + 1];
    out[m + 8] = xz - wy; out[m + 9] = yz + wx; out[m + 10] = 1 - xx - yy; out[m + 11] = z - s * P[p] + c * P[p + 2];
  }
}
