// Sonderschicht: node test/sonder.test.mjs
import { World, makeBrush } from '../js/world.js';
import { createBus } from '../js/bus.js';
import { createGame, RULES } from '../js/game.js';
import { M, speedOf } from '../js/move.js';
import { HIT, headOf, hitFighter } from '../js/hit.js';
import { TWISTS, PAIRS, PLAIN, twistOf, draw } from '../js/sonder.js';
import * as logic from '../modules/weapons/logic.js';
import { createBots, NAVS } from '../modules/bots/index.js';
import { openNav } from '../modules/bots/nav.js';
import { Animator } from '../modules/characters/pose.js';
import { NB, BONE, writeMatrices, resize } from '../modules/characters/rig.js';
import { gunOf } from '../modules/characters/models.js';
import { buildMap } from '../js/map.js';

let bad = 0;
const ok = (c, t, x = '') => { if (!c) bad++; console.log(c ? 'ok    ' : 'FEHLER', t, x); };
console.error = (...a) => { bad++; console.log('FEHLER', 'Ausnahme in einem Ereignis:', ...a.map(String)); }; // js/bus.js schluckt sie sonst
const near = (a, b, e = 0.05) => Math.abs(a - b) <= e, dice = (r) => () => (r = (r * 16807) % 2147483647) / 2147483647;
const box = (x0, y0, z0, x1, y1, z1) => makeBrush([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]], { foot: 'stone' });

// Platz von 120 mal 120 Metern mit einer hohen Wand bei z = -58, ringsum Wasser. Alle stehen still, bis eine Prüfung sie bewegt.
function setup(ids, { rules = 'sonder', people = 3 } = {}) {
  const solids = [box(-60, -1, -60, 60, 0, 60), box(-60, 0, -60, 60, 40, -58)], spawns = [[-40, -40], [40, -40], [40, 40], [-40, 40]].map(([x, z]) => ({ x, y: 0, z, yaw: 0 }));
  const map = { id: 'probe', solids, spawns, killY: -4, water: { y: -2 }, min: [-60, -5, -60], max: [60, 10, 60] };
  const bus = createBus(), log = [], G = createGame({ map, world: new World(solids, -2), bus, weapons: logic, rules, rng: dice(7) });
  bus.on('*', (d, type) => log.push([type, { ...d }]));
  G.add({ id: 'me', name: 'Ich', kind: 'me' });
  for (let i = 1; i < people; i++) G.add({ id: 'b' + i, name: 'Bot ' + i, kind: 'bot' });
  G.restart();
  if (ids) G.mode.apply(ids);
  for (const f of G.fighters) if (!f.alive) G.spawn(f);
  const run = (sec, more = {}, who = 'me') => { for (let i = 0; i < sec / M.tick; i++) { G.tick(M.tick, new Map(G.fighters.map((f) => [f.id, { f: 0, r: 0, yaw: f.yaw, pitch: 0, slot: -1, ...(f.id === who ? more : {}) }]))); G.smooth(1); } };
  const put = (f, x, z, y = 0) => { Object.assign(f.s, { x, y, z, vx: 0, vy: 0, vz: 0 }); f.protect = 0; };
  const all = (type) => log.filter(([t]) => t === type).map(([, d]) => d);
  const S = { G, log, run, put, all, me: G.byId.get('me'), b: G.byId.get('b1'), last: (type) => all(type).at(-1) };
  run(M.tick * 2); // Die Regel gilt ab dem ersten Tick
  // me schießt b aus d Metern an, auf Höhe h über seinen Füßen, dabei fliegt me mit v m/s zur Seite. Liefert die Treffer
  S.shoot = ({ d = 6, h = 1, v = 0, slot = 0, side = 0 } = {}) => {
    const { me, b } = S; if (!b.alive) G.spawn(b); put(me, 0, 0); put(b, side, -d); b.hp = me.hp = 100; me.slot = slot; logic.refill(me); log.length = 0;
    me.w.held.fire = false; me.s.vx = v; me.ads = 1;
    G.tick(M.tick, new Map([['me', { f: 0, r: 0, yaw: 0, pitch: Math.atan2(h - me.view.eye, d), ads: true, fire: true, fireTap: true, slot: -1 }], ['b1', { f: 0, r: 0, yaw: 0, pitch: 0, slot: -1 }]]));
    return all('hit');
  };
  return S;
}

