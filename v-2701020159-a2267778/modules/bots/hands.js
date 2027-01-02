// Hände des Bots: zielen, abdrücken, nachladen, Waffe wechseln, sich umsehen. Die Mausbewegung selbst steckt in aim.js.
import { M } from '../../js/move.js';
import { HIT } from '../../js/hit.js';
import { clamp, clamp01, eyeOf, hyp2, hyp3, lerp, remap, wrap, yawTo } from './core.js';
import { Aim } from './aim.js';
import { rollForm } from './skill.js';
import { looksAt } from './tactics.js';

const AR = 0, SHOTGUN = 1, SNIPER = 2, ROCKET = 3, MELEE = 4;
// Wie gut passt eine Waffe zur Entfernung? Nach den Kill-Zeiten aus test/aimlab.mjs, das Sturmgewehr ist das Maß.
const FIT = [
  (d) => (d < 8 ? remap(d, 3, 8, 0.75, 1) : remap(d, 45, 90, 1, 0.8)),
  (d, aim, near) => remap(d, 9, lerp(15, 26 + 7 * aim, near), 1.9, 0.08), // wer gern nah rangeht, rennt auch von weiter weg damit rein
  (d, aim) => remap(d, 22 - 13 * aim, 36 - 10 * aim, 0.12, 1.9), // Anfänger treffen damit nah dran fast nichts
  (d, aim) => (d < 5 ? remap(d, 2, 5, 0.4, 1.8) : remap(d, 14 - 3 * aim, 31 - 6 * aim, 1.8, 0.03)), // wer gut zielt, ist weiter weg mit dem Sturmgewehr schneller
  (d) => remap(d, 2.4, 3.4, 1.7, 0),
];
// Reicht ein Treffer egal womit, zählt nur noch, was am leichtesten trifft: zehn Schrotkugeln oder ein Knall in der Nähe, nicht die eine Kugel
const FIT1 = [() => 0.9, (d) => remap(d, 16, 34, 1.9, 0.1), (d, aim) => remap(d, 20 - 8 * aim, 38 - 8 * aim, 0.15, 1.6), (d) => (d < 5 ? remap(d, 2, 5, 0.4, 1.9) : remap(d, 16, 38, 1.9, 0.3)), (d) => remap(d, 3, 6, 2, 0)];
// So stark zieht es einen zur Lieblingswaffe, und so ungern wechselt er mitten im Kampf
const LOVE = 2, KEEP = 1.7;

