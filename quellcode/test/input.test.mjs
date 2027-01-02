// Maus und Tasten ohne Browser: node test/input.test.mjs. Der Ersatz unten verhält sich beim Mausfang wie Chrome.
let bad = 0;
const ok = (name, good, info = '') => { if (!good) bad++; console.log(good ? 'ok  ' : 'FAIL', name, info); };
const later = globalThis.setTimeout, FAST = 10; // die Uhr läuft zehnmal so schnell
const wait = (ms) => new Promise((r) => later(r, ms / FAST));
globalThis.setTimeout = (fn, ms = 0) => later(fn, ms / FAST);
globalThis.HTMLInputElement = class { constructor(type) { this.type = type; } }; globalThis.HTMLSelectElement = class {};
globalThis.PointerEvent = class {};
Object.assign(globalThis, { innerWidth: 1000, innerHeight: 600 });

const { createInput } = await import('../js/input.js');
const DEG = 0.022 * Math.PI / 180 * 1.6;
// policy(nr) sagt, was der n-te Versuch macht: Verzögerung in ms oder Name des Fehlers
function room({ focus = true, policy = () => 20, early = false } = {}) {
  const on = {}, listen = (t, fn) => (on[t] ??= []).push(fn), log = [];
  const R = { on, log, focus, policy, tries: 0, exits: 0, now: 0 };
  const fire = R.fire = (type, more = {}) => { const e = { type, prevented: false, preventDefault() { this.prevented = true; }, target: null, timeStamp: R.now, ...more }; for (const fn of on[type] ?? []) fn(e); return e; };
  const doc = globalThis.document = { pointerLockElement: null, hidden: false, addEventListener: listen, documentElement: { addEventListener: listen }, hasFocus: () => R.focus, exitPointerLock() { R.exits++; if (!doc.pointerLockElement) return; doc.pointerLockElement = null; later(() => fire('pointerlockchange'), 0); } };
  globalThis.addEventListener = listen;
  globalThis.focus = () => { R.focus = true; };
  const canvas = { requestPointerLock() {
    const nr = R.tries++, p = R.policy(nr);
    if (doc.pointerLockElement === canvas) return Promise.resolve(); // schon gefangen: Chrome sagt Ja, meldet aber nichts
    if (typeof p === 'string') return Promise.reject(Object.assign(new Error(p === 'sandbox' ? 'the frame is sandboxed' : p), { name: p === 'sandbox' ? 'SecurityError' : p }));
    return new Promise((r) => setTimeout(() => { doc.pointerLockElement = canvas; fire('pointerlockchange'); r(); }, p));
  } };
  if (early) doc.pointerLockElement = canvas;
  R.I = createInput(canvas, { settings: {}, onLock: (v) => log.push(v ? 'fang' : 'los'), onAway: () => log.push('weg'), onKey: (e) => log.push(e.code) });
  R.I.active = true;
  R.held = () => doc.pointerLockElement === canvas;
  R.esc = () => { doc.pointerLockElement = null; fire('pointerlockchange'); R.policy = (n) => (n < R.tries + 3 ? 'NotAllowedError' : 20); }; // Esc bei gefangener Maus sieht nur Chrome, die Seite bekommt keine Taste
  R.move = (parts, more = {}) => { // Chrome meldet jede Bewegung zweimal, als pointermove und als mousemove
    const sum = parts.reduce((a, x) => a + x, 0), e = { movementX: sum, movementY: 0, buttons: 0, clientX: 500, clientY: 300, ...more };
    fire('pointermove', { ...e, ...(parts.plain ? {} : { getCoalescedEvents: () => parts.map((movementX) => ({ movementX, movementY: 0 })) }) }); fire('mousemove', e);
  };
  R.key = (code, more) => fire('keydown', { code, key: code, ...more }); R.up = (code) => fire('keyup', { code });
  R.slots = (events) => { let slot = 0, n = 0; for (const d of events) { R.now += 16; fire('wheel', typeof d === 'number' ? { deltaY: d } : d); const s = R.I.take(slot).slot; if (s >= 0) { slot = s; n++; } } return n; };
  return R;
}

