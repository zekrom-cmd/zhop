// Kleiner WebSocket-Server nach RFC 6455 auf dem 'upgrade' von node:http, ohne npm. Text, Binär, Fragmente, Ping, Close; keine Kompression.
import { createHash } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const WAIT = 2000;        // so lange warten wir nach unserem Close auf die Antwort
const DEAD = 4e6;         // liest die andere Seite so viele Bytes nicht, ist die Leitung tot
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });
const has = (header, word) => (header ?? '').toLowerCase().split(',').some((p) => p.trim() === word);

// Kein Handschlag, sondern eine normale HTTP-Antwort auf die rohe Leitung
export function deny(socket, status, text, more = '') {
  const body = Buffer.from(text);
  socket.end(`HTTP/1.1 ${status}\r\nconnection: close\r\ncontent-type: text/plain; charset=utf-8\r\ncontent-length: ${body.length}\r\n${more}\r\n${body.toString('latin1')}`, 'latin1');
}

// Passt die Anfrage? '' = ja, sonst Status und Text für deny()
export function check(req) {
  const h = req.headers;
  if (req.method !== 'GET' || !has(h.upgrade, 'websocket') || !has(h.connection, 'upgrade')) return '426 Upgrade Required';
  if (h['sec-websocket-version'] !== '13') return '426 Upgrade Required';
  return Buffer.from(h['sec-websocket-key'] ?? '', 'base64').length === 16 ? '' : '400 Bad Request';
}

function frame(op, data) {
  const n = data.length, h = n < 126 ? 2 : n < 65536 ? 4 : 10, b = Buffer.allocUnsafe(h + n);
  b[0] = 128 | op;
  if (h === 2) b[1] = n; else if (h === 4) { b[1] = 126; b.writeUInt16BE(n, 2); } else { b[1] = 127; b.writeBigUInt64BE(BigInt(n), 2); }
  b.set(data, h);
  return b;
}
const goodCode = (c) => (c >= 3000 && c < 5000) || (c >= 1000 && c <= 1014 && ![1004, 1005, 1006].includes(c));

// Nimmt die Leitung an (vorher check() fragen). -> { send(bytes | text), close(code, why), bufferedAmount, onmessage(bytes | text), onclose(code, why) }
// onmessage und onclose setzt man direkt danach. onclose kommt genau einmal. Größere Nachrichten als max beenden die Verbindung.
export function accept(req, socket, head, { max = 65536 } = {}) {
  const key = createHash('sha1').update(req.headers['sec-websocket-key'] + GUID).digest('base64');
  let buf = head?.length ? head : Buffer.alloc(0), parts = [], total = 0, kind = 0;   // kind: 1 Text, 2 Binär, 0 = keine angefangene Nachricht
  let closing = false, over = false;
  const write = (op, data) => {
    if (socket.destroyed || socket.writableEnded) return;
    if (socket.writableLength > DEAD) socket.destroy(); else socket.write(frame(op, data));
  };
  const done = (code, why = '') => { if (over) return; over = true; parts = []; ws.onclose?.(code, why); };
  // Close schicken. Kommt keine Antwort, legen wir selbst auf.
  const bye = (code, why) => {
    if (closing) return;
    closing = true;
    const text = enc.encode(why).subarray(0, 123), b = Buffer.alloc(code ? 2 + text.length : 0);
    if (code) { b.writeUInt16BE(code, 0); b.set(text, 2); }
    write(8, b);
    setTimeout(() => socket.destroy(), WAIT).unref();
  };
  const fail = (code, why = '') => { bye(code, why); done(code, why); socket.end(); return false; };

  const ws = {
    onmessage: null, onclose: null,
    get bufferedAmount() { return socket.writableLength; },
    send(data) { if (!closing) typeof data === 'string' ? write(1, enc.encode(data)) : write(2, data); },
    close(code = 1000, why = '') { bye(code, why); },
  };

  // Ein Frame vorne aus buf. false = es fehlt noch etwas oder es ist Schluss.
  function step() {
    if (over || buf.length < 2) return false;
    const op = buf[0] & 15, fin = buf[0] & 128, control = op > 7;
    let n = buf[1] & 127, o = 2;
    if (buf[0] & 112 || !(buf[1] & 128)) return fail(1002);                     // Erweiterungen gibt es nicht, Clients müssen maskieren
    if (control ? op > 10 || !fin || n > 125 : op > 2 || (op === 0) !== (kind > 0)) return fail(1002);
    if (n === 126) { if (buf.length < 4) return false; n = buf.readUInt16BE(2); o = 4; }
    else if (n === 127) { if (buf.length < 10) return false; n = Number(buf.readBigUInt64BE(2)); o = 10; }
    if (!control && total + n > max) return fail(1009);
    if (buf.length < o + 4 + n) return false;
    const mask = buf.subarray(o, o + 4), data = Buffer.from(buf.subarray(o + 4, o + 4 + n));
    for (let i = 0; i < n; i++) data[i] ^= mask[i & 3];
    buf = buf.subarray(o + 4 + n);
    if (op === 9) { if (!closing) write(10, data); return true; }
    if (op === 10) return true;
    if (op === 8) return closed(data);
    if (op) kind = op;
    if (n) { parts.push(data); total += n; }
    if (!fin) return true;
    const all = parts.length === 1 ? parts[0] : Buffer.concat(parts), text = kind === 1;
    parts = []; total = kind = 0;
    if (closing) return true;
    let out = all;
    if (text) try { out = dec.decode(all); } catch { return fail(1007); }
    ws.onmessage?.(out);
    return true;
  }
  function closed(data) {
    const code = data.length > 1 ? data.readUInt16BE(0) : 0;
    let why = '';
    try { why = dec.decode(data.subarray(2)); } catch { return fail(1007); }
    if (data.length && !goodCode(code)) return fail(1002);
    bye(code, '');
    done(code || 1005, why);
    socket.end();
    return false;
  }
  const read = () => { while (step()); };

  socket.setNoDelay(true); socket.setKeepAlive(true, 30e3); socket.setTimeout(0);
  socket.on('data', (d) => { if (over) return; buf = buf.length ? Buffer.concat([buf, d]) : d; read(); });
  socket.on('end', () => socket.end());
  socket.on('error', () => socket.destroy());
  socket.on('close', () => done(1006));
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nupgrade: websocket\r\nconnection: Upgrade\r\nsec-websocket-accept: ${key}\r\n\r\n`);
  if (buf.length) queueMicrotask(read);
  return ws;
}