export class Hands {
  constructor(bot) {
    this.b = bot; bot.motor.tricks.bot = bot;
    this.aim = new Aim(bot.skill, bot.rng);
    this.goal = { yaw: 0, pitch: 0, ry: 0, rp: 0, rate: 0, width: 0.05, fine: 1, dist: 20 };
    this.seen = { t: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, h: 0 };
    this.spot = { x: 0, y: 0, z: 0 };
    this.reset(0);
  }
  reset(time) {
    const r = this.b.rng;
    this.rule(this.b.me?.twist);
    rollForm(this.b.skill, r); this.formT = time + r.range(8, 16);
    this.sightT = this.sightOff = 0; this.lazy = 0.2;
    this.aim.reset(); this.off = 9; this.headshot = false; this.high = 0;
    // Abzug: Dauerfeuer läuft, abdrücken ab, Stoß bis, Pause bis, daneben seit (Ticks), ruhig im Visier seit (s)
    this.on = false; this.since = -1; this.stop = 0; this.pause = 0; this.lost = 0; this.hold = 0; this.scopeT = 0; this.after = 0;
    this.settle = r.range(0.75, 1.35); this.quick = false; this.noscope = false; this.hip = false; this.reach = 0; this.far = false; this.hasty = 0;
    this.freeT = 0; this.free = true;                      // Mündung frei?
    this.feetT = 0; this.feet = true;                      // und der Weg vor seine Füße?
    // Waffe: gewünschte, nächste Überlegung, letzter Wechsel, Kombo danach, zuletzt gesehener Stand
    this.want = -1; this.chooseT = time + r.range(0, 0.4); this.swapT = time - 9; this.combo = -1; this.ammo = 0; this.slot = -1;
    this.firedT = this.hitT = -9; this.hp = 0; this.hpId = -1; // eigener Schuss und Treffer
    this.taste = this.b.env.weapons.map(() => r.logNormal(1, 0.2)); this.main = this.favorite(r); this.cheeky = false;
    this.fanT = 0; this.fanK = 0; this.fanOff = 0; this.fanX = 1e9; this.fanZ = 0; // Suche nach der Kante, hinter der jemand steckt
    this.legs = false; this.ly = 0; this.lp = 0;           // hat die Bewegung zuletzt den Blick gedreht, und wie schnell?
    this.wx = 1e9; this.wz = 0; this.lookT = 0;            // wohin zuletzt geschaut wurde und ab wann
    this.glance = null; this.glT = 0; this.glEnd = 0; this.glNext = time + r.range(1, 5); this.glSide = 1; this.openL = 99; this.openR = 99; this.heardT = time;
    this.trust = 1; this.way = 0; this.chase = true; this.q = 1; this.ax = 0; this.az = 0; this.mx = 0; this.mz = 0; this.lx = 0; this.lz = 0; this.floor = 0; this.floorT = 0; this.fresh = true; // wie sehr sich der Bot auf das gesehene Tempo verlässt
  }
  // Sonderschicht (js/sonder.js): Was die Regel der Runde für die Hände heißt. Gefragt wird nach den Feldern, nie nach dem Namen, es gibt Doppelschichten.
  rule(t) {
    const me = this.b.me, at = (v) => t.damage(Object.create(me, { s: { value: { ...me.s, vx: v, vz: 0 } } }), me, 50); // so viel kommt von 50 Schaden an, wenn ich v m/s schnell bin
    this.twist = t;
    this.single = !!t?.single; this.harm = t?.self !== false;  // ein Schuss je Magazin, eigene Raketen tun weh
    this.skull = t?.head ?? 1; this.size = t?.size ?? 1;       // Größe von Kopf und Figur
    this.fast = !!t?.damage && at(0) < at(20) / 2;             // wer steht, richtet kaum Schaden an
  }
  // Auf den Kopf zielen? Ist er riesig, trifft man ihn leichter als den Bauch. Reicht ein Treffer, zählt nur die sichere Mitte.
  atHead() { const K = this.b.skill, r = this.b.rng; return r.chance(this.skull > 1.3 ? lerp(0.7, 0.97, K.traits.aim) : this.single ? 0 : K.aim.head); }
  // Die Beine brauchen kurz eine bestimmte Waffe (Raketensprung). Danach entscheidet er wieder selbst.
  take(slot, time, secs = 0.6) { if (this.may(slot)) { this.want = slot; this.chooseT = time + secs; this.combo = -1; } }
  // In manchen Spielarten sind nur bestimmte Waffen erlaubt
  may(slot) { const A = this.b.me?.allow; return !A || A.includes(slot); }
  // Die Lieblingswaffe für dieses Leben, gewürfelt nach den Vorlieben. Daran erkennt man den Charakter: Der Rusher kommt mit der Schrotflinte.
  // Unten macht die Rakete die leichten Kills und der Sniper kaum welche, oben ist es umgekehrt. Damit man auf jeder Stufe alles sieht, hält die Auswahl dagegen.
  favorite(r) {
    const want = this.b.style.want, aim = this.b.skill.traits.aim;
    const p = this.b.env.weapons.map((V) => (V.melee || !this.may(V.slot) ? 0 : (want[V.slot] ?? 0.5) ** 2.5 * (V.rocket ? lerp(0.1, 2.6, aim) : V.scope ? lerp(1.6, 0.3, aim) : V.slot === SHOTGUN ? lerp(0.15, 1.9, aim) : 1)));
    return p.some((v) => v > 0) ? r.weighted(p) : MELEE;
  }
  newTarget() {
    const b = this.b, T = b.target, r = b.rng, K = b.skill.aim;
    const off = T && b.me ? Math.abs(wrap(yawTo(T.x - b.me.s.x, T.z - b.me.s.z) - b.yaw)) : 0;
    // Je überraschender, desto unsauberer: weit neben dem Blick, ganz nah oder schon getroffen
    this.aim.fresh(T ? clamp01((off - 0.6) * 0.7 + (T.dist < 7 ? 0.35 : 0) + (b.time - T.hurtT < 1.5 ? 0.45 : 0)) : 0);
    this.headshot = this.atHead(); this.high = r.gauss(0, 0.09); this.since = -1; this.on = false; this.hold = 0; this.fresh = true;
    this.cheeky = r.chance((b.style.want[MELEE] ?? 0.3) * lerp(0.4, 1.7, b.skill.traits.aim));
    this.hasty = r.chance(K.hasty * (1 - 2 * b.skill.traits.aim)) ? r.range(1.2, 2.4) : 0; // Nur Anfänger drücken schon beim ersten Sniper-Schuss zu früh ab
    this.noscope = r.chance(remap(b.skill.traits.aim, 0.75, 1, 0, 0.4)); this.quick = r.chance(remap(b.skill.traits.aim, 0.7, 1, 0, 0.35));
    this.reach = lerp(4, 42, b.skill.traits.aim) * r.range(0.75, 1.25);
  }

