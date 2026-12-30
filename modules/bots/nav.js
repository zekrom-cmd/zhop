// Wegenetz: entsteht vollautomatisch aus den Kollisionskörpern, funktioniert also auf jeder Karte.
//
// 1. Zellen: Für jede Stelle im 0,5-m-Raster wird exakt ausgerechnet, auf welchen Höhen die Spielerbox stehen kann.
// 2. Nachbarn: Zellen, zwischen denen man laufen kann (Stufen bis M.step).
// 3. Knoten: Etwa alle 3 m einer, dazu Kanten zum Laufen, Fallen, Hochziehen, Springen und für Sprungplatten.
// Kosten sind Sekunden.
import { M } from '../../js/move.js';
import { Heap, hyp2 } from './core.js';

export const CS = 0.5;                    // Rasterweite
export const WALK = 0, DROP = 1, CLIMB = 2, JUMP = 3, PAD = 4, TRICK = 5;
export const KIND = ['walk', 'drop', 'climb', 'jump', 'pad', 'trick'];
export const DX = [1, 1, 0, -1, -1, -1, 0, 1], DZ = [0, 1, 1, 1, 0, -1, -1, -1];

const RUN = 11;                           // Durchschnittstempo für die Kosten
const CLIMB_MAX = 2.66;                   // Sprung plus Hochziehen
const NODE_R = 2.9;                       // Abstand der Knoten

export function buildNav(map, world) {
  const nav = new Nav(map, world);
  nav.cells();
  nav.links();
  nav.fields();
  nav.graph();
  return nav;
}

export class Nav {
  constructor(map, world) {
    this.map = map; this.world = world;
    this.killY = map.killY ?? -1e9;
    this.x0 = Math.floor(map.min[0]) - 1; this.z0 = Math.floor(map.min[2]) - 1;
    this.nx = Math.ceil((map.max[0] + 1 - this.x0) / CS) + 1;
    this.nz = Math.ceil((map.max[2] + 1 - this.z0) / CS) + 1;
    this.heap = new Heap(4096);
  }

