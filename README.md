# Hops Arena

FFA-Shooter im Browser, ähnlich wie Krunker.io, aber mit mehr Skill im Movement: B-Hop, Walljump, Wallrun, Slide, Surfen und Greifhaken.
Low-Poly, reines JavaScript mit three.js, kein Build-Schritt. Grafik und Sound sind fast komplett im Code erzeugt. Spaßprojekt, in Arbeit.

## Online spielen

Sobald GitHub Pages eingeschaltet ist, läuft das Spiel unter **https://zekrom-cmd.github.io/zhop/** (am Rechner, in Chrome oder Edge).
Wie man es einschaltet, steht in [GH-PAGES.md](GH-PAGES.md). Für die lokale Entwicklung gilt weiterhin `npm start`.

## Starten

Zum Spielen reicht Node (getestet mit Version 22), ohne `npm install`:

```sh
npm start        # dann http://localhost:8123/ in Chrome oder Edge öffnen
```

Direkt per Doppelklick auf `index.html` geht es nicht, weil Browser ES-Module nur über einen Server laden.
three.js kommt vom CDN, ohne Netz springt die Kopie in `js/vendor` ein.

## Steuerung

| Taste | Aktion |
|---|---|
| W A S D, Maus | laufen, umschauen |
| Leertaste | springen, beim Landen genau getimt = perfekter Hop, an der Wand = Walljump |
| Shift oder C | Slide |
| E | Greifhaken |
| Linke / rechte Maustaste | schießen / zielen |
| 1 bis 5, Q | Waffe wählen, letzte Waffe |
| R, Tab, Esc | nachladen, Rangliste, Pause |
| F, F2 | Vollbild, Bilder pro Sekunde |

## Testen

```sh
npm install        # nur für die Browser-Tests, holt Playwright
npm test           # Logik ohne Browser, rund 5 Sekunden
npm run check      # spielt das ganze Spiel einmal in Chrome durch, rund 30 Sekunden
```

- `npm run check` nimmt ein installiertes Google Chrome. Findet es keins, vorher `npx playwright install chromium`.
- Die Bilder landen in `/tmp/check-*.png`, die Übersicht `/tmp/check.png` braucht Python mit Pillow. Die Browser-Tests liefen bisher nur unter Linux.
- Andere Karte prüfen: `node tools/check.mjs freibad`.
- Die Zeile `fehlende Module: net` ist normal, der Online-Modus ist noch nicht eingebaut.
- Selbst im Spiel herumprobieren: `tools/play.mjs` steuert es per Skript, in der Browser-Konsole hängt alles an `HOPS`.

## Wo was liegt

| Ordner | Inhalt |
|---|---|
| `js/` | Hauptcode: Movement (`move.js`), Kollision (`world.js`), Regeln (`game.js`), erste Karte (`map.js`), Ablauf (`main.js`) |
| `modules/weapons` | fünf Waffen, Effekte, Sound |
| `modules/bots` | Bots mit eigener Wegfindung, vier Stufen |
| `modules/characters` | Figuren und 17 Skins |
| `modules/ui` | Menü, HUD, Einstellungen |
| `modules/maps` | weitere Karten, bisher das Freibad |
| `modules/net` | Online-Modus, erst angefangen, Bauplan in `DESIGN.md` |
| `test/`, `tools/` | Tests und Werkzeuge |

Die Regeln zwischen den Teilen (Einheiten, Ereignisse, Kartenformat) stehen in [SCHNITTSTELLEN.md](SCHNITTSTELLEN.md). Vor Änderungen am Code zuerst dort lesen.
Fast jedes Modul hat zusätzlich eine eigene README.

## Gut zu wissen

- Das Licht der Karten ist vorberechnet. Nach jeder Änderung an `js/map.js` einmal `node tools/bake.mjs` laufen lassen, bei `modules/maps/<id>.js` stattdessen `node modules/maps/tools/bake.mjs modules/maps/<id>.js`.
- Fehlt ein Modul oder stürzt es beim Laden ab, springt einfacher Ersatz aus `js/basic.js` ein. Läuft das Spiel, sieht aber plötzlich simpel aus, steht der Grund in der Konsole.
- Spiellogik importiert nur `js/math.js`, nie `js/lib.js`, sonst läuft sie nicht mehr in Node.
- Texte im Spiel und Kommentare im Code sind auf Deutsch.

## Fremde Teile

three.js 0.170.0 (MIT) und die Schriften Saira Condensed und Saira Stencil One (SIL Open Font License).
