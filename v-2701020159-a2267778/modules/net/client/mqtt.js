// Winziger MQTT-3.1.1-Client über WebSocket: ein Broker, ein Kanal, alles mit QoS 0. Reißt die Leitung, baut er sie von selbst wieder auf.
//   const m = mqtt('wss://name:passwort@broker/pfad', kanal, { onup, onmessage, onfail });   // onmessage(bytes)
//   m.up; m.send(bytes); m.close();                                                        // was wir selbst senden, kommt auch bei uns an
const MOST = 16384;       // Bytes: Größer ist nichts von uns, so etwas überlesen wir
const KEEP = 60;          // s: Nach dem Anderthalbfachen ohne ein Wort von uns legt der Broker auf
const PING = 20e3;        // ms: In einem versteckten Tab kommt auch das nur einmal pro Minute, das reicht gerade noch
const WAIT = 8e3;         // ms: so lange darf der Handschlag dauern
const FIRST = 1e3, LAST = 30e3; // ms: Pause vor dem nächsten Versuch, sie verdoppelt sich jedes Mal

const enc = new TextEncoder(), NONE = new Uint8Array(0);
const text = (s) => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(head, body) {
  const size = [];
  let n = body.length;
  for (; n > 127; n >>= 7) size.push((n & 127) | 128);
  return Uint8Array.from([head, ...size, n, ...body]);
}

export function mqtt(url, topic, { onup, onmessage, onfail } = {}, WS = globalThis.WebSocket) {
  const id = 'hops' + Math.random().toString(36).slice(2, 12);
  let ws = null, up = false, over = false, pause = FIRST, timer = 0, beat = 0;
  let quiet = 0, buf = NONE, skip = 0;    // quiet: so viele Pings ohne Antwort, skip: so viele Bytes werden noch überlesen

  function start() {
    quiet = skip = 0; buf = NONE;
    timer = setTimeout(fail, WAIT);
    try {
      // Name und Passwort gehören in CONNECT, in der Adresse eines WebSockets haben sie nichts verloren
      const u = new URL(url), name = decodeURIComponent(u.username), word = decodeURIComponent(u.password);
      u.username = u.password = '';
      const s = ws = new WS(u.href, 'mqtt');
      s.binaryType = 'arraybuffer';
      s.onopen = () => { if (s === ws) s.send(packet(0x10, [...text('MQTT'), 4, 2 | (name ? 128 : 0) | (word ? 64 : 0), 0, KEEP, ...text(id), ...(name ? text(name) : []), ...(word ? text(word) : [])])); };
      s.onmessage = (e) => { if (s === ws && typeof e.data === 'object') read(new Uint8Array(e.data)); };
      s.onclose = () => { if (s === ws) fail(); };
    } catch { fail(); } // etwa von der CSP verboten
  }
  function hang() {
    const s = ws;
    ws = null; up = false; clearTimeout(timer); clearInterval(beat);
    try { if (s?.readyState === 1) s.send(Uint8Array.of(0xE0, 0)); s?.close(); } catch { /* schon zu */ }
  }
  // Das Netz ist wieder da, etwa ein anderes WLAN. Die alte Leitung ist tot, der Ping merkt das erst nach 40 s.
  function wake() { hang(); pause = FIRST; start(); }
  function fail() {
    if (over) return;
    hang();
    timer = setTimeout(start, pause); pause = Math.min(pause * 2, LAST);
    onfail?.();
  }

  // Ein WebSocket-Frame kann halbe Pakete enthalten oder mehrere auf einmal
  function read(more) {
    quiet = 0;
    if (skip) { const n = Math.min(skip, more.length); skip -= n; more = more.subarray(n); }
    if (buf.length) { const all = new Uint8Array(buf.length + more.length); all.set(buf); all.set(more, buf.length); buf = all; } else buf = more;
    while (ws && buf.length > 1) {
      let n = 0, i = 1;
      do {
        if (i > 4) return fail(); // so lang kann keine Länge sein, ab hier passt nichts mehr zusammen
        if (i >= buf.length) return;
        n += (buf[i] & 127) * 128 ** (i - 1);
      } while (buf[i++] & 128);
      if (n > MOST) { skip = Math.max(0, i + n - buf.length); buf = buf.subarray(Math.min(buf.length, i + n)); continue; }
      if (buf.length < i + n) return;
      const head = buf[0], body = buf.slice(i, i + n);
      buf = buf.subarray(i + n);
      take(head, body);
    }
  }
  function take(head, b) {
    const kind = head >> 4;
    if (kind === 3) { if (!(head & 1)) onmessage?.(b.subarray(2 + (b[0] << 8 | b[1]) + (head & 6 ? 2 : 0))); } // 1: aufgehoben und uralt, von uns ist so etwas nie
    else if (kind === 2 && b[1] === 0) ws.send(packet(0x82, [0, 1, ...text(topic), 0]));
    else if (kind === 9 && b[2] < 128) {
      up = true; pause = FIRST; clearTimeout(timer); clearInterval(beat);
      beat = setInterval(() => { if (quiet++) fail(); else ws.send(Uint8Array.of(0xC0, 0)); }, PING);
      onup?.();
    } else if (kind === 2 || kind === 9) fail(); // Broker will uns nicht
  }

  start(); globalThis.addEventListener?.('online', wake);
  return {
    get up() { return up; },
    send(bytes) { if (up) ws.send(packet(0x30, [...text(topic), ...bytes])); },
    close() { over = true; globalThis.removeEventListener?.('online', wake); hang(); },
  };
}