/* ---- Ziehen: nie zweimal hintereinander dieselbe, alle kommen dran, jede achte Runde eine Doppelschicht */
{
  const rng = dice(4711), seen = new Map(); let old = [], twice = 0, two = 0, odd = 0; const n = 4000;
  for (let i = 0; i < n; i++) { const ids = draw(rng); if (ids.some((id) => old.includes(id))) twice++; if (ids.length > 1) { two++; if (!PAIRS.some((p) => p.join() === ids.join())) odd++; } for (const id of ids) seen.set(id, (seen.get(id) ?? 0) + 1); old = ids; }
  ok(!twice && seen.size === TWISTS.length, 'Keine Regel zweimal hintereinander, jede kommt dran', [...seen].map((e) => e.join(' ')).join(', '));
  ok(near(two / n, 1 / 8, 0.015) && !odd, 'Etwa jede achte Runde eine Doppelschicht aus zwei Regeln, die sich vertragen', `${(100 * two / n).toFixed(1)} %`);
  ok(TWISTS.length >= 6 && TWISTS.length <= 8 && TWISTS[0].id === 'tempo' && TWISTS.every((t) => t.name && /[.]$/.test(t.text) && !/[–—]/.test(t.name + t.text + t.tip)), 'Sechs bis acht Regeln mit Namen und Satz');
  const { G } = setup(null), a = [];
  for (let i = 0; i < 30; i++) { a.push(G.twist.ids.join()); G.restart(); }
  ok(a.every((x, i) => !i || !x.split(',').some((id) => a[i - 1].split(',').includes(id))), 'Auch im selben Spiel bringt jede neue Runde eine andere', [...new Set(a)].length);
}
/* ---- Ohne Sonderschicht ändert sich nichts */
{
  const S = setup(null, { rules: 'ffa' }), r = dice(3), one = (more) => ({ s: { x: 0, y: 0, z: 0, vx: 3, vz: 1, h: 1.8, duck: 0.4, slip: 0.7, sag: 0.1, ground: true, gx: 0.2, gy: 0.97, gz: 0.1 }, yaw: 1, ...more });
  let same = 0, hits = 0;
  for (let i = 0; i < 4000; i++) {
    const a = r() * 6.28, ox = Math.cos(a) * 4, oz = Math.sin(a) * 4, oy = r() * 2.4, t = [r() - 0.5, r() * 2, r() - 0.5], l = Math.hypot(t[0] - ox, t[1] - oy, t[2] - oz), ray = [ox, oy, oz, (t[0] - ox) / l, (t[1] - oy) / l, (t[2] - oz) / l, 50, 0.05];
    const p = hitFighter(one(), ...ray), q = hitFighter(one({ twist: PLAIN }), ...ray); if (p) hits++; if (JSON.stringify(p) === JSON.stringify(q)) same++;
  }
  ok(same === 4000 && hits > 500, 'Neutrale Zahlen: dieselbe Trefferzone bis aufs letzte Bit', `${hits} Treffer`);
  ok(!S.G.twist && !S.me.twist && S.shoot()[0].dmg === 21 && S.G.rules.regen === RULES.regen, 'Frei für alle: keine Regel, normaler Schaden');
}
/* ---- Ansage und Zeile unter der Uhr */
{
  const S = setup(null), { G, run, all, me } = S; G.mode.apply(['dick']);
  ok(G.mode.hud(me).title === 'Sonderschicht' && !/Dick/.test(G.mode.hud(me).text), 'Zuerst bleibt es spannend', G.mode.hud(me).text);
  run(1); ok(all('call').length === 1 && all('call')[0].big === 'Sonderschicht', 'Erst die Spielart');
  run(1); const c = S.last('call');
  ok(all('call').length === 2 && c.to === 'me' && c.big === 'Dickschädel' && c.mid === 'Alle haben riesige Köpfe. Ziel drauf.' && c.sec >= 4, 'Dann groß die Regel und was zu tun ist, nur einmal und nur für Menschen', JSON.stringify(c));
  run(8); ok(all('call').length === 2 && G.mode.hud(me).title === 'Sonderschicht: Dickschädel' && G.mode.hud(me).text === 'Ziel auf die Köpfe', 'In der Zeile steht sie die ganze Runde', G.mode.hud(me).title);
  G.mode.apply(['dick', 'zwerge']); ok(G.mode.hud(me).title === 'Doppelschicht: Dickschädel und Zwergenaufstand' && G.twist.head === 2.2 && G.twist.size === 0.5, 'Doppelschicht nennt beide', G.mode.hud(me).title);
}
/* ---- Nur Schnelle treffen */
{
  const S = setup(['tempo']), { me, b } = S, at = (kmh) => { const h = S.shoot({ v: kmh / 3.6 })[0]; return [h?.dmg, 100 - b.hp]; };
  const still = at(0), run = at(35), fast = at(61), more = at(90);
  ok(still[0] === 4 && fast[0] === 42 && more[0] === 42 && run[0] > 12 && run[0] < 21, 'Im Stehen 20 %, im Lauf weniger als normal, ab 60 km/h 200 %', [still, run, fast, more].map((x) => x[0]).join(', '));
  ok([still, run, fast].every((x) => x[0] === x[1]), 'Die Zahl am Fadenkreuz ist der Schaden, der ankommt');
  S.run(2); me.s.vx = me.s.vz = 0; const a = S.G.mode.hud(me); me.s.vx = 20; const z = S.G.mode.hud(me);
  ok(near(a.part, 0.1, 0.001) && z.part === 1 && /20 %/.test(a.text) && /200 %/.test(z.text), 'Der Balken zeigt deinen Schaden gerade', `${a.text}, ${z.text}`);
}
/* ---- Dickschädel: Zone und Figur gleich groß, bis an den Rand */
{
  const r = HIT.headR * 2.2, mid = HIT.headY + HIT.headR * 1.2, S = setup(['dick']), O = setup(null, { rules: 'ffa' });
  const edge = [[0, mid + r - 0.06], [r - 0.06, mid], [-(r - 0.06), mid]], out = [[0, mid + r + 0.12], [r + 0.12, mid]];
  ok(edge.every(([side, h]) => S.shoot({ side, h, slot: 2 })[0]?.head), 'Ein Schuss auf den Rand des großen Kopfes ist ein Kopftreffer', `Radius ${r.toFixed(2)} m, Oberkante ${(mid + r).toFixed(2)} m`);
  ok(out.every(([side, h]) => !S.shoot({ side, h, slot: 2 }).length) && edge.every(([side, h]) => !O.shoot({ side, h, slot: 2 }).length), 'Knapp daneben ist daneben, und ohne die Regel auch der Rand');
  ok(S.shoot({ h: 1 })[0]?.head === false && S.shoot({ h: 1, side: 0.6 }).length === 0, 'Der Körper bleibt, wie er war');
}
{
  // Figur gegen Trefferzone: Mitte und Größe des Kopfes, Füße am Boden
  const g = gunOf(0), dt = 1 / 60, wrong = []; let worst = 0;
  for (const ids of [['dick'], ['zwerge'], ['dick', 'zwerge']]) for (const pose of ['steht', 'geduckt', 'rennt']) {
    const T = twistOf(ids), low = pose === 'geduckt', s = { x: 3, y: 1, z: -2, vx: pose === 'rennt' ? 9 : 0, vy: 0, vz: 0, h: low ? M.low : M.tall, ground: true, sliding: false, duck: low ? 1 : 0, slip: 0, sag: 0, time: 9, leftT: 0, landT: 0 };
    const f = { id: 'x', s, yaw: 0.7, pitch: 0, slot: 0, ads: 0, alive: true, twist: T, view: { ...s, eye: M.eye } }, A = new Animator(), D = new Float32Array(NB * 12);
    for (let i = 0; i < 90; i++) A.update(dt, f, g, []);
    writeMatrices(A.rig, D, 0, s.x, s.y, s.z, f.yaw); const foot = D[BONE.footL * 12 + 7] - s.y; resize(D, 0, s.x, s.y, s.z, T, []);
    const m = BONE.head * 12, c = [3, 7, 11].map((i) => D[m + i] + D[m + i - 2] * HIT.headR), h = headOf(f), off = Math.hypot(c[0] - h.x, c[1] - h.y, c[2] - h.z), k = Math.hypot(D[m], D[m + 4], D[m + 8]);
    worst = Math.max(worst, off / h.r);
    if (off > h.r * 0.25 || !near(k * HIT.headR, h.r, 0.001) || !near(D[BONE.footL * 12 + 7] - s.y, foot * T.size, 0.001)) wrong.push(`${ids.join('+')} ${pose} ${off.toFixed(2)}`);
  }
  ok(!wrong.length, 'Kopf der Figur und Trefferkugel sitzen aufeinander, gleich groß', wrong.join(', ') || `höchstens ${Math.round(100 * worst)} % des Radius daneben`);
}
/* ---- Zwergenaufstand */
{
  const S = setup(['zwerge']), hit = (h, side = 0) => S.shoot({ h, side, slot: 2 })[0];
  ok(hit(0.4)?.head === false && hit(0.82)?.head === true && !hit(1.05) && !hit(1.4) && !hit(0.4, 0.3), 'Halb so groß: über einen Meter geht jeder Schuss drüber', headOf(S.b).y.toFixed(2));
  S.shoot({ h: 1.16, slot: 3 }); S.run(1.3); ok(S.last('boom').z < -10, 'Eine Rakete dicht über dem kleinen Kopf fliegt weiter', S.last('boom').z);
  const aim = (f, o) => { S.put(f, 0, 0); S.put(o, 0, -8); S.put(S.G.byId.get('b2'), 30, 30); const inp = { yaw: 0, pitch: Math.atan2(1.02 - f.view.eye, 8) }; S.G.mode.input(f, inp); return f.view.eye + 8 * Math.tan(inp.pitch); };
  ok(near(aim(S.b, S.me), 0.51, 0.01) && near(aim(S.me, S.b), 1.02, 0.001), 'Bots, die auf die Brust eines Großen zielen, treffen die des Zwergs. Deine Maus bleibt deine', aim(S.b, S.me).toFixed(2));
  ok(near(S.me.view.eye, M.eye * 0.5, 0.001) && near(S.b.view.eye, M.eye * 0.5, 0.001) && S.me.s.h === M.tall, 'Auch die Augen sitzen halb so hoch, sonst schießt man über die eigene Deckung. Die Kollision bleibt', S.me.view.eye);
}
/* ---- Ein Treffer reicht */
{
  const S = setup(['glas']), { me, b, G, all } = S, h = S.shoot({ d: 40 })[0];
  ok(h.dmg >= 100 && !b.alive && me.kills === 1, 'Eine einzige Gewehrkugel aus 40 m reicht', h.dmg);
  ok(me.w.ammo[0] === 0 && me.w.ammo[1] === 6, 'Danach ist das Magazin leer, die anderen Waffen sind geladen', me.w.ammo.join());
  S.run(1.7, { fire: false }); ok(me.w.ammo[0] === 32, 'Nachgeladen wird von allein');
  S.put(me, 0, 0); me.hp = 100; me.slot = 3; logic.refill(me); S.run(0.1, { pitch: -1.4, fire: true, fireTap: true });
  ok(me.alive && all('hit').some((x) => x.from === 'me' && x.to === 'me' && x.dmg < 40) && me.s.vy > 5, 'Die eigene Rakete tötet dich nicht', me.hp);
}
/* ---- Dauerhaken */
{
  const S = setup(['haken']), { me, put, all, run } = S;
  put(me, 0, 0); run(M.tick, { hookTap: true, hook: true, pitch: 0.12 }); const H = me.s.hook;
  ok(H && near(Math.hypot(H.x, H.y - M.eye, H.z), 58.4, 0.6) && all('hook') && !S.log.some(([t, d]) => t === 'move' && d.what === 'hookMiss'), 'Er hält an der Wand in 58 m Entfernung', H?.len.toFixed(1));
  run(0.5, { hook: true, pitch: 0.12 }); ok(speedOf(me.s) > 9, 'Und zieht', `${(speedOf(me.s) * 3.6).toFixed(0)} km/h`);
  run(0.25); ok(!me.s.hook && me.s.hookReady <= me.s.time, 'Kaum losgelassen, ist er wieder bereit');
  const O = setup(null, { rules: 'ffa' }); O.put(O.me, 0, 0); O.run(M.tick, { hookTap: true, hook: true, pitch: 0.12 }); ok(!O.me.s.hook, 'Ohne die Regel ist die Wand zu weit weg');
}
/* ---- Flipperautomat */
{
  const S = setup(['flipper']), O = setup(null, { rules: 'ffa' }), { me, b, G } = S, far = (X, slot, h = 1) => { X.shoot({ slot, d: 5, h }); X.run(0.6); return Math.hypot(X.b.s.x, X.b.s.z + 5); };
  ok(S.shoot()[0].dmg === 11 && O.shoot()[0].dmg === 21, 'Schaden halb');
  const a = far(S, 0), b1 = far(O, 0), c = far(S, 1), d = far(O, 1);
  ok(a > 0.5 && b1 < 0.1 && c > 5 && d < 1, 'Schon eine Kugel schubst, Schrot wirft einen meterweit', `Gewehr ${a.toFixed(1)} statt ${b1.toFixed(1)} m, Schrot ${c.toFixed(1)} statt ${d.toFixed(1)} m`);
  S.shoot(); S.put(b, 61, 0, -4.1); b.hitBy = 'me'; b.hitByT = G.time; me.flow.level = 0; S.run(0.1); const k = S.last('kill');
  ok(k?.from === 'me' && k.slot === -1 && k.tags.includes('edge') && k.points >= 200, 'Über die Kante gestoßen zählt doppelt', `${k?.points} Punkte, ${k?.tags.join()}`);
  O.shoot(); O.put(O.b, 61, 0, -4.1); O.b.hitBy = 'me'; O.b.hitByT = O.G.time; O.run(0.1); ok(!O.last('kill').tags.includes('edge'), 'Sonst bleibt es beim Kill');
}
/* ---- Raketenbetrieb */
{
  const S = setup(['raketen']), { me, G, put, run, log } = S;
  ok(G.fighters.every((f) => f.allow.join() === '3,4' && f.slot === 3) && !log.some(([t]) => t === 'switch'), 'Alle stehen gleich mit dem Raketenwerfer da');
  put(me, 0, 20); me.hp = 100; log.length = 0; run(0.1, { pitch: -1.4, fire: true, fireTap: true });
  ok(me.hp === 100 && me.s.vy > 5 && !S.all('hit').length, 'Die eigene Rakete wirft, tut aber nicht weh', `${me.s.vy.toFixed(0)} m/s nach oben`);
  log.length = 0; run(8, { pitch: 0.9, fire: true }); ok(S.all('shot').filter((e) => e.id === 'me').length >= 9 && !S.all('reload').length, 'Endlos Raketen ohne Nachladen', S.all('shot').length);
}
/* ---- Blutdurst */
{
  const S = setup(['durst']), { me, b, G, run } = S;
  run(10); ok(near(me.hp, 75, 1.5) && G.fighters.every((f) => f.alive), 'Das Leben läuft langsam ab', me.hp.toFixed(0));
  me.hp = 10; b.protect = 0; G.damage({ from: 'me', to: 'b1', dmg: 500, slot: 0 }); ok(me.hp === 100, 'Ein Kill füllt es ganz auf');
  run(50); ok(me.alive && me.hp === 1 && me.deaths === 0, 'Verdursten kann niemand, aber der nächste Treffer ist der letzte', me.hp);
  G.spawn(b); const e = G.byId.get('b2'); e.hp = 20; run(0.4); ok(e.errand?.must && Number.isFinite(e.errand.x) && !me.errand, 'Bots jagen den Nächsten, statt sich zu verstecken');
  G.mode.apply(['tempo']); ok(G.rules.regen === RULES.regen && G.rules.killHeal === RULES.killHeal && !e.errand, 'In der nächsten Runde heilt wieder alles wie sonst');
}
{
  // Unter 60 Leben weiß jeder, wo der Nächste ist: Bots laufen hin, dir zeigt es die Marke
  const S = setup(['durst']), { me, b, G, run, put } = S, c = G.byId.get('b2'), hud = () => G.mode.hud(me), at = () => G.fighters.find((f) => f.s === hud().at)?.id, tip = 'Der Pfeil zeigt dir den nächsten Gegner';
  run(2); put(me, 0, 0); put(b, 0, -20); put(c, 30, 0);
  me.hp = 60; ok(!hud().at && hud().text === 'Nur ein Kill füllt dein Leben auf', 'Mit 60 Leben zeigt dir keine Marke den Weg');
  me.hp = 59.5; ok(!hud().at, 'Auch nicht, solange im HUD noch 60 steht, sonst flackert sie online an der Grenze');
  me.hp = 59; ok(at() === 'b1' && hud().text === tip && hud().title === 'Sonderschicht: Blutdurst' && !hud().hot, 'Darunter zeigt sie den nächsten Gegner, der Titel bleibt', `${at()}, ${hud().text}`);
  put(b, 0, -33); ok(at() === 'b1', 'Wer nur wenig weiter weg ist, bleibt es'); put(b, 0, -36); ok(at() === 'b2', 'Erst wenn ein anderer deutlich näher ist, wechselt sie', at());
  // Zwei gleich weite, die um einen Meter pendeln: für dich und für einen Bot am selben Platz
  const jumps = (f, who) => { const seen = []; put(f, 0, 0); for (let i = 0; i < 12; i++) { G.fighters.filter((o) => o !== f).forEach((o, k) => put(o, k ? 20 : -20 - i % 2, 0)); G.fighters.forEach((o) => { o.hp = 40; }); run(0.31); seen.push(who()); } return seen.filter((x, i) => i && x !== seen[i - 1]).length; };
  const mine = jumps(me, at), his = jumps(b, () => Math.sign(b.errand.x)); ok(mine === 0 && his === 0 && b.errand && !me.errand, 'Zwischen zwei gleich weiten springt sie nicht hin und her, der Bot auch nicht', `${mine} und ${his} Wechsel`);
  put(me, 0, 0); put(b, 0, -20); put(c, 0, 30); me.hp = 40; G.damage({ from: 'b2', to: 'b1', dmg: 500, slot: 0 }); ok(!b.alive && at() === 'b2', 'Erledigt ihn ein anderer, zeigt sie sofort den Nächsten', at());
  G.damage({ from: 'me', to: 'b2', dmg: 500, slot: 0 }); ok(me.hp === 100 && !hud().at, 'Nach deinem Kill ist sie weg');
  G.spawn(b); G.mode.apply(['haken', 'durst']); run(M.tick * 2); me.hp = 40; ok(at() === 'b1' && hud().text === `Häng dich an alles. ${tip}`, 'Auch in der Doppelschicht', hud().text);
  me.protect = 0; G.damage({ from: 'b1', to: 'me', dmg: 500, slot: 0 }); ok(!me.alive && !hud().at, 'Wer tot ist, braucht keinen Weg');
  G.spawn(me); for (const t of TWISTS) if (t.id !== 'durst') { G.mode.apply([t.id]); run(M.tick * 2); me.hp = 20; if (hud().at || b.errand) ok(false, 'Hinweis in der falschen Regel', t.id); }
}
/* ---- Stempel: geschenkte zählen nicht */
ok(TWISTS.filter((t) => twistOf([t.id]).stamps).map((t) => t.id).join() === 'tempo,durst,zwerge' && !twistOf(['tempo', 'dick']).stamps, 'Stempel gibt es nur, wo die Regel sie nicht verschenkt');

