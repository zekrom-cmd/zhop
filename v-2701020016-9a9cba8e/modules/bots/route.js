// Route eines Bots. Erst sucht das Wegenetz einen Knotenpfad, dann entsteht rund um diesen Pfad ein Zeitfeld:
// für jede Zelle im Korridor, wie viele Sekunden es von dort noch bis zum Ziel sind (Fast Marching, also ohne die
// Knicke eines Rasterpfads). Der Motor kann damit jede Stelle bewerten, an der er landen könnte, und findet auch
// zurück, wenn er danebenliegt.
import { M } from '../../js/move.js';
import { Heap, hyp2 } from './core.js';
import { CS, DX, DZ, WALK, DROP, CLIMB, JUMP, PAD, TRICK, HOOK_GAP } from './nav.js';
import { HOOK } from './tricks.js';

export const PACE = 11;                        // Tempo, mit dem das Feld rechnet (m/s)
const SLOW = [2.4, 1.4, 1.1, 1];               // Aufschlag nach Abstand zu Wand oder Kante (in Zellen)
const KK = [5, 6, 7, 4, -1, 0, 3, 2, 1];       // (dz + 1) * 3 + dx + 1 -> Richtung k
const LEN = [1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2];
const MAX = 72;                                // so viele Zellen wird vorausgeschaut

// Einmal pro Karte, hängt am Netz: alle Stellen zum Fallen und Hochziehen, sortiert nach der Zelle, an der man ankommt,
// und wet = Abstand zur nächsten Kante, hinter der kein Boden mehr kommt (Wasser), in Zellen, rail = Reling nebenan.
function legsOf(nav) {
  if (!nav.legs) for (const _ of legsSteps(nav));
  return nav.legs;
}
// Dasselbe in kleinen Portionen, damit beim Start im Browser kein Bild ausfällt
export function* legsSteps(nav) {
  const { n, nb, wall, drop, y } = nav, F = [], wet = new Uint8Array(n).fill(255), q = [];
  for (let c = 0; c < n; c++) {
    if (c % 1500 === 1499) yield;
    if (wall[c] && drop[c]) continue;
    for (let k = 0; k < 8; k += 2) {
      if (nb[c * 8 + k] >= 0) continue;
      const solid = !wall[c] && (drop[c] !== 0 || nav.world.solid(nav.X(c) + DX[k] * CS, y[c] + 0.03, nav.Z(c) + DZ[k] * CS, M.r, M.tall));
      const b = solid ? nav.ledge(c, k) : nav.below(c, k);
      if (b >= 0) F.push([c, k, b, solid ? CLIMB : DROP]);
      else if (!solid && wet[c]) { wet[c] = 0; q.push(c); }
    }
  }
  const spread = () => {
    for (let i = 0; i < q.length; i++) {
      const c = q[i], d = wet[c] + 1;
      if (d < 40) for (let k = 0; k < 8; k++) { const b = nb[c * 8 + k]; if (b >= 0 && wet[b] > d) { wet[b] = d; q.push(b); } }
    }
    q.length = 0;
  };
  spread();
  yield;
  // rail: gleich nebenan ist ein niedriger Rand, hinter dem es ins Wasser geht. Wer hier hoppt, zieht sich leicht aus Versehen hoch.
  const rail = new Uint8Array(n);
  for (const [c, k, b, kind] of F) if (kind === CLIMB && wet[b] < 3) { rail[c] = 1; const o = nb[c * 8 + ((k + 4) & 7)]; if (o >= 0) rail[o] = 1; }
  // Oben auf einem Dach oder Boot zählt der Weg über die Kante hinunter mit: Mit Schwung überspringt man unten den schmalen Rand
  // oder die Reling. Von oben nach unten durch, damit es auch über mehrere Absätze reicht.
  const near = wet.slice();
  for (const [c, , b, kind] of F) if (kind === CLIMB && near[c] > wet[b] + 2) near[c] = wet[b] + 2;
  for (const [c, , b, kind] of F.filter((f) => f[3] === DROP).sort((f, g) => y[f[0]] - y[g[0]])) {
    const d = Math.min(near[b], wet[b]) + 1;
    if (d < 40 && wet[c] > d) { wet[c] = d; q.push(c); }
  }
  spread();
  yield;
  const at = new Int32Array(n + 1), m = F.length;
  for (const f of F) at[f[2] + 1]++;
  for (let i = 0; i < n; i++) at[i + 1] += at[i];
  const pos = at.slice(), o = { at, wet, rail, from: new Int32Array(m), to: new Int32Array(m), dir: new Int8Array(m), kind: new Int8Array(m), cost: new Float32Array(m) };
  for (const [c, k, b, kind] of F) {
    const i = pos[b]++, dy = Math.abs(y[b] - y[c]);
    o.from[i] = c; o.to[i] = b; o.dir[i] = k; o.kind[i] = kind;
    o.cost[i] = kind === DROP ? 0.06 + Math.sqrt(2 * dy / M.gravity) * 0.55 : 0.3 + dy * 0.17;
  }
  o.rows = new Map(); o.heap = new Heap(4096);
  // Ankerpunkte, an denen der Haken nachweislich hält: aus den Tricks und Rettungsleinen, einer je Stelle
  const hooks = new Map(), top = nav.map.max?.[1] ?? Infinity;
  for (const l of nav.edges) for (const e of l) if (e.hook) for (const a of e.acts) if (a.kind === HOOK && a.y < top) hooks.set(`${Math.round(a.x / 1.5)},${Math.round(a.y / 1.5)},${Math.round(a.z / 1.5)}`, { x: a.x, y: a.y, z: a.z });
  for (const p of nav.ropes) if (p.y < top) hooks.set(`${Math.round(p.x / 1.5)},${Math.round(p.y / 1.5)},${Math.round(p.z / 1.5)}`, p);
  o.hooks = [...hooks.values()];
  return (nav.legs = o);
}

