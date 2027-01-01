// Beine des Bots: macht aus „da will ich hin“ Tastendrücke. Kennt nur W, A, S, D, Leertaste, Slide und die Maus.
//
// Boden: geradeaus zum weitesten Punkt der Route, den man direkt erreicht (route.carrot).
// Luft:  Der Bot rechnet mit der echten Luftphysik voraus, wo er mit verschiedenen Zielrichtungen landet und wie es von
//        dort weitergeht, und nimmt die beste. Pro Tick ein Versuch. Genauso entscheidet sich, ob ein Hop überhaupt lohnt.
// Kanten: Hochziehen, weite Sprünge, Sprungplatten und Tricks laufen als eigener Ablauf (link).
import { M } from '../../js/move.js';
import { DEG, clamp, hyp2, lerp, wrap, yawTo } from './core.js';
import { CLIMB, DROP, HOOK_GAP, JUMP, PAD, TRICK, DX, DZ } from './nav.js';
import { PACE, Route } from './route.js';
import { curve } from './skill.js';
import { BLAST, HOOK, SWING as ROPE, Tricks } from './tricks.js';

const G = M.gravity, TICK = M.tick;
const SWING = 0, STEER = 1, KEYS = 2;          // Lenken in der Luft: Air-Strafe, W mit Blick, Tasten bei festem Blick
const H = 1 / 32, SWEEP = 3;                   // Schrittweite beim Vorausrechnen; Kollision und Tastenwahl alle SWEEP Schritte
const LEDGE = M.ledge - 0.06;                  // beim Planen etwas weniger Klimmzug, als wirklich geht

// Über 21 m/s greift Air-Strafe immer schlechter. grip: so schnell (rad/s) kann die Flugbahn dem Blick dabei höchstens folgen
const softly = (v) => (v < M.softCap ? 1 : Math.max(0.05, 1 - (v - M.softCap) / (M.hardCap - M.softCap)));
const grip = (v) => 66 / v * softly(v);
// Rechenplatz für flight(). Eine Kommazahl, die als Argument durch eine Funktion geht, legt der Browser jedes Mal neu in den Speicher, und
// hier sind es hunderte Schritte je Tick. AIR: 0/1 Tempo x/z, 2/3 sin/cos vom Blick, 4 Zeit, 5/6 gewünschtes Tempo, 7 so gut bremst Gegenlenken,
// 8 = 1: Tasten zur Schräge (Normale 9/10) zählen gerade nicht. WAY: Ort und Weg für sweep().
const AIR = new Float64Array(11), WAY = new Float64Array(6);
// So lange nach einem Absprung (s) bremst Gegenlenken kaum (Wand), oder wirkt keine Taste, die zurück zur Schräge zeigt. Beides wie in airMove().
const STIFF = 0.45, NUMB = 0.35;
// Wohin er in dieser Zeit schaut, damit wenigstens W zählt: an der Schräge entlang statt zu ihr hin
const along = (yaw, nx, nz) => { const x = -Math.sin(yaw), z = -Math.cos(yaw), l = hyp2(nx, nz) || 1, d = (x * nx + z * nz) / l - 0.03; return d > 0 ? yaw : yawTo(x - nx / l * d, z - nz / l * d); };
const sweep = (W, tall) => W.box(WAY[0], WAY[1], WAY[2], WAY[3], WAY[4], WAY[5], M.r, tall ? M.tall : M.low);
// Luftlenkung für die Zeit AIR[4] mit festen Tasten, rechnet wie airMove() in move.js. Das neue Tempo steht danach in AIR[0] und AIR[1].
function shove(f, r) {
  const sy = AIR[2], cy = AIR[3], h = AIR[4];
  let x = AIR[0], z = AIR[1], cap = M.strafeCap, turned = false;
  if (AIR[8] && (cy * r - sy * f) * AIR[9] - (cy * f + sy * r) * AIR[10] < 0) return;
  const v = Math.sqrt(x * x + z * z);
  if (f) {
    const l = r ? Math.SQRT1_2 : 1, wx = (-sy * f + cy * r) * l, wz = (-cy * f - sy * r) * l, ahead = f > 0 && r && v > M.run * 0.6 ? (-x * sy - z * cy) / v : 0;
    if (ahead > 0.1) {
      const a = Math.atan2((x * cy - z * sy) / v * r, ahead), w = Math.min(9, 78 / v) * h;
      if (a < 0 || a > 0.8) { // Tempo zum Blick hin drehen
        const ux = a < 0 ? -sy : wx, uz = a < 0 ? -cy : wz, max = a < 0 ? w : w / 2;
        const t = clamp(Math.atan2(x * uz - z * ux, x * ux + z * uz), -max, max), c = Math.cos(t), n = Math.sin(t), q = x * c - z * n;
        z = x * n + z * c; x = q;
      }
      cap *= 0.6; turned = true;
    } else {
      const d = x * wx + z * wz, add = Math.min(M.run - d, (d < 0 ? AIR[7] : M.airAccel) * M.run * h);
      if (add > 0) { x += wx * add; z += wz * add; }
      if (d > 0 && v > 0.5) {
        const n = Math.sqrt(x * x + z * z), k = M.control * d * d / (v * v) * h, a = x + wx * k, b = z + wz * k, q = n / (Math.sqrt(a * a + b * b) || 1);
        x = a * q; z = b * q;
      }
      AIR[0] = x; AIR[1] = z;
      return;
    }
  }
  // zur Seite: schiebt, bis das Tempo in diese Richtung bei cap ist
  const wx = cy * r, wz = -sy * r, u = Math.sqrt(x * x + z * z), add = Math.min(cap - (x * wx + z * wz), M.strafeAccel * softly(u) * h);
  if (!(add <= 0)) {
    let a = wx * add, b = wz * add;
    const d = u > 0.5 ? (a * x + b * z) / u : 0;
    if (d < 0) { a -= x / u * d * M.strafeKeep; b -= z / u * d * M.strafeKeep; }
    x += a; z += b;
  }
  if (turned) { const now = Math.sqrt(x * x + z * z); if (now < v) { x *= v / now; z *= v / now; } }
  AIR[0] = x; AIR[1] = z;
}

// Statt einer Richtung: in der Luft abbremsen (S), oder auf den Punkt this.spot zu und dort ankommen, notfalls gebremst.
// SLOW + Richtung: dorthin, aber bis aufs Lauftempo SAFE abgebremst
const BRAKE = 1e3, SPOT = 2e3, SLOW = 50, SAFE = 11;
const DOOM = 2;                                // Aufschlag (s) für eine Landung am Wasser, bei der noch niemand nachgesehen hat, ob ein Hop sie rettet
const RISKY = 3;                               // Aufschlag (s) für einen Flug, der nur ohne jeden Fehler gut geht
const DROWN = 3;                               // so viel Zeit (s) kostet ein Sturz ins Wasser beim Vergleichen
const CRASH = 0.04;                            // Aufschlag (s) für jeden m/s, den er an einer Wand liegen lässt
export const CARRY = { legs: 1.35, gas: 7, top: 17 }; // Heiße Kartoffel (POTATO in js/modes.js): Wer sie hat, läuft legs-mal so schnell und wird in der Luft mit gas m/s² bis top m/s schneller
const PLATE = 50;                              // auf einer Sprungplatte gelandet, zu der er nicht wollte: zählt wie so ein Aufprall, also zwei Sekunden, ist aber besser als Wasser
// Zustand eines gerechneten Flugs abschreiben. Einzeln statt mit Object.assign, das dauert hier zwanzigmal so lang.
const copy = (o, F) => {
  o.x = F.x; o.y = F.y; o.z = F.z; o.v = F.v; o.a = F.a; o.vy = F.vy; o.yaw = F.yaw; o.w = F.w; o.t = F.t; o.slideT = F.slideT; o.up = F.up; o.fly = F.fly; o.hold = F.hold; o.key = F.key; o.soft = F.soft; o.lock = F.lock; o.lx = F.lx; o.lz = F.lz;
  o.fast = F.fast; o.fastA = F.fastA; o.c = F.c; o.bang = F.bang; o.void = F.void; o.T = F.T; o.q = F.q; o.run = F.run; o.best = F.best; o.phi = F.phi; o.next = F.next; o.dad = F.dad; o.pen = F.pen;
  return o;
};
// Freies Schwingen: wohin er nach einem Ankerpunkt schaut (Winkel neben dem Weg, Höhe, in rad)
const LOOKS = [[0, 0.5], [0, 0.26], [0.3, 0.35], [-0.3, 0.35]];
const FAN = [0, 14, -14, 32, -32, 56, -56, 84, -84, 112, -112, 145, -145, 180]; // Richtungen beim Planen (Grad)
const SHORE = [0, 0.35, -0.35, null, 0.8, -0.8, 1.4, -1.4, 2.1, -2.1, 3.1]; // Auswege im Kampf, ab der Flugrichtung (null = bremsen)
// Suche über mehrere Hops: [Richtungen, beste behalten] je Ebene
const SEARCH = [[[3, 1], [3, 0]], [[5, 2], [5, 0]], [[7, 3], [7, 3], [5, 0]], [[9, 3], [7, 4], [5, 0]]];

export class Motor {
  constructor(nav, world, skill, rng) {
    this.nav = nav; this.world = world; this.skill = skill; this.rng = rng; this.top = nav.map.max?.[1] ?? Infinity;
    this.route = new Route(nav);
    this.tricks = new Tricks(this); this.waits = true; // versteht null von tricks.start: noch nicht, gleich wieder fragen
    this.bad = new Map();        // Kanten, an denen der Bot gescheitert ist -> Zeitpunkt
    this.skip = new Map();       // Tricks, die gerade nicht gehen -> gesperrt bis
    this.tested = new Map();     // JUMP-Kanten, die schon durchgerechnet sind -> geht oder nicht
    this.stats = { stuck: 0, fail: 0, links: 0, water: 0 };
    const m = skill.traits.move, s = skill.move.strafe;
    // Air-Strafe: Pendeln des Blicks (om: Takt, peak: höchstes Blicktempo), lag: Finger später als Maus
    this.k = {
      swing: s > 0.35, om: lerp(6, 9.6, s), peak: lerp(1.6, 5, s), lag: lerp(0.1, 0, s),
      hold: lerp(0.15, 0.08, m), // so lange bleibt eine Taste mindestens unten (s)
      look: lerp(7, 12, m), turn: lerp(4.4, 5.6, m), // Blick: wie straff, und höchstes Drehtempo am Boden (rad/s)
      stop: curve(m, 0.85, 0.42, 0.08, 0), rest: curve(m, 2.6, 0.9, 0.4, 0.3), // so oft läuft er nach einem Hop erstmal weiter, und wie lange (s)
      plump: m < 0.25, search: SEARCH[m > 0.85 ? 3 : m > 0.55 ? 2 : m > 0.25 ? 1 : 0], deep: m > 0.25 ? 1 : 0,
      risk: 0.3 + skill.move.hopMiss * 6, // so viel Zeit (s) kostet eine Landung, von der ihn nur ein gelungener Hop vor dem Wasser rettet
      pace: lerp(10, 15.5, m), lazy: lerp(0.1, 0, m), // Schnitt auf Strecke (m/s), Vorliebe fürs Laufen (s)
    };
    // Ein gerechneter Flug: erst Startzustand, danach Landung (c = Zelle) und Bewertung
    this.F = { x: 0, y: 0, z: 0, v: 0, a: 0, vy: 0, yaw: 0, w: 0, t: 0, slideT: 0, up: 0, fly: 0, hold: 0, key: 0, soft: 0, lock: 0, lx: 0, lz: 0, fast: 0, fastA: 0, c: -1, bang: 0, void: 0, T: 0, q: 0, run: 0, best: 0, phi: 0, next: null, dad: null, pen: 0 };
    this.lists = [0, 1, 2].map(() => ({ n: 0, a: Array.from({ length: 5 }, () => ({ ...this.F })) })); // beste Landungen je Ebene
    this.S = { ...this.F }; this.S2 = { ...this.F }; this.E = { ...this.F };
    this.base = { ...this.F, at: 0, ok: false }; // Zustand, in dem die laufende Suche fertig ist und er umlenken kann
    this.V = { x: 0, z: 0 }; this.P = { f: 0, r: 0 }; this.U = { x: 0, z: 0 };
    this.spot = { x: 0, y: 0, z: 0, on: false }; this.held = { f: 0, r: 0, t: -9, q: 0, n: 0 };
    this.rope = { kind: TRICK, style: ROPE, hook: true, odds: 1, own: 2, from: 0, at: 0, to: 0, x: 0, z: 0, dx: 0, dz: 0, v: 9.6, run: 2, acts: [{ kind: HOOK, x: 0, y: 0, z: 0, nx: 0, nz: 0, side: 0, len: 0, rd: 0, jo: 0 }] };
    this.anchors = []; this.picks = []; this.near = []; this.swings = 0;
    this.reset();
  }

  reset() {
    this.route.clear(); this.tricks.reset();
    this.anchors.length = this.picks.length = 0; this.reelT = this.huntT = -9; this.reelQ = 1e9; this.hopeT = Infinity;
    this.cell = -1; this.time = -9; this.seen = -9; this.freeSeen = 1e9; this.extra = null;
    this.yaw = null; this.w = 0; this.side = this.rng.sign(); this.key = this.side; this.sideT = 0; this.swingT = -9;
    this.f = this.r = 0; this.keyT = -9; this.keyYaw = 0;
    this.phi = 0; this.stage = 0; this.idx = 0; this.planT = -9; this.next = null; this.landAt = Infinity; this.landC = -1; this.due = 0;
    this.lost = this.sunk = this.spot.on = false; this.sureT = -9; this.sureI = 0; this.sureQ = 1e9; this.sureP = null; this.sureRun = 0;
    this.best = 0; this.bestPhi = 0; this.tryT = -9; this.tryI = 0; this.burst = 0;
    this.hopErr = 0; this.hopSkip = this.tired = false; this.lastTap = -9; this.slideNow = false; this.slideT = -9; this.haltT = -9;
    this.wasOn = true; this.wasUp = false; this.bumpT = -9; this.legs = 1; this.gas = 0; this.ownT = this.pinT = this.slipT = -9; this.slipAt = Infinity; this.pin = this.solid = false;
    this.link = this.flew = null; this.retry = null; this.retryT = -9; this.after = -1; this.over = false;
    this.must = null; this.mustT = 0; this.calm = -9; this.refT = -9; this.refX = 0; this.refY = 0; this.refZ = 0; this.stuckN = 0; this.freeT = -9; this.freeF = 0; this.freeR = 0; this.jamT = -9;
    this.bestEta = this.lastEta = Infinity; this.bestEtaT = 0; this.lostT = this.kneeT = -9; this.plungeT = this.brinkT = -9;
    this.stats ??= { stuck: 0, fail: 0, links: 0, water: 0 };
  }

