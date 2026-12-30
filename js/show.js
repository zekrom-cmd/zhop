// Die Show nach der Runde: erst der „Kill der Runde“ als Wiederholung mit Zeitlupe, dann die Siegerehrung.
// Hier wird nichts gezeichnet. Beide liefern nur Kämpfer (fighters) und Kamera, den Rest machen die normalen Module.
// Wiederholte Ereignisse gehen noch einmal über den Bus, mit replay: true und Ids, die mit 'r:' anfangen.
import { M, newState, step } from './move.js';
import { clamp, damp, lerp, wrap } from './math.js';

const SECONDS = 9, RATE = 1 / 62, N = Math.ceil(SECONDS * 62), SLOTS = 16, W = 21;
const KEEP = new Set(['shot', 'boom', 'hit', 'swing', 'reload', 'switch', 'move', 'kill', 'splash']);
const RUNUP = 4.4, AFTER = 1.5;

/* --------------------------------------------------------------- Aufnahme */
export function createRecorder({ bus, G }) {
  const ring = new Float32Array(N * SLOTS * W), times = new Float64Array(N).fill(-1);
  const place = new Map(), who = [];
  let head = 0, last = -9, log = [], kills = [], want = null, best = null, on = false;

  const add = (f) => {
    let i = place.get(f.id);
    if (i === undefined) {
      i = who.findIndex((w) => !w); if (i < 0) i = who.length;
      if (i >= SLOTS) { i = who.findIndex((w) => last - w.seen > SECONDS); if (i < 0) return -1; place.delete(who[i].id); }
      place.set(f.id, i);
      who[i] = { id: f.id, name: f.name, skin: f.skin, kind: f.kind, seen: 0 };
    }
    who[i].seen = last;
    return i;
  };
  const R = {
    // t gehört genau zu den geglätteten Positionen in f.view
    sample(t) {
      if (!on || t - last < RATE) return;
      last = t;
      const row = head * SLOTS * W;
      ring.fill(0, row, row + SLOTS * W);
      for (const f of G().fighters) {
        const i = add(f);
        if (i < 0) continue;
        const o = row + i * W, v = f.view, s = f.s;
        ring[o] = f.alive ? 1 : 2;
        ring[o + 1] = v.x; ring[o + 2] = v.y; ring[o + 3] = v.z; ring[o + 4] = f.yaw; ring[o + 5] = f.pitch;
        ring[o + 6] = v.vx; ring[o + 7] = v.vy; ring[o + 8] = v.vz; ring[o + 9] = s.h;
        // Surfen teilt sich die Plätze mit dem Wandlauf, Hochziehen mit dem Haken: beides zugleich gibt es nie
        const surf = !s.run && s.surf > M.surfMin, mantle = !s.hook && s.mantle;
        ring[o + 10] = (s.ground ? 1 : 0) | (s.sliding ? 2 : 0) | (s.run ? 4 : 0) | (s.hook ? 8 : 0) | (surf ? 16 : 0) | (mantle ? 32 : 0);
        ring[o + 11] = f.slot ?? 0; ring[o + 12] = f.ads ?? 0;
        if (s.run) { ring[o + 13] = s.run.x; ring[o + 14] = s.run.z; }
        else if (surf) { ring[o + 13] = s.surfX; ring[o + 14] = s.surfZ; }
        if (s.hook) { ring[o + 15] = s.hook.x; ring[o + 16] = s.hook.y; ring[o + 17] = s.hook.z; }
        else if (mantle) { ring[o + 15] = mantle.y; ring[o + 16] = mantle.vx; ring[o + 17] = mantle.vz; }
        ring[o + 18] = s.jumpWallT ?? -9; ring[o + 19] = s.lastWall?.x ?? 0; ring[o + 20] = s.lastWall?.z ?? 0;
      }
      times[head] = t;
      head = (head + 1) % N;
      if (log.length > 400 && log[0][0] < t - SECONDS) log = log.filter((e) => e[0] > t - SECONDS);
      if (want && t > want.t + AFTER) keep();
    },
    start() { on = true; head = 0; last = -9; times.fill(-1); log = []; kills = []; want = best = null; place.clear(); who.length = 0; },
    stop() { on = false; if (want) keep(); return best; },
  };
  function keep() {
    const a = Math.max(want.from, last - SECONDS + 0.1), rows = [], T = [];
    for (let i = 0; i < N; i++) {
      const k = (head + i) % N;
      if (times[k] >= a && times[k] <= want.t + AFTER) { T.push(times[k]); rows.push(k); }
    }
    if (T.length > 20) {
      const D = new Float32Array(T.length * SLOTS * W);
      rows.forEach((k, i) => D.set(ring.subarray(k * SLOTS * W, (k + 1) * SLOTS * W), i * SLOTS * W));
      best = { ...want, T, D, who: who.map((w) => w && { ...w }), log: log.filter((e) => e[0] >= T[0] && e[0] <= T.at(-1)) };
    }
    want = null;
  }
  bus.on('*', (d, type) => {
    if (!on || d?.replay || !KEEP.has(type)) return;
    const g = G(), t = g?.time ?? 0;
    log.push([t, type, d]);
    if (type !== 'kill' || !d.from || d.from === d.to) return;
    // Je mehr Stilpunkte und je schneller hintereinander, desto besser. Menschen gehen vor Bots.
    kills = kills.filter((k) => t - k.t < 5.5);
    const chain = kills.filter((k) => k.by === d.from);
    kills.push({ t, by: d.from });
    const human = g.byId.get(d.from)?.kind !== 'bot';
    const value = d.points + chain.length * 130 + (human ? 70 : 0);
    if (value < (want?.value ?? best?.value ?? 0)) return;
    if (want && want.by !== d.from) keep();
    want = { t, by: d.from, to: d.to, value, tags: d.tags, points: d.points, count: chain.length + 1, from: Math.min(t - RUNUP, (chain[0]?.t ?? t) - 2.4) };
  });
  return R;
}