  /* ---------------------------------------------------------------- Zellen */
  // In welchen Höhen (Fußpunkt) steckt die Spielerbox an dieser Stelle in einem Körper?
  column(x, z, h = M.tall, r = M.r) {
    const list = [], hy = h / 2;
    this.world._each(x - r, -1e4, z - r, x + r, 1e4, z + r, (b) => {
      const P = b.hull;
      let lo = -1e9, hi = 1e9, up = 1;
      for (let i = 0; i < P.length; i += 4) {
        const nx = P[i], ny = P[i + 1], nz = P[i + 2];
        const s = P[i + 3] + Math.abs(nx) * r + Math.abs(ny) * hy + Math.abs(nz) * r - nx * x - nz * z - ny * hy;
        if (ny > 1e-6) { const y = s / ny; if (y < hi) { hi = y; up = ny; } }
        else if (ny < -1e-6) { const y = s / ny; if (y > lo) lo = y; }
        else if (s <= 1e-9) return;
      }
      if (lo < hi) list.push([lo, hi, up]);
    });
    list.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const s of list) {
      const t = out[out.length - 1];
      if (t && s[0] <= t[1] + 0.03) { if (s[1] > t[1]) { t[1] = s[1]; t[2] = s[2]; } } else out.push(s.slice());
    }
    return out;
  }

  cells() {
    const { nx, nz, x0, z0 } = this;
    const start = new Int32Array(nx * nz + 1), Y = [], C = [], IX = [], IZ = [];
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      start[iz * nx + ix] = Y.length;
      const col = this.column(x0 + ix * CS, z0 + iz * CS);
      for (let i = 0; i < col.length; i++) {
        const gap = (i + 1 < col.length ? col[i + 1][0] : 1e3) - col[i][1];
        if (gap < 0.05 || col[i][2] < M.walk || col[i][1] <= this.killY + 0.1) continue;
        Y.push(col[i][1]); C.push(Math.min(gap, 99)); IX.push(ix); IZ.push(iz);
      }
    }
    start[nx * nz] = Y.length;
    this.n = Y.length; this.start = start;
    this.y = Float32Array.from(Y); this.clear = Float32Array.from(C);
    this.ix = Int16Array.from(IX); this.iz = Int16Array.from(IZ);
    // Sprungplatten: Wer drüberläuft, fliegt. Zum normalen Laufen sind diese Zellen gesperrt.
    this.pad = new Int8Array(this.n).fill(-1);
    (this.map.pads ?? []).forEach((p, k) => {
      for (let c = 0; c < this.n; c++) {
        if (Math.abs(this.y[c] - p.y) < 0.6 && hyp2(this.X(c) - p.x, this.Z(c) - p.z) < p.r + 0.15) this.pad[c] = k;
      }
    });
  }
  X(c) { return this.x0 + this.ix[c] * CS; }
  Z(c) { return this.z0 + this.iz[c] * CS; }

  // Zelle unter einem Fußpunkt. slack: so weit darf der Boden über dem Punkt liegen.
  cellAt(x, y, z, slack = 0.6, spread = 1) {
    const ix = Math.round((x - this.x0) / CS), iz = Math.round((z - this.z0) / CS);
    let best = -1, score = 1e9;
    for (let dz = -spread; dz <= spread; dz++) for (let dx = -spread; dx <= spread; dx++) {
      const i = ix + dx, k = iz + dz;
      if (i < 0 || k < 0 || i >= this.nx || k >= this.nz) continue;
      for (let c = this.start[k * this.nx + i], e = this.start[k * this.nx + i + 1]; c < e; c++) {
        const down = y - this.y[c];
        if (down < -slack) break;
        const off = hyp2(this.x0 + i * CS - x, this.z0 + k * CS - z);
        const s = Math.max(0, down) * (off < 0.4 ? 1 : 1.15) + (down < 0 ? -down : 0) + off * 1.4;
        if (s < score) { score = s; best = c; }
      }
    }
    return best;
  }

  /* --------------------------------------------------------------- Nachbarn */
  near(c, k) { // Zelle im Nachbarfeld, zu der man ohne Sprung laufen kann
    const i = this.ix[c] + DX[k], j = this.iz[c] + DZ[k];
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return -1;
    const y = this.y[c];
    let best = -1, d = M.step;
    for (let b = this.start[j * this.nx + i], e = this.start[j * this.nx + i + 1]; b < e; b++) {
      const dy = this.y[b] - y, a = Math.abs(dy);
      if (a <= d && (dy <= 0 ? this.clear[b] >= -dy : this.clear[c] >= dy)) { d = a; best = b; }
    }
    return best;
  }

  links() {
    const n = this.n, nb = new Int32Array(n * 8).fill(-1);
    for (let c = 0; c < n; c++) for (let k = 0; k < 8; k += 2) nb[c * 8 + k] = this.near(c, k);
    for (let c = 0; c < n; c++) for (let k = 1; k < 8; k += 2) {
      const a = nb[c * 8 + k - 1], b = nb[c * 8 + ((k + 1) & 7)];
      if (a < 0 || b < 0) continue;
      const p = nb[a * 8 + ((k + 1) & 7)], q = nb[b * 8 + k - 1];
      if (p >= 0 && p === q) nb[c * 8 + k] = p;
    }
    this.nb = nb;
  }

  // Abstand zur nächsten Wand und zur nächsten Kante, in Zellen
  fields() {
    const n = this.n, wall = new Uint8Array(n).fill(255), drop = new Uint8Array(n).fill(255);
    const falls = []; // [Zelle, Richtung, Zielzelle oder -1 für Wasser, Art]
    const wq = [], dq = [];
    for (let c = 0; c < n; c++) {
      for (let k = 0; k < 8; k += 2) {
        if (this.nb[c * 8 + k] >= 0) continue;
        const x = this.X(c) + DX[k] * CS, z = this.Z(c) + DZ[k] * CS, y = this.y[c];
        if (this.world.solid(x, y + 0.03, z, M.r, M.tall)) {
          if (wall[c]) { wall[c] = 0; wq.push(c); }
          const b = this.ledge(c, k);
          if (b >= 0) falls.push([c, k, b, CLIMB]);
        } else {
          if (drop[c]) { drop[c] = 0; dq.push(c); }
          falls.push([c, k, this.below(c, k), DROP]);
        }
      }
    }
    for (const [q, f] of [[wq, wall], [dq, drop]]) {
      for (let i = 0; i < q.length; i++) {
        const c = q[i];
        for (let k = 0; k < 8; k++) { const b = this.nb[c * 8 + k]; if (b >= 0 && f[b] > f[c] + 1) { f[b] = f[c] + 1; q.push(b); } }
      }
    }
    this.wall = wall; this.drop = drop; this.falls = falls;
  }
  below(c, k) { // Wo lande ich, wenn ich hier über die Kante gehe?
    const i = this.ix[c] + DX[k], j = this.iz[c] + DZ[k], y = this.y[c];
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return -1;
    let best = -1;
    for (let b = this.start[j * this.nx + i], e = this.start[j * this.nx + i + 1]; b < e; b++) if (this.y[b] < y && this.y[b] + this.clear[b] >= y - 0.02) best = b;
    return best;
  }
  ledge(c, k) { // Kante, auf die man springen und sich hochziehen kann
    const i = this.ix[c] + DX[k], j = this.iz[c] + DZ[k], y = this.y[c];
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return -1;
    for (let b = this.start[j * this.nx + i], e = this.start[j * this.nx + i + 1]; b < e; b++) {
      const dy = this.y[b] - y;
      if (dy > M.step && dy <= CLIMB_MAX && this.clear[c] >= dy + 0.12) return b;
    }
    return -1;
  }
  // Kosten für einen Schritt, dicht an Wand oder Kante etwas teurer
  stepCost(c, b, k) {
    const e = Math.min(this.wall[b], this.drop[b] + (this.drop[b] ? 1 : 0));
    return (k & 1 ? CS * Math.SQRT2 : CS) / RUN * (e === 0 ? 2.2 : e === 1 ? 1.35 : 1) * (this.pad[b] >= 0 ? 30 : 1);
  }

  /* ----------------------------------------------------------------- Knoten */
  graph() {
    const n = this.n, H = this.heap;
    const rank = Array.from({ length: n }, (_, c) => c);
    const score = new Float32Array(n);
    for (let c = 0; c < n; c++) score[c] = Math.min(this.wall[c], this.drop[c], 4) + ((c * 2654435761) >>> 0) / 4294967296 * 0.9 - (this.pad[c] >= 0 ? 9 : 0);
    rank.sort((a, b) => score[b] - score[a]);
    const cover = new Float64Array(n).fill(1e9), nodes = [];
    const R = NODE_R / RUN;
    for (const c of rank) {
      if (cover[c] <= R) continue;
      nodes.push(c);
      cover[c] = 0; H.clear(); H.push(0, c);
      while (H.n) {
        const a = H.pop(), d = H.top;
        if (d > cover[a]) continue;
        for (let k = 0; k < 8; k++) {
          const b = this.nb[a * 8 + k];
          if (b < 0) continue;
          const e = d + (k & 1 ? CS * Math.SQRT2 : CS) / RUN;
          if (e <= R && e < cover[b]) { cover[b] = e; H.push(e, b); }
        }
      }
    }
    // Jede Zelle gehört zum nächsten Knoten
    const dist = new Float64Array(n).fill(1e9), own = new Int32Array(n).fill(-1);
    H.clear();
    nodes.forEach((c, i) => { dist[c] = 0; own[c] = i; H.push(0, c); });
    while (H.n) {
      const a = H.pop(), d = H.top;
      if (d > dist[a] + 1e-9) continue;
      for (let k = 0; k < 8; k++) {
        const b = this.nb[a * 8 + k];
        if (b < 0) continue;
        const e = d + this.stepCost(a, b, k);
        if (e < dist[b]) { dist[b] = e; own[b] = own[a]; H.push(e, b); }
      }
    }
    this.nodes = Int32Array.from(nodes); this.own = own; this.dist = dist;
    const N = nodes.length;
    this.edges = Array.from({ length: N }, () => []);
    const best = new Map();
    const offer = (c, b, cost, kind, extra) => {
      const a = own[c], z = own[b];
      if (a === z) return;
      const key = (a * N + z) * 8 + kind, all = dist[c] + cost + dist[b], old = best.get(key);
      if (!old || all < old.cost) best.set(key, { a, b: z, from: c, to: b, cost: all, own: cost, kind, ...extra });
    };
    for (let c = 0; c < n; c++) for (let k = 0; k < 8; k++) {
      const b = this.nb[c * 8 + k];
      if (b >= 0 && own[b] !== own[c]) offer(c, b, this.stepCost(c, b, k), WALK);
    }
    for (const [c, k, b, kind] of this.falls) {
      if (b < 0) continue;
      const dy = Math.abs(this.y[b] - this.y[c]);
      if (kind === DROP) offer(c, b, 0.06 + Math.sqrt(2 * dy / M.gravity) * 0.55, DROP, { dir: k });
      else offer(c, b, 0.42 + dy * 0.17, CLIMB, { dir: k });
    }
    for (const e of best.values()) this.edges[e.a].push(e);
    this.jumps();
    this.padLinks();
    this.back = Array.from({ length: N }, () => []);
    for (const l of this.edges) for (const e of l) this.back[e.b].push(e);
    this.parts();
  }

  // Sprünge über Lücken: Flugbahn übers Raster rechnen und schauen, wo sie landet.
  jumps() {
    const N = this.nodes.length, seen = new Map();
    const add = (e) => {
      const key = e.a * N + e.b, old = seen.get(key);
      if (!old || e.cost < old.cost) seen.set(key, e);
    };
    for (const [c, k, , kind] of this.falls) {
      if (kind !== DROP || this.pad[c] >= 0) continue;
      for (let q = -2; q <= 2; q++) {
        const a = Math.atan2(DZ[k], DX[k]) + q * Math.PI / 8, dx = Math.cos(a), dz = Math.sin(a);
        // Anlauf: mindestens 2 m freie Bahn hinter der Kante
        if (!this.runup(c, dx, dz, 2)) continue;
        for (const v of [9.4, 13]) {
          const land = this.fly(c, dx, dz, v);
          if (land && this.own[land.c] !== this.own[c]) {
            const time = land.t + 0.05;
            add({ a: this.own[c], b: this.own[land.c], from: c, to: land.c, cost: this.dist[c] + time + this.dist[land.c] + 0.12, own: time, kind: JUMP, v, dx, dz, gap: land.d });
          }
        }
      }
    }
    // Nur behalten, was gegenüber dem Laufweg wirklich Zeit spart
    const byNode = new Map();
    for (const e of seen.values()) { if (!byNode.has(e.a)) byNode.set(e.a, []); byNode.get(e.a).push(e); }
    const keep = [];
    for (const [a, list] of byNode) {
      const far = this.reach(a, 6);
      for (const e of list) if ((far.get(e.b) ?? 1e9) > e.cost * 1.25 + 0.15) keep.push(e);
    }
    for (const e of keep) this.edges[e.a].push(e);
    this.jumpCount = keep.length;
  }
  runup(c, dx, dz, len) {
    const x = this.X(c), z = this.Z(c);
    let a = c;
    for (let s = 0.25; s <= len; s += 0.25) {
      a = this.walkTo(a, x - dx * s, z - dz * s);
      if (a < 0) return false;
    }
    return true;
  }
  walkTo(c, x, z) { // Schritt zur Zelle bei (x, z), höchstens ein Feld weit
    const di = Math.round((x - this.x0) / CS) - this.ix[c], dj = Math.round((z - this.z0) / CS) - this.iz[c];
    if (!di && !dj) return c;
    if (Math.abs(di) > 1 || Math.abs(dj) > 1) return -1;
    for (let k = 0; k < 8; k++) if (DX[k] === di && DZ[k] === dj) return this.nb[c * 8 + k];
    return -1;
  }
  fly(c, dx, dz, v) {
    const x = this.X(c), z = this.Z(c), y = this.y[c];
    let prev = y;
    for (let s = 0.25; s < 16; s += 0.25) {
      const t = s / v, h = y + M.jump * t - M.gravity * t * t / 2;
      if (h < this.killY) return null;
      const ix = Math.round((x + dx * s - this.x0) / CS), iz = Math.round((z + dz * s - this.z0) / CS);
      if (ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz) return null;
      const q = iz * this.nx + ix;
      let free = false;
      for (let b = this.start[q], e = this.start[q + 1]; b < e; b++) {
        const f = this.y[b];
        if (h >= f && h <= f + this.clear[b]) free = true;
        if (s > 1 && prev >= f - 0.02 && h <= f + 0.02 && t > 0.2) return this.landing(b, s, t);
        // Knapp drunter: hochziehen
        if (s > 1 && h < f && f - h <= M.ledge - 0.12 && t > 0.12 && this.clear[b] > 0.1) return this.landing(b, s, t + 0.18);
      }
      if (!free && this.world.solid(x + dx * s, h, z + dz * s, M.r, M.tall)) return null;
      prev = h;
    }
    return null;
  }
  landing(b, d, t) { return this.pad[b] >= 0 ? null : { c: b, d, t }; }

  // Sprungplatten: Flug mit fester Geschwindigkeit, dabei darf in der Luft gelenkt werden.
  padLinks() {
    (this.map.pads ?? []).forEach((p, i) => {
      const c0 = this.cellAt(p.x, p.y + 0.1, p.z);
      if (c0 < 0) return;
      const from = this.own[c0], found = new Map();
      for (let q = 0; q < 24; q++) {
        const a = q / 24 * Math.PI * 2;
        for (const push of [0, 3, 6, 9]) {
          if (!push && q) continue;
          const vx = p.vx + Math.cos(a) * push, vz = p.vz + Math.sin(a) * push, v = hyp2(vx, vz);
          const land = this.throwFrom(p.x, p.y, p.z, vx, p.vy, vz);
          if (!land || v > 14) continue;
          const b = this.own[land.c], old = found.get(b);
          if (!old || land.t < old.t) found.set(b, { ...land, vx, vz });
        }
      }
      for (const [b, l] of found) {
        if (b === from || this.drop[l.c] < 1) continue;
        this.edges[from].push({ a: from, b, from: c0, to: l.c, cost: this.dist[c0] + l.t + this.dist[l.c] + 0.2, own: l.t, kind: PAD, pad: i, vx: l.vx, vz: l.vz });
      }
    });
  }
  throwFrom(x, y, z, vx, vy, vz) {
    const W = this.world, dt = 1 / 32;
    for (let t = 0; t < 4; t += dt) {
      const H = W.box(x, y + 0.02, z, vx * dt, vy * dt, vz * dt, M.r, M.tall);
      x += vx * dt * H.t; y += vy * dt * H.t; z += vz * dt * H.t;
      if (H.t < 1) {
        if (H.ny >= M.walk) { const c = this.cellAt(x, y + 0.1, z); return c < 0 ? null : { c, t }; }
        return null;
      }
      vy -= M.gravity * dt;
      if (y < this.killY) return null;
    }
    return null;
  }

  // Dijkstra über die Knoten bis zu einer Grenze (Sekunden)
  reach(a, limit) {
    const D = new Map([[a, 0]]), H = new Heap(256);
    H.push(0, a);
    while (H.n) {
      const i = H.pop(), d = H.top;
      if (d > D.get(i)) continue;
      for (const e of this.edges[i]) {
        const t = d + this.dist[this.nodes[i]] + e.cost;
        if (t < limit && t < (D.get(e.b) ?? 1e9)) { D.set(e.b, t); H.push(t, e.b); }
      }
    }
    return D;
  }

  // Größter zusammenhängender Bereich: Nur dort laufen Bots herum.
  parts() {
    const N = this.nodes.length, order = [], low = new Int32Array(N).fill(-1), num = new Int32Array(N).fill(-1), comp = new Int32Array(N).fill(-1);
    const stack = [], on = new Uint8Array(N);
    let id = 0, cs = 0;
    for (let r = 0; r < N; r++) { // Tarjan ohne Rekursion
      if (num[r] >= 0) continue;
      const call = [[r, 0]];
      while (call.length) {
        const f = call[call.length - 1], v = f[0];
        if (f[1] === 0) { num[v] = low[v] = id++; stack.push(v); on[v] = 1; }
        if (f[1] < this.edges[v].length) {
          const w = this.edges[v][f[1]++].b;
          if (num[w] < 0) call.push([w, 0]);
          else if (on[w]) low[v] = Math.min(low[v], num[w]);
        } else {
          call.pop();
          if (low[v] === num[v]) { let w; do { w = stack.pop(); on[w] = 0; comp[w] = cs; } while (w !== v); cs++; }
          if (call.length) { const u = call[call.length - 1][0]; low[u] = Math.min(low[u], low[v]); }
        }
      }
    }
    const size = new Int32Array(cs);
    for (let i = 0; i < N; i++) size[comp[i]]++;
    let main = 0;
    for (let i = 1; i < cs; i++) if (size[i] > size[main]) main = i;
    this.comp = comp; this.mainPart = main; this.compSize = size;
    for (let i = 0; i < N; i++) if (comp[i] === main) order.push(i);
    this.home = Int32Array.from(order);
  }

  /* ------------------------------------------------------------- Wegsuche */
  // A* über die Knoten. allow(edge) -> Aufschlag in Sekunden oder Infinity.
  path(from, to, allow) {
    if (from < 0 || to < 0) return null;
    const a = this.own[from], z = this.own[to];
    if (a < 0 || z < 0) return null;
    const N = this.nodes.length;
    if (!this._g) { this._g = new Float64Array(N); this._mark = new Int32Array(N); this._via = new Array(N); this._run = 0; }
    const run = ++this._run, G = this._g, mark = this._mark, via = this._via, H = this.heap;
    const tx = this.X(to), ty = this.y[to], tz = this.Z(to);
    const guess = (i) => { const c = this.nodes[i]; return (hyp2(this.X(c) - tx, this.Z(c) - tz)) / 13 + Math.max(0, ty - this.y[c]) * 0.05; };
    H.clear(); G[a] = 0; mark[a] = run; via[a] = null;
    H.push(guess(a), a);
    const done = this._done ?? (this._done = new Int32Array(N));
    while (H.n) {
      const i = H.pop();
      if (done[i] === run) continue;
      done[i] = run;
      if (i === z) break;
      for (const e of this.edges[i]) {
        const extra = allow ? allow(e) : 0;
        if (extra === Infinity) continue;
        const g = G[i] + e.cost + extra;
        if (mark[e.b] !== run || g < G[e.b] - 1e-9) { mark[e.b] = run; G[e.b] = g; via[e.b] = e; H.push(g + guess(e.b), e.b); }
      }
    }
    if (mark[z] !== run) return null;
    const out = [];
    for (let i = z; via[i]; i = via[i].a) out.push(via[i]);
    out.reverse();
    out.time = G[z];
    return out;
  }

  // Kann man geradeaus laufen? Gibt die letzte erreichte Zelle zurück oder -1.
  walkLine(c, x, z, wall = 0, drop = 0) {
    const sx = this.X(c), sz = this.Z(c), d = hyp2(x - sx, z - sz), steps = Math.ceil(d / 0.25);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const b = this.walkTo(c, sx + (x - sx) * t, sz + (z - sz) * t);
      if (b < 0) return -1;
      if (b !== c && this.pad[b] >= 0) return -1;
      if (b !== c && i > 3 && i < steps - 2 && (this.wall[b] < wall || this.drop[b] < drop)) return -1;
      c = b;
    }
    return c;
  }
}
