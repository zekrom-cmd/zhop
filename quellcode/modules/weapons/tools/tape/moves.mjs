// Aufnahmen für sound/moves.js. Packen: node modules/weapons/tools/tape.mjs moves
// hp nimmt das Gerumpel weg, das sowieso unter der gerechneten Druckwelle verschwindet: So bleibt mehr Auflösung für das, was man hört.
const K = 'impact-sounds/', R = 'rpg-audio/', O = 'opengameart/', M = 'mediacut/', F = 'freesound/';
const cut = (n, from, to, o) => [n, from, to, { fade: 0.02, ...o }], many = (key, l) => Object.fromEntries(l.map((x, i) => [key + i, x]));
export default {
  // Echte Schritte, jeder nur einmal. Beton: sechs erste Aufsetzer. Holz: Dielen, dazu Bretter. Blech: dünne Platten. Sand: Schnee und Gras knirschen genauso.
  ...many('stein', [[0, 0.005, 0.083], [1, 0.005, 0.103], [2, 0.005, 0.068], [5, 0.004, 0.12], [7, 0.005, 0.13], [8, 0.006, 0.13]].map(([n, a, b]) => cut(`${R}footstep0${n}`, a, b, { hp: 110 }))),
  ...many('diele', [[3, 0.074, 0.2], [4, 0.0765, 0.2], [6, 0.062, 0.18], [9, 0.056, 0.15], [4, 0.003, 0.062]].map(([n, a, b]) => cut(`${R}footstep0${n}`, a, b, { hp: 90 }))),
  ...many('brett', [0, 1, 2, 3, 4].map((i) => cut(`${K}impactPlank_medium_00${i}`, 0, 0.19, { hz: 22050, hp: 55, fade: 0.05 }))),
  ...many('blech', [0, 1, 2, 3, 4].map((i) => cut(`${K}impactPlate_light_00${i}`, 0, 0.3, { hp: 75, fade: 0.08 }))),
  blech5: cut(`${K}impactPlate_medium_000`, 0, 0.34, { hp: 60, fade: 0.1 }), blech6: cut(`${K}impactPlate_medium_001`, 0, 0.34, { hp: 60, fade: 0.1 }),
  ...many('platte', [0, 2, 4].map((i) => cut(`${K}impactPlate_heavy_00${i}`, 0, 0.42, { hz: 22050, hp: 45, fade: 0.12 }))),
  ...many('sand', [['snow_000', 0.0015, 0.17], ['snow_001', 0.0015, 0.17], ['snow_003', 0.001, 0.17], ['snow_004', 0.0015, 0.17], ['grass_001', 0, 0.15]].map(([n, a, b]) => cut(`${K}footstep_${n}`, a, b, { hp: 140 }))),
  halm: cut(`${K}footstep_grass_002`, 0, 0.14, { hp: 140 }), schippe: cut(`${O}dig-1`, 0.005, 0.11, { hp: 200 }),
  // Kleidung, Leder, Hände, Körper
  stoff0: cut(`${R}cloth2`, 0.05, 0.25, { hp: 120, fade: 0.05 }), stoff1: cut(`${R}cloth4`, 0.029, 0.26, { hp: 120, fade: 0.05 }), stoff2: cut(`${R}cloth1`, 0.31, 0.5, { hp: 120, fade: 0.06 }), stoff3: cut(`${R}cloth3`, 0.034, 0.25, { hp: 120, fade: 0.05 }),
  leder: cut(`${R}handleSmallLeather2`, 0.04, 0.19, { hp: 150, fade: 0.03 }), griff: cut(`${R}handleSmallLeather`, 0.093, 0.18, { hp: 90 }), fallen: cut(`${R}dropLeather`, 0.06, 0.25, { hz: 22050, hp: 55, fade: 0.05 }),
  hand0: cut(`${R}bookPlace1`, 0.047, 0.17, { hp: 90, fade: 0.04 }), hand1: cut(`${R}bookPlace2`, 0.05, 0.17, { hp: 90, fade: 0.04 }), hand2: cut(`${R}bookPlace3`, 0.026, 0.15, { hp: 90, fade: 0.04 }), klaps: cut(`${O}slap-1`, 0.003, 0.17, { hp: 120, fade: 0.06 }),
  tack: cut(`${R}chop`, 0.029, 0.11, { fade: 0.03 }), koerper: cut(`${K}impactPunch_medium_002`, 0.012, 0.22, { hz: 22050, hp: 45, fade: 0.06 }),
  sturz0: cut(`${O}ground_slam-3`, 0.0225, 0.24, { hp: 45, fade: 0.06 }), sturz1: cut(`${O}ground_slam-4`, 0.03, 0.34, { hp: 45, fade: 0.09 }),
  // Reibung. rutschen = Reifen auf Schotter, bevor er quietscht
  rutschen: cut(`${F}tire_skid-4`, 0.05, 1.95, { hp: 70 }), reissen: cut(`${M}164-paper-tear`, 0.1, 0.7, { hp: 200 }), schaben: cut('casino-audio/cards-pack-take-out-1', 0.09, 0.34, { hp: 250 }),
  klinge0: cut(`${R}drawKnife1`, 0.03, 0.24, { hp: 300 }), klinge1: cut(`${R}drawKnife2`, 0.045, 0.25, { hp: 300 }),
  // Luft
  zischen: cut(`${O}whoosh-1`, 0.05, 1.05, { hp: 300 }), druck: cut(`${O}hiss-1`, 0.004, 0.3, { hp: 200, fade: 0.1 }), brausen: cut(`${O}airplane-1`, 3, 6.4, { hz: 11025, hp: 45 }), heulen: cut(`${O}wind-4`, 2, 5, { hz: 11025, hp: 120 }), rauschen: cut(`${O}ocean_wave-3`, 0.6, 1.8, { hz: 24000, hp: 150 }),
  wusch0: cut(`${M}004-whoosh-fast`, 0.03, 0.2, { fade: 0.05 }), wusch1: cut(`${M}001-whoosh-fast`, 0.002, 0.1, { fade: 0.04 }), wusch2: cut(`${M}002-whoosh-fast`, 0.005, 0.12, { fade: 0.04 }), sog: cut(`${M}011-reverse-whoosh`, 0.12, 0.355, { fade: 0.012 }),
  // Haken, Winde, Kette
  hebel: cut(`${O}lever-1`, 0.004, 0.09, { hz: 44100 }), hammer0: cut(`${O}hammer-4`, 0.004, 0.13, { hz: 44100, fade: 0.05 }), hammer1: cut(`${O}hammer-5`, 0.003, 0.15, { hz: 44100, fade: 0.06 }), stahl: cut(`${O}hammer-1`, 0.003, 0.2, { hz: 24000, fade: 0.06 }),
  halle0: cut(`${O}clang-1`, 0, 0.62, { hz: 22050, hp: 60, fade: 0.2 }), halle1: cut(`${O}clang-3`, 0, 0.62, { hz: 22050, hp: 60, fade: 0.2 }), halle2: cut(`${O}clang-2`, 0, 0.75, { hz: 22050, hp: 90, fade: 0.25 }),
  riegel: cut(`${R}metalLatch`, 0.03, 0.14, { hz: 44100, fade: 0.04 }), klick: cut(`${O}reload-3`, 0.0325, 0.1, { hz: 44100 }), rast0: cut(`${O}unlock-4`, 0.151, 0.2, { hz: 24000 }), rast1: cut(`${R}metalClick`, 0.1015, 0.14, { hz: 44100 }),
  kette0: cut(`${O}chain-3`, 0.004, 0.42, { hz: 44100, fade: 0.08 }), kette1: cut(`${O}chain-4`, 0.007, 0.22, { hz: 44100, fade: 0.06 }),
  seil: cut(`${M}169-zipper`, 0.002, 0.5, { hp: 200 }), peitsche: cut(`${O}whip-1`, 0, 0.32, { hp: 250, fade: 0.12 }), motor: cut(`${O}drill-3`, 0.1, 0.75, { hp: 200 }),
  // Federn
  feder0: cut(`${O}spring-4`, 0.006, 0.6, { hz: 24000, hp: 90, fade: 0.15 }), feder1: cut(`${O}spring-5`, 0, 0.78, { hz: 22050, hp: 90, fade: 0.2 }),
  // Wasser
  platsch0: cut(`${O}splash-2`, 0.003, 0.52, { fade: 0.15 }), platsch1: cut(`${O}splash-5`, 0.114, 0.56, { fade: 0.12 }), schwall: cut(`${O}splash-3`, 0.35, 1.65, { hz: 24000, hp: 80, fade: 0.4 }), blasen: cut(`${O}bubbles-2`, 0.05, 0.42, { hz: 22050, hp: 150, fade: 0.08 }), gluck: cut(`${O}bubbles-3`, 0, 0.2, { hz: 16000, fade: 0.04 }),
  ...many('nass', [3, 4, 5].map((i) => cut(`${O}squish-${i}`, 0.003, 0.25, { hp: 150, fade: 0.06 }))), spritzer: cut(`${O}splash-1`, 0, 0.5, { hz: 44100, hp: 200, fade: 0.15 }), tropfen: cut(`${O}pour-1`, 0.1, 0.55, { hp: 300 }),
  // Töne: Das Metall klingelt auf D7 und A7, das Holz auf D5
  glanz: cut(`${K}impactMetal_light_001`, 0, 0.16, { hz: 44100, hp: 500, fade: 0.05 }), stab: cut(`${K}impactWood_light_000`, 0, 0.09, { hz: 22050, hp: 150, fade: 0.03 }),
};
