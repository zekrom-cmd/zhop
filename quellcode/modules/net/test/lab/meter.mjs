// Messgerät: schreibt mit, was jeder Körper wirklich gemacht hat, und vergleicht damit jedes Bild jedes Zuschauers.
import { M } from '../../../../js/move.js';
import * as view from '../../client/game.js';

const TICK = M.tick * 1000, SURF = M.surfMin, LOOK = view.LOOK ?? 0; // um LOOK ms später wird der Blick gezeigt
const ROUND = [-20, -10, 0, 10, 20, 30, 38]; // ms rund um ein Bild: Was der Körper da macht, steckt in den Proben, aus denen es gemalt ist
const wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const mix = (a, b, u) => a + (b - a) * u;
export const quant = (L, q) => { if (!L.length) return 0; const s = Float64Array.from(L).sort(); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
const bits = (s) => (s.ground ? 1 : 0) | (s.sliding ? 2 : 0) | (s.run ? 4 : 0) | (s.hook ? 8 : 0) | (s.h < M.tall ? 16 : 0) | (s.surf > SURF ? 32 : 0);

// Verlauf eines Körpers, ein Eintrag pro Tick, mit der Zeit, die der Absender selbst dafür angibt. seg zählt Leben und Teleports.
class Line {
  constructor() { this.L = []; this.cuts = []; this.now = 0; this.nowAt = 0; }
  add(t, s, yaw, pitch, seg, cut) {
    const z = this.L[this.L.length - 1];
    if (z && t <= z.t) return;
    if (cut && z?.seg !== seg) this.cuts.push(t);
    // step: Auf Bordsteinen und Kisten springt der Körper in einem Tick bis zu 0,5 m hoch, die eigene Kamera gleicht das weich aus. Beides gilt als richtig.
    const e = { t, seg, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, yaw, pitch, bits: bits(s), step: s.stepOff ?? 0, odd: false };
    // Auf Schrägen bleibt er in manchen Ticks trotz vollem Tempo stehen (Fehler in world.js box()). Auch das ist die Wahrheit und kein Ruckler der Anzeige.
    if (z && z.seg === seg && Math.abs(e.vx - z.vx) + Math.abs(e.vy - z.vy) + Math.abs(e.vz - z.vz) < 1.5) { const v = Math.hypot(z.vx, z.vy, z.vz); e.odd = v > 2 && Math.hypot(e.x - z.x, e.y - z.y, e.z - z.z) < v * M.tick * 0.5; }
    this.L.push(e);
  }
  // Zustand zur Zeit t, null in Lücken (tot, Wechsel)
  at(t) {
    const L = this.L;
    let lo = 0, hi = L.length - 1;
    if (hi < 1 || t < L[0].t || t > L[hi].t) return null;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L[m].t <= t) lo = m; else hi = m; }
    const a = L[lo], b = L[hi], u = (t - a.t) / (b.t - a.t);
    if (a.seg !== b.seg) return null;
    return { seg: a.seg, x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), z: mix(a.z, b.z, u), vx: a.vx, vy: a.vy, vz: a.vz, yaw: a.yaw + wrap(b.yaw - a.yaw) * u, pitch: mix(a.pitch, b.pitch, u), bits: u < 0.5 ? a.bits : b.bits, step: Math.max(a.step, b.step), odd: a.odd || b.odd };
  }
}

const fresh = () => ({
  n: 0, time: 0, err: [], yawErr: [], delay: [], line: [], hop: 0, back: 0, yawHop: 0, shake: [], yawShake: [], ahead: 0, far: 0, still: 0, wrong: 0, flips: 0, trueFlips: 0, shotOff: [], shotLate: [], worst: [],
});

