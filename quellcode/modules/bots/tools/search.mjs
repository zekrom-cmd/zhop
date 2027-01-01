// Sucht Tricks: schnelle Näherung zum Finden, echte Physik mit dem echten Runner zum Prüfen. Wird von bake.mjs auf mehrere Kerne verteilt:
// Dort rechnet je Kern ein Helfer (Crew) die Aufträge, die Auslese (Harvest) läuft im Hauptprozess und verteilt nur.
import { M, newState, step } from '../../../js/move.js';
import { World } from '../../../js/world.js';
import { createBus } from '../../../js/bus.js';
import { createGame } from '../../../js/game.js';
import { Bot } from '../bot.js';
import { DIFFICULTIES, skillFrom } from '../skill.js';
import { CLIMB, DROP, DX, DZ, HOOK_GAP, JUMP, TRICK, buildNav } from '../nav.js';
import { Heap, DEG, createRng, hyp2, hyp3, wrap, yawTo } from '../core.js';
import { BLAST, BOUNCE, HOOK, RAMP, RIDE, ROCKET, RUN, Runner, SLIDE, STYLE, SLAM, SURF, SWING, WALL, copyState, gunOf, rope, roundTrick, toss } from '../tricks.js';
import { legsSteps } from '../route.js';
import { WEAPONS } from '../../weapons/logic.js';

const G = M.gravity, R = M.r, STEP = 1 / 40;
export const NONE = 0, LAND = 1, HIT = 2, TILT = 3; // TILT: auf einer Schräge, zu steil zum Stehen

/* -------------------------------------------------------- Schnelle Näherung */
export class Finder {
  constructor(nav, world, base) {
    this.nav = nav; this.world = world; this.base = base;
    this.o = { k: NONE, x: 0, y: 0, z: 0, t: 0, nx: 0, nz: 0, vx: 0, vy: 0, vz: 0, c: -1 };
  }

  // Lenken mit W in Richtung (ux, uz), wie airMove() in move.js. k: So viel wirkt davon (der Blick muss erst mitkommen).
  steer(vx, vz, ux, uz, dt, k = 1) {
    const v = hyp2(vx, vz), along = vx * ux + vz * uz, add = Math.min(Math.max(0, M.run - along), (along < 0 ? M.airStop : M.airAccel) * M.run * dt * k);
    vx += ux * add; vz += uz * add;
    if (v > 0.5 && along > 0) {
      const w = hyp2(vx, vz), c = M.control * (along / v) ** 2 * dt * k;
      vx += ux * c; vz += uz * c;
      const l = w / (hyp2(vx, vz) || 1);
      vx *= l; vz *= l;
    }
    this.sx = vx; this.sz = vz;
  }
  // Freier Flug. Mit (ux, uz) lenkt der Bot mit W in diese Richtung, die ersten Zehntel dreht er noch den Blick.
  // Ergebnis in this.o: gelandet (Zelle c), Wand getroffen oder nichts.
  flight(x, y, z, vx, vy, vz, tmax = 2, ux = 0, uz = 0, late = 0.45) {
    const W = this.world, o = this.o, dt = STEP;
    o.k = NONE;
    for (let t = 0; t < tmax; t += dt) {
      if (ux || uz) { this.steer(vx, vz, ux, uz, dt, t < 0.2 ? late : 1); vx = this.sx; vz = this.sz; }
      const my = vy - G * dt / 2, H = W.box(x, y, z, vx * dt, my * dt, vz * dt, R, M.tall);
      x += vx * dt * H.t; y += my * dt * H.t; z += vz * dt * H.t; vy -= G * dt;
      if (H.t < 1) {
        o.x = x; o.y = y; o.z = z; o.t = t + dt * H.t; o.vx = vx; o.vy = vy; o.vz = vz;
        const nx = H.nx, ny = H.ny, nz = H.nz;
        if (this.nav.rim(H.brush)) return o; // an der unsichtbaren Wand um die Karte turnt niemand herum
        if (ny >= M.walk) return this.touch(o, x, y, z);
        if (Math.abs(ny) < 0.3) {
          const l = hyp2(nx, nz);
          o.nx = nx / l; o.nz = nz / l;
          if (this.ledge(o, x, y, z, vy)) return o;
          o.k = HIT;
          return o;
        }
        if (ny < 0) { vy = Math.min(vy, 0); continue; }
        o.k = TILT; o.nx = nx; o.ny = ny; o.nz = nz;
        return o;
      }
      if (y < this.nav.killY) return o;
    }
    return o;
  }
  touch(o, x, y, z) {
    const c = this.nav.cellAt(x, y + 0.05, z, 0.4);
    if (c < 0 || Math.abs(this.nav.y[c] - y) > 0.5 || this.nav.pad[c] >= 0) return o;
    o.k = LAND; o.c = c;
    return o;
  }
  // Hochziehen, wenn die Kante in Reichweite ist (wie ledge() in move.js)
  ledge(o, x, y, z, vy) {
    if (vy < -11) return false;
    const W = this.world, ix = -o.nx * 0.34, iz = -o.nz * 0.34, up = M.ledge * W.box(x, y, z, 0, M.ledge, 0, R, M.low).t;
    if (up < 0.1 || W.box(x, y + up, z, ix, 0, iz, R, M.low).t < 1) return false;
    const H = W.box(x + ix, y + up, z + iz, 0, -up, 0, R, M.low), dh = up - up * H.t;
    if (H.t >= 1 || H.ny < M.walk || dh < 0.01) return false;
    o.y += dh; o.t += Math.sqrt(2 * dh / G) + 0.08; o.x += ix * 1.6; o.z += iz * 1.6; o.vy = 0;
    this.touch(o, o.x, o.y, o.z);
    return true;
  }

  // Tempo nach einem Walljump (wie wallJump() in move.js). Danach lenkt der Bot in Richtung phi zur Wandnormalen.
  bounce(o, phi) {
    const vn = o.vx * o.nx + o.vz * o.nz, before = hyp2(o.vx, o.vz), out = Math.max(M.wallPush, -vn * 0.9);
    const c = Math.cos(phi), s = Math.sin(phi), ux = o.nx * c - o.nz * s, uz = o.nz * c + o.nx * s;
    let vx = o.vx + (out - vn) * o.nx, vz = o.vz + (out - vn) * o.nz;
    if (c > 0.2) { vx += ux * 1.4; vz += uz * 1.4; }
    const now = hyp2(vx, vz);
    if (now < before) { vx *= before / now; vz *= before / now; }
    return { x: o.x, y: o.y, z: o.z, nx: o.nx, nz: o.nz, ux, uz, vx, vy: Math.max(M.wallUp + Math.max(0, o.vy) * 0.2, o.vy), vz };
  }

