// node --test modules/ui/test/keys.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, codeOf, check, bind, unbind, missing, actionOf } from '../keys.js';
import { DEFAULTS, resetSettings } from '../settings.js';

const fresh = () => ({ keys: structuredClone(DEFAULTS.keys) });

// Ereignisse mit den Feldern, die der Browser wirklich liefert
const key = (code, k, more) => ({ type: 'keydown', code, key: k, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, getModifierState: () => false, ...more });
const mouse = (button) => ({ type: 'mousedown', button, shiftKey: false });
const wheel = (deltaY, more) => ({ type: 'wheel', button: 0, deltaX: 0, deltaY, shiftKey: false, ...more });

// Frisches Modul mit eigenem Gedächtnis, als liefe es in einem Browser mit dieser Sprache und Tastatur
let n = 0;
async function browser(navigator) {
  Object.defineProperty(globalThis, 'navigator', { value: navigator, configurable: true });
  const m = await import(`../keys.js?${++n}`);
  return { ...m, ready: await m.layoutReady };
}
const layout = (o) => ({ getLayoutMap: async () => new Map(Object.entries(o)) });

/* --------------------------------------------------------------- Aktionen */
test('Das Menü zeigt jede Aktion genau einmal und nach Gruppen geordnet', () => {
  assert.deepEqual(ACTIONS.map((a) => a.id).sort(), Object.keys(DEFAULTS.keys).sort());
  assert.equal(new Set(ACTIONS.map((a) => a.name)).size, ACTIONS.length, 'Namen eindeutig');
  assert.deepEqual(ACTIONS.map((a) => a.group).filter((g, i, all) => g !== all[i - 1]), ['Bewegen', 'Kämpfen', 'Waffen', 'Sonstiges']);
});

/* ------------------------------------------------------------------ Codes */
test('codeOf: Tasten, Maustasten und Mausrad', () => {
  assert.equal(codeOf(key('KeyW', 'w')), 'KeyW');
  assert.equal(codeOf(mouse(0)), 'Mouse0');
  assert.equal(codeOf(mouse(4)), 'Mouse4');
  assert.equal(codeOf(wheel(100)), 'WheelDown');
  assert.equal(codeOf(wheel(-3)), 'WheelUp');
});

test('codeOf: Mit gehaltener Shift-Taste rollt das Rad waagerecht und zählt trotzdem', () => {
  assert.equal(codeOf(wheel(0, { deltaX: 100, shiftKey: true })), 'WheelDown');
  assert.equal(codeOf(wheel(-0, { deltaX: -100, shiftKey: true })), 'WheelUp');
  assert.equal(codeOf(wheel(0, { deltaX: 100 })), '', 'seitliches Wischen auf dem Touchpad ist keine Taste');
});

test('codeOf: Unbekanntes ergibt einen leeren Code', () => {
  assert.equal(codeOf(mouse(5)), '');
  assert.equal(codeOf(wheel(0)), '');
  assert.equal(codeOf(key('', 'a')), '');
  assert.equal(codeOf(key('Unidentified', 'Unidentified')), '');
  assert.equal(codeOf({ type: 'keydown' }), '', 'so meldet sich das automatische Ausfüllen');
});

/* ----------------------------------------------------------- Beschriftung */
test('label: deutsche Namen, lang und kurz', async () => {
  const { label } = await browser({ language: 'de-DE' });
  for (const [code, long, short = long] of [
    ['Space', 'Leertaste'], ['ShiftLeft', 'Shift'], ['ShiftRight', 'Shift rechts'], ['Tab', 'Tab'],
    ['ArrowUp', 'Pfeil hoch'], ['ArrowDown', 'Pfeil runter'], ['KeyW', 'W'], ['Digit1', '1'], ['F1', 'F1'],
    ['Mouse0', 'Linke Maustaste', 'Maus links'], ['Mouse2', 'Rechte Maustaste', 'Maus rechts'], ['Mouse3', 'Daumentaste'], ['Mouse4', 'Daumentaste 2'],
    ['WheelUp', 'Mausrad hoch', 'Rad hoch'], ['WheelDown', 'Mausrad runter', 'Rad runter'],
    ['Numpad5', 'Ziffernblock 5', 'Num 5'], ['NumpadAdd', 'Ziffernblock Plus', 'Num Plus'],
    ['Semicolon', 'Ö'], ['Minus', 'ß'], ['Slash', 'Minus'], ['Comma', 'Komma'], ['IntlBackslash', '<'],
  ]) {
    assert.equal(label(code), long);
    assert.equal(label(code, true), short);
  }
});

