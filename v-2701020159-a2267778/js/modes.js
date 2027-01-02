// Spielarten: reine Regeln ohne Grafik und ohne DOM. js/game.js ruft an wenigen Stellen hier an, alles davon darf fehlen:
//   join(f)              f ist neu dabei oder die Runde fängt neu an
//   start()              Runde beginnt, noch steht niemand auf der Karte
//   tags(k, f, tags)     k erledigt f, eigene Zusätze anhängen
//   scored(k, f, slot)   die Punkte dafür sind schon drin
//   died(f, k)           f ist weg, k = wer es war oder null
//   tick(dt)             einmal pro Tick, solange die Runde läuft
//   input(f, inp)        vor jedem Schritt, darf an der Eingabe drehen
// Was andere lesen: f.allow = erlaubte Waffen (null = alle), f.exact = das Scharfschützengewehr trifft auch aus der Hüfte genau (modules/weapons/logic.js), f.errand = { x,y,z, must } = wohin ein Bot soll (must: koste es, was es wolle),
// G.mode.hud(f) = { title, text, left?, part?, at? } für die Zeile unter der Uhr, G.mode.parcel und G.mode.goal für js/parcel.js, G.mode.potatoes für js/potato.js.
import { LEVELS, trick } from './flow.js';
import { M, push, speedOf } from './move.js';
import { clamp } from './math.js';
import { keyName } from './tips.js';
import { sonder } from './sonder.js';
import { DISC, scheibenjagd } from './scheiben.js';

const MELEE = 4, SNIPER = 2;
export const LADDER = { steps: [0, 1, 3, SNIPER, MELEE], each: 800, easy: 500 /* auf Chillig, sonst sieht ein Neuling fünf Minuten lang nur das Gewehr */, loss: 250 };
export const PARCEL = { time: 20, base: 250, second: 20, reach: 1.5, pause: 2.5, ring: 3.2, far: 62, lost: 14, hunters: 2, roof: 10, near: 45 }; // near: Auf Chillig fällt es lieber so nah bei dir (m), siehe fresh(). roof: Ab so viel Metern über dem üblichen Boden fällt keins, da oben holte jedes zehnte keiner. Die Tempeldächer auf 9 m bleiben
// fuse: so lange brennt sie (von, bis). back: so lange nimmt sie der nicht zurück, von dem sie kam. hold: so lange klebt sie mindestens, sonst wandert sie im Gedränge pro Tick weiter.
// late, spare: Weil sie klebt, wäre eine Übergabe kurz vor dem Knall der sichere Tod. Sind dann weniger als late s übrig, brennt sie noch spare s, aber nur einmal je Kartoffel, sonst ginge sie im Gedränge nie hoch.
// legs, gas, top: Feuer unterm Hintern. Wer gleich schnell ist, holt niemanden ein, also läuft der Träger schneller und zieht in der Luft bis top an.
export const POTATO = { fuse: [14, 22], first: 5, pause: 3, second: 9, two: 7, back: 2, hold: 1, late: 2, spare: 3, reach: 1.5, legs: 1.35, gas: 7, top: 17, blast: 7, alive: 50, near: 25, scare: 45 };