  /* ------------------------------------------------------------- Zielsuche */
  allow = (e, g) => {
    let x = this.extra ? this.extra(e) : 0;
    if (e.kind <= DROP) return x; // Laufen und Fallen klappt immer
    if (this.tested.get(e) === false || this.out(e)) return Infinity;
    if (e.kind === TRICK) {
      if (this.time - this.freeSeen > 0.3) return Infinity; // Tricks brauchen die Maus, und die gehört gerade einem Gegner
      x += this.tricks.extra(e, g);
      if (x === Infinity || this.time < (this.skip.get(e) ?? -9)) return Infinity;
    }
    const b = this.bad.get(e);
    if (b !== undefined) { if (this.time - b.t < 25) return b.n * 4 + x; this.bad.delete(e); }
    // Schwache Bots springen nur, wenn es keinen anderen Weg gibt (vom Ponton kommt man sonst nie weg)
    if (e.kind === JUMP) x += this.skill.traits.move < 0.2 ? 4 : 0.35;
    return Math.max(x, 0.05 - e.cost); // Bonus für Tricks darf keine Kante umsonst machen, sonst läuft eine Suche im Kreis
  };
  // Klappt der Sprung überhaupt? Einmal mit gutem Absprung nachgerechnet (wie in runLink), sobald er auf einem Weg liegt.
  can = (e) => {
    const slide = e.kind === TRICK && !e.acts.length; // Slidesprung: hat keine Karte nachgerechnet, bei der das Netz erst im Spiel gebaut wird
    if (e.kind !== JUMP && !slide) return true;
    let ok = this.tested.get(e);
    if (ok !== undefined) return ok;
    const n = this.nav, F = this.S2, P = this.spot, { x: px, y: py, z: pz } = P, c = slide ? e.at : e.from, x = n.X(c), z = n.Z(c), tx = n.X(e.to), tz = n.Z(e.to), a = yawTo(tx - x, tz - z);
    for (let i = 0; i < (slide ? 1 : 2) && !ok; i++) { // geradeaus oder gebremst auf den Punkt
      Object.assign(F, { x: x - e.dx * 0.05, y: n.y[c] + 0.01, z: z - e.dz * 0.05, v: slide ? e.v : M.run - 0.3, a, yaw: a, w: 0, vy: M.jump, t: 0, up: 0, fly: 0, hold: 0, key: 0, soft: 0, lock: 0, fast: 0, bang: 0, void: 0 });
      P.x = tx; P.y = n.y[e.to]; P.z = tz;
      ok = this.flight(F, i ? SPOT : a, STEER) === 1 && Math.abs(F.y - n.y[e.to]) < 0.7 && hyp2(F.x - tx, F.z - tz) < 4;
    }
    P.x = px; P.y = py; P.z = pz;
    this.tested.set(e, ok); // nicht an der Kante merken: Das Netz teilen sich alle Bots, sonst hinge ein Match vom vorigen ab
    return ok;
  };
  out(e) { return this.nav.y[e.to] > this.top && this.nav.y[e.from] <= this.top; } // führt auf die hohen Außenwände, von dort fiele er aus der Karte
  dud = (e) => (this.out(e) || (e.style === BLAST && !this.tricks.loaded()) ? Infinity : 0); // Raketensprung ohne Rakete: Davor stünde er für immer, dann lieber kein Weg
  sane = (e) => (this.tested.get(e) === false ? Infinity : this.dud(e)); // wenn allow alles sperrt: wenigstens keine Sprünge, die nicht gehen
  // extra(kante): zusätzlicher Aufschlag in Sekunden, gilt auch beim Neuplanen bis zum nächsten goTo
  // via: Diese Kante muss auf dem Weg liegen, das Ziel ist dann ihr Ende. Geht es so nicht, ist es ein normaler Weg.
  goTo(s, cell, extra = null, via = null) {
    this.time = s.time; this.extra = extra;
    if (this.route.goal === cell && !this.route.done && !via) return true;
    this.must = via;
    const T = this.tricks;
    if (T.busy && (T.rescue || (!T.fresh && T.real.i >= 0))) { this.after = cell; return true; } // schon abgesprungen: erst zu Ende bringen
    T.busy = T.eyes = false;
    // Im Flug ab der Stelle planen, an der er landet
    return this.plan(!s.ground && this.landC >= 0 && this.landAt > s.time && this.landAt < s.time + 1.5 ? this.landC : this.here(s), cell);
  }
  plan(from, goal) {
    this.link = this.retry = null; this.think0(this.time); this.burst = 8; this.bestEta = Infinity; this.bestEtaT = this.time;
    if (this.rapid) this.tricks.hookReady = -9; // in s.hookReady stehen bis dahin noch die üblichen drei Sekunden
    this.route.gap = this.rapid ? 0 : HOOK_GAP;
    const via = this.must;
    if (via && goal === via.to && this.allow(via) < Infinity && this.route.plan(from, goal, this.allow, this.can, via)) { this.mustT = this.time + this.route.time - via.cost; return true; } // mustT: dann ist er dort
    this.must = null;
    return this.route.plan(from, goal, this.allow, this.can) || this.route.plan(from, goal, this.sane, this.can) || this.route.plan(from, goal, this.dud);
  }
  here(s) {
    const c = this.nav.cellAt(s.x, s.y, s.z);
    // Mit manchen Waffen und beim Zielen läuft und bremst er langsamer, mit der Heißen Kartoffel schneller, und die zieht ihn in der Luft noch an
    this.legs = s.speedMul || 1; this.gas = this.legs >= CARRY.legs ? CARRY.gas : 0;
    if (c >= 0) this.cell = c;
    return this.cell;
  }

  /* --------------------------------------------------------- Tasten und Maus */
  // Wunschrichtung (Welt) in W/A/S/D relativ zum Blick. Bleibt bei der letzten Wahl, solange sie ungefähr stimmt.
  keys(out, yaw, wx, wz) {
    const l = hyp2(wx, wz);
    if (l < 1e-4) { out.f = out.r = 0; return; }
    const sy = Math.sin(yaw), cy = Math.cos(yaw);
    const f = (-sy * wx - cy * wz) / l, r = (cy * wx - sy * wz) / l;
    const o = this.f || this.r ? (f * this.f + r * this.r) / hyp2(this.f, this.r) : 0;
    if (o > 0.87) { out.f = this.f; out.r = this.r; return; }
    this.f = out.f = f > 0.383 ? 1 : f < -0.383 ? -1 : 0;
    this.r = out.r = r > 0.383 ? 1 : r < -0.383 ? -1 : 0;
  }
  // Dasselbe mit ruhigen Fingern: Eine Taste bleibt ein bisschen unten, bevor sie wechselt
  walk(s, out, wx, wz) {
    const f = this.f, r = this.r;
    if (s.time < this.keyT && this.keyT - s.time < 0.3 && (f || r)) {
      const sy = Math.sin(out.yaw), cy = Math.cos(out.yaw), l = hyp2(wx, wz) || 1;
      if (((-sy * wx - cy * wz) * f + (cy * wx - sy * wz) * r) / (l * hyp2(f, r)) > 0.5) { out.f = f; out.r = r; return; }
    }
    this.keys(out, out.yaw, wx, wz);
    if (this.f !== f || this.r !== r) this.keyT = s.time + this.k.hold;
  }
  tap(out, s) {
    if (s.time - this.lastTap < 0.05) return;
    out.jumpTap = true; this.lastTap = s.time;
  }
  // Blick weich in eine Richtung drehen (gedämpfte Feder, Tempo läuft über Ticks weiter)
  look(out, yaw, want, rate, dt, k = this.k.look) {
    const a = clamp(k * k * wrap(want - yaw) - 2 * k * this.w, -170, 170);
    this.w = clamp(this.w + a * dt, -rate, rate);
    out.yaw = yaw + this.w * dt;
  }

  // Sekunden bis zur Landung (nur kurz davor genau), sonst 9
  landing(s) {
    if (s.ground) return 0;
    if (s.vy > -2) return 9;
    const reach = -s.vy * 0.14 + 0.1;
    const B = this.world.box(s.x, s.y, s.z, s.vx * 0.14, -reach, s.vz * 0.14, M.r, s.h);
    return B.t < 1 && B.ny >= M.walk ? B.t * 0.14 : 9;
  }

  // Wo lande ich mit dieser Geschwindigkeit? Rechnet nur übers Raster, ist also billig.
  predict(x, y, z, vx, vy, vz) {
    const nav = this.nav, dt = 0.05;
    let prev = y;
    for (let t = dt; t < 2.4; t += dt) {
      const h = y + vy * t - G * t * t / 2, px = x + vx * t, pz = z + vz * t;
      if (h < nav.killY) return -1;
      const i = Math.round((px - nav.x0) / 0.5), j = Math.round((pz - nav.z0) / 0.5);
      if (i < 0 || j < 0 || i >= nav.nx || j >= nav.nz) return -1;
      const q = j * nav.nx + i;
      for (let c = nav.start[q], e = nav.start[q + 1]; c < e; c++) if (prev >= nav.y[c] - 0.05 && h <= nav.y[c] + 0.05 && vy - G * t < 0) return c;
      prev = h;
    }
    return -1;
  }

  // Fliegt er von jetzt an ohne Tasten weiter (hop: erst noch abspringen): Kommt er trocken an, ohne gleich wieder hinunterzurutschen?
  // Anders als predict() genau gerechnet, mit Wänden, Kanten und der Breite des Körpers.
  dry(s, hop = false) {
    const F = this.load(s, this.F);
    if (hop) this.launch(F, false); else F.y -= 0.08; // etwas Luft lassen
    F.bang = F.void = F.w = 0; F.hold = 99;
    const r = this.flight(F, BRAKE, STEER);
    return r === 2 || (r === 1 && this.firm(F));
  }
  // Steht er nach dieser Landung sicher? Abgelegene Inseln und der Rand mit zu viel Schwung zählen nicht.
  firm(F) {
    const nav = this.nav, q = F.c;
    return q >= 0 && nav.comp[nav.own[q]] === nav.mainPart && !this.slips(q, F.x, F.y, F.z, -Math.sin(F.a) * F.v, -Math.cos(F.a) * F.v, F.up);
  }
  // Nur mit Tasten, der Blick bleibt beim Gegner: In welche Richtung (phi) muss er lenken, um trocken anzukommen? null = keine reicht
  // hop: erst noch abspringen. Danach steht in this.solid, ob er dort auch wirklich fest steht.
  ashore(s, yaw, hop = false) {
    const v = hyp2(s.vx, s.vz), a = v > 0.5 ? yawTo(s.vx, s.vz) : yaw, nav = this.nav;
    let best = 0, way = null;
    this.solid = false;
    // Zuerst der Plan, den er in diesem Flug schon hatte, bevor der Gegner kam. Er zählt am meisten, denn darauf ist der Sprung ausgelegt.
    for (let i = (this.phi === SPOT ? s.time - this.ownT < 1.2 : this.ownT > s.leftT) ? -1 : 0; i < SHORE.length; i++) {
      const phi = i < 0 ? this.phi : SHORE[i] === null ? BRAKE : a + SHORE[i], F = this.load(s, this.F);
      if (hop) this.launch(F, false);
      F.bang = F.void = F.w = 0; F.yaw = yaw;
      const r = this.flight(F, phi, KEYS);
      if (!r || F.c < 0) continue;
      const firm = r === 1 && this.firm(F), val = r === 2 ? 3 : nav.comp[nav.own[F.c]] !== nav.mainPart ? 1 : firm ? 6 + Math.min(3, this.route.into.wet[F.c]) - i * 0.4 : 2 + 2 * Math.max(0, 1 - F.v / 18);
      if (val > best) { best = val; way = phi; this.solid = firm; this.shoreY = F.y; }
    }
    return way;
  }
  // Ohne Absprung über die Kante geraten, und darunter ist nur Wasser: Die Leertaste zählt noch einen Moment (M.coyote), also schnell hoch und zurück an Land.
  // yaw: wohin der Blick dabei schaut. Gibt die Richtung zurück, in die er dann lenken muss, sonst null.
  slip(s, yaw) {
    const t = s.time;
    if (s.ground || s.hopped || s.mantle || s.run || s.hook || t - s.leftT > M.coyote - 0.008) return null;
    if (this.slipT !== s.leftT) { // eben passiert: so schnell merkt er es, wenn überhaupt
      const m = this.skill.traits.move, r = this.rng;
      this.slipT = s.leftT; this.slipAt = r.chance(lerp(0.5, 1, m)) ? t + lerp(0.05, 0.01, m) * r.range(0.6, 1.4) : Infinity;
    }
    if (t < this.slipAt) return null;
    this.slipAt = Infinity;
    if (this.world.box(s.x, s.y + 0.05, s.z, 0, -0.5, 0, M.r, M.low).t < 1 || this.dry(s)) return null; // nur kurz den Kontakt verloren, oder er kommt so trocken an
    this.ashore(s, yaw);
    if (this.solid && this.shoreY < s.y - 0.6) return null; // weiter unten ist Land, das er so erreicht
    const way = this.ashore(s, yaw, true);
    return this.solid ? way : null;
  }

  swim(s, out, yaw, dt, phi) { this.fly(s, out, yaw, dt, KEYS, 0, phi); }

  // Taucht mitten im Flug ein Gegner auf, will der Blick zu ihm. Dann lenkt er nur noch mit Tasten schräg dazu, und über dem Wasser reicht das oft nicht bis ans
  // Land. So einen Flug bringt er erst zu Ende, wie ein Mensch bei einem weiten Sprung. T: wohin der Blick sonst ginge. Gilt nur, solange die Bewegung ihn noch hat.
  pinned(s, T) {
    const t = s.time, F = this.F;
    if (s.ground || this.tricks.busy || t - this.ownT > 0.03) return this.pin = false;
    if (t < this.pinT && t > this.pinT - 0.1) return this.pin;
    this.pinT = t + 0.06;
    this.load(s, F); F.bang = F.void = 0; F.w = 0; F.v *= 0.96; F.y -= 0.1; F.hold = Math.max(F.hold, this.k.hold);
    if (T) F.yaw = yawTo(T.x - s.x, T.z - s.z);
    return this.pin = !(this.flight(F, this.phi, KEYS) && this.slides(F) < 0.5);
  }

