// Aufnahmen für sound/kai.js: was am Kranplatz schläft, tuckert, schwappt und miaut. Schwappen, Rinnsal und Generator holt sich kai.js aus dem Paket ambient, die stehen dort schon.
export default {
  // Der Kapitän: zwei Arten einzuatmen (das Gaumensegel rattert, die Kehle brummt), einmal leise, zwei Arten auszuatmen, dazu ein Grunzer und ein feuchter Mund
  saege: ['freesound/snore-2', 1.55, 2.98, { hz: 8000, hp: 140 }],
  kehle: ['freesound/snore-3', 3.2, 4.31, { hz: 8000, hp: 150 }],
  leise: ['freesound/snore-1', 2.42, 3.78, { hz: 8000, hp: 260 }],
  zisch: ['freesound/snore-3', 0.66, 2.06, { hz: 14000, hp: 500 }],
  pust: ['freesound/snore-2', 0.14, 0.9, { hz: 8000, hp: 200 }],
  grunz: ['freesound/pig-1', 1.05, 1.6, { hz: 11025, hp: 90 }],
  mund: ['opengameart/drink-1', 0.9, 1.28, { hz: 16000, hp: 160 }],
  // Hilfsdiesel: ein Hubschrauber, der im Leerlauf mit gut einem Drittel des Tempos genau so tuckert. 28 Schläge, danach geht es fast gleich weiter
  tucker: ['opengameart/helicopter-1', 10.8, 13.25, { hz: 8000, hp: 90 }],
  // Wellen am Steg: Blasen, die aufsteigen
  blase2: ['opengameart/bubbles-2', 0.04, 0.55, { hz: 11025, hp: 160 }],
  blase3: ['opengameart/bubbles-3', 0.02, 0.24, { hz: 8000, hp: 110 }],
  blase5: ['opengameart/bubbles-5', 0.03, 0.4, { hz: 8000, hp: 150 }],
  // Fliegen
  fliege1: ['freesound/bee-3', 0.1, 2.4, { hz: 11025, hp: 170 }],
  fliege2: ['freesound/bee-2', 0.34, 2.4, { hz: 11025, hp: 250 }],
  // Bürokatze und Robbe
  miau: ['opengameart/cat-1', 0.075, 0.68, { hz: 22050, hp: 600 }],
  hund: ['opengameart/dog-3', 0.005, 0.25, { hz: 11025, hp: 150 }],
};