  // Alle Folgen von Walljumps und Wallruns ab einem Aufprall. emit(landung, zeit, bausteine)
  chain(o, t, acts, depth, seen, emit) {
    // Kurz an der Wand hochrutschen, bis der Schwung nach oben raus ist
    const wait = Math.min(0.12, Math.max(0, (o.vy - 3) / G)), y = o.y + o.vy * wait - G * wait * wait / 2, vy = o.vy - G * wait;
    if (vy < -13) return;
    const last = acts[acts.length - 1], same = last && last.nx * o.nx + last.nz * o.nz > 0.9 && Math.abs((o.x - last.x) * o.nx + (o.z - last.z) * o.nz) < 1.2;
    if (same) return;
    const key = `${Math.round(o.x)},${Math.round(y * 1.6)},${Math.round(o.z)},${Math.round(o.nx * 2)},${Math.round(o.nz * 2)}`;
    const old = seen.get(key);
    if (old !== undefined && old <= t + 0.02) return;
    seen.set(key, t);
    const at = { ...o, y, vy }, act = { kind: WALL, x: o.x, y, z: o.z, nx: o.nx, nz: o.nz };
    for (const phi of [0, 0.7, -0.7, 1.3, -1.3]) this.go(this.bounce(at, phi), t + wait, [...acts, act], depth, seen, emit);
    // Wallrun, wenn er schräg genug ankommt
    const tx = -o.nz, tz = o.nx, vt = o.vx * tx + o.vz * tz, v = Math.abs(vt), hs = hyp2(o.vx, o.vz);
    if (v < 5.4 || v / hs < 0.5 || o.vy < -9) return;
    const side = Math.sign(vt), q = Math.sqrt(1 - (v / hs) ** 2);
    this.wallrun(o, side, hs * (q < 0.35 ? 1 : 1 - (q - 0.35) * 0.55), t, acts, depth, seen, emit);
  }
  go(b, t, acts, depth, seen, emit) {
    const o = this.flight(b.x + b.nx * 0.01, b.y, b.z + b.nz * 0.01, b.vx, b.vy, b.vz, 2, b.ux, b.uz);
    if (o.k === LAND) emit({ ...o }, t + o.t, acts);
    else if (o.k === HIT && depth > 0) this.chain({ ...o }, t + o.t, acts, depth - 1, seen, emit);
  }
  wallrun(o, side, v, t, acts, depth, seen, emit) {
    const W = this.world, dt = STEP;
    let { x, y, z, nx, nz } = o, vy = o.vy, len = 0;
    for (let age = 0, mark = 0.25; age < 1.45; age += dt) {
      const tx = -nz * side, tz = nx * side;
      v = Math.max(v, Math.min(M.wallSpeed, v + 15 * dt));
      if (vy > 0) vy -= G * 0.62 * dt; else if (age < 0.95) vy += (-0.5 - vy) * Math.min(1, 11 * dt); else vy -= G * 0.4 * dt;
      const H = W.box(x, y, z, tx * v * dt, vy * dt, tz * v * dt, R, M.tall);
      x += tx * v * dt * H.t; y += vy * dt * H.t; z += tz * v * dt * H.t; len += v * dt * H.t;
      if (H.t < 1) return;
      const N = W.box(x, y + 0.1, z, -nx * 0.5, 0, -nz * 0.5, R, M.tall - 0.1);
      const gone = N.t >= 1 || Math.abs(N.ny) > 0.3;
      if (gone || age > mark) {
        mark += 0.3;
        if (age > 0.12) {
          const act = { kind: RUN, x: o.x, y: o.y, z: o.z, nx, nz, side, len: gone ? len - 0.4 : len };
          const at = { k: HIT, x, y, z, nx, nz, vx: tx * v - nx * 0.7, vy, vz: tz * v - nz * 0.7 };
          for (const a of [0, 0.6, 1.2]) this.go(this.bounce(at, side * a), t + age, [...acts, act], Math.min(depth, 1), seen, emit);
        }
        if (gone) return;
      }
    }
  }

  // Surfen: Der Bot liegt schon ruhig auf der Schräge (o, mit Normale), aufgesetzt hat er bei hit. Verschieden steil abwärts, alle paar
  // Meter und am Ende loslassen oder abspringen und dann lenken. emit(landung, zeit, bausteine)
  ride(o, t, hit, emit) {
    const W = this.world, nh = hyp2(o.nx, o.nz), hx = o.nx / nh, hz = o.nz / nh, tan = nh / o.ny, along = -o.vx * hz + o.vz * hx, side = Math.sign(along), tx = -hz * side, tz = hx * side;
    const v0 = Math.abs(along), l0 = (o.x - hit.x) * tx + (o.z - hit.z) * tz, off = (o.x - hit.x) * hx + (o.z - hit.z) * hz;
    if (v0 < 6) return;
    for (const k of [0, 0.08, 0.2]) {
      const w = hyp2(1, k), dx = (tx + hx * k) / w, dz = (tz + hz * k) / w;
      let x = o.x + o.nx * 0.05, y = o.y + o.ny * 0.05, z = o.z + o.nz * 0.05, T = t, mark = 3, v = v0;
      for (let l = 0; l < 75;) {
        const F = W.box(x, y, z, dx * w, -k * tan, dz * w, R, M.tall), free = F.t >= 1;
        const nx = x + dx * w, ny = y - k * tan, nz = z + dz * w, B = free ? W.box(nx, ny, nz, -o.nx * 0.35, -o.ny * 0.35, -o.nz * 0.35, R, M.tall) : null;
        const on = free && B.t < 1 && B.nx * o.nx + B.ny * o.ny + B.nz * o.nz > 0.985;
        if (l >= 2 && (!on || l >= mark)) {
          mark = l + 3;
          const act = { kind: RAMP, x: hit.x, y: hit.y, z: hit.z, nx: hx, ny: o.ny, nz: hz, side, len: l0 + l, out: off + k * l, jo: 0 };
          for (const jo of [0, 1]) for (const a of [0, 0.6, 1.2, -0.6]) {
            const c = Math.cos(a), n = Math.sin(a), ux = dx * c + hx * n, uz = dz * c + hz * n;
            let vx = dx * v, vz = dz * v, vy = -k * tan * v / w;
            if (jo) { const vn = vx * hx + vz * hz, p = Math.max(M.wallPush, vn); vx += (p - vn) * hx + ux * 1.4; vz += (p - vn) * hz + uz * 1.4; const u = hyp2(vx, vz); if (u < v) { vx *= v / u; vz *= v / u; } vy = M.wallUp; }
            const f = this.flight(x, y, z, vx, vy, vz, 2.8, ux, uz, 1);
            if (f.k === LAND) emit({ ...f }, T + f.t, [jo ? { ...act, jo: 1 } : act]);
          }
        }
        if (!on) break;
        l++; x = nx; y = ny; z = nz; T += w / v; v = Math.sqrt(v0 * v0 + 40 * (o.y - y) + 3 * l); // Höhe wird Tempo, und das Lenken schiebt auch noch etwas
      }
    }
  }

  // Haken ab einem Zustand in der Luft, dabei die ganze Zeit mit W in Richtung (ux, uz) gelenkt. emit(landung, zeit, bausteine)
  swing(x, y, z, vx, vy, vz, A, ux, uz, t, acts, emit) {
    const W = this.world, dt = 1 / 48;
    let len = hyp3(A.x - x, A.y - y - 1.62, A.z - z), mark = Math.min(len - 4, Math.ceil((len - 4) / 2) * 2);
    for (let age = 0; age < 2.2; age += dt) {
      const dx = A.x - x, dy = A.y - y - 1, dz = A.z - z, d = hyp3(dx, dy, dz) || 1, nx = dx / d, ny = dy / d, nz = dz / d, along = vx * nx + vy * ny + vz * nz;
      if (d < 2) {
        const o = this.flight(x, y, z, vx, vy, vz, 2.6, ux, uz, 1);
        if (o.k === LAND) emit({ ...o }, t + age + o.t, [...acts, { kind: HOOK, x: A.x, y: A.y, z: A.z, rd: 2, jo: 0 }]);
        return;
      }
      if (along < 0 && d >= len) { vx -= nx * along; vy -= ny * along; vz -= nz * along; }
      len = Math.min(len, d);
      if (along < M.hookSpeed) { vx += nx * M.hookPull * dt; vy += ny * M.hookPull * dt; vz += nz * M.hookPull * dt; }
      vy -= G * 0.45 * dt;
      this.steer(vx, vz, ux, uz, dt); vx = this.sx; vz = this.sz;
      if (d <= mark && age > 0.1) {
        const act = { kind: HOOK, x: A.x, y: A.y, z: A.z, rd: Math.round(d * 4) / 4, jo: 0 }, list = [...acts, act];
        for (const jo of [0, 1]) {
          const o = this.flight(x, y, z, vx, jo ? Math.max(vy, 0) + 4.6 : vy, vz, 2.6, ux, uz, 1);
          if (o.k === LAND) emit({ ...o }, t + age + o.t, jo ? [...acts, { ...act, jo: 1 }] : list);
        }
        mark -= d > 12 ? 2.5 : 1.75;
      }
      const H = W.box(x, y, z, vx * dt, vy * dt, vz * dt, R, M.tall);
      x += vx * dt * H.t; y += vy * dt * H.t; z += vz * dt * H.t;
      if (H.t < 1) {
        const hx = H.nx, hy = H.ny, hz = H.nz;
        if (Math.abs(hy) < 0.3) {
          const o = this.o, l = hyp2(hx, hz);
          o.x = x; o.y = y; o.z = z; o.t = 0; o.nx = hx / l; o.nz = hz / l; o.k = NONE;
          if (this.ledge(o, x, y, z, vy)) { if (o.k === LAND) emit({ ...o }, t + age + o.t, [...acts, { kind: HOOK, x: A.x, y: A.y, z: A.z, rd: 2, jo: 0 }]); return; }
        }
        const q = vx * hx + vy * hy + vz * hz;
        vx -= hx * q; vy -= hy * q; vz -= hz * q;
        if (hyp3(vx, vy, vz) < 1.5) return;
      }
      if (y < this.nav.killY) return;
    }
  }
}

