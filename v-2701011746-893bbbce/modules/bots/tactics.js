// Räumliches Denken für Kopf und Kampf-Beine: Wer sieht welchen Fleck, wo ist Deckung, wohin ist ein verlorener Gegner wohl gelaufen?
// Gerechnet wird nur mit dem, was der Bot selbst gesehen oder gehört hat. Sichtlinien zwischen Knoten merkt sich das Match für alle.
import { Heap, clamp, clamp01, hyp2, wrap, yawTo } from './core.js';
import { DROP } from './nav.js';

const EYE = 1.5, TAU = Math.PI * 2, FLOWS = 48, LANES = 32;

/* ------------------------------------------------------------ Charaktere */
// brave: 0 = haut früh ab, 1 = zieht jeden Kampf durch. heal: Ab so viel Leben wird geheilt statt gejagt.
// noise: Lust, zu fremden Kämpfen zu laufen. flank: lieber hintenrum als frontal. high: mag erhöhte Plätze. hold: wartet auch mal auf Gegner.
// over: kommt lieber von oben, also über Dach und Container statt unten durch die Gasse.
// joy: Chance, nach einem Kill kurz zu jubeln, wenn es gerade ruhig ist.
// range: Wunschabstand zwischen naher und ferner Grenze der Waffe. Dazu, wie gern er welchen Zug im Kampf macht.
export const MIND = {
  allrounder: { brave: 0.55, heal: 45, noise: 0.5, flank: 0.2, high: 0.2, over: 0.15, hold: 0.1, range: 0.4, strafe: 1, hop: 0.8, slide: 0.8, rush: 0.35, peek: 0.6, joy: 0.18 },
  rusher: { brave: 0.95, heal: 25, noise: 0.9, flank: 0.1, high: 0.05, over: 0.4, hold: 0, range: 0.08, strafe: 0.7, hop: 0.7, slide: 1.3, rush: 1.5, peek: 0.1, joy: 0.3 },
  hopper: { brave: 0.85, heal: 32, noise: 0.6, flank: 0.2, high: 0.35, over: 0.4, hold: 0, range: 0.3, strafe: 0.25, hop: 2, slide: 1, rush: 0.4, peek: 0.05, joy: 0.4 },
  jaeger: { brave: 0.35, heal: 60, noise: 0.35, flank: 0.2, high: 0.8, over: 0.1, hold: 0.5, range: 0.8, strafe: 1.1, hop: 0.45, slide: 0.35, rush: 0.05, peek: 1.6, joy: 0.1 },
  taktiker: { brave: 0.4, heal: 65, noise: 0.6, flank: 0.6, high: 0.5, over: 0.2, hold: 0.3, range: 0.5, strafe: 1, hop: 0.5, slide: 0.6, rush: 0.15, peek: 1.5, joy: 0.08 },
  feuerwerker: { brave: 0.7, heal: 42, noise: 0.7, flank: 0.2, high: 0.6, over: 0.35, hold: 0, range: 0.35, strafe: 0.6, hop: 1.5, slide: 0.7, rush: 0.4, peek: 0.3, joy: 0.35 },
};
export const mindOf = (style) => MIND[style?.id] ?? MIND.allrounder;
// Auch zwei vom selben Schlag spielen nicht gleich: jede Vorliebe leicht verschoben. Was der Charakter gar nicht tut (0), bleibt 0.
export function mindFor(style, rng) {
  const P = { ...mindOf(style) };
  for (const k in P) P[k] *= clamp(rng.gauss(1, k === 'heal' || k === 'range' ? 0.1 : 0.18), 0.6, 1.5);
  P.brave = Math.min(1, P.brave);
  return P;
}

/* --------------------------------------------------------- Sonderschicht */
// Was die Regel der Runde (f.twist, js/sonder.js) für Kopf und Beine heißt. Gefragt werden die Zahlen, nur das Tempo hat keine eigene.
// thirst: Leben gibt es nur durch Kills. fast: Schaden hängt am Schwung. single: ein Schuss, dann laden. blast: eigene Raketen tun nicht weh. shove: Treffer schubsen.
export const PLAIN = Object.freeze({ on: false, thirst: false, fast: false, single: false, blast: false, shove: false });
export const lawOf = (T) => (T?.ids?.length ? { on: true, thirst: T.thirst > 0, fast: T.ids.includes('tempo'), single: !!T.single, blast: T.self === false, shove: T.push > 0 } : PLAIN);

