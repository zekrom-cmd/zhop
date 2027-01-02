// Kopf des Bots: Wen greife ich an, wohin laufe ich, wann haue ich ab?
// Schreibt bot.mode, bot.target, bot.watch und die Route in bot.motor. Modi:
//   roam herumziehen · hunt einem Verdacht nachgehen · push näher ran · fight Kampf-Beine · flee Sichtlinie brechen · heal verdeckt erholen
// Wartet der Bot in Deckung, steht mode auf 'fight' ohne Ziel (die Beine gehören dann fight.js), this.why sagt, was er vorhat.
import { clamp, clamp01, eyeOf, hyp2, hyp3, wrap, yawTo } from './core.js';
import { TRICK } from './nav.js';
import { RIDE } from './tricks.js';
import { Hunch, PLAIN, Sight, killTime, lawOf, looksAt, mindOf } from './tactics.js';

// Umdrehen kostet Schwung: So viele Meter weiter weg fühlt sich ein Ziel an, das nicht in Laufrichtung liegt
const detour = (s, x, z) => { const v = hyp2(s.vx, s.vz), d = hyp2(x - s.x, z - s.z) || 1; return v < 3 ? 0 : (1 - (s.vx * (x - s.x) + s.vz * (z - s.z)) / (v * d)) * v * 0.5; };

const block = (x, z) => Math.floor(x / 12) * 4096 + Math.floor(z / 12); // 12-Meter-Feld

export class Brain {
  constructor(bot) {
    this.b = bot;
    const E = bot.env;
    this.sight = E.sight?.nav === bot.nav ? E.sight : (E.sight = new Sight(bot.nav, bot.world)); // neues Wegenetz, neues Sichtnetz
    this.hunch = new Hunch(bot.nav, bot.world, bot.rng);
    this.P = bot.fight?.P?.brave === undefined ? mindOf(bot.style) : bot.fight.P; // dieselben Vorlieben wie die Beine
    this.notes = new Map(); this.been = new Map(); this.foes = []; this.eyeSpot = { x: 0, y: 0, z: 0 }; this.edgeSpot = { x: 0, y: 0, z: 0 }; this.o = { c: -1, x: 0, z: 0 };
    this.twist = undefined; this.law = PLAIN; // Regel der Sonderschicht
    this.reset(0);
  }
  reset(time) {
    const r = this.b.rng;
    // Wer ihn eben erwischt hat und wo der stand, weiß er nach dem Respawn noch. Manche laufen dann gleich wieder hin.
    let k = null;
    for (const c of this.foes) if (!k || c.hurtT > k.hurtT) k = c;
    this.grudge = k && Math.abs(time - k.hurtT) < 4 && r.chance(0.15 + 0.25 * this.P.brave) ? { id: k.id, x: k.x, z: k.z, t: time + r.range(9, 16) } : null;
    this.foes.length = 0; this.kills = this.b.me?.kills ?? 0; this.prey = null; this.joy = null; this.glad = 0;
    this.thinkT = time + r.range(0, 0.12); this.planT = 0; this.why = 'spawn';
    this.trace = null; this.traceT = -9; this.leadT = 0; this.roamT = -9; this.search = 0; this.flee = null; this.rest = null; this.sly = false;
    if (this.stillT > time) this.been.clear(); // die Uhr ist zurückgesprungen, sonst gälte alles noch lange als eben besucht
    this.b.fight?.fresh();
    this.stillT = 0; this.glance = null; this.pickT = -9; this.bored = false; this.jobT = 0; this.jobWait = 0; this.rideT = 0;
    this.spot = -1; this.run = null; this.nerve = 0; this.mood = r.range(-0.15, 0.15); this.fearT = -9; this.dive = null; this.diveT = 0; this.bold = false; this.hold = 0.1; this.flank = this.over = false;
    this.notes.clear(); this.ideas = null; this.post = this.left = null; this.wallT = 0; this.wall = false; this.edgeT = 0; this.edge = null; this.edgeA = 1;
  }
  // Was ich mir über einen Gegner gemerkt habe, als ich ihn zuletzt gesehen habe
  note(c) { let n = this.notes.get(c.id); if (!n) this.notes.set(c.id, n = { hp: 100, slot: 0, seen: -99, skip: -9, care: null, careT: -9, shock: 0 }); return n; }
  // Ab hier beginnt ein neuer Weg: unter den Füßen, im Flug dort, wo er landet (so plant auch der Motor)
  start(s) {
    const m = this.b.motor, nav = this.b.nav, o = this.o, air = !s.ground && m.landC >= 0 && m.landAt > s.time && m.landAt < s.time + 1.5;
    o.c = air ? m.landC : m.here(s); o.x = air ? nav.X(o.c) : s.x; o.z = air ? nav.Z(o.c) : s.z;
    return o.c;
  }
  nodeOf(c) { const q = this.b.nav.cellAt(c.x, c.y + 0.1, c.z, 1.5, 3); return q < 0 ? -1 : this.b.nav.own[q]; }

  update(s, time) {
    const b = this.b;
    this.sight.background(time);
    if (b.me.twist !== this.twist) { this.twist = b.me.twist; this.law = lawOf(this.twist); }
    b.fight.track(s, time);
    if (this.post?.t) this.spend(this.post, time);
    // Steht er herum, ohne es zu wollen? Dann sofort neu entscheiden.
    if (hyp2(s.vx, s.vz) > 1.2 || !s.ground || (b.mode === 'fight' && b.fight.waiting)) this.stillT = time;
    else if (time - this.stillT > 0.6) { this.stillT = time; this.planT = 0; this.thinkT = 0; if (b.mode !== 'fight') { b.motor.route.clear(); this.bored = true; } }
    // Liefen in diesem Tick schon Wegsuchen, denkt er einen Augenblick später
    if ((time >= this.thinkT || b.senses.news) && (!(b.env.plans > 0) || time > this.thinkT + 0.06)) { b.senses.news = false; this.thinkT = time + b.skill.sense.think * b.rng.range(0.8, 1.2); this.think(s, time); this.bored = false; }
    b.watch = this.watchPoint(s, time);
  }

  think(s, time) {
    const b = this.b, won = b.me.kills > this.kills;
    this.kills = b.me.kills;
    this.been.set(block(s.x, s.z), time);
    this.survey(s, time);
    if (b.mode === 'fight' && !s.ground && !b.fight.ok) return; // fällt gerade Richtung Wasser: erst retten, dann denken
    const E = b.me.errand, thirst = this.law.thirst; // Blutdurst: Der Auftrag heißt „such dir jemanden“, gekämpft wird trotzdem, sobald einer zu sehen ist
    if (E?.must && !thirst && this.errand(E, s, time)) return;
    if (this.flee && this.escaping(s, time)) return;
    const T = b.target;
    if (T) {
      // Fast schon auf dem Ausguck: Wer weit weg ist und nichts von ihm will, bekommt im Laufen ein paar Schüsse, gekämpft wird von oben
      const L = this.post;
      if (L && !L.t && T.dist > 18 && time - T.hurtT > 1.5 && b.mode !== 'fight' && !b.motor.route.done && b.motor.route.goal === L.c && time - L.t0 < 12) { b.mode = 'push'; this.why = 'umher'; return; }
      if (time < T.reactT) { this.thinkT = Math.min(this.thinkT, T.reactT); if (b.mode === 'fight' || !b.motor.route.done) return; } // Schrecksekunde: erst mal weiter wie bisher
      else if (E && !thirst && T.dist > 20 && time - T.hurtT > 1.5 && hyp2(T.x - E.x, T.z - E.z) > 8 && this.errand(E, s, time)) return;
      else return (this.scared(T, s, time) && this.escape(s, time)) || (this.empty(T, s, time) && this.escape(s, time, true)) ? undefined : this.engage(T, s, time);
    }
    if (this.gloat(s, time, won)) return;
    if (E && (b.me.hp > 30 || thirst) && this.errand(E, s, time)) return;
    if (this.resting(s, time)) return;
    if (this.chase(s, time)) return;
    this.roam(s, time);
  }