  /* --------------------------------------------------------------- Laufen */
  // Ein Tick auf der Route. free: Der Blick gehört der Bewegung (kein Gegner im Visier).
  travel(s, out, yaw, dt, free, turnRate) {
    if (free || this.tricks.eyes) this.ownT = s.time;
    const ok = this.go(s, out, yaw, dt, free, turnRate);
    this.fingers(s, out);
    return ok;
  }
  // Kein Finger tippt so kurz: Was gedrückt ist, bleibt es mindestens 58 ms, und einen neuen Wunsch gibt es erst, wenn er zwei
  // Ticks lang gilt. Ausnahmen: am Wasser bremsen, und Tricks takten selbst.
  fingers(s, out) {
    const P = this.held, q = out.f * 3 + out.r;
    if (q !== P.q) { P.q = q; P.n = 0; }
    P.n++;
    if (out.f === P.f && out.r === P.r) return;
    // Beim Ausrichten für einen Sprung tippt auch ein Mensch kürzer: 58 ms sind am Boden schon 0,8 m, so trifft er die Sprunglinie nie
    if ((s.time - P.t < (this.link?.back ? 0.025 : 0.058) || P.n < 2) && s.time >= P.t && !this.tricks.busy && this.haltT < s.time) { out.f = P.f; out.r = P.r; }
    else { P.f = out.f; P.r = out.r; P.t = s.time; }
  }
  go(s, out, yaw, dt, free, turnRate) {
    const R = this.route, nav = this.nav, T = this.tricks;
    // Blicktempo aus dem letzten Tick, egal wer die Maus bewegt hat
    const gap = s.time - this.seen > 0.05;
    this.w = gap || this.yaw === null || dt < 1e-4 ? 0 : clamp(wrap(yaw - this.yaw) / dt, -25, 25);
    this.yaw = yaw; this.time = this.seen = s.time;
    if (T.owns ? T.owns(free) : free) this.freeSeen = s.time; else if (this.freeSeen > s.time) this.freeSeen = -9;
    if (gap) { this.think0(s.time); this.phi = s.vx || s.vz ? yawTo(s.vx, s.vz) : yaw; this.refT = s.time; this.refX = s.x; this.refY = s.y; this.refZ = s.z; this.bestEtaT = s.time; }
    out.f = out.r = 0;
    if (s.time < this.slideT) out.slide = true;
    if (s.ground) this.over = this.lost = this.sunk = this.spot.on = false;
    else if (this.sunk && !T.busy && T.save(s, out, yaw, dt, free)) return true; // keine Richtung führt an Land
    if (T.busy && !T.rescue && T.real.i < 0 && !T.e.lift && !s.ground && s.vy > M.jump + 2) { T.busy = T.eyes = false; this.fail(s); } // beim Anlauf auf eine Sprungplatte geraten
    if (T.busy) {
      // Nach dem letzten Baustein ist der Trick nur noch ein freier Flug. Den macht der Flugplaner, mit dem Ziel des Tricks als Vorschlag (SPOT).
      const P = this.spot, to = T.real;
      if (s.ground || T.rescue || to.e !== T.e || to.i < T.e.acts.length) { if (!T.run(s, out, yaw, dt, free, turnRate)) this.fail(s); return true; }
      T.busy = T.eyes = false; T.stats.done++; T.stats.by[T.e.style]++;
      if (this.link) this.flew = { e: this.link.e, goal: R.goal, eta: R.eta(this.link.from) };
      this.endLink(s); P.x = to.tx; P.y = to.ty; P.z = to.tz; P.on = true; this.phi = SPOT;
      this.planT = s.time; this.over = true; this.wasOn = false; this.bumpT = s.bumpT;
    }
    if (R.done) return this.settle(s, out, yaw, dt, free, turnRate);
    const c = this.here(s);
    if (c < 0) return false;

    const g = R.pts[R.pts.length - 1];
    if (hyp2(g.x - s.x, g.z - s.z) < 1.1 && Math.abs(g.y - s.y) < 0.8) { R.i = R.pts.length; this.link = null; return false; }
    // Nach einem Trick gelandet, aber dem Ziel nicht näher: merken, sonst versucht er denselben gleich wieder
    if (s.ground && this.flew) { const w = this.flew; this.flew = null; if (w.goal === R.goal && R.rest(c) > w.eta - 0.2) this.miss(w.e, s.time); }
    if (s.ground && !R.has(c) && this.link?.kind !== TRICK && s.time - this.lostT > 0.2) {
      this.lostT = s.time;
      if (this.link) this.fail(s); else if (!this.plan(c, R.goal)) { R.clear(); return false; }
      if (R.done) return false;
    }
    R.advance(c);
    if (this.watch(s, out, yaw, dt, free, turnRate)) return true;
    if (R.done) return false;

    if (!this.link && !(s.ground && this.next !== null)) this.startLink(s, c, free);
    if (!this.link && !s.ground && this.reach(s, free)) { if (!T.run(s, out, yaw, dt, free, turnRate)) this.fail(s); return true; }
    if (this.link) { if (this.runLink(s, out, yaw, dt, free, turnRate)) return true; if (R.done) return false; }
    if (s.ground) this.ground(s, out, yaw, dt, free, turnRate);
    else {
      const up = this.slip(s, yaw);
      if (up !== null) { this.link = null; this.hop(s, out, up); }
      this.air(s, out, yaw, dt, free, turnRate);
    }
    return true;
  }
  // Angekommen, aber noch in Bewegung: sicher landen und nicht über die Kante rutschen
  settle(s, out, yaw, dt, free, rate) {
    if (this.route.goal < 0 || this.here(s) < 0) return false;
    if (!s.ground) this.air(s, out, yaw, dt, free, rate);
    else if (this.skids(s, 0.06)) this.halt(s, out);
    return false;
  }

  // Richtung zum weitesten geraden Punkt der Route. fly: schon abgesprungen, dann zählt die andere Seite des Sprungs.
  heading(c, x, z, fly = false) {
    const R = this.route, q = R.carrot(c), nav = this.nav, dx = nav.X(q) - x, dz = nav.Z(q) - z, k = fly ? -1 : R.brink(c);
    if (k >= 0 && dx * dx + dz * dz < 1) return yawTo(DX[k], DZ[k]); // ganz hinüber, auch wenn der Weg unten umkehrt
    if (dx * dx + dz * dz > 0.3 && !(fly && R.leaps(q))) return yawTo(dx, dz);
    const n = R.next(q);
    return n < 0 ? yawTo(dx, dz) : yawTo(nav.X(n) - x, nav.Z(n) - z);
  }
  // So weit ist in dieser Richtung Platz für den ganzen Körper (höchstens l). Stufen und Rampen zählen nicht als Hindernis.
  room(s, phi, l) {
    const B = this.world.box(s.x, s.y + M.step + 0.05, s.z, -Math.sin(phi) * l, 0, -Math.cos(phi) * l, M.r, M.low);
    return B.t < 1 && B.ny < M.walk ? B.t * l : l;
  }
  // Dieselbe Richtung, aber ohne an Ecken hängen zu bleiben: carrot rechnet mit Zellen, hier zählt der Körper an der echten Stelle
  aim(s, phi) {
    if (this.nav.wall[this.cell] > 2 || this.room(s, phi, 1.5) > 0.9) return phi;
    const B = this.world.hit, nx = B.nx, nz = B.nz, R = this.route, nav = this.nav;
    // Die weiteste der nächsten Zellen, zu der der ganze Körper durchpasst. Nicht einfach die vierte: Führt der Weg um die Ecke zurück, zeigt sie hinter die Wand.
    let a = this.cell, q = phi, side = 0;
    for (let i = 0; i < 5; i++) {
      const dx = nav.X(a) - s.x, dz = nav.Z(a) - s.z, d = hyp2(dx, dz), y = yawTo(dx, dz);
      side ||= Math.abs(dz * nx - dx * nz) > 0.15 ? dz * nx - dx * nz : 0;
      if (d > 0.15 && this.room(s, y, d) > d - 0.05) { q = y; side = 2; } else if (side === 2) break;
      const b = R.next(a); if (b < 0) break;
      a = b;
    }
    return side === 2 ? q : side > 0 ? yawTo(-nz, nx) : side < 0 ? yawTo(nz, -nx) : phi; // sonst an der Wand entlang, auf der Seite der Route
  }

  // Kniehohe Kante im Weg, etwa eine Rampe von der Seite: springen. Sonst rutscht er an ihr hin und her, bis er die Stelle trifft, an der sie gerade noch flach genug ist.
  knee(s) {
    const nav = this.nav;
    for (let i = 0, a = this.cell; i < 3; i++) {
      a = this.route.next(a); if (a < 0) return false;
      const up = nav.y[a] - s.y; if (up < 0.25) continue;
      const dx = nav.X(a) - s.x, dz = nav.Z(a) - s.z, l = hyp2(dx, dz) || 1, B = this.world.box(s.x, s.y + M.step, s.z, dx / l * 0.4, 0, dz / l * 0.4, M.r, M.low);
      return up < 1 && B.t < 1 && B.ny < M.walk;
    }
    return false;
  }

  /* ---------------------------------------------------------------- Boden */
  ground(s, out, yaw, dt, free, rate) {
    const R = this.route, late = s.time - s.landT, v = hyp2(s.vx, s.vz);
    if (!this.wasOn) {
      this.wasOn = true; this.burst = 8;
      if (this.tired) { this.tired = false; this.next = null; this.burst = 0; this.tryT = s.time + this.k.rest * this.rng.range(0.4, 1.6); }
    }
    // Geplanter Hop: Leertaste kurz nach der Landung. Verpasst er ihn, läuft er erstmal weiter.
    if (this.next !== null && this.hopSkip) { this.next = null; this.tryT = s.time + 0.25; this.burst = 0; }
    if (this.next !== null && this.sureT < s.landT - 0.25) this.next = null; // nicht zu Ende geprüft: tryHop sucht neu
    if (this.next !== null && late < 0.13) {
      const go = this.next;
      // Zu spät gedrückt, am Boden sind pro Tick 1,5 m/s weg. Reicht es noch? Wenn nicht, sucht tryHop neu.
      if (late >= this.hopErr && !this.safe(this.launch(this.load(s, this.F), false), go, free ? (this.k.swing ? SWING : STEER) : KEYS)) this.next = null;
      else {
        if (late >= this.hopErr) this.hop(s, out, go);
        if (free) this.look(out, yaw, go, rate, dt);
        this.walk(s, out, -Math.sin(go), -Math.cos(go));
        return;
      }
    }
    this.next = null;
    if (this.retry && s.time < this.retryT) {
      const e = this.retry, l = Math.min(e.run, 1.7), hx = e.x - e.dx * l - s.x - s.vx * 0.115, hz = e.z - e.dz * l - s.z - s.vz * 0.115;
      if (hyp2(hx, hz) < 8) {
        if (free) this.look(out, yaw, yawTo(e.dx, e.dz), rate, dt);
        if (hyp2(hx, hz) > 0.3) this.walk(s, out, hx, hz); else this.f = this.r = 0;
        return;
      }
    }
    const phi = this.aim(s, this.heading(this.cell, s.x, s.z));
    if (s.time - this.brinkT < 1 && s.time > this.plungeT && this.plunge(s, out, free)) return;
    if (v < 7 && s.time - s.bumpT < 0.06 && s.time > this.kneeT && this.knee(s)) { this.kneeT = s.time + 0.6; this.hop(s, out, phi); return; }
    this.run(s, out, yaw, dt, free, rate, phi, v);
    this.tryHop(s, out, phi, v, free);
  }

  run(s, out, yaw, dt, free, rate, phi, v) {
    if (free) this.look(out, yaw, phi, Math.min(rate, this.k.turn), dt, this.k.look * 0.6);
    const hx = -Math.sin(phi), hz = -Math.cos(phi), lat = s.vx * hz - s.vz * hx, slip = this.falls(this.cell, s.x, s.y, s.z, s.vx, s.vz, s.vy, 1, 0.1);
    if (slip > 0) { // Kante voraus: gegenhalten. Läuft er nur schräg darauf zu, reicht es, seitlich zu bremsen, dann bleibt er in Fahrt (bei festem Blick sind die Tasten dafür zu grob).
      const u = s.vx * hx + s.vz * hz;
      if (free && u > 2 && Math.abs(lat) > 0.8 && !this.falls(this.cell, s.x, s.y, s.z, hx * M.run * this.legs, hz * M.run * this.legs, s.vy, 1, 0.1)) { out.slide = false; this.slideT = -9; this.haltT = s.time; this.keys(out, out.yaw, hx * u - s.vx, hz * u - s.vz); return; }
      if (slip === 1) this.brinkT = s.time;
      this.halt(s, out); return;
    }
    // Seitliche Drift wegdrücken, damit man nach der Landung nicht über die Kante rutscht. Unter 2 m/s lohnt kein Druck auf A oder D, der wäre schon zu viel.
    // Zu einer Wand hin darf er driften, die hält ihn auf.
    const wall = free && Math.abs(lat) >= 2 && this.room(s, yawTo(hz * lat, -hx * lat), 0.7) < 0.65, k = wall || Math.abs(lat) < 2 ? 0 : this.route.into.wet[this.cell] < 4 ? 0.45 : 0.16, d = clamp(lat * k, -8 * k, 8 * k);
    // Anfänger drücken nur W und lenken mit der Maus, dadurch nehmen sie Kurven zu weit
    if (free && this.k.plump && Math.abs(wrap(phi - out.yaw)) < 0.8 && this.route.into.wet[this.cell] > 4 && this.nav.drop[this.cell] > 2) { this.f = out.f = 1; this.r = 0; }
    else this.walk(s, out, hx - hz * d, hz + hx * d);
    // Mit Schwung gelandet und kein Hop geplant: rutschen, am Boden wäre das Tempo sofort weg
    if (v > 10.4 && this.slideNow && s.vx * hx + s.vz * hz > 0.85 * v && !this.link && !this.skids(s, 0.4)) { out.slide = true; this.slideT = Math.max(this.slideT, s.time + 0.06); }
  }
  // Führt der Weg gleich über eine Kante nach unten, unter der nur ein schmaler Streifen liegt, trägt ihn zu Fuß schon der kürzeste
  // Tastendruck darüber hinaus. Dann springt er und lenkt im Flug genau auf den Weg dort unten.
  plunge(s, out, free) {
    const nav = this.nav, R = this.route, P = this.spot, mode = free ? STEER : KEYS;
    let a = this.cell, b = -1;
    for (let i = 0; i < 5 && (b = R.next(a)) >= 0 && nav.y[a] - nav.y[b] < 0.9; i++) a = b;
    if (b < 0 || nav.y[a] - nav.y[b] < 0.9) return false;
    this.plungeT = s.time + 0.03;
    const eta = R.eta(a), low = nav.y[b], ox = (nav.X(b) - nav.X(a)) * 0.3, oz = (nav.Z(b) - nav.Z(a)) * 0.3; // etwas hinter die Mitte, dicht an der Kante stünde er sonst noch oben
    for (let i = 0; i < 3 && b >= 0 && Math.abs(nav.y[b] - low) < 0.6; i++, b = R.next(R.next(b))) {
      P.x = nav.X(b) + ox; P.y = nav.y[b]; P.z = nav.Z(b) + oz;
      if (this.lands(s, SPOT, mode, eta) && this.F.y < low + 0.6 && this.safe(this.launch(this.load(s, this.F), false), SPOT, mode)) { this.hop(s, out, SPOT); P.on = true; return true; }
    }
    return false;
  }
  // Rutscht er nach dieser Landung ins Wasser? Hat er unterwegs etwas gestreift, zählt auch das Tempo von davor: Beim Hochziehen kommt es zurück.
  slides(F) {
    const w = this.falls(F.c, F.x, F.y, F.z, -Math.sin(F.a) * F.v, -Math.cos(F.a) * F.v, F.up);
    return w < 1 && F.fast > F.v + 3 ? Math.max(w, this.falls(F.c, F.x, F.y, F.z, -Math.sin(F.fastA) * F.fast, -Math.cos(F.fastA) * F.fast, F.up)) : w;
  }
  skids(s, late) { return this.falls(this.cell, s.x, s.y, s.z, s.vx, s.vz, s.vy, 1, late) > 0; }
  halt(s, out) {
    if (this.leap(s, out)) return;
    out.slide = false; this.slideT = -9; this.haltT = s.time;
    if (this.freeSeen === s.time && hyp2(s.vx, s.vz) < 4) this.f = this.r = out.f = out.r = 0; // langsam reicht Loslassen, Gegendruck schaukelt sich auf
    else this.keys(out, out.yaw, -s.vx, -s.vz);
  }
  // Zu schnell, um vor dem Wasser noch zum Stehen zu kommen: darüber hinweg springen, wenn dahinter Land ist
  leap(s, out) {
    if (!s.ground || hyp2(s.vx, s.vz) < 9 || s.time - this.lastTap < 0.05 || this.falls(this.cell, s.x, s.y, s.z, s.vx, s.vz, s.vy, 1, 0.01) < 1) return false;
    const mode = this.freeSeen === s.time ? (this.k.swing ? SWING : STEER) : KEYS, a = yawTo(s.vx, s.vz);
    let best = 90, phi = 0;
    for (let i = 0; i < 5; i++) {
      const p = a + FAN[i] * DEG, j = this.rate(this.launch(this.load(s, this.F), false), p, mode, 0);
      if (j < best) { best = j; phi = p; }
    }
    if (best === 90) return false;
    this.link = null; this.hop(s, out, phi);
    return true;
  }

  // Lohnt sich jetzt ein Hop? Ein Versuch pro Tick direkt nach der Landung (dann zählt er noch als perfekt), sonst seltener.
  tryHop(s, out, phi, v, free) {
    if (s.time < this.calm || v < 7 || this.link || this.route.into.rail[this.cell] || s.time < this.tryT) return;
    if (this.burst > 0) this.burst--; else this.tryT = s.time + 0.02;
    const K = this.k, mode = free ? (K.swing ? SWING : STEER) : KEYS, n = Math.min(5, K.search[0][0]), p = phi + FAN[this.tryI] * DEG;
    this.load(s, this.F); this.launch(this.F, false);
    const j = this.rate(this.F, p, mode, K.deep);
    if (this.tryI === 0 || j < this.best) { this.best = j; this.bestPhi = p; }
    if (++this.tryI < n) return;
    this.tryI = 0;
    if (this.best > 90 || this.best >= this.jog(this.route.rest(this.cell))) return;
    this.launch(this.load(s, this.F), false);
    if (this.safe(this.F, this.bestPhi, mode)) this.hop(s, out, this.bestPhi);
  }

