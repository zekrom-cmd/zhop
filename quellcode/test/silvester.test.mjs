// Silvester: Uhr, Countdown, Jahreszahl, Knalle. Nichts kommt doppelt, nichts bleibt hängen, und an jedem anderen Tag ist nichts da. Aufruf: node test/silvester.test.mjs
import { createBus } from '../js/bus.js';
import { World } from '../js/world.js';
import { THREE } from '../js/lib.js';
import { readFileSync } from 'node:fs';
import { createSilvester, clock, since, rate, DIGITS } from '../js/silvester.js';
import { LATE } from '../js/tour-card.js';
import { buildMap as buildNight } from '../js/night.js';
import { SKY, isSky } from '../modules/weapons/timing.js';
import { valid } from '../modules/weapons/check.js';

let bad = 0;
const ok = (c, t, x = '') => { if (!c) bad++; console.log(c ? 'ok    ' : 'FEHLER', t, x); };
console.error = (...a) => { bad++; console.log('FEHLER', 'Ausnahme in einem Ereignis:', ...a.map(String)); }; // js/bus.js schluckt sie sonst
const NIGHT = buildNight(), SITE = NIGHT.silvester ?? { sign: -1.45, from: 2.85, to: 6.1, far: 258, y: 102 }, HARBOUR = { id: 'nacht', silvester: SITE }, DAY = { id: 'kranplatz' };

// Ein Spiel ohne Bild. at = Uhrzeit, run rechnet Bild für Bild, wall stellt die Uhr weiter, ohne dass gerechnet wird (Pause, Tab im Hintergrund)
function setup(at, map = HARBOUR) {
  const bus = createBus(), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(), S = { bus, scene, camera, t: +new Date(at), log: [], ms: 0, n: 0 };
  camera.position.set(0, 1.6, 0);
  // Was js/scenery.js mitbringt: der Containerriese und die Lichter, die sich im Wasser spiegeln
  const far = new THREE.Group(); far.userData.ship = new THREE.Object3D(); far.userData.ship.position.set(120, -2, -170);
  S.ufer = new THREE.DataTexture(new Uint8Array(4096).fill(40), 1024, 1); const sea = new THREE.Object3D(); sea.material = { uniforms: { ufer: { value: S.ufer } } }; scene.add(far, sea);
  for (const type of ['year', 'call', 'sky']) bus.on(type, (d) => S.log.push({ type, t: S.t, ...d }));
  const show = S.show = createSilvester({ scene, bus, G: () => null, now: () => new Date(S.t) });
  show.setMap(map);
  S.run = (sec, dt = 1 / 60) => { for (let i = 0; i < Math.round(sec / dt); i++) { const t0 = performance.now(); show.update(dt, camera); S.ms += performance.now() - t0; S.n++; S.t += dt * 1000; } return S; };
  S.wall = (sec) => { S.t += sec * 1000; return S; };
  S.of = (type) => S.log.filter((d) => d.type === type);
  S.left = () => S.of('year').map((d) => d.left).join(' ');
  S.nets = () => { const m = []; scene.traverse((o) => { if (o.isMesh) m.push(o); }); return m; };
  // Welche Zahlen stehen gerade am Himmel? Zeile in der Formentabelle, 7 Formen zuerst
  S.signs = () => { const m = S.nets()[0]; if (!m) return ''; const a = m.geometry.attributes.a.data.array, now = m.material.uniforms.now.value, out = []; for (let i = 0; i < m.geometry.instanceCount; i++) { const o = i * 24, t = now - a[o + 3]; if (a[o + 11] >= 7 && t >= 0 && t < a[o + 5]) out.push([a[o + 2] < 0 ? 0 : 1, a[o], a[o + 11] - 7]); } return out.filter((s) => !s[0]).sort((p, q) => p[1] - q[1]).map((s) => s[2]).join(''); };
  return S;
}
const DAYTIME = '2026-12-31T12:00:00';

