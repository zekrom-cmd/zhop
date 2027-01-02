// Reserve für mqtt.js mit derselben Oberfläche: ein Kanal über den freien Vermittler von PeerJS. Reißt die Leitung, baut er sie von selbst wieder auf.
//   const p = peer('wss://0.peerjs.com/peerjs?key=peerjs', kanal, { onup, onmessage, onfail });   // onmessage(bytes)
//   p.up; p.send(bytes); p.close();                                                             // was wir selbst senden, kommt hier nicht zurück
// Dort gibt es keine Kanäle, nur Nachrichten von einer id an eine andere. Deshalb hat jeder Kanal eine Nabe: Das ist, wer die id bekommt, die aus seinem Namen folgt.
// Alle anderen haben zufällige ids und schreiben nur ihr, sie reicht es weiter. Geht sie, verbinden sich alle neu, und wer zuerst da ist, ist die nächste.
// OFFER ist eine Nachricht, CANDIDATE der Gruß eines Neuen, auf den die Nabe antwortet, LEAVE der Abschied. EXPIRE schickt der Server, wenn jemand 5 s lang nicht da war.
const MOST = 22e3;        // Zeichen: Länger ist nichts von uns, so etwas überlesen wir
const MANY = 24;          // so viele merkt sich die Nabe höchstens ...
const STALE = 5;          // ... und so viele Lebenszeichen lang. In einem versteckten Tab meldet sich mancher nur einmal pro Minute.
const PING = 20e3;        // ms: Nach 60 bis 90 s ohne HEARTBEAT nimmt uns der Server die id weg
const WAIT = 8e3;         // ms: so lange darf der Handschlag dauern, und so lange warten wir auf ein Echo
const FIRST = 800, LAST = 30e3; // ms: Pause vor dem nächsten Versuch, sie verdoppelt sich jedes Mal. Bei 700 zweifelt schon an der Nabe, wer nur eine langsame Leitung hat.

const random = () => Math.random().toString(36).slice(2, 12);

export function peer(url, topic, { onup, onmessage, onfail } = {}, WS = globalThis.WebSocket) {
  // Mit demselben Token gibt uns der Server unsere id auch dann, wenn er die alte Leitung noch für lebendig hält
  const hub = topic.replace(/\W/g, '-'), own = `hops-${random()}`, token = random();
  const near = new Map();                 // für die Nabe: wer dabei ist -> so viele Lebenszeichen ist seine letzte Nachricht her
  let ws = null, id = '', up = false, over = false;
  let last = '';                          // unsere letzte Nachricht. Wechselt gerade die Nabe, hat sie vielleicht niemand bekommen, deshalb geht sie mit jedem Gruß noch einmal raus.
  let pause = FIRST, timer = 0, doubt = 0; // doubt: läuft, solange wir nicht wissen, ob es die Nabe noch gibt

  const tell = (type, dst, payload) => ws.send(JSON.stringify({ type, dst, payload }));
  const all = () => (id === hub ? [...near.keys()] : [hub]);
  const grow = () => { pause = Math.min(pause * 2, LAST); };

  function start(as = hub) {
    id = as;
    timer = setTimeout(fail, WAIT);
    try {
      const u = new URL(url);
      for (const [k, v] of Object.entries({ id, token, version: '1.5.5' })) u.searchParams.set(k, v);
      const s = ws = new WS(u.href);
      s.onopen = ping; s.onmessage = (e) => read(e.data);
      s.onclose = () => { if (s === ws) fail(); }; // von der alten Leitung kommt nach close() sonst nichts mehr
    } catch { fail(); } // etwa von der CSP verboten
  }
  function again() { hang(); start(); }
  function wake() { pause = FIRST; again(); } // Das Internet war weg und ist wieder da: Die alte Leitung ist tot, der Ping merkt es erst später
  function hang() { const s = ws; ws = null; up = false; clearTimeout(timer); clearTimeout(doubt); doubt = 0; s?.close(); }
  function fail() {
    if (over) return;
    hang();
    timer = setTimeout(start, pause); grow();
    onfail?.();
  }
  function opened() {
    up = true;
    // Der Gruß an die Nabe. Antwortet sie nicht, geht sie vielleicht gerade, und der Server hat ihre id nur noch nicht frei. Dann sehen wir noch einmal nach.
    if (id !== hub) { tell('CANDIDATE', hub, last); doubt = setTimeout(() => { grow(); again(); }, pause); }
    onup?.();
  }

  // Auf HEARTBEAT antwortet der Server nicht. Deshalb schreiben wir uns dazu selbst: Kommt das Echo, lebt die Leitung, und die id gehört noch uns.
  function ping() {
    for (const [who, n] of near) if (n < STALE) near.set(who, n + 1); else near.delete(who);
    tell('HEARTBEAT'); tell('OFFER', id);
  }
  // Der nächste Ping hängt am Echo und nicht an einem Intervall, das bremst Chrome in versteckten Tabs auf einmal pro Minute.
  // Erst wenn alles so lange gehalten hat, fangen auch die Pausen wieder von vorn an.
  function echo() { clearTimeout(timer); timer = setTimeout(() => { if (!doubt) pause = FIRST; timer = setTimeout(fail, WAIT); ping(); }, PING); }

  function read(data) {
    let m = null;
    try { if (typeof data === 'string' && data.length < MOST) m = JSON.parse(data); } catch { /* Müll */ }
    const { type, src, payload } = m ?? {}, mine = src === id; // src setzt der Server, das kann niemand fälschen
    if (mine) echo();
    if (src === hub) { clearTimeout(doubt); doubt = 0; }
    if (!up && (mine || type === 'OPEN')) opened(); // Nehmen wir unsere alte id wieder, kommt kein OPEN, sondern nur das Echo
    else if (type === 'ID-TAKEN' && id === hub) { hang(); start(own); }
    else if (type === 'EXPIRE' || type === 'LEAVE') { if (id === hub) near.delete(src); else if (src === hub) again(); }
    else if (type === 'OFFER' || type === 'CANDIDATE') { if (!mine && typeof payload === 'string') hear(src, payload, type !== 'OFFER'); }
  }
  function hear(src, payload, hello) {
    let bytes;
    if (id === hub ? typeof src !== 'string' || src.length > 64 || src === own : src !== hub) return; // own: Das haben wir geschrieben, bevor wir selbst die Nabe wurden
    try { bytes = Uint8Array.from(atob(payload), (c) => c.charCodeAt(0)); } catch { return; }
    if (id === hub) {
      if (hello || !near.has(src)) tell('OFFER', src, last);
      near.delete(src); near.set(src, 0);
      if (near.size > MANY) near.delete(near.keys().next().value);
      if (payload) for (const who of near.keys()) if (who !== src) tell('OFFER', who, payload);
    }
    if (payload) onmessage?.(bytes);
  }

  start(); globalThis.addEventListener?.('online', wake);
  return {
    get up() { return up; },
    send(bytes) { last = btoa(String.fromCharCode(...bytes)); if (up) for (const who of all()) tell('OFFER', who, last); },
    close() { if (up) for (const who of all()) tell('LEAVE', who); over = true; globalThis.removeEventListener?.('online', wake); hang(); },
  };
}
