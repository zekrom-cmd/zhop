// Das ganze Spiel nur mit einem nachgemachten Controller, ohne Mausfang: node test/pad.mjs [menue|hand]. Bilder: /tmp/pad-*.png
import { serve } from '../tools/serve.mjs';
import { open } from '../tools/chrome.mjs';
const port = 8900 + Math.floor(Math.random() * 90), srv = await serve(port);
const { browser, page, errors } = await open('about:blank', { width: 1280, height: 720 });
const part = process.argv[2] ?? 'menue hand';
let bad = 0;
const ok = (name, c, t = '') => { console.log(c ? 'ok  ' : 'FAIL', name, t); if (!c) bad++; };
await page.addInitScript(() => {
  const gp = globalThis.GP = { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), buzz: 0, vibrationActuator: { playEffect: async () => { gp.buzz++; } } };
  navigator.getGamepads = () => [globalThis.GPON ? gp : null, null, null, null];
});
const url = `http://localhost:${port}/index.html`, ev = (f, a) => page.evaluate(f, a), shot = (name) => page.screenshot({ path: `/tmp/pad-${name}.png` });
const mode = () => ev(() => HOPS.mode), till = (f, ms = 20000) => page.waitForFunction(f, null, { timeout: ms }).then(() => true, () => false);
const set = (i, v) => ev(([i, v]) => { GP.buttons[i] = { pressed: v > 0, value: v }; }, [i, v]);
const frames = (k = 3) => ev((k) => new Promise((r) => { const f = () => (k-- ? requestAnimationFrame(f) : r()); f(); }), k); // das Spiel liest einmal je Bild
const tap = async (i) => { await set(i, 1); await frames(); await set(i, 0); await frames(); };

