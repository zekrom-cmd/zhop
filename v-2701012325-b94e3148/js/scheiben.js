// Scheibenjagd: allein gegen die Uhr, 20 Zielscheiben, eine nach der anderen. Hier stehen Plätze und Regeln, ohne DOM und three, das Bild macht js/scheiben-bild.js.
// Eine Scheibe ist kein Kämpfer, die Waffen wissen nichts von ihr. Ob sie getroffen ist, rechnen wir aus den Ereignissen shot, boom und swing nach.
import { M, speedOf } from './move.js';
import { trick } from './flow.js';
import { clamp } from './math.js';
import { keep } from './ghost.js';

// r, bull: Halbmesser der Scheibe und der Mitte. near, far: aus dieser Entfernung muss sie zu sehen sein. way: Weg von einer Scheibe zur nächsten in m.
// fast: ab diesem Tempo (m/s) zählt der Schuss als schnell. air, mid: Gutschrift in s. splash: so weit reicht der Knall einer Rakete, reach: die Rohrzange. back: Pause nach einem Sturz.
export const DISC = { n: 20, split: 5, r: 0.55, bull: 0.15, near: 8, far: 45, way: [20, 60], fast: 45 / 3.6, air: 0.3, mid: 0.2, splash: 3, reach: 3, swing: 0.2, back: 0.4 };
export const MEDALS = [{ id: 'gold', name: 'Gold' }, { id: 'silber', name: 'Silber' }, { id: 'bronze', name: 'Bronze' }];
const PACE = { v: 11, each: 1, silber: 1.5 }; // siehe times()
const KEY = 'hops-scheiben:', STORE = keep(() => localStorage), cm = (v) => Math.round(v * 100) / 100, sq = (x, y, z) => Math.sqrt(x * x + y * y + z * z); // Math.hypot rundet je nach Browser anders

/* ----------------------------------------------------------------- Plätze */
// Fester Zufall aus einem Text, dieselbe Rechnung wie dice in js/tour.js, nur ohne dass die ganze Tagestour mitlädt
function dice(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Wo man stehen kann und wie weit es von dort überallhin ist. Das weiß das Wegenetz der Bots (nur der Teil, aus dem man auch wieder wegkommt), ohne Netz bleiben die Startpunkte.
export function standsOf(map, nav) {
  if (!nav?.home?.length) { const P = map.spawns; return { P, ways: (a) => P.map((p) => sq(p.x - P[a].x, p.y - P[a].y, p.z - P[a].z)) }; }
  const all = Array.from(nav.nodes, (c) => ({ x: nav.X(c), y: nav.y[c], z: nav.Z(c) })), at = new Int32Array(all.length).fill(-1), memo = new Map(), CLIMB = 2, TRICK = 5;
  nav.home.forEach((n, i) => { at[n] = i; });
  const P = Array.from(nav.home, (n) => all[n]), far = (a, b) => sq(all[a].x - all[b].x, all[a].y - all[b].y, all[a].z - all[b].z);
  const from = new Int32Array(P.length + 1), to = [], len = [];
  nav.home.forEach((n, i) => { for (const e of nav.edges[n]) if (e.kind !== TRICK && at[e.b] >= 0) { to.push(at[e.b]); len.push(far(n, e.b) + (e.kind === CLIMB ? e.own * 11 : 0)); } from[i + 1] = to.length; }); // Hochziehen kostet so viel Zeit wie rund acht Meter Lauf
  // Kürzeste Wege in Metern. Bei so kleinen Netzen schlägt eine einfache Warteschlange jeden Heap
  const T = Int32Array.from(to), L = Float64Array.from(len), N = P.length, ring = new Int32Array(N), waits = new Uint8Array(N);
  const ways = (a) => {
    let D = memo.get(a); if (D) return D;
    memo.set(a, D = new Float64Array(N).fill(1e9)); D[a] = 0; ring[0] = a; waits[a] = 1;
    for (let q = 0, n = 1; n; q = (q + 1) % N, n--) {
      const i = ring[q], d = D[i]; waits[i] = 0;
      for (let e = from[i]; e < from[i + 1]; e++) { const b = T[e], v = d + L[e]; if (v < D[b]) { D[b] = v; if (!waits[b]) { waits[b] = 1; ring[(q + n) % N] = b; n++; } } }
    }
    return D;
  };
  return { P, ways };
}

const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1], [Math.SQRT1_2, Math.SQRT1_2], [-Math.SQRT1_2, Math.SQRT1_2], [-Math.SQRT1_2, -Math.SQRT1_2], [Math.SQRT1_2, -Math.SQRT1_2]];
const ARM = 0.8, POST = 1.15; // so weit steht sie von der Wand ab und über dem Dach, sie dreht sich ja zum Spieler
const free = (world, x, y, z, r, up = r) => !world.solid(x, y - r, z, r, r + up);
const KINDS = {
  // An der Wand, am Kranbein, am Container: vom Stehplatz aus zur Seite schauen
  wand(r, p, world) {
    const [dx, dz] = SIDES[Math.floor(r() * 8)], y = p.y + 1.6 + r() * 4.4, H = world.ray(p.x, y, p.z, dx, 0, dz, 16, true);
    if (!H.brush || H.brush.clip || H.brush.air || Math.abs(H.ny) > 0.05) return null;
    const l = sq(H.nx, 0, H.nz), nx = H.nx / l, nz = H.nz / l, x = p.x + dx * H.t + nx * ARM, z = p.z + dz * H.t + nz * ARM;
    return free(world, x, y, z, 0.6) ? { x, y, z, nx, nz } : null;
  },
  // Auf einem Dach, einer Kiste, einem Ausleger: von oben draufschauen
  dach(r, p, world, map) {
    const x = p.x + (r() - 0.5) * 22, z = p.z + (r() - 0.5) * 22, top = map.max?.[1] ?? 20, H = world.ray(x, top + 6, z, 0, -1, 0, 80, true), y = top + 6 - H.t;
    if (!H.brush || H.brush.clip || H.brush.air || H.ny < 0.97 || y < p.y + 1.8 || y > p.y + 13) return null;
    return free(world, x, y + POST, z, 0.6) ? { x, y: y + POST, z, nx: 0, nz: 0 } : null;
  },
  ballon(r, p, world) {
    const x = p.x + (r() - 0.5) * 18, y = p.y + 3.2 + r() * 5.5, z = p.z + (r() - 0.5) * 18;
    return free(world, x, y, z, 1, 2.6) ? { x, y, z, nx: 0, nz: 0 } : null;
  },
};
const MIX = ['wand', 'dach', 'wand', 'ballon', 'wand', 'dach', 'ballon'], POOL = 120, TRIES = 9, SEEN = 0.15, LEAD = 14;