test('label: Keine zwei Tasten heißen gleich, keine zeigt ihren rohen Code', async () => {
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map((c) => 'Key' + c), digits = [...'0123456789'];
  const codes = [
    ...letters, ...digits.map((d) => 'Digit' + d), ...digits.map((d) => 'Numpad' + d),
    ...'NumpadAdd NumpadSubtract NumpadMultiply NumpadDivide NumpadDecimal NumpadEnter'.split(' '),
    ...'Backquote Minus Equal BracketLeft BracketRight Backslash Semicolon Quote Comma Period Slash IntlBackslash'.split(' '),
    ...'Space Tab Enter Backspace CapsLock Escape ShiftLeft ShiftRight ControlLeft ControlRight AltLeft AltRight MetaLeft MetaRight ContextMenu'.split(' '),
    ...'ArrowUp ArrowDown ArrowLeft ArrowRight Insert Delete Home End PageUp PageDown PrintScreen ScrollLock Pause NumLock'.split(' '),
    ...'Mouse0 Mouse1 Mouse2 Mouse3 Mouse4 WheelUp WheelDown'.split(' '),
  ];
  for (const language of ['de-DE', 'en-US']) {
    const { label } = await browser({ language });
    for (const short of [false, true]) {
      const seen = new Map();
      for (const c of codes) {
        const l = label(c, short);
        assert.ok(l && (l !== c || ['Tab', 'Pause', 'Minus'].includes(c)), `${c} heißt „${l}“`);
        assert.ok(!seen.has(l), `${c} und ${seen.get(l)} heißen beide „${l}“`);
        seen.set(l, c);
      }
    }
  }
});

test('label: Unbekannte Codes bleiben lesbar, leere bleiben leer', async () => {
  const { label } = await browser({ language: 'de-DE' });
  assert.equal(label('IntlRo'), 'IntlRo');
  assert.equal(label(''), '');
  assert.equal(label(undefined), '');
});

test('label: Y und Z sind auf deutschen Tastaturen vertauscht, sonst nicht', async () => {
  const at = await browser({ language: 'de-AT' });
  assert.deepEqual([at.label('KeyY'), at.label('KeyZ')], ['Z', 'Y']);
  const us = await browser({ language: 'en-US' });
  assert.deepEqual([us.label('KeyY'), us.label('KeyZ'), us.label('Semicolon')], ['Y', 'Z', ';']);
  const mixed = await browser({ language: 'en-US', languages: ['en-US', 'en', 'de'] });
  assert.equal(mixed.label('KeyY'), 'Z', 'englischer Browser, aber Deutsch steht mit in der Liste');
});

test('label: Die Belegung vom Browser geht vor die Sprache', async () => {
  const german = await browser({ language: 'en-US', keyboard: layout({ KeyY: 'z', KeyZ: 'y', Semicolon: 'ö', Minus: 'ß', Comma: ',' }) });
  assert.deepEqual(['KeyY', 'KeyZ', 'Semicolon', 'Minus', 'Comma'].map((c) => german.label(c)), ['Z', 'Y', 'Ö', 'ß', 'Komma']);
  assert.equal(german.ready, true, 'layoutReady meldet, dass sich etwas geändert hat');
  const french = await browser({ language: 'de-DE', keyboard: layout({ KeyQ: 'a', KeyW: 'z', KeyA: 'q', KeyZ: 'w', KeyY: 'y', Digit1: '&' }) });
  assert.deepEqual(['KeyQ', 'KeyW', 'KeyA', 'KeyZ', 'KeyY', 'Digit1'].map((c) => french.label(c)), ['A', 'Z', 'Q', 'W', 'Y', '1']);
});

