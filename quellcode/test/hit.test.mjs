// Trefferzonen: Kopf, runder Körper, Beine im Slide, weiche Übergänge und Schrägen. node test/hit.test.mjs
import { World, makeBrush } from '../js/world.js';
import { M, newState, step } from '../js/move.js';
import { HIT, settle, headOf, hitFighter, trace } from '../js/hit.js';

let bad = 0;
const ok = (n, c, t = '') => { if (!c) bad++; console.log(c ? 'ok    ' : 'FEHLER', n, t); };
const near = (a, b, d = 0.01) => Math.abs(a - b) <= d;
const inp = (o) => ({ f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, ...o });
// Balken von x = -w bis w mit dem Umriss side von der Seite gesehen: vier Ecken [z, y]
const bar = (w, ...side) => makeBrush([-w, w].flatMap((x) => side.map(([z, y]) => [x, y, z])), [[3, 2, 1, 0], [4, 5, 6, 7], ...[0, 1, 2, 3].map((i) => [i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4])], { foot: 'stone' });
const floor = bar(60, [60, 0], [-60, 0], [-60, -1], [60, -1]);
const man = (o = {}) => ({ id: 'a', alive: true, yaw: 0, pitch: 0, s: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, h: M.tall, ground: true, gx: 0, gy: 1, gz: 0, sliding: false, ...o } });
const aim = (f, from, to, grow = 0) => { const d = to.map((v, i) => v - from[i]), l = Math.hypot(...d); return hitFighter(f, ...from, ...d.map((v) => v / l), 300, grow); };

/* ---- Stehen */
{
  const f = man();
  ok('Kopf zählt als Kopf', aim(f, [0, 1.62, 9], [0, 1.62, 0])?.head === true);
  ok('Bauch zählt als Körper', aim(f, [0, 1, 9], [0, 1, 0])?.head === false);
  ok('Knapp daneben ist daneben', !aim(f, [HIT.bodyR + 0.02, 1, 9], [HIT.bodyR + 0.02, 1, 0]) && !aim(f, [0, 1.9, 9], [0, 1.9, 0]));
  let round = true;
  for (let a = 0; a < 6.28; a += 0.2) for (const [off, hit] of [[HIT.bodyR - 0.02, true], [HIT.bodyR + 0.02, false]]) {
    const x = Math.cos(a), z = Math.sin(a), px = -z * off, pz = x * off;
    if (!!aim(f, [x * 5 + px, 1, z * 5 + pz], [px, 1, pz]) !== hit) round = false;
  }
  ok('Körper ist aus jeder Richtung gleich breit', round);
  const up = aim(f, [0, 0.9, 1.0], [0, 1.6, 0.1]);
  ok('Schuss von unten ins Gesicht zählt als Kopf', up?.head === true);
  ok('Mündung steckt schon im Gegner', aim(f, [0, 1.62, 0.1], [0, 1.62, -5])?.t === 0 && aim(f, [0, 1, 0.2], [0, 1, -5])?.t === 0);
}

/* ---- Ducken und Slide gleiten 0,1 s lang */
{
  const f = man({ h: M.low, sliding: true, vz: -9 }); f.s.duck = 0; f.s.slip = 0; f.s.sag = 0;
  const y = [headOf(f).y]; for (let i = 0; i < 13; i++) { settle(f.s, M.tick); y.push(headOf(f).y); }
  let jump = 0; for (let i = 1; i < y.length; i++) jump = Math.max(jump, y[i - 1] - y[i]);
  ok('Kopf fährt weich herunter', near(y[0], HIT.headY) && near(y.at(-1), HIT.headLow) && jump < 0.1, `größter Schritt ${(jump * 100).toFixed(0)} cm`);
  f.s.h = M.tall; f.s.sliding = false; for (let i = 0; i < 6; i++) settle(f.s, M.tick);
  const mid = headOf(f).y; for (let i = 0; i < 9; i++) settle(f.s, M.tick);
  ok('Und wieder hoch', mid > 1 && mid < 1.5 && near(headOf(f).y, HIT.headY), mid.toFixed(2));
  ok('Ohne weiche Werte gilt die Haltung sofort', near(headOf(man({ h: M.low })).y, HIT.headLow));
}

