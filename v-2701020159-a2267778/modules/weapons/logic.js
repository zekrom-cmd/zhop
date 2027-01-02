// Waffenlogik ohne DOM und ohne three. Läuft pro Kämpfer im festen Tick, für dich, für Bots und auf einem Server gleich.
// Kein Zustand auf Modulebene: alles steht in f.w oder kommt über ctx.
// Alles, was andere wissen müssen, geht als reines JSON über emit() raus: shot, hit, push, boom, reload, switch, dry, swing, inspect.
import { M, push, speedOf } from '../../js/move.js';
import { headOf, hitFighter } from '../../js/hit.js';
import { TIMING, LOOK } from './timing.js';

const RAD = Math.PI / 180;

// Schaden gilt pro Kugel. near/far: bis near voller Schaden, ab far nur noch der Anteil low.
export const WEAPONS = [
  {
    slot: 0, id: 'ar', name: 'Niethammer', kind: 'Sturmgewehr', text: 'Dauerfeuer für jede Lage. Kurze Stöße treffen am besten.',
    auto: true, rate: 0.091, mag: 32, reload: 1.55, draw: 0.3,
    dmg: 21, head: 1.65, rays: 1, near: 30, far: 80, low: 0.55, range: 300, grow: 0.05,
    spread: 0.55 * RAD, spreadAds: 0.06 * RAD, bloom: 0.16 * RAD, bloomMax: 1.5 * RAD, bloomCool: 7 * RAD,
    kick: 0.5 * RAD, side: 0.24 * RAD, hold: 1.6, back: 9, adsKick: 0.72,
    adsTime: 0.15, zoom: 0.72, speed: 1, adsSpeed: 0.85, knock: 0.35, self: 0, best: [6, 45],
  },
  {
    slot: 1, id: 'shotgun', name: 'Kutter', kind: 'Schrotflinte', text: 'Nah dran tödlich. Der Rückstoß schiebt dich weg: Schieß nach hinten und du fliegst.',
    auto: true, rate: 0.78, mag: 6, shell: 0.36, reload: 0.28, close: 0.24, draw: 0.34,
    dmg: 12.5, head: 1.3, rays: 10, near: 9, far: 32, low: 0.25, range: 90, grow: 0.06,
    spread: 3.7 * RAD, spreadAds: 2.5 * RAD, bloom: 0, bloomMax: 0, bloomCool: 1,
    kick: 3.1 * RAD, side: 0.5 * RAD, hold: 7, back: 7, adsKick: 0.8,
    adsTime: 0.16, zoom: 0.82, speed: 1, adsSpeed: 0.9, knock: 0.55, self: 6, best: [0, 12],
  },
  {
    slot: 2, id: 'sniper', name: 'Lotse', kind: 'Scharfschützengewehr', text: 'Ein Treffer, ein Kill. Ohne Zielfernrohr nur für Verrückte.',
    auto: false, rate: 1.12, mag: 5, reload: 1.95, draw: 0.42,
    dmg: 100, head: 2, rays: 1, near: 300, far: 301, low: 1, range: 300, grow: 0.02,
    spread: 10.5 * RAD, spreadAds: 0, bloom: 0, bloomMax: 0, bloomCool: 1,
    kick: 2.2 * RAD, side: 0.35 * RAD, hold: 6, back: 6, adsKick: 0.8,
    adsTime: 0.19, zoom: 0.24, scope: true, speed: 0.96, adsSpeed: 0.6, knock: 5, self: 2.2, best: [22, 200],
  },
  {
    slot: 3, id: 'rocket', name: 'Silvester', kind: 'Raketenwerfer', text: 'Feuerwerk mit Wumms. Schieß dir vor die Füße und spring.',
    auto: true, rate: 0.82, mag: 4, reload: 1.85, draw: 0.38,
    dmg: 100, head: 1, rays: 0, near: 300, far: 301, low: 1, range: 200, grow: 0.16,
    spread: 0, spreadAds: 0, bloom: 0, bloomMax: 0, bloomCool: 1,
    kick: 1.6 * RAD, side: 0.4 * RAD, hold: 7, back: 7, adsKick: 0.8,
    adsTime: 0.16, zoom: 0.84, speed: 0.98, adsSpeed: 0.9, knock: 13, self: 1.2, best: [6, 40],
    rocket: { v: 46, r: 5, splash: 82, edge: 14, life: 3.2, push: 13, selfDmg: 0.28 },
  },
  {
    slot: 4, id: 'melee', name: 'Rohrzange', kind: 'Nahkampf', text: 'Macht schnell. Von hinten ein Treffer, ein Kill.',
    auto: true, rate: 0.5, mag: 0, reload: 0, draw: 0.2,
    dmg: 55, head: 1, rays: 0, near: 300, far: 301, low: 1, range: 2.7, grow: 0.3,
    spread: 0, spreadAds: 0, bloom: 0, bloomMax: 0, bloomCool: 1,
    kick: 0.5 * RAD, side: 0.9 * RAD, hold: 9, back: 9, adsKick: 1,
    adsTime: 0.15, zoom: 1, speed: 1.12, adsSpeed: 1, knock: 5.5, self: 0, best: [0, 2.4],
    melee: { wind: 0.09, live: 0.1, backstab: 2 },
  },
].map((W) => ({ shell: 0, close: 0, scope: false, rocket: null, melee: null, ...W })); // Alle fünf haben dieselben Felder in derselben Reihenfolge: So liest der Browser W.speed viermal so schnell, und das passiert für jeden Kämpfer in jedem Schritt