  hop(s, out, phi) {
    this.tap(out, s); this.reroll();
    this.phi = phi; this.think0(s.time + 0.03); this.wasOn = false;
  }
  think0(t) { this.stage = 0; this.turnT = 0; this.idx = 0; this.next = null; this.planT = t; this.landAt = Infinity; this.landC = -1; this.sureT = -9; this.sureI = 0; this.tryI = 0; }

  /* ----------------------------------------------------------------- Luft */
  air(s, out, yaw, dt, free, rate) {
    // Weite Sprünge auf den Punkt: geradeaus mit W statt im Bogen
    const K = this.k, mode = free ? (K.swing && this.link?.kind !== JUMP ? SWING : STEER) : KEYS;
    // Neu rechnen, wenn es anders kam als gedacht: über eine Kante gelaufen, angestoßen, hochgezogen, Landung ausgeblieben
    if (this.wasOn || s.time > this.landAt + 0.04 || s.bumpT > this.bumpT || (this.wasUp && !s.mantle)) {
      if (this.wasOn && s.time - this.lastTap > 0.1) {
        this.phi = s.time - this.haltT < 0.1 ? BRAKE : this.link?.kind === JUMP ? yawTo(this.link.dx, this.link.dz) : this.heading(this.cell, s.x, s.z, true);
        // Über die Kante gelaufen: Trägt ihn das zu weit, bremst er gleich und nicht erst, wenn die Suche fertig ist
        if (this.phi < BRAKE && this.end(s, BRAKE, mode) < this.end(s, this.phi, mode) - 0.3) this.phi = BRAKE;
      }
      this.think0(s.time); this.bumpT = s.bumpT;
    }
    this.wasOn = false; this.wasUp = !!s.mantle;
    // Im Schnitt ein Versuch pro Tick. Mehr, wenn der Flug kurz ist oder es so wie jetzt schiefgeht.
    for (let n = this.lost ? 4 : this.hurry(s); n > 0 && s.time >= this.planT; n--) this.think(s, mode);
    const left = s.vy < -2 ? this.landing(s) : 9;
    if (left < 9 && (this.next !== null || this.landAt === Infinity)) for (let n = this.next === null || left < 0.07 ? 2 : 1; n > 0 && this.sureT < s.time - 0.25; n--) this.sure(s, mode);
    if (left < 9 && this.next !== null && !this.hopSkip && !this.tired) {
      if (this.hopErr < 0 && this.sureT > s.time - 0.25 && left <= -this.hopErr && s.time - this.lastTap > 0.2 && s.time - s.bumpT > M.bump + 0.02) this.tap(out, s); // frisch angestoßen gäbe es einen Walljump
      if (this.slideNow && left < 0.05 && s.time - s.slideT > 1.02 && hyp2(s.vx, s.vz) < 16.8) { out.slide = true; this.slideT = s.time + 0.07; }
    }
    // Hat der Tap vor der Landung geklappt, beginnt beim nächsten Tick schon der neue Flug
    if (s.time - s.leftT < 0.03 && this.next !== null && s.hopped) { this.phi = this.next; this.think0(s.time + 0.03); this.reroll(); }
    this.fly(s, out, yaw, dt, mode, rate, this.phi);
    if (s.run && out.f > 0) out.f = 0; // Ein versehentlicher Wandlauf nimmt ihm den Schwung, mit dem er sich über die Kante zieht: W loslassen
  }
  // Restzeit an der Stelle, an der dieser Flug endet
  end(s, phi, mode) { const F = this.load(s, this.F); return this.flight(F, phi, mode) ? Math.min(90, this.route.rest(F.c)) + this.slides(F) * DROWN : 99; }
  // So viele Versuche pro Tick, dass die Suche rechtzeitig fertig wird
  hurry(s) {
    if (this.stage > 2) return 1;
    const S = this.k.search, left = (this.stage ? 0 : S[0][0] + 2 + (this.more || 0)) + (this.stage < 2 ? S[0][1] * S[1][0] : 0) + (S[2] ? S[1][1] * S[2][0] : 0) - this.idx;
    return clamp(Math.ceil(left / Math.max(1, (this.turnT > s.time ? this.turnT - s.time : Math.min(0.12, this.due - s.time - 0.04)) * 128)), 1, 4);
  }
  // Kurz vor der Landung steht der wahre Absprung fest: Stimmt der geplante Hop noch? Wenn nicht, oder wenn noch gar keiner
  // geplant ist (Ziel gewechselt, Flug zu kurz), jetzt den besten suchen. Ein Versuch pro Aufruf.
  sure(s, mode) {
    const E = this.E, F = this.F, i = this.sureI++;
    if (i === 0) {
      this.sureQ = 1e9; this.sureP = null;
      if (!this.flight(this.load(s, E), this.phi, mode)) { this.sureT = s.time - 0.2; this.sureI = 0; return; }
      const wet = this.slides(E);
      if (wet === 1) this.tired = this.hopSkip = false; // am Wasser passt er auf
      this.sureRun = this.jog(this.route.rest(E.c)) + wet * DROWN;
      E.phi = this.heading(E.c, E.x, E.z); E.t = 0;
    }
    if (E.v > 6.5 && !this.route.into.rail[E.c]) {
      const p = this.next !== null ? (i < 3 ? this.next + [0, 10, -10][i] * DEG : E.phi + FAN[i - 3] * DEG) : E.phi + FAN[i] * DEG;
      copy(F, E); this.launch(F, this.k.swing && this.slideNow);
      const j = this.rate(F, p, mode, 0);
      if (j < 90 && j < this.sureQ && j < this.sureRun) { this.sureQ = j; this.sureP = p; }
      if (i === 0 && this.next !== null && this.sureQ < 40 && this.sound(E, p, mode)) { this.sureT = s.time; this.sureI = 0; return; } // passt noch
      if (i < 8) return;
      if (this.sureP !== null && !this.sound(E, this.sureP, mode)) this.sureP = null;
    }
    this.next = this.sureP; this.sureT = s.time; this.sureI = 0;
    if (this.landAt === Infinity) { this.landAt = s.time + 0.14; this.landC = E.c; this.stage = 9; this.planT = Infinity; }
  }
  sound(E, phi, mode) { this.launch(copy(this.F, E), this.k.swing && this.slideNow); return this.safe(this.F, phi, mode); }
  reroll() {
    const K = this.skill.move, r = this.rng;
    this.hopErr = r.gauss(-0.012, K.hopError); this.hopSkip = r.chance(K.hopMiss); this.tired = r.chance(this.k.stop); this.slideNow = r.chance(K.slideUse);
  }

  // Flugrichtung nach phi lenken
  fly(s, out, yaw, dt, mode, rate, phi) {
    // Beim Hochziehen ist das Tempo nur kurz weg, oben kommt es zurück. Gelenkt wird deshalb so, als wäre es noch da.
    const m = s.mantle ?? s, v = hyp2(m.vx, m.vz), dir = v > 0.5 ? yawTo(m.vx, m.vz) : phi >= BRAKE ? yaw : phi;
    if (phi === BRAKE) { if (mode !== KEYS) this.look(out, yaw, dir, rate, dt); this.airKeys(s, out, out.yaw, 0, 0); return; }
    const lock = s.time - s.surfOff < NUMB; // eben von der Schräge gesprungen
    if (phi === SPOT) {
      const P = this.spot, U = this.toward(s.x, s.y, s.z, s.vy, v);
      if (mode !== KEYS) { const to = hyp2(P.x - s.x, P.z - s.z) > 0.5 ? yawTo(P.x - s.x, P.z - s.z) : yaw; this.look(out, yaw, lock ? along(to, s.surfX, s.surfZ) : to, rate, dt); }
      this.airKeys(s, out, out.yaw, U.x, U.z, Math.max(SWEEP * H, this.k.hold));
      return;
    }
    const u = phi > 25 ? SAFE : Math.max(v, M.run);
    if (phi > 25) { phi -= SLOW; if (mode !== KEYS) { this.look(out, yaw, phi, rate, dt); yaw = out.yaw; mode = KEYS; } }
    if (lock && mode !== KEYS) { this.look(out, yaw, along(phi, s.surfX, s.surfZ), rate, dt); yaw = out.yaw; mode = KEYS; }
    if (mode === KEYS) { this.airKeys(s, out, yaw, -Math.sin(phi) * u, -Math.cos(phi) * u); return; }
    if (mode === SWING && v > 6 && Math.abs(wrap(yaw - dir)) < 0.4) {
      const w = this.swing(wrap(yaw - phi), this.w, v, dt), lead = wrap(yaw - dir) * Math.sign(w);
      const cap = lead > 0.01 && w * this.key >= 0 ? this.k.peak * Math.max(0.1, 1 - (lead - 0.01) / 0.08) : 99;
      this.w = clamp(w, -cap, cap);
      out.yaw = yaw + this.w * dt;
      const side = this.w > 0 ? 1 : -1;
      // Fängt gerade erst an zu pendeln: mit der Taste auf der Seite, zu der sich der Blick dreht, nicht mit der vom letzten Flug
      if (s.time - this.swingT > 0.03) this.key = this.side = this.f || !this.r ? side : -this.r;
      this.swingT = s.time;
      if (side !== this.side) { this.side = side; this.sideT = s.time + this.k.lag; }
      if (s.time >= this.sideT && s.time - this.held.t > 0.058) this.key = side;
      if (this.f || this.r !== -this.key) this.keyT = s.time + this.k.hold;
      this.f = out.f = 0; this.r = out.r = -this.key;
      return;
    }
    this.look(out, yaw, mode === SWING && v > 6 ? dir : phi, rate, dt);
    // W zieht die Flugbahn zum Blick. Schaut er weiter daneben, als er fliegt (eben war noch ein Gegner da), wäre das falsch: dann mit den passenden Tasten
    const off = Math.cos(phi - out.yaw), astray = v > 2 && -(m.vx * Math.sin(phi) + m.vz * Math.cos(phi)) / v > off + 0.02;
    if ((mode === SWING && v > 6) || off < 0.54 || astray) this.airKeys(s, out, out.yaw, -Math.sin(phi) * u, -Math.cos(phi) * u);
    else { this.f = out.f = 1; this.r = 0; }
  }
  // Mit dieser Geschwindigkeit (this.U) käme er genau auf dem Punkt an
  toward(x, y, z, vy, v) {
    const P = this.spot, U = this.U, dx = P.x - x, dz = P.z - z, d = hyp2(dx, dz) || 1e-3, disc = vy * vy + 2 * G * (y - P.y);
    const t = disc > 0 ? Math.max(0.05, (vy + Math.sqrt(disc)) / G) : 0.25, u = Math.min(Math.max(v, M.run), Math.max(0, d - 0.2) / t);
    U.x = dx / d * u; U.z = dz / d * u;
    return U;
  }
  // Blicktempo beim Air-Strafe: ein Pendel um die Zielrichtung mit fester Schwungenergie, dadurch rund und ohne Zittern
  swing(e, w, v, dt) {
    const { om, peak } = this.k, E = (w * w + om * om * e * e) / (peak * peak), cap = Math.min(peak, grip(v));
    let a = -om * om * e + 7 * (1 - Math.min(E, 3)) * w;
    if (E < 0.05) a += this.side * om * peak * 0.4;
    return clamp(w + clamp(a, -80, 80) * dt, -cap, cap);
  }
  // Tasten, die die Geschwindigkeit zu (ux, uz) bringen. Jede Wahl bleibt kurz bestehen, sonst flimmern die Finger.
  airKeys(s, out, yaw, ux, uz, h = SWEEP * H) {
    const wait = this.keyT - s.time;
    if (wait <= 0 || wait > 0.3 || Math.abs(wrap(yaw - this.keyYaw)) > 0.4) {
      const V = this.V, P = this.P;
      const m = s.mantle ?? s;
      V.x = m.vx; V.z = m.vz;
      this.numb(s, h / 2);
      this.pick(V, yaw, ux, uz, h);
      this.keyT = s.time + (P.f !== this.f || P.r !== this.r ? this.k.hold : 0.03);
      this.keyYaw = yaw; this.f = P.f; this.r = P.r;
    }
    out.f = this.f; out.r = this.r;
  }
  // Welche Tasten zählen kurz nach einem Absprung von Wand oder Schräge? Für shove(), t: so viel später
  numb(s, t = 0) { AIR[7] = s.time + t - s.jumpWallT < STIFF ? 0.35 : M.airStop; AIR[8] = s.time + t - s.surfOff < NUMB ? 1 : 0; AIR[9] = s.surfX; AIR[10] = s.surfZ; }
  // Welche Tasten (P.f, P.r) bringen die Geschwindigkeit V in den nächsten Zehntelsekunden am nächsten an (ux, uz)?
  // h: So weit schaut er dabei voraus. Um einen Punkt zu treffen, so lange, wie die Taste dann auch unten bleibt.
  pick(V, yaw, ux, uz, h = SWEEP * H) {
    AIR[0] = V.x; AIR[1] = V.z; AIR[2] = Math.sin(yaw); AIR[3] = Math.cos(yaw); AIR[4] = h; AIR[5] = ux; AIR[6] = uz;
    this.keyFor();
  }
  // Dasselbe, alle Zahlen liegen schon in AIR
  keyFor() {
    const P = this.P, f0 = this.f, r0 = this.r, x = AIR[0], z = AIR[1], v = Math.sqrt(x * x + z * z);
    let ux = AIR[5], uz = AIR[6], soft = 0; // Kurven bis 70 Grad ohne Tempo zu verlieren, schärfere auch mit S
    const u = Math.sqrt(ux * ux + uz * uz);
    if (u > 1 && v > 6 && u > v * 0.95) {
      const c = (x * ux + z * uz) / (u * v), n = (x * uz - z * ux) / (u * v);
      if (c > 0.34) soft = 0.6;
      if (c < 0.94 && c > -0.3) { const g = n > 0 ? 0.342 : -0.342; ux = (x * 0.94 - z * g) / v * u; uz = (z * 0.94 + x * g) / v * u; }
    }
    let best = 1e9;
    for (let f = -1; f <= 1; f++) for (let r = -1; r <= 1; r++) {
      AIR[0] = x; AIR[1] = z;
      if (f || r) shove(f, r);
      const a = AIR[0], b = AIR[1], dx = a - ux, dz = b - uz;
      const e = Math.sqrt(dx * dx + dz * dz) + (soft && f ? soft * Math.max(0, v - Math.sqrt(a * a + b * b)) : 0) - (f === f0 && r === r0 ? 0.15 : 0) - (f || r ? 0 : 0.05);
      if (e < best) { best = e; P.f = f; P.r = r; }
    }
  }
  // Luftlenkung für die Zeit h mit festen Tasten, V ist das Tempo davor und danach
  push(V, sy, cy, f, r, h) {
    AIR[0] = V.x; AIR[1] = V.z; AIR[2] = sy; AIR[3] = cy; AIR[4] = h;
    shove(f, r);
    V.x = AIR[0]; V.z = AIR[1];
  }

