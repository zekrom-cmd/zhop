// Augen und Ohren des Bots. Er weiß nur, was er sieht, hört oder abkriegt, und merkt sich das eine Weile.
import { M } from '../../js/move.js';
import { clamp, clamp01, eyeOf, hyp2, hyp3, remap, wrap, yawTo } from './core.js';

// Auf Schrägen steht der Körper tiefer als die Kollisionsbox (s.sag aus js/hit.js, fehlt bei älteren Ständen und im Netz)
const feetOf = (s) => s.y - (s.sag ?? 0);

// Kurze Bewegungsgeschichte aller Kämpfer, einmal für alle Bots. Damit sehen Bots Gegner leicht verzögert, wie Menschen.
export class Tracks {
  constructor() { this.map = new Map(); this.n = 64; this.step = 0; }
  record(time, fighters) {
    if (this.step++ & 1) return;
    for (const f of fighters) {
      let t = this.map.get(f.id);
      if (!t) this.map.set(f.id, t = { d: new Float64Array(this.n * 8), i: 0, c: 0 });
      const s = f.s, k = t.i * 8, d = t.d;
      // Respawn oder Teleport: Geschichte wegwerfen
      if (t.c) { const p = ((t.i + this.n - 1) % this.n) * 8; if (hyp3(d[p + 1] - s.x, d[p + 2] - s.y, d[p + 3] - s.z) > 4) t.c = 0; }
      d[k] = time; d[k + 1] = s.x; d[k + 2] = feetOf(s); d[k + 3] = s.z; d[k + 4] = s.vx; d[k + 5] = s.vy; d[k + 6] = s.vz; d[k + 7] = s.h;
      t.i = (t.i + 1) % this.n; t.c = Math.min(this.n, t.c + 1);
    }
    if (this.map.size > fighters.length + 8) { const ids = new Set(fighters.map((f) => f.id)); for (const id of this.map.keys()) if (!ids.has(id)) this.map.delete(id); }
  }
  // Zustand zum Zeitpunkt t (nächster älterer Eintrag)
  at(id, t, out) {
    const T = this.map.get(id);
    if (!T || !T.c) return false;
    let k = (T.i + this.n - 1) % this.n;
    for (let j = 1; j < T.c && T.d[k * 8] > t; j++) k = (k + this.n - 1) % this.n;
    const d = T.d, o = k * 8;
    out.t = d[o]; out.x = d[o + 1]; out.y = d[o + 2]; out.z = d[o + 3]; out.vx = d[o + 4]; out.vy = d[o + 5]; out.vz = d[o + 6]; out.h = d[o + 7];
    return true;
  }
}

// Kontakt: was der Bot über einen Gegner weiß. x, y, z, vx, vy, vz sind immer „zuletzt gewusst“, nie heimlich aktuell.
//   vis (gerade frei zu sehen), head, body (welcher Teil), spotted (aufgefallen), reactT (ab dann reagiert er), lastT (wann zuletzt etwas gewusst),
//   since und firstT (freie Sicht seit, erster Blick nach längerer Zeit), sure (gesehen statt nur gehört), err (so ungenau ist die Stelle, Meter, wächst mit der Zeit), trust (1 frisch bis 0 vergessen), hurtT, heardT, shotT, dist
export class Senses {
  constructor(world, skill, rng) { this.world = world; this.K = skill.sense; this.A = skill.aim; this.rng = rng; this.list = new Map(); this.view = 1; this.news = false; this.last = 0; }
  reset() { this.list.clear(); this.view = 1; this.news = false; }
  get(f) {
    let c = this.list.get(f.id);
    if (!c) {
      this.list.set(f.id, c = {
        id: f.id, f, vis: false, head: false, body: false, aware: 0, spotted: false, reactT: 0, since: 0, firstT: -9, next: 0, lookT: -9, goneT: -9,
        lastT: -99, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, sure: false, err: 0, err0: 0, trust: 0, hurtT: -99, heardT: -99, shotT: -99, dist: 99,
        na: this.rng.gauss(), nd: this.rng.gauss(), noiseT: -99, air: false, fall: false, floor: 0,
      });
    }
    c.f = f;
    return c;
  }