test('label: Fehlende oder gesperrte Belegung stört nicht', async () => {
  for (const keyboard of [
    undefined, {}, { getLayoutMap() { throw new TypeError('kaputt'); } },
    { getLayoutMap: async () => { throw new DOMException('gesperrt', 'SecurityError'); } }, { getLayoutMap: async () => undefined },
  ]) {
    const m = await browser({ language: 'de-DE', keyboard });
    assert.equal(m.ready, false);
    assert.equal(m.label('KeyY'), 'Z');
  }
  const none = await browser(undefined);
  assert.equal(none.label('KeyW'), 'W');
});

test('learn: Ein echter Tastendruck geht vor Sprache und Browser', async () => {
  const { label, learn } = await browser({ language: 'en-US', keyboard: layout({ KeyY: 'y', KeyZ: 'z', Semicolon: ';' }) });
  assert.equal(learn(key('Semicolon', 'ö')), true, 'neu gelernt');
  assert.equal(label('Semicolon'), 'Ö');
  assert.equal(learn(key('Semicolon', 'ö')), false, 'nichts Neues');
  assert.equal(learn(key('Backslash', '#')), true, 'auch Satzzeichen');
  assert.equal(label('Backslash'), 'Raute');
  assert.equal(learn(key('KeyY', 'Z', { shiftKey: true })), true, 'Shift ändert den Buchstaben nicht');
  assert.equal(label('KeyY'), 'Z');
});

test('learn: Wer Y oder Z verrät, verrät die andere Taste gleich mit', async () => {
  const de = await browser({ language: 'en-US' });
  assert.equal(de.learn(key('KeyY', 'z')), true);
  assert.deepEqual([de.label('KeyY'), de.label('KeyZ'), de.label('Quote')], ['Z', 'Y', 'Ä']);
  const us = await browser({ language: 'de-DE' });
  assert.equal(us.learn(key('KeyZ', 'z')), true);
  assert.deepEqual([us.label('KeyY'), us.label('KeyZ'), us.label('Quote')], ['Y', 'Z', 'Apostroph']);
});

test('learn: Wird die Tastatur umgeschaltet, zählt altes Wissen nicht mehr', async () => {
  const { label, learn } = await browser({ language: 'en-US', keyboard: layout({ KeyY: 'y', KeyZ: 'z', Quote: "'" }) });
  assert.equal(learn(key('KeyY', 'z')), true);
  assert.deepEqual(['KeyY', 'KeyZ', 'Quote'].map((c) => label(c)), ['Z', 'Y', 'Ä'], 'sonst hießen zwei Tasten Z');
  assert.equal(learn(key('KeyY', 'y')), true);
  assert.deepEqual(['KeyY', 'KeyZ', 'Quote'].map((c) => label(c)), ['Y', 'Z', 'Apostroph'], 'und wieder zurück');
});

test('learn: Sondertasten, tote Tasten und Zweitbelegung lehren nichts Falsches', async () => {
  const { label, learn } = await browser({ language: 'de-DE' });
  const held = (name) => ({ getModifierState: (m) => m === name });
  for (const e of [
    key('KeyQ', '@', { ctrlKey: true, altKey: true }), key('KeyQ', '@', held('AltGraph')), key('KeyL', '@', { altKey: true }), key('KeyR', 'p', { metaKey: true }),
    key('KeyD', 'e', { ctrlKey: true }), key('Comma', ';', { shiftKey: true }), key('Comma', ';', held('CapsLock')),
    key('KeyM', '?', { shiftKey: true }) /* Frankreich */, key('BracketLeft', 'è', { shiftKey: true }) /* Schweiz */,
    key('KeyW', 'ц'), key('KeyY', 'н') /* auf solchen Tastaturen stehen auch lateinische Buchstaben */,
    key('Equal', 'Dead'), key('Digit1', '!', { shiftKey: true }), key('Digit1', '&'),
    key('Space', ' '), key('Enter', 'Enter'), key('', 'x'), { type: 'keydown' }, mouse(0), wheel(1),
  ]) assert.equal(learn(e), false, `${e.code} ${e.key}`);
  assert.deepEqual(['KeyQ', 'KeyD', 'KeyM', 'KeyW', 'KeyY', 'KeyZ'].map((c) => label(c)), ['Q', 'D', 'M', 'W', 'Z', 'Y']);
  assert.deepEqual(['KeyL', 'KeyR'].map((c) => label(c)), ['L', 'R']);
  assert.deepEqual(['Comma', 'BracketLeft', 'Equal', 'Digit1', 'Space'].map((c) => label(c)), ['Komma', 'Ü', 'Akzent', '1', 'Leertaste']);
  assert.equal(learn(key('Minus', 'ß')), false, 'ß wird nicht zu SS');
  assert.equal(label('Minus'), 'ß');
});

