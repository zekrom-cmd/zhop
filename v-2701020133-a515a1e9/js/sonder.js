// „Sonderschicht“: Jede Runde gelten andere Regeln. Alles steckt in ein paar Zahlen an G.twist, ohne three und ohne DOM.
//   damage(k, f, dmg)  neuer Schaden von k an f        head, size  so viel größer sind Kopf und ganze Figur (js/hit.js, modules/characters)
//   push               so viel kräftiger schubst ein Treffer      hook        so weit reicht der Haken, er ist sofort wieder bereit
//   self               false: eigene Raketen tun nicht weh        single      nach jedem Schuss ist das Magazin leer
//   allow              nur diese Waffen, mit endlos Munition      thirst      so viel Leben läuft pro Sekunde weg
//   stamps             false: In dieser Runde gibt es keine Stempel (js/deeds.js), sie wären geschenkt
import { M, speedOf } from './move.js';
import { clamp } from './math.js';

const RARE = 8, LEAD = 1.5, BACK = 0.2; // jede achte Runde eine Doppelschicht. So lange bleibt es am Anfang spannend. So kurz lädt der Dauerhaken, die Bots brauchen den Moment
const DRY = 60, KEEP = 5; // Blutdurst: Mit weniger Leben sieht man den nächsten Gegner. So viel Meter Vorsprung hat, wer es schon ist, sonst springt es zwischen zweien hin und her
export const PLAIN = Object.freeze({ ids: [], name: '', text: '', tip: () => '', part: null, damage: null, head: 1, size: 1, push: 0, hook: 0, self: true, single: false, allow: null, thirst: 0, stamps: true });
export const force = (f) => 0.2 + 1.8 * clamp(speedOf(f.s) * 3.6 / 60, 0, 1) ** 2; // Im Stehen 20 %, im Lauf 80, ab 60 km/h 200: Laufen allein reicht nicht

export const TWISTS = [
  { id: 'tempo', name: 'Nur Schnelle treffen', text: 'Je schneller du bist, desto härter triffst du.', tip: (f) => `Dein Schaden gerade: ${Math.round(force(f) * 10) * 10} %`, part: (f) => force(f) / 2, damage: (k, f, dmg) => dmg * force(k) },
  { id: 'dick', name: 'Dickschädel', text: 'Alle haben riesige Köpfe. Ziel drauf.', tip: 'Ziel auf die Köpfe', head: 2.2, stamps: false },
  { id: 'glas', name: 'Ein Treffer reicht', text: 'Jeder Treffer ist ein Kill. Dafür ist das Magazin nach jedem Schuss leer.', tip: 'Ein Schuss, dann nachladen', damage: (k, f, dmg) => Math.max(dmg, 100), single: true, stamps: false },
  { id: 'haken', name: 'Dauerhaken', text: 'Dein Haken reicht doppelt so weit und ist sofort wieder da.', tip: 'Häng dich an alles', hook: 72, stamps: false },
  { id: 'flipper', name: 'Flipperautomat', text: 'Treffer tun nur halb so weh, schubsen aber kräftig.', tip: 'Schubs sie weg. Über eine Kante zählt doppelt', damage: (k, f, dmg) => dmg / 2, push: 2, stamps: false },
  { id: 'raketen', name: 'Raketenbetrieb', text: 'Raketen ohne Ende, und die eigenen tun dir nicht weh.', tip: 'Schieß dir vor die Füße und flieg', allow: [3, 4], self: false, stamps: false },
  { id: 'durst', name: 'Blutdurst', text: 'Dein Leben läuft ab. Nur ein Kill füllt es wieder auf.', tip: (f) => (f.prey ? 'Der Pfeil zeigt dir den nächsten Gegner' : 'Nur ein Kill füllt dein Leben auf'), thirst: 2.5 },
  { id: 'zwerge', name: 'Zwergenaufstand', text: 'Alle sind halb so groß, du auch. Jede Kiste ist jetzt ein Haus.', tip: 'Kleine Ziele, große Deckung', size: 0.5 },
];
// Doppelschicht: nur, was sich verträgt. Raketen und Flipper zusammen etwa werfen alle nur herum, da stirbt kaum jemand.
export const PAIRS = [['dick', 'zwerge'], ['tempo', 'haken'], ['raketen', 'zwerge'], ['haken', 'glas'], ['tempo', 'dick'], ['haken', 'durst'], ['haken', 'raketen']];

