// Wie weit dreht die Maus, wenn ein Controller angesteckt ist? Milliradiant je Punkt, bei Regler 1,6 sind 0,615 richtig.
// Aufruf: node test/maus-pad.mjs [ohne ruhig drift achse regler start]
import { serve } from '../tools/serve.mjs';
import { open } from '../tools/chrome.mjs';
const port = 8800 + Math.floor(Math.random() * 90), srv = await serve(port);
const { browser, page } = await open('about:blank', { width: 1000, height: 600, quiet: true });
await page.addInitScript(() => {
  globalThis.GP = { index: 0, id: 'DualSense Edge Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0df2)', mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, () => ({ pressed: false, value: 0 })) };
  navigator.getGamepads = () => [globalThis.GPON ? GP : null];
});
const ev = (f, a) => page.evaluate(f, a), wait = (ms) => page.waitForTimeout(ms);
const st = () => ev(async () => { const { PAD } = await import('/js/pad.js'), I = HOPS.input; return { mode: HOPS.mode, lock: !!document.pointerLockElement, free: I.free, pad: PAD.on, yaw: +I.yaw.toFixed(3), pitch: +I.pitch.toFixed(3) }; });
const load = async () => { await page.goto(`http://localhost:${port}/index.html`); await page.waitForFunction(() => globalThis.HOPS && !document.querySelector('#boot'), null, { timeout: 60000 }); };
const play = async () => { await page.getByRole('button', { name: /spielen/i }).first().click({ delay: 80 }); await page.waitForFunction(() => HOPS.mode === 'game', null, { timeout: 20000 }); await wait(800); };
let x = 500; const wisch = async (px = 200) => { const a = await st(); x = x === 500 ? 500 - px : 500; const s = x === 500 ? 1 : -1; for (let i = 1; i <= 10; i++) { await page.mouse.move(x - s * px * (1 - i / 10), 300); await wait(16); } const b = await st(); return { proPunkt: +((a.yaw - b.yaw) / s / px * 1000).toFixed(3), lock: b.lock, pad: b.pad }; };
const log = (n, x) => console.log(n, JSON.stringify(x));
const S = {
  async ohne() { await load(); await play(); log('ohne Controller', await wisch()); },
  async ruhig() { await load(); await ev(() => { GPON = true; }); await play(); log('Controller liegt ruhig', await wisch()); },
  async drift() { await load(); await ev(() => { GPON = true; GP.axes[1] = 0.55; }); await play(); log('linker Stick haengt, Start per Klick', await wisch()); await page.mouse.down(); await page.mouse.up(); await wait(500); log('  nach Klick im Spiel', await wisch()); },
  async achse() { await load(); await ev(() => { GPON = true; GP.mapping = ''; GP.axes[3] = -1; }); await play(); log('fremde Belegung, Achse ruht auf -1', await wisch()); await page.mouse.down(); await page.mouse.up(); await wait(500); log('  nach Klick im Spiel', await wisch()); },
  async regler() { await load(); await ev(() => { GPON = true; }); await play(); await wisch(); log('Regler 1,6', await wisch()); await ev(() => { HOPS.settings.sens = 8; }); log('Regler 8', await wisch()); },
  async start() { await load(); await ev(() => { GPON = true; }); for (const _ of [1, 2]) { await ev(() => { GP.buttons[9] = { pressed: true, value: 1 }; }); await wait(200); await ev(() => { GP.buttons[9] = { pressed: false, value: 0 }; }); await wait(300); } await page.waitForFunction(() => HOPS.mode === 'game'); await wait(800); await wisch(); log('Start per Controller, dann Maus', await wisch()); await ev(() => { HOPS.settings.sens = 8; }); log('  Regler 8', await wisch()); await page.keyboard.press('KeyW'); await wait(400); log('  nach W', await wisch()); },
};
for (const k of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(S)) try { await S[k](); } catch (e) { console.log(k, 'ABBRUCH', String(e).slice(0, 300), JSON.stringify(await st().catch(() => 0))); }
await browser.close(); srv.close(); process.exit(0);