/* ---- Uhr */
ok(since(new Date('2026-12-31T16:59:59')) === null && since(new Date('2026-12-31T17:00:00')).t === -25200, 'Los geht es am 31.12. um 17 Uhr');
ok(since(new Date('2027-01-01T22:59:59')).year === 2027 && since(new Date('2027-01-01T23:00:00')) === null, 'Schluss ist am 1.1. um 23 Uhr');
ok(['2026-12-30T23:59:59', '2027-01-02T00:00:00', '2026-01-31T20:00:00', '2026-12-01T00:00:10', '2026-07-01T12:00:00'].every((d) => since(new Date(d)) === null), 'An anderen Tagen ist kein Silvester');
ok(since(new Date('2031-12-31T20:00:00')).year === 2032, 'Das Jahr kommt aus der Uhr');
{
  let real = 5e11; const now = clock('?map=nacht&jetzt=2026-12-31T23%3A59%3A30', () => real), a = +now(); real += 4000;
  ok(a === +new Date('2026-12-31T23:59:30') && now() - a === 4000, '?jetzt stellt die Uhr, und sie läuft weiter');
  ok(+clock('?map=nacht', () => real)() === real && +clock('?jetzt=quatsch', () => real)() === real, 'Ohne ?jetzt oder mit Unsinn gilt die echte Uhr');
}
{
  const r = Array.from({ length: 70 }, (_, i) => rate(-25200 + i * 359));
  ok(r.every((v, i) => !i || v > r[i - 1]) && r[0] < 0.4 && r.at(-1) > 0.9, 'Bis Mitternacht immer dichter', `${r[0].toFixed(2)} bis ${r.at(-1).toFixed(2)} pro Sekunde`);
  ok(rate(60) > 3 * rate(-60) && rate(3600) > 5 * rate(4 * 3600), 'Finale am dichtesten, nach 3 Uhr nur noch einzelne');
}

/* ---- Countdown */
{
  const S = setup('2026-12-31T23:59:40').run(35), y = S.of('year'), mid = +new Date('2027-01-01T00:00:00');
  ok(S.left() === '10 9 8 7 6 5 4 3 2 1 0', 'Von 10 bis 0, jede Zahl einmal', S.left());
  ok(y.every((d) => Math.abs(d.t - (mid - d.left * 1000)) < 18), 'Auf das Bild genau zur vollen Sekunde');
  const c = S.of('call'); ok(c.length === 1 && c[0].to === null && c[0].big === 'Frohes neues Jahr!' && Math.abs(c[0].t - mid) < 18, 'Eine Ansage, für alle, um Mitternacht');
}
for (const [at, want] of [['23:59:50.500', '10'], ['23:59:53.500', '7'], ['23:59:59.500', '1']]) { const S = setup(`2026-12-31T${at}`).run(0.1); ok(S.signs() === want && S.left() === want, `Um ${at.slice(0, 8)} steht die ${want} am Himmel`, S.signs()); }
{ const S = setup('2026-12-31T23:59:57').run(0.05); ok(S.left() === '3', 'Karte erst um 23:59:57 da: Es geht bei 3 los', S.left()); S.run(6); ok(S.left() === '3 2 1 0' && S.signs() === '2027', 'und danach steht 2027 da', S.signs()); S.run(12); ok(S.signs() === '', 'Nach gut 12 Sekunden ist die Jahreszahl weg'); }
{ // Das Menü schneidet den Himmel bei etwa 20 Grad ab (Kamera 9 m hoch, 280 m weg), dort stehen die Zahlen kleiner und tiefer
  const top = (menu, at) => { const S = setup(at); if (menu) S.camera.setViewOffset(1280, 720, -200, 0, 1280, 720); S.run(0.1); const a = S.nets()[0].geometry.attributes.a.data.array; let y = 0; for (let i = 0; i < 48; i++) if (a[i * 24 + 11] >= 7) y = Math.max(y, a[i * 24 + 1] + a[i * 24 + 4]); return Math.atan((y - 9) / 280) * 180 / Math.PI; };
  for (const at of ['2026-12-31T23:59:57', '2027-01-01T00:00:01']) ok(top(true, at) < 20 && top(false, at) > 24, 'Im Menü passen die Zahlen ganz ins Bild', `${top(true, at).toFixed(1)} statt ${top(false, at).toFixed(1)} Grad`);
}
{ const S = setup('2029-12-31T23:59:59').run(3); ok(S.signs() === '2030', 'Drei Jahre später steht 2030 da', S.signs()); }