/* Echte Zeit: vom Start bis in die Runde, nie ein Klick */
if (part.includes('menue')) {
await page.goto(url); await till(() => globalThis.HOPS && !document.querySelector('#boot'), 60000);
await ev(() => { GPON = true; }); /* der Browser meldet ihn erst mit dem ersten Druck */ await tap(0); ok('Erster Druck weckt ihn nur', await mode() === 'menu' && await ev(() => !!document.querySelector('.hu.pad')));
await tap(13); await tap(13); await shot('menue'); const f1 = await ev(() => document.activeElement?.textContent);
ok('Steuerkreuz wandert im Menü', !!f1 && !/Spielen/.test(f1), f1);
await tap(0); ok('A öffnet eine Tafel', await till(() => !!document.querySelector('.hu-tafel, .hu-board, [class*=hu-body]'), 3000)); await shot('tafel'); await tap(1);
await ev(() => [...document.querySelectorAll('.hu-box')].find((b) => /Optionen/.test(b.textContent) && b.getClientRects().length).focus()); await tap(0); await tap(5); await tap(5); await shot('optionen');
ok('RB blättert zum Reiter Controller', await ev(() => document.querySelector('[role=tab][aria-selected=true]')?.textContent) === 'Controller'); 
/* Ein DualSense Edge belegt um: ✕, ○ und die Waffen auf L1 und R1 */
await ev(() => { GP.id = 'DualSense Edge Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0df2)'; GP.buttons.push({ pressed: false, value: 0 }); });
const pick = async (what, slot, i) => { await ev(([w, s]) => [...document.querySelectorAll('.hu-taste')].find((r) => r.firstChild.textContent === w).querySelectorAll('button')[s].focus(), [what, slot]); await tap(0); await tap(i); return ev(([w]) => ({ cells: [...[...document.querySelectorAll('.hu-taste')].find((r) => r.firstChild.textContent === w).querySelectorAll('button')].map((b) => b.textContent).join('|'), say: document.querySelector('.hu-meldung').textContent, tab: document.querySelector('[role=tab][aria-selected=true]')?.textContent }), [what]); };
let r = await pick('Nächste Waffe', 0, 5); ok('R1 wird Nächste Waffe, die Haken-Taste tauscht', /^R1\|/.test(r.cells) && /Greifhaken.*△/.test(r.say) && r.tab === 'Controller', JSON.stringify(r));
r = await pick('Vorherige Waffe', 0, 4); ok('L1 wird Vorherige Waffe', r.cells === 'L1|' && /Springen.*nur noch auf ✕/.test(r.say), JSON.stringify(r)); await shot('belegen');
r = await pick('Nachladen', 0, 0); ok('✕ lädt nach', /^✕/.test(r.cells), JSON.stringify(r)); r = await pick('Zielen', 1, 1); ok('○ zielt', r.cells === 'L2|○', JSON.stringify(r));
r = await pick('Greifhaken', 0, 3); ok('△ noch mal gedrückt: Das Feld ist leer', r.cells === '|' && /△ ist jetzt frei/.test(r.say), JSON.stringify(r)); await pick('Greifhaken', 0, 3);
r = await pick('Waffe inspizieren', 0, 11); ok('Inspizieren liegt auf R3', r.cells === 'R3|', JSON.stringify(r));
r = await pick('Pause', 1, 17); ok('Auch die Pause lässt sich legen, hier zusätzlich aufs Touchpad', r.cells === 'Options|Touchpad' && r.tab === 'Controller', JSON.stringify(r));
await tap(1); ok('Im Menü bleibt ○ trotzdem Zurück', await ev(() => !document.querySelector('.hu-taste')?.getClientRects().length));
await ev(() => [...document.querySelectorAll('.hu-box')].find((b) => /Spielen/.test(b.textContent)).focus()); await tap(0);
ok('A auf „Spielen“ startet die Runde', await till(() => HOPS.mode === 'game'));
await page.waitForTimeout(600);
const a = await ev(() => ({ mode: HOPS.mode, free: HOPS.input.free, lock: !!document.pointerLockElement, hint: getComputedStyle(document.querySelector('#nomouse')).display, t: HOPS.G.time }));
await page.waitForTimeout(700); const t2 = await ev(() => HOPS.G.time);
ok('Läuft ohne Mausfang und ohne Hinweis', a.mode === 'game' && a.free && !a.lock && a.hint === 'none' && t2 > a.t, JSON.stringify(a)); await shot('spiel');
{ const slot = () => ev(() => HOPS.me.slot), s0 = await slot(); await tap(5); await page.waitForTimeout(200); const s1 = await slot(); await tap(4); await page.waitForTimeout(200); const s2 = await slot(); ok('Im Spiel wechseln R1 und L1 die Waffe', s1 !== s0 && s2 === s0, [s0, s1, s2].join());
  await page.waitForTimeout(1200); await ev(() => { globalThis.LOOKS = 0; HOPS.bus.on('inspect', (d) => { if (d.id === 'me') LOOKS++; }); }); await tap(11); await page.waitForTimeout(150); ok('R3 zeigt im Spiel die Waffe vor', await ev(() => LOOKS) === 1);
  await set(1, 1); await frames(); ok('○ zielt im Spiel', await ev(() => HOPS.input.held('ads'))); await set(1, 0); await frames(); }
await tap(9); ok('Menüknopf: Pause', await mode() === 'pause'); await shot('pause'); await tap(17); ok('Noch mal: weiter', await till(() => HOPS.mode === 'game', 4000));
await ev(() => { document.elementFromPoint(640, 360); }); await page.mouse.move(600, 300); await page.mouse.move(700, 400); await page.mouse.down(); await page.mouse.up();
ok('Klick mitten in der Runde holt die Maus', await till(() => !!document.pointerLockElement && HOPS.mode === 'game', 4000));
await ev(() => { GPON = false; }); await frames(); ok('Controller weg, Maus gefangen: Runde läuft weiter', await mode() === 'game');

await ev(() => HOPS.leave());
}

