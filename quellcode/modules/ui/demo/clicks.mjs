// Bedient das Menü wie ein Mensch und prüft, was dabei herauskommt: node modules/ui/demo/clicks.mjs [menu|online|spiel|ende|wahl|fenster|groessen|handy|pad|admin]
// Ohne Angabe laufen alle zehn Teile gleichzeitig, jeder in seinem eigenen Browser.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { serve } from '../../../tools/serve.mjs';
import { open } from '../../../tools/chrome.mjs';
import { DEEDS } from '../../../js/deeds.js';
import { LADDER, MODES } from '../../../js/modes.js';
import { MOTIFS } from '../../../js/sticker-art.js';
import { DEFAULTS, RANGES, playsOnline } from '../settings.js';
import { PICTURES } from '../map-pictures.js';

const part = process.argv[2];
if (!part) {
  const run = (name) => new Promise((done) => { let out = ''; const p = spawn(process.execPath, [process.argv[1], name]); p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; }); p.on('close', (code) => { console.log(out.trim()); done(code); }); });
  const codes = await Promise.all(['menu', 'online', 'spiel', 'ende', 'wahl', 'fenster', 'groessen', 'handy', 'pad', 'admin'].map(run));
  console.log(codes.some(Boolean) ? '\nFehler, siehe oben' : '\nalles gut');
  process.exit(codes.some(Boolean) ? 1 : 0);
}
const server = await serve(0), base = `http://localhost:${server.address().port}/modules/ui/demo/index.html`, problems = [];
let bad = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}  ${info}`); if (!cond) bad++; };
const { browser, page } = await open('about:blank', { quiet: true }), cdp = await page.context().newCDPSession(page);
const touch = (enabled) => cdp.send('Emulation.setTouchEmulationEnabled', { enabled }); // dann gilt für Chrome: keine Maus, nur Finger
page.on('pageerror', (e) => problems.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error' && !/modules\/(maps|net)/.test(m.location().url ?? '')) problems.push(m.text()); }); // die Module dürfen noch fehlen
await page.setViewportSize({ width: 1280, height: 720 });
const load = async (query = '') => {
  await page.goto(`${base}?${query}`);
  await page.waitForFunction(() => window.demo?.ready, null, { timeout: 25000 });
};
const S = (path) => page.evaluate((p) => p.split('.').reduce((o, k) => o[k], demo.settings), path);
const calls = (name) => page.evaluate((n) => demo.calls.filter((c) => c[0] === n).map((c) => c[1]), name);
const box = (text) => page.locator('.hu-layer.an .hu-box:visible', { hasText: new RegExp(text) }); // mit Groß und klein, sonst passt „Karte“ auch auf „Stempelkarte“
const board = page.locator('.hu-board');
const shows = (text) => box(text).count().then((n) => n > 0);
const help = page.locator('.hu-layer.an .hu-hilfe:visible'), keys = () => page.locator('.hu-hilfe li').evaluateAll((l) => l.map((e) => e.textContent).join()); // steht auch da, wenn man sie gerade nicht sieht
const card = (n) => board.getByRole('radio').filter({ has: page.getByText(n, { exact: true }) });
const at = () => page.evaluate(() => { const e = document.activeElement; return { name: e.getAttribute('aria-label') ?? e.querySelector('b')?.textContent ?? e.textContent, group: e.closest('[role=radiogroup]')?.getAttribute('aria-label') ?? '', on: e.getAttribute('aria-checked') === 'true' || e.getAttribute('aria-selected') === 'true', ring: e.matches('.hu :focus-visible') }; });
const sign = page.locator('.hu-schild');

if (part === 'menu') {
await load('state=menu&gl=0');
const small = () => box('Spielen').locator('small').innerText();
ok('Das Schild zur Fahrschule steht da, der Fokus liegt trotzdem auf Spielen', await sign.isVisible() && await page.evaluate(() => document.activeElement?.getAttribute('aria-label')?.startsWith('Spielen')));
ok('Wer neu ist, fängt gegen chillige Bots an, und das steht in der Zeile', await S('difficulty') === 'chillig' && await shows('^Gegner7 Bots, Chillig$'), await box('^Gegner').textContent());
ok('Unten rechts stehen die Tasten', await help.count() === 1 && await keys() === 'WASD Laufen,Leertaste Hüpfen,Shift Sliden,E Greifhaken,Maus links Schießen,Maus rechts Zielen,1 bis 5 Waffen,R Nachladen,T Aufkleber', await keys());
ok('Sie sind nur zum Lesen da', await page.evaluate(() => { const e = document.querySelector('.hu-hilfe'); return e && !e.querySelector('button, a, [tabindex], [role]') && getComputedStyle(e).pointerEvents === 'none'; }));

/* Name */
const name = page.locator('.hu-stack').getByLabel('Dein Name', { exact: true });
ok('Ein Name steht schon da', (await name.inputValue()).length > 2, await name.inputValue());
const first = await name.inputValue();
await page.locator('.hu-stack').getByLabel('Zufälligen Namen würfeln').click();
ok('Würfeln gibt einen anderen Namen', await name.inputValue() !== first, await name.inputValue());
await name.fill(' Wellen  Brecher'); await name.blur();
ok('Name wird sauber', await S('name') === 'Wellen Brecher', await S('name'));
await name.fill('F'); await page.keyboard.press('F');
ok('F im Namen schaltet kein Vollbild', await page.evaluate(() => !document.fullscreenElement) && await name.inputValue() === 'FF');
await name.fill('Kaikante'); await name.blur();

/* Auswahl */
// Wolkenlauf gibt es in echt, Zielzeit und Satz kommen also aus modules/maps, falls es das gibt
const cloud = await page.evaluate(() => { const m = demo.maps.find((m) => m.id === 'wolkenlauf'); return { info: m.info, par: `${Math.floor(m.par / 60)}:${String(m.par % 60).padStart(2, '0')}` }; });
await page.evaluate(() => { window.drawn = []; new MutationObserver((l) => { for (const r of l) for (const n of r.addedNodes) if (n.tagName === 'CANVAS' && n.closest('.hu-karte')) drawn.push(n.closest('.hu-karte').querySelector('b').textContent); }).observe(document.querySelector('.hu'), { subtree: true, childList: true }); });
await box('Karte').click(); ok('Karte öffnet', await board.count() === 1);
await page.waitForFunction(() => drawn.length === 12, null, { timeout: 20000 }).catch(() => {}); const drawn = await page.evaluate(() => drawn);
const [ready, rest] = await page.evaluate((made) => [demo.maps.filter((m) => made.includes(m.id)), demo.maps.filter((m) => !made.includes(m.id))].map((l) => l.map((m) => m.name)), Object.keys(PICTURES));
ok('Erst stehen die fertigen Vorschaubilder, dann kommt der gerechnete Rest von oben nach unten', ready.length > 5 && rest.length > 3 && ready.every((n) => drawn.slice(0, ready.length).includes(n)) && drawn.slice(ready.length).join() === rest.join(), drawn.join());
const sky = await board.locator('.hu-karte').evaluateAll((l) => Object.fromEntries(l.map((e) => [e.querySelector('b').textContent, getComputedStyle(e.querySelector('canvas')).backgroundImage.match(/\d+/g).slice(0, 3).reduce((a, v) => a + Number(v), 0)])));
ok('Nachts ist der Himmel auf dem Bild dunkel, am Tag hell', sky['Kranplatz bei Nacht'] < 300 && sky.Kranplatz > 540 && sky.Trockendock > 540, JSON.stringify(sky));
const parts = await board.locator('section').evaluateAll((l) => l.map((e) => `${e.querySelector('h3').textContent} ${e.querySelectorAll('[role=radio]').length}`).join());
ok('Karten in drei Abschnitten, alle in einer Auswahl', parts === 'Kampf 8,Parcours 3,Üben 1' && await board.getByRole('radiogroup').count() === 1, parts);
// Gewählt ist, wo der Fokus steht: Name, ob der Rahmen zu sehen ist
const press = async (...list) => { for (const k of list) await page.keyboard.press(k); return at(); };
await card('Kranplatz').focus(); await press(...Array(7).fill('ArrowRight')); const picked = await press('ArrowRight');
ok('Pfeiltasten laufen über die Abschnitte und wählen gleich aus', picked.name === 'Kaikante' && picked.on && await S('map') === 'kaikante' && await shows('Kaikante') && await board.locator('[aria-checked=true]').count() === 1, JSON.stringify(picked));
const steps = []; for (const k of ['Home', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowDown']) steps.push((await press(k)).name);
ok('Hoch und runter bleiben in der Spalte, auch von Abschnitt zu Abschnitt', steps.join() === 'Kranplatz,Fischmarkt,Kaikante,Kranplatz,Kaikante,Wolkenlauf,Gipfelstation,Bahnhof,Kranplatz bei Nacht,Fahrschule' && await S('map') === 'fahrschule', steps.join());
const end = await press('End'), round = await press('ArrowRight'), backwards = await press('ArrowLeft'), home = await press('Home');
ok('Ende und Pos1 springen, hinter der letzten kommt die erste', end.name === 'Fahrschule' && round.name === 'Kranplatz' && backwards.name === 'Fahrschule' && home.name === 'Kranplatz' && home.on && await S('map') === 'kranplatz', [end, round, backwards, home].map((e) => e.name).join());
await board.getByRole('radio', { name: 'Trockendock' }).click(); await board.getByRole('button', { name: 'Fertig' }).focus(); const stop = await press('Tab'), after = await press('Tab'), again = await press('Shift+Tab');
ok('Tab geht nur zur gewählten Karte und dann weiter', stop.name === 'Trockendock' && after.group === '' && again.name === 'Trockendock', [stop, after, again].map((e) => `${e.name} in „${e.group}“`).join());
await card('Kranplatz').click();
const say = (title) => board.locator('section', { hasText: title }).locator('p').innerText();
await board.locator('header').hover(); await page.evaluate(() => document.activeElement.blur()); const plain = await say('Parcours');
await board.getByRole('radio', { name: 'Wolkenlauf' }).hover(); const shown = await say('Parcours'); await board.locator('header').hover();
ok('Unter der Überschrift steht, was einen erwartet, beim Zeigen die Beschreibung der Karte', /Uhr/.test(plain) && shown === cloud.info && await say('Parcours') === plain, `${plain} | ${shown}`);
// Längere Sätze dürfen die Karten nicht verschieben, sonst rutscht einem das Ziel unter der Maus weg
const spots = () => board.locator('.hu-karte').evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().top + e.closest('.hu-body').scrollTop)).join()), calm = await spots(), moved = [];
for (const n of ['Freibad', 'Kaikante', 'Tagestour', 'Fahrschule']) { await card(n).hover(); const now = await spots(); if (now !== calm) moved.push(`${n}: ${now}`); }
await board.locator('header').hover(); ok('Beim Zeigen rutscht keine Karte', !moved.length, `${calm} ${moved.join(' ')}`);
const ticks = await board.locator('.hu-karte').evaluateAll((l) => l.filter((e) => { const a = getComputedStyle(e, '::after'); return a.content !== 'none' && parseFloat(a.width) >= 12; }).map((e) => e.querySelector('b').textContent).join());
ok('Die gewählte Karte trägt einen Haken, man erkennt sie also auch ohne Farbe', ticks === 'Kranplatz', ticks);
const lines = async (n) => (await card(n).innerText()).replace(/\s*\n\s*/g, ' | ');
ok('Auf der Parcours-Karte stehen Zielzeit und Bestzeit', /Zielzeit \| 0:45 \| Bestzeit \| noch keine/i.test(await lines('Kaikante')) && await board.locator('.hu-stempel').count() === 0, await lines('Kaikante'));
ok('Auf der Fahrschule steht, dass sie noch offen ist', /Prüfung \| noch offen/i.test(await lines('Fahrschule')), await lines('Fahrschule'));
await board.getByRole('radio', { name: 'Kühlhaus' }).click(); ok('Karte gewählt', await S('map') === 'kuehlhaus' && await shows('Kühlhaus'));
ok('Spielart steht auf Frei für alle', await S('rules') === 'ffa' && await shows('Frei für alle'));
await box('Spielart').click(); await board.getByRole('radio', { name: 'Waffenleiter' }).click(); ok('Spielart gewählt', await S('rules') === 'leiter' && await shows('Waffenleiter') && await shows('Der Reihe nach'));
const modeSteps = []; for (const k of ['Home', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowUp', 'ArrowUp', 'ArrowRight', 'ArrowRight']) modeSteps.push((await press(k)).name);
ok('Pfeiltasten auf der Tafel Spielart: zum Nachbarn, in die Reihe darunter und darüber', modeSteps.join() === 'Frei für alle,Waffenleiter,Eilpaket,Heiße Kartoffel,Eilpaket,Waffenleiter,Frei für alle,Sonderschicht,Scheibenjagd,Frei für alle' && await S('rules') === 'ffa', modeSteps.join()); await board.getByRole('radio', { name: 'Waffenleiter' }).click();
await box('Karte').click(); await board.getByRole('radio', { name: 'Kaikante' }).click(); ok('Beim Parcours gibt es keine Spielart', !await shows('Spielart') && await shows('Niethammer') && await S('rules') === 'leiter');
ok('und keine Gegner, über Spielen steht die Zielzeit', !await shows('Gegner') && await small() === 'Zielzeit 0:45', await small());
await board.getByRole('radio', { name: 'Fahrschule' }).click(); ok('beim Üben genauso', !await shows('Spielart') && !await shows('Gegner') && await shows('Niethammer'));
await board.getByRole('radio', { name: 'Kühlhaus' }).click(); ok('danach ist sie wieder da', await shows('Waffenleiter') && await shows('Gegner') && !await box('Spielen').locator('small').isVisible());
await box('Gegner').click(); ok('Tafel wechselt', await board.count() === 1 && await board.getByText('Wie viele Bots').count() === 1);
await board.getByLabel('Wie viele Bots').focus(); await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight');
ok('Bots mit den Pfeiltasten', await S('bots') === 1 && await shows('1 Bot'), String(await S('bots')));
await board.getByRole('radio', { name: 'Schwitzer' }).click(); ok('Stärke gewählt, die Zeile nennt sie', await S('difficulty') === 'schwitzer' && await shows('^Gegner1 Bot, Schwitzer$'), await box('^Gegner').textContent());
await board.getByLabel('Wie viele Bots').focus(); await press('Home'); ok('Ohne Bots keine Stufe', await shows('^GegnerKeine$'), await box('^Gegner').textContent()); await press('ArrowRight');
await box('^Waffe').click(); await board.getByRole('radio', { name: 'Lotse' }).click(); ok('Waffe gewählt, die Waffenleiter bestimmt trotzdem selbst', await S('slot') === 2 && await shows('Der Reihe nach'));
await board.getByRole('radio').first().click(); await press('ArrowDown'); ok('In der Waffenliste geht runter zur nächsten', await S('slot') === 1, await S('slot')); await board.getByRole('radio', { name: 'Lotse' }).click();
await box('Figur').click(); const rows = () => board.locator('.hu-karte').evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().top)).join()), blank = await rows();
await board.getByRole('radio').nth(3).click(); ok('Figur gewählt', await S('skin') === 3);
// Eine Reihe tiefer, gleiche Spalte. So auch bei den Aufklebern, Listen untereinander gehen weiter eins nach dem anderen durch.
const spot = () => page.evaluate(() => { const q = document.activeElement.getBoundingClientRect(), b = document.querySelector('.hu-body'); return { x: Math.round(q.left + q.width / 2), y: Math.round(q.top + b.scrollTop), h: q.height }; });
const from = await spot(); await press('ArrowDown'); const under = await spot(); await press('ArrowUp'); const back = await spot();
ok('Runter geht bei den Figuren in die nächste Reihe, hoch zurück', under.x === from.x && under.y > from.y + from.h && under.y < from.y + from.h * 1.5 && back.x === from.x && back.y === from.y && await S('skin') === 3, JSON.stringify([from, under, back]));
await page.waitForFunction(() => !document.querySelector('.hu-skins .hu-leer'), null, { timeout: 20000 }).catch(() => {}); ok('Die Figuren springen nicht, wenn die Bilder kommen', await rows() === blank, `${blank} ${await rows()}`);
await page.keyboard.press('Escape'); ok('Esc schließt die Tafel', await board.count() === 0);

/* Fokus: Den Rahmen sieht, wer mit der Tastatur unterwegs ist */
await box('^Waffe').click(); let f = await at(); ok('Mit der Maus geöffnet: Fokus auf der Wahl, aber kein Rahmen', f.name === 'Lotse' && !f.ring, JSON.stringify(f));
await board.getByRole('button', { name: 'Fertig' }).click(); f = await at(); ok('Mit der Maus geschlossen: Fokus wieder in der Zeile, kein Rahmen', f.name.startsWith('Waffe') && !f.ring, JSON.stringify(f));
await box('^Waffe').click(); f = await at(); ok('Auch beim zweiten Mal mit der Maus kein Rahmen', f.name === 'Lotse' && !f.ring, JSON.stringify(f)); await board.getByRole('button', { name: 'Fertig' }).click();
f = await press('Enter'); ok('Mit der Tastatur geöffnet: Man sieht, wo man ist', f.name === 'Lotse' && f.ring, JSON.stringify(f));
f = await press('Escape'); ok('Mit der Tastatur geschlossen auch', await board.count() === 0 && f.name.startsWith('Waffe') && f.ring, JSON.stringify(f));

/* Stempelkarte */
await box('Stempelkarte').click();
const paper = await page.evaluate(() => ({ all: document.querySelectorAll('.hu-pappe li').length, done: document.querySelectorAll('.hu-pappe .hu-stempel').length, count: document.querySelector('.hu-pappe dd:last-child').textContent, bars: [...document.querySelectorAll('.hu-stand em')].map((e) => e.textContent) }));
ok('Stempelkarte zeigt alle Kunststücke', paper.all === DEEDS.length && paper.done === 9 && paper.count === `9 von ${DEEDS.length}` && paper.bars.includes('3 von 10') && paper.bars.includes('1,9 von 3 s') && paper.bars.includes('1850 von 3000 Punkten'), JSON.stringify(paper));
const tab = (text) => board.locator('.hu-register button', { hasText: text }), lit = () => board.locator('.hu-register .an b').allInnerTexts().then((l) => l.join());
ok('Register zeigt jede Gruppe mit ihrem Stand, dazu die Bestwerte', await board.locator('.hu-register button').count() === new Set(DEEDS.map((d) => d.group)).size + 1 && (await tab('Movement').innerText()).includes('2 von 9'), await lit());
const before = await lit(); await tab('Runden').click(); await page.waitForTimeout(900);
ok('Ein Klick ins Register springt zur Gruppe', before.startsWith('Movement') && (await lit()).includes('Runden') && await board.getByText('Akkordarbeit').isVisible(), `${before} dann ${await lit()}`);
ok('Ohne Runde noch keine Bestwerte', (await tab('Bestwerte').innerText()).includes('noch keine') && await board.getByText('Nach deiner ersten Runde').count() === 1);
await page.keyboard.press('Escape');
await page.evaluate(() => { demo.bus.emit('move', { id: 'me', what: 'perfect', v: 15, x: 0, y: 0, z: 0, speed: 20 }); demo.bus.emit('course', { what: 'finish', n: 6, of: 6, time: 40, best: 40, delta: -1, record: true }); }); await page.evaluate(() => demo.ui.show('menu'));
const now = await page.evaluate(() => [demo.deeds.count, demo.deeds.fresh.length]);
ok('Neue Stempel stehen am Container', await shows(`${now[0]} von ${DEEDS.length}`) && await shows(`${now[1]} neu`) && now[1] === 3, now.join());
await box('Stempelkarte').click(); const slam = (text) => board.locator('.hu-stempel', { hasText: text }).evaluate((e) => (e.classList.contains('knall') ? 'knallt' : e.classList.contains('leer') ? 'wartet' : 'liegt'));
await page.waitForTimeout(250); ok('Was man sieht, knallt auf die Karte, der Rest wartet', await slam('Metronom') === 'knallt' && await slam('Geisterstunde') === 'wartet' && (await tab('Parcours').innerText()).includes('+2'));
await tab('Parcours').click(); await page.waitForTimeout(900); ok('und knallt, sobald man hinkommt', await slam('Geisterstunde') === 'knallt');
await page.keyboard.press('Escape'); ok('danach nicht mehr neu', !await shows(' neu'));

/* Optionen */
await box('Optionen').click();
const sens = board.locator('.hu-zahl');
await sens.fill('2,35'); await sens.press('Enter'); ok('Empfindlichkeit eintippen', await S('sens') === 2.35, String(await S('sens')));
await sens.fill('abc'); await sens.press('Enter'); ok('Unsinn ändert nichts', await S('sens') === 2.35 && await sens.inputValue() === '2,35');
await board.getByRole('switch', { name: 'Maus umkehren' }).click(); ok('Schalter', await S('invert') === true);
await board.getByRole('button', { name: 'Zurücksetzen' }).click(); ok('Zurücksetzen', await S('sens') === 1.6 && await S('invert') === false);

/* Reiter: links und rechts blättern um, hoch und runter rollen die Seite */
await board.getByRole('tab', { name: 'Maus' }).focus(); let tabAt = await press('ArrowRight');
ok('Pfeil rechts schlägt den nächsten Reiter auf', tabAt.name === 'Tasten' && tabAt.on && await board.getByText('Klick auf ein Feld').isVisible(), JSON.stringify(tabAt));
tabAt = await press('ArrowDown'); await page.waitForTimeout(250); ok('Pfeil runter rollt', tabAt.name === 'Tasten' && await page.evaluate(() => document.querySelector('.hu-body').scrollTop) > 0, JSON.stringify(tabAt));
const lastTab = await press('End'), firstTab = await press('Home'); ok('Ende und Pos1 auch bei den Reitern', lastTab.name === 'Anzeige' && lastTab.on && firstTab.name === 'Maus' && firstTab.on && await board.getByText('Empfindlichkeit').isVisible());

/* Tasten */
await board.getByRole('tab', { name: 'Tasten' }).click();
ok('Die Tastenhilfe macht der Tafel Platz', await help.count() === 0);
const field = (action, i) => board.locator('.hu-taste', { hasText: action }).getByRole('button').nth(i);
await field('Greifhaken', 0).click(); await page.keyboard.press('g'); ok('Taste belegt, die Tastenhilfe weiß es sofort', (await S('keys.hook'))[0] === 'KeyG' && (await keys()).includes(',G Greifhaken,'), await keys());
await field('Greifhaken', 0).click(); await page.keyboard.press('Escape'); ok('Esc bricht nur die Belegung ab', await board.count() === 1 && (await S('keys.hook'))[0] === 'KeyG');
await field('Springen', 1).click(); await page.mouse.wheel(0, 120); ok('Mausrad belegt', (await S('keys.jump'))[1] === 'WheelDown' && !(await S('keys.next')).includes('WheelDown'), await board.locator('.hu-meldung').textContent());
await field('Zielen', 1).click(); await page.mouse.down({ button: 'middle' }); await page.mouse.up({ button: 'middle' }); ok('Mittlere Maustaste belegt', (await S('keys.ads'))[1] === 'Mouse1');
await field('Nachladen', 1).click(); await page.mouse.down(); await page.mouse.up(); ok('Linke Maustaste zieht um', (await S('keys.reload'))[1] === 'Mouse0', await board.locator('.hu-meldung').textContent());
await page.waitForTimeout(150); // so kurz nach einer belegten Maustaste zählt noch kein Klick
await field('Nachladen', 1).click(); await page.keyboard.press('Delete'); ok('Entf macht das Feld leer', (await S('keys.reload')).length === 1);
await field('Sliden', 0).click(); await page.keyboard.press('F5'); ok('F5 wird abgelehnt', (await S('keys.slide'))[0] === 'ShiftLeft', await board.locator('.hu-meldung').textContent());
await page.keyboard.press('Escape');
await board.getByRole('button', { name: 'Zurücksetzen' }).click(); ok('Tasten zurück', (await S('keys.fire'))[0] === 'Mouse0' && (await S('keys.hook'))[0] === 'KeyE');

/* Fadenkreuz, Anzeige */
await board.getByRole('tab', { name: 'Fadenkreuz' }).click();
await page.waitForFunction(() => document.querySelectorAll('.hu-figur canvas').length === 2, null, { timeout: 20000 }); await page.waitForTimeout(100);
const foe = await board.locator('.hu-figur').first().boundingBox(); await page.mouse.move(foe.x + foe.width / 2, foe.y + foe.height * 0.55); await page.mouse.down();
const gone = await page.waitForFunction(() => document.querySelector('.hu-figur.weg'), null, { timeout: 3000 }).then(() => true, () => false); await page.mouse.up(); ok('Im Schießstand kann man eine Figur erwischen', gone);
await page.waitForTimeout(1100); ok('sie kommt wieder, und losgelassen fällt kein Schuss mehr', await page.evaluate(() => !document.querySelector('.hu-figur.weg') && document.querySelectorAll('.hu-probe > i').length < 12));
await board.getByRole('radio', { name: 'Kreis' }).click(); await board.getByRole('radio', { name: 'Pink' }).click(); ok('Fadenkreuz', await S('crosshair.style') === 'kreis' && await S('crosshair.color') === '#ff6ad5');
const colour = await press('ArrowRight'); ok('Farben mit den Pfeiltasten', colour.name === 'Schwarz' && await S('crosshair.color') === '#1a2229' && await board.locator('.hu-farben [tabindex="0"]').count() === 1, JSON.stringify(colour));
await board.getByRole('tab', { name: 'Anzeige' }).click();
await board.getByLabel('Größe der Anzeige').focus(); await page.keyboard.press('End'); ok('HUD-Größe', await S('hudSize') === 1.4 && /px/.test(await page.evaluate(() => document.querySelector('.hu').style.getPropertyValue('--h'))));
await board.getByRole('switch', { name: 'Strafe-Hilfe' }).click(); ok('Strafe-Hilfe ist erst aus, dann an', await S('strafe') === true);
await board.getByRole('tab', { name: 'Bild und Ton' }).click();
await board.getByLabel('Musik').focus(); await page.keyboard.press('Home'); ok('Musik ganz aus', await S('music') === 0 && await S('volume') === 0.7 && await board.locator('.hu-zeile', { hasText: 'Musik' }).locator('output').innerText() === 'Aus');
const voice = board.locator('.hu-zeile', { hasText: 'Ansager' }); await board.getByLabel('Ansager').focus(); const full = await voice.locator('output').innerText(); await page.keyboard.press('Home');
ok('Ansager hat seinen eigenen Regler, ganz links ist er aus', full === '100 %' && await S('voice') === 0 && await S('volume') === 0.7 && await voice.locator('output').innerText() === 'Aus' && await page.evaluate(() => demo.calls.filter((c) => c[0] === 'onSettings').at(-1)[2]) === 'voice', full);
await board.getByRole('button', { name: 'Zurücksetzen' }).click(); ok('Zurücksetzen nimmt Musik und Ansager mit', await S('music') === 0.5 && await S('voice') === 1);
await board.getByRole('button', { name: 'Fertig' }).click(); ok('Fertig schließt', await board.count() === 0);
await page.waitForTimeout(400);
ok('Alles gespeichert', await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('hops.settings')); return s.hudSize === 1.4 && s.map === 'kuehlhaus' && s.name === 'Kaikante'; }));

/* Zurücksetzen baut die Seite neu, der Fokus bleibt trotzdem auf dem Knopf. Gemessen im flachen Fenster, wo die Seiten rollen. */
await page.setViewportSize({ width: 900, height: 500 }); await box('Optionen').click();
for (const tab of ['Maus', 'Tasten', 'Controller', 'Bild und Ton', 'Fadenkreuz', 'Anzeige']) {
  await board.getByRole('tab', { name: tab }).click(); await board.getByRole('button', { name: 'Zurücksetzen' }).focus(); await page.keyboard.press('Enter');
  const at = await page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(), i = document.querySelector('.hu-body').getBoundingClientRect(); return { name: e.textContent.slice(0, 20), tab: document.querySelector('[role=tab][aria-selected=true]').textContent, ring: e.matches(':focus-visible'), in: r.top >= i.top && r.bottom <= i.bottom }; });
  ok(`Zurücksetzen mit der Tastatur auf „${tab}“: Der Fokus bleibt auf dem Knopf`, at.name === 'Zurücksetzen' && at.tab === tab && at.ring && at.in, JSON.stringify(at));
}
await page.keyboard.press('Escape'); await page.setViewportSize({ width: 1280, height: 720 });

/* Tab läuft bei offener Tafel im Kreis durch Liste und Tafel und verlässt das Spiel nie */
const where = () => page.evaluate(() => { const e = document.activeElement; return { on: e === document.body ? 'weg' : e.closest('.hu-board') ? 'Tafel' : e.closest('.hu-layer.an') ? 'Liste' : 'sonstwo', name: `${e.getAttribute('aria-label') ?? ''} ${e.textContent}`.trim().slice(0, 24) }; });
async function circle(key) { // geht mit Tab, bis es wieder am Anfang ist
  const start = await where(), way = [start];
  for (let i = 0; i < 60; i++) { await page.keyboard.press(key); const w = await where(); if (w.on === start.on && w.name === start.name) return way; way.push(w); }
  return [...way, { on: 'kein Kreis' }];
}
for (const [place, query, list] of [['Startmenü', 'state=menu&gl=0', ['Karte', 'Spielart', 'Gegner', 'Waffe', 'Figur', 'Aufkleber', 'Stempelkarte', 'Optionen']], ['Pause', 'state=pause&freeze=1&gl=0&case=online', ['Aufkleber', 'Stempelkarte', 'Optionen']]]) {
  await load(query); const lost = [];
  for (const t of list) {
    await box('^' + t).focus(); await page.keyboard.press('Enter');
    const there = await circle('Tab'), back = await circle('Shift+Tab'), on = new Set([...there, ...back].map((w) => w.on));
    if ([...on].sort().join() !== 'Liste,Tafel' || back.slice(1).reverse().map((w) => w.name).join() !== there.slice(1).map((w) => w.name).join()) lost.push(`${t}: ${[...on]} ${there.length}/${back.length}`);
    await page.keyboard.press('Escape'); if ((await where()).name.indexOf(t) < 0 || await board.count()) lost.push(`${t}: Esc`);
  }
  ok(`${place}: Tab läuft bei offener Tafel im Kreis, rückwärts genauso, Esc schließt`, !lost.length, lost.join(' | '));
  await page.locator('.hu-layer.an button:visible').last().focus(); await page.keyboard.press('Tab');
  ok(`${place}: Ohne Tafel sitzt niemand fest, Tab führt hinaus`, (await where()).on === 'weg', JSON.stringify(await where()));
}
await load('state=menu&gl=0'); // weiter mit dem, was gespeichert ist

/* Spielen, Pause, Tab */
await box('Spielen').click();
const play = (await calls('onPlay')).at(-1);
ok('Spielen gibt alles mit', play?.map === 'kuehlhaus' && play.slot === 2 && play.skin === 3 && play.bots === 1 && play.difficulty === 'schwitzer' && play.name === 'Kaikante' && play.rules === 'leiter' && play.mode === 'solo' && play.room === '', JSON.stringify(play));
await page.waitForTimeout(200);
ok('Menü weg, HUD da', await page.locator('.hu-game.an').count() === 1 && await box('Spielen').count() === 0);
await page.keyboard.down('Tab'); await page.waitForTimeout(150); ok('Tab zeigt die Rangliste', await page.locator('.hu-layer.an .hu-tab').count() === 1);
await page.keyboard.up('Tab'); await page.waitForTimeout(150); ok('und nimmt sie weg', await page.locator('.hu-layer.an .hu-tab').count() === 0);
await page.evaluate(() => demo.show('pause')); ok('Pause, unten rechts die Tasten', await box('Weiter').count() === 1 && await help.count() === 1);
const resumed = async () => (await calls('onResume')).length, esc = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(60); };
await esc(); ok('Esc tut in der Pause nichts', await resumed() === 0 && await box('Weiter').count() === 1);
await box('Optionen').click(); ok('Optionen in der Pause', await board.count() === 1 && await help.count() === 0);
await esc(); ok('Esc schließt dort nur die Tafel', await board.count() === 0 && await help.count() === 1 && await resumed() === 0 && await box('Weiter').count() === 1);
await box('Weiter').click(); ok('Weiter', await resumed() === 1);
for (const [k, name] of [['Enter', 'Eingabetaste'], ['Space', 'Leertaste']]) { const n = await resumed(); await page.evaluate(() => demo.show('pause')); await page.keyboard.press(k); ok(`Weiter mit der ${name}`, await resumed() === n + 1); }
await page.evaluate(() => demo.ui.show('pause')); await box('Runde verlassen').click(); ok('Runde verlassen', (await calls('onLeave')).length === 1 && await box('Spielen').count() === 1);

/* Zeiten auf den Karten */
await load('state=menu&gl=0&best=1&set={"map":"kaikante"}');
ok('Wer die Fahrschule geschafft hat, sieht kein Schild mehr', !await sign.isVisible());
ok('Zielzeit geschlagen: Über Spielen steht nur noch die Bestzeit', await small() === 'Bestzeit 0:39,52', await small());
await box('Karte').click();
const stamped = (n) => card(n).locator('.hu-stempel').allInnerTexts().then((l) => l.join().toLowerCase());
ok('Zielzeit geschafft gibt einen Stempel, darüber nicht', await stamped('Kaikante') === 'geschafft' && await stamped('Wolkenlauf') === '' && /0:39,52/.test(await lines('Kaikante')) && (await lines('Wolkenlauf')).includes(`Zielzeit | ${cloud.par} | Bestzeit | 1:11,30`), `${await lines('Kaikante')} / ${await lines('Wolkenlauf')}`);
ok('Fahrschule bestanden', await stamped('Fahrschule') === 'bestanden' && /1:36,40/.test(await lines('Fahrschule')), await lines('Fahrschule'));
await card('Wolkenlauf').click(); ok('Zielzeit noch offen: beide Zeiten über Spielen', await small() === `Zielzeit ${cloud.par}, Bestzeit 1:11,30`, await small());

/* Parcours, wenn es Online gibt: Gegner bleibt, denn nur dort schaltet man um */
await load('state=menu&gl=0&case=online&set={"map":"kaikante"}');
await box('Gegner').click();
ok('Mit Online bleibt Gegner auch beim Parcours, aber ohne Bots und Stärke', await board.getByRole('radio', { name: 'Online' }).isVisible() && await board.getByText('Wie viele Bots').count() === 0 && await board.getByText('Wie gut').count() === 0 && await board.getByText('allein unterwegs').isVisible());

// F schaltet nur Vollbild, solange es keine andere Aufgabe hat (js/main.js). Der Satz daneben weiß das.
const screen = async (keys) => { await page.evaluate(() => localStorage.clear()); await load(`state=menu&gl=0&set=${JSON.stringify({ keys })}`); await box('Optionen').click(); await board.getByRole('tab', { name: 'Bild und Ton' }).click(); return board.locator('.hu-zeile', { hasText: 'Vollbild' }).locator('small').innerText(); };
const spare = await screen({}), taken = await screen({ reload: ['KeyR', 'KeyF'] }); ok('„Geht auch mit F“ steht nur da, solange F frei ist', spare === 'Geht auch mit F. Im Vollbild schließt Strg+W nicht aus Versehen den Tab.' && taken === 'Im Vollbild schließt Strg+W nicht aus Versehen den Tab.', `${spare} | ${taken}`);

/* Der Rahmen um „Fertig“, und die letzte Änderung direkt vor dem Neuladen */
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0'); await box('Stempelkarte').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
const ring = await page.evaluate(() => { const e = document.activeElement, c = getComputedStyle(e); return [e.textContent, c.outlineStyle, parseFloat(c.outlineWidth)]; }); ok('Auf „Fertig“ sieht man mit der Tastatur, wo man ist', ring[0] === 'Fertig' && ring[1] === 'solid' && ring[2] >= 3, ring.join());
await page.keyboard.press('Escape'); await box('Optionen').click(); await board.getByRole('tab', { name: 'Bild und Ton' }).click(); await board.getByLabel('Sichtfeld').fill('101'); await load('state=menu&gl=0'); ok('Wer sofort neu lädt, behält die letzte Änderung', await S('fov') === 101, await S('fov'));

/* Optionen, die es nur gibt, wenn der Hauptcode sie kennt */
await page.evaluate(() => localStorage.setItem('hops.progress', '{"tips":{"again":2}}')); await load('state=menu&gl=0&ansager=0');
await box('Optionen').click(); await board.getByRole('tab', { name: 'Bild und Ton' }).click(); ok('Ohne Ansager im Spiel gibt es keinen Regler dafür', await board.getByLabel('Musik').count() === 1 && await board.getByLabel('Ansager').count() === 0);
await board.getByRole('tab', { name: 'Anzeige' }).click(); const anew = board.getByRole('button', { name: 'Neu anfangen' }), learnt = () => page.evaluate(() => JSON.parse(localStorage.getItem('hops.progress')).tips.again);
await anew.click(); ok('Solange das Spiel noch lädt, meldet „Tipps von vorn“ nicht „Erledigt“', await anew.count() === 1 && await learnt() === 2, `${await learnt()}`); await page.evaluate(() => { globalThis.HOPS = { tips: { reset() { demo.fresh = true; } } }; });
if (await anew.count()) await anew.click(); ok('Tipps von vorn erklärt auch den Neustart im Parcours wieder', await page.evaluate(() => demo.fresh && !JSON.parse(localStorage.getItem('hops.progress')).tips.again));

/* Einstieg über die Fahrschule */
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0');
const order = await page.evaluate(() => [...document.querySelectorAll('.hu-layer.an button, .hu-layer.an input')].map((e) => e.className || e.tagName)); ok('Mit Tab kommt erst der Name, dann das Schild, dann Spielen', order[0] === 'INPUT' && order[2].includes('hu-schild') && order[3].includes('rot'), order.slice(0, 4).join());
await sign.click(); let lesson = (await calls('onPlay')).at(-1);
ok('Ein Klick aufs Schild startet die Fahrschule', lesson?.map === 'fahrschule' && lesson.mode === 'solo' && await S('map') === 'fahrschule' && await page.locator('.hu-game.an').count() === 1, JSON.stringify(lesson));
await page.waitForTimeout(400); ok('Gemerkt bleibt die Karte von vorher', await page.evaluate(() => JSON.parse(localStorage.getItem('hops.settings')).map) === 'kranplatz');
await page.evaluate(() => demo.ui.show('pause')); await box('Runde verlassen').click();
ok('Zurück im Menü ist wieder die alte Karte gewählt, das Schild steht noch', await S('map') === 'kranplatz' && await shows('Kranplatz') && await sign.isVisible());
await sign.click(); await page.waitForTimeout(200); await page.evaluate(() => { demo.bus.emit('course', { what: 'finish', n: 9, of: 9, time: 88.2, best: 88.2, delta: null, record: true }); demo.ui.show('menu'); });
ok('Einmal im Ziel, und das Schild ist weg', !await sign.isVisible() && await S('map') === 'kranplatz' && await page.evaluate(() => JSON.parse(localStorage.getItem('hops.progress')).times.fahrschule) === 88.2);
await page.evaluate(() => localStorage.removeItem('hops.progress')); await load('state=menu&gl=0&case=online#K7QXM');
ok('Wer über einen Raumlink kommt, sieht kein Schild', !await sign.isVisible() && await shows('Beitreten'));
await load('state=menu&gl=0&schule=0'); ok('Ohne Fahrschule kein Schild', !await sign.isVisible());
await load('state=menu&gl=0&karten=2'); await box('Karte').click(); ok('Nur Kampf-Karten: keine Überschrift, der Satz bleibt', !await board.locator('h3').isVisible() && await board.locator('p').isVisible() && await board.getByRole('radio').count() === 2);

/* „Neu“ steht an Karten und Spielarten, die man noch nie gestartet hat, und die Fächer zählen mit. Ganz am Anfang wäre das alles, da steht es nirgends. */
{
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0&karten=3,3,1&rules=leiter');
const fresh = () => board.getByRole('radio', { name: /\bneu$|\bneu\b/i }).evaluateAll((l) => l.map((e) => e.querySelector('b').textContent).join());
const labels = () => page.evaluate(() => [...document.querySelectorAll('.hu-layer.an .hu-box small')].filter((e) => e.getClientRects().length && /^(Karte|Spielart)/.test(e.textContent)).map((e) => e.textContent).join(' / '));
const played = () => page.evaluate(() => JSON.parse(localStorage.getItem('hops.progress') ?? '{}').played), quit = async () => { await page.evaluate(() => demo.ui.show('pause')); await box('Runde verlassen').click(); };
await box('^Karte').click(); const virgin = [await labels(), await fresh()]; await box('^Spielart').click(); virgin.push(await fresh());
ok('Beim allerersten Mal ist nichts neu', virgin.join('|') === 'Karte / Spielart||', virgin.join('|')); await page.keyboard.press('Escape');
await box('Spielen').click(); await page.waitForTimeout(200); const noted = await played(); await quit(); const second = [await labels()];
await box('^Karte').click(); second.push(await fresh(), await lines('Kranplatz')); await box('^Spielart').click(); second.push(await fresh());
ok('Nach der ersten Runde ist alles andere neu', JSON.stringify(noted) === '{"maps":{"kranplatz":true},"rules":{"leiter":true}}' && second.join('|') === `Karte, 6 neu / Spielart, ${MODES.length - 1} neu|Freibad,Trockendock,Kaikante,Wolkenlauf,Tagestour,Fahrschule|Kranplatz|${MODES.filter((m) => m.id !== 'leiter').map((m) => m.name)}`, `${JSON.stringify(noted)} ${second.join('|')}`);
await box('^Karte').click(); await card('Tagestour').click(); const tours = [await labels()]; await box('Spielen').click(); await page.waitForTimeout(200); const day = (await played()).maps.tour, noRule = JSON.stringify((await played()).rules); await quit(); tours.push(await labels()); await box('^Karte').click(); tours.push(await fresh());
ok('Auf Kursen zählt das Fach genauso, eine Spielart hat man dort nicht gespielt', tours.join('|') === 'Karte, 6 neu|Karte, 5 neu|Freibad,Trockendock,Kaikante,Wolkenlauf,Fahrschule' && noRule === '{"leiter":true}', `${tours.join('|')} ${noRule}`);
ok('Bei der Tagestour steht der Tag dabei', day === await page.evaluate(() => { const t = new Date(); return new Date(t - t.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); }), day);
await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('hops.progress')); for (const m of demo.maps) p.played.maps[m.id] ??= true; p.played.maps.tour = '2026-01-02'; p.times = { tour: 31.2, kaikante: 40 }; localStorage.setItem('hops.progress', JSON.stringify(p)); });
await load('state=menu&gl=0&karten=3,3,1&set={"map":"tour"}'); await box('^Karte').click();
ok('Am nächsten Tag ist sie wieder neu und ohne Bestzeit, aber nicht mehr ungespielt', await fresh() === 'Tagestour' && /noch keine/.test(await lines('Tagestour')) && /0:40,00/.test(await lines('Kaikante')) && await labels() === 'Karte', `${await fresh()} ${await lines('Tagestour')} ${await labels()}`);
await page.evaluate((day) => localStorage.setItem('hops.progress', JSON.stringify({ played: { maps: { tour: day }, rules: {} }, times: { tour: 31.2 } })), day); await load('state=menu&gl=0&karten=3,3,1&set={"map":"tour"}');
const late = [await box('Spielen').innerText(), await page.evaluate(() => { const D = Date; window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [D.now() + 864e5])); } }; return demo.step(0.05); }).then(() => box('Spielen').innerText())];
ok('Bleibt das Menü über Mitternacht offen, geht die Bestzeit von gestern', /Bestzeit 0:31,20/.test(late[0]) && /Spielen/i.test(late[1]) && !/Bestzeit/.test(late[1]), late.join(' | ').replaceAll('\n', ' '));
await load('state=menu&gl=0&best=1&karten=3,3,1&set={"map":"kranplatz","rules":"paket"}'); await box('^Karte').click(); const before = [await labels(), await fresh()];
ok('Wer schon vorher gespielt hat, kennt Kranplatz, Freibad, Frei für alle und jede Strecke mit Bestzeit', before.join('|') === `Karte, 2 neu / Spielart, ${MODES.length - 1} neu|Trockendock,Tagestour`, before.join('|'));
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0&karten=3,3,1'); await sign.click(); await page.waitForTimeout(200); await quit(); await box('^Karte').click(); const schooled = [JSON.stringify(await played()), await labels(), await fresh()];
ok('Über das Schild zählt es auch, und nach der Fahrschule sind die Spielarten noch nicht neu', schooled.join('|') === '{"maps":{"fahrschule":true},"rules":{}}|Karte, 6 neu / Spielart|Kranplatz,Freibad,Trockendock,Kaikante,Wolkenlauf,Tagestour', schooled.join('|'));
await page.evaluate(() => localStorage.clear());
}

/* Aufkleber */
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0');
const glued = () => page.evaluate(() => { const e = [...document.querySelectorAll('.hu-layer.an .hu-box.klebt')].find((b) => b.getClientRects().length); return e && [e.querySelector('small').textContent, e.querySelector('b').textContent, e.querySelectorAll('.hu-klebt .hu-motiv').length].join(' | '); });
const radios = () => board.getByRole('radio').evaluateAll((l) => l.map((e) => e.getAttribute('aria-label'))), motif = (n) => board.getByRole('radio', { name: n, exact: true });
// Alle gezeichnet: kein Platzhalter mehr, und jede Leinwand ist zum größten Teil bedeckt
const painted = () => page.waitForFunction(() => !document.querySelector('.hu-wand .hu-leer, .hu-offen .hu-leer, .hu-layer.an .hu-klebt .hu-leer'), null, { timeout: 8000 }).then(() => page.evaluate(() => [...document.querySelectorAll('.hu-motiv canvas')].filter((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 200; return n < d.length / 4 * 0.4; }).length === 0), () => false);
ok('Aufkleber: Ohne Wahl klebt vorne ein Stapel aus dreien', await glued() === 'Aufkleber | Immer anders | 3' && await S('sticker') === '', await glued());
await box('^Aufkleber').click(); let names = await radios(); const open6 = MOTIFS.filter((m) => !m.deed).length;
ok('Zur Wahl steht erst „Immer anders“, dann alles, was man hat', names[0] === 'Immer anders' && names.length === 1 + open6 + 4 && names.includes('Digga Cargo') && !names.includes('Frei Haus') && await motif('Immer anders').getAttribute('aria-checked') === 'true', names.join());
ok('Oben steht die Taste', /drück T\. /.test(await board.locator('p').innerText()), await board.locator('p').innerText());
const closed = await board.locator('.hu-offen li').evaluateAll((l) => l.map((e) => e.innerText.replace(/\s*\n\s*/g, ': '))), toWin = DEEDS.find((d) => d.id === 'win');
ok('Der Rest steht darunter mit Stempel und Bedingung, ohne Knopf', closed.length === MOTIFS.length + 1 - names.length && closed.includes(`${toWin.name}: ${toWin.text}`) && await board.locator('.hu-offen').evaluate((e) => !e.querySelector('button, a, [tabindex], [role]')), closed.join(' / '));
ok('Alle sind gezeichnet', await painted());
await motif('Digga Cargo').click(); ok('Ein Klick, und er klebt vorne drauf', await S('sticker') === 'digga' && await glued() === 'Aufkleber | Digga Cargo | 1' && (await page.evaluate(() => demo.calls.filter((c) => c[0] === 'onSettings').at(-1)[2])) === 'sticker', await glued());
let on = await press('ArrowRight'); ok('Mit den Pfeiltasten geht es weiter', on.name === 'Meins!' && on.on && on.ring && await S('sticker') === 'moewe' && await board.locator('[aria-checked=true]').count() === 1, JSON.stringify(on));
on = await press('Home'); ok('Pos1 ist wieder „Immer anders“', on.name === 'Immer anders' && await S('sticker') === '' && await glued() === 'Aufkleber | Immer anders | 3', await glued());
const rowOf = () => page.evaluate(() => { const l = [...document.querySelectorAll('.hu-wand [role=radio]')], y = [...new Set(l.map((e) => Math.round(e.getBoundingClientRect().top)))]; return y.indexOf(Math.round(document.activeElement.getBoundingClientRect().top)); });
await press('ArrowDown'); const second = await rowOf(); on = await press('ArrowUp'); ok('Runter geht in die nächste Reihe, hoch zurück', second === 1 && on.name === 'Immer anders' && await rowOf() === 0, `${second} ${on.name}`);
await motif('Gehört mir').click(); await page.keyboard.press('Escape'); await page.waitForTimeout(400); await page.evaluate(() => { demo.settings.keys.sticker = ['Mouse3']; }); await box('^Aufkleber').click();
ok('Wieder geöffnet: Die Wahl steht noch da, die umgelegte Taste stimmt', (await at()).name === 'Gehört mir' && /drück Daumentaste\./.test(await board.locator('p').innerText()) && await page.evaluate(() => JSON.parse(localStorage.getItem('hops.settings')).sticker) === 'mir', await board.locator('p').innerText()); await page.keyboard.press('Escape');
await page.evaluate(() => { demo.settings.keys.sticker = []; }); await box('^Aufkleber').click(); ok('Ohne Taste sagt er, wo man eine festlegt', /Optionen/.test(await board.locator('p').innerText()), await board.locator('p').innerText()); await page.keyboard.press('Escape');
await page.evaluate(() => { for (let i = 0; i < 3; i++) demo.bus.emit('kill', { from: 'me', to: 'me', slot: -1 }); demo.ui.show('menu'); });
ok('Bringt ein Stempel einen neuen, steht das am Container', await glued() === 'Aufkleber, 1 neu | Gehört mir | 1', await glued());
await box('^Aufkleber').click(); names = await radios(); ok('In der Tafel trägt er „Neu“', names.at(-1) === 'Zu spät, neu' && await board.locator('.hu-kleber em').count() === 1 && !(await board.locator('.hu-offen').innerText()).includes('Mann über Bord'), names.at(-1));
ok('Gesehen ist gesehen', await glued() === 'Aufkleber | Gehört mir | 1'); await page.keyboard.press('Escape'); await box('^Aufkleber').click(); ok('danach nichts mehr neu', await board.locator('.hu-kleber em').count() === 0); await page.keyboard.press('Escape');
for (const id of ['krone', 'gibtsnicht']) { await page.evaluate(() => localStorage.clear()); await load(`state=menu&gl=0&set={"sticker":"${id}"}`); const seen = await glued(); await box('^Aufkleber').click(); ok(`„${id}“ hat man nicht: zählt wie keine Wahl`, seen === 'Aufkleber | Immer anders | 3' && await motif('Immer anders').getAttribute('aria-checked') === 'true', seen); }
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0&deeds=0'); await box('^Aufkleber').click(); names = await radios(); ok('Ohne Stempelkarte sind alle frei', names.length === MOTIFS.length + 1 && await board.locator('h3, .hu-offen').count() === 0 && await painted() && !await shows('Stempelkarte'), names.join());
await load('state=pause&freeze=1&gl=0'); const towerAt = () => page.evaluate(() => [...document.querySelectorAll('.hu-layer.an .hu-box')].filter((e) => e.getClientRects().length).map((e) => (e.querySelector('small').textContent || e.querySelector('b').textContent)).join()); const stacked = await towerAt();
await box('^Aufkleber').click(); await motif('Eilt').click(); ok('Auch in der Pause', stacked === 'Weiter,Stempelkarte,Aufkleber,Optionen,Runde verlassen' && await S('sticker') === 'eilt' && await glued() === 'Aufkleber | Eilt | 1', stacked);
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0&kleber=0'); ok('Ohne Motive kein Container und keine Taste dafür', !await shows('^Aufkleber') && await shows('^Optionen') && (await towerAt()).endsWith('Figur,Stempelkarte,Optionen') && (await keys()).endsWith('R Nachladen'), `${await towerAt()} ${await keys()}`);


/* In der Pause steht unter den Tasten, welches Stück gerade läuft: HOPS.music.title, in der Demo &lied= */
const song = page.locator('.hu-layer.an .hu-lied:visible'), plays = (t) => page.evaluate((t) => { HOPS.music.title = t; return demo.step(0.05); }, t).then(async () => (await song.count() ? await song.innerText() : 'nichts'));
await page.setViewportSize({ width: 1280, height: 720 }); await load('state=pause&gl=0&lied=Nachtschicht am Kran');
const night = [await song.innerText(), await song.getAttribute('aria-label'), await help.locator('li').last().getAttribute('class')];
ok('Der Titel steht in der Pause als letzte Zeile unter den Tasten', night.join() === 'Nachtschicht am Kran,Musik: Nachtschicht am Kran,hu-lied', night.join());
const tunes = [await plays('Möwe mit Vorfahrt'), await plays(''), await plays('<b>Feierabend</b> am Kai')];
ok('Er wechselt mit, während die Pause offen ist, und ohne Titel fehlt die Zeile', tunes.join() === 'Möwe mit Vorfahrt,nichts,<b>Feierabend</b> am Kai', tunes.join());
await box('Optionen').click(); await board.getByText('Bild und Ton', { exact: true }).click(); await board.locator('.hu-zeile', { hasText: 'Musik' }).locator('input').fill('0'); const mute = await S('music'); await page.keyboard.press('Escape'); await page.evaluate(() => demo.step(0.05));
ok('Wer die Musik auf 0 zieht, liest auch keinen Titel mehr', mute === 0 && await song.count() === 0 && await help.count() === 1, String(mute));
const loud = []; for (const key of ['music', 'volume']) { await page.evaluate((key) => { demo.settings.music = demo.settings.volume = 0.5; demo.settings[key] = 0; return demo.step(0.05); }, key); loud.push(await song.count()); await page.evaluate(() => { demo.settings.music = demo.settings.volume = 0.5; return demo.step(0.05); }); loud.push(await song.count()); }
const other = []; for (const m of ['game', 'menu']) { await page.evaluate((m) => { demo.show(m); return demo.step(0.05); }, m); other.push(await page.locator('.hu-lied').count()); }
ok('Ganz leise zählt auch als aus, und im Spiel und im Startmenü steht nichts davon', loud.join() === '0,1,0,1' && other.join() === '0,0', `${loud} ${other}`);
await page.setViewportSize({ width: 420, height: 780 }); await load('state=pause&gl=0&lied=Ein Titel, der viel zu lang für jede Zeile ist und trotzdem nichts breiter macht'); await song.waitFor();
const fits = await page.evaluate(() => { const a = document.querySelector('.hu-hilfe').getBoundingClientRect(), b = document.querySelector('.hu-lied').getBoundingClientRect(); return b.width > 0 && b.right <= a.right && a.right <= innerWidth && b.height < 30; }), drops = [];
for (let hgt = 620; hgt >= 370; hgt -= 10) { await page.setViewportSize({ width: 420, height: hgt }); await page.waitForTimeout(30); const n = await help.count() ? await help.locator('kbd').count() : 0, s = await song.count() ? `Titel und ${n}` : `${n}`; if (drops.at(-1) !== s) drops.push(s); }
ok('Ein langer Titel wird gekürzt, und wird es schmal zu eng, geht erst der Titel, dann gehen drei Tasten, dann alle', fits && /^Titel und 10,10,7(,0)?$/.test(drops.join()), `${fits} ${drops}`);
await page.setViewportSize({ width: 1280, height: 720 });
}

if (part === 'online') {
/* Mit Freunden: ein eigener Raum mit einem Klick, der Link liegt danach in der Zwischenablage */
await load('state=menu&gl=0');
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0&freeze=1');
const pals = page.locator('.hu-layer.an .hu-box.freunde:visible'), ahead = (sec) => page.evaluate((s) => demo.step(s).then(() => new Promise((ok) => { requestAnimationFrame(() => ok()); })), sec), opens = async () => (await calls('onPlay')).filter((c) => c.mode === 'online');
const inBox = (e) => e.evaluate((b) => [b.querySelector('small').textContent, b.querySelector('b').textContent].join(' | ')), big = page.locator('.hu-layer.an .hu-box.rot:visible'), rowAt = (e) => e.boundingBox().then((r) => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }));
const whole = await rowAt(big); ok('Ohne Online kein „Mit Freunden“, Spielen geht über die ganze Breite', await pals.count() === 0 && whole.w === (await rowAt(page.locator('.hu-namebox'))).w, JSON.stringify(whole));
for (const [how, query] of [['Mit Server', 'case=ready'], ['Ohne Server', 'case=direct']]) {
  await load(`state=menu&gl=0&${query}`); const [a, b] = [await rowAt(big), await rowAt(pals)];
  ok(`${how}: „Mit Freunden“ steht gleich unter Spielen, beide gleich breit`, a.x === whole.x && a.w === whole.w && a.h === whole.h && b.x === a.x && b.w === a.w && b.h < a.h && b.y >= a.y + a.h && b.y < a.y + a.h + 16, JSON.stringify([a, b]));
  ok('Das Schild steht noch, der Fokus liegt auf Spielen', await sign.isVisible() && (await at()).name.startsWith('Spielen') && await inBox(pals) === 'Eigener Raum | Mit Freunden', `${(await at()).name}, ${await inBox(pals)}`);
}
await page.evaluate(() => { demo.clipboard(true); demo.settings.rules = 'paket'; demo.settings.bots = 3; }); await pals.click(); let room = (await opens()).at(-1);
ok('Ein Klick macht sofort einen eigenen Raum auf, mit Karte, Spielart und Bots von hier', room?.room === 'NEU' && room.map === 'kranplatz' && room.rules === 'paket' && room.bots === 3 && room.difficulty === 'chillig' && await S('mode') === 'solo', JSON.stringify(room));
await ahead(0.4); ok('Solange er verbindet, steht es auf dem Knopf, der gedrückt wurde, und klein, wie man abbricht', await inBox(big) === ' | Spielen' && await inBox(pals) === 'Esc bricht ab | Verbinde', `${await inBox(big)} / ${await inBox(pals)}`);
await big.click(); await pals.click(); ok('Noch einmal drücken macht nichts', (await calls('onPlay')).length === 1);
const post = page.locator('.hu-post'), told = async () => (await post.isVisible() ? (await post.innerText()).replace(/\s*\n\s*/g, ' ') : '');
await ahead(1.8); await ahead(0.3); const link = await page.evaluate(() => [demo.copied, demo.ui && document.querySelector('.hu-netz').textContent]);
ok('Der Raum ist offen: Der Link liegt in der Zwischenablage, im Spiel steht, was man damit macht', await page.locator('.hu-game.an').count() === 1 && link[0]?.endsWith('#K7QXM') && await told() === 'LINK KOPIERT Schick ihn deinen Leuten.', `${link} ${await told()}`);
await ahead(4.5); const still5 = await told(); await ahead(1.6); ok('Nach gut sechs Sekunden ist die Meldung weg', still5 !== '' && await told() === '', still5);
const mkRoom = async (more = '', ok = true) => { await load(`state=menu&gl=0&case=direct${more}`); await page.evaluate((ok) => { demo.copied = ''; demo.clipboard(ok); }, ok); await pals.click(); await ahead(2.2); await ahead(0.3); };
await mkRoom(); const alone = await told(); await page.evaluate(() => demo.guest()); await ahead(0.5); ok('Kommt vorher jemand dazu, geht sie gleich', alone !== '' && await told() === '', alone);
await mkRoom(); await page.evaluate(() => demo.show('pause')); await ahead(0.3); const paused = await told(); ok('In der Pause steht der Raum schon auf der Karte, die Meldung geht', paused === '' && await page.locator('.hu-raum').isVisible(), paused); await box('Weiter').click(); await ahead(0.5); ok('und kommt danach nicht wieder', await told() === '');
await mkRoom(); await page.evaluate(() => { demo.copied = ''; demo.net({ state: 'lost' }); demo.net(); }); await ahead(0.3); ok('Reißt die Leitung kurz ab, wird nicht noch einmal kopiert', await page.evaluate(() => demo.copied) === '');
await mkRoom(); await page.evaluate(() => demo.bus.emit('deed', { id: 'rocket', n: 10 })); await ahead(1); const tags = page.locator('.hu-marke.an'), one = [await tags.count(), await told()]; await ahead(5); ok('Ein neuer Stempel wartet, bis der Platz wieder frei ist', one[0] === 1 && one[1] !== '' && await tags.count() === 1 && await told() === '' && /Stempel 10 von/.test(await tags.innerText()), one.join());
await mkRoom('', false); ok('Sperrt der Browser die Zwischenablage, steht da, wo es den Link gibt', await told() === 'RAUM OFFEN Esc, dann „Link kopieren“.', await told());
// Dann steht der Link in der Pause zum Markieren da und bleibt, und die Karte passt trotzdem neben die Liste
await page.evaluate(() => demo.show('pause')); await ahead(0.3); const plain = page.locator('.hu-raum .hu-link'), copyLink = page.locator('.hu-raum button'), before2 = await plain.isVisible(); await copyLink.click(); await ahead(3);
const link2 = 'https://claude.ai/public/artifacts/hops#K7QXM', picked = await page.evaluate(() => getSelection().toString().trim()); ok('Link kopieren gesperrt: In der Pause steht er danach dauerhaft da, schon markiert', !before2 && await plain.isVisible() && await plain.innerText() === link2 && picked === link2 && await copyLink.innerText() === 'Link kopieren', `${await plain.isVisible()} „${picked}“ ${await copyLink.innerText()}`);
ok('Er lässt sich mit einem Klick ganz markieren, und daneben steht, warum', await plain.evaluate((e) => getComputedStyle(e).userSelect) === 'all' && /sperrt das Kopieren/.test(await page.locator('.hu-raum').innerText()), await page.locator('.hu-raum').innerText());
await page.evaluate(() => demo.net({ link: `https://claude.ai/public/artifacts/${'1a2b3c4d-'.repeat(8)}#K7QXM` }));
for (const [w, h] of [[1280, 720], [900, 500], [420, 780], [360, 640]]) {
  await page.setViewportSize({ width: w, height: h }); await ahead(0.1); await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok))));
  const r = await page.evaluate(() => { const q = (s) => document.querySelector(s)?.getBoundingClientRect(), c = q('.hu-raum'), l = document.createRange(); l.selectNodeContents(document.querySelector('.hu-raum .hu-link')); const t = l.getBoundingClientRect(), S = [...document.querySelectorAll('.hu-pause .hu-box')].map((e) => e.getBoundingClientRect()), k = document.querySelector('.hu-pause .hu-hilfe:not([hidden])')?.getBoundingClientRect(), meets = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    return { karte: [c.left, c.top, c.right, c.bottom].map(Math.round).join(), in: c.left >= 0 && c.top >= 0 && c.right <= innerWidth && c.bottom <= innerHeight, link: t.left >= c.left && t.right <= c.right && t.bottom <= c.bottom, stapel: S.filter((b) => meets(b, c)).length, hilfe: !!k && meets(k, c) }; });
  ok(`Auch ein langer Link bleibt in ${w}×${h} auf der Raumkarte, ohne die Liste zu verdecken`, r.in && r.link && !r.stapel && !r.hilfe, JSON.stringify(r));
}
await page.setViewportSize({ width: 1280, height: 720 }); await page.evaluate(() => { demo.net(); demo.clipboard(true); }); await copyLink.click(); await ahead(0.1); const done2 = [await copyLink.innerText(), await plain.isVisible(), await page.evaluate(() => demo.copied)].join(); await ahead(3); ok('Klappt es später doch, ist er wieder weg', done2 === `Link kopiert,false,${link2}` && await copyLink.innerText() === 'Link kopieren', done2);
await load('case=direct&gl=0&state=menu#K7QXM'); ok('Wer über einen Raumlink kommt, tritt bei und sieht kein „Mit Freunden“', await pals.count() === 0 && await inBox(big) === 'Raum K7QXM | Beitreten' && (await rowAt(big)).w === whole.w, await inBox(big));
await page.evaluate(() => { demo.copied = ''; demo.clipboard(true); }); await big.click(); await ahead(0.4); const joining = await inBox(big); await ahead(1.8); await ahead(0.3); room = (await opens()).at(-1);
ok('Beim Beitreten steht dort Verbinde, danach kommt keine Meldung', joining === 'Esc bricht ab | Verbinde' && room.room === 'K7QXM' && await page.locator('.hu-game.an').count() === 1 && await told() === '' && await page.evaluate(() => demo.copied) === '', `${joining} ${room.room} ${await page.locator('.hu-game.an').count()} ${await told()} ${await page.evaluate(() => demo.copied)}`);
await page.evaluate(() => { location.hash = ''; });

