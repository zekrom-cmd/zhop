// Können der Bots. Jeder Bot hat drei Werte zwischen 0 und 1:
//   aim   = Zielen, Reaktion, Rückstoß
//   move  = B-Hop, Air-Strafe, Slides, Walljump, Haken, Ausweichen
//   sense = Sehen, Hören, Taktik
// Daraus entstehen hier alle Einzelwerte. Schwierigkeit wird nur in dieser Datei eingestellt.
import { DEG, clamp01, lerp } from './core.js';

export const DIFFICULTIES = [
  { id: 'chillig', name: 'Chillig', info: 'Läuft viel, hoppt wenig, trifft selten', s: 0.1 },
  { id: 'normal', name: 'Normal', info: 'Kann hoppen und zielen, macht aber Fehler', s: 0.4 },
  { id: 'schwitzer', name: 'Schwitzer', info: 'Schnell, treffsicher und immer in Bewegung', s: 0.7 },
  { id: 'gottlos', name: 'Gottlos', info: 'Air-Strafes, Haken, Walljumps. Viel Glück, Bruder', s: 0.96 },
];
const ALIAS = { leicht: 'chillig', easy: 'chillig', noob: 'chillig', mittel: 'normal', medium: 'normal', schwer: 'schwitzer', hard: 'schwitzer', brutal: 'gottlos', cracked: 'gottlos', unfair: 'gottlos' };

// Name, Alias oder Zahl 0..1 -> Zahl 0..1
export function levelOf(d) {
  if (typeof d === 'number') return clamp01(d);
  const id = ALIAS[String(d ?? 'normal').toLowerCase()] ?? String(d ?? 'normal').toLowerCase();
  return (DIFFICULTIES.find((x) => x.id === id) ?? DIFFICULTIES[1]).s;
}

// Kurve durch Stützpunkte bei 0, 1/3, 2/3 und 1
function curve(s, a, b, c, d) {
  const t = clamp01(s) * 3;
  return t < 1 ? lerp(a, b, t) : t < 2 ? lerp(b, c, t - 1) : lerp(c, d, t - 2);
}

const aimValues = (s) => ({
  // Vom Erkennen bis zur ersten Handbewegung (Median, Sekunden)
  reaction: curve(s, 0.46, 0.33, 0.24, 0.18), reactionVar: curve(s, 0.32, 0.26, 0.2, 0.15),
  // So alt ist das Bild vom Gegner, auf das gezielt wird, und so gut wird seine Bewegung weitergedacht
  latency: curve(s, 0.21, 0.16, 0.12, 0.09), predict: curve(s, 0.2, 0.55, 0.82, 0.96),
  // Flick: Dauer = a + b * log2(Weg / Zielbreite + 1), nach Fitts. Fehler relativ zum Weg.
  flickA: curve(s, 0.13, 0.095, 0.065, 0.045), flickB: curve(s, 0.13, 0.095, 0.07, 0.052),
  flickErr: curve(s, 0.18, 0.12, 0.075, 0.048), flickBias: curve(s, -0.06, -0.04, -0.02, -0.01),
  // Nachführen
  freq: curve(s, 5, 8, 11.5, 15.5), ff: curve(s, 0.3, 0.62, 0.84, 0.95), maxTurn: curve(s, 330, 520, 760, 1050) * DEG,
  // Zielfehler, der langsam hin und her wandert (Standardabweichung), dazu Fehler durch Querbewegung des Ziels (Sekunden)
  wander: curve(s, 1.9, 1.2, 0.72, 0.42) * DEG, wanderTau: curve(s, 0.45, 0.38, 0.32, 0.27),
  blur: curve(s, 0.05, 0.036, 0.025, 0.016),
  recoil: curve(s, 0.2, 0.5, 0.78, 0.92),
  head: curve(s, 0.05, 0.18, 0.4, 0.62),
  tol: curve(s, 2.1, 1.6, 1.25, 1.05), click: curve(s, 0.13, 0.095, 0.065, 0.045),
  flinch: curve(s, 1, 0.75, 0.5, 0.35), suppress: curve(s, 0.55, 0.4, 0.28, 0.2),
});

const moveValues = (s) => ({
  // Leertaste: Timingfehler rund um die Landung und Chance, einen Hop zu verpassen
  hopError: curve(s, 0.085, 0.045, 0.022, 0.009), hopMiss: curve(s, 0.5, 0.16, 0.05, 0.015),
  strafe: curve(s, 0.1, 0.5, 0.82, 0.97), hopFrom: curve(s, 26, 11, 7, 5.5),
  slideUse: curve(s, 0.1, 0.42, 0.75, 0.92), trickUse: curve(s, 0, 0.35, 0.75, 0.97),
  dodge: curve(s, 1.2, 0.78, 0.52, 0.38), jump: curve(s, 0.04, 0.2, 0.42, 0.55),
  turn: curve(s, 250, 370, 520, 680) * DEG,
});

const senseValues = (s) => ({
  fov: curve(s, 94, 102, 110, 116) * DEG,
  // So lange dauert es, bis ein Gegner mitten im Bild auffällt, und Faktor am Rand des Blickfelds
  notice: curve(s, 0.36, 0.22, 0.13, 0.08), edge: curve(s, 5, 3.6, 2.6, 2),
  hear: curve(s, 0.45, 0.8, 1, 1.15), hearErr: curve(s, 0.34, 0.2, 0.12, 0.07),
  memory: curve(s, 2, 4.5, 7.5, 10), think: curve(s, 0.45, 0.32, 0.24, 0.18),
  tactics: curve(s, 0.05, 0.4, 0.75, 0.97), scan: curve(s, 0.1, 0.35, 0.65, 0.85),
});

export function skillFrom(traits) {
  return { traits: { ...traits }, aim: aimValues(traits.aim), move: moveValues(traits.move), sense: senseValues(traits.sense) };
}

// Stufe plus Persönlichkeit: Jeder Bot ist etwas anders, im Schnitt aber so gut wie seine Stufe.
export function rollSkill(level, rng, style = {}) {
  const v = (d) => clamp01(level + (d ?? 0) + rng.gauss(0, 0.045));
  return skillFrom({ aim: v(style.aim), move: v(style.move), sense: v(style.sense) });
}