const BUFFER = 0.2;      // so lange merkt sich eine Waffe einen zu frühen Klick
const RESET = 0.32;      // nach dieser Pause beginnt das Rückstoßmuster von vorn
const STEADY = 0.2;      // so viel weniger streut die Hüfte im Flug, im Slide, an der Wand und am Haken
const SCOPED = 0.88;     // ab hier (f.ads) ist das Zielfernrohr genau
const SEA = { foot: 'water' }; // die Wasserfläche hält Kugeln und Raketen auf wie ein Boden

export function newWeapons() {
  return {
    ammo: WEAPONS.map((W) => W.mag),
    next: WEAPONS.map(() => 0),    // ab wann die Waffe wieder schießen darf (läuft im Hintergrund weiter)
    ready: 0,                      // ab wann die gezogene Waffe bereit ist
    drawT: -9,                     // wann sie gezogen wurde
    rel: null,                     // Nachladen: { slot, t0, t1, part: 'mag' | 'open' | 'shell' | 'close', at, in }, bei at rastet die Munition ein (in)
    bloom: 0, kp: 0, ky: 0, tp: 0, ty: 0, shots: 0, lastT: -9, dryT: -9, lookT: -9,
    tapT: -9, loadT: -9,           // bis wann ein Klick und ein R noch gelten, die zu früh kamen
    tapAt: -9,                     // wann der letzte Klick kam
    held: { fire: true, load: true }, // Tasten im letzten Tick. Was beim Start schon gedrückt ist, zählt nicht als neuer Druck
    fly: 0,                        // 0 am Boden, 1 in der Luft, im Slide, an der Wand und am Haken
    swing: null,                   // Nahkampf: { slot, t0, end, hit }
    rockets: [], n: 0,
  };
}

// Nach dem Respawn: volle Magazine. Raketen in der Luft fliegen weiter.
export function refill(f) {
  const old = f.w;
  f.w = newWeapons();
  if (old) { f.w.rockets = old.rockets; f.w.n = old.n; }
  f.ads = 0;
}

export const eyeOf = (f) => f.s.y + (f.view?.eye ?? (f.s.h < M.tall ? M.eyeLow : M.eye));

const mix = (a, b, t) => a + (b - a) * t;
const bound = (x, a, b) => (x < a ? a : x > b ? b : x);

// Aktuelle Streuung als halber Öffnungswinkel in Radiant (fürs Fadenkreuz). Tempo macht nie ungenauer, wer fliegt, trifft aus der Hüfte sogar besser.
// Nur das Zielfernrohrgewehr hat davon nichts: Aus der Hüfte ist es immer ein Glücksschuss. Außer die Spielart sagt mit f.exact etwas anderes (js/modes.js).
export function spreadOf(f) {
  const W = WEAPONS[f.slot], a = f.ads ?? 0;
  if (W.scope) return f.exact || a > SCOPED ? 0 : W.spread * (1 - a * 0.6);
  return mix(W.spread * (1 - STEADY * f.w.fly), W.spreadAds, a) + f.w.bloom * mix(1, 0.4, a);
}

