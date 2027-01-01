// Aufnahmen für sound/himmel.js: großes Feuerwerk am Himmel und die Waffe anschauen
export default {
  // Himmel
  auf: ['mediacut/185-fireworks', 0.2, 0.974, { hp: 500 }], // Rakete steigt: Pfeifton 1,2 bis 2,5 kHz im Zischen
  schlag: ['freesound/firework-1', 1.3835, 1.76, { hz: 22050, hp: 25 }], // trockener Knall, zwei Schläge 28 ms auseinander
  doppel: ['freesound/firework-2', 1.9815, 2.3, { hz: 22050, hp: 25 }], // zwei Schläge, 36 ms auseinander
  bombe: ['freesound/firework-2', 0.0565, 0.62, { hz: 22050, hp: 25 }],
  salve: ['freesound/firework-3', 0.003, 1.1, { hz: 16000, hp: 25, fade: 0.2 }], // fünf Schläge in 130 ms, einer nach
  wolke: ['freesound/firework-4', 1.5755, 2.6, { hz: 16000, hp: 25, fade: 0.2 }], // breit, mit langem Rauschen
  glut: ['mediacut/185-fireworks', 0.981, 1.95, { hz: 22050, hp: 60, fade: 0.2 }], // die Sterne zünden
  roll: ['opengameart/thunder-1', 0.64, 2.2, { hz: 8000, hp: 25, fade: 0.3 }],
  // Knatterstern: einzelne Knaller, das Rezept streut sie selbst
  funke1: ['freesound/firework-2', 3.8055, 3.8195, { hz: 44100, hp: 200, fade: 0.004 }],
  funke2: ['freesound/firework-2', 3.7596, 3.7716, { hz: 44100, hp: 200, fade: 0.004 }],
  funke3: ['freesound/firework-2', 4.0113, 4.0253, { hz: 44100, hp: 200, fade: 0.004 }],
  funke4: ['freesound/firework-2', 3.8285, 3.8485, { hz: 44100, hp: 200, fade: 0.006 }],
  funke5: ['freesound/firework-2', 4.0601, 4.0741, { hz: 44100, hp: 200, fade: 0.004 }],
  funke6: ['freesound/firework-1', 1.8438, 1.8558, { hz: 44100, hp: 200, fade: 0.004 }],
  // Hand, Stoff, Leder
  stoff: ['rpg-audio/cloth1', 0.035, 0.45, { hz: 22050, hp: 90, fade: 0.06 }],
  stoff2: ['rpg-audio/cloth4', 0.078, 0.35, { hz: 22050, hp: 90, fade: 0.04 }],
  leder: ['rpg-audio/handleSmallLeather2', 0.045, 0.19, { fade: 0.03, hp: 90 }],
  griff: ['rpg-audio/dropLeather', 0.055, 0.24, { hz: 16000, hp: 45, fade: 0.03 }],
  patsch: ['opengameart/clap-3', 0.0044, 0.13, { hz: 22050, hp: 45, fade: 0.04 }],
  // Metall, Glas, Holz
  pumpe: ['waffen/Nova/O_6', 1.034, 1.54, { ch: 'l', hp: 180, fade: 0.05 }], // zurück (Anschlag bei 0,129 s), vor (0,357 und 0,376 s)
  raste: ['waffen/Savage/T_12', 0.6735, 0.77, { ch: 'l', hz: 44100, hp: 150, fade: 0.03 }],
  klick: ['waffen/AR-15/D_20', 0.3685, 0.45, { ch: 'l', hz: 44100, hp: 150, fade: 0.03 }],
  riegel: ['opengameart/lever-1', 0.0098, 0.19, { fade: 0.05 }],
  klirr: ['opengameart/hammer-5', 0.0038, 0.2, { fade: 0.06 }],
  mutter: ['opengameart/wrench-1', 0.3605, 0.5, { hz: 44100, hp: 600 }], // Rändelmutter
  glas: ['freesound/porcelain-1', 0.0035, 0.1, { hz: 22050, hp: 120, fade: 0.03 }],
  tock: ['casino-audio/chip-lay-3', 0.0135, 0.08, { hz: 22050, hp: 90 }],
  messing: ['casino-audio/chip-lay-1', 0.0052, 0.07, { hz: 44100, hp: 900, fade: 0.02 }],
  stab: ['casino-audio/dice-grab-1', 0.4065, 0.53, { hp: 500, fade: 0.03 }],
  quietsch: ['rpg-audio/creak1', 0.09, 0.5, { hz: 22050, hp: 250, fade: 0.05 }],
  wisch: ['opengameart/pencil-1', 0.98, 1.16, { hp: 300, fade: 0.03 }],
  zisch: ['freesound/matchstick-4', 0.065, 0.24, { hp: 300, fade: 0.05 }],
};