/* ------------------------------------------------------------- Tastenhilfe */
test('hints: Neun Zeilen, Laufen und Waffen zusammengefasst', async () => {
  const { hints } = await browser({ language: 'de-DE' }), all = hints(fresh());
  assert.deepEqual(all.map(([name, caps]) => [name, caps]), [
    ['Laufen', ['WASD']], ['Hüpfen', ['Leertaste']], ['Sliden', ['Shift']],
    ['Greifhaken', ['E']], ['Schießen', ['Maus links']], ['Zielen', ['Maus rechts']],
    ['Waffen', ['1', 'bis', '5']], ['Nachladen', ['R']], ['Aufkleber', ['T']],
  ]);
  assert.deepEqual(all.filter(([, , spare]) => spare).map(([name]) => name), ['Schießen', 'Zielen', 'Aufkleber'], 'die drei machen zuerst Platz');
});

test('hints: Was anders belegt ist, steht einzeln da', async () => {
  const { hints } = await browser({ language: 'de-DE' }), s = fresh(), row = (name) => hints(s).find(([n]) => n === name)[1];
  bind(s, 'forward', 0, 'KeyI');
  assert.deepEqual(row('Laufen'), ['I', 'A', 'S', 'D']);
  bind(s, 'slot4', 0, 'KeyF');
  assert.deepEqual(row('Waffen'), ['1', '2', '3', 'F', '5']);
  bind(s, 'jump', 0, 'Mouse1'); bind(s, 'hook', 0, 'Mouse3'); bind(s, 'slide', 0, 'ShiftRight');
  assert.deepEqual([row('Hüpfen'), row('Greifhaken'), row('Sliden')], [['Maus Mitte'], ['Daumentaste'], ['Shift rechts']], 'kurze Namen');
  bind(s, 'slot1', 0, 'Mouse4');
  assert.deepEqual(row('Waffen'), ['Daumentaste 2', '2', '3', 'F', '5'], 'auch wenn schon die erste keine Zahl ist');
});

test('hints: Auch andere Reihen haben einen Namen', async () => {
  const { hints } = await browser({ language: 'de-DE' }), s = fresh(), row = (name) => hints(s).find(([n]) => n === name)[1];
  for (const [id, c] of [['forward', 'ArrowUp'], ['left', 'ArrowLeft'], ['back', 'ArrowDown'], ['right', 'ArrowRight']]) bind(s, id, 0, c);
  assert.deepEqual(row('Laufen'), ['Pfeiltasten']);
  for (let i = 1; i < 6; i++) bind(s, 'slot' + i, 0, 'Numpad' + i);
  assert.deepEqual(row('Waffen'), ['Num 1', 'bis', 'Num 5']);
  for (let i = 1; i < 6; i++) bind(s, 'slot' + i, 0, 'Digit' + (6 - i));
  assert.deepEqual(row('Waffen'), ['5', '4', '3', '2', '1'], 'rückwärts ist keine Reihe');
  const { hints: french } = await browser({ language: 'fr-FR', keyboard: layout({ KeyQ: 'a', KeyW: 'z', KeyA: 'q', KeyZ: 'w' }) });
  assert.deepEqual(french(fresh())[0], ['Laufen', ['ZQSD']], 'dieselben Stellen heißen dort anders');
  const { hints: dvorak } = await browser({ language: 'en-US', keyboard: layout({ KeyW: ',', KeyS: 'o', KeyD: 'e' }) });
  assert.deepEqual(dvorak(fresh())[0], ['Laufen', ['Komma', 'A', 'O', 'E']]);
});

