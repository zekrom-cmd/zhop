// Duell: Datei schreiben und lesen, kaputte Dateien, Regeln gegen den Gegner, Ziehen ins Fenster, Taste G. Aufruf: node test/duell.test.mjs
import { createBus } from '../js/bus.js';
import { createGame } from '../js/game.js';
import { World } from '../js/world.js';
import { M } from '../js/move.js';
import { createGhost, newTape, pack, unpack, STEP, W, LONGEST } from '../js/ghost.js';
import { createCard } from '../js/tour-card.js';
import { buildMap } from '../js/school.js';
import { GHOST } from '../js/school.ghost.js';
import * as tour from '../js/tour.js';
import { trackSum, fileName, writeDuell, readDuell, fits, createDuell } from '../js/duell.js';

let bad = 0;
const ok = (n, c, t = '') => { console.log(c ? 'ok  ' : 'FAIL', n, t); if (!c) bad++; };
const NOW = Date.parse('2026-12-31T19:00:00Z'), DAY = '2026-12-30';
const MAPS = [
  { id: 'kranplatz', name: 'Kranplatz', mode: 'ffa' }, { id: 'fahrschule', name: 'Fahrschule', mode: 'parkour', load: async () => ({ buildMap }) },
  { id: 'tour', name: 'Tagestour', mode: 'parkour', load: async () => ({ buildMap: tour.buildMap }) }, { id: 'weg', name: 'Weg', mode: 'parkour', load: async () => { throw new Error('kein Netz'); } },
];
const map = buildMap(), band = { ...unpack(GHOST), skin: 3, sum: trackSum(map) }, text = writeDuell(map, band, 'Mehmet'), read = (t) => readDuell(t, MAPS, NOW);

/* ---------------------------------------------------- Schreiben und Lesen */
const back = read(text);
ok('Schreiben und Lesen ist verlustfrei', back?.name === 'Mehmet' && back.map === 'fahrschule' && back.time === band.time && back.skin === 3 && back.sum === band.sum && back.marks.join() === band.marks.join() && back.D.length === band.D.length && back.D.every((v, i) => v === band.D[i]) && fits(back, map));
const day = tour.buildMap(DAY), far = read(writeDuell(day, unpack(tour.GHOST), 'Ayşe 🦊'));
ok('Tagestour: Der Tag reist mit', far?.map === 'tour' && far.day === DAY && far.name === 'Ayşe 🦊' && fits(far, day));
ok('Dateiname', fileName({ id: 'neonwelle' }, 58.31) === 'hops-neonwelle-0-58-31.duell' && fileName(day, 71.204) === 'hops-tagestour-2026-12-30-1-11-20.duell', fileName(day, 71.204));
const long = newTape(); for (let t = 0; t < 500; t += M.tick) long.put(t, { x: 1, y: 2, z: 3, vx: 0, vy: 0, vz: 0, h: M.tall }, 0, 0);
const slow = writeDuell(map, long.done(500.01, { skin: 0 }), 'Schnecke');
ok('Auch der längste Lauf passt in die Datei', slow.length < 4e5 && read(slow)?.D.length === W * (LONGEST / STEP + 1), `${(slow.length / 1000).toFixed(0)} KB`);

