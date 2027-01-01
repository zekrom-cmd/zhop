// Strafe-Hilfe: zeigt sie wirklich das an, was die Physik macht? Aufruf: node test/strafe.test.mjs
import { M, newState, step, speedOf } from '../js/move.js';
import { strafeAt, createMeter, createStrafe, BEND, WILD } from '../js/strafe.js';
import { buildMap, LESSONS } from '../js/school.js';

let bad = 0;
const ok = (n, c, t = '') => { console.log(c ? 'ok  ' : 'FAIL', n, t); if (!c) bad++; };
const near = (a, b, e) => Math.abs(a - b) <= e;
// Leere Welt: nur Luft
const AIR = { solid: () => false, box: () => ({ t: 1, nx: 0, ny: 0, nz: 0, brush: null }), ray: () => ({ t: 99, brush: null }), sees: () => true, unstick() {} };
const fly = (v, dir = 0) => Object.assign(newState(0, 50, 0), { vx: -Math.sin(dir) * v, vz: -Math.cos(dir) * v, vy: 4, time: 5, leftT: 4.9, h: M.tall });
const inp = (r, yaw, f = 0) => ({ f, r, yaw, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false });

// Gegen die echte Physik: ein Tick, viele Winkel und Tempi
let worst = 0, n = 0;
for (const v of [6, 11, 16, 22, 30]) for (const r of [-1, 1]) for (let deg = -9; deg <= 9; deg += 0.75) {
  const dir = 0.7, yaw = dir - r * deg * Math.PI / 180, s = fly(v, dir), i = inp(r, yaw), A = strafeAt(s, i);
  step(s, i, M.tick, AIR);
  worst = Math.max(worst, Math.abs(speedOf(s) - v - A.gain)); n++;
}
ok('Vorhersage stimmt mit der Physik überein', worst < 0.0015, `größte Abweichung ${worst.toFixed(5)} m/s bei ${n} Fällen`);

for (const v of [8, 16, 28]) {
  let best = -9, at = 0; const s = fly(v);
  for (let d = -10; d < 10; d += 0.02) { const A = strafeAt(s, inp(1, -d * Math.PI / 180)); if (A.gain > best) { best = A.gain; at = A.p; } }
  const A = strafeAt(s, inp(1, 0));
  ok(`Mitte der Anzeige ist das Optimum bei ${v} m/s`, near(at, 0, 0.03) && near(best, A.max, 1e-4), `p = ${at.toFixed(3)}`);
}
const right = (d, r = 1) => strafeAt(fly(16), inp(r, -d * r * Math.PI / 180)).p;
ok('Weiter ziehen schiebt die Marke weiter', right(-3) < right(-1) && right(-1) < right(1) && right(1) < right(3));
ok('Für A und D gleich', near(right(1), right(1, -1), 1e-9));
ok('Am Rand gibt es nichts mehr', near(strafeAt(fly(16), inp(1, 3.78 * Math.PI / 180)).p, -1, 0.02) && strafeAt(fly(16), inp(1, 3.9 * Math.PI / 180)).gain === 0);

ok('Am Boden, am Haken, an der Wand und ohne Taste: nichts', [{ ground: true }, { hook: {} }, { run: {} }, { mantle: {} }, { surf: 1, surfT: 5 }].every((x) => !strafeAt(Object.assign(fly(16), x), inp(1, 0))) && !strafeAt(fly(16), inp(0, 0)) && !strafeAt(fly(1), inp(1, 0)));
ok('Mit W zusammen: Hinweis statt Marke', strafeAt(fly(16), inp(1, 0, 1)).w === true);

