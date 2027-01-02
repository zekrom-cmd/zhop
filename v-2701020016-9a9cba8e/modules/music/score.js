// Das Stück: Takt, Akkorde, Melodien und wer wann spielt. Reine Daten und Rechnung, ohne Klang und ohne Web Audio.
// Gerechnet wird in Sechzehnteln (Schritten). Ein Fach (slot) sind zwei Takte = 32 Schritte, ein Teil (part) sind acht Fächer = 22 Sekunden.
// Tonart ist E-Dorisch, das sind dieselben Töne wie D-Dur, in dem alle Spielklänge stehen.
export const BPM = 174, BEAT = 60 / BPM, STEP = BEAT / 4, BAR = BEAT * 4, SLOT = BAR * 2, SLOTS = 8;
// Schritt -> Sekunden. Ungerade Schritte kommen 9 ms später, das schaukelt leicht.
export const at = (s) => s * STEP + (s % 2 === 1 ? 0.009 : 0);

/* ----------------------------------------------------------------- Töne */
const SCALE = [0, 2, 3, 5, 7, 9, 10]; // E-Dorisch ab E
// n Leiterstufen über der Note m, bleibt immer in der Tonart
export function deg(m, n) {
  const k = m - 40, o = Math.floor(k / 12), i = SCALE.indexOf(k - o * 12), j = (i < 0 ? 0 : i) + n;
  return 40 + 12 * (o + Math.floor(j / 7)) + SCALE[((j % 7) + 7) % 7];
}
// bass = Grundton für Horn und Diesel, der Sub liegt eine Oktave tiefer. D-Dur steht auf fis, so geht der Bass in Schritten statt in Sprüngen.
// Summen und Fläche lassen in e-Moll das hohe g weg, denn dort singt die Melodie am Schluss ein langes fis. bells = drei Akkordtöne und zuletzt die Farbe.
export const CHORDS = {
  em: { bass: 40, keys: [59, 64, 67, 71], pad: [52, 55, 59, 64], hum: [52, 59, 64], bells: [76, 79, 83, 78] },
  d: { bass: 42, keys: [57, 62, 66, 69], pad: [50, 57, 62, 66], hum: [50, 57, 66], bells: [74, 78, 81, 76] },
  bm: { bass: 47, keys: [59, 62, 66, 71], pad: [47, 54, 62, 66], hum: [47, 54, 62], bells: [78, 74, 83, 73] },
  g: { bass: 43, keys: [59, 62, 67, 71], pad: [55, 59, 62, 67], hum: [47, 55, 62], bells: [74, 79, 83, 81] },
  a: { bass: 45, keys: [57, 61, 64, 69], pad: [45, 57, 61, 64], hum: [45, 57, 64], bells: [73, 76, 81, 83] },
};

// Steht m einen Halbton neben einem Ton des Akkords? Kurz macht das Laune, lange tut es weh.
export const rubs = (m, c) => CHORDS[c].keys.some((k) => [1, 11].includes(Math.abs(k - m) % 12));
const inside = (m, c) => CHORDS[c].keys.some((k) => (k - m) % 12 === 0), LIED = ['em', 'd', 'em', 'bm', 'g', 'd', 'a', 'em'];