/* ------------------------------------------------------------------ Mausfang */
{ const R = room({ policy: () => 300 }); R.I.lock(); await wait(80); R.I.active = false; R.I.unlock(); await wait(1500);
  ok('Esc, während der Fang noch unterwegs ist: Maus ist danach frei', !R.held() && !R.I.locked, R.log.join(' ')); }
{ const R = room({ policy: () => 300 }); R.I.lock(); await wait(60); R.I.lock(); await wait(2500);
  ok('Doppeltes lock() behält den Fang', R.held() && R.I.locked && R.exits === 0, `${R.exits}x losgelassen`); }
{ const R = room({ policy: () => 300 }); R.I.lock(); await wait(60); R.I.unlock(); await wait(60); const p = R.I.lock(); await wait(2500);
  ok('Spielen, Esc, Weiter kurz hintereinander: gefangen', R.held() && await p === true && R.exits === 0); }
{ const R = room({ policy: () => 100 }); R.I.lock(); setTimeout(() => R.esc(), 101); await wait(3000);
  ok('Esc im selben Moment, in dem der Fang klappt: kein neuer Versuch', !R.held() && !R.I.trying, `${R.tries} Versuche`); }
{ const R = room(); await R.I.lock(); R.I.lock(); await wait(2500); ok('lock() bei gefangener Maus löst nichts', R.held() && R.exits === 0); }
{ const R = room({ policy: (n) => (n < 5 ? 'NotAllowedError' : 20) }); ok('Sperre von Chrome nach Esc wird abgewartet', await R.I.lock() === true && R.held()); }
{ const R = room({ policy: () => 'sandbox' }); await R.I.lock(); ok('Fang verboten: ohne Fang spielen, Hinweis zeigen', R.I.soft && R.I.denied); }
{ const R = room({ policy: () => 'WrongDocumentError', focus: false }); await R.I.lock();
  ok('Fenster ohne Fokus: kein Spiel ohne Fang, kein Fehlalarm', !R.I.soft && !R.I.denied && !R.I.trying); }
{ const R = room(); await R.I.lock(); R.I.unlock(); await wait(20); R.policy = () => 'NotAllowedError'; await R.I.lock();
  ok('Ging der Fang schon einmal: nie ohne weiterspielen', !R.I.soft && !R.I.denied && !R.I.trying); }
{ const R = room({ policy: () => 'NotAllowedError' }); R.I.lock(); R.fire('blur'); ok('Fenster verlassen, bevor die Maus gefangen ist: Bescheid sagen', R.log.includes('weg'));
  const S = room(); await S.I.lock(); S.fire('blur'); ok('Mit gefangener Maus meldet sich nur der Browser', !S.log.includes('weg')); }

{ const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator'), as = (vendor) => Object.defineProperty(globalThis, 'navigator', { value: { vendor }, configurable: true, writable: true });
  const last = (R, parts) => { const e = { movementX: parts.at(-1), movementY: 0, buttons: 0, clientX: 500, clientY: 300 }; R.fire('pointermove', { ...e, getCoalescedEvents: () => parts.map((movementX) => ({ movementX, movementY: 0 })) }); R.fire('mousemove', e); };
  as('Apple Computer, Inc.'); const S = room(); await S.I.lock(); last(S, [4, 4, 4, 4]); ok('Safari meldet nur das letzte Teil: Alle Teile zählen', Math.abs(S.I.yaw + 16 * DEG) < 1e-9, S.I.yaw.toFixed(5));
  S.fire('mousemove', { movementX: 4, movementY: 0, buttons: 0 }); ok('Ohne Teile zählt die Bewegung selbst, nichts doppelt', Math.abs(S.I.yaw + 20 * DEG) < 1e-9);
  last(S, [4, 9000, 4]); ok('Ein Riesensprung fliegt auch dort raus', Math.abs(S.I.yaw + 28 * DEG) < 1e-9);
  as('Google Inc.'); const C = room(); await C.I.lock(); C.move([4, 4, 4, 4]); ok('Chrome zählt schon selbst zusammen', Math.abs(C.I.yaw + 16 * DEG) < 1e-9);
  if (was) Object.defineProperty(globalThis, 'navigator', was); else delete globalThis.navigator; }
{ const { PAD } = await import('../js/pad.js'), R = room(); PAD.on = true; await R.I.lock(); R.move([50]); ok('Runde mit dem Controller: kein Fang, Maus zählt nicht', R.I.free && !R.held() && R.I.yaw === 0);
  PAD.on = false; R.move([50]); ok('Griff zur Maus: Sie schaut sich sofort um, auch ohne Klick', Math.abs(R.I.yaw + 50 * DEG) < 1e-9, R.I.yaw.toFixed(4));
  R.key('KeyW'); await wait(200); ok('Die erste Taste fängt die Maus', R.held() && R.I.locked && !R.I.free && R.I.held('forward')); }