// Von diesem Platz aus ist sie nicht nur haarscharf an einer Kante vorbei zu sehen: 20 cm links, rechts, drüber und drunter sind auch frei
const clear = (world, p, c) => { const dx = c.x - p.x, dz = c.z - p.z, l = Math.hypot(dx, dz) || 1; return [[0.2, 0], [-0.2, 0], [0, 0.2], [0, -0.2]].every(([q, v]) => world.sees(p.x, p.y + M.eye, p.z, c.x - dz / l * q, c.y + v, c.z + dx / l * q)); };

// Für jeden Platz im Topf: von wo man die Scheibe sieht (seen, 8 bis 45 m) und wo man ihr am nächsten kommt (foot)
function pool(map, world, P, r) {
  const list = []; let dud = 0;
  for (let i = 0; i < 4000 && list.length < POOL; i++) {
    const kind = MIX[(list.length + Math.floor(dud++ / 60)) % MIX.length], c = KINDS[kind](r, P[Math.floor(r() * P.length)], world, map); // 60 Nieten: Für diese Art ist hier kein Platz
    if (!c) continue;
    c.x = cm(c.x); c.y = cm(c.y); c.z = cm(c.z); c.kind = kind;
    if (list.some((o) => sq(o.x - c.x, o.y - c.y, o.z - c.z) < 5)) continue;
    // Von fast überall zu sehen heißt: Man bleibt stehen und schießt nur. Von drei Plätzen heißt: Man sucht sie ewig. Ein Viertel der Plätze sagt meistens schon, was wird
    let foot = -1, close = 1e9; const seen = [], most = P.length > 200 ? P.length * SEEN : 1e9;
    for (let q = 0; q < 4 && seen.length <= (q === 1 ? most * 0.3 : most); q++) for (let k = q; k < P.length; k += 4) {
      const p = P[k], d = sq(p.x - c.x, p.y + M.eye - c.y, p.z - c.z);
      if (d > DISC.far || (d < DISC.near && d >= close) || !world.sees(p.x, p.y + M.eye, p.z, c.x, c.y, c.z)) continue;
      if (d < close && clear(world, p, c)) { close = d; foot = k; }
      if (d >= DISC.near) seen.push(k);
    }
    if (seen.length < Math.min(12, P.length / 4) || seen.length > most) continue;
    list.push(Object.assign(c, { foot, seen })); dud = 0;
  }
  return list;
}