// Ankerpunkte für den Haken: knapp unter den Oberkanten aller höheren Wände, dazu Unterseiten zum Durchschwingen
// low: So hoch muss eine Wand mindestens sein.
export function anchorsOf(map, world, nav, low = 3) {
  const out = [];
  const add = (x, y, z, nx, ny, nz) => {
    // Der Punkt muss von außen sichtbar sein, also nicht in einem Nachbarkörper stecken
    const H = world.ray(x + nx * 1.2, y + ny * 1.2, z + nz * 1.2, -nx, -ny, -nz, 2);
    if (Math.abs(H.t - 1.2) > 0.05 || !nav.holds(H.brush)) return;
    if (out.some((a) => hyp3(a.x - x, a.y - y, a.z - z) < 1.6 && a.nx * nx + a.ny * ny + a.nz * nz > 0.5)) return;
    out.push({ x, y, z, nx, ny, nz });
  };
  for (const b of map.solids) {
    if (b.max[1] < low || !nav.holds(b)) continue;
    for (let i = 0; i < b.faces.length; i++) {
      const n = b.normals[i], f = b.faces[i].map((j) => b.verts[j]);
      if (Math.abs(n[1]) < 0.35) {
        // Seitenfläche: an der Oberkante entlang, bei hohen Wänden auch tiefer
        const top = Math.max(...f.map((v) => v[1])), foot = Math.min(...f.map((v) => v[1])), ux = -n[2], uz = n[0], l = hyp2(ux, uz);
        let a = Infinity, e = -Infinity;
        const s = (v) => (v[0] * ux + v[2] * uz) / l;
        for (const v of f) { a = Math.min(a, s(v)); e = Math.max(e, s(v)); }
        const p = f[0], cnt = Math.max(1, Math.round((e - a) / 3));
        for (let q = 0; q < cnt; q++) for (let y = top - Math.min(0.5, (top - foot) / 2); y > Math.max(foot + 0.2, low - 0.4); y -= 4) {
          const t = a + (e - a) * (q + 0.5) / cnt - s(p), x = p[0] + ux / l * t, z = p[2] + uz / l * t;
          // schräge Flächen: Punkt auf die Ebene schieben
          const d = ((p[0] - x) * n[0] + (p[1] - y) * n[1] + (p[2] - z) * n[2]) / (n[0] * n[0] + n[2] * n[2]);
          add(x + n[0] * d, y, z + n[2] * d, n[0], n[1], n[2]);
        }
      } else if (n[1] < -0.7 && Math.min(...f.map((v) => v[1])) > 3.5) {
        const x0 = b.min[0], x1 = b.max[0], z0 = b.min[2], z1 = b.max[2], nx = Math.max(1, Math.round((x1 - x0) / 4)), nz = Math.max(1, Math.round((z1 - z0) / 4));
        for (let q = 0; q < nx; q++) for (let r = 0; r < nz; r++) add(x0 + (x1 - x0) * (q + 0.5) / nx, f[0][1], z0 + (z1 - z0) * (r + 0.5) / nz, n[0], n[1], n[2]);
      }
    }
  }
  return out;
}

// Zeiten von jedem Knoten zu jedem anderen (Sekunden, Infinity = kein Weg)
export function allTimes(nav, edges = nav.edges) {
  const N = nav.nodes.length, D = new Float32Array(N * N).fill(Infinity), T = new Tree(N);
  for (let a = 0; a < N; a++) { T.run(edges, a); D.set(T.D, a * N); }
  return D;
}
// Dijkstra von einem Knoten zu allen anderen. Nach einem Haken geht der nächste erst wieder nach der Abklingzeit.
export class Tree {
  constructor(N) { this.D = new Float64Array(N); this.hook = new Float64Array(N); this.via = new Array(N); this.order = new Int32Array(N); this.H = new Heap(4096); this.N = N; this.n = 0; }
  run(edges, a) {
    const { D, hook, via, order, H } = this;
    D.fill(Infinity); via.fill(null); this.n = 0;
    D[a] = 0; hook[a] = -9; H.clear(); H.push(0, a);
    while (H.n) {
      const i = H.pop(), d = H.top;
      if (d > D[i] + 1e-9) continue;
      order[this.n++] = i;
      for (const e of edges[i]) {
        if (e.hook && d - hook[i] < HOOK_GAP) continue;
        const t = d + e.cost;
        if (t < D[e.b] - 1e-9) { D[e.b] = t; via[e.b] = e; hook[e.b] = e.hook ? t : hook[i]; H.push(t, e.b); }
      }
    }
  }
}
// Wie oft liegt jede dieser Trick-Kanten auf dem schnellsten Weg von einem der Knoten in from zu irgendeinem anderen?
// tricks: Felder a, b, cost, hook. Als Zahlenreihen, denn das wird ständig zwischen den Prozessen verschickt.
export function countUse(nav, { a, b, cost, hook }, from) {
  const N = nav.nodes.length, T = new Tree(N), sub = new Float64Array(N), use = new Float64Array(a.length), edges = nav.edges.map((l) => l.slice());
  for (let i = 0; i < a.length; i++) edges[a[i]].push({ a: a[i], b: b[i], cost: cost[i], hook: hook[i] === 1, i });
  for (const c of from) {
    T.run(edges, c);
    sub.fill(0);
    for (let k = T.n - 1; k > 0; k--) { const i = T.order[k], e = T.via[i]; sub[i]++; sub[e.a] += sub[i]; if (e.i !== undefined) use[e.i] += sub[i]; }
  }
  return use;
}