/* ---- Tab im Hintergrund, Pause, Kartenwechsel */
{
  const S = setup('2026-12-31T23:59:30').run(5).wall(85).run(1); // zurück um 0:01:00
  ok(S.left() === '0' && S.of('call').length === 1 && S.signs() === '2027', 'Tab erst um 0:01 zurück: kein Countdown, aber Jahreszahl und Gruß', S.left());
  const n = S.of('sky').length; S.run(20); ok(S.of('sky').length - n > 40, 'und das Finale läuft weiter', S.of('sky').length - n);
  S.run(100); ok(S.of('year').length === 1 && S.of('call').length === 1, 'Beides nur einmal');
}
{ const S = setup('2026-12-31T23:59:54').run(1.2).wall(3).run(8); ok(S.left() === '6 5 2 1 0' || S.left() === '6 5 1 0', 'Drei Sekunden Pause mitten im Countdown: weiter mit der richtigen Zahl', S.left()); }
{ const S = setup('2026-12-31T23:50:00').run(1).wall(900).run(3); ok(S.left() === '' && S.of('call').length === 0 && S.signs() === '' && S.show.active, 'Tab erst um 0:05 zurück: Finale vorbei, nur noch Feuerwerk'); }
{
  const S = setup('2026-12-31T23:59:58').run(5); S.show.setMap(DAY); const n = S.log.length;
  ok(S.nets().length === 0 && !S.show.active, 'Andere Karte: nichts bleibt hängen'); S.run(2); ok(S.log.length === n, 'und nichts ist zu hören');
  S.show.setMap(HARBOUR); S.run(1); ok(S.signs() === '2027' && S.left() === '2 1 0' && S.of('call').length === 1, 'Zurück: Die Jahreszahl steht noch, die Ansage kommt nicht noch mal', S.left());
  S.run(6.8); ok(S.signs() === '', 'und sie geht zur selben Zeit aus wie bei allen');
  for (let i = 0; i < 5; i++) { S.show.setMap(DAY); S.show.setMap(HARBOUR); S.run(0.1); } ok(S.nets().length === 2, 'Nach fünf Wechseln immer noch zwei Netze', S.nets().length);
}
{ const S = setup('2026-12-31T23:59:55').run(2.02); S.wall(-0.06).run(5); ok(S.left() === '5 4 3 2 1 0', 'Uhr springt ein paar Millisekunden zurück: keine Zahl doppelt', S.left()); }
{ const S = setup('2026-12-31T23:59:58').run(4).wall(-4).run(5); ok(S.left() === '2 1 0' && S.of('call').length === 1 && S.signs() === '2027', 'Uhr wird um vier Sekunden berichtigt: keine Ansage doppelt, Jahreszahl steht', `${S.left()} | ${S.signs()}`); }
{ // Wer die Rechneruhr zum Ausprobieren zurückstellt, bekommt den Jahreswechsel noch mal ganz
  const S = setup('2027-01-01T00:02:20').run(2); ok(S.signs() === '2027' && S.left() === '0', 'Erst um 0:02:20 da: Die Jahreszahl steht trotzdem', `${S.left()} | ${S.signs()}`);
  S.t = +new Date('2026-12-31T23:59:57'); S.run(5); ok(S.left() === '0 3 2 1 0' && S.signs() === '2027' && S.of('call').length === 2, 'Uhr von Hand zurückgestellt: Countdown, Gruß und Jahreszahl kommen noch mal', `${S.left()} | ${S.signs()}`);
}
{ const S = setup('2026-12-31T23:59:58').run(4).wall(86400 * 364.99).run(1), n = S.of('year').length; S.t = +new Date('2027-12-31T23:59:59'); S.run(2); ok(S.of('year').length === n + 2 && S.signs() === '2028', 'Ein Jahr später noch mal von vorn', S.signs()); }

/* ---- An jedem anderen Tag kostet es nichts */
{
  const S = setup(DAYTIME).run(30); ok(S.nets().length === 0 && S.log.length === 0 && !S.show.active, 'Mittags: kein Netz, kein Ereignis');
  let asked = 0; const quiet = createSilvester({ scene: S.scene, bus: S.bus, now: () => { asked++; return new Date(DAYTIME); } }); quiet.setMap(HARBOUR); for (let i = 0; i < 600; i++) quiet.update(1 / 60, S.camera); ok(asked <= 11, 'Auf die Uhr schaut es dann nur einmal pro Sekunde', asked);
  asked = 0; quiet.setMap(DAY); for (let i = 0; i < 600; i++) quiet.update(1 / 60, S.camera); ok(asked === 0, 'und auf anderen Karten nie');
  const E = setup('2026-12-31T16:59:50').run(100); ok(E.show.active && E.of('sky').length > 0 && E.of('sky')[0].t >= +new Date('2026-12-31T17:00:00'), 'Wer um 17 Uhr schon spielt, sieht die erste Rakete');
  const Z = setup('2027-01-01T22:59:30').run(40); ok(!Z.show.active && Z.nets().length === 0, 'Um 23 Uhr am 1.1. räumt es sich weg');
}

