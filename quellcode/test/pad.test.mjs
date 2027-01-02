// Controller ohne Browser: Sticks, Zielhilfe, Knöpfe, Menü. Aufruf: node test/pad.test.mjs
let bad = 0;
const ok = (name, good, info = '') => { if (!good) bad++; console.log(good ? 'ok  ' : 'FAIL', name, info); };
const on = {}; globalThis.addEventListener = (t, fn) => (on[t] ??= []).push(fn); globalThis.document = { hidden: false };
const { PAD, PAD_KEYS, padName, padCap, padSkip, stick, steer, turn, createPad } = await import('../js/pad.js'), { createAssist } = await import('../js/pad-aim.js'), { createBus } = await import('../js/bus.js');
const near = (a, b, e = 0.02) => Math.abs(a - b) < e;

/* Sticks */
ok('In der Totzone passiert nichts', stick(0.06, -0.06, 0.1).m === 0 && near(stick(0.11, 0, 0.1).m, 0.012));
ok('Schräg am Rand ist auch voll', near(stick(0.68, -0.68, 0.1).m, 1) && near(Math.hypot(stick(1, 1).x, stick(1, 1).y), 1));
const go = (x, y, air) => steer(stick(x, y), air), is = (s, f, r) => near(s.f, f) && near(s.r, r);
ok('Luft: vorn, vorn rechts, nur rechts, zurück', is(go(0.1, -1, true), 1, 0) && is(go(0.7, -0.7, true), 1, 1) && is(go(1, -0.3, true), 0, 1) && is(go(-1, 0.1, true), 0, -1) && is(go(0, 1, true), -1, 0));
ok('Boden: fast vorn ist vorn, halb gedrückt ist langsam', is(go(0.1, -1), 1, 0) && go(0, -0.5).f < 0.6 && go(0, -0.5).f > 0.3);
const V = (m, t = 0) => turn(stick(m, 0, 0), t).x * 180 / Math.PI;
ok('Blick: in der Mitte fein, am Rand schnell, mit Anlauf schneller', V(0.3) < 32 && near(V(1), 220, 1) && V(1, 1) > 360, `${[V(0.3), V(1), V(1, 1)].map(Math.round)} Grad/s`);

/* Zielhilfe */
const aim = (A, more) => A.step(1 / 60, { x: 0, y: 1.6, z: 0, yaw: 0, pitch: 0, list: [{ id: 'a', x: 0, y: 1.6, z: -15, r: 0.6, h: 0.9 }], sees: () => true, look: 0.3, move: 0, k: 1, ...more });
ok('Gegner im Fadenkreuz bremst', near(aim(createAssist()).slow, 0.575)); ok('Daneben nicht', aim(createAssist(), { yaw: 0.3 }).slow === 1);
ok('Hinter der Wand nicht', aim(createAssist(), { sees: () => false }).slow === 1); ok('Aus heißt aus', aim(createAssist(), { k: 0 }).slow === 1);
{ const A = createAssist(), side = (x) => ({ list: [{ id: 'a', x, y: 1.6, z: -15, r: 0.6, h: 0.9 }] });
  aim(A); const m = aim(A, side(0.1)), B = createAssist(); aim(B); const q = aim(B, { ...side(0.1), look: 0 });
  ok('Gegner läuft nach rechts: Blick geht ein Stück mit', m.yaw < 0 && m.yaw > -0.1 / 15 * 0.6, m.yaw.toFixed(5)); ok('Sticks ruhig: Blick bleibt stehen', q.yaw === 0 && q.pitch === 0);
  const C = createAssist(); aim(C); const t = aim(C, { list: [{ id: 'b', x: 0.3, y: 1.6, z: -15, r: 0.6, h: 0.9 }] }); ok('Neues Ziel zieht nicht hinüber', t.yaw === 0); }