/* -------------------------------------------------------------- Suche */
// Sammelt je Knotenpaar die besten Tricks jeder Art. base: Zeiten ohne Tricks.
export class Search {
  constructor(map, world, nav, base, R) {
    this.map = map; this.world = world; this.nav = nav; this.base = base; this.R = R;
    this.fast = new Finder(nav, world);
    this.anchors = anchorsOf(map, world, nav);
    this.found = new Map();
    this.cells = nav.edges.map(() => []);
    for (let c = 0; c < nav.n; c++) this.cells[nav.own[c]].push(c);
    for (const _ of legsSteps(nav));
    this.wet = nav.legs.wet; nav.legs = null; // nur der Abstand zum Wasser, der Rest ändert sich noch
    this.n = { flights: 0, emits: 0, tries: 0 };
  }
  offer(from, take, o, t, acts, style) {
    const nav = this.nav, N = nav.nodes.length, a = take.gate ?? nav.own[from], b = nav.own[o.c];
    if (a === b) return;
    this.n.emits++;
    const own = t + take.run / 9.2 + 0.04, cost = own + (take.lead ?? nav.dist[from]) + nav.dist[o.c], base = this.base[a * N + b], gain = Math.min(base, 12) - cost;
    if (gain < (style === RIDE ? -1.5 : 0.05)) return; // ein Ritt macht Spaß, der darf auch ein bisschen länger dauern
    const key = (a * N + b) * 8 + style, old = this.found.get(key);
    if (old && old.cost <= cost) return;
    this.found.set(key, { a, b, from, to: o.c, cost, own, kind: TRICK, style, odds: 0, hook: style === SWING, ...take, acts, gain, use: 0, ok: false });
  }
  // Alle Tricks, die im Gebiet von Knoten i beginnen
  explore(i, { walls = true, hooks = true } = {}) {
    const nav = this.nav, F = this.fast, list = this.cells[i], pick = [nav.nodes[i]];
    const stepBy = Math.max(1, Math.floor(list.length / 6));
    for (let k = i % stepBy; k < list.length && pick.length < 7; k += stepBy) if (list[k] !== nav.nodes[i]) pick.push(list[k]);
    const seen = new Map(), rode = new Set();
    if (walls) this.lifts(i, rode);
    for (const c of pick) {
      if (nav.pad[c] >= 0 || nav.clear[c] < 2.4) continue;
      const x = nav.X(c), y = nav.y[c] + 0.01, z = nav.Z(c);
      for (let q = 0; q < 16; q++) {
        const dx = Math.cos(q * Math.PI / 8), dz = Math.sin(q * Math.PI / 8);
        let run = 2, from = nav.runup(c, dx, dz, 2);
        if (from < 0) { run = 1.25; from = nav.runup(c, dx, dz, run); }
        if (from < 0) continue;
        for (const v of [9.6, 13.2]) {
          const take = { at: c, turn: q, x, z, dx, dz, v, run };
          if (walls) {
            const o = F.flight(x, y, z, dx * v, M.jump, dz * v);
            this.n.flights++;
            if (o.k === LAND) { if (v > 10 && nav.y[o.c] > -1e3) this.offer(from, take, o, o.t, [], SLIDE); }
            else if (o.k === HIT && o.t > 0.08) F.chain({ ...o }, o.t, [], 3, seen, (l, t, acts) => this.offer(from, take, l, t, acts, acts.some((a) => a.kind === RUN) ? SURF : BOUNCE));
            else if (o.k === TILT && o.t > 0.12 && this.wet[from]) this.ride(from, take, o, rode); // nicht vom Rand der Bordwand, siehe brink() in tricks.js
          }
        }
      }
      if (hooks && c === pick[0]) this.hooks(c, x, y, z);
    }
  }
  // Er trifft auf eine Schräge (o). Erst der Anflug mit echter Physik: Wo setzt er wirklich auf, und wie schnell ist er, wenn er sich
  // gefangen hat? Von dort aus dann der Ritt überschlagen. Jede Stelle nur einmal je Knoten.
  ride(from, take, o, rode) {
    const nh = hyp2(o.nx, o.nz), hx = o.nx / nh, hz = o.nz / nh, q = o.vx * o.nx + o.vy * o.ny + o.vz * o.nz, along = -(o.vx - q * o.nx) * hz + (o.vz - q * o.nz) * hx;
    if (nh > 2.7 * o.ny || Math.abs(along) < 5.5) return;
    const key = `${Math.round(o.x / 2)},${Math.round(o.y / 1.5)},${Math.round(o.z / 2)},${Math.round(Math.atan2(o.vz, o.vx) * 2)},${take.v}`;
    if (rode.has(key)) return;
    rode.add(key);
    const e = roundTrick({ ...take, from, to: from, own: 9, style: RIDE, acts: [{ kind: RAMP, x: o.x, y: o.y, z: o.z, nx: hx, ny: o.ny, nz: hz, side: Math.sign(along), len: 70, out: 1, jo: 0 }] });
    let hit = null, calm = null;
    this.n.tries++;
    this.R.play(e, null, (s, _, R) => {
      if (!R.ran) return false;
      hit ??= { x: s.x, y: s.y, z: s.z, t: s.time };
      if (s.time - s.surfT > 0.1) return true; // abgeprallt oder abgerutscht
      if (s.vy < -1.2 && s.time - hit.t < 0.6) return false;
      calm = { x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, nx: s.surfX, ny: s.surfY, nz: s.surfZ, t: s.time - 20 };
      return true;
    });
    if (calm) this.fast.ride(calm, calm.t - take.run / 9.2 - 0.04, hit, (l, t, acts) => this.offer(from, take, l, t, acts, RIDE));
  }
  // Von einer Sprungplatte auf die Schräge: alle Platten, auf die es von Knoten i aus geht, mit so viel Lenken wie in padLinks()
  lifts(i, rode) {
    const nav = this.nav;
    (this.gates ??= (nav.map.pads ?? []).map((p, k) => { const c = nav.cellAt(p.x, p.y + 0.1, p.z); return c < 0 ? null : { p, c, at: nav.gates(k, c) }; })).forEach((g) => {
      const lead = g?.at.get(i);
      if (lead === undefined) return;
      const { p, c } = g, px = p.vx ?? 0, pz = p.vz ?? 0, n = nav.nodes[i], turn = Math.round(Math.atan2(p.z - nav.Z(n), p.x - nav.X(n)) / (Math.PI / 8)) & 15;
      const take = { at: c, turn, x: nav.X(c), z: nav.Z(c), dx: Math.cos(turn * Math.PI / 8), dz: Math.sin(turn * Math.PI / 8), v: 9.6, run: 1.25, lift: p, gate: i, lead };
      for (let q = 0; q < 24; q++) for (const push of [0, 2, 4, 7]) {
        if (!push && q) continue;
        const a = q * Math.PI / 12, o = this.fast.flight(p.x, p.y + 0.05, p.z, px + Math.cos(a) * push, p.vy, pz + Math.sin(a) * push, 3);
        this.n.flights++;
        if (o.k === TILT && o.t > 0.12) this.ride(c, take, o, rode);
      }
    });
  }
  hooks(c, x, y, z) {
    const nav = this.nav, F = this.fast, W = this.world, dirs = new Map(), v = 9.6, t0 = 0.17, fy = y + M.jump * t0 - G * t0 * t0 / 2;
    for (const A of this.anchors) {
      const ax = A.x - x, az = A.z - z, flat = hyp2(ax, az);
      if (flat > 34 || flat < 2) continue;
      const q = Math.round(Math.atan2(az, ax) / (Math.PI / 8)) & 15;
      if (!dirs.has(q)) {
        const dx = Math.cos(q * Math.PI / 8), dz = Math.sin(q * Math.PI / 8);
        let run = 2, from = nav.runup(c, dx, dz, 2);
        if (from < 0) { run = 1.25; from = nav.runup(c, dx, dz, run); }
        dirs.set(q, from < 0 ? null : { from, take: { at: c, turn: q, x, z, dx, dz, v, run } });
      }
      const D = dirs.get(q);
      if (!D) continue;
      // Sicht vom Punkt kurz nach dem Absprung
      const { from, take } = D, sx = x + take.dx * v * t0, sz = z + take.dz * v * t0, bx = A.x - sx, by = A.y - fy - M.eye, bz = A.z - sz, d = hyp3(bx, by, bz);
      if (d > 34 || d < 6 || by < 0.1 * d || bx * A.nx + by * A.ny + bz * A.nz > -0.17 * d) continue; // zu weit, zu flach oder zu schräg auf der Fläche
      const H = W.ray(sx, fy + M.eye, sz, bx / d, by / d, bz / d, d + 1);
      if (Math.abs(H.t - d) > 0.3 || !nav.holds(H.brush)) continue;
      const l = hyp2(bx, bz) || 1;
      for (const a of SWERVE) {
        const k = Math.cos(a), n = Math.sin(a), ux = (bx * k - bz * n) / l, uz = (bz * k + bx * n) / l;
        F.swing(sx, fy, sz, take.dx * v, M.jump - G * t0, take.dz * v, A, ux, uz, t0, [], (l, t, acts) => this.offer(from, take, l, t, acts, SWING));
      }
    }
  }
}
const SWERVE = [0, 0.5, -0.5, 1, -1];
Object.assign(Search.prototype, {
  // Raketensprünge ab Knoten i. Der Stoß geht fast nur nach oben, wohin er dann fliegt, kann der Bot in der Luft lange lenken.
  // Also nur überschlagen: Welche Orte liegen in Reichweite, spart es genug Zeit für den Schaden, und ist die Flugbahn frei?
  rockets(i, least = 0.8) {
    const nav = this.nav, N = nav.nodes.length, c = nav.nodes[i], x = nav.X(c), y = nav.y[c] + 0.35, z = nav.Z(c), W = this.world, up = 20.6;
    if (nav.pad[c] >= 0 || nav.clear[c] < 2.4 || W.ray(x, y + 1, z, 0, 1, 0, 6).t < 6) return;
    for (let b = 0; b < N; b++) {
      const to = nav.nodes[b], dx = nav.X(to) - x, dz = nav.Z(to) - z, h = nav.y[to] - y, d = hyp2(dx, dz), disc = up * up - 2 * G * h, base = Math.min(12, this.base[i * N + b]);
      if (b === i || disc < 0 || nav.pad[to] >= 0) continue;
      const t = (up + Math.sqrt(disc)) / G;
      if (d < 2.5 || d > t * 16 || base - t - 0.3 < least) continue;
      const q = Math.round(Math.atan2(dz, dx) / (Math.PI / 8)) & 15, ux = Math.cos(q * Math.PI / 8), uz = Math.sin(q * Math.PI / 8);
      let run = 2, from = nav.runup(c, ux, uz, 2);
      if (from < 0) { run = 1.25; from = nav.runup(c, ux, uz, run); }
      if (from < 0 || !this.arc(x, y, z, dx / t, dz / t, up, t)) continue;
      const v = d > t * 11.5 ? 13.2 : 9.6;
      this.offer(from, { at: c, turn: q, x, z, dx: ux, dz: uz, v, run }, { c: to }, t + 0.05, [{ kind: ROCKET, x, y: nav.y[c], z, nx: 1, nz: 0 }], BLAST);
    }
  },
  // Flugbahn frei? Acht Strahlen durch die Körpermitte.
  arc(x, y, z, vx, vz, vy, t) {
    let px = x, py = y + 0.9, pz = z;
    for (let k = 1; k <= 8; k++) {
      const T = t * k / 8.3, nx = x + vx * T, ny = y + 0.9 + vy * T - G * T * T / 2, nz = z + vz * T, l = hyp3(nx - px, ny - py, nz - pz);
      if (this.world.ray(px, py, pz, (nx - px) / l, (ny - py) / l, (nz - pz) / l, l).t < l) return false;
      px = nx; py = ny; pz = nz;
    }
    return true;
  },
});

