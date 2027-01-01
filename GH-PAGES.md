# Hops Arena auf GitHub Pages

Ziel-Adresse: https://zekrom-cmd.github.io/zhop/

Die Seite ist eingeschaltet. GitHub liefert die Dateien aus dem Hauptordner von `main` so aus, wie sie im Repo liegen.
Im Hauptordner liegt das fertige Paket (`index.html`, `og.jpg`, `v-…/`), der Quellcode steckt in `quellcode/`.

## Einschalten (einmalig)

1. Im Repo auf **Settings** gehen, dann links auf **Pages**: https://github.com/zekrom-cmd/zhop/settings/pages
2. Unter **Build and deployment** bei **Source** die Option **Deploy from a branch** wählen.
3. Bei **Branch** `main` und daneben **/ (root)** wählen, nicht `/docs`. `index.html` liegt im Hauptordner.
4. **Save** drücken.
5. Ein paar Minuten warten und die Seite neu laden. Oben steht dann die Adresse. Den Fortschritt zeigt der Reiter **Actions**.

Mit einem kostenlosen GitHub-Konto muss das Repo dafür öffentlich sein.

## Neuer Stand

```sh
cd quellcode
npm test && npm run check
bash tools/pages.sh /tmp/hops-paket --direkt   # der Zielordner muss leer sein oder fehlen
```

1. `index.html`, `og.jpg` und den neuen Ordner `v-…` aus dem Paket in den Hauptordner des Repos kopieren.
2. Den `v-…`-Ordner der vorigen Fassung noch liegen lassen, den der vorletzten löschen. Browser merken sich Dateien von Pages bis zu zehn Minuten, wer noch die alte `index.html` hat, lädt von dort nach.
3. Den Ordner nicht umbenennen. Am Namen erkennt das Spiel beim Spielen mit Freunden, wer die ältere Fassung offen hat.
4. Auf `main` pushen, den Rest macht GitHub.

`--direkt` schaltet „Mit Freunden“ ein. Ohne den Zusatz ist die Seite rein offline.

## Was auf Pages wichtig ist

- `.nojekyll` im Hauptordner: GitHub liefert die Dateien direkt aus, ohne sie vorher durch Jekyll zu schicken.
- Nur relative Pfade, denn das Spiel liegt im Unterordner `/zhop/`.
- `js/main.js` erkennt `*.github.io` und nennt dann überall die Pages-Adresse.

## Was getestet wurde

Fassung `v-2701011746-893bbbce`, 1.1.2027, mit einem lokalen Server, der die Dateien wie Pages unter `/zhop/` ausliefert, in Chrome unter Linux:

- Spiel lädt, drei Karten (Kranplatz, Bahnhof, Nachtschicht) starten mit 7 Bots, der Sound-Worker läuft.
- Spiel startet auch ohne CDN (Kopie in `js/vendor`) und mit gesperrtem `localStorage`.
- Bei verbotenem Mausfang steht im Hinweis die Pages-Adresse.
- „Mit Freunden“ mit mehreren Chrome-Fenstern auf einem Rechner und eigenem Vermittler: `node modules/net/test/browser/direkt.mjs --paket <ordner>`.
- `npm test` in `quellcode`: 60 Testdateien, alle grün.

Noch nicht getestet:

- „Mit Freunden“ über das echte Internet und in Safari.
- Der Weg über das CDN. Es war in der Testumgebung gesperrt, three.js kam deshalb aus `js/vendor`.

Bekannt und harmlos: Die Konsole meldet einen 404 für `/rooms`. Damit sucht das Spiel einen eigenen Server, den es hier nicht gibt.