export const MODES = [
  { id: 'ffa', name: 'Frei für alle', text: 'Jeder gegen jeden, die meisten Punkte gewinnen.' },
  { id: 'leiter', name: 'Waffenleiter', text: 'Punkte bringen dir die nächste Waffe. Wer am Ende mit der Rohrzange trifft, gewinnt sofort.', intro: 'Wer zuerst mit allen fünf Waffen durch ist, gewinnt.' },
  { id: 'paket', name: 'Eilpaket', text: `Schnapp dir das Paket und bring es zum Ring. Nach ${PARCEL.time} Sekunden platzt es, je schneller du bist, desto mehr Punkte.`, intro: 'Bring das Paket zum Ring, bevor es platzt.' },
  { id: 'lotse', name: 'Nur Sniper', text: 'Alle haben nur das Scharfschützengewehr, und es trifft auch ohne Zielfernrohr genau. Ein Treffer, ein Kill.', intro: 'Trifft auch ohne Zielfernrohr genau. Ein Treffer, ein Kill.' },
  { id: 'kartoffel', name: 'Heiße Kartoffel', text: 'Fangen mit Zünder: Wer die Kartoffel hat, rempelt den Nächsten an und ist sie los. Geht sie bei dir hoch, bekommen alle anderen Punkte.', intro: 'Werd sie los, bevor sie hochgeht.' },
  { id: 'sonder', name: 'Sonderschicht', text: 'Jede Runde andere Regeln: riesige Köpfe, endlos Raketen, halbe Portionen. Was gilt, erfährst du beim Start.', intro: 'In dieser Runde gilt:' },
  // solo: ohne Bots und ohne Rundenuhr
  { id: 'scheiben', name: 'Scheibenjagd', solo: true, text: `Allein gegen die Uhr: ${DISC.n} Zielscheiben quer über die Karte. Wer im Flug oder mit Tempo trifft, bekommt Zeit gutgeschrieben.`, intro: `Triff alle ${DISC.n} Scheiben, so schnell du kannst.` },
];
let scoped = false; // Wer einmal durchs Zielfernrohr geschaut hat, braucht den Hinweis auf die Taste nicht mehr

