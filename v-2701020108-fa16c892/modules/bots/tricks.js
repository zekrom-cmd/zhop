// Tricks: Walljump, Wallrun, Haken und Raketensprung entlang von TRICK-Kanten im Wegenetz.
// Die Kanten entstehen in tools/bake.mjs durch tausende Simulationen mit der echten Physik und genau dem Runner, der sie hier abläuft.
//
// Für die anderen Dateien zählt:
//   busy          Ein Trick läuft und muss zu Ende gebracht werden (motor.travel weiter aufrufen, auch im Kampf und mit neuem Ziel).
//   eyes          Der Trick braucht gerade die Maus (Haken zielen, höchstens ein paar Zehntel). out.yaw und out.pitch sind dann schon fertig.
//   extra(e, g)   Aufschlag für die Wegsuche in Sekunden, Infinity = gerade nicht möglich.
//   start(s, e, free)  true = läuft. false = geht gerade nicht (Haken lädt), andere Route nehmen. null = noch nicht, normal weiterlaufen
//                 oder weiterfliegen und im nächsten Tick wieder fragen (nur, wenn motor.waits gesetzt ist, sonst auch false).
//   run(...)      true, solange alles klappt. Ist der Trick fertig, ruft er motor.endLink(s) selbst auf. false = daneben gegangen.
//   save(...)     Rettung beim Sturz Richtung Wasser. true = Beine und Blick gehören in diesem Tick der Rettung.
import { M, newState, push, step } from '../../js/move.js';
import { DEG, clamp, hyp2, hyp3, lerp, wrap, yawTo } from './core.js';

// Bausteine eines Tricks (e.acts), dazwischen wird geflogen, am Ende auf e.to gelandet
export const WALL = 0, RUN = 1, HOOK = 2, ROCKET = 3, SKIP = 4, RAMP = 5;
export const SLAM = 8; // m/s in einem Tick verloren: Er ist mit vollem Schwung an eine Wand geklatscht. Sieht dumm aus und kostet das ganze Tempo, solche Tricks lässt er sein.
// Art eines Tricks (e.style), für Vorlieben und Statistik
export const SLIDE = 0, BOUNCE = 1, SURF = 2, SWING = 3, BLAST = 4, RIDE = 5; // SURF heißt hier der Wallrun, RIDE das Surfen auf einer Schräge
export const STYLE = ['Slidesprung', 'Walljump', 'Wallrun', 'Haken', 'Raketensprung', 'Surfen'];
const G = M.gravity;

// Kopie eines Zustands zum Vorausrechnen. step() ändert run und hook an Ort und Stelle, die brauchen also eigene Kopien.
export function copyState(s, to = newState()) {
  Object.assign(to, s);
  if (s.run) to.run = { ...s.run };
  if (s.hook) to.hook = { ...s.hook };
  return to;
}

/* ------------------------------------------------- Trick-Kanten in der Datei */
// Punkte auf 1/8 m, Wandrichtungen in 256 Schritten. Die Suche rundet vor dem Prüfen, geladen wird also genau das, was geprüft wurde.
const Q = 8, TURN = Math.PI / 128;
// e.near: So viele Meter vor dem Absprungpunkt darf der Trick schon beginnen (aus dem Lauf oder Flug, wenn die Vorschau es hergibt), je Art
const NEAR = [6, 8, 8, 12, 14, 9];
const dirOf = (a) => Math.round(Math.atan2(a.nz, a.nx) / TURN) & 255;
export function roundTrick(e) {
  for (const a of e.acts) {
    a.x = Math.round(a.x * Q) / Q; a.y = Math.round(a.y * Q) / Q; a.z = Math.round(a.z * Q) / Q;
    if (a.kind === HOOK) { a.rd = Math.round(a.rd * 4) / 4; continue; }
    const k = dirOf(a);
    a.nx = Math.cos(k * TURN); a.nz = Math.sin(k * TURN);
    if (a.kind === RUN || a.kind === RAMP) a.len = Math.round(a.len * Q) / Q;
    if (a.kind === RAMP) { a.out = Math.round(a.out * Q) / Q; a.ny = Math.round(a.ny * 200) / 200; }
  }
  return e;
}
export const styleOf = (acts) => (acts.some((a) => a.kind === RAMP) ? RIDE : acts.some((a) => a.kind === ROCKET) ? BLAST : acts.some((a) => a.kind === HOOK) ? SWING : acts.some((a) => a.kind === RUN) ? SURF : acts.length ? BOUNCE : SLIDE);
// Werte des Raketenwerfers für den Raketensprung, null ohne echte Waffen
export const gunOf = (weapons) => { const W = weapons?.find((w) => w.rocket?.push); return W ? { slot: W.slot, self: W.self ?? 0, ...W.rocket } : null; };

export function writeTrick(w, nav, e) {
  w.byte((e.v > 10 ? 1 : 0) | (e.run < 1.9 ? 2 : 0) | e.acts.length << 2);
  w.byte(Math.round(e.odds * 100)); w.s(e.at - e.from);
  let x = Math.round(e.x * Q), y = Math.round(nav.y[e.at] * Q), z = Math.round(e.z * Q);
  for (const a of e.acts) {
    const px = Math.round(a.x * Q), py = Math.round(a.y * Q), pz = Math.round(a.z * Q);
    w.byte((a.kind === RAMP ? 16 : a.kind) | (a.side > 0 ? 4 : 0) | (a.jo ? 8 : 0));
    w.s(px - x); w.s(py - y); w.s(pz - z);
    x = px; y = py; z = pz;
    if (a.kind === HOOK) w.u(Math.round(a.rd * 4)); else w.byte(dirOf(a));
    if (a.kind === RUN || a.kind === RAMP) w.u(Math.round(a.len * Q));
    if (a.kind === RAMP) { w.s(Math.round(a.out * Q)); w.byte(Math.round(a.ny * 200)); }
  }
}
export function readTrick(r, nav, e, turn) {
  const h = r.byte(), odds = r.byte() / 100, at = e.from + r.s(), acts = [];
  let x = Math.round(nav.X(at) * Q), y = Math.round(nav.y[at] * Q), z = Math.round(nav.Z(at) * Q);
  for (let i = h >> 2; i > 0; i--) {
    const k = r.byte(), kind = k & 16 ? RAMP : k & 3;
    x += r.s(); y += r.s(); z += r.s();
    const a = { kind, x: x / Q, y: y / Q, z: z / Q, nx: 0, nz: 0, side: 0, len: 0, rd: 0, jo: 0 };
    if (kind === HOOK) { a.rd = r.u() / 4; a.jo = k >> 3; } else { const q = r.byte(); a.nx = Math.cos(q * TURN); a.nz = Math.sin(q * TURN); }
    if (kind === RUN || kind === RAMP) { a.side = k & 4 ? 1 : -1; a.len = r.u() / Q; }
    if (kind === RAMP) { a.jo = k >> 3 & 1; a.out = r.s() / Q; a.ny = r.byte() / 200; }
    acts.push(a);
  }
  const style = styleOf(acts);
  return { ...e, style, near: NEAR[style], odds, hook: style === SWING, lift: liftOf(nav, e.from), at, turn, x: nav.X(at), z: nav.Z(at), dx: Math.cos(turn * Math.PI / 8), dz: Math.sin(turn * Math.PI / 8), v: h & 1 ? 13.2 : 9.6, run: h & 2 ? 1.25 : 2, acts };
}