/* ------------------------------------------------------------- Melodien */
// [Schritt, Länge, Note, Stärke, Verzierung], je Fach eine Zeile. In den Lücken am Ende jedes zweiten Fachs antwortet das Nebelhorn.
export const THEME = [
  [[0, 5.6, 64, 0.9], [6, 5.6, 71, 1], [12, 3.6, 73, 1, 'mo'], [16, 3.8, 71, 0.85], [20, 2, 69, 0.75], [22, 2, 67, 0.7], [24, 3.8, 69, 0.85], [28, 4, 71, 0.95]],
  [[32, 5.6, 69, 1], [38, 5.6, 66, 0.85], [44, 3.6, 62, 0.8], [48, 2, 64, 0.8], [50, 2, 66, 0.85], [52, 3, 69, 1]],
  [[64, 5.6, 64, 0.9], [70, 5.6, 71, 1], [76, 3.6, 74, 1, 'mo'], [80, 3.8, 73, 0.9], [84, 2, 71, 0.8], [86, 2, 69, 0.75], [88, 3.8, 67, 0.85], [92, 4, 69, 0.9]],
  [[96, 10, 71, 1, 'gl'], [108, 3.6, 66, 0.8], [112, 6.5, 71, 1]],
  [[128, 5.6, 74, 1], [134, 5.6, 71, 0.9], [140, 3.6, 67, 0.8], [144, 3.8, 69, 0.85], [148, 3.8, 71, 0.9], [152, 3.8, 74, 0.95], [156, 4, 76, 1]],
  [[160, 5.6, 78, 1, 'mo'], [166, 5.6, 74, 0.95], [172, 3.6, 69, 0.8], [176, 3.8, 71, 0.9], [180, 2, 69, 0.8], [182, 2.2, 66, 0.75]],
  [[192, 3.8, 64, 0.8], [196, 3.8, 69, 0.85], [200, 3.8, 73, 0.9], [204, 3.8, 76, 1], [208, 5.6, 78, 1, 'tr'], [214, 2, 76, 0.85], [216, 3.8, 73, 0.9], [220, 4, 69, 0.85]],
  [[224, 3.8, 71, 0.95], [228, 2, 69, 0.8], [230, 2, 67, 0.75], [232, 3.8, 66, 0.8], [236, 3.8, 62, 0.8], [240, 7.5, 64, 1, 'vb']],
].flat();
// Zweite Stimme eine Terz tiefer, erst ab der Hälfte: Dann singt der Spieler innerlich schon mit.
// Reibt die Terz am Akkord oder steht sie lange daneben, nimmt sie die Quarte, wie es ein guter zweiter Mann von allein täte.
export const SECOND = THEME.filter(([s]) => s >= 128).map(([s, l, m, v]) => { const c = LIED[s >> 5], t = deg(m, -2); return [s, l, rubs(t, c) || (l > 5 && !inside(t, c)) ? deg(m, -3) : t, v * 0.8]; });
// Läufe für die Rollteile, damit auf der höchsten Stufe immer jemand vorne steht. Je zwei Zeilen ergeben einen Clip.
// Der dritte passt zu G und A am Ende des Teils (vorher stand dort ein langes d gegen das cis im Akkord), der vierte eröffnet jede zweite Runde.
export const RIFF = [
  [[0, 1.6, 76, 1], [2, 1, 74, 0.7], [3, 2.6, 76, 0.9], [6, 1.8, 71, 0.8], [8, 1.8, 74, 0.85], [10, 1, 76, 0.8], [11, 2.7, 79, 1], [14, 1.8, 78, 0.9], [16, 1.8, 76, 0.95], [18, 1, 74, 0.75], [19, 2.7, 71, 0.85], [22, 1.8, 69, 0.8], [24, 4, 71, 1, 'vb']],
  [[52, 1, 67, 0.7], [53, 1, 69, 0.75], [54, 1, 71, 0.8], [55, 1, 74, 0.9], [56, 5, 76, 1, 'tr']],
  [[64, 1.6, 76, 1], [66, 1, 74, 0.7], [67, 2.6, 76, 0.9], [70, 1.8, 79, 0.9], [72, 1.8, 78, 0.85], [74, 1, 76, 0.8], [75, 2.7, 74, 0.9], [78, 1.8, 73, 0.85], [80, 1.8, 71, 0.95], [82, 1, 69, 0.75], [83, 2.7, 71, 0.85], [86, 1.8, 67, 0.8], [88, 4, 64, 1, 'vb']],
  [[96, 2.6, 69, 0.9], [99, 2.6, 74, 0.95], [102, 1.8, 78, 1], [104, 2.6, 76, 0.9], [107, 2.6, 74, 0.85], [110, 1.8, 69, 0.8], [112, 5.6, 74, 1, 'gl']],
  [[128, 1.6, 79, 1], [130, 1, 78, 0.7], [131, 2.6, 79, 0.9], [134, 1.8, 74, 0.8], [136, 1.8, 76, 0.85], [138, 1, 78, 0.8], [139, 2.7, 79, 1], [142, 1.8, 81, 0.9], [144, 1.8, 79, 0.95], [146, 1, 78, 0.75], [147, 2.7, 74, 0.85], [150, 1.8, 71, 0.8], [152, 4, 74, 1, 'vb']],
  [[160, 2.6, 76, 0.9], [163, 2.6, 73, 0.95], [166, 1.8, 69, 0.85], [168, 2.6, 71, 0.9], [171, 2.6, 73, 0.9], [174, 1.8, 76, 0.9], [176, 5.6, 76, 1, 'tr']],
  [[192, 3.6, 71, 1, 'gl'], [196, 1.8, 76, 0.9], [198, 1, 74, 0.7], [199, 2.6, 71, 0.85], [202, 1.8, 69, 0.8], [204, 1.8, 71, 0.85], [206, 1.8, 74, 0.9], [208, 3.6, 76, 1, 'mo'], [212, 1.8, 79, 0.9], [214, 1.8, 78, 0.85], [216, 3.8, 74, 0.9], [220, 3.8, 71, 0.85]],
  [[244, 1.8, 79, 0.9], [246, 1.8, 78, 0.85], [248, 1.8, 76, 0.9], [250, 1, 74, 0.75], [251, 4.6, 71, 1, 'vb']],
].flat();
// Dieselbe Melodie in Dur für die Siegerehrung, vier Fächer: D, G, A, D
export const PODIUM = [
  [0, 5.6, 62, 0.9], [6, 5.6, 69, 1], [12, 3.6, 71, 1, 'mo'], [16, 3.8, 69, 0.85], [20, 2, 67, 0.75], [22, 2, 66, 0.7], [24, 3.8, 67, 0.85], [28, 4, 69, 0.9],
  [32, 5.6, 71, 1], [38, 5.6, 67, 0.85], [44, 3.6, 62, 0.8], [48, 3.8, 64, 0.8], [52, 3.8, 66, 0.85], [56, 6.5, 67, 0.95],
  [64, 5.6, 73, 1], [70, 5.6, 69, 0.85], [76, 3.6, 64, 0.8], [80, 3.8, 66, 0.8], [84, 3.8, 67, 0.85], [88, 3.8, 69, 0.9], [92, 4, 73, 0.95],
  [96, 7.5, 74, 1, 'tr'], [104, 3.8, 69, 0.85], [108, 3.8, 66, 0.8], [112, 11, 62, 1, 'vb'],
];

