// Fahrschule: Ist jede Station zu schaffen, aus vollem Lauf und nach einem Sturz aus dem Stand? Und passt die gespeicherte Vorführung noch zur Karte?
// Aufruf: node test/school.test.mjs. Schlägt er nach einer Änderung an Karte oder Movement an: node tools/school.mjs
import { drive } from '../tools/school.mjs';
import { LESSONS, buildMap } from '../js/school.js';
import { unpack, pose, newGhost } from '../js/ghost.js';
import { World } from '../js/world.js';
import { createBus } from '../js/bus.js';
import { createGame } from '../js/game.js';
import { M, speedOf } from '../js/move.js';
import { clamp, wrap } from '../js/math.js';
import * as logic from '../modules/weapons/logic.js';

let bad = 0;
const ok = (n, c, t = '') => { console.log(c ? 'ok  ' : 'FAIL', n, t); if (!c) bad++; };
const map = buildMap(), C = map.course;
ok('Neun Stationen, neun Texte', C.checkpoints.length + 1 === LESSONS.length && LESSONS.every((l) => l.id && l.title && l.text));
const all = drive();
ok('Ganzer Kurs in einem Rutsch', all.done !== null && all.falls === 0 && all.done < 40, all.done ? `${all.done.toFixed(2)} s` : all.log.slice(-2).join(' | '));
for (let n = 0; n < LESSONS.length; n++) {
  const r = drive({ from: n, limit: 14 });
  ok(`${n + 1} ${LESSONS[n].title} aus dem Stand`, r.done !== null && !r.falls, r.done !== null ? `${r.G.time.toFixed(1)} s` : r.log.slice(-2).join(' | '));
}
for (const [what, n] of [['perfect', 5], ['slide', 1], ['walljump', 3], ['wallrun', 1], ['hook', 1], ['surf', 1], ['skim', 1]]) ok(`Führt vor: ${what}`, all.tricks[what] >= n, String(all.tricks[what] ?? 0));