// Beginnt der Trick auf einer Sprungplatte (Zelle c)? Dann wirft sie ihn hoch, statt dass er selbst abspringt.
export const liftOf = (nav, c) => (nav.pad[c] >= 0 ? nav.map.pads[nav.pad[c]] : null);
// Nur beim Vorausrechnen, nach jedem step(): der Wurf der Platte, wie triggers() in js/game.js
export function toss(s, p) {
  if (Math.abs(s.x - p.x) > p.r + 0.2 || Math.abs(s.z - p.z) > p.r + 0.2 || s.y < p.y - 0.2 || s.y > p.y + 0.35 || s.vy > 3) return;
  if (p.t) { s.vx = p.vx + (p.x - s.x) / p.t; s.vz = p.vz + (p.z - s.z) / p.t; }
  else if (p.vx || p.vz) { s.vx = p.vx; s.vz = p.vz; }
  else if (p.max) { const k = Math.min(1, p.max / (hyp2(s.vx, s.vz) || 1)); s.vx *= k; s.vz *= k; }
  s.vy = p.vy; s.ground = false; s.hopped = true; s.sliding = false; s.leftT = s.time; s.noStick = s.time + 0.1; s.hook = s.run = s.mantle = null; s.padFree = -9;
}

/* ------------------------------------------------------------------ Ablauf */
const KEYF = [1, 1, 0, -1, -1, -1, 0, 1], KEYR = [0, 1, 1, 1, 0, -1, -1, -1]; // die acht Richtungen, reihum ab geradeaus im Uhrzeigersinn
const DOWN = -1.5, DIP = -1.3; // Raketensprung: Blick nach unten, und ab wann es steil genug ist
// Stoß auf den eigenen Körper, bei hohem Tempo immer weniger (selfPush in modules/weapons/logic.js)
function kick(s, x, y, z) {
  const v = hyp2(s.vx, s.vz), n = hyp2(s.vx + x, s.vz + z);
  if (n > v && n > 22) { const k = clamp(1 - (n - 22) / 15, 0, 1); x *= k; z *= k; }
  push(s, x, y, z);
}
// Läuft einen Trick ab: ein Tick Tasten und Blick nach dem anderen, immer mit Blick auf den echten Zustand.
// Ohne Zugriff auf den Bot, damit Spiel, Vorausrechnen und Vorberechnen denselben Code benutzen.
//   e: { x, z, dx, dz, v, run, acts, to }  Absprungpunkt, Richtung, Tempo beim Absprung, Anlauflänge, Bausteine, Zielzelle
//   K: { turn, flick, acc, err, lag, hold } Drehtempo, Tempo beim Haken-Zielen, Beschleunigung der Hand (rad/s²), Zielfehler in rad, Verzögerung beim Drücken, kürzester Tastendruck in s
export class Runner {
  // air(s, out, vx, vz): sucht die Tasten für eine Wunschgeschwindigkeit, wenn der Blick woanders ist (motor.airKeys)
  // fits(zelle, kante): Ist diese Landestelle auch recht? Beim Vorberechnen zählt nur das Gebiet des Ziels.
  constructor(nav, world, air = null, fits = null) { this.nav = nav; this.world = world; this.air = air; this.fits = fits; this.e = null; this.gun = null; this.hot = 0; this.ball = null; }

  // w: So schnell dreht sich der Blick gerade, damit er ohne Ruck übernommen wird
  begin(e, s, K, rng = null, w = 0) {
    this.e = e; this.K = K; this.rng = rng; this.hf = this.hr = 0; this.htf = this.htr = -9;
    this.i = -1; this.gas = 1; this.t0 = this.pt = s.time; this.back = this.leap = false; this.eyes = false;
    this.wy = w; this.wp = 0; this.due = this.oct = -1; this.ran = this.shot = this.flew = false; this.oy = this.op = 0; this.ball = null;
    if (e.any) { const a = e.acts[0]; this.tx = a.x; this.ty = a.y; this.tz = a.z; } else this.goal(e.to);
  }
  goal(c) { this.tx = this.nav.X(c); this.ty = this.nav.y[c]; this.tz = this.nav.Z(c); }
  next(s) { this.i++; this.pt = s.time; this.gas = 1; this.due = this.oct = -1; this.ran = this.shot = this.flew = this.eyes = false; this.arc = 0; this.fixT = -1; }
  // Punkt, zu dem es nach Baustein i weitergeht
  after(i) { const a = this.e.acts[i + 1]; return a ?? { x: this.tx, y: this.ty, z: this.tz }; }

  // Tasten für eine Wunschrichtung in der Welt, passend zum Blick. Es gibt nur acht Richtungen. calm: bei der gedrückten bleiben,
  // bis eine andere klar besser passt, sonst zappeln die Finger genau zwischen zweien hin und her.
  keys(out, wx, wz, calm = false) {
    if (hyp2(wx, wz) < 1e-4) return;
    const a = (out.yaw - yawTo(wx, wz)) * 4 / Math.PI;
    if (!calm || this.oct < 0 || Math.abs(wrap((a - this.oct) * Math.PI / 4)) > 0.6) this.oct = Math.round(a) & 7;
    out.f = KEYF[this.oct]; out.r = KEYR[this.oct];
  }
  // Drehtempo nachführen. Eine Hand kann nur begrenzt beschleunigen, zu schnelle Drehungen von vorher laufen aus, statt abzureißen.
  spin(w, acc, max, dt) {
    const d = this.K.acc * dt, top = Math.max(max, Math.abs(w) - d);
    return clamp(w + clamp(acc * dt, -d, d), -top, top);
  }
  // Blick weich in eine Richtung drehen
  turnTo(out, yaw, dt) {
    const w = 16;
    this.wy = this.spin(this.wy, w * w * wrap(yaw - out.yaw) - 2 * w * this.wy, this.K.turn, dt);
    out.yaw = wrap(out.yaw + this.wy * dt);
  }
  // Maus schnell auf einen Punkt ziehen und mitführen, während der Bot daran vorbeifliegt. Gibt den Restfehler zurück.
  aim(s, out, x, y, z, dt) {
    const dx = x - s.x, dz = z - s.z, dy = y - s.y - (s.h < M.tall ? M.eyeLow : M.eye), l = hyp2(dx, dz) || 1e-3, w = this.K.flick, max = 22;
    const yaw = yawTo(dx, dz) + this.oy, pitch = Math.atan2(dy, l) + this.op;
    const wy = (dx * s.vz - dz * s.vx) / (l * l), wp = (dy * (dx * s.vx + dz * s.vz) / l - s.vy * l) / (l * l + dy * dy); // so schnell wandert der Punkt
    this.wy = this.spin(this.wy, w * w * wrap(yaw - out.yaw) + 2 * w * (wy - this.wy), max, dt);
    this.wp = this.spin(this.wp, w * w * (pitch - out.pitch) + 2 * w * (wp - this.wp), max, dt);
    out.yaw = wrap(out.yaw + this.wy * dt); out.pitch = clamp(out.pitch + this.wp * dt, -1.5, 1.5);
    return hyp2(wrap(yaw - out.yaw) * Math.cos(pitch), pitch - out.pitch);
  }
  tilt(out, pitch, dt, k = 0.7) {
    const w = this.K.flick * k;
    this.wp = this.spin(this.wp, w * w * (pitch - out.pitch) - 2 * w * this.wp, 14, dt);
    out.pitch = clamp(out.pitch + this.wp * dt, -1.5, 1.5);
  }
  // Taste mit menschlicher Verzögerung: true in dem Tick, in dem gedrückt wird
  press(s) {
    if (this.due < 0) this.due = s.time + (this.rng ? Math.abs(this.rng.gauss(0, this.K.lag)) : 0);
    return s.time >= this.due;
  }

