// node --test modules/ui/test/settings.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULTS, RANGES, fit, loadSettings, saveSettings, resetSettings, cleanName, cleanRoom, isCode, playsOnline, randomName, isRandomName, cm360, loadProgress, saveProgress, today, notePlayed, unplayed, isNew,
} from '../settings.js';
import { today as dayOfTour } from '../../../js/tour.js';
import { MODES } from '../../../js/modes.js';
import { newCode } from '../../net/shared/names.js';

// Wie localStorage: merkt sich nur Text
const memory = (start = {}) => {
  const map = new Map(Object.entries(start));
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => { map.set(k, String(v)); } };
};
// Speicher, in dem schon etwas liegt: Text oder Daten
const holding = (data) => ({ getItem: () => (typeof data === 'string' ? data : JSON.stringify(data)), setItem() {} });
const nameless = (s) => ({ ...s, name: '' });
// Fortschritt von jemandem, der noch nie gespielt hat
const blank = (more) => ({ tips: {}, best: { speed: 0, chain: 0, streak: 0, walls: 0, air: 0, surf: 0, flow: 0, parcels: 0 }, times: {}, played: { maps: {}, rules: {} }, ...more });

// Hängt für die Dauer von fn ein localStorage an globalThis, so wie der Browser
function withStorage(get, fn) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { get, configurable: true });
  try { return fn(); } finally { if (old) Object.defineProperty(globalThis, 'localStorage', old); else delete globalThis.localStorage; }
}
const blocked = () => { throw new DOMException('Zugriff verweigert', 'SecurityError'); };

/* ---------------------------------------------------------------- Grenzen */
test('Jede Vorgabe liegt in ihren Grenzen und genau auf einem Schritt', () => {
  const walk = (defs, ranges) => {
    for (const [k, v] of Object.entries(defs)) {
      if (typeof v === 'number') assert.equal(fit(ranges[k], v), v, k);
      else if (Array.isArray(ranges[k])) assert.ok(ranges[k].includes(v), k);
      else if (ranges[k]) walk(v, ranges[k]);
    }
  };
  walk(DEFAULTS, RANGES);
});

test('fit: Hält die Grenzen, rundet auf Schritte und lässt keine Rundungsreste', () => {
  const sens = { min: 0.1, max: 10, step: 0.01 };
  assert.equal(fit(sens, 99), 10);
  assert.equal(fit(sens, -1), 0.1);
  assert.equal(fit(sens, 1.23456), 1.23);
  assert.equal(fit(sens, 1.4), 1.4);
  assert.equal(fit({ min: 0, max: 1, step: 0.05 }, 0.3), 0.3);
  assert.equal(fit({ min: 0, max: 15, step: 1 }, 7.6), 8);
});

/* ------------------------------------------------------------------ Laden */
test('Erster Start: alle Vorgaben als eigenes Objekt', () => {
  const s = loadSettings(memory());
  assert.deepEqual(nameless(s), DEFAULTS);
  s.crosshair.size = 77;
  s.keys.jump.push('KeyX');
  delete s.keys.fire;
  const t = loadSettings(memory());
  assert.notEqual(t.crosshair.size, 77);
  assert.deepEqual(t.keys.jump, ['Space']);
  assert.deepEqual(t.keys.fire, ['Mouse0']);
});

test('Speichern und Laden verliert nichts, auch nicht 0, false und leere Listen', () => {
  const store = memory(), s = loadSettings(store);
  Object.assign(s, {
    name: 'Zoë 🦀', map: 'parkour-1', slot: 3, skin: 4, mode: 'online', bots: 0, difficulty: 'gottlos', sens: 0.87, adsSens: 0.82, invert: true,
    fov: 113, quality: 'hoch', shake: 0, fps: true, volume: 0, music: 0, voice: 0.35, hudSize: 1.25, feed: false, numbers: false, tips: false, flashes: false, strafe: true,
  });
  Object.assign(s.crosshair, { style: 'winkel', color: '#00ff88', size: 12, gap: 0, width: 1.5, dot: !DEFAULTS.crosshair.dot, outline: false, dynamic: false });
  s.keys.jump = ['KeyJ', 'WheelDown'];
  s.keys.next = [];
  const want = structuredClone(s);
  assert.equal(saveSettings(s, store), true);
  assert.deepEqual(loadSettings(store), want);
});