/* ------------------------------------------------------------------ Haken und Schuss */
{ const R = room(); await R.I.lock(); R.I.yaw = 1; R.key('KeyE'); R.I.yaw = 1.4; const a = R.I.take(), b = R.I.take();
  ok('Haken fliegt dorthin, wo man beim Drücken hinsah, danach folgt der Blick wieder', a.hookTap && a.exact && a.yaw === 1 && !b.hookTap && !b.exact && b.yaw === 1.4); R.up('KeyE');
  R.I.yaw = 0.5; R.key('KeyE'); R.up('KeyE'); R.I.yaw = 3; R.I.pitch = 0; R.I.mute(); const c = R.I.take();
  ok('E vor dem Einstieg gedrückt: Der Haken fliegt in die neue Blickrichtung', c.hookTap && c.yaw === 3 && c.pitch === 0, String(c.yaw)); }

/* ----------------------------------------------------------------- Mausbewegung */
{ const R = room(); await R.I.lock(); const turned = (parts, more) => { const a = R.I.yaw; R.move(parts, more); return Math.round((a - R.I.yaw) / DEG); };
  ok('Normale Bewegung zählt genau einmal', turned([5, 7, 8]) === 20);
  ok('Schneller Schwenk kommt ganz an', turned(Array(40).fill(100)) === 4000 && turned(Array(40).fill(-100)) === -4000);
  ok('Riesensprung fliegt raus, der Rest bleibt', turned([10, 9000, 12]) === 22 && turned([-800, 3000]) === -800);
  const plain = (x) => Object.assign([x], { plain: true });
  ok('Geht auch ohne getCoalescedEvents', turned(plain(30)) === 30 && turned(plain(9000)) === 0 && turned(Object.assign([], { plain: true }), { movementX: 12 }) === 12); }

/* --------------------------------------------------------------- Tasten und Rad */
{ const R = room({ policy: () => 'sandbox' }); await R.I.lock(); R.focus = false; R.fire('mousedown', { button: 0 });
  ok('Klick ins eingebettete Spiel holt die Tastatur zurück', R.focus);
  R.move([1], { buttons: 1 }); const a = R.I.held('fire'); R.move([1], { buttons: 0 }); ok('Maustaste daneben losgelassen: kein Dauerfeuer', a && !R.I.held('fire'));
  const S = room(); await S.I.lock(); S.fire('mousedown', { button: 0 }); S.move([1], { buttons: 0 }); ok('Mit Mausfang zählt buttons nicht (Rohdaten unter Windows)', S.I.held('fire')); }
{ const R = room(); R.key('KeyW'); R.I.active = false; R.I.clear(); R.key('ShiftLeft'); R.I.active = true;
  const a = R.I.take(); ok('Über „Weiter“ gehaltene Tasten zählen', a.f === 1 && a.slide);
  R.I.active = false; R.I.clear(); R.up('KeyW'); R.I.active = true; ok('In der Pause losgelassen zählt nicht mehr', R.I.take().f === 0 && R.I.take().slide);
  R.fire('blur'); R.I.active = false; R.I.active = true; ok('Nach einem Fensterwechsel hängt keine Taste', !R.I.take().slide);
  const S = room(); await S.I.lock(); S.key('KeyW'); S.esc(); S.I.active = false; S.I.active = true; ok('W seit vor dem Esc gehalten: zählt nicht, Chrome verschweigt das Loslassen', S.I.take().f === 0);
  const V = room({ policy: () => 'sandbox' }); await V.I.lock(); V.key('KeyW'); V.fire('fullscreenchange'); ok('Ohne Fang aus dem Vollbild: Pause, keine Taste hängt', V.log.includes('weg') && V.I.take().f === 0); }