  // Sieht der Bot jemanden? Läuft pro Gegner nur alle paar Hundertstel, versetzt über die Bots.
  update(time, me, yaw, pitch, fighters, target) {
    const s = me.s, ey = s.y + eyeOf(me), K = this.K, A = this.A, W = this.world, r = this.rng;
    const half = K.fov / 2 * this.view, high = 0.63 * this.view; // durchs Zielfernrohr sieht man nur einen kleinen Ausschnitt
    const step = clamp(time - this.last, 0, 0.1); this.last = time;
    for (const f of fighters) {
      if (f === me || f.id === me.id) continue;
      const c = this.get(f);
      if (!f.alive) { if (c.lastT > -99) { c.vis = c.spotted = c.head = c.body = c.sure = false; c.aware = c.trust = 0; c.lastT = c.hurtT = c.heardT = c.shotT = -99; } continue; }
      // Wer beim Verschwinden in der Luft war, fällt auch in der Erinnerung. Sonst starrt der Bot in den leeren Himmel.
      if (c.fall && !c.vis) { c.vy -= M.gravity * step; c.y += c.vy * step; if (c.y <= c.floor) { c.y = c.floor; c.vy = 0; c.fall = false; } }
      if (time < c.next) continue;
      const o = f.s, oy = feetOf(o), dx = o.x - s.x, dz = o.z - s.z, dy = oy + o.h * 0.7 - ey, d = hyp3(dx, dy, dz) || 0.01, flat = hyp2(dx, dz) || 0.01;
      const dt = time - c.lookT < 0.25 ? Math.max(0, time - c.lookT) : 0; c.lookT = time;
      const was = c.vis, off = Math.abs(wrap(yawTo(dx, dz) - yaw)), up = Math.abs(Math.atan2(dy, flat) - pitch), wide = c.spotted ? 1.12 : 1;
      c.next = time + (c === target || (was && !c.spotted) ? 0.03 : 0.08) * r.range(0.85, 1.15);
      c.vis = c.head = c.body = false;
      if ((off < half * wide && up < high * wide) || d < 1.8) {
        c.head = W.sees(s.x, ey, s.z, o.x, oy + o.h - 0.18, o.z);
        c.body = W.sees(s.x, ey, s.z, o.x, oy + o.h * 0.5, o.z);
        c.vis = c.head || c.body;
      }
      if (c.vis) {
        c.dist = d;
        if (!was) {
          c.since = time;
          if (time - Math.max(c.goneT, c.lastT) > 1.5) c.firstT = time;
          // Kurz weg und wieder da: Auch wer auf die Ecke zielt, braucht einen Moment
          if (c.spotted && time - c.goneT > 0.12) c.reactT = Math.max(c.reactT, time + A.reaction * r.range(0.35, 0.6));
        }
        if (!c.spotted) {
          // Auffallen: am Rand, weit weg, reglos oder halb verdeckt später, schießend oder erwartet früher. Wer gerade kämpft, hat einen Tunnelblick.
          const cross = Math.abs(dz * o.vx - dx * o.vz) / (flat * flat);
          const slow = 1 + (K.edge - 1) * clamp01(off / half) ** 2;
          const far = remap(d, 8, 90, 0.8, 2.6);
          const move = remap(cross, 0.05, 0.5, 1.35, 0.75);
          const part = c.head && c.body ? 1 : 1.5;
          const hint = time - Math.max(c.hurtT, c.lastT) < 3 ? 0.35 : 1;
          const shot = time - c.shotT < 0.4 ? 0.45 : 1;
          const busy = target && target !== c && target.vis ? 2.4 - 1.2 * K.tactics : 1;
          c.aware += dt / (K.notice * slow * far * move * part * hint * shot * busy);
          if (c.aware >= 1) {
            c.spotted = true; this.news = true;
            c.reactT = time + r.logNormal(A.reaction, A.reactionVar) * (hint < 1 ? 0.7 : 1) * (1 + 0.25 * clamp01(off / half));
          }
        }
        if (c.spotted) { c.lastT = time; c.x = o.x; c.y = oy; c.z = o.z; c.vx = o.vx; c.vy = o.vy; c.vz = o.vz; c.air = !o.ground; c.fall = false; c.err = c.err0 = 0; c.trust = 1; c.sure = true; }
      } else {
        if (was) { c.goneT = time; if (c.air) { c.air = false; this.sink(c, c.x, c.y, c.z); c.vy = Math.min(c.vy, 3); } }
        c.aware = Math.max(0, c.aware - dt * 0.8);
        if (c.spotted && time - c.lastT > 0.5) { c.spotted = false; c.aware = 0.6; }
        if (c.trust > 0) { // Gedächtnis verblasst: Der andere läuft ja weiter
          const age = time - c.lastT;
          c.trust = clamp01(1 - age / K.memory); c.err = Math.min(18, c.err0 + Math.max(0, age - 0.3) * 4);
          c.dist = hyp3(c.x - s.x, c.y - s.y, c.z - s.z);
        }
      }
    }
    if (this.list.size > fighters.length + 4) { const ids = new Set(fighters.map((f) => f.id)); for (const id of this.list.keys()) if (!ids.has(id)) this.list.delete(id); }
  }