/* ------------------------------------------------------- Kaputte Dateien */
const o = JSON.parse(text), mit = (x) => JSON.stringify({ ...o, ...x }), cut = (n) => btoa(atob(o.data).slice(0, n));
const kaputt = {
  'leer': '', 'kein JSON': 'Hallo, ich bin ein Bild', 'abgeschnitten': text.slice(0, -40), 'nur null': 'null', 'eine Zahl': '7', 'eine Liste': `[${text}]`, 'zu groß': text + ' '.repeat(4e5),
  'ohne Kennung': mit({ hops: 'clip' }), 'andere Fassung': mit({ v: 2 }), 'unbekannte Karte': mit({ map: 'mond' }), 'Kampfkarte': mit({ map: 'kranplatz' }), 'Karte ist ein Objekt': mit({ map: { id: 'fahrschule' } }),
  'Zeit fehlt': mit({ time: undefined }), 'Zeit null': mit({ time: 0 }), 'Zeit unendlich': text.replace(/"time":[\d.]+/, '"time":1e999'), 'Zeit als Text': mit({ time: '26.5' }), 'Zeit riesig': mit({ time: 1e6 }),
  'Band zu kurz für die Zeit': mit({ time: o.time + 1 }), 'Band zu lang': mit({ time: o.time - 1 }), 'Band abgeschnitten': mit({ data: cut(9000) }), 'halbe Zeile': mit({ data: cut(9001) }), 'kein Base64': mit({ data: '<img src=x onerror=alert(1)>' }), 'Band ist eine Liste': mit({ data: [1, 2, 3] }), 'Band fehlt': mit({ data: undefined }),
  'Checkpoints keine Liste': mit({ marks: 'abc' }), 'Checkpoint ist null': mit({ marks: [null] }), 'Checkpoint als Text': mit({ marks: ['3'] }), 'Checkpoints rückwärts': mit({ marks: [5, 4] }), 'Checkpoint nach dem Ziel': mit({ marks: [o.time + 1] }), 'Checkpoint vor dem Start': mit({ marks: [-1] }), 'tausend Checkpoints': mit({ marks: Array.from({ length: 1000 }, (_, i) => (i + 1) / 100) }),
  'Figur krumm': mit({ skin: 1.5 }), 'Figur zu groß': mit({ skin: 1e9 }), 'Figur als Text': mit({ skin: 'gold' }), 'Name fehlt': mit({ name: undefined }), 'Name ist ein Objekt': mit({ name: { a: 1 } }), 'Prüfsumme als Text': mit({ sum: 'x' }), 'Prüfsumme negativ': mit({ sum: -1 }),
  'Tagestour ohne Tag': mit({ map: 'tour' }), 'Tag gibt es nicht': mit({ map: 'tour', day: '2026-02-31' }), 'Tag ist kein Tag': mit({ map: 'tour', day: '../../x' }), 'Tag in der Zukunft': mit({ map: 'tour', day: '2027-01-05' }), 'Tag vor der ersten Tour': mit({ map: 'tour', day: '1999-01-01' }),
};
const durch = Object.entries(kaputt).filter(([, t]) => { try { return read(t) !== null; } catch { return true; } }).map(([n]) => n);
ok(`${Object.keys(kaputt).length} kaputte Dateien fallen durch, keine wirft`, !durch.length, durch.join(', '));
ok('In Neuseeland ist schon morgen', readDuell(mit({ map: 'tour', day: '2027-01-01' }), MAPS, NOW) && !readDuell(mit({ map: 'tour', day: '2027-01-02' }), MAPS, NOW));
ok('Zu viele Checkpoints oder ein Band weit draußen passen nicht auf die Strecke', !fits(read(mit({ marks: [...o.marks, o.time] })), map) && !fits({ ...back, D: back.D.map((v, i) => (i === W * 5 ? 32000 : v)) }, map));
const zauber = '\u202E<b>Ein viel zu langer Name</b>\u0000';
ok('Name: kurz und ohne unsichtbare Zeichen, leer wird Jemand', read(mit({ name: zauber })).name === '<b>Ein viel zu l' && read(mit({ name: ' \u200b ' })).name === 'Jemand', read(mit({ name: zauber })).name);

/* ------------------------------------------------------------- Prüfsumme */
const moved = buildMap(), noise = buildMap(); moved.solids[40].verts[0][1] += 0.01; for (const b of noise.solids) for (const v of b.verts) v[0] += 1e-13;
const wide = buildMap(); wide.course.checkpoints[2].r += 0.5;
ok('Prüfsumme: gleich bei gleicher Strecke, anders nach jeder Änderung', trackSum(map) === trackSum(buildMap()) && trackSum(map) === trackSum(noise) && trackSum(map) !== trackSum(moved) && trackSum(map) !== trackSum(wide), String(trackSum(map)));