  /* ----------------------------------------------------- Vorausrechnen */
  load(s, F) {
    const m = s.mantle ?? s;
    F.x = s.x; F.y = s.y; F.z = s.z; F.v = hyp2(m.vx, m.vz); F.a = F.v > 0.5 ? yawTo(m.vx, m.vz) : this.yaw; F.vy = s.vy; F.t = 0;
    if (m !== s && m.y > s.y) { F.t = (s.vy - Math.sqrt(Math.max(0, s.vy * s.vy - 2 * G * (m.y - s.y)))) / G; F.y = m.y + 0.02; F.vy = 2.2; } // zieht sich gerade hoch: weiter ab der Kante
    F.yaw = this.yaw; F.w = this.w; F.slideT = s.time - s.slideT; F.c = -1; F.bang = 0; F.void = 0;
    F.up = s.ground ? -(s.gx * s.vx + s.gz * s.vz) / s.gy : 0; F.fly = s.ground ? 0 : s.time - s.leftT; F.fast = 0;
    F.hold = Math.max(this.keyT - s.time < 0.3 ? this.keyT - s.time : 0, this.held.t + 0.06 - s.time); F.key = this.f ? 0 : -this.r;
    F.soft = Math.max(0, STIFF - s.time + s.jumpWallT - F.t); F.lock = Math.max(0, NUMB - s.time + s.surfOff - F.t); F.lx = s.surfX; F.lz = s.surfZ;
    return F;
  }
  // Absprung: perfekter Hop (nur nach einem richtigen Flug) und Slide geben Tempo, bergauf gibt es Extrahöhe
  launch(F, slide = this.k.swing) {
    if (F.fly > 0.25) F.v += M.hopBonus * Math.max(0, 1 - F.v / M.hopCap) * 0.9;
    if (slide && F.slideT > M.slideCd && F.v < M.slideCap && F.v > M.slideMin) { F.v = Math.min(M.slideCap, F.v + M.slideBoost); F.slideT = 0; }
    F.vy = M.jump + Math.max(0, F.up) * 0.55; F.hold = F.key = F.fast = F.fly = 0;
    return F;
  }
  // Bis zur Landung durchrechnen, gleiche Lenkung wie in echt, nur gröber. 1 = gelandet (F.c), 2 = auf einer Sprungplatte, 0 = im Wasser
  // mark: hält unterwegs den Zustand nach mark.at Sekunden fest
  flight(F, phi, mode, mark = null) {
    const W = this.world, nav = this.nav, P = this.P, { om, peak } = this.k, low = nav.killY + 0.4, turn = this.skill.move.turn;
    let { x, y, z, v, a, vy, yaw, w } = F, px = x, py = y, pz = z, t = 0, fk = this.f, rk = this.r;
    if (mode === SWING && Math.abs(w) < 0.3) w = this.side * 0.6;
    const lag = this.k.lag + 0.01; let side = F.key || (w > 0 ? 1 : -1), late = 0; // side: gedrückte Taste beim Pendeln, die Finger kommen etwas später als die Maus
    const { x0, z0, nx: NX, nz: NZ, start } = nav, spot = phi === SPOT, slow = phi > 25 && phi < BRAKE, dir = phi >= BRAKE ? 0 : slow ? phi - SLOW : phi;
    const tx = phi >= BRAKE ? 0 : -Math.sin(dir), tz = phi >= BRAKE ? 0 : -Math.cos(dir), U = this.U, hold = F.hold;
    // Tempo als Vektor, dazu v und a. Ohne Pendeln stimmt a nur nach einem Aufprall und am Ende, das spart je Schritt vier Winkelfunktionen.
    let vx = -Math.sin(a) * v, vz = -Math.cos(a) * v, sy = Math.sin(yaw), cy = Math.cos(yaw);
    const gas = this.gas * H;
    let stiff = F.soft, lock = F.lock; AIR[7] = stiff > 0 ? 0.35 : M.airStop; AIR[8] = lock > 0 ? 1 : 0; AIR[9] = F.lx; AIR[10] = F.lz;
    for (let i = 1; i < 100; i++) {
      if (stiff > 0 && t >= stiff) { stiff = 0; AIR[7] = M.airStop; }
      if (lock > 0 && t >= lock) lock = AIR[8] = 0;
      const swing = mode === SWING && v > 6 && !(lock > 0);
      let keys = mode === KEYS, want = 1e9, w1 = false; // keys: Tasten bei beliebigem Blick, want: wohin er sich dabei dreht, w1: nur W
      if (spot) { keys = true; if (i % SWEEP === 1) this.toward(x, y, z, vy, v); if (mode !== KEYS) want = yawTo(this.spot.x - x, this.spot.z - z); }
      else if (!keys && phi !== BRAKE && (slow || !swing || Math.abs(wrap(yaw - a)) > 0.4)) { keys = true; want = swing && !slow ? a : dir; w1 = !swing && !slow && !(lock > 0); }
      if (keys) {
        if (want < 1e9) { if (lock > 0) want = along(want, F.lx, F.lz); const k = this.k.look, q = clamp(k * k * wrap(want - yaw) - 2 * k * w, -170, 170); w = clamp(w + q * H, -turn, turn); yaw += w * H; sy = Math.sin(yaw); cy = Math.cos(yaw); }
        if (w1) { const off = -(sy * tx + cy * tz); w1 = off >= 0.54 && !(v > 2 && (vx * tx + vz * tz) / v > off + 0.02); } // wie in fly()
        AIR[2] = sy; AIR[3] = cy;
        if (w1) { fk = 1; rk = 0; } else if (i % SWEEP === 1 && i * H > hold - 0.02) {
          const u = slow ? SAFE : Math.max(v, M.run);
          AIR[0] = vx; AIR[1] = vz; AIR[4] = spot ? Math.max(SWEEP * H, this.k.hold) : SWEEP * H; AIR[5] = spot ? U.x : tx * u; AIR[6] = spot ? U.z : tz * u;
          this.keyFor(); fk = P.f; rk = P.r;
        }
        if (fk || rk) { AIR[0] = vx; AIR[1] = vz; AIR[4] = H; shove(fk, rk); vx = AIR[0]; vz = AIR[1]; }
        v = Math.sqrt(vx * vx + vz * vz); if (mode === SWING && v > 0.1) a = yawTo(vx, vz);
      } else if (phi === BRAKE) { if (i * H > hold && v > 0 && !(lock > 0)) { const u = Math.max(0, v - 25 * H); vx *= u / v; vz *= u / v; v = u; } }
      else {
        // Der Blick schwingt, die Flugbahn folgt ihm auf der Seite der gedrückten Taste
        const e = wrap(yaw - phi), E = (w * w + om * om * e * e) / (peak * peak), soft = softly(v), lead = wrap(yaw - a);
        let cap = Math.min(peak, 66 / v * soft);
        w = clamp(w + clamp(-om * om * e + 7 * (1 - Math.min(E, 3)) * w, -80, 80) * H, -cap, cap);
        if (w * side < 0) { late += H; if (late > lag && t >= hold - 0.02) { side = -side; late = 0; } } else late = 0;
        if (lead * side > 0.01 && w * side > 0) { cap = peak * Math.max(0.1, 1 - (lead * side - 0.01) / 0.08); w = clamp(w, -cap, cap); }
        yaw += w * H;
        // p: Tempo in Richtung der Taste. Sie schiebt, bis p bei strafeCap ist; dreht der Blick weiter (x), geht das Tempo hoch.
        const x = w * H * side * v, p = -lead * side * v - x, p1 = Math.min(M.strafeCap, p + M.strafeAccel * soft * H);
        if (p1 > p) {
          const d = side * (p1 - p) / v, u = Math.sqrt(v * v + p1 * p1 - p * p + x * x * (1 - TICK / H)), k = u / v, c = 1 - d * d / 2, n = d - d * d * d / 6, q = vx;
          vx = (vx * c + vz * n) * k; vz = (vz * c - q * n) * k; v = u; a += d;
        }
      }
      if (gas && v > 5 && v < CARRY.top && phi !== BRAKE && (!keys || fk > 0 || rk)) { const u = Math.min(CARRY.top, v + gas), k = u / v; vx *= k; vz *= k; v = u; }
      x += vx * H; z += vz * H; y += vy * H - G * H * H / 2; vy -= G * H; t += H;
      if (i % SWEEP) continue;
      const dx = x - px, dy = y - py, dz = z - pz;
      WAY[0] = px; WAY[1] = py; WAY[2] = pz; WAY[3] = dx; WAY[4] = dy; WAY[5] = dz;
      const B = sweep(W, true);
      if (B.t < 1) {
        const q = B.t, l = hyp2(B.nx, B.nz) || 1, nx = B.nx / l, ny = B.ny, nz = B.nz / l;
        if (v > 0.1) a = yawTo(vx, vz);
        x = px + dx * q; y = py + dy * q; z = pz + dz * q; t -= H * SWEEP * (1 - q);
        if (ny >= M.walk) {
          if (ny < 0.999) { // Auf einer Schräge wird aus Fallen Tempo, bergauf geht keins verloren (wie touchDown() in move.js)
            const d = vx * B.nx + vy * ny + vz * B.nz; let sx = vx - B.nx * d, sz = vz - B.nz * d, now = hyp2(sx, sz);
            if (d < 0) {
              const ux = vx / (v || 1), uz = vz / (v || 1), lost = Math.min(v * 0.98 - sx * ux - sz * uz, v * 2);
              if (lost > 0) { const most = Math.max(v, now); sx += ux * lost; sz += uz * lost; now = hyp2(sx, sz); if (now > most) { sx *= most / now; sz *= most / now; now = most; } }
              if (now > 0.1) { a = yawTo(sx, sz); v = now; }
            }
          }
          F.x = x; F.y = y; F.z = z; F.v = v; F.a = a; F.vy = 0; F.yaw = yaw; F.w = w; F.t += t; F.slideT += t; F.fly += t;
          F.up = ny > 0.999 ? 0 : (B.nx * Math.sin(a) + B.nz * Math.cos(a)) * v / ny; F.soft = Math.max(0, F.soft - t); F.lock = Math.max(0, F.lock - t);
          for (const p of nav.map.pads ?? []) if (Math.abs(x - p.x) < p.r + 0.3 && Math.abs(z - p.z) < p.r + 0.3 && Math.abs(y - p.y) < 0.4) { F.c = nav.cellAt(x, y + 0.05, z); F.bang += PLATE; return 2; }
          F.c = nav.cellAt(x, y + 0.05, z);
          return 1;
        }
        let rest = H * SWEEP * (1 - q);
        vy += G * rest;
        if (ny < -0.5) { if (vy > 0) { F.bang += vy; vy = 0; } } else if (ny > 0.3) { // zum Stehen zu steil: Er rutscht daran entlang und verliert nur, was hineinzeigt
          const d = (vx * nx + vz * nz) * l + vy * ny;
          if (d < 0) { vx -= nx * l * d; vy -= ny * d; vz -= nz * l * d; const u = hyp2(vx, vz); F.bang += Math.max(1e-6, v - u); v = u; if (v > 0.1) a = yawTo(vx, vz); }
        } else {
          const into = -(vx * nx + vz * nz);
          if (into > 0.4) {
            if (v > 14 && v > F.fast) { F.fast = v * 0.94; F.fastA = a; } // ein paar Zentimeter höher, und er zieht sich hoch und behält alles
            // Reicht die Höhe, um sich hochzuziehen? Jetzt gleich, oder ganz oben, falls er noch steigt
            let rise = 0, dh = vy > -11 ? this.lip(x, y, z, -nx, -nz) : 0;
            // Bis oben bleibt er nur an der Wand, wenn er auch zu ihr hin lenkt. Hat er sie bloß gestreift, ist er dann schon vorbei.
            if (!dh && vy > 0 && (spot ? U.x * nx + U.z * nz < -0.08 * hyp2(U.x, U.z) : tx * nx + tz * nz < -0.08)) { rise = vy * vy / (2 * G); dh = this.lip(x, y + rise * 0.96, z, -nx, -nz); }
            const p = into / (v || 1), sx = vx + nx * into, sz = vz + nz * into, now = hyp2(sx, sz), rub = Math.max(now, p < 0.62 ? v * (p < 0.35 ? 1 : 1 - (p - 0.35) * 0.55) : 0);
            if (dh > 0 && now > 2) { // Ist die Wand zu Ende, bevor er oben ist, rutscht er nur an ihr vorbei
              const all = dh + rise * 0.96, up = Math.max(0, all - LEDGE), wait = up > 0 ? (vy - Math.sqrt(Math.max(0, vy * vy - 2 * G * up))) / G : 0, r = all - up;
              if (r > M.step || vy - G * wait >= 3) { const u = Math.max(vy - G * wait, Math.sqrt(2 * G * (r + 0.1))), T = wait + (u - Math.sqrt(Math.max(0, u * u - 2 * G * r))) / G; if (!this.lip(x + sx * T, y + up, z + sz * T, -nx, -nz)) dh = 0; }
            }
            if (dh > 0) {
              const a0 = a, all = dh + rise * 0.96, up = Math.max(0, all - LEDGE), wait = up > 0 ? (vy - Math.sqrt(Math.max(0, vy * vy - 2 * G * up))) / G : 0;
              // Sofort hoch: volles Tempo. Kurz danach gilt noch das Tempo vor dem Aufprall, später nur der Rest an der Wand entlang.
              const flat = all - up <= M.step && vy - G * wait < 3, dur = wait + (flat ? 0 : (Math.sqrt(2 * G * (all - up + 0.1)) - 2.2) / G);
              // Bis man oben ist, geht es an der Wand entlang weiter
              if (now > 0.05) { const k = rub / now * dur, B2 = W.box(x + nx * 0.01, y, z + nz * 0.01, sx * k, 0, sz * k, M.r, M.tall); x += sx * k * B2.t; z += sz * k * B2.t; }
              y += all + 0.02; t += dur;
              // Der Blick pendelt weiter, wartet dabei aber auf die Flugbahn
              if (swing) for (let q = dur; q > H / 2; q -= H) {
                const e = wrap(yaw - phi), E = (w * w + om * om * e * e) / (peak * peak), lead = wrap(yaw - a) * (w > 0 ? 1 : -1), cap = Math.min(peak, grip(v)) * (lead > 0.01 ? Math.max(0.1, 1 - (lead - 0.01) / 0.08) : 1);
                w = clamp(w + clamp(-om * om * e + 7 * (1 - Math.min(E, 3)) * w, -80, 80) * H, -cap, cap); yaw += w * H;
              }
              if (flat) { if (vy < 0) vy = 0; F.bang += 1e-6; } else {
                // Das Tempo in die Wand hinein kommt oben zurück, das an ihr entlang hatte er die ganze Zeit
                const k = now > 0.05 ? rub / now : 0, pull = Math.max(1, wait < 0.175 ? into * 0.94 : 0, Math.sqrt(Math.max(0, 38.4 - rub * rub))), ux = sx * k - nx * pull, uz = sz * k - nz * pull, u = Math.min(hyp2(ux, uz), Math.max(6.2, wait < 0.175 ? v : rub));
                a = yawTo(ux, uz);
                if (wait >= 0.175 && wait < 0.3 && v * 0.94 > F.fast) { F.fast = v * 0.94; F.fastA = a0; } // etwas früher oben, und er hat fast alles noch
                F.bang += Math.max(1e-6, v - u); v = u; vy = 2.2;
              }
              rest = 0;
            } else {
              F.bang += Math.max(1e-6, v - Math.max(rub, 0.5));
              v = Math.max(rub, 0.5);
              if (now > 0.05) a = yawTo(sx, sz);
              w = 0;
            }
          }
        }
        if (rest > 0.002) {
          // Den Rest des Schritts an der Fläche entlang, sonst klebt er im Modell an jeder Wand fest
          let ux = -Math.sin(a) * v, uz = -Math.cos(a) * v;
          const into = ny > 0.3 ? 0 : Math.max(0, -(ux * nx + uz * nz)); ux += nx * into; uz += nz * into; x += nx * 0.01; z += nz * 0.01;
          const d = (ux * nx + uz * nz) * l + vy * ny; if (d < 0) { ux -= nx * l * d; vy -= ny * d; uz -= nz * l * d; } // schiefe Wand: Beim Fallen schiebt sie ihn weg
          for (let n = 0; n < 3 && rest > 0.002; n++) {
            WAY[0] = x; WAY[1] = y; WAY[2] = z; WAY[3] = ux * rest; WAY[4] = vy * rest; WAY[5] = uz * rest;
            const C = sweep(W, true), k = C.t * rest;
            x += ux * k; y += vy * k; z += uz * k; vy -= G * k; t += k; rest -= k;
            if (C.t >= 1 || C.ny >= M.walk) break;
            // In einer Ecke fällt er weiter, statt an der zweiten Wand hängen zu bleiben
            const d = ux * C.nx + vy * C.ny + uz * C.nz; ux -= C.nx * d; vy -= C.ny * d; uz -= C.nz * d;
            if (ux * nx + uz * nz < 0) ux = uz = 0;
          }
        }
        vx = -Math.sin(a) * v; vz = -Math.cos(a) * v; sy = Math.sin(yaw); cy = Math.cos(yaw);
      }
      if (y < low) break;
      // Zeit über Wasser zählt mit, damit er nicht ohne Not über die Kante hinaus abkürzt
      const gx = Math.round((x - x0) * 2), gz = Math.round((z - z0) * 2), q = gz * NX + gx;
      if (gx < 0 || gz < 0 || gx >= NX || gz >= NZ || start[q] === start[q + 1]) F.void += H * SWEEP;
      px = x; py = y; pz = z;
      if (mark && t >= mark.at - H) {
        if (v > 0.1) a = yawTo(vx, vz);
        mark.x = x; mark.y = y; mark.z = z; mark.v = v; mark.a = a; mark.vy = vy; mark.yaw = yaw; mark.w = w; mark.t = t; mark.slideT = F.slideT + t; mark.fly = F.fly + t; mark.bang = F.bang; mark.void = F.void; mark.fast = F.fast; mark.fastA = F.fastA; mark.soft = Math.max(0, F.soft - t); mark.lock = Math.max(0, F.lock - t); mark.lx = F.lx; mark.lz = F.lz;
        mark.hold = Math.max(0, hold - t); mark.key = mode === SWING ? side : 0; mark.up = 0; mark.ok = true; mark = null;
      }
    }
    F.t += t; F.c = -1;
    return 0;
  }
  // Kante über dieser Stelle? Höhe über y, auf die man sich ziehen kann, sonst 0 (wie ledge() in move.js)
  lip(x, y, z, ix, iz) {
    const W = this.world;
    WAY[0] = x; WAY[1] = y; WAY[2] = z; WAY[3] = 0; WAY[4] = LEDGE; WAY[5] = 0;
    const up = LEDGE * sweep(W, false).t;
    if (up < 0.1) return 0;
    WAY[1] = y + up; WAY[3] = ix * 0.34; WAY[4] = 0; WAY[5] = iz * 0.34;
    if (sweep(W, false).t < 1) return 0;
    WAY[0] = x + ix * 0.34; WAY[2] = z + iz * 0.34; WAY[3] = 0; WAY[4] = -up; WAY[5] = 0;
    const B = sweep(W, false);
    if (B.t >= 1 || B.ny < M.walk) return 0;
    const dh = up - up * B.t;
    return dh > 0.01 ? dh : 0;
  }
  // Endet ein Hop jetzt in Richtung phi an einer Stelle mit höchstens so viel Restzeit?
  // Mit etwas weniger Tempo gerechnet, damit es auch reicht, wenn der Absprung nicht perfekt sitzt.
  lands(s, phi, mode, eta) {
    const F = this.load(s, this.F);
    this.launch(F, false); F.v *= 0.96;
    return this.flight(F, phi, mode) === 1 && this.route.rest(F.c) <= eta && this.slides(F) < 0.4;
  }
  // Zeit bis zum Ziel nach diesem Flug und deep weiteren Hops geradeaus der Route nach. Ab 40 unbrauchbar.
  rate(F, phi, mode, deep) {
    F.void = F.bang = 0;
    if (!this.flight(F, phi, mode)) return 99;
    let e = this.route.rest(F.c), T = F.t + this.edge(F) + F.void + F.bang * CRASH;
    if (e === Infinity) return 50 + this.edge(F);
    let wet = this.slides(F), j = T + this.worth(e, F.v) + this.astray(F) + wet * this.k.risk;
    for (let i = 0; i < deep && e > 0.3; i++) {
      const run = T + this.jog(e) + this.astray(F, true) + wet * DROWN;
      T += wet * this.k.risk;
      this.launch(F); F.t = F.bang = 0;
      if (!this.flight(F, this.heading(F.c, F.x, F.z), mode) || (e = this.route.rest(F.c)) === Infinity) return run;
      T += F.t + this.edge(F) + F.bang * CRASH; wet = this.slides(F);
      j = Math.min(run, T + this.worth(e, F.v) + this.astray(F) + wet * this.k.risk);
    }
    return j + wet * DOOM;
  }
  // Trägt der Schwung über eine Kante ins Wasser, selbst wenn man sofort voll bremst (am Boden rund 115, in der Luft 25 m/s²)?
  slips(c, x, y, z, vx, vz, up) { return this.falls(c, x, y, z, vx, vz, up, 1, 0.06, 0, true) === 1; }
  // Dasselbe als Zahl: 1 = Wasser, sonst der Umweg nach dem Sturz (DROWN Sekunden = 1), 0 = alles gut.
  // Landet er dabei auf einem schmalen Rand, geht es von dort gleich nochmal weiter (deep). late: Zeit, bis die Bremse greift. sea: nur Wasser zählt.
  falls(c, x, y, z, vx, vz, up, deep = 1, late = 0.06, turn = 0, sea = false) {
    const v = hyp2(vx, vz), stop = 58 + 172 * this.legs, end = v * v / stop + v * late + 0.1, nav = this.nav, R = this.route;
    if (v < 2 || c < 0 || (v < 10 && R.into.wet[c] * 0.5 > end + 3 && (sea || nav.drop[c] * 0.5 > end + 0.5))) return 0; // mit mehr Schwung fliegt man auch vom Dach über die Reling
    if (v > 10 && turn === 0) { // so genau trifft er die Richtung nicht
      const w = this.falls(c, x, y, z, vx, vz, up, deep, late, 0.1, sea);
      return w === 1 ? 1 : Math.max(w, this.falls(c, x, y, z, vx, vz, up, deep, late, -0.1, sea));
    }
    const ux = (vx + vz * turn) / v, uz = (vz - vx * turn) / v;
    for (let i = 0, d = 0; d < end; i++) {
      d = Math.min(0.25 + i * 0.5, end);
      const q = nav.cellAt(x + ux * d, y, z + uz * d, 0.6, 0);
      if (q >= 0 && y - nav.y[q] < 0.6) { y = nav.y[q]; continue; }
      const B = this.world.box(x + ux * d, y + 0.05, z + uz * d, 0, -0.65, 0, M.r, M.low); // am Rand trägt der Boden noch, wo das Raster schon aufhört
      if (B.t < 1 && B.ny >= M.walk) { y += 0.05 - 0.65 * B.t; continue; }
      const G = this.S, now = Math.sqrt(Math.max(9, v * v - stop * Math.max(0, d - v * late)));
      G.x = x + ux * d; G.y = y + 0.02; G.z = z + uz * d; G.v = now; G.a = G.yaw = yawTo(ux, uz); G.vy = Math.max(0, up); G.w = G.t = G.bang = G.void = 0; G.fast = G.key = G.soft = G.lock = 0; G.hold = late + 0.01; // Reaktionszeit an der Kante
      const land = this.flight(G, BRAKE, STEER);
      if (!land || (G.void > 0.15 && (sea || !(land === 1 && G.v < 1 && R.goal >= 0 && R.rest(G.c) < R.rest(c))))) return 1;
      const w = deep > 0 ? this.falls(G.c, G.x, G.y, G.z, -Math.sin(G.a) * G.v, -Math.cos(G.a) * G.v, G.up, deep - 1, 0.06, 1e-9, sea) : 0;
      if (sea || w === 1 || R.goal < 0 || v < 4.5) return w; // langsam darf er hinunter, sonst käme er nie über eine Kante, hinter der es eng ist
      const more = R.rest(G.c) - R.rest(c); // erst ab gut einer halben Sekunde Umweg lohnt sich das Bremsen
      return Math.max(w, more > 0.6 ? Math.min(0.99, more / DROWN) : 0);
    }
    return 0;
  }
  // Aufschlag, wenn die Landung dicht am Wasser liegt, vor allem mit Schwung dorthin
  edge(F) {
    const nav = this.nav, w = this.route.into.wet[F.c];
    if (w > 6) return 0;
    const c = nav.cellAt(F.x - Math.sin(F.a) * F.v * 0.14, F.y, F.z - Math.cos(F.a) * F.v * 0.14, 0.6, 0);
    return (w < 2 ? 0.25 - w * 0.1 : 0) + (c < 0 ? 0.5 : 0);
  }

