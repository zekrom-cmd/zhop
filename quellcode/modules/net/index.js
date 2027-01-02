// Online-Modus. createNet({ bus, settings }) gibt { join, game, leave, rename, vote, admin, dispose, rooms, state, room, at, link, ping }.
// Was gerade los ist, steht im Ereignis 'net': { state, room, link, ping, error?, direct? }
//   off         kein Server da, das Menü zeigt online gar nicht erst an
//   ready       Server da, aber gerade in keiner Runde (error = Text, falls etwas schiefging)
//   connecting  tritt gerade bei, bis game() gerufen ist
//   online      im Raum
//   lost        Leitung weg, wird neu aufgebaut, das Spiel läuft solange weiter
//   gone        endgültig weg. Wer das Spiel steuert, ruft jetzt leave().
// Stimmen die Leute nach einer Runde für eine andere Karte oder Spielart, zieht der ganze Raum um. Das sagt das Ereignis 'next': { map, rules }.
// Wer das Spiel steuert, lädt dann die Karte und ruft noch einmal game(). Alle bleiben dabei im Raum.
// direct: true heißt, es gibt keinen Server. Dann läuft der Raum im Browser von einem der Spieler, und offene Runden gibt es nicht.
import { Client } from './client/client.js';
import { createNetGame } from './client/game.js';
import { wsLink } from './client/links.js';
import { cleanCode, cleanName, isOpen, newCode } from './shared/names.js';

const UPDATE = 'Das Spiel hat ein Update bekommen, lade die Seite neu.';
const TEXT = {
  lost: 'Der Server antwortet nicht.', full: 'Der Raum ist voll.', busy: 'Gerade ist überall voll.', left: 'Abgebrochen.',
  version: UPDATE, old: UPDATE, map: 'Die Karte in diesem Raum kennt dein Spiel noch nicht, lade die Seite neu.',
  kicked: 'Der Admin hat dich aus dem Raum geworfen.',
  timeout: 'Die Verbindung ist abgerissen.', idle: 'Du warst zu lange weg.', replaced: 'Du spielst schon in einem anderen Fenster.',
  closed: 'Der Server hat die Runde beendet.', limit: 'Für heute ist der Server voll ausgelastet, morgen geht es wieder.',
  // nur ohne Server, siehe client/direct.js
  dark: 'Die Vermittlung antwortet nicht. Prüf dein Internet oder versuch es später noch einmal.', nat: 'Eure Router lassen keine direkte Verbindung zu. Lass jemand anderen den Raum aufmachen.',
  host: 'Der Gastgeber antwortet nicht.', ahead: 'Der Gastgeber hat noch die alte Version offen und muss die Seite neu laden.', load: 'Bei dir geht der Raum nicht auf, lade die Seite neu.',
};
// Ohne Server heißt manches anders: Auch das Spiel des Gastgebers kann das alte sein, und dann hilft es nicht, die eigene Seite neu zu laden
const PEER = { lost: TEXT.host, version: 'Ihr habt verschiedene Versionen vom Spiel. Ladet beide die Seite neu.' };
const FINAL = new Set(['kicked', 'full', 'version', 'old', 'ahead', 'idle', 'replaced', 'closed', 'flood', 'garbage', 'limit']); // danach hat ein neuer Versuch keinen Sinn
const STUCK = 9e3, PATIENCE = 12e3, PAUSE = 600, QUICK = 3e3; // ms: Geduld beim Beitreten, nach einem Abriss insgesamt, zwischen zwei Versuchen, je Versuch

const ALONE = 7; // Sekunden: So lange nach dem Einstieg sagen wir Bescheid, wenn in dem Raum niemand ist. Davor steht die Ansage der Spielart da, und mancher kommt nur kurz danach.

// Mit dem Schein bekommt man in einem Raum seine Punkte wieder. Er liegt beim Tab: Neu laden kostet nichts, und ein zweiter Tab ist ein zweiter Spieler.
const POCKET = 'hops.raum';
const found = () => { try { return JSON.parse(sessionStorage.getItem(POCKET)) ?? {}; } catch { return {}; } };
const keep = (x) => { try { sessionStorage.setItem(POCKET, JSON.stringify(x)); } catch { /* gesperrt, dann gilt er bis zum Neuladen */ } return x; };