test('Wer noch nie gespielt hat, fängt chillig an, alle anderen behalten ihre Stärke', () => {
  assert.equal(loadSettings(memory()).difficulty, 'chillig');
  for (const d of RANGES.difficulty) assert.equal(loadSettings(memory({ 'hops.settings': JSON.stringify({ difficulty: d }) })).difficulty, d);
  assert.equal(loadSettings(memory({ hops: '{"volume":0.3}' })).difficulty, 'normal', 'das Übergangsmenü kannte keine Stärke, gespielt wurde auf Normal');
});

test('Werte aus dem ersten Übergangsmenü ziehen einmal um', () => {
  const old = '{"name":"Hopser","sens":2.4,"fov":98,"volume":0.3,"bots":11,"keys":{}}';
  const s = loadSettings(memory({ hops: old }));
  assert.deepEqual([s.sens, s.fov, s.volume, s.bots], [2.4, 98, 0.3, 11]);
  assert.notEqual(s.name, 'Hopser');
  assert.equal(loadSettings(memory({ hops: old, 'hops.settings': '{"sens":1.2}' })).sens, 1.2);
});

test('Gespeichertes von heute bleibt nach jedem Update lesbar', () => {
  // Ändert sich Schlüssel oder Format, verlieren alle ihre Einstellungen
  const store = memory({
    'hops.settings': '{"name":"Digga","sens":2.5,"crosshair":{"style":"punkt"},"keys":{"jump":["KeyX"]}}',
    'hops.progress': '{"tips":{"hop":true},"best":{"speed":31.5},"times":{"parkour":42.5}}',
  });
  const s = loadSettings(store), p = loadProgress(store);
  assert.deepEqual([s.name, s.sens, s.crosshair.style, s.keys.jump], ['Digga', 2.5, 'punkt', ['KeyX']]);
  assert.deepEqual([p.tips, p.best.speed, p.times], [{ hop: true }, 31.5, { parkour: 42.5 }]);
});

test('Alte Bestwerte werden so gerundet, wie sie dastehen: Was als 0,0 s dastünde, ist noch keiner', () => {
  const { best } = loadProgress(holding('{"best":{"speed":31.5,"air":0.04,"surf":2.26,"chain":3}}'));
  assert.deepEqual([best.speed, best.air, best.surf, best.chain], [31.5, 0, 2.3, 3]);
});

test('Kaputter Inhalt: Vorgaben statt Absturz', () => {
  for (const text of ['', '{', '{"sens":', 'undefined', 'null', '5', 'true', '"text"', '[]', '[{"sens":3}]'])
    assert.deepEqual(nameless(loadSettings(holding(text))), DEFAULTS, text);
});

test('Falsche Typen und Werte: nur das kaputte Feld fällt zurück', () => {
  const bad = {
    name: 5, map: '', slot: '2', skin: null, mode: 'koop', bots: [3], difficulty: 'unmöglich', sens: 'schnell', adsSens: {}, invert: 1,
    fov: true, quality: 'ultra', shake: null, fps: 'ja', volume: '0.2', music: 'laut', voice: null, hudSize: [], feed: 0, numbers: 'nein', tips: null, flashes: {}, strafe: 1,
    crosshair: { style: 'herz', color: 'rot', size: '9', gap: null, width: {}, dot: 'x', outline: 0, dynamic: null }, keys: 'WASD',
  };
  assert.deepEqual(nameless(loadSettings(holding(bad))), DEFAULTS);
  for (const k in bad) {
    const good = k === 'sens' ? { fov: 91 } : { sens: 3 };
    assert.deepEqual(nameless(loadSettings(holding({ ...good, [k]: bad[k] }))), { ...DEFAULTS, ...good }, k);
  }
  for (const v of [null, 7, 'rund', [], [1]]) assert.deepEqual(nameless(loadSettings(holding({ crosshair: v, keys: v }))), DEFAULTS, JSON.stringify(v));
});