// Wo zwei Sätze zusammen holpern, gilt ein eigener
const WORDS = { 'dick zwerge': { text: 'Alle sind halb so groß und haben riesige Köpfe. Ziel drauf.', tip: 'Kleine Kerle, große Köpfe: Ziel drauf' } };

// Eine oder mehrere Regeln zu einer Schicht. Allein aus den Kennungen, damit online eine kurze Nachricht reicht.
export function twistOf(ids) {
  const list = ids.map((id) => TWISTS.find((t) => t.id === id)).filter(Boolean), hurt = list.filter((t) => t.damage), own = WORDS[list.map((t) => t.id).sort().join(' ')];
  return Object.freeze({ ...Object.assign({}, PLAIN, ...list), ids: list.map((t) => t.id), name: list.map((t) => t.name).join(' und '), text: own?.text ?? list.map((t) => t.text).join(' '),
    damage: hurt.length ? (k, f, dmg) => hurt.reduce((d, t) => t.damage(k, f, d), dmg) : null,
    tip: (f) => own?.tip ?? list.map((t) => (typeof t.tip === 'function' ? t.tip(f) : t.tip)).join('. '), stamps: list.every((t) => t.stamps !== false) });
}

// Die Regeln der letzten Runde und die letzten vier. Keine kommt zweimal hintereinander, allein auch so bald nicht wieder. Im Browser gilt das über mehrere Spiele.
const SEEN = { last: [], past: [] };
export function draw(rng, seen = SEEN) {
  const of = (list) => list[Math.floor(rng() * list.length)], { last, past } = seen;
  seen.last = rng() < 1 / RARE ? of(PAIRS.filter((p) => !p.some((id) => last.includes(id)))) : [of(TWISTS.filter((t) => !past.includes(t.id))).id];
  seen.past = [...seen.last, ...past].slice(0, 4);
  return seen.last;
}

