// Bewegt eine Figur: aus Position, Tempo, Blick und Zustand (Boden, Slide, Wallrun, Haken ...) werden Gelenkpunkte.
// Alles ist gerechnet, es gibt keine gespeicherten Animationen. Ohne three und ohne DOM.
//
// Rechenraum: Ursprung = Füße, gedreht mit dem Blick. Vorn ist -z, rechts +x, oben +y.
// Der Kopf bleibt immer in der Trefferkugel aus js/hit.js, der Rest des Körpers hängt daran.
import { M } from '../../js/move.js';
import * as Hit from '../../js/hit.js';
import { Rig, DIM as D, BONE as B, hypot, qEuler, qLimb, qBasis, qMul, qSlerp, rot } from './rig.js';

const { HIT } = Hit;
const { sin, cos, abs, min, max, asin, atan2, PI, exp, sqrt, sign } = Math;
const TAU = PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => a + (b - a) * (1 - exp(-k * dt));
const sm = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => a - TAU * Math.round(a / TAU);
const fr = (x) => x - Math.floor(x);

// Ducken, Slide und Absinken auf Schrägen laufen genau wie die Trefferzonen (duck, slip, sag im Zustand), damit man trifft, was man sieht.
// Wiederholungen und Geister bringen die Werte nicht mit, dort rechnet die Figur sie selbst (this.soft, Karte in this.world).
// Ohne settle (alte js/hit.js) sinkt nichts ab.
const go = (v, to, d) => (v < to ? min(to, v + d) : max(to, v - d));
const settle = Hit.settle ?? ((s, dt) => { const low = s.h < M.tall, on = s.sliding ? 1 : 0; if (low) s.slip = s.duck > 0 ? go(s.slip, on, dt * 10) : on; s.duck = go(s.duck, low ? 1 : 0, dt * 10); });

/* ------------------------------------------------------------ Eine Haltung besteht aus diesen Zahlen */
const F = {};
['hx', 'hy', 'hz',                 // Kopfmitte
  'lean', 'side',                  // Rumpf: nach vorn geneigt, nach rechts geneigt (Radiant)
  'twist',                         // Brust gegen den Blick gedreht (+ = links)
  'hipYaw', 'hipPitch', 'hipRoll', // Becken
  'lx', 'ly', 'lz', 'lp', 'lw', 'lr', // linker Knöchel, Fuß: nicken, drehen, rollen
  'rx', 'ry', 'rz', 'rp', 'rw', 'rr',
  'lkx', 'lky', 'lkz', 'rkx', 'rky', 'rkz', // Knie zeigen dorthin
  'free',                          // linke Hand lässt die Waffe los
  'fx', 'fy', 'fz',                // und greift hierhin
  'gunX', 'gunY', 'gunZ', 'gunRoll', 'gunPitch', // Waffe verschieben und kippen
  'sink',                          // Rumpf staucht sich um so viele Meter (Hocke), negativ = streckt sich (gebeugte Knie)
].forEach((n, i) => { F[n] = i; });
const NF = Object.keys(F).length;
const REACH = (D.arm + D.fore) * 0.985; // so weit kommt ein Handgelenk von der Schulter weg
const KNEE = 0.21; // so nah darf der Knöchel höchstens an die Hüfte (Knie bis etwa 145 Grad gebeugt)
const TOE = 0.2, HEEL = 0.1; // so weit reicht die Sohle vor und hinter den Knöchel
// Winkel zu einer Richtung, höchstens lim. Zeigt sie genau nach hinten, geht er auf 0 zurück, statt von links nach rechts zu klappen
const fold = (a, lim) => sign(a) * min(abs(a), lim, PI - abs(a));
const pose = () => new Float64Array(NF);
const blend = (a, b, t) => { for (let i = 0; i < NF; i++) a[i] += (b[i] - a[i]) * t; };

// Springt ein Ziel (swap), bleibt die Hand erst, wo sie war, und der Abstand klingt ab
const glide = (to, was, off, swap, fade) => { for (let k = 0; k < 3; k++) { off[k] = swap ? was[k] - to[k] : off[k] * fade; if (abs(off[k]) < 1e-4) off[k] = 0; was[k] = to[k] += off[k]; } };

// So weit muss die Waffe hoch (0 bis 1), wenn d Meter vor ihr eine Fläche mit Neigung a, b steht. now, top = Neigung der Waffe jetzt und ganz oben, far = so weit reicht sie.
// Sie geht immer nach oben, auch beim Blick nach unten. An einer Schräge reicht es, wenn sie an ihr entlang zeigt. Ganz nah muss sie immer ganz hoch, sonst passen die Hände nicht
const lift = (d, far, a, b, now, top) => {
  const h = d / hypot(a, b), up = Math.acos(clamp((h - 0.45) / max(0.05, far - 0.45), 0, 1)) - atan2(b, a);
  return clamp(max((up - max(now, -2 * up)) / max(0.1, top - now), b > 0.1 ? 0 : (0.6 - h) / 0.15), 0, 1);
};

// So wird jede Waffe gehalten: Griff relativ zur Mitte zwischen den Schultern, ads = beim Zielen, left = so viel hinter gripLeft greift die linke Hand
// up = vor einer Wand: Griff rechts und unter der Mitte, Abstand vor der Körperachse, Neigung, Rollen, Kippen nach links
const HOLD = [
  { x: 0.185, y: -0.09, z: -0.29, ads: [0.13, 0.04, -0.27], left: 0.03, twist: -0.55, up: [0.10, -0.26, -0.27, 1.5, -1.35, 0.6] },  // Sturmgewehr
  { x: 0.185, y: -0.10, z: -0.28, ads: [0.13, 0.03, -0.26], left: 0.05, twist: -0.58, up: [0.10, -0.27, -0.27, 1.5, -1.35, 0.6] },  // Shotgun
  { x: 0.175, y: -0.08, z: -0.29, ads: [0.12, 0.055, -0.26], left: 0.05, twist: -0.60, up: [0.12, -0.30, -0.27, 1.5, -1.35, 0.48] }, // Sniper
  { x: 0.21, y: 0.06, z: -0.24, ads: [0.20, 0.09, -0.23], left: 0, twist: -0.62, up: [0.05, -0.28, -0.26, 1.5, -1.35, 0.4] },       // Raketenwerfer auf der Schulter
  { x: 0.27, y: -0.17, z: -0.27, ads: [0.27, -0.13, -0.29], left: 0, twist: 0.18, up: [0.25, -0.15, -0.20, 1.75, 0.1, 0.1] },       // Rohrzange, einhändig
];
// Die Arme sind kurz und der Bauch ist dick. Mit einer Waffe in beiden Händen rollen die Schultern deshalb nach innen und vorn (ROLL),
// und das rechte Handgelenk bleibt so weit vor der Brust (BELLY). Sonst steckt der Unterarm im Bauch
const ROLL = [0.015, 0.06], BELLY = 0.23;

// Alles, was weich nachläuft oder federt: Wert und Tempo (Name + V, etwa air und airV) liegen nebeneinander in this.lag.
// Ein Zahlenfeld statt einzelner Eigenschaften, denn this[name] legt bei jedem Lesen Speicher an
const LAG = {};
const lag = (...names) => names.forEach((n) => {
  const i = LAG[n] = Object.keys(LAG).length * 2;
  [n, n + 'V'].forEach((x, k) => Object.defineProperty(Animator.prototype, x, { get() { return this.lag[i + k]; }, set(v) { this.lag[i + k] = v; } }));
});

export class Animator {
  constructor() {
    this.lag = new Float64Array(Object.keys(LAG).length * 2);
    this.rig = new Rig();
    this.p = pose(); this.a = pose(); this.b = pose();
    this.t = Math.random() * 10;
    this.phase = Math.random();
    this.air = this.low = this.slide = this.wall = this.hook = this.move = this.tuck = this.vault = 0;
    this.soft = { x: 0, y: 0, z: 0, h: M.tall, sliding: false, ground: true, gx: 0, gy: 1, gz: 0, duck: 0, slip: 0, sag: 0 }; // siehe settle
    this.world = null; this.soil = this.soft; // soil = Zustand mit gx, gy, gz und sag
    // Boden unter den Füßen: base = Höhe und Steigung unter der Mitte (w = in der Welt), soles = unter jeder Sohle, hill = weich für die Haltung, plant = so weit stehen sie darauf
    this.base = { y: 0, x: 0, z: 0, wx: 0, wz: 0, ok: true }; this.soles = [0, 1].map(() => ({ y: 0, x: 0, z: 0, off: { y: 0, x: 0, z: 0 }, key: 0, toe: { y: 0, x: 0, z: 0 }, heel: { y: 0, x: 0, z: 0 } }));
    this.gradX = this.gradZ = 0; this.hill = { x: 0, z: 0, n: 1 }; this.plant = 1;
    this.mx = this.my = this.mz = 0; // geglättetes Tempo in der Welt
    this.cx = 0; this.cz = -1; this.edge = 1; // Hochziehen: Richtung und Höhe der Kante
    this.hipYaw = this.slipYaw = this.wallYaw = this.surfYaw = 0; this.back = false; this.rear = 0; this.lead = this.front = 1; // lead = vorderes Bein im Sprung (-1 links), front läuft weich hinterher
    this.footYaw = null; this.stepT = 1; this.stepFrom = 0; this.stepTo = 0;
    this.leanX = this.leanZ = 0; this.vx = this.vz = 0;
    this.squash = 0; this.dodge = [0, 0];
    this.kick = this.rise = 0;
    this.flX = this.flZ = 0;
    this.swayX = this.swayY = 0; this.yaw0 = null; this.pitch0 = 0;
    this.pushT = 9; this.pushX = 0; this.pushZ = 0;
    this.swingT = 9; this.swingSide = 1; this.reloadT = 9; this.reloadDur = 1; this.switchT = 9;
    this.load = this.rack = 0; this.belt = 1; this.loadT = 0; this.loadDur = 1; this.loadPart = ''; // Kutter, siehe feed
    this.wasGround = true; this.hx = this.hy = this.hz = 0; this.nx = 0; this.nz = 0; this.wallSide = 1;
    this.party = 0; this.cheer = 1; // Siegerehrung: 1 bis 3 = Platz
    this.surf = 0; this.slope = null; this.sl = { x: 1, y: 0, z: 0, e: 0 }; this.stance = -1; this.shotT = 9;
    this.near = this.free = this.hard = 0; this.need = null; this.side = NaN; // Wand vor der Waffe, siehe room
    this.muzzle = [0, 0, 0]; this.leftHand = [0, 0, 0]; this.grip = [0, 0, 0];
    this.gunWas = [0, 0, 0]; this.handWas = [0, 0, 0]; this.gunOff = [0, 0, 0]; this.handOff = [0, 0, 0]; this.slot = -1; this.twist = null; // Waffenwechsel: Hände gleiten zur neuen Haltung
    this.vyLast = 0; this.stepLeg = 1;
    // Entstehen erst bei Bedarf, stehen aber hier: Haben zwei Figuren verschiedene Felder, bremst das jeden Zugriff auf alle
    this.jwt = this.st = this.hand = this.tips = this.hang0 = this.bash = this.joy = undefined;
  }

  /* -------- Ereignisse */
  shoot(back = 0.05, rise = 0.08) { this.shotT = 0; this.loadPart = ''; this.kickV = min(this.kickV + back * 52, 7); this.riseV = min(this.riseV + rise * 46, 11); }
  swing() { this.swingT = 0; this.swingSide = -this.swingSide; }
  reload(t, part) { // part wie in weapons/logic.js, ohne part ist es ein Magazin
    this.loadPart = part; this.loadT = 0; this.loadDur = t || 0.3;
    if (!part || part === 'mag') { this.reloadT = 0; this.reloadDur = max(0.3, t || 1.5); }
  }
  change() { this.switchT = 0; this.reloadT = 9; this.loadPart = ''; }
  hurt(dx = 0, dz = 0, k = 1) { this.flXV += dx * 5 * k; this.flZV += dz * 5 * k; } // Richtung im Blickraum