  /* ------------------------------------------------------------- Lage */
  survey(s, time) {
    const b = this.b, old = b.target, foes = this.foes, K = b.skill, E = b.me.errand;
    let best = null, top = -1e9;
    if (old && !old.f.alive) this.prey = { x: old.x, y: old.y, z: old.z };
    foes.length = 0;
    for (const c of b.senses.list.values()) {
      const f = c.f;
      if (!f.alive) continue;
      const age = time - c.lastT;
      if (age < 3 || time - c.hurtT < 2) foes.push(c);
      const n = this.note(c), d = hyp3(c.x - s.x, c.y - s.y, c.z - s.z);
      if (!c.spotted || !c.vis) {
        // Treffer von jemandem, den ich nicht sehe: nach einer Schrecksekunde umdrehen, statt weiter dem alten Ziel nachzulaufen
        if (time - c.hurtT > 0.9) { n.shock = 0; continue; }
        if (!n.shock) n.shock = time + b.rng.logNormal(K.aim.reaction, 0.25);
        const v = -40 - d * 0.4 + (c === old ? 8 : 0); // zählt erst, wenn sonst niemand zu sehen ist
        if (time > n.shock && v > top) { top = v; best = c; }
        continue;
      }
      n.hp = f.hp; n.slot = f.slot ?? 0; n.seen = time;
      let v = 60 - d + (c === old ? 16 : 0) + (time - c.hurtT < 2 ? 18 : 0) + (100 - f.hp) * 0.14 * K.traits.sense;
      v -= Math.abs(wrap(yawTo(c.x - s.x, c.z - s.z) - b.yaw)) * 9;
      if (f.protect && f.protect > time) v -= 45;
      if (this.grudge?.id === c.id && time < this.grudge.t) v += 10;
      if (this.law.thirst) v += (100 - f.hp) * 0.2; // ein Kill füllt ihn ganz auf, also den nehmen, der fast fertig ist
      if (this.law.shove && d < 25 && this.sight.rim(this.nodeOf(c), 7)) v += 12; // der steht günstig: ein Stoß, und er schwimmt
      // Nicht alle auf einen: Wer schon zwei Jäger am Hals hat, ist weniger interessant, egal ob Mensch oder Bot
      if (E && !E.must && hyp2(c.x + c.vx * 0.5 - E.x, c.z + c.vz * 0.5 - E.z) < 2.5) v += 25; // der hat das Paket, das sieht jeder
      else v -= Math.max(0, this.sight.crowd(c.id, b.id, time) - 1) * 7;
      if (v > top) { top = v; best = c; }
    }
    // Weg ist weg: Nach einer guten Sekunde wird aus dem Ziel eine Spur. Steckt er hinter der Wand vor meiner Nase, schon eher.
    const peek = b.fight.peeking, gone = !best && old && (time - old.lastT > (peek ? 2.4 : 1.2) || (!peek && time - this.note(old).seen > 0.6 && !this.clear(s, old, time)));
    if (best !== old && (best || !old || !old.f.alive || gone)) {
      if (best && old && old.f.alive && old.vis && time - this.pickT < 0.5) best = old; // nicht hin und her springen
      else {
        this.pick(best, time);
      }
    }
    if (b.target && !b.target.f.alive) b.target = null;
    if (b.target) this.sight.claim(b.target.id, b.id, time);
  }

  // Neues Ziel (oder keins): Hände und Beine stellen sich ein, die Stimmung für diesen Kampf wird gewürfelt
  pick(T, time) {
    const b = this.b, r = b.rng, P = this.P, tac = b.skill.sense.tactics;
    b.target = T; this.pickT = time;
    if (!T) return;
    b.hands.newTarget(); b.fight.reset();
    this.nerve = r.gauss(0, 0.45 - 0.3 * tac); this.bold = !r.chance(0.15 + tac);
    this.hold = r.range(0.25, 0.5) + P.hold * r.range(0.3, 1.2); this.flank = r.chance(P.flank * tac); this.over = !this.flank && r.chance(P.over);
  }