const { GHOST } = await import('../js/school.ghost.js').catch(() => ({}));
ok('Vorführung gespeichert', !!GHOST);
if (GHOST) {
  const tape = unpack(GHOST), f = newGhost(tape, 'r', 0), w = new World(map.solids, map.water.y), keys = atob(GHOST.keys);
  ok('Zu jeder Zeile die Tasten', keys.length === tape.D.length / 9, `${keys.length}`);
  ok('Marken für jeden Checkpoint', tape.marks.length === C.checkpoints.length);
  let worst = 0; for (const [i, t] of tape.marks.entries()) { pose(tape, t, f); const c = C.checkpoints[i]; worst = Math.max(worst, Math.hypot(f.s.x - c.x, f.s.z - c.z) - c.r); }
  ok('Läuft wirklich durch die Checkpoints', worst < 0.6, `${worst.toFixed(2)} m daneben`);
  // Eine Taste je Kurve und keine blinkende Leertaste, wo „halten“ steht. mark = von Checkpoint n bis zum nächsten
  const at = [0, ...tape.marks, tape.time], turns = (n, bit, from = 0) => { let c = 0; for (let i = Math.ceil((at[n] + from) * 30) + 1; i < at[n + 1] * 30; i++) if ((keys.charCodeAt(i) ^ keys.charCodeAt(i - 1)) & bit) c++; return c; };
  ok('Strafen: einmal D, einmal A, dazwischen kein W', turns(1, 2) + turns(1, 8) === 3 && turns(1, 1) <= 2, `A ${turns(1, 2)}, D ${turns(1, 8)}, W ${turns(1, 1)} Wechsel`);
  ok('Hüpfen und Flitschen: Leertaste gehalten', turns(0, 16) === 1 && turns(7, 16) <= 3, `${turns(0, 16)} und ${turns(7, 16)} Wechsel`);
  let far = 0; for (let i = Math.ceil(at[3] * 30); i < at[4] * 30; i++) if (tape.D[i * 9 + 1] < 300) far = Math.max(far, 2000 - tape.D[i * 9 + 2]);
  ok('Walljump: kein Umweg bis ans Ende des Schachts', far < 100, `${(far / 100).toFixed(1)} m zu weit`);
  let stuck = 0; for (let t = 0; t < tape.time; t += 0.05) { pose(tape, t, f); if (w.solid(f.s.x, f.s.y + 0.12, f.s.z, 0.25, 0.8)) stuck++; }
  ok('Steckt nirgends in einer Wand', stuck === 0, `${stuck}`);
}
/* ------------------------------ Was ein Anfänger macht, der nur den Text kennt */
const world = new World(map.solids, map.water.y), WE = Math.PI / 2;
function novice(n, brain, { limit = 14, at = null } = {}) {
  const bus = createBus(), G = createGame({ map, world, bus, weapons: logic, rules: 'ffa', rng: () => 0.5 }), me = G.add({ id: 'me', name: 'Neu', kind: 'me', skin: 0 });
  G.restart(0);
  const spot = n ? C.checkpoints[n - 1].back ?? C.checkpoints[n - 1] : C.start, m = { yaw: spot.yaw, pitch: -0.05, jump: false, hook: false }; let end = null;
  G.spawn(me, { ...spot, ...at, y: (at?.y ?? spot.y) + 0.05, fixed: true });
  if (n) me.course = { n, t0: 0, best: null, home: false, at: spot };
  bus.on('course', (d) => { if (d.what === 'checkpoint' || d.what === 'finish') end ??= 'geschafft'; if (d.what === 'slow' && !d.min) end ??= 'erst surfen'; if (d.what === 'fall') end ??= 'zurück'; });
  while (!end && G.time < limit) {
    const i = { f: 0, r: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };
    brain(i, me.s, m, G.time);
    i.jumpTap = i.jump && !m.jump; m.jump = i.jump; i.hookTap = i.hook && !m.hook; m.hook = i.hook; i.yaw = m.yaw; i.pitch = m.pitch;
    G.tick(M.tick, new Map([['me', i]]));
  }
  return end ?? 'hängt fest';
}
const to = (s, x, z) => Math.atan2(s.x - x, s.z - z), count = (list, what) => list.filter((x) => x === what).length;
{
  // Station 2: Blick der Straße nach, in der Luft nur D, dann A, Leertaste bei der Landung mit bis zu 60 ms Fehler
  const road = (s) => { const a = s.z < 17 && s.x < 66 ? Math.atan2(s.z - 17, s.x - 48) + 0.28 : 0; if (s.x < 43.5) return [s.x + 4.7, 0]; if (s.z < 17 && a < 0) return [48 + Math.cos(a) * 17, 17 + Math.sin(a) * 17]; const b = s.z < 17 ? Math.PI - a : Math.atan2(s.z - 17, s.x - 82) - 0.28; return b > WE && s.x < 82 ? [82 + Math.cos(b) * 17, 17 + Math.sin(b) * 17] : [Math.max(s.x, 82) + 4.7, 34]; };
  const go = (late) => novice(1, (i, s, m, t) => {
    const goal = to(s, ...road(s)); m.yaw += clamp(wrap(goal - m.yaw) * 14, -7, 7) * M.tick;
    if (s.x < 46 || s.ground) i.f = 1; else i.r = s.z < 17 ? 1 : -1;
    const soon = late < 0 ? !s.ground && s.vy < 0 && s.y < -s.vy * -late : s.ground && t - (m.land ??= t) >= late; if (!s.ground) m.land = null;
    if ((soon || (s.ground && s.x < 41)) && t - (m.tap ?? -9) > 0.3) m.tap = t;
    i.jump = t - (m.tap ?? -9) < 0.08;
  });
  const list = [-0.06, -0.03, 0, 0.03, 0.06].map(go);
  ok('Strafen: Wer dem Text folgt, kommt aus dem Stand am Blitzer vorbei', count(list, 'geschafft') === 5, list.join(', '));
  // Der einfache Weg aus dem Extratipp: genau die Tasten halten, die dort stehen, sonst nur die Maus. late = so alt ist das Bild, auf das er reagiert, jerk = alle paar Zehntel ein Ruck, err = so weit daneben
  const held = [...LESSONS[1].help.split('.')[0].matchAll(/\{(\w+)\}/g)].map((x) => x[1]);
  const easy = [[0, 0, 0], [0.15, 0, 0], [0, 0.2, 0.08], [0.15, 0.2, 0.08], [0.15, 0.3, 0.1]].map(([late, jerk, err]) => novice(1, (i, s, m, t) => {
    const was = m.was ??= [], p = was[Math.max(0, was.push({ x: s.x, z: s.z }) - 1 - Math.round(late / M.tick))];
    if (t >= (m.next ?? 0)) { m.next = t + jerk; m.err = m.err === err ? -err : err; m.goal = to(p, ...road(p)) + m.err; }
    if (t > m.next - jerk + 0.07) return void hold(i); m.yaw += clamp(wrap(m.goal - m.yaw) * 30, -8, 8) * M.tick; hold(i);
  }));
  function hold(i) { i.f = +held.includes('forward'); i.jump = held.includes('jump'); i.slide = held.includes('slide'); }
  ok('Strafen: Der einfache Weg aus dem Extratipp klappt auch ruckelig und mit 0,15 s Verzug', count(easy, 'geschafft') === 5, `${held.join('+')}: ${easy.join(', ')}`);
}
{
  // Station 4: Wer aus dem Slide herüberspringt, guckt nach Osten aufs Meer. Dort muss etwas nach links zu den Wänden zeigen, am Boden und auf Augenhöhe
  const white = map.decor.filter((b) => b.thin && b.mat === 'paint' && b.col === 0xeef0ea), eye = { x: 121, y: 3, z: 34 }, tip = (b) => Math.min(...b.verts.map((v) => v[2])), wide = (b, k) => b.max[k] - b.min[k];
  const seen = white.filter((b) => b.faces.length === 5 && b.min[0] > 123 && b.min[2] > 28 && Math.abs((b.min[2] + b.max[2]) / 2 - eye.z) < (b.min[0] - eye.x) * 0.9 && b.verts.filter((v) => v[2] < tip(b) + 0.01).length === 2);
  ok('Walljump: Zwei Pfeile zeigen nach links zu den Wänden, am Boden und auf dem Schild voraus', seen.some((b) => wide(b, 1) < 0.02) && seen.some((b) => wide(b, 0) < 0.03 && b.min[1] > 1), `${seen.length}`);
  // Ob er anhält und wo er abspringt, sagt ihm die Tafel. Nur mit A treibt man in der Luft kaum zur Seite: Wer mitten im Schacht springt, landet, bevor er an der Wand ist
  const say = LESSONS[3].text, halt = /^Halt .* an\./.test(say), walk = /an die linke Wand, spring hoch/.test(say); let hit = 0;
  const climb = (late, off) => novice(3, (i, s, m, t) => { // late = Verzug an der Wand, off = so schräg guckt er
    m.yaw = off;
    if (!m.in) { i.f = 1; m.in = s.z < 25.6; return; }
    if (halt && !m.go) { m.go = speedOf(s) < 0.5; return; }
    if (m.n === 1 && !m.hit && s.jumpWallT > 0) m.hit = ++hit;
    if (m.top || s.y > 5.2) { i.f = 1; m.top = !(s.ground && s.y < 1); return; }
    if (s.ground) { m.side = -1; m.at = null; if ((!walk || s.x < 126.9) && t - (m.tap ?? -9) > 0.35) { m.tap = t; m.n = (m.n ?? 0) + 1; if (walk) m.at = t + 0.3; } } else {
      if ((s.x - 128.5) * m.side > 1.6) m.at ??= t + late;
      if (m.at && t >= m.at) { m.tap = t; m.at = null; m.side = -m.side; }
    }
    i.r = m.side; i.jump = t - (m.tap ?? -9) < 0.08;
  }, { limit: 12 });
  const list = [0, 0.04, 0.08, 0.12].flatMap((late) => [-0.08, -0.03, 0.03, 0.08].map((off) => climb(late, off)));
  ok('Walljump: Wer der Tafel folgt, erwischt gleich beim ersten Mal die Wand', hit === list.length, `${hit} von ${list.length}`);
  ok('Walljump: Und kommt meistens hoch', count(list, 'geschafft') >= 12, `${count(list, 'geschafft')} von ${list.length}`);
}
{
  // Station 6: Bis das Fadenkreuz auf der Boje sitzt, vergeht mehr Zeit als der ganze Sprung hat. Wer erst in der Luft zielt, ist vorher unten. aimT = so lange braucht er dafür, err = so weit daneben
  const B = LESSONS[5].hook, order = /^Erst auf die rote Boje zielen, dann anlaufen/.test(LESSONS[5].text);
  const swing = (aimT, err, first) => novice(5, (i, s, m, t) => {
    if (!(m.hung ||= !!s.hook) && (first || m.tap !== undefined)) { // hängt er erst, guckt er geradeaus weiter
      const left = aimT - (t - (m.from ??= t)), k = Math.min(1, left > M.tick ? M.tick / left * 1.6 : M.tick / 0.08);
      m.yaw += wrap(to(s, B.x, B.z) + err - m.yaw) * k; m.pitch += (Math.atan2(B.y - s.y - M.eye, Math.hypot(s.x - B.x, s.z - B.z)) + err - m.pitch) * k;
    }
    const sits = t - (m.from ?? 99) >= aimT; i.f = +(!first || sits);
    if (s.ground && s.x < 124.2 && i.f) m.tap ??= t; i.jump = t - (m.tap ?? -9) < 0.12;
    m.off ||= s.x < B.x - 0.5; i.hook = sits && t - (m.tap ?? 99) > 0.2 && !m.off;
  });
  const try12 = (first) => [0.4, 0.6, 0.8, 1].flatMap((aimT) => [-0.04, 0, 0.04].map((err) => swing(aimT, err, first)));
  const list = try12(order), late = try12(false);
  ok('Greifhaken: So wie es auf der Tafel steht, klappt es', count(list, 'geschafft') >= 11, `${count(list, 'geschafft')} von ${list.length}, erst in der Luft gezielt ${count(late, 'geschafft')}`);
}
{
  // Station 7: oben auf dem First oder unten am Rand entlanglaufen darf nicht gehen, surfen wie im Text schon
  const cheat = [0, 0.3, -0.3, 0.8, -0.8, 2].flatMap((dz) => [0, 1].flatMap((hop) => [0, 0.3].map((pull) => novice(6, (i, s, m) => { i.f = 1; i.jump = !!hop || (s.ground && s.x < 74.8); m.yaw = WE + clamp((s.z + 18) * -pull, -0.4, 0.4); }, { at: { z: -18 + dz } }))));
  ok('Surfen: Oben entlanglaufen geht nicht mehr', count(cheat, 'geschafft') === 0, `${count(cheat, 'geschafft')} von ${cheat.length} kommen durch, ${count(cheat, 'hängt fest')} hängen fest`);
  const surf = [-4, -2, 0, 2, 4, 6].flatMap((deg) => [-15.4, -14.8, -14.2, -13.5].map((z) => novice(6, (i, s, m) => { if (s.surf > 0.02) m.on = true; m.yaw = m.on ? WE - deg / 57.3 : WE; if (m.on) i.r = 1; else i.f = 1; i.jump = s.ground && s.x < 75.2; }, { at: { z } })));
  // Mit W und gehaltener Leertaste rutscht man das Dach fast so lange hinunter, wie andere surfen, lernt aber nichts
  const slip = [-15.4, -14.8, -14.2].flatMap((z) => [79, 78.2, 77.4].map((x) => novice(6, (i, s, m) => { i.f = 1; i.jump = true; m.yaw = s.x < 34 ? to(s, 22, -18) : WE; }, { at: { x, z } })));
  ok('Surfen: Nur W und Leertaste reicht nicht', count(slip, 'geschafft') === 0 && count(slip, 'erst surfen') > 5, slip.join(', '));
  // Zwischendurch einmal vom Dach abgesprungen und wieder drauf, oder von dort gleich weiter: Wer drüben ankommt, hat es geschafft
  const leap = [0.2, 0.35, 0.5, 0.8, 1.2].flatMap((wait) => [-2, 2].flatMap((deg) => [-15.4, -14.8, -14.2].flatMap((z) => [0, 1].map((back) => novice(6, (i, s, m, t) => {
    if (s.surf > 0.02) m.on ??= t;
    m.yaw = m.on ? WE - deg / 57.3 : WE; if (m.on) i.r = 1; else i.f = 1; i.jump = s.ground && s.x < 75.2;
    if (!m.on || t - m.on < wait) return;
    m.tap ??= t; if (t - m.tap < 0.08) { i.jump = true; return; }
    if (!back || s.x < 33) { i.f = 1; i.r = 0; m.yaw = to(s, 24, -18); } else if (!s.surf) { i.f = 1; m.yaw = to(s, s.x - 8, -16); }
  }, { at: { z } })))));
  ok('Surfen: Ein Absprung zwischendurch ist erlaubt', count(leap, 'erst surfen') === 0 && count(leap, 'geschafft') > leap.length / 2, `${count(leap, 'geschafft')} von ${leap.length} kommen an, ${count(leap, 'erst surfen')} zurückgeschickt`);
  ok('Surfen: So wie es auf der Tafel steht, klappt es', count(surf, 'geschafft') >= surf.length * 0.9, `${count(surf, 'geschafft')} von ${surf.length}`);
}
{
  // Türkis ist der Fahrlehrer: Auf einem türkisen oder weißen Dach sieht man nicht, was er vormacht. Rot minus Blau, je mehr, desto wärmer
  const roof = [...map.solids, ...map.decor].filter((b) => b.mat === 'sheet' && b.min[1] < 0).map((b) => (b.col >> 16) - (b.col & 255));
  ok('Surfen: Der Fahrlehrer hebt sich vom Dach ab', roof.length === 5 && Math.min(...roof) > 60, roof.join(', '));
}
{
  // Sackgassen: Was unten auf festem Boden landet, muss zurück an die Station
  const spots = [[4, 128.5, 0, -12], [4, 124, 0, 2.6 + 1], [5, 133, 0, -11.4], [5, 74.2, 0, -11.4], [5, 106, 0.4, -6], [5, 91, 0, -24.6]].map(([n, x, y, z]) => novice(n, () => {}, { limit: 1.5, at: { x, y, z } }));
  ok('Wallrun und Greifhaken: Wer unten landet, darf gleich noch mal', count(spots, 'zurück') === spots.length, spots.join(', '));
}
{
  // Alles, was man an einer Station lesen soll, liegt vom Rückkehrpunkt aus im Bild: nicht hinter der Tafel links, nicht hinter der Zange rechts
  const tag = (n) => map.labels.find((l) => l.text === String(n + 1) || l.text.startsWith(`${n + 1}  `)), out = [];
  for (let n = 0; n < LESSONS.length; n++) {
    const p = n ? C.checkpoints[n - 1].back ?? C.checkpoints[n - 1] : C.start, l = tag(n), dx = l.x - p.x, dz = l.z - p.z, ahead = -dx * Math.sin(p.yaw) - dz * Math.cos(p.yaw), side = (dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) / ahead, up = (l.y + l.h / 2 - p.y - M.eye) / ahead;
    const front = -(dx * Math.sin(l.yaw / 57.2958) + dz * Math.cos(l.yaw / 57.2958)) / Math.hypot(dx, dz);
    if (!(ahead > 2 && side > -0.6 && side < 0.2 && up < 0.62 && front > 0.5)) out.push(`${n + 1}: ${side.toFixed(2)} / ${up.toFixed(2)} / ${front.toFixed(2)}`);
  }
  ok('Jedes Schild steht von der Station aus im Bild', !out.length, out.join(', '));
  // Erst auf die Boje zielen geht nur, wenn man sie sieht: auf dem ganzen Anlauf, egal wo auf der Plattform man losläuft. Die Scheibe ist etwas breiter als ihre Zahl
  const B = LESSONS[5].hook, six = tag(5), wide = six.w / 1.5; let hid = 0;
  for (let x0 = 126; x0 <= 130; x0 += 1) for (let z0 = -23; z0 <= -13; z0 += 0.5) for (let x = x0; x > 124.6; x -= 0.2) {
    const z = z0 + (B.z - z0) * (x0 - x) / (x0 - B.x), y = six.y, eye = C.checkpoints[4].back.y + M.eye, q = (x - six.x) / (x - B.x);
    if ([[-1.2, 0], [0, -1.5], [0, 0], [0, 1.5]].some(([up, off]) => Math.hypot(eye + (B.y + up - eye) * q - y, z + (B.z + off - z) * q - six.z) < wide)) hid++;
  }
  ok('Das Schild an Station 6 verdeckt die Boje nirgends', hid === 0, `${hid} Stellen`);
  const s46 = map.labels.find((l) => l.text === '46'), a = s46.yaw / 57.2958;
  ok('Das Schild 46 zeigt zur Straße', [[65.3, 20], [67, 25], [70, 29]].every(([x, z]) => ((x - s46.x) * Math.sin(a) + (z - s46.z) * Math.cos(a)) / Math.hypot(x - s46.x, z - s46.z) > 0.6));
  const top = map.decor.filter((b) => b.thin && b.max[1] - b.min[1] < 0.02 && b.verts.length === 8), over = (p, q) => Math.min(p.max[0], q.max[0]) - Math.max(p.min[0], q.min[0]) > 0.01 && Math.min(p.max[2], q.max[2]) - Math.max(p.min[2], q.min[2]) > 0.01;
  const flat = top.filter((b) => b.verts.every((v) => [b.min[0], b.max[0]].includes(v[0]) && [b.min[2], b.max[2]].includes(v[2])));
  let twice = 0; for (const [i, p] of flat.entries()) for (const q of flat.slice(i + 1)) if (Math.abs(p.max[1] - q.max[1]) < 0.004 && over(p, q)) twice++;
  ok('Keine zwei Streifen auf gleicher Höhe übereinander', flat.length > 50 && twice === 0, `${twice} von ${flat.length}`);
}
console.log(bad ? `${bad} Fehler` : 'alles grün');
process.exit(bad ? 1 : 0);
