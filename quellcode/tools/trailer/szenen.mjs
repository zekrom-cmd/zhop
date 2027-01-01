// Drehbuch. von und bis zählen Schläge der Musik (174 je Minute, 4 Schläge = 1 Takt). Schnitte liegen damit immer auf dem Beat.
//   wege     Wege aus modules/maps/<karte>.js (Teil des Namens) oder eigene, am Stück gelaufen
//   lohn     was die Suche unterwegs belohnt: W Wandlauf, S Surfen, H Haken, R Rutschen je Sekunde, J je Walljump, v Tempo. Ohne lohn: schnellster Weg
//   wahl     was im Ausschnitt zu sehen sein soll (dieselben Buchstaben), sonst zählt Tempo. ab legt ihn fest
//   stehen   statt wege: nur dastehen, für Fahrten von außen. huepf: alle so viele Sekunden ein Hüpfer, feier: Plätze für tanzende Gegner
//   kampf    ein sehr guter Bot in deiner Haut spielt, bis passt, was hier steht. auf: Schlag, auf dem der Abschuss liegt, nah: Gegner groß im Bild.
//            seed ist der Startwert der ersten Runde. Erreicht sie den Wert in reicht, wird nicht weiter gesucht: So kommt ein schon angesehener Kampf wieder
//   fov      Sichtfeld in der Ich-Sicht, sonst 105. Kleiner heißt näher dran
//   kamera   Fahrt von außen, höchstens drei im ganzen Video: bahn = [Sekunde, Ort, Blickpunkt, Sichtfeld, gleichmäßig?], fest = Orte auf der Karte statt Abstand zu dir.
//            Zwei Einträge zur selben Sekunde sind ein Schnitt
//   stufe    Schwung, den die Musik hört (0 bis 4)
export const SCHLAG = 60 / 174, SCHLAEGE = 136;
const ZAHL = 3 * SCHLAG; // so lange steht eine Zahl vom Countdown am Himmel
const T = (gross, o = {}) => ({ gross, ...o });
export const SZENEN = [
  // Einstieg mitten im Hop, Tempo steigt. Die Musik nimmt Anlauf und setzt auf Schlag 8 ein
  { id: 'auftakt', von: 0, bis: 8, map: 'kranplatz', wege: [{ name: 'Kistenreihe', from: [-34, 2.7, 15], speed: 8, via: [[-10, 3, 15.5, 5], [12, 3, 16, 5]], to: [33, 3, 15], r: 5, tmax: 7 }], lohn: { v: 0.12 }, ab: 1.2, stufe: 2, text: T('HÜPF SCHNELLER', { ab: 1.0 }) },
  // Movement
  { id: 'wand', von: 8, bis: 16, map: 'bahnhof', wege: ['Wandlauf: unter'], lohn: { W: 8, J: 0.5 }, wahl: 'W', stufe: 3, text: T('WAND = WEG', { ab: 0.3, farbe: 'petrol' }) },
  { id: 'schacht', von: 16, bis: 22, map: 'nachtschicht', wege: ['Walljump-Gasse Katzenhaus'], lohn: { J: 1.2 }, wahl: 'J', stufe: 3, kamera: { fest: true, auf: 'ich', bahn: [[0, [-9.3, 2.6, 11.8], [0, 0.6, 0], 80], [2.1, [-9.3, 7.6, 11.2], [0, 0.8, 0], 74]] } },
  { id: 'rutsche', von: 22, bis: 26, map: 'gipfel', wege: ['Halfpipe'], lohn: { R: 1 }, wahl: 'R', stufe: 3 },
  { id: 'surf', von: 26, bis: 34, map: 'bahnhof', wege: ['Speed 4'], wahl: 'S', stufe: 4 },
  { id: 'kahn', von: 34, bis: 42, map: 'kranplatz', wege: [{ name: 'Kahn', from: [50, 0, -34], speed: 13, via: [[54.1, -0.6, -27.3, 1.6], [64, 6, -8, 4], [63.5, 5, 12, 4]], to: [58, -0.5, 30], r: 6, dy: 5, land: false, tmax: 9 }], lohn: { S: 1.5 }, wahl: 'S', stufe: 4, text: T('SURFEN ERLAUBT', { ab: 0.3, farbe: 'himmel' }) },
  { id: 'haken', von: 42, bis: 48, map: 'kinderzimmer', wege: ['Haken: Mobile'], start: { speed: 10 }, wahl: 'H', stufe: 4 },
  // Kämpfe
  { id: 'lotse', von: 48, bis: 54, map: 'gipfel', gegner: 7, slot: 2, kampf: { waffe: 2, tags: ['air', 'noscope', 'head'], auf: 4, weit: 20 }, stufe: 4 },
  { id: 'rakete', von: 54, bis: 60, map: 'freibad', gegner: 7, staerke: 'chillig', slot: 3, kampf: { waffe: 3, tags: ['direct', 'bird', 'air'], auf: 4, weit: 13 }, stufe: 4 },
  { id: 'schrot', von: 60, bis: 64, map: 'kranplatz', gegner: 7, staerke: 'chillig', slot: 1, seed: 3282, kampf: { waffe: 1, tags: ['air', 'bird'], auf: 2, weit: 6, reicht: 18.5 }, stufe: 4 },
  { id: 'doppel', von: 64, bis: 72, map: 'tempel', gegner: 7, staerke: 'chillig', slot: 0, kampf: { waffe: 0, zahl: 2, tags: ['air', 'bird', 'head'], auf: 3, weit: 10 }, stufe: 4 },
  // Sieben Karten, je ein Takt. Hier setzt das zweite Stück ein
  { id: 'k-kran', von: 72, bis: 76, map: 'kranplatz', wege: [{ name: 'Übers Rettungsboot auf die Brücke', from: [-31.5, 5.2, 22.3], speed: 12, via: [[-41.4, 5.2, 21.4, 1.6], [-48.5, 6.35, 18.6, 1.5]], to: [-54.5, 7.6, 19.5], r: 2.5, tmax: 5 }], stufe: 4, text: T('SIEBEN KARTEN', { ab: 0.1, farbe: 'gelb', bleibt: true }) },
  { id: 'k-bahnhof', von: 76, bis: 80, map: 'bahnhof', wege: ['Hops: über'], start: { speed: 10 }, stufe: 4, text: T('SIEBEN KARTEN', { sofort: true, farbe: 'gelb' }) },
  { id: 'k-freibad', von: 80, bis: 84, map: 'freibad', wege: ['Speed 4'], stufe: 4 },
  { id: 'k-gipfel', von: 84, bis: 88, map: 'gipfel', wege: ['Speed 1'], stufe: 4 },
  { id: 'k-neon', von: 88, bis: 92, map: 'nachtschicht', wege: ['Speed 3', 'Speed 4'], wahl: 'S', stufe: 4 },
  { id: 'k-zimmer', von: 92, bis: 96, map: 'kinderzimmer', wege: ['Speed 1'], stufe: 4 },
  { id: 'k-tempel', von: 96, bis: 100, map: 'tempel', wege: ['Speed 1'], stufe: 4 },
  // Sonderschicht: mit der Rohrzange, sonst sind die großen Köpfe zu weit weg. Das Schild hängt unten links, oben sind die Köpfe
  { id: 'dick', von: 100, bis: 108, map: 'freibad', gegner: 7, staerke: 'chillig', slot: 4, fov: 96, rules: 'sonder', twist: ['dick'], seed: 1302, kampf: { waffe: 4, zahl: 2, tags: ['head', 'air'], auf: 3, weit: 3, nah: 20, reicht: 28.5 }, stufe: 4, text: T('DICKSCHÄDEL', { ab: 0.2, x: 48, y: 604, g: 66, hoehe: 146, farbe: 'pflaume', klein: 'Sonderschicht' }) },
  // Nachthafen: eine Zahl am Himmel dauert drei Schläge, Mitternacht liegt auf 120. Bis dahin zeigt jede Zahl eine andere Ecke: Fischbude, Schiff, Hafen, Halle
  { id: 'nacht', von: 108, bis: 136, map: 'nacht', stehen: [0.4, 7.95, -3.6], yaw: Math.PI, huepf: 4 * SCHLAG, ab: 7, gegner: 6, feier: [[-4.6, 7.95, -3.8], [-3, 7.95, -4.4], [-1.4, 7.95, -3.7], [2, 7.95, -4.3], [3.4, 7.95, -3.7], [4.8, 7.95, -4.2]], tempoUhr: 1 / ZAHL, stufe: 4, uhrzeit: [2026, 11, 31, 23, 59, 56], kamera: { fest: true, bahn: [
      [0, [32.5, 2.3, 26.3], [31.2, 5.2, 40], 82, true], [ZAHL, [32.3, 2.3, 27.4], [31.2, 5.2, 40], 82],
      [ZAHL, [-44.2, 3.4, 29.5], [-44.5, 11, -10], 76, true], [2 * ZAHL, [-44.2, 4.4, 27.5], [-44.5, 11.5, -10], 76],
      [2 * ZAHL, [-32, 9.6, 36], [-33, 20, -60], 74, true], [3 * ZAHL, [-29, 10.4, 34], [-31, 20.5, -60], 74],
      [3 * ZAHL, [0.5, 2.2, -7.2], [3.5, 9.5, -40], 86, true], [4 * ZAHL, [0.5, 2.6, -9.2], [3.5, 9.8, -40], 86],
      [4 * ZAHL, [0, 19.4, 31], [0, 38, -60], 66], [5.6, [0, 18.6, 29.5], [0, 36, -60], 66], [7.5, [0, 8.2, 13.6], [0, 8.8, -4], 74], [9.7, [0, 7.4, 11.8], [0, 8.6, -4], 74]] },
    text: T('LÄUFT IM BROWSER', { ab: 7.6, y: 740, g: 62, hoehe: 96, farbe: 'petrol', bleibt: true }) },
];