  // Steht gleich hinter der Landung eine Wand im Weg? So viel Tempo lässt er dort liegen, wenn er nicht gleich weiterhoppt
  front(F) {
    if (F.v < 12) return 0;
    const l = Math.min(3, F.v * 0.11), ux = -Math.sin(F.a), uz = -Math.cos(F.a), B = this.world.box(F.x, F.y + M.step + 0.05, F.z, ux * l, 0, uz * l, M.r, M.low);
    return B.t < 1 && B.ny < M.walk ? Math.max(0, -(ux * B.nx + uz * B.nz)) * (F.v - (F.v - M.run * this.legs) * B.t) : 0;
  }

  // Geschätzte Restzeit bei e Sekunden im Feld und Tempo v: Auf den ersten Metern zählt v, danach der eigene Schnitt.
  worth(e, v) { const d = e * PACE, p = this.k.pace; return d / p + (1 / clamp(v, 4, 22) - 1 / p) * Math.min(d, 7); }
  // So viel Zeit kostet es, wenn der Schwung nach der Landung nicht in Richtung des Wegs zeigt: im Hop im Bogen drehen, am Boden (foot) abbremsen und loslaufen
  astray(F, foot = false) {
    const nav = this.nav, b = this.route.ahead(F.c), v = F.v;
    if (b === F.c || b < 0) return 0;
    const d = Math.abs(wrap(F.a - yawTo(nav.X(b) - F.x, nav.Z(b) - F.z)));
    if (!foot) return v / 66 * (d - Math.sin(d));
    const back = Math.max(0, -v * Math.cos(d)), u = M.run * this.legs;
    return back * back / 2200 + Math.sqrt(Math.max(0, v * v + u * u - 2 * u * v * Math.cos(d))) / (M.accel * u);
  }
  // Dasselbe, wenn er von hier aus erstmal läuft statt zu hoppen (so lange, wie ein Hop dauern würde)
  jog(e) { const d = e * PACE, u = M.run * this.legs, l = 6.7 * this.legs; return (d < l ? d / u : 0.7 + this.worth((d - l) / PACE, u)) - this.k.lazy; }

  // Fliegt F Richtung phi und trägt die Landung in die Liste der besten ein
  fly1(F, phi, mode, T, L, keep, dad, plus = 0, mark = null) {
    if (dad) F.void = F.bang = 0;
    if (!this.flight(F, phi, mode, mark)) return;
    const e = this.route.rest(F.c);
    if (e === Infinity && dad) return;
    const wet = this.slides(F), knock = this.front(F) * CRASH;
    F.pen = (dad ? dad.pen : 0) + this.edge(F) + F.void + F.bang * CRASH - plus + wet * (this.k.risk + (keep ? 0 : DOOM)); // Risiko sammelt sich über die Hops an
    F.T = T + F.t;
    const x = F.T + F.pen, far = e === Infinity; // far: Boden ohne Weg zum Ziel, nur wenn nichts Besseres da ist
    F.q = far ? x + 30 : x + this.worth(e, F.v) + this.astray(F); F.run = far ? F.q : x + this.jog(e) + this.astray(F, true) + wet * DROWN + knock;
    if (!keep) F.q += knock / 2;
    F.best = F.run; F.next = null; F.phi = phi; F.dad = dad;
    if (dad && Math.min(F.q, F.run) < dad.best) { dad.best = Math.min(F.q, F.run); dad.next = phi; }
    if (!keep) return;
    const A = L.a;
    let i = 0;
    // Zwei Landungen am selben Fleck: nur die bessere behalten
    while (i < L.n && (A[i].dad !== dad || Math.abs(A[i].x - F.x) + Math.abs(A[i].z - F.z) > 1.4)) i++;
    if (i < L.n) { if (A[i].q <= F.q) return; } else if (L.n < keep) i = L.n++; else if (A[i = L.n - 1].q <= F.q) return;
    const o = copy(A[i], F);
    for (; i > 0 && A[i - 1].q > o.q; i--) { A[i] = A[i - 1]; A[i - 1] = o; }
  }