/* ---------------------------------------------------- Regeln gegen den Gegner */
const mem = new Map(), store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) }, world = new World(map.solids, map.water.y), C = map.course;
const IDLE = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };
// Ein Lauf durch das echte Regelwerk: steht wait Sekunden je Abschnitt herum und springt dann in den nächsten Checkpoint
function round(rival, waits, bus = createBus()) {
  const G = createGame({ map, world, bus, rng: () => 0.5 }), me = G.add({ id: 'me', name: 'Ich', kind: 'me', skin: 5 }), ghost = createGhost({ bus, mapId: 'fahrschule', store, guide: GHOST, rival, sum: trackSum(map) }), said = [];
  Object.defineProperty(G, 'courseBest', { get: () => ghost.versus }); bus.on('course', (d) => said.push(d)); G.restart(0);
  const tick = (sec) => { for (let t = 0; t < sec; t += M.tick) { G.tick(M.tick, new Map([['me', { ...IDLE, yaw: me.yaw }]])); if (me.course?.t0 != null) ghost.record(G.time - me.course.t0, me); } };
  const go = (z, v = 0) => { Object.assign(me.s, { x: z.x, y: z.y + 0.05, z: z.z, vx: v, vy: 0, vz: 0, ground: false }); if (me.course) me.course.surf = 9; };
  const run = () => { G.backToCheckpoint(me, true); tick(0.1); go({ x: 6, y: 0, z: 0 }); tick(0.02); for (const [i, z] of [...C.checkpoints, C.finish].entries()) { tick(waits[i] ?? waits.at(-1)); go(z, 14); tick(0.02); } };
  return { G, me, ghost, bus, said, run, map, of: (what) => said.filter((d) => d.what === what) };
}
const own = round(null, [0.5]); own.run();
ok('Ohne Duell: Vorläufer dabei, Bestzeit samt Prüfsumme gespeichert', own.ghost.best && unpack(JSON.parse(mem.get('hops-geist:fahrschule'))).sum === trackSum(map) && own.of('finish')[0].record, `${own.ghost.best?.time.toFixed(2)} s`);
const mine = own.ghost.best.time, seen = (g) => { for (let i = 0; i < 40; i++) g.update(0.1, null, null); return g.fighters.map((f) => f.id).join(); };
const quick = { ...back, time: mine - 1, marks: own.ghost.best.marks.map((t) => t - 0.4) }, D1 = round(quick, [0.5]); D1.run();
ok('Im Duell läuft nur der Gegner mit, in eigener Farbe', seen(D1.ghost) === 'r:rival' && ![0xffc02e, 0x2fd0c0].includes(D1.ghost.fighters[0].ghostColor) && seen(createGhost({ bus: createBus(), mapId: 'fahrschule', store, guide: { ...GHOST, time: 1 } })) === 'r:best,r:guide');
ok('Checkpoints zählen gegen den Gegner', D1.of('checkpoint').length === C.checkpoints.length && D1.of('checkpoint').every((d) => Math.abs(d.delta - 0.4) < 0.03), D1.of('checkpoint').map((d) => d.delta?.toFixed(2)).join(' '));
ok('Die eigene Bestzeit zählt weiter für sich', D1.of('finish')[0].best <= mine && Math.abs(D1.of('finish')[0].delta) < 0.03);
const D2 = round({ ...back, time: 1, marks: [] }, [0.3]); D2.run();
ok('Schneller als vorher, langsamer als der Gegner: neue eigene Bestzeit', D2.of('finish')[0].record && D2.ghost.best.time < mine && D2.of('checkpoint').every((d) => d.delta === null) && D2.ghost.rival.time === 1);