export function createMode(id, G, { rng = Math.random, weapons = null, settings = {} } = {}) {
  const { bus, fighters, byId } = G, info = MODES.find((m) => m.id === id) ?? MODES[0];
  const nameOf = (slot) => weapons?.WEAPONS?.[slot]?.name ?? ['Gewehr', 'Schrotflinte', 'Scharfschützengewehr', 'Raketenwerfer', 'Rohrzange'][slot];
  // Ansage: to = nur für diesen Kämpfer groß in der Mitte, ohne to eine kleine Zeile für alle
  const call = (to, big, mid = '', small = '', tone = '', more) => bus.emit('call', { to, big, mid, small, tone, ...more });
  const rules = { leiter, paket, lotse, kartoffel, sonder: () => sonder(G, { rng, call }), scheiben: () => scheibenjagd(G, { call }) }[info.id]?.();
  if (!rules) return { ...info };
  // Worum geht es? Einmal je Runde und erst im ersten Tick: Solange der Browser die Maus noch fängt, liest das keiner.
  let greet = false;
  return { ...info, ...rules,
    start() { greet = true; rules.start?.(); },
    tick(dt) {
      if (greet) { greet = false; for (const f of fighters) if (f.kind !== 'bot') call(f.id, info.name, info.intro, rules.hint?.() ?? '', '', { sec: 4 }); }
      rules.tick?.(dt);
    },
  };

  function lotse() {
    return {
      hint: () => (scoped ? '' : `${keyName(settings, 'ads')}: Zielfernrohr`),
      join(f) { f.allow = [SNIPER, MELEE]; f.slot = SNIPER; f.exact = true; },
      tick() { if (!scoped) scoped = fighters.some((f) => f.kind === 'me' && f.ads > 0.9); },
    };
  }

  /* ---------------------------------------------------------------- Waffenleiter */
  // Punkte füllen die Leiter, deshalb klettert schneller, wer mit Schwung und Tricks trifft. Ein Zangentreffer klaut dem anderen Punkte.
  function leiter() {
    const { steps, loss } = LADDER, each = settings.difficulty === 'chillig' ? LADDER.easy : LADDER.each, last = steps.length - 1, top = each * last;
    const stepOf = (f) => Math.min(last, Math.floor(f.score / each));
    function set(f, quiet) {
      const n = stepOf(f), up = n > (f.step ?? 0), same = n === f.step;
      f.step = n;
      f.allow = n === last ? [MELEE] : [steps[n], MELEE];
      if (!f.alive) f.slot = f.allow[0]; // Start und Rückstufung: nicht mit der alten Waffe in der Hand
      if (same || quiet) return;
      bus.emit('ladder', { id: f.id, step: n + 1, of: steps.length, slot: steps[n], up });
      f.fell = !up;
      if (!up) return; // angesagt wird es beim Aufstehen, im Tod ist die Mitte des Bildes verdeckt
      call(f.id, nameOf(steps[n]), n === last ? 'Ein Kill damit gewinnt' : `Stufe ${n + 1} von ${steps.length}`, '', 'vor');
      if (n === last) call(null, `${f.name} hat die Rohrzange`);
    }
    return {
      join(f) { f.step = 0; f.fell = false; set(f, true); },
      tick() {
        for (const f of fighters) if (f.fell && f.alive) { f.fell = false; call(f.id, 'Zurückgestuft', `Die Rohrzange hat dich ${loss} Punkte gekostet`, `Wieder Stufe ${f.step + 1} von ${steps.length}: ${nameOf(steps[f.step])}`, 'nach', { sec: 3.5 }); }
      },
      scored(k, f, slot) {
        if (slot === MELEE && k.step === last) { k.score = Math.max(k.score, top + 100); return G.finish(k); }
        k.score = Math.min(k.score, top); // Oben wartet jeder auf den letzten Treffer
        set(k);
        if (slot === MELEE) { f.score = Math.max(0, f.score - loss); set(f); }
      },
      hud(f) {
        const n = f.step ?? 0;
        return n === last ? { title: 'Rohrzange', text: 'Ein Kill damit gewinnt', part: 1 }
          : { title: `Noch ${each * (n + 1) - f.score} Punkte bis ${nameOf(steps[n + 1])}`, text: `Stufe ${n + 1} von ${steps.length}`, part: (f.score - each * n) / each };
      },
    };
  }

  /* -------------------------------------------------------------------- Eilpaket */
  function paket() {
    const { map, world } = G, Z = PARCEL;
    // state: 'wait' kommt gleich, 'free' liegt herum oder fällt, 'held' hat jemand. left läuft ab dem ersten Zugreifen.
    const P = { state: 'wait', t: 3, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, by: null, left: Z.time, hot: false, rest: false, first: true };
    const goal = { x: 0, y: 0, z: 0, r: Z.ring, on: false };
    const rings = map.rings ??= ringSpots(map, world, Z.ring); // Eine Karte darf ihre Ringplätze auch selbst mitbringen
    const mid = map.spawns.map((p) => p.y).sort((a, b) => a - b)[map.spawns.length >> 1], drops = map.spawns.filter((p) => p.y < mid + Z.roof); // Üblich ist die mittlere Höhe: Auf zwei Stockwerken bleiben beide
    const used = new Map(); // wie oft ein Ringplatz in dieser Runde schon dran war
    let plan = 0, beep = 0, old = null;
    const say = (what, more = {}) => bus.emit('parcel', { what, id: P.by, x: P.x, y: P.y, z: P.z, left: P.left, ...more });

    // Ein Startpunkt für das Paket, ein Platz für den Ring. Weit genug auseinander, und nicht da, wo gerade eben alle waren.
    function fresh() {
      let best = null, top = -1e9;
      const men = settings.difficulty === 'chillig' ? fighters.filter((f) => f.kind !== 'bot') : [], you = men.length === 1 && men[0].alive ? men[0].s : null; // allein gegen Bots auf Chillig: Sonst sind die immer schneller am Paket
      for (const a of drops) for (const b of rings) {
        if (a === b.from) continue;
        const d = Math.hypot(a.x - b.x, a.z - b.z);
        let v = rng() * 26 - Math.abs(d - Z.far) * 0.7 - (used.get(b) ?? 0) * 9; // sonst kommen immer dieselben drei, und mancher Platz nie
        if (old) v -= (Math.hypot(a.x - old.x, a.z - old.z) < 22 ? 24 : 0) + (Math.hypot(b.x - old.x, b.z - old.z) < 22 ? 14 : 0);
        for (const f of fighters) if (f.alive && Math.hypot(a.x - f.s.x, a.z - f.s.z) < 10) v -= 5;
        if (you) v += Math.max(0, Z.near - Math.max(15, Math.hypot(a.x - you.x, a.z - you.z))) * 0.6;
        if (v > top) { top = v; best = [a, b]; }
      }
      if (!best) return;
      used.set(best[1], (used.get(best[1]) ?? 0) + 1);
      const [a, b] = best, up = Math.min(16, world.ray(a.x, a.y + 0.6, a.z, 0, 1, 0, 17, true).t);
      Object.assign(P, { state: 'free', x: a.x, y: a.y + Math.max(0.6, up - 0.4), z: a.z, vx: 0, vy: 0, vz: 0, by: null, left: Z.time, hot: false, rest: false, t: 0 });
      P.first = false;
      Object.assign(goal, { x: b.x, y: b.y, z: b.z, on: true });
      say('drop');
      call(null, 'Neues Paket');
    }
    function away(pause = Z.pause) { P.state = 'wait'; P.t = pause; P.by = null; goal.on = false; old = { x: P.x, z: P.z }; }

    function fall(dt) {
      if (P.rest) return;
      P.vy -= 24 * dt;
      const v = Math.hypot(P.vx, P.vy, P.vz), len = v * dt;
      if (v > 1e-3) {
        const H = world.ray(P.x, P.y, P.z, P.vx / v, P.vy / v, P.vz / v, len + 0.25, true); // auch an der Randwand abprallen
        if (H.brush && H.t < len + 0.25) {
          const k = Math.max(0, H.t - 0.25) / v;
          P.x += P.vx * k; P.y += P.vy * k; P.z += P.vz * k;
          const n = P.vx * H.nx + P.vy * H.ny + P.vz * H.nz;
          P.vx = (P.vx - n * H.nx * 1.35) * 0.6; P.vy = (P.vy - n * H.ny * 1.35) * 0.6; P.vz = (P.vz - n * H.nz * 1.35) * 0.6;
          if (H.ny > 0.6 && Math.abs(n) < 2.2) { P.vx = P.vy = P.vz = 0; P.rest = true; }
          else if (Math.abs(n) > 3) say('land');
        } else { P.x += P.vx * dt; P.y += P.vy * dt; P.z += P.vz * dt; }
      }
      if (P.y < (map.water?.y ?? map.killY)) { bus.emit('splash', { id: null, x: P.x, y: map.water?.y ?? P.y, z: P.z }); say('wet'); call(null, 'Das Paket ist baden gegangen'); away(1.2); }
    }
    function burst() {
      const f = byId.get(P.by);
      say('burst');
      for (const o of fighters) { // Konfetti statt Schaden: Es wirft dich nur hoch
        if (!o.alive || o.kind === 'net') continue;
        const dx = o.s.x - P.x, dz = o.s.z - P.z, d = Math.hypot(dx, dz, o.s.y + 0.9 - P.y);
        if (o === f) push(o.s, 0, 13, 0); else if (d < 6) push(o.s, dx / (d || 1) * 9, 7, dz / (d || 1) * 9);
      }
      if (f) call(f.id, 'Geplatzt', 'Zu langsam', '', 'nach');
      call(null, f ? `Bei ${f.name} ist es geplatzt` : 'Das Paket ist geplatzt');
      away();
    }
    function deliver(f) {
      const mult = LEVELS[f.flow.level].mult, took = Z.time - P.left, points = Math.round((Z.base + Math.floor(P.left) * Z.second) * mult / 5) * 5;
      f.score += points; f.parcels = (f.parcels ?? 0) + 1;
      trick(f.flow, 'kill');
      say('deliver', { points, mult, took });
      call(f.id, 'Abgeliefert', `+${points}${mult > 1 ? ` (×${String(mult).replace('.', ',')})` : ''}`, `in ${took.toFixed(1).replace('.', ',')} Sekunden`, 'vor');
      call(null, `${f.name} hat abgeliefert`);
      P.x = goal.x; P.y = goal.y; P.z = goal.z;
      away();
    }

    // Bots: Wer das Paket hat, rennt zum Ring. Die nächsten jagen es, der Rest kämpft einfach weiter.
    function errands() {
      const list = fighters.filter((f) => f.kind === 'bot' && f.alive && f.id !== P.by).sort((a, b) => Math.hypot(a.s.x - P.x, a.s.z - P.z) - Math.hypot(b.s.x - P.x, b.s.z - P.z));
      const most = Z.hunters + (P.by && byId.get(P.by).kind !== 'bot' ? 1 : 0); // hast du es, kommt einer mehr
      list.forEach((f, i) => {
        if (P.state === 'wait' || i >= most) { f.errand = null; return; }
        const h = P.by ? byId.get(P.by).s : null, e = f.errand ??= {};
        e.x = P.x + (h ? h.vx * 0.5 : 0); e.y = P.y; e.z = P.z + (h ? h.vz * 0.5 : 0); e.must = false;
      });
      const c = P.by && byId.get(P.by);
      if (c?.kind === 'bot') c.errand = { x: goal.x, y: goal.y, z: goal.z, must: true };
    }

    return {
      parcel: P, goal,
      join(f) { f.errand = null; f.parcels = 0; },
      start() { Object.assign(P, { state: 'wait', t: 3, by: null, hot: false, first: true }); goal.on = false; old = null; used.clear(); },
      tags(k, f, tags) { if (P.by === f.id) tags.push('parcel'); else if (P.by === k.id) tags.push('courier'); },
      died(f) {
        f.errand = null;
        if (P.by !== f.id) return;
        Object.assign(P, { state: 'free', by: null, rest: false, t: 0, x: f.s.x, y: f.s.y + 1, z: f.s.z, vx: f.s.vx * 0.35, vy: 6, vz: f.s.vz * 0.35 });
        say('lose', { id: f.id });
      },
      tick(dt) {
        if (P.state === 'wait') { if ((P.t -= dt) <= 0) fresh(); }
        else {
          if (P.state === 'free') { fall(dt); if (P.state === 'free' && (P.t += dt) > Z.lost && !P.hot) { say('gone'); call(null, 'Keiner wollte das Paket'); away(0.5); } }
          if (P.state === 'free') for (const f of fighters) {
            if (!f.alive || Math.hypot(f.s.x - P.x, f.s.z - P.z) > Z.reach || P.y > f.s.y + f.s.h + 0.6 || P.y < f.s.y - 1.8) continue;
            P.state = 'held'; P.by = f.id; P.hot = true; beep = plan = 0; f.protect = 0;
            say('grab', { id: f.id });
            call(f.id, 'Du hast das Paket', 'Bring es zum Ring', '', 'vor'); call(null, `${f.name} hat das Paket`);
            break;
          }
          const c = P.state === 'held' ? byId.get(P.by) : null;
          if (P.state === 'held' && !c?.alive) { P.state = 'free'; P.by = null; P.rest = false; P.vx = P.vz = 0; P.vy = 4; P.t = 0; }
          if (c?.alive) {
            P.x = c.s.x; P.y = c.s.y + 1.05; P.z = c.s.z;
            if (Math.hypot(c.s.x - goal.x, c.s.z - goal.z) < goal.r && c.s.y > goal.y - 0.8 && c.s.y < goal.y + 3) deliver(c);
          }
          if (P.hot && P.state !== 'wait') {
            P.left -= dt;
            if (P.left <= 0) burst();
            else if ((beep -= dt) <= 0) { beep = clamp(P.left / 10, 0.16, 1); say('tick'); } // tickt immer schneller
          }
        }
        if ((plan -= dt) <= 0) { plan = 0.2; errands(); }
      },
      hud(f) {
        if (P.state === 'wait') return { title: 'Eilpaket', text: P.first ? 'Das erste kommt gleich' : 'Gleich kommt das nächste' };
        const left = P.hot ? P.left : null, part = P.left / Z.time;
        if (P.by === f.id) return { title: 'Bring es zum Ring', text: '', left, part, at: goal, hot: true };
        if (P.by) return { title: `${byId.get(P.by)?.name ?? 'Jemand'} hat das Paket`, text: 'Hol es dir', left, part, at: P };
        return { title: 'Schnapp dir das Paket', text: '', left, part, at: P };
      },
    };
  }

  /* ------------------------------------------------------------ Heiße Kartoffel */
  // Fangen mit Zünder. Schaden gibt es nicht: Die Zange schubst nur, und wer die Kartoffel hat, gibt sie damit oder mit einer Berührung weiter.
  function kartoffel() {
    const { map } = G, Z = POTATO, list = [];
    // by = wer sie hat (null: Pause, t läuft), from = von wem sie kam, last = bei wem sie hochging, got = seit wann er sie hat, left = Rest vom Zünder in s, spared = der wurde schon verlängert, prey = wen er am ehesten erwischt
    const fresh = (t) => ({ by: null, from: null, last: null, prey: null, t, total: Z.fuse[1], left: Z.fuse[1], spared: false, got: 0, beep: 0, x: 0, y: 0, z: 0 });
    const far = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.5, a.z - b.z); // Höhe kostet mehr als Strecke
    const held = (f) => list.find((P) => P.by === f.id);
    const say = (what, P, more) => bus.emit('potato', { what, from: P.from, to: P.by, x: P.x, y: P.y, z: P.z, left: Math.max(0, P.left / P.total), ...more });
    const open = (P, f) => f.alive && !held(f) && f.protect <= G.time && (f.id !== P.from || G.time - P.got > Z.back), can = (P, f) => G.time - P.got > Z.hold && open(P, f);
    let plan = 0;

    function hand(P, f, from) {
      const old = byId.get(P.by);
      if (old) old.s.speedMul = 1; // den Rest setzt die Waffenlogik
      Object.assign(P, { by: f.id, from: from?.id ?? null, got: G.time, prey: null, x: f.s.x, y: f.s.y + 1.05, z: f.s.z });
      f.protect = plan = 0;
      if (from && !P.spared && P.left < Z.late) { P.total += Z.spare - P.left; P.left = Z.spare; P.spared = true; } // total wächst mit, sonst springt der Balken zurück
      say(from ? 'pass' : 'get', P);
      call(f.id, 'Du hast die Kartoffel', from ? `Mit Gruß von ${from.name}` : 'Ramm jemanden oder hau ihn mit der Zange', from ? 'Schnell weiter damit' : '', 'nach', { sec: 2 });
      if (!from) return call(null, `${f.name} hat die Kartoffel`);
      trick(from.flow, 'kill');
      call(from.id, 'Losgeworden', `${f.name} hat sie jetzt`, '', 'vor', { sec: 1.4 });
    }
    function light(P) { // Irgendwer bekommt sie, nur nicht der von eben
      const who = fighters.filter((f) => f.alive && f.id !== P.last && !held(f));
      if (!who.length || fighters.filter((f) => f.alive).length < 2) { P.t = 0.5; return; }
      P.total = P.left = Z.fuse[0] + rng() * (Z.fuse[1] - Z.fuse[0]); P.beep = 0;
      hand(P, who[Math.floor(rng() * who.length)], null);
    }
    function burst(P, f) {
      const { x, y, z } = P, k = byId.get(P.from);
      say('boom', P, { left: 0 });
      bus.emit('boom', { id: f.id, slot: 3, n: -1, x, y, z, r: 5, nx: 0, ny: 1, nz: 0, foot: null }); // Knall, Blitz und Wackeln wie bei der Rakete
      for (const o of fighters) {
        if (!o.alive) continue;
        o.score += Math.round(Z.alive * LEVELS[o.flow.level].mult / 5) * 5;
        const dx = o.s.x - x, dz = o.s.z - z, d = Math.hypot(dx, dz, o.s.y + 0.9 - y), q = 1 - 0.5 * d / Z.blast;
        if (d < Z.blast && o.kind !== 'net') push(o.s, dx / (d || 1) * 14 * q, 9 * q, dz / (d || 1) * 14 * q); // tut nicht weh, wirft aber
      }
      if (k && k !== f) call(k.id, 'Untergejubelt', `Bei ${f.name} ist sie hochgegangen`, '', 'vor');
      call(null, `Bei ${f.name} ist sie hochgegangen`);
      Object.assign(P, fresh(Z.pause), { last: f.id });
    }
    // Feuer unterm Hintern, solange man sie hat
    function boost(f, dt) {
      const s = f.s, v = speedOf(s), i = f.inp;
      s.speedMul = Z.legs; s.hookReady = Math.min(s.hookReady, s.time);
      if (v < 5 || v >= Z.top || s.ground || !(i?.f > 0 || i?.r)) return;
      const k = Math.min(Z.top, v + Z.gas * dt) / v; s.vx *= k; s.vz *= k;
    }

    // Bots: Wer sie hat, rennt zum Nächsten. Alle anderen laufen zu einem Startpunkt, der weit weg und nicht hinter dem Träger liegt.
    function errands() {
      const hot = [];
      for (const P of list) {
        const c = byId.get(P.by); if (!c) continue;
        let top = 1e9, best = null; hot.push(c);
        for (const f of fighters) { const d = far(f.s, c.s) - (f.id === P.prey ? 5 : 0); if (d < top && open(P, f)) { top = d; best = f; } }
        P.prey = best?.id ?? null;
        if (c.kind !== 'bot') continue;
        const k = best && Math.min(0.6, far(best.s, c.s) / 25); // vorhalten
        c.errand = best && { x: best.s.x + best.s.vx * k, y: best.s.y, z: best.s.z + best.s.vz * k, must: true };
      }
      for (const f of fighters) {
        if (f.kind !== 'bot' || hot.includes(f)) continue;
        const c = f.alive && hot.reduce((a, o) => (!a || far(o.s, f.s) < far(a.s, f.s) ? o : a), null), d = c ? Math.hypot(c.s.x - f.s.x, c.s.z - f.s.z) : 1e9;
        if (d > Z.scare) { f.errand = null; continue; }
        let best = null, top = -1e9;
        for (const p of map.spawns) {
          const dx = p.x - f.s.x, dz = p.z - f.s.z, l = Math.hypot(dx, dz);
          if (l < 8) continue; // da ist er schon
          const to = (dx * (c.s.x - f.s.x) + dz * (c.s.z - f.s.z)) / (l * d || 1); // 1 = genau auf den Träger zu
          const v = Math.min(50, ...hot.map((o) => Math.hypot(p.x - o.s.x, p.z - o.s.z))) - Math.max(0, to + 0.3) * 45 - l * 0.15 + (f.errand?.x === p.x && f.errand.z === p.z ? 10 : 0);
          if (v > top) { top = v; best = p; }
        }
        f.errand = best && { x: best.x, y: best.y, z: best.z, must: d < Z.near };
      }
    }
    // Ein Zangentreffer nimmt kein Leben. Vom Träger gibt er die Kartoffel weiter, sonst bleibt es beim Stoß. Wer dabei ins Wasser fliegt, zählt für den Schubser.
    G.authority = (f, h) => {
      const k = byId.get(h.from), P = k && k !== f && held(k);
      if (P && can(P, f)) hand(P, f, k);
      if (k !== f) { f.hitBy = h.from; f.hitByT = G.time; f.hitSlot = h.slot; }
      return false;
    };

    return {
      potatoes: list, boost,
      join(f) { f.allow = [MELEE]; f.slot = MELEE; f.errand = null; },
      start() { list.length = 0; plan = 0; },
      tags(k, f, tags) { if (held(f)) tags.push('potato'); },
      died(f) { f.errand = null; const P = held(f); if (P && G.match.phase === 'play') burst(P, f); }, // auch wer damit ins Wasser fällt
      tick(dt) {
        const want = fighters.length >= Z.two ? 2 : 1;
        if (list.length < want) list.push(fresh(list.length ? Z.second : Z.first));
        else if (list.length > want) { const i = list.findIndex((P) => !P.by); if (i >= 0) list.splice(i, 1); }
        for (const P of [...list]) {
          if (!P.by) { if ((P.t -= dt) <= 0) light(P); continue; }
          const c = byId.get(P.by), s = c?.s;
          if (!c?.alive) { Object.assign(P, fresh(1)); continue; } // aus dem Spiel gegangen
          P.x = s.x; P.y = s.y + 1.05; P.z = s.z;
          if (P.from) { c.hitBy = P.from; c.hitByT = G.time; } // fällt er damit ins Wasser, gehört der Kill dem, der sie ihm gab
          boost(c, dt);
          const f = fighters.find((o) => Math.hypot(o.s.x - s.x, o.s.z - s.z) < Z.reach && o.s.y < s.y + s.h + 0.3 && o.s.y + o.s.h + 0.3 > s.y && can(P, o));
          if (f) { hand(P, f, c); continue; }
          if ((P.left -= dt) <= 0) { G.die(c, P.from, 3, false, { dy: 1 }); continue; }
          if ((P.beep -= dt) <= 0) { P.beep = clamp(P.left / P.total * 1.1, 0.12, 1); say('tick', P); } // tickt immer schneller
        }
        if ((plan -= dt) <= 0) { plan = 0.2; errands(); }
      },
      hud(f) {
        const mine = held(f), hot = list.filter((P) => P.by).sort((a, b) => far(a, f.s) - far(b, f.s))[0];
        if (!hot) return { title: 'Heiße Kartoffel', text: fighters.length < 2 ? 'Dafür brauchst du Gegner' : 'Gleich bekommt sie jemand' };
        // Der Balken zeigt, wie heiß sie ist. Wann genau sie hochgeht, weiß niemand: irgendwann zwischen zwei Dritteln und ganz voll
        const P = mine ?? hot, part = clamp((P.total - P.left) / Z.fuse[1], 0, 1), prey = byId.get(P.prey)?.s;
        if (mine) return { title: 'Gib sie weiter', text: 'Ramm jemanden oder hau ihn mit der Zange', part, hot: true, at: prey && { x: prey.x, y: prey.y, z: prey.z } };
        return { title: `${byId.get(P.by)?.name ?? 'Jemand'} hat die Kartoffel`, text: far(P, f.s) < Z.near ? 'Lauf weg' : 'Bleib auf Abstand', part, at: P };
      },
    };
  }
}