  // Ein Tick. 1 = geschafft, 0 = läuft noch, -1 = daneben. free: Der Blick gehört der Bewegung.
  tick(s, out, dt, free = true) {
    const r = this.act(s, out, dt, free), T = this.K.hold;
    if (r) return r;
    // Finger sind träge: Eine Taste bleibt mindestens so lange, wie sie ist. Nur beim Absprung zählt die Richtung sofort.
    if (out.f !== this.hf) { if (!out.jumpTap && s.time - this.htf < T) out.f = this.hf; else { this.hf = out.f; this.htf = s.time; } }
    if (out.r !== this.hr) { if (!out.jumpTap && s.time - this.htr < T) out.r = this.hr; else { this.hr = out.r; this.htr = s.time; } }
    return 0;
  }
  act(s, out, dt, free) {
    const e = this.e, acts = e.acts, age = s.time - this.pt;
    if (s.time - this.t0 > e.own * 1.5 + 2) return -1;
    if (this.i < 0) return this.runup(s, out, dt, free);
    if (s.ground && age > 0.06) return this.i === acts.length || this.flew || e.any ? this.landed(s) : -1;
    const a = acts[this.i];
    if (age > (a?.kind === RAMP ? 7 : 3)) return -1;
    if (!a) { this.fly(s, out, dt, free, this.tx, this.ty, this.tz, true); return 0; }
    return a.kind === RAMP ? this.ride(s, out, dt, free, a) : a.kind === WALL ? this.wall(s, out, dt, free, a) : a.kind === RUN ? this.along(s, out, dt, free, a) : a.kind === HOOK ? this.hook(s, out, dt, free, a) : a.kind === ROCKET ? this.blast(s, out, dt, free) : this.skip(s, out, dt, free, a);
  }
  landed(s) {
    const nav = this.nav, c = nav.cellAt(s.x, s.y, s.z);
    if (this.e.any) return c >= 0 ? 1 : -1;
    if (c >= 0 && this.fits?.(c, this.e)) return 1;
    return (c >= 0 && nav.own[c] === nav.own[this.e.to]) || (hyp2(s.x - this.tx, s.z - this.tz) < 1.8 && Math.abs(s.y - this.ty) < 0.8) ? 1 : -1;
  }

  // Ohne Anlauf: aus dem Lauf oder der Landung heraus sofort abspringen, im Flug gleich mit dem ersten Baustein weiter.
  // Ein Raketensprung braucht den Boden, da schaut er im Flug schon nach unten und springt bei der Landung.
  go(s) { if (s.ground || this.e.acts[0]?.kind === ROCKET) this.leap = true; else this.next(s); }

  // So viel Anlauf braucht es mindestens, um auf Tempo und auf die Linie zu kommen
  need(off, vd) { return Math.max(0, 8 - vd) * 0.08 + (off > 0.2 ? off * 1.2 : 0); }
  short(s, e) {
    const px = e.x - s.x, pz = e.z - s.z, along = px * e.dx + pz * e.dz, off = Math.abs(px * -e.dz + pz * e.dx), vd = s.vx * e.dx + s.vz * e.dz;
    return (along < this.need(off, vd) - 0.1 && (vd < 7 || off > 0.5)) || along < -0.3;
  }

  // Anlauf: auf die Linie durch den Absprungpunkt einschwenken und dort springen
  runup(s, out, dt, free) {
    const e = this.e, a = e.acts[0], boom = a?.kind === ROCKET;
    if (e.lift) return this.board(s, out, dt, free, e.lift);
    if (this.leap) {
      if (boom) { this.eyes = true; this.tilt(out, DOWN, dt, 1); if (free) this.turnTo(out, yawTo(this.tx - s.x, this.tz - s.z), dt); }
      if (!s.ground || (boom && (out.pitch > DIP || s.time < this.hot))) { this.keys(out, s.vx, s.vz); return s.time - this.t0 > 0.9 ? -1 : 0; }
      out.jumpTap = true;
      out.slide = e.v > 10 && hyp2(s.vx, s.vz) < 11.5 && s.time - s.slideT > M.slideCd;
      this.keys(out, s.vx, s.vz);
      this.next(s);
      return 0;
    }
    const px = e.x - s.x, pz = e.z - s.z, along = px * e.dx + pz * e.dz, lat = px * -e.dz + pz * e.dx, off = Math.abs(lat), vd = s.vx * e.dx + s.vz * e.dz;
    if (this.back) { if (along > Math.min(e.run - 0.15, this.need(off, vd) + 0.5)) this.back = false; }
    else if (s.ground && this.short(s, e)) { if (this.fits && !e.up) return -1; this.back = true; } // rückwärts Anlauf nehmen nur, wenn es keinen anderen Weg gibt
    if (this.back && s.time - this.t0 > 1.6) return -1;
    if (s.ground && !this.back && along <= Math.max(0.02, vd * dt) && vd > Math.min(e.v, M.run) * 0.8) {
      if (off > 0.65 || (boom && (out.pitch > DIP || s.time < this.hot))) return -1;
      out.jumpTap = true;
      out.slide = e.v > vd + 1.5 && s.time - s.slideT > M.slideCd;
      this.keys(out, e.dx, e.dz);
      this.next(s);
      return 0;
    }
    const q = this.back ? e.run : Math.max(0, along - 1.7), wx = px - e.dx * q, wz = pz - e.dz * q;
    if (free) this.turnTo(out, this.back ? yawTo(wx, wz) : yawTo(wx * 0.5 + e.dx, wz * 0.5 + e.dz), dt);
    // Kommt gleich der Haken, geht der Blick schon beim Anlaufen nach oben
    if (boom && !this.back) { this.eyes = true; this.tilt(out, DOWN, dt, 1); }
    if (free && a?.kind === HOOK && !this.back) { this.eyes = true; this.tilt(out, Math.atan2(a.y - s.y - M.eye, hyp2(a.x - s.x, a.z - s.z)), dt); }
    this.keys(out, wx + (along < 0.4 && !this.back ? e.dx : 0), wz + (along < 0.4 && !this.back ? e.dz : 0));
    return 0;
  }

  // Statt Anlauf: auf die Sprungplatte laufen, sie wirft ihn hoch. Aus dem Stand kommt er auf manchen Sockel nur mit einem Hüpfer.
  board(s, out, dt, free, p) {
    if (!s.ground && s.vy > M.jump + 1) { this.next(s); return this.act(s, out, dt, free); }
    const px = p.x - s.x, pz = p.z - s.z;
    if (free) this.turnTo(out, yawTo(px, pz), dt);
    this.keys(out, px, pz);
    if (s.ground && hyp2(s.vx, s.vz) < 2 && p.y - s.y > 0.2 && s.time - Math.max(this.t0, s.landT) > 0.2) out.jumpTap = true;
    return s.time - this.t0 > 2.5 ? -1 : 0;
  }

  // Durch die Luft zu einem Punkt. land: dort auch zum Stehen kommen, also bremsen, wenn der Schwung drüber hinaus trägt.
  fly(s, out, dt, free, x, y, z, land) {
    const dx = x - s.x, dz = z - s.z, d = hyp2(dx, dz) || 1e-3, ux = dx / d, uz = dz / d;
    if (free) this.turnTo(out, d > 0.5 ? yawTo(dx, dz) : out.yaw, dt);
    if (land) {
      const disc = s.vy * s.vy + 2 * G * (s.y - y), t = disc > 0 ? Math.max(0.02, (s.vy + Math.sqrt(disc)) / G) : 0.25;
      if (!free && this.air) { const v = Math.min(Math.max(hyp2(s.vx, s.vz), M.run), Math.max(0, d - 0.2) / t); return this.air(s, out, ux * v, uz * v); }
      // Wo kommt er auf, wenn er jetzt loslässt? (mx, mz) fehlt bis zum Ziel. Trägt der Schwung zu weit: dagegenhalten. Zu kurz oder schief:
      // W zum Ziel, das dreht die Flugbahn ohne Verlust. Passt es, bleiben die Tasten los, denn in der Luft bremst nichts.
      const mx = dx - s.vx * t, mz = dz - s.vz * t, back = (mx * s.vx + mz * s.vz) / (hyp2(s.vx, s.vz) || 1) / Math.max(t, 0.08), g = this.gas;
      const want = hyp2(mx, mz) < (g ? 0.1 : 0.3) || s.mantle ? 0 : back < (g < 0 ? -0.2 : -1) ? -1 : 1;
      if (want !== g) { this.gas = want; this.oct = -1; }
      if (!this.gas) return;
      return this.keys(out, this.gas < 0 ? mx : ux, this.gas < 0 ? mz : uz, true);
    }
    this.steer(s, out, free, ux, uz);
  }
  // Mit vollem Tempo in eine Richtung
  steer(s, out, free, ux, uz, calm = false) {
    if (free || !this.air || s.ground) return this.keys(out, ux, uz, calm);
    const v = Math.max(hyp2(s.vx, s.vz), M.run) / (hyp2(ux, uz) || 1);
    this.air(s, out, ux * v, uz * v);
  }

