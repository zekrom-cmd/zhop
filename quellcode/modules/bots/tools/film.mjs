// Bildfolge aus einem Match als PNG: Verfolger und Augensicht zu jedem Zeitpunkt, darunter ein Diagramm von Tempo, Blick und Tasten.
//
//   node modules/bots/tools/film.mjs seed=3 stufe=gottlos bot=bot5 zeit=12.4
//   node modules/bots/tools/film.mjs seed=3 stufe=gottlos bot=bot5 zeit=12.4,20,31 bilder=12 abstand=0.15 aus=/tmp/film
//
// zeit darf eine Liste sein, dann entstehen mehrere Bögen in einem Rutsch (das Starten von Chrome kostet am meisten).
// Mehrere Szenen aus verschiedenen Matches: szenen=/pfad/liste.json mit [{ seed, stufe, bot, zeit, bilder, abstand, titel }]
// Weitere: anzahl=8 spalten=4 breite=384 sicht=verfolger,augen,oben info=0 (ohne Einblendungen) karte=freibad spielart=paket
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { open } from '../../../tools/chrome.mjs';
import { openMap, createMatch, levelsFor } from '../demo/match.js';
import { record } from '../demo/mitschnitt.js';

const ROOT = fileURLToPath(new URL('../../..', import.meta.url));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png' };
// Fehlen im Repo noch Module (Figuren, Waffen-Bild), kommen sie aus dem zweiten Ordner, z. B. einer Kopie vom Netzlaufwerk
export function serveBoth(roots = [ROOT, process.env.HAUPT].filter((d) => d && existsSync(d)), port = 0) {
  return new Promise((done) => {
    const s = createServer(async (q, a) => {
      let p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (p.endsWith('/')) p += 'index.html';
      for (const r of roots) try { const b = await readFile(join(r, p)); a.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); return a.end(b); } catch { /* nächster Ordner */ }
      a.writeHead(404); a.end('fehlt');
    }).listen(port, () => done({ port: s.address().port, close: () => s.close() }));
  });
}

export async function openDemo({ width = 960, height = 540, query = '', quiet = true } = {}) {
  const srv = await serveBoth(), { browser, page, errors } = await open(`http://localhost:${srv.port}/modules/bots/demo/index.html?hand&pult=0&grafik=niedrig&${query}`, { width, height, quiet });
  await page.waitForFunction(() => window.DEMO, null, { timeout: 90000 }).catch(() => { throw new Error('Seite startet nicht:\n' + errors.slice(0, 5).join('\n').slice(0, 3000)); });
  return { page, errors, end: async () => { await browser.close(); srv.close(); } };
}

if (process.argv[1]?.endsWith('film.mjs')) {
  const q = Object.fromEntries(process.argv.slice(2).map((a) => a.split('='))), n = (k, d) => (q[k] === undefined ? d : Number(q[k]));
  const base = { seed: n('seed', 1), stufe: q.stufe ?? 'gemischt', anzahl: n('anzahl', 8), bot: q.bot ?? 'bot1', bilder: n('bilder', 12), abstand: n('abstand', 0.15), spalten: n('spalten', 4), breite: n('breite', 384), sicht: (q.sicht ?? 'verfolger,augen').split(','), info: q.info !== '0' };
  const scenes = q.szenen ? JSON.parse(readFileSync(q.szenen, 'utf8')) : String(q.zeit ?? 10).split(',').map((t) => ({ zeit: Number(t) }));
  const dir = q.aus ?? '/tmp/film'; mkdirSync(dir, { recursive: true });
  const t0 = performance.now(), { map, world, nav } = await openMap(q.karte), demo = await openDemo({ query: `karte=${q.karte ?? ''}` });
  for (const [i, s] of scenes.entries()) {
    const o = { ...base, ...s }, name = s.datei ?? `${o.stufe}-s${o.seed}-${o.bot}-${String(o.zeit).replace('.', '_')}`;
    const match = createMatch({ map, world, nav, rules: q.spielart, seed: o.seed, levels: levelsFor(o.stufe, o.anzahl) });
    o.tape = record(match, Math.max(0, o.zeit - 1.2), o.zeit + (o.bilder - 1) * o.abstand + 0.5);
    match.dispose();
    const png = await demo.page.evaluate(async (o) => { const { film } = await import('./film.js'); return (await film(window.DEMO, o)).sheet.toDataURL('image/png'); }, o);
    const file = join(dir, `${name}.png`);
    writeFileSync(file, Buffer.from(png.split(',')[1], 'base64'));
    console.log(file);
  }
  const bad = demo.errors.filter((e) => !/GPU stall|fonts\.g|ERR_|Failed to load resource/.test(e));
  if (bad.length) console.log('FEHLER auf der Seite:\n' + [...new Set(bad)].slice(0, 6).join('\n').slice(0, 2500));
  console.log(`${scenes.length} Bögen in ${((performance.now() - t0) / 1000).toFixed(0)} s`);
  await demo.end();
}