  update(s, out, time, dt) {
    const b = this.b, T = b.target, A = this.aim, me = b.me, see = !!(T && T.vis && T.spotted);
    if (!(dt > 0)) return;
    if (me.twist !== this.twist) this.rule(me.twist);
    const legs = out.yaw !== b.yaw, ly = wrap(out.yaw - b.yaw) / dt; // Die Beine haben den Blick selbst gedreht
    // Beim Zielen mit dem Haken gehören die Augen kurz den Tricks, bei einem knappen Sprung übers Wasser der Landung
    if (b.motor.tricks?.eyes || b.pin) { this.legs = true; this.ly = ly; this.lp = (out.pitch - b.pitch) / dt; this.on = false; this.since = -1; A.rest(); return; }
    A.recoil(dt, me.w?.ky ?? 0, me.w?.kp ?? 0, out);
    if (!legs && this.legs) A.handover(this.ly, this.lp);
    this.legs = legs; this.ly = ly;
    const p0 = out.pitch;
    // Ist er weg, hält das Fadenkreuz auf die Kante. Weiß der Kopf eine bessere Stelle (b.watch), geht der Blick dorthin.
    if (T && time >= T.reactT && (see || (T.sure && time - T.lastT < b.skill.aim.hold && (!b.watch || b.watch === T)))) this.track(T, s, out, dt, time, see);
    else if (b.watch) this.watch(b.watch, s, out, dt, time);
    else if (legs || !T) {
      // Beim Rennen leicht nach unten schauen, beim Fallen etwas mehr
      const tp = clamp(-0.05 - Math.max(0, -s.vy - 4) * 0.02 + Math.max(0, s.vy - 6) * 0.02, -0.35, 0.25);
      out.pitch += (tp - out.pitch) * Math.min(1, dt * 5);
      if (!legs) A.coast(dt, time, b.yaw, b.pitch, out); // Route zu Ende: Der Schwung der Maus läuft aus
    } else A.coast(dt, time, b.yaw, b.pitch, out);
    this.lp = (out.pitch - p0) / dt;
    this.trigger(T, s, out, time, dt, see);
    // Rechte Maustaste: Wer zielt, setzt nicht für 50 ms ab, nur weil das Ziel wechselt oder kurz verdeckt ist
    if (out.ads && time >= this.sightOff) this.sightT = time + this.lazy;
    else if (time < this.sightT && out.slot < 0) out.ads = true;
    else { out.ads = false; if (this.sightT > 0) { this.sightT = 0; this.lazy = b.rng.range(0.14, 0.26); this.sightOff = time + b.rng.range(0.1, 0.18); } }
    this.around(s, time);
  }

  /* ---------------------------------------------------------------- Zielen */
  // Winkel und Winkeltempo zu einem Punkt, der sich bewegt. rate ist der Teil, den man falsch einschätzen kann.
  angles(g, s, dx, dy, dz, vx, vy, vz, trust = 1) {
    const flat = hyp2(dx, dz) || 0.1, f2 = flat * flat, d2 = f2 + dy * dy;
    const own = clamp((dx * s.vz - dz * s.vx) / f2, -14, 14), his = clamp((dz * vx - dx * vz) / f2, -14, 14) * trust;
    const rvy = vy - s.vy, up = (rvy * flat - dy * (dx * (vx - s.vx) + dz * (vz - s.vz)) / flat) / d2;
    g.yaw = yawTo(dx, dz); g.pitch = Math.atan2(dy, flat); g.ry = clamp(his + own, -14, 14); g.rp = clamp(up, -8, 8);
    g.rate = hyp2(his, vy * flat / d2) + Math.abs(own) * 0.35;
    return flat;
  }

