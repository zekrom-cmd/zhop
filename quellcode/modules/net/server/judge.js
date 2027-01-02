// Prüft gemeldete Treffer. Im Zweifel für den Schützen, es spielen Freunde: Was er auf seinem Bild getroffen hat, soll zählen.
import { WEAPONS } from '../../weapons/logic.js';
import { M } from '../../../js/move.js';
import { FLAG } from '../shared/proto.js';
import { Track } from '../shared/track.js';

export const REWIND = 1500;  // so alt (ms) darf das Bild sein, auf das jemand geschossen hat. Normal sind 100, nach einem Hänger der Leitung auch über 1000.
export const SLACK = 50;     // so genau (ms) gehen die Uhren
export const FLIGHT = 4000;  // so lange (ms) nach dem eigenen Tod kann noch eine Rakete einschlagen
export const BLIND = 500;    // so lange (ms) nach dem eigenen Tod zählen Treffer von jemandem, der davon noch nichts wissen konnte
const RUN = 0.02;            // m pro ms, schneller ist kaum jemand
const LOOSE = 4;             // m: So weit neben der Bahn kann ein Gegner zu sehen sein, der Client zieht Fehler bis dahin weich glatt
const EDGE = 0.03;           // m: So knapp hinter einer Kante zählt ein Treffer noch, sonst entscheidet dort das Runden
const bound = (x, a, b) => (x < a ? a : x > b ? b : x);

// Mehr Schaden kann ein einzelner Schuss nicht machen
export function maxDamage(slot, head) {
  const W = WEAPONS[slot];
  if (W.rocket) return W.dmg;
  if (W.melee) return W.dmg * W.melee.backstab;
  return Math.ceil(W.dmg * W.rays * (head ? W.head : 1));
}

// Sonderschicht (js/sonder.js): „Ein Treffer reicht“ macht aus jedem Schaden mindestens 100, „Nur Schnelle treffen“ höchstens das Doppelte
// Und das Admin-Panel (js/admin.js) darf jeden Treffer tödlich machen
const most = (f, h) => { if (f.twist?.admin) return 800; const m = maxDamage(h.slot, h.head); return f.twist?.damage ? Math.max(100, 2 * m) : m; };

// Feuerrate: ein Eimer mit ein paar Schüssen Vorrat. Es zählt die Uhr des Schützen (at), denn nach einem Stau in der Leitung kommen
// viele Schüsse auf einmal an. Mogeln lohnt nicht, weil at nie weit von der Matchzeit weg ist.
// Schrot und Explosionen können mehrere treffen, aber jeden nur einmal. Zwei Raketen im selben Tick sind zwei Schüsse.
const stock = (W) => (W.rocket ? W.mag + 1 : Math.max(2, Math.ceil(0.4 / W.rate)));
export const newRate = () => WEAPONS.map((W) => ({ left: stock(W), at: -1e9, hit: [] }));
export function spend(rate, slot, at, to) {
  const W = WEAPONS[slot], r = rate[slot];
  if ((W.rays > 1 || W.rocket) && Math.abs(at - r.at) < 0.5 && !r.hit.includes(to)) { r.hit.push(to); return true; }
  const left = Math.min(stock(W), r.left + Math.max(0, at - r.at) / 1000 / (W.rate * 0.9));
  if (left < 1) return false;
  r.left = left - 1; r.at = Math.max(r.at, at); r.hit = [to];
  return true;
}

// Abstand eines Punktes zur Körperbox eines Kämpfers im Bild
export function gap(p, x, y, z) {
  const h = p.flags & FLAG.low ? M.low : M.tall;
  return Math.hypot(x - bound(x, p.x - M.r, p.x + M.r), y - bound(y, p.y, p.y + h), z - bound(z, p.z - M.r, p.z + M.r));
}

// So weit liegt der Treffer neben dem Ziel, wie es der Schütze zur Zeit seen gesehen hat. knew: Zeiten der neuesten Bilder, die er davon hatte.
// Hing seine Leitung, hat er das Ziel weiterfliegen und dann stehen sehen. Genau darauf hat er geschossen, also zählt auch das.
export function miss(h, track, seen, knew, world) {
  const p = track.at(seen, {}, world);
  if (!p) return 0; // gerade erst gestartet, da gibt es noch nichts zu vergleichen
  // Reicht der Verlauf nicht so weit zurück, kann er seitdem noch ein Stück gelaufen sein
  let d = gap(p, h.x, h.y, h.z) - Math.max(0, p.t - seen) * RUN;
  for (const t of knew) if (d > 0.5 && t < seen) {
    const old = new Track(world);
    old.push(track.at(t));
    d = Math.min(d, gap(old.at(seen, {}, world), h.x, h.y, h.z));
  }
  return d;
}

// Freie Linie vom Schützen (p) zum Treffer, oder knapp daneben? Ob er beim Schuss schon geduckt war, ist hier nicht genau bekannt, deshalb zählen beide Augenhöhen.
const AROUND = [[0, 0, 0], ...[-EDGE, EDGE].flatMap((x) => [-EDGE, EDGE].flatMap((y) => [-EDGE, EDGE].map((z) => [x, y, z])))];
const open = (world, p, h, k) => p && [M.eye * k, M.eyeLow * k].some((e) => AROUND.some(([x, y, z]) => world.sees(p.x + x, p.y + e + y, p.z + z, h.x + x, h.y + y, h.z + z)));

// '' = zählt, sonst warum nicht. S, T: Schütze und Ziel im Match. from: Schütze beim Schuss als Kämpfer im Bild oder null.
// at: Zeit des Treffers beim Schützen, seen: gezeigte Zeit des Ziels, knew: siehe miss(), blind: weiß noch nichts von seinem Tod oder der neuen Waffe
export function judge(h, { S, T, from, at, seen, knew, time, blind, rate, world }) {
  const W = WEAPONS[h.slot], shot = W.rocket ? time - FLIGHT : at - (blind ? BLIND : SLACK);
  // Gleichzeitig getroffen: Dann sterben beide. Raketen fliegen nach dem Tod weiter.
  if (!S.f.alive && shot > S.deadAt) return 'ghost';
  // Genauso, wenn die Spielart ihm diese Waffe gerade weggenommen hat
  if (S.f.allow && !S.f.allow.includes(h.slot) && shot > S.had[h.slot]) return 'slot';
  if (!T?.f.alive || seen < T.spawnAt - SLACK) return 'dead';
  if (!(seen <= time + SLACK)) return 'time';
  if (Math.min(time, T.last?.t ?? time) - seen > REWIND) return 'late'; // kommt vom Ziel nichts Neues, steht es bei allen noch im Bild und muss auch zu treffen sein
  if (h.dmg < 1 || h.dmg > most(S.f, h) + 1) return 'damage';
  if (miss(h, T.track, seen, knew, world) > LOOSE) return 'off';
  if (!W.rocket && from) { // eine Explosion kann weit weg vom Schützen sein
    const d = Math.hypot(h.x - from.x, h.y - (from.y + M.eye), h.z - from.z);
    if (d > W.range + 4 || Math.abs(d - h.dist) > 4 + Math.hypot(from.vx, from.vy, from.vz) * 0.1) return 'reach';
  }
  if (!spend(rate, h.slot, at, h.to)) return 'rate';
  const k = S.f.twist?.size ?? 1; // Zwerge haben auch die Augen tiefer
  return W.rocket || !S.track || open(world, from, h, k) || open(world, S.track.at(at), h, k) ? '' : 'wall'; // durch Wände trifft niemand
}
