// Prüft shared/names.js. Start: node --test modules/net/test/names.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { PRIVATE, newCode, cleanCode, isOpen, cleanName, freeName } from '../shared/names.js';

// Zufall mit festem Startwert: jeder Lauf ist gleich
const dice = (a) => () => {
  a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const size = (s) => [...s].length;
const show = (s) => (typeof s === 'string' ? s.replace(/[^\x20-\x7E]/gu, (c) => `<${c.codePointAt(0).toString(16)}>`) : String(typeof s));
// So etwas darf ein fremder Client schicken: String() wirft darauf einen Fehler
const EVIL = JSON.parse('{"toString":1,"valueOf":1}');

// Was für jeden Namen gelten muss, egal was hereinkam
function sound(n, from) {
  const bad = typeof n !== 'string' ? 'kein Text' : size(n) < 1 || size(n) > 16 ? 'Länge' : !n.isWellFormed() ? 'halbes Zeichen'
    : /[\p{C}\p{DI}\p{Zl}\p{Zp}\u2800]/u.test(n.replace(/\p{Extended_Pictographic}[\uFE0F\p{EMod}]?(\u200D(?=\p{Extended_Pictographic}))?/gu, 'x')) ? 'unsichtbar'
      : /(^|\s)\p{M}|\p{M}{3}/u.test(n) ? 'loser Akzent oder Stapel' : /^\s|\s$|\s\s|[^\S ]/u.test(n) ? 'Leerraum'
        : n !== n.normalize('NFC') ? 'nicht zusammengesetzt' : cleanName(n) !== n ? 'zweimal putzen ändert etwas' : null;
  if (bad) assert.fail(`${bad}: ${show(from).slice(0, 200)} -> ${show(n)}`);
  return n;
}
const clean = (list) => { for (const [x, want] of list) assert.equal(show(sound(cleanName(x), x)), show(want), show(x)); };

/* --------------------------------------------------------------- cleanName */
test('cleanName: normale Namen bleiben, wie sie sind', () => {
  for (const n of ['Max', 'Jörg Weiß', 'xX_Pro_Xx', '1337', "O'Neil-23", 'Łukasz', 'Ωмега', '小明', 'محمد', 'שלום', 'สมชาย', 'हिन्दी', 'a.b,c!?', '<b>Tom</b>', '16 Zeichen genau']) clean([[n, n]]);
});

test('cleanName: Leerraum, Länge, Zahlen', () => {
  clean([
    ['  Max   Muster  ', 'Max Muster'], ['Max\u00A0\u2003\u3000Muster', 'Max Muster'], [42, '42'], [0, '0'], [-1.5, '-1.5'],
    ['12345678901234567890', '1234567890123456'], ['  1234567890123456', '1234567890123456'], ['123456789012345 xyz', '123456789012345'], // kein Leerzeichen am Ende
  ]);
});

test('cleanName: Steuerzeichen, Unsichtbares und Umdreher fallen weg', () => {
  clean([
    ['M\0a\x07x\x1B[31m', 'Max[31m'], ['Max\r\n\t', 'Max'], ['M\u2028a\u2029x', 'Max'], ['\u202Exam\u202C', 'xam'], ['\u2066a\u2067b\u2068c\u2069\u200E\u200F\u061C', 'abc'],
    ['M\u200Ba\u200Cx\u200D\u2060\uFEFF\u00AD', 'Max'], ['a\u3164b\u115Fc\u1160d\uFFA0e', 'abcde'], ['a\u034Fb\u17B4c\u180Bd\u{E0100}e\u{E0041}f\u2800g', 'abcdefg'], ['a\uE000b\u{10FFFF}c', 'abc'],
    ['Max\uFE0F', 'Max'], // sonst stünden zwei gleich aussehende Max im Spiel
  ]);
});

test('cleanName: bleibt nichts Sichtbares übrig, gilt der Ersatz', () => {
  const none = [null, undefined, '', ' ', ' \t\n\u3000 ', '\u200B\u200D', '\u202E', '\u3164\u3164', '\u2800\u2800', '\uFE0F', '\u034F', '\u0301\u0301\u0301', ' \u0301 \u20E3', '\u17B4\u17B5', '\u{E0100}', '\uD83D', '\uDE00\uD83D'];
  for (const x of none) { assert.equal(cleanName(x), 'Gast', show(x)); assert.equal(cleanName(x, 'Spieler'), 'Spieler', show(x)); }
});

test('cleanName: höchstens zwei Akzente übereinander, zusammengesetzt wo es geht', () => {
  const pile = (c, n) => c + '\u0301\u0316\u0334\u0342\u035C'.repeat(n);
  assert.equal(cleanName('Jo\u0308rg'), 'Jörg');
  assert.equal(cleanName('J\u200Bo\u200B\u0308rg'), 'Jörg'); // erst Unsichtbares weg, dann zusammensetzen
  assert.equal(cleanName('a \u0301\u0301b'), 'a b');
  for (const n of [1, 5, 200]) {
    const q = sound(cleanName(pile('Z', n) + pile('a', n) + pile('l', n)), 'Zalgo');
    assert.equal(q.replace(/\p{M}/gu, '').normalize('NFD').replace(/\p{M}/gu, ''), n < 200 ? 'Zal' : 'Z');
  }
});

test('cleanName: Emoji bleiben ganz', () => {
  clean([
    ['😀'.repeat(20), '😀'.repeat(16)], ['x' + '😀'.repeat(20), 'x' + '😀'.repeat(15)], ['Max ❤️', 'Max ❤️'], ['👍🏽 ok', '👍🏽 ok'], ['🇩🇪', '🇩🇪'],
    ...['👨‍👩‍👧', '🏴‍☠️', '👩🏽‍🚀', '❤️‍🔥', '🧑🏻‍❤️‍💋‍🧑🏼'].map((e) => [e, e]), // der unsichtbare Kleber hält sie zusammen
    ['M\u200Dax', 'Max'], ['\u200D😀\u200D', '😀'], ['😀\u200Dx', '😀x'], ['😀\u200D\u200D😀', '😀😀'], ['x'.repeat(14) + '👨‍👩‍👧', 'x'.repeat(14) + '👨'], // sonst fällt er weg
    ['\uD83DMax\uDE00', 'Max'], // halbe Zeichen
  ]);
  for (const e of ['👨‍👩‍👧‍👦', '❤️', '👍🏽', '🇩🇪', '1️⃣', '🏴󠁧󠁢󠁥󠁮󠁧󠁿']) for (let i = 0; i < 18; i++) sound(cleanName('x'.repeat(i) + e.repeat(9)), e);
});

test('cleanName und cleanCode: fremde Objekte werfen nicht', () => {
  for (const x of [EVIL, Object.create(null), {}, [], ['Max'], [EVIL], true, false, Symbol('x'), 10n, () => 1]) { assert.equal(cleanName(x), 'Gast'); assert.equal(cleanCode(x), ''); }
});

test('cleanName: sehr lange Eingaben sind schnell fertig', () => {
  // Der letzte Fall kostete früher 30 Sekunden: normalize() sortiert Akzente quadratisch langsam
  const list = [['x'.repeat(2e6), 'x'.repeat(16)], ['😀'.repeat(1e6), '😀'.repeat(16)], [' '.repeat(2e6), 'Gast'], ['Max' + ' '.repeat(2e6), 'Max'], ['a' + '\u0301'.repeat(1e5) + '\u0316'.repeat(1e5), 'á\u0301\u0301']];
  const t0 = performance.now(), got = list.map(([x]) => cleanName(x)), ms = performance.now() - t0;
  assert.deepEqual(got, list.map(([, want]) => want));
  assert.ok(ms < 500, `${ms} ms`);
});

/* ---------------------------------------------------------------- freeName */
test('freeName: frei bleibt frei, sonst kommt die nächste Zahl', () => {
  assert.equal(freeName('Max', []), 'Max');
  assert.equal(freeName('Max', new Set(['Maximilian', 'Ma'])), 'Max');
  assert.equal(freeName('Max', ['Max']), 'Max 2');
  assert.equal(freeName('MAX', new Set(['max', 'Max 2', 'mAx 3', 'Max 5'])), 'MAX 4');
  assert.equal(freeName('JÖRG', new Map([['Jörg', 1]]).keys()), 'JÖRG 2');
  assert.equal(freeName('1234567890123456', ['1234567890123456']), '12345678901234 2');
  assert.equal(freeName('1234567890123 ab', ['1234567890123 AB']), '1234567890123 2'); // kein doppeltes Leerzeichen
});

test('freeName: 150 Spieler wollen denselben Namen', () => {
  for (const name of ['Max', 'Gast', 'ABCDEFGHIJKLMNOP', 'Max 2', '😀'.repeat(16), 'x'.repeat(13) + '❤️z', 'é'.repeat(16), 'a b c d e f g h ']) {
    const list = [], n = cleanName(name);
    for (let i = 0; i < 150; i++) list.push(sound(freeName(i % 2 ? n.toUpperCase() : n.toLowerCase(), list), name));
    assert.equal(new Set(list.map((x) => x.toLowerCase())).size, list.length, name);
  }
});

/* ------------------------------------------------------------------- Codes */
test('newCode: Länge, erlaubte Zeichen, gleichmäßig verteilt, nie ein öffentlicher Raum', () => {
  const r = dice(5), N = 32000, count = Array.from({ length: PRIVATE }, () => ({})), seen = new Set();
  assert.equal(PRIVATE, 5);
  for (let i = 0; i < N; i++) {
    const c = newCode(r);
    assert.match(c, /^[A-HJ-NP-Z2-9]{5}$/);
    [...c].forEach((x, k) => { count[k][x] = (count[k][x] ?? 0) + 1; });
    seen.add(c);
  }
  for (const c of count) {
    assert.equal(Object.keys(c).length, 32);
    for (const [x, n] of Object.entries(c)) assert.ok(Math.abs(n - N / 32) < 160, `${x}: ${n} statt ${N / 32}`); // 5 Sigma
  }
  assert.ok(seen.size > N - 60, `${N - seen.size} doppelt`); // im Schnitt 15
  for (const c of seen) assert.ok(cleanCode(c) === c && !isOpen(c));
  assert.deepEqual([newCode(() => 0), newCode(() => 1 - 2 ** -53)], ['AAAAA', '99999']);
  assert.match(newCode(), /^[A-HJ-NP-Z2-9]{5}$/); // auch ohne eigenen Zufall
});

test('cleanCode: macht aus allem einen gültigen Code oder nichts', () => {
  for (const [x, want] of [
    ['k7mpq', 'K7MPQ'], [' #K7-MPQ\n', 'K7MPQ'], ['K7\u200BMPQ', 'K7MPQ'], ['ABCDEFGHIJKLMNOP', 'ABCDEFGHIJKL'], ['äöü€😀', ''], ['', ''], [null, ''], [undefined, ''],
    [12345, '12345'], ['open12', 'OPEN12'], ['Ａ1', '1'], ['../..', ''], ['x'.repeat(1e6), 'X'.repeat(12)],
  ]) { assert.equal(cleanCode(x), want); assert.equal(cleanCode(want), want); }
});

test('isOpen: nur OPEN und eine Zahl', () => {
  for (const c of ['OPEN1', 'OPEN2', 'OPEN42', 'OPEN999']) assert.equal(isOpen(c), true, c);
  for (const c of ['OPEN', 'OPEN1000', 'open1', 'XOPEN1', 'OPEN1X', 'OPEN 1', 'OPEN1\n', 'OPEN-1', 'OPEN١', '', null, undefined]) assert.equal(isOpen(c), false, show(c));
  for (let i = 0; i < 3; i++) assert.equal(isOpen('OPEN1'), true, 'merkt sich nichts');
});

/* -------------------------------------------------------------------- Fuzz */
test('Fuzz: wilde Mischungen ergeben immer brauchbare Namen und Codes', () => {
  const r = dice(77), pick = (list) => list[r() * list.length | 0];
  const parts = ['a', 'B', 'ß', 'İ', 'ſ', '7', ' ', '  ', '\t', '\n', '\u00A0', '\u0301', '\u0316', '\u0308', '\u0334', '\u20E3', '\uFE0F', '\u034F', '\u200B', '\u200D', '\u202E', '\u2800', '\u3164', '\u115F', '\u1161', '\u1100',
    '\u11A8', '\uD83D', '\uDE00', '😀', '❤️', '👨‍👩‍👧', '👍🏽', '🇩🇪', '1️⃣', '\u0958', '\u0F73', '\u0344', '\u09C7', '\u09BE', '\u{1D160}', '\u{1FAFF}', 'שׁ', 'ی', '\u0E33', '<', '"', '\\'];
  const names = [];
  for (let i = 0; i < 8000; i++) {
    const x = Array.from({ length: r() * 24 | 0 }, () => (r() < 0.15 ? String.fromCodePoint(r() * 0x110000 | 0) : pick(parts))).join('');
    const n = sound(cleanName(x), x);
    if (i % 40 === 0) names.push(sound(freeName(n, names), n));
    const c = cleanCode(x);
    assert.match(c, /^[A-Z0-9]{0,12}$/);
    assert.equal(cleanCode(c), c);
  }
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, names.length);
});