/* Knöpfe */
function room() {
  Object.assign(PAD, { on: false, there: false, held: false, kind: 'xbox' });
  const log = [], R = { log, mode: 'menu', gp: { index: 0, id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: (_, e) => { log.push('brumm' + e.strongMagnitude); return Promise.resolve(); } } }, list: () => [null, R.gp] };
  const I = { zoom: 1, stick: null, yaw: 0, pitch: 0, look(y, p) { I.yaw += y; I.pitch += p; }, padDown: (c) => log.push('+' + c), padUp: (c) => log.push('-' + c) };
  R.I = I; R.bus = createBus(); R.bus.on('device', (d) => log.push(d.pad ? 'an' : 'aus'));
  R.P = createPad({ bus: R.bus, settings: {}, input: () => I, mode: () => R.mode, nav: (w) => log.push(w), scroll: () => log.push('rollt'), skip: () => log.push('skip'), pause: () => { R.mode = 'pause'; log.push('pause'); }, pads: () => R.list() });
  R.set = (i, v) => { R.gp.buttons[i] = { pressed: v > 0, value: v }; };
  R.run = (n = 1) => { for (let i = 0; i < n; i++) R.P.tick(1 / 60); return log.splice(0).join(' '); };
  R.tap = (i) => { R.set(i, 1); const s = R.run(2); R.set(i, 0); return s + ' ' + R.run(2); };
  return R;
}
{ const R = room(); ok('Der erste Druck weckt nur', !/ok/.test(R.tap(0)) && PAD.there);
  ok('Danach: A bestätigt, B zurück, Schultern blättern', /^ok /.test(R.tap(0)) && /back/.test(R.tap(1)) && /tabR/.test(R.tap(5)));
  R.gp.axes[1] = 1; const s = R.run(60).split(' ').filter((x) => x === 'down').length; ok('Stick halten läuft durch', s > 4 && s < 9, `${s} Schritte in 1 s`); R.gp.axes[1] = 0; R.run();
  R.set(0, 1); R.run(); R.mode = 'game'; ok('Gehaltenes A vom „Spielen“ springt nicht', !R.run(5).includes('+')); R.set(0, 0); R.run();
  ok('Im Spiel werden es Tasten', /\+Pad4.*-Pad4/.test(R.tap(4))); ok('RT halb gezogen schießt', (R.set(7, 0.4), /\+Pad7/.test(R.run()))); R.set(7, 0); R.run();
  R.gp.axes[2] = 1; R.run(30); ok('Rechter Stick nach rechts dreht nach rechts', R.I.yaw < -1); R.gp.axes[2] = 0; R.gp.axes[3] = -0.9; R.run(10); ok('Nach vorn schaut hoch', R.I.pitch > 0); R.gp.axes[3] = 0; R.run();
  R.bus.emit('hurt', { to: 'me', dmg: 70 }); ok('Treffer brummt', /brumm1/.test(R.log.splice(0).join())); R.bus.emit('shot', { id: 'me', slot: 0 }); ok('Schwach würgt stark nicht ab', !R.log.splice(0).length);
  for (const fn of on.mousedown) fn({}); R.bus.emit('hurt', { to: 'me', dmg: 70 }); ok('Griff zur Maus: kein Brummen, keine Zielhilfe', !PAD.on && !/brumm/.test(R.log.splice(0).join())); R.tap(2);
  R.set(0, 1); R.run(); const p = R.tap(9); ok('Menüknopf pausiert', R.mode === 'pause' && /pause/.test(p) && !/start/.test(p)); R.set(0, 0); R.run();
  R.mode = 'replay'; ok('Wiederholung überspringen', /skip/.test(R.tap(0))); R.mode = 'game'; R.run(); R.list = () => []; ok('Kabel raus: Pause', /pause/.test(R.run()) && !PAD.there && R.I.stick === null); }
{ const R = room(); R.tap(0); R.mode = 'game'; R.gp.axes[0] = 1; R.gp.axes[3] = 1; R.run(10); R.mode = 'end'; const s = R.run(60);
  ok('Wer beim Abpfiff noch läuft und sich umsieht, wandert damit nicht über die Endtafel', !/right|rollt/.test(s), s); R.gp.axes[0] = R.gp.axes[3] = 0; R.run();
  R.gp.axes[0] = 1; ok('Einmal losgelassen, wandert der Stick wieder', /right/.test(R.run())); R.gp.axes[0] = 0; R.gp.axes[3] = 1; ok('und der rechte rollt', /rollt/.test(R.run())); R.gp.axes[3] = 0; R.run();
  R.mode = 'game'; R.set(15, 1); R.run(); R.mode = 'pause'; const d = R.run(40); R.set(15, 0); R.run(); ok('Auch das Steuerkreuz zählt erst beim nächsten Druck', !/right/.test(d) && /right/.test(R.tap(15)), d);
  R.mode = 'game'; R.gp.axes[3] = 0.4; R.run(); R.mode = 'pause'; R.run(); R.gp.axes[0] = 1; const e = R.run(); R.gp.axes[0] = 0; R.run(); ok('Hängt nur der rechte Stick, geht der linke trotzdem', /right/.test(e) && !/rollt/.test(e), e);
  R.gp.axes[3] = 0; R.mode = 'game'; R.gp.axes[0] = 0.6; R.run(); R.mode = 'pause'; R.run(5); ok('Hängt der linke, geht das Steuerkreuz trotzdem', /down/.test(R.tap(13))); R.gp.axes[0] = 0; R.run();
  R.mode = 'replay'; R.run(3); R.gp.axes[0] = 1; R.run(3); R.mode = 'end'; const f = R.run(60); R.gp.axes[0] = 0; R.run(); ok('Auch wer erst in der Wiederholung am Stick rührt, wandert danach nicht', !/right/.test(f), f); }
{ const R = room(); R.tap(0); R.mode = 'game'; R.run(); for (const fn of on.mousedown) fn({}); R.gp.axes[0] = 0.3; R.gp.axes[2] = 0.25; R.run(60);
  ok('Alter Controller mit wandernden Sticks liegt daneben: Maus und Tasten stören sie nicht', !PAD.on && !R.I.stick?.m && R.I.yaw === 0);
  R.gp.axes[2] = 0.6; R.run(6); ok('Ein deutlicher Stick übernimmt wieder', PAD.on && R.I.yaw < 0 && R.I.stick.m > 0); }
{ const R = room(); R.gp.axes[3] = -1; R.gp.axes[1] = 0.55; R.mode = 'game'; R.run(60); ok('Sticks, die von Anfang an hängen, nehmen der Maus nichts weg', PAD.there && !PAD.on && R.I.pitch === 0 && !R.I.stick?.m);
  R.tap(0); R.run(5); ok('auch nicht nach einem Knopf', PAD.on && R.I.pitch === 0 && !R.I.stick.m);
  R.gp.axes[3] = 0; R.run(); R.gp.axes[3] = -1; R.run(5); ok('Einmal losgelassen, zählt der Stick', R.I.pitch > 0 && !R.I.stick.m); }
{ const R = room(), mv = (t, n) => { for (const fn of on.mousemove) fn({ timeStamp: t, movementX: n, movementY: 0 }); }; R.tap(0); mv(1000, 50); mv(2000, 50); ok('Zwei Stöße an den Tisch: bleibt beim Controller', PAD.on);
  for (let t = 3000; t < 5000; t += 100) mv(t, 6); ok('Langsam geschoben ist trotzdem die Maus', !PAD.on); }
{ const R = room(); R.list = () => { throw new Error('verboten'); }; R.run(); ok('Verbietet der Rahmen den Controller, läuft alles weiter', !PAD.there);
  const S = room(); S.gp.id = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'; S.tap(0); ok('PlayStation wird erkannt', PAD.kind === 'ps'); }
{ const R = room(), got = []; R.gp.id = 'DualSense Edge Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0df2)'; R.gp.buttons = Array.from({ length: 18 }, () => ({ pressed: false, value: 0 }));
  PAD.grab = (c) => { got.push(c); PAD.grab = null; }; const a = R.tap(0); ok('Neu belegen: Schon der allererste Druck zählt, auch ✕, und bedient nichts', got.join() === 'Pad0' && !/ok/.test(a) && PAD.kind === 'ps', a);
  PAD.grab = (c) => { got.push(c); PAD.grab = null; }; const b = R.tap(1); ok('○ geht nicht zurück', got.at(-1) === 'Pad1' && !/back/.test(b), b);
  PAD.grab = (c) => { got.push(c); PAD.grab = null; }; R.set(13, 1); const c = R.run(60); R.set(13, 0); R.run(); ok('Steuerkreuz gehalten: Das Menü wandert nicht los, danach schon', got.at(-1) === 'Pad13' && !/down/.test(c) && /down/.test(R.tap(13)), c);
  PAD.grab = () => {}; R.gp.axes[1] = 1; const d = R.run(40); R.gp.axes[1] = 0; PAD.grab = null; R.run(); ok('Der Stick wandert dabei nicht', !/down/.test(d), d);
  R.mode = 'game'; ok('Auch das Touchpad kommt im Spiel als Knopf an', /\+Pad17.*-Pad17/.test(R.tap(17)));
  ok('Namen: ✕, ○, Steuerkreuz, Touchpad, Unbekanntes', ['Pad0', 'Pad1', 'Pad12', 'Pad17', 'Pad20'].map((x) => padName(x, 'ps')).join() === '✕,○,Steuerkreuz hoch,Touchpad,Knopf 21');
  PAD.keys = { ...PAD_KEYS, jump: ['Pad0'], scores: ['Pad17'], pause: ['Pad8'] }; R.mode = 'game'; R.run(); ok('Pause liegt jetzt auf Create: pausiert, spielt weiter, Options im Spiel nicht mehr', !/pause/.test(R.tap(9)) && /pause/.test(R.tap(8)) && /start/.test(R.tap(8)) && /start/.test(R.tap(9))); ok('Aufschrift und Auslassen folgen der Belegung', padCap('jump', 'ps') === '✕' && padSkip() === 'Pad17'); PAD.keys = null; ok('sonst gilt die Vorgabe', padCap('jump', 'ps') === 'L1' && padSkip() === 'Pad8'); }
{ const codes = Object.values(PAD_KEYS).flat(); ok('Kein Knopf doppelt belegt', new Set(codes).size === codes.length); }
Object.assign(PAD, { on: false, there: false });
console.log(bad ? `\n${bad} Fehler` : '\nalles grün'); process.exit(bad ? 1 : 0);