// Klappt es nicht, steht oben warum, und der Knopf geht wieder
await load('state=menu&gl=0&case=direct'); await page.evaluate(() => { demo.refuse = 'Der Raum ist voll.'; }); await pals.click(); await ahead(2.2); const oops = page.locator('.hu-fehler');
ok('Fehlgeschlagen: Der Grund steht oben, der Knopf ist wieder da und hat den Fokus', (await oops.innerText()).endsWith('Der Raum ist voll.') && await inBox(pals) === 'Eigener Raum | Mit Freunden' && (await at()).name === 'Eigener Raum: Mit Freunden', `${await oops.innerText()} ${(await at()).name}`);
await page.evaluate(() => { demo.refuse = ''; }); await page.keyboard.press('Enter'); await ahead(0.3); ok('Ein neuer Versuch räumt den alten Fehler weg', !await oops.isVisible() && (await opens()).length === 2); await ahead(2.2); ok('und klappt', await page.locator('.hu-game.an').count() === 1);
await load('state=menu&gl=0&case=direct'); await page.evaluate(() => { demo.net({ state: 'connecting', room: '' }); }); await ahead(30); const patient = await inBox(big); await ahead(20); ok('Auch wenn es lange dauert, bleibt Verbinde stehen, aber nicht für immer', patient === 'Esc bricht ab | Verbinde' && await inBox(big) === ' | Spielen', `${patient} / ${await inBox(big)}`);
await page.evaluate(() => { demo.ui.onPlay = () => {}; }); await big.click(); await ahead(0.4); ok('Lädt nur die Karte, heißt es weiter Moment', await inBox(big) === ' | Moment', await inBox(big));
await load('state=menu&gl=0&case=failed'); ok('Ist Online ganz weg, geht auch „Mit Freunden“', await pals.count() === 0 && (await rowAt(big)).w === whole.w);

// Online gibt es nur Kampf-Karten
await load('state=menu&gl=0&case=direct&set={"map":"kaikante"}'); const first6 = await inBox(pals); await box('^Karte').click(); await card('Freibad').click(); const pool = await inBox(pals); await card('Wolkenlauf').click(); const later = await inBox(pals); await page.keyboard.press('Escape');
ok('Beim Parcours steht dran, wo der Raum aufgeht: auf der letzten Kampf-Karte, sonst auf der ersten', first6 === 'Auf Kranplatz | Mit Freunden' && pool === 'Eigener Raum | Mit Freunden' && later === 'Auf Freibad | Mit Freunden', [first6, pool, later].join(' / '));
await pals.click(); room = (await opens()).at(-1); await ahead(2.5); await page.evaluate(() => demo.show('menu')); await ahead(0.5); ok('Dort geht er auch auf, gemerkt bleibt der Parcours', room.map === 'freibad' && await S('map') === 'wolkenlauf' && await page.evaluate(() => JSON.parse(localStorage.getItem('hops.settings')).map) === 'wolkenlauf' && await shows('Wolkenlauf'), JSON.stringify(room));

// Ohne Server gibt es keine offenen Runden, und wer den Raum aufmacht, bestimmt alles
const says = () => board.innerText().then((t) => t.replace(/\s*\n\s*/g, ' ')), foeBox = box('^Gegner'), helm = async () => [await board.getByLabel('Wie viele Bots').count() && await board.getByLabel('Wie viele Bots').isVisible(), await board.getByRole('radiogroup', { name: 'Wie gut' }).count() && await board.getByRole('radiogroup', { name: 'Wie gut' }).isVisible()].every(Boolean);
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0&case=direct'); await foeBox.click(); await board.getByRole('radio', { name: 'Mit Freunden' }).click();
ok('Ohne Server: Auf der Tafel Gegner heißt es Mit Freunden, offene Runden gibt es nicht', await board.getByRole('radio', { name: 'Online' }).count() === 0 && !/Offene Runde|Online zocken/i.test(await says()) && await inBox(foeBox) === 'Gegner | Mit Freunden', await says());
ok('Bots, Stärke und Spielart bestimmt man selbst', await helm() && await shows('^Spielart') && await S('mode') === 'online', await says());
await board.getByLabel('Wie viele Bots').fill('4'); await board.getByRole('radio', { name: 'Normal' }).click(); await board.getByRole('radio', { name: 'Gegen Bots' }).click(); ok('Die Regler sind dieselben wie gegen Bots', await helm() && await board.getByLabel('Wie viele Bots').inputValue() === '4' && await inBox(foeBox) === 'Gegner | 4 Bots, Normal', await inBox(foeBox));
await board.getByRole('radio', { name: 'Mit Freunden' }).click(); await page.keyboard.press('Escape'); const above = await inBox(big); await big.click(); await ahead(0.4); room = (await opens()).at(-1);
ok('Spielen macht dann auch einen eigenen Raum auf', above === 'Eigener Raum | Spielen' && room?.room === 'NEU' && room.bots === 4 && room.difficulty === 'normal' && await inBox(big) === 'Esc bricht ab | Verbinde', `${above} ${JSON.stringify(room)} ${await inBox(big)}`);
await ahead(1.8); await ahead(0.3); ok('und kopiert den Link', /kopiert/i.test(await told()), await told());
await load('state=menu&gl=0&case=direct&set={"mode":"online"}'); await foeBox.click(); await board.getByLabel('Raumcode').fill('abc12'); ok('Mit einem Code tritt man bei, dann gibt es nichts zu bestimmen', await inBox(big) === 'Raum ABC12 | Beitreten' && await inBox(foeBox) === 'Gegner | Raum ABC12' && !await shows('^Spielart') && await pals.count() === 0, `${await inBox(big)} ${await inBox(foeBox)}`);
await load('state=menu&gl=0&case=direct&set={"mode":"online","map":"kaikante"}'); const course = await inBox(big); await foeBox.click(); ok('Beim Parcours sagt auch die Tafel, wo gespielt wird', course === 'Eigener Raum auf Kranplatz | Spielen' && /auf Kranplatz/.test(await says()) && await helm(), `${course} ${await says()}`); await page.keyboard.press('Escape'); await big.click(); ok('und so startet er', (await opens()).at(-1)?.map === 'kranplatz');

// Und keine Spielart für einen allein
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0&case=direct&set={"rules":"scheiben"}'); const hunt = [await inBox(foeBox), await inBox(pals)]; await pals.click(); room = (await opens()).at(-1); await ahead(2.5); await page.evaluate(() => demo.show('menu')); await ahead(0.5);
ok('Scheibenjagd ist für einen allein: Im eigenen Raum gilt Frei für alle, gemerkt bleibt die Wahl', hunt.join(' / ') === 'Gegner | Allein / Frei für alle | Mit Freunden' && room.rules === 'ffa' && await S('rules') === 'scheiben' && await page.evaluate(() => JSON.parse(localStorage.getItem('hops.settings')).rules) === 'scheiben' && await shows('Scheibenjagd'), `${hunt.join(' / ')} ${JSON.stringify(room)}`);
await foeBox.click(); await board.getByRole('radio', { name: 'Mit Freunden' }).click(); const rulesBox = box('^Spielart');
ok('Auf der Tafel stehen dort die Bots und die Spielart, die gilt', await helm() && /Gespielt wird Frei für alle auf Kranplatz/.test(await says()) && /Spielart.* \| Frei für alle$/.test(await inBox(rulesBox)), `${await inBox(rulesBox)} ${await says()}`);
await rulesBox.click(); ok('Zur Wahl stehen im eigenen Raum nur Spielarten, die online laufen', (await board.getByRole('radio').locator('b').allTextContents()).join() === MODES.filter(playsOnline).map((m) => m.name).join() && await board.getByRole('radio', { name: 'Scheibenjagd' }).count() === 0 && (await board.getByRole('radio', { checked: true }).locator('b').innerText()).toLowerCase() === 'frei für alle', `${await board.getByRole('radio').count()} ${await board.getByRole('radio', { checked: true }).locator('b').innerText()}`); await page.keyboard.press('Escape');

// Mit Server gibt es beides
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0&case=ready'); await foeBox.click(); await board.getByRole('radio', { name: 'Online' }).click();
ok('Mit Server führt Spielen in die nächste offene Runde, da bestimmt man nichts', await inBox(big) === 'Nächste offene Runde | Spielen' && await inBox(foeBox) === 'Gegner | Online' && !await shows('^Spielart') && /Offene Runde/i.test(await says()), `${await inBox(big)} ${await says()}`);
ok('Für den eigenen Raum stehen die Regler dabei', await helm()); await board.getByRole('button', { name: 'Eigenen Raum aufmachen' }).click(); await ahead(0.4); ok('Von der Tafel aus steht Verbinde auf „Mit Freunden“', await inBox(pals) === 'Esc bricht ab | Verbinde' && await inBox(big) === 'Nächste offene Runde | Spielen' && (await opens()).at(-1).room === 'NEU', `${await inBox(big)} / ${await inBox(pals)}`);
// Klappt „Eigenen Raum aufmachen“ nicht, bleibt davon nichts hängen
const starts = async () => (await calls('onPlay')).length, kept = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem('hops.settings') ?? '{}')[k], key), field = board.getByLabel('Raumcode');
await page.evaluate(() => { demo.refuse = 'Der Raum ist voll.'; }); await ahead(2.2); const flop = [await inBox(big), await inBox(foeBox)]; await foeBox.click(); const blank = await field.inputValue(), sofar = await starts(); await field.press('Enter'); await ahead(0.3);
ok('Klappt der eigene Raum nicht, führt Spielen weiter in die offene Runde', await oops.isVisible() && flop.join(' / ') === 'Nächste offene Runde | Spielen / Gegner | Online' && blank === '', `${flop.join(' / ')} „${blank}“`);
ok('Enter im leeren Code-Feld macht keinen Raum auf', await starts() === sofar, `${await starts()} statt ${sofar}`);
await field.fill('neu'); await field.press('Enter'); await ahead(0.3); ok('„neu“ ist auch kein Code', await starts() === sofar && await inBox(big) === 'Nächste offene Runde | Spielen', `${await starts()} ${await inBox(big)}`);
await page.evaluate(() => { demo.refuse = ''; }); await field.fill('zekrom-cmd.github.io/zhop/#k7qxm'); await field.press('Enter'); await ahead(0.3); ok('Mit Code oder Link tritt Enter bei', (await opens()).at(-1).room === 'K7QXM' && await starts() === sofar + 1, JSON.stringify((await opens()).at(-1)));