// Reihe auf: Von der letzten Scheibe 20 bis 60 m Weg, möglichst dorthin, wo noch keine war, mit Höhenunterschied und ohne Kehrtwende.
// Wo man die letzte getroffen hat (shot), soll die nächste noch nicht zu sehen sein: Erst nach LEAD Metern kommt sie um die Ecke. Sonst steht man nur da und schießt.
function chain(S, list, r, start) {
  const out = [], lead = [], used = new Set(); let at = start, shot = start, dx = 0, dz = 0, sum = 0;
  while (out.length < DISC.n) {
    const D = S.ways(at), W = S.ways(shot), a = S.P[at], rare = out.length < DISC.n - 5 ? [] : Object.keys(KINDS).filter((k) => !out.some((o) => o.kind === k)); let best = null, top = -1e9, spot = 0, ahead = 0; // rare: Arten, die bis kurz vor Schluss noch fehlen
    for (const c of list) {
      if (used.has(c)) continue;
      const way = D[c.foot], b = S.P[c.foot], l = sq(b.x - a.x, 0, b.z - a.z) || 1;
      let q = c.seen[0], gap = 30; for (const k of c.seen) if (W[k] < W[q]) q = k;
      for (const o of out) gap = Math.min(gap, sq(o.x - c.x, o.y - c.y, o.z - c.z));
      let v = r() * 9 + gap + Math.min(9, Math.abs(b.y - a.y) * 1.6) + 6 * ((b.x - a.x) * dx + (b.z - a.z) * dz) / l - Math.max(0, LEAD - W[q]) * 4 - Math.abs(way - 34) * 0.35 - (out.at(-1)?.kind === c.kind ? 4 : 0) + (rare.includes(c.kind) ? 60 : 0);
      if (way < DISC.way[0] || way > DISC.way[1]) v -= 200 + Math.min(200, Math.abs(way - 40));
      if (v > top) { top = v; best = c; spot = q; ahead = W[q]; }
    }
    const b = S.P[best.foot], l = sq(b.x - a.x, 0, b.z - a.z) || 1;
    dx = (b.x - a.x) / l; dz = (b.z - a.z) / l; sum += top; at = best.foot; shot = spot;
    used.add(best); out.push(best); lead.push(ahead);
  }
  return { out, sum, lead };
}

// Kürzester Weg, auf dem man alle Scheiben der Reihe nach zu sehen bekommt. Daraus kommen die Zeiten für die Medaillen
function shortest(S, start, list) {
  let cost = new Map([[start, 0]]);
  for (const c of list) {
    const next = new Map();
    for (const [a, v] of cost) { const D = S.ways(a); for (const k of c.seen) { const d = v + D[k]; if (d < (next.get(k) ?? 1e9)) next.set(k, d); } }
    cost = new Map([...next].sort((p, q) => p[1] - q[1]).slice(0, 12)); // die zwölf besten Plätze reichen, sonst dauert es Sekunden
  }
  return Math.min(...cost.values());
}

// Blick zur Scheibe, aber nicht mit der Nase an der Wand: notfalls bis zu 80 Grad daneben, wo Platz ist
function gaze(world, p, T) {
  const a = Math.atan2(p.x - T.x, p.z - T.z), free = (k) => world.ray(p.x, p.y + 1.3, p.z, -Math.sin(a + k * 0.35), 0, -Math.cos(a + k * 0.35), 8).t > 7;
  return a + 0.35 * ([0, 1, -1, 2, -2, 3, -3, 4, -4].find(free) ?? 0);
}