/* ---------------------------------------------------------------- Bässe */
// [Schritt, Länge, Leiterstufe über dem Grundton, von welcher Stufe er hineinrutscht]
export const BASS = {
  lang: [[0, 7, 0], [10, 5, 0], [16, 7, 0], [26, 5, 0]],
  roll: [[0, 2.6, 0], [3, 2.6, 0], [6, 1.7, 0], [8, 2.6, 0], [11, 2.6, 0], [14, 1.8, -1], [16, 2.6, 0], [19, 2.6, 0], [22, 1.7, 2], [24, 2.6, 0], [27, 2.6, 0], [30, 1.8, 1]],
  // Nebelhorn: Ruf und Antwort, zwei Spielarten für die Rollteile, eine schlichte unter der Melodie, die nur am Ende antwortet
  ruf: [[0, 4.8, 0, -1], [6, 1.5, 0], [8, 1.5, 0], [10, 1.8, 2], [13, 2.5, -1], [18, 1.5, 0], [22, 1.8, 0], [24, 3.6, 3, 4], [29, 2.7, 0, -1]],
  stur: [[0, 1.5, 0], [3, 1.5, 0], [6, 3.6, 2, 1], [11, 1.5, 1], [13, 2.4, 0], [16, 1.5, 0], [19, 1.5, 0], [22, 3.6, 4, 3], [27, 1.5, 3], [29, 2.7, -1]],
  unten: [[0, 2.8, 0, -1], [6, 1.6, 0], [10, 1.6, 0], [16, 2.8, 0], [22, 1.6, 0], [24, 1.9, 0], [27, 3.6, -1, 0]],
  antwort: [[0, 2.8, 0, -1], [6, 1.6, 0], [10, 1.6, 0], [16, 2.8, 0], [23, 7.5, 0, -1]],
  // Für die Abwechslung: wippe ersetzt jede zweite Runde den Ruf, kurz hört vor dem Teilwechsel mitten im Takt auf, halb kommt erst nach einem leeren Takt
  wippe: [[0, 1.8, 0], [3, 1.8, 4, 3], [6, 1.5, 0], [9, 1.5, 3], [11, 4.4, 2, 3], [16, 1.8, 0], [19, 1.8, 4, 3], [22, 1.5, 0], [25, 1.5, 1], [27, 4.4, -1, 0]],
  kurz: [[0, 1.5, 0], [3, 1.5, 0], [6, 3.6, 2, 1], [11, 1.5, 1], [13, 2.4, 0], [16, 1.5, 0], [19, 2.8, 4, 3]],
  halb: [[16, 2.8, 0, -1], [22, 1.6, 0], [24, 1.9, 0], [27, 3.6, 0, -1]],
};
// Stufe k über dem Grundton. Steht ein Ton länger, darf er nicht neben dem Akkord liegen: Über D-Dur wird so aus dem cis ein d, über G-Dur aus dem fis ein g.
export const step = (c, k, l) => { const m = deg(CHORDS[c].bass, k); return l > 2.3 && rubs(m, c) ? [m - 1, m + 1].find((q) => inside(q, c)) : m; };