  // Maus zum Gegner: Das Bild ist etwas alt, die Bewegung wird weitergedacht.
  // Ist er weg, bleibt das Fadenkreuz auf der Ecke, hinter der er verschwunden ist. Durch die Wand mitgezogen wird nie.
  track(T, s, out, dt, time, see) {
    const b = this.b, me = b.me, K = b.skill.aim, W = b.env.weapons[me.slot ?? 0], g = this.goal, P = this.seen;
    const eye = s.y + eyeOf(me), scoped = W?.scope ? me.ads ?? 0 : 0;
    let tx = T.x, ty = T.y, tz = T.z, vx = 0, vy = 0, vz = 0, h = M.tall, q = 1, low = false;
    if (see && b.tracks.at(T.id, time - K.latency, P)) {
      vx = P.vx; vy = P.vy; vz = P.vz; h = P.h;
      const rx = P.x - s.x, rz = P.z - s.z, rl = hyp2(rx, rz) || 1, side = (rz * vx - rx * vz) / rl; // Tempo quer zum Blick
      if (this.fresh) { this.fresh = false; this.trust = 1; this.ax = P.x; this.az = P.z; this.mx = this.lx = vx; this.mz = this.lz = vz; this.floorT = 0; }
      // Haken geschlagen: hinterher, oder in die Mitte halten und ihn durchs Fadenkreuz laufen lassen?
      if (side * this.way < -3) this.chase = b.rng.chance(K.chase);
      if (Math.abs(side) > 3) this.way = Math.sign(side);
      this.trust *= Math.exp(-Math.abs(rz * (vx - this.lx) - rx * (vz - this.lz)) / rl / 16); this.lx = vx; this.lz = vz;
      this.trust = 1 - (1 - this.trust) * Math.exp(-dt / 0.5);
      this.q += ((this.chase ? 1 : clamp01(2 * this.trust - 1)) - this.q) * Math.min(1, dt * 14); q = this.q;
      // Das Tempo wird nie ganz richtig geschätzt, und je schneller jemand ist, desto schlechter: Dann liegt der Vorhalt daneben.
      const v = hyp2(vx, vz), f = Math.max(0, 1 + this.aim.ny * K.blur * (1 + scoped * K.scoped) * v / M.run); vx *= f; vz *= f;
      // Mitte seiner Bewegung: läuft mit seinem Durchschnittstempo mit, bei ständigem Hin und Her steht sie still
      const air = Math.abs(P.vy) > 1, L = (time - P.t) * K.predict * q, a = 1 - Math.exp(-dt / 0.4);
      this.mx += (P.vx - this.mx) * a; this.mz += (P.vz - this.mz) * a;
      this.ax += this.mx * dt + (P.x - this.ax) * a; this.az += this.mz * dt + (P.z - this.az) * a;
      const lag = scoped * K.trail; // Im Zielfernrohr hängt man einem Querläufer hinterher, je schneller er ist, desto weiter
      tx = lerp(this.ax, P.x + vx * L, q) - P.vx * lag; tz = lerp(this.az, P.z + vz * L, q) - P.vz * lag; ty = P.y + (air ? vy * L - M.gravity * L * L / 2 : 0);
      if (W?.rocket) { // Vorhalt. Wer Haken schlägt, ist in einer Flugzeit eher wieder in der Mitte.
        const l = hyp3(tx - s.x, ty - s.y, tz - s.z) / W.rocket.v * K.predict, k = this.trust;
        tx = lerp(this.ax, tx, k) + vx * l * k; tz = lerp(this.az, tz, k) + vz * l * k;
        if (time >= this.floorT) { this.floorT = time + 0.15; const t = b.world.ray(tx, ty + 0.5, tz, 0, -1, 0, 9).t; this.floor = t < 9 ? ty + 0.5 - t : -99; }
        // Auf den Boden unter ihm: Der Knall trifft auch, wer gerade hüpft. Fliegt er höher, muss sie ihn selbst treffen.
        if (air) ty = Math.max(Math.min(this.floor, ty), ty + vy * l - M.gravity * l * l / 2);
        low = s.y > this.floor - 1 && ty < this.floor + 2;
        if (low && time >= this.feetT) { // Kommt sie dort überhaupt an? Hinter einer Kante oder Mauer sind die Füße verdeckt, dann auf den Bauch.
          const ax = tx - s.x, ay = this.floor + 0.15 - eye, az = tz - s.z, l = hyp3(ax, ay, az) || 1;
          this.feetT = time + 0.1; this.feet = b.world.ray(s.x, eye, s.z, ax / l, ay / l, az / l, l).t > l - 1.6;
        }
        low = low && this.feet;
        if (low) ty = this.floor;
      }
    }
    // Weg ist er: nicht durch die Wand starren, sondern auf die Kante, hinter der er wieder auftauchen muss
    if (!see && time - T.lastT > 0.15) {
      const dx = tx - s.x, dz = tz - s.z, d = hyp2(dx, dz) || 1, a = this.corner(s, eye, tx, ty + 1.3, tz, dz * T.vx - dx * T.vz, time);
      if (a === a) { tx = s.x - Math.sin(a) * d; tz = s.z - Math.cos(a) * d; }
      else if (hyp2(s.vx, s.vz) > 3) { tx = s.x + s.vx; tz = s.z + s.vz; ty = s.y + 0.3; } // nirgends eine Kante: dorthin schauen, wo es langgeht
    }
    if (!see && T.fall) vy = T.vy;
    const d = hyp3(tx - s.x, ty - s.y, tz - s.z) || 0.1, small = h < M.tall;
    const head = (this.headshot && T.head && !W?.rocket) || (T.head && !T.body);
    const aimY = low ? 0.15 : head ? (small ? HIT.headLow : HIT.headY) + HIT.headR * (this.skull - 1) : (small ? 0.4 : 1.02 + K.neck) + this.high; // ein großer Kopf wächst vom Hals nach oben (headOf in js/hit.js)
    this.angles(g, s, tx - s.x, ty + aimY - eye, tz - s.z, vx, vy, vz, q);
    g.dist = d; g.width = 2 * Math.atan((head ? HIT.headR * this.skull : HIT.bodyR) * this.size / d);
    g.fine = lerp(1, W?.zoom ?? 1, me.ads ?? 0);
    this.aim.track(dt, time, b.yaw, b.pitch, g, out);
    // So weit liegt das Fadenkreuz aus Sicht des Bots daneben
    this.off = hyp2(wrap(out.yaw + (me.w?.ky ?? 0) - g.yaw) * Math.cos(out.pitch), out.pitch + (me.w?.kp ?? 0) - g.pitch);
  }