/* ------------------------------------------------- Prüfen mit echter Physik */
// So bewegt sich ein guter Bot. Beim Prüfen kommt Streuung dazu.
export const HAND = { turn: 9, flick: 22, acc: 600, err: 0.5 * DEG, lag: 0.014, hold: 0.07 };
const blank = () => ({ f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fireTap: false });

export class Referee {
  constructor(map, world, nav) { this.map = map; this.world = world; this.nav = nav; this.runner = new Runner(nav, world); this.runner.gun = gunOf(WEAPONS); this.s = newState(); }

  // Spielt einen Trick durch. rng = null: ohne Fehler, sonst gestörter Start und menschliche Ungenauigkeit.
  // Ergebnis: ok, t (Sekunden), c (Zelle, auf der er gelandet ist), i (letzter Baustein)
  play(e, rng = null, on = null) {
    const nav = this.nav, W = this.world, R = this.runner, s = Object.assign(this.s, newState()), out = blank(), K = HAND;
    s.x = nav.X(e.from); s.y = nav.y[e.from] + 0.004; s.z = nav.Z(e.from);
    s.vx = e.dx * 8.5; s.vz = e.dz * 8.5; s.time = 20; s.ground = true; s.landT = 10; s.leftT = 9; s.airBefore = 1;
    out.yaw = yawTo(e.dx, e.dz);
    if (e.lift) { // ein Stück vor der Platte, sonst gleich auf ihr
      const p = e.lift, x = p.x - e.dx * (p.r + 1), z = p.z - e.dz * (p.r + 1), c = nav.cellAt(x, p.y + 0.3, z, 1), ok = c >= 0 && !W.solid(x, nav.y[c] + 0.01, z, R0, M.tall);
      s.x = ok ? x : p.x; s.z = ok ? z : p.z; s.y = (ok ? nav.y[c] : p.y) + 0.004;
    }
    if (rng) { // Position ±0,3 m, Tempo ±10 %, Richtung und Blick etwas daneben
      const sx = s.x + rng.range(-0.3, 0.3), sz = s.z + rng.range(-0.3, 0.3);
      if (!W.solid(sx, s.y, sz, R0, M.tall) && (e.lift || nav.walkLine(e.from, sx, sz) >= 0)) { s.x = sx; s.z = sz; }
      const a = rng.gauss(0, 12 * DEG), k = rng.range(0.9, 1.1), c = Math.cos(a), n = Math.sin(a), vx = s.vx;
      s.vx = (vx * c - s.vz * n) * k; s.vz = (vx * n + s.vz * c) * k;
      out.yaw += rng.gauss(0, 15 * DEG); out.pitch = rng.range(-0.25, 0.1);
    }
    if (e.style === BLAST) out.pitch -= 0.5; // im Spiel schaut er schon runter, während er den Werfer zieht
    R.begin(e, s, K, rng);
    const t0 = s.time;
    for (let i = 0; i < (e.style === RIDE ? 1100 : 640); i++) {
      out.f = out.r = 0; out.jump = out.jumpTap = out.slide = out.hook = out.hookTap = out.fireTap = false;
      const r = R.tick(s, out, M.tick);
      if (on?.(s, out, R)) break; // genug gesehen
      if (r) { const c = s.ground ? nav.cellAt(s.x, s.y, s.z) : -1, t = s.time - t0; return { ok: r > 0 && this.stops(s, out, on), t, c, i: R.i, s }; }
      const v = hyp2(s.vx, s.vz), k = R.i < 0 ? HOOK : e.acts[R.i]?.kind;
      step(s, out, M.tick, W);
      if (e.style !== undefined && k !== WALL && k !== RUN && v - hyp2(s.vx, s.vz) > SLAM) return { ok: false, t: s.time - t0, c: -1, i: R.i, s }; // klatscht mit vollem Schwung an eine Wand
      if (e.style === BLAST) R.echo(s, out, M.tick);
      if (s.y < nav.killY + 0.2) break;
      if (e.lift && R.i < 0) { toss(s, e.lift); continue; }
      for (const p of this.map.pads ?? []) if (s.ground && Math.abs(s.x - p.x) < p.r + 0.2 && Math.abs(s.z - p.z) < p.r + 0.2 && Math.abs(s.y - p.y) < 0.4) return { ok: false, t: s.time - t0, c: -1, i: R.i, s };
    }
    return { ok: false, t: s.time - t0, c: -1, i: R.i, s };
  }
  // Kommt er nach der Landung auch zum Stehen, oder schießt er mit dem Schwung über die nächste Kante? Ein bis zwei Zehntel, bis er gegenhält.
  stops(s, out, on) {
    const nav = this.nav, y = s.y, late = hyp2(s.vx, s.vz) > 14 ? 25 : 12;
    for (let i = 0; i < 90 && hyp2(s.vx, s.vz) > 3; i++) {
      out.f = out.r = 0; out.jumpTap = out.slide = out.hook = out.hookTap = false;
      if (i > late) this.runner.keys(out, -s.vx, -s.vz);
      on?.(s, out, this.runner);
      step(s, out, M.tick, this.world);
      if (!s.ground) { const c = nav.lands(s.x, s.y, s.z, s.vx, s.vy, s.vz); return c >= 0 && nav.y[c] > y - 1.5; }
    }
    return true;
  }
  // Erfolgsquote und mittlere Zeit aus n gestörten Versuchen. Bricht früh ab, wenn need nicht mehr zu schaffen ist.
  odds(e, n, seed, need = 0) {
    const rng = createRng(seed);
    let ok = 0, t = 0;
    for (let i = 0; i < n; i++) {
      const r = this.play(e, rng);
      if (r.ok) { ok++; t += r.t; } else if (need && (i + 1 - ok) > n * (1 - need) + 1e-9) return { odds: ok / (i + 1), t: 0, n: i + 1 };
    }
    return { odds: ok / n, t: ok ? t / ok : 0, n };
  }
}
const R0 = M.r;

Object.assign(Referee.prototype, {
  // Kommt man hier hoch? Ein paar Anläufe mit verschiedenem Abstand, einer muss klappen.
  climbs(e) {
    const nav = this.nav, dx = DX[e.dir], dz = DZ[e.dir], s = this.s, out = blank(), R = this.runner, top = nav.y[e.to];
    for (const back of [1.5, 0.75, 0]) {
      const c = back ? nav.runup(e.from, dx, dz, back) : e.from;
      if (c < 0) continue;
      for (const lead of back ? [0.9, 0.3, 0] : [0.1]) {
        Object.assign(s, newState());
        s.x = nav.X(c); s.y = nav.y[c] + 0.004; s.z = nav.Z(c); s.vx = dx * back * 5; s.vz = dz * back * 5; s.time = 20; s.ground = true; s.landT = 10;
        out.yaw = yawTo(dx, dz);
        let up = false;
        for (let i = 0; i < 190; i++) {
          out.f = 1; out.r = 0; out.jumpTap = false;
          if (up) { if (s.ground && s.time - R.pt > 0.06) { if (Math.abs(s.y - top) < 0.4) return true; break; } out.f = 0; R.fly(s, out, M.tick, true, R.tx, R.ty, R.tz, true); }
          else if ((nav.X(e.from) - s.x) * dx + (nav.Z(e.from) - s.z) * dz <= lead || s.time > 20.5) { up = out.jumpTap = true; R.begin({ to: e.to, acts: [], own: 1 }, s, HAND); R.next(s); }
          step(s, out, M.tick, this.world);
          if (s.y < nav.killY) break;
        }
      }
    }
    return false;
  },
});