/* ---------------------------------------------------------------- Teile */
// chords = Akkord je Fach, bass = Hornmuster je Fach, skank = Schritte der Akkordeon-Schläge mit Stärke, lead = Clip der Melodie
const POLKA = [[2, 0.6], [6, 1], [10, 0.6], [14, 1], [18, 0.6], [22, 1], [26, 0.6], [30, 0.9]], SCHIEF = [[3, 0.75], [6, 1], [11, 0.7], [14, 1], [19, 0.75], [22, 1], [27, 0.7], [30, 0.9]], KNAPP = [[6, 1], [9, 0.6], [14, 1], [22, 1], [25, 0.6], [28, 0.7], [30, 0.9]];
export const PARTS = {
  rollen: { chords: ['em', 'em', 'em', 'd', 'em', 'em', 'g', 'a'], bass: ['ruf', 'stur', 'ruf', 'stur', 'ruf', 'stur', 'ruf', 'stur'], skank: SCHIEF, lead: 'riff' },
  lied: { chords: LIED, bass: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (i % 4 === 3 ? 'antwort' : 'unten')), skank: POLKA, lead: 'lied' },
  kai: { chords: ['em', 'em', 'd', 'd', 'em', 'em', 'bm', 'bm', 'g', 'g', 'd', 'd', 'a', 'a', 'em', 'em'] }, // Menü, halbes Tempo, doppelt so lang
  tusch: { chords: ['d', 'd'] }, ehre: { chords: ['d', 'g', 'a', 'd'] },
  lauer: { chords: ['em', 'em', 'd', 'bm'] }, // Wiederholung: Spannung
};
export const ORDER = ['rollen', 'lied']; // so wechseln sich die Teile in der Runde ab

/* --------------------------------------------------------------- Spuren */
// Lautstärke je Schwung-Stufe 0..4 in dB, null = stumm. bus: drums, bass, keys (Akkordeon, Glocken, Stimmen), air (nicht hinter der Containertür)
export const STEMS = {
  beat: { bus: 'drums', db: [-9, -5, -2, -1, 0] },
  tick: { bus: 'air', db: [-3, -6, null, null, null] },
  hats: { bus: 'drums', db: [null, -4, -2, -1, 0] },
  brk: { bus: 'drums', db: [null, null, -5, -3, -2] },
  ride: { bus: 'drums', db: [null, null, null, null, 0] },
  bass0: { bus: 'bass', db: [-4, null, null, null, null] },
  bass1: { bus: 'bass', db: [null, -3, -1, null, null] },
  bass3: { bus: 'bass', db: [null, null, null, 0, -1] },
  // Summen und Melodie laufen von Anfang an ganz hinten mit, als käme das Fest aus dem Container nebenan. Erst auf der höchsten Stufe steht die Melodie vorn.
  hum: { bus: 'keys', db: [-6, -8, null, null, null] },
  skank: { bus: 'keys', db: [null, -9, -1, -1, -4.5] },
  bells: { bus: 'keys', db: [null, null, null, 0, -3.5] },
  lead: { bus: 'keys', db: [-9, -11, -12, -10, 1.5] },
  crew: { bus: 'keys', db: [null, null, null, null, 0] },
  // Menü, Wiederholung und Siegerehrung haben eigene Spuren. Sie kennen keine Stufen, darum steht bei der Glocke überall derselbe Wert: Sie singt im Menü die Melodie.
  pad: { bus: 'keys' }, mbeat: { bus: 'drums' }, mbells: { bus: 'keys', db: [4, 4, 4, 4, 4] }, drip: { bus: 'keys' }, mass: { bus: 'bass' }, choir: { bus: 'keys' }, ehre: { bus: 'keys' }, lauer: { bus: 'drums' },
};
export const TOP = 4;
// Wie weit die Containertür offen steht: Höhen in Hz je Stufe. Unten läuft die Anlage nebenan, oben stehst du davor.
export const DOOR = [1100, 3600, 9000, 15000, 20000];