test('Werte außerhalb der Grenzen landen am Rand, Zwischenwerte auf einem Schritt', () => {
  const s = loadSettings(holding({ sens: 99, adsSens: -4, fov: 500, volume: -1, shake: 7, bots: 1000, slot: 2.4, crosshair: { size: -5, gap: 1e6 } }));
  assert.deepEqual([s.sens, s.fov, s.volume, s.shake, s.bots, s.slot], [10, RANGES.fov.max, 0, 1, 15, 2]);
  assert.deepEqual([s.adsSens, s.crosshair.size, s.crosshair.gap], [RANGES.adsSens.min, RANGES.crosshair.size.min, RANGES.crosshair.gap.max]);
  assert.equal(loadSettings(holding({ sens: 0 })).sens, 0.1);
  assert.equal(loadSettings(holding('{"sens":1e999}')).sens, DEFAULTS.sens, 'unendlich ist kein Wert');
});

test('Unbekannte Felder fliegen raus', () => {
  const s = loadSettings(holding('{"alt":1,"room":"K7QXM","crosshair":{"schatten":2},"keys":{"tanzen":["KeyT"]},"__proto__":{"fremd":1}}'));
  assert.deepEqual(nameless(s), DEFAULTS);
  assert.equal(s.fremd, undefined);
});

test('Neue Felder nach einem Update bekommen ihre Vorgabe, der Rest bleibt', () => {
  const s = loadSettings(holding({ sens: 2, crosshair: { size: 12 }, keys: { jump: ['KeyX'] } }));
  assert.deepEqual(nameless(s), { ...DEFAULTS, sens: 2, crosshair: { ...DEFAULTS.crosshair, size: 12 }, keys: { ...DEFAULTS.keys, jump: ['KeyX'] } });
});

/* ------------------------------------------------------- Belegung beim Laden */
test('Eine neue Aktion nimmt niemandem die Taste weg', () => {
  // Greifhaken und Nachladen gab es beim Speichern noch nicht. Ihre Tasten liegen längst auf Springen und Rangliste.
  const { keys } = loadSettings(holding({ keys: { ...DEFAULTS.keys, hook: undefined, jump: ['KeyE'], reload: undefined, scores: ['KeyR'] } }));
  assert.deepEqual([keys.jump, keys.scores], [['KeyE'], ['KeyR']]);
  assert.deepEqual([keys.hook, keys.reload], [['Mouse3'], []], 'nur, was noch frei ist');
});

test('Absichtlich leere Belegung bleibt leer', () => {
  assert.deepEqual(loadSettings(holding({ keys: { hook: [] } })).keys.hook, []);
});

test('Verbotene, doppelte und überzählige Codes fliegen beim Laden raus', () => {
  const { keys } = loadSettings(holding({ keys: { forward: ['WheelUp', 'KeyI'], jump: ['ControlLeft', 'KeyX', 'KeyX', null, 'KeyV', 'KeyB'], slide: ['KeyX', 'KeyN'] } }));
  assert.deepEqual(keys.forward, ['KeyI'], 'das Mausrad kann man nicht halten');
  assert.deepEqual(keys.jump, ['KeyX', 'KeyV']);
  assert.deepEqual(keys.slide, ['KeyN'], 'jede Taste gehört nur einer Aktion');
});

test('Bleibt von einer Liste nichts Brauchbares übrig, gilt die Vorgabe', () => {
  const { keys } = loadSettings(holding({ keys: { jump: [null, 5, 'Escape', '<img>'], reload: 'KeyR', fire: [['Mouse0']], ads: ['KeyW'] } }));
  assert.deepEqual([keys.jump, keys.reload, keys.fire], [['Space'], ['KeyR'], ['Mouse0']]);
});

/* --------------------------------------------------------------- Speicher */
test('Ohne Angabe wird localStorage benutzt', () => {
  const store = memory();
  withStorage(() => store, () => {
    assert.equal(saveSettings({ ...DEFAULTS, name: 'Digga', sens: 3 }), true);
    assert.equal(loadSettings().sens, 3);
    assert.equal(saveProgress({ tips: { hop: true }, best: { speed: 20, chain: 3, streak: 2, walls: 9 }, times: {} }), true);
    assert.equal(loadProgress().best.walls, 9);
    assert.equal(loadSettings().name, 'Digga', 'beides liegt getrennt');
  });
});

