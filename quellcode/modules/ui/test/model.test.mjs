// node --test modules/ui/test/model.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { raster, fitView, trisOfMap, trisOfObject } from '../model.js';
import { buildMap } from '../../../js/map.js';
import { createKit } from '../../../js/mapkit.js';
import { lin } from '../../../js/math.js';

const { PI } = Math;
const near = (a, b, tol, text) => assert.ok(Math.abs(a - b) <= tol, `${text ?? ''} ${a} statt ${b}`);

// Dreiecke mit nur den Pflichtfeldern: list = [[Ecke, Ecke, Ecke, Farbe], ...]
const plain = (list) => ({
  n: list.length, pos: new Float32Array(list.flatMap((t) => t.slice(0, 3).flat())), col: new Float32Array(list.flatMap((t) => [t[3], t[3], t[3]].flat())),
});
// Rechteck in der Ebene z, zu +z gedreht
const wall = (x0, y0, x1, y1, z, col) => [[[x0, y0, z], [x1, y0, z], [x1, y1, z], col], [[x0, y0, z], [x1, y1, z], [x0, y1, z], col]];
// Rechteck auf dem Boden, Höhe y
const floor = (x0, z0, x1, z1, y, col) => [[[x0, y, z1], [x1, y, z1], [x1, y, z0], col], [[x0, y, z1], [x1, y, z0], [x0, y, z0], col]];
// Kamera schaut nach -z, 1 Meter = k Pixel, Weltmitte = Bildmitte
const front = (width, height, k) => ({ width, height, view: { right: [1, 0, 0], up: [0, 1, 0], fwd: [0, 0, -1], k, ox: width / 2, oy: height / 2 } });
const at = (img, x, y) => [...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];
const RED = [0.7, 0.05, 0.05], BLUE = [0.05, 0.05, 0.7], GREY = [0.5, 0.5, 0.5];

/* ---------------------------------------------------------------- raster */
test('raster: Größe stimmt, Hintergrund durchsichtig, Fläche deckend und in ihrer Farbe', () => {
  const img = raster(plain(wall(-1, -1, 1, 1, 0, RED)), front(40, 30, 10));
  assert.deepEqual([img.width, img.height, img.data.length, img.data.constructor], [40, 30, 40 * 30 * 4, Uint8ClampedArray]);
  assert.deepEqual(at(img, 2, 2), [0, 0, 0, 0]);
  const [r, g, b, a] = at(img, 20, 15);
  assert.equal(a, 255);
  assert.ok(r > 100 && r > g * 2 && r > b * 2, `rot erwartet: ${[r, g, b]}`);
});

test('raster: Deckung entspricht der Fläche, schräge Kanten sind weich, zwischen zwei Dreiecken bleibt keine Lücke', () => {
  const c = Math.cos(0.4), s = Math.sin(0.4), turn = ([x, y, z]) => [x * c - y * s, x * s + y * c, z];
  const img = raster(plain(wall(-1, -1, 1, 1, 0, GREY).map(([p, q, r, col]) => [turn(p), turn(q), turn(r), col])), front(60, 60, 20));
  let sum = 0, soft = 0;
  for (let i = 3; i < img.data.length; i += 4) { sum += img.data[i] / 255; soft += img.data[i] > 0 && img.data[i] < 255; }
  near(sum, 1600, 12, 'Fläche in Pixeln');
  assert.ok(soft > 100, `nur ${soft} weiche Pixel`);
  for (let k = -9; k <= 9; k++) {
    const [x, y] = turn([k / 10, k / 10, 0]);
    assert.equal(at(img, Math.floor(30 + x * 20), Math.floor(30 - y * 20))[3], 255, 'Loch auf der Diagonale');
  }
});

test('raster: Vorn verdeckt hinten, egal in welcher Reihenfolge', () => {
  const back = wall(-1, -1, 1, 1, -1, BLUE), top = wall(-0.5, -0.5, 0.5, 0.5, 1, RED);
  const a = raster(plain([...back, ...top]), front(40, 40, 15)), b = raster(plain([...top, ...back]), front(40, 40, 15));
  assert.ok(at(a, 20, 20)[0] > at(a, 20, 20)[2], 'Mitte ist rot');
  assert.ok(at(a, 8, 8)[2] > at(a, 8, 8)[0], 'Rand ist blau');
  assert.deepEqual(a.data, b.data);
});