/* ---- Knalle */
{
  const S = setup('2026-12-31T23:59:58').run(182), k = S.of('sky');
  ok(k.every((d, i) => i < 6 || d.t - k[i - 6].t >= 999), 'Höchstens sechs Knalle pro Sekunde', `${k.length} in drei Minuten`);
  ok(k.length > 500, 'Drei Minuten lang ist etwas los');
  ok(k.every((d) => Math.abs(d.wait * 340 - Math.hypot(d.x, d.y - 1.6, d.z)) < 1e-6 && typeof d.big === 'boolean' && Number.isInteger(d.n)), 'Der Schall kommt nach Entfernung', `${Math.min(...k.map((d) => d.wait)).toFixed(2)} bis ${Math.max(...k.map((d) => d.wait)).toFixed(2)} s`);
  ok(new Set(k.map((d) => d.n)).size === k.length, 'Jeder Knall hat seine eigene Nummer'); ok(k.some((d) => d.big) && k.some((d) => !d.big), 'Große und kleine');
  const far = k.map((d) => Math.hypot(d.x, d.z)); ok(Math.min(...far) >= 150 && Math.max(...far) <= 450, 'Alles 150 bis 450 m weg', `${Math.min(...far).toFixed(0)} bis ${Math.max(...far).toFixed(0)} m`);
  ok(k.filter((d) => d.z < 60).length > k.length * 0.6, 'Das meiste über der Skyline');
  ok(k.every((d) => Math.atan2(d.y, Math.hypot(d.x, d.z)) > 0.18), 'Jede Schale platzt über den Dächern'); ok(new Set(k.map((d) => d.form)).size === 7, 'Sieben Formen', [...new Set(k.map((d) => d.form))].join(', '));
  const nets = S.nets(), one = nets[0].geometry, points = one.attributes.position.count / 4;
  ok(nets.length === 2 && points * 48 <= 6000, 'Zwei Zeichenaufrufe, höchstens 6000 Punkte', points * 48);
  ok(S.ms / S.n < 0.2, 'Finale: unter 0,2 ms Rechenzeit pro Bild', `${(S.ms / S.n * 1000).toFixed(1)} µs`);
  ok([...one.attributes.a.data.array].every(Number.isFinite), 'Keine kaputten Zahlen');
  ok(k.some((d) => d.z === -170), 'Ein paar steigen vom Containerriesen auf', k.filter((d) => d.z === -170).length);
  const lit = [...S.ufer.image.data].filter((v) => v !== 40).length; S.show.setMap(DAY); ok(lit > 200 && S.ufer.image.data.every((v) => v === 40), 'Schein auf dem Wasser, der mit dem Feuerwerk wieder verschwindet', lit);
  const one2 = setup('2026-12-31T21:00:00').run(60).of('sky').map((d) => `${d.x} ${d.y}`), two = setup('2026-12-31T21:00:00', { ...HARBOUR }).run(60).of('sky').map((d) => `${d.x} ${d.y}`); ok(one2.length > 5 && one2.join() === two.join(), 'Zwei Leute sehen zur selben Zeit dasselbe Feuerwerk', one2.length);
}

