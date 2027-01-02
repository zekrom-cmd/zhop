// Was der Admin eines privaten Raums mitten in der Runde tun darf. Kommt vom Client als Ereignis 'admin' { do, … }, siehe js/admin.js und modules/ui/admin.js.
// Alles andere, auch von Leuten, die nicht Admin sind, bleibt ohne Folgen.
import { DIFFICULTIES } from '../../bots/index.js';
import { changes, cleanRules, fetchTo, shiftTime } from '../../../js/admin.js';

const LEVELS = new Set(DIFFICULTIES.map((d) => d.id)), MOST = 16; // Kämpfer insgesamt mit Bots, wie in options.js
const SOON = 2;    // s: So lange steht da, wohin es geht, bevor alle umziehen
const OFTEN = 400; // ms: Eine Ansage und ein Neustart höchstens so oft

export function command(match, P, d) {
  const { G } = match, by = P.W.f, on = { set, bots, time, end, again, go, kick, here, god, say };
  if (!P.chef || P.token !== match.boss || !P.ready || !Object.hasOwn(on, d.do)) return;
  const note = (text) => match.send('call', { big: `${by.name}: ${text}` }); // kleine Zeile für alle
  const rare = () => { const ok = match.time - (P.ruled ?? -1e9) > OFTEN; if (ok) P.ruled = match.time; return ok; };
  const W = typeof d.id === 'string' ? match.who.get(d.id === 'me' ? P.id : d.id) : null;
  on[d.do]();

  // rules: nur, was sich ändert. rules: null stellt alles zurück
  function set() {
    const was = match.laws, now = cleanRules(d.rules ? { ...was, ...d.rules } : null), text = changes(was, now);
    if (!text) return;
    match.laws = now; G.law.set(now);
    match.decree(); note(text);
  }
  // n: so viele Bots jetzt, level: so stark. Kommt noch jemand dazu, macht einer Platz
  function bots() {
    const { o } = match, n = match.humans;
    if (Number.isInteger(d.n)) o.fill = Math.max(0, Math.min(MOST, d.n + n));
    if (LEVELS.has(d.level)) { o.level = d.level; match.bots.setDifficulty(d.level); }
    match.balance(); match.decree();
  }
  function time() { if (shiftTime(G, d.add)) { match.syncAt = 0; note(d.add > 0 ? 'Eine Minute mehr' : 'Eine Minute weniger'); } }
  function end() { if (!match.poll) G.finish(); }
  function again() { if (!match.poll?.jump && !match.poll?.next && rare()) { match.restart(); note('Runde von vorn'); } }
  // Andere Karte oder Spielart, sofort und mit allen
  function go() {
    const { maps, modes } = match.o.polls, map = d.map ?? match.mapId, rules = d.rules ?? G.mode.id;
    if (match.poll?.jump || match.poll?.next || !maps.includes(map) || !modes.includes(rules)) return;
    if (map === match.mapId && rules === G.mode.id) return again();
    const next = { map, rules };
    match.poll = { until: G.time + SOON, next, set: undefined, jump: true };
    match.send('call', { big: 'Gleich geht es woanders weiter' });
    if (match.onmove) match.onmove(next); else match.move(next, null);
  }
  // Mit diesem Tab kommt er nicht mehr in den Raum
  function kick() {
    if (!W?.peer || W.peer === P) return;
    match.banned.add(W.peer.token);
    const { name } = W.f;
    match.kick(W.peer, 'kicked'); note(`${name} ist raus`);
  }
  function here() { if (W && (!W.peer || W.peer.ready) && fetchTo(G, W.f, by)) note(`${W.f.name}, komm her`); }
  function god() { if (!W) return; W.f.god = d.on === true; match.decree(); }
  function say() {
    const text = typeof d.text === 'string' ? d.text.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 60) : '';
    if (!text || !rare()) return;
    for (const Q of match.peers.values()) if (Q.ready) match.tell(Q, 'call', { to: Q.id, big: text, mid: `Ansage von ${by.name}`, small: '', tone: '', sec: 4 });
  }
}