  // Walljump: gegen die Wand fliegen, beim Aufprall abdrücken, wieder weg
  wall(s, out, dt, free, a) {
    if (s.jumpWallT > this.pt) { this.next(s); return this.act(s, out, dt, free); }
    const gap = (s.x - a.x) * a.nx + (s.z - a.z) * a.nz, to = this.after(this.i), touch = s.time - s.bumpT < 0.15 && s.bumpT > this.pt - 0.02;
    if (s.y < a.y - 1.6 && s.vy < 0) return -1;
    if ((touch || gap < 0.1) && s.time - s.jumpWallT > 0.13 && (s.vy < 3.2 || s.time - s.bumpT > 0.12) && this.press(s)) {
      this.due = -1;
      out.jumpTap = true;
      if (free) this.turnTo(out, yawTo(to.x - s.x, to.z - s.z), dt);
      this.keys(out, to.x - s.x, to.z - s.z);
      return 0;
    }
    this.fly(s, out, dt, free, a.x - a.nx * 0.3, a.y, a.z - a.nz * 0.3, false);
    return 0;
  }

  // Wallrun: schräg an die Wand, W halten, am Ende abspringen
  along(s, out, dt, free, a) {
    if (s.jumpWallT > this.pt) { this.next(s); return this.act(s, out, dt, free); }
    const tx = -a.nz * a.side, tz = a.nx * a.side, left = (a.x + tx * a.len - s.x) * tx + (a.z + tz * a.len - s.z) * tz, to = this.after(this.i);
    if (s.run) this.ran = true;
    const v = Math.max(1, s.vx * tx + s.vz * tz);
    if (this.ran && (left < v * dt || !s.run)) {
      if (!s.run && left > 1.6) return -1;
      if (this.press(s)) { this.due = -1; out.jumpTap = true; this.keys(out, to.x - s.x, to.z - s.z); if (out.f <= 0 && s.run) out.f = 1; return 0; }
    }
    if (this.ran) { this.eyes = false; if (free) this.turnTo(out, yawTo(tx + a.nx * 0.12, tz + a.nz * 0.12), dt); out.f = 1; out.r = 0; return 0; }
    if (s.time - this.pt > 1.2 || left < 0.5 || (s.y < a.y - 1.6 && s.vy < 0)) return -1;
    // Hinfliegen, und zwar etwas hinter den Kontaktpunkt, damit der Schwung schon an der Wand entlang geht
    const gap = (s.x - a.x) * a.nx + (s.z - a.z) * a.nz, k = clamp(gap * 0.6, 0.3, 1.2), wx = a.x + tx * k - a.nx * 0.5 - s.x, wz = a.z + tz * k - a.nz * 0.5 - s.z, near = gap < 0.5 || wx * tx + wz * tz < 0.2;
    const ux = near ? tx - a.nx * 0.45 : wx, uz = near ? tz - a.nz * 0.45 : wz;
    // Zum Ansetzen muss der Blick an der Wand entlang gehen, auch wenn ein Gegner da ist. Danach reicht W.
    this.eyes = !free && gap < 2.5;
    if (free || this.eyes) this.turnTo(out, yawTo(ux, uz), dt);
    this.steer(s, out, free || this.eyes, ux, uz);
    if (out.f <= 0 && gap < 0.5) { out.f = 1; out.r = 0; }
    return 0;
  }

  // Surfen: auf die Schräge fliegen, dann die Taste zu ihr hin halten und dahin schauen, wo es hingeht. Die Flugbahn folgt dem Blick, und
  // nach außen heißt abwärts und schneller. Am Ende loslassen oder abspringen (jo). a.out: So viele Meter weiter außen endet der Ritt.
  ride(s, out, dt, free, a) {
    if (a.jo && s.jumpWallT > this.pt) { this.next(s); return this.act(s, out, dt, free); }
    const tx = -a.nz * a.side, tz = a.nx * a.side, dx = s.x - a.x, dz = s.z - a.z, left = a.len - dx * tx - dz * tz, off = dx * a.nx + dz * a.nz, v = Math.max(1, hyp2(s.vx, s.vz)), nh = Math.sqrt(1 - a.ny * a.ny);
    this.eyes = !free;
    if (s.surfT > this.pt && s.surfX * a.nx + s.surfZ * a.nz > 0.8 * nh) this.ran = true; // auf dieser Schräge, nicht auf irgendeiner Dachkante unterwegs
    if (!this.ran) {
      if (s.time - this.pt > 2.4 || left < 2 || (s.y < a.y - 3 && s.vy < 0)) return -1;
      // Bis kurz vor dem Aufsetzen zum Punkt fliegen, dann schon mal mitdrehen
      const gap = off * nh + (s.y - a.y) * a.ny, into = -(s.vx * a.nx + s.vz * a.nz) * nh - s.vy * a.ny;
      if (!(into > 0 && gap < into * 0.22)) { this.eyes = false; this.fly(s, out, dt, free, a.x - a.nx * 0.2, a.y, a.z - a.nz * 0.2, true); return 0; }
    } else if (left <= v * dt || (s.time - s.surfT > 0.12 && left < 2)) {
      if (!a.jo) { this.next(s); return this.act(s, out, dt, free); }
      const to = this.after(this.i);
      if (s.time - s.surfT > 0.15 || left < -2.5) return -1;
      if (this.press(s)) { this.due = -1; out.jumpTap = true; this.keys(out, to.x - s.x, to.z - s.z); return 0; }
    } else if (s.time - s.surfT > 0.5) return -1; // abgerutscht oder drüber hinaus
    // Mit gehaltener Taste läuft die Bahn dem Blick immer um denselben Winkel voraus: So viel Tempo (q) zur Schräge hält genau die Schwerkraft auf
    const l = clamp(v * 0.35, 3, 7), k = (a.out - off) / Math.max(left, l), q = Math.asin(clamp((M.strafeCap - G * nh / a.ny * M.tick) / v, 0, 0.4)), c = Math.cos(q), n = Math.sin(q);
    const w = hyp2(1, k), ux = (tx + a.nx * k) / w * c + a.nx * n, uz = (tz + a.nz * k) / w * c + a.nz * n;
    this.turnTo(out, yawTo(ux, uz), dt);
    out.f = 0; out.r = Math.cos(out.yaw) * -a.nx - Math.sin(out.yaw) * -a.nz > 0 ? 1 : -1;
    return 0;
  }