export class Meter {
  // kind(id): Name der Gruppe eines Gegners, zum Beispiel 'bot' oder 'mensch60'
  constructor(sim, match, { from = 4000, kind = null } = {}) {
    Object.assign(this, { sim, match, from, lines: new Map(), groups: new Map(), views: [], kind: kind ?? ((id) => (id.startsWith('p') ? 'mensch' : 'bot')) });
    this.shots = { sent: 0, counted: 0, why: {}, hurt: [], open: new Map() };
    const step = match.step.bind(match);
    match.step = () => { step(); for (const f of match.G.fighters) if (f.kind === 'bot' && f.alive) this.line(f.id).add(match.sim, f.s, f.yaw, f.pitch, match.who.get(f.id)?.life ?? 0, false); };
    this.judge();
  }
  line(id) { let l = this.lines.get(id); if (!l) this.lines.set(id, l = new Line()); return l; }
  group(name) { let g = this.groups.get(name); if (!g) this.groups.set(name, g = fresh()); return g; }

  // Wie viele Treffer zählt das Match, und warum die anderen nicht? Die Gründe kommen aus judge.js.
  judge() {
    const { match, shots } = this, old = match.onHit.bind(match), WHY = { dead: 'Ziel schon tot', ghost: 'Schütze tot', safe: 'Spawnschutz', over: 'Runde vorbei', off: 'daneben', rate: 'Feuerrate', reach: 'zu weit', late: 'Bild zu alt', time: 'Bild aus der Zukunft', damage: 'Schaden' };
    match.onHit = (P, d, time) => {
      const was = { ...match.verdicts };
      old(P, d, time);
      if (d.to === 'me' || d.to === P.id || this.sim.t < this.from) return;
      const why = Object.keys(match.verdicts).find((k) => match.verdicts[k] !== was[k]) ?? '?';
      shots.sent++;
      if (why === 'ok') shots.counted++; else shots.why[WHY[why] ?? why] = (shots.why[WHY[why] ?? why] ?? 0) + 1;
    };
  }

