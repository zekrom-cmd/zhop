// Bilder aller Zustände: node modules/ui/demo/shots.mjs [filter] [größe]
//   filter   Teile von Namen, durch Komma getrennt: „game“, „hits,feed“. Leer oder „alle“ = alles.
//   größe    Teile von Größen: „1600“, „420x780,620“. Leer = alle sechs. Ganze Größen dürfen auch andere sein: „1000x700“.
// Ergebnis: /tmp/shots/ui/<name>-<größe>.png, dazu je Größe ein Übersichtsblatt _blatt-<größe>.png. OUT=/tmp/anders nimmt einen anderen Ordner.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from '../../../tools/serve.mjs';
import { open } from '../../../tools/chrome.mjs';
import { DEFAULTS } from '../settings.js';

const OUT = process.env.OUT ?? '/tmp/shots/ui', PAGES = 3;
const SIZES = [[1600, 900], [1280, 720], [2560, 1080], [620, 900], [420, 780], [900, 500]];

// Name -> Adresse der Testseite. Dazu versteht dieses Skript &keys=Tab,Enter (echte Tasten drücken), &motion=0 (weniger Bewegung)
// und &handy=1 (Gerät ohne Maus, bei &handy=zu sind auch Teilen und Zwischenablage gesperrt). &unten=1 rollt die offene Tafel ans Ende.
const SHOTS = {
  menu: 'state=menu',
  'menu-fokus': 'state=menu&keys=Tab,Tab,Tab',
  'menu-ruhig': 'state=menu&motion=0',
  'tafel-fokus': 'state=menu&keys=Tab,Tab,Enter,ArrowRight',
  'menu-raum': 'state=menu&t=1#K7QXM', // Online ist nicht da
  'menu-raum-da': 'case=ready#K7QXM',
  'menu-handy': 'state=menu&handy=1',
  'handy-kopiert': 'state=menu&handy=1&click=Link schicken',
  'handy-link': 'state=menu&handy=zu&home=https://claude.ai/artifact/K7RzPdxwT6oqSQGhiuMFx7&click=Link schicken',
  'handy-karte': 'state=menu&handy=1&click=Karte',
  'menu-verbinden': 'case=connecting',
  'menu-fehler': 'case=failed',
  'menu-freunde': 'case=direct',
  'menu-freunde-parcours': 'case=direct&best=1&set={"map":"wolkenlauf"}',
  'menu-freunde-verbinden': 'case=direct&click=Eigener Raum: Mit Freunden',
  'tafel-freunde': 'case=direct&click=Gegner>Mit Freunden',
  'tafel-karte': 'state=menu&click=Karte',
  'tafel-karte-zeiten': 'state=menu&best=1&set={"map":"wolkenlauf"}&click=Karte',
  'tafel-karte-offen': 'state=menu&set={"map":"fahrschule"}&click=Karte',
  'tafel-karte-zwei': 'state=menu&karten=2,0,1&click=Karte',
  'tafel-karte-vier': 'state=menu&karten=4,1,1&click=Karte',
  'tafel-karte-sechs': 'state=menu&karten=6,2,1&click=Karte',
  'tafel-karte-echt': 'state=menu&karten=echt&neu=kranplatz,freibad&click=Karte',
  'tafel-karte-echt-zeiten': 'state=menu&karten=echt&best=1&set={"map":"wolkenlauf"}&click=Karte',
  'tafel-karte-nacht': 'state=menu&set={"map":"nacht"}&click=Karte',
  'menu-nacht': 'state=menu&set={"map":"nacht"}',
  'tafel-karte-neu': 'state=menu&neu=kranplatz,freibad&click=Karte',
  'tafel-spielart-neu': 'state=menu&neu=kranplatz,freibad&click=Spielart',
  'menu-neu': 'state=menu&neu=kranplatz',
  'tafel-gegner-allein': 'state=menu&case=online&set={"map":"kaikante"}&click=Gegner',
  'tafel-gegner': 'state=menu&click=Gegner',
  'tafel-online': 'case=ready&click=Gegner>Online',
  'tafel-waffe': 'state=menu&click=Waffe',
  'tafel-figur': 'state=menu&click=Figur',
  'tafel-stempel': 'state=menu&click=Stempelkarte',
  'tafel-stempel-neu': 'state=menu&case=deeds&click=Stempelkarte',
  'tafel-stempel-unten': 'state=menu&motion=0&click=Stempelkarte>Runden',
  'tafel-bestwerte': 'state=menu&best=1&motion=0&click=Stempelkarte>Bestwerte',
  'tafel-spielart': 'state=menu&click=Spielart',
  'tafel-spielart-raum': 'case=direct&set={"mode":"online"}&click=Spielart', // nur, was online läuft
  'menu-freunde-lotse': 'case=ready&set={"mode":"online","rules":"lotse"}',
  'tafel-spielart-acht': 'state=menu&modes=8&neu=kranplatz&set={"rules":"paket"}&click=Spielart',
  'tafel-kleber': 'state=menu&click=Aufkleber',
  'tafel-kleber-neu': 'state=menu&case=deeds&set={"sticker":"zange"}&click=Aufkleber',
  'tafel-kleber-alle': 'state=menu&deeds=0&set={"sticker":"moewe"}&click=Aufkleber',
  'menu-kleber': 'state=menu&set={"sticker":"digga"}',
  'tafel-kleber-unten': 'state=menu&click=Aufkleber&unten=1',
  'menu-kleber-neu': 'state=menu&case=deeds&set={"sticker":"haken"}&click=Stempelkarte>Fertig',
  'menu-kleber-fokus': 'state=menu&set={"sticker":"unfall"}&deeds=0&keys=Tab,Tab,Tab,Tab,Tab,Tab',
  'tafel-kleber-fokus': 'state=menu&set={"sticker":"mir"}&click=Aufkleber&keys=ArrowRight',
  'menu-leiter': 'state=menu&set={"rules":"leiter"}&click=Waffe',
  'menu-parcours': 'state=menu&set={"map":"kaikante"}',
  'opt-maus': 'state=menu&click=Optionen',
  'opt-tasten': 'state=menu&click=Optionen>Tasten',
  'opt-bild': 'state=menu&click=Optionen>Bild und Ton',
  'opt-kreuz': 'state=menu&click=Optionen>Fadenkreuz',
  'opt-anzeige': 'state=menu&click=Optionen>Anzeige',
  game: 'state=game',
  'game-low': 'case=low',
  'game-lowred': 'case=lowred',
  'game-heal': 'case=heal',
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
  'game-link': 'case=opened',
  'game-link-gesperrt': 'case=byhand',
  'game-lost': 'case=lost',
  'game-course': 'case=course',
  'game-finish': 'case=finish',
  'game-halten': 'case=again',
  'game-sturz': 'case=fell',
  'game-scope': 'case=scope',
  'game-lotse': 'case=hip',
  'game-hook': 'case=hook',
  'game-shove': 'case=shove',
  'game-melee': 'case=melee',
  'game-gross': 'case=chain&set={"hudSize":1.4}',
  'game-klein': 'case=hits&set={"hudSize":0.7}',
  'game-deed': 'case=deed',
  'game-deed-kleber': 'case=gluedeed',
  'art-paket': 'rules=paket&case=parcel',
  'art-verfolgen': 'rules=paket&case=carried',
  'art-ring': 'rules=paket&case=mine',
  'art-knapp': 'rules=paket&case=hurry',
  'art-leiter': 'rules=leiter&case=ladder',
  'art-stufe': 'rules=leiter&case=ladderup',
  scores: 'state=scores',
  'scores-leiter': 'state=scores&rules=leiter',
  'scores-full': 'case=full',
  'scores-online': 'state=scores&case=online',
  dead: 'state=dead',
  'dead-gross': 'state=dead&set={"hudSize":1.4}',
  'dead-self': 'case=self',
  'dead-water': 'case=water',
  'dead-shoved': 'case=shoved',
  end: 'state=end',
  'end-win': 'case=win&set={"difficulty":"normal"}',
  'end-last': 'case=last&set={"difficulty":"normal"}',
  'end-lose': 'case=lose',
  'end-noflow': 'case=noflow',
  'end-deeds': 'case=deeds',
  'end-onedeed': 'case=onedeed',
  'end-paket': 'state=end&rules=paket',
  'end-full': 'state=end&case=full',
  'end-photo': 'case=photo',
  'end-knoepfe': 'case=win,clip&set={"difficulty":"normal","map":"bahnhof"}',
  'end-myphoto': 'case=myphoto,deeds',
  'end-online': 'state=end&case=online,win',
  'end-online-clip': 'state=end&case=online,win,clip',
  'end-wahl': 'case=poll',
  'end-wahl-stimmen': 'case=poll,voted,photo,clip',
  'end-wahl-ergebnis': 'case=poll,voted,drawn,photo',
  pause: 'state=pause',
  'pause-admin': 'state=pause&admin=1',
  'admin-regeln': 'state=pause&admin=1&click=Admin>Irre>Mond>Riesig',
  'admin-leute': 'state=pause&case=online&admin=1&click=Admin>Mitspieler',
  'admin-runde': 'state=pause&case=online&admin=1&click=Admin>Runde',
  'admin-karte': 'state=pause&admin=1&click=Admin>Karte',
  'pause-lied': 'state=pause&lied=Nachtschicht am Kran',
  'pause-online': 'state=pause&case=online',
  'pause-link': 'case=nocopy&click=Link kopieren',
  'pause-tasten': `state=pause&set={"keys":${JSON.stringify({ ...DEFAULTS.keys, forward: ['KeyE'], left: ['KeyS'], back: ['KeyD'], right: ['KeyF'], hook: ['Mouse4'], slide: ['CapsLock'], slot4: ['KeyT'] })}}`,
};

