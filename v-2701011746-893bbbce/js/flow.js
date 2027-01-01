// Schwung: Wer Tricks aneinanderreiht und schnell bleibt, füllt ihn. Er vervielfacht die Punkte pro Kill.
// Reine Rechnung ohne Grafik, damit Spiel und Server dasselbe zählen.
import { M, speedOf } from './move.js';

export const LEVELS = [
  { at: 0, name: '', mult: 1 },
  { at: 0.25, name: 'Läuft', mult: 1.25 },
  { at: 0.5, name: 'Läuft gut', mult: 1.5 },
  { at: 0.75, name: 'Läuft bei dir', mult: 2 },
  { at: 0.97, name: 'Hopfenrausch', mult: 3 },
];
// So viel bringt ein Trick, Surfen zählt pro Sekunde
const GAIN = { perfect: 0.045, strafe: 0.045, walljump: 0.1, wallrun: 0.07, skim: 0.1, hook: 0.08, slide: 0.05, surf: 0.14, kill: 0.2 };
const SLACK = 0.14; // so tief darf der Schwung unter die Schwelle fallen, bevor die Stufe weg ist

export const newFlow = () => ({ v: 0, level: 0, last: '', same: 0 });

// Derselbe Trick bringt jedes Mal weniger, Abwechslung lohnt sich
export function trick(F, what, k = 1) {
  F.same = F.last === what ? F.same + 1 : 0;
  F.last = what;
  F.v = Math.min(1, F.v + GAIN[what] * k * Math.max(0.4, 1 - F.same * 0.2));
}

// Pro Tick: langsam sein kostet Schwung. Gibt true zurück, wenn sich die Stufe geändert hat.
export function flowStep(F, s, dt) {
  const v = speedOf(s), was = F.level;
  if (s.surf > M.surfMin) { F.v += GAIN.surf * dt; F.last = 'surf'; F.same = 0; }
  F.v = Math.min(1, Math.max(0, F.v - (v > 13 ? 0.04 : v > M.run * 1.06 ? 0.06 : s.ground ? 0.3 : 0.12) * dt));
  while (F.level < LEVELS.length - 1 && F.v >= LEVELS[F.level + 1].at) F.level++;
  while (F.level > 0 && F.v < LEVELS[F.level].at - SLACK) F.level--;
  return F.level !== was;
}