// Was es online nicht gibt, geht auch beim Beitreten und in offenen Runden nicht mit
const asked = async () => { const o = (await opens()).at(-1); return `${o?.room}, ${o?.rules}`; }, sentRules = [];
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0&case=ready&a=1&set={"rules":"scheiben"}#K7QXM'); await big.click(); sentRules.push(await asked()); await ahead(2.3); await page.evaluate(() => demo.show('pause')); await box('Runde verlassen').click(); sentRules.push(await S('rules'));
await load('state=menu&gl=0&case=ready&a=2&set={"rules":"scheiben","mode":"online"}'); await big.click(); sentRules.push(await asked());
await load('state=menu&gl=0&case=ready&a=3&set={"rules":"scheiben","mode":"solo"}'); const solo = await inBox(pals); await pals.click(); sentRules.push(await asked());
await load('state=menu&gl=0&case=ready&a=4&set={"rules":"lotse"}#ABCDE'); await big.click(); sentRules.push(await asked());
await load('state=menu&gl=0&case=ready&a=5&set={"rules":"kartoffel","mode":"solo"}'); await pals.click(); sentRules.push(await asked());
ok('Online geht nur eine Spielart mit, die es dort gibt, gemerkt bleibt die eigene', sentRules.join(' / ') === 'K7QXM, ffa / scheiben / , ffa / NEU, ffa / ABCDE, lotse / NEU, kartoffel' && solo === 'Frei für alle | Mit Freunden', `${sentRules.join(' / ')} ${solo}`);

// Steht das Fach „Spielart“ nicht da, sagt „Mit Freunden“, was dort gilt
const tells = []; for (const set of ['{"mode":"online","rules":"lotse"}', '{"mode":"online","rules":"ffa"}', '{"mode":"online","rules":"scheiben"}', '{"mode":"solo","rules":"lotse"}', '{"mode":"solo","map":"kaikante","rules":"lotse"}', '{"mode":"solo","map":"kaikante","rules":"ffa"}']) { await load(`state=menu&gl=0&case=ready&set=${set}`); tells.push(`${(await inBox(pals)).split(' | ')[0]}${await shows('^Spielart') ? ' +' : ''}`); }
ok('„Mit Freunden“ nennt die Spielart, wenn man sie sonst nirgends sieht', tells.join(' / ') === 'Nur Sniper / Eigener Raum / Eigener Raum / Eigener Raum + / Auf Kranplatz / Auf Kranplatz', tells.join(' / '));

// Ein Raumlink, aber Online ist nicht da
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0&freeze=1&b=1#K7QXM'); const early = await inBox(big); await ahead(0.4); const missing = await inBox(big);
ok('Raumlink ohne Online: Nach 2 s steht dran, dass der Raum nicht erreichbar ist', early === ' | Spielen' && missing === 'Raum K7QXM nicht erreichbar | Spielen', `${early} / ${missing}`);
ok('Der Satz passt auf den Knopf', await big.evaluate((e) => { const s = e.querySelector('small'); return s.scrollWidth <= s.clientWidth + 1; }));
// Das Menü steht, bevor ein Server geantwortet hat. Wer dann schon klickt, nimmt den Raum vom Link mit, und das Spiel wartet kurz auf den Server. Steht „nicht erreichbar“ da, gilt das nicht mehr (nächster Klick unten).
await load('state=menu&gl=0&freeze=1&b=6#K7QXM'); await big.click(); const hasty = [(await calls('onPlay')).at(-1)]; await load('state=menu&gl=0&freeze=1&b=7#K7QXM'); await sign.click(); hasty.push((await calls('onPlay')).at(-1)); await load('state=menu&gl=0&freeze=1&b=8#spielfeld'); await big.click(); hasty.push((await calls('onPlay')).at(-1));
const rooms = hasty.map((o) => `${o?.mode} ${o?.room || 'ohne'}`).join(); ok('Ein ganz früher Klick nimmt den Raum vom Link mit, zur Fahrschule und mit fremdem Anker nicht', rooms === 'solo K7QXM,solo ohne,solo ohne', rooms);
await load('state=menu&gl=0&freeze=1&b=9#K7QXM'); await ahead(0.4);
await big.click(); await ahead(0.3); const versus = (await calls('onPlay')).at(-1); ok('Gespielt wird dann gegen Bots', versus.mode === 'solo' && versus.room === '', JSON.stringify(versus));
await page.evaluate(() => demo.net({ state: 'ready', room: '' })); await page.evaluate(() => demo.show('pause')); await box('Runde verlassen').click(); ok('Kommt Online doch noch, sogar während der Runde, wird daraus Beitreten', await inBox(big) === 'Raum K7QXM | Beitreten', await inBox(big));
await load('state=menu&gl=0&freeze=1&b=2&set={"map":"kaikante"}#k7qxm'); await ahead(0.4); const onCourse = await inBox(big); await load('state=menu&gl=0&freeze=1&b=3#/spiel/42'); await ahead(0.4); const strange = [await inBox(big)]; await load('state=menu&gl=0&freeze=1&b=4#spielfeld'); await ahead(0.4); strange.push(await inBox(big));
ok('Das gilt auch beim Parcours, aber nicht für fremde Anker in der Adresse', onCourse === 'Raum K7QXM nicht erreichbar | Spielen' && strange.join(' / ') === ' | Spielen /  | Spielen', `${onCourse} / ${strange.join(' / ')}`);
await load('state=menu&gl=0&case=ready&b=5#K7QXM'); await ahead(0.4); const there = await inBox(big); await page.evaluate(() => demo.net({ state: 'off', room: '' })); const went = [await inBox(big), await pals.count(), await inBox(foeBox)]; await page.evaluate(() => demo.net({ state: 'ready', room: '' }));
ok('Fällt Online weg, steht es genauso da, und kommt es wieder, geht Beitreten wieder', there === 'Raum K7QXM | Beitreten' && went.join(' / ') === 'Raum K7QXM nicht erreichbar | Spielen / 0 / Gegner | 7 Bots, Chillig' && await inBox(big) === there, `${there} / ${went.join(' / ')} / ${await inBox(big)}`);

// Ein Raumlink, der während einer Runde aufgeht, überlebt „Runde verlassen“. Der Raum, aus dem man geht, nicht.
const leaves = async () => { await page.evaluate(() => demo.show('pause')); await box('Runde verlassen').click(); await ahead(0.2); return inBox(big); }, hash = (h) => page.evaluate((h) => new Promise((ok) => { addEventListener('hashchange', () => ok(), { once: true }); location.hash = h; }), h);
await load('state=menu&gl=0&case=ready&c=1'); await big.click(); await ahead(0.3); await hash('K7QXM'); const fromBots = await leaves(); await big.click(); await ahead(2.3); const inK = await page.evaluate(() => document.querySelector('.hu-game.an') !== null); await hash('abcde'); const fromRoom = await leaves(); await big.click(); await ahead(2.3); const over2 = await leaves();
ok('Raumlink mitten in der Runde: Nach „Runde verlassen“ steht Beitreten da', fromBots === 'Raum K7QXM | Beitreten' && inK && fromRoom === 'Raum ABCDE | Beitreten', `${fromBots} / ${fromRoom}`); ok('Aus dem Raum selbst gegangen, ist der Link erledigt', over2 === ' | Spielen', over2);

// Wer mit Raumlink nur nachschaut, hat danach nicht dauerhaft Online gewählt
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0&case=ready&d=1#K7QXM'); const wish = async () => { await page.locator('.hu-stack').getByLabel('Zufälligen Namen würfeln').click(); await ahead(0.4); return kept('mode'); };
await foeBox.click(); const shownAs = await board.getByRole('radio', { name: 'Online' }).getAttribute('aria-checked'), codeThere = await field.inputValue(); await page.keyboard.press('Escape'); const looked = await wish(); await big.click(); await ahead(2.3); const back1 = await leaves(), after1 = await S('mode');
ok('Die Tafel „Gegner“ zeigt mit Raumlink Online, gespeichert wird das nicht', shownAs === 'true' && codeThere === 'K7QXM' && looked === 'solo' && after1 === 'solo' && back1 === ' | Spielen', [shownAs, codeThere, looked, after1, back1].join(' / '));
await foeBox.click(); await board.getByRole('radio', { name: 'Online' }).click(); await page.keyboard.press('Escape'); const chose = await wish(); await load('state=menu&gl=0&case=ready&d=2#K7QXM'); await page.evaluate(() => { demo.settings.mode = 'solo'; }); await foeBox.click(); await board.getByRole('radio', { name: 'Online' }).click(); await page.keyboard.press('Escape'); const again2 = await wish();
ok('Wer wirklich umschaltet, bei dem bleibt es', chose === 'online' && again2 === 'online', `${chose} ${again2}`);

// Esc bricht das Verbinden ab
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0&case=direct'); await pals.click(); await ahead(0.4); const waiting = await inBox(pals); await page.keyboard.press('Escape'); await ahead(0.1); const freed = await inBox(pals), quiet = !await oops.isVisible(), holds = (await at()).name;
ok('Esc bricht das Verbinden ab: Der Knopf ist sofort wieder da und behält den Fokus, ohne Fehlermeldung', waiting === 'Esc bricht ab | Verbinde' && freed === 'Eigener Raum | Mit Freunden' && quiet && holds === 'Eigener Raum: Mit Freunden' && (await calls('onLeave')).length === 1, [waiting, freed, quiet, holds].join(' / '));
await ahead(3); ok('Danach fängt auch nichts mehr an', await page.locator('.hu-game.an').count() === 0 && !await oops.isVisible());
await page.evaluate(() => { demo.refuse = 'Der Raum ist voll.'; }); await pals.click(); await ahead(2.3); ok('Der nächste Fehler steht wieder da', await oops.isVisible() && (await oops.innerText()).endsWith('Der Raum ist voll.')); await page.evaluate(() => { demo.refuse = ''; });
await page.keyboard.press('Escape'); await ahead(0.1); ok('Ohne Verbinden tut Esc nichts', (await calls('onLeave')).length === 1);
await pals.click(); await ahead(0.4); await foeBox.click(); await page.keyboard.press('Escape'); const boardFirst = [await board.count(), await inBox(pals)]; await page.keyboard.press('Escape'); await ahead(0.1); ok('Ist eine Tafel offen, schließt Esc erst die', boardFirst.join() === '0,Esc bricht ab | Verbinde' && await inBox(pals) === 'Eigener Raum | Mit Freunden', boardFirst.join());
// Ist die Maus schon gefangen, behält Chrome das Esc für sich. Dann merkt man es nur daran, dass sie wieder frei ist.
const loose3 = (focus) => page.evaluate((focus) => { document.hasFocus = () => focus; document.dispatchEvent(new Event('pointerlockchange')); return demo.step(0.1); }, focus);
await pals.click(); await ahead(0.4); await loose3(false); const tabbed = await inBox(pals); await loose3(true); ok('Lässt der Browser die Maus los, war das Esc. Alt+Tab bricht nichts ab.', tabbed === 'Esc bricht ab | Verbinde' && await inBox(pals) === 'Eigener Raum | Mit Freunden', `${tabbed} / ${await inBox(pals)}`);
// Lädt schon die Karte, räumt das Spiel nach dem Abbruch noch auf. Ein neuer Start wartet so lange.
await page.evaluate(() => { demo.zaeh = 3; }); await pals.click(); await ahead(0.4); await page.keyboard.press('Escape'); await ahead(0.2); let begun = await starts(); await pals.click(); await ahead(0.4); const patient2 = [await starts() - begun, await inBox(pals)]; await ahead(3); const second2 = await starts() - begun, silent = !await oops.isVisible(); await ahead(2.3);
ok('Wer gleich noch einmal drückt, kommt nach dem Aufräumen dran, ohne Fehlermeldung', patient2.join() === '0,Eigener Raum | Moment' && second2 === 1 && silent && await page.locator('.hu-game.an').count() === 1, `${patient2.join()} ${second2} ${silent} ${await page.locator('.hu-game.an').count()}`);
// Kann der Hauptcode noch nicht abbrechen, geht es weiter wie ohne Esc, und versprochen wird nichts mehr
await load('state=menu&gl=0&case=direct'); await page.evaluate(() => { demo.stur = true; }); await pals.click(); await ahead(0.4); await page.keyboard.press('Escape'); await ahead(0.1); const goesOn = await inBox(pals); await ahead(2); ok('Kann das Spiel nicht abbrechen, bleibt Verbinde stehen, und die Runde beginnt', goesOn === 'Eigener Raum | Verbinde' && await page.locator('.hu-game.an').count() === 1, `${goesOn} ${await page.locator('.hu-game.an').count()}`);
await page.evaluate(() => { demo.show('menu'); demo.refuse = 'Der Raum ist voll.'; }); await ahead(0.3); await pals.click(); await ahead(0.4); await page.keyboard.press('Escape'); await ahead(2); ok('und ein echter Fehler bleibt sichtbar', await oops.isVisible());

// Kommt Online dazu oder fällt weg, während man gerade darauf steht
await load('state=menu&gl=0&case=ready'); await pals.focus(); await page.evaluate(() => { demo.net({ state: 'off', room: '' }); return demo.step(0.1); }); ok('Verschwindet „Mit Freunden“ unter dem Fokus, geht er auf Spielen', (await at()).name.startsWith('Spielen') && await pals.count() === 0, (await at()).name);
await page.evaluate(() => localStorage.clear()); await load('state=menu&gl=0'); await foeBox.click(); await board.getByRole('radio', { name: 'Schwitzer' }).focus(); const noNet = await board.getByRole('radio', { name: 'Online' }).count(); await page.evaluate(() => { demo.net({ state: 'ready', room: '' }); return demo.step(0.1); });
ok('Die offene Tafel „Gegner“ bekommt Online, sobald es da ist, der Fokus bleibt', noNet === 0 && await board.getByRole('radio', { name: 'Online' }).isVisible() && (await at()).name === 'Schwitzer', `${noNet} ${(await at()).name}`);
await board.getByRole('radio', { name: 'Online' }).click(); await field.fill('k7 q'); await field.evaluate((e) => e.setSelectionRange(1, 2)); await page.evaluate(() => { demo.net({ state: 'ready', room: '', direct: true }); return demo.step(0.1); }); const typed = await field.evaluate((e) => [e.value, e === document.activeElement, e.selectionStart, e.selectionEnd].join()), told2 = await says(); await page.keyboard.type('x');
ok('Beim Tippen auch: Code, Fokus und Schreibmarke bleiben', typed === 'k7 q,true,1,2' && !/Offene Runde/i.test(told2) && await field.inputValue() === 'kx q' && await inBox(big) === 'Raum KXQ | Beitreten', `${typed} ${await field.inputValue()} ${await inBox(big)}`);
await page.evaluate(() => { demo.net({ state: 'off', room: '' }); return demo.step(0.1); }); ok('Fällt Online weg, stehen dort wieder die Bots, der Fokus bleibt auf der Tafel', await helm() && await board.getByRole('radio', { name: 'Online' }).count() === 0 && !await field.isVisible() && await board.evaluate((e) => e.contains(document.activeElement)), `${await says()} ${(await at()).name}`);
await page.evaluate(() => { demo.net({ state: 'ready', room: '' }); return demo.step(0.1); }); ok('Kommt es wieder, steht noch da, was getippt war', await field.isVisible() && await field.inputValue() === 'kx q', await field.inputValue());
const node = await board.locator('.hu-body > *').first().elementHandle(); await page.evaluate(() => { demo.net({ state: 'ready', room: '', ping: 51 }); return demo.step(0.1); }); ok('Andere Meldungen zeichnen nichts neu', await node.evaluate((e) => e.isConnected)); await page.keyboard.press('Escape'); ok('Zu führt der Fokus zurück auf Gegner', (await at()).name.startsWith('Gegner'), (await at()).name);
await load('state=menu&gl=0&case=direct&set={"mode":"online","rules":"ffa"}'); await box('^Spielart').click(); const few = await board.getByRole('radio').count(); await page.evaluate(() => { demo.net({ state: 'off', room: '' }); return demo.step(0.1); }); const many = await board.getByRole('radio').count(), keeps = (await at()).name.toLowerCase();
await load('state=menu&gl=0&case=direct&set={"mode":"online","map":"kaikante"}'); await box('^Spielart').click(); await page.evaluate(() => { demo.net({ state: 'off', room: '' }); return demo.step(0.1); });
ok('Die Tafel „Spielart“ genauso, und gibt es das Fach dazu nicht mehr, geht sie zu', few === MODES.filter(playsOnline).length && many === MODES.length && keeps.startsWith('frei für alle') && await board.count() === 0 && (await at()).name.includes('Spielen'), `${few} ${many} ${keeps} ${await board.count()} ${(await at()).name}`);
await page.evaluate(() => { location.hash = ''; localStorage.clear(); });
}