/* --------------------------------------------- Datei ins Fenster, Taste G */
class El {
  constructor(tag) { Object.assign(this, { tag, className: '', kids: [], own: '', attr: {} }); }
  append(...k) { this.kids.push(...k); } prepend(...k) { this.kids.unshift(...k); } replaceChildren(...k) { this.own = ''; this.kids = k; } setAttribute(k, v) { this.attr[k] = v; } remove() {} click() { links.push(this.download); }
  get textContent() { return this.own + this.kids.map((k) => k.textContent ?? k).join(''); } set textContent(s) { this.own = String(s); this.kids = []; }
  set innerHTML(s) { throw new Error('innerHTML'); }
  get classList() { const all = () => this.className.split(' ').filter(Boolean), put = (c, on) => { this.className = [...all().filter((x) => x !== c), ...(on ? [c] : [])].join(' '); }; return { contains: (c) => all().includes(c), add: (c) => put(c, true), remove: (c) => put(c, false) }; }
}
const links = [], hear = {}, wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
Object.assign(globalThis, { document: { head: new El('head'), body: new El('body'), createElement: (t) => new El(t) }, addEventListener: (t, fn) => { (hear[t] ??= []).push(fn); }, removeEventListener() {} });
const blobs = []; URL.createObjectURL = (b) => { blobs.push(b); return 'blob:x'; }; URL.revokeObjectURL = () => {};
const fire = (t, e) => { let kept = true; for (const fn of hear[t] ?? []) fn({ target: { closest: () => null }, ...e, preventDefault() { kept = false; } }); return kept; }; // true = der Browser macht, was er will
const file = (name, data, type = '') => new File([data], name, { type }), drop = (...files) => fire('drop', { dataTransfer: { files, types: ['Files'], items: files } });
const T = { busy: '', map, ghost: null, mode: 'menu' }, calls = [], starts = [], locks = [], bus = createBus(); bus.on('call', (d) => calls.push(d));
let now = 1000; performance.now = () => now;
const card = createCard({ bus, store, home: 'x', now: () => now / 1000, more: () => duell.line() });
const duell = createDuell({ bus, settings: { name: 'Zekrom' }, maps: MAPS, input: { uses: (c) => T.uses === c, lock: () => { locks.push(1); }, unlock: () => { locks.push(0); } }, game: () => T, start: (d) => starts.push(d), pause: () => { T.mode = 'pause'; }, now: () => now });
const line = () => (duell.el.className ? duell.el.textContent : ''), say = (d) => { calls.length = 0; bus.emit('course', { n: 0, of: 8, time: 0, best: null, delta: null, ...d }); return calls.at(-1); };

ok('Ein Bild wird übergangen, die Seite bleibt trotzdem stehen', !drop(file('foto.png', 'x', 'image/png')) && !fire('dragover', { dataTransfer: { files: [], types: ['Files'], items: [{ kind: 'file', type: 'image/png' }] } }) && (await wait(), !line() && !starts.length && !locks.length));
ok('Auch ein Link öffnet sich nicht, Text in ein Feld geht weiter', !fire('drop', { dataTransfer: { files: [], types: ['text/uri-list'], items: [] } }) && fire('drop', { target: { closest: () => ({}) }, dataTransfer: { files: [], types: ['text/plain'], items: [] } }));
drop(file('hops-fahrschule-0-26-58.duell', 'kaputt')); await wait();
ok('Kaputte Datei: ein Satz, kein Start', /Duell-Datei stimmt etwas nicht/.test(line()) && !starts.length && !locks.length, line());
drop(file('a.duell', mit({ marks: [...o.marks, o.time] }))); await wait(150); ok('Zu viele Checkpoints: ein Satz, kein Start, die Maus ist wieder frei', /stimmt etwas nicht/.test(line()) && !starts.length && locks.join() === '1,0');
drop(file('a.duell', mit({ map: 'weg' }))); await wait(); ok('Strecke lädt nicht: ein Satz, kein Start', /lädt gerade nicht/.test(line()) && !starts.length, line());
{ // Zu früh reingezogen: Die Datei wartet. Wer dabei „Spielen“ drückt, wartet auf R.load und bekommt das Duell statt einer zweiten Runde
  T.busy = 'solo'; drop(file('a.duell', text)); await wait(); duell.update(0.1, false); const first = line(), early = duell.load; let got = null; early?.then((x) => { got = x; });
  ok('Während das Spiel lädt: ein Satz, noch kein Start', /lädt noch/.test(first) && !starts.length && early, first);
  T.busy = ''; duell.ready(); const kept = duell.load === early; await wait(150); ok('Ist es fertig, startet das Duell von selbst', kept && starts.length === 1 && starts[0].name === 'Mehmet' && got === true && duell.load === null, `${starts.length} ${got}`);
  T.busy = 'solo'; drop(file('a.duell', 'kaputt')); await wait(); T.busy = ''; duell.load.then((x) => { got = x; }); duell.update(0.1, false); await wait(150);
  ok('War sie kaputt, geht „Spielen“ normal weiter', got === false && duell.load === null && starts.length === 1 && /stimmt etwas nicht/.test(line()), line());
  T.busy = 'solo'; drop(file('a.duell', text)); await wait(); got = null; duell.load.then((x) => { got = x; }); T.busy = ''; duell.ready(); drop(file('b.duell', mit({ name: 'Bo' }))); await wait(200);
  ok('Fällt dabei noch eine zweite Datei rein, wartet „Spielen“ auf die', got === true && starts.length === 2 && starts[1].name === 'Bo' && duell.load === null, `${starts.length} ${got}`); starts.length = 0; }
