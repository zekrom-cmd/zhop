// Startet Chrome mit Software-WebGL und liefert three.js aus js/vendor statt vom CDN (das ist aus der Cloud gesperrt).
import { createRequire } from 'node:module';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require(existsSync('/opt/node-tools/node_modules/playwright') ? '/opt/node-tools/node_modules/playwright' : 'playwright');
const THREE_FILE = fileURLToPath(new URL('../js/vendor/three.module.min.js', import.meta.url));
const CHROME = ['/usr/bin/google-chrome', '/usr/bin/chromium', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync); // sonst der Browser von Playwright

export async function open(url, { width = 1280, height = 720, quiet = false, scale = 1 } = {}) {
  const browser = await chromium.launch({
    executablePath: CHROME, headless: true,
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(String(e.stack ?? e)); if (!quiet) console.log('SEITENFEHLER', String(e.stack ?? e).slice(0, 900)); });
  // Tempo-Hinweise des Software-Treibers sind keine Fehler
  page.on('console', (m) => { if (/OpenGL, Performance/.test(m.text())) return; if (m.type() === 'error' || m.type() === 'warning') { errors.push(m.text()); if (!quiet) console.log(m.type(), m.text().slice(0, 1500)); } else if (!quiet) console.log('log', m.text().slice(0, 400)); });
  await page.route(/(cdn\.jsdelivr\.net|unpkg\.com)\/.*three@/, (r) => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: readFileSync(THREE_FILE) }));
  await page.goto(url);
  return { browser, page, errors };
}
