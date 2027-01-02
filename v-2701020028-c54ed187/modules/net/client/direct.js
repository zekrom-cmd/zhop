// Online ohne Server: Die Browser verbinden sich direkt miteinander. Wer den Raum aufmacht, bei dem läuft der Schiedsrichter in einem Worker (server/tab.js).
//   const way = createDirect({ brokers, ice });  const link = way.link(url);   // dieselbe Adresse und dieselbe Oberfläche wie wsLink(url)
// neu in der Adresse heißt: gleich aufmachen, ohne zu fragen. Sonst weiß link() selbst, was zu tun ist:
//   ask    fragt über die Broker (meet.js) alle 2 s nach einem Gastgeber und schickt sein Angebot gleich mit. Meldet sich keiner, macht er selbst auf.
//   join   hat eine Antwort, jetzt muss die Leitung (wire.js) zustande kommen. Er fragt solange weiter, denn manche Adresse finden die Browser erst spät.
//   guest  spielt. Die Broker braucht er nicht mehr.
//   host   hat den Worker, beantwortet Angebote und meldet sich alle 3 s
// Gründe in onclose, die es nur hier gibt: dark (kein Broker), nat (Antwort da, aber keine Leitung), host (Gastgeber antwortet nicht), load (Worker geht nicht),
// yield (Der Raum hat schon einen anderen Gastgeber, gleich noch einmal versuchen)
import { pack, unpack, newer } from '../shared/proto.js';
import { cleanCode } from '../shared/names.js';
import { meet as openMeet } from './meet.js';
import { wire as openWire } from './wire.js';

// Nicht broker.hivemq.com, dessen Bedingungen verbieten so eine Nutzung
const BROKERS = ['wss://0.peerjs.com/peerjs?key=peerjs', 'wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt', 'wss://public:public@public.cloud.shiftr.io'];
const ICE = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];

const STEP = 200;         // ms: Takt, in dem wir nachsehen, was dran ist
const DARK = 8e3;         // so lange suchen wir einen Broker
const ASK = 2e3, SOON = 500; // so oft kommt das Angebot noch einmal, und so schnell hintereinander sagt niemand dasselbe
const ALONE = 3e3;        // Meldet sich so lange niemand, machen wir selbst auf ...
const LEFT = 1e3;         // ... und schon nach so kurzer Zeit, wenn der Gastgeber gerade gesagt hat, dass er geht
const SPREAD = 1e3;       // so viel Zufall kommt dazu, damit nicht alle zugleich aufmachen
const NEAR = 400;         // Liegen zwei so nah beieinander, entscheidet die Nummer
const LATE = 1500;        // so viel Zeit bekommt ein Broker, der erst später dazukommt
const TURN = 2500;        // so viel Zeit bekommt jemand, der vor uns dran ist, um aufzumachen
const SHOUT = 3e3;        // so oft meldet sich ein Gastgeber ...
const FADED = 8e3;        // ... und hören wir so lange nichts von ihm, ist er weg
const LINE = 10e3;        // so lange darf es von der Antwort bis zur Leitung dauern
const PATIENT = 15e3;     // so lange fragen wir einen Gastgeber, der da ist, aber nicht antwortet
const HALF = 20e3;        // Leitungen, die so lange nicht fertig werden, räumt der Gastgeber weg
const MOST = 24;          // so viele hat er höchstens. Nach einem Aussetzer kommen elf Gäste neu, und die alten Leitungen sind noch da.
const SLEPT = 20e3;       // Stand der Takt so lange, hat der Rechner geschlafen
const FLOOD = 100;        // so viele Nachrichten hören wir uns pro Sekunde an. Zwölf Leute, die zugleich suchen, kommen auf fünfzig.
const NEVER = -1e9;       // Zeitpunkt für alles, was nie war

const number = () => Math.random().toString(36).slice(2, 10);