  // Richtungen für den Rest dieses Flugs: so weiter wie bisher, bremsen (rettet am Wasser), auf den Punkt, mit viel Tempo
  // auch gebremst, dann der Fächer um den Weg herum
  way(i, m, s) {
    if (i < 2) return i ? BRAKE : this.phi;
    if (i === 2 && this.spot.on) return SPOT;
    const h = this.heading(this.cell, s.x, s.z, true), j = i - m;
    if (j < 0) return SLOW + h + FAN[j < -2 ? 0 : j + 5] * DEG;
    return h + FAN[j] * DEG;
  }
  // Ein Flug pro Aufruf. Ebene 0: Rest dieses Flugs in verschiedene Richtungen. Ebene 1 und 2: weitere Hops ab den besten Landungen.
  think(s, mode) {
    if (this.stage === 3) { if (s.time >= this.turnT - 0.004) this.decide(s, mode); return; }
    const K = this.k, F = this.F, S = K.search, n = this.stage, L = this.lists[n], i = this.idx++;
    if (n === 0) {
      if (i === 0) this.more = (this.spot.on ? 1 : 0) + (hyp2(s.vx, s.vz) > SAFE + 3 ? 3 : 0);
      const m = 2 + this.more, phi = this.way(i, m, s);
      if (i === 0) {
        // Bis die Suche fertig ist, fliegt er weiter wie bisher. Alle anderen Versuche starten deshalb von dort, wo er dann ist.
        const B = this.base;
        for (const l of this.lists) l.n = 0;
        B.at = this.landAt === Infinity ? 0.12 : clamp(this.total() / 128, 0.06, 0.3); B.ok = false; this.planS = s.time;
        const to = this.link?.kind === JUMP ? this.link.to.c : -1;
        this.fly1(this.load(s, F), phi, mode, s.time, L, S[0][1], null, to < 0 ? 0.04 : 0.4, B);
        // Trifft der weite Sprung die andere Seite, bleibt es dabei. Eine Ecke, die ein paar Zehntel spart, verfehlt er in echt oft um Zentimeter.
        if (to >= 0 && L.n && this.route.rest(F.c) < this.route.rest(to) + 0.35) { const o = L.a[0]; o.pen -= 3; o.q -= 3; o.run -= 3; o.best -= 3; }
        // So wie jetzt endet es im Wasser oder an einer Wand (die er beim Planen noch knapp verfehlt hat): schnell umlenken
        this.lost = !L.n || (F.bang > 6 && F.t > 0.1); this.due = s.time + F.t;
        if (this.lost || !B.ok || F.t < B.t + 0.12) this.load(s, B);
        this.turnT = s.time + B.t;
        return;
      }
      if (this.lost) this.fly1(this.load(s, F), phi, mode, s.time, L, S[0][1], null); else this.fly1(copy(F, this.base), phi, mode, this.planS, L, S[0][1], null);
      if (this.idx < S[0][0] + m || (!L.n && this.idx < FAN.length + m)) return;
      this.idx = 0; this.sunk = !L.n;
      if (!L.n) { this.think0(s.time + 0.02); return; } // nichts geht: gleich nochmal
      if (this.lost) { this.phi = L.a[0].phi; this.lost = false; this.keyT = -9; } // so wie bisher ginge es ins Wasser: sofort umlenken
      this.stage = 1;
      return;
    }
    const up = this.lists[n - 1], [fan, keep] = S[n], q = up.a[(i / fan) | 0];
    if (q && !this.route.into.rail[q.c]) {
      copy(F, q); F.t = 0;
      this.launch(F, K.swing && (n > 1 ? this.skill.move.slideUse > 0.6 : this.slideNow));
      this.fly1(F, this.heading(q.c, q.x, q.z) + FAN[i % fan] * DEG, mode, q.T, L, keep, q);
    }
    if (this.idx < fan * up.n) return;
    this.idx = 0;
    if (keep && L.n) { this.stage = n + 1; return; }
    if (s.time < this.turnT - 0.004) this.stage = 3; else this.decide(s, mode);
  }
  // So viele Flüge braucht eine ganze Suche höchstens
  total() { const S = this.k.search; return S[0][0] + 2 + S[0][1] * S[1][0] + (S[2] ? S[1][1] * S[2][0] : 0); }
  // Endet der Flug auch dann an Land, wenn Richtung, Höhe und Tempo etwas daneben liegen?
  safe(F, phi, mode) {
    const S = this.S2; this.knock = 0;
    for (let i = 0, n = 2; i < n; i++) {
      const d = i % 2 ? 1 : -1;
      copy(S, F); S.void = S.bang = 0; S.y += d * 0.12; S.v *= 1 + d * 0.04;
      if (!this.flight(S, phi >= BRAKE ? phi : phi + d * (i < 2 ? 0.1 : 0.24), mode) || this.slides(S) > 0.5) return false;
      if (i < 2 && S.bang > this.knock) this.knock = S.bang; // so hart schlägt er auf, wenn er es nicht genau trifft
      if (S.bang > 0 && phi < BRAKE) n = 4; // Berührt er dabei eine Wand (bremst ihn, oder er zieht sich hoch), muss es auch klappen, wenn er sie knapp verfehlt
    }
    return true;
  }
  // Suche fertig: Werte von unten nach oben durchreichen, Richtung und nächsten Hop festlegen
  decide(s, mode) {
    const [A, B] = this.lists;
    if (B.n) {
      for (let i = 0; i < A.n; i++) { A.a[i].best = A.a[i].run; A.a[i].next = null; }
      for (let i = 0; i < B.n; i++) { const b = B.a[i], a = b.dad; if (b.best < a.best) { a.best = b.best; a.next = b.phi; } }
    }
    // Beste Folge, die auch mit kleinen Fehlern nicht im Wasser endet. Jede wird höchstens einmal nachgerechnet, danach zählt sie mit Aufschlag.
    let o = null;
    for (let i = 0; i < A.n; i++) A.a[i].ok = false;
    for (;;) {
      o = A.a[0];
      for (let i = 1; i < A.n; i++) if (A.a[i].best < o.best) o = A.a[i];
      if (o.ok) break;
      o.ok = true;
      if (!this.safe(this.load(s, this.F), o.phi, mode)) { o.best += RISKY; continue; }
      if (this.knock > o.bang + 4) { const x = (this.knock - o.bang) * CRASH; o.best += x; o.run += x; } // haarscharf an einer Wand vorbei: nur, wenn sonst nichts so gut ist
      if (o.next === null) continue;
      copy(this.F, o); this.F.t = 0; this.launch(this.F, this.k.swing && this.slideNow);
      if (this.safe(this.F, o.next, mode)) continue;
      if (o.run < o.best + RISKY) { o.best = o.run; o.next = null; } else o.best += RISKY;
    }
    if (o.T < s.time - 0.03) { this.think0(s.time); return; } // Landung ausgeblieben
    this.phi = o.phi; this.next = o.v > 6.5 ? o.next : null; this.landAt = o.T; this.landC = o.c;
    this.hopeT = o.best;
    this.stage = 0; this.planT = s.time + (this.k.deep ? 0.02 : 0.15);
    if (o.T - s.time < 0.12) { this.stage = 9; this.planT = Infinity; }
  }

  /* ------------------------------------------------------- Freies Schwingen */
  // Sonderschicht „Dauerhaken“ (js/sonder.js): Der Haken ist nach 0,2 s wieder da
  get rapid() { return this.tricks.bot?.me?.twist?.hook > 0; }
  // Dann holt er sich auch mitten auf der Strecke Tempo, wo das Netz keinen Trick kennt: Ankerpunkte schräg vorn oben suchen (hunt), jeden grob vorausrechnen
  // (reel), und der beste läuft als Trick mit einem einzigen Baustein. Vorschau in echter Physik, Zielen und Loslassen macht tricks.js.
  // Im normalen Spiel lohnt es nicht: Da lädt der Haken 3 s und fehlt danach für die Tricks aus dem Netz. true: hat gerade begonnen.
  reach(s, free) {
    if (!this.rapid) return false;
    const T = this.tricks, L = this.anchors, B = this.picks, e = this.rope, t = s.time;
    if (t - this.huntT > 0.35) L.length = B.length = 0; // von vorhin
    if (B.length && !L.length) { // der beste zuerst
      if (T.cand !== e) {
        if (t < T.leapT || T.cand) return false;
        const o = B[0], p = e.acts[0];
        p.x = o.x; p.y = o.y; p.z = o.z; p.rd = o.rd; p.jo = o.jo; e.to = o.to; e.own = o.own; e.from = e.at = this.cell;
      }
      if (T.start(s, e, free)) { B.length = 0; this.swings++; this.reelT = t + 0.05; return true; }
      if (T.cand !== e) { B.shift(); if (!B.length) this.reelT = t + 0.1; } // klappt in echt nicht
      return false;
    }
    if (t < this.reelT || T.cand || s.hookReady > t || s.hook || s.mantle || s.run || s.vy < -9) return false;
    if (!L.length) { this.hunt(s, free); return false; }
    this.reel(s, L.pop());
    if (!L.length && !B.length) this.reelT = t + 0.2;
    return false;
  }
  hunt(s, free) {
    const R = this.route, T = this.tricks, W = this.world, L = this.anchors, t = s.time, c = this.landC >= 0 ? this.landC : this.cell, rest = R.rest(c), v = hyp2(s.vx, s.vz);
    this.huntT = t; this.reelT = t + 0.1;
    if (!(rest * PACE > 16) || v < 7 || !T.owns(free)) return;
    let far = R.pts[R.pts.length - 1];
    for (let j = R.i, n = R.pts.length; j < n; j++) {
      const p = R.pts[j], d = rest - R.eta(p.c);
      if (p.link?.kind === TRICK && d < 0.5) return; // gleich kommt ein Trick aus dem Netz
      if (d > 2.6) { far = p; break; }
    }
    if (!this.rng.chance(1.15 * this.skill.move.trickUse - 0.05)) { this.reelT = t + 1.2; return; } // nicht dran gedacht
    const x = s.x + s.vx * 0.15, z = s.z + s.vz * 0.15, y = s.y + s.vy * 0.15 + M.eye, h = this.heading(c, s.x, s.z, true), mid = h + wrap(yawTo(far.x - x, far.z - z) - h) * 0.6;
    const add = (dx, dy, dz, l) => { const B = W.ray(x, y, z, dx, dy, dz, l), b = B.brush; if (b && !b.slick && !b.clip && B.t > 9 && y + dy * B.t < this.top) L.push({ x: x + dx * B.t, y: y + dy * B.t, z: z + dz * B.t }); };
    // Die passendsten Ankerpunkte aus dem Netz, sonst ein paar Blicke geradeaus nach oben. Mehr als vier rechnet er nicht durch, das ist das Teure daran.
    const near = this.near, long = M.hookLen - 1.5, mx = -Math.sin(mid), mz = -Math.cos(mid); near.length = 0;
    for (const p of R.into.hooks) {
      const dx = p.x - x, dy = p.y - y, dz = p.z - z, q = dx * dx + dy * dy + dz * dz;
      if (dy < 2 || q > long * long || q < 81) continue;
      const d = Math.sqrt(q), on = (dx * mx + dz * mz) / hyp2(dx, dz);
      if (dy > 0.2 * d && on > 0.55) near.push([2 * (1 - on) + Math.abs(dy / d - 0.5) + Math.abs(d - 26) * 0.02, p, d]);
    }
    near.sort((p, q) => p[0] - q[0]);
    for (let i = 0; i < near.length && i < 5 && L.length < 3; i++) { const [, p, d] = near[i]; add((p.x - x) / d, (p.y - y) / d, (p.z - z) / d, d + 0.5); }
    for (let i = 0; i < LOOKS.length && L.length < 4; i++) { const [d, up] = LOOKS[i], k = Math.cos(up), q = mid + d; add(-Math.sin(q) * k, Math.sin(up), -Math.cos(q) * k, long); }
    this.reelQ = Math.min(this.hopeT, t + this.worth(rest, v)) + 0.3; // so früh wäre er auch ohne Haken da, wenn alles klappt. Ein bisschen darf es kosten, die Runde ist zum Schwingen da
    if (!L.length) this.reelT = t + 0.15;
  }
  // Zieht der Haken an diesem Punkt schneller zum Ziel als das Hoppen (reelQ)? Rechnet wie hookStep() in move.js, nur gröber, und schaut unterwegs,
  // wo er landen würde, wenn er jetzt loslässt oder am Seil abspringt (jo). Die zwei besten Punkte kommen in picks.
  reel(s, a) {
    const W = this.world, nav = this.nav, R = this.route, h = 1 / 32, t0 = 0.12, A = this.picks; // t0: so lange zielt er noch
    let x = s.x + s.vx * t0, y = s.y + s.vy * t0 - G * t0 * t0 / 2, z = s.z + s.vz * t0, vx = s.vx, vy = s.vy - G * t0, vz = s.vz, len = 1e9, o = null, best = this.reelQ, px = x, py = y, pz = z;
    for (let i = 1; i <= 48; i++) {
      const dx = a.x - x, dy = a.y - y - 1, dz = a.z - z, d = Math.hypot(dx, dy, dz), nx = dx / d, ny = dy / d, nz = dz / d, on = vx * nx + vy * ny + vz * nz;
      if (d < 3 || (on < 0 && d < 7)) break;
      if (on < 0 && d >= len) { vx -= nx * on; vy -= ny * on; vz -= nz * on; }
      len = Math.min(len, d);
      if (on < M.hookSpeed) { vx += nx * M.hookPull * h; vy += ny * M.hookPull * h; vz += nz * M.hookPull * h; }
      vy -= G * 0.45 * h;
      if (i % 2) { x += vx * h; y += vy * h; z += vz * h; continue; } // geprüft wird jeder zweite Schritt, dann für beide
      const B = W.box(px, py, pz, x + vx * h - px, y + vy * h - py, z + vz * h - pz, M.r, M.tall);
      x = px += (x + vx * h - px) * B.t; y = py += (y + vy * h - py) * B.t; z = pz += (z + vz * h - pz) * B.t;
      if (B.t < 1) { const w = vx * B.nx + vy * B.ny + vz * B.nz; if (B.ny >= M.walk || w < -5) break; vx -= B.nx * w; vy -= B.ny * w; vz -= B.nz * w; }
      if (i < 6 || i % 4) continue;
      const v = hyp2(vx, vz);
      for (let jo = 0; jo < 2; jo++) {
        const up = jo ? Math.max(vy, 0) + 4.6 : vy, c = nav.lands(x, y, z, vx, up, vz);
        if (c < 0 || R.into.wet[c] < 3 || nav.pad[c] >= 0) continue;
        const f = (up + Math.sqrt(Math.max(0, up * up + 2 * G * (y - nav.y[c])))) / G, j = s.time + t0 + i * h + f + this.worth(R.rest(c), v);
        if (j < best && this.clear(x, y, z, vx, up, vz, f - 0.06)) { best = j; o = { x: a.x, y: a.y, z: a.z, rd: d, jo, to: c, own: i * h + f + 0.4, j }; }
      }
    }
    if (!o) return;
    A.push(o); A.sort((p, q) => p.j - q.j);
    if (A.length > 2) A.length = 2;
  }
  // Ist die Flugbahn für den ganzen Körper frei?
  clear(x, y, z, vx, vy, vz, T) {
    const n = Math.max(2, Math.ceil(T / 0.25)), h = T / n;
    for (let i = 0; i < n; i++) { const dy = vy * h - G * h * h / 2; if (this.world.box(x, y, z, vx * h, dy, vz * h, M.r, M.tall).t < 1) return false; x += vx * h; y += dy; z += vz * h; vy -= G * h; }
    return true;
  }

  /* -------------------------------------------- Hängen geblieben? */
  watch(s, out, yaw, dt, free, rate) {
    if (!s.ground) this.freeT = -9; // über eine Kante geraten: Ab da lenkt der Flugplaner
    if (s.time < this.freeT) { out.f = this.freeF; out.r = this.freeR; if (this.skids(s, 0.06)) this.halt(s, out); return true; }
    const e = this.route.eta(this.cell);
    if (e < this.bestEta - 0.1) { this.bestEta = e; this.bestEtaT = s.time; }
    if (s.time - this.refT < 0.7) return false;
    const L = this.link;
    if ((L?.kind === JUMP && (L.back || L.run || L.up)) || (!s.ground && hyp2(s.vx, s.vz) > 5)) { this.refT = s.time; this.refX = s.x; this.refY = s.y; this.refZ = s.z; return false; } // Anlauf darf stehen, und wer fliegt, hängt nicht
    const moved = hyp2(s.x - this.refX, s.z - this.refZ) + Math.abs(s.y - this.refY) * 0.7;
    this.refT = s.time; this.refX = s.x; this.refY = s.y; this.refZ = s.z;
    // Seit Langem nicht näher am Ziel als schon einmal, und gerade geht es auch nicht voran
    const lost = s.time - this.bestEtaT > 3.5 && e > this.lastEta - 0.3;
    if (s.time - this.bestEtaT > 3.5 && !lost) { this.bestEta = e; this.bestEtaT = s.time; }
    this.lastEta = e;
    if (moved > 1.1 && !lost) { if (moved > 3) this.stuckN = 0; return false; }
    this.stuckN++; this.stats.stuck++; this.calm = s.time + 2; this.bestEtaT = s.time;
    this.onStuck?.(s, this);
    if (this.link) { this.fail(s); return false; }
    if (this.stuckN === 1) { if (s.ground) this.tap(out, s); return false; }
    const r = this.rng;
    // Losreißen: irgendwohin, wo Boden ist
    this.freeT = s.time + r.range(0.2, 0.4);
    for (let i = 0; i < 6; i++) {
      const f = this.freeF = r.pick([1, -1]), q = this.freeR = r.pick([1, -1]), sy = Math.sin(yaw), cy = Math.cos(yaw);
      if (this.nav.cellAt(s.x + (cy * q - sy * f) * 0.9, s.y, s.z + (-cy * f - sy * q) * 0.9) >= 0) break;
    }
    if (this.stuckN > 2) this.plan(this.cell, this.route.goal);
    return true;
  }
  miss(e, t) { this.bad.set(e, { t, n: (this.bad.get(e)?.n ?? 0) + 1 }); }
  fail(s) {
    const e = this.link?.e, goal = this.route.goal;
    this.stats.fail++;
    if (e) this.miss(e, s.time);
    this.link = null; this.retry = null; this.here(s);
    if (e && this.bad.get(e).n > (this.tested.get(e) === false ? 1 : 3)) { this.after = -1; this.route.clear(); return; } // zu oft gescheitert: Der Kopf soll sich ein anderes Ziel suchen, statt dass er davor stehen bleibt
    if (!this.plan(this.cell, this.after >= 0 ? this.after : goal)) this.route.clear();
    this.after = -1;
  }