test('hints: Ohne Taste fehlt die Zeile oder nur die eine Richtung', async () => {
  const { hints } = await browser({ language: 'de-DE' }), s = fresh();
  s.keys.hook = []; s.keys.back = []; s.keys.slot5 = [];
  assert.deepEqual(hints(s).map(([name, caps]) => `${name} ${caps.join()}`), ['Laufen W,A,D', 'Hüpfen Leertaste', 'Sliden Shift', 'Schießen Maus links', 'Zielen Maus rechts', 'Waffen 1,2,3,4', 'Nachladen R', 'Aufkleber T']);
  for (const id of ['forward', 'left', 'right']) s.keys[id] = [];
  assert.equal(hints(s)[0][0], 'Hüpfen');
});

/* --------------------------------------------------------------- Belegung */
test('check: Tasten, die dem Browser gehören, werden mit Begründung abgelehnt', () => {
  for (const code of ['ControlLeft', 'ControlRight', 'MetaLeft', 'MetaRight', 'OSLeft', 'Escape', 'F5', 'F11', 'F12', 'ContextMenu', '', undefined, null, 7, 'Kein Code'])
    assert.match(check(code) ?? '', /^[A-ZÄÖÜ].*\.$/, `${code} braucht einen Satz`);
  assert.match(check('ControlLeft'), /Tab/, 'nennt den Grund: Strg und W schließt den Tab');
  for (const code of ['KeyW', 'Space', 'Tab', 'ShiftLeft', 'AltLeft', 'F1', 'F4', 'IntlBackslash', 'Mouse4', 'WheelUp']) assert.equal(check(code), null, code);
});

test('bind: Ersetzt den Platz, füllt den zweiten und bleibt bei zwei Codes', () => {
  const s = fresh();
  assert.deepEqual(bind(s, 'jump', 0, 'KeyX'), { ok: true, error: null, taken: null });
  assert.deepEqual(s.keys.jump, ['KeyX']);
  bind(s, 'jump', 1, 'KeyV');
  assert.deepEqual(s.keys.jump, ['KeyX', 'KeyV']);
  bind(s, 'jump', 1, 'KeyB');
  assert.deepEqual(s.keys.jump, ['KeyX', 'KeyB']);
  bind(s, 'jump', 2, 'KeyN');
  assert.deepEqual(s.keys.jump, ['KeyX', 'KeyN'], 'einen dritten Platz gibt es nicht');
  s.keys.jump = [];
  bind(s, 'jump', 1, 'KeyM');
  assert.deepEqual(s.keys.jump, ['KeyM'], 'keine Lücke, wenn der erste Platz leer ist');
});

test('bind: Nimmt die Taste der anderen Aktion weg und sagt, welcher', () => {
  const s = fresh();
  assert.deepEqual(bind(s, 'jump', 1, 'KeyE'), { ok: true, error: null, taken: 'hook' });
  assert.deepEqual(s.keys.jump, ['Space', 'KeyE']);
  assert.deepEqual(s.keys.hook, ['Mouse3']);
  assert.equal(bind(s, 'reload', 0, 'KeyQ').taken, 'last');
  assert.deepEqual(s.keys.last, []);
});

test('bind: Liegt die Taste schon auf derselben Aktion, geht nichts verloren', () => {
  const s = fresh();
  assert.deepEqual(bind(s, 'slide', 0, 'ShiftLeft'), { ok: true, error: null, taken: null });
  assert.deepEqual(s.keys.slide, ['ShiftLeft', 'KeyC']);
  assert.equal(bind(s, 'slide', 0, 'KeyC').taken, null);
  assert.deepEqual(s.keys.slide, ['KeyC', 'ShiftLeft'], 'die beiden Plätze tauschen');
  bind(s, 'jump', 1, 'Space');
  assert.deepEqual(s.keys.jump, ['Space']);
});

test('bind: Verbotene Taste oder unbekannte Aktion ändert nichts', () => {
  const s = fresh();
  for (const [action, code] of [['jump', 'Escape'], ['jump', ''], ['fliegen', 'KeyE'], ['toString', 'KeyE']]) {
    const r = bind(s, action, 0, code);
    assert.equal(r.ok, false);
    assert.match(r.error, /^[A-ZÄÖÜ].*\.$/);
    assert.equal(r.taken, null);
  }
  assert.deepEqual(s, fresh());
});