/* ------------------------------------------------------------- Sichtnetz */
export class Sight {
  constructor(nav, world) {
    const N = nav.nodes.length;
    this.nav = nav; this.world = world; this.N = N;
    this.rows = new Array(N);                         // 0 = unbekannt, 1 = verdeckt, 2 = frei
    this.open = new Float32Array(N).fill(-1);         // Anteil freier Rundumsicht, wird in den ersten Sekunden gefüllt
    this.flow = new Float32Array(N).fill(1);          // Durchgangsverkehr: wie viele kürzeste Wege hier langführen, 1 = Durchschnitt
    this.view = new Float32Array(N);                  // Ausguck: Anteil des Verkehrs, den man von hier oben überblickt. 0 = unten oder noch nicht geprüft
    this.lanes = []; this.viewI = 0; this.base = 0;   // Stichprobe der meistbenutzten Stellen, dorthin wird vom Ausguck geschaut
    this.nests = [];                                  // die besten Ausgucke, über alle hohen Plätze der Karte verteilt
    this.openI = 0; this.openT = -1; this.odd = false; this.quota = 50; this.flowI = 0; this.sum = new Float64Array(N);
    this.heap = new Heap(512); this.D = new Float64Array(N); this.mark = new Int32Array(N); this.from = new Int32Array(N); this.run = 0; this.list = [];
    this.claims = new Map();                          // Gegner -> wer ihn gerade jagt (nur damit nicht alle auf einen losgehen)
    this.goals = new Map();                           // Bot -> Ziel beim Herumziehen
  }
  // Neue Strahlen sind pro Tick gedeckelt, was noch niemand geprüft hat, gilt so lange als verdeckt.
  sees(a, b) {
    if (a === b) return true;
    const lo = a < b ? a : b, hi = a < b ? b : a, row = this.rows[lo] ?? (this.rows[lo] = new Uint8Array(this.N));
    if (!row[hi]) {
      if (this.quota-- <= 0) return false;
      const nav = this.nav, p = nav.nodes[lo], q = nav.nodes[hi];
      row[hi] = this.world.sees(nav.X(p), nav.y[p] + EYE, nav.Z(p), nav.X(q), nav.y[q] + EYE, nav.Z(q)) ? 2 : 1;
    }
    return row[hi] === 2;
  }
  // Pro Tick ein Knoten: Wie offen liegt er? Mittlere freie Weite in acht Richtungen, 0..1. Vorher ein paar Ticks für den Verkehr.
  background(time) {
    if (time === this.openT) return;
    if (time < this.openT) { this.claims.clear(); this.goals.clear(); } // neue Runde, die Uhr ist zurückgesprungen
    this.openT = time; this.quota = 50;
    this.odd = !this.odd;
    if (this.odd) return; // jeden zweiten Tick, damit es sich seltener mit einer Wegsuche trifft
    if (this.flowI < FLOWS) return this.traffic(this.flowI++);
    if (this.viewI < this.N && this.lookouts()) return;
    if (this.openI >= this.N) return;
    const nav = this.nav, i = this.openI++, c = nav.nodes[i], x = nav.X(c), y = nav.y[c] + EYE, z = nav.Z(c);
    let sum = 0;
    for (let k = 0; k < 8; k++) sum += Math.min(40, this.world.ray(x, y, z, Math.cos(k * TAU / 8 + 0.2), 0, Math.sin(k * TAU / 8 + 0.2), 40, true).t);
    this.open[i] = sum / 320;
  }
  // Alle Wege von einem Knoten aus: Jeder Knoten bekommt gutgeschrieben, wie viele andere hinter ihm liegen.
  traffic(k) {
    const { nav, sum, from, flow, N } = this, home = nav.home;
    if (!home.length) return;
    const list = this.around(home[Math.floor((k * 0.618034 % 1) * home.length)], 1e9, (e) => (e.kind > 3 || (e.kind === 3 && e.v > 9.7) ? Infinity : 0));
    for (const i of list) sum[i] = 1;
    let all = 0;
    for (let j = list.length - 1; j > 0; j--) { const i = list[j]; sum[from[i]] += sum[i]; flow[i] += sum[i]; all += sum[i]; }
    if (k < FLOWS - 1) return;
    all = 0; for (const i of home) all += flow[i];
    for (let i = 0; i < N; i++) flow[i] *= home.length / all;
  }
  // Von welchen erhöhten Stellen sieht man, wo die anderen langlaufen? Pro Tick eine gegen die Stichprobe.
  lookouts() {
    const { nav, lanes, flow, N } = this, home = nav.home;
    if (!home.length) { this.viewI = N; return false; }
    if (!lanes.length) {
      this.base = Float64Array.from(home, (i) => nav.y[nav.nodes[i]]).sort()[home.length >> 1];
      let all = 0, sum = 0;
      for (const i of home) all += flow[i];
      for (const i of home) { sum += flow[i]; if (sum > all * (lanes.length + 0.5) / LANES) lanes.push(i); }
    }
    while (this.viewI < N) {
      const i = this.viewI++, c = nav.nodes[i], x = nav.X(c), y = nav.y[c], z = nav.Z(c);
      if (nav.comp[i] !== nav.mainPart || y < this.base + 1.5) continue;
      let n = 0;
      for (const k of lanes) { const q = nav.nodes[k], d = hyp2(nav.X(q) - x, nav.Z(q) - z); if (d > 8 && d < 80 && this.world.sees(x, y + EYE, z, nav.X(q), nav.y[q] + 1, nav.Z(q))) n++; }
      this.view[i] = n / lanes.length;
      return true;
    }
    // Fertig: Aus jeder Ecke nur den besten Platz behalten, sonst gewinnt immer dasselbe Dach
    const top = []; for (let i = 0; i < N; i++) if (this.view[i] > 0.14) top.push(i);
    top.sort((a, b) => this.view[b] - this.view[a]);
    for (const i of top) { const c = nav.nodes[i]; if (!this.nests.some((k) => { const q = nav.nodes[k]; return hyp2(nav.X(q) - nav.X(c), nav.Z(q) - nav.Z(c)) < 6 && Math.abs(nav.y[q] - nav.y[c]) < 2; })) this.nests.push(i); }
    return false;
  }
  openAt(i) { return this.open[i] < 0 ? 0.4 : this.open[i]; }
  // Nur ein schmaler Streifen Boden vor dem Wasser: Mit Schwung kommt dort kaum einer heil an
  rim(i, n = 2) { const w = this.nav.legs?.wet; return w && w[this.nav.nodes[i]] < n ? 1 : 0; }

