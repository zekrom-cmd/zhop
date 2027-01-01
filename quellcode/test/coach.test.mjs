// Fahrlehrer: Folgt die Tafel der Station, stimmen Tasten und Regeln, und was bleibt nach Sturz, Neustart, Ziel und Kartenwechsel? Aufruf: node test/coach.test.mjs
import { createBus } from '../js/bus.js';
import { createGame } from '../js/game.js';
import { World } from '../js/world.js';
import { M } from '../js/move.js';
import { KEYS } from '../js/input.js';
import { createCoach } from '../js/coach.js';
import { buildMap, LESSONS } from '../js/school.js';
import { GHOST } from '../js/school.ghost.js';
import * as logic from '../modules/weapons/logic.js';

let bad = 0;
const ok = (n, c, t = '') => { console.log(c ? 'ok  ' : 'FAIL', n, t); if (!c) bad++; };
// Gemeldete Fehler halten niemanden auf. Ist einer behoben, hier ok daraus machen.

// Gerade so viel DOM, wie Tafel und Führerschein brauchen
class El {
  constructor(tag) { Object.assign(this, { tag, className: '', kids: [], text: '', hidden: false }); }
  has(c) { return this.className.split(' ').includes(c); }
  get classList() { const put = (c, on) => { this.className = [...this.className.split(' ').filter((x) => x && x !== c), ...(on ? [c] : [])].join(' '); }; return { toggle: put, add: (c) => put(c, true), remove: (c) => put(c, false) }; }
  append(...k) { this.kids.push(...k); }
  appendChild(k) { this.kids.push(k); return k; }
  replaceChildren(...k) { this.kids = k; }
  get textContent() { return this.text + this.kids.map((k) => k.textContent ?? k).join(''); }
  set textContent(s) { this.text = String(s); this.kids = []; }
  getContext() { return { drawImage: (src) => { this.drawn = src; } }; }
  all(tag) { return this.kids.flatMap((k) => (k instanceof El ? [...(k.tag === tag ? [k] : []), ...k.all(tag)] : [])); }
}

const map = buildMap(), C = map.course, world = new World(map.solids, map.water.y), E = -Math.PI / 2, WEST = Math.PI / 2;
const IDLE = { f: 0, r: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };
// Spiel und Fahrlehrer zusammen, Bild für Bild wie in js/main.js
function rig({ settings = {}, store = null, best = null, guide = GHOST } = {}) {
  globalThis.document = { body: new El('body'), createElement: (t) => new El(t) };
  const bus = createBus(), coach = createCoach({ bus, settings, store }), R = { bus, coach, settings, best, calls: [], tips: [], course: [], moves: [] };
  const [el, card] = ['coach', 'schein'].map((id) => document.body.kids.find((k) => k.id === id)), [head, text, help] = el.kids;
  Object.assign(R, { el, card, help, nr: () => head.kids[0].textContent, title: () => head.kids[1].textContent, text: () => text.textContent, caps: () => el.all('kbd').filter((k) => k.bit) });
  coach.done = (id) => R.tips.push(id);
  bus.on('call', (d) => R.calls.push(`${d.big}: ${d.mid}`)); bus.on('course', (d) => R.course.push(d)); bus.on('move', (d) => R.moves.push(d.what));
  coach.setMap(map, guide);
  R.round = (withMe = true) => { R.G = createGame({ map, world, bus, weapons: logic, rng: () => 0.5 }); R.me = withMe ? R.G.add({ id: 'me', name: 'Probe', kind: 'me' }) : null; R.G.courseBest = R.best; R.G.restart(0); };
  R.run = (sec, inp = {}) => { for (let i = 0; i < Math.max(1, Math.round(sec * 64)); i++) { for (let k = 0; k < 2; k++) R.G.tick(M.tick, new Map([['me', { ...IDLE, yaw: R.me.yaw, pitch: R.me.pitch, ...inp }]])); coach.update(1 / 64, R.me, R.me.alive, null); } };
  R.put = (z, v = 14) => { Object.assign(R.me.s, { x: z.x, y: z.y + 0.05, z: z.z, vx: -Math.sin(z.yaw) * v, vy: 0, vz: -Math.cos(z.yaw) * v }); R.me.yaw = z.yaw; };
  R.to = (n) => { if (R.me.course?.home !== false) { R.put({ x: 0, y: 0, z: 0, yaw: E }); R.run(0); } while (R.me.course.n < n) { R.me.course.surf = 9; R.put(C.checkpoints[R.me.course.n]); R.run(0); } }; // bis zur n-ten Station (ab 0)
  R.fall = () => { R.put({ x: 60, y: -9, z: 60, yaw: 0 }, 0); R.run(0); };
  R.goal = () => { R.to(C.checkpoints.length); R.put(C.finish, 2); R.run(0); };
  R.round(); R.run(0.1);
  return R;
}

