// Was kostet die Oberfläche? node modules/ui/demo/probe.mjs [sekunden] [adresse] [größe]
//   node modules/ui/demo/probe.mjs 8                            Spiel mit Autopilot und 7 Gegnern
//   node modules/ui/demo/probe.mjs 8 'case=hits&live=1' 420x780 ein Fall in Dauerschleife im schmalen Fenster
// Läuft ohne 3D-Bild, damit auch ohne Grafikkarte 60 Bilder pro Sekunde zusammenkommen. Erst mit, dann ohne Oberfläche.
import { serve } from '../../../tools/serve.mjs';
import { open } from '../../../tools/chrome.mjs';

const [secs = 6, query = 'state=game', size = '1600x900'] = process.argv.slice(2), [width, height] = size.split('x').map(Number);
const server = await serve(0), base = `http://localhost:${server.address().port}/modules/ui/demo/index.html`;
const { browser, page } = await open('about:blank', { width, height, quiet: true });
const problems = new Set();
page.on('pageerror', (e) => problems.add(String(e.stack || e).slice(0, 600)));
page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) problems.add(m.text().slice(0, 600)); });
// Mit diesen Kopfzeilen misst performance.now() auf 5 statt auf 100 Mikrosekunden genau
await page.route('**/demo/index.html*', async (route) => {
  const response = await route.fetch();
  await route.fulfill({ response, headers: { ...response.headers(), 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' } });
});
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));

async function stop() { // ohne Messwerte: sagen, woran es liegt
  console.log('Keine Messung möglich.\n' + [...problems].join('\n'));
  await browser.close();
  process.exit(1);
}

async function measure(extra) {
  await page.goto('about:blank');
  await page.goto(`${base}?${query}&gl=0${extra}`);
  await page.waitForFunction(() => window.demo?.ready || window.demo?.error, null, { timeout: 25000 });
  if (await page.evaluate(() => demo.error)) await stop();
  await page.waitForTimeout(1500); // erst warm laufen lassen
  const a = await metrics();
  await page.evaluate(() => { demo.events.length = 0; demo.times = []; demo.from = [demo.drawn, performance.now()]; });
  await page.waitForTimeout(secs * 1000);
  if (!await page.evaluate(() => demo.times.length)) await stop();
  const r = await page.evaluate(() => {
    const t = demo.times.sort((x, y) => x - y), e = demo.events, s = (performance.now() - demo.from[1]) / 1000, sum = (l) => l.reduce((x, y) => x + y, 0);
    demo.times = null;
    return {
      s, fps: (demo.drawn - demo.from[0]) / s, mean: sum(t) / t.length, p99: t[Math.floor(t.length * 0.99)], max: t.at(-1), count: e.length / s, busy: sum(e) / s, peak: Math.max(0, ...e),
      nodes: document.getElementById('ui').querySelectorAll('*').length, exact: crossOriginIsolated,
    };
  });
  const b = await metrics(), per = (k, f = 1) => (b[k] - a[k]) / (b.Timestamp - a.Timestamp) * f;
  return {
    ...r, layouts: per('LayoutCount'), styles: per('RecalcStyleCount'), layoutMs: per('LayoutDuration', 1000), styleMs: per('RecalcStyleDuration', 1000),
    script: per('ScriptDuration', 1000), task: per('TaskDuration', 1000), heap: b.JSHeapUsedSize / 1e6,
  };
}
const withUi = await measure(''), without = await measure('&ui=stub');
await browser.close();
server.close();

const line = (name, k, n = 1, unit = '') => console.log(`${name.padEnd(34)}${withUi[k].toFixed(n).padStart(9)}${without[k].toFixed(n).padStart(10)}  ${unit}`);
console.log(`${query}, ${size}, ${secs} s${withUi.exact ? '' : ', Uhr nur auf 0,1 ms genau'}\n${''.padEnd(34)}   mit UI   ohne UI`);
line('Bilder pro Sekunde', 'fps');
line('ui.update im Mittel', 'mean', 3, 'ms');
line('ui.update 99. Perzentil', 'p99', 3, 'ms');
line('ui.update längster Aufruf', 'max', 3, 'ms');
line('Empfänger am Bus, Aufrufe', 'count', 1, 'pro s');
line('Empfänger am Bus, Zeit', 'busy', 2, 'ms pro s');
line('Empfänger am Bus, längster', 'peak', 3, 'ms');
line('Layouts', 'layouts', 1, 'pro s');
line('Stilberechnungen', 'styles', 1, 'pro s');
line('Layout-Zeit', 'layoutMs', 2, 'ms pro s');
line('Stil-Zeit', 'styleMs', 2, 'ms pro s');
line('JavaScript samt Spiel und Bots', 'script', 1, 'ms pro s');
line('Hauptthread insgesamt', 'task', 1, 'ms pro s');
line('Elemente in der Oberfläche', 'nodes', 0);
line('Speicher', 'heap', 1, 'MB');
if (!withUi.nodes) console.log('\nBeide Spalten ohne Oberfläche: modules/ui/index.js fehlt noch');
if (problems.size) console.log('\nFehler:\n' + [...problems].join('\n'));