test('bind: Das Mausrad geht nur für Aktionen, die man nicht halten muss', () => {
  const s = fresh();
  for (const action of ['forward', 'back', 'left', 'right', 'slide', 'hook', 'ads', 'scores']) assert.match(bind(s, action, 0, 'WheelUp').error ?? '', /Mausrad/, action);
  assert.deepEqual(s, fresh());
  assert.deepEqual(bind(s, 'jump', 1, 'WheelUp'), { ok: true, error: null, taken: 'prev' });
  assert.equal(bind(s, 'fire', 1, 'WheelDown').ok, true);
});

test('unbind: Leert genau einen Platz', () => {
  const s = fresh();
  assert.equal(unbind(s, 'hook', 0), 'KeyE');
  assert.deepEqual(s.keys.hook, ['Mouse3']);
  assert.equal(unbind(s, 'hook', 1), null);
  assert.equal(unbind(s, 'hook', -1), null);
  assert.equal(unbind(s, 'fliegen', 0), null);
  assert.deepEqual(s.keys.hook, ['Mouse3']);
});

test('missing: Nennt Aktionen ohne Belegung', () => {
  const s = fresh();
  assert.deepEqual(missing(s), []);
  unbind(s, 'reload', 0);
  bind(s, 'fire', 1, 'Space');
  assert.deepEqual(missing(s), ['jump', 'reload'], 'in Menüreihenfolge');
});

test('actionOf: Findet die Aktion und bleibt nach jeder Änderung aktuell', () => {
  const s = fresh();
  assert.deepEqual(['KeyE', 'Mouse3', 'WheelDown', 'KeyG', ''].map((c) => actionOf(s, c)), ['hook', 'hook', 'next', null, null]);
  bind(s, 'hook', 0, 'KeyG');
  assert.deepEqual(['KeyE', 'KeyG'].map((c) => actionOf(s, c)), [null, 'hook']);
  bind(s, 'reload', 1, 'KeyG');
  assert.equal(actionOf(s, 'KeyG'), 'reload');
  unbind(s, 'reload', 1);
  assert.equal(actionOf(s, 'KeyG'), null);
  resetSettings(s, 'tasten');
  assert.equal(actionOf(s, 'KeyE'), 'hook');
  s.keys.jump = ['KeyB'];
  assert.deepEqual(['KeyB', 'Space'].map((c) => actionOf(s, c)), ['jump', null], 'auch an bind vorbei geändert');
  s.keys = structuredClone(DEFAULTS.keys);
  assert.deepEqual(['KeyB', 'Space'].map((c) => actionOf(s, c)), [null, 'jump'], 'auch komplett ausgetauscht');
});

test('actionOf: Zwei Einstellungen kommen sich nicht in die Quere', () => {
  const a = fresh(), b = fresh();
  bind(a, 'jump', 0, 'KeyE');
  assert.equal(actionOf(a, 'KeyE'), 'jump');
  assert.equal(actionOf(b, 'KeyE'), 'hook');
  assert.equal(actionOf(a, 'KeyE'), 'jump');
});

/* ------------------------------------------------------------ Controller */
test('Mit dem Controller nennen Hilfe und capOf seine Knöpfe, sonst bleibt alles bei den Tasten', async () => {
  const { PAD } = await import('../../../js/pad.js'), { hints, capOf } = await browser({ language: 'de-DE' }), s = fresh(), before = JSON.stringify(hints(s));
  assert.equal(capOf(s, 'jump', true), 'Leertaste');
  Object.assign(PAD, { on: true, kind: 'ps' });
  try {
    assert.equal(capOf(s, 'jump'), 'L1'); assert.equal(capOf(s, 'slot1'), '', 'Waffe 1 bis 5 liegen dort nicht');
    assert.deepEqual(hints(s).map(([n]) => n), JSON.parse(before).map(([n]) => n)); assert.ok(hints(s).every(([, caps]) => caps[0]));
  } finally { Object.assign(PAD, { on: false, kind: 'xbox' }); }
  assert.equal(JSON.stringify(hints(s)), before);
});