test('Gesperrtes oder volles localStorage: Vorgaben statt Absturz, Speichern meldet false', () => {
  const check = (storage) => {
    assert.deepEqual(nameless(loadSettings(storage)), DEFAULTS);
    assert.equal(saveSettings(DEFAULTS, storage), false);
    assert.deepEqual(loadProgress(storage), blank());
    assert.equal(saveProgress({}, storage), false);
  };
  withStorage(blocked, () => check());          // Rahmen ohne eigenen Ursprung: schon der Zugriff wirft
  withStorage(() => null, () => check());       // manche eingebetteten Browser
  check({ getItem: blocked, setItem: blocked });
  check(null);
});

/* ------------------------------------------------------------------ Namen */
test('Ohne gespeicherten Namen wird einer gewürfelt und ist als gewürfelt erkennbar', () => {
  for (const data of [{}, { name: '' }, { name: '  \n ' }, { name: '\u200b' }]) {
    const { name } = loadSettings(holding(data));
    assert.ok(name && isRandomName(name), JSON.stringify(data));
  }
  assert.equal(loadSettings(holding({ name: ' Digga ' })).name, 'Digga');
  assert.equal(isRandomName('Digga'), false);
  assert.equal(isRandomName(''), false);
});

test('Ein gewürfelter Name bleibt nach dem Speichern derselbe und bleibt erkennbar', () => {
  const store = memory(), { name } = loadSettings(store);
  saveSettings({ ...DEFAULTS, name }, store);
  for (let i = 0; i < 20; i++) assert.equal(loadSettings(store).name, name);
  assert.ok(isRandomName(name));
});

test('Alle Würfelnamen sind sauber, kurz genug und beim Neuwürfeln nie derselbe', () => {
  const all = new Set(), random = Math.random;
  try {
    for (let i = 0; i < 1000; i++) { Math.random = () => i / 1000; all.add(randomName()); }
    for (const not of all) for (let i = 0; i < 1000; i += 7) { Math.random = () => i / 1000; assert.notEqual(randomName(not), not); }
    Math.random = () => 1 - 2 ** -53;
    assert.ok(all.has(randomName()));
  } finally { Math.random = random; }
  assert.ok(all.size >= 20, `nur ${all.size} Namen`);
  for (const n of all) {
    assert.ok(n.length > 2 && n.length <= 16, n);
    assert.equal(cleanName(n), n);
  }
});

test('cleanName: Leerraum, Steuerzeichen und unsichtbare Zeichen', () => {
  for (const [text, want] of [
    ['Digga', 'Digga'], [' \t Möwe \n\n  Mike  ', 'Möwe Mike'], ['Kai\tUwe\nX', 'Kai Uwe X'], ['Kai\u0000se\u0007r\u009f', 'Kaiser'], ['Kai\u00a0\u3000Uwe', 'Kai Uwe'],
    ['\u202eegnaps\u202c \u2066x\u2069\u200f', 'egnaps x'], ['A\u200bn\ufeffn\u00ade\u2060', 'Anne'], ['Mi\u200dke', 'Mike'], ['a \u200b b', 'a b'],
    ['Mo\u0308we', 'Möwe'], ['\u3164\u2800\u200d \ufe0f', ''], ['', ''], [undefined, ''], [null, ''], [5, ''], [{}, ''],
  ]) assert.equal(cleanName(text), want, JSON.stringify(text));
});

test('cleanName: Höchstens 16 Zeichen, Emojis bleiben ganz oder fliegen ganz raus', () => {
  const family = '👨‍👩‍👧‍👦'; // sieben Codepunkte, elf Zeichen lang
  for (const [text, want] of [
    ['12345678901234567890', '1234567890123456'], ['123456789012345 7890', '123456789012345'],
    ['12345678901234😀', '12345678901234😀'], ['123456789012345😀', '123456789012345'], ['123456789012345😀x', '123456789012345'],
    [`Fünf ${family}`, `Fünf ${family}`], [`Sechs ${family}`, 'Sechs'],
    ['1234567890123🇩🇪', '1234567890123'], ['123456789012🇩🇪', '123456789012🇩🇪'], ['1234567890123👍🏽', '1234567890123'],
    ['Ich ❤️ Kräne', 'Ich ❤️ Kräne'], ['Nr 1️⃣', 'Nr 1️⃣'], ['🏴󠁧󠁢󠁥󠁮󠁧󠁿', '🏴󠁧󠁢󠁥󠁮󠁧󠁿'], ['abc\ud83d', 'abc'],
  ]) assert.equal(cleanName(text), want, text);
});

