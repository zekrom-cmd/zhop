// Ein Raum: Match, Takt und Frames. Kennt weder Node noch Cloudflare, die Adapter geben ihm schlichte Sockets.
//   const room = new Room({ code, now, onchange });
//   await room.prepare(url.searchParams);                        // vor dem Handschlag, baut das Match, wenn noch niemand da ist
//   const line = room.open({ send(bytes), close(code, why), bufferedAmount? });
//   line.message(data); line.closed();                           // data so, wie es ankam, auch Text und Müll
import { isOpen } from '../shared/names.js';
import { pack, unpack, MAX_IN } from '../shared/proto.js';
import { loadMap, mapIds } from './maps.js';
import { Match } from './match.js';
import { KINDS, wishes } from './options.js';

const STEP = 1000 / 60;
const BEAT = 120e3;       // so oft meldet sich ein Raum für die Raumliste, auch wenn sich nichts tut
const CROWD = 40;         // so viele Leitungen dürfen offen sein, mit und ohne Namen
const BROKEN = 120;       // so viele Takte mit Fehler am Stück, dann fängt der Raum neu an
const STUCK = 65536;      // hängen so viele Bytes in einer Leitung, lassen wir Zustände weg ...
const DEAD = 10e3;        // ... und geht es so lange nicht weiter, legen wir auf. Nicht jedes Abreißen meldet Cloudflare von selbst.
const BACK = 15e3;        // so lange halten wir den Raum frei, wenn dem Letzten die Leitung abgerissen ist

// Absage: erst als Ereignis, dann noch einmal als Grund beim Schließen
export function refuse(sock, why) {
  try { sock.send(pack(null, JSON.stringify([['no', { why }]]))); } catch { /* schon weg */ }
  try { sock.close(4000, why); } catch { /* schon zu */ }
}

export class Room {
  // onchange(info): etwas für die Raumliste hat sich geändert (Leute oder Phase). players = 0 heißt: austragen.
  constructor({ code, now = () => performance.now(), onchange = null, load = loadMap }) {
    Object.assign(this, { code, now, onchange, load });
    this.match = null; this.wish = { map: '', fill: 8, level: 'normal', rules: 'ffa' }; // wish: So machen wir auf, wenn jemand ohne Angaben kommt
    this.timer = null; this.next = 0;
    this.quiet = now(); this.hold = -1;                         // seit wann niemand mehr da ist, bis wann der Raum freigehalten wird
    this.bad = 0; this.logAt = -1e9;
    this.told = '0 play'; this.tellAt = 0; this.beatAt = 0;
  }

  get busy() { return !!this.match?.peers.size; }
  info() { return this.match?.info() ?? null; }
  // Was gerade läuft. Nach einer Abstimmung ist das etwas anderes, als sich der Erste gewünscht hat.
  get runs() { const { mapId, o, G } = this.match; return { map: mapId, fill: o.fill, level: o.level, rules: G.mode.id }; }

  // Die Angaben in der Adresse zählen nur, solange niemand da ist. Wer dieselben (oder keine) mitbringt oder nach einem Abriss
  // zurückkommt, findet das alte Match samt Punkten vor.
  async prepare(query) {
    const taken = () => this.busy || (this.match && this.now() < this.hold);
    if (taken()) return;
    const wish = wishes(this.code, query) ?? (this.match ? this.runs : this.wish), set = await this.load(wish.map), { mapId } = set;
    // Abgestimmt wird nur unter Freunden. In offenen Räumen bleibt die Karte, sie steht in der Raumliste.
    const polls = isOpen(this.code) ? null : { maps: await mapIds(), modes: KINDS };
    if (taken() || (this.match && Object.entries(this.runs).every(([k, v]) => v === { ...wish, map: mapId }[k]))) return;
    this.bad = 0;
    const match = this.match = new Match({ ...set, code: this.code, options: { fill: wish.fill, level: wish.level, rules: wish.rules, polls } });
    match.onmove = async (next) => {
      let set = null;
      try { set = await this.load(next.map); } catch (e) { console.error(`Raum ${this.code}:`, e); }
      match.move(next, set?.mapId === next.map ? set : null); // eine andere Karte kommt, wenn die gewünschte kaputt ist
    };
  }