  // Alle Knoten, die man in höchstens limit Sekunden erreicht (Zeiten in this.D). cost(e) = Aufschlag je Kante.
  // every: cost für jede Kante fragen, auch wo es nichts mehr ändert (hide() zählt dabei Strahlen)
  around(node, limit, cost, every = false) {
    const run = ++this.run, D = this.D, mark = this.mark, from = this.from, H = this.heap, list = this.list, { at, edge, to, kind, cost: own } = this.nav.flat;
    list.length = 0; H.clear();
    D[node] = 0; mark[node] = run; H.push(0, node);
    while (H.n) {
      const i = H.pop(), d = H.top;
      if (d > D[i]) continue;
      list.push(i);
      const least = every ? -1 : d + 0.03; // schneller geht keine Kante. Reicht das schon nicht, fragt er gar nicht erst nach dem Aufschlag, nur bei Tricks, da würfelt allow.
      for (let k = at[i], end = at[i + 1]; k < end; k++) {
        const b = to[k];
        if (kind[k] <= DROP && (least >= limit || (mark[b] === run && least >= D[b]))) continue;
        const x = cost ? cost(edge[k], d) : 0;
        if (x === Infinity) continue;
        const g = d + Math.max(0.03, own[k] + x); // Tricks dürfen locken, aber nie Zeit zurückgeben, sonst dreht sich die Suche ewig im Kreis
        if (g < limit && (mark[b] !== run || g < D[b])) { mark[b] = run; D[b] = g; from[b] = i; H.push(g, b); }
      }
    }
    return list;
  }