  /* ------------------------------------- Kanten: klettern, springen, Platten, Tricks */
  startLink(s, c, free) {
    const R = this.route, q = R.spotOf(c);
    if (q < 0) return;
    const e = R.linkAt(q);
    if (!e || (!s.ground && (e.kind !== TRICK || this.over))) return;
    if ((e.kind === JUMP || e.kind === PAD) && Math.abs(s.y - this.nav.y[q]) > 1.2) return; // noch auf der Treppe dorthin oder auf dem Dach darüber
    const d = (R.eta(c) - R.eta(q)) * PACE;
    if (d > (e.kind === TRICK ? e.near ?? 6 : e.kind === CLIMB ? clamp(hyp2(s.vx, s.vz) * 0.45, 3, 6) : 6)) return;
    if (q !== c && R.line(c, q) < 0) return;
    if (e.kind === TRICK) {
      if (this.rapid && e.hook && s.hookReady > s.time) return; // gleich wieder da
      const go = this.tricks.start(s, e, free);
      if (go === null || (!go && this.again(s, e, c))) return;
      if (!go) { // gerade nicht (Haken lädt, falscher Winkel): kein Fehler, anderer Weg
        this.skip.set(e, s.time + 4);
        if (!this.plan(this.cell, R.goal)) R.clear();
        return;
      }
    }
    const n = this.nav, to = e.to;
    if (e === this.must) this.must = null; // unterwegs. Geht es schief, läuft er normal weiter, statt es ewig zu versuchen
    this.link = { e: R.edgeOf(e), kind: e.kind, from: q, to: { c: to, x: n.X(to), y: n.y[to], z: n.Z(to) }, dir: e.dir, dx: e.dx, dz: e.dz, t0: s.time, up: false, tries: 0, tryT: -9, back: false, go: false };
    this.stats.links++;
    if (e.kind !== JUMP) return;
    // So weit kann er hinter der Kante Anlauf nehmen. Auf dem Ponton ist gleich dahinter wieder Wasser.
    const L = this.link; L.far = 0.9;
    const floor = (l) => { const c = n.cellAt(n.X(q) - L.dx * l, n.y[q], n.Z(q) - L.dz * l, 0.6, 0); return c >= 0 && n.y[q] - n.y[c] < 0.6; };
    while (L.far > 0.45 && !floor(L.far)) L.far -= 0.15;
  }
  // Schief am Startpunkt eines Tricks angekommen: Kurz Anlauf nehmen, wenn der Weg ohne ihn deutlich weiter ist
  again(s, e, c) {
    if (!s.ground) return false;
    if (this.retry !== e) {
      const R = this.route, n = this.nav.own[c];
      if (n < 0 || R.rough[n] * 0.93 < R.eta(c) + 0.7 || (e.hook && !this.rapid && s.hookReady > s.time + 0.8)) return false;
      this.retry = e; this.retryT = s.time + 1;
    }
    if (s.time > this.retryT) { this.retry = null; return false; }
    return true;
  }
  endLink(s) {
    this.link = null; this.retry = null; this.stuckN = 0; this.here(s);
    if (!s.ground || this.next === null) this.think0(s.time + 0.03); // ein schon geplanter Hop bleibt
    if (this.after >= 0) { const c = this.after; this.after = -1; this.goTo(s, c, this.extra); }
  }

  runLink(s, out, yaw, dt, free, rate) {
    const L = this.link, nav = this.nav, to = L.to, v = hyp2(s.vx, s.vz);
    if (L.kind === TRICK) { if (!this.tricks.run(s, out, yaw, dt, free, rate)) this.fail(s); return true; }
    const fx = nav.X(L.from), fz = nav.Z(L.from), fy = nav.y[L.from];
    if (s.time - L.t0 > (L.kind === PAD ? 6 : 4.5)) { this.fail(s); return true; }
    if (s.ground && L.up && Math.abs(s.y - to.y) < 0.7 && this.route.eta(this.cell) <= this.route.eta(to.c) + 0.35) { this.endLink(s); return false; }
    const over = L.kind === JUMP && s.ground && (s.x - fx) * L.dx + (s.z - fz) * L.dz > 1.2 && s.y > Math.min(fy, to.y) - 1.2;
    if (over || (s.ground && L.up && L.kind === JUMP && s.time > L.upT + 0.05)) {
      // Wieder am Boden. Drüben, aber nicht genau auf dem Punkt (oder mit Schwung einfach hinübergeflogen), zählt auch, sonst liefe er für den Anlauf rückwärts ins Wasser.
      if (over || this.route.rest(this.cell) < this.route.eta(L.from) - 0.1) { this.endLink(s); return false; }
      if (++L.tries > 2 || hyp2(s.x - fx, s.z - fz) > 5) { this.fail(s); return true; }
      L.up = L.go = L.back = false;
    }
    // Beim Hochziehen abgerutscht und woanders gelandet: von hier neu planen. Sonst zieht die Route ihn hier hoch und die Kante zurück zur alten Stelle.
    if (s.ground && L.up && L.kind === CLIMB && hyp2(s.x - fx, s.z - fz) > 1.2) { this.fail(s); return true; }
    // In der Luft übernimmt der Flugplaner, er sieht auch, ob es zum Hochziehen reicht
    if (!s.ground && L.kind !== PAD) return false;
    if (L.kind === PAD) {
      const P = this.spot, by = free ? STEER : KEYS;
      if (s.vy > 12) L.up = true;
      if (!s.ground) {
        if (L.lost) return false;
        // Im Flug auf den Punkt lenken: zur Platte hin, und ab ihr zur Landestelle. Kommt er so nicht an Land, sucht der Flugplaner eine andere.
        if (L.up) { P.x = to.x; P.y = to.y; P.z = to.z; } else { P.x = fx; P.y = fy; P.z = fz; }
        if (L.up && s.time > L.tryT) {
          L.tryT = s.time + 0.1;
          if (!this.flight(this.load(s, this.F), SPOT, by)) { L.lost = P.on = true; this.phi = SPOT; this.think0(s.time); this.wasOn = false; this.bumpT = s.bumpT; return false; }
        }
        this.fly(s, out, yaw, dt, by, Math.max(rate, 7), SPOT);
        return true;
      }
      if (L.up) { if (this.route.has(this.cell)) { this.endLink(s); return false; } this.fail(s); return true; }
      // Steht die Platte auf einem Sockel mit schrägem Rand, kommt man aus dem Stand nicht hoch: Wer davor hängen bleibt, springt drauf
      if (v < 2 && fy - s.y > 0.2 && hyp2(fx - s.x, fz - s.z) < 2.8 && s.time - Math.max(L.t0, s.landT) > 0.2) this.tap(out, s);
    }
    const mode = free ? (this.k.swing ? SWING : STEER) : KEYS;
    let hx, hz;
    if (L.kind === CLIMB) {
      // along: Meter bis zur Wand, side: seitlich neben der Stelle, an der es hochgeht
      const ex = DX[L.dir], ez = DZ[L.dir], ax = fx - s.x, az = fz - s.z, along = ax * ex + az * ez, side = az * ex - ax * ez, top = to.y - s.y;
      if (top < 0.6) { this.endLink(s); return false; }
      const at = along < 0.45 && along > -0.4 && Math.abs(side) < 0.7;
      if (at || (along < 1.2 && Math.abs(side) < 0.3)) {
        // Steht er neben der Wand statt davor, ginge es vorwärts vielleicht über die Kante: erst zur Seite
        const k = Math.abs(side) > 0.15 && this.world.box(s.x, s.y + 0.6, s.z, ex * 0.9, 0, ez * 0.9, M.r, M.low).t >= 1 ? 0 : 1;
        hx = ex * k - ez * side; hz = ez * k + ex * side;
      }
      else { const q = this.aim(s, yawTo(ax, az)); hx = -Math.sin(q); hz = -Math.cos(q); }
      // Abspringen, sobald man die Wand noch im Steigen oder knapp danach erreicht
      const h = top - 1.17, latest = h > 0 ? (M.jump + Math.sqrt(Math.max(0, M.jump * M.jump - 2 * G * h))) / G : 0.6;
      const B = this.world.box(s.x, s.y + 0.6, s.z, s.vx * 0.6, 0, s.vz * 0.6, M.r, M.low);
      if ((v > 3 && B.t < 1 && B.nx * ex + B.nz * ez < -0.6 && B.t * 0.6 < latest - 0.06) || (at && s.time - s.landT > 0.05 && s.time > L.tryT)) {
        const eta = this.route.eta(L.from) - 0.15, P = this.spot;
        let q = yawTo(hx, hz);
        if (!this.lands(s, q, mode, eta) && !(at && v < 2 && this.lands(s, yawTo(ex, ez), mode, 40) && this.F.y > s.y + 0.5)) {
          // Oben ist es schmal, geradeaus trüge ihn der Schwung vom Hochziehen gleich drüber: genau auf den Punkt
          P.x = to.x; P.y = to.y; P.z = to.z;
          q = Math.min(this.route.into.wet[to.c], nav.drop[to.c]) < 2 && this.lands(s, SPOT, mode, eta) ? SPOT : null;
        }
        if (q !== null) { if (++L.tries > 4) { this.fail(s); return true; } L.up = true; this.hop(s, out, q); P.on = q === SPOT; }
        else if (at) { L.tryT = s.time + 0.1; if ((L.miss = (L.miss ?? 0) + 1) > 8) { this.fail(s); return true; } } // steht davor und kommt nicht hoch
      }
    } else if (L.kind === JUMP) {
      // along: Meter bis zur Absprungkante, side: seitlich neben der Sprunglinie
      const along = (fx - s.x) * L.dx + (fz - s.z) * L.dz, side = (fx - s.x) * -L.dz + (fz - s.z) * L.dx, vd = s.vx * L.dx + s.vz * L.dz, q = yawTo(to.x - s.x, to.z - s.z);
      const mode = free ? STEER : KEYS, eta = this.route.eta(L.from) - 0.1, P = this.spot;
      P.x = to.x; P.y = to.y; P.z = to.z;
      if (Math.abs(s.y - fy) > 1.2) { // danebengesprungen und unten gelandet: als Fehlversuch zählen, sonst probiert er es ewig
        if (!L.up && !L.back && !L.run && this.route.has(this.cell)) { this.endLink(s); return false; }
        this.fail(s); return true;
      }
      // Mit Schwung darf er abspringen, sobald es von hier aus reicht, auch schräg und vor dem genauen Punkt
      if (vd > 5 && along < 2.4 && along > -1 && Math.abs(side) < 3) {
        if (this.lands(s, q, mode, eta)) { const F = this.load(s, this.F); this.launch(F, false); if (this.safe(F, q, mode)) { L.up = true; L.upT = s.time; this.hop(s, out, q); } }
      }
      const off = free ? Math.abs(wrap(yaw - q)) : 0;
      if (L.run && !L.go && (Math.abs(side) > 0.6 || along < -0.1)) L.run = false;
      if (!L.back && !L.run && !L.go && along < 1.3 && (Math.abs(side) > 0.35 || vd < 5 || off > 0.35)) L.back = true;
      if (L.back) {
        // Anlauf: ein Stück hinter die Kante auf die Sprunglinie, dort ausrichten (am Boden ist man sofort wieder schnell)
        hx = fx - L.dx * L.far - s.x; hz = fz - L.dz * L.far - s.z;
        // Steht eine Ecke im Weg, erst seitlich auf die Sprunglinie, sonst schiebt er sich an ihr fest
        const l = Math.min(0.6, hyp2(hx, hz));
        if (Math.abs(side) > 0.1 && this.room(s, yawTo(hx, hz), l) < l - 0.05) { hx = -L.dz * side; hz = L.dx * side; }
        // Losrennen geht von jeder Stelle auf der Sprunglinie, genau den Punkt zu treffen ist mit Tasten nicht möglich
        const fine = Math.abs(side) < 0.35 && along > L.far - 0.35 && along < 2.4;
        hx -= s.vx * 0.115; hz -= s.vz * 0.115; // Ziel von der Stelle aus, an der er ohne Tasten stünde: sonst kreist er darum
        if (fine && off < 0.2 && vd > -4) { L.back = false; L.run = true; }
        else if (fine || hyp2(hx, hz) < 0.3) { // ausrollen und ausrichten
          if (free) this.look(out, yaw, q, rate, dt);
          out.f = out.r = 0; this.f = this.r = 0;
          return true;
        }
      }
      if (!L.back) {
        // Geradewegs auf die Landestelle zu. Zur Sprunglinie hin zu lenken gäbe ihm nur seitlichen Schwung mit in den Sprung.
        hx = -Math.sin(q); hz = -Math.cos(q);
        // Vor dem Rand einmal nachrechnen: Reicht es, wenn er ganz vorne abspringt? Sonst nochmal mit Anlauf.
        if (along < 1.3 && !L.go && !L.up) {
          const l = (along - 0.05) / Math.max(0.5, hx * L.dx + hz * L.dz);
          L.v = Math.max(vd, Math.min(M.run * this.legs - 0.3, Math.sqrt(Math.max(0, vd) ** 2 + 180 * this.legs * Math.max(0, along))));
          for (let i = 0; i < 2 && !L.go; i++) {
            const F = this.load(s, this.F);
            F.x += hx * l; F.z += hz * l; F.y = fy + 0.01; F.v = L.v; F.a = F.yaw = q; F.w = 0; F.up = 0; F.hold = 0;
            this.launch(F, false);
            L.go = this.flight(F, i ? SPOT : q, mode) === 1 && this.route.rest(F.c) < eta;
          }
          if (!L.go && this.tested.get(L.e) === false) L.go = true; // es gibt keinen anderen Weg: trotzdem springen
          if (!L.go) { if (++L.tries > 2) { this.tested.set(L.e, false); this.fail(s); return true; } L.back = true; L.run = false; hx = -s.vx; hz = -s.vz; }
        }
        if (L.go && !L.up && along < 0.05 + vd * 0.012 && vd < L.v - 1.5) { L.go = L.run = false; L.back = true; hx = -L.dx; hz = -L.dz; } // unterwegs gebremst: So reicht es nicht
        // So spät wie möglich abspringen: Hinter der Mitte der letzten Zelle trägt der Boden oft noch gut einen halben Meter, neben der Sprunglinie manchmal weniger
        const B = this.world.box(s.x + s.vx * 2 * TICK, s.y + 0.05, s.z + s.vz * 2 * TICK, 0, -0.4, 0, M.r, M.low), last = !(B.t < 1 && B.ny >= M.walk) || along < -0.8;
        if (L.go && !L.up && (last || along < 0.05 + vd * 0.012)) {
          // Trüge ihn der Schwung vorbei, bremst er im Flug (SPOT). Nach oben zählt jeder Zentimeter Höhe, da wartet er nicht auf eine sicherere Stelle.
          const hits = (p) => this.lands(s, p, mode, eta) && (to.y > fy + 1 || this.safe(this.launch(this.load(s, this.F), false), p, mode));
          let p = hits(q) ? q : hits(SPOT) ? SPOT : null;
          if (last && p === null) p = this.lands(s, q, mode, eta) || !this.lands(s, SPOT, mode, eta) ? q : SPOT;
          if (p !== null) { L.up = true; L.upT = s.time; this.hop(s, out, p); P.on = p === SPOT; }
        }
      }
    } else { hx = fx - s.x; hz = fz - s.z; }
    if (s.ground && !out.jumpTap && (!L.go || Math.abs((fx - s.x) * -L.dz + (fz - s.z) * L.dx) > 0.9) && this.skids(s, 0.06)) { this.halt(s, out); return true; }
    const l = hyp2(hx, hz) || 1; hx /= l; hz /= l;
    if (free) this.look(out, yaw, yawTo(hx, hz), Math.max(rate, 7), dt);
    const drift = s.vx * hz - s.vz * hx, lat = Math.abs(drift) > 1.5 ? clamp(drift * 0.45, -3, 3) : 0; // seitliche Drift wegdrücken wie in run()
    this.walk(s, out, hx - hz * lat, hz + hx * lat);
    return true;
  }
}
