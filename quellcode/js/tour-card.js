// Lieferschein der Tagestour: Nach dem Ziel zeigt er Zeit, Medaille, Stürze und die Bestzeit des Tages. C kopiert das Ergebnis zum Verschicken.
// Die Maus ist beim Spielen gefangen, darum gibt es Tasten statt Knöpfe. Gemerkt werden nur die letzten drei Tage.
import { h, lap, copyText } from '../modules/ui/dom.js';
import { today } from '../modules/ui/settings.js';

const KEY = 'hops-tour', KEEP = 3, READ = 12, WAIT = 0.7; // WAIT: C ist auch Sliden, ein Druck kurz nach dem Ziel zählt nicht
export const MEDALS = [['hopfen', 'Hopfen', '🌿'], ['gold', 'Gold', '🥇'], ['silber', 'Silber', '🥈'], ['bronze', 'Bronze', '🥉']];
export const medalOf = (time, limits) => MEDALS.find(([id]) => time <= limits[id]) ?? null;
const falls = (n) => (n === 0 ? 'ohne Sturz' : n === 1 ? '1 Sturz' : `${n} Stürze`);
const dateOf = (day) => `${Number(day.slice(8))}.${Number(day.slice(5, 7))}.`;

// Ein Quadrat je Abschnitt: grün = schneller als der Vorläufer, gelb = ohne Sturz, rot = gestürzt
export const squares = (run, tour) => tour.marks.map((t, i) => (run.falls[i] ? 'rot' : run.marks[i] - (run.marks[i - 1] ?? 0) < t - (tour.marks[i - 1] ?? 0) ? 'gruen' : 'gelb'));
const DOTS = { gruen: '🟩', gelb: '🟨', rot: '🟥' }, MEANS = { gruen: 'schneller als der Vorläufer', gelb: 'ohne Sturz', rot: 'gestürzt' };
const nameOf = (tour) => (tour.day.endsWith('-01-01') ? 'Neujahrslauf' : 'Tagestour'); // wie auf den Schildern der Strecke
export function resultText(run, tour, home) {
  const m = medalOf(run.time, tour.medals), n = run.falls.reduce((a, b) => a + b, 0);
  return [`HOPS ${nameOf(tour)} ${dateOf(tour.day)}`, `${m ? m[2] + (m[0] === 'hopfen' ? ' Hopfen' : '') : '🏁'} ${lap(run.time)} · ${falls(n)}`, squares(run, tour).map((s) => DOTS[s]).join(''), home].join('\n');
}

