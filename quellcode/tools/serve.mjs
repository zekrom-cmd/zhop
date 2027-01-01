// Kleiner Server für lokale Tests: node tools/serve.mjs [port] [ordner]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png' };
export function serve(port = 8123, root = fileURLToPath(new URL('..', import.meta.url))) {
  return new Promise((done, fail) => {
    const s = createServer(async (q, a) => {
      try {
        let p = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname));
        if (p.endsWith('/')) p += 'index.html';
        const b = await readFile(join(root, p));
        a.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
        a.end(b);
      } catch { a.writeHead(404); a.end('fehlt'); }
    }).on('error', fail).listen(port, () => done(s));
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] ?? 8123);
  await serve(port, process.argv[3]);
  console.log(`http://localhost:${port}/`);
}