  // Einen Mitspieler anschließen: Er schreibt seine Wahrheit mit und wird als Zuschauer gemessen
  attach(p) {
    const { sim } = this, client = p.client;
    let part = [], alive = false, seg = 0, cuts = 0, cut = false;
    const id = () => client.welcome?.id;
    p.ontick = () => {
      const { me } = p;
      if (!me.alive) { alive = false; part.length = 0; return; }
      if (!alive || (p.cuts ?? 0) !== cuts) { cut = (p.cuts ?? 0) !== cuts; alive = true; cuts = p.cuts ?? 0; seg++; }
      const { s } = me;
      part.push({ s: { x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, h: s.h, ground: s.ground, sliding: s.sliding, run: !!s.run, hook: !!s.hook, surf: s.surf, stepOff: s.stepOff }, yaw: me.yaw, pitch: me.pitch, seg, cut });
    };
    const beat = client.beat.bind(client);
    client.beat = (q) => { // hier steht fest, welche Zeit der letzte Tick bekommen hat
      if (q) {
        const L = this.line(id()), n = part.length;
        part.forEach((e, i) => L.add(q.t - (n - 1 - i) * TICK, e.s, e.yaw, e.pitch, e.seg, e.cut));
        L.now = q.t + p.acc * 1000; L.nowAt = sim.t;
      }
      part.length = 0;
      beat(q);
    };
    // Alter jeder neuen Probe bei der Ankunft = Leitung
    const newest = new Map();
    const hook = () => {
      const old = client.onstate;
      if (!old || old.measured) return;
      client.onstate = (list, head) => {
        for (const q of list) {
          const W = this.byIdx(q.idx);
          if (!W || W.id === id()) continue;
          const z = newest.get(W.id);
          if (z === undefined || q.t > z + 0.5 || q.t < z - 400) { newest.set(W.id, q.t); if (sim.t > this.from) this.group(this.kind(W.id)).line.push(this.now(W.id) - q.t); }
        }
        old(list, head);
      };
      client.onstate.measured = true;
    };
    const last = new Map();
    p.onframe = () => {
      hook();
      const T = sim.t, ok = T > this.from;
      for (const f of p.G.fighters) {
        if (f.kind !== 'net') continue;
        const L = this.lines.get(f.id), z = last.get(f.id);
        if (!L || !f.alive) { last.delete(f.id); continue; }
        const nt = f.nt, q = L.at(nt), v = f.view, now = { T, nt, x: v.x, y: v.y, z: v.z, yaw: f.yaw, bits: bits(f.s), q, dv: null, go: null, w: 0, flipT: z?.flipT ?? -1e9, trueT: z?.trueT ?? -1e9 };
        last.set(f.id, now);
        if (!q || !ok || L.cuts.some((t) => nt > t - 250 && nt < t + 450)) continue; // rund um den Sprung zum nächsten Kunststück, den gibt es im Spiel nicht
        const g = this.group(this.kind(f.id)), ey = v.y > q.y ? v.y - q.y : Math.max(0, q.y - q.step - v.y), err = Math.hypot(v.x - q.x, ey, v.z - q.z);
        g.n++; g.err.push(err);
        const to = Number.isFinite(q.yaw) ? L.at(nt - LOOK) : null; // die Bot-KI hat manchmal NaN als Blick
        if (to?.seg === q.seg && Number.isFinite(to.yaw)) g.yawErr.push(Math.abs(wrap(f.yaw - to.yaw)));
        g.delay.push(this.now(f.id) - nt);
        const ahead = nt - (newest.get(f.id) ?? nt);
        if (ahead > 0.5) g.ahead++;
        if (ahead > 50) g.far++;
        if ((now.bits & 47) !== (q.bits & 47)) g.wrong++;
        if (!z || !z.q || z.q.seg !== q.seg) continue;
        const dT = T - z.T, h = dT / 1000, before = L.at(nt - dT);
        if (!before || before.seg !== q.seg || dT > 200) continue;
        if (ROUND.some((d) => { const e = L.at(nt + d); return e && (e.step > 0.03 || e.odd); })) continue; // auf einer Stufe springt auch die Wahrheit
        g.time += h;
        // Gezeigter Weg gegen den wahren Weg in derselben Zeit
        const sx = v.x - z.x, sy = v.y - z.y, sz = v.z - z.z, rx = q.x - before.x, ry = q.y - before.y, rz = q.z - before.z, way = Math.hypot(rx, ry, rz), dev = Math.hypot(sx - rx, sy - ry, sz - rz);
        const bad = (what) => { g[what]++; if (g.worst.length < 400) g.worst.push([Math.round(T), f.id, this.scene?.(f.id) ?? '', p.name, what, +dev.toFixed(3), +way.toFixed(3), +ahead.toFixed(0), +err.toFixed(2)]); };
        if (dev > 0.03 + way * 0.5) bad('hop');
        // Rückwärtsruckler: gegen die eigene Richtung im Bild davor, obwohl er in Wahrheit nicht umgedreht hat
        const o = z.go, l = o ? Math.hypot(o[0], o[1], o[2]) : 0;
        if (l > 0.004 && (sx * o[0] + sy * o[1] + sz * o[2]) / l < -0.004 && rx * o[3] + ry * o[4] + rz * o[5] >= 0) bad('back');
        now.go = [sx, sy, sz, rx, ry, rz];
        if (way > 0.02 && Math.hypot(sx, sy, sz) < way * 0.1) bad('still');
        // Zittern: wie sehr das Tempo von Bild zu Bild anders springt als in Wahrheit
        const dv = [(sx - rx) / h, (sy - ry) / h, (sz - rz) / h];
        if (z.dv) g.shake.push(Math.hypot(dv[0] - z.dv[0], dv[1] - z.dv[1], dv[2] - z.dv[2]));
        const from = L.at(nt - LOOK - dT), turn = to && from && to.seg === from.seg && Number.isFinite(to.yaw - from.yaw);
        const ys = turn ? wrap(f.yaw - z.yaw) : 0, yr = turn ? wrap(to.yaw - from.yaw) : 0, w = (ys - yr) / h;
        if (Math.abs(ys - yr) > 0.035 + Math.abs(yr) * 0.5) g.yawHop++;
        if (z.dv) g.yawShake.push(Math.abs(w - z.w));
        now.dv = dv; now.w = w;
        // Zustände, die an- und gleich wieder ausgehen
        if ((now.bits ^ z.bits) & 47) { if (nt - z.flipT < 70) g.flips++; now.flipT = nt; }
        if ((q.bits ^ before.bits) & 47) { if (nt - z.trueT < 70) g.trueFlips++; now.trueT = nt; }
      }
    };
    // Schüsse der anderen: Kommen sie von da, wo die Figur gerade zu sehen ist?
    p.bus.on('shot', (d) => {
      if (d.id === 'me' || sim.t < this.from) return;
      const f = p.G.byId.get(d.id);
      if (!f?.alive || d.slot === 4) return;
      this.group(this.kind(d.id)).shotOff.push(Math.hypot(f.view.x - d.ox, f.view.y + f.view.eye - d.oy, f.view.z - d.oz));
    });
    // Zeit vom Treffer auf dem Schirm des Schützen bis zum Schmerz beim Opfer
    const { shots } = this, key = (d) => `${d.x}|${d.y}|${d.z}|${d.dmg}`;
    p.bus.on('hit', (d) => { if (d.from === 'me') shots.open.set(key(d), sim.t); });
    p.bus.on('hurt', (d) => { if (d.to === 'me' && d.from !== 'me' && shots.open.has(key(d))) { shots.hurt.push(sim.t - shots.open.get(key(d))); shots.open.delete(key(d)); } });
  }
  byIdx(idx) { for (const W of this.match.who.values()) if (W.idx === idx) return W; return null; }
  // Wo ist der Kämpfer auf seinem eigenen Bildschirm gerade, als Matchzeit
  now(id) { const l = this.lines.get(id); return l?.nowAt ? l.now + (this.sim.t - l.nowAt) : this.sim.t - (this.match.start ?? 0); }

