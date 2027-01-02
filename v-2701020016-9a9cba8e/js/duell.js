// Duell: Deine Bestzeit als Datei für Freunde. Wer sie ins Fenster zieht, läuft auf derselben Strecke gegen deinen Geist, ohne Server und ohne Konto.
// Aufnehmen und Abspielen macht js/ghost.js, hier geht es um die Datei, die Ansagen und die Taste im Ziel. Den Start selbst macht play() in js/main.js.
// Die Datei kommt von Fremden: Nichts daraus gilt, bevor readDuell und fits es geprüft haben, und der Name wird nur als Text ausgegeben, nie als HTML.
import { STEP, W, LONGEST, pack, unpack } from './ghost.js';
import { keep } from './clip.js';
import { h, lap, num } from '../modules/ui/dom.js';
import { cleanName } from '../modules/ui/settings.js';

const MOST = 4e5, FIRST = '2026-12-28', FAR = 90, HOUR = 36e5; // Byte (der längste Lauf braucht 302 000), erster Tag der Tagestour, so viele Meter lässt js/game.js einen über den Rand der Karte hinaus

/* ----------------------------------------------------------------- Datei */
// Prüfsumme der Strecke: Körper, Platten, Schubflächen und Zonen auf Millimeter. Der krumme Faktor hält glatte Werte weg von der Rundungsgrenze, denn sin und cos weichen je nach Browser in der letzten Stelle ab
export function trackSum({ solids, pads, boosts, course: C }) {
  const text = JSON.stringify([solids.map((b) => b.verts), pads, boosts, C.start, C.checkpoints, C.finish], (k, v) => (typeof v === 'number' ? Math.round(v * 977.31) : v));
  let sum = 2166136261;
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 16777619);
  return sum >>> 0;
}
export const fileName = (map, time) => `hops-${map.tour ? `${map.name.toLowerCase()}-${map.day}` : map.id}-${lap(time).replace(/\D/g, '-')}.duell`;
export const writeDuell = (map, tape, name) => JSON.stringify({ hops: 'duell', map: map.id, day: map.day, ...pack({ ...tape, name }) });

const between = (v, a, b) => typeof v === 'number' && v >= a && v <= b, whole = (v, b) => Number.isInteger(v) && between(v, 0, b); // NaN und unendlich fallen durch
// Ein echter Tag, der irgendwo auf der Welt schon angefangen hat. Freunde in Neuseeland sind uns voraus
function isDay(day, now) {
  const t = typeof day === 'string' && day >= FIRST ? Date.parse(`${day}T12:00:00Z`) : NaN;
  return t <= now + 26 * HOUR && new Date(t).toISOString().slice(0, 10) === day;
}
// Prüft alles, was sich ohne die Strecke prüfen lässt. Gibt { map, day, name, time, marks, skin, sum, D } zurück oder null
export function readDuell(text, maps, now = Date.now()) {
  try {
    const o = text.length <= MOST && JSON.parse(text), tour = o.map === 'tour';
    if (o.hops !== 'duell' || !maps.some((m) => m.id === o.map && m.mode === 'parkour') || (tour && !isDay(o.day, now))) return null;
    if (!between(o.time, 1, 6000) || !whole(o.skin, 63) || typeof o.name !== 'string' || !(o.sum === undefined || whole(o.sum, 2 ** 32 - 1))) return null;
    if (!Array.isArray(o.marks) || o.marks.length > 99 || !o.marks.every((t, i) => between(t, 0, o.time) && t > (o.marks[i - 1] ?? 0))) return null;
    const tape = unpack(o);
    if (!tape || Math.abs(tape.D.length / W - Math.min(o.time, LONGEST) / STEP) > 2) return null;
    return { ...tape, map: o.map, day: tour ? o.day : undefined, name: cleanName(o.name.slice(0, 99)) || 'Jemand' };
  } catch { return null; } // kein JSON, kein Base64, kein Objekt
}
// Passt das Band auf die Strecke? Höchstens so viele Zeiten wie Checkpoints, und nirgends weiter draußen, als man beim Spielen kommt
export function fits({ marks, D }, { course, min, max }) {
  for (let i = 0; i < D.length; i += W) for (let k = 0; k < 3; k++) if (!between(D[i + k] / 100, min[k] - FAR, max[k] + FAR)) return false;
  return marks.length <= course.checkpoints.length;
}

