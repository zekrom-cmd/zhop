// Bild einer Seite: node tools/shot.mjs <url> <bild.png> [sekunden]
import { open } from './chrome.mjs';
const [url, file, secs = '3'] = process.argv.slice(2);
const { browser, page } = await open(url);
await page.waitForTimeout(Number(secs) * 1000);
await page.screenshot({ path: file });
await browser.close();