test('cleanName: Zeichentürme aus Akzenten wachsen nicht über das HUD', () => {
  assert.equal(cleanName('Z' + '\u0336'.repeat(30) + 'ed'), 'Z\u0336\u0336\u0336ed');
});

test('cleanName: Ohne Intl.Segmenter wird trotzdem kein Emoji halbiert', async () => {
  const { Segmenter } = Intl;
  try {
    delete Intl.Segmenter;
    const old = await import('../settings.js?alt');
    assert.equal(old.cleanName(' Möwe\u202e  Mike '), 'Möwe Mike');
    assert.equal(old.cleanName('123456789012345😀'), '123456789012345');
    assert.equal(old.cleanName('12345678901234😀'), '12345678901234😀');
  } finally { Intl.Segmenter = Segmenter; }
});

test('cleanRoom: Raumcode aus Eingabe, Adress-Hash oder ganzem Link, gelesen wie codeOf in modules/net', () => {
  for (const [text, want] of [
    ['K7QXM', 'K7QXM'], ['#K7QXM', 'K7QXM'], [' k7-qx m\n', 'K7QXM'], ['abcdefghijklmnop', 'ABCDEFGHIJKL'], ['Größe 3', 'GRSSE3'], ['neu', 'NEU'],
    ['https://claude.ai/public/artifacts/ab12-cd#K7QXM', 'K7QXM'], ['Komm rein: https://claude.ai/x#K7QXM bis gleich', 'K7QXM'],
    ['https://claude.ai/public/artifacts/ab12-cd', ''], ['', ''], [undefined, ''], [null, ''], [{}, ''],
  ]) assert.equal(cleanRoom(text), want, JSON.stringify(text));
});

test('cleanRoom: Links ohne https davor, wie sie der Browser oder ein Chat anzeigt', () => {
  for (const [text, want] of [
    ['zekrom-cmd.github.io/zhop/#K7QXM', 'K7QXM'], ['hops.example#K7QXM', 'K7QXM'], ['Schau mal hops.example/spiel/#k7qxm, bis gleich', 'K7QXM'], ['# K7QXM', 'K7QXM'], ['localhost:8080/#K7QXM', 'K7QXM'],
    ['zekrom-cmd.github.io/zhop/', ''], ['hops.example', ''], ['www.hops.example/K7QXM', ''],
    ['https://hops.example/a#teil#K7QXM', 'K7QXM'], ['https://hops.example/#', ''],
  ]) assert.equal(cleanRoom(text), want, JSON.stringify(text));
});

test('cleanRoom: „Raum K7QXM“ und „Code K7QXM“, so wie man es weitersagt', () => {
  for (const [text, want] of [
    ['Raum K7QXM', 'K7QXM'], ['raum: k7qxm', 'K7QXM'], ['Code K7QXM', 'K7QXM'], [' CODE:K7QXM ', 'K7QXM'], ['Raumcode: K7QXM', 'K7QXM'], ['Raum\nK7QXM', 'K7QXM'], ['„Raum K7QXM“', 'K7QXM'], ['Raum #K7QXM', 'K7QXM'],
    ['Raum', 'RAUM'], ['Code:', 'CODE'], ['RAUM7', 'RAUM7'], ['codec', 'CODEC'], // auch das kann ein Code sein
  ]) assert.equal(cleanRoom(text), want, JSON.stringify(text));
});

test('isCode: genau so sieht ein Code aus, den das Spiel vergibt', () => {
  for (let i = 0; i < 200; i++) { const c = newCode(); assert.ok(isCode(c) && isCode(c.toLowerCase()), c); }
  for (const x of ['', 'K7QX', 'K7QXMA', 'OPEN1', 'K7QX0', 'K7QXI', 'about', 'a b c', '#K7QXM', 'K7-QXM', undefined, null, {}]) assert.equal(isCode(x), false, JSON.stringify(x));
});

