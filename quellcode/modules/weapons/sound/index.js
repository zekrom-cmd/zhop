// Klang-Maschine: spielt die Rezepte aus list.js über Web Audio ab. Gerechnet wird vorher in worker.js, das Wichtigste zuerst.
// Kette: Stimme -> Bus -> Kompressor -> Begrenzung -> Lautstärke. Treffer, Schritte, Musik und Ansage gehen am Kompressor vorbei, damit Dauerfeuer sie nie wegdrückt.
// Welche Musikspur wie laut ist, sagt die Regie in music.js, was der Hafenlautsprecher ruft, der Ansager in voice.js. Beide dürfen fehlen.
// Ohne Web Audio (Node, gesperrter Ton) tut hier alles einfach nichts.
import { clamp } from '../../../js/math.js';
import { M } from '../../../js/move.js';
import { WEAPONS } from '../logic.js';
import { TIMING, SKY, isSky } from '../timing.js';
import { SR, pitch } from './dsp.js';
import { createRoom, fixed, boxAt, readEcho, SIZES, KEYS } from './raum.js';

const ID = WEAPONS.map((w) => w.id), SPEED = 343, VOICES = 40, PRECISE = 10, HALL = '#hall', ROOM = '#raum:', HARBOUR = 1.6;
const EXACT = 0.75; // HRTF klingt im Mittel 2,5 dB lauter als Links/Rechts (gemessen)
const BUSES = ['waffen', 'schritte', 'treffer', 'umgebung', 'musik', 'ansage'], FEET = ['stone', 'metal', 'wood', 'sand'];
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19], semi = (n) => 2 ** (n / 12); // D E Fis A H
const AHEAD = 0.08, HALT = 0.05, SLIP = 0.06; // so lange vorher geht Geplantes an die Audio-Uhr, ab so viel Stillstand ist Pause, so weit darf das Bild hinter dem Ton zurückliegen (alles s)

// Klangarten. n = so viele zugleich (eigene und fremde getrennt), prio = wer bei Gedränge bleibt, own/loud = Mischung für eigene und fremde,
// ref = volle Lautstärke bis (m), max = hörbar bis (m), fall = wie schnell es leiser wird, air = ab etwa hier fehlen die Höhen (m), wet = Hall,
// wob = Zufallsverstimmung, late = Schall braucht Zeit, near = unter so vielen Metern genau geortet (HRTF, true = 35), wall = wie viel Wände davon schlucken (1 = wie üblich),
// wide = bleibt Stereo, auch wenn er einen Ort hat
const kind = (o) => ({ bus: 'waffen', n: 8, prio: 2, own: 1, loud: 1, ref: 3, max: 40, fall: 0.8, air: 30, wet: 0.1, wob: 0.03, late: false, near: false, wall: 1, ...o });
// Klänge an Orten (map.sounds, movers). Sie zählen zur Umgebung, haben aber einen eigenen Weg, denn Wände dämpfen jeden für sich. at = dort ist er so laut wie die Schleife der Karte bei gleichem gain
const spotted = (ref, max, at = 4) => kind({ bus: 'orte', n: 2, prio: 1, loud: 1.5 * Math.max(1, at / ref) ** 0.8, ref, max, air: 40, wob: 0, near: true });
const SPOT = spotted(3, 30);
const KINDS = [
  [/\.shot$/, kind({ n: 6, prio: 5, loud: 1.1, ref: 4, max: 120, fall: 0.85, air: 45, wet: 0.12, late: true, near: true })],
  [/^(ar|shotgun|sniper|rocket)\.far$/, kind({ prio: 4, loud: 0.13, ref: 40, max: 120, air: 110, wet: 0.2, late: true })],
  [/^boom$/, kind({ n: 4, prio: 6, loud: 2, ref: 6, max: 120, fall: 1.2, air: 60, wet: 0.25, late: true, near: true })],
  [/^boom\.far/, kind({ n: 4, prio: 5, loud: 0.2, ref: 26, max: 120, air: 90, wet: 0.25, late: true })],
  [/^rocket\.fly/, kind({ prio: 4, loud: 1.1, ref: 5, max: 70, air: 45, near: true })],
  [/^(impact|ricochet|melee\.(body|metal|stone|wood))/, kind({ own: 0.5, loud: 0.7, late: true })],
  [/^whizz/, kind({ n: 3, prio: 5, loud: 1.3, ref: 2, max: 6, wide: true, wob: 0.06 })], // fliegt schon im Klang von einem Ohr zum anderen
  // Silvester: immer um 350 m weg, das steckt schon im Rezept. Alles auf dem Weg der Umgebung, damit Schüsse und Schritte davor stehen bleiben
  [/^eve\.tick/, kind({ bus: 'treffer', n: 3, prio: 7, own: 0.6, wet: 0, wob: 0 })],
  [/^eve\.crackle/, kind({ bus: 'umgebung', n: 3, prio: 1, loud: 1.5, ref: 1e3, max: 1e4, air: 1e9, wet: 0.15, wob: 0.07 })],
  [/^eve/, kind({ bus: 'umgebung', n: 9, prio: 1, loud: 1.5, ref: 1e3, max: 1e4, air: 1e9, wet: 0.15, wob: 0.07 })],
  [/^year/, kind({ bus: 'umgebung', n: 6, prio: 3, loud: 1.5, ref: 1e3, max: 1e4, air: 1e9, wet: 0.15, wob: 0 })],
  [/^sky\.burst/, kind({ n: 5, prio: 5, loud: 0.8, ref: 24, max: 240, air: 90, wet: 0.45, late: true })],
  [/^sky/, kind({ n: 5, prio: 4, loud: 0.7, ref: 18, max: 200, air: 90, wet: 0.35, late: true })],
  [/^casing/, kind({ n: 5, prio: 0, own: 0.4, max: 10, wob: 0.06 })],
  [/^melee\.swing/, kind({ prio: 3, own: 0.2, loud: 0.3, max: 18, wet: 0.05 })],
  [/^look\./, kind({ prio: 3, own: 0.3, loud: 0.35, max: 18, air: 22, wet: 0.05, wob: 0 })], // folgt dem Bild auf die Millisekunde
  [/^(ar|shotgun|sniper|rocket|gun|scope|melee)\./, kind({ prio: 3, own: 0.3, loud: 0.35, max: 18, air: 22, wet: 0.05, wob: 0.015 })],
  [/^step/, kind({ bus: 'schritte', n: 10, prio: 3, loud: 4.4, max: 28, fall: 0.65, air: 24, near: true })], // die eigenen leise, die der Gegner sind Auskunft
  [/^perfect/, kind({ bus: 'schritte', n: 3, prio: 5, own: 0.75, wob: 0 })],
  [/^hook\.hit/, kind({ bus: 'schritte', n: 4, prio: 4, loud: 1.1, fall: 0.5, max: 60, air: 40, near: true })], // der Haken reicht 36 m
  // Eilpaket: Der Wecker muss sich orten lassen, das Pfeifen vom Himmel trägt über den ganzen Platz. Alles mit Tonhöhe bleibt unverstimmt
  [/^parcel\.(tick|hot)/, kind({ bus: 'schritte', n: 3, prio: 6, own: 1.2, loud: 4.2, ref: 5, max: 45, fall: 0.7, air: 40, wet: 0.06, wob: 0, near: true })],
  [/^parcel\.drop/, kind({ bus: 'schritte', n: 2, prio: 6, own: 0.7, loud: 0.7, ref: 24, max: 130, fall: 0.7, air: 100, wet: 0.3, wob: 0, late: true })],
  [/^parcel\.mine/, kind({ bus: 'treffer', n: 2, prio: 7, own: 0.7, wet: 0.05, wob: 0 })],
  [/^parcel\.deliver/, kind({ bus: 'schritte', n: 2, prio: 6, own: 0.9, loud: 1.7, ref: 10, max: 90, air: 60, wet: 0.2, wob: 0, late: true, near: true })],
  [/^parcel\.burst/, kind({ bus: 'schritte', n: 2, prio: 6, own: 2.2, loud: 2.6, ref: 10, max: 90, air: 60, wet: 0.2, wob: 0, late: true, near: true })],
  [/^parcel/, kind({ bus: 'schritte', n: 3, prio: 5, own: 1, loud: 2.4, ref: 5, max: 55, air: 45, wet: 0.12, wob: 0.015, late: true, near: true })],
  // Heiße Kartoffel: Wer sie hat, den hört man kommen. Scheibenjagd: Treffer nur für mich, die nächste Scheibe ruft von dort, wo sie hängt
  [/^potato\.(tick|hot)/, kind({ bus: 'schritte', n: 3, prio: 6, own: 1.42, loud: 3.6, ref: 5, max: 45, fall: 0.7, air: 40, wet: 0.06, wob: 0, near: true })],
  [/^potato\.fuse/, kind({ bus: 'schritte', n: 3, prio: 5, own: 0.72, loud: 2, ref: 5, max: 40, fall: 0.7, air: 40, wet: 0.06, wob: 0, near: true })],
  [/^potato\.(mine|free)/, kind({ bus: 'treffer', n: 2, prio: 7, own: 0.8, wet: 0.05, wob: 0 })],
  [/^potato\.boom/, kind({ bus: 'schritte', n: 2, prio: 6, own: 1.6, loud: 2.2, ref: 8, max: 80, air: 60, wet: 0.2, wob: 0, late: true, near: true })],
  [/^potato/, kind({ bus: 'schritte', n: 3, prio: 5, own: 1, loud: 2.4, ref: 5, max: 55, air: 45, wet: 0.12, wob: 0.015, late: true, near: true })],
  [/^target\.next/, kind({ bus: 'treffer', n: 2, prio: 7, own: 1, loud: 1.85, ref: 12, max: 320, fall: 0.6, air: 120, wet: 0.15, wob: 0, near: 320, wall: 0.12 })], // ein Wegweiser: Auch hinter Wänden und quer über die größte Karte (170 m) muss man hören, wohin
  [/^target/, kind({ bus: 'treffer', n: 6, prio: 7, own: 0.8, wet: 0.05, wob: 0 })],
  // Belohnungen und Urteile: nur für mich, am Kompressor vorbei
  [/^(ladder|flow|course)/, kind({ bus: 'treffer', n: 3, prio: 7, own: 0.5, wet: 0, wob: 0 })],
  [/^(deed|ui\.(stamp|license))/, kind({ bus: 'treffer', n: 3, prio: 7, own: 0.9, wet: 0, wob: 0 })],
  [/^radar/, kind({ bus: 'schritte', n: 3, prio: 5, own: 1.5, loud: 1.9, ref: 7, max: 70, air: 50, wet: 0.12, wob: 0, late: true, near: true })],
  [/^bird/, kind({ bus: 'schritte', n: 4, prio: 3, own: 1.4, loud: 2.2, ref: 6, max: 60, air: 50, wet: 0.15, wob: 0.04, late: true, near: true })],
  [/^sticker/, kind({ bus: 'schritte', n: 4, prio: 3, own: 1.3, loud: 2.4, max: 36, wob: 0.04, near: true })],
  [/^hit\.kill/, kind({ bus: 'treffer', n: 3, prio: 8, own: 0.9, wet: 0, wob: 0 })], // trägt eine Melodie
  [/^hit\.head/, kind({ bus: 'treffer', n: 4, prio: 8, own: 1.1, wet: 0, wob: 0.01 })],
  [/^hit/, kind({ bus: 'treffer', n: 4, prio: 8, own: 1.45, wet: 0, wob: 0.01 })],
  [/^(hurt|die)/, kind({ bus: 'treffer', n: 4, prio: 8, own: 0.62, wet: 0 })],
  [/^ui\.(hover|click|back|count)/, kind({ bus: 'treffer', n: 4, prio: 7, wet: 0, wob: 0 })],
  [/^(ui|match|spawn)/, kind({ bus: 'treffer', n: 4, prio: 7, own: 0.52, wet: 0, wob: 0 })],
  [/^amb\.neon$/, spotted(2, 14)], [/^amb\.fridge$/, spotted(2, 12)], [/^amb\.fan$/, spotted(3, 22)], [/^amb\.sizzle$/, spotted(3, 24)], [/^amb\.clock$/, spotted(3, 18)], [/^amb\.box$/, spotted(4, 30)],
  [/^amb\.brook$/, spotted(3, 24)], [/^amb\.fall$/, spotted(6, 60)], [/^amb\.drip$/, spotted(2.5, 22, 5)], [/^amb\.motor$/, spotted(4, 40)], [/^amb\.fire$/, spotted(2.5, 20)], [/^amb\.flag$/, spotted(3, 25)], [/^amb\.organ$/, spotted(6, 60)],
  // Der Hafen (places.js): Kneipe, Kapitän, Klohäuschen, Schiffsdiesel, Wellen, Fliegen, Katze, Robbe
  [/^amb\.party$/, spotted(4, 28)], [/^amb\.snore$/, spotted(2.5, 18)], [/^amb\.loo$/, spotted(2.5, 18)], [/^amb\.diesel$/, spotted(6, 45, 8)], [/^amb\.lap$/, spotted(3, 20)], [/^amb\.flies$/, spotted(1.5, 9, 2.5)], [/^amb\.cat$/, spotted(3, 24)], [/^amb\.seal$/, spotted(4, 34)],
  [/^amb\.train$/, spotted(8, 90, 10)], [/^amb\.car$/, spotted(5, 50, 10)], [/^amb\.burner$/, spotted(5, 50, 10)], [/^amb\.gondola$/, spotted(4, 35, 8)],
  // Was eine Tonhöhe hat, bleibt unverstimmt. Durchsage, Spieluhr und Martinshorn bringen ihren Raum schon mit
  [/^amb\.(durchsage|tune|strike|siren|loco)$/, kind({ bus: 'umgebung', n: 2, prio: 1, loud: 1.5, ref: 1e3, max: 1e4, air: 90, wet: 0.15, wob: 0 })],
  [/^amb\.(buoy|valley|chimes|fair|owl)$/, kind({ bus: 'umgebung', n: 3, prio: 1, loud: 1.5, ref: 1e3, max: 1e4, air: 90, wet: 0.5, wob: 0 })],
  [/^amb/, kind({ bus: 'umgebung', n: 3, prio: 1, loud: 1.5, ref: 1e3, max: 1e4, air: 90, wet: 0.5 })],
  [/^/, kind({ bus: 'schritte', n: 10, prio: 3, loud: 2.8, max: 32, near: true })], // alles übrige ist Movement
];
// Aus music.js und voice.js kommt alles auf einen eigenen Bus, egal wie es heißt
const GUESTS = { musik: kind({ bus: 'musik', n: 6, prio: 8, wet: 0, wob: 0 }), ansage: kind({ bus: 'ansage', n: 1, prio: 9, wet: 0.2, wob: 0 }) };
const TRIM = { waffen: 1, schritte: 0.32, treffer: 1, umgebung: 0.21, musik: 0.35, ansage: 0.65 };
// Abstimmung je Szene. Im Menü kämpfen nur Bots im Hintergrund: weit weg und dumpf. hz = was Waffen und Schritte dort höchstens an Höhen haben
const MOOD = { menu: { waffen: 0.25, schritte: 0.3, hz: 900, musik: 3 }, wiederholung: { musik: 1.6 }, ende: { musik: 2.4 } };
const BACK = { musik: 0.4, umgebung: 0.4 }, DIP = -4; // so weit treten sie für eine Durchsage zurück, die Waffen nur in den Höhen der Sprache (dB)
// Was zuerst gerechnet wird. Von allem erst eine Variante, dann der Rest. Seltenes kommt nach dem Wichtigen, Ansage und Musik ganz zum Schluss.
const ORDER = [/\.shot$|^hit\.(?!kill\d)|^step|^ui\.(?!stamp|lic)|^hurt|^jump/, /^boom|^land|^perfect|^die|^match|^impact|^spawn|^slide|^walljump/, /^(ar|shotgun|sniper|rocket|melee|gun|scope)\.|^whizz|^hook|^wind|^wallrun|^pad|^surf|^skim/, /^(?!amb|parcel|ladder|course|sky|eve|year|look|bird|sticker|deed|ui)/, /^(?!amb|parcel|ladder|course|sky|eve|year)/, /^amb/, /^/];
// Seltenes liegt im Regal und wird erst gerechnet, wenn es soweit ist: Spielart, Parcours, Feuerwerk, Klangbild der Karte. Alles zusammen wären 90 MB.
// Was davor steht, ist das Fach. Klänge der Umgebung haben jeder ein eigenes, Durchsagen auch: Die holt say(), und danach fliegen sie wieder raus.
const SHELF = /^(parcel|potato|target|ladder|course|sky|eve|year|ui\.license|amb\..+)/, PATIENCE = 0.6; // so viele Sekunden zu spät darf ein bestellter Klang noch kommen
// Fehlt ein Klang, spielt so lange einer, der ihm nahekommt, auch über mehrere Stufen. Wo nichts passt, bleibt es still
const SPARE = {
  'surf.loop': 'slide.metal', 'surf.start': 'slide.start', skim: 'splash', 'sky.burst': 'boom.far', 'hit.kill3': 'hit.kill2', 'hit.kill2': 'hit.kill', 'impact.water': 'impact.sand',
  'parcel.hot': 'parcel.tick', 'parcel.wet': 'splash', 'parcel.land': 'land.wood', 'parcel.lose': 'land.wood', 'parcel.burst': 'boom.far', 'parcel.mine': 'ui.start',
  'ladder.last': 'ladder.up', 'ladder.up': 'ui.start', 'flow.4': 'flow.3', 'flow.3': 'flow.2', 'flow.2': 'flow.1', deed: 'ui.stamp', 'ui.license': 'deed', 'ui.stamp': 'ui.click',
  'course.record': 'course.finish', 'course.through': 'course.finish', 'course.finish': 'ui.start', 'course.checkpoint': 'ui.count', 'course.start': 'ui.count', 'course.restart': 'course.fall', 'bird.hit': 'amb.gull',
  'sticker.stone': 'sticker.metal', 'sticker.wood': 'sticker.metal', 'sticker.metal': 'mantle',
  'potato.hot': 'potato.tick', 'potato.tick': 'parcel.tick', 'potato.light': 'potato.pass', 'potato.pass': 'melee.body', 'potato.mine': 'parcel.mine', 'potato.free': 'ladder.up', 'potato.boom': 'splash',
  'target.hit': 'hit.head', 'target.bull': 'hit.head', 'target.split': 'course.checkpoint', 'target.next': 'ui.count', 'target.record': 'course.record', 'target.gold': 'course.record', 'target.silber': 'course.finish', 'target.bronze': 'course.finish',
};