/* ------------------------------------------------ Normale Kanten mit den echten Beinen */
// Springen, Klettern und Fallen: Ein echter Bot läuft aus ein paar Metern Entfernung über die Kante. Der Ablauf ist derselbe wie bei edgeTest()
// in test/travel.mjs, nur dass hier jede Kante drankommt. Ergebnis: Sekunden über dem Plan, Infinity = nicht angekommen.
const LEVELS = DIFFICULTIES.slice(0, 4).map((d) => d.s), PATIENCE = 3.5;
export function walkEdge({ map, world, nav }, e, level, seed) {
  const rng = createRng(seed), game = createGame({ map, world, bus: createBus(), rng: rng.next }), f = game.add({ id: 'x', name: 'x', kind: 'bot' });
  game.match.timed = false;
  let a = e.from;
  for (let j = 0, d0 = rng.pick([0, 2, 4, 6]); j < 8; j++) a = [d0, d0 + 2, d0 + 6].map((d) => nav.nb[a * 8 + d % 8]).find((q) => q >= 0 && nav.drop[q] > 0 && nav.pad[q] < 0) ?? a; // bis zu 4 m zurück, um Ecken herum
  const bot = new Bot('x', { name: 'x', style: { want: [], near: 0.5, roam: 1 }, skill: skillFrom({ aim: level, move: level, sense: level }), level }, { map, world, nav, rng, weapons: [] });
  bot.brain.update = () => {};
  game.spawn(f, { x: nav.X(a), y: nav.y[a] + 0.02, z: nav.Z(a), yaw: rng.range(-3, 3) });
  bot.me = f; bot.spawn(f, 0);
  const x = nav.X(e.to), y = nav.y[e.to], z = nav.Z(e.to), go = () => bot.motor.goTo(f.s, e.to, (o) => (o === e ? 0.05 - e.cost : 0)); // möglichst über diese Kante
  go();
  const plan = Math.min(bot.motor.route.eta(a), 9);
  while (game.time < plan + PATIENCE && f.alive) {
    if (hyp2(f.s.x - x, f.s.z - z) < 1.2 && Math.abs(f.s.y - y) < 0.85) return game.time - plan;
    game.tick(M.tick, new Map([['x', bot.tick(M.tick, game.time + M.tick, f, [f], { at: () => false })]]));
    if (bot.motor.route.done) go();
  }
  return Infinity;
}

/* ----------------------------------------------------------------- Helfer */
// Einer je Kern. Jeder baut sich das Netz selbst, das geht schneller, als es zu verschicken, und alle bekommen dieselben Korrekturen (apply).
export class Crew {
  constructor(map) {
    this.map = map; this.world = new World(map.solids, map.water?.y); this.nav = buildNav(map, this.world);
    this.R = new Referee(map, this.world, this.nav);
    this.flat = this.nav.edges.flat().filter((e) => e.kind !== TRICK); // Slidesprünge aus dem Bau sind nur geschätzt, die Suche findet geprüfte
  }
  get N() { return this.nav.nodes.length; }
  // Sprünge und Hochziehen mit echter Physik nachspielen, null = geht nicht, sonst Aufschlag in Sekunden.
  // Die Flüge der Sprungplatten sind schon beim Bauen mit Kollision gerechnet, die stimmen.
  weed(list) {
    const nav = this.nav, R = this.R;
    return list.map((i) => {
      const e = this.flat[i];
      if (e.kind === CLIMB) return R.climbs(e) ? 0 : null;
      const from = nav.runup(e.from, e.dx, e.dz, 2), T = { from, to: e.to, x: nav.X(e.from), z: nav.Z(e.from), dx: e.dx, dz: e.dz, v: 9.6, run: 2, acts: [], own: e.own + 0.25 };
      const o = R.odds(T, 10, 3, 0.5);
      return o.odds >= 0.5 ? (1 - o.odds) * 1.5 : null;
    });
  }
  // Mit echten Bots, runs Läufe je Stufe
  legs(list, { first, runs }) { return list.map((i) => LEVELS.map((l, k) => Array.from({ length: runs }, (_, r) => walkEdge(this, this.flat[i], l, i * 97 + k * 31 + (first + r) * 7919 + 1)))); }
  // marks: [Nummer in flat, Aufschlag oder null = weg]
  apply(marks) {
    const nav = this.nav, dead = new Set();
    for (const [i, add] of marks) { const e = this.flat[i]; if (add === null) dead.add(e); else { e.cost += add; e.own += add; } }
    nav.edges = nav.edges.map((l) => l.filter((e) => e.kind !== TRICK && !dead.has(e)));
    this.fresh();
  }
  fresh() { const nav = this.nav; nav._back = nav._pace = nav._peaks = undefined; nav.legs = null; for (const it = nav.parts(); !it.next().done;); }
  tricks(list) { for (const e of list) this.nav.edges[e.a].push(e); this.nav._back = this.nav._pace = undefined; }
  // Reisezeiten von jedem Knoten der Liste zu allen anderen, in einen gemeinsamen Speicher
  times(list, { mem }) {
    const N = this.N, D = this.base = new Float32Array(mem), T = this.tree ??= new Tree(N);
    for (const a of list) { T.run(this.nav.edges, a); D.set(T.D, a * N); }
  }
  search({ mem, stage }) { if (this.stage !== stage) { this.stage = stage; this.base = new Float32Array(mem); this.S = new Search(this.map, this.world, this.nav, this.base, this.R); } return this.S; }
  explore(list, o) {
    const S = this.search(o);
    S.found.clear();
    for (const i of list) if (o.rockets) S.rockets(i); else S.explore(i, o);
    return [[...S.found.values()]];
  }
  use(list, slim) { return [countUse(this.nav, slim, list)]; }
  vet(list, { n, need, ...o }) { this.search(o); return list.map((e) => (this.check(e, n, need) ? e : null)); }
  cost(e, t) { return t + (e.lead ?? this.nav.dist[e.from]) + this.nav.dist[e.to] + 0.1; }
  // Ein Fund wird zur Kante: runden, mit echter Physik spielen, notfalls das Ziel dahin verlegen, wo er wirklich landet, dann gestörte Versuche.
  check(e, n = 12, need = 0.8, slack = 0) {
    const nav = this.nav, R = this.R, N = this.N;
    roundTrick(e);
    let r = R.play(e);
    if (!r.ok) {
      if (r.c < 0 || nav.pad[r.c] >= 0) return false;
      e.to = r.c; e.b = nav.own[r.c]; r = R.play(e);
      if (!r.ok) return false;
    }
    const slow = Math.min(12, this.base[e.a * N + e.b]) - 0.03 + slack;
    if (e.a === e.b || this.cost(e, r.t) > slow) return false;
    const o = R.odds(e, n, 11, need);
    if (o.odds < need || this.cost(e, o.t) > slow) return false;
    e.odds = o.odds; e.own = o.t; e.cost = this.cost(e, o.t);
    return e.ok = true;
  }
  // Wege zu einem Platz, den man sonst nicht erreicht. lists: Ideen je Platz, die schnellste zuerst. Gibt je Platz die geprüften zurück.
  up(lists, { per, lone, ...o }) {
    const nav = this.nav, out = new Set(lone);
    this.search(o);
    return lists.map((list) => {
      const got = [];
      let tries = 0, here = 0;
      for (const e of list) {
        if (here >= per) break;
        if (got.some((o) => hyp2(nav.X(o.from) - nav.X(e.from), nav.Z(o.from) - nav.Z(e.from)) < 7)) continue;
        const b = e.b;
        tries++;
        if (this.check(e, 40, 0.85) && out.has(e.b)) { got.push(e); if (e.b === b) here++; }
      }
      return { got, tries };
    });
  }
  // Lange Ritte. lists: Ideen je Gegend, die schönste zuerst. Gibt die ersten per zurück, die auch gestört klappen.
  rides(lists, { per, ...o }) {
    this.search(o);
    return lists.map((list) => {
      const got = [], ends = new Set();
      for (const e of list) {
        if (got.length >= per) break;
        if (!ends.has(e.b) && this.check(e, 10, 0.8, 1.5) && this.check(e, 40, 0.85, 1.5) && !ends.has(e.b)) { ends.add(e.b); got.push(e); }
      }
      return got;
    });
  }
  leads(_, o) { this.search(o); return [this.ropes()]; }

