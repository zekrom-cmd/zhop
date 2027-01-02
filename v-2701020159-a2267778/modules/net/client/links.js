// Verbindungen auf Client-Seite. Alle sehen gleich aus: send(state, events), close(), onopen, onframe(state, events), onclose(why).
import { pack, unpack } from '../shared/proto.js';

export function wsLink(url, WS = globalThis.WebSocket) {
  const link = { onopen: null, onframe: null, onclose: null, send() {}, close() {} };
  let ws = null, over = false;
  const end = (why) => { if (over) return; over = true; queueMicrotask(() => link.onclose?.(why)); };
  try { ws = new WS(url); } catch { end('lost'); return link; } // etwa von der CSP verboten
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => { if (!over) link.onopen?.(); };
  ws.onmessage = (e) => {
    let f;
    try { f = unpack(e.data); } catch { return; }
    if (!over) link.onframe?.(f[0], f[1]);
  };
  ws.onclose = (e) => end(e.reason || (e.code === 1000 ? 'closed' : 'lost'));
  link.send = (state, events) => {
    if (over || ws.readyState !== 1) return;
    if (state && ws.bufferedAmount > 6000) state = null; // Leitung verstopft: alte Zustände bringen nichts mehr
    if (state || events) ws.send(pack(state, events));
  };
  link.close = () => { try { ws.close(1000); } catch { /* schon zu */ } end('closed'); };
  return link;
}

// Direkt an ein Match im selben Programm, für Tests. delay: ms je Richtung.
export function localLink(match, { delay = 0, now = () => performance.now() } = {}) {
  const link = { onopen: null, onframe: null, onclose: null };
  let over = false;
  const later = (fn) => (delay ? setTimeout(fn, delay) : queueMicrotask(fn));
  const conn = {
    send: (state, events) => { const f = pack(state, events); later(() => { if (!over) link.onframe?.(...unpack(f)); }); },
    close: (why) => later(() => { if (over) return; over = true; match.closed(conn, now()); link.onclose?.(why ?? 'closed'); }),
  };
  // Was vor dem close rausging, kommt wie bei WebSocket noch an, deshalb erfährt das Match es auf demselben Weg
  link.send = (state, events) => { if (over) return; const f = pack(state, events); later(() => match.receive(conn, ...unpack(f), now())); };
  link.close = () => { if (over) return; over = true; later(() => match.closed(conn, now())); queueMicrotask(() => link.onclose?.('closed')); };
  queueMicrotask(() => { if (over) return; match.open(conn, now()); link.onopen?.(); });
  return link;
}