  // Wie stehen die Chancen, wenn ich weiterkämpfe? 0..1. Schreibt this.live = so viele Sekunden halte ich wohl noch durch.
  chance(T, s, time) {
    const b = this.b, me = b.me, W = b.env.weapons, d = hyp3(T.x - s.x, T.y - s.y, T.z - s.z), mine = W[me.slot ?? 0];
    const wait = me.w?.rel ? Math.max(0, me.w.rel.t1 - time) : Math.max(0, (me.w?.next?.[me.slot] ?? 0) - time);
    const kill = killTime(mine, d, this.note(T).hp) + Math.min(1, wait);
    let live = killTime(W[this.note(T).slot], d, me.hp);
    if (T.vis && !looksAt(T.f, s.x, s.z)) live += 0.7;
    for (const c of this.foes) if (c !== T && (time - c.hurtT < 1.5 || (c.vis && c.spotted && looksAt(c.f, s.x, s.z, 0.35)))) live *= 0.65;
    this.live = live;
    return 1 / (1 + (kill / live) ** 1.6);
  }
  // Abhauen lohnt nur früh, bei naher Deckung und wenn er wirklich auf mich schaut. Die Werte stammen aus Matches, in denen in
  // derselben Lage mal geflohen und mal geblieben wurde: Bleiben ist rund 0.9 * Siegchance wert, Fliehen 0.8 * Chance, heil anzukommen.
  scared(T, s, time) {
    const b = this.b;
    // Einmal pro Kampf reicht: Wer dauernd kehrtmacht, trifft nichts und wird trotzdem erwischt
    if (this.bold || this.law.thirst || this.club() || time - this.fearT < 4 || b.me.hp > 92 || !T.vis || !looksAt(T.f, s.x, s.z)) return false;
    const want = 0.2 + clamp01(this.chance(T, s, time) + this.nerve * 0.3) * 0.9 + (this.P.brave - 0.5) * 0.3 + this.mood * 0.5;
    const c = want < 0.8 && this.cover(T, s, time);
    return !!c && Math.exp(-c.t / (this.live * 1.5)) * 0.8 > want; // wer wegrennt, ist schwerer zu treffen
  }
  // Darf er nur mit der Rohrzange kämpfen (letzte Stufe der Waffenleiter)? Dann zählt nur eins: rankommen, möglichst um die Ecke
  club() { const A = this.b.me.allow; return !!A && A.length > 0 && A.every((i) => this.b.env.weapons[i]?.melee); }
  // Magazin leer, und er schaut her: wegdrehen, mit Schwung um die nächste Ecke, dort laden, wiederkommen. Gewürfelt wird einmal je Nachladen.
  // Wer richtig schnell ist, fliegt weiter: Schwung schützt besser als eine Mauer. Rusher und Hopper halten nie an.
  empty(T, s, time) {
    const b = this.b, dry = b.fight.dry(time), one = this.law.single; // ein Schuss, dann ist er wehrlos und ein Treffer genügt: nichts wie weg
    if (dry < (one ? 0.45 : 0.7)) { if (dry < 0.1) this.dive = null; return false; }
    this.dive ??= b.rng.chance(one ? 0.5 + 0.5 * b.skill.sense.tactics : (b.skill.sense.tactics - 0.4) * 1.1); // Münzwurf-Vergleich in 750 Fällen: seltener tot, dafür weniger Kills, unterm Strich gleich gut. Es sorgt für Abwechslung
    if (!this.dive || time < this.diveT || !T.vis || (!one && (T.dist < 8 || this.P.peek < 0.2)) || hyp2(s.vx, s.vz) > 14 || b.fight.peeking || !looksAt(T.f, s.x, s.z)) return false;
    this.diveT = time + 0.3;
    const c = this.cover(T, s, time, 1.5);
    return !!c && c.t < dry + 0.2;
  }
  // Nächste Stelle außer Sicht: die eigene Spur von eben oder ein Knoten in der Nähe. { cell, t: Sekunden dorthin, node }
  cover(T, s, time, quiet = 0) {
    const b = this.b, nav = b.nav, c = this.start(s), C = b.fight.cover;
    if (c < 0) return null;
    if (C && hyp2(C.x - s.x, C.z - s.z) < 4 && nav.walkLine(c, C.x, C.z) >= 0 && !b.fight.shown(T, C.c)) return this.run = { cell: C.c, t: 0.12 + hyp2(C.x - s.x, C.z - s.z) / 10, node: nav.own[C.c], foes: this.threats() };
    const foes = this.threats();
    b.motor.extra = this.swing(s); // Schwung mitnehmen: ein Versteck voraus ist näher als eines im Rücken
    const node = this.sight.hide(nav.own[c], foes, 1.3 + 1.2 * b.skill.sense.tactics, b.motor.allow, b.rng, quiet);
    if (node < 0) return this.run = null;
    const q = nav.nodes[node];
    return this.run = { cell: q, t: 0.15 + hyp2(nav.X(q) - s.x, nav.Z(q) - s.z) / 10.5, node, foes };
  }
  threats() { return this.foes.map((f) => ({ x: f.x, y: f.y, z: f.z, node: this.nodeOf(f), id: f.id })); }

  /* ------------------------------------------------------------ Kampf */
  engage(T, s, time) {
    const b = this.b, W = b.env.weapons[b.me.slot ?? 0], d = hyp3(T.x - s.x, T.y - s.y, T.z - s.z), age = time - T.lastT;
    const on = b.mode === 'fight', far = Math.max(14, (W?.best?.[1] ?? 40) * (on ? 1.15 : 0.93)); // wer schon kämpft, hört nicht wegen ein paar Metern auf
    // Mitten im Sprung oder Trick bleibt die Route zuständig, geschossen wird trotzdem. Beim Anlauf am Boden darf man es sich noch überlegen.
    const m = b.motor, tricks = m.tricks;
    if (!s.ground && b.mode !== 'fight' && (m.link || tricks.busy || m.pinned(s, T))) { b.mode = 'push'; return; }
    if (tricks.busy && s.ground) { tricks.reset(); m.link = null; m.route.clear(); }
    // Kampf-Beine gibt es für jemanden, den ich sehe, eben noch sah oder der mich gerade trifft. Wer nur zu hören ist, wird gesucht.
    if ((T.vis || (age < this.hold && (T.sure || time - T.hurtT < 0.8)) || (b.fight.peeking && age < 2.4)) && d < far && !(this.P.rush > 1 && d > (on ? 19 : 16)) && time - b.fight.stuckT > 0.6) { b.mode = 'fight'; this.why = 'kampf'; return; }
    // Zu weit weg oder nicht mehr zu sehen: näher ran. Wer hintenrum geht oder vor einem Sniper steht, nimmt den verdeckten Weg.
    if (b.mode !== 'push' || time > this.planT) {
      const c = b.nav.cellAt(T.x + T.vx * 0.4, T.y + 0.1, T.z + T.vz * 0.4, 0.6, 2), sniper = b.env.weapons[this.note(T).slot]?.scope && d > 24 && !W?.scope;
      const club = this.club(), sly = d > 14 && (this.flank || club || (sniper && b.skill.sense.tactics > 0.4)), g = m.route.goal, nav = b.nav;
      // Steht er fast noch da, wo der Weg sowieso hinführt? Dann reicht der alte.
      if (c >= 0 && !m.route.done && m.route.eta(m.here(s)) < 1e9 && hyp2(nav.X(g) - nav.X(c), nav.Z(g) - nav.Z(c)) < 2 + d * 0.08 && Math.abs(nav.y[g] - nav.y[c]) < 1.5) this.planT = time + 0.35;
      else if (c >= 0 && this.go(s, c, sly ? this.avoid([{ x: T.x, y: T.y, z: T.z, node: b.nav.own[c] }], 0.4, this.swing(s)) : this.over && d > 14 ? this.topside(this.swing(s)) : this.swing(s))) this.planT = time + (sly && !club ? 1.5 : clamp(d / 28, 0.6, 1.4)); else this.planT = time + 0.2; // je weiter weg, desto seltener neu
    }
    b.mode = 'push'; this.why = 'ran';
    if (b.motor.route.done) b.mode = 'fight'; // kein Weg: wenigstens in Bewegung bleiben
  }

  /* ----------------------------------------------------------- Jubel */
  // Die Todeskamera zeigt den Schützen groß. Selten, und nur wenn sonst niemand da ist, dreht er sich zum Besiegten um und duckt sich ein paarmal.
  gloat(s, time, won) {
    const b = this.b;
    if (won) this.glad = this.prey && b.rng.chance(this.P.joy) ? time + 1 : 0; // spätestens nach der Landung, sonst ist der Moment vorbei
    if (!this.joy && time > this.glad) return false;
    const near = this.joy ? 18 : 32; // anfangen nur, wenn es wirklich ruhig ist
    for (const c of this.foes) if (c.vis || time - c.hurtT < 2 || (c.dist < near && time - c.lastT < 1.5)) { this.joy = null; return false; }
    if (!this.joy) {
      if (!s.ground || b.me.hp < 30 || b.me.errand) return false;
      this.joy = { t0: time + 0.15, t: time + b.rng.range(0.85, 1.3), hz: b.rng.range(6.5, 9), spot: this.prey };
      this.rest = this.post = this.trace = null; this.glad = 0;
      this.settle(s, b.motor.here(s));
    }
    if (time > this.joy.t) { this.joy = null; return false; }
    b.mode = 'fight'; this.why = 'jubel';
    return true;
  }

