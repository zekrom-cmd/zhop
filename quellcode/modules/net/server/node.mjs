// Lokaler Server fürs Testen und fürs LAN, ohne npm: node modules/net/server/node.mjs [port]
// Liefert das Spiel aus dem Hauptordner und spielt Schiedsrichter: GET /rooms, WebSocket /ws/<CODE>?map=&fill=&level=
import '../../../js/steady.js'; // zuerst, für spätere Fassungen von Node
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isOpen } from '../shared/names.js';
import { codeOf } from './options.js';
import { Room } from './room.js';
import { accept, check, deny } from './ws.mjs';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const KEEP = 60e3;        // so lange bleibt ein leerer Raum liegen, falls jemand nach einem Abriss zurückkommt
const TEXT = '; charset=utf-8', TYPES = {
  '.html': 'text/html' + TEXT, '.js': 'text/javascript' + TEXT, '.mjs': 'text/javascript' + TEXT, '.css': 'text/css' + TEXT, '.txt': 'text/plain' + TEXT, '.md': 'text/plain' + TEXT,
  '.json': 'application/json', '.map': 'application/json', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav',
};

// port 0 = irgendein freier. rooms: Map Code -> Room. now: Uhr für die Matches in ms.
export function start({ port = 0, root = ROOT, now } = {}) {
  const base = resolve(root), rooms = new Map(), lines = new Set(), clock = now ?? (() => performance.now());

  async function file(req, res, path) {
    path = decodeURIComponent(path);
    const p = resolve(base, '.' + (path.endsWith('/') ? path + 'index.html' : path));
    // Nichts außerhalb des Ordners und nichts Verstecktes wie .git
    if (!p.startsWith(base + sep) || /[\\/]\./.test(p.slice(base.length))) throw new Error('verboten');
    const body = await readFile(p);
    res.writeHead(200, { 'content-type': TYPES[extname(p).toLowerCase()] ?? 'application/octet-stream', 'content-length': body.length, 'cache-control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : body);
  }
  function list(res) {
    const open = [...rooms.values()].filter((r) => isOpen(r.code) && r.busy).map((r) => r.info()).filter((i) => i.players);
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
    res.end(JSON.stringify(open));
  }
  const say = (res, status, text, head) => { res.writeHead(status, { 'content-type': 'text/plain' + TEXT, ...head }); res.end(text); };

  const server = createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (path === '/rooms') return list(res);
    if (path.startsWith('/ws/')) return codeOf(path) ? say(res, 426, 'nur WebSocket', { upgrade: 'websocket' }) : say(res, 400, 'kein Raumcode');
    if (req.method !== 'GET' && req.method !== 'HEAD') return say(res, 405, 'geht nicht', { allow: 'GET, HEAD' });
    file(req, res, path).catch(() => say(res, 404, 'fehlt'));
  });

  server.on('upgrade', async (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    try {
      const [path, query] = req.url.split('?'), code = codeOf(path), bad = check(req);
      if (!path.startsWith('/ws/')) return deny(socket, '404 Not Found', 'fehlt');
      if (!code) return deny(socket, '400 Bad Request', 'kein Raumcode');
      if (bad) return deny(socket, bad, 'kein sauberer WebSocket-Handschlag', 'upgrade: websocket\r\nsec-websocket-version: 13\r\n');
      const room = await enter(code, new URLSearchParams(query));
      if (socket.destroyed) return;
      const ws = accept(req, socket, head, { max: 16384 }), line = room.open(ws);
      lines.add(socket);
      socket.on('close', () => lines.delete(socket));
      ws.onmessage = line.message; ws.onclose = line.closed;
    } catch (e) { console.error('Raum geht nicht auf:', e); deny(socket, '500 Internal Server Error', 'Fehler'); }
  });
  async function enter(code, query) {
    for (const [c, r] of rooms) if (c !== code && !r.busy && !r.timer && clock() - r.quiet > KEEP) rooms.delete(c);
    if (!rooms.has(code)) rooms.set(code, new Room({ code, now: clock }));
    const room = rooms.get(code);
    await room.prepare(query);
    return room;
  }

  return new Promise((ok, no) => {
    server.once('error', no);
    server.listen(port, () => ok({
      port: server.address().port, rooms, server,
      close: () => new Promise((done) => {
        for (const r of rooms.values()) r.close('lost');
        rooms.clear();
        server.close(() => done());
        server.closeAllConnections();
        setTimeout(() => { for (const s of lines) s.destroy(); }, 50);
      }),
    }));
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { port } = await start({ port: Number(process.argv[2] ?? 8787) });
  console.log(`Spiel:  http://localhost:${port}/`);
  for (const a of Object.values(networkInterfaces()).flat()) if (a.family === 'IPv4' && !a.internal) console.log(`im LAN: http://${a.address}:${port}/`);
}
