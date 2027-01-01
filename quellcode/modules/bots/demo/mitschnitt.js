// Mitschnitt: Ein Match läuft in Node, die Seite spielt es nur ab. Nötig, weil Chrome Sinus und Co. in der letzten Stelle anders
// rechnet als Node. Nach ein paar Sekunden wäre es sonst ein anderes Match, und man filmt nicht das, was die Messung gefunden hat.
import { M } from '../../../js/move.js';
import { thought } from './match.js';

const plain = (v) => v === null || typeof v !== 'object';
function state(s) {
  const o = {};
  for (const k in s) {
    const v = s[k];
    if (plain(v)) o[k] = v;
    else if (k === 'brush') o.brush = { foot: v.foot };
    else { const q = o[k] = {}; for (const j in v) if (plain(v[j])) q[j] = v[j]; }
  }
  return o;
}
const FIELDS = ['yaw', 'pitch', 'hp', 'alive', 'slot', 'ads', 'protect', 'streak', 'kills', 'deaths', 'score', 'deadT', 'hitT', 'hitBy', 'spawnT'];

// Lässt das Match bis `to` laufen und schreibt ab `from` alles mit, was Bild, Einblendungen und Diagramm brauchen. Ergebnis ist reines JSON.
export function record(match, from, to) {
  const tape = { from, seed: match.seed, fighters: match.fighters.map((f) => ({ id: f.id, name: f.name, level: f.level, style: f.style, skin: f.skin, memory: match.bot(f.id)?.skill?.sense?.memory ?? 5 })), ticks: [], routes: [] };
  let events = [];
  const off = match.bus.on('*', (d, type) => { events.push([type, JSON.parse(JSON.stringify(d))]); }), seen = new Map();
  while (match.time < to - 1e-9) {
    events = [];
    match.tick();
    if (match.time < from) continue;
    const mode = match.game.mode; // Paket und Ring der Spielart, gezeichnet von js/parcel.js
    tape.ticks.push({
      t: match.time, ev: events, ...(mode?.parcel && { mode: { parcel: { ...mode.parcel }, goal: { ...mode.goal } } }),
      f: match.fighters.map((f) => {
        const o = { s: state(f.s), w: { kp: f.w?.kp ?? 0, ky: f.w?.ky ?? 0, ammo: f.w?.ammo?.slice(), rel: f.w?.rel ? { ...f.w.rel } : null } };
        for (const k of FIELDS) o[k] = f[k];
        const b = match.bot(f.id); if (!b) return o;
        const R = b.motor?.route, sig = R?.pts?.length ? `${f.id} ${R.goal} ${R.pts.length} ${R.pts[0].c} ${R.pts[R.pts.length - 1].c}` : null;
        if (sig && !seen.has(sig)) { seen.set(sig, tape.routes.length); tape.routes.push(R.pts.map((p) => [p.x, p.y, p.z, p.link ? p.link.kind : -1, p.link?.style ?? -1])); }
        o.b = {
          mode: b.mode, say: thought(b), inp: { ...b.inp }, target: b.target?.id ?? null, watch: !!b.watch, link: !!b.motor?.link, r: sig ? seen.get(sig) : -1, i: R?.i ?? 0,
          list: [...(b.senses?.list?.values?.() ?? [])].filter((c) => match.time - c.lastT < 12 || c.vis).map((c) => ({ id: c.id, vis: c.vis, spotted: c.spotted, sure: !!c.sure, err: c.err, lastT: c.lastT, x: c.x, y: c.y, z: c.z })),
        };
        return o;
      }),
    });
  }
  off();
  return tape;
}

// Verhält sich für die Seite wie ein echtes Match, nur dass tick() die nächste Aufnahme einlegt
export function playback(tape, bus, world) {
  const bots = new Map(), byId = new Map();
  const fighters = tape.fighters.map((d) => {
    const f = { ...d, kind: 'bot', s: null, w: null, prev: { x: 0, y: 0, z: 0 }, view: { x: 0, y: 0, z: 0, h: M.tall, eye: M.eye, vx: 0, vy: 0, vz: 0 } };
    byId.set(f.id, f); bots.set(f.id, { id: f.id, inp: {}, mode: 'roam', target: null, senses: { list: new Map() }, motor: { link: null, route: { i: 0, pts: [] } }, skill: { sense: { memory: d.memory } } });
    return f;
  });
  const routes = tape.routes.map((l) => l.map(([x, y, z, k, style]) => ({ x, y, z, link: k >= 0 ? { kind: k, style } : null })));
  const set = (T, first) => {
    A.time = T.t; game.mode = T.mode;
    T.f.forEach((o, i) => {
      const f = fighters[i], b = bots.get(f.id), old = f.s, { s, w, b: q, ...rest } = o;
      Object.assign(f, rest); f.s = s; f.w = w;
      const p = first || !old || Math.hypot(old.x - s.x, old.y - s.y, old.z - s.z) > 3 ? s : old;
      f.prev.x = p.x; f.prev.y = p.y; f.prev.z = p.z;
      b.inp = q.inp; b.mode = q.mode; b.say = q.say; b.watch = q.watch; b.motor.link = q.link || null; b.motor.route.pts = routes[q.r] ?? []; b.motor.route.i = q.i;
      b.senses.list = new Map(q.list.map((c) => [c.id, { ...c, f: byId.get(c.id) }]));
      b.target = q.target ? b.senses.list.get(q.target) ?? { id: q.target, f: byId.get(q.target), vis: false } : null;
    });
  };
  const game = {
    fighters, byId, get time() { return A.time; },
    smooth(a) {
      for (const f of fighters) {
        const v = f.view, s = f.s, p = f.prev;
        v.x = p.x + (s.x - p.x) * a; v.y = p.y + (s.y - p.y) * a; v.z = p.z + (s.z - p.z) * a; v.vx = s.vx; v.vy = s.vy; v.vz = s.vz; v.h = s.h; v.eye = s.h < M.tall ? M.eyeLow : M.eye;
      }
    },
  };
  let i = 0;
  const A = {
    seed: tape.seed, fighters, game, bus, world, time: 0, tape: true, get end() { return i >= tape.ticks.length - 1; },
    bot: (id) => bots.get(id),
    tick() { if (i >= tape.ticks.length - 1) return; const T = tape.ticks[++i]; set(T); for (const [type, d] of T.ev) bus.emit(type, d); },
    dispose() {},
  };
  set(tape.ticks[0], true); game.smooth(1);
  return A;
}