  /* --------------------------------------------------------- Auftrag */
  // Die Spielart schickt ihn irgendwohin (me.errand, js/modes.js). must: Er trägt das Paket, dann zählt nur der Ring, geschossen wird im Vorbeilaufen.
  // Sonst jagt er das Paket oder den, der es hat. Ein Gegner in der Nähe geht dann vor (siehe think). false = geht gerade nicht, normal weiterspielen.
  errand(E, s, time) {
    const b = this.b, m = b.motor, nav = b.nav, T = b.target, g = m.route.goal, mine = this.why === 'auftrag';
    if (time < this.jobT) return false;
    const at = g >= 0 && hyp2(nav.X(g) - E.x, nav.Z(g) - E.z) < (this.law.thirst ? 3 + hyp2(E.x - s.x, E.z - s.z) * 0.15 : 2.5); // führt der Weg noch dorthin? Bei Blutdurst wandert das Ziel ständig, da reicht es von weitem ungefähr
    if (mine && at && hyp2(nav.X(g) - s.x, nav.Z(g) - s.z) < 1.3 && Math.abs(nav.y[g] - s.y) < 1.2) {
      // Da. Das Paket fällt noch vom Himmel oder liegt, wo keiner hinkommt: kurz warten, dann lässt er es bleiben
      this.jobWait ||= time;
      if (time - this.jobWait > 1.6) { this.jobT = time + 4; this.jobWait = 0; return false; }
      if (b.mode !== 'fight') this.settle(s, m.here(s));
      m.route.goal = g; b.mode = 'fight';
      return true;
    }
    if (!mine || m.route.done || b.mode === 'fight' || (!at && time > this.planT)) {
      const c = nav.cellAt(E.x, E.y + 0.1, E.z, 1.5, 3);
      this.planT = time + 0.3;
      if (c < 0 || !this.go(s, c, this.swing(s))) { this.jobT = time + 1; return false; }
      this.jobWait = 0;
    }
    this.flee = this.rest = this.post = this.trace = this.ideas = null;
    if (T && T.dist > 8 && (T.x - s.x) * s.vx + (T.z - s.z) * s.vz < 0) b.target = null; // wer hinter ihm ist, bekommt keine Antwort: Umdrehen kostet mehr, als es bringt
    b.mode = b.target ? 'push' : 'roam'; this.why = 'auftrag';
    return true;
  }

  /* ---------------------------------------------------------- Rückzug */
  escape(s, time, load = false) {
    const b = this.b, R = this.run ?? (this.foes.length ? this.cover(this.foes[0], s, time) : null);
    if (!load) this.fearT = time;
    this.run = null;
    if (!R || !this.go(s, R.cell, this.avoid(R.foes, 0.45, this.swing(s)), true)) return false;
    this.flee = { t: time, t0: time, node: R.node, foes: R.foes, legs: 0, load, on: false };
    b.mode = 'flee'; this.why = 'weg hier'; this.trace = null;
    this.turnAway(time);
    return true;
  }
  // Rückwärts läuft man genauso schnell: Solange er mich sieht und ich schießen kann, bleibt der Blick auf ihm.
  // Umgedreht wird hinter der Ecke, oder wenn die Waffe gerade nichts hergibt.
  turnAway(time) {
    const b = this.b, T = b.target, me = b.me, w = me.w;
    if (!T) return;
    const dry = w && (w.rel || (b.env.weapons[me.slot]?.mag && w.ammo[me.slot] === 0) || (w.next?.[me.slot] ?? 0) > time + 0.5);
    if ((!T.vis && time - T.lastT > 0.2) || (dry && b.skill.sense.tactics > 0.5 && T.dist > 9)) b.target = null;
  }
  // Aufschlag für Kanten, die der Gegner einsehen kann oder die an ihm vorbeiführen
  avoid(foes, k = 0.45, more = null) {
    const nav = this.b.nav, S = this.sight;
    return (e) => {
      const c = nav.nodes[e.b];
      let v = more ? more(e) : 0;
      for (const f of foes) { if (f.node >= 0 && S.sees(f.node, e.b)) v += k; const d = hyp2(nav.X(c) - f.x, nav.Z(c) - f.z); if (d < 9) v += (9 - d) * 0.2; }
      return v;
    };
  }
  // Oben herum: Wege unten kosten etwas mehr, dann geht es über Dächer und Container zum Gegner
  topside(more) { const nav = this.b.nav, low = this.sight.base + 1.5; return (e) => more(e) + (nav.y[nav.nodes[e.b]] < low ? e.cost * 0.6 : 0); }
  escaping(s, time) {
    const b = this.b, F = this.flee, m = b.motor;
    let near = null;
    for (const c of this.foes) if (c.vis && c.spotted && (!near || c.dist < near.dist)) near = c;
    const turn = () => { this.flee = null; if (!F.load) this.fearT = time; if (near && b.target !== near) this.pick(near, time); return false; };
    if (time - F.t0 > 6 || (F.load && b.fight.dry(time) < 0.12)) return turn();
    this.turnAway(time); this.why = 'weg hier';
    if (near && time - F.t > 0.45) {
      // Immer noch zu sehen. Gestellt oder zu lange gebraucht: umdrehen und kämpfen, sonst ein neues Versteck.
      if (near.dist < 7 || F.legs > 2 || !this.cover(near, s, time) || !this.go(s, this.run.cell, this.avoid(this.run.foes, 0.45, this.swing(s)), true)) return turn();
      F.t = time; F.legs++; F.foes = this.run.foes;
    }
    if (m.route.done || (!near && !m.link && m.route.eta(m.cell) < 0.4)) {
      if (near) return turn();
      b.target = null;
      if (F.load) { if (!F.on) { F.on = true; this.settle(s, m.here(s)); } b.mode = 'fight'; return true; } // drinnen warten, bis das Magazin sitzt
      // Außer Sicht. Wer eben noch abgehauen ist, geht nicht im selben Moment wieder auf ihn los: erst durchatmen, nachladen, heilen.
      this.flee = null;
      return this.resting(s, time, true);
    }
    b.mode = 'flee';
    return true;
  }