  // Rettungsleinen: Welche Ankerpunkte ziehen einen Bot, der mit Schwung über die Kaikante geflogen ist, wieder an Land?
  // Gespielt werden viele solche Stürze, behalten wird eine kleine Auswahl, die möglichst jeden davon mehrfach abdeckt.
  ropes(max = 90, spots = 110) {
    const { nav, S } = this, W = this.R.world, t0 = performance.now(), edge = nav.falls.filter((f) => f[2] < 0), falls = [], pool = new Map(), all = anchorsOf(S.map, W, nav, 1.4);
    for (let i = 0; i < edge.length; i += Math.max(1, edge.length / spots)) {
      const [c, k] = edge[Math.floor(i)], base = Math.atan2(DZ[k], DX[k]);
      // Der Boden hinter der Kante taugt auch als Anker, solange man noch drüber schaut
      for (const q of [1.5, 3.5]) { const g = nav.cellAt(nav.X(c) - DX[k] * q, nav.y[c] + 0.3, nav.Z(c) - DZ[k] * q, 0.5); if (g >= 0) all.push({ x: nav.X(g), y: nav.y[g], z: nav.Z(g), nx: 0, ny: 1, nz: 0 }); }
      for (const [turn, v, T, up] of FALLS) {
        const s = newState(), dx = Math.cos(base + turn), dz = Math.sin(base + turn);
        Object.assign(s, { x: nav.X(c) + dx * (v * T + 0.3), y: nav.y[c] + up * T - G * T * T / 2, z: nav.Z(c) + dz * (v * T + 0.3), vx: dx * v, vz: dz * v, vy: up - G * T, time: 20, leftT: 20 - T, hopped: true });
        if (W.solid(s.x, s.y, s.z, M.r, M.tall) || [0, 0.5, -0.5, 1.1, -1.1].some((a) => nav.lands(s.x, s.y, s.z, Math.cos(base + turn + a) * v, s.vy, Math.sin(base + turn + a) * v) >= 0)) continue;
        falls.push({ s, yaw: yawTo(dx, dz), ok: 0, n: 0 });
      }
    }
    falls.forEach((f, id) => {
      const s = f.s, ey = s.y + M.eye, near = [];
      for (const A of all) {
        const dx = A.x - s.x, dy = A.y - ey, dz = A.z - s.z, d = hyp3(dx, dy, dz);
        if (d > 32 || d < 3 || dx * A.nx + dy * A.ny + dz * A.nz > -0.15 * d) continue;
        near.push([Math.abs(wrap(yawTo(dx, dz) - f.yaw)) * 0.2 + d * 0.035 - dy * 0.06, A, d]);
      }
      near.sort((a, b) => a[0] - b[0]);
      let seen = 0;
      for (const [, A, d] of near) {
        const H = W.ray(s.x, ey, s.z, (A.x - s.x) / d, (A.y - ey) / d, (A.z - s.z) / d, d + 1);
        if (Math.abs(H.t - d) > 0.3 || !nav.holds(H.brush)) continue;
        if (++seen > 14) break;
        if (!this.pulls(s, f.yaw, A)) continue;
        let p = pool.get(A);
        if (!p) pool.set(A, p = { x: Math.round(A.x * 8) / 8, y: Math.round(A.y * 8) / 8, z: Math.round(A.z * 8) / 8, saves: [] });
        p.saves.push(id); f.ok++;
      }
      f.seen = seen;
    });
    // Auswahl: immer der Punkt, der den bisher am schlechtesten versorgten Stürzen am meisten bringt
    const left = [...pool.values()], out = [];
    while (out.length < max) {
      let best = null, top = 0.4;
      for (const p of left) { let v = 0; for (const id of p.saves) v += [1, 0.35, 0.12][falls[id].n] ?? 0; if (v > top) { top = v; best = p; } }
      if (!best) break;
      left.splice(left.indexOf(best), 1);
      for (const id of best.saves) falls[id].n++;
      out.push(best);
    }
    const text = `Rettungsleinen: ${falls.length} Stürze gespielt, ${falls.filter((f) => f.ok).length} zu retten, mit ${out.length} Punkten ${falls.filter((f) => f.n).length}, ${((performance.now() - t0) / 1000).toFixed(1)} s`;
    return { points: out.map(({ x, y, z }) => ({ x, y, z })), text };
  }
  pulls(from, yaw, A) {
    const R = this.R.runner, s = copyState(from, this.R.s), out = blank();
    out.yaw = yaw;
    R.begin(rope(A), s, HAND); R.next(s);
    for (let i = 0; i < 400; i++) {
      out.f = out.r = 0; out.jumpTap = out.hook = out.hookTap = false;
      const r = R.tick(s, out, M.tick);
      if (r) return r > 0;
      step(s, out, M.tick, this.R.world);
      if (s.y < this.nav.killY + 0.1) return false;
    }
    return false;
  }
}

/* ------------------------------------------------------------------ Auslese */
// Läuft im Hauptprozess und verteilt die Arbeit. pool.map(auftrag, liste, stück, angaben) teilt eine Liste auf die Helfer auf und gibt die
// Ergebnisse in der richtigen Reihenfolge zurück, pool.all(auftrag, angaben) lässt alle dasselbe tun.
export class Harvest {
  constructor(crew, pool, log = () => {}) { this.crew = crew; this.nav = crew.nav; this.pool = pool; this.log = log; this.N = crew.N; this.ids = Array.from({ length: this.N }, (_, i) => i); }