if (part === 'spiel') {
/* Spielarten im Spiel */
await page.setViewportSize({ width: 1280, height: 720 });
const mark = () => page.evaluate(() => { const m = document.querySelector('.hu-ziel'), r = m.getBoundingClientRect(), a = m.querySelector('svg'); return { on: getComputedStyle(m).visibility === 'visible', x: r.x / innerWidth, y: r.y / innerHeight, text: m.querySelector('b').textContent, arrow: getComputedStyle(a).visibility === 'visible' ? a.style.transform : '' }; });
const under = () => page.evaluate(() => document.querySelector('.hu-zeit').innerText.replace(/\n+/g, ' | '));
await load('rules=paket&case=parcel&gl=0'); let m = await mark();
ok('Zielmarke sitzt auf dem Paket', m.on && !m.arrow && m.x > 0.35 && m.x < 0.5 && m.text === '24 m', JSON.stringify(m)); ok('Auftrag unter der Uhr', (await under()).includes('Schnapp dir das Paket'), await under());
await load('rules=paket&case=hurry&gl=0'); m = await mark();
ok('Ziel hinter mir: Marke am rechten Rand mit Pfeil', m.on && m.x > 0.93 && m.arrow.startsWith('rotate(0deg)') && m.y > 0.3 && m.y < 0.65, JSON.stringify(m));
await page.evaluate(() => { const g = demo.game.mode.goal, s = demo.me.s; Object.assign(g, { x: s.x + 2, y: s.y, z: s.z + 2 }); return demo.step(0.1); }); ok('unter 5 Metern verschwindet sie', !(await mark()).on);
await load('rules=paket&case=mine&gl=0');
ok('Ansage groß, nicht doppelt unter der Uhr', await page.locator('.hu-erfolg.an.vor', { hasText: 'Du hast das Paket' }).count() === 1 && !(await under()).includes('hat das Paket'), await under());
await page.evaluate(() => { demo.bus.emit('call', { to: 'b2', big: 'Fremde Ansage' }); demo.bus.emit('call', { to: null, big: 'Neues Paket' }); return demo.step(0.1); });
ok('Zeile für alle, fremde Ansage nicht', (await under()).includes('Neues Paket') && !(await page.locator('.hu').innerText()).includes('Fremde Ansage'), await under());
await load('rules=leiter&case=ladderup&gl=0');
const bar = await page.evaluate(() => [...document.querySelectorAll('.hu-slot')].filter((e) => e.getClientRects().length).map((e) => e.innerText.trim()).join());
ok('Waffenleiter: Stufe, Kill und nur erlaubte Waffen', bar === '2,5' && (await page.locator('.hu-erfolg').innerText()).includes('Stufe 2 von 5') && (await page.locator('.hu-erfolg').innerText()).includes('geliefert +'), `${bar} ${(await page.locator('.hu-erfolg').innerText()).replace(/\n/g, ' | ')}`);
// Wer mit der Zange erwischt wird, liest auf dem Todesbild, wenn ihn das eine Stufe kostet, und nach dem Aufstehen groß in der Mitte
{
const zange = async (score, step, more = {}) => { await load('rules=leiter&state=game&gl=0&freeze=1'); await page.evaluate(([score, step, more]) => { const { me, game } = demo, b = demo.foes()[0]; demo.bus.emit('kill', { from: b.id, to: 'me', slot: 0, tags: [], points: 0, streak: 1, replay: true }); Object.assign(me, { score, step }); if (more.alt) demo.bus.emit('ladder', { id: 'me', step: 1, of: 5, slot: 0, up: false, replay: true }); game.spawn(me); me.protect = 0; b.s.x = me.s.x + 1.5; b.s.z = me.s.z; game.damage({ from: b.id, to: 'me', dmg: 500, slot: more.slot ?? 4 }); return demo.step(0.2); }, [score, step, more]); return (await page.locator('.hu-tot > .hu-k').innerText()).trim(); };
const weak = LADDER.each + LADDER.loss / 2, safe = LADDER.each + LADDER.loss + 50; // Stufe 2, einmal kostet die Zange sie und einmal nicht
const fell = await zange(weak, 1), kept = await zange(safe, 1), shot2 = await zange(weak, 1, { slot: 0 }), old = await zange(safe, 1, { alt: true });
ok('Todesbild in der Waffenleiter: Nur wer eine Stufe verliert, liest es, mit der Waffe von jetzt', fell === 'Zurückgestuft, jetzt wieder Niethammer' && kept === '' && shot2 === '' && old === '', JSON.stringify([fell, kept, shot2, old]));
// Unter dem Todesbild steht, womit es sofort weitergeht. Ohne Taste für Schießen und Springen steht dort nur, dass es gleich weitergeht.
await load('state=game&gl=0&freeze=1'); const onward = async (fire, jump) => { await page.evaluate(([fire, jump]) => { Object.assign(demo.settings.keys, { fire, jump }); demo.show('game'); demo.game.die(demo.me, 'b1', 0, false); return demo.step(1.2); }, [fire, jump]); const t = await page.locator('.hu-weiter').innerText(); await page.evaluate(() => { demo.game.spawn(demo.me); demo.show('game'); return demo.step(0.3); }); return t.trim(); };
const ways = [await onward(['Mouse0'], ['Space']), await onward([], ['Space']), await onward([], [])]; ok('Todesbild: Ohne Taste für Schießen und Springen steht dort nur „Gleich geht es weiter“', ways.join(' / ') === 'Klick oder Leertaste: sofort weiter / Leertaste: sofort weiter / Gleich geht es weiter', ways.join(' / '));
await zange(1100, 2); const mid2 = await page.locator('.hu-tot > .hu-k').innerText(); await page.evaluate(() => { demo.game.spawn(demo.me); return demo.step(0.3); }); const stands = page.locator('.hu-erfolg.an.nach');
ok('Beim Aufstehen steht groß da, was es gekostet hat und welche Waffe dran ist', /Kutter/.test(mid2) && await stands.count() === 1 && /Zurückgestuft/i.test(await stands.innerText()) && /250 Punkte/.test(await stands.innerText()) && /Wieder Stufe 2 von 5: Kutter/.test(await stands.innerText()), `${mid2} | ${await stands.count() ? (await stands.innerText()).replace(/\n+/g, ' | ') : 'nichts'}`);
await page.evaluate(() => { demo.me.score = 700; demo.me.step = 1; demo.me.protect = 0; demo.game.damage({ from: demo.foes()[0].id, to: 'me', dmg: 500, slot: 0 }); return demo.step(0.2); }); ok('Beim nächsten Tod steht nichts Altes mehr da', !/Zurückgestuft/.test(await page.locator('.hu-tot > .hu-k').innerText()));
}
await load('case=finish&gl=0'); const won = await page.locator('.hu-erfolg.an').count();
await page.evaluate(() => { demo.bus.emit('course', { what: 'restart', n: 0, of: 6, time: 0, best: 39.52 }); return demo.step(0.1); }); ok('Neustart im Parcours nimmt das Ergebnis weg', won === 1 && await page.locator('.hu-erfolg.an').count() === 0);
// Ein Duell auf der Tagestour von gestern, oder über Mitternacht gespielt: Die Zeit zählt für jenen Tag, die von heute bleibt stehen
await load('case=course&gl=0&set={"map":"tour"}');
const tourRun = (day, time) => page.evaluate(async ([day, time]) => {
  demo.day = day; await demo.step(0.1); for (const what of ['start', 'finish']) demo.bus.emit('course', { what, n: 6, of: 6, time, best: null, delta: null }); await demo.step(0.4);
  const p = JSON.parse(localStorage.getItem('hops.progress')); return `${[...document.querySelectorAll('.hu-erfolg.an > *')].map((e) => e.textContent).join(', ')}, heute ${p.times.tour}${p.played.maps.tour === '2026-01-02' ? ', gestern gespielt' : ''}`;
}, [day, time]);
const runs = [await tourRun('2026-01-02', 40), await tourRun('2026-01-02', 39), await tourRun(undefined, 41)];
ok('Zeiten auf der Tagestour von einem anderen Tag zählen nicht für heute', runs.join(' | ') === 'Im Ziel, 0:40,00, Das ist jetzt deine Bestzeit, heute 41.87 | Neue Bestzeit, 0:39,00, 1,00 Sekunden schneller, heute 41.87 | Neue Bestzeit, 0:41,00, 0,87 Sekunden schneller, heute 41', runs.join(' | '));

/* Scheibenjagd: allein, ohne Runde und Rangliste. Die Zeit im Ziel steht in me.course.time, ein Ereignis wie im Parcours gibt es nicht. */
{
await page.evaluate(() => localStorage.clear()); await load('case=jagd&gl=0&rules=scheiben');
const big = page.locator('.hu-erfolg.an'), clock9 = () => page.locator('.hu-zeit .hu-z').innerText(), told = (await big.innerText()).split(/\n+/);
ok('Im Ziel zeigt die Uhr dieselbe Zeit wie die Ansage', /^0:0[1-9],\d\d$/.test(await clock9()) && told.includes(await clock9()), `${await clock9()} ${told.join(' | ')}`);
await page.evaluate(() => { demo.game.backToCheckpoint(demo.me, true); return demo.step(0.1); }); ok('R nimmt das Ergebnis weg, die Uhr steht wieder auf null', await big.count() === 0 && await clock9() === '0:00,00', `${await big.count()} ${await clock9()}`);
await page.evaluate(() => { demo.key('Tab'); return demo.step(0.2); }); ok('Tab zeigt dort keine Rangliste mit lauter Nullen', await page.locator('.hu-layer.an > .hu-tab').count() === 0); await page.evaluate(() => { demo.key('Tab', false); return demo.step(0.1); });
await page.evaluate(() => { demo.game.die(demo.me, null); return demo.step(0.1); }); ok('Nach einem Sturz geht es dort sofort weiter, also blitzt kein Todesbild auf', !await page.evaluate(() => demo.me.alive) && await page.locator('.hu-layer.an > .hu-tot').count() === 0);
}

/* R im Parcours: kurz führt an den letzten Checkpoint, halten an den Start. Ein Balken zeigt, wie weit man ist, nach den ersten Stürzen steht es dabei. */
const hold = page.locator('.hu-nach'), bar100 = () => page.evaluate(() => { const b = document.querySelector('.hu-halt'); if (!b || getComputedStyle(b).visibility !== 'visible') return -1; return Math.round(b.firstChild.getBoundingClientRect().width / b.getBoundingClientRect().width * 100); });
const holdR = async (v, sec = 0.05) => { await page.evaluate(([v, sec]) => { demo.again = v; return demo.step(sec); }, [v, sec]); return await hold.isVisible() ? [(await hold.innerText()).replace(/\s+/g, ' '), await bar100()].join() : 'nichts'; };
const fall = (splash = true, time = 12.4, n = 1) => page.evaluate(([splash, time, n]) => { if (splash) demo.bus.emit('splash', { id: 'me', x: 0, y: -2.2, z: 0 }); demo.bus.emit('course', { what: 'fall', n, of: 6, time, best: null }); return demo.step(0.1); }, [splash, time, n]).then(() => holdR(0));
const course = async (query = '', fresh = true) => { if (fresh) await page.evaluate(() => localStorage.clear()); await load('case=course&gl=0' + query); await page.evaluate(() => demo.step(2)); }; // bis die Ansagen weg sind
await course();
const holding = []; for (const v of [0.1, 0.2, 0.3, 0.7, 1, 1, 0]) holding.push(await holdR(v));
ok('R halten: erst ab einem Viertel, der Balken läuft mit, am Ende ist er sofort weg', holding.join(' | ') === 'nichts | nichts | R halten: neu starten,30 | R halten: neu starten,70 | nichts | nichts | nichts', holding.join(' | '));
const falls = [await fall(false), await fall(true, 0, 6), await fall(true, 3.1, 0), await fall(), await holdR(0, 3), await holdR(0, 0.5), await fall(), await holdR(0, 4), await fall()];
// nach R, nach dem Ziel und vor dem ersten Checkpoint (da steht man eh am Start) gibt es nichts zu sagen
ok('Nach den ersten zwei Stürzen steht der Satz 3,5 s da, nach R, im Ziel, vor dem ersten Checkpoint und danach nicht', falls.join(' | ') === 'nichts | nichts | nichts | R halten: neu starten,-1 | R halten: neu starten,-1 | nichts | R halten: neu starten,-1 | nichts | nichts', falls.join(' | '));
await course('', false); const later = await fall(); await course('&set={"keys":{"reload":["KeyB"]}}'); await fall(); const other = await holdR(0.5);
await page.evaluate(() => { demo.bus.emit('course', { what: 'restart', n: 0, of: 6, time: 0, best: null }); }); const gone = await holdR(0);
await course('', false); const known = await fall();
ok('Es zählt die belegte Taste, und wer es zweimal gelesen oder einmal gemacht hat, liest es nie wieder', later === 'nichts' && other === 'B halten: neu starten,50' && gone === 'nichts' && known === 'nichts', [later, other, gone, known].join(' | '));
const only = []; for (const reload of [['WheelUp'], [], ['WheelDown', 'KeyB']]) { await course(`&set=${JSON.stringify({ keys: { reload } })}`); only.push(await fall()); } const spared = await page.evaluate(() => JSON.parse(localStorage.getItem('hops.progress') ?? '{}').tips?.again ?? 0);
ok('Er nennt nur eine Taste, die man halten kann. Mausrad oder gar keine: kein Satz', only.join(' | ') === 'nichts | nichts | B halten: neu starten,-1' && spared === 1, `${only.join(' | ')} ${spared}`);
await load(`case=empty&gl=0&set=${JSON.stringify({ keys: { reload: [] } })}`); const bare = await hold.innerText(); await load(`case=empty&gl=0&set=${JSON.stringify({ keys: { reload: ['WheelUp'] } })}`); ok('Leeres Magazin: die belegte Taste, auch das Rad, und ohne Taste ein Hinweis', bare === 'Leer, Nachladen hat keine Taste' && await hold.innerText() === 'Leer, Rad hoch lädt nach', `${bare} | ${await hold.innerText()}`);
await course(); const seen = await fall(); await page.evaluate(() => demo.show('pause')); const paused = await holdR(0.5); ok('In der Pause steht unter dem Fadenkreuz nichts', seen !== 'nichts' && paused === 'nichts', [seen, paused].join(' | '));
await course(); await page.evaluate(() => { demo.bus.emit('course', { what: 'slow', n: 1, of: 6, time: 9, best: null }); demo.bus.emit('call', { to: 'me', big: 'Zu langsam', mid: '38 von 46 km/h', tone: 'nach' }); });
const big = page.locator('.hu-erfolg.an').getByText('Zu langsam'), slow = []; for (const [splash, v, sec] of [[1, 0, 1], [0, 0, 1.6], [0, 0, 3.4]]) { if (splash) await fall(false); slow.push(`${await holdR(v, sec)}${await big.isVisible() ? ' und Zu langsam' : ''}`); }
await page.evaluate(() => { demo.bus.emit('call', { to: 'me', big: 'Zu langsam' }); }); slow.push(`${await holdR(0.5)}${await big.isVisible() ? ' und Zu langsam' : ''}`, `${await holdR(0)}${await big.isVisible() ? ' und Zu langsam' : ''}`);
ok('Satz und Ansage wechseln sich ab: der Satz wartet, der Balken geht vor', slow.join(' | ') === 'nichts und Zu langsam | R halten: neu starten,-1 | nichts | R halten: neu starten,50 | nichts und Zu langsam', slow.join(' | '));
await course('&set={"tips":false}'); const quiet = [await fall(), await holdR(0.5)]; ok('Ohne Tipps bleibt nur der Balken', quiet.join(' | ') === 'nichts | R halten: neu starten,50', quiet.join(' | '));
for (const [w, h, more = ''] of [[1600, 900], [1280, 720], [1000, 800], [900, 500], [620, 900], [480, 700], [420, 780], [360, 640], [480, 700, '&set={"hudSize":1.4}'], [360, 640, '&set={"hudSize":1.4}']]) {
  await page.setViewportSize({ width: w, height: h }); await load('case=again&gl=0' + more);
  const hit = await page.evaluate(() => {
    const W = innerWidth, H = innerHeight, v = Math.min(W, H) / 100, em = Math.max(15, Math.min(27, 2.35 * v)), box = (q) => document.querySelector(q).getBoundingClientRect(), bad = [];
    const a = box('.hu-nach'), b = box('.hu-halt'), me = new DOMRect(Math.min(a.left, b.left), a.top, Math.max(a.width, b.width), b.bottom - a.top + 3), tips = H - parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hu-tipps'));
    const te = Math.max(15, Math.min(21, W * 0.015)), tw = Math.min((W / H > 1.15 ? 0.92 : 0.66) * W, 31 * te), th = (Math.ceil(51 / (tw / te - 1.6)) * 1.34 + 0.8) * te; // der längste Tipp
    const all = { Tempo: box('.hu-tempo'), Uhr: box('.hu-zeit'), Leben: box('.hu-hp'), Waffe: box('.hu-ammo'), Waffen: box('.hu-slots'), Tipp: new DOMRect((W - tw) / 2, tips - th, tw, th), Fahrlehrer: new DOMRect(2.6 * v, 17 * v, 18 * em, 26 * em) /* mit Extratipp */, 'Strafe-Hilfe': new DOMRect(W / 2 - 11.3 * v, H * 0.546 - v, 28 * v, Math.max(15, 2.4 * v) + 0.6 * v), Fadenkreuz: new DOMRect(W / 2 - 14, H / 2 - 14, 28, 28) };
    for (const e of document.querySelectorAll('.hu-erfolg.an > *')) if (e.textContent && getComputedStyle(e).visibility === 'visible') { const r = document.createRange(); r.selectNodeContents(e); const q = r.getBoundingClientRect(), c = q.height * 0.18; all['Ansage „' + e.textContent + '“'] = new DOMRect(q.left, q.top + c, q.width, q.height - 2 * c); }
    for (const [name, r] of Object.entries(all)) if (Math.min(me.right, r.right) > Math.max(me.left, r.left) && Math.min(me.bottom, r.bottom) > Math.max(me.top, r.top)) bad.push(name);
    if (!(a.width > 0) || parseFloat(getComputedStyle(document.querySelector('.hu-nach')).fontSize) < 12) bad.push('zu klein');
    return bad.join();
  });
  ok(`R halten in ${w}×${h}${more ? ', groß' : ''}: verdeckt nichts, auch nicht gleich nach einem Checkpoint`, !hit, hit);
}
await page.setViewportSize({ width: 1280, height: 720 });

/* Neuer Stempel im Spiel */
for (const [w, h] of [[1600, 900], [900, 500], [620, 900], [480, 700], [420, 780], [360, 640]]) for (const kurs of [true, false]) {
  await page.setViewportSize({ width: w, height: h }); await load(`case=${kurs ? 'course' : 'low'}&gl=0`);
  // Erst ein gewöhnlicher Stempel, dann einer, der einen Aufkleber mitbringt und am meisten zu sagen hat. Auf Kursen wartet der erste schmal, bis die Zwischenzeit weg ist.
  for (const [id, extra] of [['hops5', false], ['gull', true]]) {
  await page.evaluate(([id, s]) => { demo.bus.emit('deed', { id, n: 7 }); return demo.step(s); }, [id, kurs && !extra ? 2.4 : 0.6]); await page.waitForTimeout(260);
  const hit = await page.evaluate((kurs) => {
    const W = innerWidth, H = innerHeight, v = Math.min(W, H) / 100, em = Math.max(15, Math.min(27, 2.35 * v)), box = (q) => document.querySelector(q).getBoundingClientRect();
    const m = box('.hu-marke.an'), bad = m.width > 0 && m.left >= 0 && m.top >= 0 && m.right <= W && m.bottom <= H ? [] : ['Fenster'];
    const all = { Uhr: box('.hu-zeit'), Tempo: box('.hu-tempo'), Leben: box('.hu-hp'), Waffe: box('.hu-ammo'), Mitte: new DOMRect(W / 2 - 32, H / 2 - 32, 64, 64), ...(kurs ? { Tipp: new DOMRect(0, H - parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hu-tipps')) - 44, W, 44) } : { Rangliste: box('.hu-rang') }) };
    for (const [name, r] of Object.entries(all)) if (Math.min(m.right, r.right) > Math.max(m.left, r.left) && Math.min(m.bottom, r.bottom) > Math.max(m.top, r.top)) bad.push(name);
    return bad.join();
  }, kurs);
  const line = await page.evaluate(() => { const e = document.querySelector('.hu-marke .neu'), q = e?.getBoundingClientRect(), r = document.querySelector('.hu-marke').getBoundingClientRect(); const above = e?.previousElementSibling && [...e.parentNode.children].filter((o) => o !== e && o.getClientRects().length).at(-1).getBoundingClientRect().bottom, key = e?.querySelector('kbd')?.getBoundingClientRect(); return e && { text: e.textContent, rows: Math.round(q.height / parseFloat(getComputedStyle(e).lineHeight)), in: q.right < r.right && q.bottom < r.bottom, luft: Math.round(key.top - above) }; });
  ok(`Neuer Stempel${extra ? ' mit Aufkleber' : ''} in ${w}×${h}, ${kurs ? 'Kurs' : 'Kampf'}: verdeckt nichts`, !hit && (extra ? line?.text === 'T Neuer Aufkleber' && line.rows === 1 && line.in && line.luft >= 2 : !line), `${hit} ${line ? JSON.stringify(line) : ''}`);
  await page.evaluate(() => demo.step(9)); // so lange steht auch der längste
  }
}
await page.evaluate(() => { demo.settings.sticker = 'mir'; demo.bus.emit('deed', { id: 'gull', n: 7 }); return demo.step(0.6); });
ok('Wer fest gewählt hat, findet den neuen im Menü', await page.locator('.hu-marke .neu').innerText() === 'Neuer Aufkleber im Menü', await page.locator('.hu-marke').innerText());
await page.setViewportSize({ width: 1280, height: 720 });

/* Der Zettel steht so lange, wie man zum Lesen braucht: 1 s und dann je 15 Zeichen noch eine */
{
  // Wie lange welcher Zettel zu sehen ist. break = nach so vielen Sekunden ist 2 s lang Pause oder der Spieler tot, die zählen nicht mit.
  const stays = (ids, gap = 0, how = 'pause') => page.evaluate(async ([ids, gap, how]) => {
    const note = document.querySelector('.hu-marke'), out = []; let idle = 0;
    for (const id of ids) demo.bus.emit('deed', { id, n: 7 });
    for (let t = 0; t < 120 && idle < 5; t++) { // bis 1 s lang keiner mehr da ist
      await demo.step(0.2); idle = note.classList.contains('an') ? 0 : idle + 1;
      if (!idle) { const name = note.querySelector('.hu-stempel').textContent; if (out.at(-1)?.name !== name) out.push({ name, need: 1 + note.textContent.length / 15, sec: 0, rest: 0 }); out.at(-1).sec += 0.2; if (t * 0.2 >= gap) out.at(-1).rest += 0.2; }
      if (gap && Math.abs((t + 1) * 0.2 - gap) < 0.05) { if (how === 'dead') demo.game.die(demo.me, null, -1, false); else demo.show(how); await demo.step(2); if (how === 'dead') demo.game.spawn(demo.me); demo.show('game'); }
    }
    return out;
  }, [ids, gap, how]);
  const told = (l) => l.map((o) => `${o.name} ${o.sec.toFixed(1)} von ${o.need.toFixed(1)} s, danach ${o.rest.toFixed(1)}`).join(' | ');
  await load('case=low&gl=0');
  const [long] = await stays(['gull']), [short] = await stays(['surf']), two = await stays(['kmh100', 'hops5']);
  ok('Ein langer Stempelzettel steht, bis man ihn gelesen hat, ein kurzer gut 4 s', long?.sec >= long?.need - 0.21 && long.sec < long.need + 0.5 && short?.sec > 3.6 && short.sec < 4.4, told([long, short]));
  ok('Kommen zwei auf einmal, reicht es beim ersten noch für Namen und Satz', two.length === 2 && two[0].sec > 4.5 && two[0].sec < two[0].need && two[1].sec > 3.6, told(two));
  for (const how of ['pause', 'dead']) { const [cut] = await stays(['kmh60'], 4.2, how); ok(`Kommt ${how === 'dead' ? 'der Tod' : 'die Pause'} dazwischen, steht er danach noch einmal lange genug da`, cut?.rest >= 2.3 && cut.rest < 3, told([cut])); }
}
await page.setViewportSize({ width: 1280, height: 720 });

/* In der Fahrschule hängt die Tafel des Fahrlehrers daneben (#coach in der Hauptseite, hier nachgebaut): bis zu 18 Zeilen hoch, mit Extratipp 26. Tipps gibt es dort keine. */
const teacher = (lines) => page.evaluate((n) => {
  const e = document.querySelector('#coach') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'coach' }));
  e.style.cssText = `position:fixed;left:2.6vmin;top:17vmin;width:17.5em;height:${n}em;box-sizing:border-box;box-shadow:0 0 0 .24em #1c56a6;background:#1c56a6;font-size:clamp(15px,2.35vmin,27px)`; e.className = n ? 'an' : '';
}, lines);
const slip = () => page.evaluate(() => {
  const m = document.querySelector('.hu-marke'), a = m.getBoundingClientRect(), hits = (q) => { const e = document.querySelector(q), r = e.getBoundingClientRect(); return getComputedStyle(e).visibility === 'visible' && Math.min(a.right, r.right) > Math.max(a.left, r.left) && Math.min(a.bottom, r.bottom) > Math.max(a.top, r.top); };
  const cx = innerWidth / 2, cy = innerHeight / 2, mid = a.right > cx - 20 && a.left < cx + 20 && a.bottom > cy - 20 && a.top < cy + 20; // das Fadenkreuz
  return !m.classList.contains('an') ? 'wartet' : mid ? 'Mitte' : ['#coach', '.hu-tempo', '.hu-hp', '.hu-ammo', '.hu-nach', '.hu-erfolg.an'].filter((q) => document.querySelector(q) && hits(q)).join() || 'frei';
});
const wait = async (sec) => { await page.evaluate((s) => demo.step(s), sec); await page.waitForTimeout(240); return slip(); };
for (const [w, h, big = 1] of [[620, 900], [480, 700], [420, 780], [360, 640], [480, 700, 1.4], [360, 640, 1.4]]) {
  const plain = big > 1 ? 13 : 18;
  await page.setViewportSize({ width: w, height: h }); await course(`&set={"map":"fahrschule","hudSize":${big}}`); await teacher(plain); await wait(0.4);
  // skim3 ist der höchste Zettel. Bei 140 % ist für die höchste Tafel kein Platz mehr, dann wartet er auch auf sie.
  const stampIt = () => page.evaluate(() => demo.bus.emit('deed', { id: 'skim3', n: 7 })), seen = [];
  await stampIt(); seen.push(await wait(0.5)); await wait(8);
  await fall(); await stampIt(); seen.push(await wait(0.5), await hold.isVisible(), await wait(3.4)); await wait(8);
  await teacher(26); await stampIt(); const tall = await wait(0.5); await teacher(plain); seen.push(await wait(0.2)); await wait(8);
  await teacher(40); await stampIt(); seen.push(await wait(0.5), await wait(7), (await wait(1)) !== 'wartet');
  ok(`Stempel in der Fahrschule in ${w}×${h}${big > 1 ? ', groß' : ''}: neben der Tafel, nach dem R-Satz, und eine zu lange Tafel hält ihn höchstens 8 s auf`, seen.join() === 'frei,wartet,true,frei,frei,wartet,wartet,true' && tall !== '#coach', `${seen.join()} ${tall}`);
}
await page.setViewportSize({ width: 1280, height: 720 });

// Im Ziel der Fahrschule steht dort acht Sekunden lang die Zeile zum Duell (js/duell.js), der Zettel kommt gleich danach
for (const [w, h] of [[620, 900], [360, 640]]) {
  await page.setViewportSize({ width: w, height: h }); await course('&set={"map":"fahrschule"}'); await wait(0.4);
  await page.evaluate(() => { for (const what of ['start', 'finish']) demo.bus.emit('course', { what, n: 9, of: 9, time: 41.2, best: 41.2, delta: null }); demo.bus.emit('deed', { id: 'skim3', n: 7 }); });
  const seen = [await wait(1), await wait(4.6), await wait(1.9), await wait(1)];
  ok(`Stempel im Ziel der Fahrschule in ${w}×${h}: wartet, bis die Zeile zum Duell weg ist`, seen.join() === 'wartet,wartet,wartet,frei', seen.join());
}
await page.setViewportSize({ width: 1280, height: 720 });

/* Im Ziel gibt es Ergebnis und Stempel zugleich. Schmal teilen sie sich den Platz, dann wartet der Stempel. */
for (const [w, h] of [[1280, 720], [620, 900], [420, 780], [360, 640]]) {
  await page.setViewportSize({ width: w, height: h }); await load('case=finish&gl=0');
  const both = async (sec) => { await page.evaluate((s) => demo.step(s), sec); await page.waitForTimeout(260); return page.evaluate(() => { const q = (s) => document.querySelector(s)?.getBoundingClientRect(), a = q('.hu-marke.an'), b = q('.hu-erfolg.an'); return { marke: !!a, text: !!b, hit: !!a && !!b && Math.min(a.right, b.right) > Math.max(a.left, b.left) && Math.min(a.bottom, b.bottom) > Math.max(a.top, b.top) }; }); };
  const first = await both(0.3), later = await both(5);
  ok(`Im Ziel in ${w}×${h}: Der Stempel verdeckt das Ergebnis nicht und kommt trotzdem`, first.text && !first.hit && first.marke === w > 700 && (first.marke || later.marke) && !later.hit, JSON.stringify([first, later]));
}
await page.setViewportSize({ width: 1280, height: 720 });

}

if (part === 'ende') {
/* Endtafel: neue Stempel liegen ganz auf dem Lieferschein, einer oben neben dem Titel, viele in eigener Reihe */
for (const [w, h, name, top] of [[1280, 720, 'deeds', false], [420, 780, 'deeds', false], [1280, 720, 'onedeed', true], [420, 780, 'onedeed', true]]) {
  await page.setViewportSize({ width: w, height: h }); await load(`case=${name}&gl=0`);
  const r = await page.evaluate(() => {
    const paper = document.querySelector('.hu-schein').getBoundingClientRect(), title = document.querySelector('.hu-schein h3').getBoundingClientRect(), row = document.querySelector('.hu-frisch');
    const s = [...row.querySelectorAll('.hu-stempel:not([hidden])')].map((e) => e.getBoundingClientRect());
    return { n: s.length, top: row.classList.contains('oben'), more: row.lastChild.textContent, in: s.every((q) => q.left > paper.left && q.right < paper.right && q.bottom < paper.bottom), free: !row.classList.contains('oben') || s.every((q) => q.left > title.right) };
  });
  ok(`Stempel auf dem Lieferschein in ${w}×${h}`, r.n > 0 && r.top === top && r.in && r.free, JSON.stringify(r));
}

/* Jeder Stempel fällt auf seinen Platz: Unterwegs liegt er höchstens einen Wimpernschlag auf etwas Lesbarem, am Ende auf gar nichts. In Schritten von 5 ms nachgerechnet, damit es nicht auf den Rechner ankommt. */
await load('state=game&gl=0&freeze=1&best=1');
for (const [w, h] of [[1280, 720], [1600, 900], [960, 540], [900, 500], [420, 780], [360, 640]]) {
  await page.setViewportSize({ width: w, height: h });
  const r = await page.evaluate(() => {
    const out = { ms: 0, wo: '', ende: [], n: [] }, LAST = 5000;
    // Ein Stempel samt Drehung und Größe: Punkte darauf, und ob ein Punkt darauf liegt
    const box = (e) => {
      const m = new DOMMatrix(getComputedStyle(e).transform), back = m.inverse(), o = e.offsetParent.getBoundingClientRect(), W = e.offsetWidth / 2, H = e.offsetHeight / 2, x = o.left + e.offsetLeft + W, y = o.top + e.offsetTop + H;
      const at = (i, j) => { const q = m.transformPoint(new DOMPoint(i * W, j * H)); return [x + q.x, y + q.y]; };
      return { points: () => [-0.9, -0.6, -0.3, 0, 0.3, 0.6, 0.9].flatMap((i) => [-0.6, 0, 0.6].map((j) => at(i, j))), has: ([px, py]) => { const q = back.transformPoint(new DOMPoint(px - x, py - y)); return Math.abs(q.x) < W && Math.abs(q.y) < H; } };
    };
    for (const ids of [['kmh60', 'first', 'hops5', 'air3', 'double'], ['parcellast', 'back', 'triplemult', 'parcel10'], ['course', 'win', 'hook', 'clean', 'surf'], ['wall']]) {
      demo.show('game'); demo.bus.emit('match', { phase: 'play' }); for (const id of ids) demo.bus.emit('deed', { id, n: 5 }); demo.show('end');
      const all = [...document.querySelectorAll('.hu-frisch .hu-stempel')].filter((e) => !e.hidden), runs = all.map((e) => e.getAnimations()[0]), texts = [], tree = document.createTreeWalker(document.querySelector('.hu-ende'), NodeFilter.SHOW_TEXT), range = document.createRange(), scroll = document.querySelector('.hu-ende .hu-scroll').getBoundingClientRect();
      while (tree.nextNode()) {
        const n = tree.currentNode, up = n.parentElement; if (!n.data.trim() || up.closest('.hu-stempel')) continue;
        range.selectNodeContents(n);
        for (const q of range.getClientRects()) { const y = q.y + q.height / 2, c = q.height * 0.25; if (q.width && !(up.closest('.hu-scroll') && y > scroll.bottom)) texts.push([n.data.trim(), [0.02, 0.25, 0.5, 0.75, 0.98].flatMap((k) => [y - c, y, y + c].map((v) => [q.x + q.width * k, v]))]); }
      }
      runs.forEach((a) => { a.pause(); a.currentTime = LAST; });
      const lies = all.map((e) => [e.textContent, box(e).points()]), under = (e, i) => { const me = box(e); return [...texts, ...lies.slice(0, i)].filter(([, l]) => l.some(me.has)).map(([k]) => `${e.textContent} über ${k}`); };
      out.n.push(all.length); all.forEach((e, i) => out.ende.push(...under(e, i)));
      all.forEach((e, i) => { // Die nächsten sind noch nicht da, die davor liegen schon
        const time = {}, { delay, duration } = runs[i].effect.getTiming();
        for (let t = 0; t < duration; t += 5) { runs[i].currentTime = delay + t; if (getComputedStyle(e).opacity > 0.1) for (const k of under(e, i)) time[k] = (time[k] ?? 0) + 5; }
        runs[i].currentTime = LAST;
        for (const [k, v] of Object.entries(time)) if (v > out.ms) { out.ms = v; out.wo = k; }
      });
    }
    return out;
  });
  ok(`Stempel fallen in ${w}×${h} auf ihren Platz, ohne über die Nachbarn zu wischen`, r.ms <= 30 && !r.ende.length && r.n.every(Boolean), JSON.stringify(r));
}

/* Lieferschein: Was gerundet null ist, fehlt, zählt nicht als Bestwert und macht den nächsten nicht zum Rekord */
await page.setViewportSize({ width: 1280, height: 720 }); await page.evaluate(() => localStorage.clear()); await load('state=game&gl=0&freeze=1');
const sheet = (v) => page.evaluate((v) => { const me = demo.me; Object.assign(me, { top: v.top, best: v.streak }); Object.assign(me.stats, { chain: v.chain, walls: v.walls, air: v.air, surf: v.surf }); demo.show('pause'); demo.show('end'); return Object.fromEntries([...document.querySelectorAll('.hu-schein dl > div:not(.ganz)')].map((e) => [e.querySelector('dt').textContent, (e.querySelector('em') ? 'Rekord ' : '') + e.querySelector('dd').textContent])); }, v);
const none = await sheet({ top: 0.13, streak: 0, chain: 0, walls: 0, air: 0.049, surf: 0.0001 }), saved = await page.evaluate(() => JSON.parse(localStorage.getItem('hops.progress')).best);
ok('Lieferschein: Winzige Werte fehlen und sind kein Bestwert', Object.keys(none).length === 0 && !['speed', 'air', 'surf'].some((k) => saved[k]), JSON.stringify([none, saved]));
const some = await sheet({ top: 0.14, streak: 1, chain: 2, walls: 1, air: 0.051, surf: 1.26 });
ok('Der erste richtige Wert steht da und ist noch kein Rekord', Object.values(some).join() === '1 km/h,2,1,1,0,1 s,1,3 s', JSON.stringify(some));
const more1 = await sheet({ top: 9, streak: 3, chain: 2, walls: 1, air: 0.051, surf: 1.34 });
ok('Rekord heißt: mehr als da stand', more1.Spitze === 'Rekord 32 km/h' && more1['Kills am Stück'] === 'Rekord 3' && more1['Längster Flug'] === '0,1 s' && more1['Längster Surf'] === '1,3 s', JSON.stringify(more1));
await page.evaluate(() => localStorage.clear());

/* Endtafel: Die Knöpfe zünden erst, wenn 0,7 s lang keine Taste und keine Maustaste gedrückt war. Die Uhr stellt demo.step. */
await page.setViewportSize({ width: 1280, height: 720 });
const NORMAL = '&set={"difficulty":"normal"}', WON = 'case=win' + NORMAL, LOST = 'case=last' + NORMAL;
const step = (sec) => page.evaluate((s) => demo.step(s), sec), K = page.keyboard, Mo = page.mouse;
const reopen = () => page.evaluate(() => { demo.calls.length = 0; demo.show('pause'); demo.show('end'); return demo.step(0.05); });
const row = () => page.evaluate(() => { const l = [...document.querySelectorAll('.hu-ende .hu-reihe button')].filter((b) => b.getClientRects().length); return { names: l.map((b) => b.textContent).join(), ready: l.every((b) => b.getAttribute('aria-disabled') !== 'true'), paint: l.map((b) => getComputedStyle(b).backgroundColor).join(' '), focus: document.activeElement?.textContent ?? '' }; });
const started = async () => (await calls('onPlay')).length + (await calls('onLeave')).length;
const tap = async (key, sec) => { await K.down(key); await step(0.09); await K.up(key); await step(sec - 0.09); };
await load(WON + '&gl=0'); await reopen(); let b1 = await row();
ok('Gleich nach dem Rundenende sind die Knöpfe noch nicht scharf', !b1.ready && b1.focus !== 'Nochmal' && b1.names.startsWith('Nochmal'), JSON.stringify(b1));
for (const beat of [0.42, 0.55, 0.7]) { await reopen(); for (let i = 0; i < 9; i++) await tap('Space', beat); ok(`Wer alle ${beat} s weiterhüpft, startet nichts`, await started() === 0 && !(await row()).ready && await page.evaluate(() => demo.state()) === 'end', String(await started())); }
await reopen(); await tap('Space', 0.64); const almost = await row(); await step(0.2); let b2 = await row();
ok('Nach 0,7 ruhigen Sekunden springen sie an, und Nochmal hat den Fokus', !almost.ready && b2.ready && b2.focus === 'Nochmal' && b2.paint !== b1.paint && await started() === 0, `${b1.paint} | ${b2.paint}`);
await tap('Space', 0.2); ok('Dann startet die Leertaste die nächste Runde', (await calls('onPlay')).length === 1);
await reopen(); for (let i = 0; i < 6 && (await row()).focus !== 'Menü'; i++) await tap('Tab', 0.15); await step(0.8); const stay = await row(); await tap('Enter', 0.1);
ok('Wer schon vorher mit Tab auf Menü steht, bleibt dort', stay.ready && stay.focus === 'Menü' && (await calls('onLeave')).length === 1 && (await calls('onPlay')).length === 0, JSON.stringify(stay));
// Gehalten ist gedrückt, auch wenn die Taste schon vor der Endtafel unten war und keine Wiederholungen kommen
await load(WON + '&gl=0'); await page.evaluate(() => demo.show('pause')); await K.down('KeyW'); await reopen(); await step(1.6); const heldW = await row(); await K.up('KeyW'); await step(0.4); const freed = await row(); await step(0.4);
ok('Eine gehaltene Taste zählt als gedrückt, auch von vorher', !heldW.ready && !freed.ready && (await row()).ready);
await reopen(); for (let i = 0; i < 40; i++) { await K.down('Space'); await step(0.05); } const repeats = await row(); await K.up('Space'); await step(0.3);
ok('Wiederholungen auch, und Loslassen startet nichts', !repeats.ready && !(await row()).ready && await started() === 0);
// Steckt eine Taste fest (macOS verschluckt neben Cmd das Loslassen), geht es irgendwann trotzdem. Dann darf das Loslassen nichts auslösen.
await reopen(); await K.down('Space'); await step(6); const stuck = await row(); await K.down('Space'); await K.up('Space'); await step(0.1); const after = await started(); await tap('Space', 0.2);
ok('Über das Scharfwerden hinweg gehalten: Loslassen löst nichts aus, neu drücken schon', stuck.ready && after === 0 && await started() === 1, `${stuck.ready} ${after} ${await started()}`);
await load(WON + '&gl=0'); await reopen(); await K.down('Enter'); await step(6); for (let i = 0; i < 3; i++) await K.down('Enter'); const enter = await started(); await K.up('Enter');
ok('Eingabetaste genauso', enter === 0 && await started() === 0, String(enter));
await load(WON + '&gl=0');
for (const name of ['Nochmal', 'Menü', 'Härter', 'Weiter']) {
  await reopen(); const q = await page.locator('.hu-ende button', { hasText: name }).boundingBox(); await Mo.move(q.x + q.width / 2, q.y + q.height / 2);
  for (let i = 0; i < 8; i++) { await Mo.down(); await step(0.08); await Mo.up(); await step(0.3); }
  ok(`Wer auf „${name}“ weiterschießt, löst nichts aus`, await started() === 0 && !(await row()).ready);
}
await Mo.down(); await step(2); const pressed = await row(); await Mo.up(); await step(0.4); const loose = await row(); for (let i = 0; i < 6; i++) { await Mo.move(300 + i * 9, 80); await step(0.06); }
ok('Eine gehaltene Maustaste zählt als gedrückt, Mausbewegung nicht', !pressed.ready && !loose.ready && (await row()).ready && await started() === 0);
await page.locator('.hu-ende button', { hasText: 'Menü' }).click(); ok('Scharf führt Menü ins Menü', (await calls('onLeave')).length === 1);

/* Endtafel: wer gewinnt, bekommt die nächste Stufe angeboten, wer Letzter wird, die davor */
const names = async (query) => { await load(query + '&gl=0'); return (await row()).names; };
let offer = await names(WON); await page.locator('.hu-ende button', { hasText: 'Härter' }).click(); let next = (await calls('onPlay')).at(-1);
ok('Erster: ein Knopf für die nächste Stufe, der sie einstellt und gleich startet', offer === 'Nochmal,Weiter: Freibad,Härter: Schwitzer,Menü' && next?.difficulty === 'schwitzer' && await S('difficulty') === 'schwitzer' && await page.evaluate(() => demo.calls.some((c) => c[0] === 'onSettings' && c[2] === 'difficulty')), `${offer} ${next?.difficulty}`);
await page.waitForTimeout(100); await step(0.5); ok('und gemerkt bleibt', await page.evaluate(() => JSON.parse(localStorage.getItem('hops.settings')).difficulty) === 'schwitzer'); await page.evaluate(() => localStorage.clear());
offer = await names(LOST); await page.locator('.hu-ende button', { hasText: 'Leichter' }).click(); next = (await calls('onPlay')).at(-1);
ok('Letzter: ein Knopf für die Stufe davor', offer === 'Nochmal,Weiter: Freibad,Leichter: Chillig,Menü' && next?.difficulty === 'chillig' && await S('difficulty') === 'chillig', `${offer} ${next?.difficulty}`); await page.evaluate(() => localStorage.clear());
offer = await names('case=lose&set={"map":"kranplatz","difficulty":"chillig"}'); await page.locator('.hu-ende button', { hasText: 'Zur Fahrschule' }).click(); next = (await calls('onPlay')).at(-1); await page.evaluate(() => demo.show('menu')); // nur geliehen: zurück im Menü gilt wieder die eigene Karte
ok('Letzter auf Chillig: Leichter geht nicht, also ab in die Fahrschule. Gewählt bleibt die eigene Karte', offer === 'Nochmal,Weiter: Freibad,Zur Fahrschule,Menü' && next?.map === 'fahrschule' && next.mode === 'solo' && await S('map') === 'kranplatz' && await S('difficulty') === 'chillig', `${offer} ${JSON.stringify(next)}`);
await page.evaluate(() => localStorage.setItem('hops.progress', '{"times":{"fahrschule":70}}')); offer = await names('case=lose&set={"map":"kranplatz","difficulty":"chillig"}'); ok('Wer sie schon geschafft hat, sieht den Knopf nicht', !offer.includes('Fahrschule'), offer); await page.evaluate(() => localStorage.clear());
for (const [why, query] of [['mittendrin', 'case=lose' + NORMAL], ['über Gottlos', 'case=win&set={"difficulty":"gottlos"}'], ['unter Chillig', 'case=last&set={"difficulty":"chillig"}'], ['ohne Bots', WON + '&bots=0'], ['online', 'state=end&case=online,win' + NORMAL]]) { offer = await names(query); ok(`Kein Knopf für eine andere Stufe: ${why}`, !/Härter|Leichter/.test(offer) && offer.includes('Menü'), offer); }

// Online geht es von allein weiter, und die Endtafel sagt, wann
{
const soon = page.locator('.hu-ende .hu-reihe'), rest = async () => (await soon.innerText()).replace(/\s*\n\s*/g, ' | ');
await load('state=end&case=online,win&gl=0' + NORMAL); const left = await page.evaluate(() => 14 - (demo.game.time - demo.game.match.endT)), at1 = await rest(); await step(3); const at2 = await rest(); await step(left - 3.5); const at3 = await rest(); await step(4); const at4 = await rest();
ok('Endtafel online: Statt „Nochmal“ steht da, wann die nächste Runde anfängt', at1 === `Nächste Runde in ${Math.ceil(left)} s | Menü` && at2 === `Nächste Runde in ${Math.ceil(left - 3)} s | Menü` && at3 === 'Gleich geht es weiter | Menü' && at4 === at3, [left.toFixed(2), at1, at2, at3, at4].join(' / '));
ok('Das ist nur Text: Die Knöpfe werden trotzdem scharf, und Tab findet nur sie', (await row()).ready && await page.locator('.hu-gleich').evaluate((e) => !e.hasAttribute('aria-disabled') && e.tabIndex < 0));
await load('state=end&case=online,win&gl=0' + NORMAL); const lag = [await rest()]; await page.evaluate(() => { demo.game.time -= 5; return demo.step(0.05); }); lag.push(await rest()); ok('Es zählt die echte Uhr, die Spielzeit bleibt bei Rucklern und beim Aufnehmen zurück', lag[0] === lag[1], lag.join(' / '));
await load('case=online&gl=0'); await page.evaluate(() => { demo.show('end'); return demo.step(0.1); }); ok('Weiß er die Zeit nicht, steht keine da', await rest() === 'Gleich geht es weiter | Menü', await rest());
await load('state=menu&gl=0'); const over = (enter) => page.evaluate(async (enter) => { const { game, bus } = demo; demo.net({ state: enter ? 'ready' : 'online' }); if (!enter) { game.match.phase = 'play'; demo.show('game'); } await demo.step(0.1); game.match.phase = 'end'; demo.net(); await demo.step(0.1); bus.emit('match', { phase: 'end', left: 0 }); demo.show('end'); await demo.step(0.1); }, enter);
await over(true); const late = await rest(); await over(false); const next1 = await rest(); ok('Wer erst nach dem Ende dazukommt, liest keine falsche Zeit, in der Runde danach stimmt sie wieder', late === 'Gleich geht es weiter | Menü' && next1 === 'Nächste Runde in 14 s | Menü', `${late} / ${next1}`);
for (const [w, h] of [[1280, 720], [900, 500], [420, 780], [360, 640]]) {
  await page.setViewportSize({ width: w, height: h }); await load('state=end&case=online,win,clip&gl=0' + NORMAL);
  const r = await page.evaluate(() => { const box = document.querySelector('.hu-ende').getBoundingClientRect(), l = [...document.querySelectorAll('.hu-ende .hu-reihe > *')].filter((e) => e.getClientRects().length), q = l.map((e) => e.getBoundingClientRect()); return { n: l.map((e) => e.textContent).join(), in: q.every((r) => r.left >= box.left - 1 && r.right <= box.right + 1 && r.bottom <= innerHeight + 1 && r.top >= 0), cut: l.some((e) => e.scrollWidth > e.clientWidth + 1), rows: new Set(q.map((r) => Math.round(r.top + r.height / 2))).size, least: Math.min(...l.map((e) => parseFloat(getComputedStyle(e).fontSize))), high: new Set(q.map((r) => Math.round(r.height))).size }; });
  ok(`Endtafel online in ${w}×${h}: alles drin, nichts abgeschnitten`, r.in && !r.cut && r.rows <= 2 && r.least >= 12 && r.high === 1 && /^Nächste Runde in \d+ s,Clip speichern,Menü$/.test(r.n), JSON.stringify(r));
}
await page.setViewportSize({ width: 1280, height: 720 }); offer = await names(WON); ok('Gegen Bots steht dort weiter Nochmal', !await page.locator('.hu-gleich').isVisible() && offer.startsWith('Nochmal'), offer);
}

/* Der eigene Name auf dem Lieferschein: gleich zu ändern, gemeldet wird er erst, wenn er fertig ist */
{
const field = page.locator('.hu-ende').getByLabel('Dein Name', { exact: true }), roll = page.locator('.hu-ende').getByLabel('Zufälligen Namen würfeln'), mine = page.locator('.hu-ende tr.ich .hu-wer span');
const told = async () => (await page.evaluate(() => demo.calls.filter((c) => c[0] === 'onSettings' && c[2] === 'name').length)), inField = () => field.evaluate((e) => document.activeElement === e);
const fresh = async (sec = 0.6) => { await reopen(); await step(sec); }, hit = async (l) => { const q = await l.boundingBox(); await Mo.move(q.x + q.width / 2, q.y + q.height / 2); await Mo.down(); await Mo.up(); };
await load(WON + '&gl=0'); await reopen(); await K.down('KeyX'); await step(0.3); await K.up('KeyX'); await step(0.25); await hit(field);
ok('Endtafel: Der eigene Name steht auf dem Lieferschein und ist sofort zu ändern, auch wenn die Knöpfe noch warten', await field.inputValue() === await mine.textContent() && await inField(), await field.inputValue());
await K.press('Control+a'); await K.type('Hanna'); const typing = [await told(), await S('name')]; await K.press('Enter'); await step(0.1);
ok('Gemeldet wird erst der fertige Name, und zwar einmal', typing[0] === 0 && typing[1] !== 'Hanna' && await told() === 1 && await S('name') === 'Hanna' && !await inField(), JSON.stringify([typing, await told(), await S('name')]));
ok('In der Tabelle steht er sofort, und gestartet ist nichts', await mine.textContent() === 'Hanna' && await started() === 0 && await page.evaluate(() => demo.state()) === 'end', await mine.textContent());
ok('Danach steht der Fokus auf Nochmal', (await row()).focus === 'Nochmal'); await K.press('Enter'); ok('Noch mal Eingabe startet die Runde mit dem neuen Namen', (await calls('onPlay'))[0]?.name === 'Hanna');
await fresh(); await hit(field); await K.press('Control+a'); await K.type('Ralle'); await K.down('Enter'); await step(0.6); for (let i = 0; i < 4; i++) { await K.down('Enter'); await step(0.05); } const pressing = await started(); await K.up('Enter'); await step(0.1); ok('Wer die Eingabetaste festhält, startet damit nichts', pressing === 0 && await started() === 0 && await S('name') === 'Ralle');
await fresh(); await hit(field); await K.press('Control+a'); await K.type('Kalle'); await hit(page.locator('.hu-ende h1')); await step(0.1); ok('Woanders hinklicken reicht auch', await told() === 1 && await mine.textContent() === 'Kalle' && !await inField());
await fresh(); await hit(field); await hit(page.locator('.hu-ende h1')); ok('Ohne Änderung wird nichts gemeldet', await told() === 0);
await fresh(); await hit(field); await K.press('Control+a'); await K.type('Quatsch'); await K.press('Escape'); ok('Esc nimmt den alten Namen', await told() === 0 && await field.inputValue() === 'Kalle' && !await inField() && await page.evaluate(() => demo.state()) === 'end');
await fresh(); await hit(field); await K.press('Control+a'); await K.press('Delete'); await K.press('Enter'); ok('Leer bleibt es beim alten', await told() === 0 && await field.inputValue() === 'Kalle' && await S('name') === 'Kalle');
await fresh(); await hit(roll); await step(0.1); const rolled = await S('name'); ok('Der Würfel gibt einen anderen und meldet ihn gleich', await told() === 1 && rolled !== 'Kalle' && await mine.textContent() === rolled && await field.inputValue() === rolled, rolled);
await fresh(); await hit(field); await K.press('Control+a'); await K.type(' Wellen  Brecher'); await K.press('Enter'); await step(0.1); ok('Auch hier wird der Name sauber', await S('name') === 'Wellen Brecher' && await field.inputValue() === 'Wellen Brecher', await S('name'));
await fresh(); await hit(field); await K.press('Control+a'); await K.type('Flitzer'); const go = page.locator('.hu-ende button', { hasText: 'Nochmal' }); await hit(go); ok('Tippen und direkt auf Nochmal: ein Klick reicht', (await calls('onPlay'))[0]?.name === 'Flitzer', JSON.stringify(await calls('onPlay')));
await load(WON + '&gl=0'); await fresh(); await hit(mine); ok('Ein Klick auf den eigenen Namen in der Tabelle führt auch dorthin', await inField());
// Wer noch spielt, tippt nicht aus Versehen los
await reopen(); await step(0.1); await hit(field); const rash = await inField(); await reopen(); await step(0.1); await hit(roll); ok('Gleich beim Aufgehen zählt noch kein Klick', !rash && await told() === 0);
await fresh(); await K.down('KeyW'); await step(0.1); await hit(field); const run = await inField(); await K.up('KeyW'); await step(0.1); await hit(field); ok('Auch nicht, solange noch eine Taste gedrückt ist', !run && await inField());
await fresh(0.3); await K.press('Tab'); const early = await inField(); ok('Tab aus dem Spiel heraus landet nicht im Namen', !early, JSON.stringify(await at()));
await fresh(); await hit(field); const was = await field.inputValue(); await page.evaluate(() => { const e = document.activeElement; for (let i = 0; i < 3; i++) if (e.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', repeat: true, bubbles: true, cancelable: true }))) e.value += 'w'; }); ok('Wiederholungen einer Taste von vorher schreiben nichts hinein', await field.inputValue() === was);
// Die nächste Runde fängt an, während jemand tippt
await fresh(); await hit(field); await K.press('Control+a'); await K.type('Mitten dr'); await page.evaluate(() => demo.show('game')); const after = [await told(), await S('name'), await inField()]; await K.type('wasd'); ok('Fängt die nächste Runde an, gilt, was dasteht, und WASD landet nicht mehr im Feld', after[0] === 1 && after[1] === 'Mitten dr' && !after[2] && await S('name') === 'Mitten dr', after.join());
// Online sagt der Raum, wie jemand heißt
await load('state=end&case=online,win&gl=0' + NORMAL); const all = () => page.locator('.hu-ende tbody .hu-wer span').allTextContents(), old = await all(); await step(0.6);
await page.evaluate(() => { demo.calls.length = 0; demo.rename(demo.foes()[1], 'Hanna'); return demo.step(0.1); }); const one = await all(); ok('Online: Ändert ein anderer seinen Namen, steht er gleich in der Tabelle, und sonst bleibt alles', one.length === old.length && one.filter((n, i) => n !== old[i]).join() === 'Hanna', one.join());
await hit(field); await K.press('Control+a'); await K.type('Hanna'); await K.press('Enter'); await page.waitForTimeout(80); await step(0.1); ok('Gibt es ihn schon, steht überall der mit der Zahl', await mine.textContent() === 'Hanna 2' && await field.inputValue() === 'Hanna 2' && await told() === 1, `${await mine.textContent()} ${await field.inputValue()}`);
await hit(field); await hit(page.locator('.hu-ende h1')); ok('und einmal hinein und wieder heraus meldet ihn nicht noch mal', await told() === 1 && await S('name') === 'Hanna');
await hit(field); await K.press('Control+a'); await K.type('Halb'); await page.evaluate(() => { demo.rename(demo.foes()[2], 'Neuer'); return demo.step(0.1); }); ok('Wer gerade tippt, wird davon nicht gestört', await field.inputValue() === 'Halb' && await inField() && (await all()).includes('Neuer'));
await page.evaluate(() => { const f = demo.foes()[3]; f.name = '<img src=x onerror=alert(1)>'; demo.bus.emit('rename', { id: f.id, name: f.name, was: '' }); demo.bus.emit('rename', { id: 'weg', name: 'x', was: '' }); }); ok('Fremde Namen bleiben Text', await page.locator('.hu-ende tbody img').count() === 0 && (await all()).includes('<img src=x onerror=alert(1)>'));
// In jedem Fenster ganz zu sehen und zu treffen
for (const [w, h] of [[1600, 900], [1280, 720], [900, 500], [640, 360], [620, 900], [420, 780], [360, 640]]) for (const query of ['case=deeds,photo,clip', 'state=end&case=full', 'state=end&case=online,win,clip']) {
  await page.setViewportSize({ width: w, height: h }); await load(query + '&gl=0&set={"name":"WWWWWWWWWWWWWWWW","difficulty":"normal"}');
  const r = await page.evaluate(() => {
    const e = document.querySelector('.hu-ende input'), d = document.querySelector('.hu-ende .hu-dice'), paper = document.querySelector('.hu-schein').getBoundingClientRect(), R = (x) => x.getBoundingClientRect(), a = R(e), b = R(d), top = (q) => { const x = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); return x === e || d.contains(x); };
    return { in: [a, b].every((q) => q.left >= paper.left && q.right <= paper.right && q.top >= paper.top && q.bottom <= paper.bottom && q.top >= 0 && q.bottom <= innerHeight), free: top(a) && top(b) && a.right <= b.left, font: parseFloat(getComputedStyle(e).fontSize), high: Math.round(a.height), wide: Math.round(a.width), rows: Math.round((R(document.querySelector('.hu-ende .hu-scroll')).height - document.querySelector('.hu-ende thead').offsetHeight) / R(document.querySelector('.hu-ende tbody tr')).height * 10) / 10, page: R(document.querySelector('.hu-ende')).bottom <= innerHeight && R(document.querySelector('.hu-ende h1')).top >= 0 };
  });
  ok(`Namensfeld in ${w}×${h}, ${query}`, r.in && r.free && r.font >= 13 && r.high >= 22 && r.wide >= 110 && r.rows >= (h < 400 ? 1.2 : 1.9) && r.page, JSON.stringify(r));
}
await page.setViewportSize({ width: 1280, height: 720 });
}

// Wer gegen Bots gespielt hat, bleibt dort, auch wenn Online erst während der Runde dazugekommen ist und noch gewählt war
for (const name of ['Nochmal', 'Weiter', 'Härter']) {
  await names('case=win&set={"mode":"online","difficulty":"normal"}'); await page.evaluate(() => { demo.net({ state: 'ready', direct: true }); return demo.step(0.1); }); await page.locator('.hu-ende button', { hasText: name }).click(); next = (await calls('onPlay')).at(-1);
  ok(`„${name}“ macht aus einer Runde gegen Bots keine Online-Runde`, next?.mode === 'solo' && next.room === '' && await S('mode') === 'online', JSON.stringify(next)); await page.evaluate(() => localStorage.clear());
}

/* Endtafel: „Weiter“ wechselt die Karte, dieselbe Spielart, dieselben Bots. Zuerst kommt, was man noch nie gestartet hat, sonst reihum. */
{
await page.evaluate(() => localStorage.setItem('hops.progress', '{"played":{"maps":{"kranplatz":true,"freibad":true,"kuehlhaus":true},"rules":{"ffa":true}}}'));
offer = await names('case=lose&bots=5&set={"map":"kranplatz","rules":"paket","bots":5}'); await page.locator('.hu-ende button', { hasText: 'Weiter' }).click(); next = (await calls('onPlay')).at(-1);
ok('Weiter startet die nächste ungespielte Karte mit allem anderen wie eben', offer === 'Nochmal,Weiter: Trockendock,Zur Fahrschule,Menü' && [next?.map, next?.rules, next?.bots, next?.difficulty, next?.mode].join() === 'trockendock,paket,5,chillig,solo' && await S('map') === 'trockendock' && await page.evaluate(() => demo.state()) === 'game' && await page.evaluate(() => demo.calls.some((c) => c[0] === 'onSettings' && c[2] === 'map')), `${offer} ${JSON.stringify(next)}`);
await page.waitForTimeout(100); await step(0.5); await page.evaluate(() => demo.show('menu')); ok('und bleibt gewählt', await page.evaluate(() => JSON.parse(localStorage.getItem('hops.settings')).map) === 'trockendock' && await S('map') === 'trockendock' && await shows('Trockendock'));
const nextOn = async (map, known = [], query = 'case=win') => { await page.evaluate((l) => localStorage.setItem('hops.progress', JSON.stringify({ played: { maps: Object.fromEntries(l.map((id) => [id, true])), rules: {} } })), known); return (await names(`${query}&set={"map":"${map}"}`)).match(/Weiter: ([^,]+)/)?.[1] ?? 'nichts'; };
const FIGHTS = ['kranplatz', 'freibad', 'trockendock', 'kuehlhaus', 'fischmarkt', 'gipfel', 'bahnhof', 'nacht'], turns = [];
for (const [map, known] of [['kranplatz', []], ['bahnhof', []], ['nacht', []], ['kranplatz', FIGHTS], ['nacht', FIGHTS], ['bahnhof', ['kranplatz', 'nacht']]]) turns.push(await nextOn(map, known));
ok('Reihum, hinter der letzten kommt die erste, und was man schon kennt, wird übersprungen', turns.join() === 'Freibad,Kranplatz bei Nacht,Kranplatz,Freibad,Kranplatz,Freibad', turns.join());
const nowhere = []; for (const [map, query] of [['kaikante', 'case=win'], ['fahrschule', 'case=win'], ['kranplatz', 'case=win&karten=1,2,1'], ['kranplatz', 'case=win&bots=0'], ['kranplatz', 'case=online,win&state=end']]) nowhere.push(await nextOn(map, [], query));
ok('Nicht auf Kursen, nicht ohne zweite Kampf-Karte, nicht ohne Bots und nicht online', nowhere.join() === 'nichts,nichts,nichts,nichts,nichts', nowhere.join()); await page.evaluate(() => localStorage.clear());

// Alle Knöpfe auf einmal, mit den längsten Texten: höchstens zwei Reihen, schmal drei, nichts abgeschnitten. Die Tafel lässt den Siegern ihren Platz.
const bar = () => page.evaluate(() => { const box = document.querySelector('.hu-ende').getBoundingClientRect(), l = [...document.querySelectorAll('.hu-ende .hu-reihe button')].filter((b) => b.getClientRects().length), q = l.map((b) => b.getBoundingClientRect()), F = demo.ui.free; return { n: l.length, rows: new Set(q.map((r) => Math.round(r.top))).size, in: q.every((r) => r.left >= box.left - 1 && r.right <= box.right + 1 && r.bottom <= innerHeight), cut: l.filter((b) => b.scrollWidth > b.clientWidth + 1).length, high: [...new Set(q.map((r) => Math.round(r.height)))].join(), least: Math.min(...l.map((b) => parseFloat(getComputedStyle(b).fontSize))), free: [F.w / innerWidth, F.h / innerHeight].map((v) => Math.round(v * 100)).join('×') }; });
const everywhere = async (what, test) => { for (const [w, h] of [[1600, 900], [1280, 720], [900, 500], [620, 900], [480, 700], [420, 780], [360, 640]]) { await page.setViewportSize({ width: w, height: h }); await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))); const r = await bar(); ok(`${what} in ${w}×${h}`, r.in && !r.cut && !r.high.includes(',') && r.least >= 12 && Number(r.free.split('×')[w > h ? 0 : 1]) >= (w > h ? 45 : 32) && test(r, w > h), JSON.stringify(r)); } };
await names('case=last,clip&set={"difficulty":"gottlos","map":"bahnhof"}'); await page.evaluate(() => { demo.clip = 'sichert'; }); await everywhere('Fünf Knöpfe mit langen Texten', (r, wide) => r.n === 5 && r.rows <= (wide ? 2 : 3));
await names('case=win,clip&set={"difficulty":"normal","map":"bahnhof"}'); await everywhere('Fünf Knöpfe', (r) => r.n === 5 && r.rows <= 2);
await names(WON + '&karten=1,1,1'); await everywhere('Drei Knöpfe in einer Reihe', (r) => r.n === 3 && r.rows === 1);
await page.setViewportSize({ width: 1280, height: 720 });
}

/* Wenig Leben: Der rote Rand muss vor rotem Container und hellem Beton auffallen, ohne die Mitte zu bedecken. Gemessen wie im Auge: Farbabstand in Lab. */
await page.setViewportSize({ width: 1280, height: 720 });
const paintBack = (c) => page.evaluate((c) => { document.body.style.background = c; for (const e of document.querySelectorAll('#view, #still')) e.style.display = 'none'; }, c);
const png = async (rim) => { await page.evaluate((v) => { for (const e of document.querySelectorAll('.hu-game > *')) if (!e.classList.contains('hu-rand')) e.style.setProperty('display', 'none', 'important'); else if (v) e.style.removeProperty('display'); else e.style.setProperty('display', 'none', 'important'); }, rim); return (await page.screenshot()).toString('base64'); };
const compare = async () => { const a = await png(false), b = await png(true); return page.evaluate(async ([a, b]) => {
  const px = async (u) => { const i = new Image(); i.src = 'data:image/png;base64,' + u; await i.decode(); const c = new OffscreenCanvas(160, 90), x = c.getContext('2d'); x.drawImage(i, 0, 0, 160, 90); return x.getImageData(0, 0, 160, 90).data; };
  const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4), f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const lab = (d, i) => { const [r, g, b] = [d[i], d[i + 1], d[i + 2]].map(lin), X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883); return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]; };
  const A = await px(a), B = await px(b), d = Array.from({ length: 14400 }, (_, i) => Math.hypot(...lab(A, i * 4).map((v, k) => v - lab(B, i * 4)[k])));
  const mid = d.filter((_, i) => Math.abs(i % 160 - 79.5) < 48 && Math.abs(Math.floor(i / 160) - 44.5) < 27);
  return { area: Math.round(d.filter((v) => v > 10).length / 144), max: Math.round(Math.max(...d)), mid: Math.round(Math.max(...mid)) };
}, [a, b]); };
const RED = '#c93a22', PALE = '#d8d2c4';
await load('case=low&gl=0');
for (const [what, c, least] of [['rotem Container', RED, 18], ['hellem Beton', PALE, 28]]) { await paintBack(c); const r = await compare(); ok(`Wenig Leben fällt vor ${what} auf, die Mitte bleibt frei`, r.area >= least && r.area <= 45 && r.max >= 30 && r.mid <= 5, JSON.stringify(r)); }
const beat = () => page.evaluate(() => [...document.querySelectorAll('.hu-rand')].filter((e) => getComputedStyle(e).visibility === 'visible').flatMap((e) => e.getAnimations().map((a) => a.effect.getComputedTiming())).filter((t) => t.iterations === Infinity).map((t) => t.duration));
let pulse = await beat(); ok('Der Rand pulsiert langsam', pulse.length === 1 && pulse[0] >= 800 && pulse[0] <= 1500, pulse.join());
await page.evaluate(() => { demo.me.hp = 31; return demo.step(1); }); await paintBack(PALE); let calm = await compare(); ok('Über 30 Leben ist er weg', calm.area === 0 && !(await beat()).length, JSON.stringify(calm));
await page.evaluate(() => { demo.me.hp = 30; return demo.step(0.4); }); calm = await compare(); ok('Genau 30 zählt schon', calm.area >= 22, JSON.stringify(calm));
await page.evaluate(() => { demo.settings.flashes = false; demo.me.hp = 20; return demo.step(0.4); }); calm = await compare(); ok('Ohne rote Blitze bleibt ein ruhiger, schwächerer Rand', calm.area >= 8 && calm.max >= 15 && calm.max < 40 && !(await beat()).length, JSON.stringify(calm));
await page.emulateMedia({ reducedMotion: 'reduce' }); await load('case=low&gl=0'); await paintBack(PALE); calm = await compare(); ok('Weniger Bewegung: der Rand steht still', calm.area >= 22 && !(await beat()).length, JSON.stringify(calm)); await page.emulateMedia({ reducedMotion: 'no-preference' });

