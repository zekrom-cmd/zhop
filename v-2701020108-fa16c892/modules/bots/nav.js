// Wegenetz: entsteht vollautomatisch aus den Kollisionskörpern, funktioniert also auf jeder Karte.
//
// 1. Zellen: Für jede Stelle im 0,5-m-Raster wird exakt ausgerechnet, auf welchen Höhen die Spielerbox stehen kann.
// 2. Nachbarn: Zellen, zwischen denen man laufen kann (Stufen bis M.step).
// 3. Knoten: Etwa alle 3 m einer, dazu Kanten zum Laufen, Fallen, Hochziehen, Springen und für Sprungplatten.
// Kosten sind Sekunden.
//
// Das Bauen dauert ein paar hundert Millisekunden. Deshalb rechnet tools/bake.mjs jede Karte einmal vor, prüft dabei die Sprünge mit der
// echten Physik und sucht Tricks. openNav() lädt das Ergebnis in wenigen Millisekunden oder baut neu, wenn es nicht zur Karte passt.
import { M } from '../../js/move.js';
import { Heap, hyp2 } from './core.js';
import { ByteReader, ByteWriter, fromBase64, toBase64 } from './bytes.js';
import { HOOK, ROCKET, SLIDE, readTrick, writeTrick } from './tricks.js';

export const CS = 0.5;                    // Rasterweite
const NUDGE = [0, -0.02, 0.02, -0.05, 0.05, -0.08, 0.08, -0.12, 0.12];
export const WALK = 0, DROP = 1, CLIMB = 2, JUMP = 3, PAD = 4, TRICK = 5;
export const KIND = ['walk', 'drop', 'climb', 'jump', 'pad', 'trick'];
export const DX = [1, 1, 0, -1, -1, -1, 0, 1], DZ = [0, 1, 1, 1, 0, -1, -1, -1];
export const HOOK_GAP = M.hookCd - 1;     // Pause zwischen zwei Haken-Kanten: Die Abklingzeit läuft schon im Flug, und der nächste Anlauf dauert auch

const RUN = 11;                           // Durchschnittstempo für die Kosten
const CLIMB_MAX = 2.66;                   // Sprung plus Hochziehen
const NODE_R = 2.9;                       // Abstand der Knoten
const MAX_FIELDS = 6e5;                   // größer wird das Raster nicht (rund 380 x 380 m)
// Auf diese Schritte wird gerundet, damit ein gespeichertes Netz exakt dem gebauten entspricht
const QY = 256, QC = 32, QT = 256;
const FORMAT = 4;                         // hochzählen, wenn sich Aufbau oder Inhalt der Datei ändert
const quant = (v, q) => Math.round(v * q) / q;

// old: vorberechnete Datei, die nicht mehr genau zur Karte passt. Daraus kommen die Tricks, deren Umgebung noch steht.
export function buildNav(map, world, old = null) {
  const it = navSteps(map, world, old);
  for (;;) { const r = it.next(); if (r.done) return r.value; }
}
// Dasselbe in Portionen von höchstens etwa einer halben Millisekunde. Nach jeder kommt ein yield, am Ende das fertige Netz.
export function* navSteps(map, world, old = null) {
  const nav = new Nav(map, world);
  yield* nav.cells();
  yield* nav.links();
  yield* nav.fields();
  yield* nav.graph();
  if (old) yield* nav.graft(old);
  return nav;
}

// Fertiges Netz, vorberechnete Datei (Inhalt von *.nav.js) oder nichts -> Netz. Passt die Datei nicht zur Karte, wird neu gebaut.
export function openNav(map, world, file) {
  if (file instanceof Nav) return file;
  return loadNav(map, world, file) ?? buildNav(map, world, file);
}
const sound = (file) => { const f = file?.default ?? file; return f?.data && f.v === FORMAT && f.size === f.data.length ? f : null; };
export function loadNav(map, world, file) {
  for (const it = loadSteps(map, world, file); ;) { const r = it.next(); if (r.done) return r.value; }
}
// Laden in Portionen: Beim ersten Mal ist der Code im Browser noch kalt, am Stück wären das leicht 50 ms in einem Bild.
export function* loadSteps(map, world, file) {
  const f = sound(file);
  if (!f || f.hash !== mapHash(map)) return null;
  yield;
  const nav = new Nav(map, world), data = fromBase64(f.data);
  yield;
  yield* nav.readSteps(new ByteReader(data));
  return nav;
}

// Prüfsumme über Körper, Sprungplatten und Körpermaße des Spielers. Der krumme Faktor sorgt dafür, dass kein glatter Wert genau
// zwischen zwei ganzen Zahlen liegt: sin und cos weichen je nach Browser in der letzten Stelle ab.
export function mapHash(map) {
  let h = 0x9747b28c | 0;
  const add = (v) => { h = Math.imul(h ^ Math.round(v * 977.31), 0x5bd1e995); h ^= h >>> 15; };
  for (const b of map.solids) for (const v of b.verts) { add(v[0]); add(v[1]); add(v[2]); }
  for (const p of map.pads ?? []) { add(p.x); add(p.y); add(p.z); add(p.r); add(p.vx); add(p.vy); add(p.vz); }
  add(map.killY ?? 0);
  for (const k of ['r', 'tall', 'low', 'step', 'walk', 'gravity', 'jump', 'ledge']) add(M[k]);
  return h >>> 0;
}

