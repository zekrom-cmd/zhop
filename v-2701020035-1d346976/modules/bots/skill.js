// Können der Bots. Jeder Bot hat drei Werte zwischen 0 und 1:
//   aim   = Zielen, Reaktion, Rückstoß
//   move  = B-Hop, Air-Strafe, Slides, Walljump, Haken, Ausweichen
//   sense = Sehen, Hören, Taktik
// Daraus entstehen hier alle Einzelwerte. Schwierigkeit wird nur in dieser Datei eingestellt, gemessen mit test/aimlab.mjs.
import { DEG, clamp01, lerp } from './core.js';

export const DIFFICULTIES = [
  { id: 'chillig', name: 'Chillig', info: 'Läuft viel, hoppt wenig, trifft selten', s: 0.03 }, // Startstufe im Menü: Wer das erste Mal spielt, soll hier auch mal gewinnen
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

// Kurve durch vier Stützstellen: Anfänger, normal, schwitzer, gottlos. Dazwischen und an den Enden geradlinig weiter, chillig liegt also noch etwas unter dem ersten Wert.
const S0 = 0.1, [, S1, S2, S3] = DIFFICULTIES.map((d) => d.s);
export const curve = (s, a, b, c, d) => (s < S1 ? lerp(a, b, (s - S0) / (S1 - S0)) : s < S2 ? lerp(b, c, (s - S1) / (S2 - S1)) : lerp(c, d, (s - S2) / (S3 - S2)));
// Unter dem ersten Wert fallen Zielen (sechsmal) und Sehen (fünfmal) viel steiler ab: Gegen Chillig soll auch gewinnen können, wer kaum trifft.
// Die Beine nicht, springen und sliden sollen die Bots auch dort. Gemessen mit einem nachgebauten Anfänger (trifft 9 %, 24 Runden gegen 7 Bots):
// 5,4 Kills zu 6,8 Toden und einmal Letzter. Bei dreimal so steil waren es 5,3 zu 8,5 und sechsmal Letzter.
// Beim Zielen zählt die Stufe (base) und nicht das Können des Tages: Ein Normaler an einem schlechten Tag bleibt, wie er immer war.
const under = (s, k) => (s < S0 ? S0 - (S0 - s) * k : s), SENSE = 5, steep = (base) => lerp(6, 1, clamp01((base - S0) / 0.1));
const part = (s, a, b, c, d) => clamp01(curve(s, a, b, c, d)); // für Anteile und Chancen

const aimValues = (s) => ({
  // Vom Erkennen bis zur ersten Handbewegung (Median, Sekunden) und ihre Streuung
  reaction: curve(s, 0.4, 0.26, 0.17, 0.105), reactionVar: curve(s, 0.28, 0.22, 0.17, 0.13),
  // So alt ist das Bild vom Gegner, und so gut wird seine Bewegung bis jetzt weitergedacht (1 = genau)
  latency: curve(s, 0.19, 0.086, 0.098, 0.055), predict: curve(s, 0.92, 0.95, 0.99, 1),
  // Tempo falsch eingeschätzt: Anteil bei Lauftempo (Standardabweichung, wächst mit dem Tempo), und wie lange der Irrtum anhält (Sekunden)
  blur: curve(s, 0.6, 0.25, 0.28, 0.175), blurTau: curve(s, 0.6, 0.45, 0.42, 0.37),
  // Schlägt das Ziel einen Haken: Chance, sofort hinterherzuziehen. Sonst hält der Bot auf die Mitte und lässt es durchs Fadenkreuz laufen.
  chase: part(s, 0.05, 0.7, 0.88, 1),
  // Ruck der Maus: Dauer = a + b * log2(Weg / Zielbreite + 1), nach Fitts. Fehler relativ zum Weg, dazu ein Grundfehler und die Neigung, zu kurz zu greifen.
  flickA: curve(s, 0.045, 0.036, 0.03, 0.026), flickB: curve(s, 0.045, 0.033, 0.029, 0.021),
  flickErr: curve(s, 0.22, 0.13, 0.085, 0.06), flickBias: curve(s, -0.08, -0.055, -0.035, -0.02), base: curve(s, 2.7, 0.55, 0.33, 0.2) * DEG,
  // Pause zwischen zwei Rucken, und ab welchem Abstand (Anteil der halben Zielbreite) nachgebessert wird
  gap: curve(s, 0.14, 0.058, 0.05, 0.034), dead: curve(s, 1.5, 1.05, 0.6, 0.55), maxTurn: curve(s, 560, 720, 880, 1150) * DEG,
  // Folgen: Trägheit (Sekunden), Anteil des Zieltempos, ab welchem Winkeltempo (rad/s) die Hand nicht mehr hinterherkommt
  lag: curve(s, 0.09, 0.048, 0.03, 0.021), follow: curve(s, 0.82, 0.95, 0.97, 0.99), rateMax: Math.max(1, curve(s, 2.4, 3.6, 5.2, 7)),
  // Drift der Hand und Zittern
  drift: curve(s, 4.4, 2.4, 1.2, 0.75) * DEG, tremor: curve(s, 0.06, 0.045, 0.032, 0.024) * DEG,
  // Rückstoß: geübter Anteil und wie schnell er kommt
  recoil: part(s, 0.32, 0.68, 0.82, 0.94), recoilLag: curve(s, 0.12, 0.08, 0.05, 0.035),
  head: part(s, 0.04, 0.16, 0.22, 0.46), neck: 0, // so viel höher als auf den Bauch zielt er sonst (Meter)
  tol: curve(s, 1.5, 1.2, 1.2, 1.1), rush: curve(s, 3, 3, 3.5, 4), click: curve(s, 0.12, 0.085, 0.055, 0.035),
  // Pause nach Rakete und Schrot, zusätzlich zur Waffe (Sekunden)
  between: curve(s, 0.6, 0.18, 0.04, 0.01),
  // Länge der Feuerstöße nah und weit weg (Pausen umgekehrt): Auf Entfernung ziehen Anfänger durch, wo Könner kurz antippen.
  // Weiterschießen auf die Ecke, und wie lange das Fadenkreuz danach dort bleibt (Sekunden)
  burst: curve(s, 0.75, 0.9, 1, 1.1), spray: curve(s, 1.25, 1.12, 0.95, 1.1), suppress: curve(s, 0.5, 0.36, 0.26, 0.2), hold: curve(s, 0.7, 0.9, 1.2, 1.4),
  // Zielfernrohr: so lange muss das Ziel ruhig im Visier sitzen, so lange ist man mindestens zu sehen, bevor es knallt,
  // und um so viel schlechter wird Bewegung eingeschätzt
  settle: curve(s, 0.65, 0.42, 0.18, 0.1), glint: curve(s, 0.6, 0.5, 0.4, 0.3), scoped: curve(s, 2.6, 2.2, 1.2, 0.8),
  // So verfehlt man damit: Man hängt einem Querläufer um diese Zeit hinterher (Sekunden), drückt aus Ungeduld zu früh ab (Chance je Schuss)
  // oder verreißt beim Klick die Maus (Standardabweichung)
  trail: curve(s, 0.08, 0.056, 0.015, 0), hasty: part(s, 0.65, 0.55, 0.45, 0.3), yank: curve(s, 0.9, 0.45, 0.13, 0.05) * DEG,
  flinch: curve(s, 1, 0.75, 0.5, 0.35),
});
// Gottlos legt noch etwas drauf: Die Hand ist schneller am Ziel, klebt besser daran und geht öfter auf den Kopf. Reaktion und Alter des Bildes bleiben,
// schneller als ein sehr guter Mensch sieht auch er nichts. Das hängt an der gewählten Stufe und nicht am Können des Tages:
// Ein Schwitzer in Hochform zielt also nur so gut wie ein müder Gottloser.
const TOP = { blur: 0.6, blurTau: 0.8, drift: 0.65, lag: 0.75, rateMax: 1.3, base: 0.6, flickErr: 0.75, flickA: 0.85, flickB: 0.82, maxTurn: 1.15, gap: 0.8, dead: 0.85, click: 0.7, flinch: 0.5, tremor: 0.8, spray: 1.6, burst: 1.5, scoped: 2 };
const topOf = (level) => clamp01((level - 0.8) / 0.16);
const aimed = (s, top, base) => { const v = aimValues(under(s, steep(base))); if (top > 0) for (const k in TOP) v[k] *= lerp(1, TOP[k], top); v.neck = 0.32 * top; return v; };

const moveValues = (s) => ({
  // Leertaste: Timingfehler rund um die Landung und Chance, einen Hop zu verpassen
  hopError: curve(s, 0.073, 0.04, 0.021, 0.0105), hopMiss: part(s, 0.4, 0.14, 0.046, 0.019),
  strafe: part(s, 0.22, 0.56, 0.835, 0.95), hopFrom: curve(s, 21.5, 10.2, 6.85, 5.7),
  slideUse: part(s, 0.2, 0.49, 0.77, 0.9), trickUse: part(s, 0.1, 0.43, 0.77, 0.94),
  dodge: curve(s, 1.07, 0.73, 0.506, 0.4), jump: part(s, 0.09, 0.24, 0.43, 0.53),
  turn: curve(s, 285, 400, 536, 660) * DEG,
});

const senseValues = (s) => ({
  fov: curve(s, 108, 109, 111, 113) * DEG,
  // So lange dauert es, bis ein Gegner mitten im Bild auffällt, und Faktor am Rand des Blickfelds
  notice: curve(s, 0.09, 0.075, 0.065, 0.055), edge: curve(s, 3, 2.8, 2.6, 2.4),
  hear: Math.max(0.2, curve(s, 0.55, 0.84, 1, 1.13)), hearErr: curve(s, 0.3, 0.18, 0.115, 0.076),
  memory: Math.max(0.6, curve(s, 2.75, 5.1, 7.75, 9.7)), think: curve(s, 0.41, 0.3, 0.23, 0.187),
  tactics: part(s, 0.155, 0.47, 0.77, 0.94), scan: part(s, 0.175, 0.41, 0.67, 0.83),
});

// base = Stufe plus Persönlichkeit, form = wie gut es gerade läuft, traits = beides zusammen
export function skillFrom(traits) {
  const top = topOf(traits.aim);
  return { base: { ...traits }, form: 0, top, traits: { ...traits }, aim: aimed(traits.aim, top, traits.aim), move: moveValues(traits.move), sense: senseValues(under(traits.sense, SENSE)) };
}
// Geschrieben wird in dieselben Objekte, weil Hände, Augen und Beine sie festhalten.
function apply(skill) {
  const t = skill.traits, b = skill.base;
  t.aim = clamp01(b.aim + skill.form); t.move = clamp01(b.move); t.sense = clamp01(b.sense);
  Object.assign(skill.aim, aimed(t.aim, skill.top, b.aim)); Object.assign(skill.move, moveValues(t.move)); Object.assign(skill.sense, senseValues(under(t.sense, SENSE)));
  return skill;
}

// Stufe plus Persönlichkeit: Jeder Bot ist etwas anders, im Schnitt aber so gut wie seine Stufe.
export function rollSkill(level, rng, style = {}) {
  const off = {};
  for (const k of ['aim', 'move', 'sense']) off[k] = (style[k] ?? 0) + rng.gauss(0, 0.045);
  const skill = skillFrom({ aim: clamp01(level + off.aim), move: clamp01(level + off.move), sense: clamp01(level + off.sense) });
  skill.off = off; skill.top = topOf(level);
  return apply(skill);
}
// Stufe im laufenden Match ändern. Persönlichkeit und Form bleiben.
export function setLevel(skill, level) {
  for (const k of ['aim', 'move', 'sense']) skill.base[k] = clamp01(level + (skill.off?.[k] ?? 0));
  skill.top = topOf(level);
  return apply(skill);
}
// Mal läuft es, mal nicht: Die Form schwankt von Leben zu Leben, bei Anfängern mehr als bei Könnern.
// An einem guten Tag zielt ein Bot wie eine Stufe höher, an einem schlechten wie eine tiefer. Ohne das gewinnt der etwas Bessere fast immer.
// Gottlos kennt kaum schlechte Tage. Nach oben höchstens so weit, wie nach unten Platz ist: Sonst zielt ein ganz schwacher Bot jedes zweite Leben wie „Normal“, und Neulinge haben nie Ruhe.
export function rollForm(skill, rng) { const b = skill.base.aim; skill.form = rng.range(-1, 1) * Math.min(b + 0.03, curve(b, 0.48, 0.46, 0.34, 0.18)) * lerp(1, 0.35, skill.top); apply(skill); }
