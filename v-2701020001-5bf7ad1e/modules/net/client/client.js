// Verbindung zu einem Match: vorstellen, Uhr stellen, eigenen Zustand im Takt schicken. Kennt weder Grafik noch Spielregeln.
import { BUILD, PROTO, MAX_IN, packMe, readAll } from '../shared/proto.js';
import { Clock } from './clock.js';

const NONE = 8191;                       // „noch nichts von dir bekommen“
const TEXT = MAX_IN - 200, MANY = 80;    // so viele Zeichen und so viele Ereignisse nimmt das Match in einem Frame an
const SILENT = 5000;                     // ms: Sonst kommen 60 Frames pro Sekunde. Bleibt es so lange still, ist die Leitung tot.
const round = (k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v);
const line = (type, data) => JSON.stringify([type, data], round);

export class Client {
  constructor(link, { name = '', skin = 0, token = '', now = () => performance.now() } = {}) {
    this.link = link; this.now = now; this.clock = new Clock(now);
    this.open = false;                                      // vor hello geht nichts raus
    this.welcome = null;                                    // Antwort auf hello
    this.over = null;                                       // warum die Verbindung zu ist
    this.rate = 30;                                         // so oft pro Sekunde geht der eigene Zustand raus, sagt das Match
    this.out = []; this.hurry = false;                      // Ereignisse für den nächsten Frame, schon als Text
    this.seq = 0; this.sent = new Float64Array(256);        // wann welcher Frame rausging
    this.ack = null; this.ackT = 0;                         // letzter Frame vom Match
    this.next = this.drawn = this.last = -1e9;              // nächster Frame fällig, letztes Bild, letzter Frame
    this.quiet = 0; this.looked = now();                    // so lange (ms) kam schon nichts mehr
    this.onwelcome = this.onevent = this.onstate = this.onclose = null;
    link.onopen = () => { this.open = true; this.out.unshift(line('hello', { v: PROTO, build: BUILD || undefined, name, skin, token })); this.flush(null); };
    link.onframe = (state, events) => this.frame(state, events);
    link.onclose = (why) => this.end(why);
  }

  get ping() { return this.clock.ping; }

  // Geht mit dem nächsten Frame raus, mit urgent noch in diesem Bild. data darf sich danach ändern.
  event(type, data = {}, urgent = false) { if (this.over) return; this.out.push(line(type, data)); if (urgent) this.hurry = true; }

  // Einmal pro Bild rufen. p = eigener Kämpfer im Bild oder null, wenn man gerade tot ist
  beat(p) {
    const t = this.now(), gap = 1000 / this.rate, frame = t - this.drawn;
    this.drawn = t;
    // Raus geht das Bild, das am nächsten am Takt liegt. Wer stur wartet, bis er um ist, lässt bei zitternder Bildrate jedes zweite aus.
    if (!this.hurry && t + Math.min(frame, gap) / 2 < this.next) return;
    this.next = this.hurry ? t + gap : Math.max(this.next + gap, t + gap / 2);
    this.flush(p);
  }

  // Ein paarmal pro Sekunde rufen, auch wenn gerade nichts gezeichnet wird: Lebenszeichen, und merken, wenn die Leitung still gestorben ist
  idle() {
    const t = this.now();
    // Stand der Browser selbst (Karte lädt, Tab schläft), liegen die Frames noch in der Schlange. Deshalb zählt ein Aufruf nie viel.
    if (this.welcome) this.quiet += Math.min(500, t - this.looked);
    this.looked = t;
    if (this.quiet > SILENT) this.end('lost');
    else if (t - this.last > 180) this.flush(null);
  }

  flush(p) {
    if (this.over || !this.open) return;
    const t = this.last = this.now(), ack = this.ack ?? 0, ackAge = this.ack === null ? NONE : Math.min(NONE, t - this.ackT);
    this.hurry = false;
    do {
      const seq = this.seq = (this.seq + 1) & 65535;
      this.sent[seq & 255] = t;
      this.link.send(packMe({ seq, ack, ackAge }, p), this.take());
    } while (this.out.length);
  }
  // So viele Ereignisse, wie in einen Frame passen
  take() {
    let n = 0, size = 0;
    while (n < this.out.length && n < MANY && (!n || size + this.out[n].length < TEXT)) size += this.out[n++].length + 1;
    return n ? `[${this.out.splice(0, n).join()}]` : null;
  }

  // Erst die Ereignisse, dann der Zustand: Ein Spawn soll da sein, bevor die ersten Bilder aus dem neuen Leben kommen.
  frame(state, events) {
    if (this.over) return;
    const got = this.now();
    let list = null, f = null;
    this.quiet = 0;
    try { list = JSON.parse(events); } catch { /* kaputt, dann eben ohne */ }
    if (Array.isArray(list)) for (const e of list) try { this.hear(e[0], e[1] ?? {}); } catch (x) { console.error(`Netz, ${e?.[0]}:`, x); }
    if (!state || this.over) return;
    try { f = readAll(state); } catch { return; }
    const { head } = f;
    this.ack = head.seq; this.ackT = got;
    // Nur Quittungen für etwas, das wirklich rausging und dessen Sendezeit noch dasteht
    if (head.ackAge < NONE - 1 && ((this.seq - head.ack) & 65535) < 256) this.clock.add(this.sent[head.ack & 255], got, head.time, head.ackAge);
    this.onstate?.(f.list, head);
  }
  hear(type, d) {
    if (this.over) return;
    if (type === 'welcome') { this.welcome = d; this.rate = d.rate ?? this.rate; this.onwelcome?.(d); }
    else if (type === 'no') this.end(d.why);
    else this.onevent?.(type, d);
  }

  end(why) {
    if (this.over) return;
    this.over = why || 'lost';
    this.link.close();
    this.onclose?.(this.over);
  }

  leave() {
    if (this.over) return;
    this.event('bye'); this.flush(null);
    this.over = 'closed';
    this.link.close();
  }
}