// Zwei Läufe der Glockenboje. Die Farbe (3) steht nie neben dem zweiten Ton (1): In e-Moll und h-Moll liegen beide einen Halbton auseinander und klängen ineinander.
const BELLS = [[0, 2, 3, 2, 0, 1, 2, 0, 2, 3, 2], [2, 0, 1, 2, 0, 2, 3, 2, 0, 1, 0]];
// Was in einem Fach gespielt wird: [{ stem, name, t (Sekunden ab Fachbeginn), gain, rate, pan, clip }]. clip = lange Spur, in die man mittendrin einsteigen darf.
// n zählt alle Fächer seit Beginn, damit sich nichts zu bald wiederholt. r = Zufall 0..1.
export function slot(part, i, n, r = Math.random) {
  const P = PARTS[part], c = P.chords[i % P.chords.length], C = CHORDS[c], out = [], end = i % SLOTS === SLOTS - 1;
  const clip = (stem, name, gain = 1) => out.push({ stem, name, t: 0, gain, clip: true });
  const note = (stem, name, s, gain = 1, more = {}) => out.push({ stem, name, t: at(s), gain, ...more });
  if (part === 'rollen' || part === 'lied') {
    // Eine Runde dauert fünf Minuten, darum wechselt mit der Nummer des Teils (lap) die Besetzung. neu = jede zweite Doppelrunde andere Muster,
    // stopp = vor dem Teilwechsel halten alle einen halben Takt den Mund, leer = ein Takt nur mit Melodie, Stimmen und Glocke, moep = hier antwortet das Nebelhorn und alle machen Platz.
    const lied = part === 'lied', lap = n >> 3, neu = (lap >> 1) % 2, stopp = end && [1, 2].includes(lap % 4), leer = lied && i === 4 && neu, moep = lied && i % 4 === 3;
    clip('beat', `beat.${stopp ? 3 : leer ? 4 : end ? 2 : i % 4 === 3 ? 1 : 0}`);
    clip('tick', `tick.${n % 2}`);
    if (!leer) { clip('hats', `hats.${stopp ? 3 : i % 4 === 3 ? 1 : neu ? 2 : 0}`); clip('brk', `brk.${stopp ? 4 : end ? 3 : [0, 1, 0, 2][(n + lap) % 4]}`); }
    if (!leer && !stopp) clip('ride', 'ride');
    const horn = leer ? 'halb' : stopp && !lied ? 'kurz' : neu && !lied && c === 'em' && i % 2 === 0 ? 'wippe' : P.bass[i];
    if (!leer) clip('hum', `hum.${c}`);
    clip('bass0', `bass.lang.${c}`); clip('bass1', `bass.roll.${c}`); clip('bass3', `bass.${horn}.${c}`);
    // Vor dem Halt und unter der Antwort des Horns schweigen Akkordeon-Schläge und Glocken
    const still = (s) => ((stopp || moep) && s > 22) || (leer && s < 14);
    (neu && !lied && i % 4 !== 3 ? KNAPP : P.skank).forEach(([s, v], k) => { if (!still(s)) note('skank', `stab.${c}.${(k + n) % 2}`, s, v * (end && s > 24 ? 0.6 : 1), { pan: k % 2 ? 0.25 : -0.25 }); });
    BELLS[(n >> 2) % 2].forEach((b, k) => { if (!moep || k < 8) note('bells', `bell.${C.bells[b]}`, k * 3, [1, 0.6, 0.75][k % 3] * (leer ? 1.2 : 1), { pan: Math.sin(k * 2.4) * 0.6 }); });
    // Zu keiner festen Zeit rollt ein Fass vorbei. Fünf und drei gehen nicht in acht auf, so trifft es jedes Mal eine andere Stelle, nur nie die Antwort des Horns.
    if (n % 5 === 2 && !end && !leer && !moep) for (const [s, v] of [[[13, 1], [15, 0]], [[29, 1], [30, 0], [31, 0]], [[21, 0], [23, 1]]][n % 3]) note('brk', `fass.${v}`, s, 0.9);
    const run = lied ? i >> 1 : i > 5 ? 2 : i < 2 && neu ? 3 : (i % 4) >> 1;
    out.push({ stem: 'lead', name: `lead.${P.lead}.${run}`, t: i % 2 ? -SLOT : 0, gain: 1, clip: true });
    if (lied) {
      if (i % 4 === 1) note('crew', `hey.${(n >> 1) % 4}`, 27.75, 0.9);
      if (i > 3) clip('crew', `hum.${c}`, leer ? 0.9 : 0.55);
    } else {
      if (i % 4 === 1) for (const [s, w] of neu ? [[3.75, 'ho.1'], [7.75, 'ho.0'], [11.75, `hey.${n % 4}`], [27.75, `hey.${(n + 1) % 4}`]] : [[3.75, 'ho.0'], [11.75, `hey.${n % 4}`], [19.75, 'ho.1'], [27.75, `hey.${(n + 1) % 4}`]]) note('crew', w, s, w[1] === 'o' ? 0.8 : 0.9);
      if (stopp) { note('crew', `hey.${lap % 4}`, 25.75, 1); note('brk', 'fass.1', 28, 1); note('brk', 'fass.0', 30, 1); }
      // Die Möwe ruft einmal hinab und in der nächsten Runde an anderer Stelle hinauf
      if (i === (neu ? 2 : 6)) (neu ? [[78, 0], [81, 1], [83, 0]] : [[83, 0], [81, 1], [78, 0]]).forEach(([m, k], q) => note('crew', `gull.${m}.${k}`, 20 + q * 3 - 0.55, 0.8, { pan: 0.5 - k * 0.8 }));
    }
  } else if (part === 'kai') {
    // Bei jedem zweiten Durchgang summt die Mannschaft statt der Fläche, und die Glocke spielt nur die Hauptnoten. Vorn bleibt immer die Glocke.
    const again = Math.floor(n / 16) % 2, h = i >> 1, half = i % 2;
    clip('pad', `pad.${c}`, (half ? 0.8 : 1) * (again ? 0.6 : 1));
    clip('mbeat', `mbeat.${half}`, 0.7);
    clip('mass', `bass.tief.${c}`);
    if (again) clip('choir', `hum.${c}`, 0.42);
    for (const [s, , m, v = 1] of THEME) {
      const q = s * 2 - i * 32;
      if (q < 0 || q >= 32 || (again && s % 4)) continue;
      note('mbells', `bell.${m}`, q, v, { pan: Math.sin(m * 1.7) * 0.4 });
    }
    if (i % 8 === 7) note('choir', `fern.${c === 'bm' ? 47 : 40}`, 14, 1, { pan: 0.4 });
    if (h % 2 && half) note('drip', `drip.${[88, 83, 90, 86][h >> 1 & 3]}`, [11, 19, 6, 27][(n >> 2) % 4], 0.5 + r() * 0.5, { pan: r() * 1.4 - 0.7 });
  } else if (part === 'tusch') { if (!i) out.push({ stem: 'ehre', name: 'tusch', t: 0, gain: 1, clip: true }); }
  else if (part === 'ehre') {
    out.push({ stem: 'ehre', name: 'ehre', t: -i * SLOT, gain: 1, clip: true });
    clip('mbeat', `mbeat.${i % 2}`);
    if (i === 3) note('crew', `hey.${n % 4}`, 27.75, 0.8);
  } else if (part === 'lauer') {
    // Das erste Fach gehört dem Schlusston des Spiels, darum hier noch keine Akkorde
    clip('lauer', 'lauer');
    if (n) { clip('mass', `bass.tief.${c}`); clip('choir', `hum.${c}`, 0.8); }
  }
  return out;
}
