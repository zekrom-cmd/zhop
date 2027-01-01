// Blitzer: Wer wird geblitzt, wann gibt es ein Foto, und räumt er hinterher auf? Aufruf: node test/radar.test.mjs
import { THREE } from '../js/lib.js';
import { createBus } from '../js/bus.js';
import { createRadar } from '../js/radar.js';
import { createKit } from '../js/mapkit.js';
import { World } from '../js/world.js';
import { speedOf } from '../js/move.js';
import { unpack, newGhost, pose } from '../js/ghost.js';
import { buildMap as kranplatz } from '../js/map.js';
import { buildMap as fahrschule } from '../js/school.js';
import { GHOST } from '../js/school.ghost.js';

let bad = 0;
const ok = (n, c, t = '') => { console.log(c ? 'ok  ' : 'FAIL', n, t); if (!c) bad++; };
// Gemeldete Fehler halten niemanden auf. Ist einer behoben, hier ok daraus machen.

// Gerade so viel DOM, wie der Blitzer braucht
class El {
  constructor(tag) { Object.assign(this, { tag, className: '', kids: [], text: '' }); }
  append(...k) { this.kids.push(...k); }
  appendChild(k) { this.kids.push(k); return k; }
  replaceChildren(...k) { this.kids = k; }
  get textContent() { return this.text + this.kids.map((k) => k.textContent).join(' '); }
  set textContent(s) { this.text = s; }
  getContext() { return { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }; }
}

// Ein Blitzer für sich: Messfeld 10 × 10 m, Linse am Rand, 60 km/h
const LIMIT = 60 / 3.6, FIELD = { x: 0, y: 2.4, z: -5, box: [-5, -5, 5, 5], y0: -0.6, y1: 6, limit: LIMIT };
function rig(map = { radars: [FIELD] }, settings = {}) {
  globalThis.document = { body: new El('body'), createElement: (t) => new El(t) };
  const bus = createBus(), scene = new THREE.Scene(), radar = createRadar({ scene, stage: {}, bus, settings }), seen = [], photos = [];
  bus.on('radar', (d) => seen.push(d));
  const [light, card] = ['blitzlicht', 'blitz'].map((id) => document.body.kids.find((k) => k.id === id)), star = scene.children.find((o) => o.isSprite);
  const one = (id) => ({ id, name: id, alive: true, s: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }, view: { x: 0, y: 0, z: 0 } });
  const me = one('me'), bot = one('bot'), G = { match: { phase: 'play' }, fighters: [me, bot] };
  bot.s.x = 99; radar.setMap(map); bus.emit('match', { phase: 'play' });
  const R = { bus, radar, seen, photos, light, card, star, me, bot, G };
  R.snap = (cam, w, h) => { cam.updateMatrixWorld(); photos.push({ cam: cam.clone(), w, h, star: star.visible }); return new El('canvas'); };
  R.run = (sec, snap = R.snap) => { for (let i = 0; i < Math.round(sec * 60); i++) radar.update(1 / 60, G, me, snap); };
  // Einmal durchs Feld: von außen hinein, eine Weile drin, wieder hinaus
  R.pass = (f, v, { wait = 4, sec = 0.5, y = 0, snap } = {}) => { Object.assign(f.s, { x: 0, y, z: 2, vx: v, vz: 0 }); Object.assign(f.view, { x: 0, y, z: 2 }); R.run(sec, snap); f.s.x = 99; R.run(wait, snap); };
  return R;
}