// Plätze für den Zustellring: ebener, freier Boden im ganzen Radius, also kein Wasser, kein Sandhaufen und keine Containerwand.
// Reicht der Platz an einem Startpunkt nicht, suchen wir im Umkreis von 12 Metern. Ohne einen einzigen Treffer bleiben die Startpunkte selbst.
export function ringFree(world, x, y, z, r = PARCEL.ring) {
  for (const k of [1, 0, 0.8, 0.6, 0.4, 0.2]) for (let i = 0; i < 32; i++) { // außen scheitert es am ehesten
    const px = x + Math.cos(i * Math.PI / 16) * r * k, pz = z + Math.sin(i * Math.PI / 16) * r * k, H = world.ray(px, y + 1, pz, 0, -1, 0, 1.2);
    if (!H.brush || H.ny < 0.99 || Math.abs(H.t - 1) > 0.06 || world.solid(px, y + 0.08, pz, 0.32, M.tall)) return false;
  }
  return true;
}
export function ringSpots(map, world, r) {
  const list = [];
  for (const from of map.spawns) {
    const y = from.y + 1 - world.ray(from.x, from.y + 1, from.z, 0, -1, 0, 3).t;
    for (let i = 0; i < 600; i++) { // in einer Spirale nach außen
      const d = 12 * Math.sqrt(i / 600), x = from.x + Math.cos(i * 2.4) * d, z = from.z + Math.sin(i * 2.4) * d;
      if (ringFree(world, x, y, z, r) && world.sees(from.x, y + 1.2, from.z, x, y + 1.2, z, true)) { list.push({ x, y, z, from }); break; }
    }
  }
  return list.length ? list : map.spawns.map((p) => ({ x: p.x, y: p.y, z: p.z, from: p }));
}
