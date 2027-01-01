// Die Show nach der Runde: erst der „Kill der Runde“ als Wiederholung mit Zeitlupe, dann die Siegerehrung.
// Hier wird nichts gezeichnet. Beide liefern nur Kämpfer (fighters) und Kamera, den Rest machen die normalen Module.
// Wiederholte Ereignisse gehen noch einmal über den Bus, mit replay: true und Ids, die mit 'r:' anfangen.
import { M, newState, step } from './move.js';
import { clamp, damp, lerp, wrap } from './math.js';

const SECONDS = 9, RATE = 1 / 62, N = Math.ceil(SECONDS * 62), SLOTS = 16, W = 21, F = 14; // W Zahlen je Kämpfer und Bild, F fürs Eilpaket
const KEEP = new Set(['shot', 'boom', 'hit', 'swing', 'reload', 'switch', 'move', 'kill', 'splash', 'potato']);
const RUNUP = 4.4, AFTER = 1.2, FAR = 25;
const STATE = ['wait', 'free', 'held'];
const leap = (dx, dy, dz, dt) => Math.hypot(dx, dy, dz) > 2.5 + 42 * dt; // so weit kommt niemand aus eigener Kraft: Das war ein Einstieg

/* --------------------------------------------------------------- Aufnahme */
export function createRecorder({ bus, G }) {
  const ring = new Float32Array(N * SLOTS * W), cargo = new Float32Array(N * F), times = new Float64Array(N).fill(-1);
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
    sample(t, cast = G().fighters) {
      if (!on || t - last < RATE) return;
      last = t;
      const row = head * SLOTS * W;
      ring.fill(0, row, row + SLOTS * W);
      for (const f of cast) {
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
      const { parcel: P, goal: Z, potatoes: Q } = G().mode ?? {};
      if (P) cargo.set([STATE.indexOf(P.state), place.get(P.by) ?? -1, P.x, P.y, P.z, P.vy, P.left, +P.hot, +P.rest, +Z.on, Z.x, Z.y, Z.z, Z.r], head * F);
      if (Q) cargo.set([0, 1].flatMap((i) => [place.get(Q[i]?.by) ?? -1, Q[i]?.left ?? 0, Q[i]?.total ?? 1]), head * F);
      times[head] = t;
      head = (head + 1) % N;
      if (log.length > 400 && log[0][0] < t - SECONDS - 2) log = log.filter((e) => e[0] > t - SECONDS); // nur alle zwei Sekunden aufräumen, sonst entsteht in jedem Bild eine neue Liste
      if (want && t > want.t + AFTER) keep();
    },
    start() { on = true; head = 0; last = -9; times.fill(-1); log = []; kills = []; want = best = null; place.clear(); who.length = 0; },
    stop() {
      // Der Abpfiff kam mit dem Kill oder kurz danach: Dann fehlt das Danach
      if (on && want && G()?.match.phase === 'end') runOut(want.t + AFTER);
      on = false; if (want) keep(); return best;
    },
  };
  // Alle laufen mit ihrer letzten Eingabe weiter, bis das Danach im Kasten ist. Das echte Spiel merkt davon nichts.
  function runOut(end) {
    // Beim Abpfiff mitten im Tick waren manche schon dran. Die anderen online tragen die Uhr des Servers, die geht uns nichts an.
    const g = G(), now = Math.max(...g.fighters.map((f) => (f.kind === 'net' ? 0 : f.s.time)));
    const cast = g.fighters.map((f) => ({ ...f, s: { ...f.s }, view: { ...f.view }, inp: f.inp && { ...f.inp, jumpTap: false, hookTap: false } }));
    for (let i = 0, t = g.time; t < end + RATE; t = g.time + ++i * M.tick) {
      for (const f of cast) {
        const s = f.s, v = f.view;
        if (!f.alive || !f.inp || f.kind === 'net') continue;
        while (s.time < now + (i - 0.5) * M.tick) step(s, f.inp, M.tick, g.world);
        v.x = s.x; v.y = s.y; v.z = s.z; v.vx = s.vx; v.vy = s.vy; v.vz = s.vz; v.h = s.h;
        if (s.y < g.map.killY) f.alive = false;
      }
      R.sample(t, cast);
    }
  }
  function keep() {
    const w = want, a = Math.max(w.from, last - SECONDS + 0.1), rows = [], T = [], me = place.get(w.by) * W;
    want = null;
    for (let i = 0; i < N; i++) {
      const k = (head + i) % N;
      if (times[k] >= a && times[k] <= w.t + AFTER + RATE) { T.push(times[k]); rows.push(k); }
    }
    // Los geht es mit dem letzten Einstieg des Helden. Davor lag er in Trümmern oder stand ganz woanders.
    const at = (i, n) => ring[rows[i] * SLOTS * W + me + n], lives = (i) => at(i, 0) === 1;
    let i = Math.max(0, T.findLastIndex((t) => t <= w.t));
    while (i > 0 && !lives(i)) i--; // seine Rakete war noch unterwegs, er selbst schon weg
    if (!lives(i)) return;
    while (i > 0 && lives(i - 1) && !leap(at(i, 1) - at(i - 1, 1), at(i, 2) - at(i - 1, 2), at(i, 3) - at(i - 1, 3), T[i] - T[i - 1])) i--;
    T.splice(0, i); rows.splice(0, i);
    if (T.length <= 20) return;
    const cut = (from, n) => { const A = new Float32Array(rows.length * n); rows.forEach((k, j) => A.set(from.subarray(k * n, k * n + n), j * n)); return A; };
    best = { ...w, T, D: cut(ring, SLOTS * W), C: G()?.mode?.parcel || G()?.mode?.potatoes ? cut(cargo, F) : null, hot: !!G()?.mode?.potatoes, who: who.map((x) => x && { ...x }), log: log.filter((e) => e[0] >= T[0] && e[0] <= T.at(-1)) };
  }
  bus.on('*', (d, type) => {
    if (!on || d?.replay || !KEEP.has(type)) return;
    const g = G(), t = g?.time ?? 0;
    log.push([t, type, d]);
    if (type !== 'kill') return;
    kills = kills.filter((k) => t - k.t < 5.5 && k.by !== d.to); // wer selbst fällt, fängt neu an zu zählen
    if (!d.from || d.from === d.to) return;
    // Je mehr Stilpunkte und je schneller hintereinander, desto besser. Menschen gehen vor Bots.
    const chain = kills.filter((k) => k.by === d.from);
    kills.push({ t, by: d.from });
    const k = g.byId.get(d.from), bare = !k?.alive || t - k.spawnT < 1.5; // eben erst eingestiegen oder schon selbst erledigt: kaum etwas zu sehen
    const pass = d.tags?.includes('potato') ? log.findLast((e) => e[1] === 'potato' && e[2].what === 'pass' && e[2].to === d.to)?.[0] ?? t : t; // je knapper vor dem Knall untergejubelt, desto besser
    const value = (d.points + (pass < t ? 400 * clamp(1 - (t - pass) / 5, 0, 1) : 0) + chain.length * 130 + (k?.kind !== 'bot' && !k?.bot ? 70 : 0)) * (bare ? 0.5 : 1);
    if (value < (want?.value ?? best?.value ?? 0)) return;
    if (want && want.by !== d.from) keep();
    want = { t, by: d.from, to: d.to, value, tags: d.tags, points: d.points, count: chain.length + 1, from: Math.min(t - RUNUP, (chain[0]?.t ?? t) - 2.4, pass - 2.4) };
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
  const R = { fighters: [], done: false, hero, t: T[0], clip, get pace() { return slow; } }; // pace = so schnell vergeht die Zeit in der Welt, 1 = normal
  let k = 0, e = 0, slow = 1, dead = null;
  const hidden = new Set();
  const end = log.find(([t, type, d]) => type === 'kill' && d.to === clip.to && Math.abs(t - clip.t) < 0.01)?.[2]; // der entscheidende Treffer

  // Eilpaket: R.G sieht für js/parcel.js aus wie eine laufende Runde
  const P = { state: 'wait', by: null, x: 0, y: 0, z: 0, vy: 0, left: 0, hot: false, rest: false }, Z = { on: false, x: 0, y: 0, z: 0, r: 1 };
  const Q = clip.hot && [0, 1].map(() => ({ by: null, left: 0, total: 1 })); // Heiße Kartoffel: dasselbe für js/potato.js
  R.G = clip.C && { mode: Q ? { potatoes: Q } : { parcel: P, goal: Z }, byId: new Map(list.map(({ f }) => [f.id, f])) };
  function carry(a, b, u) {
    if (Q) return Q.forEach((P, i) => { const C = clip.C, p = a * F + i * 3, q = b * F + i * 3; P.by = C[p] < 0 ? null : rid(clip.who[C[p]]?.id); P.total = C[p + 2]; P.left = lerp(C[p + 1], C[p] === C[q] ? C[q + 1] : C[p + 1], u); });
    const C = clip.C, p = a * F, q = b * F, L = (n) => lerp(C[p + n], C[q + n], m);
    const m = C[p] === C[q] && C[p + 1] === C[q + 1] && !leap(C[q + 2] - C[p + 2], C[q + 3] - C[p + 3], C[q + 4] - C[p + 4], T[b] - T[a]) ? u : 0;
    P.state = STATE[C[p]]; P.by = C[p] === 2 ? rid(clip.who[C[p + 1]]?.id) : null;
    P.x = L(2); P.y = L(3); P.z = L(4); P.vy = L(5); P.left = L(6); P.hot = !!C[p + 7]; P.rest = !!C[p + 8];
    Z.on = !!C[p + 9]; Z.x = C[p + 10]; Z.y = C[p + 11]; Z.z = C[p + 12]; Z.r = C[p + 13];
  }

  function pose({ at, f }, a, b, u) {
    const p = a * SLOTS * W + at * W, q = b * SLOTS * W + at * W, s = f.s, v = f.view;
    const state = D[p];
    f.alive = state === 1 && !hidden.has(f.id);
    if (state !== 1) hidden.delete(f.id);
    if (!f.alive) return state !== 0;
    const m = D[q] !== 1 || leap(D[q + 1] - D[p + 1], D[q + 2] - D[p + 2], D[q + 3] - D[p + 3], T[b] - T[a]) ? 0 : u;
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
    // Zeitlupe um den entscheidenden Treffer, beim Fernschuss etwas früher: So lange fliegt die Kamera
    const d = R.t - clip.t, near = d > (ride ? -0.36 : -0.2) && d < 0.22;
    slow = damp(slow, near ? 0.26 : 1, near ? 18 : 6, dt);
    R.t += dt * slow;
    if (R.t >= T.at(-1)) { R.t = T.at(-1); R.done = true; }
    while (k < T.length - 2 && T[k + 1] <= R.t) k++;
    const u = clamp((R.t - T[k]) / (T[k + 1] - T[k] || 1), 0, 1);
    R.fighters.length = 0;
    for (const l of list) if (pose(l, k, k + 1, u)) R.fighters.push(l.f);
    if (R.G) carry(k, k + 1, u);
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

  /* Kamera */
  // Ein kleiner Kasten fährt von a nach b: 1 = freie Bahn. Ein Strahl allein streift an Wänden entlang, und dann schaut sie hindurch.
  const free = (ax, ay, az, bx, by, bz) => { const H = world.box(ax, ay - 0.2, az, bx - ax, by - ay, bz - az, 0.22, 0.4); return H.brush ? H.t : 1; };
  const ORBIT = [0, 0.5, -0.5, 1, -1, 1.6, -1.6]; // so weit weicht sie um den Helden herum aus, wenn hinter ihm eine Wand ist
  let yaw = null, pitch = 0, back = 3.6, fov = 92, orb = 0, orbTo = 0, wide = 0.95, cutIn = null, lookY = 0, lookP = 0, aim = 0;
  const O = { x: 0, y: 0, z: 0 }, C = { x: 0, y: 0, z: 0 }, L = { x: 0, y: 0, z: 0 }, V = { x: 0, y: 0, z: 0 }; // Versatz zum Kopf, Ort, Blickpunkt und Tempo der Kamera
  const offset = (o, y = yaw, p = pitch, w = wide) => {
    const a = y + o, cp = Math.cos(p);
    O.x = Math.sin(a) * cp * 3.5 - Math.cos(a) * w; O.y = 0.42 - Math.sin(p) * 3.5; O.z = Math.cos(a) * cp * 3.5 + Math.sin(a) * w;
    return O;
  };
  // Der beste Platz hinter dem Kopf h: viel Luft, wenig Umweg, und zum Ziel b freie Sicht, auch am Helden vorbei
  function pick(hx, hy, hz, now, b, ...how) {
    let top = -9, best = now;
    for (const o of ORBIT) {
      offset(o, ...how);
      const t = free(hx, hy, hz, hx + O.x, hy + O.y, hz + O.z), px = hx + O.x * t, py = hy + O.y * t, pz = hz + O.z * t;
      let q = t - Math.abs(o) * 0.2 - Math.abs(o - now) * 0.12;
      if (b) {
        const ux = b.x - px, uz = b.z - pz, m = Math.hypot(ux, uz) || 1;
        if (Math.abs((hx - px) * uz - (hz - pz) * ux) / m > 0.6 && world.sees(px, py, pz, b.x, b.y, b.z)) q += 1;
      }
      if (q > top) { top = q; best = o; }
    }
    return best;
  }
  // So stehen beide beim Treffer. Den Platz dafür nimmt die Kamera schon vorher ein, dann muss sie in der Zeitlupe nicht mehr um den Helden herum.
  const A = (() => { const i = Math.max(0, T.findLastIndex((t) => t <= clip.t)) * SLOTS * W + (list.find((l) => l.f === hero)?.at ?? 0) * W; return { x: D[i + 1], y: D[i + 2], z: D[i + 3], h: D[i + 9] || M.tall }; })();
  const B = end && { x: end.x, y: end.y + 1, z: end.z };
  const orbHit = B && pick(A.x, A.y + A.h - 0.3, A.z, 0, B, Math.atan2(A.x - B.x, A.z - B.z), clamp(Math.atan2(B.y - A.y - 1.9, Math.hypot(B.x - A.x, B.z - A.z) + 2), -0.9, 0.9), 1.4);
  // Fernschuss: ein freier Platz ein paar Meter vor dem Opfer, an der Schusslinie. Dort wartet die Kamera auf den Einschlag.
  const ride = (() => {
    if (!B || !hero) return null;
    const ax = A.x, ay = A.y + 1.5, az = A.z, { x, y, z } = B, l = Math.hypot(x - ax, y - ay, z - az);
    if (l < FAR) return null;
    const ux = (x - ax) / l, uy = (y - ay) / l, uz = (z - az) / l, h = Math.hypot(ux, uz) || 1;
    let best = null, top = -9;
    for (const [side, up] of [[1.3, 0.5], [-1.3, 0.5], [0.4, 1.3], [2.6, 0.8], [-2.6, 0.8]]) {
      const px = x - ux * 5 - uz / h * side, py = y - uy * 5 + up, pz = z - uz * 5 + ux / h * side, t = free(x, y, z, px, py, pz) * 0.98;
      const E = { x: x + (px - x) * t, y: y + (py - y) * t, z: z + (pz - z) * t }, v = t + (world.sees(ax, ay, az, E.x, E.y, E.z) ? 0.4 : 0) - Math.abs(side) * 0.03;
      if (v > top) { top = v; best = E; }
    }
    return best;
  })();

  R.view = (dt) => {
    if (!hero) return;
    const v = hero.view, d = R.t - clip.t, real = dt * lerp(slow, 1, 0.35), hx = v.x, hy = v.y + v.h - 0.3, hz = v.z;
    let y = hero.yaw, p = hero.pitch * 0.8 - 0.05;
    const cut = yaw === null;
    if (cut) { yaw = y; pitch = p; }
    // Kurz vor dem Treffer dreht sie sich zum Opfer und rückt zur Seite, damit der Held nicht davor steht
    const focus = dead ?? (d > -0.8 && prey?.alive ? { x: prey.view.x, y: prey.view.y + 1, z: prey.view.z } : null);
    if (focus) {
      const dx = focus.x - v.x, dy = focus.y - (v.y + 1.9), dz = focus.z - v.z, l = Math.hypot(dx, dz);
      if (l > 1.5) { y = Math.atan2(-dx, -dz); p = clamp(Math.atan2(dy, l + 2), -0.9, 0.9); }
    }
    yaw += wrap(y - yaw) * (1 - Math.exp(-7.5 * real)); pitch = damp(pitch, p, 7, real);
    wide = damp(wide, focus ? 1.4 : 0.95, 5, real);
    orbTo = B && d > -1.5 ? orbHit : pick(hx, hy, hz, orbTo, null);
    orb = cut ? orbTo : damp(orb, orbTo, 4, dt);
    offset(orb);
    const far = Math.hypot(O.x, O.y, O.z), room = Math.max(0.5, free(hx, hy, hz, hx + O.x, hy + O.y, hz + O.z) * far);
    back = cut || room < back ? room : damp(back, room, 5, dt);
    C.x = hx + O.x / far * back; C.y = Math.max(hy + O.y / far * back, (map.water?.y ?? -99) + 0.6); C.z = hz + O.z / far * back;
    // Geradeaus wie der Held. Steht sie seitlich, schaut sie auf einen Punkt kurz vor ihm: So bleiben beide im Bild.
    const k0 = Math.max(0, 1 - Math.abs(orb) / 0.6), ahead = 4 + 46 * k0 * k0, cp = Math.cos(pitch);
    L.x = hx - Math.sin(yaw) * cp * ahead; L.y = hy + 0.42 * k0 + Math.sin(pitch) * ahead; L.z = hz - Math.cos(yaw) * cp * ahead;
    let zoom = d > -0.2 && focus ? clamp(Math.atan(9.5 / Math.hypot(focus.x - C.x, focus.y - C.y, focus.z - C.z)) * 114.6, 48, 72) : 92;
    if (ride && d > -0.34) {
      cutIn ??= free(C.x, C.y, C.z, ride.x, ride.y, ride.z) < 0.98; // steht etwas im Weg, wird geschnitten statt geflogen
      const u = cutIn ? +(d > -0.2) : clamp((d + 0.34) / 0.28, 0, 1), w = u * u * (3 - 2 * u), g = focus ?? B;
      for (const n of ['x', 'y', 'z']) { C[n] = lerp(C[n], ride[n], w); L[n] = lerp(L[n], g[n], w); }
      if (w > 0.3) zoom = 64;
      if (cutIn && u) fov = zoom;
    }
    // Nach dem Treffer lässt sie den Helden laufen, rollt aus und schaut dem Opfer nach
    const c = camera.position, late = d >= 0 && !cut && !ride;
    for (const n of ['x', 'y', 'z']) { if (late) { C[n] = c[n] + V[n] * dt; V[n] *= Math.exp(-6 * dt); } else V[n] = cut || !dt ? 0 : (C[n] - c[n]) / dt; }
    if (late) { const t = free(c.x, c.y, c.z, C.x, C.y, C.z); for (const n of ['x', 'y', 'z']) C[n] = lerp(c[n], C[n], t); }
    const to = (x, y, z) => [Math.atan2(C.x - x, C.z - z), Math.atan2(y - C.y, Math.hypot(x - C.x, z - C.z))];
    let [gy, gp] = to(L.x, L.y, L.z);
    aim = damp(aim, focus ? 1 : 0, 5, real);
    if (focus) { // Das Opfer gehört ins Bild, der Held daneben, soweit er noch hineinpasst
      const [fy, fp] = to(focus.x, focus.y, focus.z), [ny, np] = to(hx, hy, hz), most = late || cutIn !== null ? 0 : fov * 0.0035; // 0,4 halbe Bildbreiten
      gy += wrap(fy + clamp(wrap(ny - fy) / 2, -most, most) - gy) * aim; gp += (fp + clamp((np - fp) / 2, -most / 2, most / 2) - gp) * aim;
    }
    const soft = late ? 1 - Math.exp(-3.5 * real) : 1;
    lookY += wrap(gy - lookY) * soft; lookP += (gp - lookP) * soft;
    c.set(C.x, C.y, C.z);
    camera.rotation.set(lookP, lookY, 0);
    fov = damp(fov, zoom, 6, dt);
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
  let acc = 0, boom = 0.5, n = 2e6 + 6; // die Jahreszahl zuerst
  const last = []; // wo im Bild die letzten beiden Schalen stehen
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
    if (P.t > boom) { boom = P.t + 0.45 + rng() * 0.8; rocket(); }
  };
  // Hier steht die Kamera zur Zeit t: Sie schwenkt langsam vor dem Treppchen hin und her
  const seat = (t) => {
    const a = yaw + Math.sin(t * 0.32 + 0.5) * 0.42, dx = -Math.sin(a), dz = -Math.cos(a);
    const H = world.ray(bx, by + 1.6, bz, dx, 0, dz, far + 0.4), r = H.brush ? Math.max(2.4, H.t - 0.4) : far;
    return [bx + dx * r, by + low + Math.sin(t * 0.21) * 0.3, bz + dz * r];
  };
  const reach = (x, y, z, dx, dy, dz, max) => { // so weit ist die Sicht frei, unsichtbare Grenzen der Karte zählen nicht
    for (let t = 0; t < max;) { const H = world.ray(x + dx * t, y + dy * t, z + dz * t, dx, dy, dz, max - t); if (!H.brush) return max; if (!H.brush.clip) return t + H.t; t += H.t + 0.02; }
    return max;
  };
  // Feuerwerk dort, wo die Kamera am meisten davon sieht: Endtafel, Container und Dächer verdecken den größten Teil des Himmels.
  // Eine Schale ist fast 20 m groß, also weit weg damit. Aufsteigen lässt sie das Waffenmodul (SKY in modules/weapons/timing.js), hier kommt nur der Knall.
  function rocket() {
    const [cx, cy, cz] = seat(P.t + 1.6), V = camera.view?.enabled ? camera.view : null, up = Math.tan(camera.fov * Math.PI / 360), wide = up * camera.aspect; // 1,6 s später steht die Schale in voller Größe
    const mx = V ? -2 * V.offsetX / V.fullWidth : 0, my = V ? 2 * V.offsetY / V.fullHeight : 0, x0 = Math.max(-1, 2 * mx - 1), y0 = Math.max(-1, 2 * my - 1); // Mitte und Rand der freien Fläche im Bild, jeweils -1 bis 1
    let fx = bx - cx, fy = by + look - cy, fz = bz - cz; const l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
    const h = Math.hypot(fx, fz) || 1, rx = -fz / h, rz = fx / h, ux = -fy * rz, uy = h, uz = fy * rx; // rechts und oben im Bild
    let best = null, top = 0;
    for (let i = 0; i < 48 && top < 13 && (i < 36 || !best); i++) {
      const sx = lerp(x0, 1, rng()), sy = lerp(y0, 1, rng());
      let open = 0, d = i < 36 ? 42 + i * 0.9 : 16 + rng() * 26; // je enger, desto weiter weg, ganz ohne Himmel dicht davor
      if (i > 17 && top < 9) { // Hängt überall eine Wand (Kinderzimmer), dann eben davor
        const p = (sx - mx) * wide, q = (sy - my) * up, x = fx + rx * p + ux * q, y = fy + uy * q, z = fz + rz * p + uz * q, m = Math.hypot(x, y, z), s = reach(cx, cy, cz, x / m, y / m, z / m, (d + 10) * m) / m - 10;
        if (s < 16) continue; d = Math.min(d, s);
      }
      for (let k = 0; k < 13; k++) { // Mitte, vier Punkte innen, acht am Rand der Schale
        const w = k * Math.PI / (k < 5 ? 2 : 4), e = k ? k < 5 ? 5 : 9.5 : 0, p = (sx - mx) * wide * d + Math.cos(w) * e, q = (sy - my) * up * d + Math.sin(w) * e, X = p / (wide * d) + mx, Y = q / (up * d) + my;
        const x = fx * d + rx * p + ux * q, y = fy * d + uy * q, z = fz * d + rz * p + uz * q, m = Math.hypot(x, y, z);
        if (X > x0 && X < 1 && Y > y0 && Y < 1 && reach(cx, cy, cz, x / m, y / m, z / m, m) >= m) open++; else if (!k) break;
        if (!k) { O.x = cx + x; O.y = cy + y; O.z = cz + z; }
      }
      if (open) for (const [a, b] of last) open -= 5 * clamp(1.4 - Math.hypot(sx - a, sy - b) * 2.4, 0, 1); // nicht auf die letzten beiden
      if (open > top) { top = open; best = { ...O, at: [sx, sy] }; }
    }
    if (!best) return;
    last.push(best.at); if (last.length > 2) last.shift();
    bus.emit('boom', { id: 'r:feuerwerk', slot: 3, n: ++n, x: best.x, y: best.y, z: best.z, r: 5, nx: 0, ny: 1, nz: 0, foot: null, replay: true });
  }
  const O = { x: 0, y: 0, z: 0 };
  P.view = (dt, framed) => { // framed: Die Bildmitte liegt schon neben der Endtafel
    camera.position.set(...seat(P.t));
    camera.lookAt(bx, by + look, bz);
    if (!framed) camera.rotateY(0.25); // die Sieger stehen rechts im Bild, links ist Platz für die Endtafel
    setFov(78);
  };
  return P;
}
