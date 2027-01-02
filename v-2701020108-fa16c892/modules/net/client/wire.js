// Direkte Leitung zu einem anderen Browser (WebRTC). Zwei Datenkanäle: sure bringt alles an, in Reihenfolge. fast schickt nichts ein zweites Mal,
// darauf laufen reine Zustände, denn da zählt nur der neueste.
//   const w = wire(ice);                         // ice: Adressen von STUN-Servern
//   const angebot = await w.offer();  await w.accept(antwort);     // der Gast
//   const antwort = await w.answer(angebot);                       // der Gastgeber
//   w.onopen(), w.onbytes(ArrayBuffer), w.onclose(why, bye) setzt man direkt danach. onclose nur, wenn es nicht von uns ausging, bye: Er hat sich verabschiedet.
//   w.onmore(sdp): Nach Angebot oder Antwort ist noch eine Adresse dazugekommen, hier ist alles noch einmal. Drüben gehört es in w.more(sdp).
//   w.send(bytes) nimmt fertige Frames aus proto.js; w.close(why)
const GATHER = 1500;      // ms: so lange sammeln wir höchstens Adressen, unter denen wir erreichbar sind ...
const ENOUGH = 250;       // ... und so lange noch, wenn eine davon aus dem Internet zu sehen ist. Ein stummer STUN-Server hält sonst jeden auf.
const LOTS = 40;          // so viele Adressen nehmen wir nachträglich an. Jede kostet Rechenzeit, und mehr hat niemand.
const JAM = 4000;         // Bytes: Hängt so viel in der Leitung, bringen Zustände nichts mehr ...
const DEAD = 10e3;        // ms: ... und geht es so lange nicht weiter, legen wir auf
const LINGER = 1000;      // ms: so lange darf der Abschied brauchen

export function wire(ice, { RTC = globalThis.RTCPeerConnection, now = () => performance.now() } = {}) {
  const pc = new RTC({ iceServers: ice.map((urls) => ({ urls })) });
  // negotiated: Beide Seiten legen die Kanäle selbst an, dann sind sie da, sobald die Leitung steht
  const sure = pc.createDataChannel('sure', { negotiated: true, id: 0 }), fast = pc.createDataChannel('fast', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 });
  let over = false, stuck = null; // stuck: seit wann sie klemmt
  let had = '', extra = 0;        // Adressen der anderen Seite, die wir schon kennen, und wie viele davon Nachzügler waren
  const W = { onopen: null, onbytes: null, onclose: null, onmore: null, offer: local, send, close };

  const end = (why, bye = false) => { if (over) return; over = true; pc.close(); W.onclose?.(why, bye); };
  sure.binaryType = fast.binaryType = 'arraybuffer';
  sure.onopen = () => { if (!over) W.onopen?.(); };
  // Frames sind immer binär. Text ist der Abschied: Wer auflegt, sagt vorher, warum.
  sure.onmessage = fast.onmessage = ({ data }) => { if (over) return; if (typeof data === 'string') end(data, true); else W.onbytes?.(data); };
  sure.onclose = () => end('lost');
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') end('lost'); };

  // Unsere Seite als SDP, mit allen Adressen darin. Dann reicht je eine Nachricht hin und zurück, nur für Nachzügler braucht es noch eine.
  async function local() {
    let sent = false;
    const done = new Promise((ok) => {
      setTimeout(ok, GATHER);
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') ok(); };
      pc.onicecandidate = ({ candidate: c }) => { if (sent) { if (c?.candidate && !over) W.onmore?.(pc.localDescription.sdp); } else if (c?.type === 'srflx') setTimeout(ok, ENOUGH); };
    });
    // In zwei Schritten: setLocalDescription() allein scheitert in Chrome auf einem beschäftigten Rechner ab und zu („no identity available“)
    await pc.setLocalDescription(await (pc.remoteDescription ? pc.createAnswer() : pc.createOffer()));
    await done; sent = true;
    return pc.localDescription.sdp;
  }
  W.accept = (sdp) => { had = sdp; return pc.setRemoteDescription({ type: 'answer', sdp }); };
  // Bei uns steht genau eine Zeile m= darin, die für Daten. Mit hundert Zeilen für Ton und Bild steht das Spiel des Gastgebers eine Zehntelsekunde still.
  W.answer = async (sdp) => { if (sdp.match(/^m=/gm)?.length !== 1) throw new Error('kein Angebot von uns'); had = sdp; await pc.setRemoteDescription({ type: 'offer', sdp }); return local(); };
  W.more = (sdp) => { for (const c of sdp.match(/^a=candidate:.*$/gm) ?? []) if (!had.includes(c) && extra++ < LOTS) { had += c; pc.addIceCandidate({ candidate: c.slice(2), sdpMLineIndex: 0 }).catch(() => {}); } };

  function send(b) {
    if (over || sure.readyState !== 'open') return;
    const n = 2 + (b[0] | b[1] << 8), pure = b.length === n, jam = sure.bufferedAmount + fast.bufferedAmount > JAM; // n: hier fangen die Ereignisse an
    if (!jam) stuck = null; else if (now() - (stuck ??= now()) > DEAD) return end('lost');
    if (jam) {
      if (pure) return;
      const c = new Uint8Array(2 + b.length - n);
      c.set(b.subarray(n), 2); b = c;
    }
    try { (pure && fast.readyState === 'open' ? fast : sure).send(b); } catch { end('lost'); }
  }
  function close(why = 'closed') {
    if (over) return;
    over = true;
    // Nicht den Kanal schließen: Lädt die Seite gerade neu, käme dann nicht einmal der Abschied an
    try { sure.send(why); setTimeout(() => pc.close(), LINGER); } catch { pc.close(); }
  }
  return W;
}