  // Kutter: Jede Patrone ist ein eigenes Ereignis, die Bewegung läuft weich darüber hinweg. load = Waffe in der Ladehaltung (Zielen geht vor),
  // belt = linke Hand am Gürtel (1) oder am Ladeschacht (0), rack = Vorderschaft beim Durchladen hinten
  feed(dt, ads) {
    const t = this.loadT += dt, d = this.loadDur, part = this.loadPart, on = part === 'open' || part === 'shell';
    this.ease01('load', on ? (1 - ads) * (1 - sm(t, d + 0.2, d + 0.6)) : 0, 18, dt); // online kommt das nächste Ereignis später oder nie: kurz warten, dann weich zurück
    this.ease01('belt', !on ? this.belt : part === 'shell' && t > d * 0.11 && t < d * 0.66 ? 0 : 1, 26, dt); // Patrone steckt nach 0,62 wie in weapons/timing.js
    this.ease01('rack', part === 'close' && t > d * 0.65 && t < d * 1.15 ? 1 : 0, 40, dt);
  }

  // Weicher Übergang ohne Ruck am Anfang: kritisch gedämpfte Feder, für jede Bildrate exakt gerechnet
  ease(n, to, w, dt) { const S = this.lag, i = LAG[n], y = S[i] - to, v = S[i + 1], q = (v + w * y) * dt, e = exp(-w * dt); S[i] = to + (y + q) * e; S[i + 1] = (v - w * q) * e; }
  ease01(n, to, w, dt) { this.ease(n, to, w, dt); const S = this.lag, i = LAG[n]; if (S[i] < 0 || S[i] > 1) { S[i] = clamp(S[i], 0, 1); S[i + 1] = 0; } }
  spring(n, to, K, C, dt) { const S = this.lag, i = LAG[n]; S[i + 1] += (K * (to - S[i]) - C * S[i + 1]) * dt; S[i] += S[i + 1] * dt; }

  pivot(n, to, start, dt) { const S = this.lag, i = LAG[n]; if (start) { S[i] = this.hipYaw; S[i + 1] = this.hipYawV; } this.ease(n, to, 20, dt); return S[i]; } // Becken schwenkt von der Laufrichtung in die neue Haltung

  // f: Kämpfer (f.s, f.view, yaw, pitch, ads, slot), gun: { gripRight, gripLeft, muzzle, melee }, dyn: schwingende Teile des Skins
  update(dt, f, gun, dyn) {
    const s = f.s, v = f.view ?? s, yaw = f.yaw, pitch = clamp(f.pitch, -1.5, 1.5), p = this.p;
    dt = min(dt, 0.1);
    this.t += dt;
    const cy = cos(yaw), sy = sin(yaw);
    const wvx = v.vx ?? s.vx ?? 0, wvy = v.vy ?? s.vy ?? 0, wvz = v.vz ?? s.vz ?? 0;
    // Tempo geglättet, damit die Beine bei einem Rempler oder Richtungswechsel nicht springen
    const first = this.yaw0 === null, fresh = first || this.air > 0.95; // die Füße waren noch nicht am Boden
    if (first) { this.mx = wvx; this.my = wvy; this.mz = wvz; }
    this.ease('mx', wvx, 30, dt); this.ease('my', wvy, 34, dt); this.ease('mz', wvz, 30, dt);
    const vx = this.mx * cy - this.mz * sy, vz = this.mx * sy + this.mz * cy, vy = this.my; // rechts, hinten, hoch
    const sp = hypot(vx, vz), low = s.h < M.tall - 0.05;

    /* Zustand weich überblenden */
    const g = s.ground ? 1 : 0;
    this.ease01('air', g || s.run ? 0 : 1, g ? 36 : 30, dt);
    this.ease01('wall', s.run && !g ? 1 : 0, s.run ? 28 : 22, dt);
    this.ease01('hook', s.hook ? 1 : 0, s.hook ? 26 : 17, dt);
    // Ducken: Aus dem Stand geht es direkt in Slide oder Hechtrolle, beim Aufstehen bleibt die Haltung, bis er steht
    if (low && this.low < 0.05) { this.tuck = g ? 0 : 1; this.tuckV = 0; }
    if (low) this.ease01('tuck', g ? 0 : 1, 24, dt);
    let soil = s;
    if (s.duck === undefined) { soil = this.soft; soil.x = v.x ?? 0; soil.y = v.y ?? 0; soil.z = v.z ?? 0; soil.h = s.h; soil.sliding = !!s.sliding; soil.ground = !!s.ground; settle(soil, dt, this.world, true); }
    this.soil = soil; this.low = sm(soil.duck, 0, 1); this.slide = sm(soil.slip, 0, 1);
    // Boden unter der Mitte: Die Box lehnt am Fuß einer Rampe schon am Hang und liegt hinter der Kuppe noch oben auf. Beides steht in gx, gy, gz,
    // deshalb zählt ein Strahl. Über Kanten und Stufen bleibt es bei der Fläche, auf der die Box steht
    const up = g && soil.gy > 0.3 ? -1 / soil.gy : 0, gx = soil.gx * up || 0, gz = soil.gz * up || 0, base = this.base, hill = this.hill;
    if (g) {
      const high = (abs(gx) + abs(gz)) * M.r; base.y = soil.sag - min(high, 0.45); base.wx = gx; base.wz = gz; base.ok = true;
      if (this.world?.ray && (high || soil.sag > 0.004)) {
        const H = this.world.ray(v.x, v.y + 0.05, v.z, 0, -1, 0, 0.7), t = max(0, H.t - 0.05), x = -H.nx / H.ny, z = -H.nz / H.ny;
        base.ok = H.ny >= M.walk && t < max(high, (abs(x) + abs(z)) * M.r) + 0.03;
        if (base.ok) { base.y = soil.sag - t; base.wx = x; base.wz = z; }
      }
    }
    base.x = base.wx * cy - base.wz * sy; base.z = base.wx * sy + base.wz * cy;
    // Haltung: Mittel aus beiden Flächen, weich, damit an Kanten nichts springt. In der Luft klingt es ab, beim Aufkommen gilt es sofort
    const hx = g && (gx + base.wx) / 2, hz = g && (gz + base.wz) / 2;
    if (fresh && g) { this.gradX = hx; this.gradZ = hz; this.gradXV = this.gradZV = 0; }
    this.ease('gradX', hx, 28, dt); this.ease('gradZ', hz, 28, dt);
    hill.x = this.gradX * cy - this.gradZ * sy; hill.z = this.gradX * sy + this.gradZ * cy; hill.n = 1 / hypot(hill.x, 1, hill.z);
    this.ease01('vault', s.mantle && !low ? 1 : 0, s.mantle ? 40 : 19, dt);
    this.move = damp(this.move, sm(sp, 0.35, 2.6), 13, dt);
    this.party = damp(this.party, f.cheer ? 1 : 0, 9, dt); if (f.cheer) this.cheer = f.cheer;

    /* Surfen: Normale der Schräge im Blickraum. Kommt aus der Physik, online und in der Wiederholung von index.js (slope) */
    const own = s.surf > M.surfMin, q = own ? null : this.slope, ride = !g && !s.run && !s.hook && !s.mantle && (own || !!q);
    if (ride) {
      const x = own ? s.surfX : q.x, z = own ? s.surfZ : q.z, n = this.sl;
      n.x = x * cy - z * sy; n.y = own ? s.surfY : q.y; n.z = x * sy + z * cy; n.e = M.r * (abs(x) + abs(z));
    }
    this.ease01('surf', ride ? 1 : 0, ride ? 28 : 19, dt);

    /* Beschleunigung: der Körper legt sich in die Kurve */
    const rvx = wvx * cy - wvz * sy, rvz = wvx * sy + wvz * cy, k = 1 / max(dt, 1 / 240), ax = clamp((rvx - this.vx) * k, -40, 40), az = clamp((rvz - this.vz) * k, -40, 40);
    this.vx = rvx; this.vz = rvz;
    const sub = dt > 0.02 ? 3 : 1, h = dt / sub;
    for (let i = 0; i < sub; i++) {
      this.spring('leanX', clamp(ax * 0.011, -0.3, 0.3), 120, 17, h);
      this.spring('leanZ', clamp(az * 0.011, -0.3, 0.3), 120, 17, h);
      this.spring('squash', 0, 260, 19, h);
      this.spring('kick', 0, 420, 27, h);
      this.spring('rise', 0, 300, 24, h);
      this.spring('flX', 0, 190, 13, h);
      this.spring('flZ', 0, 190, 13, h);
    }

    /* Übergänge erkennen */
    if (s.ground && !this.wasGround) {
      const im = max(s.impact ?? 0, -this.vyLast); this.squashV -= clamp(im * 0.085, 0, 1.5);
      if (this.air > 0.6) this.phase = this.lead < 0 ? 0 : 0.5; // das vordere Bein kommt zuerst auf und läuft gleich weiter
    }
    if (!s.ground && this.wasGround) {
      this.lead = this.air < 0.4 && this.move > 0.5 ? (this.phase < 0.5 ? 1 : -1) : -this.lead; // aus dem Lauf das Bein, das gerade vorschwingt, beim B-Hop abwechselnd
      this.pushT = 0; this.pushX = 0; this.pushZ = 0;
    } else if (!s.ground && wvy > 1 && wvy - this.vyLast > 5 && s.jumpWallT === this.jwt) { // perfekter Hop: so kurz am Boden, dass kein Bild ihn dort zeigt
      this.lead = -this.lead; this.squashV -= clamp(-this.vyLast * 0.06, 0, 1);
    }
    if (s.jumpWallT !== undefined && s.jumpWallT !== this.jwt) {
      if (this.jwt !== undefined && s.lastWall) { const n = s.lastWall; this.pushT = 0; this.pushX = -(n.x * cy - n.z * sy); this.pushZ = -(n.x * sy + n.z * cy); this.lead = this.pushX > 0 ? -1 : 1; }
      this.jwt = s.jumpWallT;
    }
    if (this.air < 0.1) { this.front = this.lead; this.frontV = 0; } else this.ease('front', this.lead, 24, dt);
    this.pushT += dt; this.shotT += dt; this.swingT += dt; this.reloadT += dt; this.switchT += dt; this.feed(dt, f.ads ?? 0);
    this.wasGround = !!s.ground; this.vyLast = wvy;

    /* Waffe hinkt dem Blick etwas nach */
    if (this.yaw0 === null) { this.yaw0 = yaw; this.pitch0 = pitch; }
    this.swayX = clamp(damp(this.swayX + wrap(yaw - this.yaw0), 0, 16, dt), -0.35, 0.35);
    this.swayY = clamp(damp(this.swayY + (pitch - this.pitch0), 0, 18, dt), -0.25, 0.25);
    this.yaw0 = yaw; this.pitch0 = pitch;

    /* Unterkörper dreht sich in Laufrichtung, rückwärts läuft er rückwärts */
    const ang = atan2(vx, -vz); // 0 = vorwärts, + = rechts
    if (sp > 0.6) { if (this.back ? abs(ang) < 1.62 : abs(ang) > 1.95) this.back = !this.back; }
    const turn = this.back ? wrap(ang - PI) : ang;
    this.ease01('rear', this.back ? 1 : 0, 22, dt);
    this.ease('hipYaw', -clamp(turn * 0.82, -1.25, 1.25) * this.move, 22, dt);
    // Slide: Füße voran, rückwärts rutscht er auf dem Hosenboden und schaut dabei nach vorn
    this.pivot('slipYaw', -clamp(turn, -1.57, 1.57), this.low < 0.1, dt);

    this.stand(p, dt, yaw, vx, vz, sp); this.slant(p, 0, pitch, vx, vz, sp);
    if (this.party > 0.01 && this.cheer === 3) { const k = max(0, sin(this.t * 7)) * this.party * (1 - this.move); p[F.lp] += 0.45 * k; p[F.lz] -= 0.03; p[F.hipRoll] -= 0.05 * this.party; p[F.hx] -= 0.012 * this.party; }
    if (this.air > 0.001) {
      this.fly(this.a, vx, vz, sp, vy);
      if (this.party > 0.01 && this.cheer === 1) { // Hampelmann
        const k = this.party * 0.9, a = this.a;
        for (const [o, K, sd] of [[F.lx, F.lkx, -1], [F.rx, F.rkx, 1]]) { a[o] = mix(a[o], sd * 0.36, k); a[o + 1] = mix(a[o + 1], D.ankle + 0.10, k); a[o + 2] = mix(a[o + 2], 0.04, k); a[o + 3] = mix(a[o + 3], -0.35, k); a[o + 5] = mix(a[o + 5], sd * 0.45, k); a[K] = mix(a[K], sd * 0.9, k); }
      }
      blend(p, this.a, this.air);
    }
    if (this.low > 0.001) {
      this.crouch(this.a, vx, vz, sp); this.slant(this.a, 1, pitch);
      if (this.tuck > 0.001) { this.ball(this.b, vx, vz, sp, vy); blend(this.a, this.b, this.tuck); }
      if (this.slide > 0.001) { this.slip(this.b, vx, vz, sp); this.slant(this.b, 2, pitch); blend(this.a, this.b, this.slide); }
      blend(p, this.a, this.low);
    }
    if (s.run) { this.nx = s.run.x * cy - s.run.z * sy; this.nz = s.run.x * sy + s.run.z * cy; }
    if (this.wall > 0.001) { this.run(this.a, vx, vz, sp, dt); blend(p, this.a, this.wall); }
    if (this.surf > 0.001) { this.ride(this.a, vx, vz, vy, sp, f.ads ?? 0, dt); blend(p, this.a, this.surf); }
    if (s.hook) {
      const dx = s.hook.x - v.x, dy = s.hook.y - (v.y - soil.sag + 1.2), dz = s.hook.z - v.z, l = hypot(dx, dy, dz) || 1;
      this.hx = (dx * cy - dz * sy) / l; this.hy = dy / l; this.hz = (dx * sy + dz * cy) / l;
    }
    if (this.hook > 0.001) { this.hang(this.a, vx, vz, sp, vy); blend(p, this.a, this.hook); }
    if (s.mantle) {
      const c = s.mantle, l = hypot(c.vx, c.vz) || 1, x = c.vx / l, z = c.vz / l;
      this.cx = x * cy - z * sy; this.cz = x * sy + z * cy; this.edge = c.y - (v.y ?? s.y) + soil.sag; if (this.edge < 0.02 && f.kind === 'net') this.edge = 0.95; // online ist die Kante nicht bekannt
    }
    if (this.vault > 0.001) { this.climb(this.a); blend(p, this.a, this.vault); }
    this.plant = mix(1 - this.air, mix(1 - this.tuck, 1, this.slide), this.low) * (1 - this.wall) * (1 - this.surf) * (1 - this.hook) * (1 - this.vault);

    this.solve(p, dt, f, gun, pitch, sp);
    if (dyn?.length) this.dangle(dt, dyn, v.x ?? 0, (v.y ?? 0) - soil.sag, v.z ?? 0, yaw);
  }

