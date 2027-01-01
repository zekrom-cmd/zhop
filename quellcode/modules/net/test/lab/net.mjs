// Künstliches Netz mit künstlicher Zeit. Alles läuft in einem Programm, ohne echte Wartezeit und jedes Mal gleich.
import { pack, unpack } from '../../shared/proto.js';

// Uhr und Terminkalender
export class Sim {
  constructor(seed = 1) { this.t = 0; this.list = []; this.n = 0; this.rng = random(seed); }
  at(t, fn) {
    const e = { t: Math.max(t, this.t), n: this.n++, fn }, L = this.list;
    let i = L.length;
    while (i > 0 && (L[i - 1].t > e.t || (L[i - 1].t === e.t && L[i - 1].n > e.n))) i--;
    L.splice(i, 0, e);
  }
  after(ms, fn) { this.at(this.t + ms, fn); }
  run(until) {
    while (this.list.length && this.list[0].t <= until) { const e = this.list.shift(); this.t = e.t; e.fn(); }
    this.t = until;
  }
}

export function random(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Netze fürs Labor, je Richtung. Der Ping ist also doppelt so hoch. jitter 1 = im Mittel 0,5 ms, höchstens 2 ms obendrauf.
export const NETS = {
  glasfaser: { ms: 8, jitter: 0.5 },
  normal: { ms: 20, jitter: 3 },
  wlan: { ms: 25, jitter: 12.8 },
  hotspot: { ms: 50, jitter: 15.3, loss: 0.01, rto: 200 },
  mies: { ms: 80, jitter: 5, stall: [4000, 150] },
};

// Eine Richtung einer Leitung. Wie bei WebSocket geht nichts verloren und nichts überholt: Hängt ein Paket, wartet alles dahinter.
// ms: kürzeste Laufzeit, jitter: Zittern obendrauf, loss: Anteil verlorener Pakete (kommen nach rto noch einmal), stall: [alle x ms, so lang]
export class Pipe {
  constructor(sim, { ms = 20, jitter = 0, loss = 0, rto = 200, stall = null } = {}) { Object.assign(this, { sim, ms, jitter, loss, rto, stall, free: 0, bytes: 0, count: 0, biggest: 0, phase: stall ? sim.rng() * stall[0] : 0 }); }
  send(size, fn) {
    const { sim } = this, r = sim.rng;
    this.bytes += size; this.count++; this.biggest = Math.max(this.biggest, size);
    let t = sim.t + this.ms + this.jitter * -Math.log(1 - r() * 0.98) * 0.5;
    for (let k = 0; k < 4 && r() < this.loss; k++) t += this.rto * 2 ** k;
    if (this.stall) { const [every, long] = this.stall, q = (sim.t + this.phase) % every; if (q < long) t += long - q; }
    this.free = Math.max(this.free + 0.01, t);
    sim.at(this.free, fn);
  }
}

// Uhr des Servers. grob: wie Date.now() auf Cloudflare, springt in 5-ms-Schritten
export const serverClock = (sim, coarse = false) => (coarse ? () => Math.floor(sim.t / 5) * 5 : () => sim.t);

// Takt des Servers: Timer mit etwas Zittern, holt Verspätung wieder auf
export function drive(sim, match, { now = () => sim.t, late = 2, every = 1000 / 60 } = {}) {
  let due = sim.t;
  const loop = () => { match.tick(now()); due = Math.max(due + every, sim.t); sim.at(due + sim.rng() * late, loop); };
  sim.after(0, loop);
}

// Verbindet einen Client mit einem Match. Gibt den Link für den Client zurück, dazu up und down für Messwerte. now: Uhr des Servers.
export function wire(sim, match, up = {}, down = up, now = () => sim.t) {
  const U = new Pipe(sim, up), D = new Pipe(sim, down);
  const link = { onopen: null, onframe: null, onclose: null, up: U, down: D };
  let over = false, there = false;
  const copy = (f) => Uint8Array.from(f);
  const conn = {
    send(state, events) { const f = copy(pack(state, events)); D.send(f.length + 6, () => { if (!over) link.onframe?.(...unpack(f)); }); },
    close(why) { D.send(4, () => { if (over) return; over = true; link.onclose?.(why ?? 'closed'); }); },
  };
  link.send = (state, events) => { const f = copy(pack(state, events)); U.send(f.length + 10, () => { if (there) match().receive(conn, ...unpack(f), now()); }); };
  link.close = () => { if (over) return; over = true; U.send(4, () => { there = false; match().closed(conn, now()); }); link.onclose?.('closed'); };
  // Reißt ohne Abschied ab: Der Client merkt es gleich, das Match erst nach ms
  link.cut = (ms = 1000) => { if (over) return; over = true; sim.after(ms, () => { there = false; match().closed(conn, now()); }); link.onclose?.('lost'); };
  U.send(4, () => { there = true; match().open(conn, now()); });
  D.send(4, () => {}); sim.after(U.ms + D.ms + 1, () => { if (!over) link.onopen?.(); });
  return link;
}
