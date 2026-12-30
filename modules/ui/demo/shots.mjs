// Bilder aller Zustände: node modules/ui/demo/shots.mjs [filter] [größe]
//   filter   Teile von Namen, durch Komma getrennt: „game“, „hits,feed“. Leer oder „alle“ = alles.
//   größe    Teile von Größen: „1600“, „420x780,620“. Leer = alle fünf.
// Ergebnis: /tmp/shots/ui/<name>-<größe>.png, dazu je Größe ein Übersichtsblatt _blatt-<größe>.png.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from '../../../tools/serve.mjs';
import { open } from '../../../tools/chrome.mjs';

const OUT = '/tmp/shots/ui', PAGES = 3;
const SIZES = [[1600, 900], [1280, 720], [2560, 1080], [620, 900], [420, 780]];

// Name -> Adresse der Testseite. Dazu versteht dieses Skript &keys=Tab,Enter (echte Tasten drücken) und &motion=0 (weniger Bewegung).
const SHOTS = {
  menu: 'state=menu',
  'menu-fokus': 'state=menu&keys=Tab,Tab,Tab',
  'menu-ruhig': 'state=menu&motion=0',
  'menu-raum': 'state=menu#K7QXM',
  'menu-verbinden': 'case=connecting',
  'menu-fehler': 'case=failed',
  'tafel-karte': 'state=menu&click=Karte',
  'tafel-gegner': 'state=menu&click=Gegner',
  'tafel-online': 'state=menu&case=online&click=Gegner>Online',
  'tafel-waffe': 'state=menu&click=Waffe',
  'tafel-figur': 'state=menu&click=Figur',
  'opt-maus': 'state=menu&click=Einstellungen',
  'opt-tasten': 'state=menu&click=Einstellungen>Tasten',
  'opt-bild': 'state=menu&click=Einstellungen>Bild und Ton',
  'opt-kreuz': 'state=menu&click=Einstellungen>Fadenkreuz',
  'opt-anzeige': 'state=menu&click=Einstellungen>Anzeige',
  game: 'state=game',
  'game-low': 'case=low',
  'game-reload': 'case=reload',
  'game-shell': 'case=shell',
  'game-empty': 'case=empty',
  'game-chain': 'case=chain',
  'game-hits': 'case=hits',
  'game-around': 'case=around',
  'game-kill': 'case=kill',
  'game-streak': 'case=streak',
  'game-feed': 'case=feed',
  'game-last10': 'case=last10',
  'game-online': 'case=online',
  'game-lost': 'case=lost',
  'game-course': 'case=course',
  'game-finish': 'case=finish',
  'game-scope': 'case=scope',
  'game-hook': 'case=hook',
  'game-shove': 'case=shove',
  'game-melee': 'case=melee',
  'game-gross': 'case=chain&set={"hudSize":1.4}',
  'game-klein': 'case=hits&set={"hudSize":0.7}',
  scores: 'state=scores',
  'scores-full': 'case=full',
  'scores-online': 'state=scores&case=online',
  dead: 'state=dead',
  'dead-self': 'case=self',
  'dead-water': 'case=water',
  'dead-shoved': 'case=shoved',
  end: 'state=end',
  'end-lose': 'case=lose',
  'end-noflow': 'case=noflow',
  'end-full': 'state=end&case=full',
  pause: 'state=pause',
  'pause-online': 'state=pause&case=online',
};

const [filter = '', size = ''] = process.argv.slice(2);
const wanted = (text, list) => !list || list === 'alle' || list.split(',').some((p) => text.includes(p.trim()));
const names = Object.keys(SHOTS).filter((n) => wanted(n, filter)), sizes = SIZES.filter((s) => wanted(s.join('x'), size));
if (!names.length || !sizes.length) {
  console.log(`Nichts passt. Namen: ${Object.keys(SHOTS).join(' ')}\nGrößen: ${SIZES.map((s) => s.join('x')).join(' ')}`);
  process.exit(1);
}

// Der 3D-Hintergrund ist das Teure. demo.js legt ihn hier ab und holt ihn wieder, solange Karte und Testseite gleich bleiben.
const root = fileURLToPath(new URL('../../../', import.meta.url)), uiFile = root + 'modules/ui/index.js', sum = (text) => createHash('sha1').update(text).digest('hex').slice(0, 16);
const parts = [...readdirSync(root + 'js').map((f) => 'js/' + f), 'modules/ui/demo/demo.js', 'modules/ui/demo/bots.js', 'modules/weapons/logic.js'].filter((f) => /\.js$/.test(f));
const CACHE = `${OUT}/.hintergrund/`, stamp = sum(parts.map((f) => readFileSync(root + f, 'utf8')).join());
mkdirSync(CACHE, { recursive: true });
for (const f of readdirSync(CACHE)) if (!f.startsWith(stamp)) rmSync(CACHE + f);
const backdrop = (key, url) => {
  const f = `${CACHE}${stamp}-${sum(key)}.txt`;
  if (url) { writeFileSync(f, url); return null; }
  return existsSync(f) ? readFileSync(f, 'utf8') : null;
};