  // Ohren, Schals, Schwänze: Pendel in der Welt mit Trägheit, Fahrtwind und Schwerkraft
  dangle(dt, dyn, x, y, z, yaw) {
    const R = this.rig, P = R.P, Q = R.Q, c = cos(yaw), s = sin(yaw), D0 = B.dyn0, S = this.tips ??= new Float64Array(6 * 6).fill(NaN), H = this.hang0 ??= new Float64Array(6 * 6).fill(NaN);
    const n = max(1, Math.ceil(dt / 0.009)), h = dt / n, A = this.base, down = this.soil.ground;
    for (let i = 0; i < dyn.length; i++) {
      const d = dyn[i], b = D0 + i, pb = d.parent, q = pb * 4, o = i * 6;
      let T = rot(Q, q, d.at[0], d.at[1], d.at[2]);
      const ax = P[pb * 3] + T[0], ay = P[pb * 3 + 1] + T[1], az = P[pb * 3 + 2] + T[2];
      T = rot(Q, q, d.dir[0], d.dir[1], d.dir[2]);
      let l = hypot(T[0], T[1], T[2]); const rx = T[0] / l, ry = T[1] / l, rz = T[2] / l;
      const wx = x + c * ax + s * az, wy = y + ay, wz = z - s * ax + c * az, ex = c * rx + s * rz, ez = -s * rx + c * rz; // Welt
      let tx = S[o], ty = S[o + 1], tz = S[o + 2], ux = S[o + 3], uy = S[o + 4], uz = S[o + 5];
      const qx = wx + ex * d.len, qy = wy + ry * d.len, qz = wz + ez * d.len;
      if (!(hypot(tx - qx, ty - qy, tz - qz) < 2.5)) { tx = qx; ty = qy; tz = qz; ux = uy = uz = 0; } // neu oder teleportiert
      const K = d.stiff * 520, C = 2 + d.damp * 34, g = -14 * d.grav;
      // Aufhängung wandert über die Teilschritte mit
      const px = H[o], py = H[o + 1], pz = H[o + 2], far = !(hypot(wx - px, wy - py, wz - pz) < 2);
      for (let k = 1; k <= n; k++) {
        const u = k / n, bx = far ? wx : px + (wx - px) * u, by = far ? wy : py + (wy - py) * u, bz = far ? wz : pz + (wz - pz) * u;
        ux += (K * (bx + ex * d.len - tx) - C * ux) * h; uy += (K * (by + ry * d.len - ty) - C * uy + g) * h; uz += (K * (bz + ez * d.len - tz) - C * uz) * h;
        const ox = tx, oy = ty, oz = tz;
        tx += ux * h; ty += uy * h; tz += uz * h;
        let vx = tx - bx, vy = ty - by, vz = tz - bz; l = hypot(vx, vy, vz) || 1; vx /= l; vy /= l; vz /= l;
        const co = vx * ex + vy * ry + vz * ez, lim = cos(d.max);
        if (co < lim) { // nicht weiter als max zur Seite
          let nx = vx - ex * co, ny = vy - ry * co, nz = vz - ez * co; const m = hypot(nx, ny, nz) || 1, si = sin(d.max);
          vx = ex * lim + nx / m * si; vy = ry * lim + ny / m * si; vz = ez * lim + nz / m * si;
        }
        if (down) { // legt sich auf den Boden, statt hindurchzuhängen
          const r = d.reach ?? d.len, low = (y + A.y + A.wx * (bx + vx * r - x) + A.wz * (bz + vz * r - z) + 0.02 - by) / r;
          if (vy < low && low < 0.7) { const m = sqrt((1 - low * low) / max(1e-6, vx * vx + vz * vz)); vx *= m; vz *= m; vy = low; }
        }
        tx = bx + vx * d.len; ty = by + vy * d.len; tz = bz + vz * d.len;
        if (h > 0) { ux = (tx - ox) / h; uy = (ty - oy) / h; uz = (tz - oz) / h; } // dt = 0 beim Foto vom Blitzer
        const sp = hypot(ux, uy, uz); if (sp > 45) { ux *= 45 / sp; uy *= 45 / sp; uz *= 45 / sp; }
      }
      S[o] = tx; S[o + 1] = ty; S[o + 2] = tz; S[o + 3] = ux; S[o + 4] = uy; S[o + 5] = uz;
      H[o] = wx; H[o + 1] = wy; H[o + 2] = wz;
      // zurück in den Blickraum, kürzeste Drehung von der Ruherichtung zur Pendelrichtung
      const gx = (tx - wx) / d.len, gy = (ty - wy) / d.len, gz = (tz - wz) / d.len, lx = c * gx - s * gz, lz = s * gx + c * gz;
      let w = 1 + rx * lx + ry * gy + rz * lz, X = ry * lz - rz * gy, Y = rz * lx - rx * lz, Z = rx * gy - ry * lx;
      if (w < 1e-4) { w = 0; X = 1; Y = 0; Z = 0; }
      l = hypot(X, Y, Z, w);
      qMul(Q, b * 4, X / l, Y / l, Z / l, w / l, Q[q], Q[q + 1], Q[q + 2], Q[q + 3]);
      R.set(b, ax, ay, az);
    }
  }

  // Lauf: Wo ist ein Fuß in seinem Schritt? Ergebnis in this.st: a = vor/zurück (-1..1), y = Höhe, p = Fußneigung
  stride(ph, duty) {
    const q = this.st ??= { a: 0, y: 0, p: 0 };
    if (ph < duty) {
      const u = ph / duty;
      q.a = 1 - 2 * u; q.y = 0;
      q.p = u < 0.22 ? 0.32 * (1 - u / 0.22) : u > 0.55 ? -0.95 * ((u - 0.55) / 0.45) ** 1.4 : 0;
    } else {
      const u = (ph - duty) / (1 - duty);
      q.a = -cos(PI * (u * 0.82 + 0.18 * u * u)) * (1 + 0.16 * sin(PI * u));
      q.y = sin(PI * u ** 0.72) ** 0.85;
      q.p = u < 0.42 ? mix(-0.95, -0.85, u / 0.42) : mix(-0.85, 0.34, sm(u, 0.42, 0.9));
    }
    return q;
  }

