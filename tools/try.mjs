// Spielt die Seite in Chrome an: node tools/try.mjs  -> Bilder nach /tmp/try-*.png
import { serve } from './serve.mjs';
import { open } from './chrome.mjs';
const srv = await serve(8131);
const { browser, page, errors } = await open('http://localhost:8131/index.html?hand', { width: 1280, height: 720 });
await page.waitForFunction(() => globalThis.HOPS, null, { timeout: 60000 }).catch(() => {});
await page.evaluate(() => { for (let i = 0; i < 30; i++) HOPS.G && HOPS.advance(1 / 30); });
await page.screenshot({ path: '/tmp/try-menu.png' });
const info = await page.evaluate(async () => {
  HOPS.play({}); await new Promise((r) => setTimeout(r, 400));
  const out = { mode: HOPS.mode, n: HOPS.G.fighters.length, me: !!HOPS.me };
  for (let i = 0; i < 10; i++) HOPS.advance(1 / 60);
  return { ...out, pos: [HOPS.me.s.x, HOPS.me.s.y, HOPS.me.s.z], hp: HOPS.me.hp };
});
console.log(info);
await page.screenshot({ path: '/tmp/try-game.png' });
console.log('Fehler', errors.length);
await browser.close(); srv.close();
