// Fahrlehrer: Auf Übungskarten (map.course.lessons) macht eine türkise Figur die Station vor, an der du gerade bist, immer wieder von vorn.
// Links hängt dazu eine Tafel mit der Erklärung und den Tasten, die der Fahrlehrer in diesem Moment drückt. Nach zwei Stürzen oder 20 Sekunden gibt es einen Extratipp.
// Wer den Kurs geschafft hat, bekommt den Führerschein und beim nächsten Mal nur noch Hilfe, wenn es irgendwo zweimal schiefgeht oder länger nicht weitergeht.
import { STEP, newGhost, pose, unpack } from './ghost.js';
import { keyName, forPad } from './tips.js';
import { PAD, PAD_SKIP, padName } from './pad.js';
import { clamp, wrap } from './math.js';

const BITS = [['left', 2], ['forward', 1], ['back', 4], ['right', 8], ['jump', 16], ['slide', 32], ['hook', 64], ['fire', 128]];
const LEAD = 0.4, TAIL = 0.65, REST = 0.7, HELP = 2, LOST = 8, STUCK = 20, SKIP = 5, LONG = 60, W = 9; // ab SKIP Stürzen oder LONG Sekunden an einer Station darf man sie auslassen
const make = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
const MOUSE = '<svg viewBox="0 0 64 44" aria-hidden="true"><path class="l" d="M13 14 5 22l8 8M6 22h9"/><path class="r" d="m51 14 8 8-8 8m7-8h-9"/><path class="u" d="m25 9 7-7 7 7"/><path class="d" d="m25 35 7 7 7-7"/><rect x="22" y="9" width="20" height="26" rx="9"/><path class="b" d="M32 10v10"/></svg>';

const near = (s, z) => !!z && Math.hypot(s.x - z.x, s.z - z.z) < z.r && s.y > z.y - 0.7 && s.y < z.y + (z.h ?? 3);

// Was gibt es an dieser Station zu sehen? Welche Tasten kommen vor, und bewegt sich die Maus nennenswert?
export function segment(tape, keys, a, b) {
  const D = tape.D, i0 = Math.floor(a / STEP), i1 = Math.min(keys.length, Math.ceil(b / STEP));
  let used = 0, turn = 0, lo = 9, hi = -9;
  for (let i = i0; i < i1; i++) {
    used |= keys[i];
    if (i > i0) turn += Math.abs(wrap((D[i * W + 3] - D[i * W - W + 3]) / 5000));
    lo = Math.min(lo, D[i * W + 4] / 5000); hi = Math.max(hi, D[i * W + 4] / 5000);
  }
  return { used, mouse: turn > 1.9 || hi - lo > 0.55 };
}