  // Stehen und Laufen
  stand(p, dt, yaw, vx, vz, sp) {
    const m = this.move, run = sm(sp, 3, 9), t = this.t;
    const len = 1.25 + 0.225 * sp, duty = min(mix(0.6, 0.34, run), 0.98 / len);
    this.phase = fr(this.phase + sp / mix(len, 0.62 + 0.09 * sp, this.low * (1 - this.slide)) * dt); // geduckt kurze, schnelle Schritte
    const l = 1 / hypot(sp, 1.6), dx = vx * l, dz = vz * l; // fast stehend macht er kleine Schritte, so kippt beim Richtungswechsel nichts um
    const amp = min(0.5 * len * duty, 0.40) * mix(1, 0.85, this.rear), lift = mix(0.07, mix(0.25, 0.17, this.rear), run);

    /* Im Stand bleiben die Füße stehen, bis der Blick zu weit weg ist, dann ein Schritt */
    if (this.footYaw === null || m > 0.5) this.footYaw = yaw;
    let off = wrap(this.footYaw - yaw);
    if (this.stepT < 1) {
      this.stepT = min(1, this.stepT + dt / 0.2);
      this.footYaw = this.stepFrom + wrap(yaw - this.stepFrom) * sm(this.stepT, 0, 1); off = wrap(this.footYaw - yaw);
    } else if (abs(off) > 0.75 && m < 0.3) { this.stepT = 0; this.stepFrom = this.footYaw; this.stepLeg = off > 0 ? 1 : -1; }
    off = clamp(off, -1.2, 1.2) * (1 - m);

    const breathe = sin(t * 2.1), bob = -cos(TAU * 2 * (this.phase - duty / 2)) * mix(0.012, 0.03, run) * m;
    p[F.hx] = 0; p[F.hy] = HIT.headY + bob - 0.012 * m + breathe * 0.004 * (1 - m); p[F.hz] = -0.02 * m;
    const lean = (0.05 + 0.021 * sp) * m;
    p[F.lean] = 0.05 - dz * min(lean, 0.3); p[F.side] = dx * min(lean, 0.3) * 0.75;
    const s1 = sin(TAU * this.phase), c1 = cos(TAU * this.phase);
    p[F.twist] = c1 * 0.10 * run * m;
    p[F.hipYaw] = this.hipYaw - c1 * 0.20 * run * m + off * 0.65;
    p[F.hipPitch] = -0.10 * run * m; p[F.hipRoll] = s1 * 0.075 * m;
    const hy = this.hipYaw, ch = cos(hy), sh = sin(hy);
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, o = i ? F.rx : F.lx, K = i ? F.rkx : F.lkx;
      const q = this.stride(fr(this.phase + (i ? 0.5 : 0)), duty);
      const wide = mix(0.15, 0.082, run) * sd;
      // Laufen
      const fx = wide * ch + dx * q.a * amp, fz = -wide * sh + dz * q.a * amp + 0.03;
      // Stehen: linker Fuß vorn, Füße leicht nach außen
      const a = off, bx = 0.155 * sd, bz = i ? 0.10 : -0.09, st = this.stepT < 1 && this.stepLeg === sd ? sin(PI * this.stepT) * 0.09 : 0;
      const ix = bx * cos(a) + bz * sin(a), iz = -bx * sin(a) + bz * cos(a);
      const pf = q.p * mix(1, -0.55, this.rear);
      p[o] = mix(ix, fx, m); p[o + 2] = mix(iz, fz, m);
      p[o + 1] = D.ankle + mix(st, q.y * lift + max(0, -pf) * 0.085 * (1 - 0.4 * min(1, q.y * 4)), m);
      p[o + 3] = pf * m; p[o + 4] = mix(a - sd * 0.28, hy * 0.96, m); p[o + 5] = 0;
      const kx = -sin(p[o + 4]) + sd * 0.10, kz = -cos(p[o + 4]);
      p[K] = kx; p[K + 1] = 0.15; p[K + 2] = kz;
    }
    p[F.free] = 0; p[F.fx] = -0.3; p[F.fy] = 1; p[F.fz] = -0.2;
    p[F.gunX] = s1 * 0.012 * m * run; p[F.gunY] = abs(c1) * 0.02 * m * run - 0.01 * m + breathe * 0.003; p[F.gunZ] = 0;
    p[F.gunRoll] = s1 * 0.05 * run * m; p[F.gunPitch] = 0; p[F.sink] = mix(-0.03, -0.018, m);
  }

  // Schräge: Becken und Rumpf gehen mit, damit die Beine reichen und der Po nicht im Boden steckt. Die Füße stellt solve auf den Boden (sole).
  // how: 0 = Stehen und Laufen, 1 = Hocke, 2 = Slide
  slant(p, how, pitch, vx, vz, sp) {
    const { x: kx, z: kz, n: kn } = this.hill, m = this.move, [l, r] = this.soles;
    if (how === 0) p[F.sink] -= mix(clamp(-min(l.y, r.y) - D.ankle * (1 / kn - 1), 0, 0.05), 0.05 * min(1, hypot(kx, kz) / 0.6), m); // damit er den tieferen Fuß aufsetzen kann
    if (kn > 0.9999) return;
    p[F.lean] += 0.37 * clamp(pitch, -0.8, 0.8) * min(1, 3 * hypot(kx, kz)); // Kopf und Rumpf nicken mit dem Blick, das Becken bleibt dabei über den Füßen
    if (how === 0) {
      const v = 1 / hypot(sp, 1.6), dx = vx * v, dz = vz * v, up = (kx * dx + kz * dz) * m; // Steigung in Laufrichtung
      p[F.lean] -= dz * up * 0.2; p[F.side] += dx * up * 0.15; p[F.hipRoll] += 0.4 * atan2(kx, 1);
    } else if (how === 1) {
      const d = atan2(max(0, kz), 1); // Blick bergab: aufrecht hocken, Füße voraus
      p[F.lean] -= 1.5 * d; p[F.hipPitch] += d; p[F.sink] += 0.07 * min(d, 0.5); p[F.lz] -= 0.5 * d; p[F.rz] -= 0.5 * d;
      p[F.hipRoll] += 0.3 * atan2(kx, 1);
      for (const K of [F.lkx, F.rkx]) p[K + 1] += max(0, kx * p[K] + kz * p[K + 2]); // Knie über der Schräge
    } else {
      const c = cos(p[F.hipYaw]), n = sin(p[F.hipYaw]), d = atan2(kx * n + kz * c, 1); // + = Füße bergab
      const u = max(0, -d), k = (Math.acos(clamp((0.6 * cos(d) - 0.248 + 0.25 * min(u, 0.3)) / (0.55 - 0.15 * u), -0.2, 0.95)) - d) / 0.875, q = d > 0 ? -0.3 * d : -0.2 * d;
      p[F.lean] *= k; p[F.side] *= k; p[F.hipPitch] -= d; p[F.hipRoll] += asin((kx * c - kz * n) * kn); p[F.sink] += (0.15 + 0.8 * (2 - this.low - this.slide)) * u;
      for (const [o, K] of [[F.lx, F.lkx], [F.rx, F.rkx]]) { p[o] -= n * q; p[o + 2] -= c * q; p[K] -= kx * p[K + 1]; p[K + 2] -= kz * p[K + 1]; }
    }
  }

  // Sprung: ein Knie hoch, das andere Bein stößt ab, dann strecken sich beide zur Landung
  fly(p, vx, vz, sp, vy) {
    const a = clamp(vy / 8.7, -1, 1), up = max(0, a), dn = max(0, -a), mid = 1 - abs(a), h = sm(sp, 1, 7);
    const dx = sp > 0.01 ? vx / sp * h : 0, dz = (sp > 0.01 ? vz / sp * h : 0) - 0.35 * (1 - h);
    const L = this.front, t = this.t, drop = sm(-vy, 10, 20);
    const push = this.pushT < 0.24 ? sm(this.pushT, 0, 0.05) * min(1, 1.25 - this.pushT / 0.192) : 0, pw = push * hypot(this.pushX, this.pushZ);
    p[F.hx] = 0; p[F.hy] = HIT.headY + 0.02 * up; p[F.hz] = 0;
    const lean = 0.10 + 0.012 * min(sp, 20) - 0.12 * dn;
    p[F.lean] = -dz * lean + 0.04; p[F.side] = dx * lean;
    p[F.twist] = L * 0.08; p[F.hipYaw] = this.hipYaw * 0.8 + L * 0.14 * h; p[F.hipPitch] = -0.12 * mid - 0.05; p[F.hipRoll] = L * 0.07;
    const hy = this.hipYaw * 0.8, ch = cos(hy), sh = sin(hy);
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, o = i ? F.rx : F.lx, K = i ? F.rkx : F.lkx, fr = 0.5 + 0.5 * sd * L; // 1 = vorderes Bein, 0 = hinteres
      const w = sd * (0.10 + 0.03 * mid + 0.05 * drop), pt = mix(-0.95 * up - 1.05 * mid - 0.15 * dn, 0.05 * up - 0.12 * mid + 0.12 * dn, fr);
      let al = mix(-0.26 * up - 0.30 * mid - 0.05 * dn, 0.24 * up + 0.29 * mid + 0.17 * dn, fr), y = mix(0.13 * up + 0.34 * mid + 0.16 * dn, 0.34 * up + 0.36 * mid + 0.13 * dn, fr);
      al += drop * 0.12 * sin(t * 11 + (i ? PI : 0)); y += drop * 0.06 * cos(t * 11 + (i ? PI : 0));
      p[o] = w * ch + dx * al; p[o + 2] = -w * sh + dz * al + 0.02; p[o + 1] = D.ankle + y;
      p[o + 3] = pt; p[o + 4] = hy; p[o + 5] = 0;
      if (pw > 0) { // Walljump: ein Bein stößt sich noch von der Wand ab
        const q = pw * mix(1, 0.35, fr);
        p[o] = mix(p[o], this.pushX * 0.40, q); p[o + 2] = mix(p[o + 2], this.pushZ * 0.40, q); p[o + 1] = mix(p[o + 1], 0.42, q);
        p[o + 5] = mix(0, sign(this.pushX) * 0.9 * abs(this.pushX), q);
      }
      p[K] = -sin(hy) + sd * 0.16; p[K + 1] = 0.3; p[K + 2] = -cos(hy);
    }
    p[F.free] = 0; p[F.fx] = -0.45; p[F.fy] = 1.35; p[F.fz] = -0.1;
    p[F.gunX] = 0; p[F.gunY] = 0.02 * dn - 0.02 * up; p[F.gunZ] = 0; p[F.gunRoll] = 0; p[F.gunPitch] = 0; p[F.sink] = 0;
  }

  // Geduckt: tiefe Hocke, die Knie nach außen
  crouch(p, vx, vz, sp) {
    const m = this.move * (1 - this.air), ph = this.phase, l = 1 / hypot(sp, 0.8), dx = vx * l, dz = vz * l;
    p[F.hx] = 0; p[F.hy] = HIT.headLow + 0.008 * sin(this.t * 2) * (1 - m) + 0.012 * cos(TAU * 2 * ph) * m; p[F.hz] = -0.03;
    p[F.lean] = 0.80; p[F.side] = 0; p[F.twist] = 0; p[F.hipYaw] = this.hipYaw * 0.5; p[F.hipPitch] = -0.45; p[F.hipRoll] = 0.06 * sin(TAU * ph) * m;
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, o = i ? F.rx : F.lx, K = i ? F.rkx : F.lkx, q = this.stride(fr(ph + (i ? 0.5 : 0)), 0.55);
      const a = q.a * 0.21 * m;
      p[o] = sd * mix(0.185, 0.15, m) + dx * a; p[o + 1] = D.ankle + (q.y * 0.07 + max(0, -q.p) * 0.05) * m; p[o + 2] = mix(i ? 0.05 : -0.13, -0.09, m) + dz * a;
      p[o + 3] = q.p * 0.5 * m; p[o + 4] = -sd * mix(0.5, 0.25, m); p[o + 5] = 0;
      p[K] = sd * mix(0.75, 0.5, m); p[K + 1] = 0.35; p[K + 2] = -1;
    }
    p[F.free] = 0; p[F.fx] = -0.3; p[F.fy] = 0.5; p[F.fz] = -0.2; p[F.gunX] = 0; p[F.gunY] = 0.02; p[F.gunZ] = 0; p[F.gunRoll] = 0; p[F.gunPitch] = 0; p[F.sink] = 0.11;
  }

  // In der Luft geduckt: Knie an die Brust
  ball(p, vx, vz, sp, vy) {
    this.crouch(p, vx, vz, 0);
    p[F.lean] = 0.42; p[F.hipPitch] = 0.35; p[F.sink] = 0.09;
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, o = i ? F.rx : F.lx, K = i ? F.rkx : F.lkx;
      p[o] = sd * 0.12; p[o + 1] = 0.12 + (i ? 0.05 : 0); p[o + 2] = i ? -0.13 : -0.24; p[o + 3] = -0.35; p[o + 4] = 0; p[o + 5] = 0;
      p[K] = sd * 0.3; p[K + 1] = 0.8; p[K + 2] = -1;
    }
  }

  // Slide: Füße voran, Rücken tief
  slip(p, vx, vz, sp) {
    const a = this.slipYaw, c = cos(a), n = sin(a), t = this.t, j = sin(t * 47) * 0.004 * min(1, sp / 10);
    // (0,-1) nach a gedreht = dorthin zeigen die Füße
    const dx = -n, dz = -c, rxx = c, rxz = -n;
    p[F.hx] = 0; p[F.hy] = HIT.headLow + j; p[F.hz] = 0.0;
    p[F.lean] = dz * 0.70; p[F.side] = -dx * 0.63; p[F.twist] = a * 0.25; p[F.hipYaw] = a; p[F.hipPitch] = 0.95; p[F.hipRoll] = 0.12;
    const put = (o, along, wide, y, pt, r) => { p[o] = dx * along + rxx * wide; p[o + 2] = dz * along + rxz * wide; p[o + 1] = y + j; p[o + 3] = pt; p[o + 4] = a; p[o + 5] = r; };
    put(F.rx, 0.88, 0.11, 0.115, 0.42, -0.1); put(F.lx, 0.58, -0.15, 0.105, 0.05, 0.12);
    p[F.rkx] = rxx * 0.3; p[F.rky] = 1; p[F.rkz] = rxz * 0.3; p[F.lkx] = -rxx * 0.45 + dx * 0.3; p[F.lky] = 1; p[F.lkz] = -rxz * 0.45 + dz * 0.3;
    p[F.free] = 0; p[F.fx] = -0.42; p[F.fy] = 0.12; p[F.fz] = 0.28;
    p[F.gunX] = 0; p[F.gunY] = 0.05; p[F.gunZ] = -0.05; p[F.gunRoll] = 0.12; p[F.gunPitch] = 0; p[F.sink] = 0.03;
  }

  // Wallrun: Körper lehnt weg von der Wand, die Füße laufen auf ihr
  run(p, vx, vz, sp, dt) {
    const nx = this.nx, nz = this.nz; // von der Wand weg
    let tx = vx - nx * (vx * nx + vz * nz), tz = vz - nz * (vx * nx + vz * nz), l = hypot(tx, tz) || 1; tx /= l; tz /= l;
    // Schaut er beim Wallrun nach hinten, laufen die Beine rückwärts
    const w0 = atan2(tx, -tz), a = this.pivot('wallYaw', -clamp(this.back ? wrap(w0 - PI) : w0, -1.5, 1.5), this.wall < 0.05, dt);
    const left = clamp((nx * cos(a) - nz * sin(a)) * 1.6, -1, 1); // 1 = Wand links vom Becken, -1 = rechts
    const ph = this.phase;
    p[F.hx] = nx * 0.03; p[F.hy] = HIT.headY - 0.02 + 0.02 * cos(TAU * 2 * ph); p[F.hz] = nz * 0.03;
    const tilt = 0.40;
    p[F.lean] = -nz * tilt - tz * 0.16; p[F.side] = nx * tilt + tx * 0.16;
    p[F.twist] = 0; p[F.hipYaw] = a; p[F.hipPitch] = -0.12; p[F.hipRoll] = -left * 0.30;
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, o = i ? F.rx : F.lx, K = i ? F.rkx : F.lkx, q = this.stride(fr(ph + (i ? 0.5 : 0)), 0.36);
      const near = 0.5 - 0.5 * sd * left, off = 0.30 - q.y * 0.15, y = 0.24 + 0.14 * near + 0.05 * q.y;
      p[o] = -nx * off + tx * q.a * 0.36; p[o + 2] = -nz * off + tz * q.a * 0.36; p[o + 1] = y;
      p[o + 3] = q.p * mix(0.8, -0.45, this.rear); p[o + 4] = a; p[o + 5] = -left * mix(0.95, 0.6, q.y);
      p[K] = -sin(a) + nx * 0.35; p[K + 1] = 0.35; p[K + 2] = -cos(a) + nz * 0.35;
    }
    // Wand links vom Blick: linke Hand streift daran entlang
    const reach = sm(-(-nx), 0.35, 0.8);
    p[F.free] = reach * 0.95; p[F.fx] = -nx * 0.37; p[F.fy] = 1.24; p[F.fz] = -nz * 0.37 - 0.26;
    p[F.gunX] = 0; p[F.gunY] = 0; p[F.gunZ] = 0; p[F.gunRoll] = -nx * 0.16; p[F.gunPitch] = 0; p[F.sink] = -0.015;
  }

  // Surfen: seitlich wie auf einem Brett, beide Füße flach auf der Schräge, der linke Arm hält das Gleichgewicht
  ride(p, vx, vz, vy, sp, ads, dt) {
    const { x: nx, y: ny, z: nz, e } = this.sl, L = this.low, nh = hypot(nx, nz) || 1, ox = nx / nh, oz = nz / nh; // o = weg von der Schräge
    const j = sin(this.t * 6.1) * 0.6 + sin(this.t * 9.7 + 1) * 0.4, fast = sm(sp, 8, 24);
    let k = vx * nx + vy * ny + vz * nz, tx = vx - nx * k, ty = vy - ny * k, tz = vz - nz * k, l = hypot(tx, ty, tz); // Fahrt in der Fläche
    if (l < 0.5) { tx = -oz; ty = 0; tz = ox; l = 1; }
    tx /= l; ty /= l; tz /= l;
    // Becken quer zur Fahrt, und zwar so herum, dass es zum Blick passt
    const a = atan2(-tx, -tz), off = (w) => abs(wrap(a + w * 1.15 + 0.4));
    if (this.surf < 0.05 || off(-this.stance) < off(this.stance) - 0.5) this.stance = off(1) < off(-1) ? 1 : -1;
    const h = this.pivot('surfYaw', clamp(wrap(a + this.stance * 1.15), -1.75, 1.25), this.surf < 0.05, dt), ch = cos(h), sh = sin(h);
    const first = clamp((ch * tx - sh * tz) * 1.5, -1, 1); // 1 = rechter Fuß vorn, -1 = linker
    const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx, across = ch * bx - sh * bz; // quer zur Fahrt in der Fläche
    const tilt = mix(0.40, 0.30, L) + j * 0.03, fwd = mix(0.10 + 0.08 * fast, 0.55, L);
    p[F.hx] = ox * 0.03; p[F.hy] = mix(HIT.headY - 0.035 + j * 0.008, HIT.headLow, L); p[F.hz] = oz * 0.03;
    p[F.lean] = -oz * tilt - tz * fwd; p[F.side] = ox * tilt + tx * fwd; p[F.twist] = j * 0.05;
    p[F.hipYaw] = h; p[F.hipPitch] = 0.2 * (ox * sh + oz * ch) - mix(0.12, 0.4, L); p[F.hipRoll] = -0.2 * (ox * ch - oz * sh); p[F.sink] = mix(-0.03, 0.10, L);
    const d = min((mix(0.10, 0.06, L) * ny + e) / nh, 0.55), y = (d * nh - e) / ny; // Sohlen liegen in der Fläche
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, o = i ? F.rx : F.lx, K = i ? F.rkx : F.lkx, w = sd * first, al = w * mix(0.27, 0.24, L), q0 = sd * across * (1 - abs(first)) * 0.14, f = h + wrap(a - h) * mix(-0.05, 0.45, 0.5 + 0.5 * w), c = cos(f), s = sin(f);
      p[o] = -ox * d + tx * al + bx * q0 + nx * D.ankle; p[o + 1] = y + ty * al + by * q0 + ny * D.ankle; p[o + 2] = -oz * d + tz * al + bz * q0 + nz * D.ankle;
      const q = atan2(nx * s + nz * c, ny); p[o + 3] = q < 0 ? q * 0.6 : q; p[o + 4] = f; p[o + 5] = -Math.asin(clamp(nx * c - nz * s, -1, 1));
      p[K] = -sh + tx * w * 0.45 + ox * 0.25; p[K + 1] = 0.35; p[K + 2] = -ch + tz * w * 0.45 + oz * 0.25;
    }
    p[F.free] = sm(this.shotT, 0.35, 0.75) * (1 - ads) * (this.reloadT < this.reloadDur ? 0 : 1 - this.load); // beim Schießen beide Hände an der Waffe
    p[F.fx] = -0.62; p[F.fy] = mix(1.33, 0.66, L) + ox * 0.13 + j * 0.05; p[F.fz] = -0.12 + j * 0.03;
    p[F.gunX] = 0; p[F.gunY] = 0; p[F.gunZ] = 0; p[F.gunRoll] = -ox * 0.14; p[F.gunPitch] = 0;
  }

  // Am Haken: linker Arm zieht, der Körper hängt dahinter
  hang(p, vx, vz, sp, vy) {
    const { hx, hy, hz, t } = this, back = clamp(sp / 16, 0, 1), sw = sin(t * 5.2) * 0.03;
    p[F.hx] = 0; p[F.hy] = HIT.headY; p[F.hz] = 0;
    p[F.lean] = -hz * 0.42 - 0.06; p[F.side] = hx * 0.42; p[F.twist] = 0.34; // linke Schulter zum Seil
    const a = fold(-atan2(hx, -hz), 1.1) * sm(hypot(hx, hz), 0.15, 0.5);
    p[F.hipYaw] = a * 0.7; p[F.hipPitch] = -0.32; p[F.hipRoll] = -0.1;
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, o = i ? F.rx : F.lx, K = i ? F.rkx : F.lkx, fr = 0.5 + 0.5 * sd * this.front, tr = mix(0.34, 0.10, fr) * (0.5 + 0.5 * back) + sw * sd;
      p[o] = sd * 0.10 - hx * tr; p[o + 2] = -hz * tr + 0.04; p[o + 1] = D.ankle + mix(0.14, 0.30, fr) + 0.10 * back * (1 - max(0, hy));
      p[o + 3] = mix(-1.0, -0.4, fr); p[o + 4] = a * 0.7; p[o + 5] = 0;
      p[K] = -sin(a) + sd * 0.12; p[K + 1] = 0.3; p[K + 2] = -cos(a);
    }
    const far = 0.62 - 0.32 * this.near; // vor der Wand bleibt der Arm angewinkelt
    p[F.free] = 1; p[F.fx] = -0.2 + hx * far; p[F.fy] = 1.30 + hy * 0.62; p[F.fz] = -0.06 + hz * far;
    p[F.gunX] = 0.02; p[F.gunY] = -0.03; p[F.gunZ] = 0.02; p[F.gunRoll] = -0.12; p[F.gunPitch] = 0; p[F.sink] = -0.015;
  }

  // Hochziehen: linke Hand auf der Kante, ein Knie kommt mit hoch
  climb(p) {
    const { cx, cz, edge } = this, a = fold(-atan2(cx, -cz), 1.2), L = this.front, y = clamp(edge, 0.25, 1.72);
    p[F.hx] = 0; p[F.hy] = HIT.headY; p[F.hz] = 0;
    p[F.lean] = -cz * 0.34; p[F.side] = cx * 0.34; p[F.twist] = 0.22; p[F.hipYaw] = a * 0.7; p[F.hipPitch] = 0.1; p[F.hipRoll] = L * 0.12; p[F.sink] = 0.05;
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, o = i ? F.rx : F.lx, K = i ? F.rkx : F.lkx, fr = 0.5 + 0.5 * sd * L;
      const al = mix(-0.16, 0.26, fr), w = sd * 0.11;
      p[o] = cx * al + w * cos(a); p[o + 2] = cz * al - w * sin(a); p[o + 1] = mix(D.ankle + 0.10, clamp(edge + 0.08, 0.3, 0.62), fr);
      p[o + 3] = mix(-1.0, 0.1, fr); p[o + 4] = a; p[o + 5] = 0;
      p[K] = -sin(a) + sd * 0.25; p[K + 1] = 0.5; p[K + 2] = -cos(a);
    }
    p[F.free] = 1; p[F.fx] = cx * 0.36 - 0.18 * cos(a); p[F.fy] = y + 0.03; p[F.fz] = cz * 0.36 + 0.18 * sin(a);
    p[F.gunX] = 0.03; p[F.gunY] = 0.02; p[F.gunZ] = 0.05; p[F.gunRoll] = -0.1; p[F.gunPitch] = 0.25;
  }

  /* ------------------------------------------------------------ Aus der Haltung werden Gelenke */
  solve(p, dt, f, gun, pitch, sp) {
    const R = this.rig, P = R.P, Q = R.Q, slot = clamp(f.slot ?? 0, 0, 4); R.turn = 20 * dt;
    const hold = HOLD[slot], ads = f.ads ?? 0, melee = !!gun?.melee, swap = slot !== this.slot && this.slot >= 0, fade = exp(-17 * dt);
    this.slot = slot; this.twist = this.twist === null ? hold.twist : damp(this.twist, hold.twist, 16, dt);
    const sq = this.squash < 0 ? -0.05 * Math.tanh(this.squash / -0.05) : min(this.squash, 0.05); // weich begrenzt: Auch nach einem tiefen Sturz bleibt der Kopf in der Trefferkugel
    const cx = p[F.hx] + this.flX * 0.03, cyy = p[F.hy] + sq, cz = p[F.hz] + this.flZ * 0.03;

    // Kopf schaut mit, bleibt aber mit der Mitte in der Trefferkugel
    const hp = pitch * 0.72 - this.flZ * 0.25, tiltX = clamp(p[F.side] * 0.35, -0.25, 0.25) + this.flX * 0.25;
    const no = this.party * (this.cheer === 3 ? sin(this.t * 2.3) * 0.22 : 0), nod = this.party * (this.cheer === 3 ? -0.10 : this.cheer === 1 ? 0.12 : 0.05 * sin(this.t * 10));
    qEuler(Q, B.head * 4, hp + nod, this.swayX * -0.15 + no, -tiltX - (melee ? 0 : ads * 0.16));
    let T = rot(Q, B.head * 4, 0, 1, 0);
    let ux = T[0] * 0.6, uy = T[1] * 0.6 + 0.4, uz = T[2] * 0.6, l = hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
    const nx = cx - ux * D.head, ny = cyy - uy * D.head, nz = cz - uz * D.head; // Hals
    T = rot(Q, B.head * 4, 0, D.head, 0);
    R.set(B.head, cx - T[0], cyy - T[1], cz - T[2]);

    // Rumpf hängt unter dem Hals
    const lean = p[F.lean] - pitch * 0.19 + this.leanZ * -1 + this.flZ * -0.5, side = p[F.side] + this.leanX + this.flX * 0.5;
    ux = sin(clamp(side, -1.2, 1.2)); uz = -sin(clamp(lean, -1.3, 1.3)); uy = sqrt(max(0.05, 1 - ux * ux - uz * uz));
    l = hypot(ux, uy, uz); ux /= l; uy /= l; uz /= l;
    const len = D.neck - D.waist - max(p[F.sink], -0.03) + abs(pitch) * 0.025, wx = nx - ux * len, wy = ny - uy * len, wz = nz - uz * len;
    let bash = null;
    if (melee && this.swingT < 0.42) {
      const u = this.swingT / 0.42; bash = this.bash ??= { wind: 0, hit: 0, w: 1 };
      bash.wind = sm(u, 0, 0.14) * (1 - sm(u, 0.15, 0.31)); bash.hit = sm(u, 0.15, 0.31) * (1 - sm(u, 0.55, 1)); // Treffer nach 0,09 s wie in weapons/timing.js
      if (this.swingT <= dt) { const r = this.sweep(f, -1, ny - 0.3), l = this.sweep(f, 1, ny - 0.3); if (r !== l) this.swingSide = r > l ? 1 : -1; } // lieber zur freien Seite
      bash.w = this.swingSide;
    }
    const tw = (bash ? bash.w * (bash.hit * 0.75 - bash.wind * 0.6) * (1 - 0.8 * this.near) : 0) + this.twist * (1 - 0.35 * p[F.free]) * (1 - this.party) * (1 - 0.7 * this.near) + p[F.twist] + this.swayX * -0.3 - this.kick * 0.5;
    basisUp(Q, B.chest * 4, ux, uy, uz, sin(tw), cos(tw));
    R.set(B.chest, wx, wy, wz);
    R.copy(B.back, B.chest);

    // Becken: halb Rumpf, halb aufrecht
    const hy = p[F.hipYaw], pl = D.waist - D.pelvis + max(0, -0.03 - p[F.sink]); // weiter streckt er sich an der Taille, sonst löst sich der Kopf vom Hals
    qEuler(Q, B.hips * 4, p[F.hipPitch], hy, p[F.hipRoll]);
    T = rot(Q, B.hips * 4, 0, 1, 0);
    let vx = T[0] * 0.62 + ux * 0.38, vy = T[1] * 0.62 + uy * 0.38, vz = T[2] * 0.62 + uz * 0.38; l = hypot(vx, vy, vz); vx /= l; vy /= l; vz /= l;
    basisUp(Q, B.hips * 4, vx, vy, vz, sin(hy), cos(hy));
    const px = wx - vx * pl, py = wy - vy * pl, pz = wz - vz * pl;
    R.set(B.hips, px, py, pz);

    // Beine. Im Stand wandern die Füße mit dem Becken mit, wenn sich der Oberkörper neigt
    const stay = (1 - this.move) * (1 - this.air) * (1 - this.low) * (1 - this.wall) * (1 - this.hook) * 0.45, { x: kx, z: kz, n: kn } = this.hill, on = this.plant;
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, o = i ? F.rx : F.lx, K = i ? F.rkx : F.lkx, b = i ? B.thighR : B.thighL;
      T = rot(Q, B.hips * 4, sd * D.hipX, D.hipY - D.pelvis, 0);
      const ax = px + T[0], ay = py + T[1], az = pz + T[2];
      let tx = p[o] + px * stay, tz = p[o + 2] + pz * stay, ty = max(p[o + 1] - max(0, sq) * 0.3, 0.09 - this.surf * 0.4);
      // Schräge: Der Fuß steht auf dem Boden, so weit vom anderen weg wie sonst, und liegt flach auf
      const q = (kx * tx + kz * tz) * kn * kn / (1 + kn) * on; tx -= kx * q; tz -= kz * q;
      const S = this.sole(i, f, tx, tz, p[o + 4], on, dt), { x: X, z: Z } = S, n = 1 / hypot(X, 1, Z), sy = sin(p[o + 4]), cy = cos(p[o + 4]);
      ty += (S.y + ty * (1 / n - 1)) * on;
      // Knie zu eng: Der Fuß weicht nach außen aus und geht so in einem Bogen an der Hüfte vorbei
      const ex = tx - ax, ey = ty - ay, ez = tz - az, ch = cos(hy), sh = sin(hy), al = -ex * sh - ez * ch, need = KNEE * KNEE - ey * ey - al * al;
      const w = damp(this.dodge[i], need > 0 ? max(0, sqrt(need) - (ex * ch - ez * sh) * sd) * sd : 0, 60, dt);
      this.dodge[i] = w; tx += ch * w; tz -= sh * w; ty += (X * ch - Z * sh) * w * on;
      R.set(b, ax, ay, az); R.set(b + 2, tx, ty, tz);
      R.limb(b, D.thigh, D.shin, p[K], p[K + 1], p[K + 2], -1, 0.17);
      qEuler(Q, (b + 2) * 4, p[o + 3] - atan2(X * sy + Z * cy, 1) * on, p[o + 4], p[o + 5] + asin((X * cy - Z * sy) * n) * on);
    }

    /* Waffe und Arme */
    const sx = wx + ux * 0.34, syy = wy + uy * 0.34, sz = wz + uz * 0.34; // zwischen den Schultern
    const rl = this.reloadT < this.reloadDur ? this.reloadT / this.reloadDur : 1, rw = rl < 1 ? sm(rl, 0, 0.14) * (1 - sm(rl, 0.82, 1)) : 0;
    const swp = this.switchT < 0.3 ? sin(PI * clamp(this.switchT / 0.3, 0, 1) ** 0.6) : 0;
    const busy = melee ? 0 : 1, tip = melee ? atan2(gun.muzzle[1], -gun.muzzle[2]) : 0; // tip: so schräg liegt die Zange im Griff
    let gp = pitch + this.rise * 0.9 - swp * 0.9 + rw * 0.32 * busy + p[F.gunPitch] - this.swayY * 0.35;
    let gy = -this.swayX * 0.55, gr = p[F.gunRoll] + rw * 0.55 * busy;
    let ox = mix(hold.x, hold.ads[0], ads) + p[F.gunX], oy = mix(hold.y, hold.ads[1], ads) + p[F.gunY] - swp * 0.16 - rw * 0.03, oz = mix(hold.z, hold.ads[2], ads) + p[F.gunZ] + this.kick * 0.9;
    if (melee) {
      gp += 0.85 - tip; gr -= 0.15; // Zange zeigt schräg nach oben
      if (bash) { // über die Schulter ausholen, durchziehen, zurück. Jeder zweite Schlag kommt als Rückhand
        const { wind, hit, w } = bash;
        gp += wind * 0.95 - hit * 1.25; gy += w * (hit * 0.95 - wind * 0.55); gr += w * (hit * 0.7 - wind * 0.35);
        ox += w > 0 ? wind * 0.06 - hit * 0.36 : hit * 0.10 - wind * 0.34;
        oy += wind * (w > 0 ? 0.36 : 0.24) + hit * 0.02; oz += wind * 0.10 - hit * 0.17;
      }
    }
    const load = this.load * busy, rack = this.rack * busy, push = load * (1 - this.belt);
    if (load > 0 || rack > 0) { // Kutter: Mündung hoch, Ladeschacht zur linken Hand. Jede Patrone stupst die Waffe an, beim Durchladen ruckt sie zurück
      gp += load * 0.32 + push * 0.08 + rack * 0.18; gr -= load * 0.45;
      ox += (0.065 - hold.x) * load; oy += (-0.09 - hold.y) * load + push * 0.02; oz += (-0.22 - hold.z) * load + rack * 0.05;
    }
    qEuler(Q, B.weapon * 4, gp, gy, gr);
    // Halteposition dreht sich mit dem Blick, aber nicht ganz so stark, damit der Arm natürlich bleibt und die Hand beim Blick nach unten nicht im Bauch landet
    const qp = pitch * (pitch < 0 ? 0.65 : 0.92), c = cos(qp), s = sin(qp);
    let gx = sx + ox, gyy = syy + oy * c - oz * s, gz = sz + oy * s + oz * c;
    const mz = gun?.muzzle ?? ZERO, u = hold.up;
    if (swap) { this.need = null; this.side = NaN; }
    this.room(dt, f, gx, gyy, bash ? pitch - 0.4 : gp + tip, u[3], hypot(mz[1], mz[2]) - min(gz, hold.z) + (bash ? 0.2 : 0), melee, bash); // beim Schlag zählt, wie weit die Zange gleich nach vorn kommt
    const near = this.near;
    if (near > 0) { // Wand davor: Waffe hoch und vor die Brust. Rückstoß, Wechsel und Schlag bleiben klein sichtbar
      const w = (u[5] + (bash ? bash.hit * 0.4 : 0)) * near * near / 2, up = u[3] - tip + (bash ? bash.wind * 0.3 - bash.hit * 0.5 : this.rise * 0.3);
      qEuler(TMP, 0, mix(gp, up, near), gy * (1 - near), mix(gr, u[4], near));
      qMul(Q, B.weapon * 4, 0, 0, sin(w), cos(w), TMP[0], TMP[1], TMP[2], TMP[3]);
      gx = mix(gx, sx + u[0], near); gyy = mix(gyy, syy + u[1] - this.kick * 0.5 - swp * 0.12 + (bash ? (bash.wind + bash.hit) * 0.07 : 0), near); gz = mix(gz, u[2] - (bash ? bash.hit * 0.05 : 0), near);
    }
    const joy = this.party > 0.002 ? this.cheers(this.party, sx, syy, sz, tip) : null; // Siegerehrung
    if (joy) { gx = mix(gx, joy.x, this.party); gyy = mix(gyy, joy.y, this.party); gz = mix(gz, joy.z, this.party); }
    const gl = gun?.gripLeft, gr1 = gun?.gripRight ?? ZERO, G = this.grip;
    G[0] = gx; G[1] = gyy; G[2] = gz;
    const roll = melee ? 0 : (1 - near) * (1 - this.party), rollL = gl ? roll * (1 - clamp(p[F.free], 0, 1)) : 0; // so weit sind die Schultern vorn
    if (roll > 0) {
      T = rot(Q, B.weapon * 4, gr1[0], gr1[1] - 0.005, gr1[2] + D.hand); const x = gx + T[0] - wx, y = gyy + T[1] - wy, z = gz + T[2] - wz, low = max(0, 0.22 - x * ux - y * uy - z * uz); // weiter unten steht das Becken vor
      T = rot(Q, B.chest * 4, 0, 0, -1); const d = max(0, BELLY + low * 0.45 - x * T[0] - y * T[1] - z * T[2]) * roll; G[0] += T[0] * d; G[1] += T[1] * d; G[2] += T[2] * d;
    }
    const glz = gl ? gl[2] + hold.left * rollL : 0;
    if (gl && !melee) this.tug(-1, rollL, gl[0] - 0.019, gl[1] - 0.031, glz + 0.047, (1 - clamp(p[F.free], 0, 1)) * (1 - rw) * (1 - this.party), 0.13);
    this.tug(1, roll, gr1[0], gr1[1] - 0.005, gr1[2] + D.hand, joy?.r ? 1 - this.party : 1, 1);
    glide(G, this.gunWas, this.gunOff, swap, fade);
    gx = G[0]; gyy = G[1]; gz = G[2];
    R.set(B.weapon, gx, gyy, gz);

    // rechter Arm zum Griff
    T = this.shoulder(1, roll);
    let ax = wx + T[0], ay = wy + T[1], az = wz + T[2];
    T = rot(Q, B.weapon * 4, gr1[0], gr1[1] - 0.005, gr1[2] + D.hand);
    let tx = gx + T[0], ty = gyy + T[1], tz = gz + T[2];
    let d = rot(Q, B.weapon * 4, -0.08, 0.02, -1), dx = d[0], dy = d[1], dz = d[2];
    d = rot(Q, B.weapon * 4, 0, 1, 0);
    let bx = d[0], by = d[1], bz = d[2];
    T = rot(Q, B.chest * 4, mix(0.62, 0.45, roll), mix(-0.75, -0.65, roll), mix(0.42, -0.55, roll)); // mit der Waffe vor dem Bauch zeigt er nach vorn außen
    let ex = T[0], ey = T[1], ez = T[2]; // dorthin zeigt der Ellbogen
    if (joy?.r) { // rechte Hand hat die Waffe weggesteckt
      const h = joy.r, w = this.party;
      tx = mix(tx, h[0], w); ty = mix(ty, h[1], w); tz = mix(tz, h[2], w); dx = mix(dx, h[3], w); dy = mix(dy, h[4], w); dz = mix(dz, h[5], w);
      bx = mix(bx, h[6], w); by = mix(by, h[7], w); bz = mix(bz, h[8], w);
    }
    if (joy) { const e = joy.er, w = this.party; ex = mix(ex, e[0], w); ey = mix(ey, e[1], w); ez = mix(ez, e[2], w); }
    R.set(B.armR, ax, ay, az); R.set(B.handR, tx, ty, tz);
    R.limb(B.armR, D.arm, D.fore, ex, ey, ez, 1);
    l = hypot(dx, dy, dz) || 1;
    qLimb(Q, B.handR * 4, dx / l, dy / l, dz / l, bx, by, bz);

    // linker Arm: Vordergriff, Magazin, Seil, Wand oder frei
    T = this.shoulder(-1, rollL);
    ax = wx + T[0]; ay = wy + T[1]; az = wz + T[2];
    let hxv, hyv, hzv;
    if (gl && !melee) {
      T = rot(Q, B.weapon * 4, gl[0], gl[1] - 0.012, glz); tx = gx + T[0]; ty = gyy + T[1]; tz = gz + T[2];
      d = rot(Q, B.weapon * 4, 0.35, 0.35, -0.85); dx = d[0]; dy = d[1]; dz = d[2];
      d = rot(Q, B.weapon * 4, -0.6, 0.6, 0.2); hxv = d[0]; hyv = d[1]; hzv = d[2];
      if (rw > 0) { // Nachladen: Hand zum Gürtel, dann zum Magazin
        const belt = sm(rl, 0.12, 0.34) * (1 - sm(rl, 0.42, 0.6)), mag = sm(rl, 0.04, 0.12) * (1 - sm(rl, 0.8, 0.95));
        T = rot(Q, B.weapon * 4, -0.01, -0.13, -0.09);
        tx = mix(tx, gx + T[0], mag); ty = mix(ty, gyy + T[1], mag); tz = mix(tz, gz + T[2], mag);
        T = rot(Q, B.hips * 4, -0.25, 0.06, -0.10);
        tx = mix(tx, px + T[0], belt); ty = mix(ty, py + T[1], belt); tz = mix(tz, pz + T[2], belt);
      }
      if (load > 0 || rack > 0) { // Kutter: Patrone vom Gürtel in den Schacht, beim Durchladen mit dem Vorderschaft zurück
        T = rot(Q, B.weapon * 4, 0, 0, rack * 0.1); tx += T[0]; ty += T[1]; tz += T[2];
        T = rot(Q, B.weapon * 4, -0.01, -0.045, -0.115); const X = gx + T[0], Y = gyy + T[1], Z = gz + T[2]; // Schacht
        T = rot(Q, B.chest * 4, -0.29, -0.03, -0.09); const x = wx + T[0] - X, y = wy + T[1] - Y, z = wz + T[2] - Z, k = this.belt * min(1, 0.42 / hypot(x, y, z)); // von dort zum Gürtel, höchstens 42 cm, sonst wird die Hand zu schnell
        tx = mix(tx, X + x * k, load); ty = mix(ty, Y + y * k, load); tz = mix(tz, Z + z * k, load);
      }
      tx -= dx * D.hand; ty -= dy * D.hand; tz -= dz * D.hand;
    } else { // freier Arm schwingt mit, an einer Wand bleibt er am Körper
      const w = sin(TAU * this.phase) * this.move * (1 - this.air), au = this.air;
      T = rot(Q, B.chest * 4, -0.10 - 0.22 * au, -0.34 + 0.24 * au - abs(w) * 0.05, -0.16 - w * 0.22 - 0.05 * au);
      const side = this.beside(f, ax + T[0], ay + T[1], az + T[2]);
      if (Number.isNaN(this.side)) this.side = side; else this.ease01('side', side, side > this.side ? 50 : 16, dt);
      const k = max(near, this.side);
      T = rot(Q, B.chest * 4, mix(-0.10 - 0.22 * au, 0.04, this.side), -0.34 + 0.24 * au - abs(w) * 0.05, mix(-0.16 - w * 0.22 - 0.05 * au, -0.04, k));
      tx = ax + T[0]; ty = ay + T[1]; tz = az + T[2]; dx = T[0] * 0.4; dy = -0.4; dz = -1 + 0.8 * k; hxv = 0; hyv = 1; hzv = 0;
    }
    const free = clamp(p[F.free], 0, 1);
    if (free > 0) {
      tx = mix(tx, p[F.fx], free); ty = mix(ty, p[F.fy], free); tz = mix(tz, p[F.fz], free);
      const qx = p[F.fx] - ax, qy = p[F.fy] - ay, qz = p[F.fz] - az; l = hypot(qx, qy, qz) || 1;
      dx = mix(dx, qx / l, free); dy = mix(dy, qy / l, free); dz = mix(dz, qz / l, free);
    }
    T = rot(Q, B.chest * 4, -0.62, -0.85, 0.05);
    ex = T[0]; ey = T[1]; ez = T[2];
    if (joy) {
      const h = joy.l, e = joy.el, w = this.party;
      tx = mix(tx, h[0], w); ty = mix(ty, h[1], w); tz = mix(tz, h[2], w); dx = mix(dx, h[3], w); dy = mix(dy, h[4], w); dz = mix(dz, h[5], w);
      hxv = mix(hxv, h[6], w); hyv = mix(hyv, h[7], w); hzv = mix(hzv, h[8], w);
      ex = mix(ex, e[0], w); ey = mix(ey, e[1], w); ez = mix(ez, e[2], w);
    }
    const H = this.hand ??= [0, 0, 0]; H[0] = tx; H[1] = ty; H[2] = tz;
    glide(H, this.handWas, this.handOff, swap, fade); tx = H[0]; ty = H[1]; tz = H[2];
    R.set(B.armL, ax, ay, az); R.set(B.handL, tx, ty, tz);
    R.limb(B.armL, D.arm, D.fore, ex, ey, ez, 1);
    l = hypot(dx, dy, dz) || 1;
    qLimb(Q, B.handL * 4, dx / l, dy / l, dz / l, hxv, hyv, hzv);
    R.copy(B.hat, B.head);

    // Mündung und linke Hand für Effekte und Seil
    T = rot(Q, B.weapon * 4, mz[0], mz[1], mz[2]);
    this.muzzle[0] = gx + T[0]; this.muzzle[1] = gyy + T[1]; this.muzzle[2] = gz + T[2];
    T = rot(Q, B.handL * 4, 0, -0.07, 0);
    const e = B.handL * 3; this.leftHand[0] = P[e] + T[0]; this.leftHand[1] = P[e + 1] + T[1]; this.leftHand[2] = P[e + 2] + T[2];
  }

  // Boden unter einer Sohle: y = Höhe am Knöchel, x, z = Steigung. Zehen und Ferse liegen beide auf, auch wenn der Knick einer Rampe dazwischen liegt.
  // w = Drehung des Fußes, on = so weit steht er. In der Luft bleiben die letzten Werte
  sole(i, f, x, z, w, on, dt) {
    const S = this.soles[i], { toe: T, heel: H, off } = S;
    if (!f.s.ground || on < 0.01) { S.key = 0; return S; }
    const dx = -sin(w), dz = -cos(w), v = f.view ?? f.s, key = 1 + this.probe(v, f.yaw, x + dx * TOE, z + dz * TOE, T) + 2 * this.probe(v, f.yaw, x - dx * HEEL, z - dz * HEEL, H) + 4 * this.base.ok;
    // Längs zählt die Höhe an beiden Enden, quer das Mittel der beiden Flächen. Über einer Kuppe liegt er mit der Mitte auf
    const g = (T.y - H.y) / (TOE + HEEL), t = T.x * dx + T.z * dz, h = H.x * dx + H.z * dz, m = g - (t + h) / 2;
    const y = max(H.y + g * HEEL, min(T.y - t * TOE, H.y + h * HEEL)), X = (T.x + H.x) / 2 + dx * m, Z = (T.z + H.z) / 2 + dz * m;
    // An Kanten springt der Boden: Dann bleibt der Fuß erst, wo er war, und der Abstand klingt ab
    if (key !== S.key) { off.y = (S.y - y) * on; off.x = (S.x - X) * on; off.z = (S.z - Z) * on; S.key = key; } else { const q = exp(-22 * dt); off.y *= q; off.x *= q; off.z *= q; }
    S.y = y + off.y; S.x = X + off.x; S.z = Z + off.z;
    return S;
  }

  // Höhe und Steigung des Bodens an einem Punkt neben der Mitte. Gehört er nicht zum Boden unter ihr (Kante, Stufe), läuft der einfach weiter, dann ist das Ergebnis 0
  probe(v, yaw, x, z, to) {
    const A = this.base; to.y = A.y + A.x * x + A.z * z; to.x = A.x; to.z = A.z;
    if (!this.world?.ray) return 1;
    const c = cos(yaw), s = sin(yaw), r = 0.1 + 1.05 * hypot(x, z), H = this.world.ray(v.x + c * x + s * z, v.y - this.soil.sag + r, v.z - s * x + c * z, 0, -1, 0, 2 * r), y = r - H.t, d = y - to.y;
    if (abs(d) < 0.005) return 1;
    if (!(H.ny >= M.walk)) return 0;
    const gx = -H.nx / H.ny, gz = -H.nz / H.ny, X = gx * c - gz * s, Z = gx * s + gz * c;
    const e = y - X * x - Z * z - A.y; if (e * d > 0 && abs(e) > 0.03) return 0; // beide Flächen müssen sich zwischen der Mitte und hier schneiden
    to.y = y; to.x = X; to.z = Z;
    return 1;
  }

  // Platz vor der Waffe? near = so weit ist sie hoch (0 bis 1), hard = so weit muss sie sofort hoch. Zwei kurze Strahlen auf Griffhöhe: einer entlang der Waffe,
  // der zweite dorthin, wo die Mündung nach 0,1 s Lauf und Drehung wäre. Bei der Zange zur Seite, auf die sie durchzieht, oder zum Ellbogen
  room(dt, f, x, y, now, top, far, melee, bash) {
    const v = f.view ?? f.s; let need = this.hard = 0;
    if (this.open(f)) {
      const q = ((v.vx ?? 0) * cos(f.yaw) - (v.vz ?? 0) * sin(f.yaw)) * 0.12, turn = f.yaw + this.swayX * 1.6; x = clamp(x, -0.3, 0.3); far += 0.06;
      need = this.ahead(v, x, y, f.yaw, 0, now, top, far);
      if (melee) this.hard = max(this.hard, bash ? this.sweep(f, bash.w, y, turn) : now > 1.3 ? this.beside(f, 0.42, y, -0.3) : 0);
      else if (abs(q) > 0.1 || abs(this.swayX) > 0.03) need = max(need, this.ahead(v, x, y, turn, q, now, top, far));
      need = max(need, this.hard);
    }
    if (this.need === null) { this.need = need; this.near = max(this.near, need); } // neue Figur oder neue Waffe
    // Vor der Wand schnell hoch, bei einer erst vorausgesagten sanft. Herunter erst, wenn 0,2 s Platz ist: An einer Türkante flattert so nichts
    if (need >= this.need) { this.need = need; this.free = 0; } else this.need = (this.free += dt) > 0.2 ? need : min(this.need, max(need, this.near));
    this.ease01('near', this.need, this.hard > this.near ? 60 : this.need > this.near ? 14 : 16, dt);
    if (this.need === 0 && this.near < 0.001) this.near = this.nearV = 0;
  }
  open(f) { return this.world?.ray && f.ghost === undefined && !f.cheer; }

  // Steht zwischen Körper und diesem Punkt eine Wand? 0 = frei, 1 = der Punkt läge an ihr oder dahinter
  beside(f, x, y, z, yaw = f.yaw) {
    if (!this.open(f)) return 0;
    const v = f.view ?? f.s, c = cos(yaw), s = sin(yaw), l = hypot(x, z) || 1, dx = (c * x + s * z) / l, dz = (c * z - s * x) / l;
    const far = l + 0.2 + max(0, (v.vx ?? 0) * dx + (v.vz ?? 0) * dz) * 0.1;
    return clamp((far - this.world.ray(v.x, v.y - this.soil.sag + y, v.z, dx, 0, dz, far).t) / 0.15, 0, 1);
  }
  sweep(f, w, y, yaw) { return w > 0 ? this.beside(f, -0.52, y, -0.5, yaw) : this.beside(f, 0.66, y, -0.6, yaw); } // so weit zieht die Zange durch, w > 0 nach links

  // Ein Strahl: Wie weit müsste die Waffe in 0,1 s hoch, wenn er dann in Richtung yaw schaut? q = Weg nach rechts bis dahin
  ahead(v, x, y, yaw, q, now, top, far) {
    const c = cos(yaw), s = sin(yaw), vx = (v.vx ?? 0) * 0.1, vy = (v.vy ?? 0) * 0.1, vz = (v.vz ?? 0) * 0.1, m = far + max(0, -vx * s - vz * c), l = hypot(q, m), dx = (q * c - m * s) / l, dz = (-q * s - m * c) / l;
    const { t, nx, ny, nz } = this.world.ray(v.x + c * x, v.y - this.soil.sag + y + vy * 0.5, v.z - s * x, dx, 0, dz, l);
    if (t > l) return 0;
    const a = max(0.1, s * nx + c * nz), b = max(0, ny), d = -t * (dx * nx + dz * nz) - vy * 0.5 * ny; // Neigung der Fläche und Abstand zu ihr
    const go = min(max(0, -vx * nx - vy * ny - vz * nz), max(0, d - x * (c * nx - s * nz) - M.r * (abs(nx) + abs(nz)))); // weiter als bis an die Wand kommt er nicht
    this.hard = max(this.hard, lift(d - max(0, go - 0.3), far, a, b, now, top)); // je schneller er kommt, desto früher ist der Kontakt sicher
    return lift(d - go, far, a, b, now, top);
  }

  // Schultergelenk vom Ursprung der Brust aus, roll = so weit ist es nach vorn gerollt
  shoulder(side, roll) { return rot(this.rig.Q, B.chest * 4, side * (D.shoulderX - ROLL[0] * roll), D.shoulderY - D.waist, -ROLL[1] * roll); }

  // Die Arme sind kurz: Käme eine Hand nicht bis zum Griff, rückt die Waffe näher an diese Schulter (höchstens cap Meter)
  tug(side, roll, lx, ly, lz, w, cap) {
    const { P, Q } = this.rig, G = this.grip, c = B.chest * 3;
    let T = this.shoulder(side, roll);
    const ax = P[c] + T[0], ay = P[c + 1] + T[1], az = P[c + 2] + T[2];
    T = rot(Q, B.weapon * 4, lx, ly, lz);
    const x = G[0] + T[0] - ax, y = G[1] + T[1] - ay, z = G[2] + T[2] - az, l = hypot(x, y, z), m = min(l - REACH, cap) * w;
    if (m > 0) { G[0] -= x / l * m; G[1] -= y / l * m; G[2] -= z / l * m; }
  }

  // Siegerehrung. Platz 1 reißt Waffe und Faust hoch, Platz 2 klatscht, Platz 3 verschränkt die Arme.
  // Dreht die Waffe schon passend und gibt Ziele für die Hände zurück: [Ort, Richtung der Faust, Handrücken], er/el = Ellbogen
  cheers(w, sx, sy, sz, tip) {
    const Q = this.rig.Q, q = B.weapon * 4, t = this.t, J = this.joy ??= { x: 0, y: 0, z: 0, r: null, l: null, er: null, el: null };
    if (this.cheer === 1) {
      const a = sin(t * 11), b = sin(t * 11 + 2.2), up = this.air * 0.05;
      qEuler(TMP, 0, 1.32 - tip + a * 0.10, 0.12, -0.42 + b * 0.05); // Lauf nach oben, leicht nach außen
      qSlerp(Q, q, Q[q], Q[q + 1], Q[q + 2], Q[q + 3], TMP[0], TMP[1], TMP[2], TMP[3], w);
      J.x = sx + 0.40; J.y = sy + 0.40 + a * 0.05 + up; J.z = sz - 0.13;
      J.r = null; J.er = [0.9, -0.1, 0.35];
      J.l = [sx - 0.44, sy + 0.36 + b * 0.06 + up, sz - 0.10, -0.25, 1, -0.1, 0, 0, 1]; J.el = [-0.9, -0.1, 0.35];
      return J;
    }
    // Waffe quer auf den Rücken
    const c = B.chest * 4, bx = -0.62, by = 0.78, l = hypot(bx, by); // Richtung des Laufs in Koordinaten der Brust
    const ct = cos(tip), st = sin(tip);
    let T = rot(Q, c, -bx / l * ct, -by / l * ct, st); const zx = T[0], zy = T[1], zz = T[2];
    T = rot(Q, c, bx / l * st, by / l * st, ct); const yx = T[0], yy = T[1], yz = T[2];
    qBasis(TMP, 0, yy * zz - yz * zy, yz * zx - yx * zz, yx * zy - yy * zx, yx, yy, yz, zx, zy, zz);
    qSlerp(Q, q, Q[q], Q[q + 1], Q[q + 2], Q[q + 3], TMP[0], TMP[1], TMP[2], TMP[3], w);
    T = rot(Q, c, 0.07, -0.16, 0.205); J.x = sx + T[0]; J.y = sy + T[1]; J.z = sz + T[2];
    if (this.cheer === 2) {
      const k = t * 1.9, on = sm(sin(k), -0.75, -0.45), o = 0.045 + 0.10 * abs(sin(t * 10)) * on + 0.02 * (1 - on), y = sy - 0.06 + 0.03 * sin(k);
      J.r = [sx + o, y - 0.05, sz - 0.33, -0.25, 0.75, -0.6, 1, 0.2, 0.2]; J.l = [sx - o, y - 0.05, sz - 0.33, 0.25, 0.75, -0.6, -1, 0.2, 0.2];
      J.er = [0.9, -0.6, 0.2]; J.el = [-0.9, -0.6, 0.2];
    } else {
      const y = sy - 0.135 + 0.006 * sin(t * 2.1);
      J.r = [sx - 0.10, y + 0.03, sz - 0.235, -1, 0.3, 0.15, 0, 0.2, -1]; J.l = [sx + 0.10, y - 0.015, sz - 0.29, 1, 0.35, 0.15, 0, 0.2, -1];
      J.er = [0.8, -0.8, -0.25]; J.el = [-0.8, -0.8, -0.25];
    }
    return J;
  }
}

lag('mx', 'my', 'mz', 'air', 'wall', 'hook', 'tuck', 'vault', 'surf', 'gradX', 'gradZ', 'front', 'rear', 'hipYaw', 'slipYaw', 'wallYaw', 'surfYaw', 'leanX', 'leanZ', 'squash', 'kick', 'rise', 'flX', 'flZ', 'near', 'side', 'load', 'belt', 'rack');

const ZERO = [0, 0, 0];
const TMP = new Float64Array(8);

// Drehung mit Hochachse u, Rückseite möglichst nach (bx, 0, bz)
function basisUp(Q, q, ux, uy, uz, bx, bz) {
  const k = bx * ux + bz * uz;
  let zx = bx - ux * k, zy = -uy * k, zz = bz - uz * k; const l = hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
  qBasis(Q, q, uy * zz - uz * zy, uz * zx - ux * zz, ux * zy - uy * zx, ux, uy, uz, zx, zy, zz);
}