export function falloff(W, d) {
  return d <= W.near ? 1 : d >= W.far ? W.low : mix(1, W.low, (d - W.near) / (W.far - W.near));
}

// Was die Anzeige braucht. time ist dieselbe Uhr wie in tick().
export function hudInfo(f, time) {
  const W = WEAPONS[f.slot], w = f.w, r = w.rel;
  let load = r ? bound((time - r.t0) / (r.t1 - r.t0), 0, 1) : 1;
  if (r && W.shell) load = (w.ammo[f.slot] + (r.part === 'shell' ? load - (r.in ? 1 : 0) : 0)) / W.mag;
  return {
    slot: f.slot, id: W.id, name: W.name, kind: W.kind, ammo: W.mag ? w.ammo[f.slot] : null, mag: W.mag || null,
    reloading: !!r, load, spread: spreadOf(f), scope: W.scope ? bound(((f.ads ?? 0) - 0.55) / 0.35, 0, 1) : 0,
    cool: bound((w.next[f.slot] - time) / W.rate, 0, 1),
    slots: WEAPONS.map((V) => ({ slot: V.slot, id: V.id, name: V.name, ammo: V.mag ? w.ammo[V.slot] : null, mag: V.mag || null, ready: w.next[V.slot] <= time })),
  };
}

// Blickrichtung samt Rückstoß als Achsen: vorwärts, rechts, oben
function axes(yaw, pitch) {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  return [-sy * cp, sp, -cy * cp, cy, 0, -sy, sy * sp, cp, cy * sp];
}

const fix = (x, n = 1000) => Math.round(x * n) / n;