/* ---- Neujahrslauf: Raketen im Ziel (map.salute) */
{
  const S = (salute, yaw = 0) => { const S = setup(DAYTIME, { id: 'tour', ...(salute ? { salute } : {}) }); S.shots = []; S.bus.on('boom', (d) => S.shots.push({ ...d, t: S.t, kind: SKY.types[d.n % SKY.types.length].id })); S.camera.rotation.y = yaw; S.camera.updateMatrixWorld(); S.go = (what) => { S.bus.emit('course', { what, n: 9, of: 9, time: 40 }); return S; }; return S; };
  const A = S(2027, 2.2).go('start').run(20), early = A.shots.length, t0 = A.t; A.go('finish').run(60); const k = A.shots, kinds = k.map((d) => d.kind);
  ok(!early && k.length === 7 && k.at(-1).t - t0 < 6000 && k.every((d, i) => !i || d.t - k[i - 1].t > 500), 'Im Ziel steigen sieben Raketen in sechs Sekunden, danach ist Ruhe', k.map((d) => ((d.t - t0) / 1000).toFixed(1)).join(' '));
  ok(k.every((d) => isSky(d) && valid('boom', d) && d.replay) && new Set(k.map((d) => d.n)).size === 7, 'Es sind Himmelsraketen wie auf dem Treppchen, keine Einschläge');
  const at = k.map((d) => { const x = d.x, z = d.z, l = Math.hypot(x, z), turn = Math.atan2(-x, -z) - 2.2; return [l, Math.atan2(Math.sin(turn), Math.cos(turn)), d.y]; });
  ok(at.every(([l, a, y]) => l > 40 && Math.abs(a) < 0.8 && y > 15), 'Sie platzen vor den Augen am Himmel, weit genug weg', at.map(([, a]) => a.toFixed(1)).join(' '));
  ok(kinds.filter((n) => n === 'jahr').length === 1 && !S(2028).go('finish').run(10).shots.some((d) => d.kind === 'jahr'), 'Die Jahreszahl 2027 kommt einmal, und nur 2027', kinds.join(', '));
  const [least, most] = [...readFileSync(new URL('../modules/weapons/fx/boom.js', import.meta.url), 'utf8').matchAll(/ digit: \{[^}]*life: \[([\d.]+), ([\d.]+)\]/g)].at(-1).slice(1).map(Number), up = (k[0].t - t0) / 1000 + SKY.rise;
  ok(kinds[0] === 'jahr' && LATE >= up + least && LATE < up + most + 0.5, 'Schmal schwebt der Lieferschein erst ein, wenn die Jahreszahl verglüht, und nicht viel später', `${LATE} s, sie steht bis ${(up + least).toFixed(2)} bis ${(up + most).toFixed(2)} s`);
  ok(A.nets().length === 0 && !A.show.active && A.log.length === 0, 'Das Nachtfeuerwerk bleibt dabei aus');
  ok(A.go('finish').run(10).shots.length === 14, 'Wer noch mal ankommt, bekommt sie noch mal'); ok(S(0).go('finish').run(10).shots.length === 0, 'An anderen Tagen steigt im Ziel nichts');
  const cut = (fn) => { const Q = S(2027).go('finish').run(1.5), n = Q.shots.length; fn(Q); Q.run(10); return Q.shots.length - n; };
  ok(cut((Q) => Q.go('restart')) === 0 && cut((Q) => Q.bus.emit('match', { phase: 'play' })) === 0 && cut((Q) => Q.show.setMap(DAY)) === 0, 'Neuer Lauf, Menü oder andere Karte: Schluss damit'); ok(cut((Q) => Q.go('fall')) === 5, 'Ein Sturz hinter dem Ziel stört nicht');
  globalThis.document = { body: { classList: { contains: () => false } } }; ok(cut(() => {}) === 0, 'In der Pause steigt nichts'); delete globalThis.document;
}

/* ---- Zahlen */
ok(DIGITS.length === 10 && DIGITS.every((p) => p.flat().every(([x, y]) => Math.abs(x) <= 0.75 && Math.abs(y) <= 1.02) && Math.max(...p.flat().map((q) => q[1])) > 0.95 && Math.min(...p.flat().map((q) => q[1])) < -0.95), 'Alle zehn Ziffern sind gleich hoch und passen nebeneinander');
{
  const W = new World(NIGHT.solids, NIGHT.water?.y), eyes = NIGHT.spawns.map((s) => [s.x, s.y + 1.6, s.z]);
  for (let x = -58; x <= 72; x += 5) for (let z = -32; z <= 32; z += 5) { const H = W.ray(x, 40, z, 0, -1, 0, 60); if (H.brush && H.ny > 0.7) eyes.push([x, 40 - H.t + 1.6, z]); }
  const sees = ([ex, ey, ez], turn) => { let n = 0; for (const u of [-105, -63, -21, 21, 63, 105]) for (const v of [-34, 0, 34]) { const x = Math.cos(turn) * SITE.far - Math.sin(turn) * u - ex, y = SITE.y + v - ey, z = Math.sin(turn) * SITE.far + Math.cos(turn) * u - ez, l = Math.hypot(x, y, z); if (!W.ray(ex, ey, ez, x / l, y / l, z / l, l).brush) n++; } return n / 18; };
  const good = eyes.filter((e) => Math.max(sees(e, SITE.sign), sees(e, SITE.sign + Math.PI)) > 0.6).length / eyes.length;
  ok(good > 0.8, 'Von vier Fünfteln der Karte ist eine der beiden Zahlen gut zu lesen', `${Math.round(good * 100)} %`);
}
console.log(bad ? `\n${bad} Fehler` : '\nalles gut');
process.exit(bad ? 1 : 0);