test('bindPad: legt jeden Knopf um, tauscht statt eine Aktion leer zu räumen, die Pause geht nie verloren', async () => {
  const { PAD, PAD_KEYS, padCap } = await import('../../../js/pad.js'), { bindPad, missingPad, hints } = await browser({ language: 'de-DE' }), s = { padKeys: structuredClone(PAD_KEYS) }, k = s.padKeys;
  assert.deepEqual(bindPad(s, 'next', 0, 'Pad5'), { ok: true, error: null, taken: 'hook', swapped: 'Pad3' }); assert.deepEqual([k.next, k.hook], [['Pad5', 'Pad15'], ['Pad3']]);
  assert.deepEqual(bindPad(s, 'prev', 0, 'Pad4'), { ok: true, error: null, taken: 'jump', swapped: null }); assert.deepEqual([k.prev, k.jump], [['Pad4'], ['Pad0']], 'Springen hat noch ✕');
  assert.equal(bindPad(s, 'hook', 0, 'Pad0').swapped, 'Pad3'); assert.equal(bindPad(s, 'reload', 1, 'Pad1').taken, 'slide'); assert.deepEqual([k.hook, k.jump, k.reload, k.slide], [['Pad0'], ['Pad3'], ['Pad2', 'Pad1'], ['Pad11']]);
  assert.deepEqual(missingPad(s), []); assert.equal(bindPad(s, 'slot1', 0, 'Pad12').swapped, null); assert.deepEqual(missingPad(s), ['sticker']);
  const before = JSON.stringify(k); assert.match(bindPad(s, 'slot2', 0, 'Pad9').error, /Pause/); assert.ok(bindPad(s, 'jump', 0, 'KeyW').error && bindPad(s, 'quatsch', 0, 'Pad1').error); assert.equal(JSON.stringify(k), before);
  assert.deepEqual(bindPad(s, 'jump', 0, 'Pad9'), { ok: true, error: null, taken: 'pause', swapped: 'Pad3' }); assert.equal(bindPad(s, 'pause', 0, 'Pad17').ok, true); assert.deepEqual([k.jump, k.pause], [['Pad9'], ['Pad17']], 'auch Options lässt sich umlegen');
  const was = PAD.keys; Object.assign(PAD, { on: true, kind: 'ps', keys: k });
  try { assert.equal(padCap('hook'), '✕'); assert.equal(padCap('next'), 'R1'); assert.ok(!hints(s).some(([n]) => n === 'Aufkleber'), 'ohne Knopf keine Hilfe'); } finally { Object.assign(PAD, { on: false, kind: 'xbox', keys: was }); }
});

test('nearest: nimmt den Nachbarn, zur Seite nur auf gleicher Höhe', async () => {
  const { nearest } = await import('../nav.js'), me = { x: 0, y: 0, w: 100, h: 40 };
  const list = [{ x: 110, y: 0, w: 100, h: 40 }, { x: 0, y: 50, w: 100, h: 40 }, { x: 110, y: 50, w: 100, h: 40 }, { x: 0, y: 100, w: 210, h: 40 }];
  assert.equal(nearest(me, list, 'right'), 0); assert.equal(nearest(me, list, 'down'), 1); assert.equal(nearest(me, list, 'left'), -1); assert.equal(nearest(me, list, 'up'), -1);
  assert.equal(nearest(list[3], [me, ...list.slice(0, 3)], 'up'), 2); assert.equal(nearest(me, [list[2]], 'right'), -1);
});

test('nearest: überspringt keine Zeile, auch wenn die nächste nur rechts außen etwas hat', async () => {
  const { nearest } = await import('../nav.js'), reset = { x: 0, y: 400, w: 80, h: 30 }, rows = [{ x: 0, y: 100, w: 300, h: 16 }, { x: 260, y: 200, w: 40, h: 20 }, { x: 260, y: 300, w: 40, h: 20 }];
  assert.equal(nearest(reset, rows, 'up'), 2); assert.equal(nearest(rows[2], [rows[0], rows[1], reset], 'up'), 1); assert.equal(nearest(rows[2], [rows[0], rows[1], reset], 'down'), 2);
});

test('nearest: Liegen zwei gleich nah, ist es der linke, auch bei krummen Breiten', async () => {
  const { nearest } = await import('../nav.js'), wide = { x: 0, y: 0, w: 200, h: 40 };
  for (const e of [-0.4, 0, 0.4]) assert.equal(nearest(wide, [{ x: 0, y: 50, w: 98.4 + e, h: 40 }, { x: 101, y: 50, w: 98.4, h: 40 }], 'down'), 0);
});