// Wartezeiten für index.js: Den Schluss zieht link() immer selbst, stuck und quick greifen nur, wenn alles hängt
export function createDirect({ brokers = BROKERS, ice = ICE, meet = openMeet, wire = openWire, now = () => performance.now(), date = Date.now,
  worker = () => new Worker(new URL('../server/tab.js', import.meta.url), { type: 'module' }) } = {}) {
  let empty = '';           // In diesem Raum hat der Gastgeber gerade gesagt, dass er geht

  function link(url) {
    const { pathname, searchParams: wish } = new URL(url, 'ws://hier'), code = cleanCode(pathname.split('/').pop()), room = meet(code, brokers);
    const L = { onopen: null, onframe: null, onclose: null, send() {}, close: () => end('closed') };
    const others = new Map(), hosts = new Map();                   // wer sonst noch fragt: Nummer -> letzte Frage; Gastgeber: Nummer -> letztes Zeichen, NEVER = hat aufgehört
    const guests = new Map();                                      // Nummer -> { line, sdp, open, since }
    let role = '', me = '', open = false, over = false, last = null; // last: Nummer des neuesten Zustands
    let since = 0, said = NEVER, lit = now(), ups = 0;             // Beginn dieser Rolle, letzte eigene Meldung, wann zuletzt ein Broker stand, so viele standen schon zugleich
    let line = null, offer = '', due = Infinity, from = '';        // due: dann machen wir selbst auf, from: Dieser Gastgeber hat geantwortet
    let desk = null, ready = false, beat = 0, born = 0;            // desk: der Worker, born: Uhrzeit, seit der es diesen Raum gibt
    let sec = 0, heard = 0;                                        // in dieser Sekunde schon so viel gehört

    function take(next) { role = next; since = now(); }
    function opened() { if (open || over) return; open = true; L.onopen?.(); }
    function frame(bytes) {
      let f;
      try { f = unpack(bytes); } catch { return; }
      // Auf dem schnellen Kanal überholt auch mal ein neuer Zustand einen alten, und es zählt nur der neueste
      if (f[0]) { const n = f[0][2] | f[0][3] << 8; if (last !== null && newer(n, last) <= 0) f[0] = null; else last = n; }
      if (!over && (f[0] || f[1])) L.onframe?.(f[0], f[1]);
    }
    // Lässt alles los, was zur Rolle gehört. Gäste versuchen es danach von selbst noch einmal, bei heir oder einer von ihnen macht wieder auf.
    function drop(heir) {
      line?.close(); line = null;
      for (const g of guests.values()) g.line.close(heir ? 'yield' : 'lost');
      guests.clear();
      desk?.terminate(); desk = null; ready = false;
    }
    function end(why, heir = '') {
      if (over) return;
      over = true;
      clearInterval(timer); globalThis.removeEventListener?.('pagehide', leave);
      drop(heir); room.close(role === 'host' ? { t: 'gone', id: me, to: heir } : null);
      queueMicrotask(() => L.onclose?.(why));
    }
    const leave = () => end('lost'); // Seite geht zu oder lädt neu: noch schnell Bescheid sagen

    /* ---------------------------------------------------------------- Gast */
    async function ask() {
      take('ask'); me = number(); offer = ''; due = Infinity; said = NEVER;
      let w = line = null;
      try {
        w = line = wire(ice);
        w.onopen = () => {
          take('guest'); clearInterval(timer); room.close(); empty = '';
          L.send = (state, events) => { if (state || events) w.send(pack(state, events)); };
          opened();
        };
        w.onbytes = frame;
        w.onclose = (why, bye) => {
          line = null;
          if (!open) return broken();
          if (bye && why === 'lost') empty = code;
          end(last === null && /lost|yield/.test(why) ? 'host' : why); // Er kam nicht einmal dazu, uns zu begrüßen
        };
        // Der STUN-Server hat getrödelt. Ohne diese Adresse findet uns der Gastgeber vielleicht nicht.
        w.onmore = (sdp) => { if (line === w) { offer = sdp; said = NEVER; step(); } };
        const sdp = await w.offer();
        if (line === w) { offer = sdp; step(); }
      } catch (e) { if (line === w) { console.error('Leitung geht nicht auf:', e); end('load'); } }
    }
    // Eine Antwort war da, aber die Leitung kommt nicht. Lebt der Gastgeber noch, liegt es an den Routern. Sonst fangen wir von vorn an.
    function broken() { if (now() - hosts.get(from) < SHOUT * 1.5) end('nat'); else { line?.close(); ask(); } }
    const sign = (id) => { if (hosts.get(id) !== NEVER) hosts.set(id, now()); };
    const quiet = () => now() - Math.max(NEVER, ...hosts.values()); // so lange haben wir von keinem Gastgeber gehört

    /* ---------------------------------------------------------- Gastgeber */
    function host() {
      line?.close(); line = null;
      take('host'); beat = born = date();
      const d = desk = worker();
      d.onmessage = ({ data: [what, id, x] }) => {
        if (d !== desk) return;
        if (what === 'ready') { ready = true; if (room.up) opened(); }
        else if (what === 'fail') end('load');
        else if (id === me) { if (what === 'data') frame(x); else end(x); }
        else if (what === 'data') guests.get(id)?.line.send(x);
        else { guests.get(id)?.line.close(x); guests.delete(id); }
      };
      d.onerror = () => { if (d === desk && !ready) end('load'); }; // etwa weil eine Datei fehlt. Läuft er erst, fängt der Raum Fehler selbst ab.
      d.postMessage(['start', code, String(wish)]);
      d.postMessage(['open', me]);
      L.send = (state, events) => { if (!desk || !(state || events)) return; const b = pack(state, events); desk.postMessage(['data', me, b], [b.buffer]); };
      shout();
      for (const m of others.values()) if (since - m.at < 2 * ASK) answer(m);
    }
    function shout(gap = 0, to) { const t = now(); if (t - said < gap) return; said = t; room.say({ t: 'host', id: me, born, to }); }
    // Stand unser Takt, ist inzwischen vielleicht jemand anderes eingesprungen. Dann sind wir die Jüngeren.
    // Das sagt nur die Uhrzeit: performance.now() bleibt auf dem Mac und unter Linux stehen, solange der Rechner schläft.
    function awake() { const t = date(); if (t - beat > SLEPT) born = t; beat = t; }
    function answer({ id, sdp }) {
      const reply = (sdp) => room.say({ t: 'answer', id: me, to: id, sdp }), old = guests.get(id);
      if (old) { old.line.more(sdp); if (old.sdp) reply(old.sdp); return; }
      shout(SOON); // Wir sind da. Die Antwort dauert noch einen Moment.
      if (guests.size >= MOST) return;
      const w = wire(ice), g = { line: w, sdp: '', open: false, since: now() }, gone = () => { if (guests.get(id) === g) guests.delete(id); if (g.open) desk?.postMessage(['shut', id]); };
      guests.set(id, g);
      w.onopen = () => { g.open = true; desk?.postMessage(['open', id]); };
      w.onbytes = (b) => desk?.postMessage(['data', id, b], [b]);
      w.onclose = gone;
      w.onmore = (own) => { g.sdp = own; if (!g.open) reply(own); };
      w.answer(sdp).then((own) => { if (guests.get(id) === g) { g.sdp = own; reply(own); } }, () => { w.close(); gone(); });
    }
    // Zwei Gastgeber in einem Raum: Der jüngere gibt auf. Gehen die Uhren verschieden, trifft es mal den Falschen, aber nie beide.
    // Er sagt es allen: Wer gerade zu ihm wollte, fragt dann sofort den anderen.
    // Eine laufende Runde endet nur, wenn der Ältere uns beim Namen nennt. Alte Meldungen wiederholen kann auf dem Broker jeder, auch ohne Raumcode.
    function rival({ id, born: his, to }) {
      if (born < his || (born === his && me < id)) return shout(0, id);
      if (open) { if (to === me) end('yield', id); else shout(); return; }
      room.say({ t: 'gone', id: me, to: id });
      drop(id); sign(id); ask();
    }

    /* ---------------------------------------------------------- Nachrichten */
    room.onmessage = (m) => {
      const t = now(), mine = m.to === me;
      if (t - sec > 1000) { sec = t; heard = 0; }
      if (over || ++heard > FLOOD || typeof m.id !== 'string' || m.id === me || hosts.get(m.id) === NEVER) return; // auch was ein Gastgeber gesagt hat, bevor er aufhörte
      if (role === 'host') {
        awake();
        if (m.t === 'ask' && typeof m.sdp === 'string') answer(m);
        else if (m.t === 'host' && Number.isFinite(m.born)) rival(m);
      } else if (m.t === 'host') {
        sign(m.id);
        if (role === 'ask' && t - said > SOON) said = NEVER; // vielleicht hat er uns noch gar nicht gehört
      } else if (m.t === 'gone') {
        hosts.set(m.id, NEVER);
        if (m.to) sign(m.to); else { empty = code; due = Infinity; }
        if (role === 'join' && m.id === from) broken(); else said = NEVER;
      } else if (m.t === 'answer' && mine && role === 'ask') {
        from = m.id; sign(from); take('join');
        line.accept(m.sdp).catch(broken);
      } else if (m.t === 'answer' && mine && role === 'join' && m.id === from) {
        sign(from); line.more(m.sdp);
      } else if (m.t === 'ask' && Number.isFinite(m.left)) {
        // Auch er sucht einen Gastgeber. Wer früher dran ist, macht auf, der andere wartet auf ihn.
        others.set(m.id, { ...m, at: t });
        const his = t + m.left, gap = his - due;
        if (gap < -NEAR || (gap < NEAR && m.id < me)) due = Math.max(due, his + TURN);
      }
    };
    room.onup = () => {
      const t = now(), more = room.up > ups; // Einer, der uns immer wieder rauswirft, zählt nur einmal
      lit = t; if (more) ups = room.up;
      if (role === 'host') { shout(); if (ready) opened(); return; }
      if (more && due < Infinity) due = Math.max(due, t + LATE);
      said = NEVER; // auch hier gleich fragen
      step();
    };
    room.ondark = () => { if (!ups) end('dark'); };

    function step() {
      const t = now();
      if (room.up) lit = t; else if (!open && t - lit > DARK) return end('dark');
      if (role === 'ask' && room.up) {
        if (t - since > PATIENT && quiet() < FADED) return end('host');
        if (t >= due && quiet() > FADED) { empty = ''; return host(); }
        if (!offer || t - said < ASK) return;
        if (due === Infinity) due = t + (empty === code ? LEFT : ALONE) + Math.random() * SPREAD; // zählt ab der ersten Frage
        said = t; room.say({ t: 'ask', id: me, sdp: offer, left: Math.round(due - t) });
      } else if (role === 'join') {
        if (t - since > LINE) broken();
        // An der Antwort sehen wir auch, dass er noch da ist. Ohne left, denn einen Gastgeber haben wir ja.
        else if (t - said >= ASK) { said = t; room.say({ t: 'ask', id: me, sdp: offer }); }
      } else if (role === 'host') {
        awake();
        if (t - said >= SHOUT) shout();
        for (const [id, g] of guests) if (!g.open && t - g.since > HALF) { g.line.close(); guests.delete(id); }
      }
    }
    const timer = setInterval(step, STEP);
    globalThis.addEventListener?.('pagehide', leave);
    if (wish.has('neu')) { wish.delete('neu'); me = number(); host(); } else ask();
    return L;
  }

  return { link, stuck: 40e3, quick: 40e3, patience: 45e3 };
}
