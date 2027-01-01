// node --test modules/ui/test/stickers.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOTIFS } from '../../../js/sticker-art.js';
import { DEEDS } from '../../../js/deeds.js';
import { nameOf, isFree, choice, locked } from '../stickers.js';

const deeds = (...ids) => ({ list: DEEDS, done: (id) => ids.includes(id) });
const ids = (list) => list.map((m) => m.id);

test('Jedes Motiv hat einen eigenen, kurzen Namen auf Deutsch', () => {
  const names = MOTIFS.map(nameOf);
  assert.equal(new Set(names).size, MOTIFS.length);
  // Längere Wörter werden vorne auf dem Container zu klein
  for (const [i, n] of names.entries()) assert.ok(n.split(' ').every((w) => w.length <= 7) && n.length <= 14, `${MOTIFS[i].id}: ${n}`);
  for (const m of MOTIFS) assert.notEqual(nameOf(m), nameOf({ id: m.id + 'x' }).slice(0, -1) + (m.id === 'eilt' ? '?' : ''), `${m.id} hat keinen eigenen Namen`);
});

test('Ein Motiv, das wir noch nicht kennen, bekommt trotzdem einen lesbaren Namen', () => {
  assert.equal(nameOf({ id: 'anker' }), 'Anker');
  assert.equal(nameOf({ id: 'anker', name: 'Anker lichten' }), 'Anker lichten');
});

test('Frei ist, was keinen Stempel braucht oder ihn schon hat', () => {
  assert.equal(isFree({ id: 'a' }, deeds()), true);
  assert.equal(isFree({ id: 'b', deed: 'win' }, deeds()), false);
  assert.equal(isFree({ id: 'b', deed: 'win' }, deeds('win')), true);
});

test('Ohne Stempelkarte ist alles frei', () => {
  assert.ok(MOTIFS.every((m) => isFree(m, null)));
  assert.deepEqual(locked(MOTIFS, null), []);
});

test('Es gilt die Wahl, aber nur, wenn es das Motiv gibt und es frei ist', () => {
  assert.equal(choice(MOTIFS, 'eilt', deeds())?.id, 'eilt');
  assert.equal(choice(MOTIFS, '', deeds()), null);
  assert.equal(choice(MOTIFS, 'gibtsnicht', deeds()), null);
  assert.equal(choice(MOTIFS, 'krone', deeds()), null);
  assert.equal(choice(MOTIFS, 'krone', deeds('win'))?.id, 'krone');
  assert.equal(choice(MOTIFS, undefined, null), null);
});

test('Gesperrte stehen mit dem Stempel da, der sie freischaltet', () => {
  const all = MOTIFS.filter((m) => m.deed);
  assert.ok(all.length >= 10);
  assert.deepEqual(ids(locked(MOTIFS, deeds()).map((x) => x.m)), ids(all));
  assert.ok(locked(MOTIFS, deeds()).every(({ m, deed }) => deed.id === m.deed && deed.name && deed.text));
  assert.equal(locked(MOTIFS, deeds('win', 'first')).length, all.length - 2);
});

test('Gibt es den Stempel gerade gar nicht, verspricht die Tafel das Motiv auch nicht', () => {
  const few = { list: DEEDS.filter((d) => d.id !== 'gull'), done: () => false };
  assert.ok(!ids(locked(MOTIFS, few).map((x) => x.m)).includes('moewe'));
});
