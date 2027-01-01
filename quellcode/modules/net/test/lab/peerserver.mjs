// Mini-Vermittler für die Tests: benimmt sich wie der Server von PeerJS (npm-Paket peer, 1.0.2), auf Basis von server/ws.mjs.
//   const p = await peerserver({ port, alive });   // alive: Wer so viele ms kein HEARTBEAT schickt, fliegt raus
//   p.url; p.ids (id -> wer da ist); p.log (was ankam, mit src); p.wrong; p.asked (Verbindungsversuche); p.say(id, text) roh; await p.close();
//   p.serve(ws, adresse)                           // nimmt auch eine Leitung aus Papier, wenn sie aussieht wie die aus ws.mjs
import { createServer } from 'node:http';
import { accept, check, deny } from '../../server/ws.mjs';

const HOLD = 5000, LOOK = 1000; // ms: so lange hebt er etwas auf, aber er sieht nur jede Sekunde nach
const PASS = new Set(['OFFER', 'ANSWER', 'CANDIDATE', 'LEAVE', 'EXPIRE']);

export async function peerserver({ port = 0, alive = 90e3 } = {}) {
  const P = { ids: new Map(), log: [], wrong: [], asked: 0, serve, say: (id, text) => P.ids.get(id)?.ws.send(text) }, held = new Map();

  function serve(ws, url) {
    const ask = new URL(url, 'ws://hier').searchParams, [id, token, key] = ['id', 'token', 'key'].map((k) => ask.get(k));
    const no = (type, msg) => { ws.send(JSON.stringify({ type, payload: { msg } })); ws.close(0); };
    P.asked++;
    if (!id || !token || !key) return no('ERROR', 'No id, token, or key supplied to websocket server');
    if (key !== 'peerjs') return no('ERROR', 'Invalid key provided');
    let c = P.ids.get(id);
    if (c && c.token !== token) return no('ID-TAKEN', 'ID is taken');
    // Mit demselben Token bekommt man seine id sofort zurück. Dann sagt er aber kein OPEN, und die Frist läuft weiter.
    if (!c) { c = { id, token, ws, timer: 0 }; P.ids.set(id, c); watch(c); ws.send('{"type":"OPEN"}'); }
    c.ws = ws;
    ws.onclose = () => { if (c.ws === ws) { clearTimeout(c.timer); P.ids.delete(id); } }; // nach der id, auch wenn sie inzwischen jemand anderem gehört. So macht es der echte.
    ws.onmessage = (data) => {
      let m;
      try { m = { ...JSON.parse(String(data)), src: id }; } catch { return P.wrong.push(String(data)); }
      P.log.push(m);
      if (m.type === 'HEARTBEAT') watch(c); else if (PASS.has(m.type)) pass(m); else P.wrong.push(m.type);
    };
    const list = held.get(id) ?? [];
    held.delete(id); list.forEach(pass);
  }
  function watch(c) {
    clearTimeout(c.timer);
    c.timer = setTimeout(() => { if (P.ids.get(c.id) !== c) return; P.ids.delete(c.id); c.ws.close(0); c.ws = null; }, alive);
  }
  // Ist unter dst niemand da, hebt er es auf. Holt es keiner ab, erfährt der Absender das, einmal für alles zusammen.
  function pass({ type, src, dst, payload }) {
    const m = { type, src, dst, payload }, to = P.ids.get(dst), old = held.get(dst);
    if (to) to.ws.send(JSON.stringify(m));
    else if (type === 'LEAVE' || type === 'EXPIRE') { if (type === 'LEAVE' && !dst) P.ids.delete(src); }
    else if (old) old.push(m);
    else if (dst) {
      const list = [m];
      held.set(dst, list);
      setTimeout(() => {
        if (held.get(dst) !== list) return;
        held.delete(dst);
        for (const who of new Set(list.map((m) => m.src))) pass({ type: 'EXPIRE', src: dst, dst: who });
      }, HOLD + Math.random() * LOOK).unref?.();
    }
  }

  const server = createServer((q, a) => { a.writeHead(404); a.end(); }), socks = new Set();
  server.on('upgrade', (req, socket, head) => {
    if (check(req)) return deny(socket, check(req), 'kein WebSocket');
    if (!/^\/peerjs(\?|$)/.test(req.url)) return deny(socket, '400 Bad Request', 'falscher Pfad');
    socks.add(socket); socket.on('close', () => socks.delete(socket));
    serve(accept(req, socket, head), req.url);
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  P.port = server.address().port;
  P.url = `ws://127.0.0.1:${P.port}/peerjs?key=peerjs`;
  P.close = () => new Promise((done) => { server.close(() => done()); server.closeAllConnections(); for (const s of socks) s.destroy(); });
  return P;
}
