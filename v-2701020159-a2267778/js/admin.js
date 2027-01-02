// Admin-Panel: Was der Gastgeber eines privaten Raums mitten in der Runde umstellt, und gegen Bots jeder selbst. Ohne three und ohne DOM, läuft im Spiel und auf dem Match gleich.
//   KNOBS       alles, was sich verstellen lässt, mit den erlaubten Werten. Daraus baut modules/ui/admin.js die Tafel, und nur diese Werte nimmt das Match an.
//   G.law       hängt an jedem Spiel: set(rules) gilt sofort, rules = { pace: 1.4, ... }, was fehlt, bleibt normal
// Solange alles normal steht (law.on = false), rechnet das Spiel genau wie ohne diese Datei.
import { M } from './move.js';
import { PLAIN } from './sonder.js';

export const KNOBS = [
  { id: 'pace', name: 'Tempo', plain: 1, items: [[0.6, 'Lahm'], [1, 'Normal'], [1.4, 'Schnell'], [2, 'Irre']] },
  { id: 'pull', name: 'Schwerkraft', plain: 1, items: [[0.3, 'Mond'], [0.6, 'Leicht'], [1, 'Normal'], [1.7, 'Schwer']] },
  { id: 'leap', name: 'Sprunghöhe', plain: 1, items: [[1, 'Normal'], [2, 'Doppelt'], [4, 'Katapult']] },
  { id: 'hp', name: 'Leben', plain: 100, items: [[50, '50'], [100, '100'], [200, '200']] },
  { id: 'damage', name: 'Schaden', plain: 1, items: [[0.5, 'Halb'], [1, 'Normal'], [2, 'Doppelt'], [9, 'Ein Treffer']] }, // 9 = jeder Treffer reicht
  { id: 'ammo', name: 'Munition', plain: 0, items: [[0, 'Normal'], [1, 'Endlos']] },
  { id: 'hook', name: 'Greifhaken', plain: 0, items: [[0, 'Normal'], [1, 'Sofort wieder da']] },
  { id: 'size', name: 'Figuren', plain: 1, items: [[1, 'Normal'], [0.5, 'Zwerge']] },
  { id: 'head', name: 'Köpfe', plain: 1, items: [[1, 'Normal'], [2.2, 'Riesig']] },
];
export const NORMAL = Object.freeze(Object.fromEntries(KNOBS.map((k) => [k.id, k.plain])));
export const TIME = { step: 60, least: 5, most: 3600 }; // s: Mehr oder weniger Zeit auf der Rundenuhr
const KILL = 9, TOP = 400; // so viel Schaden meldet ein einzelner Treffer höchstens
const BACK = 0.2; // s: So kurz lädt der Haken, die Bots brauchen den Moment (wie in js/sonder.js)

// Nur bekannte Regeln mit erlaubten Werten, alles andere ist normal
export const cleanRules = (d) => Object.fromEntries(KNOBS.map((k) => [k.id, k.items.some(([v]) => v === d?.[k.id]) ? d[k.id] : k.plain]));
export const altered = (A) => KNOBS.filter((k) => A[k.id] !== k.plain);
const word = (k, v) => `${k.name}: ${k.items.find(([x]) => x === v)[1]}`;
// Was gerade anders ist als normal, zum Vorlesen: „Tempo: Irre, Schwerkraft: Mond“
export const spoken = (A) => altered(A).map((k) => word(k, A[k.id])).join(', ');
// Was sich von was zu now geändert hat
export function changes(was, now) {
  const list = KNOBS.filter((k) => was[k.id] !== now[k.id]);
  return list.length > 1 && !altered(now).length ? 'Alles wieder normal' : list.map((k) => word(k, now[k.id])).join(', ');
}

export function createLaw(G, WEAPONS) {
  const { world } = G, L = { rules: NORMAL, on: false };
  let base, mixed; // die Sonderschicht, zu der mixed gehört

  L.set = (d) => {
    const A = L.rules = Object.freeze(cleanRules(d)), was = G.rules.hp;
    L.on = altered(A).length > 0; mixed = null;
    world.pace = A.pace; world.pull = A.pull; world.leap = Math.sqrt(A.leap); // die Höhe wächst mit dem Quadrat des Absprungs
    G.rules.hp = A.hp;
    if (A.hp !== was) for (const f of G.fighters) if (f.alive) f.hp = Math.max(1, Math.min(A.hp, f.hp * A.hp / was));
    for (const f of G.fighters) f.twist = L.twist;
  };
  // Köpfe, Größe und Schaden laufen über dieselben Felder wie bei der Sonderschicht. Was hier verstellt ist, geht vor. Stempel gibt es dann keine, sie wären geschenkt.
  Object.defineProperty(L, 'twist', { get() {
    if (!L.on) return G.twist;
    if (!mixed || base !== G.twist) {
      const T = base = G.twist, A = L.rules, P = T ?? PLAIN;
      mixed = Object.freeze({ ...P, head: A.head === 1 ? P.head : A.head, size: A.size === 1 ? P.size : A.size, stamps: false, admin: true });
    }
    return mixed;
  } });
  // Was die Waffen melden, geht hier durch. So stimmen auch die Schadenszahlen, und online rechnet es der, der schießt.
  L.emit = (type, e, next) => {
    const k = L.rules.damage;
    if (type === 'hit' && e.from !== e.to && k !== 1) e.dmg = k === KILL ? Math.max(e.dmg, G.rules.hp) : Math.max(1, Math.min(TOP, Math.round(e.dmg * k)));
    next(type, e);
  };
  L.tick = () => {
    const T = L.twist, { ammo, hook } = L.rules;
    for (const f of G.fighters) {
      f.twist = T;
      if (f.kind === 'net' || !f.alive) continue;
      if (ammo && f.w) for (let i = 0; i < WEAPONS.length; i++) if (WEAPONS[i].mag) f.w.ammo[i] = WEAPONS[i].mag;
      if (hook && f.s.hookReady < f.s.time + M.hookCd - BACK) f.s.hookReady = Math.min(f.s.hookReady, f.s.time);
    }
  };
  L.set(NORMAL); // die Welt kann noch von der letzten Runde verstellt sein
  return L;
}

// Mehr oder weniger Zeit auf der Uhr. Nur, solange die Runde läuft
export function shiftTime(G, add) {
  const m = G.match;
  if (m.phase !== 'play' || m.timed === false || !(Math.abs(add) <= TIME.step)) return false;
  m.left = Math.max(TIME.least, Math.min(TIME.most, m.left + add));
  return true;
}

// Holt f zu by: gleich daneben, wo Platz und Boden ist, mit Blick zu ihm. false = da passt niemand hin
export function fetchTo(G, f, by) {
  if (!f || !by || f === by || !by.alive || G.match.phase !== 'play') return false;
  const { world } = G, { x, y, z } = by.s, yaw = by.yaw ?? 0;
  for (const d of [2.5, 1.6, 4]) for (let i = 0; i < 12; i++) {
    const a = yaw + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI / 6, px = x - Math.sin(a) * d, pz = z - Math.cos(a) * d; // zuerst vor ihm
    const H = world.ray(px, y + 1, pz, 0, -1, 0, 4, true), py = y + 1 - H.t + 0.03;
    if (!H.brush || H.ny < M.walk || py < G.map.killY || (G.map.water && py < G.map.water.y) || world.solid(px, py, pz, M.r + 0.05, M.tall) || !world.sees(x, y + 1.2, z, px, py + 1.2, pz)) continue;
    G.spawn(f, { x: px, y: py, z: pz, yaw: Math.atan2(px - x, pz - z), fixed: true });
    return true;
  }
  return false;
}
