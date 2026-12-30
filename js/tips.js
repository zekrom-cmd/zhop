// Tipps fürs Movement: zeigt immer nur die nächste Technik, bis du sie einmal geschafft hast. Danach kommt sie nie wieder.
import { KEYS } from './input.js';
import { speedOf } from './move.js';

const NAMES = { Space: 'Leertaste', ShiftLeft: 'Shift', ShiftRight: 'Shift', Mouse0: 'Linke Maustaste', Mouse1: 'Mausrad', Mouse2: 'Rechte Maustaste', Mouse3: 'Daumentaste', Mouse4: 'Daumentaste', AltLeft: 'Alt', Tab: 'Tab', WheelUp: 'Mausrad', WheelDown: 'Mausrad' };
const nameOf = (c) => NAMES[c] ?? c.replace(/^(Key|Digit|Numpad|Arrow)/, '');

const TIPS = [
  { id: 'hop', keys: ['jump'], text: 'halten, dann hüpfst du weiter, ohne zu bremsen', need: 5, on: (w) => w === 'jump' || w === 'perfect' },
  { id: 'strafe', keys: ['left', 'right'], or: true, text: 'in der Luft halten und die Maus zur selben Seite ziehen: Das gibt Tempo', need: 1, speed: 13.4 },
  { id: 'slide', keys: ['slide'], text: 'kurz vor der Landung halten: Slide mit Extraschub', need: 1, on: (w) => w === 'slide' },
  { id: 'walljump', keys: ['jump'], text: 'an der Wand noch mal drücken: Walljump', need: 1, on: (w) => w === 'walljump' },
  { id: 'wallrun', keys: ['forward'], text: 'im Sprung an einer Wand entlang halten: Wallrun', need: 1, on: (w) => w === 'wallrun' },
  { id: 'hook', keys: ['hook'], text: 'halten: Greifhaken, zieht dich zu dem Punkt, auf den du zielst', need: 1, on: (w) => w === 'hook' },
  { id: 'perfect', keys: ['jump'], text: 'genau bei der Landung antippen statt halten: perfekter Hop, noch mehr Tempo', need: 3, on: (w) => w === 'perfect' },
];

export function createTips({ bus, settings }) {
  const el = document.body.appendChild(document.createElement('div'));
  el.id = 'tips';
  let done = new Set();
  try { done = new Set(JSON.parse(localStorage.getItem('hops-tips') ?? '[]')); } catch { /* ohne Speicher geht es auch */ }
  let at = -1, state = 'wait', t = 2.5, count = 0;
  const T = {};
  const keyOf = (act) => nameOf([settings.keys?.[act] ?? KEYS[act]].flat().find(Boolean) ?? '?');
  const next = () => { for (let i = 1; i <= TIPS.length; i++) { const k = (at + i) % TIPS.length; if (!done.has(TIPS[k].id)) return k; } return -1; };
  function show(i) {
    at = i; count = 0; state = 'show'; t = 15;
    const tip = TIPS[i];
    el.replaceChildren(...tip.keys.flatMap((a, k) => [...(k ? [tip.or ? 'oder' : 'und'] : []), Object.assign(document.createElement('kbd'), { textContent: keyOf(a) })]), Object.assign(document.createElement('span'), { textContent: tip.text }));
    el.className = 'an';
  }
  function solved() {
    done.add(TIPS[at].id); state = 'ok'; t = 1.1;
    el.className = 'an ok';
    try { localStorage.setItem('hops-tips', JSON.stringify([...done])); } catch { /* egal */ }
  }
  bus.on('move', (d) => {
    if (d.id !== 'me') return;
    // Surfen gibt es nur an steilen Schrägen, deshalb kommt der Tipp erst bei der ersten Berührung
    if (d.what === 'surf' && !done.has('surf') && settings.tips !== false) {
      done.add('surf');
      T.say(`Du surfst! ${keyOf('left')} oder ${keyOf('right')} zur Schräge halten und daran entlang gucken, leicht weg davon macht schneller.`, 8);
    }
    // Was du schon kannst, muss dir keiner mehr erklären
    if (state === 'show') { if (TIPS[at].on?.(d.what) && ++count >= TIPS[at].need) solved(); return; }
    const k = TIPS.find((x) => x.need === 1 && x.on?.(d.what));
    if (k && !done.has(k.id)) done.add(k.id);
  });
  bus.on('flow', (d) => {
    if (d.id !== 'me' || !d.up || done.has('flow') || settings.tips === false) return;
    done.add('flow');
    T.say('Läuft! Je mehr Tricks du aneinanderreihst, desto mehr zählt jeder Kill, bis zu dreifach.', 7);
  });
  // Kurze Nachricht außer der Reihe, zum Beispiel nach einer Windows-Abfrage
  let note = null;
  T.say = (text, sec = 9) => { note = { text, sec }; };
  T.update = (dt, me, playing) => {
    if (note && playing) {
      if (!note.on) { note.on = true; if (state === 'show') at--; state = 'wait'; t = note.sec + 2; el.replaceChildren(Object.assign(document.createElement('span'), { textContent: note.text })); el.className = 'an'; }
      note.sec -= dt;
      if (note.sec > 0) return;
      note = null; el.className = ''; t = 2;
      return;
    }
    if (!playing || settings.tips === false) { if (el.className) el.className = ''; if (state === 'show') { state = 'wait'; t = 1.5; at--; } return; }
    t -= dt;
    if (state === 'show' && TIPS[at].speed && speedOf(me.s) > TIPS[at].speed && !me.s.ground && !me.s.hook) solved();
    if (t > 0) return;
    if (state !== 'wait') { el.className = ''; t = state === 'ok' ? 3 : 5; state = 'wait'; return; }
    const k = next();
    if (k >= 0) show(k); else t = 1e9;
  };
  T.reset = () => { done.clear(); at = -1; state = 'wait'; t = 1; try { localStorage.removeItem('hops-tips'); } catch { /* egal */ } };
  return T;
}
