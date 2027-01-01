// Spielt das Spiel in Chrome von Hand gesteuert durch. Benutzung als Modul:
//   const g = await start({ width, height, query }); await g.run(sekunden); await g.shot('/tmp/x.png'); await g.end();
import { serve } from './serve.mjs';
import { open } from './chrome.mjs';
let port = 8140 + Math.floor(Math.random() * 500);
export async function start({ width = 1280, height = 720, query = '', quiet = true, scale = 1 } = {}) {
  let srv; while (!srv) srv = await serve(port++).catch((e) => { if (e.code !== 'EADDRINUSE') throw e; }); // laufen zwei Prüfungen nebeneinander, ist ein Port auch mal belegt
  const { browser, page, errors } = await open(`http://localhost:${port - 1}/index.html?hand${query}`, { width, height, quiet, scale });
  await page.waitForFunction(() => globalThis.HOPS || document.querySelector('#boot p')?.textContent.includes('nicht laden'), null, { timeout: 90000 });
  if (!await page.evaluate(() => !!globalThis.HOPS)) throw new Error(await page.evaluate(() => document.querySelector('#boot p').textContent));
  await page.waitForTimeout(700);
  const g = {
    page, errors, browser,
    // Zeit vergehen lassen, ohne zu zeichnen. fn läuft vor jedem Bild in der Seite.
    run: (sec, fn = '', fps = 60) => page.evaluate(([sec, fn, fps]) => {
      const f = fn ? new Function('H', 't', fn) : null;
      HOPS.blind = true;
      for (let i = 0; i < sec * fps; i++) { f?.(HOPS, i / fps); HOPS.advance(1 / fps); }
      HOPS.blind = false;
    }, [sec, fn, fps]),
    ev: (fn, arg) => page.evaluate(fn, arg),
    shot: async (file) => { await page.evaluate(() => { HOPS.stage.frame = 0; HOPS.advance(1 / 120); }); await page.screenshot({ path: file }); },
    play: async (opts = {}) => { await page.evaluate((o) => HOPS.play(o), opts).catch(() => {}); await page.waitForTimeout(300); },
    end: async () => { await browser.close(); srv.close(); },
  };
  return g;
}