/* ----------------------------------------------------------- Wiederholung */
const rid = (id) => (id == null ? id : 'r:' + id);

export function createReplay({ clip, bus, world, map, camera, setFov }) {
  const { T, D, log } = clip, list = [];
  clip.who.forEach((w, i) => {
    if (!w) return;
    list.push({ at: i, f: { id: rid(w.id), name: w.name, skin: w.skin, kind: 'replay', alive: false, slot: 0, ads: 0, yaw: 0, pitch: 0, hp: 100, protect: 0, w: null, view: { x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, h: M.tall, eye: M.eye }, s: { ground: true, sliding: false, run: null, hook: null, mantle: null, surf: 0, surfX: 0, surfY: 1, surfZ: 0, h: M.tall, vx: 0, vy: 0, vz: 0, jumpWallT: -9, lastWall: null, time: 0, x: 0, y: 0, z: 0 } } });
  });
  const hero = list.find((l) => l.f.id === rid(clip.by))?.f, prey = list.find((l) => l.f.id === rid(clip.to))?.f;
  const R = { fighters: [], done: false, hero, t: T[0], clip };
  let k = 0, e = 0, yaw = null, pitch = 0, slow = 1, back = 3.4, dead = null, fov = 92;
  const hidden = new Set();

  function pose({ at, f }, a, b, u) {
    const p = a * SLOTS * W + at * W, q = b * SLOTS * W + at * W, s = f.s, v = f.view;
    const state = D[p];
    f.alive = state === 1 && !hidden.has(f.id);
    if (state !== 1) hidden.delete(f.id);
    if (!f.alive) return state !== 0;
    const jump = D[q] !== 1 || Math.hypot(D[q + 1] - D[p + 1], D[q + 2] - D[p + 2], D[q + 3] - D[p + 3]) > 3, m = jump ? 0 : u;
    const L = (n) => D[p + n] + (D[q + n] - D[p + n]) * m;
    v.x = s.x = L(1); v.y = s.y = L(2); v.z = s.z = L(3);
    f.yaw = D[p + 4] + wrap(D[q + 4] - D[p + 4]) * m; f.pitch = L(5);
    v.vx = s.vx = L(6); v.vy = s.vy = L(7); v.vz = s.vz = L(8); v.h = s.h = D[p + 9];
    const bits = D[p + 10];
    s.ground = !!(bits & 1); s.sliding = !!(bits & 2);
    s.run = bits & 4 ? { x: D[p + 13], z: D[p + 14] } : null;
    s.hook = bits & 8 ? { x: D[p + 15], y: D[p + 16], z: D[p + 17] } : null;
    s.mantle = bits & 32 ? { y: D[p + 15], vx: D[p + 16], vz: D[p + 17] } : null;
    if (bits & 16) { s.surf = 1; s.surfX = D[p + 13]; s.surfZ = D[p + 14]; s.surfY = Math.sqrt(Math.max(0, 1 - s.surfX ** 2 - s.surfZ ** 2)); } else s.surf = 0;
    f.slot = D[p + 11]; f.ads = L(12);
    if (D[p + 18] !== s.jumpWallT) { s.jumpWallT = D[p + 18]; s.lastWall = { x: D[p + 19], z: D[p + 20] }; }
    s.time = R.t;
    return true;
  }

  R.update = (dt) => {
    // Zeitlupe um den entscheidenden Treffer
    const d = R.t - clip.t, near = d > -0.2 && d < 0.22;
    slow = damp(slow, near ? 0.26 : 1, near ? 18 : 6, dt);
    R.t += dt * slow;
    if (R.t >= T.at(-1)) { R.t = T.at(-1); R.done = true; }
    while (k < T.length - 2 && T[k + 1] <= R.t) k++;
    const u = clamp((R.t - T[k]) / (T[k + 1] - T[k] || 1), 0, 1);
    R.fighters.length = 0;
    for (const l of list) if (pose(l, k, k + 1, u)) R.fighters.push(l.f);
    while (e < log.length && log[e][0] <= R.t) {
      const [, type, d0] = log[e++], c = { ...d0, replay: true };
      for (const n of ['id', 'from', 'to']) if (n in c) c[n] = rid(c[n]);
      if (c.n !== undefined) c.n += 1e6;
      if (type === 'kill') {
        hidden.add(c.to);
        const f = list.find((l) => l.f.id === c.to)?.f;
        if (c.to === rid(clip.to) && Math.abs(log[e - 1][0] - clip.t) < 0.01) dead = { x: d0.x, y: d0.y + 1, z: d0.z };
        bus.emit('kill', c);
        if (f) f.alive = false;
      } else bus.emit(type, c);
    }
  };

  // Kamera über der Schulter, nach dem Treffer dreht sie sich zum Opfer
  R.view = (dt) => {
    if (!hero) return;
    const v = hero.view, real = dt * lerp(slow, 1, 0.35);
    let y = hero.yaw, p = hero.pitch * 0.8 - 0.05;
    if (yaw === null) { yaw = y; pitch = p; camera.position.set(v.x, v.y + 2, v.z); }
    const focus = dead ?? (R.t > clip.t - 0.8 && prey?.alive ? { x: prey.view.x, y: prey.view.y + 1, z: prey.view.z } : null);
    if (focus) {
      const dx = focus.x - v.x, dy = focus.y - (v.y + 1.9), dz = focus.z - v.z, l = Math.hypot(dx, dz);
      if (l > 1.5) { y = Math.atan2(-dx, -dz); p = clamp(Math.atan2(dy, l + 2), -0.9, 0.9); }
    }
    yaw += wrap(y - yaw) * (1 - Math.exp(-7.5 * real)); pitch = damp(pitch, p, 7, real);
    const cp = Math.cos(pitch), dx = -Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = -Math.cos(yaw) * cp;
    const rx = Math.cos(yaw), rz = -Math.sin(yaw), hx = v.x, hy = v.y + (v.h < M.tall ? 1.15 : 1.65), hz = v.z;
    let ox = -rx * 0.95 - dx * 3.5, oy = 0.42 - dy * 3.5, oz = -rz * 0.95 - dz * 3.5;
    const far = Math.hypot(ox, oy, oz); ox /= far; oy /= far; oz /= far;
    const H = world.ray(hx, hy, hz, ox, oy, oz, far + 0.35);
    const room = H.brush ? Math.max(0.7, H.t - 0.35) : far;
    back = room < back ? room : damp(back, room, 5, dt);
    camera.position.set(hx + ox * back, Math.max(hy + oy * back, (map.water?.y ?? -99) + 0.6), hz + oz * back);
    camera.rotation.set(pitch, yaw, 0);
    fov = damp(fov, slow < 0.6 ? 70 : 92, 6, dt);
    setFov(fov);
  };
  return R;
}