const LOAD = { 'sniper.bolt': 'sniper.slam', 'shotgun.in': 'shotgun.shell' }; // Name im Zeitplan -> Klang, wo es nicht dasselbe Wort ist
const CASING = { ar: ['casing.brass', 0.5, 1], shotgun: ['casing.shell', 0.8, 1], sniper: ['casing.brass', 0.95, 0.8] }; // Klang, Sekunden bis zum Boden, Tonhöhe

const fall = (K, d) => (d >= K.max ? 0 : Math.min(1, K.ref / d) ** K.fall * Math.min(1, (K.max - d) / (K.max * 0.2)));
const foot = (x) => (FEET.includes(x) ? x : 'stone');
// Weiche Begrenzung: bis 0,75 unverändert, darüber biegt sie ab und erreicht nie 1. Die Kennlinie reicht bis zur vierfachen Aussteuerung.
const LIMIT = Float32Array.from({ length: 8193 }, (_, i) => { const x = (i / 4096 - 1) * 4, a = Math.abs(x); return Math.sign(x) * (a < 0.75 ? a : 0.75 + 0.23 * Math.tanh((a - 0.75) / 0.23)); });

// { bus, me: Kämpfer oder () => Kämpfer, occluded?: (x,y,z) => true oder 0..1, wenn etwas zwischen mir und dem Ort steht }
// Für Tests und Werkzeuge: context (eigener AudioContext), recipes ({ list, render, later? } wie worker.js), staff ({ createMusic, createAnnouncer }),
// places (wie places.js), rnd, eager: auch Seltenes gleich rechnen
export function createSound({ bus, me, occluded = null, context = null, recipes = null, staff = null, places = null, rnd = Math.random, eager = false } = {}) {
  const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext, clock = () => performance.now();
  const my = () => (typeof me === 'function' ? me() : me);
  const vol = { alles: 0.7, waffen: 1, schritte: 1, treffer: 1, umgebung: 1, musik: 1, ansage: 1 }, ear = { x: 0, y: 1.6, z: 0, rx: 1, rz: 0, given: false };
  const sounds = new Map(), voices = [], todo = [], crew = [], lanes = {};
  let ctx = null, out = null, tune = null, room = null, conv = null, hall = null, able = !!(context || AC), gone = false, asked = -1e9;
  let list = [], myself, total = 0, done = 0, all = false, W = null, map = null; // all: Musik und Ansage sind auch gelistet. W, map: Welt und Karte, falls bekannt
  let scene = 'menu', over = false, tempo = 1, haze = null, dip = null; // Szene, Runde vorbei, Zeitlupe (1 = normal), Tiefpässe über Waffen und Schritten, Delle für die Ansage
  const sense = createRoom(), halls = new Map(), fit = [], shown = { t60: 0, wet: 0, k: 0 }; // Räume: wer weiß, wo ich stecke, je Nachhallzeit ein Hall, und welche davon noch eingebaut werden
  let inside = null, forced = null, closed = 0, power = 0, tap = null, hafen = null, veil = null, sweep = 0, begun = false; // der Raum, der gerade klingt, ein von außen gesetzter, wie geschlossen, wie stark, Abgriff, Rückweg vom Hafenhall, Tiefpass über der Außenwelt
  const hiddenAt = occluded ?? ((x, y, z) => !!W && !W.sees(ear.x, ear.y, ear.z, x, y, z));
  const mine = (id) => id === (myself?.id ?? my()?.id ?? 'me');
  const find = (id) => { for (const f of list) if (f.id === id) return f; return null; };
  const hidden = () => !context && globalThis.document?.hidden;
  const live = () => !!out && !gone && (!!context || (!hidden() && (ctx.state === 'running' || clock() - asked < 1500))); // kurz nach dem Klick läuft er gleich an

  /* ------------------------------------------------------------ Rechnen */
  function learn(cards) {
    if (!begun) { begun = true; todo.push([HALL, 0, 0.9]); total++; }
    for (const s of cards) {
      if (sounds.has(s.name)) continue;
      const guest = GUESTS[s.bus], rank = !guest ? ORDER.findIndex((re) => re.test(s.name)) : s.bus === 'ansage' ? 8 : s.name.includes(scene) ? 9 : 10;
      const S = { lead: 0, ...s, kind: guest ?? KINDS.find(([re]) => re.test(s.name))[1], buf: [], last: -1, lost: 0, rank, shelf: eager ? null : s.bus === 'ansage' ? s.name : SHELF.exec(s.name)?.[1], here: false, want: null };
      sounds.set(s.name, S);
      if (!S.shelf || needed.has(S.shelf)) order(S);
      if (s.bus === 'musik' && s.loop) { const key = s.name.split('.', 2).join('.'); if (!bands.has(key)) bands.set(key, { names: [], parts: null, t0: 0, quiet: 0 }); bands.get(key).names.push(s.name); }
    }
    todo.sort((a, b) => a[2] - b[2]);
  }
  function order(S) { if (S.here) return; S.here = true; for (let v = 0; v < S.n; v++, total++) todo.push([S.name, v, GUESTS[S.bus] ? S.rank : S.rank + Math.min(v, 2) * 0.8]); }
  // Ein Fach aufmachen und wieder schließen. push gibt neue Aufträge weiter, sobald jemand rechnet. first: vor alles andere, der erste Klang daraus kommt gleich
  const needed = new Set();
  let push = () => {};
  function need(shelf, first = false) {
    if (needed.has(shelf)) return;
    needed.add(shelf);
    const l = [...sounds.values()].filter((S) => S.shelf === shelf);
    l.forEach(order); push();
    if (first) for (const S of l.reverse()) hurry(S);
  }
  function close(shelf) { if (needed.delete(shelf)) for (const S of sounds.values()) if (S.shelf === shelf) { S.buf = []; S.here = S.asked = false; S.want = null; S.lost = 0; } }
  const get = (name) => { for (let n = name; n; n = SPARE[n]) if (sounds.has(n)) return sounds.get(n); };
  const fill = (b, ch) => { ch.forEach((c, i) => b.copyToChannel(c, i)); return b; };
  const raw = [], BITE = 2 ** 17; // große Brocken wie Musik kopiert turn() in Stücken um, eins pro Bild (unter 1 ms), damit nichts ruckelt
  function take(name, v, ch) {
    done++;
    const S = sounds.get(name);
    if (!ch?.[0]?.length) { const H = halls.get(name); if (S) S.lost++; if (H) H.lost = true; return; }
    if (name === HALL) { hall = ch; hang(); return; }
    if (name.startsWith(ROOM)) { const H = halls.get(name); if (H) { H.ch = ch; if (out) fit.push(H); } return; }
    if (S.shelf && !S.here) return; // inzwischen braucht ihn keiner mehr
    S.buf[v] = ch;
    if (globalThis.AudioBuffer) if (ch.length * ch[0].length < 4e5) pack(S, v); else raw.push([S, v, null, 0]);
    if (S.want && S.buf.filter(Boolean).length + S.lost >= S.n) { const go = S.want; S.want = null; if (out && !gone) go(); } // erst wenn alle Varianten da sind, sonst käme immer dieselbe
  }
  const pack = (S, v) => { const b = S.buf[v]; if (Array.isArray(b)) S.buf[v] = fill(new AudioBuffer({ length: b[0].length, numberOfChannels: b.length, sampleRate: SR }), b); };
  function bite() {
    const job = raw[0], [S, v] = job, ch = S.buf[v]; // Brocken, Variante, Puffer, so weit ist er
    if (!Array.isArray(ch)) { raw.shift(); return; } // wurde schon gebraucht und dafür am Stück umkopiert, oder sein Fach ist wieder zu
    const n = ch[0].length, b = job[2] ??= new AudioBuffer({ length: n, numberOfChannels: ch.length, sampleRate: SR }), end = Math.min(n, job[3] + BITE);
    ch.forEach((c, i) => b.copyToChannel(c.subarray(job[3], end), i, job[3]));
    if ((job[3] = end) === n) { S.buf[v] = b; raw.shift(); }
  }
  // Fehlt ein Klang, der gerade gebraucht wird, kommt er als Nächstes dran. Nur Musik drängelt nie vor die Klänge des Spiels
  function hurry(S) {
    if (S.asked || (S.bus === 'musik' && [todo, ...crew.map((w) => w.open)].some((l) => l.length && sounds.get(l[0][0])?.bus !== 'musik'))) return;
    S.asked = true;
    if (S.shelf) need(S.shelf);
    rush(S.name);
    todo.sort((a, b) => (b[0] === S.name) - (a[0] === S.name));
  }
  const rush = (name) => { for (const w of crew) if (w.open.some((j) => j[0] === name)) w.postMessage(name); }; // wer den Auftrag schon hat, zieht ihn vor

  // Erst richtige Arbeiter, dann solche über eine Blob-Adresse (manche Seiten erlauben nur das), sonst in Häppchen hier.
  // Jeder bekommt seinen Anteil auf einmal: Beim Laden ist die Seite lange am Stück beschäftigt, darauf soll keiner warten.
  function hire(blob = false) {
    const team = [];
    let known = false, late = 0;
    const fail = () => { if (known || gone) return; known = true; clearTimeout(late); for (const w of team) w.terminate(); if (blob) local(); else hire(true); };
    function deal() {
      const n = crew.length, share = crew.map(() => []);
      if (!n) return;
      todo.splice(0).forEach((j, i) => share[i % n].push(j)); // reihum, so ist das Wichtigste zuerst fertig
      crew.forEach((w, i) => { if (share[i].length) { w.open.push(...share[i]); w.postMessage(share[i]); } });
      if (all && done === total) for (const w of crew.splice(sense.able || [...sounds.values()].some((S) => S.shelf && !S.here) ? 1 : 0)) w.terminate(); // einer bleibt für das Regal und für die Räume der nächsten Karte
    }
    push = deal;
    const make = blob
      ? () => new Worker(URL.createObjectURL(new Blob([`import ${JSON.stringify(new URL('./worker.js', import.meta.url).href)};`], { type: 'text/javascript' })), { type: 'module' })
      : () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    try {
      for (let i = (navigator.hardwareConcurrency ?? 2) > 3 ? 2 : 1; i > 0; i--) {
        const w = make();
        w.open = [];
        w.onmessage = ({ data }) => {
          if (gone) return;
          if (data.list) { if (!known) { known = true; clearTimeout(late); crew.push(...team); learn(data.list); } }
          else if (data.more) { if (!all) hireStaff(); all = true; learn(data.more); }
          else { w.open.splice(w.open.findIndex((j) => j[0] === data.name && j[1] === data.v), 1); take(data.name, data.v, data.ch); }
          deal();
        };
        w.onerror = (e) => {
          e.preventDefault?.();
          if (!known) return fail();
          const i = crew.indexOf(w);
          if (i < 0) return;
          w.terminate(); crew.splice(i, 1); todo.unshift(...w.open.splice(0)); // mitten drin gestorben: Rest übernehmen
          if (crew.length) deal(); else local();
        };
        team.push(w);
      }
      late = setTimeout(fail, 12000);
    } catch { fail(); }
  }
  async function local() {
    let kit = recipes, busy = false;
    try { kit ??= await import('./worker.js'); learn(kit.list()); } catch (e) { console.warn('Klänge fehlen:', e?.message ?? e); }
    const go = () => {
      busy = true;
      const t = clock();
      while (todo.length && !gone && clock() - t < 6) {
        const [name, v] = todo.shift();
        let ch = null;
        try { ch = kit.render(name, v); } catch (e) { console.warn(`Klang ${name}#${v}:`, e?.message ?? e); }
        take(name, v, ch);
      }
      if (!todo.length || gone) { busy = false; return; }
      const rest = Math.max(12, (clock() - t) * 3); // drei Viertel der Zeit gehören dem Spiel
      setTimeout(() => (globalThis.requestIdleCallback ? requestIdleCallback(go, { timeout: 300 }) : go()), rest);
    };
    go();
    push = () => { if (!busy) { busy = true; setTimeout(go); } }; // nie mitten in einem Ereignis
    if (kit?.later) learn((await kit.later()).filter((s) => recipes || s.bus !== 'musik')); // Musik hier zu rechnen hielte das Spiel an
    hireStaff(); all = true;
    if (!busy) go();
  }

  /* --------------------------------------------------------------- Kette */
  const amp = (g, to) => { const n = ctx.createGain(); n.gain.value = g; if (to) n.connect(to); return n; };
  // Lautstärke eines Busses: Regler, Abstimmung, Szene, und ob gerade eine Durchsage läuft
  const loud = (k) => (k === 'orte' ? loud('umgebung') : vol[k] ** 2 * (TRIM[k] ?? 1) * (MOOD[scene]?.[k] ?? 1) * (talk ? BACK[k] ?? 1 : 1));
  function balance(soft) {
    if (!out) return;
    for (const k in lanes) lanes[k].in.gain.setTargetAtTime(loud(k), ctx.currentTime, soft);
    dip.gain.setTargetAtTime(talk ? DIP : 0, ctx.currentTime, soft);
  }
  const tone = (to) => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = -3; f.frequency.value = ctx.sampleRate / 2; f.connect(to); return f; }; // ganz offen ändert er nichts
  function build() {
    out = amp(0, ctx.destination);
    const lim = ctx.createWaveShaper(), pre = amp(0.25, lim), comp = ctx.createDynamicsCompressor();
    lim.curve = LIMIT; lim.connect(out); out.mix = lim;
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.14;
    dip = ctx.createBiquadFilter(); dip.type = 'peaking'; dip.frequency.value = 1900; dip.Q.value = 0.5; // hinter dem Kompressor, sonst gleicht er sie aus
    comp.connect(dip); dip.connect(amp(1.15, pre)); // der Kompressor hebt Leises von selbst um 5 dB an
    haze = [tone(comp), tone(amp(2.07, pre))]; // Wer schießt, soll trotzdem hören, wer kommt. 2,07 = so viel höbe der Kompressor die Schritte an
    veil = { gain: amp(1, comp), hz: null }; veil.hz = tone(veil.gain); // die Außenwelt, drinnen leiser und dumpf
    tap = amp(1); tap.channelCount = 1; tap.channelCountMode = 'explicit'; // Hall kommt von überall, egal auf welcher Seite der Klang ist
    const way = { waffen: haze[0], schritte: haze[1], umgebung: veil.hz, orte: comp }; // der Rest geht direkt in die Begrenzung
    for (const k of [...BUSES, 'orte']) {
      const duck = amp(1, way[k] ?? pre), lane = lanes[k] = { in: null, duck: duck.gain, tone: k === 'musik' ? tone(duck) : null }; lane.in = amp(loud(k), lane.tone ?? duck);
      if (k === 'waffen' || k === 'schritte' || k === 'orte') duck.connect(tap); // Treffer, Musik und Ansage bleiben trocken
    }
    tune = amp(1, amp(1, pre)); // Eingang für modules/music: am Kompressor vorbei, aber vor Begrenzung und Gesamtlautstärke
    room = amp(1); conv = ctx.createConvolver(); room.connect(conv); conv.connect(hafen = amp(HARBOUR, haze[0]));
    hang();
    for (const H of halls.values()) if (H.ch) fit.push(H);
  }
  function hang() {
    if (!conv || !hall) return;
    const q = SR / ctx.sampleRate, ch = q === 1 ? hall : hall.map((c) => pitch(c, q)); // der Hall muss exakt die Rate des Kontexts haben
    conv.buffer = fill(ctx.createBuffer(2, ch[0].length, ctx.sampleRate), ch);
    hall = null;
  }
  function unlock() {
    if (!able || gone) return;
    asked = clock();
    if (!ctx) {
      try { ctx = context; if (!ctx) try { ctx = new AC({ latencyHint: 'interactive', sampleRate: SR }); } catch { ctx = new AC(); } build(); }
      catch (e) { console.warn('Kein Ton:', e?.message ?? e); able = false; ctx = out = null; return; }
      const p = ctx.createPanner(); p.panningModel = 'HRTF'; // lädt die Ohrdaten jetzt statt beim ersten Schritt
    }
    if (!context && ctx.state !== 'running') ctx.resume()?.catch?.(() => {});
    out.gain.setTargetAtTime(loud('alles'), ctx.currentTime, 0.03);
  }
  function sleep() {
    if (!out || context) return;
    out.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
    setTimeout(() => { if (hidden() || gone) ctx?.suspend?.()?.catch?.(() => {}); }, 80);
  }
  const wake = () => { if (hidden()) sleep(); else if (out) unlock(); };
  function setVolume(v, name = 'alles') {
    if (!(name in vol) || !Number.isFinite(v)) return;
    vol[name] = clamp(v, 0, 1);
    if (out) { (name === 'alles' ? out : lanes[name].in).gain.setTargetAtTime(loud(name), ctx.currentTime, 0.03); if (name === 'umgebung') lanes.orte.in.gain.setTargetAtTime(loud(name), ctx.currentTime, 0.03); }
  }
  // Der Trefferton rückt in die Lücke nach dem Knall und drückt dort die Waffen kurz weg. Der nächste Schuss ist wieder voll da.
  function gap(t, slot) {
    const at = Math.max(t, fired) + (slot ? 0.05 : 0.035), g = lanes.waffen.duck; // die großen Kaliber klingen länger nach
    g.cancelScheduledValues(t); g.setTargetAtTime(0.55, at - 0.006, 0.005); g.setTargetAtTime(1, at + 0.028, 0.012);
    return at - t;
  }
  // Eigene Schüsse und nahe Explosionen drücken die Umgebung kurz weg, Schritte und Musik nur einen Hauch. Der Ansager redet dagegen an
  function duck(k, hold = 0.06, back = 0.15) {
    const t = ctx.currentTime;
    for (const [name, deep] of [['umgebung', 0.6], ['orte', 0.6], ['schritte', 0.2], ['musik', 0.16], ['ansage', -0.7]]) { const g = lanes[name].duck; g.cancelScheduledValues(t); g.setTargetAtTime(1 - deep * k, t, 0.006); g.setTargetAtTime(1, t + hold, back); }
  }

  /* --------------------------------------------------------------- Räume */
  // Jede Nachhallzeit hat ihren eigenen Hall (raum in worker.js). Hinein geht, was tap einsammelt, solange ich drin bin. Draußen steht der Eingang auf genau 0,
  // dann rechnet der Browser ihn nicht mit. Der Ausgang geht mit zu, sonst hallte ein Schuss nach, obwohl man längst draußen ist.
  // Die drei üblichen liegen auf jeder Karte bereit, dazu ihre eigenen aus map.echo. Was niemand mehr braucht, räumt dwell weg
  function want(key, t60) {
    let H = halls.get(key);
    if (!H) { halls.set(key, H = { key, t60, ch: null, nodes: [], send: null, side: null, out: null, gain: 0, free: 0, open: false, used: true }); todo.push([key, 0, -1]); total++; }
    H.used = true;
  }
  function equip() {
    if (!able) return;
    for (const H of halls.values()) H.used = false;
    if (sense.able) SIZES.forEach((t60, i) => want(KEYS[i], t60));
    for (const r of sense.list) if (r.wet > 0) want(r.key, r.t60);
    if (forced?.k) want(forced.key, forced.t60);
    hasten();
  }
  const late = () => [...halls.values()].filter((H) => H.used && !H.out && !H.lost);
  function hasten() { push(); for (const H of late()) if (!H.ch) rush(H.key); } // Räume zuerst: Einer kostet den Arbeiter nur rund 20 ms, und der erste Klick auf „Spielen“ soll nicht auf sie warten
  function furnish(H) {
    if (halls.get(H.key) !== H) return; // inzwischen braucht ihn keiner mehr
    const q = SR / ctx.sampleRate, ch = q === 1 ? H.ch : H.ch.map((c) => pitch(c, q)), c = ctx.createConvolver();
    c.normalize = false; c.buffer = fill(ctx.createBuffer(2, ch[0].length, ctx.sampleRate), ch); H.ch = null;
    H.out = amp(0, haze[0]); H.send = amp(0, c); H.side = amp(1, c); c.connect(H.out); tap.connect(H.send);
    H.nodes = [H.send, H.side, c, H.out];
  }
  // Einen Raum einzubauen hält die Seite 5 bis 50 ms an, das soll niemand sehen. Deshalb bestellt js/main.js die Räume schon mit prepare(), sobald die Karte steht,
  // und wartet mit settled() vor dem ersten Bild der Runde. Was nach max ms nicht da ist, kommt wie bisher in der Runde
  function prepare({ map: m } = {}) {
    if (!able) return;
    for (const r of readEcho(m)) if (r.wet > 0) want(r.key, r.t60);
    hasten();
  }
  async function settled(max = 400) {
    const end = clock() + max;
    try {
      while (out && !gone && late().length && clock() < end) { const H = fit.shift(); if (H) furnish(H); await new Promise((r) => setTimeout(r, H ? 0 : 8)); } // dazwischen darf der Browser zeichnen
    } catch (e) { console.warn('Räume:', e?.message ?? e); }
  }
  const glideTo = (p, x, t, tau) => { p.cancelScheduledValues(t); p.setTargetAtTime(x, t, tau); if (!x) p.setValueAtTime(0, t + tau * 7); }; // am Ende wirklich 0
  function dwell(dt, t) {
    const R = forced ?? sense.step(dt, ear.x, ear.y, ear.z), k = R.k, H = k > 0 ? halls.get(R.key) : null, next = H?.out ? H : null, moved = next !== inside, g = R.wet / (1 - R.wet);
    if (moved && inside) { glideTo(inside.send.gain, 0, t, 0.02); glideTo(inside.out.gain, 0, t, 0.07); inside.open = false; inside.free = t + inside.t60; }
    inside = next;
    if (inside && (moved || Math.abs(g - power) > 0.01)) { power = g; glideTo(inside.send.gain, g, t, 0.01); }
    if (moved || Math.abs(k - closed) > 0.04 || (k !== closed && (k === 0 || k === 1))) {
      closed = k;
      if (inside) glideTo(inside.out.gain, k, t, 0.07);
      hafen.gain.setTargetAtTime(HARBOUR * (1 - 0.75 * k), t, 0.07);
      const q = sense.indoor && !forced ? 0 : k; // Karten, die ganz drinnen spielen, haben keine Außenwelt
      veil.gain.gain.setTargetAtTime(1 - 0.5 * q, t, 0.07); veil.hz.frequency.setTargetAtTime(ctx.sampleRate / 2 * (3000 / ctx.sampleRate) ** q, t, 0.07); // bis 1500 Hz und 6 dB leiser
    }
    if (t > sweep) { sweep = t + 1; for (const [key, o] of halls) if (!o.used && o !== inside && t > o.free) { halls.delete(key); for (const n of o.nodes) n.disconnect(); } }
  }
  // Ich stehe draußen, der Klang kommt aus einem Kasten von map.echo: Dann antwortet dort sein Raum, nur für diese eine Stimme
  function beyond(x, y, z, t) {
    const B = sense.list.length ? boxAt(sense.list, x, y, z) : null, H = B && B.wet > 0 ? halls.get(B.key) : null;
    if (!H?.out || H === inside || (!H.open && t < H.free)) return null; // mein eigener Nachhall soll dabei nicht noch einmal hochkommen
    if (!H.open) { H.open = true; glideTo(H.out.gain, 1, t, 0.01); }
    H.gain = 0.6 * B.wet / (1 - B.wet);
    return H;
  }

  /* ------------------------------------------------------------- Stimmen */
  const sample = (S, v) => { const b = S.buf[v]; return Array.isArray(b) ? (S.buf[v] = fill(ctx.createBuffer(b.length, b[0].length, SR), b)) : b; };
  // Nie zweimal dieselbe Variante hintereinander. ok(v) sagt, welche Varianten überhaupt passen
  function pick(S, ok) {
    let n = 0;
    for (let v = 0; v < S.n; v++) if (S.buf[v] && v !== S.last && (!ok || ok(v))) n++;
    if (n) {
      let k = Math.floor(rnd() * n);
      for (let v = 0; v < S.n; v++) if (S.buf[v] && v !== S.last && (!ok || ok(v)) && k-- === 0) { S.last = v; break; }
    } else if (!S.buf[S.last] || (ok && !ok(S.last))) { hurry(S); return ok ? pick(S) : null; }
    return sample(S, S.last);
  }
  // Seite von links (-1) nach rechts (1), wie equalpower, aber ein Ohr ist nie ganz taub
  const side = (x, y, z) => { const dx = x - ear.x, dz = z - ear.z, d = Math.hypot(dx, y - ear.y, dz); return d < 0.05 ? 0 : 0.88 * Math.asin(clamp((dx * ear.rx + dz * ear.rz) / d, -1, 1)) / (Math.PI / 2) * Math.min(1, d); };
  const dist = (p, up = 0) => Math.hypot(p.x - ear.x, p.y + up - ear.y, p.z - ear.z);
  function spot(p, x, y, z) { if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); }

  // Zeitlupe: was aus der Welt kommt, wird tiefer und länger. Ganz so tief wie das Tempo wäre nur noch Grollen.
  const reach = (K) => (K.near === true ? 35 : +K.near); // so weit wird genau geortet
  const inWorld = (K) => K.bus === 'waffen' || K.bus === 'schritte', drag = (K) => (tempo < 1 && inWorld(K) ? Math.max(0.42, tempo ** 0.65) : 1);
  function slow(k, t) {
    if (Math.abs(k - tempo) < 0.01 && (k < 1 || tempo === 1)) return;
    tempo = k;
    for (const v of voices) if (inWorld(v.kind)) v.src.playbackRate.setTargetAtTime(v.rate * drag(v.kind), t, 0.02);
    for (const f of haze) f.frequency.setTargetAtTime(ctx.sampleRate / 2 * k ** 1.6, t, 0.02); // und dumpfer
  }

  // Quelle -> (Tiefpass) -> Lautstärke -> (Ortung) -> Bus, dazu ein Abzweig in den Hall
  function wire(S, b, { level, rate = 1, hz = 0, wet = 0, far = null, pos = null, up = 0, pan = 0, loop = false, exact = false, K = S.kind }) {
    const src = ctx.createBufferSource(), gain = amp(level), v = { name: S.name, kind: K, src, rate, gain: gain.gain, level, tone: null, hz, pos, up, pan, flat: null, exact: null, nodes: [src, gain], who: null };
    let head = src, end = gain;
    if (inWorld(K) && MOOD[scene]?.hz) hz = Math.min(hz || 1e5, MOOD[scene].hz);
    src.buffer = b; src.loop = loop; src.playbackRate.value = rate * drag(K);
    if (hz) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = hz; f.Q.value = -3; src.connect(f); v.nodes.push(head = f); v.tone = f.frequency; }
    head.connect(gain);
    if (pos && !K.wide) { const m = hz ? head : gain; m.channelCount = 1; m.channelCountMode = 'explicit'; } // was von einem Ort kommt, ist Mono
    if (exact) { v.exact = end = ctx.createPanner(); end.panningModel = 'HRTF'; end.rolloffFactor = 0; spot(end, pos.x, pos.y + up, pos.z); }
    else if ((pos || pan) && ctx.createStereoPanner) { end = ctx.createStereoPanner(); v.flat = end.pan; v.flat.value = v.pan = pos ? side(pos.x, pos.y + up, pos.z) : pan; }
    if (end !== gain) { gain.connect(end); v.nodes.push(end); }
    end.connect(lanes[K.bus].in);
    if (wet > 0.01) { const send = amp(wet * loud(K.bus), room); gain.connect(send); v.nodes.push(send); }
    if (far) { const send = amp(far.gain * loud(K.bus), far.side); gain.connect(send); v.nodes.push(send); }
    src.onended = () => free(v);
    return v;
  }
  function free(v) {
    const i = voices.indexOf(v);
    if (i >= 0) voices.splice(i, 1);
    v.src.onended = null;
    for (const n of v.nodes) n.disconnect();
  }
  function drop(v, sec = 0.03) {
    const t = ctx.currentTime, i = voices.indexOf(v);
    if (i >= 0) voices.splice(i, 1);
    if (v.t0 > t + 0.002) { free(v); v.src.stop(); return; } // noch gar nicht dran
    v.gain.cancelScheduledValues(t); v.gain.setTargetAtTime(0, t, sec / 3); v.src.stop(t + sec * 1.6);
  }
  // Wert einer Stimme: Vorrang zählt zuerst, danach was sie noch zu sagen hat
  const worth = (v, t) => v.prio + Math.min(0.99, v.level) * clamp(1 - (t - v.t0) / v.dur, 0, 1);
  function fits(K, own, w, t) {
    let n = 0, a = null, b = null, wa = 1e9, wb = 1e9;
    for (const v of voices) {
      const q = worth(v, t);
      if (q < wb) { wb = q; b = v; }
      if (v.kind === K && v.own === own) { n++; if (q < wa) { wa = q; a = v; } }
    }
    const v = n >= K.n ? a : voices.length >= VOICES ? b : null;
    if (v && worth(v, t) > w) return false;
    if (v) drop(v);
    return true;
  }

  // Spielt einen Klang. Ohne pos gehört er mir (Stereo, ohne Ortung), mit pos kommt er von dort. moves: pos ist ein lebendes Objekt.
  // only(v) wählt aus, welche Varianten in Frage kommen, dull ist ein zusätzlicher Tiefpass in Hz. Fehlt der Klang, passiert nichts.
  // delay zählt ab jetzt, at ist stattdessen eine feste Zeit auf der Audio-Uhr. Liegt er noch im Regal, wird er bestellt und fängt an, sobald er da ist.
  function start(name, o = {}) {
    const { gain = 1, rate = 1, pos = null, up = 0, pan = 0, delay = 0, at = 0, dull = 0, who = null, moves = false, only = null, as = null } = o, S = get(name);
    if (!S || !live()) return null;
    const K = as ?? S.kind, own = !pos, t = ctx.currentTime, base = S.gain * gain * (own ? K.own : K.loud);
    let level = base, hz = 0, wet = K.wet, late = at ? 0 : Math.max(0, delay || 0), exact = false;
    if (pos) {
      const d = dist(pos, up);
      level *= fall(K, d);
      if (!(level > 0.002)) return null; // zu leise oder ein kaputter Ort
      hz = 19000 / (1 + (d / K.air) ** 1.6); wet *= Math.max(1, d / K.ref) ** 0.4;
      const q = d > 2 ? hiddenAt(pos.x, pos.y + up, pos.z) * K.wall : 0;
      if (q > 0) { level *= 1 - 0.3 * q; hz *= 1 - 0.75 * q; wet *= 1 + q; }
      if (K.late && d > 15) late += d / SPEED;
      if (d > 0.6 && d < reach(K)) { let n = 0; for (const v of voices) if (v.exact) n++; exact = n < PRECISE; }
    }
    if (!(level > 0.002)) return null;
    if (dull) hz = Math.min(hz || dull, dull);
    const prio = K.prio + (own ? 1 : 0), b = pick(S, only);
    if (!b && S.shelf) { const due = at || t + late; S.want = () => { if (ctx.currentTime < due + PATIENCE) start(name, { ...o, at: due }); }; }
    if (!b || !fits(K, own, prio + Math.min(0.99, level), t)) return null;
    const speed = clamp(rate * (1 + (rnd() * 2 - 1) * K.wob) || 1, 0.25, 4);
    const v = wire(S, b, { level: level * (exact ? EXACT : 1), rate: speed, hz: hz < 13000 ? hz : 0, wet, far: pos && inWorld(K) ? beyond(pos.x, pos.y + up, pos.z, t) : null, pos, up, pan, exact, K });
    Object.assign(v, { own, prio, base, t0: Math.max(t, at || 0) + (inWorld(K) ? late / tempo : late), dur: b.duration / speed, who, moves, plan: null });
    v.src.start(v.t0);
    voices.push(v);
    return v;
  }
  // Links und rechts nachführen, wenn ich mich drehe. Mitlaufende Klänge auch in Ort und Lautstärke.
  function trail(v, t) {
    const p = v.pos;
    if (v.flat) { const q = side(p.x, p.y + v.up, p.z); if (Math.abs(q - v.pan) > 0.02) { v.pan = q; v.flat.setTargetAtTime(q, t, 0.012); } }
    else if (v.moves) spot(v.exact, p.x, p.y + v.up, p.z);
    if (!v.moves) return;
    const g = v.base * fall(v.kind, dist(p, v.up)) * (v.exact ? EXACT : 1);
    if (Math.abs(g - v.level) > 0.03 * v.base) { v.level = g; v.gain.setTargetAtTime(g, t, 0.03); }
  }

  // Schleife: jedes Bild mit der gewünschten Stärke aufrufen, 0 blendet sie aus
  function createLoop(name, { pos = null, up = 0, soft = 0.07 } = {}) {
    let v = null, now = 1;
    return (k, rate = 1, pan = 0) => {
      const S = get(name);
      if (!S || !out || (!v && !(k > 0.01 && live()))) return;
      const t = ctx.currentTime;
      if (!v) {
        const b = pick(S);
        if (!b) return;
        const exact = !!pos && dist(pos, up) < reach(S.kind);
        v = wire(S, b, { level: 0, rate, pos, up, pan, wet: pos ? S.kind.wet : 0, loop: true, exact });
        v.moves = true; v.src.start(t, rnd() * b.duration * 0.9); now = rate * drag(S.kind);
      }
      if (!(k > 0.01)) { v.gain.setTargetAtTime(0, t, soft); v.src.stop(t + soft * 6); v = null; return; }
      v.base = S.gain * k * (pos ? S.kind.loud : S.kind.own);
      rate = clamp(rate * drag(S.kind), 0.25, 4);
      if (Math.abs(rate - now) > 0.004) { now = rate; v.src.playbackRate.setTargetAtTime(rate, t, 0.05); }
      if (pos) trail(v, t);
      else {
        if (v.flat && Math.abs(pan - v.pan) > 0.02) { v.pan = pan; v.flat.setTargetAtTime(pan, t, 0.05); }
        if (Math.abs(v.base - v.level) > 0.02 * S.gain) { v.level = v.base; v.gain.setTargetAtTime(v.base, t, soft); }
      }
    };
  }

  /* -------------------------------------------------------- Waffen, Treffer */
  // Nachladen und Repetieren sind im Voraus geplant und warten in queue auf ihren Einsatz. Erst kurz davor gehen sie an die Audio-Uhr und sitzen dann aufs Sample.
  // Jede Figur hat dafür ihre eigene Uhr (clock in tracks). Die läuft genau wie die Audio-Uhr, bleibt aber mit dem Spiel stehen: In der Pause klickt nichts, danach geht es weiter.
  // queue = [{ who, of, name, at, o }]: who = wer es abbrechen kann, of = wessen Uhr gilt, at = Einsatz auf dieser Uhr, bei einem Schlag also der Schlag selbst
  const queue = [];
  const reads = (k, t) => (!k ? t : k.film || k.halt ? k.clock : k.clock + (t - k.ran) * tempo);
  const early = (q, K) => (get(q.name)?.lead ?? 0) / (q.o?.rate ?? 1) / drag(K); // so viel früher fängt der Klang an, damit der Schlag sitzt
  function later(q, delay) {
    const t = ctx.currentTime, S = get(q.name), k = tracks.get(q.of);
    if (!S || !Number.isFinite(delay)) return; // vom Netz kam ein Ereignis ohne Dauer: Dafür gibt es keinen Einsatz
    const wait = delay / tempo - early(q, S.kind);
    q.at = (k?.film ? (find(q.of)?.s?.time ?? k.time) + k.base : reads(k, t)) + delay; // im Film steht die Zeit des Ereignisses schon bei der Figur
    if (wait > (k?.film ? 0.02 : AHEAD) && t - last < 0.25) queue.push(q); else hand(q, t + Math.max(0, wait)); // zeichnet niemand Bilder, geht alles sofort hinaus
  }
  function hand(q, at) {
    const f = q.who === null || mine(q.who) ? null : find(q.who);
    if (q.who !== null && !mine(q.who) && !f?.s) return;
    const v = start(q.name, { who: q.who, at, pos: f?.s ?? null, up: 1.2, moves: true, ...q.o });
    if (v) v.plan = q;
  }
  // Einmal pro Bild: Was ist gleich dran? Im Film ändert sich das Tempo schnell, da reicht der Blick nur bis kurz hinter das nächste Bild
  function serve(dt, t) {
    for (let i = 0; i < queue.length; i++) {
      const q = queue[i], k = tracks.get(q.of), S = get(q.name);
      if (k?.halt) continue;
      const wait = (q.at - reads(k, t)) / (k?.film ? k.next : tempo) - early(q, S.kind);
      if (wait > (k?.film ? dt * 1.5 : Math.max(AHEAD, dt * 1.5))) continue;
      queue.splice(i--, 1);
      if (wait > -0.2) hand(q, t + Math.max(0, wait)); // viel zu spät kommt er lieber gar nicht
    }
  }
  // Die Uhr einer Figur, einmal pro Bild. s.time steht auch im Spiel mal ein Bild lang (240 Bilder, 128 Schritte), erst nach HALT ist es eine Pause. Sie gilt dann rückwirkend.
  function run(k, f, time, dt, t) {
    const real = k.halt ? dt : t - k.ran, moved = f.kind === 'net' ? NaN : time - k.time; // Netz-Figuren haben keine eigene Uhr, sie laufen immer
    k.time = time;
    if (moved === 0 && k.runs && !k.film) return stand(k, f.id, t);
    if (f.kind === 'replay' && moved === moved) { // Film: Hier zählt nur die Zeit der Aufnahme. next = Tempo bis zum nächsten Bild, aus den letzten beiden geschätzt
      const p = clamp(moved / dt, 0, 1.5);
      k.next = clamp(p + (p - k.pace) * 0.65, 0.05, 1.5); k.pace = p; k.clock = time + k.base; k.film = true;
    } else {
      k.clock = k.halt && k.runs && dt < 1 / 128 ? time + k.base : k.clock + real * tempo; // nach der Pause: Bei vielen Bildern kommt der erste Schritt erst nach mehreren
      if (moved) { // NaN und 0 nicht
        const off = k.clock - time - k.base;
        if (!k.runs || moved < 0 || moved > 1) k.base = k.clock - time; // läuft los, oder ein neues Leben
        else if (Math.abs(off) > SLIP) k.clock -= off; else k.base += off * 0.02; // das Bild hing, also wartet der Ton auf das Bild
        k.runs = true;
      }
    }
    k.halt = false; k.ran = t;
  }
  // Steht still oder ist gar nicht im Bild (der Schießstand zeigt in der Pause niemanden): Was schon an die Audio-Uhr übergeben ist, aber noch nicht klingt, kommt zurück
  function stand(k, id, t) {
    if (k.halt || t - k.ran <= HALT) return;
    k.halt = true;
    for (let i = voices.length - 1; i >= 0; i--) { const v = voices[i], q = v.plan; if (q?.of === id && v.t0 > t + 0.002) { drop(v); queue.push(q); } }
  }
  function strike(ok) { for (let i = queue.length - 1; i >= 0; i--) if (!ok || ok(queue[i])) queue.splice(i, 1); }
  // Abbrechen nimmt heraus, was noch nicht klingt ('plan'), oder blendet auch den Rest aus ('alles'). Das Anschauen der Waffe ('look') endet mit jeder Aktion sofort.
  function cancel(who, what = 'plan') {
    const t = ctx.currentTime;
    strike((q) => q.who === who && (what !== 'look' || q.name.startsWith('look')));
    for (let i = voices.length - 1; i >= 0; i--) { const v = voices[i]; if (v?.who === who && (what === 'alles' || v.name.startsWith('look') || (what === 'plan' && v.t0 > t + 0.005))) drop(v, 0.05); }
  }
  // Was zu einer Bewegung im Bild gehört. Der Klang fängt um seinen Vorlauf früher an, damit der Schlag genau auf delay sitzt.
  const plan = (who, name, delay, o = null) => later({ who, of: who, name, at: 0, o }, delay);
  // Kutter: Jede Patrone klickt höher als die davor, so hört man, wie voll das Rohr ist. Vier Varianten liegen je 1,7 Halbtöne auseinander,
  // dazwischen hilft das Tempo. Wo niemand das Magazin kennt (Netz, Wiederholung), wird seit dem Öffnen mitgezählt.
  const tube = new Map();
  function shell(e) {
    const f = mine(e.id) ? myself ?? my() : find(e.id), n = f?.w?.ammo?.[e.slot] ?? tube.get(e.id) ?? 0, k = clamp(n, 0, WEAPONS[e.slot].mag - 1), v = Math.round(k * 0.6);
    tube.set(e.id, n + 1);
    return { only: (x) => x === v, rate: semi(k * 1.2 - v * 1.7) };
  }
  // Dauerfeuer kommt im Takt der Bilder an und eiert. Hier bekommt es seinen gleichmäßigen Takt zurück, höchstens ein Bild später.
  const beats = new Map();
  function beat(e, t) {
    const W = WEAPONS[e.slot], old = beats.get(e.id) ?? -9;
    const at = W.auto && W.rate < 0.2 && t - old < W.rate * 1.6 ? clamp(old + W.rate, t, t + 0.04) : t;
    beats.set(e.id, at);
    return at - t;
  }
  function impacts(e, own) {
    const n = e.rays.length;
    let k = Math.floor(rnd() * n), hits = 0, ping = false;
    for (let i = 0; i < n && hits < 3; i++, k = (k + 1) % n) {
      const r = e.rays[k];
      if (!r.foot || (!own && r.foot === 'body' && dist(r, 0.6) < 1.5)) continue; // Himmel, oder ich selbst: das macht hurt
      const delay = hits++ * 0.011;
      start(`impact.${r.foot}`, { pos: r, delay, gain: n > 1 ? 0.7 : 1 });
      if (!ping && (r.foot === 'metal' || r.foot === 'stone') && rnd() < 0.15) { ping = true; start('ricochet', { pos: r, delay }); }
    }
  }
  // Knapp vorbei: der Punkt der Schussbahn, der meinem Kopf am nächsten kommt
  function whizz(e) {
    let best = 1.6, at = null, right = false;
    for (const r of e.rays) {
      const dx = r.x - e.ox, dy = r.y - e.oy, dz = r.z - e.oz, l = Math.hypot(dx, dy, dz) || 1;
      const u = ((ear.x - e.ox) * dx + (ear.y - e.oy) * dy + (ear.z - e.oz) * dz) / l;
      if (u < 2 || u > l - 0.3) continue;
      const x = e.ox + dx * u / l, y = e.oy + dy * u / l, z = e.oz + dz * u / l, q = Math.hypot(x - ear.x, y - ear.y, z - ear.z);
      if (q < best) { best = q; at = { x, y, z }; right = dx * ear.rx + dz * ear.rz > 0; }
    }
    if (at) start('whizz', { pos: at, gain: 1 - 0.3 * best, only: (v) => v % 2 === (right ? 0 : 1) }); // gerade Varianten fliegen von links nach rechts
  }
  // Rakete im Flug: Bots und ich kennen den echten Ort, bei Netz-Kämpfern wird er aus dem Schuss gerechnet
  const rockets = new Map();
  function launch(e) {
    if (!Number.isFinite(e.ox + e.oy + e.oz + e.dx + e.dy + e.dz + e.v)) return; // sonst wirft die Tonhöhe jedes Bild
    const r = { e, x: e.ox, y: e.oy, z: e.oz, age: 0, still: 0, loop: null };
    r.loop = createLoop('rocket.fly', { pos: r, soft: 0.04 });
    rockets.set(`${e.id}/${e.n}`, r);
  }
  function fly(dt) {
    for (const [key, r] of rockets) {
      const e = r.e, f = find(e.id), real = f && f.kind !== 'net' ? f.w?.rockets : null, x = r.x, y = r.y, z = r.z;
      r.age += dt;
      let end = r.age > (e.life ?? 3) + 0.2;
      if (real) { let p = null; for (const q of real) if (q.n === e.n) p = q; if (p) { r.x = p.x; r.y = p.y; r.z = p.z; } else end = true; }
      else { r.x = e.ox + e.dx * e.v * r.age; r.y = e.oy + e.dy * e.v * r.age; r.z = e.oz + e.dz * e.v * r.age; }
      if (end) { r.loop(0); rockets.delete(key); continue; }
      r.still = x === r.x && y === r.y && z === r.z ? r.still + dt : 0; // in der Pause steht sie in der Luft und schweigt
      const d = dist(r) || 1, away = (e.dx * (r.x - ear.x) + e.dy * (r.y - ear.y) + e.dz * (r.z - ear.z)) / d * e.v;
      r.loop(r.still > 0.1 ? 0 : 1, SPEED / (SPEED + away));
    }
  }

  // Großes Feuerwerk: Die Rakete steigt pfeifend hoch, platzt nach SKY.rise, dann regnet oder knistert es. Den Weg des Schalls rechnet start dazu.
  function sky(e) {
    const n = SKY.types.length, tail = SKY.types[(e.n % n + n) % n]?.tail;
    start('sky.rise', { pos: { x: e.x, y: e.y - 6, z: e.z } }); start('sky.burst', { pos: e, delay: SKY.rise });
    if (tail) start(`sky.${tail}`, { pos: e, delay: SKY.rise + 0.18 });
  }

  // Mitternacht im Hafen: Erst kommt der Glückwunsch, dann tuten alle Schiffe zusammen los, danach antworten sie einander. Darüber läuten eine Minute lang die Glocken.
  // CHOIR = [Sekunde, Schiff, Richtung (rad), Lautstärke]. Wer den Tab gerade nicht offen hat, verpasst seinen Einsatz, statt dass später alle auf einmal kommen
  const CHOIR = [[0.9, 0, 2, 2], [1.1, 1, -0.7, 1.8], [1.3, 4, 1.2, 1.4], [1.6, 2, -2.7, 1.6], [2.2, 3, 0.1, 1.2], [9.5, 2, -2.7, 1.1], [11, 0, 2, 1.2], [14, 3, 0.1, 0.7], [17.5, 1, -0.7, 0.8], [21, 4, 1.2, 0.6], [26, 0, 2, 0.7], [33, 2, -2.7, 0.45]], CHIME = 58;
  const NUMBERS = ['neujahr', ...Array.from({ length: 10 }, (_, i) => `n${i + 1}`)].map((n) => `sag.${n}`);
  let twelve = null, choir = 0, peal = null;
  function year(e) {
    const n = clamp(Math.round(+e.left || 0), 0, 10), next = NUMBERS[n - 1];
    need('eve'); need('year');
    start('eve.tick', { only: (v) => v === 10 - n });
    say(NUMBERS[n], { prio: 20 - n }); if (next) need(next); // jede Zahl fällt der davor ins Wort, dazwischen redet sonst niemand
    if (!n) { twelve = ctx.currentTime; choir = 0; start('year.cheer', { delay: 0.5, pos: { x: ear.x - 90, y: 3, z: ear.z + 60 } }); } // gejubelt wird am Kai
  }
  function feast(t) {
    const q = t - twelve;
    for (; choir < CHOIR.length && q >= CHOIR[choir][0]; choir++) { const [at, ship, w, gain] = CHOIR[choir]; if (q - at < 1) start('year.horn', { only: (v) => v === ship, gain, pos: { x: ear.x + Math.cos(w) * 200, y: 6, z: ear.z + Math.sin(w) * 200 } }); }
    (peal ??= createLoop('year.bells', { soft: 0.5 }))(clamp(Math.min((q - 2) / 3, (CHIME - q) / 10), 0, 1));
    if (q > CHIME + 1) { twelve = null; close('year'); }
  }
  function calm() { // andere Karte: Feierabend
    twelve = null; peal?.(0);
    for (const v of voices.slice()) if (/^(eve|year)/.test(v.name)) drop(v, 0.3);
    for (const n of ['eve', 'year', ...NUMBERS]) close(n);
  }
  // Ein Knall am Himmel. wait = so lange braucht der Schall, form = wie die Schale aussieht: Zwei davon knistern noch, wenn sie schon verglühen
  function rocket(e) {
    const delay = clamp(+e.wait || 0, 0, 3), gain = (e.big ? 1 : 0.62) * (0.8 + rnd() * 0.3);
    need('eve'); need(NUMBERS[10]);
    start('eve.bang', { pos: e, delay, gain, rate: e.big ? 0.9 : 1.06 });
    if (e.form === 'knister' || e.form === 'weide') start('eve.crackle', { pos: e, delay: delay + 0.6, gain });
  }

  /* -------------------------------------------------------- Musik, Ansage */
  // Was beide über das Spiel wissen. pos = Sekunden seit dem gemeinsamen Start der Spuren, left = Restzeit der Runde
  const state = { scene, pos: undefined, speed: 0, chain: 0, kills: 0, hp: 100, left: 0, alive: true, me: null, fighters: list };
  const bands = new Map(), ripe = (n) => { const S = sounds.get(n); return S.lost || (S.buf[0] && !raw.some((r) => r[0] === S)); }; // fertig gerechnet und umkopiert
  let regie = null, speaker = null, band = null, talk = null, open = 0;
  async function hireStaff() {
    const get = async (load, name) => { try { return (await load())[name]; } catch { return null; } }; // gemeldet hat es schon der Arbeiter
    const { createMusic, createAnnouncer } = staff ?? { createAnnouncer: await get(() => import('./voice.js'), 'createAnnouncer') };
    try { regie = createMusic?.({ play: start }) ?? null; } catch (e) { console.warn('Keine Musik:', e?.message ?? e); }
    try { speaker = createAnnouncer?.({ say, rnd }) ?? null; } catch (e) { console.warn('Keine Ansage:', e?.message ?? e); }
  }
  // Alle Spuren einer Gruppe (musik.menu, musik.spiel) starten auf dasselbe Sample und kreisen stumm mit, bis die Regie die ganze Gruppe
  // auf 0 stellt. So sitzt jede im Takt, egal wann sie dazukommt.
  function begin(B, t) {
    const out = amp(0, lanes.musik.in);
    B.t0 = t + 0.06; B.quiet = 0; B.out = out; band = B;
    out.gain.setTargetAtTime(1, t, scene === 'spiel' ? 0.01 : 0.5); // im Spiel steht der erste Schlag, sonst kommt sie langsam
    B.parts = B.names.filter((n) => sounds.get(n).buf[0]).map((n) => {
      const S = sounds.get(n), src = ctx.createBufferSource(), gain = amp(0, out);
      src.buffer = sample(S, 0); src.loop = true; src.connect(gain); src.start(B.t0);
      src.onended = () => { src.disconnect(); gain.disconnect(); };
      return { S, src, gain: gain.gain, g: 0 };
    });
  }
  function music(dt, t) {
    state.pos = band ? t - band.t0 : undefined;
    let w = null;
    try { w = regie?.update(dt, state); } catch (e) { console.warn('Musik aus:', e?.message ?? e); regie = null; }
    for (const B of bands.values()) {
      let want = false;
      if (w && vol.musik > 0) for (const n of B.names) if (w.level[n] > 0.001) want = true;
      if (want && !B.parts) { if (B.names.every(ripe)) begin(B, t); else for (const n of B.names) if (!sounds.get(n).buf[0]) hurry(sounds.get(n)); }
      if (!B.parts) continue;
      for (const q of B.parts) { const g = want ? q.S.gain * (w.level[q.S.name] ?? 0) : 0; if (Math.abs(g - q.g) > 0.005 * q.S.gain || (!g && q.g)) { q.g = g; q.gain.setTargetAtTime(g, t, 0.015); } }
      B.quiet = want ? 0 : B.quiet + dt;
      if (B.quiet > 1) { for (const q of B.parts) q.src.stop(); B.out.disconnect(); B.parts = null; if (band === B) band = null; }
    }
    const hz = w && w.lowpass < 19999 ? w.lowpass : ctx.sampleRate / 2;
    if (Math.abs(hz / open - 1) > 0.01) { open = hz; lanes.musik.tone.frequency.setTargetAtTime(hz, t, 0.03); }
  }
  // Hafenlautsprecher: immer nur eine Durchsage, eine wichtigere fällt der anderen ins Wort. Musik und Umgebung treten dafür zurück.
  // Gibt die Dauer in Sekunden zurück, 0 = nicht gesagt. Aus dem Regal kommt der Satz einen Augenblick später, dann ist es nur die Wartezeit.
  function say(name, o = {}) {
    const { prio = 1, gain = 1, rate = 1, delay = 0 } = o, t = ctx?.currentTime;
    if (!live() || !vol.ansage || (talk && talk.prio >= prio)) return 0;
    if (talk) { if (talk.v) drop(talk.v, 0.12); close(talk.S.shelf); }
    const v = start(name, { gain, rate, delay }), S = get(name);
    talk = v ? { v, S, prio, end: v.t0 + v.dur } : S?.want ? { v, S, prio, end: t + PATIENCE } : null;
    if (talk && !v) S.want = () => { talk = null; say(name, o); }; else balance(0.08);
    return talk ? talk.end - t : 0;
  }
  function speak(dt, t) {
    if (talk && t > talk.end) { close(talk.S.shelf); talk = null; balance(0.35); }
    try { speaker?.update?.(dt, state); } catch (e) { console.warn('Ansage aus:', e?.message ?? e); speaker = null; }
  }
  let slips = 0;
  function tell(type, e) { // an einem krummen Ereignis verschluckt er sich nur, erst nach dem fünften ist Schluss
    if (type === 'match' && e.phase === 'end' && list.length < 2) return; // allein gewinnt man nicht, oder loops() kennt die anderen nicht
    try { speaker?.event?.(type, e, state); } catch (x) { console.warn(`Ansage bei ${type}:`, x?.message ?? x); if (++slips > 4) speaker = null; }
  }

  /* --------------------------------------------------------------- Szene */
  function enter(name) {
    if (name === scene) return;
    scene = state.scene = name; balance(0.25);
    for (const id of new Set(voices.map((v) => v.who))) if (id) cancel(id); // was noch geplant ist, gehört zur alten Szene
    strike(); cool();
  }
  // Wiederholung und Siegerehrung verraten sich durch ihre Kämpfer. Kommt gar niemand, obwohl es mich gibt, ist es eine Pause.
  function stage(m) {
    for (const f of list) if (f.kind === 'replay') return f.cheer ? 'ende' : 'wiederholung';
    return !list.length && (over || my()) ? scene : m ? (over ? 'ende' : 'spiel') : 'menu';
  }
  // Wie schnell läuft die Welt? In der Wiederholung steht es in der Zeit ihrer Kämpfer. setTime() geht vor.
  let given = 1, givenT = -9, then = 0;
  function flow(dt) {
    if (given < 1 && ctx.currentTime - givenT < 0.2) return given;
    if (scene !== 'wiederholung') return 1;
    let now = 0;
    for (const f of list) if (f.s?.time > now) now = f.s.time;
    const k = (now - then) / dt; then = now;
    return k > 0.05 && k < 1.5 ? Math.min(1, k) : tempo; // Sprung oder Stillstand am Anfang und Ende
  }
  // In der Wiederholung schaut man dem Helden über die Schulter: Seine Treffer klingen wie die eigenen
  function hero(id) {
    if (scene !== 'wiederholung') return false;
    let best = null, near = 6;
    for (const f of list) if (f.alive && f.s) { const d = dist(f.s, 1.5); if (d < near) { near = d; best = f; } }
    return best?.id === id;
  }

  let fired = -9, hitT = -9, hitHead = false, hitVoice = null, hurtT = -9, killT = -9, combo = 0, left = 0, mark = null;
  let cheerT = -9, slackT = -9, slowT = -9, wetT = -9, flockT = -9, flock = 0, entry = null, owed = 0, owedT = 0, stamped = false; // entry: der Klang vom letzten Einstieg, owed: Stempel, die noch fallen, stamped: das Menü meldet sie
  const replayed = (e) => !!e.replay || String(e.id).startsWith('r:'); // Wiederholungen werden nicht noch einmal gefeiert
  // Belohnungen klingen nacheinander statt übereinander: Kill, neue Waffe, Schwung. sec = so viel Platz braucht dieser. Staut es sich, fällt er aus
  function cheer(name, sec, o) {
    const t = ctx.currentTime, wait = Math.max(0, cheerT - t);
    if (wait > 1) return;
    if (start(name, { ...o, delay: wait + (o?.delay ?? 0) })) cheerT = t + wait + sec;
  }
  function wet(e) { const t = ctx.currentTime; if (t - wetT > 0.3) { wetT = t; start('parcel.wet', { pos: e }); } } // splash und parcel melden dasselbe Bad
  const on = {
    shot(e) {
      const id = ID[e.slot], own = mine(e.id), t = ctx.currentTime, at = { x: e.ox, y: e.oy, z: e.oz };
      if (!id) return;
      if (id === 'melee') { const r = e.rays?.[0]; if (r?.foot) start(r.foot === 'sand' || r.foot === 'water' ? `impact.${r.foot}` : `melee.${r.foot}`, { pos: own ? null : r }); return; }
      cancel(e.id);
      const delay = beat(e, t), cycle = TIMING[id].cycle;
      if (own) {
        fired = t + delay;
        start(`${id}.shot`, { delay }); duck(id === 'ar' ? 0.7 : 1, id === 'ar' ? 0.05 : 0.12);
        const c = CASING[id], s = myself?.s;
        if (c) later({ who: null, of: e.id, name: c[0], at: 0, o: { rate: c[2], pan: 0.2 + rnd() * 0.4, gain: (s && !s.ground ? 0.5 : 1) / (1 + (s ? Math.hypot(s.vx, s.vz) : 0) / 12) } }, c[1] + rnd() * 0.1);
      } else { // nah der volle Klang, fern der aus den Gassen, dazwischen überblendet
        const k = clamp((dist(at) - 18) / 32, 0, 1) * Math.PI / 2;
        start(`${id}.shot`, { pos: at, delay, gain: Math.cos(k) }); start(`${id}.far`, { pos: at, delay, gain: Math.sin(k) });
      }
      if (cycle) plan(e.id, id === 'sniper' ? 'sniper.bolt' : 'shotgun.pump', cycle.at + delay);
      if (e.v) launch(e);
      if (!e.rays?.length) return;
      impacts(e, own);
      if (!own && myself?.alive !== false) whizz(e);
    },
    swing(e) { cancel(e.id); const own = mine(e.id), f = find(e.id); if (own || f?.s) start('melee.swing', { pos: own ? null : f.s, up: 1.2, moves: true }); },
    boom(e) {
      if (isSky(e)) return sky(e);
      const key = `${e.id}/${e.n}`, d = dist(e), k = clamp((d - 18) / 32, 0, 1) * Math.PI / 2;
      rockets.get(key)?.loop(0); rockets.delete(key);
      const wet = e.foot === 'water', how = wet ? { dull: 700, rate: 0.8 } : null; // unter Wasser bleibt nur der Druck übrig, dafür spritzt es
      start('boom', { pos: d < 4 ? null : e, gain: Math.cos(k), ...how }); start('boom.far', { pos: e, gain: Math.sin(k), ...how }); // ganz nah umgibt sie einen
      if (wet) start('splash', { pos: e, gain: 1.6, rate: 0.85, delay: 0.03 });
      if (d < 26) duck(1 - d / 40, 0.2, 0.3);
    },
    reload(e) {
      const id = ID[e.slot], T = TIMING[id]?.[e.part ?? 'mag'];
      cancel(e.id); // z. B. Patrone, die nicht mehr hineinkommt
      if (e.part === 'open') tube.delete(e.id);
      for (const k in T) plan(e.id, LOAD[`${id}.${k}`] ?? `${id}.${k}`, T[k] * e.t, e.part === 'shell' ? shell(e) : null);
    },
    inspect(e) { cancel(e.id, 'alles'); plan(e.id, `look.${e.slot}`, 0); },
    switch(e) { cancel(e.id, 'alles'); if (ID[e.slot]) plan(e.id, `${ID[e.slot]}.draw`, 0); },
    dry(e) { plan(e.id, 'gun.dry', 0); },
    hit(e) {
      if (!(mine(e.from) || hero(e.from)) || mine(e.to)) return;
      const t = ctx.currentTime;
      if (t - hitT < 0.012) { if (hitHead || !e.head) return; if (hitVoice && voices.includes(hitVoice)) drop(hitVoice); } // pro Bild ein Ton, Kopf sticht
      hitT = t; hitHead = !!e.head;
      hitVoice = start(e.head ? 'hit.head' : 'hit.body', { delay: gap(t, e.slot), gain: 0.8 + 0.2 * Math.min(1, (e.dmg ?? 0) / 60) });
    },
    hurt(e) {
      const t = ctx.currentTime, f = find(e.from);
      if (!mine(e.to) || t - hurtT < 0.07) return;
      hurtT = t;
      start('hurt', { gain: clamp(0.5 + (e.dmg ?? 20) / 80, 0.5, 1), pan: f?.s && !mine(e.from) ? side(f.s.x, f.s.y + 1.2, f.s.z) * 0.6 : 0 });
    },
    kill(e) {
      const t = ctx.currentTime;
      cancel(e.to, 'alles');
      if (mine(e.to)) { combo = 0; killT = -9; start('die'); duck(1, 0.5, 0.5); return; }
      if (!mine(e.from) && !hero(e.from)) return;
      combo = t - killT < 4 ? combo + 1 : 0; killT = t;
      const delay = gap(t, e.slot) + 0.05;
      start(e.mult >= 3 ? 'hit.kill3' : e.mult >= 2 ? 'hit.kill2' : 'hit.kill', { delay, rate: semi(PENTA[Math.min(combo, 7)]) }); // je mehr Schwung, desto voller
      cheerT = Math.max(cheerT, t + delay + 0.2);
    },
    move(e) {
      const own = mine(e.id), at = own ? null : { x: e.x, y: e.y + 0.3, z: e.z }, ground = foot(e.foot), v = +e.v || 0, track = tracks.get(e.id);
      const go = (name, o) => start(name, { pos: at, ...o }), hop = (n) => { if (own) { const rate = semi(PENTA[n <= 9 ? Math.max(0, n - 1) : 7 + n % 2]); start('perfect', { rate, gain: rate ** 0.25 }); } };
      if (track && e.what !== 'hookNo') track.way = 0;
      switch (e.what) {
        case 'jump': go('jump'); break;
        case 'perfect': go('jump', { gain: 0.7 }); hop(v); break;
        case 'skim': go('skim', { rate: 1 + 0.03 * Math.min(v, 6) }); if (v) hop(v); break; // v = 0: kein perfekter Absprung
        case 'surf': go('surf.start'); break;
        case 'surfEnd': { // die Schleife blendet von selbst aus. Wer über die Kante hinausschießt, dem flattert dazu die Jacke
          const s = (own ? myself ?? my() : find(e.id))?.s;
          if (v > 0.35 && s && !s.ground && s.time - s.jumpWallT > 0.15) go('jump', { gain: 0.45 }); break;
        }
        case 'land':
          if (v < 2.5) { go(`step.${ground}`, { gain: 0.8 }); break; }
          go(`land.${ground}`, { gain: clamp(0.3 + v / 16, 0.3, 1) }); if (v > 15) go('land.hard', { gain: clamp((v - 8) / 24, 0.3, 0.7) }); break;
        case 'slide': go('slide.start', { gain: 0.6 + Math.min(0.4, v / 9) }); break;
        case 'walljump': go('walljump'); break;
        case 'wallrun': go('wallrun.start', { pan: -v * 0.35 }); break;
        case 'hook': { // die Winde bei mir, der Einschlag dort oben kurz darauf
          go('hook.fire'); if (!Number.isFinite(e.v?.x)) break;
          start('hook.hit', { pos: e.v, gain: own ? 1.8 : 1, delay: Math.min(0.12, dist(e.v) / 260) }); break;
        }
        case 'unhook': go('hook.off'); break;
        case 'hookMiss': go('hook.miss'); break;
        case 'hookNo': if (own) start('hook.no', { gain: 1.4 }); break;
        case 'mantle': go('mantle'); break;
        case 'pad': go('pad', { gain: 0.65 }); break;
      }
    },
    splash(e) {
      if (e.id == null) wet(e); // das Eilpaket
      else if (sea) start('splash', { pos: mine(e.id) ? null : e }); // sonst fällt man ins Bodenlose, und das ist still
    },
    spawn(e) { if (mine(e.id)) entry = start('spawn', { delay: 0.004 }); }, // einen Wimpernschlag später, dann kann ein Sturz ihn noch ersetzen
    // Eilpaket: Wer es trägt, hat den Wecker im Nacken, alle anderen hören ihn von dort. n = 2 heißt tick und tack im Wechsel
    parcel(e) {
      const own = mine(e.id), go = (name, o) => start(`parcel.${name}`, { pos: own ? null : e, ...o });
      if (e.what === 'tick') go(e.left <= 5 ? 'hot' : 'tick');
      else if (e.what === 'wet') wet(e);
      else if (e.what === 'gone') go('lose', { gain: 0.7 }); // keiner wollte es
      else if (e.what === 'deliver') { if (!replayed(e)) { go('deliver'); if (own) cheer('parcel.mine', 0.5, { delay: 0.12 }); } }
      else if (e.what === 'burst') { go('burst'); const d = own ? 0 : dist(e); if (d < 26) duck(0.8 * (1 - d / 40), 0.15, 0.3); }
      else go(e.what);
    },
    // Heiße Kartoffel: Der Docht zischt bei jedem Träger mit (fuse), das Ticken klettert mit der Hitze die Tonleiter hoch. Den Knall selbst macht boom
    potato(e) {
      const own = mine(e.to), pos = own ? null : e, left = clamp(Number.isFinite(e.left) ? e.left : 1, 0, 1), told = !replayed(e);
      need('potato');
      if (e.what === 'boom') { hot.delete(e.to); start('potato.boom', { pos }); return; }
      if (e.what === 'tick') start(left < 0.33 ? 'potato.hot' : 'potato.tick', { pos, rate: semi(PENTA[Math.min(4, Math.floor((1 - left) * 5))]) });
      else if (e.what === 'get') start('potato.light', { pos });
      else if (e.what === 'pass') { hot.delete(e.from); start('potato.pass', { pos }); if (told && mine(e.from)) start('potato.free'); }
      else return;
      if (told && own && e.what !== 'tick') start('potato.mine');
      const h = hot.get(e.to); if (h) { h.left = left; h.quiet = 0; } else if (e.to != null) hot.set(e.to, { left, quiet: 0 });
    },
    // Scheibenjagd, nur für mich: Fünf Treffer sind eine Tonleiter, danach fängt sie von vorn an. next ruft von dort, wo es weitergeht
    target(e) {
      if (replayed(e)) return;
      need('target');
      if (e.what === 'hit') {
        start('target.hit', { rate: semi(PENTA[Math.max(0, (e.n - 1) % 5) || 0]) });
        if (e.bull) start('target.bull');
        if (e.air) start('target.air', { delay: 0.022 }); // der Anschlag bleibt frei
        if (e.n % 5 === 0 && e.n < e.of) start('target.split', { delay: 0.12 });
      } else if (e.what === 'next') start('target.next', { pos: e, delay: 0.2 });
      else if (e.what === 'done') { if (e.medal) start(`target.${e.medal}`, { delay: 0.15 }); if (e.record) start('target.record', { delay: 0.6 }); }
    },
    ladder(e) {
      if (!mine(e.id) || replayed(e)) return;
      if (!e.up) cheer('ladder.down', 0.2); else if (e.step >= e.of) cheer('ladder.last', 0.6); else cheer('ladder.up', 0.35, { rate: semi([0, 2, 7][clamp(e.step - 2, 0, 2)]) }); // D, E, A: So bleiben auch Quinten im Rezept in der Tonleiter
    },
    deed(e) { if (!replayed(e)) { owed++; owedT = ctx.currentTime; } }, // Der Zettel fällt erst gleich auf den Schirm und meldet sich dann mit ui stamp
    flow(e) {
      const t = ctx.currentTime;
      if (!mine(e.id) || replayed(e)) return;
      if (e.up) cheer(`flow.${e.level}`, 0.3); else if (myself?.alive !== false && t - slackT > 4) { slackT = t; start('flow.down'); } // im Tod ist er sowieso weg
    },
    radar(e) { const own = mine(e.id); start('radar', own ? { pan: side(e.x, e.y, e.z) * 0.6 } : { pos: e }); },
    // Parcours, nur für mich. Zu langsam und gestürzt kommen im selben Augenblick, der Sturz ersetzt den Klang vom Einstieg
    course(e) {
      const t = ctx.currentTime;
      if (replayed(e)) return;
      if ((e.what === 'fall' || e.what === 'restart') && entry && voices.includes(entry)) drop(entry);
      if (e.what === 'slow') slowT = t; else if (e.what === 'fall' && t - slowT < 0.3) return;
      start(`course.${e.what === 'finish' && e.record ? 'record' : e.what}`);
    },
    bird(e) { // ein Klecks trifft mich mitten auf den Kopf. Bei einem Knall fliegt der ganze Schwarm auf, vier davon reichen
      const t = ctx.currentTime;
      if (e.what === 'splat') return void start('bird.splat');
      if (e.what === 'flee') { if (t - flockT > 0.2) { flockT = t; flock = 0; } if (flock++ > 3) return; }
      start(`bird.${e.what}`, { pos: e, delay: e.what === 'flee' ? rnd() * 0.12 : 0 });
    },
    sticker(e) { // Was klebt darunter? Ein kurzer Strahl von vorn in die Wand
      const ok = Number.isFinite(e.x + e.y + e.z + e.nx + e.ny + e.nz), f = ok && W?.ray(e.x + e.nx * 0.2, e.y + e.ny * 0.2, e.z + e.nz * 0.2, -e.nx, -e.ny, -e.nz, 0.5).brush?.foot, own = mine(e.id);
      start(`sticker.${f === 'wood' ? 'wood' : f === 'stone' || f === 'sand' ? 'stone' : 'metal'}`, own ? { pan: ok ? side(e.x, e.y, e.z) * 0.5 : 0 } : { pos: e });
    },
    ui(e) {
      if (e.what !== 'count' && e.what !== 'license') stamped = true; // die beiden schickt auch der Hauptcode, alles andere heißt: Das Menü läuft und meldet seine Stempel selbst, egal wie lange sie anstehen
      if (e.what === 'stamp' && owed) { owed--; start('deed'); } else start(`ui.${e.what}`, { delay: e.what === 'license' ? 1.85 : 0 }); // so lange dauert es, bis der Stempel auf den Führerschein fällt (js/coach.js, index.html)
    },
    sky: rocket, year,
    match(e) { // im Menü spielen die Bots unter sich, da läutet niemand
      over = e.phase === 'end'; left = +e.left || 0; mark = null; beats.clear(); tube.clear(); strike(); cool();
      if (!over) owed = 0;
      for (const r of rockets.values()) r.loop(0);
      rockets.clear();
      if (over) { if (scene !== 'menu') { start('match.end'); need('sky'); } } // gleich steigt das Feuerwerk
      else if (me === undefined ? myself : my()) { enter('spiel'); start('match.start'); }
    },
  };

  /* ----------------------------------------------------- Schritte, Schleifen */
  const tracks = new Map(), ride = { wind: createLoop('wind.loop', { soft: 0.15 }), stone: createLoop('slide.stone'), metal: createLoop('slide.metal'), surf: createLoop('surf.loop'), wall: createLoop('wallrun.loop'), hook: createLoop('hook.loop'), fuse: createLoop('potato.fuse', { soft: 0.1 }) };
  // Surfen zählt erst nach kurzem Halt. move.js kennt nur die Schräge, nicht das Material: dafür schauen wir einmal senkrecht hinein.
  const surfing = (s) => s.surf > M.surfMin, slope = (s) => W?.ray(s.x, s.y + 0.5, s.z, -s.surfX, -s.surfY, -s.surfZ, 2).brush?.foot ?? s.brush?.foot;
  const surfRate = (v, metal) => (metal ? 1 : 0.86) + v / 110; // auf Blech heller
  // Meine Schleifen. v = Tempo in m/s, how = 'slide' oder 'surf'
  function glide(v, how, run, hook, ground = 'stone') {
    const metal = ground === 'metal', surf = how === 'surf' ? clamp(v / 22, 0.4, 1) : 0, k = surf ? surf * 0.25 : how ? clamp(v / 15, 0.35, 1) * 0.6 : 0;
    ride.wind(v > 12 ? Math.min(1, ((v - 12) / 20) ** 1.1 + 0.04) : 0, 0.85 + clamp((v - 12) / 45, 0, 0.6));
    ride.surf(surf, surfRate(v, metal)); ride.stone(metal ? 0 : k, 0.8 + v / 70); ride.metal(metal ? k : 0, 0.8 + v / 70); // beim Surfen hört man darunter noch das Material
    ride.wall(run ? clamp(v / 14, 0.4, 1) : 0, 0.8 + v / 60, -(run?.side ?? 0) * 0.35);
    ride.hook(hook ? 0.6 + clamp(v / 60, 0, 0.4) : 0, 0.85 + v / 80);
  }
  // Der Docht der Kartoffel, mit der Hitze lauter und schneller. Ohne Ticken geht er aus: Dann ist ihr Träger verschwunden
  const hot = new Map(); // Träger -> { left, quiet }: Es können zwei zugleich unterwegs sein
  function hiss(id, k, alive, dt) { // wie laut zischt er bei dieser Figur?
    const h = hot.get(id);
    if (!h) return 0;
    if (!alive || (h.quiet += k?.halt ? 0 : dt * tempo) > 1.6) { hot.delete(id); return 0; }
    return k?.halt ? 0 : 1 - 0.45 * h.left;
  }
  function cool() { hot.clear(); ride.fuse(0); for (const k of tracks.values()) k.fuse?.(0); }
  const hasty = (k) => 0.75 + 0.45 * k; // Tempo zu dieser Lautstärke: 1 bis 1,2
  function walk(f, isMe, dt, t) {
    const s = f.s ?? f.view;
    if (!s || !Number.isFinite(s.x + s.y + s.z)) return;
    let k = tracks.get(f.id);
    if (!k) { k = { x: s.x, y: s.y, z: s.z, way: 0, foot: 1, vs: 0, calm: 0, still: 0, ads: 0, t, slide: null, surf: null, at: null, feel: 0, mat: null,
      clock: t, ran: t, time: NaN, base: t - (s.time || 0), pace: 1, next: 1, runs: false, halt: false, film: false, fuse: null }; tracks.set(f.id, k); }
    run(k, f, +s.time, dt, t);
    const dy = s.y - k.y, way = Math.hypot(s.x - k.x, s.z - k.z), jumped = way + Math.abs(dy) > 2 + 60 * dt;
    k.x = s.x; k.y = s.y; k.z = s.z; k.t = t;
    const v = Math.hypot(s.vx ?? 0, s.vz ?? 0) || way / dt, vy = f.kind === 'net' ? dy / dt : s.vy ?? 0, dead = f.alive === false;
    k.still = way === 0 && v > 1 ? k.still + dt : 0;
    if (isMe) {
      const a = f.ads ?? 0, stop = dead || k.still > 0.1; // Pause: Tempo steht da, aber nichts bewegt sich
      if (a > 0.1 && k.ads <= 0.1) { cancel(f.id, 'look'); start('gun.ads'); }
      if (a > 0.9 && k.ads <= 0.9 && WEAPONS[f.slot]?.scope) start('scope.in');
      k.ads = a;
      if (!surfing(s)) { k.feel = 0; k.mat = s.brush?.foot; } else if (t >= k.feel) { k.feel = t + 0.2; k.mat = slope(s); }
      glide(stop ? 0 : Math.hypot(v, vy * 0.7), stop ? null : surfing(s) ? 'surf' : s.sliding ? 'slide' : null, stop ? null : s.run, !stop && s.hook, k.mat);
    }
    // Netz-Kämpfer melden den Boden vielleicht nicht. In der Luft fällt vy stetig, am Boden bleibt es gleich, auch auf Rampen.
    k.vs += (vy - k.vs) * (1 - Math.exp(-12 * dt));
    k.calm = Math.abs(vy - k.vs) < 1 ? k.calm + dt : 0;
    const grounded = s.ground || (f.kind === 'net' && k.calm > 0.06), wall = !!s.run, surf = surfing(s), slide = s.sliding || (s.h < 1.5 && v > 6), d = isMe ? 0 : dist(s, 1);
    if (!isMe) {
      const near = d < 22 && !dead && k.still < 0.1, a = near && slide && grounded && !surf, b = near && surf, c = hiss(f.id, k, !dead, dt);
      if (a || b || c) { k.at ??= { x: 0, y: 0, z: 0 }; k.at.x = s.x; k.at.y = s.y; k.at.z = s.z; }
      if (a) (k.slide ??= createLoop('slide.stone', { pos: k.at, up: 0.2 }))(0.8, 0.8 + v / 70); else k.slide?.(0);
      if (b) (k.surf ??= createLoop('surf.loop', { pos: k.at, up: 0.2 }))(0.9, surfRate(v, true)); else k.surf?.(0);
      if (c) (k.fuse ??= createLoop('potato.fuse', { pos: k.at, up: 1.1, soft: 0.1 }))(c, hasty(c)); else k.fuse?.(0);
    }
    if (dead || jumped) { k.way = 0; return; }
    if (!(grounded || wall) || slide || surf) return;
    if (v < 1) { k.way = 1.4; return; } // der erste Schritt kommt gleich beim Loslaufen
    k.way += way;
    const stride = wall ? 1.5 + v * 0.03 : 2.3 + Math.max(0, v - 9.6) * 0.1;
    if (k.way < stride) return;
    k.way = Math.min(k.way - stride, stride * 0.5); k.foot = -k.foot;
    if (d > 28) return;
    const gain = (0.5 + 0.5 * Math.min(1, v / 9.6)) * (s.h < 1.5 ? 0.5 : 1) * (0.88 + rnd() * 0.24);
    start(`step.${foot(wall ? s.wall?.brush?.foot ?? 'metal' : s.brush?.foot)}`, isMe ? { gain, pan: wall ? -s.run.side * 0.3 : k.foot * 0.1 } : { gain, pos: { x: s.x, y: s.y, z: s.z }, up: 0.4 });
  }

  // Klangbild der Karte (places.js): eine Schleife, dazu ab und zu etwas in der Ferne. Fehlt die Datei, klingt es überall nach Hafen
  const HOME = { loop: 'amb.harbour', far: [{ name: 'amb.gull', every: [7, 22], r: [20, 60], y: [10, 26] }, { name: 'amb.creak', every: [16, 45], r: [18, 40], y: [4, 13] }, { name: 'amb.horn', every: [45, 120], r: [90, 160], y: [3, 8] }] };
  const span = (a, or) => (Array.isArray(a) && Number.isFinite(a[0] + a[1]) ? a : or), between = ([a, b]) => a + (b - a) * rnd();
  let here = null, bed = null, bedName = '', far = [], hush = 0, sea = true; // sea: Die Karte hat Wasser, in das man fallen kann
  function settle(map) {
    const P = (map && (places?.[map.id] ?? places?.['*'])) || HOME, stock = () => [bedName, ...far.map((a) => a.name), ...spots.map((o) => o.name), ...calls.map((o) => o.name)], old = stock();
    sea = !map || !!map.water;
    calm(); strike(); cool();
    for (const shelf of ['parcel', 'potato', 'target', 'ladder', 'sky', 'course']) close(shelf); // neue Karte, neues Spiel: Was die Spielart braucht, zeigt sich gleich
    if (map?.course) need('course');
    for (const c of seats) if (c.v) quit(c, ctx.currentTime);
    const all = readSpots(map, P.spots); spots = all.filter((o) => !o.every); calls = all.filter((o) => o.every); glance = 0;
    if (P !== here) {
      here = P;
      if (P.loop !== bedName) { bed?.(0); bedName = P.loop; bed = P.loop ? createLoop(P.loop, { soft: 0.9 }) : null; } // die alte klingt noch, während die neue kommt
      far = (Array.isArray(P.far) ? P.far : []).filter((a) => a?.name).map((a) => ({ name: a.name, gain: a.gain ?? 1, every: span(a.every, [15, 45]), r: span(a.r, [20, 60]), y: span(a.y, [4, 20]), next: 0 }));
    }
    const now = stock();
    for (const n of old) if (!now.includes(n)) close(n); // was hier nicht vorkommt, belegt keinen Speicher
    for (const n of now) if (n) need(n);
  }

  /* ------------------------------------------------------- Klänge an Orten */
  // map.sounds stehen fest, map.env.movers fahren und haben oft mehrere Kopien. Alle 0,2 s werden die lautesten acht ausgesucht, von jedem Mover höchstens zwei Kopien.
  // Nur die haben eine Quelle. Sie stehen nicht in voices, damit ein summendes Schild nie einem Gegner die genaue Ortung wegnimmt
  const SEATS = 8, seat = () => ({ o: null, i: 0, v: null, x: 0, y: 0, z: 0, away: 0, hid: 0, q: 0, look: 0, exact: false, keep: false });
  const seats = Array.from({ length: SEATS }, seat), best = Array.from({ length: SEATS }, () => ({ o: null, i: 0, w: 0 }));
  let spots = [], calls = [], glance = 0; // calls: mit every, also kein Dauerklang
  const number = (x, or) => (Number.isFinite(x) ? x : or);
  function readSpots(map, own) { // own: die Orte aus places.js, für Karten, die selbst keine mitbringen
    const l = [], add = (name, gain, more) => { if (typeof name === 'string' && name && !(gain <= 0)) l.push({ name, gain: clamp(number(gain, 1), 0, 4), x: 0, y: 0, z: 0, ride: null, ...more }); };
    for (const e of [map?.sounds, own].find(Array.isArray) ?? []) if (Array.isArray(e?.at) && Number.isFinite(e.at[0] + e.at[1] + e.at[2])) add(e.name, e.gain, { x: e.at[0], y: e.at[1], z: e.at[2], every: span(e.every, null), next: 0 });
    for (const m of Array.isArray(map?.env?.movers) ? map.env.movers : []) if (m?.sound) add(m.sound, m.gain, { ride: m }); // wo er gerade ist, schreibt modules/maps/env.js jedes Bild nach m.at
    return l;
  }
  // Wo ist Kopie i jetzt? null = gerade nicht da
  const whereIs = (o, i) => { const p = o.ride ? o.ride.at?.[i] : o; return p && p.on !== false && Number.isFinite(p.x + p.y + p.z) ? p : null; };
  const nature = (S) => (S.kind.bus === 'orte' ? S.kind : SPOT); // was keine eigene Zeile in KINDS hat, trägt 30 m weit
  function weigh(o, i) { // wie laut wäre er hier?
    const p = whereIs(o, i), S = p && sounds.get(o.name);
    if (!S?.buf[0]) return 0;
    let w = S.gain * o.gain * nature(S).loud * fall(nature(S), Math.hypot(p.x - ear.x, p.y - ear.y, p.z - ear.z));
    for (const c of seats) if (c.v && c.o === o && c.i === i) w *= 1.3; // wer schon klingt, bleibt im Zweifel
    return w;
  }
  function offer(o, i, w) {
    if (!(w > 0.002) || w <= best[SEATS - 1].w) return;
    let k = SEATS - 1; const last = best[k];
    for (; k > 0 && best[k - 1].w < w; k--) best[k] = best[k - 1];
    best[k] = last; last.o = o; last.i = i; last.w = w;
  }
  function choose(t) {
    for (const b of best) { b.o = null; b.w = 0; }
    for (const o of spots) {
      if (!o.ride) { offer(o, 0, weigh(o, 0)); continue; }
      let a = 0, b = 0, ia = -1, ib = -1; // die zwei lautesten Kopien
      for (let i = 0, n = o.ride.at?.length ?? 0; i < n; i++) { const w = weigh(o, i); if (w > a) { b = a; ib = ia; a = w; ia = i; } else if (w > b) { b = w; ib = i; } }
      if (ia >= 0) offer(o, ia, a); if (ib >= 0) offer(o, ib, b);
    }
    for (const c of seats) { c.keep = false; if (c.v) for (const b of best) if (b.o === c.o && b.i === c.i) { c.keep = true; b.o = null; } if (c.v && !c.keep) quit(c, t); }
    for (const b of best) if (b.o) for (const c of seats) if (!c.v) { sit(c, b.o, b.i, t); break; }
  }
  function sit(c, o, i, t) {
    const S = sounds.get(o.name), b = sample(S, 0), K = nature(S), p = whereIs(o, i);
    c.o = o; c.i = i; c.x = p.x; c.y = p.y; c.z = p.z; c.away = 0; c.look = 0; c.exact = K.near && !!ctx.createPanner; c.q = c.hid = behind(p);
    c.v = wire(S, b, { K, level: 0, hz: 19000, wet: K.wet, pos: c, loop: true, exact: c.exact });
    c.v.src.start(t, rnd() * b.duration * 0.9); // sonst liefen zwei gleiche Schilder im Gleichschritt
  }
  function quit(c, t) { const v = c.v; c.v = null; c.o = null; v.gain.cancelScheduledValues(t); v.gain.setTargetAtTime(0, t, 0.12); v.src.stop(t + 0.8); }
  // Steht etwas dazwischen? Die Klänge sitzen in Wänden und Schildern, deshalb wird ein Stück davor gefragt
  function behind(p) { const dx = ear.x - p.x, dy = ear.y - p.y, dz = ear.z - p.z, d = Math.hypot(dx, dy, dz), k = Math.min(0.6, d * 0.5) / (d || 1); return d > 1.5 ? +hiddenAt(p.x + dx * k, p.y + dy * k, p.z + dz * k) : 0; }
  function hum(dt, t) {
    if ((glance -= dt) <= 0) { glance = 0.2; choose(t); }
    for (const c of seats) {
      if (!c.v) continue;
      const p = whereIs(c.o, c.i), v = c.v, K = v.kind;
      if (!p) { quit(c, t); continue; }
      const dx = p.x - ear.x, dy = p.y - ear.y, dz = p.z - ear.z, d = Math.hypot(dx, dy, dz), mx = p.x - c.x, my = p.y - c.y, mz = p.z - c.z, way = Math.hypot(mx, my, mz);
      if (c.o.ride) { // was wegfährt, klingt tiefer, was kommt, höher. Ein Sprung ans andere Ende der Strecke ist keine Fahrt
        c.away += ((way < 5 ? clamp((mx * dx + my * dy + mz * dz) / (d || 1) / dt, -60, 60) : c.away) - c.away) * (1 - Math.exp(-8 * dt));
        const r = SPEED / (SPEED + c.away); if (Math.abs(r - v.rate) > 0.003) { v.rate = r; v.src.playbackRate.setTargetAtTime(r, t, 0.04); }
      }
      c.x = p.x; c.y = p.y; c.z = p.z;
      if ((c.look -= dt) <= 0) { c.look = 0.2; c.hid = behind(p); }
      c.q += (c.hid - c.q) * (1 - Math.exp(-dt / 0.12));
      const S = sounds.get(c.o.name), base = S.gain * c.o.gain * K.loud * (c.exact ? EXACT : 1), g = base * fall(K, d) * (1 - 0.45 * c.q), hz = 19000 / (1 + (d / K.air) ** 1.6) * 0.09 ** c.q;
      if (Math.abs(g - v.level) > 0.02 * base) { v.level = g; v.gain.setTargetAtTime(g, t, 0.05); }
      if (Math.abs(hz - v.hz) > 0.04 * v.hz) { v.hz = hz; v.tone.setTargetAtTime(hz, t, 0.05); }
      if (v.exact) { if (way) spot(v.exact, c.x, c.y, c.z); } else if (v.flat) { const q = side(c.x, c.y, c.z); if (Math.abs(q - v.pan) > 0.02) { v.pan = q; v.flat.setTargetAtTime(q, t, 0.02); } }
    }
  }

  // Die Katze am Fenster meldet sich nur, wenn ich in Hörweite bin, und dann bald: Wer vorbeiläuft, soll sie hören. every zählt ab dem letzten Mal
  function chime(t) {
    for (const o of calls) {
      if (!o.next) o.next = t + 2 + rnd() * 2;
      if (t < o.next) continue;
      const S = sounds.get(o.name); o.next = t + 0.25;
      if (S?.buf[0] && fall(nature(S), dist(o, 0)) > 0.08 && start(o.name, { pos: o, gain: o.gain, as: nature(S) })) o.next = t + between(o.every);
    }
  }

  let last = -9, fresh = -9;
  function frame(step) {
    const t = ctx.currentTime, dt = clamp(t - last, 0, 0.1);
    last = t;
    dwell(step, t);
    for (const v of voices) if (v.pos && (v.flat || v.moves)) trail(v, t);
    fly(dt);
    bed?.(here.gain ?? 1);
    if (spots.length) hum(step, t);
    if (calls.length) chime(t);
    if (twelve !== null) feast(t);
    for (const a of far) {
      if (!a.next) a.next = t + between(a.every) * 0.5;
      if (t < a.next) continue;
      if (t < hush) { a.next = hush + rnd() * 4; continue; } // eins nach dem anderen: Nach etwas Seltenem ist kurz Ruhe
      a.next = t + between(a.every); hush = t + Math.min(10, a.every[0] * 0.2);
      const w = rnd() * Math.PI * 2, r = between(a.r);
      start(a.name, { pos: { x: ear.x + Math.cos(w) * r, y: between(a.y), z: ear.z + Math.sin(w) * r }, gain: a.gain * (0.5 + rnd() * 0.5) });
    }
  }
  function place(x, y, z, yaw = 0, pitch = 0) {
    if (!Number.isFinite(x + y + z + yaw + pitch)) return;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch), l = ctx?.listener;
    ear.x = x; ear.y = y; ear.z = z; ear.rx = cy; ear.rz = -sy;
    if (!l) return;
    if (l.positionX) {
      l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z;
      l.forwardX.value = -sy * cp; l.forwardY.value = sp; l.forwardZ.value = -cy * cp;
      l.upX.value = sy * sp; l.upY.value = cp; l.upZ.value = cy * sp;
    } else { l.setPosition(x, y, z); l.setOrientation(-sy * cp, sp, -cy * cp, sy * sp, cp, cy * sp); }
  }

  // Ein Bild weiter: wer ist wo, wie schnell läuft die Zeit, was macht jeder, dann Musik und Ansage
  function turn(dt, m, match) {
    const t = ctx.currentTime, s = m?.s, p = m?.view ?? s;
    if (!ear.given && p && m.alive !== false) place(p.x, p.y + (p.eye ?? (s?.h < 1.5 ? 0.86 : 1.62)), p.z, m.yaw, m.pitch);
    ear.given = false;
    dt = clamp(dt || 0.016, 0.001, 0.2);
    if (match) over = match.phase === 'end'; // die Meldung zum Rundenwechsel kann im Hintergrund verloren gehen
    if (fit.length) furnish(fit.shift()); else if (raw.length) bite(); // Räume zuerst: Ein Musikstück braucht über 20 Bilder, so lange soll es drinnen nicht trocken klingen
    if (owed && !stamped && t - owedT > 0.7) { owed = 0; start('deed'); } // das Menü zeigt keine Zettel
    if (m?.parcels !== undefined) need('parcel');
    if (m?.step !== undefined) need('ladder');
    else if (!m?.course && m?.allow?.length === 1 && m.allow[0] === 4) need('potato', true); // nur die Rohrzange, und das weder als letzte Sprosse der Leiter noch in der Fahrschule
    if (m?.course && map && !map.course) need('target', true);
    if (m?.course && map?.salute) need('sky'); // Neujahrslauf: Im Ziel steigen Raketen, die erste schon nach 0,3 s
    enter(stage(m)); slow(flow(dt), t);
    let seen = false;
    for (const f of list) { const isMe = f === m; seen ||= isMe; walk(f, isMe, dt, t); }
    if (s && !seen) walk(m, true, dt, t); else if (!m) glide(0, null, null, false);
    const c = m ? hiss(m.id, tracks.get(m.id), m.alive !== false, dt) : 0; ride.fuse(c, hasty(c));
    for (const [id, k] of tracks) if (k.t !== t) { // gerade nicht im Bild
      stand(k, id, t);
      if (t - k.t > 0.3) { k.slide?.(0); k.surf?.(0); k.fuse?.(0); }
      if (t - k.t > 2 && (m || list.length)) { tracks.delete(id); strike((q) => q.of === id); } // ist gar niemand da, ist Pause
    }
    if (queue.length) serve(dt, t);
    frame(dt);
    // Die Restzeit steht in match. Fehlt es, läuft sie mit der Uhr des Kämpfers, die in der Pause stehen bleibt
    if (left && s) mark ??= s.time;
    state.left = match ? (match.timed === false ? 0 : match.left) : mark === null ? left : Math.max(0, left - (s?.time ?? mark) + mark);
    state.me = m; state.fighters = list; state.alive = m?.alive !== false; state.hp = m?.hp ?? 100; state.kills = m?.kills ?? 0; state.chain = s?.chain ?? 0;
    state.speed = s && !(tracks.get(m.id)?.still > 0.1) ? Math.hypot(s.vx, s.vz) : 0;
    speak(dt, t); music(dt, t);
  }

  const off = able && bus ? [...Object.entries(on).map(([type, fn]) => bus.on(type, (e) => { if (e && live()) fn(e); })), bus.on('*', (e, type) => { if (e) tell(type, e); })] : [];
  if (able) {
    globalThis.document?.addEventListener?.('visibilitychange', wake);
    for (const type of ['pointerdown', 'keydown']) globalThis.addEventListener?.(type, unlock, { capture: true, once: true }); // schon das Menü soll klingen
    if (recipes || typeof Worker === 'undefined') local(); else hire();
  }
  settle(null);
  if (able && !places && !recipes) import('./places.js').then((m) => { places = m.PLACES ?? null; settle(map); }, () => {}); // noch keine Klangbilder: Hafen

  return {
    unlock, setVolume, voices,
    get context() { return out ? ctx : null; }, // für modules/music, null vor dem ersten Klick und nach dispose
    get music() { return out ? tune : null; },
    get mix() { return out?.mix ?? null; }, // alles zusammen, noch vor der Gesamtlautstärke, für die Aufnahme in js/clip.js
    get ready() { return able ? (total ? done / total * (all ? 1 : 0.99) : 0) : 1; }, // Anteil aller bestellten Klänge, die schon gerechnet sind
    get scene() { return scene; },
    has: (name) => !!sounds.get(name)?.buf.some(Boolean),
    play(name, o) { start(name, o); },
    forget() { strike(); cool(); }, // alles streichen, was noch auf seinen Einsatz wartet (Nachladen, Repetieren, Hülsen), und der Docht geht aus. Was schon klingt, steht in voices
    load(name) { const S = get(name); if (S && !S.buf.some(Boolean)) hurry(S); }, // auf Vorrat rechnen, ohne dass es klingt
    listener(x, y, z, yaw, pitch) { ear.given = true; place(x, y, z, yaw, pitch); },
    // Einmal pro Bild. m = ich, null im Menü und in der Wiederholung, fighters = alle, die gerade im Bild sind (auch die der Wiederholung),
    // match = { left, timed } wenn vorhanden. Ohne listener() davor höre ich mit den Ohren von m.
    update(dt, m = my(), fighters = list, match = null) {
      myself = m; list = fighters;
      if (live()) { fresh = ctx.currentTime; turn(dt, m, match); }
    },
    // Alte Schnittstelle: Wer update() nicht ruft, hört wenigstens sich selbst, die Musik und die Ansage
    loops() {
      if (!live() || ctx.currentTime - fresh < 0.5) return;
      const m = my() ?? null;
      list = m ? [m] : []; turn(ctx.currentTime - last, m, null);
    },
    setTime(k = 1) { given = k > 0 ? Math.min(k, 1) : 1; givenT = ctx?.currentTime ?? -9; }, // Zeitlupe von außen, in jedem Bild sagen: 0,2 s nach dem letzten Mal läuft die Welt wieder normal. 1 = selbst ableiten
    setWorld({ world, map: m } = {}) { W = world ?? null; map = m ?? null; sense.set({ world: W, map }); equip(); settle(map); }, // damit Wände Klänge schlucken, Surfen weiß, worauf, es drinnen hallt und jede Karte klingt, wie sie aussieht
    prepare, settled,
    // Raum von Hand: t60 = Nachhallzeit in s, wet = Anteil Hall (0..0,8). Ohne Zahl wird wieder selbst erkannt
    echo(t60 = null, wet = 0.45) { forced = Number.isFinite(t60) && t60 > 0 ? fixed(t60, wet) : null; equip(); },
    get room() { const R = forced ?? sense.now, on = R.k > 0; shown.t60 = on ? R.t60 : 0; shown.wet = on ? R.wet : 0; shown.k = R.k; return shown; }, // was gerade gilt: t60, wet, k = wie geschlossen (0 draußen, 1 drin)
    dispose() {
      gone = true;
      for (const fn of off) fn();
      for (const w of crew.splice(0)) w.terminate();
      globalThis.document?.removeEventListener?.('visibilitychange', wake);
      for (const type of ['pointerdown', 'keydown']) globalThis.removeEventListener?.(type, unlock, { capture: true });
      for (const v of voices.splice(0)) free(v);
      strike(); cool();
      for (const c of seats) if (c.v) { free(c.v); c.v = null; }
      if (out && !context) ctx.close?.()?.catch?.(() => {});
      out = null;
    },
  };
}