export function createCoach({ bus, settings, store = null }) {
  const el = document.body.appendChild(make('div')), card = document.body.appendChild(make('div'));
  el.id = 'coach'; card.id = 'schein';
  const nr = make('b'), title = make('strong'), text = make('p'), help = make('p', 'hilfe'), row = make('div', 'tasten'), who = make('span', '', 'Fahrlehrer');
  el.append(make('header', '', nr, title), text, help, make('footer', '', who, row));
  const T = { on: false, lesson: null, fighters: [], photo: null, falls: 0 };
  let L = null, C = null, tape = null, keys = null, marks = [], f = null, at = -1, a = 0, b = 0, t = 0, caps = [], mouse = null, fell = 0, wait = -1, sig = '';
  let real = -1, idle = 0, early = false, stuck = 0, offer = '', left = []; // an welcher Station du wirklich bist, wie lange schon, ob die nächste Tafel schon hängen darf, wie lange du es dort schon probierst, die Taste zum Auslassen, und was du in diesem Lauf ausgelassen hast

  // guide = Band des Fahrlehrers (js/school.ghost.js) mit einer Zeile Tasten je Schritt
  T.setMap = (map, guide) => {
    C = map.course; L = C?.lessons ?? null; tape = L && guide?.keys ? unpack(guide) : null;
    if (!tape) L = null;
    keys = tape ? Uint8Array.from(atob(guide.keys), (c) => c.charCodeAt(0)) : null;
    marks = tape ? [0, ...tape.marks, tape.time] : [];
    f = tape && newGhost(tape, 'r:lehrer', 0x2fd0c0);
    at = real = -1; fell = 0; T.falls = 0; T.photo = null; T.lesson = null; T.on = false; T.fighters.length = 0;
    el.className = card.className = '';
  };
  T.has = () => !!L;

  const fill = (e, s) => e.replaceChildren(...forPad(s).split(/(\{\w+\})/).filter(Boolean).map((x) => x[0] === '{' ? make('kbd', '', keyName(settings, x.slice(1, -1))) : x));
  // Vorgemacht wird ab der Stelle, an der du nach einem Sturz stehst. Ab dem Checkpoint käme er manchmal von hinten an.
  function begin(n) {
    const c = C.checkpoints[n - 1], p = c?.back ?? c, D = tape.D;
    if (!p) return marks[n];
    let best = 1e9, at = 0;
    for (let i = Math.ceil(marks[n] / STEP); i * STEP < marks[n + 1]; i++) { const d = Math.hypot(D[i * W] / 100 - p.x, D[i * W + 2] / 100 - p.z); if (d < best) { best = d; at = i * STEP; } }
    return at;
  }
  function station(n) {
    at = n; T.lesson = L[n]; a = begin(n); b = marks[n + 1]; t = -LEAD; f.ghost = 0; f.slot = L[n].allow?.[0] ?? 4;
    const S = segment(tape, keys, a, b + 0.1); // so lange leuchten die Tasten
    nr.textContent = n + 1; title.textContent = L[n].title;
    fill(text, L[n].text); hint();
    caps = BITS.filter(([, bit]) => S.used & bit).map(([act, bit]) => { const e = make('kbd', act === 'jump' ? 'breit' : '', act === 'fire' ? 'Schuss' : keyName(settings, act)); e.bit = bit; return e; });
    mouse = S.mouse ? make('i') : null;
    if (mouse) mouse.innerHTML = MOUSE;
    row.replaceChildren(...caps, ...(mouse ? [mouse] : []));
    el.classList.remove('neu'); void el.offsetWidth; el.classList.add('neu');
  }
  function hint() { const on = (fell >= HELP || stuck >= STUCK) && at === real && T.lesson?.help; help.hidden = !on; if (on) fill(help, T.lesson.help);
    el.classList.remove('knapp'); if (on && el.offsetTop + el.offsetHeight > globalThis.innerHeight - 6) el.classList.add('knapp'); } // passt beides nicht ins Fenster, bleibt der Extratipp

  // Wer an einer Station gar nicht weiterkommt, darf sie auslassen, sonst sieht er den Rest nie. T.skip = G.skip in js/game.js, die letzte Station lässt sich nicht auslassen
  const free = () => ['Enter', 'KeyN', 'KeyM'].find((k) => !Object.values(settings.keys ?? {}).flat().includes(k)) ?? 'Enter';
  function pass(off) { // off = unterwegs, nicht mehr im Startfeld: Wer dort nur liest, hängt nicht fest
    const k = T.on && at === real && at < L.length - 1 && (fell >= SKIP || (off && idle >= LONG)) ? free() : '';
    if (k === offer) return;
    offer = k; who.className = k ? 'aus' : '';
    if (k) who.replaceChildren(make('kbd', '', PAD.on ? padName(PAD_SKIP) : k.replace('Key', '')), ' Station auslassen'); else who.replaceChildren('Fahrlehrer');
  }
  T.pass = () => T.key({ code: offer }); // vom Controller
  T.key = (e) => { if (offer && e.code === offer && !e.repeat && T.on) { left.push(L[real].title); T.skip?.(); } };
  globalThis.addEventListener?.('keydown', T.key);
  globalThis.addEventListener?.('resize', () => { if (T.lesson) hint(); }); // passt die Tafel noch ins Fenster?

  // Neue Runde, auch die Bot-Runde im Menü: nichts vom letzten Mal mitnehmen
  bus.on('match', (d) => {
    if (d.phase !== 'play') return;
    fell = T.falls = 0; wait = at = real = -1; T.photo = null; T.on = false; T.fighters.length = 0;
    el.className = card.className = '';
  });
  bus.on('splash', (d) => { if (L && d.id === 'me') T.falls++; });
  bus.on('course', (d) => {
    if (d.what === 'slow' && d.min) bus.emit('call', { to: 'me', big: 'Zu langsam', mid: `${Math.floor(d.v * 3.6)} von ${Math.round(d.min * 3.6)} km/h`, small: '', tone: 'nach' });
    if (d.what === 'slow' && !d.min) bus.emit('call', { to: 'me', big: 'Erst surfen', mid: `${keyName(settings, 'right')} halten und an der Schräge entlang gucken`, small: '', tone: 'nach' });
    if (!L) return;
    if (d.what === 'start') { T.falls = 0; card.className = ''; wait = -1; left = []; }
    if (d.what === 'restart') { card.className = ''; wait = at = real = -1; left = []; }
    if (d.what === 'through') bus.emit('call', { to: 'me', big: 'Einmal rum', mid: `${d.best ? 'Zählt nicht, ausgelassen' : `Für den Führerschein ${left.length > 1 ? 'fehlen' : 'fehlt'} noch`}: ${left.length > 3 ? `${left.length} Stationen` : left.join(', ')}`, small: '', tone: 'vor', sec: 5 });
    if (d.what === 'checkpoint') {
      if (T.on) bus.emit('call', { to: 'me', big: `${L[d.n - 1].title} sitzt`, mid: `Station ${d.n} von ${L.length}`, small: '', tone: 'vor' });
      T.done?.(L[d.n - 1].tip);
    }
    if (d.what === 'fall' && d.time > 0) { fell++; early = false; t = -LEAD; if (at >= 0) hint(); }
    if (d.what === 'finish') { T.done?.(L.at(-1).tip); if (d.delta === null) { license(d); wait = 1.1; bus.emit('ui', { what: 'license' }); } } // ohne delta gab es noch keine Bestzeit: zum ersten Mal im Ziel
  });

  // Der Führerschein: Passbild ist das Foto vom Blitzer (als Kopie, das Original hängt noch auf seiner eigenen Karte)
  function copy(src) { const c = make('canvas'); if (src) { c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); } return c; }
  function license(d) {
    const s = d.time, clock = `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0').replace('.', ',')}`;
    const line = (k, v) => [make('dt', '', k), make('dd', '', v)];
    const list = make('dl', '', ...line('Name', settings.name || 'Du'), ...line('Ausgestellt', new Date().toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })), ...line('Fahrzeit', `${clock} Minuten`),
      ...(T.photo ? line('Geblitzt mit', `${T.photo.kmh} km/h`) : []), ...line('Baden gegangen', T.falls === 0 ? 'nie' : T.falls === 1 ? 'einmal' : `${T.falls}-mal`));
    card.replaceChildren(make('h2', '', 'Führerschein'), make('small', '', 'Klasse H: Hüpfen, Haken, Hafenbecken'), make('div', '', copy(T.photo?.picture), list), make('em', '', 'Bestanden'));
    try { store?.setItem('hops-schein', JSON.stringify({ time: s, falls: T.falls, at: Date.now() })); } catch { /* gesperrt */ }
  }

  T.update = (dt, me, playing, eye) => {
    T.fighters.length = 0;
    if (wait > 0 && (wait -= dt) <= 0) card.className = 'an';
    if (!L || !me) { T.on = false; return; }
    const c = me.course, here = c?.home === false ? c.n : 0, over = c?.home === false && c.t0 === null, pro = c?.best > 0;
    if (here !== real) { real = here; fell = idle = stuck = 0; early = false; }
    if (playing) idle += dt;
    if (playing && c?.home === false && stuck < STUCK && (stuck += dt) >= STUCK) hint(); // wer zwischen den Wänden nicht hochkommt, fällt nie ins Wasser und braucht den Extratipp trotzdem
    if (!pro && !early && real < L.length - 1) early = near(me.s, L[real].soon);
    const n = early ? real + 1 : real;
    T.on = playing && !over && settings.tips !== false && (!pro || fell >= HELP || idle > LOST);
    const now = JSON.stringify(settings.keys ?? 0) + PAD.on + PAD.kind;
    if (now !== sig) offer = null; // auch dort steht ein Knopfname
    if (n !== at || now !== sig) { sig = now; if (n < L.length) station(n); }
    pass(c?.home === false);
    el.classList.toggle('an', T.on);
    if (!T.on) { f.ghost = 0; return; }
    // Schleife: kurz stehen, vormachen, ausblenden, Pause
    t += dt;
    const len = b - a;
    if (t > len + TAIL + REST) t = -LEAD;
    const at2 = clamp(a + Math.max(0, t), a, Math.min(tape.time, b + TAIL)), i = Math.min(keys.length - 1, Math.floor(at2 / STEP));
    pose(tape, at2, f);
    f.s.hook = tape.D[i * W + 8] & 8 && T.lesson.hook?.y ? T.lesson.hook : null; // das Band merkt sich nur, dass er hängt, nicht woran
    const away = eye ? Math.hypot(f.view.x - eye.x, f.view.z - eye.z) : 9, live = t >= 0 && t <= len + 0.1;
    const want = t > len + 0.1 ? 0 : clamp((away - 0.5) / 1.8, 0.1, 1) * 0.92;
    f.ghost += (want - f.ghost) * Math.min(1, dt * (want ? 9 : 6));
    if (f.ghost > 0.02) T.fighters.push(f);
    const bits = live ? keys[i] : 0;
    for (const k of caps) k.classList.toggle('an', !!(bits & k.bit));
    if (mouse) {
      const D = tape.D, p = clamp(i - 1, 0, keys.length - 3) * W, q = p + 2 * W, x = live ? wrap((D[q + 3] - D[p + 3]) / 5000) / (2 * STEP) : 0, y = live ? (D[q + 4] - D[p + 4]) / 5000 / (2 * STEP) : 0;
      mouse.className = `${x > 0.7 ? 'l' : x < -0.7 ? 'r' : ''} ${y > 0.9 ? 'u' : y < -0.9 ? 'd' : ''}`;
    }
  };
  return T;
}
