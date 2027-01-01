// Mini-Broker für die Tests: MQTT 3.1.1 über WebSocket, nur QoS 0, auf Basis von server/ws.mjs. Streng, wo es die öffentlichen Broker auch sind.
//   const b = await broker({ port, user, word });   // user, word: verlangt Name und Passwort
//   b.url; b.lines (offene Leitungen); b.log (veröffentlichte Nachrichten, roh); b.say(topic, bytes); b.raw(bytes) an alle; await b.close();
import { createServer } from 'node:http';
import { accept, check, deny } from '../../server/ws.mjs';

const packet = (head, ...parts) => {
  const body = Buffer.concat(parts.map((p) => Buffer.from(p))), size = [];
  let n = body.length;
  for (; n > 127; n >>= 7) size.push((n & 127) | 128);
  return Buffer.concat([Buffer.from([head, ...size, n]), body]);
};
const text = (s) => Buffer.concat([Buffer.from([s.length >> 8, s.length & 255]), Buffer.from(s)]);

export async function broker({ port = 0, user = '', word = '' } = {}) {
  const B = { lines: new Set(), log: [], topics: new Set(), wrong: [] };

  function serve(ws) {
    const line = { ws, topics: new Set(), id: null }, bad = (why) => { B.wrong.push(why); ws.close(1002, ''); };
    let buf = Buffer.alloc(0);
    ws.onclose = () => B.lines.delete(line);
    ws.onmessage = (data) => {
      if (typeof data === 'string') return bad('Text statt Binär');
      buf = Buffer.concat([buf, data]);
      while (buf.length > 1) {
        let n = 0, i = 1;
        do { if (i >= buf.length) return; n += (buf[i] & 127) * 128 ** (i - 1); } while (buf[i++] & 128);
        if (buf.length < i + n) return;
        const head = buf[0], body = buf.subarray(i, i + n);
        buf = buf.subarray(i + n);
        if (take(head, body) === false) return;
      }
    };
    function take(head, b) {
      const kind = head >> 4, str = (o) => b.subarray(o + 2, o + 2 + b.readUInt16BE(o)).toString();
      if ((line.id === null) !== (kind === 1)) return bad('CONNECT gehört genau einmal an den Anfang'), false;
      if (kind === 1) {
        const flags = b[7];
        if (str(0) !== 'MQTT' || b[6] !== 4 || !(flags & 2) || flags & 0x3D) return bad('kein sauberes CONNECT'), false;
        line.id = str(10); line.keep = b.readUInt16BE(8);
        let o = 12 + line.id.length;
        const next = () => { const s = str(o); o += 2 + s.length; return s; }, name = flags & 128 ? next() : '', pass = flags & 64 ? next() : '';
        if (!/^[0-9a-zA-Z]{1,23}$/.test(line.id) || o !== b.length) return bad('CONNECT hat Überhang oder eine schlechte Id'), false;
        ws.send(packet(0x20, [0, name === user && pass === word ? 0 : 5]));
        if (name !== user || pass !== word) return ws.close(1000, ''), false;
        B.lines.add(line);
      } else if (head === 0x82) {
        const topic = str(2);
        line.topics.add(topic); B.topics.add(topic);
        ws.send(packet(0x90, [b[0], b[1], 0]));
      } else if (head === 0x30) { const topic = str(0), data = b.subarray(2 + topic.length); B.log.push(Buffer.from(data)); B.say(topic, data); }
      else if (head === 0xC0) ws.send(packet(0xD0));
      else if (head === 0xE0) ws.close(1000, '');
      else return bad(`unerwartetes Paket ${head}`), false;
    }
  }

  B.say = (topic, data) => { for (const l of B.lines) if (l.topics.has(topic)) l.ws.send(packet(0x30, text(topic), data)); };
  B.raw = (bytes) => { for (const l of B.lines) l.ws.send(bytes); };

  const server = createServer((q, a) => { a.writeHead(404); a.end(); }), socks = new Set();
  server.on('upgrade', (req, socket, head) => {
    if (check(req)) return deny(socket, check(req), 'kein WebSocket');
    if (req.headers['sec-websocket-protocol'] !== 'mqtt') return deny(socket, '400 Bad Request', 'nur mqtt');
    socks.add(socket); socket.on('close', () => socks.delete(socket));
    // Der Browser besteht darauf, dass wir das Protokoll bestätigen. ws.mjs kennt so etwas nicht, also ergänzen wir den Handschlag.
    const { write } = socket;
    socket.write = (s, ...more) => { socket.write = write; return write.call(socket, s.replace('\r\n\r\n', '\r\nsec-websocket-protocol: mqtt\r\n\r\n'), ...more); };
    serve(accept(req, socket, head));
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  B.port = server.address().port;
  B.url = `ws://${user && `${user}:${word}@`}127.0.0.1:${B.port}/mqtt`;
  B.close = () => new Promise((done) => { server.close(() => done()); server.closeAllConnections(); for (const s of socks) s.destroy(); });
  return B;
}