/* Zeit von Hand: fühlt sich das Laufen gleich an wie mit Tasten? */
if (part.includes('hand')) {
 await page.goto(`${url}?hand`); await till(() => globalThis.HOPS, 60000);
const run = (sec, fn = '') => ev(([sec, fn]) => { const f = fn && new Function('i', fn); HOPS.blind = true; for (let i = 0; i < sec * 60; i++) { f && f(i); HOPS.advance(1 / 60); } HOPS.blind = false; }, [sec, fn]);
await ev(() => { GPON = true; GP.buttons[2] = { pressed: true, value: 1 }; }); await run(0.1); await set(2, 0); await run(0.1); // wecken
const hop = async (pad) => {
  await ev(() => HOPS.play({ map: 'neonwelle', bots: 0 })); await till(() => !HOPS.stage.warm.busy); await run(0.5); // solange Shader übersetzt werden, steht die Welt still
  await ev((pad) => { const G = HOPS.G, s = HOPS.me.s; if (pad) { GP.axes[1] = -1; GP.buttons[4] = { pressed: true, value: 1 }; } else for (const c of ['KeyW', 'Space']) dispatchEvent(new KeyboardEvent('keydown', { code: c })); globalThis.P0 = { x: s.x, z: s.z }; }, pad);
  await run(1.2); const d = await ev(() => Math.hypot(HOPS.me.s.x - P0.x, HOPS.me.s.z - P0.z));
  await ev(() => { GP.axes[1] = 0; GP.buttons[4] = { pressed: false, value: 0 }; for (const c of ['KeyW', 'Space']) dispatchEvent(new KeyboardEvent('keyup', { code: c })); }); await run(0.1);
  return d;
};
const keys = await hop(false), pad = await hop(true); ok('Hüpfen mit Stick und LB kommt genauso weit wie mit W und Leertaste', Math.abs(keys - pad) < 0.3 && pad > 6, `${keys.toFixed(2)} und ${pad.toFixed(2)} m`);
// Zielhilfe im echten Kampf: Liegt ein sichtbarer Gegner im Fadenkreuz, bremst der Blick. slow = was die Hilfe dann ausrechnet
await ev(() => HOPS.play({ map: 'kranplatz', bots: 7, difficulty: 'normal' })); await till(() => !HOPS.stage.warm.busy); await run(1);
const slow = async (k) => ev((k) => { HOPS.settings.padAim = k; const me = HOPS.me, I = HOPS.input, seen = [], step = HOPS.assist.step; let now = 1; HOPS.assist.step = (...a) => { const r = step(...a); now = r.slow; return r; }; HOPS.blind = true; GP.axes[2] = 0.5;
  for (let i = 0; i < 900 && seen.length < 20; i++) { me.hp = 100; if (!me.alive) { HOPS.respawn(); HOPS.advance(1 / 60); continue; }
    const f = HOPS.G.fighters.find((f) => f !== me && f.alive && !(f.protect > HOPS.G.time) && HOPS.world.sees(me.view.x, me.view.y + me.view.eye, me.view.z, f.view.x, f.view.y + 1, f.view.z));
    if (f) { const dx = f.view.x - me.view.x, dy = f.view.y + 1 - me.view.y - me.view.eye, dz = f.view.z - me.view.z, d = Math.hypot(dx, dy, dz); if (d > 3 && d < 60) { I.yaw = Math.atan2(-dx, -dz); I.pitch = Math.atan2(dy, Math.hypot(dx, dz)); HOPS.pad.tick(1 / 60); seen.push(now); } }
    HOPS.advance(1 / 60); }
  GP.axes[2] = 0; HOPS.blind = false; HOPS.settings.padAim = 1; HOPS.assist.step = step; return { n: seen.length, v: seen.sort((a, b) => a - b)[seen.length >> 1] }; }, k);
const off = await slow(0), on = await slow(1); ok('Zielhilfe bremst am Gegner auf gut die Hälfte, aus heißt aus', on.n > 10 && off.n > 10 && off.v === 1 && on.v > 0.5 && on.v < 0.75, `${(on.v * 100).toFixed(0)} %, ${on.n} Messungen`);
await ev(() => { HOPS.me.hp = 100; GP.buzz = 0; GP.buttons[7] = { pressed: true, value: 1 }; }); const ammo = await ev(() => HOPS.me.w.ammo[0]); await run(0.5); ok('RT schießt und brummt', await ev(() => GP.buzz) > 0 && await ev(() => HOPS.me.w.ammo[0]) < ammo, `${await ev(() => GP.buzz)} Stöße`); await set(7, 0); await run(0.1);
// Zielfernrohr: eigener Faktor, je einer für Controller und Maus, die anderen Waffen lässt er in Ruhe
{ const zoom = (slot, on, S) => ev(async ([slot, on, S]) => { const { PAD } = await import('/js/pad.js'), I = HOPS.input; Object.assign(HOPS.settings, { adsSens: 1, scopeSens: 1, padScope: 1 }, S, { slot }); await HOPS.play({ map: 'kranplatz', bots: 0 }); HOPS.blind = true; for (let i = 0; i < 3000 && HOPS.stage.warm.busy; i++) await new Promise((r) => setTimeout(r, 5)); // erst abwarten, sonst misst es noch in der alten Runde, und da schießen Bots
    for (const t of ['keydown', 'keyup']) { dispatchEvent(new KeyboardEvent(t, { code: 'Digit' + (slot + 1) })); for (let i = 0; i < 40; i++) HOPS.advance(1 / 60); }
    GP.buttons[6] = { pressed: true, value: 1 }; for (let i = 0; i < 90; i++) { if (i === 5) GP.buttons[6] = { pressed: false, value: 0 }; if (i === 8) GP.buttons[6] = { pressed: true, value: 1 }; if (i > 40) PAD.on = on; HOPS.advance(1 / 60); } const r = { z: I.zoom, ads: HOPS.me.ads, slot: HOPS.me.slot }; GP.buttons[6] = { pressed: false, value: 0 }; HOPS.advance(1 / 60); HOPS.blind = false; Object.assign(HOPS.settings, { adsSens: 1, scopeSens: 1, padScope: 1, slot: 0 }); return r; }, [slot, on, S]);
  const base = await zoom(2, true, {}), pad = await zoom(2, true, { padScope: 0.5, scopeSens: 2, adsSens: 2 }), mouse = await zoom(2, false, { padScope: 2, scopeSens: 0.5, adsSens: 2 }), rifle = await zoom(0, true, {}), other = await zoom(0, true, { padScope: 0.1, scopeSens: 0.1 }), r = (a, b) => a.z / b.z;
  ok('Zielfernrohr: halber Regler, halbes Tempo, für Controller und Maus getrennt', base.slot === 2 && base.ads > 0.99 && Math.abs(r(pad, base) - 0.5) < 0.02 && Math.abs(r(mouse, base) - 0.5) < 0.02, JSON.stringify([base, pad.z, mouse.z]));
  ok('Die anderen Waffen merken davon nichts', rifle.ads > 0.99 && Math.abs(r(other, rifle) - 1) < 0.01, JSON.stringify([rifle, other.z])); await run(0.1); }
await ev(() => HOPS.play({ map: 'fahrschule' })); await page.waitForTimeout(300); await run(1); await ev(() => { HOPS.stage.frame = 0; HOPS.advance(1 / 120); }); await shot('schule');
const school = await ev(() => document.querySelector('#coach').innerText.replace(/\s+/g, ' ')); ok('Fahrlehrer nennt Knöpfe statt Tasten', /LB/.test(school) && !/Leertaste/.test(school), school.slice(0, 120));
}
const errs = [...new Set(errors.filter((e) => !/404|ReadPixels|GPU stall/.test(e)))]; ok('Keine Fehlermeldungen', !errs.length, errs.join('\n').slice(0, 900));
await browser.close(); srv.close(); console.log(bad ? `\n${bad} Fehler` : '\nalles gut'); process.exit(bad ? 1 : 0);
