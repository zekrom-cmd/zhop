// Bilder vom Prüfstand: node modules/weapons/tools/see.mjs <bild.png> '<js>'
// Das js läuft in der Seite, V ist der Prüfstand (range/viewer.js). Rückgabewerte werden ausgegeben. Beispiele:
//   see.mjs /tmp/ar.png "V.model('ar', { hands: true })"
//   see.mjs /tmp/fp.png "const G = await V.game({ slot: 1 }); return V.film(G, { n: 1, cols: 1, w: 960, h: 540 })"
//   see.mjs /tmp/reload.png "const G = await V.game({ slot: 0 }); G.me.w.ammo[0] = 5; return V.film(G, { n: 12, dt: 0.15, at: { 1: (G) => G.tap('reload') } })"
import { serve } from '../../../tools/serve.mjs';
import { open } from '../../../tools/chrome.mjs';
const [file, code] = process.argv.slice(2);
const server = await serve(0);
const { browser, page } = await open(`http://localhost:${server.address().port}/modules/weapons/range/viewer.html`, { quiet: false });
let ok = true;
try {
  await page.waitForFunction('window.ready', null, { timeout: 30000 });
  const src = /\breturn\b/.test(code) ? code : `return ${code}`;
  const r = await page.evaluate(`(async () => { ${src} })()`);
  if (r !== undefined) console.log(JSON.stringify(r));
  const url = await page.evaluate(`V.sheet.toDataURL('image/png')`);
  (await import('node:fs')).writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
  console.log('Bild:', file);
} catch (e) { ok = false; console.log('FEHLER', String(e).slice(0, 1500)); }
await browser.close(); server.close();
process.exit(ok ? 0 : 1);
