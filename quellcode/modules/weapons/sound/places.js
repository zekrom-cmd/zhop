// Was im Hintergrund läuft, je Karte (map.id). Nur Daten, die Rezepte dazu stehen in ambient.js, stadt.js und natur.js. '*' gilt für jede Karte, die hier fehlt.
// loop = Dauerschleife. far = Ereignisse in der Ferne: every = Sekunden bis zum nächsten, r = Entfernung in m, y = Höhe in m, je zufällig zwischen den beiden Werten
// gain = wie laut die Schleife (1 = normal). spots = Klänge an festen Orten, geschrieben wie map.sounds. Sie gelten nur, wenn die Karte selbst keine mitbringt

// Was im Hafen wohnt (js/hafen-kai.js, js/hafen-halle.js, js/hafen-lager.js): [Klang, Ort, wie laut bei Tag, bei Nacht, alle so viele Sekunden]. 0 = schläft.
// Ob es irgendwo zu laut wird, sagt: node modules/weapons/tools/mix.mjs --karte kranplatz
// Was hinter einer Tür steckt, liegt knapp davor, sonst wäre es überall dumpf. Nur der auf dem Klo soll dumpf sein. Wellen liegen an der Kante statt unter den Bohlen
const HAFEN = [
  ['amb.sizzle', [31.4, 1.2, 37.4], 0.7, 0.5], // Fischbude
  ['amb.snore', [-54.4, 3.7, 13.9], 1, 1], // KAPITÄN SCHLÄFT
  ['amb.diesel', [-53, 13, 23.5], 1, 0.4], // Schornstein der MS Hopfen, nachts läuft nur noch das Licht
  ['amb.party', [30.95, 1.1, 22.6], 0.7, 1.1], // Box in der Kneipe „Zum letzten Hops“
  ['amb.loo', [-39.88, 1.5, -28.4], 1, 0.9, [14, 32]], // BESETZT
  ['amb.cat', [-34, 3.95, -28.95], 1, 1, [25, 70]], // die Bürokatze am Fenster
  ['amb.seal', [53.6, -0.2, -15.6], 1, 0.7, [25, 70]], // die Robbe auf dem Ponton
  ['amb.flies', [45.1, 1.25, 32.6], 1, 0], ['amb.flies', [-43.1, 1.5, -32.9], 1, 0], ['amb.flies', [50.8, 0.6, -12.3], 1, 0], // Fischkisten
  ['amb.fridge', [2.8, 1.1, -32.6], 0.7, 0.7], ['amb.clock', [-19.35, 2.2, -31.7], 0.8, 0.8], ['amb.neon', [19.35, 1.5, -32.2], 0.7, 0.7], ['amb.fan', [0, 8.6, -32.7], 0.7, 0.5], ['amb.drip', [-9.5, 0.4, -32.6], 0.5, 0.6], // Halle: Getränkeautomat, Stechuhr, Sicherungskasten, Lüftung, tropfender Sprinkler
  ['amb.flag', [-54.3, 12, 4], 0.8, 0.4], // über die Toppen geflaggt
  ...[[28.2, 0.1, 36.4], [-45.8, 0.1, -4], [-45.8, 0.1, 15], [47.9, 0.1, -8], [47.9, 0.1, 16], [-12, 0.1, 35.4]].map((at) => ['amb.lap', at, 1, 1]), // Steg, Schiff, Pontons, Südkai
];
const hafen = (nacht) => HAFEN.map(([name, at, tag, dunkel, every]) => ({ name, at, gain: nacht ? dunkel : tag, every })).filter((e) => e.gain > 0);

