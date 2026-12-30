// Schreibt in index.html, welche Skripte der Browser sofort holen soll. Ohne das entdeckt er sie erst Stufe für Stufe, und jede Stufe kostet eine Runde zum Server.
// Aufruf nach neuen oder gelöschten Dateien: node tools/preload.mjs [--messen]
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
import { open } from './chrome.mjs';

const FILE = fileURLToPath(new URL('../index.html', import.meta.url)), port = 8450 + Math.floor(Math.random() * 90);
const srv = await serve(port), html = readFileSync(FILE, 'utf8');
const strip = (h) => h.replace(/\n?<!-- vorab -->[\s\S]*?<!-- \/vorab -->/, '');

async function visit(slow) {
  const { browser, page } = await open('about:blank', { quiet: true });
  const got = [], net = await page.context().newCDPSession(page);
  page.on('response', (r) => { if (r.ok() && /\.js(\?|$)/.test(r.url())) got.push(r.url()); });
  if (slow) { await net.send('Network.enable'); await net.send('Network.emulateNetworkConditions', { offline: false, latency: 70, downloadThroughput: 6e6, uploadThroughput: 2e6 }); }
  const t = Date.now();
  await page.goto(`http://localhost:${port}/index.html`);
  await page.waitForFunction(() => globalThis.HOPS && !document.querySelector('#boot'), null, { timeout: 60000 });
  const ms = Date.now() - t;
  if (!slow) await page.waitForTimeout(1500);
  await browser.close();
  return { got: [...new Set(got)], ms };
}

const before = process.argv.includes('--messen') ? (await visit(true)).ms : 0;
writeFileSync(FILE, strip(html));
try {
  const base = `http://localhost:${port}/`, { got } = await visit(false);
  const list = got.map((u) => u.startsWith(base) ? u.slice(base.length) : u).filter((u) => u !== 'js/main.js' && !/worker\.js|vendor/.test(u)).sort((a, b) => /^https/.test(b) - /^https/.test(a));
  const block = `\n<!-- vorab -->\n${['js/main.js', ...list].map((u) => `<link rel="modulepreload" href="${u}">`).join('\n')}\n<!-- /vorab -->`;
  writeFileSync(FILE, strip(html).replace(/(<meta name="viewport"[^>]*>)/, `$1${block}`));
  console.log(`${list.length + 1} Skripte werden vorab geholt`);
} catch (e) { writeFileSync(FILE, html); throw e; }
if (before) console.log(`Laden bei 70 ms Entfernung: vorher ${before} ms, jetzt ${(await visit(true)).ms} ms`);
srv.close();
process.exit(0);
