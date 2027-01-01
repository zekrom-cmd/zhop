// Beine im Kampf. Der Blick gehört den Händen (Gegner), hier entstehen nur W/A/S/D, Leertaste und Slide.
// Gekämpft wird in Zügen: ein Strafe, ein Hop, ein Slide, ein Satz nach vorn, eine Runde Deckung. Nach jedem Zug wird neu entschieden,
// was zu Gegner, Waffe, Gelände, Können und Charakter passt. Ohne Ziel hält fight.js den Bot in seiner Deckung (hold).
import { M } from '../../js/move.js';
import { clamp, clamp01, hyp2, yawTo } from './core.js';
import { PLAIN, looksAt, mindFor } from './tactics.js';

const STAND = 0, STRAFE = 1, HOP = 2, SLIDE = 3, RUSH = 4, PEEK = 5;
const KIND = ['steht', 'strafe', 'hop', 'slide', 'ran', 'deckung'];
const COMBO = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [0, 0]];

export class Fight {
  constructor(bot) { this.b = bot; this.P = mindFor(bot.style, bot.rng); this.w = [0, 0, 0, 0, 0, 0]; this.trail = []; this.k = { f: 0, r: 0 }; this.V = { x: 0, z: 0 }; this.lit = { x: 0, z: 0, t: -9 }; this.fresh(); this.reset(); }
  // Neues Leben oder neue Runde (da kann die Uhr zurückspringen): keine Taste gedrückt, keine Spur von vorhin
  fresh() { this.trail.length = 0; this.trailT = 0; this.kf = this.kr = 0; this.keyT = 0; this.stuckT = this.goT = -9; }
  reset() {
    this.m = null; this.cover = null; this.lit.t = -9; this.anchor = null; this.at = null; this.stepT = 0;
    this.side = this.b.rng.sign(); this.flew = false; this.ok = true; this.lost = false; this.way = null; this.landT = 0; this.checkT = 0;
    this.hopErr = 0; this.waiting = false; this.rest = false; this.downT = 0; this.noPeek = 0; this.brinkT = 0; this.airT = 0; this.edge = false; this.dx = 0; this.dz = 0;
  }
  get kind() { return this.m ? KIND[this.m.kind] : ''; }
  get peeking() { return this.m?.kind === PEEK; }

  // Finger: Eine Taste bleibt mindestens knapp eine Zehntelsekunde unten, außer es geht ums Überleben.
  press(out, f, r, time, now = false) {
    if ((f !== this.kf || r !== this.kr) && (now || time >= this.keyT)) { this.kf = f; this.kr = r; this.keyT = time + 0.15 - 0.06 * this.b.skill.traits.move; this.downT = time; }
    out.f = this.kf; out.r = this.kr;
  }
  go(out, x, z, time, now) { const k = this.k; this.b.motor.keys(k, this.b.yaw, x, z); this.press(out, k.f, k.r, time, now); }

  // Eine Stelle ansteuern und dort stehen. Es zählt, wo er ohne Tasten zum Stehen käme, nicht wo er gerade ist: sonst kreist er mit Schwung um sie herum.
  reach(s, out, dx, dz, time) {
    dx -= s.vx * 0.115; dz -= s.vz * 0.115;
    this.rest = hyp2(dx, dz) < (this.rest ? 0.65 : 0.35);
    if (!this.rest) this.go(out, dx, dz, time);
    else this.press(out, 0, 0, time, time - this.downT > 0.05); // auch ein kurzer Tipper dauert
  }

  // Eigene Spur: Wo ich gerade herkam, ist nach dem ersten Blickkontakt meist die nächste Deckung.
  track(s, time) {
    if (!s.ground || time < this.trailT) return;
    this.trailT = time + 0.12;
    const T = this.trail;
    if (T.length > 13) T.shift();
    T.push({ x: s.x, y: s.y, z: s.z, t: time });
  }

  move(s, out, time, dt) {
    const b = this.b, T = b.target, c = b.motor.here(s);
    b.motor.time = time; this.waiting = false;
    if (hyp2(s.vx, s.vz) > 1.2) this.goT = time;
    if (b.motor.tricks.busy) return b.motor.travel(s, out, b.yaw, dt, false, b.skill.move.turn); // Rettung läuft (siehe air)
    if (c < 0) return;
    if (!s.ground) return this.air(s, out, time, T, dt);
    if (!T) return this.hold(s, out, time, c);
    this.anchor = null;
    const landed = this.flew; this.flew = false;
    if (T.vis) { this.lit.x = s.x; this.lit.z = s.z; this.lit.t = time; }
    let m = this.m;
    if (m && m.kind === STRAFE && T.hurtT > m.t0 + 0.05 && !m.hit) { m.hit = true; if (b.rng.chance(b.skill.traits.move * 0.8)) m.end = Math.min(m.end, time + b.rng.range(0.06, 0.2)); }
    const D = this.duck(s, time);
    if (D || !m || time >= m.end || (landed && m.kind === HOP) || this.blocked(s, c, T, time)) { this.choose(s, c, T, time, landed, D); m = this.m; }
    if (this.brink(s, c, out, time) || !m) return;
    if (m.kind === STAND) { this.waiting = true; return this.press(out, 0, 0, time); }
    if (m.kind === PEEK) return this.peek(s, out, T, time);
    this.steer(s, T);
    this.go(out, this.dx, this.dz, time);
    const v = hyp2(s.vx, s.vz);
    if (m.kind === SLIDE) {
      if (time < m.slideEnd) out.slide = true;
      else if (m.jump) { if (this.sound(s)) this.tap(s, out); m.end = 0; }
    } else if (m.hop) {
      // Erst Richtung aufnehmen, dann abspringen. Direkt nach der Landung zählt das Timing für den perfekten Hop.
      const go = m.now || (s.vx * this.dx + s.vz * this.dz) > Math.min(7, v * 0.75) || time - m.t0 > 0.3;
      if (go && time - s.landT >= this.hopErr) {
        if (!this.sound(s)) { m.end = 0; m.hop = false; return; } // so endet der Sprung im Wasser
        if (v > 5 && time - m.t0 < 0.35 && this.room(s, s.vx, s.vz, 0.28) < 1) return; // Wand voraus: erst am Boden herumziehen
        if (m.boost && v > 5.5 && v < 16.5 && s.time - s.slideT > 1.02) out.slide = true;
        this.tap(s, out);
      }
    }
  }
  tap(s, out) { this.b.motor.tap(out, s); const K = this.b.skill.move, r = this.b.rng; this.hopErr = r.chance(K.hopMiss) ? r.range(0.12, 0.3) : Math.abs(r.gauss(0, K.hopError)); }