  // Wenig Leben und niemand zu sehen: an einen ruhigen Ort, dort warten, bis das Leben zurück ist.
  resting(s, time, fled = false) {
    const b = this.b, hp = b.me.hp, tac = b.skill.sense.tactics, P = this.P, restless = P.hold === 0 || this.law.fast;
    if (this.law.thirst) { this.rest = null; return false; } // im Versteck heilt da nichts, es läuft nur weiter ab
    let R = this.rest;
    if (!R) {
      if (hp >= (fled ? 85 : P.heal * (0.45 + 0.55 * tac) * (this.club() ? 0.6 : 1)) || b.target) return false;
      const nav = b.nav, c = this.start(s);
      if (c < 0) return false;
      const foes = this.threats(), stay = fled && hp > 45 && P.hold > 0; // nur kurz durchatmen: gleich hier hinter der Ecke
      b.motor.extra = this.swing(s);
      const node = stay ? nav.own[c] : this.sight.hide(nav.own[c], foes, 2.4, b.motor.allow, b.rng, 3);
      if (node < 0) return false;
      R = this.rest = { t: time, node, foes, on: stay, legs: 0, max: hp < 55 ? 9 : b.rng.range(1.5, 3) };
      if (stay) this.settle(s, c);
      else if (!this.go(s, nav.nodes[node], this.avoid(foes, 0.3, this.swing(s)))) { this.rest = null; return false; }
    }
    if (hp > 88 || time - R.t > R.max || b.target) { this.rest = null; return false; }
    // Schritte gleich nebenan: Angeschlagen schleicht man sich weiter, sonst geht man ihm entgegen. Sitzen bleibt nur, wer nichts ahnt.
    const near = R.on && tac > 0.15 && this.heard(s, time, 6);
    if (near && !(R.known ??= new Set()).has(near.id)) {
      R.known.add(near.id);
      if (hp > 60 || R.legs > 2) { this.rest = null; return false; }
      const c = this.start(s), foes = this.threats(), node = c < 0 ? -1 : this.sight.hide(b.nav.own[c], foes, 2.4, b.motor.allow, b.rng, 2);
      if (node >= 0 && hyp2(b.nav.X(b.nav.nodes[node]) - near.x, b.nav.Z(b.nav.nodes[node]) - near.z) > 6 && this.go(s, b.nav.nodes[node], this.avoid(foes, 0.3))) { R.on = false; R.node = node; R.foes = foes; R.legs++; }
    }
    this.why = 'heilen'; this.trace = null;
    if (!b.motor.route.done && !R.on) { b.mode = 'heal'; return true; }
    if (restless && R.legs < 3) { // wer nicht stillsitzen kann, läuft zum nächsten ruhigen Fleck
      const nav = b.nav, c = this.start(s), list = c < 0 ? [] : this.sight.around(nav.own[c], 2.6, b.motor.allow);
      let best = -1, top = -1e9;
      for (let k = 0; k < 14 && list.length; k++) { const i = list[Math.floor(b.rng.next() * list.length)], v = this.sight.D[i] * 0.4 - this.sight.openAt(i) * 4 - this.sight.rim(i) * 2 - this.bend(i, nav.own[c], s) + b.rng.range(0, 0.5); if (v > top && nav.comp[i] === nav.mainPart) { top = v; best = i; } }
      if (best >= 0 && this.go(s, nav.nodes[best])) { R.legs++; b.mode = 'heal'; return true; }
    }
    if (!R.on) { R.on = true; this.settle(s, b.motor.here(s)); }
    b.mode = 'fight';
    return true;
  }
  // Hier bleiben, und zwar da, wo er mit seinem Schwung von allein zum Stehen kommt
  settle(s, c) {
    const F = this.b.fight, x = s.x + s.vx * 0.115, z = s.z + s.vz * 0.115, on = c >= 0 && this.b.nav.walkLine(c, x, z) >= 0;
    F.reset(); F.anchor = on ? { x, z } : { x: s.x, z: s.z };
    this.b.motor.route.clear();
  }

  /* ------------------------------------------------------------- Jagd */
  // Eine Spur verfolgen: erst zur letzten bekannten Stelle, dann dorthin, wo er von da aus wohl hingelaufen ist.
  chase(s, time) {
    const b = this.b, P = this.P, r = b.rng, nav = b.nav, tac = b.skill.sense.tactics, mem = b.skill.sense.memory, S = this.sight, old = this.trace;
    let best = null, top = -1e9, keep = false;
    for (const c of b.senses.list.values()) {
      if (!c.f.alive) continue;
      const age = time - c.lastT;
      if (age > mem) continue;
      const n = this.note(c), d = hyp2(c.x - s.x, c.z - s.z), hot = time - c.hurtT < 3, far = d + detour(s, c.x, c.z);
      if (n.skip >= c.lastT && !hot) continue;               // dort war nichts, erst bei neuen Hinweisen wieder
      if (this.post && !hot && d > (c.sure ? 16 : 9)) continue; // auf dem Weg zum Ausguck oder schon oben: nur, was nah ist
      if (!c.sure && !hot) {                                 // nur gehört: lohnt sich der Weg? Mitten im Lauf nur, wenn es nah oder ungefähr voraus ist
        if (c !== old && d > 12 && (time - this.roamT < 1.2 || far - d > (hyp2(s.vx, s.vz) > 12 ? 2 : 3.5))) continue;
        if (time - n.careT > 5) { n.careT = time; n.care = r.chance(clamp(0.45 + P.noise * 0.7 - far / 90, 0.05, 0.97)); }
        if (!n.care && d > 13) continue;
      }
      const crowd = S.crowd(c.id, b.id, time);
      if (crowd >= (c === old ? 4 : 2) && d > 20 && !hot) continue;
      if (c === old) keep = true;
      const v = -age * 5 - far * 0.4 + (c === old ? 14 : 0) + (hot ? 12 : 0) + (c.sure ? 5 : 0) - crowd * 5;
      if (v > top) { top = v; best = c; }
    }
    if (keep && best !== old && time < this.leadT && time - best.hurtT > 1) best = old; // nicht jedem Geräusch hinterherspringen
    if (!best) { this.trace = null; return false; }
    S.claim(best.id, b.id, time);
    const H = this.hunch, fresh = best !== old || b.mode !== 'hunt';
    if (fresh) { this.trace = best; this.leadT = time + r.range(1.5, 3); this.search = 0; this.spot = -1; }
    if (fresh || best.lastT > this.traceT + 0.25) {
      // Neuer Hinweis. Umgeplant wird nur, wenn er wirklich woanders hinzeigt.
      const g = this.spot < 0 ? null : nav.nodes[this.spot];
      if (g === null || hyp2(nav.X(g) - best.x, nav.Z(g) - best.z) > 7 + best.err) { this.search = 0; this.planT = Math.min(this.planT, fresh ? 0 : this.leadT - 1); }
      this.traceT = best.lastT;
      H.start(best, Math.round(4 + 14 * tac));
    }
    const eye = s.y + eyeOf(this.b.me), d = hyp2(best.x - s.x, best.z - s.z);
    H.step(time, s.x, eye, s.z, b.yaw, b.skill.sense.fov / 2);
    if (!this.search) {
      // Bin ich da, oder sehe ich schon, dass dort niemand mehr steht?
      const there = d < 2.5 + best.err * 0.5 && Math.abs(best.y - s.y) < 3;
      if (there || (d < 13 && Math.abs(wrap(yawTo(best.x - s.x, best.z - s.z) - b.yaw)) < 0.7 && b.world.sees(s.x, eye, s.z, best.x, best.y + 1.2, best.z))) {
        if (tac < 0.25) return this.drop(best, time);
        this.search = time; this.spot = -1;
      } else {
        const c = nav.cellAt(best.x + clamp(best.vx * 0.3, -3, 3), best.y + 0.1, best.z + clamp(best.vz * 0.3, -3, 3), 1.5, 3), n = c < 0 ? -1 : nav.own[c];
        if (n < 0) return this.drop(best, time);
        if (fresh || time > this.planT || b.motor.route.done) {
          if (fresh) { this.sly = this.flank || this.club() || r.chance(P.flank * tac * 0.5); this.over = !this.sly && r.chance(P.over); }
          this.spot = n; this.planT = time + r.range(1.2, 2);
          if (!this.go(s, c, this.sly ? this.avoid([{ x: best.x, y: best.y, z: best.z, node: n }], 0.4, this.swing(s)) : this.over && d > 14 ? this.topside(this.swing(s)) : this.swing(s))) return this.drop(best, time);
          if (fresh && b.motor.route.time > 6 && time - best.hurtT > 3) { // bis er da ist, ist dort längst keiner mehr. Als Richtung zum Herumziehen taugt der Weg trotzdem
            this.drop(best, time); this.ideas = null; b.mode = 'roam'; this.why = 'umher';
            S.goals.set(b.id, { x: best.x, z: best.z, t: time });
            return true;
          }
        }
      }
    }
    if (this.search) {
      if (H.lost || time - this.search > 1.5 + 6 * tac) return this.drop(best, time);
      if (this.spot < 0 || b.motor.route.done || (time > this.planT && !H.near(this.spot))) {
        const n = H.best(s, this.spot);
        if (n < 0 || !this.go(s, nav.nodes[n], this.swing(s))) return this.drop(best, time);
        this.spot = n; this.planT = time + r.range(1.4, 2.4);
      }
    }
    b.mode = 'hunt'; this.why = this.search ? 'suchen' : 'nachsehen';
    return true;
  }
  drop(c, time) { this.note(c).skip = time; this.trace = null; this.spot = -1; return false; }