/* -------------------------------------------------------------- Im Spiel */
// Eine Zeile im Stil von #tips aus index.html, die auch im Menü und in der Pause zu sehen ist
const CSS = `
#duell { position: fixed; z-index: 90; left: 50%; bottom: 1.4vmin; transform: translate(-50%, 8px); width: max-content; max-width: min(92vw, 31em); box-sizing: border-box; padding: .4em .8em; background: #10283af0; color: #fff; text-align: center; text-wrap: balance; font: 700 clamp(15px, 2.65vmin, 42px)/1.34 "Saira Condensed", "Arial Narrow", system-ui, sans-serif; opacity: 0; transition: opacity .2s, transform .2s; pointer-events: none; }
.spielt #duell { bottom: var(--hu-tipps, 20%); background: #10283ad9; }
#duell.an { opacity: 1; transform: translate(-50%, 0); }
#duell.an ~ #tips { opacity: 0; }
#duell kbd { display: inline-block; font: inherit; line-height: 1.1; padding: .05em .45em .07em; background: #fbfaf4; color: #10283a; }`;
const WAIT = 700, BAD = 'Mit dieser Duell-Datei stimmt etwas nicht. Lass sie dir noch mal schicken.'; // ms: Ein Druck kurz nach dem Ziel galt noch dem Lauf
const where = (map) => (map.salute ? `beim ${map.name} ${map.salute}` : map.tour ? `auf der Tagestour vom ${Number(map.day.slice(8))}.${Number(map.day.slice(5, 7))}.` : map.id === 'fahrschule' ? 'in der Fahrschule' : `auf ${map.name}`);