test('raster: Rückseiten fehlen, außer das Dreieck ist beidseitig', () => {
  const t = plain(wall(-1, -1, 1, 1, 0, RED)), o = front(20, 20, 5);
  o.view = { ...o.view, right: [-1, 0, 0], fwd: [0, 0, 1] };
  assert.equal(at(raster(t, o), 10, 10)[3], 0);
  assert.equal(at(raster({ ...t, flag: new Uint8Array(2).fill(1) }, o), 10, 10)[3], 255);
});

test('raster: mask zeigt genau denselben Umriss in Weiß', () => {
  const t = plain(wall(-1, -0.7, 0.8, 1, 0, RED)), a = raster(t, front(40, 40, 13)), b = raster(t, { ...front(40, 40, 13), mask: '#fff' });
  for (let i = 0; i < a.data.length; i += 4) {
    assert.equal(b.data[i + 3], a.data[i + 3]);
    if (b.data[i + 3]) assert.deepEqual([...b.data.subarray(i, i + 3)], [255, 255, 255]);
  }
});

test('raster: Körper werfen Schatten, freie Flächen bleiben ganz gleichmäßig', () => {
  const o = { width: 60, height: 60, yaw: 0, pitch: PI / 2 - 0.01, sun: [1, 1, 0], pad: 2 };
  const free = raster(plain(floor(-3, -3, 3, 3, 0, GREY)), o), sun = at(free, 30, 30)[0];
  for (let y = 6; y < 54; y += 3) for (let x = 6; x < 54; x += 3) near(at(free, x, y)[0], sun, 1, `fleckig bei ${x}, ${y}`);
  // Platte 1 m über dem Boden: Der Schatten liegt von der Sonne weg, also links daneben
  const img = raster(plain([...floor(-3, -3, 3, 3, 0, GREY), ...floor(0, -0.5, 1, 0.5, 1, RED)]), o);
  assert.ok(at(img, 25, 30)[0] < sun * 0.75, `Schatten zu hell: ${at(img, 25, 30)[0]} von ${sun}`);
  near(at(img, 12, 12)[0], sun, 3, 'weit weg');
});

test('raster: table legt nur einen Schatten unter das Modell', () => {
  const t = trisOfMap({ solids: box(-1, 0, -1, 1, 1, 1) }), o = { width: 80, height: 60, yaw: 0.6, pitch: 0.6, pad: 18, sun: [-1, 1, 0.3] };
  const count = (img) => { let n = 0; for (let i = 3; i < img.data.length; i += 4) n += img.data[i] > 0 && img.data[i] < 255; return n; };
  const without = raster(t, o), withTable = raster(t, { ...o, table: 0 });
  assert.ok(count(withTable) > count(without) * 2, 'kein Schatten');
  assert.deepEqual(at(withTable, 40, 30), at(without, 40, 30), 'das Modell selbst bleibt gleich');
});

test('raster: Leere Modelle, winzige Bilder und mehrere Aufrufe hintereinander', () => {
  assert.ok(raster(trisOfMap({}), { width: 8, height: 5, table: 0 }).data.every((v) => v === 0));
  const t = trisOfMap(buildMap());
  for (const [w, h] of [[1, 1], [3, 200], [31, 17]]) assert.equal(raster(t, { width: w, height: h }).data.length, w * h * 4);
  const o = { width: 64, height: 40 }, a = raster(t, o);
  raster(plain(wall(-1, -1, 1, 1, 0, RED)), front(20, 20, 5));
  assert.deepEqual(raster(t, o).data, a.data);
});

test('fitView: Alles liegt im Bild, eine Richtung sitzt genau am Rand', () => {
  const t = trisOfMap(buildMap()), v = fitView(t, { width: 480, height: 300, yaw: 0.7, pitch: 0.5, pad: 10 });
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < t.n * 9; i += 3) {
    const p = [t.pos[i], t.pos[i + 1], t.pos[i + 2]], dot = (a) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2];
    const x = v.ox + v.k * dot(v.right), y = v.oy - v.k * dot(v.up);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  assert.ok(x0 > 9.9 && x1 < 470.1 && y0 > 9.9 && y1 < 290.1);
  assert.ok(Math.abs(x0 - 10) < 0.1 || Math.abs(y0 - 10) < 0.1);
});

