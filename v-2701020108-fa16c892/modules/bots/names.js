// Namen und Charaktere. Der Stil verschiebt Können und Vorlieben ein wenig, die Stufe bleibt im Schnitt gleich.
// Namen: Hafen, Movement, Wortspiel. Höchstens 14 Zeichen (Punktetafel), keine echten Leute, nichts Gemeines.
export const NAMES = [
  'Wanda Jump', 'Rainer Zufall', 'Claire Grube', 'Achim Bot', 'Kutter Kurt', 'Anker Anke', 'Benny Hopp', 'Gabel Stapler',
  'Slide Sören', 'Lagbert', 'Don Container', 'Digga Dirk', 'Möwe 3000', 'Krabbenkönig', 'Moin Meister', 'Dosenöffner',
  'Flick Flo', 'Hafenkante', 'Kranich', 'Matrose Mett', 'Nosco Pete', 'Frachtgut', 'Käpt’n Kimme', 'Tau Zieher',
  'Bunny Bärbel', 'Luke Zwei', 'Palettenpaul', 'Backfisch', 'Schotten Dicht', 'Ping Pongo', 'Reling Ronny', 'Heckwelle',
  'Smutje', 'Klabauter', 'Seemannsgarn', 'Spund Wand', 'Hans Dampf', 'Leichtmatrose', 'Kai Mauer', 'Rosi Rostig',
  'Kielholger', 'Steuerbert', 'Speed Ition', 'Rost Bratwurst', 'Kranverdichter', 'Strafe Steffi', 'Walli Wandlauf', 'Fiete Flutsch',
  'Springflut', 'Hook Hannes', 'Rita Rakete', 'Lotte Lotse', 'Qualle Kalle', 'Rolf Rolltor', 'Fischbrötchen', 'Hüpfburg',
  'Ebbe Flut', 'Luftikus', 'Bugwelle', 'Tidenhub',
];

// want: Lust auf die Waffen 0 bis 4 (Sturmgewehr, Schrotflinte, Sniper, Raketenwerfer, Rohrzange)
// near: 0 = hält Abstand, 1 = rennt rein (und behält die Schrotflinte dafür länger in der Hand). roam: wie weit die Wege sind.
export const STYLES = [
  { id: 'allrounder', aim: 0, move: 0, sense: 0, want: [0.9, 0.85, 0.45, 0.8, 0.5], near: 0.5, roam: 1 },
  { id: 'rusher', aim: -0.03, move: 0.06, sense: -0.03, want: [0.4, 1.5, 0.1, 0.4, 0.9], near: 0.95, roam: 1.2 },
  { id: 'hopper', aim: -0.05, move: 0.1, sense: -0.03, want: [0.65, 1.2, 0.15, 0.7, 0.7], near: 0.7, roam: 1.4 },
  { id: 'jaeger', aim: 0.05, move: -0.04, sense: 0.02, want: [0.6, 0.35, 1.3, 0.2, 0.3], near: 0.15, roam: 0.8 },
  { id: 'taktiker', aim: 0, move: -0.05, sense: 0.09, want: [0.9, 0.7, 0.45, 0.75, 0.6], near: 0.35, roam: 0.9 },
  { id: 'feuerwerker', aim: 0, move: 0.02, sense: -0.02, want: [0.45, 0.4, 0.1, 1.4, 0.4], near: 0.55, roam: 1 },
];