test('playsOnline: Online gibt es alles, was man nicht allein spielt, und js/modes.js darf es selbst sagen', () => {
  assert.deepEqual(MODES.filter(playsOnline), MODES.filter((m) => m.online ?? !m.solo));
  for (const id of ['ffa', 'leiter', 'paket', 'lotse', 'kartoffel', 'sonder']) { assert.equal(playsOnline({ id }), true, id); assert.equal(playsOnline({ id, online: false }), false, id); }
  assert.equal(playsOnline({ id: 'scheiben', solo: true }), false); assert.equal(playsOnline({ id: 'scheiben', solo: true, online: true }), true);
  assert.equal(playsOnline(undefined), false);
});

/* ------------------------------------------------------------------- Maus */
test('cm360: Mausweg pro Drehung wie in den üblichen CS-Rechnern', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} statt ${b}`);
  near(cm360(1), 51.95);
  near(cm360(2, 400), 51.95);
  near(cm360(1.4), 37.11);
  near(cm360(1.4, 1600), 18.56);
});

/* ---------------------------------------------------------- Zurücksetzen */
test('resetSettings: Setzt genau eine Gruppe im selben Objekt zurück', () => {
  const groups = {
    maus: ['sens', 'adsSens', 'scopeSens', 'invert'], tasten: ['keys'], pad: ['padSens', 'padScope', 'padInvert', 'padAim', 'padRumble', 'padDead', 'padKeys'], bild: ['fov', 'quality', 'shake', 'fps'], ton: ['volume', 'music', 'voice'],
    hud: ['hudSize', 'feed', 'numbers', 'tips', 'flashes', 'strafe'], fadenkreuz: ['crosshair'],
  };
  const changed = () => ({
    name: 'Digga', map: 'hafen', slot: 2, skin: 3, mode: 'online', bots: 3, difficulty: 'schwer', sens: 3, adsSens: 0.5, scopeSens: 0.4, invert: true, padSens: 2, padScope: 0.3, padInvert: true, padAim: 0.5, padRumble: 0, padDead: 0.2,
    fov: 90, quality: 'hoch', shake: 0.5, fps: true, volume: 0.1, music: 0.9, voice: 0.2, hudSize: 1.2, feed: false, numbers: false, tips: false, flashes: false, strafe: true,
    crosshair: { ...DEFAULTS.crosshair, style: 'kreis', size: 3 }, keys: { ...structuredClone(DEFAULTS.keys), jump: ['KeyX'], hook: [] },
    padKeys: { ...structuredClone(DEFAULTS.padKeys), jump: ['Pad0'], next: ['Pad5'], hook: [] },
  });
  for (const [group, fields] of Object.entries(groups)) {
    const s = changed(), want = changed();
    for (const k of fields) want[k] = DEFAULTS[k];
    assert.deepEqual(resetSettings(s, group), fields, 'meldet die Felder für onSettings');
    assert.deepEqual(s, want, group);
  }
  const s = changed();
  assert.deepEqual(resetSettings(s, 'quatsch'), []);
  assert.deepEqual(s, changed());
});

test('padKeys: Gespeichertes bleibt, Kaputtes fällt auf die Vorgabe zurück, kein Knopf doppelt', () => {
  assert.deepEqual(loadSettings(memory()).padKeys, DEFAULTS.padKeys);
  const s = loadSettings(memory()), store = memory();
  Object.assign(s.padKeys, { next: ['Pad5'], prev: ['Pad4'], hook: ['Pad17'], jump: ['Pad0'], sticker: [], slot1: ['Pad12'], last: [] });
  saveSettings(s, store); assert.deepEqual(loadSettings(store).padKeys, { ...s.padKeys });
  const k = loadSettings(holding({ padKeys: { jump: ['Pad99', 'KeyW', 'Pad5', 'Pad0', 'Pad2'], hook: 7, quatsch: ['Pad1'], fire: ['Pad99'] } })).padKeys, all = Object.values(k).flat();
  assert.deepEqual(k.jump, ['Pad5', 'Pad0']); assert.deepEqual(k.fire, ['Pad7']); assert.deepEqual(k.hook, [], 'sein Knopf ist vergeben'); assert.ok(!k.quatsch); assert.deepEqual(k.pause, ['Pad9']);
  const p = loadSettings(holding({ padKeys: { pause: [], jump: ['Pad9'] } })).padKeys; assert.deepEqual(p.pause, ['Pad9'], 'die Pause ist nie leer'); assert.ok(!p.jump.includes('Pad9')); assert.equal(new Set(all).size, all.length);
});

test('Zielfernrohr: eigener Faktor für Maus und Controller, alte Stände behalten ihr Gefühl', () => {
  const of = (saved) => { const s = loadSettings(holding(saved)); return [s.adsSens, s.scopeSens, s.padScope]; };
  assert.deepEqual(of({}), [1, 1, 1]); assert.deepEqual(of({ adsSens: 0.6 }), [0.6, 0.6, 0.6]); assert.deepEqual(of({ adsSens: 0.6, scopeSens: 1.2, padScope: 0.4 }), [0.6, 1.2, 0.4]);
});

test('Aufkleber: ohne Wahl wechselt er von selbst, eine Wahl bleibt gespeichert', () => {
  assert.equal(DEFAULTS.sticker, '');
  const store = memory(), s = loadSettings(store);
  s.sticker = 'eilt';
  saveSettings(s, store);
  assert.equal(loadSettings(store).sticker, 'eilt');
  assert.equal(loadSettings(holding({ sticker: 7 })).sticker, '');
});

test('resetSettings: crosshair und keys bleiben dieselben Objekte und hängen nicht an den Vorgaben', () => {
  const s = loadSettings(memory()), { crosshair, keys } = s;
  crosshair.size = 20; keys.jump = ['KeyX'];
  resetSettings(s, 'fadenkreuz'); resetSettings(s, 'tasten');
  assert.equal(s.crosshair, crosshair, 'wer sich crosshair gemerkt hat, sieht die Vorgabe');
  assert.equal(s.keys, keys);
  assert.deepEqual([crosshair.size, keys.jump], [DEFAULTS.crosshair.size, ['Space']]);
  keys.jump.push('KeyX'); crosshair.gap = 19;
  assert.deepEqual(DEFAULTS.keys.jump, ['Space']);
  assert.notEqual(DEFAULTS.crosshair.gap, 19);
});

/* ------------------------------------------------------------ Fortschritt */
test('Fortschritt: Speichern und Laden, jedes Mal ein eigenes Objekt', () => {
  const store = memory(), p = loadProgress(store);
  assert.deepEqual(p, blank());
  p.tips.hop = true; p.tips.slide = 3; p.best.speed = 27.4; p.best.chain = 11; p.times['parkour-1'] = 61.25; p.played.maps.kranplatz = true;
  assert.equal(saveProgress(p, store), true);
  assert.deepEqual(loadProgress(store), { tips: { hop: true, slide: 3 }, best: { speed: 27.4, chain: 11, streak: 0, walls: 0, air: 0, surf: 0, flow: 0, parcels: 0 }, times: { 'parkour-1': 61.25 }, played: { maps: { kranplatz: true }, rules: {} } });
  assert.deepEqual(loadProgress(memory()), blank());
});

test('Fortschritt: Kaputtes fliegt einzeln raus', () => {
  for (const text of ['', '{', 'null', '7', '[]', '{"tips":5,"best":null,"times":"x","played":7}', '{"tips":[true],"best":[1],"times":[2],"played":[3]}', '{"played":{"maps":[1],"rules":"ffa"}}']) assert.deepEqual(loadProgress(holding(text)), blank(), text);
  assert.deepEqual(
    loadProgress(holding('{"tips":{"a":true,"b":"ja","c":null,"d":2,"e":{}},"best":{"speed":"30","chain":-1,"streak":1e999,"walls":4,"alt":9},"times":{"a":12.5,"b":0,"c":-3,"d":"1","e":1e999},"played":{"maps":{"a":true,"b":"2020-02-29","c":"gestern","d":1,"e":null,"f":false},"rules":{"ffa":true,"leiter":"ja"},"alt":{}},"extra":1}')),
    { tips: { a: true, d: 2 }, best: { speed: 0, chain: 0, streak: 0, walls: 4, air: 0, surf: 0, flow: 0, parcels: 0 }, times: { a: 12.5 }, played: { maps: { a: true, b: '2020-02-29' }, rules: { ffa: true } } },
  );
});

/* ------------------------------------------------------- Schon gestartet */
test('Eine Runde wird beim ersten Mal eingetragen und bleibt gemerkt', () => {
  const store = memory(), p = loadProgress(store);
  assert.equal(notePlayed(p, 'kranplatz', 'ffa'), true);
  assert.equal(notePlayed(p, 'kranplatz', 'ffa'), false, 'nichts Neues, also nichts zu speichern');
  assert.equal(notePlayed(p, 'kranplatz', 'leiter'), true, 'andere Spielart');
  assert.equal(notePlayed(p, 'wolkenlauf', ''), true, 'Kurse haben keine');
  saveProgress(p, store);
  assert.deepEqual(loadProgress(store).played, { maps: { kranplatz: true, wolkenlauf: true }, rules: { ffa: true, leiter: true } });
});

test('Neu ist etwas erst, wenn man schon etwas von der Sorte gestartet hat', () => {
  const { played } = loadProgress(memory()), p = { played, times: {} };
  assert.deepEqual([isNew(played.maps, 'freibad'), unplayed(played.maps, 'freibad'), isNew(played.rules, 'ffa')], [false, false, false], 'sonst stünde es beim ersten Mal an allem');
  notePlayed(p, 'fahrschule', '');
  assert.deepEqual([isNew(played.maps, 'fahrschule'), isNew(played.maps, 'freibad'), isNew(played.rules, 'ffa')], [false, true, false]);
  notePlayed(p, 'freibad', 'ffa');
  assert.deepEqual([isNew(played.maps, 'freibad'), isNew(played.maps, 'gipfel'), isNew(played.rules, 'ffa'), isNew(played.rules, 'leiter')], [false, true, false, true]);
});

test('Die Tagestour ist jeden Tag neu, ungespielt aber nur vor dem ersten Mal', () => {
  const p = { played: { maps: { kranplatz: true }, rules: {} }, times: {} }, maps = p.played.maps;
  assert.deepEqual([isNew(maps, 'tour'), unplayed(maps, 'tour')], [true, true]);
  assert.equal(notePlayed(p, 'tour', '', '2026-12-30'), true); p.times.tour = 31.2;
  assert.equal(notePlayed(p, 'tour', '', '2026-12-30'), false); assert.equal(p.times.tour, 31.2);
  assert.deepEqual([isNew(maps, 'tour', '2026-12-30'), isNew(maps, 'tour', '2026-12-31'), unplayed(maps, 'tour')], [false, true, false]);
  assert.equal(notePlayed(p, 'tour', '', '2026-12-31'), true);
  assert.deepEqual([p.times.tour, isNew(maps, 'tour', '2026-12-31')], [undefined, false], 'die Bestzeit von gestern gilt heute nicht mehr');
});

test('Beim Laden zählt die Bestzeit der Tagestour nur, wenn sie von heute ist', () => {
  assert.match(today(), /^\d{4}-\d\d-\d\d$/); assert.equal(today(), dayOfTour(), 'derselbe Tag wie in js/tour.js');
  const at = (day) => loadProgress(holding({ times: { tour: 31.2, wolkenlauf: 71 }, played: { maps: { tour: day, wolkenlauf: true }, rules: {} } })).times;
  assert.deepEqual([at(today()), at('2020-01-01'), at(true)], [{ tour: 31.2, wolkenlauf: 71 }, { wolkenlauf: 71 }, { tour: 31.2, wolkenlauf: 71 }]);
});

test('Wer schon gespielt hat, bevor es gemerkt wurde: Kranplatz, Freibad, Frei für alle und was eine Zeit hat', () => {
  const had = (data) => loadProgress(holding(data)).played;
  assert.deepEqual(had({ best: { speed: 90 } }), { maps: { kranplatz: true, freibad: true }, rules: { ffa: true } });
  assert.deepEqual(had({ times: { fahrschule: 96, wolkenlauf: 71 } }), { maps: { kranplatz: true, freibad: true, fahrschule: true, wolkenlauf: true }, rules: { ffa: true } });
  assert.deepEqual(had({ tips: { again: 2 } }), { maps: { kranplatz: true, freibad: true }, rules: { ffa: true } });
  assert.deepEqual(had({ best: { speed: 90 }, played: { maps: { gipfel: true }, rules: {} } }), { maps: { gipfel: true }, rules: {} }, 'sobald etwas gemerkt ist, gilt das');
  assert.deepEqual(had({ best: { speed: 0 }, times: {}, tips: {} }), { maps: {}, rules: {} });
});
