# Musik

Drum and Bass aus dem Hafen, 174 Schläge pro Minute, komplett gerechnet: keine Dateien, keine Samples, keine fremden Melodien.
Je mehr Schwung ich habe, desto mehr Spuren laufen. Beim Tod fällt alles weich auf den Grundbeat zurück. Idee und Klangregeln stehen in `DESIGN.md`.

## Einbauen
```js
const music = createMusic({ sound, bus, settings, G: () => G }); // aus modules/music/index.js, gleich nach createSound
music.setScene('menu' | 'match' | 'pause' | 'replay' | 'podium'); // bei jedem Wechsel, auch zurück aus der Pause ('match')
music.update(dt, { me, fighters, left });                         // jedes Bild, in jeder Szene
music.dispose();
```
In `js/main.js` ist sie eingebaut (nach „music“ suchen). Nach neuen Dateien `node tools/preload.mjs`.
- `fighters` sind die Kämpfer, die gerade zu sehen sind (`cast`). In der Wiederholung liest die Musik aus deren `s.time`, wie langsam die Zeitlupe läuft.
- `sound` ist die Klang-Maschine der Waffen. Gebraucht werden `sound.context` und `sound.music`, `sound.voices` ist freiwillig (Musik tritt für Durchsagen zurück).
- `settings.music` 0 bis 1, Vorgabe 0,5, ganz oben 6 dB lauter. Bei 0 läuft gar nichts mehr. Der Regler im Menü erscheint mit `features.music: true`.
- `music.title` sagt, welches Stück läuft, falls das Menü es anzeigen will. `music.state` ist für Tests.
- Fehlt der Ton, der Arbeiter oder der erste Klick, passiert einfach nichts. Fehler landen höchstens als Warnung in der Konsole.

## Was man hört
| Szene | Musik |
|---|---|
| menu | „Feierabend am Kai“: dasselbe Lied in halbem Tempo auf der Glockenboje, Fläche, Tropfen, fernes Nebelhorn |
| match | zwei Takte Auftakt mit Bootsmannspfeife und Trommelwirbel, erster Schlag ist ein Container, der aufsetzt. Danach Teile „rollen“ und „lied“ im Wechsel |
| pause | läuft dumpf und leise weiter |
| replay | Herzklopfen, tickende Winde, gesummte Akkorde. In Zeitlupe wird die Musik wie auf einem gebremsten Band langsamer und tiefer |
| podium | Tusch, Stille, ein verspätetes „Mööp“, danach schunkelt die Hafenkapelle das Lied in Dur |

| Schwung | Spuren |
|---|---|
| 0 | Kick, Snare und langer Bass, dumpf wie aus einem geschlossenen Container. Ganz hinten summt die Mannschaft, und jemand übt das Lied |
| 1 Läuft | Hi-Hats, Kette, rollender Diesel, die Tür geht einen Spalt auf |
| 2 Läuft gut | Breakbeat, Akkordeon auf den Gegenschlag |
| 3 Läuft bei dir | Nebelhorn als Bass, Glockenboje |
| 4 Hopfenrausch | Lied ganz vorn auf dem Akkordeon, Mannschaft, Möwe, Ride |

Hinauf geht es auf den nächsten Schlag, hinunter erst am Ende des Takts, beim Tod sofort. Die Tür folgt dem Schwung stufenlos.

Spielklänge gehen vor: Eigene Schüsse, nahe Knaller, Treffer und Durchsagen drücken die Musik kurz weg. 
Läuft ein Gegner näher als 22 m oder schießt jemand in der Nähe, macht sie um 800 Hz Platz, je Stufe 6 bis 15 dB. Wen man vor sich sieht, der zählt nur halb.
Gemessen bei Regler 0,5: Ein Schritt in 10 m ist auf Stufe 0 bis 4 zu 100, 98, 97, 92 und 91 % sicher herauszuhören, eigene Schüsse, Treffer und Kills immer (`tools/audible.mjs`).

## Dateien
- `score.js` Noten, Akkorde, Teile, Spuren und Pegel je Stufe. Reine Daten, hier ändert man das Stück.
- `clips.js` macht aus Noten und Instrumenten fertige Spuren (rund 120 Clips, 8 s Rechenzeit in einem Arbeiter, 87 MB), `worker.js` rechnet sie im Hintergrund, Menü zuerst.
- `index.js` spielt sie im Takt ab: Decks, Übergänge, Containertür, Band, Wegducken.
- Instrumente: `drums.js`, `bass.js`, `reeds.js` (Akkordeon, Blech), `toys.js` (Glocke, Pfeife, Winde), `crew.js` (Mannschaft, Möwe). Baukasten: `dsp.js`.
- `demo/` ist die Probierseite: Szenen, Schwung, Schüsse und Schritte von Hand (`node tools/serve.mjs`, dann `/modules/music/demo/`). `tools/page.mjs <ordner>` packt sie samt allen nötigen Dateien zum Verschicken.
- `test/music.test.mjs` läuft mit `npm test`.
- Werkzeuge ohne Ohren: `tools/studio.mjs` spielt ein Drehbuch mit der echten Maschine in Chrome und schreibt eine WAV, `tools/mixer.mjs` mischt ohne Browser, `tools/loud.py` misst Lautheit und malt den Verlauf, `tools/audible.mjs` prüft, ob Schritte und Schüsse durchkommen, `tools/hear.mjs` misst einzelne Klänge.