  // Alle Gruppen zusammen, deren Name zu pick passt
  sum(pick = () => true) {
    const o = fresh();
    for (const [name, g] of this.groups) if (pick(name)) for (const k in g) if (Array.isArray(g[k])) for (const x of g[k]) o[k].push(x); else o[k] += g[k];
    return o;
  }
  static report(g) {
    const pc = (k) => 100 * k / (g.n || 1), ps = (k) => k / (g.time || 1), cm = (q) => 100 * quant(g.err, q), mean = (L) => (L.length ? L.reduce((a, x) => a + x, 0) / L.length : 0), rms = (L) => Math.sqrt(mean(L.map((x) => x * x)));
    const line = mean(g.line), delay = mean(g.delay);
    return {
      n: g.n, e50: cm(0.5), e95: cm(0.95), e99: cm(0.99), max: cm(1), in5: 100 * g.err.filter((x) => x < 0.05).length / (g.n || 1), in10: 100 * g.err.filter((x) => x < 0.1).length / (g.n || 1),
      hop: ps(g.hop), back: ps(g.back), shake: rms(g.shake), shake99: quant(g.shake, 0.99), delay, line, buffer: delay - line, ahead: pc(g.ahead), far: pc(g.far), still: pc(g.still),
      yaw95: quant(g.yawErr, 0.95) * 57.3, yaw99: quant(g.yawErr, 0.99) * 57.3, yawHop: ps(g.yawHop), yawShake: rms(g.yawShake) * 57.3, wrong: pc(g.wrong), flips: ps(g.flips), trueFlips: ps(g.trueFlips), shot95: 100 * quant(g.shotOff, 0.95), shots: g.shotOff.length,
    };
  }
}
