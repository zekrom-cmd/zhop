// node --test modules/ui/test/pictures.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPictures } from '../pictures.js';
import { skyFor } from '../model.js';
import { createKit } from '../../../js/mapkit.js';
import { NIGHT } from '../../../js/light.js';

/* Gerade so viel Browser, wie die Bilder brauchen */
const pen = new Proxy({}, { get: (o, k) => o[k] ?? (() => {}), set: (o, k, v) => { o[k] = v; return true; } });
globalThis.document = { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => pen }) };
globalThis.ImageData = class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } };
globalThis.Image = class { naturalWidth = 480; naturalHeight = 300; async decode() { if (!this.src.endsWith('GUT')) throw new Error('kaputt'); } };

const small = () => { const k = createKit(); k.B(-4, 0, -4, 4, 2, 4, { col: 0xe5432a }); return { id: 'klein', solids: k.solids, decor: [], sun: [-0.5, 0.6, 0.6], min: [-5, 0, -5], max: [5, 3, 5] }; };
function world(ids, pictures) {
  const log = [], maps = ids.map((id) => ({ id, load: async () => { log.push(id); return { buildMap: small }; } })), asked = [];
  return { log, maps, asked, pics: createPictures({ mapPictures: async () => { asked.push(1); if (!pictures) throw new Error('gibt es nicht'); return { PICTURES: pictures }; } }) };
}
const quiet = async (fn) => { const was = console.warn, said = []; console.warn = (...a) => said.push(a.join(' ')); try { return [await fn(), said]; } finally { console.warn = was; } };
const GOOD = { key: 'x', sky: ['#102030', '#405060'], src: 'data:image/webp;base64,GUT' };

test('Ein fertiges Bild ist sofort da, die Karte selbst wird gar nicht erst geladen', async () => {
  const w = world(['a'], { a: GOOD }), c = await w.pics.map(w.maps[0]);
  assert.deepEqual([c.width, c.height, w.log], [480, 300, []]);
  assert.match(c.style.background, /#102030.*#405060/);
});

test('Eine Karte ohne fertiges Bild wird gerechnet', async () => {
  const w = world(['a', 'neu'], { a: GOOD }), [[, c], said] = await quiet(() => Promise.all(w.maps.map((m) => w.pics.map(m))));
  assert.deepEqual([c.width, c.height, w.log, said], [400, 250, ['neu'], []]);
  assert.match(c.style.background, /^linear-gradient/);
});

test('Fehlt die Datei oder ist ein Bild kaputt, wird still gerechnet, von oben nach unten', async () => {
  for (const list of [null, { a: { ...GOOD, src: 'data:image/webp;base64,XX' }, c: { ...GOOD, src: '' } }]) {
    const w = world(['a', 'b', 'c'], list), [all, said] = await quiet(() => Promise.all(w.maps.map((m) => w.pics.map(m))));
    assert.deepEqual([all.map((c) => c?.width), said], [[400, 400, 400], []]);
    assert.deepEqual([...w.log].sort(), ['a', 'b', 'c']);
    if (!list) assert.deepEqual(w.log, ['a', 'b', 'c']);
  }
});

test('Die Datei wird erst bei Bedarf geholt und nur einmal', async () => {
  const w = world(['a', 'b'], { a: GOOD, b: GOOD });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(w.asked.length, 0);
  await Promise.all([...w.maps, ...w.maps].map((m) => w.pics.map(m)));
  assert.equal(w.asked.length, 1);
});

test('Der Start wartet nicht auf die Datei: Sie kommt, wenn das Menü eine Weile steht, und nie in der Runde', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const w = world(['a'], { a: GOOD }), wait = (ms) => { t.mock.timers.tick(ms); t.mock.timers.tick(100); return w.asked.length; };
  w.pics.pause(false); assert.equal(wait(60000), 0); // createUI, danach lädt das Spiel noch
  w.pics.pause(false); assert.equal(wait(3000), 0); // das Menü steht
  w.pics.pause(true); assert.equal(wait(60000), 0); // gleich in die Runde
  w.pics.pause(false); assert.equal(wait(6000), 1);
  w.pics.pause(true); w.pics.pause(false); assert.equal(wait(6000), 1);
});

test('Wer eine Tafel öffnet, bekommt zuerst deren Bilder, auch wenn andere schon länger warten', async () => {
  const log = [], fake = (id) => { log.push(id); throw new Error('nur die Reihenfolge zählt'); }, pics = createPictures({ worldModel: fake, skinModel: fake }), skins = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  const [, said] = await quiet(async () => {
    const all = skins.map((s) => pics.skin(s)); // im Hintergrund, eins nach dem anderen
    const seen = [skins[2], skins[3]].map((s) => pics.skin(s, 0, true)); assert.equal(seen[0], all[2]);
    await seen[0]; pics.gun(1); pics.gun(0); // jetzt sieht jemand die Waffen an
    await Promise.all([...all, pics.gun(0)]);
  });
  assert.deepEqual(log, ['c', 1, 0, 'd', 'a', 'b']); assert.equal(said.length, 6);
});

test('Beginnt die Runde mitten im Rechnen, geht es erst nach der Runde weiter', async () => {
  const w = world([], {}), log = [], m = { id: 'a', load: async () => { w.pics.pause(true); log.push('geladen'); return { buildMap() { log.push('gebaut'); return small(); } }; } };
  const picture = w.pics.map(m);
  await new Promise((r) => setTimeout(r, 200)); assert.deepEqual(log, ['geladen']);
  w.pics.pause(false); assert.equal((await picture).width, 400); assert.deepEqual(log, ['geladen', 'gebaut']);
});

test('Der Himmel hinter dem Bild passt zur Karte: nachts dunkel und blau, abends rötlich, am Tag hell', () => {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), sum = (c) => c[0] + c[1] + c[2];
  const day = skyFor({}).map(rgb), night = skyFor({ light: NIGHT }).map(rgb), dusk = skyFor({ light: { zenith: [0.17, 0.29, 0.66], horizon: [0.78, 0.48, 0.5] }, env: { sky: { top: [0.06, 0.12, 0.42], horizon: [0.98, 0.52, 0.4] } } }).map(rgb);
  assert.ok(day.every((c) => sum(c) > 540), `Tag ${day}`);
  assert.ok(night.every((c) => sum(c) < 400 && c[2] > c[0] * 1.4), `Nacht ${night}`);
  assert.ok(dusk[1][0] > dusk[1][2] * 1.2, `Abend ${dusk}`);
});

test('Die mitgelieferten Bilder sind vollständig und klein', async () => {
  const { PICTURES } = await import('../map-pictures.js'), all = Object.entries(PICTURES);
  assert.ok(all.length >= 2);
  for (const [id, p] of all) {
    assert.match(p.src, /^data:image\/webp;base64,[\w+/]+=*$/, id); assert.ok(p.key && p.sky.length === 2 && p.sky.every((c) => /^#[0-9a-f]{6}$/.test(c)), id);
    assert.ok(p.src.length * 0.75 < 24e3, `${id}: ${Math.round(p.src.length * 0.75 / 1e3)} KB`);
  }
});