  // Versteck: schnell da, unterwegs wenig zu sehen, am Ende für keinen der Gegner einsehbar. foes: [{ x, y, z, node }]
  hide(node, foes, limit, allow, rng, quiet = 0) {
    const nav = this.nav, W = this.world;
    const list = this.around(node, limit, (e, g) => {
      let v = allow(e, g);
      if (v === Infinity) return v;
      const c = nav.nodes[e.b];
      for (const f of foes) {
        if (f.node >= 0 && this.sees(f.node, e.b)) v += 0.3;
        const d = hyp2(nav.X(c) - f.x, nav.Z(c) - f.z);
        if (d < 9) v += (9 - d) * 0.12;
      }
      return v;
    }, true);
    const top = [];
    for (const i of list) {
      let bad = false, far = 60;
      const c = nav.nodes[i];
      for (const f of foes) { if (f.node >= 0 && this.sees(f.node, i)) { bad = true; break; } far = Math.min(far, hyp2(nav.X(c) - f.x, nav.Z(c) - f.z)); }
      if (bad || nav.comp[i] !== nav.mainPart) continue;
      const v = this.D[i] - Math.min(far, 30) * 0.02 + this.openAt(i) * quiet + this.rim(i) * 3 + rng.range(0, 0.25);
      if (top.length < 5 || v < top[4].v) { top.push({ i, v }); top.sort((a, b) => a.v - b.v); if (top.length > 5) top.pop(); }
    }
    // Zur Sicherheit noch einmal genau nachsehen: weder Kopf noch Bauch dürfen zu sehen sein
    for (const t of top) {
      const c = nav.nodes[t.i], x = nav.X(c), y = nav.y[c], z = nav.Z(c);
      if (!foes.some((f) => W.sees(f.x, f.y + 1.6, f.z, x, y + 1.55, z) || W.sees(f.x, f.y + 1.6, f.z, x, y + 0.8, z))) { this.hideT = this.D[t.i]; return t.i; }
    }
    return -1;
  }

  /* ------------------------------------------------ Absprache light */
  claim(id, botId, time) {
    if (this.claims.size > 40) for (const k of this.claims.keys()) if (k !== id && !this.crowd(k, '', time)) this.claims.delete(k); // wer längst weg ist, fliegt raus
    let m = this.claims.get(id); if (!m) this.claims.set(id, m = new Map()); m.set(botId, time);
  }
  crowd(id, botId, time) { const m = this.claims.get(id); let n = 0; if (m) for (const [k, t] of m) { if (time - t > 1.2) m.delete(k); else if (k !== botId) n++; } return n; }
}