/* ---- Bots auf einer echten Karte: Jede Regel muss laufen, auch allein und zu fünfzehnt */
{
  const map = buildMap(), world = new World(map.solids, map.water?.y), nav = openNav(map, world, await NAVS[map.id]?.()), table = [];
  const match = (ids, n, sec) => {
    const bus = createBus(), rng = dice(99), G = createGame({ map, world, bus, weapons: logic, rng, rules: 'sonder' }), bots = createBots({ map, world, rng: 5, weapons: logic.WEAPONS, nav }).listen(bus).prepare(); let kills = 0, alone = 0;
    for (let i = 0; i < n; i++) { const p = bots.add({ difficulty: 'normal' }); G.add({ id: p.id, name: p.name, kind: 'bot' }); }
    G.restart(0); G.mode.apply(ids); bus.on('kill', (e) => { if (e.from) kills++; else alone++; });
    while (G.time < sec) { G.tick(M.tick, bots.update(M.tick, G.fighters, G.time + M.tick)); G.smooth(1); }
    return { kills, alone, sane: G.fighters.every((f) => Number.isFinite(f.s.x + f.s.y + f.s.z + f.hp + f.pitch)) && !bots.errors.length };
  };
  for (const t of TWISTS) table.push([t.id, match([t.id], 7, 20)]);
  ok(table.every(([, r]) => r.kills >= 2 && r.alone <= 1 && r.sane), 'Sieben Bots kommen mit jeder Regel klar, 20 s lang', table.map(([id, r]) => `${id} ${r.kills}`).join(', '));
  ok([0, 1, 15].every((n) => match(['zwerge'], n, 3).sane && match(['durst'], n, 3).sane), 'Mit 0, 1 und 15 Bots');
}
console.log(bad ? `${bad} Fehler` : 'alles gut');
process.exit(bad ? 1 : 0);