// Ein Tick für einen Kämpfer. Auch für Tote aufrufen, damit ihre Raketen weiterfliegen.
// inp darf unvollständig sein: Was fehlt, ist nicht gedrückt, ohne yaw und pitch gilt der Blick von f. ctx = { world, fighters, emit, rng, time }
export function tick(f, inp, dt, ctx) {
  const w = f.w, { emit, time } = ctx;
  if (w.rockets.length) stepRockets(f, dt, ctx);
  if (!WEAPONS[f.slot]) f.slot = 0;
  if (f.ads === undefined) f.ads = 0;
  inp ??= {};
  const H = w.held, press = inp.reload && !H.load; // frisch gedrückt
  let tap = inp.fireTap || (inp.fire && !H.fire);
  if (tap) w.tapAt = time;
  H.fire = !!(inp.fire || inp.fireTap); H.load = !!inp.reload;

  // Rückstoß läuft immer weich zurück
  const calm = time - w.lastT;
  let W = WEAPONS[f.slot];
  const pull = Math.exp(-(calm < W.rate * 1.35 && calm < 0.14 ? W.hold : W.back) * dt), go = 1 - Math.exp(-46 * dt);
  w.tp *= pull; w.ty *= pull;
  w.kp += (w.tp - w.kp) * go; w.ky += (w.ty - w.ky) * go;
  w.bloom = Math.max(0, w.bloom - (calm < 0.12 ? 0.25 : 1) * W.bloomCool * dt);

  if (!f.alive) { f.ads = 0; w.rel = null; w.swing = null; return; }

  // Waffe wechseln
  if ((WEAPONS[inp.slot] ?? W) !== W) {
    // Klick und Zifferntaste im selben Bild: Erst schießt die alte Waffe. Kann sie gerade nicht, gilt der Klick für die neue
    tap ||= time < w.tapT && time - w.tapAt < 0.5;
    if (tap && able(w, W, time)) { tap = false; shoot(f, inp, W, dt, ctx); }
    if (w.swing) w.swing.end = Math.min(w.swing.end, time + 0.1); // ein begonnener Schlag trifft noch
    if (w.rel?.in) w.next[f.slot] = Math.max(w.next[f.slot], w.rel.t1); // Munition steckt schon, durchgeladen wird im Hintergrund zu Ende
    W = WEAPONS[inp.slot]; f.slot = W.slot;
    w.rel = null; w.shots = -1; w.tapT = w.loadT = -9; f.ads = 0;
    w.drawT = time; w.ready = time + W.draw;
    emit('switch', { id: f.id, slot: f.slot, t: W.draw });
  }
  const i = f.slot;

  // Zielen
  const aim = inp.ads && !w.rel && time >= w.ready - 0.08 && !W.melee;
  f.ads = bound(f.ads + (aim ? dt : -dt * 1.25) / W.adsTime, 0, 1);
  f.s.speedMul = W.speed * mix(1, W.adsSpeed, f.ads);
  w.fly = bound(w.fly + (f.s.ground && !f.s.sliding ? -3 : 8) * dt, 0, 1); // weich, sonst flackert das Fadenkreuz bei jedem Hop

  // Ein Klick beim Ziehen und beim Schrotladen gilt, bis der Schuss raus ist, sonst kurz und solange die Taste unten bleibt
  if (tap) w.tapT = W.shell && w.rel ? time + 2 : (time < w.ready ? Math.max(w.ready, w.next[i]) : time) + BUFFER;
  else if (inp.fire && time < w.tapT) w.tapT = Math.max(w.tapT, time + BUFFER);
  const want = (W.auto && inp.fire) || time < w.tapT;
  const full = !W.mag || w.ammo[i] >= W.mag;
  const due = w.ammo[i] > 0 && time < w.tapT && w.next[i] < w.tapT; // der gemerkte Schuss kommt gleich, Nachladen wartet so lange
  if (tap && W.mag && w.ammo[i] === 0 && !w.rel && time >= w.ready && time - w.dryT > 0.2) {
    w.dryT = time;
    emit('dry', { id: f.id, slot: i, t: 0 });
  }

  // Nachladen. Ein R beim Ziehen oder vor einem gemerkten Schuss zählt, sobald es geht
  if (press && !full && (due || time < w.ready)) w.loadT = Math.max(w.ready, w.tapT) + BUFFER;
  if (w.rel) {
    const r = w.rel;
    if (time >= r.at && !r.in) { r.in = true; w.ammo[i] = W.shell ? w.ammo[i] + 1 : W.mag; } // steckt und bleibt, auch wenn du jetzt wechselst
    if (W.shell && want && w.ammo[i] > 0 && r.part !== 'close') close(f, W, ctx); // Schrotflinte: Ein Klick bricht ab und schießt
    else if (time >= r.t1) {
      if (!W.shell || r.part === 'close') w.rel = null;
      else if (w.ammo[i] >= W.mag) close(f, W, ctx);
      else phase(f, 'shell', W.shell, ctx);
    }
  } else if (!full && !due && time >= w.ready && (inp.reload || time < w.loadT || (w.ammo[i] === 0 && time >= w.next[i]))) {
    w.loadT = -9;
    if (W.shell && !w.ammo[i] && time < w.tapT) w.tapT = time + 2; // der Klick wartet auf die erste Patrone
    else if (!inp.fire) w.tapT = -9;
    phase(f, W.shell ? 'open' : 'mag', W.reload, ctx);
  } else if ((inp.inspect || (press && full && !inp.loadOnly)) && !want && !inp.ads && f.ads < 0.05 && time >= w.ready && time >= w.next[i] && time - w.lookT >= LOOK.t) {
    w.lookT = time;                // eigene Taste, oder Nachladen und nichts zu laden: Waffe anschauen
    emit('inspect', { id: f.id, slot: i });
  }

  // Schlag läuft noch
  if (w.swing) stepSwing(f, inp, ctx);

  if (!want || !able(w, W, time)) return;
  // Wer gerade anlegt, meint den Schuss durchs Fernrohr: Er wartet die höchstens 0,17 s, bis es genau ist
  if (W.scope && inp.ads && f.ads <= SCOPED && !f.exact) w.tapT = time + BUFFER;
  else shoot(f, inp, W, dt, ctx);
}

const able = (w, W, time) => !w.rel && time >= w.ready && time >= w.next[W.slot] - 1e-6 && (!W.mag || w.ammo[W.slot] > 0);