/* ------------------------------------------------------ Tasten und Texte */
{
  // was wirklich auf der Tafel steht
  const Q = rig(), S = Object.fromEntries(LESSONS.map((l, n) => { Q.to(n); Q.run(0); return [l.id, { used: Q.caps().reduce((a, k) => a | k.bit, 0), mouse: Q.el.all('i').length > 0 }]; })), BIT = { left: 2, right: 8, jump: 16, slide: 32, hook: 64, fire: 128 };
  const want = { hop: ['jump'], strafe: ['left', 'right'], slide: ['slide'], walljump: ['jump', 'left', 'right'], wallrun: ['jump'], hook: ['hook'], surf: [], skim: ['jump'], rocket: ['jump', 'fire'] };
  ok('Jede Station führt die Tasten vor, um die es geht', LESSONS.every((l) => want[l.id].every((k) => S[l.id].used & BIT[k])) && !!(S.surf.used & (2 | 8)));
  ok('Slide, Haken und Schuss nur dort, wo sie dran sind', LESSONS.every((l) => !!(S[l.id].used & 32) === (l.id === 'slide') && !!(S[l.id].used & 64) === (l.id === 'hook') && !!(S[l.id].used & 128) === (l.id === 'rocket')));
  ok('Maus nur, wo man wirklich zieht', LESSONS.filter((l) => S[l.id].mouse).map((l) => l.id).join() === 'strafe,hook,rocket', LESSONS.filter((l) => S[l.id].mouse).map((l) => l.id).join());
  ok('Rückwärts läuft er nie', LESSONS.every((l) => !(S[l.id].used & 4)));
  const names = LESSONS.flatMap((l) => [...`${l.text} ${l.help}`.matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
  const text = Object.fromEntries(LESSONS.map((l) => [l.id, l.text]));
  ok('Die Texte sagen, was die Hände tun', /^\{jump\} genau bei jeder Landung antippen/.test(text.strafe) && /\{forward\} loslassen/.test(text.strafe) && /^Halt .* an\. .*Oben wieder \{forward\}/.test(text.walljump) && /Loslassen, sobald/.test(text.hook) && /\{forward\} los\..*\{right\} halten/.test(text.surf));
  ok('Jede Taste in den Texten gibt es', names.length > 9 && names.every((k) => KEYS[k]), [...new Set(names)].join(', '));
}

/* ------------------------------------------------- Einmal durch den Kurs */
{
  const R = rig(), seen = [], allow = [], hook = [];
  ok('Vor dem Start steht Station 1 da', R.el.has('an') && R.nr() === '1' && R.title() === 'Hüpfen' && /^Leertaste gedrückt/.test(R.text()) && R.help.hidden, R.text());
  for (let n = 0; n < LESSONS.length; n++) { R.to(n); R.run(0.05, { slot: 0 }); seen.push(R.title()); allow.push(R.me.slot); hook.push(R.me.s.hookReady <= R.me.s.time); }
  ok('Die Tafel geht mit jeder Station weiter', seen.join() === LESSONS.map((l) => l.title).join() && R.nr() === '9');
  ok('Nach jeder Station ein Lob', R.calls.length === 8 && R.calls[0] === 'Hüpfen sitzt: Station 1 von 9' && R.calls[7] === 'Flitschen sitzt: Station 8 von 9');
  ok('Nur die Zange, erst am Ende die Rakete', allow.join() === '4,4,4,4,4,4,4,4,3', allow.join());
  ok('Der Haken ist nur an seiner Station frei', hook.map((h, n) => (h ? n + 1 : '')).join('') === '6');
  R.goal(); R.run(0.1);
  ok('Im Ziel ist die Tafel weg und alles gelernt', !R.el.has('an') && !R.coach.on && !R.coach.fighters.length && R.tips.join() === LESSONS.map((l) => l.tip).join());
}
{
  // Kurz vor der roten Boje: mit Haken kommt man hin, eine Station früher greift er nicht
  const R = rig(), shot = { x: 118, y: 9, z: -18, yaw: WEST }, pull = (n) => { R.to(n); R.put(shot, 8); R.moves.length = 0; R.run(0, { hook: true, hookTap: true, pitch: 0.29 }); return R.moves.join(); };
  const early = pull(4), late = (R.put(C.checkpoints[4]), R.run(0), pull(5));
  ok('Zu früh gedrückt klickt er nur', /hookNo/.test(early) && /\bhook\b/.test(late), `${early} / ${late}`);
  const S = rig(); S.to(1); S.moves.length = 0; S.put({ x: 60, y: -9, z: 60, yaw: 0 }, 0); S.run(0, { hook: true, hookTap: true, pitch: -0.6 });
  ok('Auch im ersten Tick nach einem Sturz', !S.moves.includes('hook'), S.moves.join());
}

/* -------------------------------------------------------- Der Blitzer */
{
  const R = rig(), gate = C.checkpoints[1];
  R.to(1); R.put(gate, 45.4 / 3.6); R.run(0);
  ok('Zu langsam: zurück zum letzten Checkpoint', R.course.slice(-2).map((d) => d.what).join() === 'slow,fall' && R.me.course.n === 1 && Math.hypot(R.me.s.x - C.checkpoints[0].back.x, R.me.s.z) < 1, `x ${R.me.s.x.toFixed(1)}`);
  ok('Und er sagt, woran es lag', R.calls.at(-1) === `Zu langsam: ${Math.floor(R.course.at(-2).v * 3.6)} von 46 km/h`, R.calls.at(-1));
  ok('Das war kein Bad im Hafen', R.coach.falls === 0, `zählt ${R.coach.falls}`);
  R.put(gate, 46.5 / 3.6); R.run(0); ok('Schnell genug kommt man durch', R.me.course.n === 2 && R.title() === 'Slide');
  R.fall(); ok('Nach dem Blitzer geht es hinter der Lücke weiter', Math.abs(R.me.s.x - gate.back.x) < 1 && R.me.course.n === 2);
  // Genauso am Dach: Wer ohne Surfen drüben ankommt, geht zurück und erfährt, warum
  R.to(6); R.me.course.surf = 0; const wet = R.coach.falls; R.put(C.checkpoints[6]); R.run(0);
  ok('Nicht gesurft: zurück ans Dach, und er sagt, woran es lag', R.course.slice(-2).map((d) => d.what).join() === 'slow,fall' && R.me.course.n === 6 && R.calls.at(-1) === 'Erst surfen: D halten und an der Schräge entlang gucken' && R.coach.falls === wet, R.calls.at(-1));
}

/* ---------------------------------------------------------- Die Figur */
{
  const R = rig(), path = []; let lit = 0, wrong = 0;
  R.to(5);
  for (let i = 0; i < 64 * 8; i++) { R.run(0); const f = R.coach.fighters[0]; path.push(f ? [f.s.x, f.ghost] : null); if (R.caps().some((k) => k.has('an') && k.textContent === 'E')) { lit++; if (!f?.s.hook) wrong++; } R.put(C.checkpoints[4], 0); }
  const on = path.map((p) => (p ? 1 : 0)), starts = path.filter((p, i) => p && !path[i - 1]).map((p) => p[0]);
  ok('Er macht es vor, verschwindet und fängt von vorn an', starts.length >= 2 && starts.every((x) => Math.abs(x - starts[0]) < 1) && on.includes(0) && Math.max(...path.map((p) => p?.[1] ?? 0)) > 0.8, `${starts.length} Durchgänge in 8 s`);
  ok('Dabei leuchtet die Hakentaste', lit > 40 && lit < 200, `${(lit / 64).toFixed(1)} s`);
  ok('Und er hängt an einem Seil', wrong < lit / 4, `${wrong} von ${lit} Bildern ohne`);
}

{
  // Er fängt da an, wo man nach einem Sturz steht, nie dahinter
  const late = [];
  for (let n = 1; n < LESSONS.length; n++) {
    const R = rig(), p = C.checkpoints[n - 1].back ?? C.checkpoints[n - 1]; R.to(n); R.fall(); R.run(0.05);
    const f = R.coach.fighters[0], ahead = f ? -(f.s.x - p.x) * Math.sin(p.yaw) - (f.s.z - p.z) * Math.cos(p.yaw) : -99;
    if (ahead < -2 || Math.hypot(f.s.x - p.x, f.s.z - p.z) > 6) late.push(`${n + 1}: ${ahead.toFixed(1)} m`);
  }
  ok('Die Vorführung beginnt am Rückkehrpunkt', !late.length, late.join(', '));
  const R = rig(), gun = LESSONS.map((l, n) => { R.to(n); R.run(0.05); return R.coach.fighters[0]?.slot; });
  ok('Er trägt, was man an der Station in der Hand hat', gun.join() === '4,4,4,4,4,4,4,4,3', gun.join());
}

/* ------------------------------------------ Stürze, Bestzeit, Optionen */
{
  // Wer es erkennbar geschafft hat, darf die nächste Tafel schon lesen, der Checkpoint zählt trotzdem erst später
  const R = rig(); R.to(0); R.put({ x: 32, y: 0, z: 0, yaw: E }, 10); R.run(0);
  const soon = R.title() === 'Strafen' && R.me.course.n === 0 && !R.calls.length; R.fall(); R.run(0);
  ok('Die nächste Tafel kommt schon vor dem Checkpoint, nach einem Sturz ist die alte wieder da', soon && R.title() === 'Hüpfen');
  const wrong = LESSONS.flatMap((l, n) => { if (!l.soon || !n) return []; const Q = rig(); Q.to(n); Q.run(0); const a = Q.title(); Q.fall(); Q.fall(); Q.put({ x: l.soon.x, y: l.soon.y, z: l.soon.z, yaw: C.checkpoints[n].yaw }, 1); Q.run(0); return a === l.title && Q.title() === LESSONS[n + 1].title && Q.help.hidden ? [] : [l.title]; });
  ok('So an jeder Station mit Zone, ohne den Extratipp mitzunehmen', !wrong.length && LESSONS.filter((l) => l.soon).length === 7, wrong.join(', '));
}
{
  const R = rig(); R.to(3); R.fall(); R.fall(); const tip = !R.help.hidden; R.put(C.start, 0); R.run(0.1); const home = R.help.hidden && R.title() === 'Hüpfen'; R.to(0); R.run(0.1);
  ok('Zu Fuß zurück an den Start: kein Extratipp vom letzten Lauf', tip && home && R.help.hidden);
  const S = rig(); for (let i = 0; i < 2; i++) { S.to(0); S.fall(); S.run(0.05); } ok('An Station 1 zählen die Stürze trotzdem', !S.help.hidden, S.title());
}
{
  const R = rig({ best: { time: 40, marks: [] } }); R.to(2); R.run(7.5); const before = R.coach.on; R.put(C.checkpoints[1].back, 0); R.run(1); const after = R.coach.on && R.title() === 'Slide' && R.help.hidden; R.to(3); R.run(0.1);
  ok('Mit Führerschein: Wer 8 s nicht weiterkommt, bekommt den Fahrlehrer zurück', !before && after && !R.coach.on);
}
{
  const R = rig(); R.to(3);
  R.fall(); const one = R.help.hidden; R.fall();
  ok('Nach zwei Stürzen kommt der Extratipp', one && !R.help.hidden && R.help.textContent.startsWith('Spring erst, wenn du die Wand berührst'), R.help.textContent.slice(0, 40));
  R.to(4); ok('Geschafft: Er ist wieder weg', R.help.hidden && R.title() === 'Wallrun');
  // Zwischen den Wänden landet man immer wieder auf dem Deck. Ohne Sturz käme der Extratipp dort sonst nie
  const S = rig(); S.run(25); S.to(0); S.run(1); const home = S.help.hidden; S.to(3); S.run(15); const soon = S.help.hidden; S.run(6); const late = !S.help.hidden && S.help.textContent.startsWith('Spring erst, wenn'); S.to(4);
  ok('Auch wer 20 s lang nicht hochkommt, ohne zu stürzen, bekommt ihn', home && soon && late && S.help.hidden && S.coach.falls === 0, `${home} ${soon} ${late}`);
  R.G.backToCheckpoint(R.me, true); R.run(0.1); ok('R fängt vorn an', R.title() === 'Hüpfen' && R.el.has('an') && R.me.course.n === 0 && R.me.course.t0 === null && R.me.allow.join() === '4');
}
{
  const R = rig({ best: { time: 40, marks: [] } }); R.run(0.2); const before = R.coach.on;
  R.to(3); const calls = R.calls.length; R.fall(); const one = R.coach.on; R.fall(); const two = R.coach.on && R.title() === 'Walljump' && !R.help.hidden;
  R.to(4); R.run(0);
  ok('Mit Bestzeit hilft er erst nach zwei Stürzen, bis die Station sitzt', !before && !calls && !one && two && !R.coach.on);
}
{
  const R = rig({ settings: { tips: false } }); R.run(0.2); R.to(1); R.put(C.checkpoints[1], 5); R.run(0);
  ok('Tipps abgeschaltet: keine Tafel, keine Figur, „Zu langsam“ schon', !R.coach.on && !R.el.has('an') && !R.coach.fighters.length && /^Zu langsam: 1\d von 46 km\/h$/.test(R.calls.join()), R.calls.join());
  const K = rig({ settings: { keys: { jump: ['KeyB'], left: [] } } }); const a = K.text(); K.settings.keys = { jump: ['Mouse1'] }; K.run(0);
  ok('Eigene Tasten stehen auf der Tafel, auch nach dem Ändern', a.startsWith('B gedrückt') && K.text().startsWith('Mausrad gedrückt') && K.caps().some((k) => k.textContent === 'Mausrad'));
}

/* -------------------------------------------------- Station auslassen */
{
  // Wer fünfmal an derselben Station scheitert, darf an die nächste. Der Lauf zählt dann nicht mehr: keine Bestzeit, kein Führerschein
  const mem = new Map(), R = rig({ store: { setItem: (k, v) => mem.set(k, v) } }), who = R.el.kids[3].kids[0], key = (code, more = {}) => { R.coach.key({ code, repeat: false, ...more }); R.run(0.05); }, wet = (n) => { for (let i = 0; i < n; i++) { R.fall(); R.run(0.05); } };
  R.coach.skip = () => R.G.skip(R.me);
  R.to(5); wet(4); key('Enter'); const early = R.me.course.n === 5 && who.textContent === 'Fahrlehrer';
  wet(1); const shown = who.textContent; key('KeyX'); key('Enter', { repeat: true }); const calm = R.me.course.n === 5; key('Enter');
  const at = C.checkpoints[5].back ?? C.checkpoints[5];
  ok('Nach fünf Stürzen darf man die Station auslassen, vorher nicht', early && shown === 'Enter Station auslassen' && calm && R.me.course.n === 6 && R.title() === 'Surfen' && Math.hypot(R.me.s.x - at.x, R.me.s.z - at.z) < 1, `${shown}, jetzt ${R.title()}`);
  ok('An der nächsten Station ist das Angebot wieder weg', who.textContent === 'Fahrlehrer' && R.help.hidden); key('Enter'); ok('Und die Taste tut nichts', R.me.course.n === 6);
  R.goal(); R.run(1.3);
  ok('Ausgelassen: kein Ziel, keine Bestzeit, kein Führerschein', !R.course.some((d) => d.what === 'finish') && R.me.course.best === null && R.me.course.t0 === null && !R.card.has('an') && !mem.size && !R.coach.on);
  ok('Und er sagt, was noch fehlt', R.calls.at(-1) === 'Einmal rum: Für den Führerschein fehlt noch: Greifhaken', R.calls.at(-1));
  R.G.backToCheckpoint(R.me, true); R.run(0.1); R.goal(); R.run(1.3);
  ok('Noch mal von vorn, alles selbst: zählt wieder', R.course.at(-1).what === 'finish' && R.course.at(-1).record && R.card.has('an') && mem.size === 1);
}
{
  // Schon an Station 1, noch im Startfeld. Und an der letzten gibt es nichts mehr auszulassen
  const R = rig(), who = R.el.kids[3].kids[0], enter = () => { R.coach.key({ code: 'Enter' }); R.run(0.05); }; R.coach.skip = () => R.G.skip(R.me);
  for (let i = 0; i < 5; i++) { R.to(0); R.fall(); R.run(0.05); } enter(); const first = R.me.course.n === 1 && R.title() === 'Strafen' && R.me.course.t0 !== null;
  R.to(8); for (let i = 0; i < 6; i++) { R.fall(); R.run(0.05); } const last = who.textContent; enter();
  ok('Station 1 geht, die letzte nicht', first && last === 'Fahrlehrer' && R.me.course.n === 8, `${first}, ${last}`);
  // Mit Führerschein fehlt nichts mehr, und eine lange Liste passt nicht auf den Bildschirm
  const says2 = (best, n) => { const Q = rig({ best }); Q.coach.skip = () => Q.G.skip(Q.me); Q.to(1); for (let k = 0; k < n; k++) { for (let i = 0; i < 5; i++) { Q.fall(); Q.run(0.05); } Q.coach.key({ code: 'Enter' }); Q.run(0.05); } Q.goal(); return Q.calls.at(-1); };
  ok('Der Satz im Ziel passt', says2({ time: 40, marks: [] }, 1) === 'Einmal rum: Zählt nicht, ausgelassen: Strafen' && says2(null, 2) === 'Einmal rum: Für den Führerschein fehlen noch: Strafen, Slide' && says2(null, 4) === 'Einmal rum: Für den Führerschein fehlen noch: 4 Stationen', `${says2(null, 4)}`);
  // Wer nur festhängt, stürzt nie. Nach einer Minute steht es trotzdem da. Belegte Tasten nimmt er nicht
  const S = rig({ settings: { keys: { jump: ['Enter'] } } }), says = S.el.kids[3].kids[0]; S.run(70); const home = says.textContent; S.to(3); S.run(50); const soon = says.textContent; S.run(12);
  ok('Auch nach einer Minute ohne Sturz, mit einer freien Taste, aber nicht im Startfeld', home === 'Fahrlehrer' && soon === 'Fahrlehrer' && says.textContent === 'N Station auslassen', `${soon}, ${says.textContent}`);
}

/* ------------------------------------------------------ Der Führerschein */
{
  const mem = new Map(), R = rig({ settings: { name: 'Kalle' }, store: { setItem: (k, v) => mem.set(k, v) } }), pic = new El('canvas');
  R.coach.photo = { kmh: 52, picture: pic }; R.to(7); R.fall(); R.fall(); R.goal();
  const time = R.course.at(-1).time, clock = `0:${time.toFixed(2).padStart(5, '0').replace('.', ',')} Minuten`, soon = R.card.className;
  R.run(1.3);
  ok('Zum ersten Mal im Ziel: Führerschein nach einer Sekunde', R.course.at(-1).what === 'finish' && soon === '' && R.card.className === 'an');
  const row = Object.fromEntries(R.card.all('dt').map((e, i) => [e.textContent, R.card.all('dd')[i].textContent]));
  ok('Name, Zeit, Tempo und Bäder stimmen', row.Name === 'Kalle' && row.Fahrzeit === clock && row['Geblitzt mit'] === '52 km/h' && row['Baden gegangen'] === '2-mal', JSON.stringify(row));
  ok('Passbild ist eine Kopie vom Blitzerfoto', R.card.all('canvas')[0].drawn === pic);
  ok('Er liegt auch im Speicher', JSON.parse(mem.get('hops-schein')).time === time && JSON.parse(mem.get('hops-schein')).falls === 2);
  R.G.backToCheckpoint(R.me, true); R.run(0); const gone = R.card.className === '';
  R.goal(); R.run(1.3); ok('R steckt ihn weg, ein zweites Mal gibt es ihn nicht', gone && R.course.at(-1).what === 'finish' && R.card.className === '');
}
for (const [name, store] of [['kein Speicher', null], ['gesperrter Speicher', { setItem() { throw new Error('gesperrt'); } }]]) { const R = rig({ store }); R.goal(); R.run(1.3); ok(`Führerschein auch mit: ${name}, ohne Foto`, R.card.className === 'an' && /Baden gegangennie/.test(R.card.textContent) && !/Geblitzt/.test(R.card.textContent)); }

/* ------------------------------------------------------- Karte und Runde */
{
  const R = rig(); R.to(2); R.fall(); R.fall();
  R.coach.setMap({ course: { start: C.start, checkpoints: [], finish: C.finish } }, null); for (const what of ['start', 'checkpoint', 'slow', 'fall', 'finish', 'restart']) R.bus.emit('course', { what, n: 1, of: 2, time: 3, delta: null, v: 1, min: 2 });
  R.coach.update(2, R.me, true, null);
  ok('Parcours ohne Übungen: kein Fahrlehrer, kein Führerschein', !R.coach.has() && !R.coach.on && R.el.className === '' && R.card.className === '' && !R.coach.fighters.length && R.coach.lesson === null);
  R.coach.setMap({}, null); R.coach.update(0.1, null, false, null); R.coach.setMap(map, GHOST); R.run(0);
  ok('Karte ohne Kurs, niemand da, dann zurück: wieder von vorn', R.coach.has() && R.help.hidden && R.coach.falls === 0);
}
{
  const R = rig({ guide: null }); R.to(1); R.run(0.1); ok('Fehlt die Vorführung, läuft der Kurs trotzdem', !R.coach.has() && !R.el.has('an') && R.me.course.n === 1);
  R.put(C.checkpoints[1], 5); R.run(0); ok('Auch dann steht da, warum es zurückgeht', R.calls.at(-1)?.startsWith('Zu langsam'), R.calls.at(-1) ?? 'nichts');
}
{
  const R = rig(); R.to(1); R.round(false); // „Runde verlassen“: im Menü ruft js/main.js update() nicht mehr auf
  ok('Im Menü hängt keine Tafel', !R.el.has('an') && !R.coach.on, `Klasse „${R.el.className}“`);
}
{
  const R = rig(); R.to(8); R.fall(); R.fall(); R.goal(); R.run(0.3); R.best = { time: 30, marks: [] }; R.round(); R.run(0.2);
  ok('Neue Runde: Alte Stürze holen den Fahrlehrer nicht zurück', !R.coach.on);
  R.run(1.5); ok('Neue Runde: kein Führerschein vom letzten Mal', R.card.className === '', `Klasse „${R.card.className}“`);
}
{
  const R = rig(); R.goal(); R.fall(); R.fall(); R.put(C.start, 0); R.run(0.2);
  ok('Baden nach dem Ziel zählt nicht für den nächsten Lauf', R.me.course.home && !R.coach.on);
}

/* ------------------------------------ Wer ankommt, hat die Station auch */
// Stellen am Rand, an denen man landen kann, und ein Stück weiter in Richtung nächste Station. n = so viele Checkpoints müssen es dann sein
for (const [n, x, y, z, tx, tz] of [[1, 39, 0, 4.2, 47, 2.6], [3, 123.6, 0, 29.6, 128.5, 26], [5, 125.4, 5.2, -12.4, 124, -13.5], [7, 29, -1, -11.8, 19, -11.8], [8, 2.5, -1, -11.8, -9, -11.8]]) {
  const R = rig(); R.to(n - 1); R.me.course.surf = 9; R.put({ x, y, z, yaw: Math.atan2(x - tx, z - tz) }, 6);
  for (let i = 0; i < 128 && Math.hypot(R.me.s.x - tx, R.me.s.z - tz) > 0.6; i++) { R.me.yaw = Math.atan2(R.me.s.x - tx, R.me.s.z - tz); R.run(0, { f: 1 }); }
  ok(`${n} ${LESSONS[n - 1].title}: zählt auch am Rand des Decks`, R.me.course.n === n && !R.course.some((d) => d.what === 'fall'), R.me.course.n === n ? '' : `vorbei bei ${R.me.s.x.toFixed(0)} / ${R.me.s.z.toFixed(0)}`);
}
console.log(`${bad ? `${bad} Fehler` : 'alles grün'}`);
process.exit(bad ? 1 : 0);
