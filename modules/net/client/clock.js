// Schätzt die Uhr des Matches. Jede Quittung vom Match ergibt einen Umlauf, der schnellste der letzten Sekunden ist der ehrlichste.
const KEEP = 4000;   // ms

export class Clock {
  constructor(now) { this.local = now; this.off = null; this.goal = 0; this.list = []; this.ping = 0; this.at = null; }

  // sent, got: lokale Zeiten in ms. server: Matchzeit beim Absenden. hold: so lange lag meine Nachricht beim Match.
  add(sent, got, server, hold) {
    const rtt = Math.max(0, got - sent - hold), L = this.list;
    L.push({ got, rtt, off: server + rtt / 2 - got });
    while (L.length > 1 && (got - L[0].got > KEEP || L.length > 300)) L.shift();
    let best = L[0];
    for (const p of L) if (p.rtt - p.got * 0.002 <= best.rtt - best.got * 0.002) best = p; // frische Werte sind etwas mehr wert
    this.goal = best.off;
    this.ping += (rtt - this.ping) * (this.off === null ? 1 : 0.06);
    if (this.off === null) this.off = this.goal;
  }

  get ready() { return this.off !== null; }
  now() { return this.local() + (this.off ?? 0); }

  // Einmal pro Bild: weich zum besten Wert ziehen, damit nichts springt
  step() {
    const t = this.local(), dt = Math.min(0.25, (t - (this.at ?? t)) / 1000);
    this.at = t;
    if (this.off === null) return;
    const e = this.goal - this.off, a = Math.abs(e);
    if (a > 250) { this.off = this.goal; return; }
    const max = (a > 12 ? 60 : 8) * dt;
    this.off += e > max ? max : e < -max ? -max : e;
  }
}