function shoot(f, inp, W, dt, ctx) {
  const w = f.w, i = W.slot, { emit, time } = ctx;
  w.next[i] = Math.max(w.next[i], time - dt) + W.rate;
  w.tapT = -9;
  if (W.mag) w.ammo[i]--;
  w.shots = time - w.lastT > RESET ? 0 : w.shots + 1;

  if (W.melee) {
    w.swing = { slot: i, t0: time, end: time + W.melee.wind + W.melee.live, hit: false };
    w.lastT = time;
    emit('swing', { id: f.id, slot: i, t: W.rate });
    return;
  }

  const yaw = (inp.yaw ?? f.yaw ?? 0) + w.ky, pitch = bound((inp.pitch ?? f.pitch ?? 0) + w.kp, -1.565, 1.565);
  const ox = f.s.x, oy = eyeOf(f), oz = f.s.z, A = axes(yaw, pitch);
  w.n++;
  if (W.rocket) launch(f, W, ox, oy, oz, A, ctx);
  else bullets(f, W, ox, oy, oz, A, ctx);
  w.lastT = time;

  // Rückstoß: hoch, dazu ein festes Muster zur Seite, das man lernen kann
  const k = mix(1, W.adsKick, f.ads), s = w.shots;
  w.tp += W.kick * k * (W.auto && W.rate < 0.2 ? (s < 2 ? 0.7 : s < 12 ? 1.1 : 0.55) : 1);
  w.ty += W.side * k * (Math.sin(s * 0.52 + 0.6) * (s < 4 ? 0.35 : 1) + (ctx.rng() - 0.5) * 0.7);
  w.bloom = Math.min(W.bloomMax, w.bloom + W.bloom);

  if (W.self) recoil(f, inp, -A[0] * W.self, -A[1] * W.self, -A[2] * W.self);
}

function phase(f, part, t, { emit, time }) {
  f.w.rel = { slot: f.slot, t0: time, t1: time + t, part, at: time + t * TIMING[WEAPONS[f.slot].id][part].in, in: false };
  emit('reload', { id: f.id, slot: f.slot, t, part });
}
const close = (f, W, ctx) => phase(f, 'close', W.close, ctx);

// Rückstoß der Waffe: schiebt voll, bremst aber nur zu einem Viertel. Wer fliegend auf einen Gegner vor sich schießt, fliegt weiter.
// Wer bremsen will, hält S.
function recoil(f, inp, x, y, z) {
  const s = f.s, v = speedOf(s), along = v && (x * s.vx + z * s.vz) / v;
  if (!(inp.f < 0)) {
    if (along < 0) { const k = 0.75 * Math.min(1, v / M.run) * along / v; x -= s.vx * k; z -= s.vz * k; }
    if (y < 0 && s.vy > 0) y *= 0.25;
  }
  selfPush(f, x, y, z, 26);
}

// Stoß auf den eigenen Körper. Lenken darf er immer voll, schneller macht er dich ab 22 m/s immer weniger und über top gar nicht mehr.
export function selfPush(f, x, y, z, top = 35) {
  const s = f.s, v = speedOf(s), nx = s.vx + x, nz = s.vz + z, n = Math.hypot(nx, nz);
  if (n > v && n > 22) {
    const from = Math.max(v, 22), k = Math.max(v, top - (top - from) * Math.exp((from - n) / (top - 22))) / n;
    x = nx * k - s.vx; z = nz * k - s.vz;
  }
  // Am Boden wäre ein Schub über Lauftempo nach einer Zehntelsekunde weggerieben. Also hebst du kurz ab, und der Sprung danach gehört dir noch.
  const lift = s.ground && !s.sliding && y < 2.6 && n > v && n > M.run + 2;
  if (lift) { y = 2.6; s.vy = Math.max(0, s.vy); }
  if (y > 0 && s.vy < 0) s.vy *= 1 - 0.65 * Math.min(1, y / 5); // ein Sturz frisst den Stoß nicht auf
  if (y > 3) s.mantle = null;
  if (s.run && x * s.run.x + z * s.run.z > 3) s.run.t = -9;     // weg von der Wand: Der Wallrun ist abgelaufen
  push(s, x, y, z);
  if (lift) s.hopped = false;
}