export class Nav {
  constructor(map, world) {
    this.map = map; this.world = world;
    this.killY = map.killY ?? -1e9;
    // Grenzen aus den Körpern, denn nur auf ihnen kann man stehen. map.min/max zählt erst, wenn das Raster sonst riesig würde.
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const b of map.solids) for (const [i, k] of [[0, 0], [1, 2]]) { lo[i] = Math.min(lo[i], b.min[k]); hi[i] = Math.max(hi[i], b.max[k]); }
    if (!(hi[0] >= lo[0])) lo.fill(0), hi.fill(0);
    if ((hi[0] - lo[0]) * (hi[1] - lo[1]) / CS / CS > MAX_FIELDS) for (const [i, k] of [[0, 0], [1, 2]]) {
      const half = Math.sqrt(MAX_FIELDS) * CS / 2, m = map.min && map.max ? (map.min[k] + map.max[k]) / 2 : 0;
      lo[i] = Math.max(lo[i], m - half); hi[i] = Math.min(hi[i], m + half);
    }
    this.x0 = Math.floor(lo[0]) - 1; this.z0 = Math.floor(lo[1]) - 1;
    this.nx = Math.ceil((hi[0] + 1 - this.x0) / CS) + 1;
    this.nz = Math.ceil((hi[1] + 1 - this.z0) / CS) + 1;
    this.heap = new Heap(4096);
    this.ropes = []; // Ankerpunkte für den Haken, die einen Sturz ins Wasser retten (aus tools/bake.mjs)
    this.roof = (map.max?.[1] ?? Infinity) + 8;
  }
  // Unsichtbare Wand um die Karte herum, viel höher als alles andere. Niedrige unsichtbare Körper (Treppen, Figuren) tragen dagegen wirklich.
  rim(b) { return !!b.sky || (!!b.clip && b.max[1] > this.roof); }
  // Darf ein Haken an diesem Körper hängen? An Glattem rutscht er ab, und an einer unsichtbaren Wand sähe es nach Schummeln aus.
  holds(b) { return !!b && !b.slick && !this.rim(b); }

  /* ---------------------------------------------------------------- Zellen */
  // In welchen Höhen (Fußpunkt) steckt die Spielerbox an dieser Stelle in einem Körper?
  // Lücke, genau so breit wie der Körper: Gerechnet passt er hinein, die Physik zählt Berühren aber als fest, und er bleibt darin stecken.
  // Frei ist die Stelle, wenn er irgendwo im Umkreis von 12 cm Luft hat, direkt an einer einzelnen Wand ist das immer so.
  tight(x, y, z) {
    const W = this.world, full = (x, z) => W.box(x, y + 0.06, z, 0, 0.001, 0, M.r, M.low).solid && W.box(x, y + 0.02, z, 0, 0.001, 0, M.r, M.low).solid && W.box(x, y + 0.3, z, 0, 0.001, 0, M.r, M.low).solid;
    if (!full(x, z)) return false;
    for (const a of NUDGE) for (const b of NUDGE) if (!full(x + a, z + b)) return false;
    return true;
  }
  column(x, z, h = M.tall, r = M.r) {
    const list = [], hy = h / 2;
    this.world._each(x - r, -1e4, z - r, x + r, 1e4, z + r, (b) => {
      if (b.air) return; // hält nur Strahlen auf
      const P = b.hull;
      let lo = -1e9, hi = 1e9, up = 1;
      for (let i = 0; i < P.length; i += 4) {
        const nx = P[i], ny = P[i + 1], nz = P[i + 2];
        const s = P[i + 3] + Math.abs(nx) * r + Math.abs(ny) * hy + Math.abs(nz) * r - nx * x - nz * z - ny * hy;
        if (ny > 1e-6) { const y = s / ny; if (y < hi) { hi = y; up = ny; } }
        else if (ny < -1e-6) { const y = s / ny; if (y > lo) lo = y; }
        else if (s <= 1e-9) return;
      }
      if (lo < hi) list.push([lo, hi, this.rim(b) ? 0 : up]); // oben auf der Randwand hat niemand etwas zu suchen
    });
    list.sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const s of list) {
      const t = out[out.length - 1];
      if (t && s[0] <= t[1] + 0.03) { if (s[1] > t[1]) { t[1] = s[1]; t[2] = s[2]; } } else out.push(s.slice());
    }
    return out;
  }

  *cells() {
    const { nx, nz, x0, z0 } = this;
    const start = new Int32Array(nx * nz + 1), Y = [], C = [], IX = [], IZ = [];
    for (let iz = 0, work = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      start[iz * nx + ix] = Y.length;
      const col = this.column(x0 + ix * CS, z0 + iz * CS);
      for (let i = 0; i < col.length; i++) {
        const gap = (i + 1 < col.length ? col[i + 1][0] : 1e3) - col[i][1];
        if (gap < 0.05 || col[i][2] < M.walk || col[i][1] <= this.killY + 0.1 || this.tight(x0 + ix * CS, col[i][1], z0 + iz * CS)) continue;
        Y.push(quant(col[i][1], QY)); C.push(Math.floor(Math.min(gap, 99) * QC) / QC); IX.push(ix); IZ.push(iz);
      }
      if ((work += 1 + col.length * 2) > 300) { work = 0; yield; }
    }
    start[nx * nz] = Y.length;
    this.n = Y.length; this.start = start;
    this.y = Float32Array.from(Y); this.clear = Float32Array.from(C);
    yield;
    this.ix = Int16Array.from(IX); this.iz = Int16Array.from(IZ);
    this.markPads();
    yield;
  }
  // Sprungplatten: Wer drüberläuft, fliegt. Zum normalen Laufen sind diese Zellen gesperrt.
  markPads() {
    this.pad = new Int8Array(this.n).fill(-1);
    (this.map.pads ?? []).forEach((p, k) => {
      for (const c of this.around(p, p.r + 0.15)) if (Math.abs(this.y[c] - p.y) < 0.6 && hyp2(this.X(c) - p.x, this.Z(c) - p.z) < p.r + 0.15) this.pad[c] = k;
    });
  }
  // Direkt neben einer Platte ist es so eng wie an einer Wand: Ein paar Zentimeter daneben, und er fliegt. Diese Zellen zählen deshalb als
  // Wandzellen, dann halten Wegenetz und Route von selbst Abstand.
  brims(wall, q, m) {
    const { nb, pad } = this, brim = this.brim = new Uint8Array(this.n); // eigene Liste, in die Datei gehören nur die echten Wände
    for (const p of this.map.pads ?? []) for (const c of this.around(p, p.r + 1)) {
      if (!wall[c] || pad[c] >= 0) continue;
      for (let k = 0; k < 8; k++) { const b = nb[c * 8 + k]; if (b >= 0 && pad[b] >= 0) { wall[c] = 0; brim[c] = 1; q[m++] = c; break; } }
    }
    return m;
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
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : this.pick(c, j * this.nx + i);
  }
  pick(c, q) {
    const Y = this.y, y = Y[c], e = this.start[q + 1];
    let best = -1, d = M.step;
    for (let b = this.start[q]; b < e; b++) {
      const dy = Y[b] - y, a = dy < 0 ? -dy : dy;
      if (a <= d && (dy <= 0 ? this.clear[b] >= -dy : this.clear[c] >= dy)) { d = a; best = b; }
    }
    return best;
  }

  *links() {
    const n = this.n, nb = this.nb = new Int32Array(n * 8).fill(-1);
    for (let c = 0; c < n; c++) { for (let k = 0; k < 8; k += 2) nb[c * 8 + k] = this.near(c, k); if (c % 2000 === 1999) yield; }
    for (let c = 0; c < n; c++) {
      if (c % 4000 === 3999) yield;
      for (let k = 1; k < 8; k += 2) {
        const a = nb[c * 8 + k - 1], b = nb[c * 8 + ((k + 1) & 7)];
        if (a < 0 || b < 0) continue;
        const p = nb[a * 8 + ((k + 1) & 7)], q = nb[b * 8 + k - 1];
        if (p >= 0 && p === q) nb[c * 8 + k] = p;
      }
    }
  }

  // Abstand zur nächsten Wand und zur nächsten Kante, in Zellen
  *fields() {
    const n = this.n, wall = this.wall = new Uint8Array(n).fill(255), drop = this.drop = new Uint8Array(n).fill(255);
    const falls = this.falls = []; // [Zelle, Richtung, Zielzelle oder -1 für Wasser, Art]
    const wq = new Int32Array(n), dq = new Int32Array(n);
    let wn = 0, dn = 0;
    for (let c = 0, work = 0; c < n; c++) {
      for (let k = 0; k < 8; k += 2) {
        if (this.nb[c * 8 + k] >= 0) continue;
        work += 40;
        const x = this.X(c) + DX[k] * CS, z = this.Z(c) + DZ[k] * CS, y = this.y[c];
        if (this.world.solid(x, y + 0.03, z, M.r, M.tall)) {
          if (wall[c]) { wall[c] = 0; wq[wn++] = c; }
          const b = this.ledge(c, k);
          if (b >= 0) falls.push([c, k, b, CLIMB]);
        } else {
          if (drop[c]) { drop[c] = 0; dq[dn++] = c; }
          falls.push([c, k, this.below(c, k), DROP]);
        }
      }
      if (++work > 6000) { work = 0; yield; }
    }
    wn = this.brims(wall, wq, wn);
    yield* this.spread(wall, wq, wn);
    yield* this.spread(drop, dq, dn);
  }
  *spread(f, q, m) { // Abstände von den Randzellen aus ausbreiten
    for (let i = 0; i < m;) { const e = Math.min(m, i + 3000); m = this.spreadPart(f, q, i, e, m); i = e; yield; }
  }
  spreadPart(f, q, i, e, m) {
    const nb = this.nb;
    for (; i < e; i++) {
      const c = q[i], d = f[c] + 1;
      for (let k = c * 8, s = k + 8; k < s; k++) { const b = nb[k]; if (b >= 0 && f[b] > d) { f[b] = d; q[m++] = b; } }
    }
    return m;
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
    return (k & 1 ? CS * Math.SQRT2 : CS) / RUN * (e === 0 ? 2.2 : e === 1 ? 1.35 : 1) * (this.pad[b] >= 0 ? 30 : this.off(c, b) ? 300 : 1);
  }
  // Zu Fuß von einer Platte herunter? Gibt es nicht, da ist er längst in der Luft.
  off(c, b) { return this.pad[c] >= 0 && this.pad[b] < 0; }

  /* ----------------------------------------------------------------- Knoten */
  *graph() {
    const n = this.n, H = this.heap;
    // Reihenfolge: zuerst Zellen mit viel Platz drumherum, bei Gleichstand gemischt (Zählsortierung)
    const KEYS = 14 * 256, key = new Uint16Array(n), at = new Int32Array(KEYS + 1), rank = new Int32Array(n);
    for (let c = 0; c < n; c++) {
      const v = Math.min(this.wall[c], this.drop[c], 4) + ((c * 2654435761) >>> 0) / 4294967296 * 0.9 - (this.pad[c] >= 0 ? 9 : 0);
      key[c] = Math.floor((5 - v) * 256); at[key[c] + 1]++;
    }
    for (let i = 0; i < KEYS; i++) at[i + 1] += at[i];
    for (let c = 0; c < n; c++) rank[at[key[c]]++] = c;
    yield;
    const cover = new Float64Array(n).fill(1e9), nodes = [], R = NODE_R / RUN;
    for (let i = 0, work = 0; i < n; i++) {
      const c = rank[i];
      if (cover[c] <= R) continue;
      nodes.push(c);
      cover[c] = 0; H.clear(); H.push(0, c);
      while (H.n) {
        const a = H.pop(), d = H.top;
        if (d > cover[a]) continue;
        work++;
        for (let k = 0; k < 8; k++) {
          const b = this.nb[a * 8 + k];
          if (b < 0 || this.off(a, b)) continue;
          const e = d + (k & 1 ? CS * Math.SQRT2 : CS) / RUN;
          if (e <= R && e < cover[b]) { cover[b] = e; H.push(e, b); }
        }
      }
      if (work > 1200) { work = 0; yield; }
    }
    nodes.sort((a, b) => a - b);
    // Jede Zelle gehört zum nächsten Knoten
    const dist = new Float64Array(n).fill(1e9), own = new Int32Array(n).fill(-1);
    H.clear();
    nodes.forEach((c, i) => { dist[c] = 0; own[c] = i; H.push(0, c); });
    for (let work = 0; H.n;) {
      const a = H.pop(), d = H.top;
      if (d > dist[a] + 1e-9) continue;
      for (let k = 0; k < 8; k++) {
        const b = this.nb[a * 8 + k];
        if (b < 0) continue;
        const e = d + this.stepCost(a, b, k);
        if (e < dist[b]) { dist[b] = e; own[b] = own[a]; H.push(e, b); }
      }
      if (++work % 1200 === 0) yield;
    }
    this.nodes = Int32Array.from(nodes); this.own = own; this.dist = dist;
    const N = nodes.length, best = new Map();
    this.edges = Array.from({ length: N }, () => []);
    const offer = (c, b, cost, kind, extra) => {
      const a = own[c], z = own[b];
      if (a === z) return;
      const key = (a * N + z) * 8 + kind, all = dist[c] + cost + dist[b], old = best.get(key);
      if (!old || all < old.cost) best.set(key, { a, b: z, from: c, to: b, cost: all, own: cost, kind, ...extra });
    };
    for (let c = 0; c < n; c++) {
      if (c % 1500 === 1499) yield;
      for (let k = 0; k < 8; k++) {
        const b = this.nb[c * 8 + k];
        if (b >= 0 && own[b] !== own[c] && this.pad[c] < 0 && this.pad[b] < 0) offer(c, b, this.stepCost(c, b, k), WALK); // quer über eine Platte läuft niemand
      }
    }
    for (let i = 0; i < this.falls.length; i++) {
      if (i % 1500 === 1499) yield;
      const [c, k, b, kind] = this.falls[i];
      if (b < 0 || this.pad[c] >= 0 || this.pad[b] >= 0) continue;
      const dy = Math.abs(this.y[b] - this.y[c]);
      if (kind === DROP) offer(c, b, 0.06 + Math.sqrt(2 * dy / M.gravity) * 0.55, DROP, { dir: k });
      else offer(c, b, 0.42 + dy * 0.17, CLIMB, { dir: k });
    }
    for (const e of best.values()) this.edges[e.a].push(e);
    yield* this.jumps();
    yield* this.padLinks();
    for (const l of this.edges) for (const e of l) { e.cost = Math.max(1, Math.round(e.cost * QT)) / QT; e.own = quant(e.own, QT); }
    yield;
    yield* this.parts();
  }
  // Kanten, die in einem Knoten enden
  get back() {
    if (!this._back) { this._back = this.edges.map(() => []); for (const l of this.edges) for (const e of l) this._back[e.b].push(e); }
    return this._back;
  }
  // Alle Kanten noch einmal als flache Zahlenreihen, für die Suchen: Die von Knoten i stehen ab at[i], in derselben Reihenfolge wie in edges[i].
  // Die Objekte haben je nach Art andere Felder, sie in der Schleife zu lesen dauert mehrmals so lang. Gilt so lange wie back.
  // inAt, inFrom, inCost: dasselbe rückwärts und ohne Tricks. x, y, z: Mitte jedes Knotens.
  get flat() {
    const back = this.back;
    if (this._flat?.of === back) return this._flat;
    const N = this.edges.length, all = this.edges.flat(), n = all.length, o = {
      of: back, at: new Int32Array(N + 1), edge: all, to: Int32Array.from(all, (e) => e.b), cost: Float64Array.from(all, (e) => e.cost), kind: Uint8Array.from(all, (e) => e.kind), hook: Uint8Array.from(all, (e) => (e.hook ? 1 : 0)),
      inAt: new Int32Array(N + 1), inFrom: new Int32Array(n), inCost: new Float64Array(n), x: Float64Array.from(this.nodes, (c) => this.X(c)), y: Float64Array.from(this.nodes, (c) => this.y[c]), z: Float64Array.from(this.nodes, (c) => this.Z(c)),
    };
    let k = 0;
    for (let i = 0; i < N; i++) {
      o.at[i + 1] = o.at[i] + this.edges[i].length;
      for (const e of back[i]) if (e.kind !== TRICK) { o.inFrom[k] = e.a; o.inCost[k++] = e.cost; }
      o.inAt[i + 1] = k;
    }
    return this._flat = o;
  }

  // Sprünge über Lücken: Flugbahn übers Raster rechnen und schauen, wo sie landet.
  *jumps() {
    const N = this.nodes.length, seen = new Map();
    const add = (e) => {
      const key = (e.a * N + e.b) * 2 + (e.kind === TRICK ? 1 : 0), old = seen.get(key);
      if (!old || e.cost < old.cost) seen.set(key, e);
    };
    let work = 0;
    for (const [c, k, , kind] of this.falls) {
      if (kind !== DROP || this.pad[c] >= 0) continue;
      for (let q = -2; q <= 2; q++) {
        const turn = (k * 2 + q) & 15, dx = Math.cos(turn * Math.PI / 8), dz = Math.sin(turn * Math.PI / 8); // 16 Richtungen
        // Anlauf: mindestens 2 m freie Bahn hinter der Kante
        const back = this.runup(c, dx, dz, 2);
        if (back < 0) continue;
        let land = this.fly(c, dx, dz, 9.4);
        if (land && this.own[land.c] !== this.own[c]) {
          const time = land.t + 0.05;
          add({ a: this.own[c], b: this.own[land.c], from: c, to: land.c, cost: this.dist[c] + time + this.dist[land.c] + 0.12, own: time, kind: JUMP, turn, v: 9.4, dx, dz, gap: land.d });
        }
        // Mit Slide im Absprung geht es weiter. Das ist schon ein Trick, tools/bake.mjs ersetzt diese hier durch geprüfte.
        land = this.fly(c, dx, dz, 13);
        if (land && this.own[land.c] !== this.own[back]) {
          const time = land.t + 0.3;
          add({ a: this.own[back], b: this.own[land.c], from: back, to: land.c, cost: this.dist[back] + time + this.dist[land.c] + 0.12, own: time, kind: TRICK, style: SLIDE, odds: 0.75, hook: false, at: c, turn, x: this.X(c), z: this.Z(c), dx, dz, v: 13.2, run: 2, acts: [] });
        }
        work += 2;
      }
      if (++work > 60) { work = 0; yield; }
    }
    // Nur behalten, was gegenüber dem Laufweg wirklich Zeit spart
    const byNode = new Map();
    for (const e of seen.values()) { if (!byNode.has(e.a)) byNode.set(e.a, []); byNode.get(e.a).push(e); }
    const keep = [];
    for (const [a, list] of byNode) {
      const far = this.reach(a, 6);
      for (const e of list) if ((far.get(e.b) ?? 1e9) > e.cost * 1.25 + 0.15) keep.push(e);
      yield;
    }
    for (const e of keep) this.edges[e.a].push(e);
    this.jumpCount = keep.length;
  }
  runup(c, dx, dz, len) { // Zelle, an der ein Anlauf der Länge len beginnt, oder -1
    const x = this.X(c), z = this.Z(c);
    let a = c;
    for (let s = 0.25; s <= len + 1e-6; s += 0.25) { a = this.walkTo(a, x - dx * s, z - dz * s); if (a < 0 || this.pad[a] >= 0) return -1; }
    return a;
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
  // Freier Flug nur übers Raster, ohne Kollision, dafür fast umsonst: Zelle, auf der man landet oder sich hochzieht, oder -1 für Wasser
  lands(x, y, z, vx, vy, vz) {
    const { start, nx, nz, x0, z0, killY } = this, Y = this.y;
    let prev = y;
    for (let t = 0.05; t < 2.6; t += 0.05) {
      const h = y + vy * t - M.gravity * t * t / 2, i = Math.round((x + vx * t - x0) / CS), j = Math.round((z + vz * t - z0) / CS);
      if (h < killY) return -1;
      if (i < 0 || j < 0 || i >= nx || j >= nz) return -1;
      const q = j * nx + i;
      for (let c = start[q], e = start[q + 1]; c < e; c++) if (prev >= Y[c] - 1 && h <= Y[c] + 0.05 && (h >= Y[c] - 1 || prev >= Y[c] - 0.05)) return c;
      prev = h;
    }
    return -1;
  }

  // Das nächste Ufer in jeder Richtung: der erste Boden unter der Höhe top rund um eine Stelle über dem Wasser. Der Punkt liegt ein Stück hinter der Kante.
  shores(x, z, top, far = 28) {
    const { start, nx, nz, x0, z0, y } = this, out = [];
    for (let k = 0; k < 20; k++) {
      const a = k * Math.PI / 10, ux = Math.cos(a), uz = Math.sin(a);
      ray: for (let d = 1.5; d < far; d += d < 28 ? CS : 1.5) {
        const i = Math.round((x + ux * d - x0) / CS), j = Math.round((z + uz * d - z0) / CS);
        if (i < 0 || j < 0 || i >= nx || j >= nz) break;
        for (let c = start[j * nx + i], e = start[j * nx + i + 1]; c < e; c++) if (y[c] < top) { out.push({ x: x + ux * (d + 0.8), y: y[c], z: z + uz * (d + 0.8), d, a }); break ray; }
      }
    }
    return out;
  }

  // Sprungplatten: Flug mit fester Geschwindigkeit, dabei darf in der Luft gelenkt werden.
  *padLinks() {
    const pads = this.map.pads ?? [];
    for (let i = 0, work = 0; i < pads.length; i++) {
      const p = pads[i], c0 = this.cellAt(p.x, p.y + 0.1, p.z);
      if (c0 < 0) continue;
      // Manche Platten schieben selbst schon (Sprungbrett): da ist gut 2 m/s mehr als ihr eigener Schwung drin, sonst höchstens 14
      const gates = this.gates(i, c0), found = new Map(), px = p.vx ?? 0, pz = p.vz ?? 0, most = Math.max(14, hyp2(px, pz) + 2);
      for (let q = 0; q < 24; q++) {
        const a = q / 24 * Math.PI * 2;
        for (const push of [0, 3, 6, 9]) {
          if (!push && q) continue;
          const vx = quant(px + Math.cos(a) * push, 64), vz = quant(pz + Math.sin(a) * push, 64), v = hyp2(vx, vz);
          if (++work % 3 === 0) yield;
          const land = this.throwFrom(p.x, p.y, p.z, vx, p.vy, vz);
          if (!land || v > most) continue;
          const b = this.own[land.c], old = found.get(b);
          if (!old || land.t < old.t) found.set(b, { ...land, vx, vz });
        }
      }
      for (const [b, l] of found) for (const [a, d] of gates) {
        if (b === a || this.drop[l.c] < 1) continue;
        this.edges[a].push({ a, b, from: c0, to: l.c, cost: d + l.t + this.dist[l.c] + 0.2, own: l.t, kind: PAD, pad: i, vx: l.vx, vz: l.vz });
      }
    }
  }
  // Auf eine Platte kommt man von jeder Seite: alle Knoten, deren Gebiet an sie grenzt, mit den Sekunden bis zur Mitte
  gates(i, c0) {
    const { nb, pad, own, dist } = this, p = this.map.pads[i], out = new Map();
    for (const c of this.around(p, p.r + 1)) {
      if (pad[c] >= 0) continue;
      for (let k = 0; k < 8; k++) if (nb[c * 8 + k] >= 0 && pad[nb[c * 8 + k]] === i) {
        const d = dist[c] + hyp2(this.X(c) - p.x, this.Z(c) - p.z) * 30 / RUN;
        if (d < (out.get(own[c]) ?? 9)) out.set(own[c], d);
        break;
      }
    }
    return out.size ? out : out.set(own[c0], dist[c0]);
  }
  // Zellen im Quadrat um einen Punkt, auf allen Höhen
  around({ x, z }, R) {
    const out = [], i0 = Math.max(0, Math.floor((x - R - this.x0) / CS)), i1 = Math.min(this.nx - 1, Math.ceil((x + R - this.x0) / CS));
    const j0 = Math.max(0, Math.floor((z - R - this.z0) / CS)), j1 = Math.min(this.nz - 1, Math.ceil((z + R - this.z0) / CS));
    for (let j = j0; j <= j1; j++) for (let c = this.start[j * this.nx + i0], e = this.start[j * this.nx + i1 + 1]; c < e; c++) out.push(c);
    return out;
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
        const t = d + e.cost;
        if (t < limit && t < (D.get(e.b) ?? 1e9)) { D.set(e.b, t); H.push(t, e.b); }
      }
    }
    return D;
  }

  /* ----------------------------------------------------------- Zusammenhang */
  // Teile, in denen man von überall nach überall kommt (ohne Tricks). Bots laufen im Hauptteil herum: dort, wo die meisten Startpunkte
  // liegen oder wohin sie führen, bei Gleichstand im größten.
  *parts() {
    const N = this.nodes.length, low = new Int32Array(N).fill(-1), num = new Int32Array(N).fill(-1), comp = this.comp = new Int32Array(N).fill(-1);
    const out = this.edges.map((l) => l.filter((e) => e.kind !== TRICK)), stack = [], on = new Uint8Array(N);
    let id = 0, cs = 0, work = 0;
    for (let r = 0; r < N; r++) { // Tarjan ohne Rekursion
      if (num[r] >= 0) continue;
      const call = [[r, 0]];
      while (call.length) {
        if (++work % 3000 === 0) yield;
        const f = call[call.length - 1], v = f[0];
        if (f[1] === 0) { num[v] = low[v] = id++; stack.push(v); on[v] = 1; }
        if (f[1] < out[v].length) {
          const w = out[v][f[1]++].b;
          if (num[w] < 0) call.push([w, 0]);
          else if (on[w]) low[v] = Math.min(low[v], num[w]);
        } else {
          call.pop();
          if (low[v] === num[v]) { let w; do { w = stack.pop(); on[w] = 0; comp[w] = cs; } while (w !== v); cs++; }
          if (call.length) { const u = call[call.length - 1][0]; low[u] = Math.min(low[u], low[v]); }
        }
      }
    }
    yield;
    const votes = new Float64Array(cs), size = new Int32Array(cs);
    for (let c = 0; c < this.n; c++) size[comp[this.own[c]]]++;
    for (const p of this.map.spawns ?? []) {
      const c = this.cellAt(p.x, p.y, p.z);
      if (c < 0) continue;
      const k = comp[this.own[c]];
      votes[k] += 0.5;
      for (const j of this.partsFrom(this.own[c])) votes[j] += 0.5;
      yield;
    }
    let main = 0;
    for (let i = 1; i < cs; i++) if (votes[i] > votes[main] || (votes[i] === votes[main] && size[i] > size[main])) main = i;
    this.setMain(main);
  }
  setMain(main) {
    this.mainPart = main; this._homes = [];
    this.home = this.homeOf(-1);
  }
  // Alle Teile, die man von Knoten i aus erreicht
  partsFrom(i) {
    const seen = new Uint8Array(this.nodes.length), list = [i], found = new Set();
    seen[i] = 1;
    while (list.length) { const a = list.pop(); found.add(this.comp[a]); for (const e of this.edges[a]) if (!seen[e.b] && e.kind !== TRICK) { seen[e.b] = 1; list.push(e.b); } }
    return found;
  }
  // Knoten, zwischen denen ein Bot herumlaufen kann, der auf Knoten i steht: der Hauptteil, sonst der größte Teil, den er erreicht.
  homeOf(i) {
    const k = i < 0 ? this.mainPart : this.comp[i];
    if (this._homes[k]) return this._homes[k];
    let best = k;
    if (k !== this.mainPart) {
      const can = this.partsFrom(i), size = new Map();
      for (const c of this.comp) size.set(c, (size.get(c) ?? 0) + 1);
      if (can.has(this.mainPart)) return this._homes[k] = this.home;
      for (const c of can) if (size.get(c) > size.get(best)) best = c;
    }
    return this._homes[k] = Int32Array.from(this.nodes.keys()).filter((a) => this.comp[a] === best);
  }

  /* ------------------------------------------------- Speichern und Laden */
  // Fast jede Zelle gleicht ihrer Nachbarin. Gespeichert wird deshalb nur, was sich gegenüber der Zelle links (sonst der darüber) ändert.
  twins(fn) {
    const { start, nx, nz } = this;
    for (let q = 0, end = nx * nz; q < end; q++) {
      const c0 = start[q], c1 = start[q + 1], l = q % nx ? start[q - 1] : -1, u = q >= nx ? start[q - nx] : -1;
      for (let c = c0; c < c1; c++) {
        const j = c - c0;
        fn(c, l >= 0 && l + j < c0 ? l + j : u >= 0 && u + j < start[q - nx + 1] ? u + j : -1);
      }
    }
  }

  save() {
    const w = new ByteWriter(), { n, nx, nz, start, nodes, own, nb } = this, N = nodes.length;
    w.s(this.x0); w.s(this.z0); w.u(nx); w.u(nz); w.u(n); w.u(N);
    const count = Array.from({ length: nx * nz }, (_, q) => start[q + 1] - start[q]);
    w.runs(count.map((v, q) => v - (q ? count[q - 1] : 0)));
    const diff = (get) => { const out = []; this.twins((c, t) => out.push(get(c) - (t < 0 ? 0 : get(t)))); w.runs(out); };
    diff((c) => Math.round(this.y[c] * QY));
    diff((c) => Math.round(this.clear[c] * QC));
    // Nachbarn: ein Bit je Richtung. Wo in einer Hauptrichtung einer fehlt: 1 = Wand, 2 = Kante, 3 = beides
    const bits = new Uint8Array(n), rim = [];
    for (let c = 0; c < n; c++) for (let k = 0; k < 8; k++) if (nb[c * 8 + k] >= 0) bits[c] |= 1 << k;
    const flip = [];
    this.twins((c, t) => { flip.push(bits[c] ^ (t < 0 ? 0 : bits[t])); if ((bits[c] & 85) !== 85) rim.push((this.wall[c] || this.brim[c] ? 0 : 1) + (this.drop[c] ? 0 : 2)); });
    w.runs(flip);
    w.u(rim.length); w.runs(rim.map((v, i) => v - (i ? rim[i - 1] : 0)));
    // Knoten jeder Zelle: 0 = wie links, 1 = wie oben, 2 = wie oben rechts, 3 = wie oben links, sonst eigene Nummer
    const who = [];
    let last = 0;
    for (let c = 0; c < n; c++) {
      const o = own[c], at = (k) => nb[c * 8 + k] >= 0 && own[nb[c * 8 + k]] === o;
      if (at(4)) who.push(0); else if (at(6)) who.push(1); else if (at(7)) who.push(2); else if (at(5)) who.push(3);
      else { const d = o - last; last = o; who.push(d >= 0 ? 4 + d : d); }
    }
    w.runs(who);
    w.runs(Array.from(nodes, (c, i) => c - (i ? nodes[i - 1] : 0)));
    w.runs(Array.from(this.comp, (v, i) => v - (i ? this.comp[i - 1] : 0)));
    w.u(this.mainPart);
    w.u(this.ropes.length);
    for (const p of this.ropes) for (const v of [p.x, p.y, p.z]) w.s(Math.round(v * 8));
    for (let a = 0; a < N; a++) {
      w.u(this.edges[a].length);
      for (const e of this.edges[a]) this.writeEdge(w, e);
    }
    const data = toBase64(w.a);
    return { v: FORMAT, id: this.map.id ?? '', hash: mapHash(this.map), size: data.length, data };
  }
  writeEdge(w, e) {
    const k = e.kind === WALK ? DX.findIndex((_, i) => this.nb[e.from * 8 + i] === e.to) : e.kind === JUMP || e.kind === TRICK ? e.turn : e.dir ?? 0;
    w.byte(e.kind | k << 3);
    w.s(e.from - this.nodes[e.a]); w.u(Math.round(e.cost * QT));
    if (e.kind === WALK) return;
    w.s(e.to - e.from); w.u(Math.round(e.own * QT));
    if (e.kind === JUMP) w.u(Math.round(e.gap * 4));
    if (e.kind === TRICK) writeTrick(w, this, e);
    if (e.kind === PAD) { w.u(e.pad); w.s(Math.round(e.vx * 64)); w.s(Math.round(e.vz * 64)); }
  }
  readEdge(r, a) {
    const h = r.byte(), kind = h & 7, k = h >> 3, from = this.nodes[a] + r.s(), cost = r.u() / QT;
    if (kind === WALK) { const to = this.nb[from * 8 + k]; return { a, b: this.own[to], from, to, cost, own: 0.05, kind }; }
    const to = from + r.s(), own = r.u() / QT, b = this.own[to];
    if (kind === JUMP) return { a, b, from, to, cost, own, kind, turn: k, v: 9.4, dx: Math.cos(k * Math.PI / 8), dz: Math.sin(k * Math.PI / 8), gap: r.u() / 4 };
    if (kind === TRICK) return readTrick(r, this, { a, b, from, to, cost, own, kind }, k);
    if (kind === PAD) return { a, b, from, to, cost, own, kind, pad: r.u(), vx: r.s() / 64, vz: r.s() / 64 };
    return { a, b, from, to, cost, own, kind, dir: k };
  }

  // Zeilenweise und alle Schritte verzahnt: So übersetzt der Browser die kleinen Funktionen früh, und schon das erste Laden geht schnell.
  *readSteps(r) {
    this.x0 = r.s(); this.z0 = r.s(); this.nx = r.u(); this.nz = r.u();
    const { nx, nz } = this, n = this.n = r.u(), N = r.u();
    this.start = new Int32Array(nx * nz + 1); this.ix = new Int16Array(n); this.iz = new Int16Array(n);
    this.y = new Float32Array(n); this.clear = new Float32Array(n); this.nb = new Int32Array(n * 8).fill(-1); this.own = new Int32Array(n);
    const count = r.runs(nx * nz), dy = r.runs(n), dc = r.runs(n);
    yield;
    const bits = r.runs(n), rim = r.runs(r.u()), who = r.runs(n), nodes = this.nodes = r.runs(N);
    yield;
    for (let j = 0, m = 0, last = 0; j < nz + 2; j++) {
      if (j < nz) { m = this.readStart(count, j, m); this.readRow(j, dy, dc, bits); }
      if (j > 0 && j <= nz) this.readSides(j - 1, bits);
      if (j > 1) { this.readCorners(j - 2, bits); last = this.readOwn(j - 2, who, last); }
      if (j % (j < 40 ? 4 : 32) === 3) yield; // am Anfang ist der Code noch langsam
    }
    if (this.start[nx * nz] !== n) throw new Error('Netzdatei beschädigt'); // sonst liefe das Folgende über Zellen, die es nicht gibt
    this.markPads();
    this.readRim(rim, bits);
    yield;
    for (let i = 1; i < N; i++) nodes[i] += nodes[i - 1];
    const comp = this.comp = r.runs(N);
    for (let i = 1; i < N; i++) comp[i] += comp[i - 1];
    const main = r.u();
    this.ropes = [];
    for (let i = r.u(); i > 0; i--) this.ropes.push({ x: r.s() / 8, y: r.s() / 8, z: r.s() / 8 });
    this.edges = new Array(N);
    for (let a = 0; a < N; a++) { const l = this.edges[a] = new Array(r.u()); for (let i = 0; i < l.length; i++) l[i] = this.readEdge(r, a); if (a % 100 === 99) yield; }
    this.setMain(main);
    this.markUps();
  }
  // up: Dieser Trick ist der einzige Weg dorthin. Dafür darf ein Bot auch mal umständlich Anlauf nehmen.
  markUps() {
    const reach = this.home.length ? this.partsFrom(this.home[0]) : new Set();
    for (const l of this.edges) for (const e of l) if (e.kind === TRICK) e.up = !reach.has(this.comp[e.b]);
  }

  // Jemand hat an der Karte gebaut, die Datei passt nicht mehr. Der größte Teil steht aber noch genauso da, und dort gehen auch die Tricks
  // noch: Übernommen wird, was Start, Ziel, Wände und Ankerpunkte wiederfindet. Geht einer doch nicht, merkt es die Vorschau vor dem Absprung.
  *graft(file) {
    const f = sound(file);
    if (!f) return;
    const old = new Nav(this.map, this.world), W = this.world;
    yield* old.readSteps(new ByteReader(fromBase64(f.data)));
    const cell = (c, lift) => {
      const x = old.X(c), y = old.y[c], z = old.Z(c), b = this.cellAt(x, y + 0.1, z);
      return b >= 0 && (this.pad[b] < 0) === !lift && Math.abs(this.y[b] - y) < 0.3 && hyp2(this.X(b) - x, this.Z(b) - z) < 0.3 ? b : -1;
    };
    const grip = (p) => { let ok = false; W._each(p.x - 0.2, p.y - 0.2, p.z - 0.2, p.x + 0.2, p.y + 0.2, p.z + 0.2, (b) => { ok ||= this.holds(b); }); return ok; };
    const stands = (a) => (a.kind === HOOK ? grip(a) : a.kind === ROCKET || W.solid(a.x - a.nx * 0.3, a.y, a.z - a.nz * 0.3, M.r, M.tall));
    let n = 0;
    for (const l of old.edges) for (const e of l) {
      if (e.kind !== TRICK) continue;
      if (++n % 12 === 0) yield;
      const from = cell(e.from, e.lift), to = cell(e.to), at = cell(e.at, e.lift);
      if (from < 0 || to < 0 || at < 0 || this.own[from] === this.own[to] || !e.acts.every(stands)) continue;
      const gate = e.lift ? cell(old.nodes[e.a]) : from, a = this.own[gate];
      if (gate < 0 || a < 0 || a === this.own[to]) continue;
      this.edges[a].push({ ...e, a, b: this.own[to], from, to, at, odds: e.odds * 0.95, cost: e.lift ? e.cost : this.dist[from] + e.own + this.dist[to] + 0.1 });
    }
    this.ropes = old.ropes.filter(grip);
    this._back = this._peaks = this._pace = undefined;
    this.markUps();
  }
  readStart(count, j, m) {
    const { start, ix, iz, nx } = this;
    for (let i = 0, q = j * nx, c = start[q]; i < nx; i++, q++) {
      m += count[q];
      for (const e = c + m; c < e; c++) { ix[c] = i; iz[c] = j; }
      start[q + 1] = c;
    }
    return m;
  }
  readRow(j, dy, dc, bits) {
    const { start, nx, y, clear } = this;
    for (let i = 0, q = j * nx; i < nx; i++, q++) {
      const c0 = start[q], c1 = start[q + 1];
      if (c0 === c1) continue;
      const l = i ? start[q - 1] - c0 : 0, u = j ? start[q - nx] - c0 : 0, ue = j ? start[q - nx + 1] : 0;
      for (let c = c0; c < c1; c++) {
        const t = c + l < c0 ? c + l : c + u < ue ? c + u : -1;
        if (t < 0) { y[c] = dy[c] / QY; clear[c] = dc[c] / QC; } else { y[c] = y[t] + dy[c] / QY; clear[c] = clear[t] + dc[c] / QC; bits[c] ^= bits[t]; }
      }
    }
  }
  // Nachbarn aus den Bits: in den Hauptrichtungen die passende Zelle im Nachbarfeld, schräg über Eck
  readSides(j, bits) {
    const { start, nx, nb } = this;
    for (let i = 0, q = j * nx; i < nx; i++, q++) {
      for (let c = start[q], e = start[q + 1]; c < e; c++) {
        const b = bits[c], o = c * 8;
        if (b & 1) nb[o] = start[q + 2] === e + 1 ? e : this.pick(c, q + 1);
        if (b & 16) { const a = start[q - 1]; nb[o + 4] = start[q] === a + 1 ? a : this.pick(c, q - 1); }
        if (b & 4) { const a = start[q + nx]; nb[o + 2] = start[q + nx + 1] === a + 1 ? a : this.pick(c, q + nx); }
        if (b & 64) { const a = start[q - nx]; nb[o + 6] = start[q - nx + 1] === a + 1 ? a : this.pick(c, q - nx); }
      }
    }
  }
  readCorners(j, bits) {
    const { start, nx, nb } = this;
    for (let c = start[j * nx], e = start[j * nx + nx]; c < e; c++) {
      const b = bits[c], i = c * 8;
      if (b & 2) nb[i + 1] = nb[nb[i] * 8 + 2];
      if (b & 8) nb[i + 3] = nb[nb[i + 2] * 8 + 4];
      if (b & 32) nb[i + 5] = nb[nb[i + 4] * 8 + 6];
      if (b & 128) nb[i + 7] = nb[nb[i + 6] * 8];
    }
  }
  readOwn(j, who, last) {
    const { start, nx, nb, own } = this;
    for (let c = start[j * nx], e = start[j * nx + nx]; c < e; c++) {
      const v = who[c];
      own[c] = v === 0 ? own[nb[c * 8 + 4]] : v === 1 ? own[nb[c * 8 + 6]] : v === 2 ? own[nb[c * 8 + 7]] : v === 3 ? own[nb[c * 8 + 5]] : (last += v > 0 ? v - 4 : v);
    }
    return last;
  }
  readRim(rim, bits) { // Abstand zu Wand und Kante
    const n = this.n, wall = this.wall = new Uint8Array(n).fill(255), drop = this.drop = new Uint8Array(n).fill(255);
    const wq = new Int32Array(n), dq = new Int32Array(n);
    let wn = 0, dn = 0;
    for (let c = 0, i = 0, v = 0; c < n; c++) {
      if ((bits[c] & 85) === 85) continue;
      v += rim[i++];
      if (v & 1) { wall[c] = 0; wq[wn++] = c; }
      if (v & 2) { drop[c] = 0; dq[dn++] = c; }
    }
    wn = this.brims(wall, wq, wn);
    for (let i = 0; i < wn;) { const e = Math.min(wn, i + 500); wn = this.spreadPart(wall, wq, i, e, wn); i = e; }
    for (let i = 0; i < dn;) { const e = Math.min(dn, i + 500); dn = this.spreadPart(drop, dq, i, e, dn); i = e; }
  }

  /* ------------------------------------------------------------- Wegsuche */
  // A* über die Knoten. allow(edge, g) -> Aufschlag in Sekunden oder Infinity. g: so viele Sekunden nach dem Start käme der Bot dort an.
  // Ein zweiter Haken geht auf demselben Weg erst wieder, wenn der erste abgekühlt ist.
  path(from, to, allow) {
    if (from < 0 || to < 0) return null;
    const a = this.own[from], z = this.own[to];
    if (a < 0 || z < 0) return null;
    const N = this.nodes.length;
    if (!this._g) { this._g = new Float64Array(N); this._mark = new Int32Array(N); this._done = new Int32Array(N); this._last = new Float64Array(N); this._via = new Array(N); this._run = 0; }
    const run = ++this._run, G = this._g, mark = this._mark, done = this._done, last = this._last, via = this._via, H = this.heap;
    const tx = this.X(to), ty = this.y[to], tz = this.Z(to), pace = 1 / this.pace, { at, edge, to: TO, cost, kind, hook, x: X, y: Y, z: Z } = this.flat;
    H.clear(); G[a] = 0; mark[a] = run; via[a] = null; last[a] = -9;
    H.push(0, a); // steht allein im Heap, der Schlüssel ist egal
    while (H.n) {
      const i = H.pop();
      if (done[i] === run) continue;
      done[i] = run;
      if (i === z) break;
      const t = G[i], used = last[i];
      for (let k = at[i], end = at[i + 1]; k < end; k++) {
        const b = TO[k];
        if (done[b] === run || (hook[k] && t - used < HOOK_GAP)) continue;
        if (kind[k] <= DROP && mark[b] === run && t + 0.03 >= G[b]) continue; // Schneller als in 0,03 s geht keine Kante: Hier hilft kein Aufschlag, also gar nicht erst fragen. Bei Tricks schon, dort würfelt allow.
        const e = edge[k], extra = allow ? allow(e, t) : 0;
        if (extra === Infinity) continue;
        const g = t + Math.max(0.03, cost[k] + extra);
        if (mark[b] === run && !(g < G[b] - 1e-9)) continue;
        mark[b] = run; G[b] = g; via[b] = e; last[b] = hook[k] ? g : used;
        const dx = X[b] - tx, dz = Z[b] - tz;
        H.push(g + (Math.sqrt(dx * dx + dz * dz) * pace + Math.max(0, ty - Y[b]) * 0.05), b); // dazu die Luftlinie als Schätzung für den Rest
      }
    }
    if (mark[z] !== run) return null;
    const out = [];
    for (let i = z; via[i]; i = via[i].a) out.push(via[i]);
    out.reverse();
    out.time = G[z];
    return out;
  }
  // Tempo für die Schätzung der Restzeit. Mit Haken geht es schneller voran, dann muss die Suche weiter ausholen, um nichts zu verpassen.
  get pace() { return this._pace ??= this.edges.some((l) => l.some((e) => e.hook)) ? 19 : 13; }

  // Plätze, die man nur mit Tricks erreicht und von denen man wieder herunterkommt (Kran, Dächer): gute Aussicht, schwer zu treffen.
  get peaks() {
    if (this._peaks) return this._peaks;
    const seen = new Uint8Array(this.nodes.length), list = Array.from(this.home), out = [];
    for (const i of list) seen[i] = 1;
    while (list.length) { const a = list.pop(); for (const e of this.edges[a]) if (!seen[e.b]) { seen[e.b] = 1; list.push(e.b); if (this.partsFrom(e.b).has(this.mainPart)) out.push(e.b); } }
    return this._peaks = Int32Array.from(out).sort();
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
