// Packt die Probierseite in einen Ordner, der ohne den Rest des Spiels läuft, zum Beispiel für einen eigenen Link.
//   node modules/music/tools/page.mjs <zielordner>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url)), START = 'modules/music/demo/demo.js', to = process.argv[2];
if (!to) { console.log('Bitte einen Zielordner angeben.'); process.exit(1); }
const put = (f, text) => { const p = join(to, f); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); };
const seen = new Set(), todo = [START];
while (todo.length) {
  const f = normalize(todo.pop()); if (seen.has(f)) continue; seen.add(f);
  const s = readFileSync(join(ROOT, f), 'utf8'); put(f, s);
  for (const m of s.matchAll(/(?:from\s*|import\s*\(?\s*|new URL\(\s*)['"](\.[^'"]+)['"]/g)) todo.push(join(dirname(f), m[1]));
}
const about = 'Probierseite für die Musik eines Browser-Shooters im Containerhafen. Ein roter Container steht als Musikanlage auf dem Kai: Szenen umschalten, den Schwung von Hand hochziehen, schießen, umfallen und Schritte einspielen und dabei hören, wie das Drum-and-Bass-Stück mitwächst. Alles wird im Browser berechnet, ohne Tondateien. Interaktive Musik, adaptiver Soundtrack, Soundboard.';
const html = readFileSync(join(ROOT, dirname(START), 'index.html'), 'utf8').replace('</title>', `</title>\n<meta name="claude:search" content="${about}">`).replace('src="./demo.js"', `src="./${START}"`);
if (!html.includes(START)) throw new Error('demo.js steht nicht in index.html');
put('index.html', html); console.log(`${seen.size + 1} Dateien in ${to}`);