  // Raketensprung: im Absprung auf den Boden unter sich schießen. Der Knall kommt ein paar Hundertstel später und wirft ihn hoch,
  // und weil er da schon ein Stück weiter ist, schiebt er auch nach vorn.
  blast(s, out, dt, free) {
    if (this.shot) {
      this.eyes = false;
      this.flew ||= s.vy > M.jump + 5;
      if (this.flew) { // Bis kurz vor der Landung selbst lenken: So weit voraus schaut der Flugplaner nicht, er würde anderswo landen.
        const q = s.vy * s.vy + 2 * G * (s.y - this.ty);
        if (q > 0 && s.vy + Math.sqrt(q) > 0.3 * G) { this.fly(s, out, dt, free, this.tx, this.ty, this.tz, true); return 0; }
        this.next(s); return this.act(s, out, dt, free);
      }
      if (s.time - this.due > 0.2) return -1;
    } else {
      this.eyes = true; this.tilt(out, DOWN, dt, 1);
      if (out.pitch < DIP && s.time >= this.hot && this.press(s)) { out.fireTap = this.shot = true; this.due = s.time; }
      else if (s.time - this.pt > 0.11) return -1; // zu spät, er ist schon zu hoch
    }
    this.steer(s, out, free, this.tx - s.x, this.tz - s.z);
    return 0;
  }
  // Nur beim Vorausrechnen, nach jedem step(): die eigene Rakete, die im Spiel modules/weapons/logic.js fliegen lässt (launch, boom, selfPush)
  echo(s, out, dt) {
    const g = this.gun, b = this.ball;
    if (b) {
      const H = this.world.ray(b.x, b.y, b.z, b.dx, b.dy, b.dz, g.v * dt), l = Math.min(H.t, g.v * dt);
      b.x += b.dx * l; b.y += b.dy * l; b.z += b.dz * l;
      if (H.brush) {
        const x = b.x - b.dx * 0.06 + H.nx * 0.05, y = b.y - b.dy * 0.06 + H.ny * 0.05, z = b.z - b.dz * 0.06 + H.nz * 0.05;
        const d = hyp3(x - clamp(x, s.x - M.r, s.x + M.r), y - clamp(y, s.y, s.y + s.h), z - clamp(z, s.z - M.r, s.z + M.r));
        this.ball = null;
        if (d < g.r) {
          const dx = s.x - x, dy = s.y + s.h * 0.55 - y, dz = s.z - z, p = g.push * Math.min(1, 0.35 + (1 - d / g.r) * 0.85) / (hyp3(dx, dy, dz) || 1);
          if (s.vy < 0 && dy > 0) s.vy *= 0.35;
          kick(s, dx * p, dy * p, dz * p);
        }
      }
    }
    if (!out.fireTap) return;
    const cp = Math.cos(out.pitch), dx = -Math.sin(out.yaw) * cp, dy = Math.sin(out.pitch), dz = -Math.cos(out.yaw) * cp;
    this.ball = { x: s.x, y: s.y + (s.h < M.tall ? M.eyeLow : M.eye), z: s.z, dx, dy, dz };
    kick(s, -dx * g.self, -dy * g.self, -dz * g.self);
  }

  // Reicht der Schwung bis zu diesem Punkt, wenn der Bot jetzt loslässt? In der Luft dreht W das Tempo ohne Verlust zum Ziel.
  reaches(s, p, vy) {
    const dx = p.x - s.x, dz = p.z - s.z, d = hyp2(dx, dz) || 1e-3, v = hyp2(s.vx, s.vz), vd = (s.vx * dx + s.vz * dz) / d, disc = vy * vy + 2 * G * (s.y - p.y - 0.15);
    return disc > 0 && (vd > v * 0.6 ? 0.9 * v + 0.1 * vd : vd) * (vy + Math.sqrt(disc)) / G > d - 0.2;
  }

  // Übers Wasser flitschen: im Bogen zum Ufer lenken und jedes Mal kurz vor der Oberfläche springen. a.v: Auf dieses Tempo bremst er für die Kurve.
  // Direkt umdrehen geht nicht, gegen die Flugrichtung bremst W nur, und unter 8 m/s trägt das Wasser nicht mehr.
  skip(s, out, dt, free, a) {
    const dx = a.x - s.x, dz = a.z - s.z, v = hyp2(s.vx, s.vz), high = s.y - this.world.water, T = (s.vy + Math.sqrt(Math.max(0, s.vy * s.vy + 2 * G * high))) / G;
    let q = wrap(Math.atan2(dz, dx) - Math.atan2(s.vz, s.vx)), ux = dx, uz = dz;
    if (this.arc && Math.abs(q) > 2) q = Math.abs(q) * this.arc; else if (Math.abs(q) > 0.7) this.arc = Math.sign(q); // einmal entschieden, bleibt er bei links oder rechts
    if (Math.abs(q) > 0.7) { const c = Math.cos(0.6), n = Math.sin(0.6) * Math.sign(q); ux = s.vx * c - s.vz * n; uz = s.vx * n + s.vz * c; }
    if (free) this.turnTo(out, yawTo(ux, uz), dt);
    if (v > a.v && Math.abs(q) > 0.5) this.keys(out, -s.vx, -s.vz); else this.steer(s, out, free, ux, uz);
    if (high > 0 && T < 0.05 && !s.tap && this.press(s)) { out.jumpTap = true; this.due = -1; }
    return s.time - this.pt > 3 || (high < 0.3 && s.vy < 0 && v < M.skimMin) ? -1 : 0;
  }
  lands(s, vy) { return this.nav.lands(s.x, s.y, s.z, s.vx * 0.95, vy, s.vz * 0.95); }

  // Haken: Blick auf den Ankerpunkt ziehen, einhaken, mit W Richtung Ziel ziehen lassen und loslassen, sobald der Schwung bis dorthin reicht
  hook(s, out, dt, free, a) {
    const to = this.after(this.i);
    if (this.shot) {
      this.eyes = false; // erst jetzt, beim Schuss selbst darf niemand an der Maus wackeln
      if (!s.hook) { if (s.hookReady > s.time + M.hookCd - 0.1) { this.next(s); return this.act(s, out, dt, free); } return -1; }
      const h = s.hook, d = hyp3(h.x - s.x, h.y - s.y - 1, h.z - s.z), dx = to.x - s.x, dz = to.z - s.z;
      if (free) this.turnTo(out, yawTo(dx, dz), dt);
      this.steer(s, out, free, dx, dz, true);
      let go, jo = a.jo;
      if (this.e.any) { // Rettung: loslassen, sobald der Schwung bis an Land trägt, notfalls mit Absprung
        const c = this.lands(s, s.vy), k = c >= 0 ? c : this.lands(s, Math.max(s.vy, 0) + 4.6);
        go = k >= 0; jo = c < 0;
        if (go) this.goal(k); else this.due = -1;
      } else go = d < a.rd + 2.5 && (d < a.rd - 2.5 || this.reaches(s, to, jo ? Math.max(s.vy, 0) + 4.6 : s.vy));
      if (go && this.press(s)) { out.jumpTap = !!jo; if (!jo) return 0; }
      out.hook = true;
      return 0;
    }
    if (!this.eyes || this.fixT < 0) { this.eyes = true; this.fixT = 0; this.oy = this.op = 0; if (this.rng) { this.oy = this.rng.gauss(0, this.K.err); this.op = this.rng.gauss(0, this.K.err); } }
    const miss = this.aim(s, out, a.x, a.y, a.z, dt);
    if (miss < 0.05) {
      const ey = s.y + (s.h < M.tall ? M.eyeLow : M.eye), cp = Math.cos(out.pitch), dx = -Math.sin(out.yaw) * cp, dy = Math.sin(out.pitch), dz = -Math.cos(out.yaw) * cp;
      const t = this.world.ray(s.x, ey, s.z, dx, dy, dz, M.hookLen).t;
      if (hyp3(s.x + dx * t - a.x, ey + dy * t - a.y, s.z + dz * t - a.z) < 0.7) { out.hookTap = out.hook = this.shot = true; return 0; }
      // Knapp daneben gezielt: kurz merken, dann nachbessern
      if (!this.fixT) this.fixT = s.time + 0.05; else if (s.time >= this.fixT) { this.oy *= 0.35; this.op *= 0.35; this.fixT = s.time + 0.08; }
    }
    this.keys(out, a.x - s.x, a.z - s.z);
    return s.time - this.pt > 0.7 ? -1 : 0;
  }
}