drop(file('foto.png', 'x', 'image/png'), file('hops-fahrschule.duell (1).json', text, 'application/json')); await wait(150);
ok('Heile Datei startet das Duell mit der fertigen Karte', starts.length === 1 && starts[0].name === 'Mehmet' && starts[0].track.id === 'fahrschule' && !starts[0].changed && locks.at(-1) === 1);
drop(file('t.duell', writeDuell(day, { ...unpack(tour.GHOST), sum: 1 }, 'Ayşe'))); await wait(300);
ok('Tagestour vom Vortag, Strecke hat sich geändert', starts[1]?.track.day === DAY && starts[1].changed === true);

// Das Duell wartet in der Pause auf einen Klick, da fällt noch eine kaputte Datei ins Fenster
{ document.body.className = ''; T.mode = 'pause'; T.ghost = { rival: { ...starts[0], name: 'Bo' }, best: null }; duell.update(0.1, false); const first = line();
  drop(file('kaputt.duell', '{')); await wait(150); const mid = line(); for (let i = 0; i < 120; i++) duell.update(0.1, false);
  ok('Hinweis „Klick auf Weiter“ kommt nach einer Fehlermeldung wieder', /Klick auf Weiter.*Bo/.test(first) && !/Weiter/.test(mid) && line() === first, `${first} / ${mid} / ${line()}`); T.ghost = null; duell.update(0.1, false); }

document.body.className = 'spielt'; T.mode = 'game';
T.ghost = { rival: { ...starts[0], name: '<i>Mo</i>' }, best: null }; duell.update(0.1, false); ok('Angesagt wird erst, wenn es wirklich losgeht', !calls.length);
duell.update(0.1, true); duell.update(0.1, true);
ok('Ansage am Start', calls.length === 1 && calls[0].big === 'Duell mit <i>Mo</i>' && calls[0].mid === '0:26,58 in der Fahrschule' && !calls[0].small && calls[0].to === 'me', calls[0]?.mid);
T.ghost.rival = starts[1]; T.map = day; calls.length = 0; duell.update(0.1, true); ok('Ansage nennt den Tag und die geänderte Strecke', /Tagestour vom 30\.12\./.test(calls[0]?.mid) && /geändert/.test(calls[0]?.small), `${calls[0]?.mid} / ${calls[0]?.small}`);
T.map = map; T.ghost = { rival: { ...starts[0], time: 50 }, best: { ...band, time: 49.5 } };
const vor = say({ what: 'checkpoint', n: 2, time: 9, delta: -0.421 }), nach = say({ what: 'checkpoint', n: 3, time: 12, delta: 1.2 });
ok('Checkpoint: Vorsprung und Rückstand auf den Gegner', vor.big === '−0,42' && vor.mid === 'vor Mehmet' && vor.tone === 'vor' && nach.big === '+1,20' && nach.mid === 'hinter Mehmet' && nach.tone === 'nach');
const win = say({ what: 'finish', time: 49.5, record: true }), lost = say({ what: 'finish', time: 51.25, record: false }), even = say({ what: 'finish', time: 50.001, record: false });
ok('Ziel: gewonnen, verloren, gleich', win.big === 'Du hast Mehmet geschlagen' && win.mid === '0,50 Sekunden Vorsprung' && lost.big === 'Mehmet bleibt vorn' && lost.mid === '1,25 Sekunden Rückstand' && even.big === 'Gleichstand', [win, lost, even].map((c) => `${c.big}: ${c.mid} / ${c.small}`).join(' | '));
ok('Im Ziel steht die Taste', /^G speichert deine Bestzeit/.test(line()), line());