export function sonder(G, { rng, call }) {
  const { bus, fighters, byId, world } = G, { regen, killHeal } = G.rules;
  const seen = rng === Math.random ? SEEN : { last: [], past: [] }; // Wer eigenen Zufall mitbringt (Tests, Server), hat auch ein eigenes Gedächtnis
  let T = G.twist = PLAIN, t = 0, armed = false, plan = 0;

  // Hier gilt eine Schicht ab sofort. Auch für Tests, Bilder und später den Server.
  function apply(ids) {
    T = G.twist = twistOf(ids); armed = false; plan = 0;
    G.rules.regen = T.thirst ? 0 : regen; G.rules.killHeal = T.thirst ? G.rules.hp : killHeal;
    if (G.ctx) G.ctx.emit = send;
    for (const f of fighters) { f.twist = T; f.allow = f.errand = f.prey = null; }
  }
  function arm(f) { // erst im ersten Tick: Bis dahin sieht jede neue Runde gleich aus
    f.allow = T.allow;
    if (T.allow && !T.allow.includes(f.slot)) f.slot = T.allow[0];
  }

  // Alles, was die Waffen melden, geht hier durch. So stimmen auch die Zahlen im HUD, und online rechnet es der, der schießt.
  function send(type, e) {
    if (type === 'hit') {
      const k = byId.get(e.from), f = byId.get(e.to);
      if (k === f) { if (!T.self) return; } else if (T.damage && k && f) e.dmg = Math.max(1, Math.round(T.damage(k, f, e.dmg)));
    } else if (type === 'push' && T.push) {
      const l = Math.hypot(e.x, e.y, e.z) || 1, k = T.push + 4 / l; // die 4, damit auch eine einzelne Kugel schubst
      e.x *= k; e.z *= k; e.y = Math.max(e.y * k, byId.get(e.to)?.s.ground ? 3.5 : 0); // am Boden abheben, sonst frisst die Reibung alles
    } else if (type === 'shot' && T.single) {
      const w = byId.get(e.id)?.w;
      if (w) w.ammo[e.slot] = 0;
    }
    bus.emit(type, e);
  }

  // Weiter als die 36 m aus js/move.js: Hängt er schon, bevor der Schritt gerechnet wird, zieht der Rest wie immer
  function reach(f, inp) {
    const s = f.s, c = Math.cos(inp.pitch), dx = -Math.sin(inp.yaw) * c, dy = Math.sin(inp.pitch), dz = -Math.cos(inp.yaw) * c, ey = s.y + (inp.eye ?? (s.h < M.tall ? M.eyeLow : M.eye));
    const H = world.ray(s.x, ey, s.z, dx, dy, dz, T.hook);
    if (!H.brush || H.brush.slick || H.t < M.hookLen) return;
    s.hook = { x: s.x + dx * H.t, y: ey + dy * H.t, z: s.z + dz * H.t, t: s.time, len: H.t, far: H.t };
    s.run = s.mantle = null; s.padFree = -9;
    if (!s.ground) s.tap = false;
    f.ev?.('hook', s.hook);
  }
  // Bots zielen auf die Höhe eines Großen. Bei Zwergen ist jede Höhe über den Füßen kleiner.
  function stoop(f, inp) {
    const s = f.s, eye = s.y + (f.view?.eye ?? M.eye);
    let o = null, top = 0.94, d = 0; // der Gegner am nächsten am Fadenkreuz, höchstens 20 Grad daneben
    for (const g of fighters) {
      if (g === f || !g.alive) continue;
      const x = g.s.x - s.x, z = g.s.z - s.z, l = Math.hypot(x, z) || 1, on = -(x * Math.sin(inp.yaw) + z * Math.cos(inp.yaw)) / l;
      if (on > top) { top = on; o = g; d = l; }
    }
    if (!o) return;
    const h = eye + d * Math.tan(inp.pitch) - o.s.y;
    if (h > -0.5 && h < 3) inp.pitch = Math.atan2(h * T.size + o.s.y - eye, d);
  }
  // Wird das Leben knapp, weiß jeder, wo der nächste Gegner ist: Bots laufen hin, statt sich zu verstecken und auf Heilung zu warten, dir zeigt es die Zielmarke.
  // Gezählt wird, was im HUD steht: Online kommt das Leben aufgerundet, sonst flackert die Marke an der Grenze.
  function hunt(f) {
    let best = null, top = 1e9;
    if (T.thirst && f.alive && Math.ceil(f.hp) < DRY) for (const o of fighters) {
      const d = Math.hypot(o.s.x - f.s.x, (o.s.y - f.s.y) * 2, o.s.z - f.s.z) - (o.id === f.prey ? KEEP : 0);
      if (o !== f && o.alive && d < top) { top = d; best = o; }
    }
    f.prey = best?.id ?? null;
    return best?.s ?? null;
  }

  return {
    apply,
    join(f) { f.twist = T; if (armed) arm(f); },
    start() { t = 0; apply(draw(rng, seen)); },
    tags(k, f, tags) { if (T.push && G.lost(f.s)) tags.push('edge'); },
    input(f, inp) {
      if (T.hook && inp.hookTap && !f.s.hook && f.s.time >= f.s.hookReady) reach(f, inp);
      if (T.size !== 1 && f.kind === 'bot') stoop(f, inp);
    },
    tick(dt) {
      if (!armed) { armed = true; fighters.forEach(arm); }
      const said = t > LEAD; t += dt;
      if (!said && t > LEAD) for (const f of fighters) if (f.kind !== 'bot') call(f.id, T.name, T.text, T.stamps ? '' : 'Stempel gibt es in dieser Runde nicht', '', { sec: 5 });
      for (const f of fighters) {
        if (!f.alive) continue;
        if (T.hook && f.s.hookReady < f.s.time + M.hookCd - BACK) f.s.hookReady = Math.min(f.s.hookReady, f.s.time);
        if (T.allow && f.w) f.w.ammo[T.allow[0]] = 4; // immer voll
        if (T.thirst) f.hp = Math.max(1, f.hp - T.thirst * dt); // bis auf ein Leben: Verdursten wäre ein Tod ohne Gegner
      }
      if (T.thirst && (plan -= dt) <= 0) { plan = 0.3; for (const f of fighters) if (f.kind === 'bot') { const o = hunt(f); f.errand = o && { x: o.x, y: o.y, z: o.z, must: f.hp <= 30 }; } }
    },
    hud(f) {
      if (t <= LEAD) return { title: 'Sonderschicht', text: 'Gleich weißt du, was gilt' };
      const p = T.part?.(f), at = hunt(f);
      return { title: `${T.ids.length > 1 ? 'Doppelschicht' : 'Sonderschicht'}: ${T.name}`, text: T.tip(f), ...(p === undefined ? {} : { part: p }), ...(at && { at }) };
    },
  };
}
