// Bedient das Menü wie ein Mensch und prüft, was dabei herauskommt: node modules/ui/demo/clicks.mjs
import { serve } from '../../../tools/serve.mjs';
import { open } from '../../../tools/chrome.mjs';

const server = await serve(0), base = `http://localhost:${server.address().port}/modules/ui/demo/index.html`, problems = [];
let bad = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}  ${info}`); if (!cond) bad++; };
const { browser, page } = await open('about:blank', { quiet: true });
page.on('pageerror', (e) => problems.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error' && !/modules\/(maps|net)/.test(m.location().url ?? '')) problems.push(m.text()); }); // die Module dürfen noch fehlen
await page.setViewportSize({ width: 1280, height: 720 });
const load = async (query = '') => {
  await page.goto(`${base}?${query}`);
  await page.waitForFunction(() => window.demo?.ready, null, { timeout: 25000 });
};
const S = (path) => page.evaluate((p) => p.split('.').reduce((o, k) => o[k], demo.settings), path);
const calls = (name) => page.evaluate((n) => demo.calls.filter((c) => c[0] === n).map((c) => c[1]), name);
const box = (text) => page.locator('.hu-layer.an .hu-box', { hasText: text });
const board = page.locator('.hu-board');
const shows = (text) => box(text).count().then((n) => n > 0);

await load('state=menu&gl=0');
/* Name */
const name = page.getByLabel('Dein Name', { exact: true });
ok('Ein Name steht schon da', (await name.inputValue()).length > 2, await name.inputValue());
const first = await name.inputValue();
await page.getByLabel('Zufälligen Namen würfeln').click();
ok('Würfeln gibt einen anderen Namen', await name.inputValue() !== first, await name.inputValue());
await name.fill(' Wellen  Brecher'); await name.blur();
ok('Name wird sauber', await S('name') === 'Wellen Brecher', await S('name'));
await name.fill('F'); await page.keyboard.press('F');
ok('F im Namen schaltet kein Vollbild', await page.evaluate(() => !document.fullscreenElement) && await name.inputValue() === 'FF');
await name.fill('Kaikante'); await name.blur();

/* Auswahl */
await box('Karte').click(); ok('Karte öffnet', await board.count() === 1);
await board.getByRole('radio', { name: 'Kühlhaus' }).click(); ok('Karte gewählt', await S('map') === 'kuehlhaus' && await shows('Kühlhaus'));
await box('Gegner').click(); ok('Tafel wechselt', await board.count() === 1 && await board.getByText('Wie viele Bots').count() === 1);
await board.getByLabel('Wie viele Bots').focus(); await page.keyboard.press('Home'); await page.keyboard.press('ArrowRight');
ok('Bots mit den Pfeiltasten', await S('bots') === 1 && await shows('1 Bot'), String(await S('bots')));
await board.getByRole('radio', { name: 'Schwitzer' }).click(); ok('Stärke gewählt', await S('difficulty') === 'schwitzer');
await box('Waffe').click(); await board.getByRole('radio', { name: 'Lotse' }).click(); ok('Waffe gewählt', await S('slot') === 2 && await shows('Lotse'));
await box('Figur').click(); await board.getByRole('radio').nth(3).click(); ok('Figur gewählt', await S('skin') === 3);
await page.keyboard.press('Escape'); ok('Esc schließt die Tafel', await board.count() === 0);

/* Einstellungen */
await box('Einstellungen').click();
const sens = board.locator('.hu-zahl');
await sens.fill('2,35'); await sens.press('Enter'); ok('Empfindlichkeit eintippen', await S('sens') === 2.35, String(await S('sens')));
await sens.fill('abc'); await sens.press('Enter'); ok('Unsinn ändert nichts', await S('sens') === 2.35 && await sens.inputValue() === '2,35');
await board.getByRole('switch', { name: 'Maus umkehren' }).click(); ok('Schalter', await S('invert') === true);
await board.getByRole('button', { name: 'Zurücksetzen' }).click(); ok('Zurücksetzen', await S('sens') === 1.6 && await S('invert') === false);

/* Tasten */
await board.getByRole('tab', { name: 'Tasten' }).click();
const field = (action, i) => board.locator('.hu-taste', { hasText: action }).getByRole('button').nth(i);
await field('Greifhaken', 0).click(); await page.keyboard.press('g'); ok('Taste belegt', (await S('keys.hook'))[0] === 'KeyG', await field('Greifhaken', 0).textContent());
await field('Greifhaken', 0).click(); await page.keyboard.press('Escape'); ok('Esc bricht nur die Belegung ab', await board.count() === 1 && (await S('keys.hook'))[0] === 'KeyG');
await field('Springen', 1).click(); await page.mouse.wheel(0, 120); ok('Mausrad belegt', (await S('keys.jump'))[1] === 'WheelDown' && !(await S('keys.next')).includes('WheelDown'), await board.locator('.hu-meldung').textContent());
await field('Zielen', 1).click(); await page.mouse.down({ button: 'middle' }); await page.mouse.up({ button: 'middle' }); ok('Mittlere Maustaste belegt', (await S('keys.ads'))[1] === 'Mouse1');
await field('Nachladen', 1).click(); await page.mouse.down(); await page.mouse.up(); ok('Linke Maustaste zieht um', (await S('keys.reload'))[1] === 'Mouse0', await board.locator('.hu-meldung').textContent());
await field('Nachladen', 1).click(); await page.keyboard.press('Delete'); ok('Entf macht das Feld leer', (await S('keys.reload')).length === 1);
await field('Sliden', 0).click(); await page.keyboard.press('F5'); ok('F5 wird abgelehnt', (await S('keys.slide'))[0] === 'ShiftLeft', await board.locator('.hu-meldung').textContent());
await page.keyboard.press('Escape');
await board.getByRole('button', { name: 'Zurücksetzen' }).click(); ok('Tasten zurück', (await S('keys.fire'))[0] === 'Mouse0' && (await S('keys.hook'))[0] === 'KeyE');

/* Fadenkreuz, Anzeige */
await board.getByRole('tab', { name: 'Fadenkreuz' }).click();
await board.getByRole('radio', { name: 'Kreis' }).click(); await board.getByRole('radio', { name: 'Pink' }).click(); ok('Fadenkreuz', await S('crosshair.style') === 'kreis' && await S('crosshair.color') === '#ff6ad5');
await board.getByRole('tab', { name: 'Anzeige' }).click();
await board.getByLabel('Größe der Anzeige').focus(); await page.keyboard.press('End'); ok('HUD-Größe', await S('hudSize') === 1.4 && /px/.test(await page.evaluate(() => document.querySelector('.hu').style.getPropertyValue('--h'))));
await board.getByRole('button', { name: 'Fertig' }).click(); ok('Fertig schließt', await board.count() === 0);
await page.waitForTimeout(400);
ok('Alles gespeichert', await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('hops.settings')); return s.hudSize === 1.4 && s.map === 'kuehlhaus' && s.name === 'Kaikante'; }));

/* Spielen, Pause, Tab */
await box('Spielen').click();
const play = (await calls('onPlay')).at(-1);
ok('Spielen gibt alles mit', play?.map === 'kuehlhaus' && play.slot === 2 && play.skin === 3 && play.bots === 1 && play.difficulty === 'schwitzer' && play.name === 'Kaikante' && play.mode === 'solo' && play.room === '', JSON.stringify(play));
await page.waitForTimeout(200);
ok('Menü weg, HUD da', await page.locator('.hu-game.an').count() === 1 && await box('Spielen').count() === 0);
await page.keyboard.down('Tab'); await page.waitForTimeout(150); ok('Tab zeigt die Rangliste', await page.locator('.hu-layer.an .hu-tab').count() === 1);
await page.keyboard.up('Tab'); await page.waitForTimeout(150); ok('und nimmt sie weg', await page.locator('.hu-layer.an .hu-tab').count() === 0);
await page.evaluate(() => demo.ui.show('pause')); ok('Pause', await box('Weiter').count() === 1);
await box('Einstellungen').click(); ok('Einstellungen in der Pause', await board.count() === 1);
await page.keyboard.press('Escape'); await box('Weiter').click(); ok('Weiter', (await calls('onResume')).length === 1);
await page.evaluate(() => demo.ui.show('pause')); await box('Runde verlassen').click(); ok('Runde verlassen', (await calls('onLeave')).length === 1 && await box('Spielen').count() === 1);

/* Jede Tafel muss in jedem Fenster ganz zu sehen sein und nichts quer herausragen lassen */
for (const [w, h] of [[1280, 720], [620, 900], [420, 780], [900, 500]]) {
  await page.setViewportSize({ width: w, height: h }); await load('state=menu&gl=0');
  const wrong = [];
  for (const t of ['Karte', 'Gegner', 'Waffe', 'Figur', 'Einstellungen']) {
    await box(t).click(); await page.evaluate(() => Promise.all(document.querySelector('.hu-board').getAnimations().map((a) => a.finished)));
    for (const tab of t === 'Einstellungen' ? ['Maus', 'Tasten', 'Bild und Ton', 'Fadenkreuz', 'Anzeige'] : [null]) {
      if (tab) await board.getByRole('tab', { name: tab }).click();
      const r = await page.evaluate(() => { const b = document.querySelector('.hu-board'), q = b.getBoundingClientRect(), i = b.querySelector('.hu-body'); return { in: q.left >= 0 && q.top >= 0 && q.right <= innerWidth + 1 && q.bottom <= innerHeight + 1 && q.width > 200 && q.height > 100, wide: i.scrollWidth - i.clientWidth }; });
      if (!r.in || r.wide > 1) wrong.push(`${tab ?? t}${r.in ? ` ragt ${r.wide}px heraus` : ' liegt außerhalb'}`);
    }
    await page.keyboard.press('Escape');
  }
  ok(`Alle Tafeln passen in ${w}×${h}`, !wrong.length, wrong.join(', '));
}

ok('Keine Fehlermeldungen', !problems.length, problems.slice(0, 3).join('\n'));
await browser.close(); server.close();
console.log(bad ? `\n${bad} Fehler` : '\nalles gut');
process.exit(bad ? 1 : 0);