// -> { start: { x,y,z,yaw }, list: [{ x,y,z, kind: 'wand' | 'dach' | 'ballon', nx,nz = von der Wand weg, from = ein Platz, von dem man trifft, way = Weg von der letzten in m }], len, id }
export function findDiscs(map, world, nav = world.botNav) {
  const r = dice(map.id ?? ''), S = standsOf(map, nav), list = pool(map, world, S.P, r); let best = null;
  if (list.length < DISC.n) return null;
  for (let i = 0; i < TRIES; i++) {
    const p = map.spawns[Math.floor(r() * map.spawns.length)]; let node = 0, d = 1e9;
    S.P.forEach((q, k) => { const e = sq(q.x - p.x, (q.y - p.y) * 3, q.z - p.z); if (e < d) { d = e; node = k; } });
    const C = chain(S, list, r, node);
    if (!(best?.sum >= C.sum)) best = { ...C, p, node };
  }
  let at = best.node;
  const out = best.out.map((c, i) => {
    const way = S.ways(at)[c.foot]; at = c.foot;
    let q = c.foot, d = 1e9; for (const k of c.seen) { const p = S.P[k], e = Math.abs(sq(p.x - c.x, p.y + M.eye - c.y, p.z - c.z) - 18); if (e < d && clear(world, p, c)) { d = e; q = k; } }
    return { x: c.x, y: c.y, z: c.z, kind: c.kind, nx: c.nx, nz: c.nz, from: S.P[q], way, lead: best.lead[i], seen: c.seen.length };
  });
  const p = best.p, len = shortest(S, best.node, best.out);
  return { start: { x: p.x, y: p.y, z: p.z, yaw: gaze(world, p, out[0]), fixed: true }, list: out, len, id: Math.round(out.reduce((s, c, i) => s + (c.x * 3 + c.y * 5 + c.z * 7) * (i + 1), 0)) };
}
// Geeicht an 80 Läufen eines Autopiloten (Beine der Bots auf „Schwitzer“, Blick mit 500 Grad/s): In diese Zeit kommt er bei etwa jedem zweiten. Silber verzeiht Umwege und Fehlschüsse, Bronze alles
export const times = (len) => { const t = len / PACE.v + DISC.n * PACE.each; return { gold: Math.round(t), silber: Math.round(t * PACE.silber) }; };

/* ----------------------------------------------------------------- Regeln */
const comma = (t) => t.toFixed(2).replace('.', ','), lap = (t) => { const c = Math.round(t * 100) / 100, m = Math.floor(c / 60); return `${m}:${comma(c - m * 60).padStart(5, '0')}`; };
// Wie weit geht der Strahl von o nach e an der Mitte vorbei? Endet er vorher (Wand, Wasser), kommt er gar nicht an. Die Scheibe steht immer quer zum Schützen
export function miss(T, ox, oy, oz, ex, ey, ez) {
  const dx = ex - ox, dy = ey - oy, dz = ez - oz, l = sq(dx, dy, dz) || 1, t = ((T.x - ox) * dx + (T.y - oy) * dy + (T.z - oz) * dz) / l;
  return t < 0 || t > l + 0.01 ? Infinity : sq(ox + dx / l * t - T.x, oy + dy / l * t - T.y, oz + dz / l * t - T.z);
}