  open(sock) {
    const { match } = this;
    if (match.peers.size >= CROWD) { refuse(sock, 'full'); return { message() {}, closed() {} }; }
    let stuck = null, hungup = false;                           // seit wann die Leitung klemmt, ob das Match schon aufgelegt hat
    const conn = {
      send: (state, events) => {
        if (sock.bufferedAmount > STUCK) {
          state = null;
          if (this.now() - (stuck ??= this.now()) > DEAD) throw new Error('Leitung tot'); // das Match wirft ihn dann mit „lost“ raus
        } else stuck = null;
        if (state || events) sock.send(pack(state, events));
      },
      close: (why = 'closed') => {
        hungup = true;
        if (why === 'lost') this.hold = this.now() + BACK;
        sock.close(why === 'closed' ? 1000 : 4000, why);
      },
    };
    this.guard(() => match.open(conn, this.now()));
    if (!this.timer) { this.next = this.now(); this.loop(); }
    return {
      message: (data) => this.guard(() => {
        let f = [null, '?'];  // Text, Riesen und Kaputtes geben wir als Müll weiter, das Match zählt mit und wirft irgendwann raus
        if (typeof data !== 'string' && data.byteLength <= MAX_IN) try { f = unpack(data); } catch { /* bleibt Müll */ }
        match.receive(conn, f[0], f[1], this.now());
      }),
      closed: () => this.guard(() => {
        const n = match.humans;
        match.closed(conn, this.now());
        if (!hungup && match.humans < n) this.hold = this.now() + BACK;
      }),
    };
  }

  /* ------------------------------------------------------------------ Takt */
  // 60 mal pro Sekunde. Kleine Verspätungen gleicht der nächste Takt aus, verpasste Takte fallen weg.
  loop() {
    const t = this.now();
    if (!this.busy) { this.timer = null; this.quiet = t; return this.tell(t, true); }
    if (this.guard(() => this.match.tick(t))) this.bad = 0; else if (++this.bad >= BROKEN) return this.restart();
    this.tell(t);
    this.next = Math.max(this.next + STEP, t);
    this.timer = setTimeout(() => this.loop(), Math.max(0, this.next - this.now()));
  }

  // Ein Fehler darf den Raum nicht umbringen und auch das Protokoll nicht vollschreiben
  guard(fn) {
    try { fn(); return true; } catch (e) {
      const t = this.now();
      if (t - this.logAt > 5000) { this.logAt = t; console.error(`Raum ${this.code}:`, e); }
      return false;
    }
  }

  // Alle raus. Bei 'lost' versuchen es die Clients von selbst noch einmal.
  close(why = 'lost') {
    const list = [...this.match?.peers.keys() ?? []];
    clearTimeout(this.timer);
    if (this.match) this.wish = this.runs;
    this.timer = this.match = null; this.quiet = this.now();
    for (const conn of list) try { conn.close(why); } catch { /* schon zu */ }
    if (this.told[0] !== '0') { this.told = '0 play'; this.guard(() => this.onchange?.({ code: this.code, players: 0 })); }
  }
  restart() { console.error(`Raum ${this.code}: zu viele Fehler, fängt neu an`); this.close('lost'); }

  // Höchstens einmal pro Sekunde und nur, wenn es etwas Neues gibt. Dazu selten ein Lebenszeichen.
  tell(t, now = false) {
    if (!this.onchange || (t < this.tellAt && !now)) return;
    this.tellAt = t + 1000;
    this.guard(() => {
      const i = this.info(), key = `${i.players} ${i.phase}`;
      if (key === this.told && (t < this.beatAt || !i.players)) return;
      this.told = key; this.beatAt = t + BEAT;
      this.onchange(i);
    });
  }
}