/* ------------------------------------------------------------- Die Karten */
for (const [name, build] of [['Kranplatz', kranplatz], ['Fahrschule', fahrschule]]) {
  const map = build(), world = new World(map.solids, map.water?.y);
  ok(`${name}: Blitzer mit Feld und Grenze in m/s`, map.radars?.length > 0 && map.radars.every((r) => r.box[0] < r.box[2] && r.box[1] < r.box[3] && r.y0 < r.y && r.y < r.y1 && r.limit > 8 && r.limit < 30), map.radars.map((r) => `${(r.limit * 3.6).toFixed(0)} km/h`).join(', '));
  let free = 0, clear = 0;
  for (const r of map.radars) for (let x = r.box[0] + 0.5; x < r.box[2]; x += 0.75) for (let z = r.box[1] + 0.5; z < r.box[3]; z += 0.75) for (const up of [0, 1.5, 3]) {
    const H = world.ray(x, r.y0 + 4, z, 0, -1, 0, 6), y = r.y0 + 4 - H.t + up;
    if (!H.brush || world.solid(x, y + 0.1, z, 0.35, 1.7)) continue;
    free++; if (world.sees(r.x, r.y, r.z, x, y + 0.95, z)) clear++;
  }
  ok(`${name}: Die Linse sieht das ganze Messfeld`, free > 100 && clear / free > 0.95, `${clear} von ${free} Stellen`);
}
{
  const map = fahrschule(), r = map.radars[0], c = map.course.checkpoints.find((z) => z.min);
  ok('Fahrschule: Mindesttempo und Grenze sind gleich', c && Math.abs(c.min - r.limit) < 1e-9 && c.x > r.box[0] && c.x < r.box[2] && c.z > r.box[1] && c.z < r.box[3]);
  // Der Fahrlehrer fährt vor: Auf seiner Runde muss es genau einmal blitzen
  const R = rig(map), tape = unpack(GHOST), f = newGhost(tape, 'me', 0);
  R.G.fighters = [f];
  for (let t = 0; t < tape.time; t += 1 / 60) { pose(tape, t, f); R.radar.update(1 / 60, R.G, f, R.snap); }
  ok('Fahrschule: Die Vorführung wird einmal geblitzt', R.seen.length === 1 && R.photos.length === 1, R.seen.map((d) => `${(d.v * 3.6).toFixed(0)} km/h`).join(', '));
  const kit = createKit(); kit.radar(3, 1, 4, 90, [0, 0, 6, 8], 72);
  const k = kit.radars[0];
  ok('Baukasten: Linse vor dem Kasten, km/h werden m/s', Math.abs(k.limit - 20) < 1e-9 && k.x > 3.3 && Math.abs(k.z - 4) < 1e-9 && k.y > 3 && kit.solids.length > 0);
}

/* ------------------------------------------------------------ Das Messen */
{
  const R = rig(), n = (fn) => { const a = R.seen.length; fn(); return R.seen.length - a; };
  ok('Knapp unter der Grenze passiert nichts', n(() => R.pass(R.me, LIMIT - 0.01)) === 0);
  ok('Genau auf der Grenze blitzt es', n(() => R.pass(R.me, LIMIT)) === 1);
  const d = R.seen[0];
  ok('Ereignis: wer, wie schnell, wo', d.id === 'me' && d.v === LIMIT && d.limit === LIMIT && d.x === FIELD.x && d.y === FIELD.y && d.z === FIELD.z && JSON.stringify(d) === JSON.stringify(JSON.parse(JSON.stringify(d))));
  ok('Einmal pro Durchfahrt, auch wenn du drin bleibst', n(() => R.pass(R.me, 20, { sec: 9 })) === 1);
  ok('Danach hat er kurz Ruhe', n(() => { R.pass(R.me, 20, { wait: 1 }); R.pass(R.me, 20, { wait: 4 }); }) === 1);
  ok('Dann blitzt er wieder', n(() => R.pass(R.me, 20)) === 1);
  ok('Wer drin erst schnell wird, ist auch dran', n(() => { R.me.s.x = 0; R.me.s.vx = 5; R.run(1); R.me.s.vx = 20; R.run(0.2); R.me.s.x = 99; R.run(4); }) === 1);
  ok('Hoch darüber zählt nicht', n(() => R.pass(R.me, 25, { y: 7 })) === 0);
  ok('Tote auch nicht', n(() => { R.me.alive = false; R.pass(R.me, 25); R.me.alive = true; }) === 0);
  R.G.match.phase = 'end'; ok('Nach dem Ende der Runde ist Schluss', n(() => R.pass(R.me, 25)) === 0); R.G.match.phase = 'play';
  R.pass(R.me, 20, { wait: 0.5 }); R.bus.emit('match', { phase: 'play' });
  ok('Neue Runde: sofort wieder scharf', n(() => R.pass(R.me, 20)) === 1);
}