/* ---- Beine im Slide: Schuss von der Seite, a = so weit vor der Mitte */
{
  const side = (f, a, y = 0.2) => aim(f, [5, y, -a], [0, y, -a]), slide = man({ h: M.low, sliding: true, vz: -9 }), duck = man({ h: M.low });
  ok('Beine im Slide sind treffbar', side(slide, 0.9) && !side(slide, 0.9).head);
  ok('Geduckt liegt dort nichts', !side(duck, 0.6));
  ok('Weiter vorn auch im Slide nicht', !side(slide, 1.1) && !side(slide, 0.8, 0.6) && !side(slide, -0.6));
  const back = man({ h: M.low, sliding: true, vz: 9 });
  ok('Rückwärts zeigen sie zum Blick', side(back, 0.9) && !side(back, -0.6));
  const right = man({ h: M.low, sliding: true, vx: 9 });
  ok('Zur Seite dahin, wo er hinrutscht', aim(right, [0.9, 0.2, 5], [0.9, 0.2, 0]) && !side(right, 0.6));
}

/* ---- Schrägen: Der Körper steht auf dem Boden unter seiner Mitte, nicht auf der Unterkante der Box */
{
  const deg = 30, h = 6 * Math.tan(deg / 57.2958);
  const W = new World([floor, bar(3, [-5, 0], [-11, h], [-20, h], [-20, 0]), bar(3, [20, 0.8], [15, 0.8], [15, 0], [20, 0])]); // Rampe nach vorn, oben eben, hinten eine Kiste
  const ground = (z) => (z > -5 ? (z > 15 && z < 20 ? 0.8 : 0) : z > -11 ? (-5 - z) / 6 * h : h);
  const stand = (z, look) => { const s = newState(0, ground(z) + 0.6, z); for (let i = 0; i < 128; i++) { step(s, inp(), M.tick, W); if (look) { s.gx = s.gz = 0; s.gy = 1; } settle(s, M.tick, W, look); } return s; };
  let worst = 0, blind = 0, most = 0;
  for (let z = -4; z > -12; z -= 0.2) for (const look of [false, true]) {
    const s = stand(z, look), off = Math.abs(s.y - s.sag - ground(s.z)); if (look) blind = Math.max(blind, off); else worst = Math.max(worst, off);
    most = Math.max(most, s.sag);
  }
  ok('Füße am Boden, auch am Anfang und oben an der Kante', worst < 0.02 && most > 0.2, `höchstens ${(worst * 100).toFixed(1)} cm daneben, Box bis ${(most * 100).toFixed(0)} cm darüber`);
  ok('Auch ohne bekannte Neigung (Netz, Wiederholung)', blind < 0.02, `${(blind * 100).toFixed(1)} cm`);
  const edge = stand(14.8), f = man(); ok('Über einer Kante bleibt er oben', near(edge.y, 0.8, 0.02) && edge.sag < 0.01, edge.sag.toFixed(3));
  f.s = stand(-8); ok('Kopfzone sitzt entsprechend tiefer', near(headOf(f).y, f.s.y - f.s.sag + HIT.headY) && aim(f, [0, headOf(f).y, 0], [0, headOf(f).y, f.s.z])?.head === true);
  for (let i = 0; i < 40; i++) step(f.s, inp({ jump: i < 2, jumpTap: i < 1 }), M.tick, W), settle(f.s, M.tick, W); ok('In der Luft wieder genau an der Box', !f.s.ground && f.s.sag === 0);
}

/* ---- trace: Wand, Schütze und Tote */
{
  const W = new World([floor, bar(3, [-4, 3], [-4.2, 3], [-4.2, 0], [-4, 0])]), f = man({ z: -3 }), g = { ...man({ z: -6 }), id: 'b' }, shot = (l) => trace(W, l, 'ich', 0, 1, 0, 0, 0, -1);
  ok('Der Vordere fängt den Schuss', shot([g, f]).fighter === f && near(shot([f]).t, 3 - HIT.bodyR));
  ok('Hinter der Wand ist man sicher', shot([g]).fighter === null && near(shot([g]).t, 4));
  f.alive = false; ok('Tote zählen nicht', shot([f]).fighter === null);
}
console.log(bad ? `\n${bad} Fehler` : '\nalles gut');
process.exit(bad ? 1 : 0);