const t0 = performance.now(), problems = new Map();
const report = (where, text) => {
  // three.js misst beim Speichern des Hintergrunds, das Blatt findet ein Bild nicht, Module der anderen dürfen noch fehlen
  if (/GPU stall|ERR_FILE_NOT_FOUND/.test(text) || /404.*modules\/(ui|maps|characters)\/(index|settings)\.js/s.test(text)) return;
  if (!problems.has(text)) problems.set(text, []);
  problems.get(text).push(where);
};
const server = await serve(0), base = `http://localhost:${server.address().port}/modules/ui/demo/index.html`;
const jobs = sizes.flatMap((s) => names.map((n) => [n, s])), total = jobs.length;

async function worker() {
  let where = '', broken = null;
  const { browser, page } = await open('about:blank', { quiet: true });
  page.on('pageerror', (e) => { report(where, `Seitenfehler: ${String(e.stack || e).slice(0, 900)}`); broken?.(); });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') report(where, `${m.type()}: ${m.text().slice(0, 900)} ${m.location().url ?? ''}`); });
  await page.exposeFunction('backdrop', backdrop);
  await page.addInitScript(() => { try { localStorage.clear(); } catch { /* gesperrt */ } });
  for (let job; (job = jobs.shift());) {
    const [n, [w, h]] = job, [query, hash] = SHOTS[n].split('#'), opt = new URLSearchParams(query);
    where = `${n} ${w}x${h}`;
    await page.goto('about:blank');
    await page.setViewportSize({ width: w, height: h });
    await page.emulateMedia({ reducedMotion: opt.get('motion') === '0' ? 'reduce' : 'no-preference' });
    const dead = new Promise((ok) => { broken = () => setTimeout(ok, 1500); }); // nach einem Seitenfehler nicht ewig warten
    try {
      await page.goto(`${base}?${query}&freeze=1${hash ? '#' + hash : ''}`);
      await Promise.race([page.waitForFunction(() => window.demo?.ready || window.demo?.error, null, { timeout: 25000 }), dead]);
      const started = await page.evaluate(() => window.demo?.ready);
      for (const k of (started && opt.get('keys')?.split(',')) || []) { await page.keyboard.press(k); await page.evaluate(() => demo.step(0.3)); }
      await page.screenshot({ path: `${OUT}/${n}-${w}x${h}.png` });
    } catch (e) { report(where, `Kein Bild: ${String(e).slice(0, 300)}`); }
  }
  return { browser, page };
}
const open3 = await Promise.all(Array.from({ length: Math.min(PAGES, total) }, worker));

// Übersicht je Größe: alle Bilder klein auf einem Blatt
if (names.length > 1) for (const [w, h] of sizes) {
  const { page } = open3[0], file = `${OUT}/_blatt-${w}x${h}`;
  writeFileSync(file + '.html', `<!doctype html><meta charset="utf-8"><title>${w}x${h}</title><style>body{margin:8px;background:#242c33;color:#f1f0ea;font:15px system-ui;display:grid;gap:10px;grid-template-columns:repeat(${w < 800 ? 7 : 4},1fr)}img{width:100%;display:block}</style>`
    + names.map((n) => `<a href="${n}-${w}x${h}.png">${n}<img src="${n}-${w}x${h}.png"></a>`).join('').replaceAll('<a ', '<a style="color:inherit;text-decoration:none" '));
  await page.setViewportSize({ width: 1880, height: 900 });
  await page.goto('file://' + file + '.html');
  await page.screenshot({ path: file + '.png', fullPage: true });
}
for (const { browser } of open3) await browser.close();
server.close();

console.log(`${total} Bilder in ${((performance.now() - t0) / 1000).toFixed(1)} s: ${OUT}`);
for (const [text, where] of problems) console.log(`\n${text}\n  bei ${where.length} von ${total}: ${[...new Set(where)].slice(0, 8).join(', ')}`);
if ([...problems.keys()].some((text) => /SyntaxError/.test(text))) { // Datei und Zeile verrät Chrome nicht, Node schon
  const { stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(uiFile)})`], { encoding: 'utf8', timeout: 5000 });
  if (/SyntaxError/.test(stderr)) console.log('\n' + stderr.split('\n    at ')[0]);
}
if (!problems.size) console.log('keine Fehler');
if (!existsSync(uiFile)) console.log('Bilder ohne Oberfläche: modules/ui/index.js fehlt noch');