  // Normale Kanten prüfen: erst die Bewegung für sich, dann mit echten Bots auf vier Stufen. Was nie klappt, fliegt raus, was oft hakt, wird teuer.
  async weed(real = true) {
    const { crew, pool } = this, flat = crew.flat, t0 = performance.now(), n = { jump: [0, 0], climb: [0, 0], slow: 0, dead: 0, tested: 0 };
    let ids = flat.map((_, i) => i).filter((i) => flat[i].kind === JUMP || flat[i].kind === CLIMB);
    const first = await pool.map('weed', ids, 40), marks = ids.map((i, j) => [i, first[j]]), gone = new Set();
    for (const [i, add] of marks) { const c = n[flat[i].kind === JUMP ? 'jump' : 'climb']; c[0]++; if (add === null) { c[1]++; gone.add(i); } }
    crew.apply(marks); await pool.all('apply', marks);
    if (!real) return n;
    const nav = this.nav;
    ids = flat.map((_, i) => i).filter((i) => !gone.has(i) && (flat[i].kind === JUMP || ((flat[i].kind === CLIMB || flat[i].kind === DROP) && Math.abs(nav.y[flat[i].from] - nav.y[flat[i].to]) > 0.9)));
    n.tested = ids.length;
    const runs = await pool.map('legs', ids, 12, { first: 0, runs: 1 });
    // Womit auch auf glatten Kanten zu rechnen ist: umdrehen und anlaufen
    const usual = LEVELS.map((_, k) => { const l = runs.map((r) => r[k][0]).sort((a, b) => a - b); return l[l.length >> 1]; });
    const odd = ids.map((_, j) => j).filter((j) => runs[j].some((r, k) => r[0] - usual[k] > 0.8)), more = await pool.map('legs', odd.map((j) => ids[j]), 8, { first: 1, runs: 3 });
    odd.forEach((j, q) => runs[j].forEach((r, k) => r.push(...more[q][k])));
    const verdict = [];
    for (const j of odd) {
      // Die schwächste Stufe zählt nicht mit: Für sie springt der Motor ohnehin seltener
      const by = runs[j].map((r, k) => ({ ok: r.filter((t) => t < Infinity).length / r.length, late: r.filter((t) => t < Infinity).map((t) => t - usual[k]) })), any = by.some((b) => b.ok > 0);
      if (!any) { verdict.push([ids[j], null]); n.dead++; continue; }
      const l = by.slice().sort((a, b) => a.ok - b.ok).slice(1), p = l.reduce((s, b) => s + b.ok, 0) / l.length, late = l.flatMap((b) => b.late).sort((a, b) => a - b);
      // Wer es auf zwei Stufen nie schafft, bekommt mindestens 8 s drauf: nur noch, wenn es gar keinen anderen Weg gibt
      const add = Math.max(by.filter((b) => !b.ok).length > 1 ? 8 : 0, Math.min(12, (1 - p) / Math.max(p, 0.1) * PATIENCE)) + Math.max(0, late[late.length >> 1] ?? 0);
      if (add > 0.3) { verdict.push([ids[j], add]); n.slow++; }
    }
    this.verdict = verdict.map(([i, add]) => ({ e: flat[i], add, runs: runs[ids.indexOf(i)] }));
    const home = nav.home.length;
    crew.apply(verdict); await pool.all('apply', verdict);
    this.log(`Mit echten Bots: ${n.tested} Kanten, ${odd.length} davon genauer, ${n.dead} gehen nie, ${n.slow} brauchen länger, Hauptteil ${home} -> ${nav.home.length} Knoten, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    return n;
  }
  // Reisezeiten von jedem Knoten zu jedem anderen
  async times() {
    const mem = new SharedArrayBuffer(this.N * this.N * 4);
    await this.pool.map('times', this.ids, 60, { mem });
    this.at = { mem, stage: (this.at?.stage ?? 0) + 1 }; this.base = new Float32Array(mem);
    const main = this.nav.home[0];
    this.lone = this.ids.filter((b) => this.base[main * this.N + b] === Infinity); // da kommt man ohne Tricks nicht hin
    return this.base;
  }
  // Ideen sammeln, je Knotenpaar und Art nur die schnellste
  async explore(what) {
    const t0 = performance.now(), found = new Map(), N = this.N;
    for (const l of await this.pool.map('explore', this.ids, 16, { ...this.at, walls: what === 'walls', hooks: what === 'hooks', rockets: what === 'rockets' })) for (const e of l) {
      const key = (e.a * N + e.b) * 8 + e.style, old = found.get(key);
      if (!old || e.cost < old.cost) found.set(key, e);
    }
    this.log(`${{ walls: 'Wände und Sprünge', hooks: 'Haken', rockets: 'Raketen' }[what]} durchprobiert: ${found.size} Ideen, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    return [...found.values()];
  }
  // Bei sehr vielen Ideen reicht es, von jedem dritten Knoten aus zu zählen: Die Reihenfolge ist fast dieselbe
  async count(tricks, from = null) {
    const ids = from ?? this.ids.filter((i) => tricks.length < 2e4 || i % 3 === 0), n = tricks.length, slim = { a: new Int32Array(n), b: new Int32Array(n), cost: new Float64Array(n), hook: new Uint8Array(n) };
    tricks.forEach((e, i) => { e.use = 0; slim.a[i] = e.a; slim.b[i] = e.b; slim.cost[i] = e.cost; slim.hook[i] = e.hook ? 1 : 0; });
    for (const u of await this.pool.map('use', ids, Math.ceil(ids.length / 8), slim)) tricks.forEach((e, i) => { e.use += u[i]; });
  }
  // Prüft eine Liste und gibt die Treffer zurück. Die Kanten selbst bekommen dabei ihre gemessenen Werte.
  async vet(list, n, need) {
    const res = await this.pool.map('vet', list, 10, { n, need, ...this.at });
    return list.filter((e, i) => res[i] && Object.assign(e, res[i]));
  }
  // Doppelte zusammenlegen: je Knotenpaar nur der schnellste
  unique(list) {
    const best = new Map();
    for (const e of list) { const k = e.a * this.N + e.b, o = best.get(k); if (!o || e.cost < o.cost) best.set(k, e); }
    return [...best.values()];
  }
  // Die nützlichsten Tricks einer Art. Geprüft werden immer zuerst die, über die gerade die meisten schnellsten Wege laufen.
  // lone: nur Wege, die an den schwer erreichbaren Plätzen beginnen, damit man von dort auch schön wieder wegkommt.
  async pick(found, style, quota, { rounds = 5, batch = Math.ceil(quota * 1.5), lone = false } = {}) {
    const t0 = performance.now(), from = lone ? this.lone : null, own = new Set(this.lone);
    let pool = found.filter((e) => e.style === style && (!lone || own.has(e.a))), tried = 0;
    const all = pool.length, per = new Map();
    if (!all || (lone && !from.length)) return [];
    // Je Startknoten nur die 50 mit dem größten Vorsprung, die übrigen kämen ohnehin nie dran
    pool = pool.sort((a, b) => b.gain - a.gain).filter((e) => { const k = per.get(e.a) ?? 0; per.set(e.a, k + 1); return k < 50; }).map((e) => ({ ...e })); // eigene Kopien, denn mehrere Auslesen laufen gleichzeitig über dieselben Ideen
    for (let k = 0; k < rounds; k++) {
      await this.count(pool, from);
      const want = pool.filter((e) => e.use > 0).sort((a, b) => b.use - a.use), open = want.filter((e) => !e.ok).slice(0, batch);
      if (!open.length || want.slice(0, quota * 1.5).every((e) => e.ok)) break;
      const good = new Set(await this.vet(open, 8, 0.75)), bad = new Set(open.filter((e) => !good.has(e)));
      tried += open.length;
      pool = pool.filter((e) => !bad.has(e));
    }
    let good = this.unique(pool.filter((e) => e.ok));
    const sound = good.length;
    for (;;) { // Ausdünnen: Die am wenigsten gebrauchten fallen weg, dann wird neu gezählt. Höchstens ein paar je Start und Ziel, damit sie sich verteilen.
      await this.count(good, from);
      good.sort((a, b) => b.use - a.use);
      const a = new Map(), b = new Map(), keep = good.filter((e) => { const p = a.get(e.a) ?? 0, q = b.get(e.b) ?? 0; if (p > 2 || q > 3 || !e.use) return false; a.set(e.a, p + 1); b.set(e.b, q + 1); return true; });
      const done = keep.length === good.length && good.length <= quota;
      good = keep.slice(0, Math.max(quota, Math.floor(good.length * 0.7)));
      if (done) break;
    }
    good = await this.vet(good, 40, 0.85);
    this.log(`${STYLE[style]}${lone ? ' von oben' : ''}: ${all} gefunden, ${tried} geprüft, ${sound} klappen, ${good.length} behalten, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    return good;
  }
  // Tricks zu Plätzen, die man sonst nicht erreicht. per: so viele je Platz, von verschiedenen Stellen aus.
  async up(found, per = 2) {
    const { base, lone, N } = this, main = this.nav.home[0], t0 = performance.now(), by = new Map(lone.map((b) => [b, []]));
    for (const e of found) if (by.has(e.b) && base[main * N + e.a] < Infinity) by.get(e.b).push(e);
    const lists = [...by.values()].filter((l) => l.length).map((l) => l.sort((p, q) => p.own - q.own).slice(0, 90)), res = await this.pool.map('up', lists, 1, { per, lone, ...this.at });
    const good = this.unique(res.flatMap((r) => r.got));
    this.log(`Hoch hinaus: ${lone.length} Plätze, ${res.reduce((a, r) => a + r.tries, 0)} geprüft, ${good.length} Wege zu ${new Set(good.map((e) => e.b)).size} Plätzen, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    return good;
  }
  // Lange Ritte, über die ganze Karte verteilt: je Gegend (6 m) und Fahrtrichtung die paar schönsten. Sie müssen nicht schneller sein als Laufen,
  // die Bots nehmen sie auch nur zum Spaß.
  async rides(list, per = 2, most = 120) {
    const nav = this.nav, by = new Map(), t0 = performance.now(), fun = (e) => Math.min(e.acts[0].len, 40) * 0.1 + Math.min(e.gain, 4);
    for (const e of list) {
      const a = e.acts[0], k = [nav.X(e.from) / 6, nav.y[e.from] / 3, nav.Z(e.from) / 6, a.side, a.nx * 2, a.nz * 2].map(Math.round).join();
      if (a.len > 9) (by.get(k) ?? by.set(k, []).get(k)).push(e);
    }
    const lists = [...by.values()].map((l) => l.sort((p, q) => fun(q) - fun(p)).slice(0, 16).map((e) => ({ ...e, acts: e.acts.map((a) => ({ ...a })) })));
    const good = this.unique((await this.pool.map('rides', lists, 2, { per, ...this.at })).flat()).sort((p, q) => fun(q) - fun(p)).slice(0, most);
    this.log(`Lange Ritte: ${lists.length} Gegenden, ${good.length} behalten, im Schnitt ${(good.reduce((a, e) => a + e.acts[0].len, 0) / (good.length || 1)).toFixed(0)} m, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    return good;
  }
  async ropes() {
    const [r] = await this.pool.map('leads', [0], 1, this.at);
    this.log(r.text);
    return r.points;
  }
}
// So geht man baden: Winkel zur Kante, Tempo, Zeit seit der Kante, Absprung. Normaler Hop, schneller Hop schräg, nach einem Haken, einfach drüber gelaufen.
const FALLS = [[0, 9.6, 0.25, M.jump], [0.6, 13, 0.25, M.jump], [-0.6, 13, 0.25, M.jump], [0, 22, 0.2, M.jump], [0.3, 11, 0.1, 0]];