/* ------------------------------------------------------------- Tricks im Spiel */
const FIRST = 100, MORE = 60, LEAD = 2; // so viele Ticks rechnet die Vorschau beim Start und danach je Tick voraus
const blank = () => ({ f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fireTap: false });

export class Tricks {
  constructor(motor) {
    this.m = motor; this.nav = motor.nav; this.world = motor.world; this.rng = motor.rng; this.skill = motor.skill; this.bot = null; // bot meldet hands.js an
    const air = (s, out, vx, vz) => motor.airKeys(s, out, out.yaw, vx, vz);
    // Im Spiel ist jede Landestelle recht, die auf der Route fast so weit vorn liegt wie das Ziel des Tricks
    const fits = (c, e) => motor.route.eta(c) < motor.route.eta(e.to) + 0.5;
    this.real = new Runner(motor.nav, motor.world, air, fits); this.ghost = new Runner(motor.nav, motor.world, air, fits);
    this.gs = newState(); this.go = blank(); this.K = { turn: 9, flick: 22, acc: 600, err: 0, lag: 0, hold: 0.07 }; this.C = { ...this.K };
    this.tax = STYLE.map(() => 0);
    this.stats = { start: 0, done: 0, drop: 0, fail: 0, lost: 0, saves: 0, saved: 0, by: STYLE.map(() => 0) };
    this.list = []; this.trial = null;
    this.rodeT = -99; // letzter langer Ritt
    this.reset();
  }
  reset() {
    this.busy = false; this.eyes = false; this.e = this.fancy = null; this.sure = 0; this.fresh = false; this.hookReady = 0; this.rollT = -1; this.seen = -9; this.leapT = -9; this.cand = null; this.candT = this.peekT = -9;
    this.rescue = this.safe = false; this.sink = -1; this.lookT = 0; this.savedT = -9; this.trial = null; if (this.list) this.list.length = 0; }

  // Hand und Maus nach Können
  hand() {
    const m = this.skill.traits.move, K = this.K, C = this.C;
    C.turn = K.turn = lerp(6, 11, m); C.flick = K.flick = lerp(12, 26, m); C.acc = K.acc = lerp(300, 800, m); K.err = lerp(1.7, 0.3, m) * DEG; K.lag = lerp(0.055, 0.006, m); C.hold = K.hold = lerp(0.1, 0.06, m);
  }
  // Worauf hat er Lust? Ändert sich alle paar Sekunden, sonst nähme jeder Bot an derselben Stelle denselben Trick.
  roll(time) {
    const u = this.skill.move.trickUse, r = this.rng, k = (u - 0.25) / 0.7;
    this.rollT = time + r.range(5, 11);
    // Wände bekommen einen Bonus: Sie sparen weniger Zeit als der Haken, sehen aber genauso gut aus, und er soll nicht nur haken
    for (let i = 0; i < this.tax.length; i++) this.tax[i] = u < 0.25 || !r.chance(0.35 + 0.75 * k) ? Infinity : lerp(1.5, -0.1, k) + r.gauss(0, 0.3) - (i === BOUNCE || i === SURF ? k * 0.5 : i === RIDE ? k * 1.5 : 0);
    if (u < 0.6 || !r.chance(k * 0.8)) this.tax[BLAST] = Infinity; else this.tax[BLAST] += 0.2; // kostet Leben, soll also selten bleiben
  }
  extra(e, g = 0) {
    const t = this.m.time;
    if (this.brink(e)) return Infinity;
    if (e === this.fancy) return 0; // den hat sich der Kopf ausgesucht
    if (t >= this.rollT || t < this.rollT - 12) this.roll(t);
    if ((e.hook && this.hookReady - t > g + 0.3) || (e.style === BLAST && !this.loaded())) return Infinity;
    return this.tax[e.style] + (1 - e.odds) * 2.5;
  }
  // Ein Ritt, der direkt an einer tödlichen Kante beginnt (Bordwand der Schute): Für den Anlauf ist dort kein Platz, er fiele ins Wasser
  brink(e) { return e.style === RIDE && !e.lift && this.nav.legs?.wet[e.from] === 0; }
  // Raketensprung nur mit vollem Leben, geladenem Werfer und ohne Gegner im Kopf. Die Hände müssen die Waffe dafür hergeben (hands.take).
  loaded() {
    const b = this.bot, me = b?.me, g = this.gun ??= gunOf(b?.env.weapons);
    return !!(g && me?.w && me.hp >= 90 && me.w.ammo[g.slot] > 0 && !(me.allow && !me.allow.includes(g.slot)) && !b.target && b.hands.take); // allow: In manchen Spielarten sind nur bestimmte Waffen erlaubt
  }
  // Kommt auf der Route bald ein Raketensprung? Dann den Werfer schon ziehen, das dauert länger als der Weg bis zum Absprung.
  peek() {
    const m = this.m, R = m.route;
    this.peekT = m.time + 0.1;
    for (let j = R.i, n = Math.min(R.pts.length, j + 4); j < n; j++) {
      const p = R.pts[j];
      if (!p.link) continue;
      if (p.link.style === BLAST && R.eta(m.cell) - R.eta(p.c) < 1.3 && this.loaded()) this.draw(m.time);
      return;
    }
  }
  // Werfer in die Hand nehmen. true, sobald er da ist. Wann er schussbereit ist, steht danach in hot (Uhr der Bewegung, nicht die vom Spiel).
  draw(t) {
    const b = this.bot, me = b.me, n = this.gun.slot;
    b.hands.take(n, b.time);
    if (me.slot !== n || me.w.rel) return false;
    this.real.gun = this.ghost.gun = this.gun;
    this.real.hot = this.ghost.hot = t + Math.max(me.w.ready, me.w.next[n]) - b.time;
    return true;
  }

