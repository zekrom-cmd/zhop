// Zwei Uhren: Clock schätzt die Zeit des Matches, Delay entscheidet, wie weit dahinter ein Gegner gezeigt wird.
const KEEP = 4000;   // ms
const START = 20;    // Quittungen

// Jede Quittung vom Match ergibt einen Umlauf, der schnellste der letzten Sekunden ist der ehrlichste.
export class Clock {
  constructor(now) { this.local = now; this.off = null; this.goal = 0; this.list = []; this.best = null; this.n = 0; this.ping = 0; this.at = null; }

  // sent, got: lokale Zeiten in ms. server: Matchzeit beim Absenden. hold: so lange lag meine Nachricht beim Match.
  add(sent, got, server, hold) {
    const time = got - sent - hold, rtt = Math.max(0, time), p = { got, rtt, off: server + rtt / 2 - got }, L = this.list, old = this.best;
    // Die Wahrheit liegt höchstens einen halben Umlauf neben jeder Messung. Passen zwei nicht zusammen, ist die eigene Uhr gesprungen (Rechner hat geschlafen).
    if (time < -10 || (old && Math.abs(p.off - old.off) > (rtt + old.rtt) / 2 + 30)) { L.length = this.n = 0; this.best = null; if (time < -10) return; }
    L.push(p);
    while (L.length > 1 && (got - L[0].got > KEEP || L.length > 300)) L.shift();
    let best = this.best ?? p; // der beste zählt weiter, auch wenn er schon aus der Liste ist: Nach einem Hänger lagen alle neuen erst in der Schlange
    for (const q of L) if (q.rtt - q.got * 0.002 < best.rtt - best.got * 0.002) best = q; // frische Werte sind etwas mehr wert
    this.best = best; this.goal = best.off;
    this.ping += (rtt - this.ping) * (this.off === null ? 1 : 0.06);
    if (this.n++ < START) this.off = this.goal; // am Anfang wird jede Messung deutlich besser, und noch bewegt sich nichts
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

// Verzug eines Gegners: so klein wie möglich, aber so, dass fast immer schon bekannt ist, was gerade zu sehen ist.
// Glatte Bewegung lässt sich GUESS ms lang gut raten. Knicke (Absprung, Landung, Stoß) nicht, die sollen vorher da sein.
const GUESS = 18, SHARE = 0.04;     // höchstens dieser Anteil der Zeit darf länger geraten sein
const HARD = 16;                    // jede Millisekunde, die ein Knick zu spät bekannt wird, zählt so viel
const MEMORY = 3000;                // ms: so lange zählt, was war. Ein einzelner Aussetzer fällt darin kaum auf, viele schon.
const REACH = 200;                  // ms: So viel kommt höchstens auf die schnellste Leitung obendrauf. Bei längeren Hängern läuft er lieber mal aus.
const MIN = 5, MAX = 600, BIN = 2;  // ms
export class Delay {
  // bad[i]: So viel Zeit wäre bei einem Verzug von i * BIN ms falsch geraten gewesen und bei etwas mehr nicht mehr. Neues wiegt mehr (w), dann muss nichts altern.
  constructor(start = 60) { this.now = this.goal = start; this.bad = new Float64Array(MAX / BIN); this.all = 0; this.w = 1; this.n = 0; this.line = MAX; }

  // Eine neue Probe ist da. age: so alt war die vorige zuletzt, gap: so lange mussten wir mit ihr auskommen, kink: so alt ist der Knick, den die neue verrät, line: so alt ist die neue (ms)
  add(age, gap, kink = 0, line = age - gap) {
    if (!(gap > 0 && gap < 1000) || line < -30) return; // er war weg, die Uhr ist gerade zurückgesprungen, oder sie geht nach (Rechner hat geschlafen): Aus der Zukunft kommt nichts, die Leitung gälte sonst minutenlang als zu schnell
    this.line = Math.min(line, this.line + gap * 0.02);
    const { bad } = this, w = this.w *= Math.exp(gap / MEMORY);
    this.fill(age - gap - GUESS, age - GUESS, w);
    if (kink > 0) this.fill(0, kink, w * HARD);
    this.all += w * gap;
    let rest = this.all * SHARE, i = Math.min(bad.length, Math.ceil((this.line + REACH) / BIN)); // was darüber liegt, ist ohnehin verloren
    while (i > 0 && bad[i - 1] <= rest) rest -= bad[--i];
    this.goal = Math.max(MIN, BIN * (i > 0 ? i - rest / bad[i - 1] : 0));
    if (this.n++ < 12) this.now = this.goal;
    if (w > 1e9) { for (let j = 0; j < bad.length; j++) bad[j] /= w; this.all /= w; this.w = 1; }
  }
  fill(from, to, w) {
    from = Math.max(0, from); to = Math.min(MAX, to);
    for (let i = Math.floor(from / BIN); i * BIN < to; i++) this.bad[i] += w * (Math.min(to, (i + 1) * BIN) - Math.max(from, i * BIN));
  }

  // Einmal pro Bild. Schneller als so darf die Zeit nicht eiern, sonst sieht man es. Nach einem Aussetzer (weit zurück) darf er zügiger aufholen.
  step(dt) {
    const e = this.goal - this.now;
    return (this.now += dt * (e > 0 ? Math.min(0.12, e / 400) : Math.max(-0.25, e / 1000)));
  }
}