// Raumcode aus einer Eingabe. Bei einem ganzen Einladungslink zählt nur, was hinter # steht.
function codeOf(x) {
  if (typeof x !== 'string') return cleanCode(x);
  if (x.includes('#')) return cleanCode(x.split('#').pop().trim().split(/\s/)[0]);
  return /\/|\w\.\w/.test(x) ? '' : cleanCode(x);
}

export function createNet({ bus, settings = {}, server, direct, prove, link = wsLink, now = () => performance.now(), fetch = (...a) => globalThis.fetch(...a) } = {}) {
  let state = 'off', there = false, done = false;   // there: Server ist da, das wissen wir sicher
  let client = null, trying = null, G = null;       // trying: noch ohne welcome
  let room = '', who = {}, asked = {}, at = null, tagged = false; // at: was im Raum läuft, { map, rules }, nach jedem Umzug ein neues
  let ticket = found(), guest = false;              // guest: Wir sind mit einem fremden Code gekommen
  let turn = 0, beat = 0, wait = 0;                 // turn zählt hoch, sobald alles Laufende hinfällig ist
  let way = { link, stuck: STUCK, quick: QUICK, patience: PATIENCE }, peer = false; // peer: Es gibt keinen Server, die Browser verbinden sich direkt

  const text = (why) => (peer && PEER[why]) || TEXT[why], fail = (why) => Object.assign(new Error(text(why) ?? text('lost')), { why });
  const here = () => { try { return globalThis.location ?? {}; } catch { return {}; } };
  function base() {
    const s = server ?? globalThis.HOPS_SERVER ?? here().origin;
    return /^https?:/.test(s) ? s.replace(/\/+$/, '') : '';
  }
  // Im Rahmen einer fremden Seite führt die eigene Adresse ins Leere, dann lieber die des Servers
  function invite() {
    const L = here(), own = /^https?:/.test(L.origin) && globalThis.top === globalThis.self;
    return room ? `${own ? L.origin + L.pathname : base() + '/'}#${room}` : '';
  }
  function set(to, more) { if (done) return; state = to; bus.emit('net', { state, room, link: invite(), ping: Math.round(client?.ping ?? 0), ...(peer && { direct: true }), ...more }); }
  // Der Raum steht in der Adresse, damit man sie einfach kopieren kann
  function tag(code) {
    try {
      if (!code && !tagged) return;
      history.replaceState(history.state, '', code ? `#${code}` : location.pathname + location.search);
      tagged = !!code;
    } catch { /* eingebettet geht das nicht */ }
  }

  // Offene Runden, die vollste zuerst. null = kein Server da.
  async function rooms() {
    if (peer) return [];
    if (!base()) return null;
    try {
      const r = await fetch(`${base()}/rooms`, { signal: AbortSignal.timeout?.(5000), cache: 'no-store' });
      const list = r.ok ? await r.json() : null;
      return Array.isArray(list) ? list.sort((a, b) => b.players - a.players) : null;
    } catch { return null; }
  }

  // Kein Server da: Geht es direkt von Browser zu Browser? Nur wenn es eingeschaltet ist, erst dann wird dafür überhaupt etwas geladen.
  // Im Rahmen einer fremden Seite führt der Einladungslink ins Leere, und ohne https gibt es kein crypto.subtle.
  const wanted = () => direct ?? globalThis.HOPS_DIRECT;
  async function peers() {
    const on = wanted(), { RTCPeerConnection: rtc, crypto, top, self } = globalThis;
    if (!on || !rtc || !crypto?.subtle || top !== self) return null;
    way = (await import('./client/direct.js')).createDirect({ ...(on === true ? null : on), now });
    peer = true;
    return [];
  }

  // Verbindet und stellt uns vor. ok und no kommen im selben Augenblick wie welcome und Ende, nicht erst ein Promise später:
  // Dazwischen könnte die Leitung schon wieder weg sein.
  function connect(code, options, patience, ok, no) {
    const q = new URLSearchParams(Object.entries(options).filter(([, v]) => v !== undefined && v !== '')).toString();
    const c = trying = new Client(way.link(`${base().replace(/^http/, 'ws')}/ws/${code}${q && '?' + q}`), { ...who, token: ticket.room === code ? ticket.token : '', now }), { name } = who;
    const late = setTimeout(() => c.end('lost'), patience), settled = () => { clearTimeout(late); trying = null; };
    c.onclose = (why) => { settled(); no(fail(why)); };
    c.onwelcome = (w) => {
      settled(); use(c); there = true; ticket = keep({ room: code, token: w.token });
      if (w.ask && prove) prove(code, w.ask).then((sig) => { if (sig) c.event('key', { sig }, true); }); // Unterschrieben wird der Raum, in den wir wollten, nicht der, den das Match nennt: Sonst könnte ein Gastgeber sie woanders einlösen
      c.onclose = (why) => dropped(c, why);
      c.onwelcome = move; // kommt es noch einmal, ist der Raum umgezogen
      if (who.name !== name) c.event('rename', { name: who.name }); // inzwischen umbenannt
      ok(w);
    };
  }
  // So ist der Raum jetzt. asked: Hat der Server zwischendurch neu gestartet, machen wir ihn beim Wiederkommen genauso wieder auf.
  function note(w, options = asked) {
    at = { map: w.map, rules: w.mode };
    asked = { map: w.map, level: w.level ?? options.level, fill: w.fill ?? options.fill, ...(w.mode !== 'ffa' && { rules: w.mode }) };
  }
  // Im Raum läuft jetzt etwas anderes. Das alte Spiel ist vorbei, sein Bild bleibt stehen, bis game() mit der neuen Karte kommt.
  function move(w) {
    note(w); guest = false;
    G?.dispose(); G = null;
    if (state === 'lost') set('online');
    bus.emit('next', at);
  }
  function use(c) { client = c; clearInterval(beat); if (c) beat = setInterval(() => c.idle(), 200); }

  const enter = (code, options) => new Promise((ok, no) => connect(code, options, way.stuck, (w) => { room = w.room; note(w, options); ok(w); }, no));
  // Nächste offene Runde mit Platz, sonst eine neue
  async function anywhere(options, mine) {
    const list = (await rooms()) ?? [], used = new Set(list.map((r) => r.code)), codes = list.filter((r) => r.players < r.max).map((r) => r.code);
    for (let i = 1; codes.length < 6; i++) if (!used.has(`OPEN${i}`)) codes.push(`OPEN${i}`);
    for (const code of codes) {
      if (turn !== mine) throw fail('left');
      try { return await enter(code, options); } catch (e) { if (e.why !== 'full') throw e; }
    }
    throw fail('busy');
  }

  function dropped(c, why) {
    if (c !== client || !G) return; // vor game() kümmert sich game() darum
    if (FINAL.has(why)) return gone(why);
    set('lost');
    if (c === client) again(now() + way.patience);
  }
  function again(until, last) {
    if (now() >= until) return gone(last === 'nat' ? last : 'timeout');
    connect(room, asked, way.quick, (w) => {
      if (w.map !== at.map || w.mode !== at.rules) return move(w); // der Raum ist ohne uns umgezogen, oder jemand hat ihn inzwischen anders aufgemacht
      G.enter(client);
      set('online');
    }, ({ why }) => {
      if (why === 'left') return;
      if (FINAL.has(why)) return gone(why);
      wait = setTimeout(() => again(until, why), PAUSE);
    });
  }
  function gone(why) {
    const error = text(why) ?? TEXT.timeout;
    tagged = false; // die Adresse bleibt stehen, dann ist „Raum … beitreten“ ein Klick
    set('gone');
    if (state === 'connecting') return; // schon woanders dabei
    drop();
    wait = setTimeout(() => set('ready', { error })); // erst, wenn das Menü da ist
  }
  // Lässt alles los, was gerade läuft
  function drop() {
    turn++; clearTimeout(wait);
    trying?.end('left');
    client?.leave(); use(null);
    G?.dispose(); G = null;
    room = '';
  }

  // Gibt es hier überhaupt einen Server, oder geht es direkt? Das Menü blendet online erst dann ein.
  // Ist direkt eingeschaltet und kein Server genannt, hat die Seite keinen. Die Frage danach wäre dann nur ein 404 in der Konsole.
  const looked = (async () => {
    const list = (server ?? globalThis.HOPS_SERVER) ? await rooms() ?? await peers() : await peers() ?? await rooms();
    if (!list) return;
    there = true; if (state === 'off') set('ready');
  })().catch((e) => console.warn('Direkte Verbindung geht nicht:', e));

  return {
    get state() { return state; }, get room() { return room; }, get at() { return at; }, get link() { return invite(); }, get ping() { return client?.ping ?? 0; }, get client() { return client; },
    rooms, base,

    // room: '' = nächste offene Runde, 'NEU' = eigener Raum, sonst ein Code oder ein Einladungslink. Wirft einen Error mit deutschem Text und why.
    // rules: Spielart, falls wir den Raum aufmachen. In offenen Runden und in einem Raum, den es schon gibt, zählt die des Raums, sie steht in der Antwort.
    async join({ name, skin = 0, room: want, rules = 'ffa' } = {}) {
      drop();
      const mine = turn;
      if (wanted()) { await looked; if (turn !== mine) throw fail('left'); } // vorher ist nicht klar, auf welchem Weg
      if (!base()) throw fail('lost');
      const code = codeOf(want) || (peer ? 'NEU' : ''), { map, difficulty: level, bots } = settings, options = { map, level, fill: Number.isFinite(bots) ? bots + 1 : undefined };
      if (peer && code === 'NEU') options.neu = 1; // sonst fragt der Link erst herum, ob es den Raum schon gibt
      who = { name: cleanName(name), skin };
      guest = !!code && code !== 'NEU' && !isOpen(code) && code !== ticket.room;
      if (rules !== 'ffa') options.rules = rules;
      set('connecting');
      try {
        const w = await (code ? enter(code === 'NEU' ? newCode() : code, options) : anywhere({ map }, mine));
        if (turn !== mine) throw fail('left');
        return { map: w.map, rules: w.mode, room, id: w.id, name: w.name, link: invite() };
      } catch (e) {
        if (turn === mine) set(there ? 'ready' : 'off');
        throw e;
      }
    },

    // Nach join(), sobald die Karte geladen ist. Gleiche Oberfläche wie createGame. Wirft, wenn wir inzwischen rausgeflogen sind.
    game({ map, world, weapons }) {
      const c = client;
      if (!c) throw fail(there ? 'left' : 'lost'); // abgebrochen, während die Karte lud
      const why = map.id === c.welcome.map ? c.over : 'map';
      if (why === 'map' || FINAL.has(why)) { drop(); set('ready'); throw fail(why); }
      G = createNetGame({ client: c, map, world, weapons, bus });
      let left = guest ? ALONE : 0;
      G.onsync = () => {
        set(state);
        // Zu einem vertippten oder abgelaufenen Code geht einfach ein neuer Raum auf. Wer nur Bots trifft, soll nicht ewig auf die anderen warten.
        if (left && !--left && G.fighters.every((f) => f.kind === 'me' || f.bot)) bus.emit('call', { to: 'me', big: 'Noch keiner da', mid: `Du bist der Erste in Raum ${room}`, small: 'Stimmt der Code? Sonst lass dir den Link noch mal schicken.', tone: '', sec: 6 });
      };
      tag(room); // erst hier: Ging vorher etwas schief, steht der Einladungslink noch da, und nach dem Neuladen klappt es
      if (why) dropped(c, why); else set('online');
      return G;
    },

    // Neuer Name, jederzeit. Alle im Raum erfahren ihn über das Ereignis 'rename', auch wir selbst: Gibt es ihn dort schon, hängt eine Zahl dran.
    rename(name) { who.name = cleanName(name); client?.event('rename', { name: who.name }); },
    // Stimme für die nächste Runde, { map } oder { rules } oder beides. '' nimmt sie zurück. Der Stand kommt als Ereignis 'votes', siehe server/match.js.
    vote({ map, rules } = {}) { client?.event('vote', { map, rules }); },
    // Admin-Panel: ein Befehl ans Match, siehe server/admin.js. Gehört uns der Raum nicht, passiert nichts.
    admin(cmd) { client?.event('admin', cmd, true); },

    leave() {
      const was = state;
      drop();
      if (was !== 'gone') tag('');
      if (was !== 'off') set(there ? 'ready' : 'off');
    },
    dispose() { drop(); done = true; },
  };
}
