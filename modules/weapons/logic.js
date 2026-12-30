// Waffenlogik ohne DOM und ohne three. Läuft pro Kämpfer im festen Tick, für dich, für Bots und auf einem Server gleich.
// Kein Zustand auf Modulebene: alles steht in f.w oder kommt über ctx.
// Alles, was andere wissen müssen, geht als reines JSON über emit() raus: shot, hit, push, boom, reload, switch, dry, swing.
import { M, push, speedOf } from '../../js/move.js';
import { trace } from '../../js/hit.js';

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
    dmg: 11, head: 1.3, rays: 10, near: 9, far: 32, low: 0.25, range: 90, grow: 0.06,
    spread: 3.7 * RAD, spreadAds: 2.5 * RAD, bloom: 0, bloomMax: 0, bloomCool: 1,
    kick: 3.1 * RAD, side: 0.5 * RAD, hold: 7, back: 7, adsKick: 0.8,
    adsTime: 0.16, zoom: 0.82, speed: 1, adsSpeed: 0.9, knock: 0.55, self: 6, best: [0, 12],
  },
  {
    slot: 2, id: 'sniper', name: 'Lotse', kind: 'Scharfschützengewehr', text: 'Ein Treffer, ein Kill. Ohne Zielfernrohr nur für Verrückte.',
    auto: false, rate: 1.12, mag: 5, reload: 1.95, draw: 0.42,
    dmg: 100, head: 2, rays: 1, near: 300, far: 301, low: 1, range: 300, grow: 0.02,
    spread: 3.1 * RAD, spreadAds: 0, bloom: 0, bloomMax: 0, bloomCool: 1,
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
];

const BUFFER = 0.2;      // so lange merkt sich eine Waffe einen zu frühen Klick
const RESET = 0.32;      // nach dieser Pause beginnt das Rückstoßmuster von vorn