  /* -------------------------------------------------------- Herumziehen */
  roam(s, time) {
    const b = this.b, m = b.motor;
    if (this.post && this.lurk(s, time)) return;
    // Kurz vor dem Ziel steht schon das nächste fest, sonst rollt er aus und kehrt um
    if (b.mode === 'roam' && this.why !== 'auftrag' && !m.route.done && !this.bored && (m.link || m.route.eta(m.cell) > 1)) return;
    b.mode = 'roam'; this.why = 'umher';
    // Erst aussuchen, im nächsten Tick den Weg planen: beides zusammen wäre zu viel auf einmal
    if (this.ideas) { const { top, vary, ride } = this.ideas; this.ideas = null; if (this.depart(s, time, top, vary, ride)) return; }
    if (time - this.roamT > 0.5 || m.route.done) { this.wander(s, time); this.thinkT = time; }
  }
  // Unterwegs zu einem Ausguck oder schon oben: ein paar Sekunden lauern, dann weiter. Ein Kampf zwischendurch wirft den Plan nicht um.
  lurk(s, time) {
    const b = this.b, m = b.motor, L = this.post, nav = b.nav, x = nav.X(L.c), z = nav.Z(L.c), d = hyp2(x - s.x, z - s.z);
    if (!L.t) {
      if (b.mode === 'roam' && !m.route.done && !this.bored && m.route.goal === L.c) return true;
      if (this.bored || time - L.t0 > 15 || d > 45 || L.tries > 4) { this.post = null; return false; }
      if (d > 2 || Math.abs(nav.y[L.c] - s.y) > 1.2) {
        L.tries++;
        if (!this.go(s, L.c, this.swing(s))) { this.post = null; return false; }
        b.mode = 'roam'; this.why = 'umher';
        return true;
      }
      L.t = time + L.stay; L.next = time; this.glance = null;
    }
    if (time > L.t || d > 4) { this.post = null; this.left = { x, z, t: time + 15 }; return false; }
    if (this.why !== 'lauern' || b.mode !== 'fight') { b.fight.reset(); b.fight.anchor = { x, z }; }
    b.mode = 'fight'; this.why = 'lauern';
    return true;
  }
  // Ein paar Schüsse von oben, dann weiter: Spätestens jetzt weiß jeder, wo er steckt. fire = so viele Sekunden Schusstakt hat er dort,
  // das sind zwei bis vier Schüsse mit dem Sniper oder ein gutes halbes Magazin mit dem Sturmgewehr.
  spend(L, time) {
    const me = this.b.me, n = me.w?.next?.[me.slot] ?? 0;
    if (n > time && n > L.next + 0.01) { L.next = n; L.fire -= this.b.env.weapons[me.slot]?.rate ?? 1; if (L.fire <= 0) L.t = Math.min(L.t, time + 0.5); }
  }
  // Ziele, an denen man selbst länger nicht war, wo etwas los sein könnte und wo nicht schon alle hinlaufen.
  // Entfernungen sind echte Laufzeiten, Wenden inbegriffen: Lieber im Bogen weiter als mit Vollbremsung zurück.
  wander(s, time) {
    const b = this.b, m = b.motor, nav = b.nav, r = b.rng, P = this.P, S = this.sight, at = this.start(s), top = [], salt = r.int(1, 1e9);
    if (at < 0) return;
    const G = this.grudge && time < this.grudge.t ? this.grudge : null;
    this.roamT = time; b.env.plans = (b.env.plans ?? 0) + 1; // zählt wie eine Wegsuche, die anderen warten dann kurz
    // Jedes Mal ein etwas anderer Weg
    const A = b.me.allow, reach = !A || A.some((i) => (b.env.weapons[i]?.best?.[1] ?? 0) > 20); // nur mit der Rohrzange in der Hand bringt ein Ausguck nichts
    const up = reach && r.chance(0.2 + 0.6 * Math.max(P.high, P.over)) ? r.range(0.7, 1.5) : 0; // mal bleibt er unten, mal zieht es ihn nach oben: aufs Dach, über die Container, aufs Schiff
    const swing = this.swing(s), low = S.base + 1.5, vary = (e) => { let h = Math.imul(e.a * 73856093 ^ e.b * 19349663 ^ salt, 0x5bd1e995); h ^= h >>> 15; return ((h >>> 0) / 4294967296 * 0.7 + (up && nav.y[nav.nodes[e.b]] < low ? up * 0.35 : 0)) * e.cost + swing(e); };
    m.extra = vary;
    // Wer gern lauert, sucht sich gezielt einen Ausguck, den er in ein paar Sekunden erreicht. Die anderen schauen sich zufällig um.
    const nest = up > 0 && P.hold > 0.2 && !this.law.thirst && !this.law.fast, want = nest ? 5 : 5 * b.style.roam + (up ? 1 : 0), list = S.around(nav.own[at], want + 1.5, m.allow);
    const pool = nest && S.nests.length ? S.nests.filter((k) => S.mark[k] === S.run && S.D[k] < want + 1.5) : null, tries = pool?.length ? pool.length : 24;
    for (let i = 0; i < tries && list.length > 4; i++) {
      const k = pool?.length ? pool[i] : list[Math.floor(r.next() * list.length)], c = nav.nodes[k], x = nav.X(c), z = nav.Z(c), t = S.D[k];
      if (t < (nest ? 1 : 2) || nav.comp[k] !== nav.mainPart || nav.drop[c] < 1) continue;
      let q = -(nest ? t * 1.4 : Math.abs(t - want)) * 0.3 - this.bend(k, nav.own[at], s) + r.range(0, 1.1) + clamp(Math.log2(S.flow[k] + 0.01), -3, 2) * 0.25; // dorthin, wo man durchkommt
      const old = this.been.get(block(x, z));
      if (old !== undefined) q -= 1.3 * Math.exp((old - time) / 25);
      q += up * (S.view[k] * (nest ? 5 : 3) + clamp01((nav.y[c] - S.base - 1) / 5) * (nest ? 1.5 : 0.6));
      if (G) q += 1.6 * Math.exp(-hyp2(G.x - x, G.z - z) / 14);
      if (this.left && time < this.left.t) q -= 2.5 * Math.exp(-hyp2(this.left.x - x, this.left.z - z) / 12); // eben noch dort oben gelauert: jetzt woanders hin
      for (const [id, g] of S.goals) if (id !== b.id && time - g.t < 6 && hyp2(g.x - x, g.z - z) < 13) q -= 0.5;
      for (const f of b.senses.list.values()) if (time - f.lastT < 12 && f.f.alive && hyp2(f.x - x, f.z - z) < 14) { q += P.noise * 0.7; break; }
      if (top.length < 3 || q > top[top.length - 1].q) { top.push({ c, q, x, z, view: up ? S.view[k] : 0 }); top.sort((u, v) => v.q - u.q); if (top.length > 3) top.pop(); }
    }
    this.ideas = { top, vary, ride: this.thrill(time) };
  }
  // Nur zum Spaß: Beginnt höchstens ein paar Sekunden entfernt ein langer Ritt über eine Surf-Schräge, nimmt er ihn ab und zu mit, auch wenn es
  // zu Fuß genauso schnell ginge. Gilt direkt nach sight.around(). null = keine Lust oder nichts in der Nähe
  thrill(time) {
    const { nav, rng: r, skill, motor } = this.b, S = this.sight, L = this.law;
    motor.tricks.fancy = null;
    if (time < this.rideT || Math.abs(time - motor.tricks.rodeT) < 10 || L.thirst || L.shove || !r.chance(skill.move.trickUse * 1.2 - 0.25)) return null;
    S.rides ??= nav.edges.flat().filter((e) => e.kind === TRICK && e.style === RIDE && e.acts[0].len > 8 && !motor.tricks.brink(e));
    const near = (n) => (S.mark[n] === S.run ? S.D[n] : Infinity), d = S.rides.reduce((m, e) => Math.min(m, near(e.a)), 6), list = S.rides.filter((e) => near(e.a) < d + 1);
    return list.length ? r.pick(list) : null; // was nah ist, wird auch was: unterwegs kommt oft ein Gegner dazwischen
  }
  // Umdrehen kostet Schwung und sieht ziellos aus: Abzug danach, wie weit der Weg zum Knoten k am Anfang von der Laufrichtung abweicht.
  // Gilt direkt nach start() und sight.around(from). Wer steht (Spawn), geht am liebsten dorthin, wo er hinschaut.
  bend(k, from, s) {
    const S = this.sight, nav = this.b.nav, o = this.o, v = hyp2(s.vx, s.vz), yaw = this.b.yaw;
    if (k === from) return 0;
    while (S.D[k] > 0.8 && S.from[k] !== from) k = S.from[k];
    const c = nav.nodes[k], x = nav.X(c) - o.x, z = nav.Z(c) - o.z, l = hyp2(x, z) || 1;
    return (1 - (v > 3 ? (x * s.vx + z * s.vz) / (l * v) : (x * -Math.sin(yaw) + z * -Math.cos(yaw)) / l)) * Math.max(6, v) * 0.11;
  }
  depart(s, time, top, vary, ride) {
    const b = this.b, m = b.motor;
    if (ride) {
      m.tricks.fancy = ride;
      if (m.allow(ride) < Infinity && this.go(s, ride.to, vary, false, ride) && m.route.pts.some((p) => p.link === ride)) {
        this.rideT = time + b.rng.range(2, 5); this.post = null;
        this.sight.goals.set(b.id, { x: b.nav.X(ride.to), z: b.nav.Z(ride.to), t: time });
        return true;
      }
      m.tricks.fancy = null;
    }
    for (const g of top) if (this.go(s, g.c, vary)) {
      this.sight.goals.set(b.id, { x: g.x, z: g.z, t: time });
      const stay = this.P.hold * b.rng.range(5, 11);
      this.post = g.view > 0.2 && stay > 1 && !this.law.thirst && !this.law.fast ? { c: g.c, t0: time, t: 0, stay, tries: 0, fire: b.rng.range(2, 4.5), next: 0 } : null;
      return true;
    }
    // Nichts in der Nähe (Insel, Sackgasse): irgendwohin auf der Karte
    for (let i = 0; i < 4; i++) if (this.go(s, b.nav.nodes[b.rng.pick(b.nav.home)])) return true;
    return false;
  }
  // Aufschlag für Kanten, die direkt hinter mir liegen: So viele Sekunden kostet das Umdrehen bei diesem Tempo
  swing(s) {
    const nav = this.b.nav, v = hyp2(s.vx, s.vz), { vx, vz } = s;
    if (v < 4) return () => 0;
    this.start(s);
    const { x, z } = this.o;
    return (e) => {
      if (e.kind === TRICK) {
        // Der Anlauf beginnt gleich hier, liegt aber nicht voraus: Das klappt fast nie (1 von 8) und endet in zwei Kehrtwenden
        const fx = nav.X(e.from), fz = nav.Z(e.from), near = hyp2(fx - x, fz - z), ax = near < 1.5 ? nav.X(e.to) - fx : fx - x, az = near < 1.5 ? nav.Z(e.to) - fz : fz - z;
        return near < 7 && ax * vx + az * vz < 0.5 * hyp2(ax, az) * v ? 4 : 0;
      }
      const c = nav.nodes[e.b], dx = nav.X(c) - x, dz = nav.Z(c) - z, d = hyp2(dx, dz);
      return d > 8 || d < 0.7 ? 0 : Math.max(0, 0.1 - (dx * vx + dz * vz) / (d * v)) * v * 0.07;
    };
  }