  // Wo kommt einer hinter der Wand hervor? Von der gemerkten Stelle aus fächern Strahlen nach beiden Seiten auf, bis einer vorbeikommt.
  // side: zu welcher Seite er wollte (Vorzeichen, 0 = keine Ahnung, dann zählt der eigene Weg). Zwei Strahlen pro Tick, alle 0,2 s von vorn,
  // weil sich die Kante mit jedem Schritt verschiebt. Gibt den Blickwinkel zurück, NaN = nirgends etwas frei.
  corner(s, eye, x, y, z, side, time) {
    const dx = x - s.x, dz = z - s.z, d = hyp2(dx, dz) || 1, a = yawTo(dx, dz);
    if (hyp2(x - this.fanX, z - this.fanZ) > 1.5) { this.fanX = x; this.fanZ = z; this.fanOff = 0; this.fanK = 0; this.fanT = 0; }
    if (d < 3 || time < this.fanT) return a + this.fanOff;
    if (Math.abs(side) < 2 * d) side = hyp2(s.vx, s.vz) > 3 ? wrap(yawTo(s.vx, s.vz) - a) : 1;
    const W = this.b.world, p = Math.atan2(y - eye, d), cp = Math.cos(p), far = Math.max(d * 0.85, d - 3) / cp, k = this.fanK, S = side < 0 ? -1 : 1;
    const open = (b) => W.ray(s.x, eye, s.z, -Math.sin(b) * cp, Math.sin(p), -Math.cos(b) * cp, far + 0.5).t >= far;
    const w = k * 0.075, off = open(a + S * w) ? S * (k ? w + 0.02 : 0) : k > 2 && open(a - S * (w - 0.15)) ? -S * (w - 0.13) : k > 18 ? NaN : null; // bis 80 Grad zur Seite, vor einer breiten Wand liegt die Kante weit außen
    if (off === null) this.fanK++; else { this.fanOff = off; this.fanK = 0; this.fanT = time + 0.2; }
    return a + this.fanOff;
  }

  // Zu einem Punkt schauen, an dem gerade niemand im Visier ist. Springt der Punkt, dauert es einen Moment, bis die Hand reagiert.
  watch(w, s, out, dt, time) {
    const b = this.b, g = this.goal;
    if (hyp2(w.x - this.wx, w.z - this.wz) > 3) {
      if (time > this.lookT + 0.1 && w !== this.glance) this.lookT = time + b.skill.aim.reaction * b.rng.range(0.5, 1.1);
      this.wx = w.x; this.wz = w.z;
    }
    if (time < this.lookT) { this.aim.coast(dt, time, b.yaw, b.pitch, out); return; }
    let dx = w.x - s.x, dz = w.z - s.z;
    if (w !== this.glance) {
      let a = this.corner(s, s.y + eyeOf(b.me), w.x, w.y + 1.3, w.z, 0, time);
      if (a !== a && hyp2(s.vx, s.vz) > 3) a = yawTo(s.vx, s.vz); // kein Loch in der Wand: dorthin schauen, wo es langgeht
      if (a === a) { const d = hyp2(dx, dz); dx = -Math.sin(a) * d; dz = -Math.cos(a) * d; }
    }
    this.angles(g, s, dx, w.y + 1.3 - s.y - eyeOf(b.me), dz, 0, 0, 0);
    g.width = 0.07;
    this.aim.look(dt, time, b.yaw, b.pitch, g, out, time - (w.hurtT ?? -9) < 1.5 ? 1 : 0);
  }

  // Umsehen beim Herumlaufen. glance ist ein Punkt oder null. brain.js reicht ihn als bot.watch durch, wenn sonst nichts anliegt.
  around(s, time) {
    const b = this.b, K = b.skill.sense, r = b.rng;
    if (!b.target && time > this.formT) { rollForm(b.skill, r); this.formT = time + r.range(8, 16); }
    if (this.glance && (time > this.glEnd || b.target)) this.glance = null;
    if (this.glance || b.target || b.watch || time < this.glT) return;
    this.glT = time + 0.1;
    const v = hyp2(s.vx, s.vz), yaw = v > 3 ? yawTo(s.vx, s.vz) : b.yaw;
    // Da war was? Kurz hinschauen
    let loud = null;
    for (const c of b.senses.list.values()) if (c.heardT > this.heardT && !c.spotted && time - c.heardT > 0.12 && (!loud || c.dist < loud.dist)) loud = c;
    if (loud) {
      this.heardT = time + r.range(1.5, 4);
      const a = yawTo(loud.x - s.x, loud.z - s.z);
      if (Math.abs(wrap(a - b.yaw)) > 0.5 && loud.dist < 45 && r.chance(0.2 + 0.6 * K.scan)) return this.peek(s, a, time, r.range(0.6, 0.95));
    }
    if (time < this.glNext) return;
    // Seitlich geht etwas auf: Kreuzung, Tor, Lücke zwischen Containern. Pro Durchgang nur eine Seite, das kostet einen Strahl.
    this.glSide = -this.glSide;
    const a = yaw + this.glSide * 1.2, L = Math.min(40, b.world.ray(s.x, s.y + 1.5, s.z, -Math.sin(a), 0, -Math.cos(a), 40, true).t), was = this.glSide > 0 ? this.openL : this.openR;
    if (this.glSide > 0) this.openL = L; else this.openR = L;
    if (L > 11 && was < 7) {
      if (r.chance(K.scan * 0.8)) this.peek(s, a, time, r.range(0.5, 0.8)); else this.glNext = time + 0.8;
    } else if (r.chance(K.scan * 0.012)) this.peek(s, yaw + r.sign() * r.range(1.6, 2.6), time, r.range(0.65, 0.95)); // ab und zu nach hinten
  }
  peek(s, yaw, time, secs) {
    const p = this.spot;
    p.x = s.x - Math.sin(yaw) * 30; p.z = s.z - Math.cos(yaw) * 30; p.y = s.y;
    this.glance = p; this.glEnd = time + secs; this.glNext = time + secs + this.b.rng.range(3, 9) / (0.4 + this.b.skill.sense.scan);
  }