// Grobe Restzeit von jedem Knoten zu einem Ziel, ohne Tricks. Kostet 0,15 ms und gilt für alle Bots, deshalb gemerkt.
// Damit ist auch eine Landung weit neben der Route etwas wert, und der Motor findet von dort weiter.
export function rowTo(nav, goal) {
  const L = legsOf(nav);
  let D = L.rows.get(goal);
  if (D) return D;
  if (L.rows.size > 1500) L.rows.clear();
  const N = nav.nodes.length, { inAt, inFrom, inCost } = nav.flat, H = L.heap;
  D = new Float32Array(N).fill(1e9); H.clear(); D[goal] = 0; H.push(0, goal);
  while (H.n) {
    const i = H.pop(), d = H.top;
    if (d > D[i] + 1e-6) continue;
    for (let k = inAt[i], end = inAt[i + 1]; k < end; k++) { const a = inFrom[k], v = Math.fround(d + inCost[k]); if (v < D[a]) { D[a] = v; H.push(v, a); } }
  }
  L.rows.set(goal, D);
  return D;
}

export class Route {
  constructor(nav) {
    const n = nav.n;
    this.nav = nav; this.into = legsOf(nav);
    this.pts = []; this.i = 0; this.goal = -1; this.time = 0;
    this.T = new Float32Array(n);              // Sekunden bis zum Ziel
    this.tag = new Int32Array(n);              // 2·run = vorläufig, 2·run + 1 = fertig
    this.via = new Int32Array(n);              // was hier beginnt: >= 0 Fallen/Hochziehen, -1 laufen, <= -2 Kante aus spec
    this.far = new Int32Array(n); this.spot = new Int32Array(n); this.farTag = new Int32Array(n);
    this.on = new Int32Array(nav.nodes.length); this.hits = new Int32Array(nav.nodes.length);
    this.spec = []; this.climbs = new Map(); this.pads = new Set(); // Platten auf dem Weg, allen anderen weicht er aus
    this.run = 0; this.gap = HOOK_GAP;         // so lange lädt der Haken zwischen zwei Haken-Kanten
    this.path = new Int32Array(MAX);
  }
  get done() { return this.i >= this.pts.length; }
  clear() { this.pts.length = 0; this.i = 0; this.goal = -1; }

  // pts: { c: Zelle, x, y, z, link?: Kante, die hier beginnt }
  // ok(kante): letzte Prüfung der Kanten auf dem gefundenen Weg. Fällt eine durch, wird neu gesucht.
  // via: Über diese Kante soll es unbedingt gehen, goal ist dann ihr Ende.
  plan(from, goal, allow, ok = null, via = null) {
    const nav = this.nav, seek = () => { const l = nav.path(from, via ? nav.nodes[via.a] : goal, allow, this.gap); if (l && via) { l.push(via); l.time += via.cost; } return l; };
    this.clear();
    let list = seek();
    for (let i = 0; i < 3 && list && ok && !list.every(ok); i++) list = seek();
    if (!list) return false;
    const put = (c, link = null) => {
      const last = this.pts[this.pts.length - 1];
      if (last && last.c === c) { if (link) last.link = link; return; }
      this.pts.push({ c, x: nav.X(c), y: nav.y[c], z: nav.Z(c), link });
    };
    for (const e of list) {
      if (e.kind === WALK) put(nav.nodes[e.b]);
      else { put(e.from, e); put(e.to); }
    }
    put(goal);
    this.goal = goal; this.time = list.time; this.row = null;
    this.corridor(from, goal, list);
    for (const c of [from, goal]) if (nav.pad[c] >= 0 && this.mid(c)) this.pads.add(nav.pad[c]);
    this.widen();
    if (this.field(from, goal)) return true;
    this.widen();
    if (this.field(from, goal)) return true;
    this.clear(); return false; // Eine fremde Sprungplatte füllt den Weg aus, zu Fuß kommt da niemand durch
  }