  // Wie viel vom Weg der nächsten t Sekunden ist frei? 1 = alles
  room(s, vx, vz, t, up = 0.5) { return this.b.world.box(s.x, s.y + 0.4, s.z, vx * t, up, vz * t, M.r, Math.min(s.h, M.tall) - 0.2).t; }
  // Landet ein Sprung mit dem jetzigen Schwung auf festem Boden?
  sound(s) { return this.b.motor.dry(s, true); }
  // Taugt diese Zelle zum Landen, oder rutscht er von dort mit seinem Schwung gleich weiter ins Wasser?
  firm(q, vx, vz) {
    const nav = this.b.nav;
    return q >= 0 && nav.comp[nav.own[q]] === nav.mainPart && !this.b.motor.slips(q, nav.X(q), nav.y[q], nav.Z(q), vx, vz, 0);
  }
  // Der Schwung trägt über die Kante ins Wasser: gegenhalten, bevor es zu spät ist
  brink(s, c, out, time) {
    if (time >= this.brinkT) { this.brinkT = time + 0.02; this.edge = this.b.motor.slips(c, s.x, s.y, s.z, s.vx, s.vz, 0); }
    if (!this.edge) return false;
    this.go(out, -s.vx, -s.vz, time, true);
    if (this.m) this.m.end = 0;
    return true;
  }
  // Laufrichtung des Zuges: quer und längs zum Gegner gemischt, dreht sich also mit ihm mit
  steer(s, T) {
    if (!T) return; // Ziel weg, während wir noch fliegen: Richtung behalten
    const m = this.m, dx = T.x - s.x, dz = T.z - s.z, d = hyp2(dx, dz) || 1, ux = dx / d, uz = dz / d;
    this.dx = ux * m.rad - uz * m.lat; this.dz = uz * m.rad + ux * m.lat;
  }