// Verzeichnis der Tage: { '2026-12-30': { time, falls, tries } }. Was älter als drei Tage ist, verschwindet samt Geist
const read = (store, key) => { try { const v = JSON.parse(store.getItem(key) ?? 'null'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const write = (store, key, v) => { try { store.setItem(key, JSON.stringify(v)); } catch { /* voll oder gesperrt */ } };
export function openDay(store, day) {
  const all = read(store, KEY), fresh = !all[day];
  if (!(all[day]?.time === null || all[day]?.time > 0)) all[day] = { time: null, falls: 0, tries: 0 }; // neu oder kaputt
  for (const old of Object.keys(all).sort().slice(0, -KEEP)) if (old !== day) { delete all[old]; try { store.removeItem('hops-geist:tour:' + old); } catch { /* gesperrt */ } }
  write(store, KEY, all);
  // Die Oberfläche merkt sich Bestzeiten je Karte, nicht je Tag: Die von gestern gilt heute nicht mehr
  if (fresh && day === today()) { const p = read(store, 'hops.progress'); if (p.times?.tour) { delete p.times.tour; write(store, 'hops.progress', p); } }
  return { ...all[day], save(run) { const e = all[day]; e.tries++; const best = e.time === null || run.time < e.time; if (best) { e.time = run.time; e.falls = run.falls.reduce((a, b) => a + b, 0); } write(store, KEY, all); return { ...e, record: best }; } };
}

// Schmal läge der Lieferschein im Neujahrslauf auf der „2027“ am Himmel (erste Rakete in SALUTE, js/silvester.js). Dort schwebt er erst nach LATE Sekunden ein, dann ist sie verglüht.
// Die Klasse „an“ bekommt er trotzdem sofort, so hält modules/ui/hud.js den Platz darunter für die Meldung frei. Tipps warten schmal, bis er weg ist, sonst verdecken sie die Meldung.
export const LATE = 3.5;
const CSS = `
#tour { position: fixed; right: 3vmin; top: 19vmin; width: 19em; box-sizing: border-box; padding: 0 1.1em 1em; background: #fbfaf4; color: #20262c; pointer-events: none; font: 600 clamp(15px, 2.35vmin, 27px)/1.2 "Saira Condensed", "Arial Narrow", system-ui, sans-serif; font-variant-numeric: tabular-nums; opacity: 0; transform: translateX(112%) rotate(4deg); }
body:not(.spielt) #tour { visibility: hidden; }
#tour.an { opacity: 1; transform: rotate(1.2deg); transition: transform .42s cubic-bezier(.2, 1.1, .4, 1), opacity .1s; }
#tour header { display: flex; justify-content: space-between; align-items: baseline; margin: 0 -1.1em; padding: .5em 1.1em .4em; background: #1c56a6; color: #fbfaf4; }
#tour .zeit { display: flex; align-items: center; justify-content: space-between; }
#tour header b, #tour .zeit { font: 400 1.5em/1 "Saira Stencil One", Impact, sans-serif; }
#tour .zeit { margin: .38em 0 .27em; font-size: 2.5em; }
#tour dl { display: grid; grid-template-columns: auto 1fr; gap: .16em 1em; margin: .4em 0 .7em; padding: .5em 0; border: solid #20262c; border-width: .08em 0; }
#tour dt { opacity: .7; } #tour dd { margin: 0; text-align: right; font-weight: 800; }
#tour ol { display: flex; gap: .22em; margin: 0 0 .8em; padding: 0; list-style: none; }
#tour li { flex: 1; padding: .16em 0 .1em; text-align: center; font-weight: 800; font-size: .9em; }
#tour .gelb { background: #f4c21d; } #tour .gruen { background: #35b45c; color: #fbfaf4; } #tour .rot { background: #d8432a; color: #fbfaf4; }
#tour .felder { display: flex; flex-wrap: wrap; gap: 0 .8em; margin: -.55em 0 .8em; font-size: .8em; } #tour i { display: inline-block; width: .62em; height: .62em; margin-right: .32em; }
#tour p { margin: .3em 0 0; } #tour kbd { display: inline-block; font: inherit; font-weight: 800; line-height: 1.1; padding: .02em .42em .06em; background: #20262c; color: #fbfaf4; border-radius: .18em; }
#tour p.ok { color: #14803a; font-weight: 800; }
#tour em { padding: .16em .36em .08em; border: .13em solid; font: 400 .54em/1.1 "Saira Stencil One", Impact, sans-serif; transform: rotate(7deg); }
#tour.an em { animation: stempel2 .26s .5s cubic-bezier(.3, 0, .6, 1) backwards; }
@keyframes stempel2 { from { transform: rotate(-4deg) scale(3.2); opacity: 0; } 70% { transform: rotate(7deg) scale(.93); opacity: 1; } }
#tour .hopfen { color: #2f8f3a; } #tour .gold { color: #b98300; } #tour .silber { color: #71808a; } #tour .bronze { color: #a55a2a; }
@media (max-aspect-ratio: 23/20), (max-width: 759px) and (max-aspect-ratio: 3/2) { #tour.salut.an { transition-delay: ${LATE}s; } #tour.salut.an em { animation-delay: ${LATE + 0.5}s; } #tour.an ~ #tips { opacity: 0; } body:not(.spielt) #tour.salut.an { transition: none; opacity: 0; transform: translateX(112%); } }`; // letzte Regel: In der Pause steht der Himmel still, also wartet nach „Weiter“ auch der Schein wieder

// more() liefert auf Wunsch noch eine Zeile für ganz unten (js/duell.js)
export function createCard({ bus, store, home, now = () => performance.now() / 1000, day = null, more = () => '' }) {
  if (day) openDay(store, day); // gleich beim Laden, bevor die Oberfläche ihre Bestzeiten liest
  const el = h('section'); el.id = 'tour'; document.head.append(h('style', '', CSS)); document.body.append(el);
  let tour = null, book = null, run = null, last = null, shown = 0, hint = null;
  const hide = () => { el.classList.remove('an'); last = null; };
  const row = (n, v) => [h('dt', '', n), h('dd', '', v)];
  function show(best) {
    const m = medalOf(last.time, tour.medals), next = MEDALS[(m ? MEDALS.indexOf(m) : MEDALS.length) - 1], n = last.falls.reduce((a, b) => a + b, 0);
    const [fresh, known] = tour.day === today() ? ['Heute', 'Beste Zeit heute'] : ['Bisher', 'Beste Zeit']; // im Duell auch mal die Tour von einem anderen Tag
    hint = h('p', '', h('kbd', '', 'C'), ' kopiert dein Ergebnis');
    el.replaceChildren(h('header', '', h('b', '', nameOf(tour)), h('span', '', dateOf(tour.day))), h('div', 'zeit', lap(last.time), m && h('em', m[0], m[1])),
      h('dl', '', ...row('Stürze', n || 'keine'), ...row(best.record ? fresh : known, best.record ? 'deine beste Zeit' : lap(best.time)), ...(next ? row(`${next[1]} bis`, lap(tour.medals[next[0]])) : [])),
      h('ol', '', ...squares(last, tour).map((s, i) => h('li', s, String(i + 1)))), h('p', 'felder', ...Object.entries(MEANS).map(([s, t]) => h('span', '', h('i', s), t))), hint, more());
    shown = now(); void el.offsetWidth; el.classList.add('an');
  }
  const off = bus.on('course', (d) => {
    if (!tour) return;
    if (d.what === 'start') { run = { marks: [], falls: tour.marks.map(() => 0), time: 0 }; hide(); }
    else if (d.what === 'restart') { run = null; hide(); }
    else if (!run) { if (d.what === 'fall' && now() - shown > READ) hide(); }
    else if (d.what === 'checkpoint') run.marks.push(d.time);
    else if (d.what === 'fall' || d.what === 'slow') run.falls[Math.min(d.n, run.falls.length - 1)]++;
    else if (d.what === 'finish') { last = { ...run, marks: [...run.marks, d.time], time: d.time }; run = null; show(book.save(last)); }
  });
  const R = {
    el, get last() { return last; },
    text: () => (last ? resultText(last, tour, home) : ''),
    async copy() { const ok = await copyText(R.text()); if (hint) { hint.className = ok ? 'ok' : ''; hint.textContent = ok ? 'Kopiert. Ab damit an deine Freunde.' : 'Der Browser lässt das Kopieren hier nicht zu.'; } return ok; },
    setMap(map) { tour = map.tour ?? null; book = tour && openDay(store, tour.day); run = null; hide(); el.className = map.salute ? 'salut' : ''; },
    dispose() { off?.(); removeEventListener('keydown', key); el.remove(); },
  };
  const key = (e) => { if (e.code === 'KeyC' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && last && document.body.classList.contains('spielt') && now() - shown > WAIT && getComputedStyle(el).opacity > 0.5) R.copy(); }; // schmal kommt der Schein später, bis dahin ist C nur Sliden
  addEventListener('keydown', key);
  return R;
}