/* ------------------------------------------------------------- Trefferabfrage */
// Ein Kämpfer im Strahl. Beginnt der schon in seiner Trefferzone, zählt nur, wer davor steht (all: jeder)
function touch(o, ox, oy, oz, dx, dy, dz, max, grow, all) {
  const h = headOf(o), cx = ox - h.x, cy = oy - h.y, cz = oz - h.z, R = h.r + grow;
  const front = all || cx * dx + cz * dz <= 0;
  if (front && cx * cx + cy * cy + cz * cz < R * R) return { t: 0, head: true };
  const r = hitFighter(o, ox, oy, oz, dx, dy, dz, max, grow);
  return r && (r.t > 0 || front) ? r : null;
}

// Ist der Körper auf dieser Höhe frei zu sehen?
const bare = (world, s, x, y, z) => world.sees(x, y, z, s.x, bound(y, s.y + 0.1, s.y + s.h - 0.1), s.z);

// Erster Treffer: Welt, Wasser oder Kämpfer. Die Zugabe (grow) auf die Trefferzone gilt nur, wenn vom Trefferpunkt aus der Körper zu sehen ist,
// sonst ragt sie durch dünne Wände.
function cast(f, ox, oy, oz, dx, dy, dz, max, grow, { world, fighters }, all) {
  const H = world.ray(ox, oy, oz, dx, dy, dz, max), sea = world.water ?? -Infinity;
  const T = { t: Math.min(H.t, max), fighter: null, head: false, brush: H.brush, foot: H.brush?.foot ?? null, nx: H.nx, ny: H.ny, nz: H.nz, x: 0, y: 0, z: 0 };
  const wet = dy < 0 && oy > sea - 1e-6 ? Math.max(0, (sea - oy) / dy) : Infinity;
  if (wet <= T.t) { T.t = wet; T.brush = SEA; T.foot = SEA.foot; T.nx = T.nz = 0; T.ny = 1; }
  for (const o of fighters) {
    if (!o.alive || o.id === f.id) continue;
    let r = touch(o, ox, oy, oz, dx, dy, dz, T.t, grow, all);
    if (r && !bare(world, o.s, ox + dx * r.t, oy + dy * r.t, oz + dz * r.t)) r = touch(o, ox, oy, oz, dx, dy, dz, T.t, 0, all);
    if (r) { T.t = r.t; T.fighter = o; T.head = r.head; T.brush = null; T.foot = 'body'; T.nx = -dx; T.ny = -dy; T.nz = -dz; }
  }
  T.x = ox + dx * T.t; T.y = oy + dy * T.t; T.z = oz + dz * T.t;
  return T;
}

function bullets(f, W, ox, oy, oz, A, ctx) {
  const { emit, rng } = ctx, spread = spreadOf(f), rays = [], hits = new Map();
  for (let k = 0; k < W.rays; k++) {
    // Schrot hat ein festes Muster (1 + 3 + 6) mit etwas Zittern, einzelne Kugeln streuen zufällig
    let r, a;
    if (W.rays > 1) {
      r = k === 0 ? 0.1 * rng() : k < 4 ? 0.42 + 0.12 * rng() : 0.82 + 0.18 * rng();
      a = (k < 4 ? k / 3 : (k - 4) / 6 + 0.08) * Math.PI * 2 + (rng() - 0.5) * 0.5;
    } else { r = Math.sqrt(rng()); a = rng() * Math.PI * 2; }
    r *= Math.tan(spread);
    const u = Math.cos(a) * r, v = Math.sin(a) * r;
    let dx = A[0] + A[3] * u + A[6] * v, dy = A[1] + A[7] * v, dz = A[2] + A[5] * u + A[8] * v;
    const l = Math.hypot(dx, dy, dz);
    dx /= l; dy /= l; dz /= l;
    const T = cast(f, ox, oy, oz, dx, dy, dz, W.range, W.grow, ctx);
    rays.push({ x: fix(T.x), y: fix(T.y), z: fix(T.z), nx: fix(T.nx), ny: fix(T.ny), nz: fix(T.nz), foot: T.foot });
    if (!T.fighter) continue;
    let h = hits.get(T.fighter.id);
    if (!h) hits.set(T.fighter.id, h = { to: T.fighter, dmg: 0, head: false, n: 0, x: T.x, y: T.y, z: T.z, dist: T.t, dx, dy, dz });
    h.dmg += W.dmg * falloff(W, T.t) * (T.head ? W.head : 1);
    h.n++;
    if (T.head && !h.head) { h.head = true; h.x = T.x; h.y = T.y; h.z = T.z; }
  }
  emit('shot', { id: f.id, slot: f.slot, ox: fix(ox), oy: fix(oy), oz: fix(oz), rays });
  for (const h of hits.values()) {
    const tags = [];
    if (W.scope && f.ads < 0.5 && !f.exact) tags.push('noscope'); // trifft er sowieso genau, ist das nichts Besonderes
    if (h.dist > 45) tags.push('longshot');
    const k = W.knock * h.n;
    hit(f, f.slot, h.to, h.dmg, h.head, h, h.dist, h.dx * k, Math.max(0, h.dy * k) + k * 0.12, h.dz * k, tags, ctx);
  }
}