  // Steht der Gegner nah am Wasser: Von hier aus flöge er hinein (bis 1) oder zurück aufs Land (bis -1)?
  shore(T, x, z, d) {
    const nav = this.b.nav, w = nav.legs?.wet, c = w && T.vis && d < 30 ? nav.cellAt(T.x, T.y + 0.1, T.z, 1.5, 3) : -1;
    if (c < 0 || w[c] > 9) return 0;
    if (this.sea?.c !== c) { // wohin geht es dort am schnellsten ins Wasser?
      let sx = 0, sz = 0;
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, q = nav.walkLine(c, T.x + Math.cos(a) * 1.6, T.z + Math.sin(a) * 1.6), v = q < 0 ? (nav.drop[c] < 4 ? 3 : 0) : w[c] - w[q]; sx += Math.cos(a) * v; sz += Math.sin(a) * v; }
      const l = hyp2(sx, sz) || 1; this.sea = { c, x: sx / l, z: sz / l };
    }
    const dx = T.x - x, dz = T.z - z, l = hyp2(dx, dz) || 1;
    return (dx * this.sea.x + dz * this.sea.z) / l * 1.5;
  }
  // Wie nah liegt diese Zelle am Wasser? 0 = weiter als 5 m, 1 = an der Kante
  brim(q) { const w = this.b.nav.legs?.wet; return w ? clamp01(1 - w[q] / 10) : 0; }
  // Wand, Kante oder Wasser im Weg?
  blocked(s, c, T, time) {
    const m = this.m;
    if (time < this.checkT || time - m.t0 < 0.07 || m.kind === STAND || m.kind === PEEK) return false;
    this.checkT = time + 0.04;
    this.steer(s, T);
    const nav = this.b.nav, l = clamp(hyp2(s.vx, s.vz) * 0.15, 0.9, 2), q = nav.walkLine(c, s.x + this.dx * l, s.z + this.dz * l);
    return m.drop ? q < 0 && this.fall(s, c, this.dx, this.dz) < 0 : q < 0 || nav.drop[q] === 0;
  }
  // Geht es in dieser Richtung nur ein Stück runter und unten weiter? Dann ist die Kante kein Hindernis. Gibt die Zelle zurück, auf der man landet.
  fall(s, c, x, z) {
    const { nav, motor, world } = this.b;
    if (nav.drop[c] > 5) return -1;
    for (let l = 0.25, q = c; l < 2.6; l += 0.25) {
      const px = s.x + x * l, pz = s.z + z * l, w = nav.walkTo(q, px, pz);
      if (w >= 0) { q = w; continue; }
      if (nav.drop[q] > 1) return -1; // eine Wand, keine Kante
      // Auch wer langsamer ankommt als gedacht (Visier oben, gebremst), darf nicht in der Lücke davor verschwinden
      const v = clamp(s.vx * x + s.vz * z, 5, 9), e = motor.predict(px, nav.y[q], pz, x * v, 0, z * v), n = motor.predict(px, nav.y[q], pz, x * v * 0.5, 0, z * v * 0.5);
      return n >= 0 && nav.comp[nav.own[n]] === nav.mainPart && nav.y[e] > nav.y[q] - 5 && this.firm(e, x * v, z * v) && world.box(nav.X(q), nav.y[q] + 0.4, nav.Z(q), x * 1.3, 0, z * 1.3, M.r, M.tall - 0.4).t >= 1 ? e : -1;
    }
    return -1;
  }

  /* ------------------------------------------------------- Nächster Zug */
  choose(s, c, T, time, landed, D = null) {
    const b = this.b, r = b.rng, K = b.skill.move, nav = b.nav, P = this.P, me = b.me, W = b.env.weapons[me.slot ?? 0], tac = b.skill.sense.tactics, mv = b.skill.traits.move, perch = b.brain?.post?.t > 0; // perch: steht auf seinem Ausguck und will oben bleiben
    const dx = T.x - s.x, dz = T.z - s.z, d = hyp2(dx, dz) || 1, ux = dx / d, uz = dz / d, v = hyp2(s.vx, s.vz);
    const law = b.brain?.law ?? PLAIN, near = law.blast && W?.rocket; // Raketen, die ihm selbst nichts tun: ran, der Sprengkreis trifft dann immer
    const lo = near ? 1 : W?.best?.[0] ?? 5, hi = near ? 12 : Math.min(W?.best?.[1] ?? 40, 38), pull = clamp((d - lo - (hi - lo) * P.range * (law.thirst ? 0.4 : 1)) / 8, -1, 1);
    const seen = (T.vis && looksAt(T.f, s.x, s.z, 0.5)) || time - T.hurtT < 1.5; // er hat mich im Blick
    const w = this.w, slidable = v > 5.6 && s.time - s.slideT > 1.02, dry = this.dry(time) > 0.45; // kann gerade nicht schießen: dann möglichst aus dem Bild
    w[STAND] = !T.vis ? 0 : (1 - mv) ** 3 * (seen ? 0.14 : 0.32) * (d > 6 ? 1 : 0.3) + (W?.scope && !seen ? 0.5 : 0); // ohne Gegner im Bild steht man nur dumm herum
    w[STRAFE] = P.strafe * (landed && v > 11 ? 0.35 : 1) * (seen ? 1 : 0.8);
    w[HOP] = P.hop * K.jump * 3 * (seen ? 1 : 0.35) * (v > 10 ? 1.4 : 1) * (perch ? 0.5 : 1);
    w[SLIDE] = slidable ? P.slide * K.slideUse * (seen ? 1 : 0.5) : 0;
    w[RUSH] = P.rush * Math.max(0, pull) * (0.4 + 0.6 * mv);
    w[PEEK] = time > this.noPeek && d > 6 && (T.vis || time - T.lastT < 0.8) ? tac * (seen || !T.vis ? 1 : 0.5) * (dry ? 2.5 * Math.max(0.45, P.peek) : P.peek * 0.7 * (me.hp < 45 ? 1.5 : 1) * (v > 11 ? 0.4 : 1)) : 0;
    const club = !!W?.melee; // nur die Rohrzange: im Zickzack ran, so schnell es geht. Stehen und Lugen bringt ihm nichts
    if (club) { w[STAND] = w[PEEK] = 0; w[STRAFE] *= 0.4; w[HOP] = Math.max(0.5, w[HOP] * 2) * (d > 4 ? 1 : 0.3); w[SLIDE] *= 1.5; w[RUSH] = Math.max(w[RUSH], d < 5 ? 2 : 0.5); }
    if (law.on) { // Sonderschicht (tactics.js): Was die Regel belohnt, macht er öfter
      const greed = law.thirst ? 1.3 - me.hp / 100 : 0;
      if (law.thirst || law.fast || law.single) w[STAND] = 0;
      if (law.thirst) { w[PEEK] *= 0.15; w[RUSH] = Math.max(w[RUSH], greed * Math.max(0, pull)); }
      if (law.fast) { w[PEEK] = 0; w[STRAFE] *= 0.25; w[HOP] = Math.max(1, w[HOP] * 2); w[SLIDE] *= 1.6; }
      if (law.single) { w[HOP] = Math.max(1, w[HOP] * 2); w[STRAFE] *= 0.4; w[SLIDE] *= 1.5; } // ein Treffer genügt: schnell quer schützt besser als Lugen (gemessen)
      if (near) w[RUSH] = Math.max(w[RUSH], 0.7 * Math.max(0, pull));
    }
    if (this.m?.kind === STAND || time - this.goT > 0.25) w[STAND] = 0; // wer schon steht, etwa in Deckung, bleibt nicht noch länger stehen
    let kind = D ? (D.left > 0.22 && !D.turn && r.chance(0.35 + K.jump) ? HOP : STRAFE) : r.weighted(w); // umkehren geht nur am Boden
    if (kind === PEEK && !this.find(s, c, T, time)) { w[PEEK] = 0; this.noPeek = time + 0.3; kind = r.weighted(w); }
    if (kind === STAND) { this.m = { kind, t0: time, end: time + r.range(0.3, 0.8) }; return; }
    if (kind === PEEK) { this.m = { kind, t0: time, end: time + r.range(2.5, 5), C: this.cover, out: false, phaseT: time, at: 0, saw: 0, stay: 0, wait: r.range(0.1, 0.45), idle: 0, deep: 0, ammo: -1 }; this.side = -this.side; return; }

    const fly = kind === HOP || (kind === RUSH && r.chance(K.jump * 1.3)), w0 = Math.max(v, 9);
    let best = null, top = -1e9;
    const base = r.range(0, Math.PI / 6), vx = s.vx / (v || 1), vz = s.vz / (v || 1);
    for (let i = 0; i < 12; i++) {
      const a = base + i * Math.PI / 6, x = Math.cos(a), z = Math.sin(a), lat = x * -uz + z * ux, rad = x * ux + z * uz, keep = v > 4 ? x * vx + z * vz : 0;
      if ((kind === SLIDE && keep < 0.55) || (fly && !D && v > 8 && keep < 0.3) || (kind === RUSH && rad < 0.45)) continue;
      let q, drop = false, val = Math.abs(lat) * (seen ? 1.05 : 0.5) + rad * pull * (club ? 1.9 : 1.25) + (club && d > 4 && Math.sign(lat) === -this.side ? 0.5 : 0) + r.range(0, 0.85) + (D ? (x * D.x + z * D.z) * 2.5 : 0);
      if (fly) {
        q = b.motor.predict(s.x, s.y + 0.02, s.z, x * w0, M.jump, z * w0);
        if (q < 0 || nav.y[q] < s.y - 5 || !this.firm(q, x * w0, z * w0)) continue;
        const open = this.room(s, (x * w0 + s.vx) / 2, (z * w0 + s.vz) / 2, 0.4, 0.9);
        if (open < 0.35) continue;
        val -= (1 - open) * 1.6;
        val += keep * Math.min(1, v / 14) * 0.7 + clamp(nav.y[q] - s.y, -1.5, 2.7) * 0.25 * P.high - (nav.drop[q] < 1 ? 0.7 : 0) - (perch && nav.y[q] < s.y - 1.2 ? 1.5 : 0);
      } else {
        const l = kind === SLIDE ? 5 : 3;
        q = nav.walkLine(c, s.x + x * l, s.z + z * l, 0, 1);
        if (q < 0) { q = nav.walkLine(c, s.x + x * 1.6, s.z + z * 1.6); val -= 0.9; }
        if (q < 0 || nav.drop[q] < 1) { const e = this.fall(s, c, x, z); if (e >= 0) { q = e; drop = true; val += 0.3 - P.high * 1.2 - (perch ? 1.5 : 0); } else if (q < 0) continue; else val -= 0.8; }
        if (nav.wall[q] < 1) val -= 0.25;
        if (kind === STRAFE) val += (Math.sign(lat) === -this.side ? 0.55 : 0) + keep * mv * 0.5; // Seite wechseln, Könner eher im Bogen als auf dem Absatz
      }
      if (law.fast) val += keep * 1.2; // jede Kehre kostet Schaden
      if (law.shove) val += this.shore(T, nav.X(q), nav.Z(q), d) - this.brim(q) * 1.5;
      if (dry && (tac > 0.2 || law.single) && !this.shown(T, q)) val += law.single ? 1.6 : 1.4 * tac; // nachladen, wo er nicht hinsieht, am liebsten mit Schwung um die Ecke
      if (val > top) { top = val; best = { kind, lat, rad, q, x, z, drop }; }
    }
    if (!best) { this.m = null; this.side = -this.side; return this.stray(s, c, time); }
    best.hop = fly;
    this.side = Math.sign(best.lat) || 1;
    best.t0 = time;
    if (kind === SLIDE) { best.slideEnd = time + r.range(0.22, 0.6); best.end = best.slideEnd + 0.25; best.jump = r.chance(K.jump * 1.7); }
    else best.end = time + (best.hop ? 1.2 : clamp(K.dodge * r.logNormal(0.8, 0.45) * (1 + clamp01((d - 14) / 26)), 0.16, 1.9)); // weit weg wird weiter gequert
    best.boost = r.chance(law.fast ? 1 : K.slideUse);
    if (D) { best.now = true; if (!best.hop) best.end = time + clamp(D.left, 0.2, 0.6); }
    this.m = best;
  }
  // Nichts passt (enge Ecke, schmaler Steg): irgendwohin, wo Platz ist, notfalls mit einem Satz
  stray(s, c, time) {
    const b = this.b, nav = b.nav, r = b.rng, a0 = r.range(0, 6.28), T = b.target, dx = T.x - s.x, dz = T.z - s.z, d = hyp2(dx, dz) || 1;
    for (let i = 0; i < 16; i++) {
      const a = a0 + i * Math.PI / 4, x = Math.cos(a), z = Math.sin(a), hop = i > 7;
      if (hop) { const q = b.motor.predict(s.x, s.y + 0.02, s.z, x * 7, M.jump, z * 7); if (!this.firm(q, x * 7, z * 7) || hyp2(nav.X(q) - s.x, nav.Z(q) - s.z) < 1.5) continue; }
      else if (nav.walkLine(c, s.x + x * 1.2, s.z + z * 1.2) < 0) continue;
      this.m = { kind: hop ? HOP : STRAFE, lat: (x * -dz + z * dx) / d, rad: (x * dx + z * dz) / d, t0: time, end: time + (hop ? 1 : r.range(0.15, 0.4)), hop, drop: hop };
      return;
    }
    this.m = null; this.stuckT = time; // Der Kopf schickt ihn dann auf dem normalen Weg weiter
  }

  /* --------------------------------------------------------------- Luft */
  // Geschwindigkeit nach t Sekunden mit diesen Tasten, gerechnet wie im Motor
  drift(s, f, r, yaw, t, o) {
    o.x = s.vx; o.z = s.vz;
    if (f || r) { const m = this.b.motor, sy = Math.sin(yaw), cy = Math.cos(yaw); m.numb(s, t / 2); for (let i = 0; i < 3; i++) m.push(o, sy, cy, f, r, t / 3); }
    return o;
  }
  air(s, out, time, T, dt) {
    const b = this.b, V = this.V;
    let m = this.m;
    this.flew = true;
    const view = T ? yawTo(T.x - s.x, T.z - s.z) : b.yaw, up = b.motor.slip(s, view); // view: Dorthin springt der Blick gleich, und dann wirken die Tasten anders
    if (up !== null) { b.motor.tap(out, s); this.way = up; this.ok = false; this.landT = time + 0.05; if (m) m.end = 0; } // über die Kante gerutscht
    if (time >= this.landT) {
      this.landT = time + 0.05;
      this.ok = b.motor.dry(s);
      if (!this.ok && (this.way = b.motor.ashore(s, view)) === null) this.rescue(s, b.yaw);
    }
    if (!this.ok) {
      if (this.way !== null) { b.motor.swim(s, out, b.yaw, dt, this.way); this.kf = out.f; this.kr = out.r; this.keyT = time + 0.06; return; }
      if (this.lost && b.motor.tricks.save(s, out, b.yaw, dt, false)) return; // mit Tasten allein kommt er nicht mehr an Land: Haken raus
      return this.press(out, this.save[0], this.save[1], time, true);
    }
    const D = this.duck(s, time);
    if (T && (D || !m || m.lat === undefined)) { m = this.glide(s, T, time, D); if (D) this.airT = 0; }
    if (!m || m.lat === undefined) return this.press(out, 0, 0, time);
    this.steer(s, T);
    if (time < this.airT) return this.press(out, this.kf, this.kr, time);
    this.airT = time + b.rng.range(0.13, 0.24);
    // Tasten, die die Flugbahn am besten in Richtung des Zuges biegen
    const fast = b.brain?.law?.fast;
    let top = -1e9, best = COMBO[8];
    for (const k of COMBO) {
      this.drift(s, k[0], k[1], b.yaw, 0.14, V);
      const v = V.x * this.dx + V.z * this.dz + (fast ? hyp2(V.x, V.z) * 1.5 : 0) + (k[0] === this.kf && k[1] === this.kr ? 1.1 : 0) - (1 - this.room(s, V.x, V.z, 0.3, clamp(s.vy * 0.2, -1.2, 1))) * hyp2(V.x, V.z) * 0.9;
      if (v > top) { top = v; best = k; }
    }
    this.press(out, best[0], best[1], time);
  }
  // Mitten im Flug auf einen Gegner gestoßen: Schwung behalten und in einen Bogen um ihn herum legen, dorthin, wo Platz ist
  glide(s, T, time, D = null) {
    const r = this.b.rng, v = hyp2(s.vx, s.vz), dx = T.x - s.x, dz = T.z - s.z, d = hyp2(dx, dz) || 1, ux = dx / d, uz = dz / d, w = Math.max(v, 8);
    let top = -1e9;
    for (const lat of [1, -1]) for (const rad of [-0.4, 0.4]) {
      const l = hyp2(lat, rad), x = (ux * rad - uz * lat) / l, z = (uz * rad + ux * lat) / l, q = v > 3 ? (x * s.vx + z * s.vz) / v : 0;
      const val = q * 1.2 + this.room(s, (s.vx + x * w) / 2, (s.vz + z * w) / 2, 0.35, clamp(s.vy * 0.2, -1.2, 1)) * 1.5 + r.range(0, 0.5) + (D ? (x * D.x + z * D.z) * 2.5 : 0);
      if (val > top) { top = val; this.m = { kind: HOP, lat: lat / l, rad: rad / l, t0: time, end: time + 1, hop: false }; }
    }
    return this.m;
  }
  // Diese Flugbahn endet im Wasser: die Tasten suchen, mit denen man noch auf festem Boden landet
  rescue(s, yaw) {
    const b = this.b, nav = b.nav, V = this.V, home = this.trail[this.trail.length - 1];
    let top = -1e9;
    this.lost = true;
    for (const k of COMBO) {
      this.drift(s, k[0], k[1], yaw, 0.2, V);
      const q = b.motor.predict(s.x + (s.vx + V.x) * 0.1, s.y + s.vy * 0.2 - 0.5, s.z + (s.vz + V.z) * 0.1, V.x, s.vy - 5, V.z), dry = q >= 0 && nav.comp[nav.own[q]] === nav.mainPart;
      const v = dry ? 10 + Math.min(3, nav.drop[q]) - (this.firm(q, V.x, V.z) ? 0 : 5) : home ? ((home.x - s.x) * V.x + (home.z - s.z) * V.z) * 0.05 : 0;
      if (dry) this.lost = false;
      if (v > top) { top = v; this.save = k; }
    }
  }

  /* ------------------------------------------------------------ Raketen */
  // Rakete im Anflug? env.rockets führt index.js aus dem Ereignis „shot“: { id, x, y, z, dx, dy, dz, v, t0 }. Wer den Schützen im Blick hat,
  // weicht nach seiner Reaktionszeit einmal aus, weg von der Stelle, an der sie einschlägt. Gibt { x, z, left: Sekunden bis zum Einschlag } zurück.
  duck(s, time) {
    const b = this.b, list = b.env.rockets;
    if (!list?.length) return null;
    for (const r of list) {
      if (r.id === b.id) continue;
      const by = r.by ??= new Map(), c = b.senses.list.get(r.id);
      let t = by.get(b.id);
      if (t === undefined) by.set(b.id, t = c?.vis && c.spotted && b.rng.chance(b.skill.sense.tactics * 1.15 - 0.1) ? Math.max(time, r.t0) + b.rng.logNormal(b.skill.aim.reaction, 0.2) + 0.03 : Infinity);
      if (time < t) continue;
      by.set(b.id, Infinity);
      r.far ??= Math.min(120, b.world.ray(r.x, r.y, r.z, r.dx, r.dy, r.dz, 120).t);
      const left = r.far / r.v - (time - r.t0), hx = r.x + r.dx * r.far, hy = r.y + r.dy * r.far, hz = r.z + r.dz * r.far;
      if (left < 0.08) continue;
      // Wo bin ich beim Einschlag, wenn ich so weiterlaufe? Fliegt sie vorher an mir vorbei, zählt die engste Stelle.
      const px = s.x + s.vx * left, pz = s.z + s.vz * left, k = clamp((s.x - r.x) * r.dx + (s.y + 1 - r.y) * r.dy + (s.z - r.z) * r.dz, 0, r.far);
      const nx = s.x - r.x - r.dx * k, nz = s.z - r.z - r.dz * k, pass = Math.hypot(nx, s.y + 1 - r.y - r.dy * k, nz), hit = Math.hypot(px - hx, s.y - hy, pz - hz);
      if (hit > 5.5 && pass > 2) continue;
      return this.dodge(s, r, hx, hy, hz, left, time);
    }
    return null;
  }

  // Wohin ausweichen? Gezielt wird dorthin, wo ich gleich wäre, also hilft weiterlaufen selten und Umkehren oft. Zwölf Richtungen durchrechnen:
  // Fliegt sie an mir vorbei, und wie weit bin ich beim Einschlag weg? Bringt keine etwas, bleibt er bei dem, was er gerade tut.
  dodge(s, r, hx, hy, hz, left, time) {
    const pass = Math.max(0, ((s.x - r.x) * r.dx + (s.y + 1 - r.y) * r.dy + (s.z - r.z) * r.dz) / r.v - (time - r.t0)); // so lange noch, bis sie auf meiner Höhe ist
    const harm = (x, z) => {
      const at = (t) => (s.ground ? [s.x + s.vx * Math.min(t, 0.1) + x * 9.5 * Math.max(0, t - 0.1), s.z + s.vz * Math.min(t, 0.1) + z * 9.5 * Math.max(0, t - 0.1)] : [s.x + s.vx * t + x * 4 * t * t, s.z + s.vz * t + z * 4 * t * t]);
      const [px, pz] = at(Math.min(pass, left)), [ex, ez] = at(left), k = (px - r.x) * r.dx + (s.y + 1 - r.y) * r.dy + (pz - r.z) * r.dz;
      const off = Math.hypot(px - r.x - r.dx * k, s.y + 1 - r.y - r.dy * k, pz - r.z - r.dz * k), far = Math.hypot(ex - hx, s.y + 0.9 - hy, ez - hz);
      return (pass < left && off < 1.1 ? 80 : 0) + Math.max(0, 5.6 - far) * 16;
    };
    const v = hyp2(s.vx, s.vz) || 1, stay = harm(v > 1 ? s.vx / v : 0, v > 1 ? s.vz / v : 0);
    let best = null, top = stay - 15;
    for (let i = 0; i < 12; i++) { const x = Math.cos(i * Math.PI / 6), z = Math.sin(i * Math.PI / 6), h = harm(x, z) - (x * s.vx + z * s.vz) / v * 3; if (h < top) { top = h; best = { x, z, left, turn: (x * s.vx + z * s.vz) / v < 0.5 && v > 3 }; } }
    return best;
  }

  /* ------------------------------------------------------------ Deckung */
  // Sekunden, bis er wieder schießen kann: Magazin, Ziehen, Repetieren
  dry(time) {
    const me = this.b.me, w = me?.w, i = me?.slot ?? 0, W = this.b.env.weapons[i];
    if (!w) return 0;
    let t = Math.max(w.next?.[i] ?? 0, w.ready ?? 0, w.rel?.t1 ?? 0) - time;
    if (W?.mag && w.ammo?.[i] <= 0) t += (w.rel ? 0 : W.reload) + (W.shell ?? 0);
    return Math.max(0, t);
  }
  // Ganz in der Nähe eine Stelle, die der Gegner nicht einsehen kann. Ist er eben aus dem Bild gerutscht, dann hier. Sonst seitlich und schräg
  // nach hinten, am liebsten dorthin, wohin der Schwung sowieso trägt, das Nächste zuerst, und die eigene Spur. px, pz: Von dort sehe ich ihn.
  find(s, c, T, time) {
    const nav = this.b.nav, r = this.b.rng, tr = this.trail, L = this.lit, v = hyp2(s.vx, s.vz), x0 = s.x + s.vx * 0.08, z0 = s.z + s.vz * 0.08;
    const test = (x, z, px, pz) => {
      const q = nav.walkLine(c, x, z);
      // Ohne Wand in der Nähe steht er mitten im Freien, verdeckt nur für diesen einen. Von einem Dach herunter reicht dagegen die Kante.
      return q >= 0 && nav.drop[q] > 0 && (nav.wall[q] < 3 || s.y > T.y + 1.5) && !this.shown(T, q) ? (this.cover = { x: nav.X(q), z: nav.Z(q), y: nav.y[q], c: q, px, pz, ox: px, oz: pz, t: time }) : null;
    };
    this.cover = null;
    if (!T.vis) return time - L.t < 1.5 && hyp2(L.x - s.x, L.z - s.z) < 7 ? test(s.x + s.vx * 0.115, s.z + s.vz * 0.115, L.x, L.z) : null;
    const back = () => { for (let k = tr.length - 1; k >= 0 && k > tr.length - 5; k--) { const q = tr[k], l = hyp2(q.x - s.x, q.z - s.z), C = l > 0.9 && l < 3.4 && test(q.x, q.z, s.x, s.z); if (C) return C; } return null; };
    const a0 = Math.atan2(s.z - T.z, s.x - T.x), lat = s.vz * Math.cos(a0) - s.vx * Math.sin(a0), side = Math.abs(lat) > 3 ? Math.sign(lat) : r.sign();
    let C = v < 6 ? back() : null;
    for (let i = 0; i < 16 && !C; i++) {
      const l = 1.2 + 0.75 * (i >> 2), a = a0 + side * (i & 1 ? -1 : 1) * (i & 2 ? 0.9 : 1.5) + r.range(-0.15, 0.15);
      C = test(x0 + Math.cos(a) * l, z0 + Math.sin(a) * l, s.x, s.z);
    }
    return C ?? (v < 6 ? null : back());
  }
  shown(T, q) {
    const nav = this.b.nav, W = this.b.world, x = nav.X(q), y = nav.y[q], z = nav.Z(q), ex = T.x + T.vx * 0.2, ez = T.z + T.vz * 0.2;
    return W.sees(ex, T.y + 1.6, ez, x, y + 1.6, z) || W.sees(ex, T.y + 1.6, ez, x, y + 0.7, z);
  }
  // Raus nur so weit, bis er dort zu sehen ist, wo er zuletzt war. Von drinnen nach draußen getastet.
  lean(C, T, more) {
    const W = this.b.world, l = hyp2(C.px - C.x, C.pz - C.z) || 1, ux = (C.px - C.x) / l, uz = (C.pz - C.z) / l;
    for (let t = 0.3; t < l + 1.5; t += 0.3) if (W.sees(T.x, T.y + 1.4, T.z, C.x + ux * t, C.y + 1.6, C.z + uz * t)) {
      const e = Math.max(0.8, t + more);
      C.ox = C.x + ux * e; C.oz = C.z + uz * e;
      return this.b.nav.walkLine(C.c, C.ox, C.oz) >= 0;
    }
    return false;
  }
  // Drinnen angekommen und immer noch zu sehen: ein, zwei Schritte weiter hinein
  deeper(C, T) {
    const nav = this.b.nav, l = hyp2(C.px - C.x, C.pz - C.z) || 1, ux = (C.x - C.px) / l, uz = (C.z - C.pz) / l;
    for (const t of [0.8, 1.6]) {
      const q = nav.walkLine(C.c, C.x + ux * t, C.z + uz * t);
      if (q < 0) return false;
      if (!this.shown(T, q)) { C.x = nav.X(q); C.z = nav.Z(q); C.y = nav.y[q]; C.c = q; return true; }
    }
    return false;
  }
  // Raus, schießen, wieder rein. Drinnen wird nachgeladen oder auf die nächste Gelegenheit gewartet.
  peek(s, out, T, time) {
    const b = this.b, r = b.rng, m = this.m, C = m.C, me = b.me, w = me.w, i = me.slot ?? 0, W = b.env.weapons[i], dry = this.dry(time);
    const x = m.out ? C.ox : C.x, z = m.out ? C.oz : C.z, dx = x - s.x, dz = z - s.z, d = hyp2(dx, dz);
    if (time >= this.checkT) { this.checkT = time + 0.1; if (d > 0.6 && b.nav.walkLine(b.motor.cell, x, z) < 0) return this.quit(time + 0.3); }
    this.reach(s, out, dx, dz, time);
    if (m.out) {
      if (T.vis) m.saw ||= time;
      else if (!m.saw && time - m.phaseT > 0.9) return this.quit(time + 2); // er ist weg
      if (!(m.saw && time - m.saw > m.stay) && T.hurtT < m.phaseT + 0.12 && dry < 0.3) return;
      m.idle = w?.ammo?.[i] === m.ammo ? m.idle + 1 : 0;
      if (m.idle > 1) return this.quit(time + r.range(3, 6)); // zweimal draußen und nie geschossen: bringt nichts
      m.out = this.rest = false; m.at = 0; m.phaseT = time; m.wait = r.range(0.12, 0.5); // rest: sonst gilt der alte Fleck noch als Ziel
      return;
    }
    this.waiting = d < 0.66;
    if (d < 0.66) m.at ||= time;
    if (m.at && dry > 0.4 && time >= (m.stepT ?? 0)) {
      // Das Laden dauert: drinnen kleine Schritte statt Stillstand. Eigene Uhr, stepT gehört hold()
      m.stepT = time + r.range(0.4, 0.9);
      const a = r.range(0, 6.28), l = r.range(0.7, 1.1), q = b.nav.walkLine(C.c, C.x + Math.cos(a) * l, C.z + Math.sin(a) * l);
      if (q >= 0 && b.nav.drop[q] > 0 && !this.shown(T, q)) { C.x = b.nav.X(q); C.z = b.nav.Z(q); C.y = b.nav.y[q]; C.c = q; this.rest = false; }
    }
    if (!m.at) { if (time - m.phaseT > 1.5) this.quit(time + 1); return; }
    const ammo = W?.mag ? (w?.ammo?.[i] ?? 1) / W.mag : 1;
    if (ammo < 0.35 && !w?.rel) out.reload = true;
    if (T.vis && time - m.at > 0.1) { if (m.deep++ < 2 && this.deeper(C, T)) { m.at = 0; m.phaseT = time; return; } return this.quit(time + 1.2); } // Deckung taugt nichts mehr
    if (time - m.at < m.wait || ammo < 0.1 || dry > 0.22) return;
    const quick = r.chance(b.skill.traits.move * 0.6); // Könner stehen draußen seltener herum
    if (!this.lean(C, T, quick ? 0.7 : 0.3)) return this.quit(time + 1.5);
    m.out = true; this.rest = false; m.phaseT = time; m.saw = 0; m.ammo = w?.ammo?.[i] ?? -1; m.stay = W?.scope ? 1.1 : quick ? r.range(0.15, 0.35) : r.range(0.4, 0.95);
  }
  quit(t) { this.m = null; this.cover = null; this.noPeek = t; }

  /* ----------------------------------------------------- Ohne Ziel warten */
  hold(s, out, time, c) {
    const b = this.b, r = b.rng, nav = b.nav;
    // Hat es ihn inzwischen woandershin verschlagen, bleibt er dort. Sonst liefe er geradewegs zurück, auch wenn Wasser dazwischenliegt.
    if (!this.anchor || hyp2(this.anchor.x - s.x, this.anchor.z - s.z) > 2.5 || Math.abs(this.anchor.y - s.y) > 1) { this.anchor = { x: s.x, y: s.y, z: s.z }; this.at = null; }
    const A = this.anchor;
    this.waiting = true;
    if (this.brink(s, c, out, time)) return;
    if (time >= this.stepT || !this.at) {
      // Niemand steht wie eine Statue: alle paar Augenblicke ein kleiner Schritt
      this.stepT = time + r.range(0.5, 1.5); this.rest = false; this.at = A;
      for (let i = 0; i < 9; i++) {
        const a = r.range(0, 6.28), l = r.range(0.35, 0.9), ux = Math.cos(a), uz = Math.sin(a), x = A.x + ux * l, z = A.z + uz * l, q = nav.walkLine(c, x, z);
        // Auf einem schmalen Steg liegt alles an der Kante: dann längs, und nur mit Luft dahinter
        if (q >= 0 && (nav.drop[q] > 0 || (i > 4 && nav.walkLine(q, x + ux * 0.6, z + uz * 0.6) >= 0)) && hyp2(x - s.x, z - s.z) > 0.4) { this.at = { x, z }; break; }
      }
    }
    this.reach(s, out, this.at.x - s.x, this.at.z - s.z, time);
    const J = b.brain.joy;
    if (J && time > J.t0 && hyp2(s.vx, s.vz) < 4) out.slide = ((time - J.t0) * J.hz | 0) % 2 === 0; // auf und ab ducken
    const W = b.env.weapons[b.me.slot ?? 0], w = b.me.w, g = b.brain.glance;
    if (W?.scope && b.brain.post?.t && g?.t0 !== undefined && time > g.t0 + 0.4 && time < g.t - 0.15) out.ads = true; // auf dem Ausguck durchs Zielfernrohr schauen, zum Schwenken wieder runter
    if (W?.mag && w && !w.rel && w.ammo[b.me.slot] < W.mag * 0.85 && b.skill.sense.tactics > 0.2) out.reload = true;
  }
}