/* --------------------------------------------------------------- Das Foto */
{
  const R = rig(), P = R.photos;
  Object.assign(R.me.s, { x: 1, z: 2, vx: 0, vz: -20.4 }); Object.assign(R.me.view, { x: 1, z: 2 }); R.run(1 / 60);
  const c = P[0]?.cam, dir = c && new THREE.Vector3(0, 0, -1).applyQuaternion(c.quaternion), to = new THREE.Vector3(1, 0.95, 2).sub(new THREE.Vector3(FIELD.x, FIELD.y, FIELD.z)).normalize();
  ok('Die Kamera sitzt in der Linse und guckt auf dich', P.length === 1 && c.position.x === FIELD.x && c.position.y === FIELD.y && c.position.z === FIELD.z && dir.dot(to) > 0.999 && P[0].w > P[0].h);
  ok('Der Blitz kommt erst nach dem Foto', !P[0].star && R.star.visible && R.star.position.x === FIELD.x);
  ok('Karte mit Tempo und Grenze', R.card.className === 'an' && /73 km\/h/.test(R.card.textContent) && /erlaubt 60/.test(R.card.textContent) && R.card.kids.some((k) => k.tag === 'canvas'), R.card.textContent);
  ok('Das Licht geht an, last ist dein Foto', R.light.className === 'an' && R.radar.last.kmh === 73 && R.radar.last.id === 'me' && R.radar.last.picture?.tag === 'canvas');
  R.me.s.x = 99; R.run(0.2); ok('Der Blitz ist nur kurz', !R.star.visible);
  R.run(3); ok('Die Karte bleibt gut drei Sekunden', R.card.className === 'an'); R.run(0.5); ok('Dann geht sie weg', R.card.className === 'weg');
  R.pass(R.me, 20); ok('Auf dem Kampfplatz stört ein langsameres Foto nicht', R.seen.length === 2 && P.length === 1 && R.radar.last.kmh === 73);
  R.pass(R.me, 22); ok('Ein schnelleres schon', P.length === 2 && R.radar.last.kmh === 79);
  R.pass(R.bot, 30); ok('Bots blitzt er, dein Bild bleibt deins', R.seen.at(-1).id === 'bot' && R.radar.last.id === 'me' && !/108/.test(R.card.textContent));
  R.bus.emit('match', { phase: 'play' }); R.pass(R.me, 18); ok('In der neuen Runde zählt wieder jedes Tempo', R.radar.last.kmh === 64);
  Object.assign(R.me.view, { x: FIELD.x, y: FIELD.y - 1, z: FIELD.z }); R.me.s.x = 0; R.me.s.vx = 40; R.run(1 / 60);
  const near = P.at(-1).cam;
  ok('Direkt vor der Linse rechnet er nicht ins Leere', R.radar.last.kmh === 144 && near.fov <= 78 && [...near.projectionMatrix.elements, ...near.matrixWorld.elements].every(Number.isFinite), `${near.fov} Grad`);
}
{
  const R = rig({ course: {}, radars: [FIELD] });
  R.pass(R.me, 25); R.pass(R.me, 20); ok('Auf Übungskarten gibt es jedes Mal ein Foto', R.photos.length === 2 && R.radar.last.kmh === 72);
  R.pass(R.me, 21, { snap: null, wait: 0 }); ok('Ohne Bild gibt es nur das Ereignis', R.seen.length === 3 && R.radar.last.kmh === 75 && R.radar.last.picture === null && R.card.className === 'weg');
}
{ const R = rig(undefined, { flashes: false }); R.pass(R.me, 20, { wait: 0 }); ok('Ohne Blitzlicht, wer es abgeschaltet hat', R.light.className === '' && R.card.className === 'an'); }

/* ------------------------------------------------------- Runde und Karte */
{
  const R = rig({}); R.pass(R.me, 40); R.radar.update(0.1, null, null, null);
  ok('Karte ohne Blitzer, Bild ohne Runde: still', !R.seen.length && !R.photos.length);
  const Q = rig(); Q.pass(Q.me, 20, { sec: 1 / 60, wait: 0 }); Q.radar.setMap({}); const dark = !Q.star.visible; Q.run(1);
  ok('Kartenwechsel räumt Karte, Blitz und Foto weg', dark && Q.card.className === '' && !Q.star.visible && Q.radar.last === null);
  // In Wiederholung, Siegerehrung und Menü ruft js/main.js update() nicht auf. Was dann noch an ist, bleibt stehen.
  const E = rig(); E.pass(E.me, 20, { sec: 1 / 60, wait: 0 }); E.bus.emit('match', { phase: 'end' });
  ok('Am Ende der Runde hängt kein Foto mehr herum', E.card.className !== 'an', `Klasse „${E.card.className}“`);
  ok('Und kein Blitz', !E.star.visible);
  E.bus.emit('match', { phase: 'play' }); E.run(0.1);
  ok('Das Foto der letzten Runde kommt nicht auf den nächsten Führerschein', E.radar.last === null, `noch ${E.radar.last?.kmh} km/h`);
  const Z = rig(); Z.pass(Z.me, 20); Z.pass(Z.me, 25, { sec: 1 / 60, wait: 0 });
  ok('Auch der zweite Blitz ist vom ersten Bild an hell', Z.star.visible && Z.star.material.opacity === 1, `Deckkraft ${Z.star.material.opacity.toFixed(2)}`);
}
console.log(`${bad ? `${bad} Fehler` : 'alles grün'}`);
process.exit(bad ? 1 : 0);