const [filter = '', size = ''] = process.argv.slice(2);
const wanted = (text, list) => !list || list === 'alle' || list.split(',').some((p) => text.includes(p.trim()));
const names = Object.keys(SHOTS).filter((n) => wanted(n, filter));
const sizes = [...SIZES.filter((s) => wanted(s.join('x'), size)), ...size.split(',').filter((s) => /^\d+x\d+$/.test(s) && !SIZES.some((k) => k.join('x') === s)).map((s) => s.split('x').map(Number))];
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
  await page.addInitScript(() => {
    try { localStorage.clear(); } catch { /* gesperrt */ }
    if (!/handy=zu/.test(location.search)) return;
    navigator.clipboard.writeText = () => Promise.reject(new Error('gesperrt')); document.execCommand = () => false;
  });
  const cdp = await page.context().newCDPSession(page);
  for (let job; (job = jobs.shift());) {
    const [n, [w, h]] = job, [query, hash] = SHOTS[n].split('#'), opt = new URLSearchParams(query);
    where = `${n} ${w}x${h}`;
    await page.goto('about:blank');
    await page.setViewportSize({ width: w, height: h });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: opt.has('handy') });
    await page.emulateMedia({ reducedMotion: opt.get('motion') === '0' ? 'reduce' : 'no-preference' });
    const dead = new Promise((ok) => { broken = () => setTimeout(ok, 1500); }); // nach einem Seitenfehler nicht ewig warten
    try {
      await page.goto(`${base}?${query}&freeze=1${hash ? '#' + hash : ''}`);
      await Promise.race([page.waitForFunction(() => window.demo?.ready || window.demo?.error, null, { timeout: 25000 }), dead]);
      const started = await page.evaluate(() => window.demo?.ready);
      for (const k of (started && opt.get('keys')?.split(',')) || []) { await page.keyboard.press(k); await page.evaluate(() => demo.step(0.3)); }
      if (opt.has('unten')) await page.evaluate(() => { const b = document.querySelector('.hu-body'); b.scrollTop = b.scrollHeight; });
      await page.waitForFunction(() => !document.querySelector('.hu-motiv .hu-leer'), null, { timeout: 3000 }).catch(() => {}); // Aufkleber malt der Browser in seinen Pausen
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