export const PLACES = {
  // Containerhafen: Möwen, Stahl unter Zug, am anderen Ufer wird verladen
  kranplatz: { loop: 'amb.harbour', spots: hafen(false), far: [
    { name: 'amb.gull', every: [9, 28], r: [25, 70], y: [12, 28] },
    { name: 'amb.creak', every: [20, 55], r: [18, 40], y: [4, 13] },
    { name: 'amb.crane', every: [25, 70], r: [50, 110], y: [2, 12] },
    { name: 'amb.beep', every: [80, 200], r: [60, 110], y: [1, 2] },
    { name: 'amb.horn', every: [70, 180], r: [110, 160], y: [4, 10] },
  ] },
  // Parcours im selben Hafen, auf dem Übungsplatz: Hier rangiert ständig ein Stapler
  fahrschule: { loop: 'amb.harbour', far: [
    { name: 'amb.beep', every: [35, 90], r: [45, 90], y: [1, 2] },
    { name: 'amb.gull', every: [12, 35], r: [30, 70], y: [12, 28] },
    { name: 'amb.crane', every: [30, 80], r: [50, 110], y: [2, 12] },
    { name: 'amb.creak', every: [30, 80], r: [18, 40], y: [4, 13] },
    { name: 'amb.horn', every: [120, 260], r: [110, 160], y: [4, 10] },
  ] },
  // Tagestour: jeden Tag eine andere Strecke im selben Hafen, über den Kränen. Mehr Möwen, weniger Betrieb am Boden
  tour: { loop: 'amb.harbour', far: [
    { name: 'amb.gull', every: [8, 26], r: [20, 60], y: [8, 24] },
    { name: 'amb.creak', every: [25, 70], r: [18, 40], y: [4, 13] },
    { name: 'amb.crane', every: [35, 90], r: [50, 110], y: [2, 12] },
    { name: 'amb.horn', every: [90, 220], r: [110, 160], y: [4, 10] },
  ] },
  // Hafen bei Nacht: dieselbe Mauer, aber die Stadt schläft. Kauz, Glockenboje, ein Fisch, sehr selten ein Schiff
  nacht: { loop: 'amb.dock', gain: 0.75, spots: hafen(true), far: [
    { name: 'amb.owl', every: [40, 100], r: [40, 90], y: [6, 16], gain: 0.8 },
    { name: 'amb.buoy', every: [50, 120], r: [60, 120], y: [0, 2] },
    { name: 'amb.creak', every: [45, 110], r: [18, 40], y: [2, 10], gain: 0.7 },
    { name: 'amb.chain', every: [60, 140], r: [15, 40], y: [0, 4], gain: 0.7 },
    { name: 'amb.fish', every: [60, 150], r: [15, 40], y: [0, 1] },
    { name: 'amb.cutter', every: [140, 300], r: [100, 160], y: [1, 2] },
    { name: 'amb.horn', every: [180, 380], r: [130, 180], y: [4, 10], gain: 0.5 },
  ] },
  // Leeres Freibad im Sommer: Spatzen in den Bäumen, hinten springt einer vom Brett, der Bademeister pfeift
  freibad: { loop: 'amb.pool', far: [
    { name: 'amb.sparrow', every: [5, 17], r: [15, 45], y: [4, 12] },
    { name: 'amb.board', every: [30, 80], r: [50, 90], y: [1, 4] },
    { name: 'amb.whistle', every: [60, 160], r: [60, 110], y: [1, 3] },
    { name: 'amb.gull', every: [60, 160], r: [60, 110], y: [20, 40] },
  ] },
  // Skigebiet im Abendrot: Dohlen an der Felswand, das Seil über der Stütze, unten im Tal läutet es
  gipfel: { loop: 'amb.peak', far: [
    { name: 'amb.daw', every: [30, 80], r: [30, 80], y: [10, 35], gain: 0.8 },
    { name: 'amb.cable', every: [40, 100], r: [30, 70], y: [8, 20] },
    { name: 'amb.valley', every: [90, 200], r: [120, 170], y: [-30, -10] },
    { name: 'amb.groomer', every: [100, 220], r: [90, 150], y: [-10, 5] },
    { name: 'amb.slab', every: [150, 320], r: [120, 180], y: [10, 40] },
  ] },
  // Wüstenschlucht: Raubvogel mit Echo, Steinchen, der Papagei in der Oase, knarrende Bohlen. Tief im Tempel bewegt sich etwas, aber nur alle paar Minuten
  tempel: { loop: 'amb.gorge', far: [
    { name: 'amb.hawk', every: [45, 110], r: [50, 110], y: [20, 45], gain: 0.8 },
    { name: 'amb.pebbles', every: [30, 80], r: [15, 40], y: [3, 14] },
    { name: 'amb.parrot', every: [50, 120], r: [30, 60], y: [3, 9], gain: 0.8 },
    { name: 'amb.plank', every: [40, 100], r: [15, 40], y: [3, 10] },
    { name: 'amb.grind', every: [180, 420], r: [40, 80], y: [-6, 0] },
  ] },
  // Parcours über den Wolken: Windspiele, Ballons, Gänse, und manchmal weht ein Fetzen Kirmes herüber
  wolkenlauf: { loop: 'amb.clouds', far: [
    { name: 'amb.chimes', every: [25, 70], r: [20, 50], y: [4, 14], gain: 0.8 },
    { name: 'amb.puff', every: [35, 90], r: [50, 110], y: [0, 25] },
    { name: 'amb.fair', every: [70, 160], r: [70, 130], y: [-5, 10] },
    { name: 'amb.geese', every: [90, 200], r: [40, 100], y: [5, 30] },
    { name: 'amb.plane', every: [150, 320], r: [150, 220], y: [60, 120] },
  ] },
  // Bahnhof: große hallende Halle. Alle ein bis zwei Minuten eine Durchsage, sonst Güterzüge draußen, Tauben unterm Dach, Rollkoffer, Druckluft
  bahnhof: { loop: 'amb.station', far: [
    { name: 'amb.durchsage', every: [50, 120], r: [25, 55], y: [6, 10], gain: 1.7 }, // lauter als der Rest, sonst versteht man sie im Gemurmel nicht
    { name: 'amb.pigeon', every: [40, 100], r: [12, 40], y: [6, 14], gain: 0.8 },
    { name: 'amb.freight', every: [60, 140], r: [90, 160], y: [0, 3] },
    { name: 'amb.trolley', every: [55, 130], r: [25, 60], y: [0, 2], gain: 0.8 },
    { name: 'amb.brake', every: [60, 140], r: [40, 90], y: [0, 2], gain: 0.7 },
    { name: 'amb.rails', every: [90, 200], r: [20, 60], y: [0, 1], gain: 0.7 },
    { name: 'amb.loco', every: [120, 280], r: [70, 130], y: [0, 3], gain: 0.8 },
  ] },
  // Nachtschicht: über den Dächern. Hochbahn zwei Straßen weiter, eine Katze, unten wird gehupt, irgendwo zieht einer den Rollladen herunter
  nachtschicht: { loop: 'amb.night', far: [
    { name: 'amb.metro', every: [45, 110], r: [70, 130], y: [4, 10] },
    { name: 'amb.stray', every: [45, 120], r: [15, 45], y: [2, 12], gain: 0.8 },
    { name: 'amb.honk', every: [50, 130], r: [80, 160], y: [0, 2], gain: 0.8 },
    { name: 'amb.shutter', every: [80, 200], r: [30, 70], y: [0, 3], gain: 0.8 },
    { name: 'amb.siren', every: [150, 340], r: [150, 220], y: [0, 5], gain: 0.7 },
  ] },
  // Kinderzimmer: still. Draußen ein Vogel, oben geht jemand, eine Spieluhr läuft von allein ein paar Töne weiter
  kinderzimmer: { loop: 'amb.nursery', far: [
    { name: 'amb.window', every: [25, 70], r: [40, 80], y: [10, 25], gain: 0.8 },
    { name: 'amb.upstairs', every: [60, 150], r: [25, 50], y: [35, 45] },
    { name: 'amb.tune', every: [60, 150], r: [20, 50], y: [2, 14], gain: 0.8 },
    { name: 'amb.marble', every: [50, 130], r: [15, 45], y: [0, 6] },
    { name: 'amb.squeak', every: [80, 200], r: [20, 50], y: [0, 6], gain: 0.7 },
    { name: 'amb.strike', every: [150, 330], r: [70, 120], y: [5, 15] },
  ] },
  // Neonwelle: Surfen in den Sonnenuntergang. Ab und zu eine größere Welle, auf der Küstenstraße fährt einer vorbei, in den Dünen zirpt es
  neonwelle: { loop: 'amb.beach', far: [
    { name: 'amb.wave', every: [30, 80], r: [40, 90], y: [-4, 2] },
    { name: 'amb.cruise', every: [45, 120], r: [60, 120], y: [0, 5] },
    { name: 'amb.cricket', every: [35, 90], r: [15, 45], y: [0, 4], gain: 0.7 },
    { name: 'amb.gull', every: [80, 200], r: [50, 110], y: [15, 40], gain: 0.8 },
  ] },
  // Unbekannte Karte: Weite und Wind, selten eine Möwe, die gibt es in der ganzen Stadt
  '*': { loop: 'amb.open', far: [{ name: 'amb.gull', every: [35, 90], r: [50, 100], y: [15, 35] }] },
};
