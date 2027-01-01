// Schnürt Klangprobe und Schießstand zu einer Webseite, die für sich läuft: node modules/weapons/range/paket.mjs <zielordner>
// index.html ist die Klangprobe, schiessstand.html der Schießstand, alles andere liegt unverändert an seinem gewohnten Platz.
// Was hineingehört, zeigt sich beim Spielen: Chrome spielt beide Seiten durch und der Server schreibt jede Anfrage mit, auch die der Klang-Worker.
// Dazu kommt, was diese Module sonst noch nachladen könnten. Zum Schluss läuft das Paket aus seinem eigenen Ordner, mit so strengen Regeln wie in dem Rahmen, in dem es erscheint.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../../../tools/serve.mjs';
import { open } from '../../../tools/chrome.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url)), hier = 'modules/weapons/range', ziel = process.argv[2] ? resolve(process.argv[2]) : '';
const SEITEN = { 'klang.html': 'index.html', 'index.html': 'schiessstand.html' }, DATEIEN = 250, MB = 30; // Quelle: Name im Paket, dazu die Grenzen
const REGELN = "default-src 'none'; script-src 'self' https://cdn.jsdelivr.net https://unpkg.com https://cdnjs.cloudflare.com; worker-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com";
const stopp = (text) => { console.error('ABBRUCH: ' + text); process.exit(1); };

if (!ziel) stopp('node modules/weapons/range/paket.mjs <zielordner>');
if (existsSync(ziel) && readdirSync(ziel).length && !Object.values(SEITEN).every((f) => existsSync(join(ziel, f)))) stopp(`${ziel} ist nicht leer und kein altes Paket`);

/* ------------------------------------------------------------- Durchspielen */
const kurz = (page, ms) => page.waitForTimeout(ms);
async function warten(page, was) { for (let i = 0; i < 360; i++) { if (await page.evaluate(was)) return; await kurz(page, 250); } throw new Error('Vergeblich gewartet auf ' + was); } // waitForFunction geht unter den strengen Regeln nicht
const SPIELEN = {
  async 'klang.html'(page) {
    await warten(page, 'window.K && K.sound.ready >= 1');
    for (const knopf of ['#gefecht', '.krach .tafel:last-child .spiel', '.spielarten .spiel', '.orte .spiel']) { await page.click(knopf); await kurz(page, 900); }
    if (await page.isVisible('#wo')) { await page.click('#wo label:last-child'); await kurz(page, 900); }
    await warten(page, 'K.sound.ready >= 1 && K.sound.context.state === "running"');
  },
  async 'index.html'(page) {
    await warten(page, 'window.R'); await page.click('#los'); await warten(page, 'R.mode === "spiel"'); await kurz(page, 700);
    for (let i = 1; i < 6; i++) { await page.keyboard.press('Digit' + i, { delay: 120 }); await kurz(page, 700); await page.mouse.down(); await kurz(page, 400); await page.mouse.up(); await page.keyboard.press('KeyR', { delay: 120 }); }
    await warten(page, 'R.stats.shots > 3 && R.sound.ready >= 1'); await page.evaluate('R.pause()'); await page.click('#weiter');
  },
};
// Beide Seiten in Chrome, ohne CDN: So kommt auch die Reserve von three.js dran. Zurück kommt, was geliefert wurde
async function spielen(ordner, name, kopf) {
  const da = new Set(), fehlt = new Set(), srv = await serve(0, ordner);
  srv.on('request', (q, a) => { if (kopf) a.setHeader('content-security-policy', kopf); a.on('finish', () => { const p = decodeURIComponent(new URL(q.url, 'http://x').pathname).slice(1); if (p !== 'favicon.ico') (a.statusCode === 200 ? da : fehlt).add(p); }); });
  for (const seite in SEITEN) {
    const { browser, page, errors } = await open('about:blank', { width: 960, height: 600, quiet: true });
    try {
      await page.unrouteAll(); await page.route(/cdn\.jsdelivr\.net|unpkg\.com/, (r) => r.abort());
      await page.goto(`http://localhost:${srv.address().port}/${name(seite)}`); await SPIELEN[seite](page);
    } catch (e) { errors.push(String(e.message ?? e)); }
    await browser.close();
    const schlimm = [...new Set(errors)].filter((e) => !/net::ERR_FAILED|GPU stall/.test(e)); // das gesperrte CDN und die Software-Grafik meckern immer
    if (schlimm.length) stopp(`${name(seite)} läuft nicht sauber:\n${schlimm.slice(0, 6).join('\n')}`);
  }
  srv.close();
  if (fehlt.size) stopp(`nicht gefunden: ${[...fehlt].join(', ')}`);
  return da;
}

const dabei = await spielen(root, (seite) => `${hier}/${seite}`), gespielt = dabei.size;
for (const f of dabei) if (/\.m?js$/.test(f)) for (const [, ref] of readFileSync(join(root, f), 'utf8').matchAll(/(?:\bfrom|\bimport|\bimport\(|new URL\()\s*['"](\.{1,2}\/[^'"]+)['"]/g)) { const p = posix.join(posix.dirname(f), ref); if (existsSync(join(root, p))) dabei.add(p); }

/* ----------------------------------------------------------------- Schnüren */
rmSync(ziel, { recursive: true, force: true }); mkdirSync(ziel, { recursive: true });
for (const f of dabei) {
  const seite = posix.dirname(f) === hier ? SEITEN[posix.basename(f)] : null;
  if (!seite) { mkdirSync(join(ziel, dirname(f)), { recursive: true }); cpSync(join(root, f), join(ziel, f)); continue; }
  const html = readFileSync(join(root, f), 'utf8').replace(/\b(href|src)="(?!\w+:|#)([^"]+)"/g, (_, was, ref) => { const p = posix.join(hier, ref); return `${was}="${(posix.dirname(p) === hier && SEITEN[posix.basename(p)]) || p}"`; });
  const suche = html.match(/<title>[^<]+<\/title>\s*<meta name="claude:search" content="([^"]+)">/)?.[1] ?? '';
  if (!/^<!DOCTYPE html>/.test(html) || !html.includes('name="viewport"') || !suche || suche.length >= 600) stopp(`${f}: Kopf der Seite unvollständig`);
  writeFileSync(join(ziel, seite), html);
}
const alle = readdirSync(ziel, { recursive: true }).filter((f) => statSync(join(ziel, f)).isFile()), mb = alle.reduce((n, f) => n + statSync(join(ziel, f)).size, 0) / 1e6;
if (alle.length > DATEIEN || mb > MB) stopp(`zu groß: ${alle.length} Dateien, ${mb.toFixed(1)} MB`);

await spielen(ziel, (seite) => SEITEN[seite], REGELN);
console.log(`${alle.length} Dateien, ${mb.toFixed(1).replace('.', ',')} MB in ${ziel} (${gespielt} beim Spielen geladen, ${dabei.size - gespielt} auf Vorrat). Beide Seiten laufen daraus.`);
process.exit(0);