// F mitten in der Runde beendet das Vollbild. Firefox lässt dabei die Maus los und meldet das mal vor, mal nach dem Ende vom Vollbild. Chrome hält sie fest.
for (const [name, order] of [['meldet es davor', 5], ['meldet es danach', 300]]) {
  const R = room({ policy: (n) => (n ? 150 : 20) }); await R.I.lock(); R.key('KeyW'); R.log.length = 0;
  const step = async () => { document.pointerLockElement = null; setTimeout(() => R.fire('pointerlockchange'), order); await wait(150); };
  const done = R.I.keep(step); await wait(60); const mid = R.I.trying; await done; await wait(400);
  ok(`Firefox, F raus aus dem Vollbild, ${name}: weiter mit gefangener Maus, W läuft durch`, mid && R.held() && R.I.locked && !R.I.trying && !R.log.includes('los') && R.I.take().f === 1, `${R.log.join(' ') || 'nichts'}, ${R.tries} Versuche`);
  R.esc(); await wait(60); ok('Esc danach macht ganz normal Pause', R.log.at(-1) === 'los' && !R.I.locked && R.I.take().f === 0);
}
{ const R = room(); await R.I.lock(); const n = R.tries; await R.I.keep(() => wait(100)); ok('Chrome, F raus aus dem Vollbild: Der Fang bleibt, kein zweiter Versuch', R.held() && R.tries === n && !R.I.trying && !R.log.includes('los'), `${R.tries} Versuche`);
  const S = room({ policy: (k) => (k ? 'NotAllowedError' : 20) }); await S.I.lock(); S.key('KeyW'); await S.I.keep(async () => { document.pointerLockElement = null; S.fire('pointerlockchange'); }); ok('Klappt der neue Fang nicht: Pause, keine Taste hängt', S.log.at(-1) === 'los' && !S.I.trying && S.I.take().f === 0, S.log.join(' '));
  const T = room({ policy: (k) => (k ? 400 : 20) }); await T.I.lock(); const p = T.I.keep(async () => { document.pointerLockElement = null; T.fire('pointerlockchange'); }); await wait(100); T.key('Escape'); T.I.active = false; T.I.unlock(); await p; await wait(600); ok('Esc, bevor die Maus wieder da ist: Sie bleibt frei', !T.held() && !T.I.locked && !T.I.trying, T.log.join(' '));
  const V = room(); V.I.active = false; await V.I.keep(() => wait(20)); ok('Vollbild aus dem Menü beenden fängt keine Maus', V.tries === 0 && !V.I.trying); }
{ const R = room(); R.I.active = false; R.key('MetaLeft', { metaKey: true }); R.key('KeyA', { metaKey: true }); R.up('MetaLeft'); R.I.active = true;
  ok('Cmd+A im Namensfeld: Du läufst nicht von selbst los, auch wenn der Mac das Loslassen verschweigt', R.I.take().r === 0); }
{ const R = room(); R.I.active = false; for (const type of ['range', 'text']) R.key('Escape', { target: new HTMLInputElement(type) }); R.key('Escape', { target: new HTMLSelectElement() });
  ok('Regler angefasst: Esc geht danach trotzdem, im Namensfeld gehört die Taste dem Feld', R.log.filter((x) => x === 'Escape').length === 1, R.log.join(' ')); }
{ const R = room({ early: true }), at = R.I.yaw; await R.I.lock(); R.move([100]); ok('Früher Klick, die Maus war vor der Eingabe da: Das Spiel weiß es und dreht den Blick', R.I.locked && R.I.everLocked && !R.I.trying && R.I.yaw !== at, `${R.tries} Versuch, Blick ${R.I.yaw.toFixed(3)}`);
  R.esc(); await wait(60); ok('Esc danach macht Pause', !R.I.locked && R.log.at(-1) === 'los'); }
{ const R = room(), swallowed = (type, code, key = code) => R.fire(type, { code, key }).prevented;
  ok('Alt angetippt: Firefox klappt beim Loslassen keine Menüleiste auf', swallowed('keydown', 'AltLeft', 'Alt') && swallowed('keyup', 'AltLeft', 'Alt'));
  ok('Suche, Adresszeile, Rückfrage und Menü bleiben im Spiel zu', ['F1', 'F3', 'F6', 'F7', 'F10'].every((c) => swallowed('keydown', c)));
  ok('Neuladen, Vollbild und Werkzeuge gehen weiter', !['F5', 'F11', 'F12'].some((c) => swallowed('keydown', c)));
  R.I.active = false; ok('Im Menü gehört Alt dem Browser', !swallowed('keyup', 'AltLeft', 'Alt') && !swallowed('keydown', 'F3')); }
{ const R = room(); const rest = () => { R.now += 1000; };
  ok('Eine Raste, eine Waffe', R.slots([100]) === 1 && R.slots([100, 100, 100]) === 3); rest();
  { const n = R.slots(Array(12).fill(8)); ok('Feines Rad: zwölf kleine Stücke sind eine Raste', n === 1, `${n} Wechsel`); } rest();
  ok('Rad mit einer Zeile je Raste, schnell gedreht', R.slots(Array(3).fill({ deltaY: 33.3, wheelDeltaY: -120 })) === 3); rest();
  ok('Langer Wisch auf dem Trackpad: eine Waffe je 100', R.slots(Array(30).fill(10)) === 3); rest();
  ok('Umgekehrt drehen schaltet sofort zurück', R.slots([100, -100, 100]) === 3); }

{ const R = room({ settings: {} }); R.key('KeyR'); const a = R.I.take(); R.up('KeyR'); ok('Ohne eigene Taste inspiziert Nachladen mit', a.reload && !a.inspect && !a.loadOnly); }

console.log(bad ? `\n${bad} Fehler` : '\nalles grün');
process.exit(bad ? 1 : 0);