  // Mitten auf einer Sprungplatte, ringsum nur Platte? Meistens fliegt er oder sein Ziel gerade darüber. Dann führt der Weg eben über sie, sonst gäbe es keinen.
  mid(c) { const { nb, pad } = this.nav; for (let k = 0; k < 8; k += 2) { const b = nb[c * 8 + k]; if (b >= 0 && pad[b] < 0) return false; } return true; }

  // Knoten auf dem Pfad, dazu alle, die an mindestens zwei davon grenzen
  corridor(from, goal, list) {
    const nav = this.nav, on = this.on, hits = this.hits, run = ++this.run, N = nav.nodes.length, { at, to, kind } = nav.flat;
    this.spec.length = 0; this.climbs.clear(); this.pads.clear();
    on[nav.own[from]] = on[nav.own[goal]] = run;
    for (const e of list) {
      on[e.a] = on[e.b] = run;
      if (e.kind === CLIMB) this.climbs.set(e.a * N + e.b, e);
      else if (e.kind >= JUMP) { this.spec.push(e); if (e.kind === PAD) this.pads.add(e.pad); else if (e.lift) this.pads.add(nav.pad[e.from]); }
    }
    for (let i = 0; i <= list.length; i++) {
      const a = i < list.length ? list[i].a : nav.own[goal];
      for (let k = at[a], end = at[a + 1]; k < end; k++) {
        const b = to[k];
        if (kind[k] !== WALK || on[b] === run) continue;
        hits[b] = hits[b] >> 3 === run ? hits[b] + 1 : run * 8 + 1;
        if ((hits[b] & 7) >= 2) on[b] = run;
      }
    }
  }
  widen() {
    const on = this.on, old = this.run, run = ++this.run, all = [], { at, to, kind } = this.nav.flat;
    for (let i = 0; i < on.length; i++) if (on[i] === old) all.push(i);
    for (const i of all) { on[i] = run; for (let k = at[i], end = at[i + 1]; k < end; k++) if (kind[k] === WALK || kind[k] === DROP) on[to[k]] = run; }
    this.wide = (this.wide ?? 0) + 1;
  }

