// Stufe „auto“: Die Bots richten sich danach, wie es für die Menschen läuft.
// Regelung wie beim Hörtest (gewichtete Treppe): Jeder Kill eines Menschen macht die Bots etwas stärker, jeder Tod durch einen Bot etwas
// schwächer. Die Schritte sind so gewichtet, dass sich beides genau dann aufhebt, wenn die Quote stimmt. Kleiner werden sie nur, wenn sich
// Kills und Tode abwechseln, bei einer Serie wieder größer. So geht es am Anfang und nach einer Pause schnell und ist danach ruhig.
import { clamp } from './core.js';

const GOAL = 1.2;                           // Kills pro Tod, die ein Mensch gegen Bots haben soll
const SHARE = GOAL / (GOAL + 1);
const FIRST = 0.14, LATER = 0.024, FADE = 4; // Schrittweite am Anfang und später, halbiert sich alle FADE Wechsel
const LOW = 0.02, HIGH = 0.99;

export class Auto {
  constructor(level) { this.level = clamp(level, LOW, HIGH); this.turns = 0; this.row = 0; this.last = null; }
  // Ein Mensch hat einen Bot erwischt (won) oder umgekehrt. humans: wie viele Menschen mitspielen
  score(won, humans = 1) {
    const n = Math.max(1, humans);
    if (this.last !== null && won !== this.last) { this.turns += 1 / n; this.row = 0; } else if (++this.row >= 4) this.turns = Math.max(0, this.turns - 1 / n);
    this.last = won;
    const k = (LATER + (FIRST - LATER) * 0.5 ** (this.turns / FADE)) / n;
    this.level = clamp(this.level + (won ? k * (1 - SHARE) : -k * SHARE), LOW, HIGH);
  }
}

// Mischung im Match: Jeder Bot bekommt einen Platz auf der Leiter, im Schnitt heben sie sich auf.
// Der am wenigsten benutzte Platz kommt zuerst dran, damit es auch nach Kommen und Gehen stimmt.
const RUNGS = [0, 1, -1, 0.5, -0.5, 0.75, -0.75, 0.25, -0.25];
export function freeRung(used) {
  let best = 0, least = Infinity;
  for (let i = 0; i < RUNGS.length; i++) { let n = 0; for (const u of used) if (u === i) n++; if (n < least) { least = n; best = i; } }
  return best;
}
// Abweichung von der Stufe. An den Enden der Skala enger, sonst wäre der Schnitt schief.
export const offsetOf = (rung, level, width) => RUNGS[rung] * Math.min(width, Math.max(0, level), Math.max(0, 1 - level));