  /* ---------------------------------------------------------------- Abzug */
  trigger(T, s, out, time, dt, see) {
    const b = this.b, me = b.me, K = b.skill.aim, W = b.env.weapons[me.slot ?? 0], w = me.w, r = b.rng, tac = b.skill.sense.tactics;
    if (!W) return;
    b.senses.view = W.scope ? lerp(1, 0.32, me.ads ?? 0) : 1;
    const ammo = W.mag ? w?.ammo?.[me.slot] ?? W.mag : 1, age = T ? time - T.lastT : 99, idle = age > 1, i = me.slot;
    if (i === this.slot && ammo < this.ammo) this.fired(W, T, idle);
    if (T?.vis && T.id === this.hpId && T.f.hp < this.hp && time - this.firedT < 0.4) this.hitT = time; // Trefferanzeige: es läuft gerade
    this.hp = T?.f.hp ?? 0; this.hpId = T?.id ?? -1;
    this.ammo = ammo; this.slot = i;

    if (time >= this.chooseT || this.combo >= 0) { this.chooseT = time + (idle ? 0.5 : 0.2) * r.range(0.8, 1.2); this.want = this.choose(T, idle, W, ammo, time); }
    if (this.want >= 0 && !this.may(this.want)) this.want = -1;
    if (this.want >= 0 && this.want !== i) { out.slot = this.want; this.swapT = time; this.on = false; this.since = -1; this.hold = 0; return; }
    if (idle || time < T.reactT) {
      // Der Finger löst sich nicht im selben Moment, in dem der Gegner umfällt
      if (this.on && i === AR && time < this.after) out.fire = true; else this.on = false;
      this.since = -1; this.hold = 0; this.scopeT = 0;
      if (idle && W.mag && !w?.rel && !this.on && ammo < W.mag * (T || b.mode === 'hunt' ? 0.3 : 0.35 + 0.5 * tac)) out.reload = true;
      return;
    }
    this.after = time + r.range(0.03, 0.16);

    const d = this.goal.dist, half = this.goal.width / 2, can = time >= (w?.next?.[i] ?? 0) && time >= (w?.ready ?? 0) && (!w?.rel || (this.single && W.shell > 0 && ammo > 0)); // eine Patrone reicht, das Laden bricht der Klick ab
    if (i === AR) { this.far = d > (this.single ? 14 : this.far ? 23 : 28) && b.skill.traits.aim > 0.3 && !this.fast; out.ads = this.far && T.sure && age < 0.5; }
    // Trifft der Sniper auch aus der Hüfte genau (Spielart „Nur Sniper“), schaut nur noch durchs Zielfernrohr, wem das Ziel zu klein ist. Anfänger fast immer.
    if (W.scope) { this.hip = me.exact ? d < this.reach - (me.ads > 0.3 ? 5 : 0) : this.noscope && d < 9; out.ads = T.sure && !this.hip; }
    // Verschwindet der Gegner, geht das Dauerfeuer noch einen Moment weiter. Spawnschutz erkennt man am Leuchten.
    const shield = T.f.protect > time && b.skill.traits.sense > 0.25;
    if (!(see || (i === AR && this.on && age < K.suppress)) || shield) { this.on = false; this.since = -1; this.hold = 0; if (this.scopeT && age > 0.4) this.scopeT = 0; return; }
    if (W.melee) { out.fire = d < W.range + 0.25 && this.off < 0.7; return; }
    if (d > W.range * 0.95 || (i === SHOTGUN && d > (this.single ? 30 : 18)) || (W.rocket && this.harm && d < 3.6 && me.hp < 70)) { this.on = false; return; }
    if (!this.muzzle(s, out, time, d, W)) { this.on = false; this.since = -1; return; }

    // Vom ersten Blick bis zum Abzug braucht jeder seine Zeit, auch wenn das Fadenkreuz zufällig schon passt
    // und das gilt auch, wenn er ihn schon gehört hat. Unter 0,2 s schafft das kaum ein Mensch, also auch kein Bot.
    if (time < (T.since - T.goneT > 0.4 ? T.since : T.firstT) + Math.max(0.2, 0.15 + K.reaction * 0.25)) { this.since = -1; return; }
    if (W.scope) return this.scope(out, time, dt, d, half, can);
    // Wer lange nicht abdrücken konnte, wird ungeduldig und hält gröber drauf
    const rush = 1 + clamp01((time - Math.max(T.reactT, this.pause) - K.flickA * 3) * K.rush) * 3;
    const tol = (W.rocket ? Math.max(half * 1.4, 0.045) : i === SHOTGUN ? half * 0.9 + lerp(0.035, 0, b.skill.traits.aim) : half * K.tol + 0.004) * rush, ok = this.off < tol;
    if (i !== AR || this.single) { // Einzelne Schüsse: erst draufhalten, dann abdrücken. Anfänger brauchen danach einen Moment.
      if (!ok || !can || time < this.pause) this.since = -1;
      else if (this.since < 0) this.since = time + K.click * r.range(0.6, 1.6);
      if (this.since >= 0 && time >= this.since) { out.fire = true; this.since = -1; this.pause = time + W.rate + K.between * r.range(0.5, 1.5); }
      return;
    }
    if (!this.on) {
      if (!ok) this.since = -1;
      else if (time >= this.pause && this.since < 0) this.since = time + K.click * r.range(0.7, 1.5);
      if (this.since >= 0 && time >= this.since) {
        this.on = true; this.since = -1; this.lost = 0;
        // Weit weg kurze Stöße, nah dran durchziehen
        this.stop = time + (d > 34 ? r.range(0.25, 0.5) * K.spray : d > 18 ? r.range(0.45, 0.95) * K.spray : r.range(1.2, 2.6) * K.burst);
      }
    }
    if (this.on) {
      out.fire = true;
      this.lost = this.off > half * 3 + 0.08 ? this.lost + 1 : 0;
      if (time > this.stop || this.lost > 26) { this.on = false; this.pause = time + (d > 18 ? r.range(0.16, 0.36) / K.spray : r.range(0.05, 0.2) / K.burst); }
    }
  }