/* Leben nach einem Kill */
const plus = () => page.evaluate(() => { const e = document.querySelector('.hu-heil'); if (!e || getComputedStyle(e).visibility !== 'visible' || +getComputedStyle(e).opacity < 0.5) return ''; const n = document.querySelector('.hu-hp .hu-z b').getBoundingClientRect(), r = e.getBoundingClientRect(); return `${e.textContent}${r.left >= n.right - 1 && r.left < n.right + 40 && r.top < n.bottom && r.bottom > n.top ? '' : ' daneben'}`; });
const life = (hp, sec = 0.05) => page.evaluate(([v, s]) => { demo.me.hp = v; return demo.step(s); }, [hp, sec]);
await load('case=heal&gl=0'); ok('Ein Kill mit 45 Leben zeigt +30 an der Lebenszahl', await plus() === '+30', await plus());
await step(1.6); ok('und verschwindet wieder', await plus() === '', await plus());
await life(85.4); await step(0.3); await page.evaluate(() => { demo.game.die(demo.foes()[1], 'me', 0, false); return demo.step(0.2); }); ok('Mit 85 Leben sind es nur +14, der echte Wert', await plus() === '+14' && await page.evaluate(() => demo.me.hp) === 100, await plus()); await step(1.6);
await life(40); await step(0.3); await page.evaluate(() => { for (let i = 0; i < 90; i++) { demo.me.hp = Math.min(100, demo.me.hp + 24 / 60); demo.step(1 / 60); } }); ok('Die langsame Heilung zeigt nichts', await plus() === '' && await page.evaluate(() => demo.me.hp) > 70, await plus());
await page.evaluate(() => { demo.me.hp = 12; demo.step(0.1); demo.game.die(demo.me, 'b1', 0, false); demo.step(0.2); demo.game.spawn(demo.me); demo.show('game'); return demo.step(0.2); }); ok('Beim Spawn auch nicht', await plus() === '' && await page.evaluate(() => demo.me.hp) === 100, await plus());

/* Tempo: Die Zahl neben dem Tempo sagt selbst, dass sie vom letzten Hop kommt. Sie bleibt über dem Goldbalken, die Anzeige wird also nicht breiter. */
const hop = (gain, speed) => page.evaluate(([gain, v]) => {
  if (gain) { const s = demo.me.s, k = v / Math.hypot(s.vx, s.vz); s.vx *= k; s.vz *= k; demo.bus.emit('hop', { id: 'me', gain, speed: v, sync: 0.7, chain: s.chain }); demo.step(0.1); }
  const q = (s) => document.querySelector(s).getBoundingClientRect(), g = document.querySelector('.hu-plus'), r = document.createRange(); r.selectNodeContents(g);
  const p = r.getBoundingClientRect(), k = q('.hu-kmh'), c = q('.hu-kette'), n = q('.hu-zahlen');
  return { text: g.innerText.replace(/\s+/g, ' ').trim(), on: +getComputedStyle(g).opacity > 0.5, room: Math.round(q('.hu-schwung').right - p.right), left: Math.round(p.left - n.right), free: p.bottom <= k.top + 1 && c.bottom <= p.top + 2 };
}, [gain, speed]);
for (const [w, h] of [[1600, 900], [1280, 720], [620, 900], [420, 780], [900, 500]]) {
  await page.setViewportSize({ width: w, height: h }); await load('case=chain&gl=0');
  const a = await hop(), b = await hop(3.4, 29), c = await hop(-4, 28), all = [a, b, c];
  ok(`Neben dem Tempo steht, was der Hop gebracht hat, in ${w}×${h}`, all.map((x) => x.text).join() === 'Hop +3,Hop +12,Hop −14' && all.every((x) => x.on && x.free && x.room >= 0 && x.left === a.left), all.map((x) => JSON.stringify(x)).join(' '));
}

/* Rohrzange: In Leiste, Killfeed und Todeskarte liegt sie quer wie ihr gezeichneter Umriss, sonst erkennt sie keiner */
const shape = (sel) => page.evaluate(async (sel) => {
  const e = document.querySelector(sel); if (!e) return null;
  const q = e.getBoundingClientRect(), i = new Image(); i.src = getComputedStyle(e).maskImage.slice(5, -2); await i.decode();
  const k = Math.min(q.width / i.naturalWidth, q.height / i.naturalHeight), w = Math.round(i.naturalWidth * k * 4), h = Math.round(i.naturalHeight * k * 4), c = new OffscreenCanvas(w, h), x = c.getContext('2d'); x.drawImage(i, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, X = [], Y = []; for (let n = 0; n < w * h; n++) if (d[n * 4 + 3] > 90) { X.push(n % w); Y.push(Math.floor(n / w)); }
  return { wide: Math.round((Math.max(...X) - Math.min(...X)) / 4), high: Math.round((Math.max(...Y) - Math.min(...Y)) / 4), of: Math.round(q.width) };
}, sel);
await page.setViewportSize({ width: 1600, height: 900 }); await load('case=melee&gl=0');
await page.evaluate(() => { demo.show('menu'); return demo.step(1.2); }); await page.waitForFunction(() => document.querySelector('.hu').style.getPropertyValue('--g0').startsWith('url(data:image/png') || document.querySelector('.hu').style.getPropertyValue('--g0').startsWith('url("data:image/png'), null, { timeout: 20000 }).catch(() => {}); await page.waitForTimeout(600);
await page.evaluate(() => { demo.show('game'); demo.game.die(demo.me, 'b1', 4, false); return demo.step(0.4); });
for (const [where, sel] of [['Leiste', '.hu-slot:nth-child(5) .hu-gun'], ['Killfeed', '.hu-kill .hu-gun'], ['Todeskarte', '.hu-tot .hu-gun']]) { const r = await shape(sel); ok(`Rohrzange quer: ${where}`, !!r && r.wide > r.high * 2 && r.wide > r.of * 0.75, JSON.stringify(r)); }
ok('Die Schusswaffen zeigen weiter ihr echtes Modell', /^url\("?data:image\/png/.test(await page.evaluate(() => document.querySelector('.hu').style.getPropertyValue('--g0'))));
// Das Menü steht vor der Welt. Wer da gleich klickt, ist im Spiel, bevor die Umrisse in Ruhe entstehen konnten, und hätte sonst die ganze Runde nur die gezeichneten.
await load('state=game&gl=0'); const real = await page.waitForFunction(() => [0, 1, 2, 3].every((i) => /^url\("?data:image\/png/.test(document.querySelector('.hu').style.getPropertyValue('--g' + i))), null, { timeout: 4000 }).then(() => true, () => false);
ok('Auch wer sofort losspielt, sieht im HUD die echten Umrisse', real);

/* Blitzerfoto auf der Endtafel */
const shot = page.locator('.hu-layer.an .hu-blitz:visible');
// Farbe in der Mitte der Kopie, dazu die Aufschrift
const print = () => page.evaluate(() => { const e = document.querySelector('.hu-layer.an .hu-blitz:not([hidden])'); if (!e) return null; const c = e.querySelector('canvas'), q = c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data; return { text: e.innerText.replace(/\n+/g, ' | '), label: e.getAttribute('aria-label'), mid: q[0], alpha: q[3], mine: e.classList.contains('ich') }; });
// Ein einfarbiges Bild als Foto hereinreichen, k ändert einzelne Angaben
const give = (k, grey = 90) => page.evaluate(([k, grey]) => { const c = document.createElement('canvas'); c.width = 320; c.height = 180; const x = c.getContext('2d'); x.fillStyle = `rgb(${grey},${grey},${grey})`; x.fillRect(0, 0, 320, 180); demo.source = c; demo.photo = k && { canvas: c, kmh: 97.4, name: 'Kran-Kevin', ...k }; return demo.step(0.1); }, [k, grey]);
await page.setViewportSize({ width: 1280, height: 720 });
await load('case=photo&gl=0'); let foto = await print();
ok('Raser der Runde mit Tempo, Tempolimit und Name', !!foto && /raser der runde/i.test(foto.text) && foto.text.includes('Poller-Paula') && foto.text.includes('103 km/h') && foto.text.includes('erlaubt 50') && foto.label === 'Blitzerfoto: Poller-Paula mit 103 km/h, erlaubt sind 50' && !foto.mine, JSON.stringify(foto));
await load('case=myphoto&gl=0'); foto = await print();
ok('Bin ich der Raser, sieht man das', !!foto && foto.mine && foto.text.includes('WWWWWWWWWWWWWWWW'), JSON.stringify(foto));
await load('state=end&freeze=1&gl=0'); ok('Ohne Foto hängt da nichts', await shot.count() === 0 && await page.locator('.hu-layer.an .hu-ende').count() === 1);
await give({}); foto = await print();
ok('Ein spätes Foto erscheint, ohne Tempolimit steht der Ort da', !!foto && foto.text.includes('97 km/h') && !foto.text.includes('erlaubt') && foto.text.includes('Kranplatz') && foto.mid === 90 && foto.label === 'Blitzerfoto: Kran-Kevin mit 97 km/h', JSON.stringify(foto));
await page.evaluate(() => { demo.source.getContext('2d').clearRect(0, 0, 320, 180); return demo.step(0.1); }); foto = await print();
ok('Das übergebene canvas darf danach etwas anderes zeigen', foto?.mid === 90 && foto.alpha === 255, JSON.stringify(foto));
await page.evaluate(() => { const x = demo.source.getContext('2d'); x.fillStyle = 'rgb(200,200,200)'; x.fillRect(0, 0, 320, 180); Object.assign(demo.photo, { kmh: 131, name: 'Ebbe' }); return demo.step(0.1); }); foto = await print();
ok('Ein schnelleres Foto löst das alte ab', foto?.mid === 200 && foto.text.includes('131 km/h') && foto.text.includes('Ebbe') && !foto.text.includes('Kevin'), JSON.stringify(foto));
await give({ name: '<b>Böse</b>&lt;' }); ok('HTML im Namen bleibt Text', (await print())?.text.includes('<b>Böse</b>&lt;'), JSON.stringify(await print()));
await give(null); ok('Foto zurückgenommen', await shot.count() === 0);
for (const [what, bad] of [['Breite 0', () => { const c = document.createElement('canvas'); c.width = 0; return c; }], ['kein canvas', () => undefined], ['etwas anderes', () => ({ width: 5, height: 5 })]]) {
  await page.evaluate((make) => { demo.photo = { canvas: new Function(`return (${make})()`)(), kmh: 80, name: 'Ebbe' }; return demo.step(0.1); }, bad.toString());
  ok(`Kaputtes Foto (${what}): kein Foto, kein Fehler`, await shot.count() === 0 && !problems.length, problems[0] ?? '');
}
await give({}); await page.evaluate(() => { demo.photo = null; demo.ui.show('game'); demo.game.restart(60); demo.step(0.2); demo.ui.show('end'); return demo.step(0.2); });
ok('Nach der nächsten Runde hängt kein altes Foto', await shot.count() === 0 && await page.locator('.hu-layer.an .hu-ende').count() === 1);
// Ganz im Fenster, nichts verdeckt: keine Zelle mit Text, kein Knopf, nicht der Lieferschein, nicht die Überschrift. Neben der Tafel steht das Siegertreppchen
// mitten in der freien Fläche: Der Platz links vom Sieger und der Sieger selbst müssen frei bleiben, denn dort springt auch mal jemand hoch.
for (const [w, h] of [[1600, 900], [1280, 720], [1300, 900], [1040, 900], [620, 900], [420, 780], [900, 500]]) for (const name of ['photo', 'myphoto', 'photo,full,deeds']) {
  await page.setViewportSize({ width: w, height: h }); await load(`case=${name}&state=end&gl=0`);
  const r = await page.evaluate(() => {
    const e = document.querySelector('.hu-layer.an .hu-blitz:not([hidden])'); if (!e) return { none: true };
    // Umriss samt Klebeband, bei gedrehten Teilen das umschließende Rechteck
    const all = [e, ...e.querySelectorAll('*')].map((k) => k.getBoundingClientRect()).filter((q) => q.width && q.height), p = { l: Math.min(...all.map((q) => q.left)), t: Math.min(...all.map((q) => q.top)), r: Math.max(...all.map((q) => q.right)), b: Math.max(...all.map((q) => q.bottom)) };
    const range = document.createRange(), hits = [], end = document.querySelector('.hu-ende'), view = document.querySelector('.hu-ende .hu-scroll').getBoundingClientRect();
    for (const k of end.querySelectorAll('h1, h2, header > span, th, td, .hu-knopf, .hu-schein')) {
      if (e.contains(k) || !k.getClientRects().length) continue;
      range.selectNodeContents(k);
      const q = k.matches('.hu-knopf, .hu-schein') ? k.getBoundingClientRect() : range.getBoundingClientRect();
      if (k.matches('th, td') && (q.bottom <= view.top || q.top >= view.bottom)) continue; // weggescrollt
      if (q.width && q.left < p.r - 0.5 && q.right > p.l + 0.5 && q.top < p.b - 0.5 && q.bottom > p.t + 0.5) hits.push(k.textContent.slice(0, 20));
    }
    const cut = [...e.querySelectorAll('b, span')].filter((k) => k.getClientRects().length && k.scrollWidth > k.clientWidth + 1 && !/W{9}/.test(k.textContent)).map((k) => k.textContent);
    const f = demo.ui.free; if (!document.querySelector('.hu.narrow') && p.l < f.x + f.w / 2 + innerHeight * 0.04) hits.push('Treppchen');
    return { in: p.l >= 0 && p.t >= 0 && p.r <= innerWidth && p.b <= innerHeight, hits, cut, wide: Math.round(p.r - p.l), high: Math.round(p.b - p.t), rows: Math.round((view.height - document.querySelector('.hu-ende thead').offsetHeight) / document.querySelector('.hu-ende tbody tr').offsetHeight * 10) / 10 };
  });
  ok(`Foto passt in ${w}×${h} (${name})`, !r.none && r.in && !r.hits.length && !r.cut.length && r.rows >= 2, JSON.stringify(r));
}

}

/* Im eigenen Raum stimmen nach der Runde alle über Spielart und Karte ab. Gezählt und entschieden wird im Raum, auf der Testseite spielt demo.poll ihn nach. */
if (part === 'wahl') {
const K = page.keyboard, Mo = page.mouse, step = (sec) => page.evaluate((s) => demo.step(s), sec);
const panel = page.locator('.hu-stimmen'), tile = (n) => panel.getByRole('radio').filter({ has: page.getByText(n, { exact: true }) }), same = panel.getByRole('button', { name: 'Nochmal dasselbe' }), clock = async () => (await panel.locator('header span').innerText()).replace(/\s+/g, ' ').trim();
const sent = () => page.evaluate(() => JSON.stringify(demo.calls.filter((c) => c[0] === 'onVote').map((c) => c[1]))), clear = () => page.evaluate(() => { demo.calls.length = 0; });
const hit = async (l) => { const q = await l.boundingBox(); await Mo.move(q.x + q.width / 2, q.y + q.height / 2); await Mo.down(); await Mo.up(); }, heard = async () => { await page.waitForTimeout(80); await step(0.1); };
// Was auf dem Stimmzettel steht: je Feld Name, gewählt, Zahl, Farben der Stimmen, Stempel
const sheet = () => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.hu-stimmen [role=radio]')].map((e) => [e.querySelector('b').textContent, { mine: e.getAttribute('aria-checked') === 'true', n: e.querySelector('.hu-stapel').childElementCount, count: e.querySelector('.hu-stapel + u').textContent, colours: [...e.querySelectorAll('.hu-stapel i')].map((i) => i.style.getPropertyValue('--f')), stamp: e.querySelector('.hu-stempel')?.textContent ?? '', label: e.getAttribute('aria-label') }])));
const some = async () => Object.entries(await sheet()).filter(([, o]) => o.n || o.mine || o.stamp).map(([k, o]) => `${k} ${o.mine ? 'ich ' : ''}${o.count}${o.stamp && ` ${o.stamp}`}`).join(', ');
const MAPS8 = ['Kranplatz', 'Freibad', 'Trockendock', 'Kühlhaus', 'Fischmarkt', 'Gipfelstation', 'Bahnhof', 'Kranplatz bei Nacht'], MODES6 = MODES.filter(playsOnline).map((m) => m.name);

await load('state=end&case=online,win&gl=0'); ok('Ohne Abstimmung bleibt alles wie bisher', !await panel.isVisible() && await page.locator('.hu-gleich').isVisible(), await page.locator('.hu-gleich').innerText());
await page.evaluate(() => { demo.calls.length = 0; demo.was = demo.ui.free; demo.poll(20); return demo.step(0.6); });
ok('Kommt sie erst, wenn die Tafel schon steht, erscheint sie, und die Siegerehrung macht Platz', await panel.isVisible() && await page.evaluate(() => demo.ui.free.h < demo.was.h - 100 && Math.abs(demo.ui.free.h - document.querySelector('.hu-stimmen').getBoundingClientRect().top) < 30), await page.evaluate(() => JSON.stringify([demo.was, demo.ui.free])));
ok('Oben steht, worum es geht', await panel.getByRole('heading').innerText().then((t) => t.toLowerCase()) === 'nächste runde', await panel.getByRole('heading').innerText());
const names = await panel.getByRole('radiogroup').evaluateAll((l) => l.map((g) => `${g.getAttribute('aria-label')}: ${[...g.querySelectorAll('b')].map((b) => b.textContent).join()}`));
ok('Zur Wahl stehen alle Spielarten, die online laufen, und alle Kampf-Karten', names.join(' | ') === `Spielart: ${MODES6.join()} | Karte: ${MAPS8.join()}`, names.join(' | '));
ok('Die Bilder der Karten sind da', await page.waitForFunction(() => document.querySelectorAll('.hu-stimmen canvas').length === 8, null, { timeout: 8000 }).then(() => true, () => false));
ok('Die Uhr der Abstimmung ersetzt „Nächste Runde in …“', !await page.locator('.hu-gleich').isVisible() && await clock() === 'Stimm ab, noch 20 s', await clock());
await step(5); ok('und läuft mit', await clock() === 'Stimm ab, noch 15 s', await clock());

/* Abstimmen mit der Maus */
await hit(tile('Freibad')); ok('Ein Klick schickt die Stimme einmal', await sent() === '[{"map":"freibad"}]', await sent());
ok('Gezeigt wird sie erst, wenn der Raum sie hat', await some() === '', await some()); await heard(); ok('dann steht sie da', await some() === 'Freibad ich 1' && await clock() === 'Jetzt die Spielart, noch 15 s', `${await some()}, ${await clock()}`);
const ticked = (n) => tile(n).evaluate((e) => { const s = getComputedStyle(e, '::after'); return s.content !== 'none' && s.display !== 'none' && parseFloat(s.width) >= 14 && s.clipPath !== 'none'; }); ok('Auf dem Bild liegt ein Haken', await ticked('Freibad') && !await ticked('Bahnhof'));
await hit(tile('Freibad')); await heard(); ok('Noch ein Klick darauf ändert nichts', await sent() === '[{"map":"freibad"}]' && await some() === 'Freibad ich 1', await sent());
await hit(tile('Bahnhof')); await heard(); ok('Umentscheiden geht', await sent() === '[{"map":"freibad"},{"map":"bahnhof"}]' && await some() === 'Bahnhof ich 1', `${await sent()} ${await some()}`);
await page.evaluate(() => { demo.vote('me', { map: '', rules: 'ffa' }); return demo.step(0.1); }); ok('Fehlt nur noch die Karte, steht das da', /^Jetzt die Karte, noch 1[45] s$/.test(await clock()), await clock()); await page.evaluate(() => { demo.vote('me', { map: 'bahnhof', rules: '' }); return demo.step(0.1); });
await clear(); await hit(tile('Waffenleiter')); await heard(); ok('Die Spielart ist eine eigene Wahl', await sent() === '[{"rules":"leiter"}]' && await some() === 'Waffenleiter ich 1, Bahnhof ich 1', `${await sent()} ${await some()}`);
const wait = await clock(); ok('Danach steht da, wie viele schon fertig sind', /^1 von \d fertig, noch 1[45] s$/.test(wait), wait);
// Die Stimmen der anderen
await page.evaluate(() => { demo.vote('b0', { map: 'bahnhof' }); demo.vote('b1', { map: 'nacht', rules: 'leiter' }); return demo.step(0.1); });
ok('Stimmen der anderen kommen sofort dazu', await some() === 'Waffenleiter ich 2, Bahnhof ich 2, Kranplatz bei Nacht 1', await some());
const look = await page.evaluate(() => { const row = (id) => { const f = demo.game.byId.get(id); return [...document.querySelectorAll('.hu-ende tbody tr')].find((r) => r.querySelector('.hu-wer span').textContent === f.name).querySelector('.hu-wer i').style.getPropertyValue('--f'); }; return ['me', 'b0', 'b1'].map(row); }), now = await sheet();
ok('Jede Stimme trägt die Farbe, die auch in der Tabelle neben dem Namen steht', now.Bahnhof.colours.join() === [look[0], look[1]].join() && now['Kranplatz bei Nacht'].colours.join() === look[2], JSON.stringify([look, now.Bahnhof.colours]));
ok('Wer es war, steht für Vorleser dabei', /^Bahnhof, 2 Stimmen: du, .+/.test(now.Bahnhof.label) && /^Freibad$/.test(now.Freibad.label), now.Bahnhof.label);
await page.evaluate(() => { demo.vote('b0', { map: 'nacht' }); return demo.step(0.1); }); ok('Auch andere dürfen umentscheiden', await some() === 'Waffenleiter ich 2, Bahnhof ich 1, Kranplatz bei Nacht 2', await some());
await clear(); await hit(same); await heard(); ok('„Nochmal dasselbe“ wählt Karte und Spielart von eben in einem Aufruf', await sent() === '[{"map":"kranplatz","rules":"ffa"}]' && await same.getAttribute('aria-pressed') === 'true' && /Frei für alle ich 1.*Kranplatz ich 1/.test(await some()), `${await sent()} ${await some()}`);
await hit(same); await heard(); ok('und noch mal drücken schickt nichts', await sent() === '[{"map":"kranplatz","rules":"ffa"}]', await sent());
await hit(tile('Freibad')); await heard(); ok('Wer danach etwas anderes wählt, hat nicht mehr „dasselbe“', await same.getAttribute('aria-pressed') === 'false');
// Name und Stimme kommen sich nicht in die Quere
const field = page.locator('.hu-ende').getByLabel('Dein Name', { exact: true }); await hit(field); await K.press('Control+a'); await K.type('Han'); await page.evaluate(() => { demo.vote('b1', { map: 'freibad' }); return demo.step(0.1); }); await K.type('na');
ok('Stimmen stören beim Tippen nicht', await field.inputValue() === 'Hanna' && await field.evaluate((e) => document.activeElement === e)); await clear(); await hit(tile('Nur Sniper')); await heard(); ok('Vom Namen direkt auf eine Stimme: beides gilt', await S('name') === 'Hanna' && await sent() === '[{"rules":"lotse"}]', await sent());
await page.evaluate(() => { const f = demo.foes()[1]; f.name = '<img src=x onerror=alert(1)>'; demo.bus.emit('rename', { id: f.id, name: f.name, was: '' }); demo.vote('b1', { rules: 'paket' }); return demo.step(0.1); }); ok('Fremde Namen bleiben Text', await page.locator('.hu-stimmen img').count() === 0 && (await sheet()).Eilpaket.label.includes('<img src=x'), (await sheet()).Eilpaket.label);

/* Das Ergebnis */
await page.evaluate(() => { for (const f of demo.foes()) demo.vote(f.id, { map: 'freibad', rules: 'leiter' }); return demo.step(0.1); }); ok('Sind alle fertig, geht es schneller', await clock() === 'Alle fertig, noch 3 s', await clock());
await clear(); await step(3.1); let end = await sheet(); ok('Gewonnen hat, was am meisten Stimmen hat', end.Freibad.stamp === 'Gewählt' && end.Waffenleiter.stamp === 'Gewählt' && Object.values(end).filter((o) => o.stamp).length === 2, await some());
ok('Eine neue Karte lädt erst', await clock() === 'Freibad lädt', await clock()); ok('„Nochmal dasselbe“ gibt es dann nicht mehr', !await same.isVisible());
await hit(tile('Bahnhof')); await heard(); ok('und abstimmen auch nicht', await sent() === '[]' && await tile('Bahnhof').getAttribute('aria-disabled') === 'true', await sent());
const say = (d, sec = 0.1) => page.evaluate(([d, sec]) => { demo.bus.emit('votes', { maps: ['kranplatz', 'freibad', 'bahnhof'], modes: ['ffa', 'leiter'], map: {}, rules: {}, voters: 3, left: 2, next: null, ...d }); return demo.step(sec); }, [d, sec]);
await say({ map: { freibad: ['me'], bahnhof: ['b0'] }, rules: { leiter: ['me', 'b0'] }, next: { map: 'bahnhof', rules: 'leiter' } }); end = await sheet(); ok('Bei Gleichstand steht da, dass gelost wurde', end.Bahnhof.stamp === 'Ausgelost' && end.Waffenleiter.stamp === 'Gewählt' && !end.Freibad.stamp, await some());
await say({ next: { map: 'kranplatz', rules: 'ffa' } }); end = await sheet(); ok('Hat niemand abgestimmt, bleibt alles, wie es ist', end.Kranplatz.stamp === 'Bleibt so' && end['Frei für alle'].stamp === 'Bleibt so' && await clock() === 'Gleich geht es weiter', `${await some()} ${await clock()}`);
await say({ left: 0.4 }); await step(1); ok('Ist die Zeit um und noch nichts entschieden, wird gezählt', await clock() === 'Wird ausgezählt', await clock());
await say({ maps: ['kranplatz', 'gibtsnicht', 'freibad'], map: { gibtsnicht: ['b0'], freibad: ['weg'] }, left: 9 }); ok('Unbekannte Karten fehlen, unbekannte Leute stören nicht', (await panel.getByRole('radio').count()) === 4 && (await sheet()).Freibad.n === 1 && !problems.length, Object.keys(await sheet()).join());

/* Wann es sie gibt */
await page.evaluate(() => { demo.bus.emit('votes', { maps: ['kranplatz'], modes: ['ffa'], map: {}, rules: {}, voters: 1, left: 9, next: null }); return demo.step(0.1); }); ok('Steht nichts zur Wahl, gibt es keinen Stimmzettel', !await panel.isVisible() && await page.locator('.hu-gleich').isVisible());
await page.evaluate(() => { demo.poll(20); demo.bus.emit('match', { phase: 'play', left: 300 }); demo.show('game'); demo.step(0.3); demo.show('end'); return demo.step(0.3); }); ok('Mit der nächsten Runde ist sie vergessen', !await panel.isVisible());
await page.evaluate(() => { demo.bus.emit('votes', { maps: ['kranplatz', 'freibad'], modes: ['ffa'], map: {}, rules: {}, voters: 1, left: 9, next: null, replay: true }); return demo.step(0.1); }); ok('Aus der Wiederholung kommt keine', !await panel.isVisible());
await page.evaluate(() => { demo.poll(20); demo.step(0.1); demo.net({ state: 'ready', room: '' }); return demo.step(0.1); }); ok('Wer aus dem Raum fliegt, stimmt nicht mehr ab', !await panel.isVisible());
await load('case=poll&gl=0'); ok('Kommt sie schon beim Abpfiff, steht sie mit der Tafel da', await panel.isVisible() && /^Stimm ab, noch (19|20) s$/.test(await clock()), await clock());
await load('state=menu&gl=0'); await page.evaluate(() => { demo.net(); demo.poll(12); demo.show('end'); return demo.step(0.6); }); ok('Auch für jemanden, der erst in der Pause dazukommt', await panel.isVisible() && await clock() === 'Stimm ab, noch 12 s', await clock());
await load('case=win&gl=0'); ok('Gegen Bots gibt es keine', !await panel.isVisible() && await page.locator('.hu-ende button', { hasText: 'Nochmal' }).isVisible());
// Wer noch spielt, stimmt nicht aus Versehen ab
await load('case=poll&gl=0'); const reopen = (sec) => page.evaluate((sec) => { demo.calls.length = 0; demo.show('pause'); demo.show('end'); return demo.step(sec); }, sec);
await reopen(0.1); await hit(tile('Freibad')); const rash = await sent(); await step(0.5); await hit(tile('Freibad')); ok('Gleich beim Aufgehen zählt noch kein Klick, danach schon', rash === '[]' && await sent() === '[{"map":"freibad"}]', `${rash} ${await sent()}`);
await reopen(0.7); await K.down('KeyW'); await step(0.1); await hit(tile('Bahnhof')); const run = await sent(); await K.up('KeyW'); ok('Auch nicht, solange noch eine Taste gedrückt ist', run === '[]', run);
await reopen(0.3); await K.press('Tab'); ok('Tab aus dem Spiel heraus landet nicht auf dem Stimmzettel', !await page.evaluate(() => !!document.activeElement.closest('.hu-stimmen')));

/* Tastatur: Tab führt zu jeder der beiden Fragen, Pfeile wandern, erst Leertaste oder Eingabe stimmt ab. Sonst ginge jeder Schritt an alle. */
await reopen(1.2); const stops = []; for (let i = 0; i < 9; i++) { await K.press('Tab'); stops.push(await page.evaluate(() => { const e = document.activeElement; return e.closest('[role=radiogroup]')?.getAttribute('aria-label') ?? e.getAttribute('aria-label') ?? e.textContent; })); }
ok('Mit Tab kommt man an alles', ['Dein Name', 'Zufälligen Namen würfeln', 'Nochmal dasselbe', 'Spielart', 'Karte', 'Menü'].every((n) => stops.includes(n)) && stops.filter((n) => n === 'Karte').length === 1, stops.join());
await reopen(1.2); await page.evaluate(() => { demo.poll(20); }); for (let i = 0; i < 9 && await page.evaluate(() => document.activeElement.closest('[role=radiogroup]')?.getAttribute('aria-label')) !== 'Karte'; i++) await K.press('Tab');
await K.press('ArrowRight'); await K.press('ArrowRight'); const moved = await at(); ok('Pfeile wandern nur', moved.name.startsWith('Trockendock') && await sent() === '[]', JSON.stringify(moved));
await K.press('Space'); await heard(); ok('Die Leertaste stimmt ab, der Fokus bleibt', await sent() === '[{"map":"trockendock"}]' && (await at()).name.startsWith('Trockendock') && (await sheet()).Trockendock.mine, await sent());
await page.evaluate(() => { demo.show('game'); return demo.step(0.1); }); ok('Mit der nächsten Runde ist der Fokus weg, sonst stimmte die Leertaste beim Hüpfen weiter ab', await page.evaluate(() => document.activeElement === document.body));

/* In jedem Fenster ganz zu sehen, lesbar, nichts übereinander, und für die Sieger bleibt Platz */
const LONG4 = '&set={"name":"WWWWWWWWWWWWWWWW"}';
const only = process.env.NUR?.split('x').map(Number);
for (const [w, h] of only ? [only] : [[1600, 900], [1280, 720], [2560, 1080], [1024, 768], [900, 500], [800, 600], [640, 360], [760, 500], [1000, 1000], [620, 900], [420, 780], [360, 640]]) for (const query of ['case=poll', 'case=poll,voted,photo,clip', 'case=poll,voted,drawn,photo,deeds']) {
  await page.setViewportSize({ width: w, height: h }); await load(query + '&gl=0' + LONG4); if (!query.includes('drawn')) await page.evaluate(() => { for (const f of demo.foes()) demo.vote(f.id, { map: 'nacht', rules: 'kartoffel' }); return demo.step(0.1); });
  await page.waitForFunction(() => !document.querySelector('.hu-stimmen .hu-leer'), null, { timeout: 8000 }).catch(() => {});
  const r = await page.evaluate(() => {
    const R = (x) => x.getBoundingClientRect(), all = (q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length), p = document.querySelector('.hu-stimmen'), P = R(p), F = demo.ui.free, bad = [], lies = (a, b, e = 0.5) => a.left < b.right - e && a.right > b.left + e && a.top < b.bottom - e && a.bottom > b.top + e;
    const tiles = all('.hu-stimmen [role=radio]'), parts = all('.hu-stimmen [role=radio], .hu-stimmen header > *, .hu-stimmen h3');
    for (const e of parts) { const q = R(e); if (q.left < P.left - 0.5 || q.right > P.right + 0.5 || q.top < P.top - 0.5 || q.bottom > P.bottom + 0.5) bad.push(`ragt heraus: ${e.textContent}`); if (!tiles.includes(e) && e.scrollWidth > e.clientWidth + 1) bad.push(`abgeschnitten: ${e.textContent}`); }
    parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => { if (lies(R(a), R(b))) bad.push(`übereinander: ${a.textContent} / ${b.textContent}`); }));
    for (const e of tiles) { const n = e.querySelector('b'), q = R(n), t = R(e), c = document.createRange(); c.selectNodeContents(n); const x = R(c); if (n.scrollWidth > n.clientWidth + 1 || x.left < t.left || x.right > t.right + 0.5 || q.top < t.top || q.bottom > t.bottom + 0.5) bad.push(`Name passt nicht: ${n.textContent}`); for (const s of e.querySelectorAll('.hu-stapel i, .hu-stapel + u, .hu-stempel')) { const z = R(s); if (!z.width) continue; if (!s.matches('.map .hu-stempel') && lies(z, q)) bad.push(`Stimme auf dem Namen: ${n.textContent}`); if (z.left < t.left - 1 || z.right > t.right + 1 || z.top < t.top - 1 || z.bottom > t.bottom + 1) bad.push(`Stimme ragt heraus: ${n.textContent} ${s.className || s.tagName}`); } if (t.height < 20) bad.push('zu flach'); }
    for (const e of all('.hu-ende h1, .hu-ende .hu-tab, .hu-ende .hu-schein, .hu-ende .hu-reihe button, .hu-layer.an .hu-blitz')) if (!p.contains(e) && lies(R(e), P)) bad.push(`unter dem Zettel: ${e.className || e.tagName}`);
    for (const a of all('.hu-layer.an .hu-blitz')) for (const e of all('.hu-ende h1, .hu-ende .hu-tab')) if (lies(R(a), R(e))) bad.push(`unter dem Foto: ${e.className || e.tagName}`);
    const fonts = all('.hu-stimmen *').filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim())).map((e) => parseFloat(getComputedStyle(e).fontSize)), E = R(document.querySelector('.hu-ende')), name = R(document.querySelector('.hu-ende input')), view = R(document.querySelector('.hu-ende .hu-scroll')), head = document.querySelector('.hu-ende thead').offsetHeight;
    if (P.left < 0 || P.top < 0 || P.right > innerWidth || P.bottom > innerHeight || E.top < 0 || E.bottom > innerHeight) bad.push('nicht im Bild');
    return { bad: [...new Set(bad)].slice(0, 4), font: Math.round(Math.min(...fonts) * 10) / 10, name: name.width > 80 && name.bottom <= innerHeight, rows: Math.round((view.height - head) / document.querySelector('.hu-ende tbody tr').offsetHeight * 10) / 10, free: [F.x, F.y, F.w, F.h].map(Math.round).join(), part: Math.round(F.w * F.h / innerWidth / innerHeight * 100), panel: `${Math.round(P.width)}×${Math.round(P.height)}` };
  });
  const [fx, fy, fw, fh] = r.free.split(',').map(Number), small = h < 400 || w < 400;
  ok(`Stimmzettel in ${w}×${h}, ${query}`, !r.bad.length && r.font >= 12 && r.name && r.rows >= (h < 400 ? 1.2 : 1.9) && r.part >= (small ? 9 : 11) && fh >= (small ? 70 : 100) && fw >= 140 && fx >= 0 && fy >= 0, JSON.stringify(r));
}
await page.setViewportSize({ width: 1280, height: 720 }); await load('case=poll,voted,photo&gl=0'); for (const w of [620, 1280]) { await page.setViewportSize({ width: w, height: 900 }); await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))); }
ok('Nach dem Ziehen am Fenster liegt der Zettel wieder daneben', await page.evaluate(() => { const a = document.querySelector('.hu-ende').getBoundingClientRect(), b = document.querySelector('.hu-stimmen').getBoundingClientRect(); return b.left > a.right && b.width > 300; }));
// Sechzehn Leute, alle für dasselbe
await page.setViewportSize({ width: 1280, height: 720 }); await load('case=poll&gl=0&bots=15'); await page.evaluate(() => { while (demo.game.fighters.length < 16) demo.guest(); const ids = demo.game.fighters.map((f) => f.id); demo.bus.emit('votes', { maps: ['kranplatz', 'freibad', 'nacht'], modes: ['ffa', 'kartoffel'], map: { nacht: ids }, rules: { kartoffel: ids }, voters: 16, left: 9, next: null }); return demo.step(0.1); });
const crowd = await page.evaluate(() => [...document.querySelectorAll('.hu-stimmen [role=radio]')].filter((e) => e.querySelector('.hu-stapel i')).map((e) => { const t = e.getBoundingClientRect(), b = e.querySelector('b').getBoundingClientRect(); return [e.querySelectorAll('.hu-stapel i').length, e.querySelector('u').textContent, [...e.querySelectorAll('.hu-stapel i')].every((i) => { const q = i.getBoundingClientRect(); return q.width >= 3 && q.top >= t.top && q.bottom <= t.bottom && q.right <= t.right && !(q.left < b.right && q.right > b.left && q.top < b.bottom && q.bottom > b.top); })].join(); })); ok('Auch sechzehn Stimmen passen in ein Feld', crowd.join(' | ') === '16,16,true | 16,16,true', crowd.join(' | '));
// Der Stempel knallt nur, wenn Bewegung gewünscht ist, und er klingt
await load('case=poll,voted&gl=0'); const heardStamp = await page.evaluate(() => { const list = []; demo.bus.on('ui', (d) => list.push(d.what)); demo.vote('b2', { rules: 'kartoffel' }); demo.step(25); return list.join(); }); ok('Beim Ergebnis fallen hörbar zwei Stempel, einer je Frage', heardStamp === 'stamp,stamp', heardStamp);
}