// Meldet einen Treffer und den Stoß dazu. Leben abziehen und Schubsen macht der Hauptcode (online der Browser des Getroffenen).
function hit(f, slot, to, dmg, head, p, dist, kx, ky, kz, tags, { emit, time }) {
  if (to !== f && to.protect > time) return; // Spawnschutz: kein Schaden, also auch kein Treffer
  const l = Math.hypot(kx, ky, kz) || 1; // dx, dy, dz: wohin der Treffer drückt, beim Kill fliegen die Teile dorthin
  emit('hit', {
    from: f.id, to: to.id, dmg: Math.max(1, Math.round(dmg)), head, slot,
    x: fix(p.x), y: fix(p.y), z: fix(p.z), dx: fix(kx / l), dy: fix(ky / l), dz: fix(kz / l), dist: fix(dist, 10), tags,
  });
  if (kx || ky || kz) emit('push', { from: f.id, to: to.id, x: fix(kx, 100), y: fix(ky, 100), z: fix(kz, 100) });
}

/* ------------------------------------------------------------ Raketenwerfer */
function launch(f, W, ox, oy, oz, A, { emit, time }) {
  const R = W.rocket, n = f.w.n;
  f.w.rockets.push({ n, slot: f.slot, x: ox, y: oy, z: oz, dx: A[0], dy: A[1], dz: A[2], t0: time });
  // Aus diesem einen Ereignis kann jeder die Rakete zeichnen, bis boom mit derselben Nummer n kommt (oder life abläuft).
  emit('shot', {
    id: f.id, slot: f.slot, ox: fix(ox), oy: fix(oy), oz: fix(oz), rays: [],
    n, dx: fix(A[0], 1e4), dy: fix(A[1], 1e4), dz: fix(A[2], 1e4), v: R.v, life: R.life,
  });
}

function stepRockets(f, dt, ctx) {
  const list = f.w.rockets;
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i], W = WEAPONS[r.slot], R = W.rocket;
    if (ctx.time - r.t0 > R.life + 0.5) { list.splice(i, 1); continue; } // von vor einer Pause (Rundenende): verpufft still
    const T = cast(f, r.x, r.y, r.z, r.dx, r.dy, r.dz, R.v * dt, W.grow, ctx, ctx.time - r.t0 > 0.03); // erst nach dem ersten Meter löst auch aus, wer von der Seite hineinläuft
    r.x = T.x; r.y = T.y; r.z = T.z;
    if (!T.brush && !T.fighter && ctx.time - r.t0 < R.life) continue;
    list.splice(i, 1);
    boom(f, W, r, T, ctx);
  }
}