  // Zielfernrohr: erst ruhig werden, dann abdrücken. Der Moment ist für den anderen zu sehen und gibt ihm Zeit.
  scope(out, time, dt, d, half, can) {
    const b = this.b, K = b.skill.aim, me = b.me, r = b.rng;
    if (this.hip) { // aus der Hüfte. Trifft das genau, hält er gröber drauf und drückt auch mal zu früh ab, ohne Vergrößerung verreißt der Klick doppelt so weit
      const E = me.exact;
      if (!can || this.off > half * (E ? this.hasty || K.tol * 1.3 : 0.8)) this.since = -1; else if (this.since < 0) this.since = time + K.click * r.range(1, 2.5);
      if (!(this.since >= 0 && time >= this.since)) return;
      out.fire = out.fireTap = true; this.since = -1;
      if (E) { out.yaw += r.gauss(0, K.yank * 2); out.pitch += r.gauss(0, K.yank * 1.4); this.hasty = r.chance(K.hasty) ? r.range(1.2, 2.4) : 0; }
      return;
    }
    if (!(me.ads > 0.9)) { this.hold = 0; this.scopeT = time; return; }
    const late = clamp01((time - this.scopeT - K.settle * 1.8) * 0.8), k = this.quick ? 0.4 : this.settle;
    if (this.off < Math.min(half * (this.hasty || K.tol * (0.85 + late * 1.6)), half + 0.025)) this.hold += dt; else this.hold = Math.max(0, this.hold - dt * 1.5);
    if (!can || this.hold < (this.hasty ? 0.01 : K.settle * k) || time - Math.max(this.scopeT, this.hasty ? b.target.reactT : 0) < K.glint * k) return;
    out.fire = out.fireTap = true; this.hold = 0; this.settle = r.range(0.75, 1.35);
    out.yaw += r.gauss(0, K.yank); out.pitch += r.gauss(0, K.yank * 0.7); // der Klick verreißt die Maus
    this.hasty = r.chance(K.hasty) ? r.range(1.2, 2.4) : 0; // der nächste schon, wenn das Fadenkreuz erst in der Nähe ist
  }

  // Ist die Mündung frei? Nicht in die eigene Deckung schießen, mit der Rakete erst recht nicht.
  muzzle(s, out, time, d, W) {
    if (time < this.freeT) return this.free;
    this.freeT = time + 0.05;
    const me = this.b.me, yaw = out.yaw + (me.w?.ky ?? 0), p = out.pitch + (me.w?.kp ?? 0), cp = Math.cos(p), near = W.rocket && this.harm ? 5.5 : 2.2;
    if (d < near) return this.free = true;
    const H = this.b.world.ray(s.x, s.y + eyeOf(me), s.z, -Math.sin(yaw) * cp, Math.sin(p), -Math.cos(yaw) * cp, near);
    return this.free = !(H.t < Math.min(near, d - 1));
  }

  // Gerade geschossen: Könner nutzen die Ladezeit für die nächste Waffe, statt zu warten
  fired(W, T, idle) {
    const b = this.b, r = b.rng, tac = b.skill.sense.tactics, d = T?.dist ?? 99;
    this.headshot = r.chance(0.15) ? this.atHead() : this.headshot; this.firedT = b.time;
    if (this.single) this.chooseT = b.time + lerp(0.45, 0.05, tac); // leer: gleich die nächste geladene Waffe
    if (idle || !T?.vis) return;
    if ((W.rocket && d < 28 && r.chance(remap(tac, 0.45, 0.95, 0, this.main === ROCKET ? 0.25 : 0.8))) || (W.scope && d < 20 && r.chance(remap(tac, 0.5, 0.95, 0, 0.6)))) this.combo = d < 7 ? SHOTGUN : AR;
    else if (W.slot === SHOTGUN && this.main !== SHOTGUN && d < 12 && r.chance(remap(tac, 0.7, 0.95, 0, 0.35))) this.combo = AR;
  }

