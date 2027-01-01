# Hops Arena

FFA-Shooter im Browser, ähnlich wie Krunker.io, aber mit mehr Skill im Movement: B-Hop, Walljump, Wallrun, Slide, Surfen und Greifhaken.
Low-Poly, reines JavaScript mit three.js, kein Bundler. Spaßprojekt, in Arbeit.

## Online spielen

Das Spiel läuft unter **https://zekrom-cmd.github.io/zhop/** (am Rechner, in Chrome oder Edge).
Wie die Seite eingerichtet ist, steht in [GH-PAGES.md](GH-PAGES.md). Für die lokale Entwicklung gilt weiterhin `npm start`, im Ordner `quellcode`.

**Mit Freunden spielen:** Klick im Menü auf „Mit Freunden“ und schick den Link weiter. Eure Browser verbinden sich direkt miteinander, ohne Server und ohne Konto.
Dabei sehen alle in der Runde gegenseitig ihre IP-Adresse, also schick den Link nur Leuten, denen du vertraust.
Den Kontakt stellen öffentliche Vermittler her (PeerJS, EMQX, Mosquitto, shiftr.io), dazu kommt je eine Anfrage an Google und Cloudflare nach der eigenen Adresse.
Manche Handynetze und strenge Router lassen keine direkte Verbindung zu.

## Aufbau des Repos

| Ordner | Inhalt |
|---|---|
| `index.html`, `og.jpg`, `v-…/` | das fertige Paket für die Seite, von `quellcode/tools/pages.sh` gebaut. Nicht von Hand ändern |
| `quellcode/` | der ganze Quellcode mit Tests und Werkzeugen. **Hier wird gearbeitet** |

## Starten

Zum Spielen reicht Node (getestet mit Version 22), ohne `npm install`:

```sh
cd quellcode
npm start        # dann http://localhost:8123/ in Chrome oder Edge öffnen
```

Direkt per Doppelklick auf `index.html` geht es nicht, weil Browser ES-Module nur über einen Server laden.
three.js kommt vom CDN, ohne Netz springt die Kopie in `js/vendor` ein. „Mit Freunden“ ist nur im Paket für die Seite eingeschaltet.

## Steuerung

| Taste | Aktion |
|---|---|
| W A S D, Maus | laufen, umschauen |
| Leertaste | springen, beim Landen genau getimt = perfekter Hop, an der Wand = Walljump |
| Shift oder C | Slide |
| E | Greifhaken |
| Linke / rechte Maustaste | schießen / zielen |
| 1 bis 5, Q | Waffe wählen, letzte Waffe |
| R, T, Tab, Esc | nachladen, Aufkleber, Rangliste, Pause |
| F, F2 | Vollbild, Bilder pro Sekunde |

Mit Controller (Xbox, PlayStation und andere, die der Browser erkennt) geht es auch: einmal einen Knopf drücken, dann bedient er auch das Menü. Die Belegung steht im Spiel unter „Einstellungen“.

## Testen

Alles im Ordner `quellcode`:

```sh
npm install        # nur für die Browser-Tests, holt Playwright
npm test           # Logik ohne Browser
npm run check      # spielt das ganze Spiel einmal in Chrome durch
```

- `npm run check` nimmt ein installiertes Google Chrome. Findet es keins, vorher `npx playwright install chromium`.
- Die Bilder landen in `/tmp/check-*.png`, die Übersicht `/tmp/check.png` braucht Python mit Pillow. Die Browser-Tests liefen bisher nur unter Linux.
- Andere Karte prüfen: `node tools/check.mjs freibad`.
- Selbst im Spiel herumprobieren: `tools/play.mjs` steuert es per Skript, in der Browser-Konsole hängt alles an `HOPS`.

## Wo was liegt (in `quellcode`)

| Ordner | Inhalt |
|---|---|
| `js/` | Hauptcode: Movement (`move.js`), Kollision (`world.js`), Regeln (`game.js`), Spielarten (`modes.js`), erste Karte (`map.js`), Ablauf (`main.js`) |
| `modules/weapons` | fünf Waffen, Effekte, Sound |
| `modules/music` | Musik |
| `modules/bots` | Bots mit eigener Wegfindung |
| `modules/characters` | Figuren und Skins |
| `modules/ui` | Menü, HUD, Einstellungen |
| `modules/maps` | weitere Karten und Parcours |
| `modules/net` | Online-Modus |
| `test/`, `tools/` | Tests und Werkzeuge |

Die Regeln zwischen den Teilen (Einheiten, Ereignisse, Kartenformat) stehen in [SCHNITTSTELLEN.md](quellcode/SCHNITTSTELLEN.md). Vor Änderungen am Code zuerst dort lesen.
Jedes Modul hat zusätzlich eine eigene README.

## Gut zu wissen

- Das Licht der Karten ist vorberechnet. Nach jeder Änderung an `js/map.js` einmal `node tools/bake.mjs` laufen lassen, bei `modules/maps/<id>.js` stattdessen `node modules/maps/tools/bake.mjs modules/maps/<id>.js`.
- Fehlt ein Modul oder stürzt es beim Laden ab, springt einfacher Ersatz aus `js/basic.js` ein. Sieht das Spiel plötzlich simpel aus, steht der Grund in der Konsole.
- Spiellogik importiert nur `js/math.js`, nie `js/lib.js`, sonst läuft sie nicht mehr in Node.
- Keine Pfade, die mit `/` anfangen: Auf GitHub Pages liegt das Spiel im Unterordner `/zhop/`.
- Texte im Spiel und Kommentare im Code sind auf Deutsch.

## Fremde Teile

three.js 0.170.0 (MIT) und die Schriften Saira Condensed und Saira Stencil One (SIL Open Font License).
Geräuschaufnahmen sind CC0, die Ansagen spricht SVOX Pico (Apache-2.0). Die Herkunft steht in [AUFNAHMEN.md](quellcode/modules/weapons/sound/AUFNAHMEN.md).