  // Route setzen. extra = Aufschlag je Kante in Sekunden. Mitten im Sprung wird nicht umgeplant, außer es eilt.
  go(s, cell, extra = null, now = false, via = null) {
    const m = this.b.motor;
    if (cell < 0) return false;
    if (m.link && !s.ground && !now && !m.route.done) return true;
    if (m.must && !now && !m.route.done && !this.b.target?.vis) { // auf dem Weg zu einer Schräge: Solange er keinen sieht und es dort drüben nicht eilt, zieht er das durch
      const nav = this.b.nav, left = m.mustT - s.time;
      if (left > -1.5 && left < (hyp2(nav.X(cell) - s.x, nav.Z(cell) - s.z) > 18 ? 6 : 2.5)) return true;
    }
    if (this.b.target?.vis) { const x = extra; extra = (e) => (e.kind === TRICK ? Infinity : x ? x(e) : 0); } // Kunststücke gibt es nur, wenn die Augen frei sind
    if (this.law.shove) { const x = extra, S = this.sight; extra = (e) => (x ? x(e) : 0) + S.rim(e.b, 6) * 0.5; } // wo jeder Treffer schubst, ist der Kai ein schlechter Weg
    if (now) m.route.clear();
    return m.goTo(s, cell, extra, via);
  }