  // Welche Waffe passt? Die Lieblingswaffe, solange sie zur Entfernung taugt, sonst die beste andere. Gewechselt wird selten,
  // außer die Waffe taugt gerade gar nichts.
  choose(T, idle, W, ammo, time) {
    const b = this.b, me = b.me, s = me.s, w = me.w, aim = b.skill.traits.aim, tac = b.skill.sense.tactics, c = this.combo, want = b.style.want, i = me.slot;
    this.combo = -1;
    if (!this.may(this.main)) this.main = this.favorite(b.rng);
    if (c >= 0 && !idle && this.may(c) && (w?.ammo?.[c] ?? 9) > 3) return c;
    if (idle && w?.rel && !(this.single && W.shell && ammo > 0)) return i;
    const calm = idle && !(T && time - T.lastT < 2); // eben noch einer da? Dann bleibt die Waffe, die zu seiner Entfernung passt
    // Ein Schuss je Magazin: In Ruhe lädt ein guter Spieler eine Waffe nach der anderen, dann hat er beim nächsten Gegner mehrere Versuche
    if (calm && this.single && tac > 0.35) for (const V of ammo > 0 ? b.env.weapons : []) if (V.mag && this.may(V.slot) && (w?.ammo?.[V.slot] ?? 1) <= 0 && time - this.swapT > 0.5) return V.slot;
    let d = calm ? 40 : T.dist, away = 0, mob = 0, sneak = false;
    if (!idle) {
      // Bis die neue Waffe oben ist, sind beide schon woanders
      const dx = T.x - s.x, dz = T.z - s.z, f = hyp2(dx, dz) || 1;
      away = ((T.vx - s.vx) * dx + (T.vz - s.vz) * dz) / f; d = clamp(T.dist + away * 0.3, T.dist * 0.5, T.dist * 1.5);
      // Der Gegner ahnt nichts und läuft nicht davon: frech von hinten mit der Rohrzange
      sneak = this.may(MELEE) && T.vis && this.behind(T) && time - T.hurtT > 2 && (i === MELEE ? T.dist < 14 : this.cheeky && T.dist < 12 && away < 2);
      if (T.dist < 40) for (const o of b.senses.list.values()) if (o !== T && o.vis && o.spotted && hyp2(o.x - T.x, o.z - T.z) < 6) mob++;
    }
    const empty = W.mag > 0 && ammo <= 0, bad = (empty && tac > 0.35) || d > W.range * 0.95 || (i === SHOTGUN && d > lerp(20, 42, b.style.near)) || (i === MELEE && !sneak && d > 4);
    // Sieht er mich noch nicht, wird mit der Lieblingswaffe weiter angelaufen, statt sie nach einer halben Sekunde wieder wegzustecken
    if (!idle && !empty && !sneak && i === this.main && i !== MELEE && d < lerp(40, 20, b.skill.top) && time - T.hurtT > 2 && T.vis && !looksAt(T.f, s.x, s.z, 0.6)) return i;
    // Von weitem eröffnet, jetzt nah genug: Zurück zur Lieblingswaffe geht schneller als weg von ihr
    const home = !idle && i !== this.main && away < 3 && FIT[this.main](d, aim, b.style.near) > 1.3;
    if (time - this.swapT < (bad || sneak ? 0.35 : idle ? (i === this.main ? 4 : 3) : home ? 1.4 : 2.5) || (!bad && !sneak && time - this.hitT < 0.4)) return i; // wer gerade trifft, wechselt nicht
    if (sneak) return MELEE;
    let best = i, top = -1;
    for (const V of b.env.weapons) {
      const k = V.slot;
      if (!this.may(k)) continue;
      // Ohne Gegner trägt er seine Lieblingswaffe, auf dem Ausguck die weiteste
      // Zurück zu ihr geht es erst, wenn der Gegner richtig nah genug ist, sonst wechselt er an der Grenze hin und her
      const fit = calm && !b.brain.post?.t ? 1 : V.rocket && !this.harm ? remap(d, 14, 40, 1.9, 0.5) : (this.single ? FIT1 : FIT)[k](d, aim, b.style.near);
      let v = (want[k] ?? 0.5) * this.taste[k] * fit * (k === this.main && (k === i || fit > 0.8) ? LOVE : 1);
      if (V.scope && !idle) v *= lerp(0.6, 0.95, aim) * (time - T.hurtT < 1.2 ? lerp(0.35, 1, aim) : 1); // unter Beschuss greift nur ein Könner noch zum Sniper
      if (V.scope && this.fast) v *= 0.2; // durchs Zielfernrohr ist man langsam, da kommt kein Schaden an
      if (V.rocket) v *= (1 + 0.5 * Math.min(2, mob)) * (this.harm && me.hp < 40 && d < 5 ? 0.3 : 1);
      if (V.melee && idle) v = 0;
      if (V.mag && (w?.ammo?.[k] ?? 1) <= 0) v *= idle ? 0.8 : this.single ? 0.04 : 0.2;
      if (k === i && !bad) v *= idle || home ? 1.2 : KEEP;
      if (v > top) { top = v; best = k; }
    }
    return best;
  }
  behind(T) { const s = this.b.me.s, y = T.f.yaw ?? 0; return (T.x - s.x) * -Math.sin(y) + (T.z - s.z) * -Math.cos(y) > 0.55 * hyp2(T.x - s.x, T.z - s.z); }
}