  // Vom Boden mit Anlauf zum Absprungpunkt, oder gleich aus dem Flug heraus (Hop, dann Haken oder Wand).
  start(s, e, free = true) {
    const waits = this.m.waits, wait = waits ? null : false, t = s.time;
    this.hookReady = s.hookReady;
    if (this.busy || (e.hook && s.hookReady > t + (s.ground ? 0.4 : 0))) return s.ground ? false : wait;
    if (e.style === BLAST) {
      if (!waits || !this.loaded()) return s.ground ? false : wait;
      if (!this.draw(t)) return wait;
    }
    this.hand();
    if (e.lift) { // über eine Platte: erst kurz davor, denn bis dahin ist es ganz normales Laufen
      if (hyp2(e.lift.x - s.x, e.lift.z - s.z) > e.lift.r + 2 || Math.abs(e.lift.y - s.y) > 1.2) return wait;
      this.cand = null; this.fresh = true; this.sure = 0;
    }
    else if (this.leap(s, e, free)) { this.fresh = false; this.seen = t; }
    else if (!waits) { this.cand = null; this.fresh = true; this.sure = 0; }
    else {
      const d = hyp2(this.nav.X(e.from) - s.x, this.nav.Z(e.from) - s.z), v = hyp2(s.vx, s.vz);
      if (!s.ground || d > 3 || this.cand) return wait;
      if (e.style === BLAST && t + 0.25 < this.real.hot) return this.real.hot - t > 0.6 ? false : wait; // so lange lädt der Werfer noch: dann eben ohne
      // Anlauf nur, wenn er ungefähr in die Richtung läuft und genug Platz hat. Sonst weiter auf eine Gelegenheit warten, und wenn er schon da ist, eben nicht.
      if (!e.up && (this.real.short(s, e) || (v > 5 && s.vx * e.dx + s.vz * e.dz < -0.2 * v))) return d < 1 || v < 3 ? false : wait;
      this.fresh = true; this.sure = 0;
    }
    this.busy = true; this.eyes = false; this.e = e;
    if (e.style === RIDE && e.acts[0].len > 8) this.rodeT = t;
    this.stats.start++;
    return true;
  }
  // Ist der Ankerpunkt in T Sekunden zu sehen und in Reichweite, wenn er so weiterfliegt?
  sees(s, a, T, vy) {
    const x = s.x + s.vx * T, z = s.z + s.vz * T, ey = s.y + vy * T - G * T * T / 2 + M.eye, dx = a.x - x, dy = a.y - ey, dz = a.z - z, d = hyp3(dx, dy, dz);
    return d < M.hookLen - 0.5 && d > 4 && Math.abs(this.world.ray(x, ey, z, dx / d, dy / d, dz / d, d + 1).t - d) < 0.4;
  }
  // Klappt der Trick ohne Anlauf? Am Boden: gleich abspringen. In der Luft: aus dem Hop heraus.
  // Erst grob geschätzt, dann vorausgerechnet, ab dem Zustand in LEAD Ticks. Das verteilt sich auf so viele Ticks, solange läuft der Bot normal weiter.
  leap(s, e, free) {
    const a = e.acts[0], m = this.m, t = s.time, boom = a?.kind === ROCKET;
    if (this.cand === e && t < this.candT) { if (!this.sure) this.think(MORE, M.tick, this.owns(free)); }
    else {
      this.cand = null;
      const v = hyp2(s.vx, s.vz), vy = s.ground ? M.jump : s.vy;
      if (t < this.leapT || v < (boom ? 3 : 6.5) || s.hook || s.mantle || s.run || (!a && !s.ground)) return false;
      this.leapT = t + 0.03;
      const p = a && !boom, dx = (p ? a.x : this.nav.X(e.to)) - s.x, dz = (p ? a.z : this.nav.Z(e.to)) - s.z, l = hyp2(dx, dz) || 1e-3, vd = (s.vx * dx + s.vz * dz) / l;
      if (!a) { if (vd < 0.75 * v || l / vd > 1.1) return false; }
      else if (boom) {
        // Erst wenn der Absprung (jetzt oder bei der nächsten Landung) in ein paar Zehnteln kommt, so lange dauert der Blick nach unten
        const c = s.ground ? -1 : this.nav.lands(s.x, s.y, s.z, s.vx, s.vy, s.vz), T = s.ground ? 0.12 : c < 0 ? 9 : (s.vy + Math.sqrt(Math.max(0, s.vy * s.vy + 2 * G * (s.y - this.nav.y[c])))) / G;
        if (T > 0.4 || t + Math.max(T, 0.3) < this.real.hot || vd < 0.5 * v) return false;
      }
      else if (a.kind === HOOK) { if (vd < 0.2 * v || !(this.sees(s, a, 0.15, vy) || this.sees(s, a, 0.4, vy))) return false; }
      else {
        const T = l / Math.max(vd, 1), y = s.y + vy * T - G * T * T / 2, wide = a.kind === RAMP ? 1.6 : 1;
        if (vd < 0.6 * v || T > 0.9 * wide || Math.abs(y - a.y) > 1.4 * wide) return false;
      }
      const g = copyState(s, this.gs), o = this.go;
      o.f = m.f; o.r = m.r; o.yaw = m.yaw ?? yawTo(s.vx, s.vz); o.pitch = this.bot?.pitch ?? 0; o.jumpTap = o.slide = o.hook = o.hookTap = false;
      for (let i = 0; i < LEAD; i++) step(g, o, M.tick, this.world);
      this.ghost.begin(e, g, this.C, null, m.w); this.ghost.go(g);
      this.cand = e; this.candT = t + (boom ? 0.1 : 0.045); this.sure = 0;
      this.think(FIRST, M.tick, this.owns(free));
    }
    if (this.sure < 0) { this.cand = null; this.leapT = t + 0.05; }
    if (this.sure < 1) return false;
    this.cand = null;
    this.real.begin(e, s, this.K, this.rng, m.w); this.real.go(s);
    return true;
  }
  // Gehört der Blick der Bewegung? Ja, solange kein Gegner zu sehen ist. Nur ihn im Kopf zu haben, reicht nicht, um beim Fliegen rückwärts zu schauen.
  owns(free) {
    const b = this.bot;
    if (free && b && !this.busy && (this.m.time >= this.peekT || this.m.time < this.peekT - 1)) this.peek();
    return free || !!(b && !(b.target?.vis && b.target.spotted));
  }
  // Vorschau: Mit einer Kopie des echten Zustands vorausrechnen, ob es klappt. Verteilt auf mehrere Ticks, der Anlauf läuft währenddessen schon.
  think(n, dt, free) {
    const s = this.gs, o = this.go, R = this.ghost, T = free ? null : this.bot?.target, m = this.m, f = m.f, r = m.r;
    for (let i = 0; i < n && !this.sure; i++) {
      o.f = o.r = 0; o.jumpTap = o.slide = o.hook = o.hookTap = o.fireTap = false;
      if (T && !R.eyes) o.yaw = yawTo(T.x - s.x, T.z - s.z);
      this.sure = R.tick(s, o, dt, free);
      if (this.sure) break;
      const v = hyp2(s.vx, s.vz), k = R.i < 0 ? HOOK : R.e.acts[R.i]?.kind;
      step(s, o, dt, this.world);
      if (k !== WALL && k !== RUN && v - hyp2(s.vx, s.vz) > SLAM) { this.sure = -1; break; }
      if (R.e.lift && R.i < 0) toss(s, R.e.lift);
      if (R.gun) R.echo(s, o, dt);
      if (s.y < this.nav.killY + 0.3) this.sure = -1;
    }
    m.f = f; m.r = r;
  }

  run(s, out, yaw, dt, free) {
    const R = this.real, e = this.e;
    if (!(dt > 0)) return true;
    if (s.time - this.seen > 0.05 && !this.fresh) { this.busy = this.eyes = false; this.stats.lost++; return false; } // zwischendurch hat jemand anderes gesteuert
    this.seen = s.time;
    free = this.owns(free);
    if (this.fresh) {
      this.fresh = false;
      R.begin(e, s, this.K, this.rng, this.m.w);
      this.ghost.begin(e, copyState(s, this.gs), this.C, null, this.m.w);
      this.go.yaw = out.yaw; this.go.pitch = out.pitch;
      this.think(FIRST, dt, free);
    } else if (this.rescue) { // Schon unterwegs nach Hause, aber noch ohne sicheren Plan: weitersuchen
      const n = this.safe ? null : this.hunt(s, yaw, out.pitch, dt);
      if (n) { this.e = n; this.safe = true; R.begin(n, s, this.K, this.rng, this.m.w); R.next(s); }
    } else if (R.i < 0 && s.ground && !e.lift && (this.cand || this.sure > 0)) {
      if (!this.leap(s, e, free) && !this.cand) this.sure = 1; // Anlauf steht schon fest, vielleicht geht es unterwegs auch gleich
    } else if (this.cand) { this.cand = null; this.sure = 1; }
    else if (!this.sure) this.think(MORE, dt, free);
    if (this.sure < 0 && !this.rescue && (R.i < 0 || (R.i === 0 && !R.shot && !R.ran && s.jumpWallT < R.pt))) { this.drop(s, e); return true; }
    if (!this.eyes) R.wy = this.m.w; // die Hände hatten den Blick
    const r = R.tick(s, out, dt, free);
    this.eyes = R.eyes || (free && out.yaw !== yaw); this.hookReady = s.hook ? s.time + M.hookCd : s.hookReady;
    if (!r) return true;
    this.busy = this.eyes = false;
    if (this.rescue) { this.rescue = false; this.savedT = s.time; if (r > 0) { this.stats.saved++; this.m.endLink(s); } return r > 0; }
    if (r < 0) { if (R.i < 0) { this.drop(s, e); return true; } this.stats.fail++; return false; }
    this.stats.done++; this.stats.by[e.style]++;
    this.m.endLink(s);
    return true;
  }
  // Vor dem Absprung gemerkt, dass es von hier nichts wird: Kante kurz sperren und anders weiter. Im Flug einfach weiterfliegen.
  drop(s, e) {
    const m = this.m, goal = m.after >= 0 ? m.after : m.route.goal;
    this.busy = this.eyes = false; this.stats.drop++;
    m.after = -1; m.link = null;
    if (!s.ground && this.real.i >= 0) { this.leapT = s.time + 0.25; if (goal === m.route.goal) return; } else m.skip.set(e, s.time + 4);
    if (goal < 0 || !m.plan(m.here(s), goal)) m.route.clear();
  }