/* ------------------------------------------- Wohin ist er wohl gelaufen? */
// Ein Schwarm möglicher Wege, der sich vom letzten bekannten Punkt übers Wegenetz ausbreitet. Was der Bot inzwischen einsehen kann,
// fällt weg. Übrig bleiben die Ecken, in die auch ein Mensch schauen würde.
export class Hunch {
  constructor(nav, world, rng) { this.nav = nav; this.world = world; this.rng = rng; this.p = []; this.goal = null; }
  get lost() { return !this.p.length; }
  start(c, n) {
    const nav = this.nav, r = this.rng, v = hyp2(c.vx, c.vz);
    this.p.length = 0; this.goal = null;
    for (let k = 0; k < n; k++) {
      const e = Math.min(6, c.err ?? 0), q = nav.cellAt(c.x + c.vx * 0.25 + r.gauss(0, e * 0.5), c.y + 0.1, c.z + c.vz * 0.25 + r.gauss(0, e * 0.5), 1.5, 3);
      if (q < 0) continue;
      this.p.push({ i: nav.own[q], t: c.lastT + r.range(0, 0.4), dx: v > 2 ? c.vx / v : 0, dz: v > 2 ? c.vz / v : 0 });
    }
  }
  // Ausbreiten und abhaken, was gerade zu sehen ist
  step(time, x, eye, z, yaw, half, moving = 1) {
    const nav = this.nav, r = this.rng, P = this.p;
    for (let k = P.length - 1; k >= 0; k--) {
      const q = P[k];
      for (let n = 0; n < 6 && time >= q.t; n++) this.walk(q, time, moving);
      const c = nav.nodes[q.i], dx = nav.X(c) - x, dz = nav.Z(c) - z, d = hyp2(dx, dz);
      if (d > 55 || (d > 2 && Math.abs(wrap(yawTo(dx, dz) - yaw)) > half)) continue;
      if (this.world.sees(x, eye, z, nav.X(c), nav.y[c] + 1.2, nav.Z(c)) && r.chance(0.8)) { P[k] = P[P.length - 1]; P.pop(); }
    }
  }
  walk(q, time, moving) {
    const nav = this.nav, r = this.rng, E = nav.edges[q.i], a = nav.nodes[q.i];
    if (!E.length || r.chance(0.12 + 0.3 * (1 - moving))) { q.t += r.range(0.4, 1.2); return; }
    let best = null, top = -1e9;
    for (const e of E) {
      const b = nav.nodes[e.b], dx = nav.X(b) - nav.X(a), dz = nav.Z(b) - nav.Z(a), l = hyp2(dx, dz) || 1;
      const v = (dx * q.dx + dz * q.dz) / l * 1.1 + r.range(0, 1.6) - (e.kind ? 0.5 + e.kind * 0.12 : 0);
      if (v > top) { top = v; best = e; q.nx = dx / l; q.nz = dz / l; }
    }
    q.i = best.b; q.dx = q.nx; q.dz = q.nz; q.t += best.cost * r.range(1, 1.5);
  }
  // Gibt es rund um diesen Knoten noch einen offenen Verdacht?
  near(node, r = 5) {
    const nav = this.nav, a = nav.nodes[node], x = nav.X(a), z = nav.Z(a);
    for (const q of this.p) { const c = nav.nodes[q.i]; if (hyp2(nav.X(c) - x, nav.Z(c) - z) < r) return true; }
    return false;
  }
  // Der lohnendste Verdacht: viele Spuren auf einem Haufen, nicht zu weit weg, möglichst voraus
  best(s, keep = -1) {
    const nav = this.nav, P = this.p, v = hyp2(s.vx, s.vz);
    let out = -1, top = -1e9;
    for (const q of P) {
      const c = nav.nodes[q.i], qx = nav.X(c), qz = nav.Z(c), d = hyp2(qx - s.x, qz - s.z);
      let n = 0;
      for (const o of P) { const k = nav.nodes[o.i]; if (hyp2(nav.X(k) - qx, nav.Z(k) - qz) < 6) n++; }
      const w = n / P.length * 7 - d * 0.22 - Math.abs(nav.y[c] - s.y) * 0.3 + (keep === q.i ? 2 : 0) + (v > 3 && d > 2 ? (s.vx * (qx - s.x) + s.vz * (qz - s.z)) / (v * d) * 1.6 : 0);
      if (w > top) { top = w; out = q.i; }
    }
    return out;
  }
}

/* -------------------------------------------------- Lage überschlagen */
// Sekunden, die diese Waffe auf diese Entfernung etwa braucht, um hp Leben abzuräumen. Grob, wie im Kopf geschätzt.
export function killTime(W, d, hp) {
  if (!W) return 1;
  if (W.melee) return d < 3 ? Math.ceil(hp / W.dmg) * W.rate : 9;
  const [lo, hi] = W.best ?? [5, 40];
  const fit = d < lo ? 0.5 + 0.5 * d / lo : d > hi ? Math.max(0.12, 1 - (d - hi) / hi) : 1;
  if (W.scope) return (0.35 + W.rate * 0.6) / fit;
  if (W.rocket) return (Math.ceil(hp / 65) - 0.4) * W.rate / (fit * 0.7);
  const drop = d <= W.near ? 1 : d >= W.far ? W.low : 1 + (W.low - 1) * (d - W.near) / (W.far - W.near);
  const hit = (W.rays > 1 ? 0.6 : 0.5 - 0.3 * clamp01((d - 8) / 45)) * fit;
  return hp / (W.dmg * (W.rays || 1) * drop * hit) * W.rate;
}
// Schaut dieser Gegner ungefähr zu diesem Punkt?
export const looksAt = (f, x, z, half = 0.6) => Math.abs(wrap(yawTo(x - f.s.x, z - f.s.z) - f.yaw)) < half;