  // Ab hier sinkt die gemerkte Stelle bis auf den Boden darunter
  sink(c, x, y, z) { const t = this.world.ray(x, y + 0.5, z, 0, -1, 0, 40).t; c.floor = t < 40 ? y + 0.5 - t : y - 4; c.fall = c.floor < y - 0.3; }

  // Ungefähre Stelle merken. side: Fehler der Richtung (rad), deep: Fehler der Entfernung (Anteil). Der Irrtum bleibt eine Weile derselbe,
  // sonst würde die gemerkte Stelle bei jedem Schuss springen.
  guess(time, c, s, x, y, z, side, deep) {
    const keep = Math.exp(-Math.max(0, time - c.noiseT) / 2.5), add = Math.sqrt(1 - keep * keep), r = this.rng;
    c.na = c.na * keep + r.gauss() * add; c.nd = c.nd * keep + r.gauss() * add; c.noiseT = time;
    const a = c.na * side, k = clamp(Math.exp(c.nd * deep), 0.4, 2.2), ca = Math.cos(a), sa = Math.sin(a), dx = (x - s.x) * k, dz = (z - s.z) * k;
    c.x = s.x + dx * ca - dz * sa; c.z = s.z + dx * sa + dz * ca; c.y = y; c.vx = c.vy = c.vz = 0;
    const d = hyp2(x - s.x, z - s.z);
    c.fall = c.air = false; if (y > s.y + 1) this.sink(c, x, y, z);
    if (time - c.lastT > 2) this.news = true;
    c.lastT = time; c.sure = false; c.trust = 1; c.err = c.err0 = d * hyp2(side, deep); c.dist = hyp3(c.x - s.x, c.y - s.y, c.z - s.z);
  }

  // Geräusch: Richtung ungefähr, Entfernung noch ungefährer. Wände schlucken einen Teil.
  hear(time, me, f, x, y, z, loud) {
    if (!f || f.id === me.id || !f.alive) return false;
    const c = this.get(f), s = me.s, d = hyp3(x - s.x, y - s.y, z - s.z), K = this.K, reach = loud * K.hear;
    if (c.spotted || d > reach) return false;
    if (c.sure && time - c.lastT < 0.5) return false; // gerade noch gesehen ist besser als jedes Geräusch
    const open = this.world.sees(s.x, s.y + 1.6, s.z, x, y + 0.9, z);
    if (!open && d > reach * 0.65) return false;
    c.heardT = time;
    this.guess(time, c, s, x, y, z, K.hearErr * (open ? 1 : 1.4), K.hearErr * 1.6 + 0.06);
    return true;
  }
  // Getroffen: Aus welcher Richtung, zeigt die Anzeige. Wie weit weg, muss man raten.
  hurt(time, me, f) {
    if (!f || f.id === me.id) return;
    const c = this.get(f), o = f.s;
    c.hurtT = time;
    if (c.spotted || (c.sure && time - c.lastT < 0.5)) return;
    this.guess(time, c, me.s, o.x, feetOf(o), o.z, K_HURT + this.K.hearErr * 0.6, this.K.hearErr * 1.2 + 0.15);
    c.aware = Math.max(c.aware, 0.5);
  }
}
const K_HURT = 0.05;