  /* ------------------------------------------------------------- Blick */
  // null = Blick folgt der Laufrichtung
  watchPoint(s, time) {
    const b = this.b, nav = b.nav;
    if (this.joy && b.mode === 'fight' && !b.target) return this.joy.spot;
    if (b.mode === 'push' && b.target) return time - this.note(b.target).seen < 0.6 || this.clear(s, b.target, time) ? b.target : this.corner(s, b.target, time);
    for (const c of this.foes) if (time - c.hurtT < 1.2 && !c.vis && b.mode !== 'flee') return this.clear(s, c, time) ? c : this.corner(s, c, time); // Treffer von irgendwo: umdrehen
    if (b.mode === 'hunt' && this.trace && this.spot >= 0 && !b.motor.link) {
      const w = this.eyeSpot, T = this.trace, c = nav.nodes[this.spot];
      if (this.search) { w.x = nav.X(c); w.y = nav.y[c]; w.z = nav.Z(c); } else { w.x = T.x; w.y = T.y; w.z = T.z; }
      const d = hyp2(w.x - s.x, w.z - s.z);
      if (d < 16 && d > 1.5) return this.clear(s, w, time) ? w : this.corner(s, w, time);
    }
    if (b.mode === 'fight' && !b.target && (this.rest ?? this.flee)?.on) return this.lookout(s, time);
    if (b.mode === 'fight' && !b.target && this.post?.t) return this.scan(s, time);
    return b.hands.glance ?? null; // kurz zur Seite, wenn sich dort etwas öffnet (macht hands.js)
  }
  // Lohnt der Blick dorthin? Auf Blech direkt vor der Nase starrt niemand, dann schaut er lieber, wohin er läuft.
  clear(s, w, time) {
    if (time >= this.wallT) {
      this.wallT = time + 0.1;
      const eye = s.y + eyeOf(this.b.me), dx = w.x - s.x, dy = w.y + 1.3 - eye, dz = w.z - s.z, d = hyp3(dx, dy, dz) || 1, l = Math.min(d, 6);
      this.wall = this.b.world.ray(s.x, eye, s.z, dx / d, dy / d, dz / d, l).t < l - 0.3;
    }
    return !this.wall;
  }
  // Die Kante, hinter der er steckt: Dort taucht er zuerst wieder auf, also wartet da das Fadenkreuz. null = keine in der Nähe des Blicks
  corner(s, w, time) {
    if (time < this.edgeT) return this.edge;
    this.edgeT = time + 0.1;
    const dx = w.x - s.x, dz = w.z - s.z, d = hyp2(dx, dz) || 1, eye = s.y + eyeOf(this.b.me), dy = (w.y + 1.3 - eye) / d, E = this.edgeSpot;
    for (let i = 0; i < 12; i++) {
      const a = (0.08 + (i >> 1) * 0.12) * (i & 1 ? -this.edgeA : this.edgeA), c = Math.cos(a), q = Math.sin(a), x = dx * c - dz * q, z = dz * c + dx * q;
      if (this.b.world.ray(s.x, eye, s.z, x / d, dy, z / d, d).t < d * 0.92) continue;
      this.edgeA = Math.sign(a); // beim nächsten Mal zuerst auf derselben Seite suchen, sonst springt der Blick
      E.x = s.x + x; E.y = w.y; E.z = s.z + z; E.hurtT = w.hurtT;
      return this.edge = E;
    }
    return this.edge = null;
  }
  // Vom Ausguck aus: eine Gasse beobachten, auf der oft jemand läuft, kurz warten, die nächste
  scan(s, time) {
    const b = this.b, nav = b.nav, r = b.rng, eye = s.y + eyeOf(this.b.me);
    if (this.glance && time < this.glance.t) return this.glance;
    let best = null, top = -1e9;
    for (const c of b.senses.list.values()) if (c.f.alive && time - c.lastT < 1 && !c.vis && c.dist > 8 && r.chance(0.7)) return this.glance = { x: c.x, y: c.y, z: c.z, t0: time, t: time + r.range(0.9, 1.6) }; // da war was
    for (const i of this.sight.lanes) {
      const c = nav.nodes[i], x = nav.X(c), z = nav.Z(c), d = hyp2(x - s.x, z - s.z);
      if (d < 10 || (this.glance && hyp2(x - this.glance.x, z - this.glance.z) < 6) || !b.world.sees(s.x, eye, s.z, x, nav.y[c] + 1.2, z)) continue;
      const v = r.range(0, 1.3) - Math.abs(wrap(yawTo(x - s.x, z - s.z) - b.yaw)) * 0.55; // schwenken statt herumreißen
      if (v > top) { top = v; best = { x, y: nav.y[c], z, t0: time, t: time + r.range(1, 2.1) }; }
    }
    return best ? this.glance = best : this.lookout(s, time);
  }
  // Der Nächste, der gerade zu hören ist, aber nicht zu sehen
  heard(s, time, far) {
    let best = null;
    for (const c of this.foes) { const d = hyp3(c.x - s.x, c.y - s.y, c.z - s.z); if (!c.vis && time - c.lastT < 0.7 && d < far) { far = d; best = c; } }
    return best;
  }
  // Einer läuft oben herum: zu der Kante schauen, über die er gleich guckt. Der Blick wandert so lange nach oben, bis er am Blech vorbeikommt.
  above(s, c) {
    const eye = s.y + eyeOf(this.b.me), dx = c.x - s.x, dz = c.z - s.z, d = Math.max(1, hyp2(dx, dz)), E = this.edgeSpot;
    for (let a = Math.atan2(c.y + 1.2 - eye, d); a < 1.25; a += 0.1) {
      const y = Math.tan(a) * d, l = hyp2(d, y);
      if (this.b.world.ray(s.x, eye, s.z, dx / d * d / l, y / l, dz / d * d / l, Math.min(l, 9)).t < Math.min(l, 9)) continue;
      E.x = s.x + dx / d * 6; E.z = s.z + dz / d * 6; E.y = eye + Math.tan(a) * 6 - 1.3; E.hurtT = -9;
      return E;
    }
    return null;
  }
  // In Deckung: dahin schauen, wo am ehesten jemand kommt
  lookout(s, time) {
    const b = this.b, ear = b.skill.sense.tactics > 0.15 && this.heard(s, time, 14);
    if (ear) { const w = ear.y > s.y + 1.4 ? this.above(s, ear) : this.clear(s, ear, time) ? ear : this.corner(s, ear, time); if (w) return w; }
    if (this.glance && time < this.glance.t) return this.glance;
    let best = null, top = -1e9;
    const base = b.rng.range(0, Math.PI / 5), eye = s.y + eyeOf(this.b.me);
    for (let i = 0; i < 10; i++) {
      const a = base + i * Math.PI / 5, x = -Math.sin(a), z = -Math.cos(a), t = Math.min(30, b.world.ray(s.x, eye, s.z, x, 0, z, 30, true).t);
      let v = Math.min(t, 18) * 0.05 + b.rng.range(0, 0.7) - (t < 8 ? 0.4 : 0), up = null; // auf eine Wand vor der Nase starrt niemand
      for (const f of (this.rest ?? this.flee)?.foes ?? []) {
        const q = (x * (f.x - s.x) + z * (f.z - s.z)) / (hyp2(f.x - s.x, f.z - s.z) || 1);
        v += 0.6 * q;
        if (q > 0.8 && t < 8 && f.y > s.y + 1.2) up = f; // er ist da oben: zur Kante schauen, über die er gleich guckt
      }
      if (t > 2.5 && v > top) { top = v; best = { x: s.x + x * 8, y: s.y, z: s.z + z * 8, t: time + b.rng.range(0.7, 1.9), up }; }
    }
    const E = best?.up && this.above(s, best.up);
    if (E) { best.x = E.x; best.y = E.y; best.z = E.z; }
    return this.glance = best;
  }
}