function boom(f, W, r, T, ctx) {
  const { world, fighters, emit } = ctx, R = W.rocket;
  // etwas vor die Fläche rücken, damit die Sichtprüfung nicht in der Wand beginnt
  const x = T.x - r.dx * 0.06 + T.nx * 0.05, y = T.y - r.dy * 0.06 + T.ny * 0.05, z = T.z - r.dz * 0.06 + T.nz * 0.05;
  emit('boom', { id: f.id, slot: r.slot, n: r.n, x: fix(x), y: fix(y), z: fix(z), r: R.r, nx: fix(T.nx), ny: fix(T.ny), nz: fix(T.nz), foot: T.foot });
  for (const o of fighters) {
    if (!o.alive) continue;
    const s = o.s, me = o === f, direct = T.fighter === o;
    // Abstand zum nächsten Punkt der Spielerbox
    const qx = bound(x, s.x - M.r, s.x + M.r), qy = bound(y, s.y, s.y + s.h), qz = bound(z, s.z - M.r, s.z + M.r);
    const d = Math.hypot(x - qx, y - qy, z - qz);
    if (d >= R.r && !direct) continue;
    const lo = s.y + s.h * 0.55, hi = s.y + s.h * 0.95;
    if (!direct && !world.sees(x, y, z, s.x, lo, s.z) && !world.sees(x, y, z, s.x, hi, s.z)) continue;
    const k = direct ? 1 : 1 - d / R.r;
    let dmg = direct ? W.dmg : mix(R.edge, R.splash, k);
    // Von unten hebt der Stoß, auf Brusthöhe schiebt er nur zur Seite: Eine Rakete an die Wand drückt dich weg und nicht in den Boden
    let px = s.x - x, py = y < lo ? lo - y : y > hi ? hi - y : 0, pz = s.z - z;
    const l = Math.hypot(px, py, pz) || 1, p = R.push * Math.min(1, 0.35 + k * 0.85);
    px = px / l * p; py = py / l * p; pz = pz / l * p;
    if (s.ground) py = Math.max(py, p * 0.25); // wer steht, hebt ab, sonst frisst die Reibung alles
    if (me) {
      // Raketensprung: volle Kraft, wenig Schaden
      dmg *= R.selfDmg;
      selfPush(f, px, py, pz);
      hit(f, r.slot, f, dmg, false, { x, y, z }, d, 0, 0, 0, ['self'], ctx);
      continue;
    }
    const tags = [];
    if (direct) tags.push('direct');
    if (!s.ground) tags.push('airshot');
    hit(f, r.slot, o, dmg, false, direct ? T : { x: qx, y: qy, z: qz }, Math.hypot(s.x - f.s.x, s.y - f.s.y, s.z - f.s.z), px, py + 1.5, pz, tags, ctx);
  }
}

/* ---------------------------------------------------------------- Nahkampf */
function stepSwing(f, inp, ctx) {
  const { emit, time } = ctx, S = f.w.swing, W = WEAPONS[S.slot], Z = W.melee, held = f.slot === S.slot;
  if (time < S.t0 + Z.wind) return;
  if (S.hit || time > S.end) { if (time > S.end) f.w.swing = null; return; }
  const yaw = inp.yaw ?? f.yaw ?? 0, pitch = inp.pitch ?? f.pitch ?? 0, ox = f.s.x, oy = eyeOf(f), oz = f.s.z;
  let best = null, wall = null, B = null;
  for (const a of [0, 0.2, -0.2, 0.4, -0.4]) {
    const A = axes(yaw + a, pitch);
    const T = cast(f, ox, oy, oz, A[0], A[1], A[2], W.range, W.grow, ctx);
    if (T.fighter && (!best || T.t < best.t)) { best = T; B = A; }
    if (a === 0 && T.brush && T.brush !== SEA && held) wall = T; // Wasser und eine schon weggesteckte Zange klirren nicht
  }
  const T = best ?? wall;
  if (!T) return;
  if (!best && time < S.end - Z.live * 0.5) return; // eine Wand zählt erst, wenn sicher kein Gegner kommt
  S.hit = true;
  if (held) emit('shot', { id: f.id, slot: S.slot, ox: fix(ox), oy: fix(oy), oz: fix(oz), rays: [{ x: fix(T.x), y: fix(T.y), z: fix(T.z), nx: fix(T.nx), ny: fix(T.ny), nz: fix(T.nz), foot: T.foot }] });
  if (!best) return;
  const to = T.fighter, back = -Math.sin(to.yaw ?? 0) * B[0] - Math.cos(to.yaw ?? 0) * B[2] > 0.55;
  hit(f, S.slot, to, W.dmg * (back ? Z.backstab : 1), false, T, T.t, B[0] * W.knock, 2, B[2] * W.knock, back ? ['backstab'] : [], ctx);
}

// Für Bots: Vorhalt in Sekunden auf diese Entfernung
export const leadTime = (slot, dist) => (WEAPONS[slot].rocket ? dist / WEAPONS[slot].rocket.v : 0);