  /* ------------------------------------------------------------ Rettung */
  // Fällt der Bot ins Wasser? Geradeaus, mit Kurven und gebremst übers Raster geschaut: Kommt nirgends mehr Boden, hilft nur noch der Haken.
  sinks(s) {
    const nav = this.nav, v = hyp2(s.vx, s.vz), x = s.x, y = s.y, z = s.z;
    for (const a of BEND) { const c = Math.cos(a), n = Math.sin(a), k = 1 - Math.abs(a) * 0.12; if (nav.lands(x, y, z, (s.vx * c - s.vz * n) * k, s.vy, (s.vx * n + s.vz * c) * k) >= 0) return false; }
    return !(v > 4 && nav.lands(x, y, z, s.vx * 0.4, s.vy, s.vz * 0.4) >= 0);
  }
  // Jeden Tick in der Luft aufrufen, wenn kein Trick läuft. true = Die Rettung hat gerade begonnen und steuert schon diesen Tick, danach läuft sie über run().
  save(s, out, yaw, dt, free = false) {
    const t = s.time, m = this.skill.traits.move;
    this.hookReady = s.hookReady;
    if (this.busy || s.ground || s.mantle || s.hook) { this.sink = -1; return false; }
    if (this.sink < 0) {
      if (t < this.lookT) return false;
      this.lookT = t + 0.05;
      if (!this.sinks(s)) return false;
      this.sink = t - this.savedT < 1.5 ? t : t + lerp(0.38, 0.08, m) * this.rng.range(0.7, 1.4); // Moment mal, da kommt nichts mehr
      if (!this.rng.chance((this.skill.move.trickUse - 0.15) * 1.7)) this.sink = Infinity; // nicht dran gedacht
      this.lookT = 0; this.trial = null; this.list.length = 0;
    }
    if (t < this.sink) return false;
    this.hand();
    const e = this.hunt(s, yaw, out.pitch, dt), v = hyp2(s.vx, s.vz);
    if (!e && !(v > M.skimMin + 0.3)) return false; // zu langsam fürs Wasser: weiter nach einem Haken suchen
    this.safe = !!e; this.busy = true; this.fresh = false; this.seen = this.savedT = t; this.sink = -1; this.rescue = true; this.stats.saves++;
    this.e = e ?? skip(this.nav.shores(s.x, s.z, this.high(), 90).sort((a, b) => this.far(s, a) - this.far(s, b))[0] ?? { x: (this.nav.x0 * 2 + this.nav.nx * 0.5) / 2, y: 0, z: (this.nav.z0 * 2 + this.nav.nz * 0.5) / 2 }, 12);
    this.real.begin(this.e, s, this.K, this.rng, this.m.w); this.real.next(s);
    return this.run(s, out, yaw, dt, true);
  }
  // Sucht den Ausweg: erst der Haken, dann übers Wasser flitschen (falls die Karte Wasser hat und er schnell genug ist).
  // Rechnet einen Kandidaten nach dem anderen durch und gibt den ersten zurück, der sicher klappt.
  hunt(s, yaw, pitch, dt) {
    if (!this.trial && !this.list.length) {
      if (s.time < this.lookT) return null;
      this.lookT = s.time + 0.04;
      if (s.hookReady <= s.time + 0.05) this.scout(s, yaw, pitch);
      if (!this.list.length && hyp2(s.vx, s.vz) > M.skimMin + 0.3) this.shores(s);
    }
    if (!this.trial) {
      if (!this.list.length) return null;
      this.trial = this.list.shift();
      this.ghost.begin(this.trial, copyState(s, this.gs), this.C, null, this.m.w); this.ghost.next(this.gs);
      this.go.yaw = yaw; this.go.pitch = pitch; this.sure = 0;
    }
    this.think(130, dt, true);
    if (!this.sure) return null;
    const e = this.trial;
    this.trial = null;
    if (this.sure < 0) return null;
    this.list.length = 0;
    return e;
  }
  // Die besten paar Ankerpunkte: nah an der Blickrichtung, nicht zu weit, über dem Kopf
  scout(s, yaw, pitch) {
    const L = this.list, W = this.world, ey = s.y + M.eye, all = [];
    for (const p of this.nav.ropes) {
      const dx = p.x - s.x, dy = p.y - ey, dz = p.z - s.z, d = hyp3(dx, dy, dz);
      if (d > 32 || d < 3.5) continue;
      all.push([Math.abs(wrap(yawTo(dx, dz) - yaw)) * 0.35 + Math.abs(Math.atan2(dy, hyp2(dx, dz)) - pitch) * 0.25 + d * 0.035 - dy * 0.03, p, d]);
    }
    all.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < all.length && i < 24 && L.length < 6; i++) {
      const [, p, d] = all[i], H = W.ray(s.x, ey, s.z, (p.x - s.x) / d, (p.y - ey) / d, (p.z - s.z) / d, d + 1);
      if (Math.abs(H.t - d) < 0.4) L.push(rope(p));
    }
  }
  // Ufer in der Nähe, an denen man vom Wasser aus noch hochkommt (Satz plus Hochziehen), die am schnellsten erreichbaren zuerst
  high() { return this.world.water + M.skimUp ** 2 / (2 * G) + M.ledge - 0.1; }
  far(s, p) { const v = hyp2(s.vx, s.vz); return p.d / v + Math.abs(wrap(p.a - Math.atan2(s.vz, s.vx))) * v / 100; }
  shores(s) {
    const all = this.nav.shores(s.x, s.z, this.high()).sort((a, b) => this.far(s, a) - this.far(s, b)).slice(0, 5);
    for (const v of [13, 10, 17, 25]) for (const p of all) this.list.push(skip(p, v));
  }
}
const BEND = [0, 0.5, -0.5, 1.1, -1.1];
// Rettung mit dem Haken als Trick: einhaken und loslassen, sobald irgendwo Land in Reichweite ist
export const rope = (p) => ({ any: true, to: -1, own: 1.2, style: SWING, hook: true, acts: [{ kind: HOOK, x: p.x, y: p.y, z: p.z, nx: 0, nz: 0, rd: 0, jo: 0 }] });
// Rettung übers Wasser: Richtung Ufer flitschen, in der Kurve mit höchstens v
const skip = (p, v) => ({ any: true, to: -1, own: 2, style: SWING, hook: false, acts: [{ kind: SKIP, x: p.x, y: p.y, z: p.z, v }] });