// Die Spielart. G.mode.discs = { list, up: [aktuelle, nächste], n, best, last } liest js/scheiben-bild.js. Die Stoppuhr steht wie im Parcours in f.course, daraus nimmt sie das HUD.
export function scheibenjagd(G, { call, store = STORE }) {
  const { bus, map, world } = G, F = map.discs ??= findDiscs(map, world), list = F?.list ?? [], of = list.length, goal = F && times(F.len), key = KEY + (map.key ?? map.id);
  const S = { list, up: [], n: 0, k: 0, best: null, last: null, goal }; let me = null, C = null, marks = [], rockets = [], swing = -9, air = 0, mid = 0, off = null;
  try { const b = JSON.parse(store.getItem(key) ?? 'null'); if (b?.time > 0 && b.id === F?.id) S.best = b; } catch { /* kaputt oder gesperrt: dann eben ohne */ } // andere Plätze, andere Zeit
  const medal = (t) => MEDALS[!goal ? 2 : t <= goal.gold ? 0 : t <= goal.silber ? 1 : 2];
  const say = (what, T, more) => bus.emit('target', { what, n: S.n, of, x: T.x, y: T.y, z: T.z, bull: false, air: false, ...more });

  function reset() {
    Object.assign(S, { up: list.slice(0, 2), n: 0, k: 2, last: null }); marks = []; rockets = []; swing = -9; air = mid = 0;
    if (me) C = me.course = { n: 0, of, t0: null, best: S.best?.time ?? null, home: true };
  }
  const go = () => { if (C && C.t0 === null && C.home && G.match.phase === 'play') { C.home = false; C.t0 = G.time; } };

  function hit(T, bull, quick = !me.s.ground || speedOf(me.s) >= DISC.fast) {
    const s = me.s, i = S.up.indexOf(T); if (i < 0 || !me.alive) return;
    go();
    const old = S.up[0]; air += quick; mid += bull;
    C.t0 = Math.min(G.time, C.t0 + (quick ? DISC.air : 0) + (bull ? DISC.mid : 0)); // die Gutschrift schiebt den Start nach hinten, also zeigt die Uhr sie sofort
    S.up.splice(i, 1); if (S.k < of) S.up.push(list[S.k++]);
    C.n = ++S.n;
    // Belohnt wird wie ein Kill: Schwung, Haken geladen, etwas Leben. So trägt jeder Treffer zur nächsten Scheibe
    trick(me.flow, 'kill'); me.hp = Math.min(G.rules.hp, me.hp + G.rules.killHeal); if (!s.hook) s.hookReady = Math.min(s.hookReady, s.time);
    say('hit', T, { bull, air: quick });
    const t = G.time - C.t0;
    if (S.n === of) return done(T, t, { bull, air: quick });
    if (S.up[0] !== old) say('next', S.up[0]);
    if (S.n % DISC.split) return;
    marks.push(t);
    const was = S.best?.marks[marks.length - 1], d = t - was, text = `${S.n} von ${of} Scheiben`;
    if (was > 0) call(me.id, `${d > 0 ? '+' : '−'}${comma(Math.abs(d))}`, text, '', d > 0 ? 'nach' : 'vor', { sec: 1.6 }); else call(me.id, text, lap(t), '', '', { sec: 1.6 });
  }
  function done(T, t, more) {
    const old = S.best?.time ?? null, record = old === null || t < old, m = medal(t), next = MEDALS[MEDALS.indexOf(m) - 1] ?? null;
    // was = Zwischenzeiten der alten Bestzeit, next = Medaille darüber, need = so viel fehlt bis dahin
    S.last = { time: t, medal: m, old, record, marks: [...marks, t], was: S.best ? [...S.best.marks, S.best.time] : [], air, mid, next, need: next ? t - goal[next.id] : 0 }; C.t0 = null; C.time = t; rockets = [];
    if (record) { S.best = { time: t, marks, id: F.id }; C.best = t; try { store.setItem(key, JSON.stringify(S.best)); } catch { /* kein Platz: gilt bis zum Neuladen */ } }
    say('done', T, { ...more, time: t, medal: m.id, record });
    call(me.id, m.name, lap(t), old === null ? 'Das ist jetzt deine Bestzeit' : `${comma(Math.abs(t - old))} Sekunden ${record ? 'schneller als je zuvor' : 'über deiner Bestzeit'}`, record ? 'vor' : '', { sec: 4 }); // alles Weitere steht auf der Karte
  }

  /* Treffer: Kugeln sind sofort da, Raketen fliegen, die Zange streift */
  function shot(d) {
    if (d.replay || !me || d.id !== me.id) return;
    go();
    if (d.v) { rockets.push({ n: d.n, x: d.ox, y: d.oy, z: d.oz, dx: d.dx, dy: d.dy, dz: d.dz, v: d.v, end: G.time + d.life, life: d.life, quick: !me.s.ground || speedOf(me.s) >= DISC.fast }); return; } // es zählt der Schuss, nicht der Einschlag
    for (const T of [...S.up]) {
      const best = Math.min(...d.rays.map((q) => miss(T, d.ox, d.oy, d.oz, q.x, q.y, q.z)));
      if (best > DISC.r) continue;
      // Beim Schrot trifft immer irgendein Korn die Mitte. Dort gilt, wohin die ganze Ladung zeigt
      let x = 0, y = 0, z = 0; for (const q of d.rays) { const l = sq(q.x - d.ox, q.y - d.oy, q.z - d.oz) || 1; x += (q.x - d.ox) / l; y += (q.y - d.oy) / l; z += (q.z - d.oz) / l; }
      hit(T, (d.rays.length > 1 ? miss(T, d.ox, d.oy, d.oz, d.ox + x * 99, d.oy + y * 99, d.oz + z * 99) : best) <= DISC.bull);
    }
  }
  function fly(r, x, y, z) { // ein Stück Flugbahn. Trifft die Rakete, platzt sie dort auch
    for (const T of [...S.up]) {
      const m = miss(T, r.x, r.y, r.z, x, y, z); if (m > DISC.r + 0.16) continue;
      const w = me.w?.rockets?.find((q) => q.n === r.n); if (w) w.t0 = G.time - r.life;
      hit(T, m <= DISC.bull, r.quick);
    }
    r.x = x; r.y = y; r.z = z;
  }
  function boom(d) {
    if (d.replay || !me || d.id !== me.id) return;
    const i = rockets.findIndex((r) => r.n === d.n), quick = rockets[i]?.quick;
    if (i >= 0) { fly(rockets[i], d.x, d.y, d.z); rockets.splice(i, 1); }
    for (const T of [...S.up]) if (sq(T.x - d.x, T.y - d.y, T.z - d.z) < DISC.splash + DISC.r && world.sees(d.x, d.y, d.z, T.x, T.y, T.z)) hit(T, false, quick);
  }
  function slash() {
    const s = me.s, eye = s.y + me.view.eye, cp = Math.cos(me.pitch), fx = -Math.sin(me.yaw) * cp, fy = Math.sin(me.pitch), fz = -Math.cos(me.yaw) * cp;
    for (const T of [...S.up]) {
      const dx = T.x - s.x, dz = T.z - s.z, dy = T.y - clamp(T.y, s.y + 0.3, eye), l = sq(dx, T.y - eye, dz) || 1;
      if (sq(dx, dy, dz) > DISC.reach || (l > 1 && (dx * fx + (T.y - eye) * fy + dz * fz) / l < 0.35) || !world.sees(s.x, eye, s.z, T.x, T.y, T.z)) continue;
      hit(T, miss(T, s.x, eye, s.z, s.x + fx * 4, eye + fy * 4, s.z + fz * 4) <= DISC.bull);
    }
  }
  // Nach einem Sturz geht es am nächsten Startpunkt weiter, die Uhr läuft. Vor dem ersten Schritt steht jeder am selben Fleck
  function place(f) {
    if (!F || f !== me) return null;
    if (C.t0 === null) return F.start;
    const T = S.up[0], p = map.spawns.reduce((a, b) => (sq(b.x - f.s.x, b.y - f.s.y, b.z - f.s.z) < sq(a.x - f.s.x, a.y - f.s.y, a.z - f.s.z) ? b : a));
    return { x: p.x, y: p.y, z: p.z, yaw: gaze(world, p, T), fixed: true };
  }

  return {
    discs: S, hint: () => goal && !(S.best?.time <= goal.gold) ? `Gold gibt es bis ${goal.gold} Sekunden` : '',
    join(f) { if (f.kind === 'me') { me = f; reset(); } },
    start() {
      if (!off) { // gehört alles zu diesem einen Spiel und geht mit ihm
        const end = G.dispose, spot = G.spawnPoint;
        off = [bus.on('shot', shot), bus.on('boom', boom), bus.on('swing', (d) => { if (!d.replay && d.id === me?.id) { go(); swing = G.time; } })];
        G.dispose = () => { end?.(); off.forEach((fn) => fn()); };
        G.spawnPoint = (f) => place(f) ?? spot(f);
        G.backToCheckpoint = (f, again) => { if (again && f === me) { reset(); G.spawn(f); } }; // R wie im Parcours, siehe again() in js/main.js. Kurz gedrückt lädt es unterwegs nur nach
      }
      reset();
    },
    tick(dt) {
      if (!me || !S.up.length) return;
      if (!me.alive) { if (G.time - me.deadT > DISC.back) G.spawn(me); return; }
      if (speedOf(me.s) > 0.5 || me.s.vy > 1) go();
      for (let i = rockets.length - 1; i >= 0 && rockets[i]; i--) { const r = rockets[i], l = r.v * dt; if (G.time > r.end) rockets.splice(i, 1); else fly(r, r.x + r.dx * l, r.y + r.dy * l, r.z + r.dz * l); }
      if (G.time - swing <= DISC.swing) slash();
    },
    hud(f) {
      if (f !== me || !of) return null;
      if (S.last) return { title: `Alle ${of} Scheiben getroffen`, text: '' };
      return { title: `Scheibe ${Math.min(of, S.n + 1)} von ${of}`, text: '', part: C.t0 === null ? undefined : S.n / of, at: S.up[0] };
    },
  };
}