/* ------------------------------------------------------------- trisOfMap */
const box = (...a) => { const k = createKit(); k.B(...a.slice(0, 6), a[6]); return k.solids; };
const corner = (t, i, c) => [...t.pos.subarray(i * 9 + c * 3, i * 9 + c * 3 + 3)];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const area = (t, i) => {
  const [a, b, c] = [0, 1, 2].map((k) => corner(t, i, k));
  return cross(b.map((v, k) => v - a[k]), c.map((v, k) => v - a[k]));
};

test('trisOfMap: Quader hat 12 Dreiecke in linearer Farbe, Normalen zeigen nach außen', () => {
  const t = trisOfMap({ solids: box(-1, 0, -1, 1, 2, 1, { col: 0xe04a2f }) });
  assert.equal(t.n, 12);
  const col = lin(0xe04a2f);
  for (let i = 0; i < t.n; i++) {
    const n = [...t.nor.subarray(i * 9, i * 9 + 3)], a = area(t, i);
    const m = [0, 1, 2].map((k) => (corner(t, i, 0)[k] + corner(t, i, 1)[k] + corner(t, i, 2)[k]) / 3 - (k === 1 ? 1 : 0)); // von der Mitte aus
    assert.ok(n[0] * a[0] + n[1] * a[1] + n[2] * a[2] > 0, 'Drehsinn passt nicht zur Normale');
    assert.ok(n[0] * m[0] + n[1] * m[1] + n[2] * m[2] > 0, 'Normale zeigt nach innen');
    for (let k = 0; k < 9; k++) near(t.col[i * 9 + k], col[k % 3], 1e-6);
  }
});

test('trisOfMap: Die echte Karte ergibt saubere Zahlen und lauter geschlossene Körper', () => {
  const map = buildMap(), all = trisOfMap(map);
  assert.ok(all.n > 2000, `nur ${all.n} Dreiecke`);
  for (let i = 0; i < all.n * 9; i++) {
    assert.ok(Number.isFinite(all.pos[i]) && Number.isFinite(all.nor[i]) && all.col[i] >= 0 && all.col[i] <= 1, `Dreieck ${Math.floor(i / 9)}`);
  }
  // Bei geschlossenen Körpern heben sich alle Flächenvektoren auf, auch bei denen, die am Kartenrand abgeschnitten wurden
  const t = trisOfMap({ ...map, water: null, pads: [] }), sum = [0, 0, 0];
  let size = 0;
  for (let i = 0; i < t.n; i++) { const a = area(t, i); for (let k = 0; k < 3; k++) sum[k] += a[k]; size += Math.hypot(...a); }
  assert.ok(Math.hypot(...sum) < size * 1e-5, `offen: ${sum}`);
});

test('trisOfMap: Fehlende Felder machen nichts, Wasser wird zur Platte', () => {
  const solids = box(-5, -3, -5, 5, 0, 5);
  assert.equal(trisOfMap({}).n, 0);
  assert.equal(trisOfMap({ solids }).n, 12);
  assert.equal(trisOfMap({ decor: solids, water: null }).n, 12);
  const wet = trisOfMap({ solids, water: { y: -1 } });
  assert.ok(wet.n > 12);
  let x = 0, y = 0;
  for (let i = 0; i < wet.n * 9; i += 3) { x = Math.max(x, wet.pos[i]); y = Math.min(y, wet.pos[i + 1]); }
  assert.ok(x > 5.2, 'das Wasser reicht über das Ufer hinaus');
  assert.ok(y > -2, 'unter Wasser wird abgeschnitten');
});

test('trisOfMap: Eine Karte an Land steht auf ihrer Platte, auch wenn der Boden weit darunter liegt', () => {
  const solids = box(-5, 1, -5, 5, 4, 5), low = (y) => { const t = trisOfMap({ solids, env: { ground: { y, color: [0.2, 0.4, 0.1] } } }); let m = Infinity, out = 0; for (let i = 0; i < t.n * 9; i += 3) if (Math.max(Math.abs(t.pos[i]), Math.abs(t.pos[i + 2])) > 5.01) { out++; m = Math.min(m, t.pos[i + 1]); } return out ? m : NaN; };
  near(low(1), 1, 0.4, 'Boden gleich unter der Karte');
  near(low(2), 2, 0.4, 'Boden höher als ihr Keller');
  near(low(-9), 1, 0.4, 'Zimmer im ersten Stock');
});