  // Zeitfeld vom Ziel aus rückwärts. Hört kurz hinter dem Start auf.
  field(from, goal) {
    const { nav, T, tag, via, on, run, into, spec, climbs, pads } = this, { nb, own, wall, drop, pad } = nav;
    const H = nav.heap, open = run * 2, fin = open + 1, h0 = CS / PACE, N = nav.nodes.length;
    let stop = 1e9;
    H.clear(); T[goal] = 0; tag[goal] = open; via[goal] = -1; H.push(0, goal);
    const relax = (a, v, how) => { if (tag[a] !== fin && (tag[a] !== open || v < T[a])) { T[a] = v; tag[a] = open; via[a] = how; H.push(v, a); } };
    while (H.n) {
      const c = H.pop();
      if (tag[c] === fin) continue;
      const t = T[c];
      if (t > stop) break;
      tag[c] = fin;
      if (c === from) stop = t + (this.reach ?? 0.7);
      for (let k = 0; k < 8; k += 2) {
        const b = nb[c * 8 + k];
        if (b < 0 || tag[b] === fin || on[own[b]] !== run || (pad[b] >= 0 && !pads.has(pad[b]) && b !== from)) continue;
        let u = t, w = 1e9, e = nb[b * 8 + k];
        if (e >= 0 && tag[e] === fin && T[e] < u) u = T[e];
        e = nb[b * 8 + ((k + 2) & 7)]; if (e >= 0 && tag[e] === fin) w = T[e];
        e = nb[b * 8 + ((k + 6) & 7)]; if (e >= 0 && tag[e] === fin && T[e] < w) w = T[e];
        const near = Math.min(wall[b], drop[b]), h = near > 2 ? h0 : h0 * SLOW[near], d = u - w;
        const v = d < h && -d < h ? (u + w + Math.sqrt(2 * h * h - d * d)) / 2 : (u < w ? u : w) + h;
        if (tag[b] !== open || v < T[b]) { T[b] = v; tag[b] = open; via[b] = -1; H.push(v, b); }
      }
      for (let i = into.at[c], e = into.at[c + 1]; i < e; i++) {
        const a = into.from[i];
        if (on[own[a]] !== run || (into.kind[i] === CLIMB && !climbs.has(own[a] * N + own[c]))) continue;
        relax(a, t + into.cost[i], i);
      }
      for (let j = 0; j < spec.length; j++) if (spec[j].to === c) relax(spec[j].from, t + spec[j].own + 0.1, -2 - j);
    }
    return tag[from] === fin;
  }
  has(c) { return c >= 0 && this.tag[c] === this.run * 2 + 1; }
  // Sekunden bis zum Ziel, außerhalb des Korridors unendlich
  eta(c) { return c >= 0 && this.tag[c] === this.run * 2 + 1 ? this.T[c] : Infinity; }
  // Dasselbe von überall: neben dem Korridor grob übers Wegenetz, mit Aufschlag, weil dort neu geplant werden muss
  rest(c) {
    if (c < 0) return Infinity;
    if (this.tag[c] === this.run * 2 + 1) return this.T[c];
    const nav = this.nav, n = nav.own[c];
    if (n < 0 || this.goal < 0) return Infinity;
    const q = nav.nodes[n], d = this.rough[n];
    return d < 1e8 ? d * 0.93 + hyp2(nav.X(q) - nav.X(c), nav.Z(q) - nav.Z(c)) * 0.05 + 0.25 : Infinity;
  }
  get rough() { return (this.row ??= rowTo(this.nav, this.nav.own[this.goal])); }

  // Nächste Zelle auf dem schnellsten Weg, -1 am Ziel
  next(c) {
    if (!this.has(c)) return -1;
    const v = this.via[c];
    if (v >= 0) return this.into.to[v];
    if (v < -1) return this.spec[-2 - v].to;
    const { T, tag } = this, nb = this.nav.nb, fin = this.run * 2 + 1, t = T[c];
    let best = -1, s = 0;
    for (let k = 0; k < 8; k++) {
      const b = nb[c * 8 + k];
      if (b < 0 || tag[b] !== fin) continue;
      const g = (t - T[b]) / LEN[k];
      if (g > s) { s = g; best = b; }
    }
    return best;
  }

  // Wohin von hier aus geradeaus? Weiteste Zelle auf dem Weg, die man in gerader Linie erreicht, höchstens bis
  // zum nächsten Klettern oder Springen. Merkt sich das Ergebnis. spot = Zelle, an der diese Kante beginnt, sonst -1.
  carrot(c) {
    if (this.farTag[c] === this.run) return this.far[c];
    if (!this.has(c)) { this.farTag[c] = this.run; this.spot[c] = -1; return (this.far[c] = this.back(c)); }
    const P = this.path, via = this.via;
    let n = 0, a = c, spot = -1;
    while (n < MAX && this.has(a)) {
      const v = via[a];
      if (v < -1 || (v >= 0 && this.into.kind[v] === CLIMB)) { spot = a; break; }
      const b = this.next(a);
      if (b < 0) break;
      P[n++] = b; a = b;
    }
    // Geht es gleich über eine Kante, zählt erstmal nur die Stelle dahinter: Danach kann der Weg umkehren, unter das Dach zurück
    const near = n > 1 && via[c] < 0 && via[P[0]] < 0 ? 1 : 0;
    let best = n ? P[near] : c;
    // Von weit nach nah, dann zwischen dem letzten Fehlschlag und dem Treffer nachbessern
    let lo = n ? near : -1, hi = n;
    for (let j = n - 1; j > lo; j = (j * 0.62) | 0) {
      if (this.line(c, P[j], 1, 1) >= 0) { lo = j; best = P[j]; break; }
      hi = j;
    }
    while (hi - lo > 3) { const m = (lo + hi) >> 1; if (this.line(c, P[m], 1, 1) >= 0) { lo = m; best = P[m]; } else hi = m; }
    this.farTag[c] = this.run; this.far[c] = best; this.spot[c] = spot;
    return best;
  }
  // Neben dem Korridor: von Knoten zu Knoten Richtung Ziel, soweit man geradeaus kommt
  back(c) {
    const nav = this.nav, D = this.rough;
    let i = nav.own[c], best = -1;
    for (let n = 0; n < 5 && i >= 0; n++) {
      let to = -1, m = D[i];
      for (const e of nav.edges[i]) if (e.kind <= DROP && D[e.b] + e.cost < m + 0.02) { m = D[e.b] + e.cost; to = e.b; }
      if (to < 0) break;
      const q = nav.nodes[to];
      if (best >= 0 && this.lineTo(c, nav.X(q), nav.Z(q)) !== q) break;
      best = q; i = to;
      if (this.has(q)) break;
    }
    return best >= 0 ? best : this.pts[Math.min(this.i, this.pts.length - 1)].c;
  }
  // Letzte von den nächsten vier Zellen auf dem Weg, für die Richtung, in die es hier weitergeht
  ahead(c) { for (let i = 0; i < 4; i++) { const b = this.next(c); if (b < 0) break; c = b; } return c; }
  // Richtung (k), in der es von dieser Zelle über die Kante hinuntergeht, sonst -1
  brink(c) { const v = this.has(c) ? this.via[c] : -1; return v >= 0 && this.into.kind[v] === DROP ? this.into.dir[v] : -1; }
  // Beginnt hier ein Sprung, eine Platte oder ein Trick?
  leaps(c) { return this.has(c) && this.via[c] < -1; }
  spotOf(c) { this.carrot(c); return this.spot[c]; }
  // Kante (mit kind), die in dieser Zelle beginnt
  linkAt(c) {
    if (!this.has(c)) return null;
    const v = this.via[c];
    if (v < -1) return this.spec[-2 - v];
    if (v < 0) return null;
    const i = this.into, a = this.nav.own[c], z = this.nav.own[i.to[v]];
    return { a, b: z, from: c, to: i.to[v], cost: i.cost[v], own: i.cost[v], kind: i.kind[v], dir: i.dir[v] };
  }