export function newWeapons() {
  return {
    ammo: WEAPONS.map((W) => W.mag),
    next: WEAPONS.map(() => 0),    // ab wann die Waffe wieder schießen darf (läuft im Hintergrund weiter)
    ready: 0,                      // ab wann die gezogene Waffe bereit ist
    drawT: -9,                     // wann sie gezogen wurde
    rel: null,                     // Nachladen: { slot, t0, t1, part: 'mag' | 'open' | 'shell' | 'close' }
    bloom: 0, kp: 0, ky: 0, tp: 0, ty: 0, shots: 0, lastT: -9, tapT: -9, dryT: -9,
    swing: null,                   // Nahkampf: { t0, hit }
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

// Aktuelle Streuung als halber Öffnungswinkel in Radiant (fürs Fadenkreuz)
export function spreadOf(f) {
  const W = WEAPONS[f.slot], a = f.ads ?? 0;
  if (W.scope) return a > 0.88 ? 0 : W.spread * (1 - a * 0.6);
  return mix(W.spread, W.spreadAds, a) + f.w.bloom * mix(1, 0.4, a);
}

export function falloff(W, d) {
  return d <= W.near ? 1 : d >= W.far ? W.low : mix(1, W.low, (d - W.near) / (W.far - W.near));
}

// Was die Anzeige braucht. time ist dieselbe Uhr wie in tick().
export function hudInfo(f, time) {
  const W = WEAPONS[f.slot], w = f.w, r = w.rel;
  let load = 1;
  if (r) load = W.shell ? (w.ammo[f.slot] + (r.part === 'shell' ? bound((time - r.t0) / (r.t1 - r.t0), 0, 1) : 0)) / W.mag : bound((time - r.t0) / (r.t1 - r.t0), 0, 1);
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
// ctx = { world, fighters, emit, rng, time }
export function tick(f, inp, dt, ctx) {
  const w = f.w, { emit, time } = ctx;
  if (w.rockets.length) stepRockets(f, dt, ctx);
  if (f.slot === undefined) f.slot = 0;
  if (f.ads === undefined) f.ads = 0;

  // Rückstoß läuft immer weich zurück
  const calm = time - w.lastT;
  let W = WEAPONS[f.slot];
  const pull = Math.exp(-(calm < W.rate * 1.35 && calm < 0.14 ? W.hold : W.back) * dt), go = 1 - Math.exp(-46 * dt);
  w.tp *= pull; w.ty *= pull;
  w.kp += (w.tp - w.kp) * go; w.ky += (w.ty - w.ky) * go;
  w.bloom = Math.max(0, w.bloom - (calm < 0.12 ? 0.25 : 1) * W.bloomCool * dt);

  if (!f.alive) { f.ads = 0; w.rel = null; w.swing = null; return; }

  // Waffe wechseln
  if (inp.slot >= 0 && inp.slot < WEAPONS.length && inp.slot !== f.slot) {
    f.slot = inp.slot; W = WEAPONS[f.slot];
    w.rel = null; w.swing = null; w.shots = 0; w.tapT = -9; f.ads = 0;
    w.drawT = time; w.ready = time + W.draw;
    emit('switch', { id: f.id, slot: f.slot, t: W.draw });
  }
  const i = f.slot;

  // Zielen
  const aim = inp.ads && !w.rel && time >= w.ready - 0.08 && !W.melee;
  f.ads = bound(f.ads + (aim ? dt : -dt * 1.25) / W.adsTime, 0, 1);
  f.s.speedMul = W.speed * mix(1, W.adsSpeed, f.ads);

  if (inp.fireTap) w.tapT = time;
  const want = (W.auto && inp.fire) || time - w.tapT < BUFFER;
  const full = !W.mag || w.ammo[i] >= W.mag;
  if (inp.fireTap && W.mag && w.ammo[i] === 0 && time >= w.ready && time - w.dryT > 0.2) {
    w.dryT = time;
    emit('dry', { id: f.id, slot: i, t: 0 });
  }

  // Nachladen
  if (w.rel) {
    const r = w.rel;
    if (W.shell && want && w.ammo[i] > 0 && r.part !== 'close') close(f, W, ctx); // Schrotflinte: Klick bricht ab
    else if (time >= r.t1) {
      if (!W.shell) { w.ammo[i] = W.mag; w.rel = null; }
      else if (r.part === 'close') w.rel = null;
      else {
        if (r.part === 'shell') w.ammo[i]++;
        if (w.ammo[i] >= W.mag) close(f, W, ctx);
        else phase(f, 'shell', W.shell, ctx);
      }
    }
  } else if (W.mag && !full && time >= w.ready && (inp.reload || (w.ammo[i] === 0 && time >= w.next[i]))) {
    w.tapT = -9;
    phase(f, W.shell ? 'open' : 'mag', W.reload, ctx);
  }

  // Schlag läuft noch
  if (w.swing) stepSwing(f, inp, W, ctx);

  // Schießen
  if (!want || w.rel || time < w.ready || time < w.next[i] - 1e-6) return;
  if (W.mag && w.ammo[i] <= 0) return;
  w.next[i] = Math.max(w.next[i], time - dt) + W.rate;
  w.tapT = -9;
  if (W.mag) w.ammo[i]--;
  w.shots = calm > RESET ? 0 : w.shots + 1;

  if (W.melee) {
    w.swing = { t0: time, hit: false };
    w.lastT = time;
    emit('swing', { id: f.id, slot: i, t: W.rate });
    return;
  }

  const yaw = (inp.yaw ?? f.yaw) + w.ky, pitch = bound((inp.pitch ?? f.pitch) + w.kp, -1.565, 1.565);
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

  // Stoß auf den eigenen Körper: gegen die Schussrichtung, bei hohem Tempo immer weniger
  if (W.self) selfPush(f, -A[0] * W.self, -A[1] * W.self, -A[2] * W.self);
}

function phase(f, part, t, { emit, time }) {
  f.w.rel = { slot: f.slot, t0: time, t1: time + t, part };
  emit('reload', { id: f.id, slot: f.slot, t, part });
}
const close = (f, W, ctx) => phase(f, 'close', W.close, ctx);

// Bremst den Stoß nur, soweit er dich über das Tempolimit hinaus schneller machen würde.
export function selfPush(f, x, y, z) {
  const s = f.s, v = speedOf(s), n = Math.hypot(s.vx + x, s.vz + z);
  if (n > v && n > 22) { const k = bound(1 - (n - 22) / 15, 0, 1); x *= k; z *= k; }
  push(s, x, y, z);
}

function bullets(f, W, ox, oy, oz, A, { world, fighters, emit, rng }) {
  const spread = spreadOf(f), rays = [], hits = new Map();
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
    const T = trace(world, fighters, f.id, ox, oy, oz, dx, dy, dz, W.range, W.grow);
    rays.push({ x: fix(T.x), y: fix(T.y), z: fix(T.z), nx: fix(T.nx), ny: fix(T.ny), nz: fix(T.nz), foot: T.foot ?? null });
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
    if (W.scope && f.ads < 0.5) tags.push('noscope');
    if (h.dist > 45) tags.push('longshot');
    const k = W.knock * h.n;
    hit(f, f.slot, h.to, h.dmg, h.head, h, h.dist, h.dx * k, Math.max(0, h.dy * k) + k * 0.12, h.dz * k, tags, emit);
  }
}

// Meldet einen Treffer und den Stoß dazu. Leben abziehen und Schubsen macht der Hauptcode (online der Browser des Getroffenen).
function hit(f, slot, to, dmg, head, p, dist, kx, ky, kz, tags, emit) {
  emit('hit', {
    from: f.id, to: to.id, dmg: Math.max(1, Math.round(dmg)), head, slot,
    x: fix(p.x), y: fix(p.y), z: fix(p.z), dist: fix(dist, 10), tags,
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
    const T = trace(ctx.world, ctx.fighters, f.id, r.x, r.y, r.z, r.dx, r.dy, r.dz, R.v * dt, W.grow);
    r.x = T.x; r.y = T.y; r.z = T.z;
    if (!T.brush && !T.fighter && ctx.time - r.t0 < R.life) continue;
    list.splice(i, 1);
    boom(f, W, r, T, ctx);
  }
}

function boom(f, W, r, T, { world, fighters, emit }) {
  const R = W.rocket;
  // etwas vor die Fläche rücken, damit die Sichtprüfung nicht in der Wand beginnt
  const x = T.x - r.dx * 0.06 + T.nx * 0.05, y = T.y - r.dy * 0.06 + T.ny * 0.05, z = T.z - r.dz * 0.06 + T.nz * 0.05;
  emit('boom', { id: f.id, slot: r.slot, n: r.n, x: fix(x), y: fix(y), z: fix(z), r: R.r, nx: fix(T.nx), ny: fix(T.ny), nz: fix(T.nz), foot: T.foot ?? null });
  for (const o of fighters) {
    if (!o.alive) continue;
    const s = o.s, me = o === f, direct = T.fighter === o;
    // Abstand zum nächsten Punkt der Spielerbox
    const qx = bound(x, s.x - M.r, s.x + M.r), qy = bound(y, s.y, s.y + s.h), qz = bound(z, s.z - M.r, s.z + M.r);
    const d = Math.hypot(x - qx, y - qy, z - qz);
    if (d >= R.r && !direct) continue;
    const cy = s.y + s.h * 0.55;
    if (!direct && !world.sees(x, y, z, s.x, cy, s.z) && !world.sees(x, y, z, s.x, s.y + s.h * 0.95, s.z)) continue;
    const k = direct ? 1 : 1 - d / R.r;
    let dmg = direct ? W.dmg : mix(R.edge, R.splash, k);
    let px = s.x - x, py = cy - y, pz = s.z - z;
    const l = Math.hypot(px, py, pz) || 1, p = R.push * Math.min(1, 0.35 + k * 0.85);
    px = px / l * p; py = py / l * p; pz = pz / l * p;
    if (me) {
      // Raketensprung: volle Kraft, wenig Schaden
      dmg *= R.selfDmg;
      if (s.vy < 0 && py > 0) s.vy *= 0.35; // ein Sprung nach unten frisst den Stoß nicht auf
      selfPush(f, px, py, pz);
      hit(f, r.slot, f, dmg, false, { x, y, z }, d, 0, 0, 0, ['self'], emit);
      continue;
    }
    const tags = [];
    if (direct) tags.push('direct');
    if (!s.ground) tags.push('airshot');
    hit(f, r.slot, o, dmg, false, direct ? T : { x: qx, y: qy, z: qz }, Math.hypot(s.x - f.s.x, s.y - f.s.y, s.z - f.s.z), px, py + 1.5, pz, tags, emit);
  }
}

/* ---------------------------------------------------------------- Nahkampf */
function stepSwing(f, inp, W, { world, fighters, emit, time }) {
  const S = f.w.swing, Z = W.melee, age = time - S.t0;
  if (age < Z.wind) return;
  if (S.hit || age > Z.wind + Z.live) { if (age > Z.wind + Z.live) f.w.swing = null; return; }
  const yaw = inp.yaw ?? f.yaw, pitch = inp.pitch ?? f.pitch, ox = f.s.x, oy = eyeOf(f), oz = f.s.z;
  let best = null, wall = null, B = null;
  for (const a of [0, 0.2, -0.2, 0.4, -0.4]) {
    const A = axes(yaw + a, pitch);
    const T = trace(world, fighters, f.id, ox, oy, oz, A[0], A[1], A[2], W.range, W.grow);
    if (T.fighter && (!best || T.t < best.t)) { best = T; B = A; }
    if (a === 0 && T.brush) wall = T;
  }
  const T = best ?? wall;
  if (!T) return;
  if (!best && age < Z.wind + Z.live * 0.5) return; // eine Wand zählt erst, wenn sicher kein Gegner kommt
  S.hit = true;
  emit('shot', { id: f.id, slot: f.slot, ox: fix(ox), oy: fix(oy), oz: fix(oz), rays: [{ x: fix(T.x), y: fix(T.y), z: fix(T.z), nx: fix(T.nx), ny: fix(T.ny), nz: fix(T.nz), foot: T.foot ?? null }] });
  if (!best) return;
  const to = T.fighter, back = -Math.sin(to.yaw ?? 0) * B[0] - Math.cos(to.yaw ?? 0) * B[2] > 0.55;
  hit(f, f.slot, to, W.dmg * (back ? Z.backstab : 1), false, T, T.t, B[0] * W.knock, 2, B[2] * W.knock, back ? ['backstab'] : [], emit);
}

// Für Bots: Vorhalt in Sekunden auf diese Entfernung
export const leadTime = (slot, dist) => (WEAPONS[slot].rocket ? dist / WEAPONS[slot].rocket.v : 0);