if (part === 'fenster') {
/* Kleinste Schrift auf einer Tafel, dazu alles, was aus seinem Kasten ragt. Fließtext ist, was länger als 28 Zeichen ist. */
const letters = (sel) => page.evaluate((sel) => {
  let least = 99, prose = 99; const out = [], range = document.createRange(), size = (e, at) => parseFloat(getComputedStyle(e, at).fontSize);
  const note = (s, t) => { least = Math.min(least, s); if (t.length > 28) prose = Math.min(prose, s); if (s < 12 || (t.length > 28 && s < 13)) out.push(`${s.toFixed(1)} „${t.slice(0, 22)}“`); };
  for (const root of document.querySelectorAll(sel)) {
    for (const e of root.querySelectorAll('input:not([type=range])')) note(size(e), e.value);
    for (const e of root.querySelectorAll(':is(.hu-karte,.hu-kleber)[aria-checked=true]')) if (/[a-z]/.test(getComputedStyle(e, '::after').content.replace('none', ''))) note(size(e, '::after'), 'Ausgewählt');
    for (const e of root.querySelectorAll('.hu-scroll, .hu-body')) if (e.scrollWidth > e.clientWidth + 1) out.push(`${e.className} rollt quer um ${e.scrollWidth - e.clientWidth}px`);
    for (let w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n; (n = w.nextNode());) {
      const e = n.parentElement, t = n.data.trim();
      if (!t || !e.getClientRects().length || getComputedStyle(e).visibility !== 'visible') continue;
      note(size(e), t); range.selectNodeContents(n);
      for (let q = range.getBoundingClientRect(), a = e; a !== root; a = a.parentElement) { const r = a.getBoundingClientRect(); if (!getComputedStyle(a).display.startsWith('inline') && (q.left < r.left - 1.5 || q.right > r.right + 1.5)) { out.push(`„${t.slice(0, 22)}“ ragt ${Math.round(Math.max(r.left - q.left, q.right - r.right))}px aus ${a.className || a.tagName}`); break; } }
    }
  }
  return { least: Math.round(least * 10) / 10, prose: Math.round(prose * 10) / 10, out: [...new Set(out)] };
}, sel);
const still = () => page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.playState === 'running' && a.effect.getComputedTiming().iterations !== Infinity).map((a) => a.finished)));
const readable = async (what, sel) => { const r = await letters(sel); ok(`Lesbar in 900×500: ${what}`, r.least >= 12 && r.prose >= 13 && !r.out.length, `kleinste ${r.least}, Fließtext ${r.prose === 99 ? '–' : r.prose}  ${r.out.length} Funde: ${r.out.slice(0, 5).join(', ')}`); };
await page.setViewportSize({ width: 900, height: 500 });
await load('state=menu&gl=0&set={"map":"nacht"}'); await readable('Menü mit langem Kartennamen', '.hu-layer.an .hu-stack'); await page.evaluate(() => localStorage.clear());
await load('state=menu&gl=0'); await readable('Menü', '.hu-layer.an .hu-stack');
for (const t of ['Karte', 'Spielart', 'Gegner', 'Waffe', 'Figur', 'Aufkleber', 'Stempelkarte', 'Optionen']) {
  await box('^' + t).click();
  for (const tab of t === 'Optionen' ? ['Maus', 'Tasten', 'Controller', 'Bild und Ton', 'Fadenkreuz', 'Anzeige'] : [t]) { if (t === 'Optionen') await board.getByRole('tab', { name: tab }).click(); await still(); await readable(tab === t ? t : `Optionen, ${tab}`, '.hu-board'); }
  await page.keyboard.press('Escape');
}
await load('state=menu&gl=0&best=1&set={"map":"kaikante"}'); await box('^Karte').click(); await still(); await readable('Karte mit Zeiten und Stempel', '.hu-board'); await page.evaluate(() => localStorage.clear()); // sonst fehlt unten das Schild der Fahrschule
await load('state=menu&gl=0&case=online'); await box('^Gegner').click(); await board.getByRole('radio', { name: 'Online' }).click(); await still(); await readable('Gegner, Online', '.hu-board');
for (const [what, query, sel] of [['Pause', 'state=pause&freeze=1', '.hu-layer.an.hu-pause .hu-stack'], ['Endtafel', 'case=win,photo', '.hu-ende, .hu-blitz'], ['Endtafel mit neuen Stempeln', 'case=deeds,last', '.hu-ende'], ['Endtafel mit einem Stempel', 'case=onedeed', '.hu-ende'], ['Endtafel zu sechzehnt', 'state=end&case=full,deeds', '.hu-ende'], ['Endtafel ohne Schwung', 'case=noflow', '.hu-ende'], ['Rangliste', 'state=scores&freeze=1', '.hu-layer.an > .hu-tab'], ['Rangliste mit Ping', 'state=scores&case=online', '.hu-layer.an > .hu-tab'], ['Rangliste zu sechzehnt', 'case=full', '.hu-layer.an > .hu-tab']]) { await load(query + '&gl=0'); await readable(what, sel); }

/* Jede Tafel muss in jedem Fenster ganz zu sehen sein und nichts quer herausragen lassen */
const LONG = `state=pause&set=${JSON.stringify({ keys: { ...DEFAULTS.keys, forward: ['NumpadAdd'], left: ['PageUp'], back: ['ShiftRight'], right: ['Mouse4'], jump: ['CapsLock'], slot3: ['KeyF'], hook: ['Backspace'] } })}`;
// Tastenhilfe: ganz im Fenster, lesbar und über nichts anderem
const helpAt = () => page.evaluate(async () => {
  for (const e of document.querySelectorAll('.hu-schild, .hu-hilfe')) await Promise.all(e.getAnimations().map((a) => a.finished.catch(() => {})));
  const e = document.querySelector('.hu-layer.an .hu-hilfe'), q = e?.getClientRects()[0]; if (!q) return null;
  const roof = 0.7 * document.querySelector('.hu').style.getPropertyValue('--u').slice(0, -2) * 24, hits = [];
  for (const k of document.querySelectorAll('.hu-layer.an :is(.hu-box, .hu-schild, .hu-raum, .hu-fs)')) {
    const r = k.getClientRects()[0]; if (!r) continue;
    if (r.left < q.right && r.right > q.left && r.top - (k.matches('.hu-box') ? roof : 0) < q.bottom && r.bottom > q.top) hits.push(k.textContent.slice(0, 20));
  }
  return { ok: q.left >= 0 && q.top >= 0 && q.right <= innerWidth && q.bottom <= innerHeight && !hits.length && [...e.children].every((k) => k.getBoundingClientRect().right <= q.right - parseFloat(getComputedStyle(e).paddingRight) + 1) && parseFloat(getComputedStyle(e).fontSize) >= 13, hits, top: Math.round(q.top), free: Math.round(demo.ui.free.y + demo.ui.free.h) };
});
// Kartenwahl mit wenigen und mit vielen Karten (Kampf, Parcours, Üben). Beim Öffnen sieht man die gewählte Karte ganz, auch die
// allerletzte, und wo etwas darunter liegt, fängt es sichtbar an. In großen Fenstern muss niemand rollen. Alle Namen sind lesbar, nichts ragt heraus.
// Lange Namen machen keine Karte breiter: Alle Spalten sind gleich, das Bild bleibt im Rahmen, und kein Wort bricht mittendrin um.
const uneven = () => page.evaluate(() => [...document.querySelectorAll('.hu-karten .hu-grid')].flatMap((g) => {
  const all = [...g.children], wide = (e) => e.getBoundingClientRect().width, out = [];
  if (Math.max(...all.map(wide)) - Math.min(...all.map(wide)) > 1) out.push(`Spalten ${all.map((e) => Math.round(wide(e)))}`);
  for (const e of all) {
    const c = e.getBoundingClientRect(), p = e.firstElementChild.getBoundingClientRect(), t = e.querySelector('b').firstChild; let at = 0;
    if (p.left < c.left - 0.5 || p.right > c.right + 0.5) out.push(`Bild von ${t.data} ragt ${Math.round(p.right - c.right)}px heraus`);
    for (const word of t.data.split(' ')) { const r = document.createRange(); r.setStart(t, at); r.setEnd(t, at + word.length); at += word.length + 1; if (r.getClientRects().length > 1) out.push(`${word} bricht um`); }
  }
  return out;
}));
await page.emulateMedia({ reducedMotion: 'reduce' }); // sonst wartet jede Tafel erst ab, bis sie hängt
for (const stock of ['2,0,1', '4,1,1', '8,3,1', 'echt']) {
  await load(`state=menu&gl=0&best=1&karten=${stock}`); const wrong = [];
  for (const [w, h] of [[1600, 900], [1280, 720], [2560, 1080], [900, 500], [620, 900], [480, 700], [420, 780], [360, 640]]) {
    await page.setViewportSize({ width: w, height: h });
    for (const id of ['kranplatz', 'fahrschule']) {
      await page.evaluate((id) => { demo.settings.map = id; demo.ui.show('menu'); }, id); await box('^Karte').click(); await still();
      const r = await page.evaluate(() => {
        const i = document.querySelector('.hu-body'), q = i.getBoundingClientRect(), c = i.querySelector('[aria-checked=true]').getBoundingClientRect(), u = parseFloat(document.querySelector('.hu').style.getPropertyValue('--u'));
        const second = i.querySelectorAll('section')[1], grid = second.querySelector('.hu-grid').getBoundingClientRect();
        return { cut: Math.round(Math.min(c.top - q.top, q.bottom - c.bottom)), roll: i.scrollHeight - i.clientHeight, more: i.scrollHeight - i.clientHeight > 1 ? Math.round((q.bottom - grid.top) / u) : 999, top: i.scrollTop };
      });
      const l = await letters('.hu-board'), at = `${w}×${h}${id === 'kranplatz' ? '' : ' unten'}`, odd = await uneven();
      if (odd.length) wrong.push(`${at}: ${odd.join(', ')}`);
      if (r.cut < 0) wrong.push(`${at}: gewählte Karte ${-r.cut}px verdeckt`);
      if (id === 'kranplatz' && r.more < 70) wrong.push(`${at}: vom zweiten Abschnitt sieht man nur ${r.more}`);
      if (w > 1200 && r.roll > 1) wrong.push(`${at}: man muss ${r.roll}px rollen`);
      if (l.least < 12 || l.out.length) wrong.push(`${at}: kleinste Schrift ${l.least} ${l.out.slice(0, 3).join(', ')}`);
      await page.keyboard.press('Escape');
    }
  }
  ok(`Kartenwahl mit ${stock} Karten passt in acht Fenster`, !wrong.length, wrong.join('; '));
}
// Spielarten: Breit stehen zwei nebeneinander und alle sind auf einmal zu sehen, schmal stehen sie untereinander. Bei ungerader Zahl nimmt
// die erste die ganze Reihe, so bleibt unten keine allein.
for (const n of [6, 7, 8]) {
  await load(`state=menu&gl=0&neu=kranplatz&modes=${n}`); const wrong = [];
  const sizes = [[1600, 900], [1280, 720], [900, 500], [420, 780], ...(n === 7 ? [[2560, 1080], [620, 900], [480, 700], [360, 640]] : [])];
  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h }); await box('^Spielart').click(); await still();
    const r = await page.evaluate(() => {
      const i = document.querySelector('.hu-body'), g = i.querySelector('[role=radiogroup]').getBoundingClientRect(), rows = [];
      for (const e of i.querySelectorAll('[role=radio]')) { const q = e.getBoundingClientRect(), row = rows.find((x) => Math.abs(x[0].top - q.top) < 2); if (row) row.push(q); else rows.push([q]); }
      const full = rows.every((x) => Math.abs(x[0].left - g.left) < 1 && Math.abs(x.at(-1).right - g.right) < 1 && x.every((q, k) => !k || q.left >= x[k - 1].right));
      return { per: rows.map((x) => x.length).join(''), full, roll: i.scrollHeight - i.clientHeight };
    });
    const l = await letters('.hu-board'), at = `${w}×${h}`, narrow = w / h < 1.15;
    if (r.per !== (narrow ? '1'.repeat(n) : (n % 2 ? '1' : '') + '2'.repeat(n >> 1)) || !r.full) wrong.push(`${at}: Reihen ${r.per}${r.full ? '' : ' mit Lücke'}`);
    if (r.roll > 1 && (narrow ? w === 420 && n < 8 : h > 500 || n < 8)) wrong.push(`${at}: man muss ${r.roll}px rollen`);
    if (l.least < 12 || l.prose < 13 || l.out.length) wrong.push(`${at}: kleinste Schrift ${l.least}, Text ${l.prose} ${l.out.slice(0, 3).join(', ')}`);
    await page.keyboard.press('Escape');
  }
  ok(`${n} Spielarten stehen ordentlich in ${sizes.length} Fenstern`, !wrong.length, wrong.join('; '));
}
await page.emulateMedia({ reducedMotion: 'no-preference' });
await page.evaluate(() => localStorage.clear());
for (const [w, h] of [[1280, 720], [620, 900], [420, 780], [900, 500]]) {
  await page.setViewportSize({ width: w, height: h });
  await load('state=menu&gl=0');
  await page.evaluate(() => Promise.all(document.querySelector('.hu-schild').parentNode.getAnimations().map((a) => a.finished)));
  const roof = await page.evaluate(() => { const q = (x) => document.querySelector(x).getBoundingClientRect(), s = q('.hu-schild'), t = q('.hu-namebox'), g = q('.hu-box.rot'), l = q('.hu-stack'), f = demo.ui.free; return { in: s.left >= 0 && s.top >= 0 && s.right <= innerWidth, on: s.top >= t.bottom && s.bottom <= g.top && s.width === g.width, free: f.x >= l.right || Math.abs(f.y + f.h - l.top) <= 1 }; });
  ok(`Das Schild steht zwischen Name und Spielen, und neben der Liste bleibt alles frei in ${w}×${h}`, roof?.in && roof.on && roof.free, JSON.stringify(roof));
  const wrong = [];
  for (const t of ['Karte', 'Spielart', 'Gegner', 'Waffe', 'Figur', 'Aufkleber', 'Stempelkarte', 'Optionen']) {
    await box('^' + t).click(); await page.evaluate(() => Promise.all(document.querySelector('.hu-board').getAnimations().map((a) => a.finished)));
    for (const tab of t === 'Optionen' ? ['Maus', 'Tasten', 'Controller', 'Bild und Ton', 'Fadenkreuz', 'Anzeige'] : [null]) {
      if (tab) await board.getByRole('tab', { name: tab }).click();
      const r = await page.evaluate(() => { const b = document.querySelector('.hu-board'), q = b.getBoundingClientRect(), i = b.querySelector('.hu-body'); const bar = i.querySelector('.hu-tabs, .hu-register'), gap = () => (bar ? Math.abs(bar.getBoundingClientRect().top - i.getBoundingClientRect().top) : 0), a = gap(); i.scrollTop = 150; const loose = Math.max(a, gap()); i.scrollTop = 0; return { in: q.left >= 0 && q.top >= 0 && q.right <= innerWidth + 1 && q.bottom <= innerHeight + 1 && q.width > 200 && q.height > 100, wide: i.scrollWidth - i.clientWidth, loose }; });
      if (!r.in || r.wide > 1 || r.loose > 1) wrong.push(`${tab ?? t}${!r.in ? ' liegt außerhalb' : r.wide > 1 ? ` ragt ${r.wide}px heraus` : ` klebt nicht oben (${r.loose}px)`}`);
    }
    await page.keyboard.press('Escape');
  }
  ok(`Alle Tafeln passen in ${w}×${h}`, !wrong.length, wrong.join(', '));
  const first = await helpAt(); ok(`Tasten im Startmenü in ${w}×${h}`, w > h ? first?.ok : !first, JSON.stringify(first));
  for (const [what, q] of [['Pause', 'state=pause'], ['Pause mit Raumkarte', 'state=pause&case=online'], ['Pause mit langen Namen', LONG]]) {
    await load(`${q}&freeze=1&gl=0`); const r = await helpAt(); ok(`${what}: Tasten passen in ${w}×${h}`, r?.ok, JSON.stringify(r));
    if (w > h && /Raumkarte/.test(what)) { const wide = await page.evaluate(() => ['.hu-hilfe', '.hu-raum'].map((s) => Math.round(document.querySelector(`.hu-pause ${s}`).offsetWidth))); ok(`Tasten und Raumkarte sind gleich breit in ${w}×${h}`, wide[0] === wide[1], wide.join()); }
  }
}
// Ist das Fenster zu flach für alle Zeilen, rollt die Liste: Jede Zeile kommt mit dem Controller ganz ins Bild, und nichts ragt zur Seite hinaus
for (const [w, h] of [[420, 400], [640, 360], [1280, 340]]) {
  await page.setViewportSize({ width: w, height: h }); await load('state=menu&gl=0&case=direct');
  const out = await page.evaluate(() => { const list = document.querySelector('.hu-layer.an .hu-stack'), bad = [], seen = new Set(); demo.ui.nav('down'); for (let i = 0; i < 14; i++) { const e = document.activeElement, r = e.getBoundingClientRect(); seen.add(e.getAttribute('aria-label')); if (r.top < -1 || r.bottom > innerHeight + 1 || r.left < 0 || r.right > innerWidth) bad.push(e.getAttribute('aria-label')); demo.ui.nav('down'); } return { bad, last: [...seen].at(-1), wide: list.scrollWidth - list.clientWidth }; });
  ok(`Flach rollt die Liste bis zur letzten Zeile in ${w}×${h}`, !out.bad.length && out.last === 'Optionen' && out.wide <= 0, JSON.stringify(out));
}

// Stempelkarte: „+5“ steht im Register frei neben dem Stand
for (const [w, h] of [[760, 500], [900, 500], [420, 780], [1600, 900]]) {
  await page.setViewportSize({ width: w, height: h }); await load('state=menu&gl=0&case=deeds&freeze=1&click=Stempelkarte');
  const gaps = await page.evaluate(() => [...document.querySelectorAll('.hu-register em')].map((e) => { const r = document.createRange(), q = e.getBoundingClientRect(), b = e.closest('button'); r.selectNodeContents(e.previousElementSibling); return [q.left - r.getBoundingClientRect().right, b.getBoundingClientRect().right - q.right].map(Math.round); }));
  ok(`Im Register berührt sich nichts in ${w}×${h}`, gaps.length === 2 && gaps.every((g) => g[0] >= 4 && g[1] >= 2), JSON.stringify(gaps));
}
// Lange Werte auf den Containern werden kleiner, nie abgeschnitten, auch nicht um einen halben Bildpunkt
for (const [w, h] of [[420, 600], [500, 640], [360, 640], [900, 500]]) {
  await page.setViewportSize({ width: w, height: h }); const cut = [];
  for (const id of ['', ...MOTIFS.map((m) => m.id)]) {
    if (!id) await load('state=menu&gl=0&deeds=0'); else await page.evaluate((id) => { demo.settings.sticker = id; demo.ui.show('menu'); }, id);
    cut.push(...await page.evaluate(() => [...document.querySelectorAll('.hu-layer.an .hu-box b')].filter((b) => b.getClientRects().length).filter((b) => { const r = document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect().width > b.getBoundingClientRect().width + 0.05 || (b.closest('.klebt') && parseFloat(getComputedStyle(b).fontSize) < 12); }).map((b) => `${b.textContent} ${getComputedStyle(b).fontSize}`)));
  }
  ok(`In keiner Zeile ist etwas abgeschnitten in ${w}×${h}`, !cut.length, [...new Set(cut)].join(', '));
}
// Mit Freunden steht unter Spielen: Auch die langen Sätze passen ganz hinein, und die Liste passt samt Schild ohne Rollen ins Fenster
for (const [w, h] of [[1600, 900], [1280, 720], [900, 500], [620, 900], [480, 700], [420, 780], [360, 640]]) {
  await page.setViewportSize({ width: w, height: h }); await load('state=menu&gl=0&freeze=1'); const wrong = [], told = new Set();
  await load('case=direct&gl=0&best=1'); await page.evaluate(() => { localStorage.clear(); }); await load('case=direct&gl=0'); const over = await page.evaluate(() => { const l = document.querySelector('.hu-layer.an .hu-stack'); return l.scrollHeight - l.clientHeight; }); if (over > 0) wrong.push(`Die Liste ist ${over} px zu hoch`);
  for (const [map, mode, state] of [['kranplatz', 'solo'], ['kaikante', 'solo'], ['wolkenlauf', 'solo', 'best'], ['nacht', 'solo'], ['kaikante', 'solo'], ['kaikante', 'online'], ['nacht', 'online', 'connecting'], ['kaikante', 'online', 'server']]) {
    const bad = await page.evaluate(async ([map, mode, state]) => {
      Object.assign(demo.settings, { map, mode }); demo.net({ state: state === 'connecting' ? state : 'ready', room: '', direct: state !== 'server' }); if (state === 'best') demo.bus.emit('course', { what: 'finish', n: 6, of: 6, time: 71.3, best: 71.3, delta: null });
      demo.ui.show('menu'); if (state === 'connecting') demo.net({ state, room: '' }); await demo.step(0.1); const out = [], told = [];
      for (const b of document.querySelectorAll('.hu-layer.an .hu-box.hoch')) { const q = b.getBoundingClientRect(), stripe = 0; for (const e of b.querySelectorAll('small, b')) { if (!e.textContent) continue; told.push(e.textContent); const r = document.createRange(); r.selectNodeContents(e); for (const t of r.getClientRects()) if (t.left < q.left + 6 || t.right > q.right - 6 || t.top + t.height * 0.22 < q.top + stripe || t.bottom - t.height * 0.2 > q.bottom - 3) out.push(`„${e.textContent}“ ${[t.left - q.left, t.top - q.top - stripe, q.right - t.right, q.bottom - t.bottom].map(Math.round)}`); if (parseFloat(getComputedStyle(e).fontSize) < 12) out.push(`„${e.textContent}“ ist zu klein`); } }
      return [out, told];
    }, [map, mode, state]);
    wrong.push(...bad[0]); bad[1].forEach((t) => told.add(t));
  }
  ok(`Spielen und Mit Freunden passen in ${w}×${h}`, !wrong.length && ['Eigener Raum', 'Auf Kranplatz', 'Auf Kranplatz bei Nacht', 'Eigener Raum auf Kranplatz bei Nacht', 'Nächste offene Runde', 'Verbinde'].every((t) => told.has(t)) && [...told].some((t) => /^Zielzeit .*, Bestzeit /.test(t)), wrong.join(' | ') || [...told].join(', '));
}
// Schmal ist im Startmenü nur bei viel Höhe Platz. Dann rückt das Logo darüber.
await page.setViewportSize({ width: 420, height: 1100 }); await load('state=menu&gl=0'); const tall = await helpAt(); ok('Hohes schmales Fenster: Tasten auch im Startmenü', tall?.ok && tall.free <= tall.top, JSON.stringify(tall));
// Breit hängt das Logo in der Mitte neben der Liste, seine Schrift endet kurz vor 60 % der Höhe. Wird es flach, machen erst drei Tasten Platz, dann alle.
const flat = []; for (const [w, h] of [[1000, 420], [640, 360], [640, 300], [520, 170]]) { await page.setViewportSize({ width: w, height: h }); await load('state=menu&gl=0'); const r = await helpAt(); flat.push(r ? `${await help.locator('kbd').count()} Tasten ${r.ok && r.top >= h * 0.6 ? 'unter' : 'auf'} dem Logo` : 'nichts'); }
ok('Flache Fenster: Die Tasten lassen das Logo frei', flat.join() === '10 Tasten unter dem Logo,7 Tasten unter dem Logo,7 Tasten unter dem Logo,nichts', flat.join());
// Vier lange Namen fürs Laufen passen hier in keine Zeile mehr, dann brechen die Tasten um
await page.setViewportSize({ width: 360, height: 640 }); await load(`${LONG}&freeze=1&gl=0`); const slim = await helpAt(); ok('Pause mit langen Namen: Tasten passen in 360×640', slim?.ok, JSON.stringify(slim));

}