/* ----------------------------------------------------------- Siegerehrung */
// map.podium = { yaw, at: [[x,y,z] erster, zweiter, dritter], far, low, look }: yaw = Blick der Figuren, far = Abstand der Kamera,
// low und look = Höhe von Kamera und Blickpunkt über dem Sieger. Ohne Angabe nehmen wir einen Startpunkt mit freier Sicht.
export function createPodium({ ranking, bus, world, map, camera, setFov, facing, rng = Math.random }) {
  let D = map.podium;
  if (!D) {
    const p = map.spawns?.[0] ?? { x: 0, y: 2, z: 0 }, yaw = facing?.(p) ?? p.yaw ?? 0, c = Math.cos(yaw), n = Math.sin(yaw);
    D = { yaw, at: [[0, 0], [-1.7, 0.6], [1.7, 0.6]].map(([a, b]) => [p.x + c * a + n * b, p.y, p.z - n * a + c * b]) };
  }
  const { yaw, at, far = 5.4, low = 1.5, look = 1.25 } = D, [bx, by, bz] = at[0];
  const side = [Math.cos(yaw), -Math.sin(yaw)], ahead = [-Math.sin(yaw), -Math.cos(yaw)];
  let acc = 0, boom = 0.8, n = 2e6;
  const list = ranking.slice(0, 3).map((r, i) => {
    const [x, y, z] = at[i];
    return { id: 'r:sieger' + i, name: r.name, skin: r.skin, kind: 'replay', cheer: i + 1, alive: true, hp: 100, protect: 0, slot: r.slot ?? 0, ads: 0, w: null, yaw, pitch: 0, s: newState(x, y + 0.02, z), home: [x, z], prev: { x, y, z }, view: { x, y, z, vx: 0, vy: 0, vz: 0, h: M.tall, eye: M.eye } };
  });
  const P = { fighters: list, t: 0 };
  // Der Sieger hüpft, dreht sich und duckt sich wild. Der Zweite duckt sich ab und zu, der Dritte schaut sich um.
  function act(f, i, t) {
    const inp = { f: 0, r: 0, yaw, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false };
    if (i === 0) {
      const p = t % 5.2;
      if (p < 2.1) { inp.jump = true; inp.yaw += clamp((p - 0.7) / 0.62, 0, 1) * Math.PI * 2; }
      else if (p < 3.4) inp.slide = (p * 5.5) % 1 < 0.5;
      else inp.pitch = clamp((p - 3.4) * 3, 0, 1) * clamp((5.2 - p) * 3, 0, 1) * 0.9;
    } else if (i === 1) { const p = (t + 1.1) % 4.4; if (p < 0.9) inp.slide = (p * 4.4) % 1 < 0.5; inp.yaw += Math.sin(t * 0.9) * 0.25; }
    else { inp.yaw += Math.sin(t * 0.7 + 1) * 0.7; inp.pitch = Math.sin(t * 1.1) * 0.12; if (t % 6 > 5.2) inp.jump = true; }
    f.s.vx = (f.home[0] - f.s.x) * 6; f.s.vz = (f.home[1] - f.s.z) * 6; // auf dem Treppchen bleiben
    return inp;
  }
  P.update = (dt) => {
    acc = Math.min(acc + dt, 0.12);
    while (acc >= M.tick) {
      acc -= M.tick; P.t += M.tick;
      list.forEach((f, i) => {
        const inp = act(f, i, P.t);
        f.prev.x = f.s.x; f.prev.y = f.s.y; f.prev.z = f.s.z;
        step(f.s, inp, M.tick, world, (what) => { if (what === 'jump' || what === 'land') bus.emit('move', { id: f.id, what, v: what === 'land' ? 4 : 0, x: f.s.x, y: f.s.y, z: f.s.z, foot: f.s.brush?.foot ?? 'stone', speed: 0, replay: true }); });
        f.yaw += wrap(inp.yaw - f.yaw) * 0.12; f.pitch += (inp.pitch - f.pitch) * 0.12;
      });
    }
    const a = acc / M.tick;
    for (const f of list) {
      const v = f.view, s = f.s, p = f.prev;
      v.x = lerp(p.x, s.x, a); v.y = lerp(p.y, s.y, a); v.z = lerp(p.z, s.z, a); v.vx = v.vz = 0; v.vy = s.vy; v.h = s.h;
    }
    // Feuerwerk hinter dem Treppchen
    if (P.t > boom) {
      boom = P.t + 0.5 + rng() * 0.9; n++;
      const w = (rng() - 0.5) * 34, b = -9 - rng() * 12;
      bus.emit('boom', { id: list[0]?.id, slot: 3, n, x: bx + side[0] * w + ahead[0] * b, y: by + 11 + rng() * 9, z: bz + side[1] * w + ahead[1] * b, r: 5, nx: 0, ny: 1, nz: 0, foot: null, replay: true });
    }
  };
  P.view = (dt, framed) => { // framed: Die Bildmitte liegt schon neben der Endtafel
    const a = yaw + Math.sin(P.t * 0.32 + 0.5) * 0.42, dx = -Math.sin(a), dz = -Math.cos(a);
    const H = world.ray(bx, by + 1.6, bz, dx, 0, dz, far + 0.4), r = H.brush ? Math.max(2.4, H.t - 0.4) : far;
    camera.position.set(bx + dx * r, by + low + Math.sin(P.t * 0.21) * 0.3, bz + dz * r);
    camera.lookAt(bx, by + look, bz);
    if (!framed) camera.rotateY(0.25); // die Sieger stehen rechts im Bild, links ist Platz für die Endtafel
    setFov(78);
  };
  return P;
}