// Note pro Flug: wer im richtigen Tempo zieht, bekommt fast 100, wer die Maus stillhält, wenig
function flight(rate, r = 1, v = 14) {
  const m = createMeter(), s = fly(v); let yaw = 0, note = null;
  for (let i = 0; i < 90; i++) { yaw -= r * (rate || 0.88 * M.strafeAccel / speedOf(s)) * M.tick; // 0 = wie der Balken es will
    const x = inp(r, yaw); m.tick(s, x); step(s, x, M.tick, AIR); }
  s.ground = true; note = m.tick(s, inp(r, yaw)); return { note, v: speedOf(s) };
}
const slow = flight(0.4), good = flight(0), mad = flight(9);
ok('Note belohnt das richtige Tempo der Maus', good.note > 0.8 && slow.note < 0.5 && mad.note < 0.5, `langsam ${slow.note.toFixed(2)}, richtig ${good.note.toFixed(2)}, wild ${mad.note.toFixed(2)}`);
ok('Und bringt wirklich mehr Tempo', good.v > slow.v + 1 && good.v > mad.v + 1, `${slow.v.toFixed(1)} / ${good.v.toFixed(1)} / ${mad.v.toFixed(1)} m/s`);
const m = createMeter(), s = fly(14);
for (let i = 0; i < 90; i++) m.tick(s, inp(0, 0));
s.ground = true; ok('Ohne Strafen gibt es keine Note', m.tick(s, inp(0, 0)) === null);
for (let i = 0; i < 9; i++) { const q = fly(14); m.tick(q, inp(1, 0)); } s.ground = true; ok('Winzige Hüpfer auch nicht', m.tick(s, inp(1, 0)) === null);

// Station 2 der Fahrschule: Wer gleichmäßig durch die Kurve zieht, steht im neongelben Feld (p um 0), für beide Seiten
function bend(k, r = 1, v = 12) {
  const s = fly(v), P = [], m = createMeter(); let yaw = 0;
  for (let i = 0; i < 90; i++) { yaw -= r * k * speedOf(s) / BEND * M.tick; const x = inp(r, yaw), A = strafeAt(s, x, BEND); if (i > 30) P.push(A.p); m.tick(s, x, BEND); step(s, x, M.tick, AIR); }
  s.ground = true; return { p: P.reduce((a, b) => a + b, 0) / P.length, note: m.tick(s, inp(r, yaw), BEND) };
}
const [lazy, fit, fast] = [0.3, 1, 3].map((k) => bend(k));
ok('Fahrschule: Mausziehen genau wie die Kurve steht in der Mitte', near(fit.p, 0, 0.12) && lazy.p < -0.5 && fast.p / WILD > 0.6, `${lazy.p.toFixed(2)} / ${fit.p.toFixed(2)} / ${fast.p.toFixed(2)}`);
ok('Fahrschule: links wie rechts, und die Note passt dazu', near(bend(1, -1).p, fit.p, 1e-6) && fit.note > 0.85 && lazy.note < 0.5 && fast.note === 1, `${lazy.note.toFixed(2)} / ${fit.note.toFixed(2)} / ${fast.note.toFixed(2)}`);
const road = buildMap().solids.filter((b) => b.mat === 'asphalt' && b.verts?.length).map((b) => b.verts).flat();
ok('Fahrschule: Der Radius im Balken ist der auf der Karte', !road.length || (LESSONS[1].strafe && near(Math.max(...road.filter(([x, y, z]) => y === 0 && x > 60 && x < 70 && z < 17).map(([x, , z]) => Math.hypot(x - 48, z - 17))), BEND + 3, 0.05)));

// Der Balken entsteht, während das Spiel noch lädt. Bis zum ersten update() lag er mitten über dem Ladebild.
const node = () => ({ style: {}, appendChild: (k) => k }), first = []; globalThis.document = { body: { appendChild: (k) => { first.push(k); return k; } }, createElement: node };
createStrafe({ settings: {} }); ok('Beim Laden ist der Balken nicht zu sehen', first[0].id === 'strafe' && first[0].style.display === 'none');

console.log(bad ? `${bad} Fehler` : 'alles grün');
process.exit(bad ? 1 : 0);