if (part === 'groessen') {
/* Auch im kleinsten Fenster ist im HUD nichts zu klein: Namen und Sätze ab 11 px, Ziffern und Kleingedrucktes ab 10. Jeder Fall lädt nur einmal. */
{
  const small = new Map();
  for (const query of ['case=hits,feed', 'case=chain', 'case=deed', 'case=online', 'case=course', 'case=finish', 'rules=paket&case=mine', 'state=dead&freeze=1']) {
    await page.setViewportSize({ width: 800, height: 600 }); await load(query + '&gl=0');
    for (const [w, h] of [[800, 600], [640, 360], [1093, 520], [360, 640]]) {
      await page.setViewportSize({ width: w, height: h }); await page.evaluate(() => new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }));
      for (const t of await page.evaluate(() => {
        const out = [];
        for (let w = document.createTreeWalker(document.querySelector('.hu'), NodeFilter.SHOW_TEXT), n; (n = w.nextNode());) {
          const e = n.parentElement, t = n.data.trim(), c = t && e.closest('.hu-layer.an') && e.getClientRects().length ? getComputedStyle(e) : null;
          if (c?.visibility === 'visible' && parseFloat(c.fontSize) < (t.length < 3 || e.matches('small, .hu-netz') ? 10 : 11)) out.push(`„${t.slice(0, 22)}“ ${parseFloat(c.fontSize).toFixed(1)}`);
        }
        return out;
      })) if (!small.has(t)) small.set(t, `${w}×${h}`);
    }
  }
  ok('Im HUD ist auch im kleinsten Fenster nichts zu klein zum Lesen', !small.size, [...small].map((o) => `\n     ${o.join(' in ')}`).join(''));
}
/* Findet Lücken von selbst: In sechs Fenstern bei kleinster, normaler und größter Anzeige liegt alles ganz im Fenster, und kein Text liegt auf einem anderen.
   Jeder Fall lädt nur einmal, danach ändern sich Fenster und HUD-Größe. Neue Fälle einfach dazuschreiben. */
const { min, max } = RANGES.hudSize, strafe = '&set={"strafe":true}';
for (const [name, query, full] of [['Todesbild', 'state=dead&freeze=1'], ['Nachladen', 'case=reload'], ['Leer', 'case=empty'], ['Leer mit Strafe-Hilfe', 'case=empty' + strafe], ['Kill', 'case=kill'], ['Kill mit Strafe-Hilfe', 'case=kill' + strafe], ['Online', 'case=online'], ['Eilpaket', 'rules=paket&case=mine'], ['Heiße Kartoffel', 'rules=kartoffel&case=spud'], ['Doppelschicht', 'rules=sonder&case=twice'], ['Scheibenjagd im Ziel', 'rules=scheiben&case=jagd'], ['Kurs', 'case=again'], ['Zwischenzeit', 'case=course' + strafe], ['Bestzeit', 'case=finish' + strafe], ['Stempel', 'case=gluedeed'], ['Link kopiert', 'case=opened'], ['Link gesperrt', 'case=byhand'],
  ['Todesbild mit Kill-Liste', 'state=game&freeze=1', { tod: true }], ['Todesbild in der Waffenleiter', 'rules=leiter&state=game&freeze=1', { tod: true, zange: true }], ['Todesbild beim Eilpaket', 'rules=paket&state=game&freeze=1', { tod: true }], ['Stempel mit Kill-Liste', 'state=game&freeze=1', { stempel: true }], ['Stempel in der Waffenleiter', 'rules=leiter&state=game&freeze=1', { stempel: true }]]) {
  await load(query + '&gl=0');
  // Fünf Zeilen Kill-Liste mit breiten Namen, dazu ein Stempel oder der eigene Tod
  if (full) await page.evaluate(async (o) => {
    const { me, game, bus } = demo, f = demo.foes(); f.forEach((b, i) => { b.name = ['Wellenbrecher WM', 'Möwen-Mehmet', 'Winsch-Wiebke'][i % 3]; }); await demo.step(0.5);
    for (let i = 0; i < 5; i++) demo.kill(f[i], f[(i + 1) % 6], i % 5, i % 2 ? [] : ['head']);
    if (o.stempel) bus.emit('deed', { id: 'back', n: 10 });
    if (o.tod) { Object.assign(me, { score: o.grund, step: 2 }); me.protect = 0; f[0].s.x = me.s.x + 1.5; f[0].s.z = me.s.z; game.damage({ from: f[0].id, to: 'me', dmg: 500, slot: o.zange ? 4 : 0 }); }
    await demo.step(1);
  }, { ...full, grund: LADDER.each * 2 + 100 });
  const found = new Map();
  for (const hud of [min, 1, max]) for (const [w, h] of [[360, 640], [420, 780], [480, 700], [620, 900], [900, 500], [1600, 900]]) {
    await page.evaluate((v) => { demo.settings.hudSize = v; }, hud); await page.setViewportSize({ width: w, height: h }); // das Fenster ist jedes Mal ein anderes, damit misst die Oberfläche neu
    const bad = await page.evaluate(async ([bar]) => {
      await new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); });
      const W = innerWidth, H = innerHeight, v = Math.min(W, H) / 100, out = [], texts = [];
      const name = (e) => `.${[...e.classList].join('.')}`, skip = '.hu-rand,.hu-dmg,.hu-richtung,.hu-ziel,.hu-aim'; // liegen absichtlich überall
      const edge = (r, who) => { const d = [-r.left, -r.top, r.right - W, r.bottom - H].map(Math.round), i = d.findIndex((x) => x > 1); if (i >= 0) out.push(`${who} ragt ${d[i]} px ${['links', 'oben', 'rechts', 'unten'][i]} raus`); };
      for (const layer of document.querySelectorAll('.hu-game.an,.hu-layer.an')) for (const part of layer.children) {
        if (part.matches(skip)) continue;
        for (const e of [part, ...part.querySelectorAll('*')]) {
          const c = getComputedStyle(e);
          let see = c.visibility === 'visible';
          for (let o = e; see && o !== layer.parentNode; o = o.parentNode) { const k = getComputedStyle(o); see = k.display !== 'none' && k.opacity > 0.05; }
          if (!see) continue;
          const r = e.getBoundingClientRect();
          if (r.width && r.height && (/^(svg|canvas)$/i.test(e.tagName) || c.backgroundImage !== 'none' || !/, 0\)$|transparent/.test(c.backgroundColor))) edge(r, name(e) === '.' ? `${name(part)} ${e.tagName}` : name(e));
          for (const n of e.childNodes) if (n.nodeType === 3 && n.data.trim()) {
            const range = document.createRange(); range.selectNodeContents(n);
            let clip = null; for (let o = e; o !== layer; o = o.parentNode) if (getComputedStyle(o).overflowX === 'hidden') { clip = o.getBoundingClientRect(); break; }
            for (const q of range.getClientRects()) {
              const left = Math.max(q.left, clip?.left ?? -1e9), right = Math.min(q.right, clip?.right ?? 1e9), line = parseFloat(c.webkitTextStrokeWidth) / 2 || 0, air = q.height * 0.18; // die Zeile ist höher als ihre Buchstaben
              edge(new DOMRect(left - line, q.top + air, right - left + 2 * line, q.height - 2 * air), `„${n.data.trim()}“`);
              texts.push({ part, e, text: n.data.trim(), left, right, top: q.top + air, bottom: q.bottom - air });
            }
          }
        }
      }
      if (bar && !document.documentElement.classList.contains('hu-angekommen')) texts.push({ text: 'Balken der Strafe-Hilfe', left: W / 2 - 11.8 * v, right: W / 2 + 11.8 * v, top: H * 0.546 - v, bottom: H * 0.546 + 1.9 * v });
      // Der Zettel mit dem Stempel, die Überschrift im Tod und die Zeilen der Kill-Liste sind größer als ihre Schrift
      const whole = (q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility === 'visible').map((e) => e.getBoundingClientRect()), rows = whole('.hu-kill');
      for (const [who, l] of [['Der Zettel', whole('.hu-marke.an')], ['„Hops gegangen“', whole('.hu-layer.an .hu-tot h2')]]) for (const a of l) for (const b of rows) if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) out.push(`${who} liegt auf der Kill-Liste`);
      texts.forEach((a, i) => { for (const b of texts.slice(i + 1)) if (a.part !== b.part && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) out.push(`„${a.text}“ liegt auf „${b.text}“`); });
      return texts.length > 2 ? out : ['nichts zu sehen'];
    }, [/strafe/.test(query) || name === 'Kurs']);
    for (const b of bad) { const k = b.replace(/ \d+ px/, ''); found.set(k, [...(found.get(k) ?? []), `${w}×${h} bei ${Math.round(hud * 100)} %${/(\d+ px)/.exec(b) ? ` ${/(\d+ px)/.exec(b)[1]}` : ''}`]); }
  }
  ok(`${name}: alles im Fenster, kein Text auf einem anderen, in sechs Fenstern bei 70, 100 und 140 %`, !found.size, [...found].map(([k, l]) => `\n     ${k}: ${l.join(', ')}`).join(''));
}
// Wer die Anzeige größer stellt, bekommt auch die Meldung in der Mitte nicht kleiner. Drei Zeilen passen zwischen Fadenkreuz und „Perfekt“, Tipps blendet das Hauptspiel bei Kills aus.
for (const [name, query] of [['ohne', ''], ['mit', '&set={"strafe":true}']]) {
  const out = [], plain = {}; await load('case=kill&gl=0' + query);
  for (const hud of [1, 1.2, max]) for (const [w, h] of [[900, 500], [1280, 720], [1920, 1080], [2560, 1440]]) {
    await page.evaluate((v) => { demo.settings.hudSize = v; }, hud); await page.setViewportSize({ width: w, height: h });
    const [size, low, high] = await page.evaluate(async () => {
      await new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); });
      demo.bus.emit('call', { to: 'me', big: 'Zurückgestuft', mid: 'Die Rohrzange hat dich 100 Punkte gekostet', small: 'Wieder Stufe 3 von 5: Lotse', tone: 'nach' }); await demo.step(0.1);
      const l = [...document.querySelectorAll('.hu-erfolg.an > *')], a = l[0].getBoundingClientRect(), b = l.at(-1).getBoundingClientRect();
      return [parseFloat(getComputedStyle(l[0]).fontSize), Math.round(b.bottom - b.height * 0.1 - document.querySelector('.hu-kette').getBoundingClientRect().top), Math.round(innerHeight / 2 + 14 - a.top)];
    }), at = `in ${w}×${h} bei ${Math.round(hud * 100)} %`;
    plain[w] ??= size;
    if (size < plain[w] * 0.99) out.push(`${size.toFixed(0)} statt ${plain[w].toFixed(0)} px ${at}`);
    if (low > 0) out.push(`${low} px auf „Perfekt“ ${at}`);
    if (high > 0) out.push(`${high} px am Fadenkreuz ${at}`);
  }
  ok(`Die Meldung in der Mitte schrumpft nicht, wenn man die Anzeige größer stellt (${name} Strafe-Hilfe)`, !out.length, out.join(' | '));
}
// Auf Kursen stehen Meldung und Tipp zugleich da. Ein einzeiliger bleibt frei, mit Schrift und Platz aus dem echten #tips der Hauptseite.
{
  const rule = /#tips \{ ([^}]*)\}/.exec(readFileSync(new URL('../../../index.html', import.meta.url), 'utf8'))[1], out = []; await load('case=finish&gl=0');
  await page.evaluate((css) => { document.body.append(Object.assign(document.createElement('div'), { id: 'tips', textContent: 'Leertaste halten, dann hüpfst du weiter, ohne zu bremsen', style: `${css};opacity:1;transform:translate(-50%,0)` })); }, rule);
  for (const hud of [1, 1.2]) for (const [w, h] of [[900, 500], [1280, 720], [1920, 1080], [2560, 1440]]) {
    await page.evaluate((v) => { demo.settings.hudSize = v; }, hud); await page.setViewportSize({ width: w, height: h });
    const over = await page.evaluate(async () => { await new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }); await demo.step(0.1); const b = document.querySelector('.hu-erfolg.an > :last-child')?.getBoundingClientRect(); return b?.height ? Math.round(b.bottom - b.height * 0.1 - document.querySelector('#tips').getBoundingClientRect().top) : 999; });
    if (over > 0) out.push(`${over} px in ${w}×${h} bei ${Math.round(hud * 100)} %`);
  }
  ok('Im Ziel liegt ein Tipp nicht auf dem Ergebnis', !out.length, out.join(' | '));
}
// Im Ziel steht darunter acht Sekunden lang die Zeile zum Duell, Schrift und Platz aus js/duell.js, und nach einem Duell nennt das Ergebnis Namen mit bis zu 16 Zeichen.
// Reicht der Platz unter dem Fadenkreuz nicht, rückt das Ergebnis hinauf und das Fadenkreuz macht so lange Pause: Im Ziel zielt keiner.
{
  const css = /#duell \{ ([^}]*)\}/.exec(readFileSync(new URL('../../../js/duell.js', import.meta.url), 'utf8'))[1], out = []; await load('case=finish&gl=0');
  await page.evaluate((css) => { const e = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'duell', innerHTML: '<kbd style="display:inline-block;font:inherit;line-height:1.1;padding:.05em .45em .07em">G</kbd> speichert deine Bestzeit für ein Duell' })); e.style.cssText = `${css};bottom:var(--hu-tipps);opacity:1;transform:translate(-50%,0)`; }, css);
  const SAY = [null, ['Du hast Containerkapitän geschlagen', '12,34 Sekunden Vorsprung', 'Neue Bestzeit: 0:32,93', 'vor'], ['Gleichstand', 'Du und Containerkapitän, auf die Hundertstel gleich', 'Deine Zeit: 1:02,93', ''], ['WWWWWWWWWWWWWWWW bleibt vorn', '0,06 Sekunden Rückstand', 'Deine Zeit: 1:02,93', 'nach']];
  for (const hud of [min, 1, max]) for (const [w, h] of [[360, 640], [420, 780], [620, 900], [900, 500], [1280, 720], [1920, 1080]]) {
    await page.evaluate((v) => { demo.settings.hudSize = v; }, hud); await page.setViewportSize({ width: w, height: h });
    out.push(...await page.evaluate(async ([SAY, hud]) => {
      await new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); });
      const out = [], text = (e) => { const r = document.createRange(); r.selectNodeContents(e); const q = r.getBoundingClientRect(), air = q.height * 0.1; return { left: q.left, right: q.right, top: q.top + air, bottom: q.bottom - air }; };
      for (const say of SAY) {
        for (const what of ['start', 'finish']) demo.bus.emit('course', { what, n: 6, of: 6, time: 62.93, best: 62.93, delta: -0.4 });
        if (say) demo.bus.emit('call', { to: 'me', big: say[0], mid: say[1], small: say[2], tone: say[3], sec: 6 });
        await demo.step(0.1);
        const rows = [...document.querySelectorAll('.hu-erfolg.an > *')].filter((e) => e.textContent), b = rows.map(text), at = `${say?.[0] ?? 'Ohne Duell'} in ${innerWidth}×${innerHeight} bei ${Math.round(hud * 100)} %`;
        if (rows.length !== 3) { out.push(`${at}: ${rows.length} Zeilen`); continue; }
        const under = b[2].bottom - document.querySelector('#duell').getBoundingClientRect().top, clock = [...document.querySelectorAll('.hu-zeit > *')].filter((e) => e.textContent).map(text), size = parseFloat(getComputedStyle(rows[2]).fontSize);
        if (under > 0) out.push(`${at}: ${under.toFixed(0)} px unter der Duell-Zeile`);
        for (const c of clock) if (b.some((r) => Math.min(r.right, c.right) > Math.max(r.left, c.left) && r.top < c.bottom)) out.push(`${at}: auf der Uhr`);
        if (b.some((r) => r.left < 2 || r.right > innerWidth - 2)) out.push(`${at}: ragt aus dem Fenster`);
        const aim = document.querySelector('.hu-aim'), seen = aim.getContext('2d').getImageData(0, 0, aim.width, aim.height).data.some((v) => v);
        if (seen && b[0].top < innerHeight / 2 + 14) out.push(`${at}: auf dem Fadenkreuz`);
        if (seen === document.documentElement.classList.contains('hu-angekommen')) out.push(`${at}: Fadenkreuz ${seen ? 'da' : 'weg'}, Strafe-Balken ${seen ? 'weg' : 'da'}`);
        if (hud >= 1 && size < 11) out.push(`${at}: kleine Zeile nur ${size.toFixed(1)} px`);
      }
      return out;
    }, [SAY, hud]));
  }
  ok('Im Ziel liegt die Zeile zum Duell nicht auf dem Ergebnis, auch mit langen Namen', !out.length, out.map((o) => `\n     ${o}`).join(''));
  await page.evaluate(async () => { demo.bus.emit('course', { what: 'restart', n: 0, of: 6, time: 0, best: 62.93 }); await demo.step(0.1); });
  ok('Beim nächsten Anlauf ist das Fadenkreuz sofort wieder da', await page.evaluate(() => { const c = document.querySelector('.hu-aim'); return !document.documentElement.classList.contains('hu-angekommen') && c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some((v) => v); }));
}
/* Liegt das Ziel über dem Bild, klebt die Zielmarke oben. Dort hängen Uhr, Rangliste und Kill-Liste: Auf denen liegt sie nie, egal wie lang der Auftrag ist.
   Nur die ältesten Kills darf sie verdecken, wenn es in kleinen Fenstern sonst bis ans Fadenkreuz ginge. */
{
  const out = new Map();
  for (const [rules, goal] of [['paket', { title: 'Neues Paket', text: 'Es fällt gerade vom Himmel' }], ['kartoffel', { title: 'Seemannsgarn hat die Kartoffel', text: 'Bleib auf Abstand', part: 0.4 }], ['sonder', { title: 'Doppelschicht: Dauerhaken und Blutdurst', text: 'Häng dich an alles. Der Pfeil zeigt dir den nächsten Gegner' }]]) {
    await page.setViewportSize({ width: 1600, height: 900 }); await load(`rules=${rules}&case=feed&gl=0`);
    for (const hud of [1, max]) for (const [w, h] of [[1600, 900], [960, 540], [640, 360], [480, 700], [360, 640]]) {
      await page.evaluate((v) => { demo.settings.hudSize = v; }, hud); await page.setViewportSize({ width: w, height: h });
      const r = await page.evaluate(async ([goal, newest]) => {
        await new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); });
        const all = (q) => [...document.querySelectorAll(q)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility === 'visible'), hits = new Set(); let n = 0;
        const words = (e) => { const r = document.createRange(); r.selectNodeContents(e); const q = r.getBoundingClientRect(), air = q.height * 0.18; return new DOMRect(q.left, q.top + air, q.width, q.height - 2 * air); }; // die Zeile ist höher als ihre Buchstaben
        for (let i = -12; i <= 12; i++) {
          const e = demo.camera.matrixWorld.elements, far = 900, X = i / 11 * far / demo.camera.projectionMatrix.elements[0], Y = far * 2, at = { x: e[0] * X + e[4] * Y - e[8] * far, y: e[1] * X + e[5] * Y - e[9] * far, z: e[2] * X + e[6] * Y - e[10] * far }; // so weit weg springt sie sofort hin
          demo.game.mode.hud = () => ({ ...goal, at }); await demo.step(0.004);
          const mark = all('.hu-ziel > *').map((e) => (e.tagName === 'B' ? words(e) : e.getBoundingClientRect())); n += mark.length > 2;
          for (const o of [...all('.hu-rang .hu-platz, .hu-auftrag .hu-strich'), ...all(`.hu-feed .hu-kill:nth-child(-n+${newest})`), ...all('.hu-zeit .hu-z, .hu-auftrag b, .hu-auftrag > span')]) {
            const q = /hu-(platz|strich|kill)/.test(o.className) ? o.getBoundingClientRect() : words(o);
            if (mark.some((m) => Math.min(m.right, q.right) - Math.max(m.left, q.left) > 1 && Math.min(m.bottom, q.bottom) - Math.max(m.top, q.top) > 1)) hits.add(o.textContent.slice(0, 24) || 'Balken');
          }
        }
        return { n, rows: all('.hu-feed .hu-kill:not(.alt)').length, hits: [...hits] };
      }, [goal, hud > 1 ? 2 : 3]);
      if (r.n < 20 || !r.rows || r.hits.length) out.set(`${rules} in ${w}×${h} bei ${Math.round(hud * 100)} %`, `${r.n} Blicke, ${r.rows} Kills: ${r.hits.join(', ')}`);
    }
  }
  await page.evaluate(() => localStorage.clear());
  ok('Die Zielmarke liegt oben weder auf der Uhr und dem Auftrag noch auf Rangliste oder Kill-Liste', !out.size, [...out].map((o) => `\n     ${o.join(': ')}`).join(''));
}
// Im Ziel schiebt das Hauptspiel rechts seine Ergebnistafel herein. Platz und Breite kommen hier aus dessen eigenem CSS, die Höhe ist die einer vollen Tafel.
for (const [id, file, em, query] of [['jagd', 'scheiben-bild.js', 21.4, 'rules=scheiben&case=jagd'], ['tour', 'tour-card.js', 19.4, 'case=finish']]) {
  const rule = new RegExp(`#${id} \\{ ([^}]*)\\}`).exec(readFileSync(new URL(`../../../js/${file}`, import.meta.url), 'utf8'))[1], bad = [];
  await load(query + '&gl=0');
  await page.evaluate(([id, css]) => { document.body.append(Object.assign(document.createElement('div'), { id, style: css })); }, [id, `${rule};height:${em}em;opacity:.8;transform:rotate(1.2deg)`]);
  for (const hud of [1, max]) for (const [w, h] of [[360, 640], [420, 780], [480, 700], [620, 900], [900, 500], [1280, 720], [1920, 1080]]) {
    await page.evaluate((v) => { demo.settings.hudSize = v; }, hud); await page.setViewportSize({ width: w, height: h });
    await page.evaluate(async () => { await new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }); demo.bus.emit('deed', { id: 'skim3', n: 7 }); for (let i = 0; i < 30 && !(i && document.querySelector('.hu-marke.an')); i++) await demo.step(0.3); }); // schmal wartet der Zettel, bis die Ansage weg ist
    bad.push(...await page.evaluate(([id, at]) => {
      const T = document.getElementById(id).getBoundingClientRect(), m = document.querySelector('.hu-marke.an'), over = (r) => Math.min(r.right, T.right) - Math.max(r.left, T.left) > 1 && Math.min(r.bottom, T.bottom) - Math.max(r.top, T.top) > 1, out = [];
      m?.getAnimations({ subtree: true }).forEach((a) => a.finish()); // der Stempel fällt groß herunter
      if (!m) out.push(`kein Zettel in ${at}`); else if (over((innerWidth < 700 ? m.querySelector('.hu-stempel') : m).getBoundingClientRect())) out.push(`auf dem Zettel in ${at}`); // schmal bleibt wenigstens der Stempel frei
      for (const e of document.querySelectorAll('.hu-zeit *')) for (const n of e.childNodes) if (n.nodeType === 3 && n.data.trim() && getComputedStyle(e).visibility === 'visible') { const r = document.createRange(); r.selectNodeContents(n); const q = r.getBoundingClientRect(), air = q.height * 0.18; if (q.width && over(new DOMRect(q.left, q.top + air, q.width, q.height - 2 * air))) out.push(`auf „${n.data.trim()}“ in ${at}`); }
      return out;
    }, [id, `${w}×${h} bei ${Math.round(hud * 100)} %`]));
    await page.evaluate(() => demo.step(8));
  }
  ok(`Ergebnistafel ${id === 'tour' ? 'der Tagestour' : 'der Scheibenjagd'}: liegt weder auf dem Zettel mit dem Stempel noch auf der Uhr`, !bad.length, bad.join(', '));
}
// Schmal reicht die Tafel der Tagestour bis über die Mitte. Das Ergebnis steht dann darunter, denn wer das Duell gewonnen hat, sagt nur diese Meldung.
{
  const rule = /#tour \{ ([^}]*)\}/.exec(readFileSync(new URL('../../../js/tour-card.js', import.meta.url), 'utf8'))[1], bad = []; await load('case=finish&gl=0&set={"map":"tour"}');
  await page.evaluate((css) => { document.body.append(Object.assign(document.createElement('div'), { id: 'tour', className: 'an', style: css })); }, `${rule};height:19.4em;opacity:.8;transform:rotate(1.2deg)`);
  for (const hud of [1, max]) for (const [w, h] of [[360, 640], [420, 780], [480, 700], [620, 900], [900, 500], [1280, 720]]) {
    await page.evaluate((v) => { demo.settings.hudSize = v; }, hud); await page.setViewportSize({ width: w, height: h });
    bad.push(...await page.evaluate(async (at) => {
      await new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); });
      for (const what of ['start', 'finish']) demo.bus.emit('course', { what, n: 6, of: 6, time: 62.93, best: 62.93, delta: -0.4 });
      demo.bus.emit('call', { to: 'me', big: 'Du hast Containerkapitän geschlagen', mid: '12,34 Sekunden Vorsprung', small: 'Neue Bestzeit: 0:32,93', tone: 'vor', sec: 6 }); await demo.step(0.1);
      const T = document.getElementById('tour').getBoundingClientRect(), tempo = document.querySelector('.hu-zahlen > b').getBoundingClientRect(), out = [];
      for (const e of document.querySelectorAll('.hu-erfolg.an > *')) { const r = document.createRange(); r.selectNodeContents(e); const q = r.getBoundingClientRect(), air = q.height * 0.18, hits = (o) => Math.min(q.right, o.right) - Math.max(q.left, o.left) > 1 && Math.min(q.bottom - air, o.bottom) - Math.max(q.top + air, o.top) > 1; for (const [name, o] of [['der Tafel', T], ['dem Tempo', tempo]]) if (hits(o)) out.push(`„${e.textContent}“ auf ${name} ${at}`); }
      return out.length || document.querySelectorAll('.hu-erfolg.an > *').length === 3 ? out : [`keine Meldung ${at}`];
    }, `in ${w}×${h} bei ${Math.round(hud * 100)} %`));
  }
  ok('Tagestour: Tafel und Tempo lassen das Ergebnis vom Duell frei', !bad.length, bad.join(' | '));
}
// Der Zettel mit dem Link lässt frei, was man zum Spielen braucht, auch wenn der Killfeed voll ist
await load('case=opened&gl=0'); await page.evaluate(() => { const f = demo.foes(); f.forEach((o, i) => { o.name = i % 2 ? 'WWWWWWWWWWWWWWWW' : 'Löschkran-Günter'; }); for (let i = 0; i < 5; i++) demo.kill(f[i], f[i + 1], i % 4, ['head']); return demo.step(0.1); }); const over = [];
for (const hud of [min, 1, max]) for (const [w, h] of [[360, 640], [420, 780], [480, 700], [620, 900], [900, 500], [1280, 720], [1600, 900]]) {
  await page.evaluate((v) => { demo.settings.hudSize = v; }, hud); await page.setViewportSize({ width: w, height: h });
  over.push(...await page.evaluate(async ([w, h, hud]) => {
    await new Promise((ok) => { requestAnimationFrame(() => requestAnimationFrame(ok)); }); const box = (s) => document.querySelector(s).getBoundingClientRect(), p = box('.hu-post'), r = Math.min(w, h) * 0.12, aim = { left: w / 2 - r, right: w / 2 + r, top: h / 2 - r, bottom: h / 2 + r }, out = [];
    if (!document.querySelector('.hu-post.an') || p.width < 60 || document.querySelectorAll('.hu-feed .hu-kill').length < 5) out.push('Zettel oder Killfeed fehlt');
    for (const [name, q] of [['Fadenkreuz', aim], ['Uhr', box('.hu-zeit')], ['Killfeed', box('.hu-feed')], ['Rangliste', box('.hu-rang')], ['Tempo', box('.hu-zahlen')]]) if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1) out.push(`${name} in ${w}×${h} bei ${hud}: ${[p.left, p.top, p.right, p.bottom].map(Math.round)} auf ${[q.left, q.top, q.right, q.bottom].map(Math.round)}`);
    return out;
  }, [w, h, hud]));
}
ok('Der Zettel mit dem Link verdeckt weder Fadenkreuz noch Uhr, Killfeed, Rangliste oder Tempo', !over.length, over.join(' | '));
}

if (part === 'handy') {
/* Am Handy startet nichts, stattdessen geht der Link raus */
await touch(true);
await page.addInitScript(() => { // how: was das Teilen-Fenster und die Zwischenablage tun. Ohne Eintrag klappt es.
  window.how = {}; window.sent = [];
  const fake = (kind) => async (v) => { sent.push([kind, v]); if (how[kind]) throw new DOMException('geht nicht', how[kind]); };
  Object.defineProperty(navigator, 'share', { configurable: true, value: fake('share') });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: fake('copy') } });
  document.execCommand = () => { sent.push(['old']); return false; };
});
const sent = () => page.evaluate(() => JSON.stringify(sent.splice(0))), how = (v) => page.evaluate((v) => { how = v; }, v), idle = async () => (await calls('onPlay')).length === 0 && await page.locator('.hu-game.an').count() === 0;
const home = 'https://hops.example/spiel', go = box('Link');
await page.setViewportSize({ width: 390, height: 844 }); await load(`state=menu&gl=0&home=${home}`);
ok('Aus Spielen wird Link schicken, darüber steht, warum', !await shows('^Spielen') && /Rechner.*Link schicken$/.test(await go.textContent()), await go.textContent());
ok('Kein Schild, keine Tasten', !await page.locator('.hu-schild').isVisible() && await help.count() === 0);
await go.click(); let out = await sent(); ok('Antippen öffnet das Teilen-Fenster mit dem Link', out === JSON.stringify([['share', { title: 'HOPS', url: home }]]) && await idle() && await board.count() === 0, out);
await how({ share: 'AbortError' }); await go.click(); out = await sent(); ok('Abgebrochen ist kein Fehler', JSON.parse(out).length === 1 && await board.count() === 0 && /Link schicken$/.test(await go.textContent()), out);
await how({ share: 'NotAllowedError' }); await go.click(); await page.waitForTimeout(80); out = await sent();
ok('Teilen verboten: Der Link liegt in der Zwischenablage, der Knopf sagt es', out.includes(`["copy","${home}"]`) && /Link kopiert$/.test(await go.textContent()) && await board.count() === 0, `${out} ${await go.textContent()}`);
await page.waitForTimeout(2900); ok('danach steht da wieder Link schicken', /Link schicken$/.test(await go.textContent()));
await how({ share: 'NotAllowedError', copy: 'NotAllowedError' }); await go.click(); await page.waitForTimeout(400); const marked = await page.evaluate(() => String(getSelection()));
ok('Auch die gesperrt: Der Link steht zum Markieren da', await board.getByText(home).isVisible() && marked === home && await idle(), `„${marked}“`);
await board.getByRole('button', { name: 'Fertig' }).click();
await page.evaluate(() => { delete navigator.share; Object.defineProperty(navigator, 'share', { value: undefined }); }); await how({}); await go.click(); await page.waitForTimeout(80); ok('Ganz ohne Teilen-Fenster wird kopiert', (await sent()).includes('copy') && /Link kopiert$/.test(await go.textContent()));
await load(`state=menu&gl=0&home=${home}`); await how({ share: 'NotAllowedError', copy: 'NotAllowedError' }); await go.click(); await board.waitFor(); ok('Kein Rahmen, auch nicht beim allerersten Antippen', await page.evaluate(() => !document.activeElement.matches(':focus-visible'))); await board.getByRole('button', { name: 'Fertig' }).click(); await sent();
await page.locator('.hu-stack').getByLabel('Dein Name', { exact: true }).click(); await page.keyboard.press('Enter'); ok('Die Eingabetaste im Namen schickt nichts los', await sent() === '[]' && await idle());
const done = () => board.getByRole('button', { name: 'Fertig' }).click(); // schmal liegt die Tafel über der Liste
await box('^Karte').click(); await board.getByRole('radio', { name: 'Freibad' }).click(); await done(); await box('Figur').click(); await board.getByRole('radio').nth(2).click(); await done(); ok('Karte und Figur kann man trotzdem aussuchen', await S('map') === 'freibad' && await S('skin') === 2);
await box('Stempelkarte').click(); ok('Die Stempelkarte geht auf', await board.locator('.hu-stempel').count() > 0); await done(); await box('Optionen').click(); ok('Optionen auch', await board.getByRole('tab').count() === 6);
await load(`state=menu&gl=0&case=online&home=${home}#K7QXM`); await go.click(); out = await sent(); ok('Mit Raumlink geht der Raum mit', out.includes(`"${home}#K7QXM"`) && await idle(), out);
await box('^Gegner').click(); for (const n of ['Online zocken', 'Eigenen Raum aufmachen']) await board.getByRole('button', { name: n }).click(); ok('Auch online startet nichts', (await sent()).split('share').length === 3 && await idle());
await load(`state=menu&gl=0&home=${home}#K7QXM`); await go.click(); out = await sent(); ok('Auch wenn das Handy selbst kein Online hat: Der Rechner braucht den Code', out.includes(`"${home}#K7QXM"`) && await idle(), out);
await page.evaluate(() => { location.hash = ''; }); await load(`state=menu&gl=0&home=${home}#kapitel-3`); await go.click(); out = await sent(); ok('Ein fremder Anker geht nicht mit', out.includes(`"${home}"`), out);
await page.evaluate(() => { location.hash = ''; }); await load('state=menu&gl=0'); await go.click(); out = await sent(); ok('Ohne home zählt die Adresse der Seite', out.includes(`"url":"${base}?state=menu&gl=0`), out);
// Unten klebt der Balken der Hauptseite. Er darf weder die Liste noch eine Tafel verdecken.
for (const [w, h] of [[390, 844], [360, 640], [844, 390], [667, 375]]) {
  await page.setViewportSize({ width: w, height: h }); await load('state=menu&gl=0'); const wrong = [];
  const edge = (sel) => page.evaluate((s) => { const e = document.querySelector(s).getBoundingClientRect(), bar = document.querySelector('#touch').getBoundingClientRect(); return { top: Math.round(e.top), left: Math.round(e.left), right: Math.round(innerWidth - e.right), room: Math.round(bar.top - e.bottom), bar: Math.round(bar.height) }; }, sel);
  const t = await edge('.hu-stack'); ok(`Die Liste steht über dem Balken in ${w}×${h}`, t.bar > 30 && t.top >= 0 && t.room >= 0, JSON.stringify(t));
  for (const n of ['Karte', 'Spielart', 'Gegner', 'Waffe', 'Figur', 'Aufkleber', 'Stempelkarte', 'Optionen']) {
    await page.evaluate((n) => [...document.querySelectorAll('.hu-layer.an .hu-box')].find((e) => e.textContent.startsWith(n)).click(), n); await page.evaluate(() => Promise.all(document.querySelector('.hu-board').getAnimations().map((a) => a.finished)));
    const b = await edge('.hu-board'); if (b.top < 0 || b.left < 0 || b.right < 0 || b.room < 0) wrong.push(`${n} ${JSON.stringify(b)}`);
    await page.evaluate(() => document.querySelector('.hu-zu').click());
  }
  ok(`Die Tafeln auch in ${w}×${h}`, !wrong.length, wrong.join());
}

}