test('trisOfMap: Grenzen und Ausschnitt schneiden sauber ab', () => {
  const solids = box(-50, 0, -50, 50, 1, 50);
  const wide = (t) => { let x = 0; for (let i = 0; i < t.n * 9; i += 3) x = Math.max(x, Math.abs(t.pos[i]), Math.abs(t.pos[i + 2])); return x; };
  near(wide(trisOfMap({ solids, min: [-10, 0, -10], max: [10, 5, 10] })), 10.5, 1e-4);
  const cut = trisOfMap({ solids }, { x: 0, z: 0, r: 8 }), sum = [0, 0, 0];
  near(wide(cut), 8, 1e-4);
  for (let i = 0; i < cut.n; i++) area(cut, i).forEach((v, k) => { sum[k] += v; });
  near(Math.hypot(...sum), 0, 1e-3, 'Schnittfläche fehlt');
  assert.equal(trisOfMap({ solids }, { x: 200, z: 0, r: 8 }).n, 0);
});

/* ---------------------------------------------------------- trisOfObject */
// Dieselben Felder wie bei three, ohne three
const paint = (r, g, b, more) => ({ color: { r, g, b }, ...more });
const geo = (pos, more) => ({
  attributes: { position: { array: new Float32Array(pos), itemSize: 3, count: pos.length / 3 }, ...more?.attributes },
  index: more?.index ? { array: new Uint16Array(more.index) } : null, groups: more?.groups ?? [],
});
const node = (o) => ({ position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, children: [], ...o });
const TRI = [0, 0, 0, 1, 0, 0, 0, 1, 0];

test('trisOfObject: Verschachtelte Lage aus position, quaternion und scale', () => {
  const s = Math.SQRT1_2, mesh = node({ geometry: geo(TRI), material: paint(1, 0, 0), position: { x: 1, y: 0, z: 0 } });
  const turned = { x: 0, y: 0, z: s, w: s }; // 90 Grad um z
  const t = trisOfObject(node({ children: [mesh], position: { x: 0, y: 5, z: 0 }, quaternion: turned, scale: { x: 2, y: 2, z: 2 } }));
  assert.equal(t.n, 1);
  [[0, 7, 0], [0, 9, 0], [-2, 7, 0]].forEach((p, c) => p.forEach((v, k) => near(corner(t, 0, c)[k], v, 1e-5, `Ecke ${c}`)));
  near(t.nor[2], 1, 1e-6);
  assert.deepEqual([...t.col.subarray(0, 3)], [1, 0, 0]);
});

test('trisOfObject: Gespiegelte Teile bleiben außen, Unsichtbares und Instanzen fehlen', () => {
  const part = (o) => node({ geometry: geo(TRI), material: paint(1, 1, 1), ...o });
  const hidden = [part({ visible: false }), part({ isInstancedMesh: true }), node({ visible: false, children: [part()] })];
  const t = trisOfObject(node({ children: [part({ scale: { x: -1, y: 1, z: 1 } }), ...hidden] }));
  assert.equal(t.n, 1);
  assert.ok(area(t, 0)[2] > 0 && t.nor[2] > 0);
});

test('trisOfObject: Index, mehrere Materialien, Vertex-Farben, bloße Geometrie', () => {
  const groups = [{ start: 0, count: 3, materialIndex: 0 }, { start: 3, count: 3, materialIndex: 1 }];
  const quad = geo([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], { index: [0, 1, 2, 0, 2, 3], groups });
  const two = trisOfObject(node({ geometry: quad, material: [paint(1, 0, 0), paint(0, 0, 1)] }));
  assert.deepEqual([two.n, two.col[0], two.col[2], two.col[9], two.col[11]], [2, 1, 0, 0, 1]);
  const tinted = geo(TRI, { attributes: { color: { array: new Float32Array(9).fill(0.5), itemSize: 3 } } });
  assert.equal(trisOfObject(node({ geometry: tinted, material: paint(1, 0.5, 0, { vertexColors: true }) })).col[1], 0.25);
  assert.equal(trisOfObject(node({ geometry: tinted, material: paint(1, 0.5, 0) })).col[1], 0.5, 'ohne vertexColors zählt nur das Material');
  for (const source of [tinted, { geometry: tinted, length: 0.5, muzzle: [0, 0, -1] }]) {
    const t = trisOfObject(source);
    assert.deepEqual([t.n, t.col[0]], [1, 0.5]);
  }
  assert.equal(trisOfObject(node({})).n, 0);
  assert.equal(trisOfObject(null).n, 0);
});
