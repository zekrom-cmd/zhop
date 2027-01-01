// Passt die Schrift einer Map in die Schildertextur (2048 breit, höchstens 4096 hoch)?   node modules/maps/tools/labels.mjs <map.js> [...]
// Rechnet wie buildLabels() in js/scenery.js, mit der echten Spielschrift. Was über 4096 liegt, erscheint im Spiel als Strichcode.
import { basename, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { serve } from '../../../tools/serve.mjs';
import { open } from '../../../tools/chrome.mjs';

const root = fileURLToPath(new URL('../../..', import.meta.url)), port = 21000 + (process.pid % 20000), srv = await serve(port, root);
const FONT = readFileSync(root + 'js/main.js', 'utf8').match(/const FONT = (['"`])(.*?)\1/)?.[2] ?? 'sans-serif';
const { browser, page } = await open(`http://localhost:${port}/`, { quiet: true });
let bad = 0;
for (const f of process.argv.slice(2)) {
  const { labels = [] } = (await import(pathToFileURL(resolve(f)).href)).buildMap();
  const r = await page.evaluate(async ([labels, font]) => {
    await Promise.race([document.fonts.load(`80px ${font}`, 'HOPSÄÖÜ'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
    const S = 2048, c = document.createElement('canvas').getContext('2d'), slots = new Map(), rows = [];
    for (const l of labels) {
      const px = l.big ? 230 : l.h < 0.5 ? 60 : 104, k = l.text + l.ink + px;
      if (slots.has(k)) continue;
      c.font = `${px}px ${font}`;
      const full = Math.ceil(c.measureText(l.text).width) + 12;
      slots.set(k, { text: l.text, px, full, w: Math.min(S - 12, full), h: Math.ceil(px * 1.24) });
    }
    let need = 4;
    for (const s of [...slots.values()].sort((a, b) => b.px - a.px || b.w - a.w)) {
      let r = rows.find((q) => q.px === s.px && q.x + s.w <= S - 4);
      if (!r) { rows.push(r = { px: s.px, x: 4, y: need }); need += s.h + 8; }
      s.x = r.x; s.y = r.y; r.x += s.w + 8;
    }
    const all = [...slots.values()];
    return { n: labels.length, texte: all.length, big: all.filter((s) => s.px > 200).length, need, weg: all.filter((s) => s.y + s.h > 4096).map((s) => s.text), eng: all.filter((s) => s.full > S - 12).map((s) => s.text), breit: all.filter((s) => s.px > 200).sort((a, b) => b.w - a.w).slice(0, 12).map((s) => `${s.text} ${s.w}`) };
  }, [labels, FONT]);
  if (r.need > 4096) bad++;
  console.log(`${r.need > 4096 ? 'FEHL' : 'ok  '} ${basename(f, '.js')}: ${r.n} Schilder, ${r.texte} Texte (${r.big} groß), Höhe ${r.need} von 4096${r.weg.length ? ', NICHT LESBAR: ' + r.weg.join(' | ') : ''}${r.eng.length ? ', gestaucht: ' + r.eng.join(' | ') : ''}`);
  if (process.env.LOUD) console.log('     größte: ' + r.breit.join(' | '));
}
await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
