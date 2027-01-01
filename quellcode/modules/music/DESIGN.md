# Musik für „Hops Arena“: Bauplan

Schneller Browser-Shooter (jeder gegen jeden) im Containerhafen, Low-Poly wie lackiertes Spielzeug, warmes Nachmittagslicht, trockener Humor.
Die Musik wird komplett gerechnet: keine Dateien, keine Samples, keine fremden Melodien. Alles entsteht in JavaScript in einem Worker.

## Idee
Drum and Bass mit Hafen-Kram statt Plug-ins: Das Nebelhorn ist der Jump-up-Bass, das Schifferklavier spielt Skanks und die Melodie, die Glockenboje den Arpeggiator,
die Winde die Hi-Hats, die Containertür die Snare, die Mannschaft ruft „Hey“. Der Witz ist trocken: Alle spielen todernst und sehr gut, nur eben mit den falschen Instrumenten.
Das Nebelhorn antwortet auf jede noch so virtuose Melodie mit demselben stoischen „Mööp“.

Je mehr Schwung der Spieler hat (Stufe 0 bis 4), desto mehr Spuren laufen und desto weiter geht die Containertür auf: Auf Stufe 0 klingt der Beat, als liefe er im
geschlossenen Container nebenan (dumpf, leise), auf Stufe 4 steht man direkt vor der Anlage.

| Stufe | kommt dazu |
|---|---|
| 0 | Kick und Snare, Sub mit langen Tönen, leise Winde |
| 1 „Läuft“ | Hi-Hats und Kette, rollender Bass (Schiffsdiesel) |
| 2 „Läuft gut“ | Breakbeat, Akkordeon-Skanks |
| 3 „Läuft bei dir“ | Nebelhorn-Bass (Ruf und Antwort), Glockenboje |
| 4 „Hopfenrausch“ | Melodie auf dem Akkordeon, Mannschaft, Möwe, Ride |

## Fakten
- 174 Schläge pro Minute, 4/4. Beat 0,344828 s, Sechzehntel 0,086207 s, Takt 1,379310 s. Off-Sechzehntel kommen 9 ms später (leichter Swing).
- **E-Dorisch** (E F# G A B C# D). Akkorde Em, D, Bm, G, A. Die Spielklänge (Treffer, Kill, Horn) stehen in D-Dur, das sind dieselben Töne.
- Kick auf den Sechzehnteln 0, 10, 16, 26 (zwei Takte = 32), Snare auf 4, 12, 20, 28.
- Midi: E1 = 28 (41,2 Hz), G1 = 31, A1 = 33, B1 = 35, D2 = 38, E2 = 40, E3 = 52, E4 = 64, E5 = 76.
- **Spielklänge gehen vor.** Schritte leben zwischen 250 Hz und 5 kHz (kurze, trockene Schläge), Schüsse sind breit und laut. Musik darf dort nie eine dichte Wand sein:
  kurze Klänge, Luft dazwischen, kein Dauerrauschen, kein grelles Dauergezischel über 8 kHz.
- Es muss auf Laptop-Lautsprechern genauso funktionieren wie auf Kopfhörern: Jeder Bass braucht auch Obertöne über 150 Hz.
- Der Spieler hört das stundenlang. Nichts darf nach drei Minuten nerven: keine schrillen Resonanzen, keine billigen Rauschwolken, keine Piepser.

## Regeln für Klänge
- Reine Funktionen auf `Float32Array` mit den Bausteinen aus `dsp.js` (gern erweitern lassen: Wünsche an mich, `dsp.js` ändert nur einer). Eigene Helfer gehören in die eigene Datei.
- Mono = `Float32Array`, Stereo = `[L, R]` gleicher Länge. `dsp.SR` = 44100. Tiefes unter 120 Hz immer mittig.
- Zufall nur über `rng(seed)`, also immer dasselbe Ergebnis. Varianten `v` klingen erkennbar gleich, aber nie identisch.
- Der Anschlag sitzt bei 0 (höchstens 1 ms Vorlauf), das Ende läuft ohne Knacken auf null. Spitze zwischen 0,85 und 0,95, keine ungültigen Werte, kein Gleichanteil.
- Rechenzeit zählt, alles entsteht beim Laden: Budget steht je Klang dabei (gemessen mit `hear.mjs`, zweiter Aufruf).
- Stil wie im restlichen Code: dichte, kurze Funktionen, deutsche Kommentare in einfachen ganzen Sätzen, die das Warum erklären. Keine Bibliotheken.

## Prüfen ohne Ohren
`node modules/music/tools/hear.mjs /tmp/bild.png 'drums.kick(0)' 'drums.snare(1)' ...` (im Ordner ~/work/game) rechnet Ausdrücke aus, misst Lautheit, Bänder, Tonhöhe und malt Wellenform
und Spektrogramm. Das Bild mit dem Read-Werkzeug wirklich ansehen. `~/venv/bin/python -I modules/music/tools/hear.py /tmp/b.png --yam datei.wav` fragt zusätzlich das Hörmodell YAMNet,
wonach es klingt (nur ein grober Hinweis, aber „Foghorn“, „Accordion“, „Drum kit“, „Snare drum“, „Bell“, „Whistle“, „Shout“, „Gull, seagull“ sind gute Zeichen).
In `~/venv` gibt es numpy, scipy, librosa, matplotlib für eigene Messungen. Eigene Hilfsskripte gehören nach /tmp, nicht ins Projekt.