const press = (code = 'KeyG', more = {}) => fire('keydown', { code, ...more });
press(); await wait(); ok('G gleich nach dem Ziel zählt noch nicht', !links.length);
now += 1000; press('KeyG', { ctrlKey: true }); press('KeyG', { repeat: true }); press('KeyH'); await wait(); ok('Andere Tasten auch nicht', !links.length);
press(); await wait(); const sent = blobs[0] && read(await blobs[0].text());
ok('G speichert die beste Runde unter dem eigenen Namen', links[0] === 'hops-fahrschule-0-49-50.duell' && blobs[0].size < 4e5 && JSON.parse(await blobs[0].text()).name === 'Zekrom' && /^Gespeichert/.test(line()), links[0]);
ok('Die gespeicherte Datei trägt die Prüfsumme der Aufnahme', JSON.parse(await blobs[0].text()).sum === band.sum && sent === null); // 49,5 s und ein Band für 26,6 s: genau das fällt beim Lesen auf
say({ what: 'start' }); press(); await wait(); ok('Unterwegs macht G nichts', links.length === 1 && !line());
T.uses = 'KeyG'; say({ what: 'finish', time: 60, record: false }); ok('Ist G schon belegt, gibt es eine andere Taste', /^J speichert/.test(line())); now += 1000; press('KeyG'); press('KeyJ'); await wait(); ok('und nur die gilt', links.length === 2); T.uses = null;

T.ghost.rival = null; T.map = day; card.setMap(day); say({ what: 'start' }); say({ what: 'finish', time: 40, record: true });
ok('Tagestour: Die Taste steht auf dem Lieferschein, nicht noch mal darunter', /C kopiert dein Ergebnis.*G speichert/.test(card.el.textContent) && !line());
now += 1000; press(); await wait(); ok('Dort steht auch, dass es geklappt hat', /Gespeichert/.test(card.el.textContent) && links.at(-1).startsWith('hops-tagestour-2026-12-30-'), links.at(-1));

// In Claude: Freigabe statt Link, eine Endung, die dort durchgeht, und die Maus für die Rückfrage
const asked = []; let answer = async () => {}; globalThis.claude = { use: async (n) => n === 'downloads' && { save: (x) => { asked.push(x); return answer(); } } };
T.map = map; card.setMap(map); say({ what: 'start' }); await wait(); say({ what: 'finish', time: 60, record: false }); now += 1000; press(); await wait(); const n = links.length;
ok('In Claude über die Freigabe, mit der Endung .json', asked[0]?.filename === 'hops-fahrschule-0-49-50.duell.json' && T.mode === 'game' && links.length === n && /^Gespeichert/.test(line()));
const warn = console.warn; console.warn = () => {}; answer = () => new Promise((_, no) => setTimeout(() => no(new Error('abgelehnt')), 600)); press(); await wait(500); const paused = T.mode; await wait(200); console.warn = warn;
ok('Fragt Claude nach, macht das Spiel Pause und gibt die Maus frei. Nein heißt nein', paused === 'pause' && /nicht geklappt/.test(line()), line());
globalThis.claude = { use: async () => null }; const nobody = createDuell({ bus: createBus(), settings: {}, maps: MAPS, input: { uses: () => false }, game: () => T, start() {}, pause() {} }); await wait();
ok('Ohne Freigabe steht die Taste nirgends', !nobody.line());
console.log(bad ? `${bad} Fehler` : 'Duell: alles in Ordnung'); process.exit(bad ? 1 : 0);