if (part === 'pad') {
await load('state=menu&gl=0');
// Der Controller selbst kommt aus js/pad.js, hier zählt nur, was das Menü daraus macht
const device = (on, more = {}) => page.evaluate(async ([on, more]) => { const { PAD } = await import('/js/pad.js'); Object.assign(PAD, { on, there: true, kind: 'xbox', held: false }, more); demo.bus.emit('device', { pad: PAD.on, there: PAD.there, kind: PAD.kind }); }, [on, more]);
const nav = async (...list) => { let r; for (const k of list) r = await page.evaluate((k) => demo.ui.nav(k), k); return { ...await at(), r }; };
const ring = () => page.evaluate(() => { const e = document.activeElement, q = getComputedStyle(e.querySelector('.hu-front') ?? e); return q.outlineStyle === 'solid' && parseFloat(q.outlineWidth) >= 2; });
const plain = await keys();
await device(true);
ok('Mit Controller zeigt die Hilfe seine Knöpfe', await keys() === 'Linker Stick Laufen,LB Hüpfen,R3 Sliden,RB Greifhaken,RT Schießen,LT Zielen,Y Waffen,X Nachladen,Steuerkreuz hoch Aufkleber', await keys());
await device(true, { kind: 'ps' }); ok('bei PlayStation die von dort', /L1 Hüpfen/.test(await keys()) && /△ Waffen/.test(await keys()), await keys());
await device(true); await page.evaluate(() => document.activeElement.blur());
ok('Ohne Fokus springt der erste Druck auf Spielen', /^Spielen/.test((await nav('ok')).name) && (await calls('onPlay')).length === 0 && await ring());
const way = []; for (const k of ['down', 'right', 'down', 'down', 'down']) way.push((await nav(k)).name.split(':')[0]);
ok('In der Liste geht es Zeile für Zeile, zur Seite liegt nichts', way.join() === 'Karte,Karte,Spielart,Gegner,Waffe', way.join());
await nav('up', 'up', 'up'); let a = await nav('ok'); ok('ok öffnet die Tafel, der Fokus steht auf der gewählten Karte', await board.count() === 1 && a.name === 'Kranplatz' && await ring(), JSON.stringify(a));
a = await nav('right'); ok('Wandern wählt noch nicht aus', a.name !== 'Kranplatz' && await S('map') === 'kranplatz', a.name);
await nav('ok'); ok('ok wählt aus, die Tafel bleibt', await S('map') !== 'kranplatz' && await board.count() === 1, await S('map'));
await nav('down', 'down', 'down', 'down', 'down'); ok('Ganz unten rollt die Tafel mit', await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(), b = document.querySelector('.hu-body').getBoundingClientRect(); return !!document.activeElement.closest('.hu-board') && r.bottom <= b.bottom + 1 && r.top >= b.top - 1; }), (await at()).name);
a = await nav('back'); ok('back schließt die Tafel, der Fokus geht zurück', await board.count() === 0 && /^Karte/.test(a.name), a.name);
ok('back ohne Tafel macht im Menü nichts', (await nav('back')).r === false);
await box('Optionen').click(); a = await nav('tabR', 'tabR'); ok('tabR wechselt den Reiter', a.name === 'Controller' && await ring() && await board.getByText('PlayStation').count() === 0 && await board.getByText('ist da').count() === 1, a.name);
await nav('down'); const was = await S('padSens'); a = await nav('right'); ok('Schieber: rechts stellt höher', await S('padSens') > was && a.r === true, `${was} ${await S('padSens')}`);
await nav('left'); ok('links wieder zurück', await S('padSens') === was);
await nav('down', 'down', 'down', 'down', 'down', 'ok'); ok('Schalter mit ok', await S('padInvert') === true, (await at()).name);
/* Knöpfe belegen */
// Die Meldung ist ganz zu sehen, und das Feld liegt frei darunter
const clear = (row) => page.evaluate((row) => { const q = (e) => e.getBoundingClientRect(), m = document.querySelector('.hu-meldung'), c = [...document.querySelectorAll('.hu-taste')].find((e) => e.firstChild.textContent === row).querySelector('button'), b = q(document.querySelector('.hu-board .hu-body')), t = q(document.querySelector('.hu-tabs')), r = q(m), k = q(c); return { ok: !!m.textContent && Math.abs(r.top - t.bottom) < 2 && r.bottom <= k.top + 1 && k.bottom <= b.bottom, m: [r.top, r.bottom], t: t.bottom, k: [k.top, k.bottom] }; }, row);
{ const cell = (row, i) => board.locator('.hu-taste', { hasText: row }).first().locator('button').nth(i), press = (c) => page.evaluate(async (c) => { const { PAD } = await import('/js/pad.js'); PAD.grab?.(c); return !!PAD.grab; }, c), says = () => board.locator('.hu-meldung').textContent();
  await cell('Springen', 1).click(); ok('Feld wartet auf einen Knopf', await cell('Springen', 1).textContent() === 'Knopf drücken'); await page.keyboard.press('KeyJ'); ok('Eine Taste zählt nicht', /Tastatur/.test(await says()) && await cell('Springen', 1).textContent() === 'Knopf drücken');
  await page.keyboard.press('Escape'); ok('Esc bricht ab', await cell('Springen', 1).textContent() === 'A' && await press('Pad3') === false);
  await device(true); await cell('Nächste Waffe', 0).click(); await press('Pad5'); ok('RB auf Nächste Waffe, der Haken bekommt Y', (await S('padKeys')).next[0] === 'Pad5' && (await S('padKeys')).hook.join() === 'Pad3' && /Getauscht.*Greifhaken.*Y/.test(await says()), await says());
  let v = await clear('Nächste Waffe'); ok('Die Meldung klebt unter den Reitern, das Feld bleibt frei', v.ok, JSON.stringify(v)); await page.screenshot({ path: '/tmp/meldung.png' });
  await page.evaluate(() => { const b = document.querySelector('.hu-board .hu-body'), c = [...document.querySelectorAll('.hu-taste')].find((e) => e.firstChild.textContent === 'Waffe 3'); b.scrollTop += c.getBoundingClientRect().top - document.querySelector('.hu-tabs').getBoundingClientRect().bottom - 2; });
  await page.evaluate(() => [...document.querySelectorAll('.hu-taste')].find((e) => e.firstChild.textContent === 'Waffe 3').querySelector('button').click()); v = await clear('Waffe 3'); ok('Auch ein Feld ganz oben am Rand wird nicht verdeckt', v.ok, JSON.stringify(v)); await page.keyboard.press('Escape');
  await device(true); ok('Die Hilfe im Menü nennt die neuen', /Y Greifhaken/.test(await keys()) && /RB Waffen/.test(await keys()), await keys());
  await cell('Aufkleber', 0).click(); await page.keyboard.press('Delete'); ok('Entf macht leer', (await S('padKeys')).sticker.length === 0 && await cell('Aufkleber', 0).textContent() === '');
  const empty = async (row, i = 0) => await cell(row, i).textContent() === '';
  await device(true); await cell('Nachladen', 0).click(); await press('Pad2'); ok('Derselbe Knopf noch mal: Feld leer, der Knopf ist frei', await empty('Nachladen') && !Object.values(await S('padKeys')).flat().includes('Pad2') && /X ist jetzt frei.*Nachladen/.test(await says()), await says());
  await device(true); await cell('Nächste Waffe', 1).click(); await board.getByRole('button', { name: 'Feld leeren' }).click(); ok('Auch per Klick auf „Feld leeren“, der erste bleibt', await empty('Nächste Waffe', 1) && (await S('padKeys')).next.join() === 'Pad5', await says());
  await page.evaluate(() => demo.step(0.2)); // die Uhr hier ist gestellt, der geschluckte Klick läuft sonst nie ab
  await cell('Waffe 1', 0).click(); ok('Ein leeres Feld hat nichts zu leeren', await board.getByRole('button', { name: 'Feld leeren' }).count() === 0); await page.keyboard.press('Escape');
  await cell('Waffe 1', 0).click(); const on10 = await cell('Waffe 1', 0).textContent(); await page.evaluate(() => demo.step(10.5)); ok('Nach zehn Sekunden ohne Knopf hört das Warten auf', on10 === 'Knopf drücken' && await empty('Waffe 1') && await press('Pad3') === false && await board.count() === 1);
  await cell('Pause', 0).click(); await page.keyboard.press('Delete'); ok('Die Pause bleibt nie ohne Knopf', /braucht/.test(await says()) && (await S('padKeys')).pause.join() === 'Pad9'); await press('Pad8'); ok('umlegen geht', (await S('padKeys')).pause.join() === 'Pad8' && (await S('padKeys')).scores.join() === 'Pad9', await says());
  await cell('Zielen', 0).click(); await board.locator('.hu-l').first().click(); ok('Daneben geklickt: doch nicht', await cell('Zielen', 0).textContent() === 'LT' && await press('Pad3') === false); await device(true); }
ok('Rollen geht auch ohne Fokus', await page.evaluate(() => demo.ui.scroll(5000) && demo.ui.scroll(-5000) && document.querySelector('.hu-body').scrollTop === 0));
await board.getByRole('button', { name: 'Zurücksetzen' }).click(); ok('Zurücksetzen nimmt die Vorgaben', await S('padInvert') === false && await S('padSens') === DEFAULTS.padSens && JSON.stringify(await S('padKeys')) === JSON.stringify(DEFAULTS.padKeys));
await device(false, { there: false }); ok('Ohne Controller steht da, was zu tun ist', await board.getByText('drück irgendeinen Knopf').count() === 1); await nav('tabL', 'back');
ok('Mit Maus und Tastatur steht alles wie vorher da', await keys() === plain && await page.evaluate(() => !document.querySelector('.hu').classList.contains('pad')), await keys());
/* Pause */
await load('state=pause&gl=0'); await page.locator('.hu-pause.an').waitFor(); await device(true); a = await nav('down'); ok('Pause: Der Fokus wandert', !/^Weiter/.test(a.name), a.name);
await nav('back'); ok('back spielt weiter', (await calls('onResume')).length === 1);
await load('state=pause&gl=0'); await page.locator('.hu-pause.an').waitFor(); await device(true); await nav('start'); ok('start auch', (await calls('onResume')).length === 1);
/* Endtafel */
await load('state=end&gl=0&freeze=1'); await device(true, { held: true }); await page.evaluate(() => { demo.ui.show('game'); demo.ui.show('end'); demo.step(6); });
ok('Endtafel: Solange ein Knopf gehalten wird, zündet nichts', await page.locator('.hu-reihe.scharf').count() === 0);
await device(true); await page.evaluate(() => demo.step(1.2)); a = await at(); const starts = (await calls('onPlay')).length;
ok('danach sind die Knöpfe scharf', await page.locator('.hu-reihe.scharf').count() === 1, a.name); await page.evaluate(() => document.activeElement.blur()); a = await nav('right'); await ring(); await nav('ok');
ok('und ok startet', (await calls('onPlay')).length === starts + 1, a.name);
/* Abstimmung auf der Endtafel */
{ const sent = () => page.evaluate(() => JSON.stringify(demo.calls.filter((c) => c[0] === 'onVote').map((c) => c[1]))), again = (sec) => page.evaluate((sec) => { demo.step(0.1); demo.calls.length = 0; demo.show('pause'); demo.show('end'); demo.poll(20); return demo.step(sec); }, sec), voted = (key) => page.evaluate((key) => document.querySelector(`.hu-zettel.${key} [aria-checked=true] b`)?.textContent ?? '', key);
  // Von jedem Knopf aus in alle vier Richtungen: Was davon nie an die Reihe kommt, ist ohne Maus nicht zu bedienen
  const missed = () => page.evaluate(() => { const end = document.querySelector('.hu-layer.an:has(.hu-ende)'), all = [...end.querySelectorAll('button, input')].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility === 'visible'), seen = new Set(); document.activeElement.blur(); demo.ui.nav('down'); const todo = [document.activeElement]; while (todo.length) { const e = todo.pop(); if (seen.has(e) || !all.includes(e)) continue; seen.add(e); for (const way of ['up', 'down', 'left', 'right']) { e.focus(); demo.ui.nav(way); todo.push(document.activeElement); } } return [all.length, all.filter((e) => !seen.has(e)).map((e) => e.getAttribute('aria-label') || e.textContent || e.tagName).join()]; });
  await page.evaluate(() => localStorage.clear()); await load('case=poll&gl=0'); await device(true); await again(1.2); a = await nav('ok'); ok('Abstimmung: Der erste Druck landet auf dem Stimmzettel und stimmt noch nicht ab', a.name === 'Frei für alle' && a.group === 'Spielart' && await ring() && await sent() === '[]', JSON.stringify(a));
  a = await nav('right'); ok('Wandern stimmt nicht ab', a.name === 'Waffenleiter' && await sent() === '[]', a.name); await nav('ok'); await page.waitForTimeout(80); await page.evaluate(() => demo.step(0.1)); a = await at();
  ok('ok stimmt ab, der Rahmen bleibt stehen', await sent() === '[{"rules":"leiter"}]' && await voted('rules') === 'Waffenleiter' && /^Waffenleiter/.test(a.name) && await ring(), `${await sent()} ${a.name}`);
  a = await nav('down', 'down'); ok('Darunter kommen die Karten', a.group === 'Karte', JSON.stringify(a)); await nav('ok'); await page.waitForTimeout(80); await page.evaluate(() => demo.step(0.1)); const pick = await voted('map'); ok('auch da stimmt ok ab', pick !== '' && (await at()).name.startsWith(pick), pick);
  a = await nav('up', 'up', 'up'); ok('Über den Spielarten liegt „Nochmal dasselbe“', a.name === 'Nochmal dasselbe', a.name); await nav('ok'); await page.waitForTimeout(80); await page.evaluate(() => demo.step(0.1)); ok('und wählt beides', await voted('rules') === 'Frei für alle' && await voted('map') === 'Kranplatz', `${await voted('rules')} ${await voted('map')}`);
  await page.evaluate(() => { demo.vote('me', { rules: 'kartoffel' }); document.activeElement.blur(); return demo.step(0.1); }); ok('Wer schon gewählt hat, steht zuerst auf seiner Wahl', /^Heiße Kartoffel/.test((await nav('ok')).name), (await at()).name);
  await again(0.1); await nav('ok', 'ok', 'ok'); const spam = await sent(); await page.evaluate(() => demo.step(1)); await nav('ok'); ok('Wer beim Aufgehen noch A drückt, hat nicht abgestimmt', spam === '[]' && await sent() === '[{"rules":"ffa"}]', `${spam} ${await sent()}`);
  await again(0.6); await nav('down', 'right', 'ok'); ok('Wer dorthin gewandert ist, meint es ernst und muss nicht warten', await sent() === '[{"rules":"leiter"}]', await sent());
  await again(0.6); await nav('down'); await page.evaluate(() => { for (const f of demo.game.fighters) demo.vote(f.id, { map: 'freibad', rules: 'leiter' }); demo.calls.length = 0; return demo.step(4); }); const late = [(await nav('ok')).name]; await page.evaluate(() => document.activeElement.blur()); late.push((await nav('ok')).name); ok('Ist entschieden, stimmt ok nicht mehr ab, und der nächste Druck landet auf „Menü“', await sent() === '[]' && /^Frei für alle/.test(late[0]) && late[1] === 'Menü', late.join());
  for (const [w, h] of [[1280, 720], [900, 500], [640, 360], [360, 640]]) { await page.setViewportSize({ width: w, height: h }); for (const query of ['case=poll,voted,photo,clip', 'state=end&case=online,win,clip', 'case=win,clip']) { await load(query + '&gl=0'); await device(true); await page.evaluate(() => demo.step(1.2)); const [n, rest] = await missed(); ok(`Alles auf der Endtafel erreichbar in ${w}×${h}, ${query}`, n > (query.includes('poll') ? 17 : 3) && !rest, `${n} Knöpfe, nie erreicht: ${rest}`); } }
  await page.setViewportSize({ width: 1280, height: 720 }); }
/* Der Weg durch lange Seiten: hoch kommt man an denselben Zeilen vorbei wie runter, erst ganz oben stehen die Reiter */
const open = (t) => page.evaluate((t) => { [...document.querySelectorAll('.hu-layer.an .hu-box')].find((e) => e.textContent.startsWith(t)).click(); return Promise.all(document.querySelector('.hu-board').getAnimations().map((a) => a.finished)).then(() => 0); }, t);
const walk = (way, n = 60) => page.evaluate(([way, n]) => { const body = document.querySelector('.hu-board .hu-body'), out = []; for (let i = 0; i < n; i++) { const was = document.activeElement, top = body.scrollTop; demo.ui.nav(way); const e = document.activeElement; if (e === was && Math.abs(body.scrollTop - top) < 1) break; if (e !== was) out.push(e.closest('.hu-zeile, .hu-taste')?.firstChild.textContent ?? e.textContent); } return out; }, [way, n]);
for (const [w, h] of [[1280, 720], [360, 640], [900, 500]]) {
  await page.setViewportSize({ width: w, height: h }); await load('state=menu&gl=0'); await device(true); await open('Optionen');
  for (const tab of ['Maus', 'Tasten', 'Controller', 'Bild und Ton', 'Fadenkreuz', 'Anzeige']) {
    if (tab !== 'Maus') await nav('tabR');
    const down = await walk('down'), up = await walk('up'), want = [...down.slice(0, -1).reverse(), tab, 'Fertig'];
    ok(`${w}×${h}, ${tab}: hoch liegt dasselbe wie runter, dann der Reiter, dann „Fertig“`, down.length > 2 && up.join() === want.join(), `${down.join()} | ${up.join()}`);
  }
}
await nav('down'); a = await nav('tabL', 'down', 'down'); ok('In einer Auswahl steht man zuerst auf dem, was gilt', a.on && a.group === 'Farbe', JSON.stringify(a));
ok('Gewählt und angesteuert sehen verschieden aus', await page.evaluate(() => { const b = document.querySelectorAll('.hu-farben button'); return !getComputedStyle(b[0]).boxShadow.includes(getComputedStyle(b[0]).outlineColor); }));
a = await nav('up', 'up'); ok('Auf den Reitern blättern links und rechts gleich um', a.name === 'Fadenkreuz' && (await nav('right')).name === 'Anzeige' && await board.getByText('Killfeed').count() === 1 && (await nav('left')).on, a.name);
await nav('back'); await open('Figur'); const line = () => board.locator('p').innerText(), mine = await line(); await nav('right'); const his = await line(); await nav('left'); ok('Der Spruch gehört zur Figur, auf der man steht', his !== mine && await line() === mine, `${mine} | ${his}`);
await nav('back'); await open('Stempelkarte'); const top = () => page.evaluate(() => document.querySelector('.hu-body').scrollTop); await nav('down', 'down', 'down', 'down'); const low = await top(); await nav('up');
ok('Stempelkarte: runter rollt, hoch rollt erst wieder zurück', low > 100 && await top() < low && !/Fertig/.test((await at()).name), `${low} ${await top()}`);
await nav('back'); await open('Stempelkarte'); a = await nav('tabR'); const b2 = await nav('tabR'); ok('Die Schultern blättern auch im Register', /^Kills/.test(a.name) && /^Spielarten/.test(b2.name) && /^Kills/.test((await nav('tabL')).name), `${a.name} | ${b2.name}`);
for (const [w, h] of [[1280, 720], [360, 640]]) {
  await page.setViewportSize({ width: w, height: h }); await load('state=menu&gl=0'); await device(true); await open('Optionen'); await nav('tabR', 'tabR'); await walk('down');
  const q = await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(), i = document.querySelector('.hu-body'); return { name: document.activeElement.textContent, free: i.getBoundingClientRect().bottom - r.bottom, fade: parseFloat(getComputedStyle(i, '::after').height) }; });
  ok(`${w}×${h}: Der letzte Knopf steht nicht im Verlauf`, q.name === 'Zurücksetzen' && q.free >= q.fade - 1, JSON.stringify(q));
}
await nav('back'); await open('Stempelkarte'); await nav('down'); const reg = await at(); await nav('down'); const sunk = await top(); a = await nav('up', 'right'); await page.waitForTimeout(700);
ok('Register in zwei Reihen: runter rollt gleich, rechts springt zur nächsten Gruppe', sunk > 0 && /^Movement/.test(reg.name) && /^Kills/.test(a.name) && await top() > sunk, `${reg.name} ${sunk} | ${a.name} ${await top()}`);
await nav('back'); await open('Karte'); await walk('down'); await walk('up', 3); const mid = await top(); await walk('up', 1);
ok('In der obersten Reihe sieht man auch wieder, was darüber steht', mid > 0 && await top() === 0 && (await at()).group === 'Karte', `${mid} ${await top()} ${(await at()).name}`);
for (const w of [360, 390, 420, 560]) { await page.setViewportSize({ width: w, height: 760 }); await load('state=menu&gl=0'); await open('Optionen'); const rows = await page.locator('.hu-tabs button').evaluateAll((l) => new Set(l.map((e) => Math.round(e.getBoundingClientRect().top))).size); ok(`Alle Reiter in einer Reihe bei ${w}`, rows === 1, rows); }
/* Menüknopf und Vollbild */
await page.setViewportSize({ width: 1280, height: 720 }); await load('state=menu&gl=0'); await device(true); await nav('start'); ok('Der Menüknopf spielt los', (await calls('onPlay')).length === 1);
await load('state=menu&gl=0'); await device(true); await open('Karte'); await nav('right', 'ok', 'start'); ok('auch von einer Tafel aus, mit der neuen Karte', (await calls('onPlay')).length === 1 && await S('map') !== 'kranplatz');
await load('state=menu&gl=0'); await device(true); await nav('up', 'up', 'right', 'right'); ok('Neben dem Namen liegt das Vollbild', await page.evaluate(() => document.activeElement.classList.contains('hu-fs')) && await ring()); await page.evaluate(() => { demo.ui.onFullscreen = () => demo.calls.push(['onFullscreen']); }); await nav('ok'); ok('und geht an', (await calls('onFullscreen')).length === 1);
/* Lange Endtafel */
await page.setViewportSize({ width: 360, height: 640 }); await load('state=end&gl=0&freeze=1&bots=15'); await device(true);
ok('Die Tabelle am Ende rollt', await page.evaluate(() => { const t = document.querySelector('.hu-ende .hu-scroll'); return t.scrollHeight > t.clientHeight + 2 && demo.ui.scroll(60) && t.scrollTop > 0 && demo.ui.nav('down') && t.scrollTop > 60; }));
for (const [w, h] of [[360, 640], [900, 500]]) {
  await page.setViewportSize({ width: w, height: h }); await load('state=menu&gl=0'); await device(true); await page.evaluate(() => [...document.querySelectorAll('.hu-layer.an .hu-box')].find((e) => e.textContent.includes('Optionen')).click()); await nav('tabR', 'tabR');
  const off = await page.evaluate(() => { const b = document.querySelector('.hu-body').getBoundingClientRect(); return [...document.querySelectorAll('.hu-body :is(button, input, b, small)')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > b.right + 1 || r.left < b.left - 1); }).map((e) => e.textContent); });
  ok(`Die Seite passt in ${w}×${h}`, !off.length, off.join()); await page.screenshot({ path: `/tmp/pad-${w}.png` });
}
}

if (part === 'admin') {
const PAUSE = 'state=pause&freeze=1&gl=0', ONLINE = `${PAUSE}&case=online&admin=1`;
const sent = () => calls('onAdmin'), last = async () => JSON.stringify((await sent()).at(-1)), step = (s = 0.05) => page.evaluate((s) => demo.step(s), s);
const tab = async (name) => { await board.getByRole('tab', { name }).click(); await step(); };
const on = (name) => board.getByRole('radio', { name, exact: true }).getAttribute('aria-checked').then((v) => v === 'true');
const rule = (group, name) => board.getByRole('radiogroup', { name: group, exact: true }).getByRole('radio', { name, exact: true });
const held = (l) => l.evaluate((e) => e === document.activeElement);

/* Recht */
await load(PAUSE); ok('Ohne Recht keine Zeile, keine Taste in der Hilfe, ui.admin() sagt nein', !await shows('Admin') && !(await keys()).includes('Admin') && await page.evaluate(() => demo.ui.admin()) === false && await board.count() === 0);
await load(`${PAUSE}&admin=1`); ok('Mit Recht steht die Zeile da, und die Hilfe nennt P', await shows('^Admin$') && (await keys()).endsWith('P Admin'), await keys());

/* Maus: Regeln */
await box('^Admin$').click(); ok('Das Fach öffnet die Tafel bei den Regeln', await board.getByRole('tab', { name: 'Regeln' }).getAttribute('aria-selected') === 'true' && await board.getByRole('radiogroup').count() === 9);
await rule('Tempo', 'Irre').click(); await step(); ok('Ein Klick schickt nur das Geänderte', await last() === '{"do":"set","rules":{"pace":2}}' && await on('Irre'), await last());
ok('Auf dem Fach steht, wie viel verstellt ist', await shows('1 Regel verstellt'));
const many = (await sent()).length; await rule('Tempo', 'Irre').click(); ok('Noch mal dasselbe schickt nichts', (await sent()).length === many);
await page.evaluate(() => { demo.taub = true; }); await rule('Leben', '200').click(); await step(); ok('Lehnt das Match ab, zeigt die Tafel weiter, was gilt', await last() === '{"do":"set","rules":{"hp":200}}' && await rule('Leben', '100').getAttribute('aria-checked') === 'true');
await page.evaluate(() => { demo.taub = false; demo.admin.rules.hp = 200; demo.me.hp = 200; }); await step(); ok('Ändert es sich von woanders, zieht sie nach, und der Lebensbalken rechnet mit 200', await rule('Leben', '200').getAttribute('aria-checked') === 'true' && await page.evaluate(() => document.querySelector('.hu-bar i.da').style.transform) === 'scaleX(1)');
await board.getByRole('button', { name: 'Alles normal' }).click(); await step(); ok('Alles normal', await last() === '{"do":"set","rules":null}' && await rule('Tempo', 'Normal').getAttribute('aria-checked') === 'true' && !await shows('verstellt'));
const writes = await page.evaluate(async () => { let n = 0; const m = new MutationObserver((l) => { n += l.length; }); m.observe(document.querySelector('.hu-board'), { subtree: true, childList: true, attributes: true, characterData: true }); await demo.step(0.5); m.disconnect(); return n; }); ok('Ohne Änderung wird nichts neu geschrieben', writes === 0, String(writes));

/* Runde, Karte, Bots gegen Bots */
await tab('Runde'); const clockAt = () => board.locator('output').innerText(), t0 = await clockAt(); await board.getByRole('button', { name: 'Eine Minute mehr' }).click(); await step();
ok('Eine Minute mehr, die Uhr daneben geht mit', await last() === '{"do":"time","add":60}' && parseInt(await clockAt()) === parseInt(t0) + 1, `${t0} ${await clockAt()}`);
await board.getByRole('button', { name: 'Eine Minute weniger' }).click(); const less = await last(); await board.getByRole('button', { name: 'Beenden' }).click(); const end = await last(); await board.getByRole('button', { name: 'Von vorn' }).click();
ok('Weniger, beenden, von vorn', less === '{"do":"time","add":-60}' && end === '{"do":"end"}' && await last() === '{"do":"again"}'); ok('Gegen Bots keine Ansage', await board.locator('.hu-feld').count() === 0);
await board.getByRole('button', { name: 'Eine Minute mehr' }).focus(); await page.evaluate(() => { demo.game.match.timed = false; }); await step(); ok('Ohne Uhr fehlt die Zeile, der Fokus geht auf den Reiter', !await board.getByText('Eine Minute mehr').isVisible() && (await at()).name === 'Runde'); await page.evaluate(() => { demo.game.match.timed = true; });
await tab('Karte'); ok('Karte und Spielart: nur Kampf, nichts für einen allein, die laufende ist gewählt', await rule('Karte', 'Kranplatz').getAttribute('aria-checked') === 'true' && await on('Frei für alle') && await board.getByText('Kaikante').count() === 0 && await board.getByText('Scheibenjagd').count() === 0);
const n0 = (await sent()).length; await rule('Karte', 'Freibad').click(); await rule('Spielart', 'Eilpaket').click(); await step(); ok('Aussuchen schickt noch nichts und bleibt stehen', (await sent()).length === n0 && await on('Freibad') && await on('Eilpaket'));
await board.getByRole('button', { name: 'Los' }).click(); await step(); ok('Los schickt beides, die Tafel bleibt offen', await last() === '{"do":"go","map":"freibad","rules":"paket"}' && await on('Freibad') && /Gerade läuft Freibad, Eilpaket/.test(await board.innerText()), await last());
await tab('Mitspieler'); ok('Gegen Bots gibt es „Passt sich an“, aber kein Rauswerfen', await board.getByRole('radio', { name: 'Passt sich an' }).count() === 1 && await board.getByText('Rauswerfen').count() === 0);
await board.getByRole('radio', { name: 'Gottlos' }).click(); await step(); ok('Stärke', await last() === '{"do":"bots","level":"gottlos"}' && await on('Gottlos'));
const bots = board.getByLabel('Wie viele Bots'), before = (await sent()).length; await bots.focus(); await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await step(0.1); const early = (await sent()).length; await step(0.4);
ok('Der Schieber schickt erst, wenn er still steht, und nur einmal', early === before && (await sent()).length === before + 1 && await last() === '{"do":"bots","n":2}' && await board.locator('.hu-leute li').count() === 3 && await held(bots), await last());
await page.evaluate(() => { demo.taub = true; }); await page.keyboard.press('End'); await step(0.4); await step(1.7); ok('Kommen sie nicht, springt er zurück', await last() === '{"do":"bots","n":15}' && await bots.inputValue() === '2', await bots.inputValue()); await page.evaluate(() => { demo.taub = false; });

/* Online: die Liste lebt */
await load(ONLINE); await box('^Admin$').click(); await tab('Karte'); ok('Online nur, was dort läuft', await board.getByText('Scheibenjagd').count() === 0);
await tab('Mitspieler'); ok('Online ohne „Passt sich an“', await board.getByRole('radio', { name: 'Passt sich an' }).count() === 0);
const names = () => board.locator('.hu-leute b').allInnerTexts(), line = (n) => board.locator('.hu-leute li', { has: page.getByText(n, { exact: true }) }), folk = await names(), kick = line('Tau-Torben').locator('.raus');
ok('Ich zuerst, dann Menschen, dann Bots. Mich und Bots kann man nicht rauswerfen', await line(folk[0]).getByText('Du').count() === 1 && await line(folk.at(-1)).getByText('Bot', { exact: true }).count() === 1 && await line(folk[0]).locator('.hu-knopf').count() === 0 && await line(folk.at(-1)).locator('.raus').count() === 0, folk.join());
await line('Kran-Kevin').getByText('Herholen').click(); const here = await last(); await line('Kran-Kevin').getByText('Unverwundbar').click(); await step(); const god = await last();
ok('Herholen und Unverwundbar', here === '{"do":"here","id":"b1"}' && god === '{"do":"god","id":"b1","on":true}' && await line('Kran-Kevin').getByRole('switch').getAttribute('aria-checked') === 'true', `${here} ${god}`);
await line(folk[0]).getByRole('switch').click(); ok('Auch für mich', await last() === '{"do":"god","id":"me","on":true}'); await line('Kran-Kevin').getByRole('switch').click(); ok('und wieder aus', await last() === '{"do":"god","id":"b1","on":false}');
const c0 = (await sent()).length; await kick.click(); ok('Rauswerfen fragt erst', await kick.innerText() === 'Sicher?' && (await sent()).length === c0 && await held(kick));
await page.evaluate(() => { demo.drop('b0'); demo.guest('<b>Neu</b>'); demo.game.byId.get('b1').name = 'Kevin 2'; }); await board.locator('.hu-body').evaluate((e) => { e.style.maxHeight = '240px'; e.scrollTop = 40; }); await step(); // so hoch wie die Tafel ist, rollte sie sonst nicht
ok('Ändert sich dabei die Liste, bleiben Frage, Fokus und Stelle', await kick.innerText() === 'Sicher?' && await held(kick) && await board.locator('.hu-body').evaluate((e) => e.scrollTop) > 0 && !(await names()).includes('Poller-Paula') && (await names()).includes('<b>Neu</b>') && (await names()).includes('Kevin 2'), (await names()).join());
await step(3.1); ok('Nach 3 s ist die Frage weg', await kick.innerText() === 'Rauswerfen' && (await sent()).length === c0);
await kick.dblclick(); ok('Ein Doppelklick wirft niemanden raus', (await sent()).length === c0 && await kick.innerText() === 'Sicher?');
await line('Ankerklaus').locator('.raus').click(); ok('Die Frage steht immer nur bei einem', await board.getByText('Sicher?').count() === 1 && await kick.innerText() === 'Rauswerfen');
await kick.click(); await page.waitForTimeout(350); await kick.click(); await step(); ok('Der zweite Klick wirft raus, der Fokus geht zum Nächsten', await last() === '{"do":"kick","id":"b2"}' && !(await names()).includes('Tau-Torben') && await page.evaluate(() => document.activeElement.classList.contains('raus')), `${await last()} ${await names()} ${JSON.stringify(await at())}`);
const nextKick = line('Ankerklaus').locator('.raus'), c1 = (await sent()).length; await nextKick.focus(); await page.keyboard.down('Enter'); await page.waitForTimeout(400); await page.keyboard.down('Enter'); await page.keyboard.down('Enter'); await page.keyboard.up('Enter'); ok('Gehaltene Eingabetaste zählt einmal', (await sent()).length === c1 && await nextKick.innerText() === 'Sicher?');
await page.evaluate(() => demo.drop('b3')); await step(); ok('Geht er von selbst, geht die Frage mit', await board.getByText('Sicher?').count() === 0);

/* Ansage */
await tab('Runde'); const field = board.getByLabel('Ansage an alle'); await field.click(); await page.keyboard.type('Pause für f und p'); ok('Tippen löst nichts aus', await board.count() === 1 && await field.inputValue() === 'Pause für f und p' && await page.evaluate(() => !document.fullscreenElement && !demo.input.held('jump')));
await page.keyboard.press('Enter'); ok('Die Eingabetaste schickt die Ansage ab, das Feld ist leer', await last() === '{"do":"say","text":"Pause für f und p"}' && await field.inputValue() === '', await last());
const c2 = (await sent()).length; await field.fill('   '); await board.getByRole('button', { name: 'Ansagen' }).click(); ok('Leer geht nichts raus', (await sent()).length === c2); await field.fill(''); await field.pressSequentially('x'.repeat(70)); ok('Höchstens 60 Zeichen', (await field.inputValue()).length === 60);

/* Runde zu Ende, Recht weg */
await page.evaluate(() => { demo.game.match.timed = true; demo.ui.show('pause'); }); await step(); ok('Die Pause noch einmal gezeigt: Die Tafel bleibt', await board.count() === 1);
await page.evaluate(() => { window.right = demo.admin; demo.admin = null; }); await step(); ok('Recht weg: Tafel und Zeile gehen, der Fokus steht auf Weiter', await board.count() === 0 && !await shows('Admin') && /^Weiter/.test((await at()).name), (await at()).name);
await page.evaluate(() => { demo.admin = right; }); await step(); ok('Recht wieder da, Fach wieder da', await shows('^Admin$'));

/* Tastatur */
await page.evaluate(() => demo.show('game')); await step(); ok('In der Runde geht ui.admin() nicht', await page.evaluate(() => demo.ui.admin()) === false);
await page.keyboard.press('p'); ok('P macht aus der Runde heraus Pause und Tafel auf', await board.count() === 1 && await page.evaluate(() => demo.state()) === 'pause'); await page.keyboard.press('p'); ok('noch einmal P schließt sie', await board.count() === 0 && /Admin/.test((await at()).name));
await page.keyboard.press('Enter'); await page.keyboard.press('Home'); await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('ArrowRight'); await step(); ok('Mit Tab und Pfeilen durch die Regeln', await last() === '{"do":"set","rules":{"pace":1.4}}' && (await at()).name === 'Schnell' && (await at()).ring, await last());
await page.keyboard.press('Escape'); ok('Esc schließt', await board.count() === 0);

/* Nur mit dem Controller: jeder Knopf auf jedem Reiter lässt sich erreichen */
await load(ONLINE); await page.evaluate(async () => { const { PAD } = await import('/js/pad.js'); Object.assign(PAD, { on: true, there: true, kind: 'xbox', held: false }); demo.bus.emit('device', { pad: true, there: true, kind: 'xbox' }); });
const nav = async (...list) => { for (const k of list) await page.evaluate((k) => demo.ui.nav(k), k); return at(); };
ok('Mit Controller steht P nicht in der Hilfe', !(await keys()).includes('Admin')); await page.evaluate(() => document.activeElement.blur()); await nav('ok', 'down'); const onBox = (await at()).name; await nav('ok'); ok('Die Zeile ist zu erreichen', onBox === 'Admin' && await board.count() === 1, onBox);
for (const name of ['Regeln', 'Mitspieler', 'Runde', 'Karte']) {
  const missed = await page.evaluate(() => {
    const all = [...document.querySelectorAll('.hu-body :is(button, input)')].filter((e) => e.getClientRects().length && !e.closest('.hu-tabs')), seen = new Set(), todo = [];
    demo.ui.nav('down'); todo.push(document.activeElement);
    while (todo.length) {
      const e = todo.pop(); if (seen.has(e)) continue; seen.add(e);
      for (const way of ['down', 'up', 'left', 'right']) { if (e.type === 'range' && /left|right/.test(way)) continue; e.focus({ preventScroll: true }); demo.ui.nav(way); const to = document.activeElement; if (to.closest('.hu-body') && !to.closest('.hu-tabs') && !seen.has(to)) todo.push(to); }
    }
    document.querySelector('.hu-tabs [aria-selected=true]').focus();
    return all.filter((e) => !seen.has(e)).map((e) => e.getAttribute('aria-label') ?? e.textContent);
  });
  ok(`Controller kommt überall hin: ${name}`, (await at()).name === name && !missed.length, missed.join()); await nav('tabR');
}
await nav('down', 'down'); const c3 = (await sent()).length; await nav('right'); const quiet = (await sent()).length === c3; await nav('ok'); ok('Wandern schickt nichts, erst ok', quiet && (await sent()).length === c3 + 1, await last()); await nav('back'); ok('back schließt', await board.count() === 0);

/* Schmal und flach: alles im Kasten, lesbar */
for (const [w, h] of [[1280, 720], [420, 780], [360, 640], [900, 500]]) {
  await page.setViewportSize({ width: w, height: h }); await load(`${ONLINE}&case=online`); await page.evaluate(() => { demo.foes()[0].name = 'WWWWWWWWWWWWWWWW'; }); await box('Admin').click(); const off = [];
  for (const name of ['Regeln', 'Mitspieler', 'Runde', 'Karte']) {
    await tab(name); await step(0.5);
    off.push(...await page.evaluate((name) => { const b = document.querySelector('.hu-body'), q = b.getBoundingClientRect(), o = [...b.querySelectorAll('button, input, p, small, .hu-l, output')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.right > q.right + 1 || r.left < q.left - 1 || (e.scrollWidth > e.clientWidth + 1 && e.tagName === 'BUTTON') || parseFloat(getComputedStyle(e).fontSize) < 13); }).map((e) => `${name}: ${e.textContent}`); if (b.scrollWidth > b.clientWidth + 1) o.push(`${name} rollt quer`); if (q.bottom > innerHeight) o.push(`${name} ragt unten hinaus`); return o; }, name));
  }
  ok(`Passt in ${w}×${h}`, !off.length, off.slice(0, 6).join());
}
}

ok(`Keine Fehlermeldungen (${part})`, !problems.length, problems.slice(0, 3).join('\n'));
await browser.close(); server.close();
if (bad) console.log(`${bad} Fehler`);
process.exit(bad ? 1 : 0);