// game() = { busy, map, ghost } von jetzt. start(rival) lädt die Strecke und lässt den Gegner mitlaufen, mit jedem anderen Start ist das Duell vorbei
export function createDuell({ bus, settings, maps, input, game, start, pause, now = () => performance.now() }) {
  const el = h('div'), R = { el };
  el.id = 'duell'; el.setAttribute('role', 'status'); document.head.append(h('style', '', CSS)); document.body.prepend(el); // vor #tips, sonst greift die Regel oben nicht
  let left = 0, goal = null, shelf = null, row = null, told = null, asked = null, saving = false, turn = 0;
  const say = (sec, ...text) => { el.replaceChildren(...text); el.className = 'an'; left = sec; }, hush = () => { el.className = ''; left = 0; };
  const call = (big, mid, small, tone, sec) => bus.emit('call', { to: 'me', big, mid, small, tone, sec });

  /* ------------------------------------------------------- Lauf speichern */
  const key = () => ['KeyG', 'KeyJ', 'KeyK'].find((c) => !input.uses(c)) ?? 'KeyG'; // wer G zum Spielen braucht, soll im Ziel nicht dauernd Dateien bekommen
  const offer = () => (globalThis.claude && !shelf ? null : [h('kbd', '', key().slice(3)), ' speichert deine Bestzeit für ein Duell']);
  const claim = async () => { try { shelf ??= await globalThis.claude?.use?.('downloads') ?? null; } catch { /* dann steht die Taste nirgends */ } };
  R.load = null; // solange ein Duell lädt: das Versprechen, ob es gleich startet
  R.line = () => { const text = offer(); return (row = text && h('p', '', ...text)) ?? ''; }; // für den Lieferschein der Tagestour
  async function save() {
    const { map, ghost } = game(), tape = ghost?.best;
    if (!tape || saving) return;
    saving = true;
    // Claude lässt nur bekannte Endungen durch und fragt meistens nach. Zum Antworten braucht man die Maus
    const ask = shelf && setTimeout(pause, 400), ok = await keep(new Blob([writeDuell(map, tape, settings.name)]), fileName(map, tape.time) + (shelf ? '.json' : ''), shelf);
    clearTimeout(ask); saving = false;
    const text = ok ? 'Gespeichert. Schick die Datei deinen Freunden, sie ziehen sie einfach ins Spiel.' : `Das Speichern hat nicht geklappt. ${key().slice(3)} versucht es noch mal.`;
    if (row) { row.textContent = text; row.className = ok ? 'ok' : ''; }
    if (!row || !document.body.classList.contains('spielt')) say(8, text);
  }
  addEventListener('keydown', (e) => { if (goal !== null && e.code === key() && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && now() - goal > WAIT && document.body.classList.contains('spielt') && offer()) save(); });

  /* ------------------------------------------------------------- Ansagen */
  // Diese Ansagen kommen nach denen von HUD und Fahrlehrer, deshalb steht im Duell am Ende immer der Gegner da
  bus.on('course', (d) => {
    const { map, ghost } = game(), rival = ghost?.rival;
    if (d.what === 'start' || d.what === 'restart') { if (goal !== null) hush(); goal = row = null; claim(); }
    if (d.what === 'checkpoint' && rival && d.delta !== null) call(`${d.delta > 0 ? '+' : '−'}${num(Math.abs(d.delta), 2)}`, `${d.delta > 0 ? 'hinter' : 'vor'} ${rival.name}`, `Checkpoint ${d.n} von ${d.of}`, d.delta > 0 ? 'nach' : 'vor', 1.6);
    if (d.what !== 'finish') return;
    goal = now();
    if (rival) {
      const off = d.time - rival.time, gap = num(Math.abs(off), 2), own = `${d.record ? 'Neue Bestzeit' : 'Deine Zeit'}: ${lap(d.time)}`;
      if (gap === '0,00') call('Gleichstand', `Du und ${rival.name}, auf die Hundertstel gleich`, own, '', 6);
      else if (off < 0) call(`Du hast ${rival.name} geschlagen`, `${gap} Sekunden Vorsprung`, own, 'vor', 6); else call(`${rival.name} bleibt vorn`, `${gap} Sekunden Rückstand`, own, 'nach', 6);
    }
    const text = !map.tour && offer();
    if (text) say(8, ...text);
  });
  // Pro Bild. live = es wird wirklich gespielt. Rückt der Browser die Maus erst nach einem Klick in der Pause heraus, wartet die Ansage so lange
  R.update = (dt, live) => {
    if (left > 0 && (left -= dt) <= 0) { hush(); asked = null; } // danach steht „Klick auf Weiter“ wieder da
    R.ready();
    const { busy, map, ghost } = game(), rival = ghost?.rival;
    if (asked && asked !== rival) { asked = null; hush(); }
    if (!rival || rival === told) return;
    if (!live) { if (asked !== rival && !busy && !document.body.classList.contains('spielt')) { asked = rival; say(1e9, `Klick auf Weiter, dann startet das Duell mit ${rival.name}`); } return; }
    told = rival; asked = null; hush();
    call(`Duell mit ${rival.name}`, `${lap(rival.time)} ${where(map)}`, rival.changed ? 'Die Strecke hat sich seit diesem Lauf geändert' : '', '', 4);
  };

  /* --------------------------------------------------- Datei ins Fenster */
  // Kommt die Datei, während das Spiel noch lädt, wartet sie. R.load steht dann schon, damit „Spielen“ keine andere Runde startet
  let held = null, free = null;
  R.ready = () => {
    if (!held || game().busy) return;
    const file = held, go = free, load = R.load; held = free = null;
    take(file).then((ok) => { if (R.load === load) R.load = null; go?.(!!ok); });
  };
  async function take(file) {
    if (game().busy) { held = file; if (!R.load) R.load = new Promise((r) => { free = r; }); return say(60, 'Das Spiel lädt noch, das Duell startet gleich'); }
    const duel = file.size <= MOST ? readDuell(await file.text().catch(() => ''), maps) : null;
    if (!duel) return say(8, BAD);
    const id = ++turn; // erst jetzt: Eine kaputte Datei bricht kein Duell ab, das schon lädt und die Maus hält
    input.lock(); // jetzt schon: Der Browser erlaubt das nur kurz nach dem Loslassen, und die Tagestour baut manchmal ein paar Sekunden
    say(20, `Duell mit ${duel.name} lädt`);
    let track = null, done; R.load = new Promise((r) => { done = r; });
    try { track = (await maps.find((m) => m.id === duel.map).load(duel.day)).buildMap(duel.day); } catch (e) { console.warn('Duell:', e?.message ?? e); }
    if (id !== turn) { done(R.load); return R.load; } // inzwischen kam noch eine Datei, jetzt zählt die
    R.load = null;
    if (!track || !fits(duel, track)) { input.unlock(); done(false); return say(8, track ? BAD : 'Die Strecke lädt gerade nicht. Prüf dein Internet und versuch es noch mal.'); }
    done(true);
    start({ ...duel, track, changed: duel.sum !== undefined && duel.sum !== trackSum(track) });
    return true;
  }
  R.drop = (files) => { const file = files.find((f) => /\.duell\b/i.test(f.name)) ?? files.find((f) => ['', 'application/json'].includes(f.type)); if (file) take(file); };
  // Was sonst ins Fenster fällt, öffnet der Browser gern anstelle des Spiels. Nur Text darf weiter in ein Eingabefeld
  const mine = (e) => { if (!e.dataTransfer?.types.includes('Files') && e.target.closest?.('input, textarea')) return false; e.preventDefault(); return true; };
  addEventListener('dragover', (e) => { if (mine(e) && ['', 'application/json'].includes(e.dataTransfer?.items[0]?.type) && e.dataTransfer.items[0].kind === 'file') say(0.6, 'Lass los, dann startet das Duell'); });
  addEventListener('drop', (e) => { if (mine(e)) R.drop([...e.dataTransfer?.files ?? []]); });
  return R;
}