  // Kante des Wegenetzes, zu der sie gehört
  edgeOf(e) { return (e.kind === CLIMB && this.climbs.get(e.a * this.nav.nodes.length + e.b)) || e; }

  // Geradeaus von Zelle zu Zelle? Hinunterfallen ist erlaubt, wenn unten Boden ist. An Wand oder Kante entlang
  // (näher als wall, drop Zellen) höchstens ein kurzes Stück. Gibt die letzte Zelle zurück oder -1.
  line(c, to, wall = 0, drop = 0) {
    const e = this.lineTo(c, this.nav.X(to), this.nav.Z(to), wall, drop);
    return e === to || (e >= 0 && this.eta(e) <= this.eta(to) + 0.05) ? e : -1; // drunter durch zählt nicht
  }
  lineTo(c, x, z, wall = 0, drop = 0) {
    const nav = this.nav, { x0, z0, ix, iz, nb, pad } = nav, sx = nav.X(c), sz = nav.Z(c);
    const n = Math.ceil(hyp2(x - sx, z - sz) / 0.25);
    let i = ix[c], j = iz[c], bad = 0;
    for (let q = 1; q <= n; q++) {
      const t = q / n, u = Math.round((sx + (x - sx) * t - x0) / CS), w = Math.round((sz + (z - sz) * t - z0) / CS);
      if (u === i && w === j) { if (bad) bad++; if (bad > 3 && q < n - 2) return -1; continue; }
      const k = Math.abs(u - i) > 1 || Math.abs(w - j) > 1 ? -1 : KK[(w - j + 1) * 3 + u - i + 1];
      if (k < 0) return -1;
      let b = nb[c * 8 + k];
      if (b < 0) { b = nav.below(c, k); if (b < 0) return -1; bad = 0; }
      if (pad[b] >= 0 && !this.pads.has(pad[b])) return -1;
      if (nav.wall[b] < wall || nav.drop[b] < drop) { if (q > 3 && ++bad > 3 && q < n - 2) return -1; } else bad = 0;
      c = b; i = u; j = w;
    }
    return c;
  }

  // Welche Punkte aus pts liegen schon hinter uns?
  advance(c) {
    const t = this.eta(c);
    if (t === Infinity) return;
    while (this.i < this.pts.length - 1 && this.eta(this.pts[this.i].c) >= t - 0.02) this.i++;
  }

  // Restlänge bis zum Ziel in Metern (grob)
  left(x, z) {
    let d = 0;
    for (let j = this.i; j < this.pts.length; j++) { const p = this.pts[j]; d += hyp2(p.x - x, p.z - z); x = p.x; z = p.z; }
    return d;
  }
}

export { WALK, DROP, CLIMB, JUMP, PAD, TRICK, DX, DZ };
