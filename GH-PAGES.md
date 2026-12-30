# Hops Arena auf GitHub Pages

Ziel-Adresse: https://zekrom-cmd.github.io/zhop/

Es gibt keinen Build. GitHub liefert die Dateien aus dem Hauptordner von `main` so aus, wie sie im Repo liegen.

## Einschalten (einmalig)

1. Im Repo auf **Settings** gehen, dann links auf **Pages**: https://github.com/zekrom-cmd/zhop/settings/pages
2. Unter **Build and deployment** bei **Source** die Option **Deploy from a branch** wählen.
3. Bei **Branch** `main` und daneben **/ (root)** wählen, nicht `/docs`. `index.html` liegt im Hauptordner.
4. **Save** drücken.
5. Ein paar Minuten warten und die Seite neu laden. Oben steht dann die Adresse. Den Fortschritt zeigt der Reiter **Actions**.

Mit einem kostenlosen GitHub-Konto muss das Repo dafür öffentlich sein.

## Neuer Stand

Jeder Push auf `main` geht von selbst online. Browser dürfen Dateien von Pages einige Minuten zwischenspeichern.
Sieht nach einem Update etwas kaputt aus, einmal mit Strg+F5 neu laden.

## Was dafür geändert wurde

- `.nojekyll`: GitHub liefert die Dateien direkt aus, ohne sie vorher durch Jekyll zu schicken.
- `js/main.js`: Verbietet der Browser den Mausfang, nennt der Hinweis auf Pages die Pages-Adresse statt des Claude-Artifacts.
- `modules/maps/tools/viewer.html`: relative statt absolute Importe, damit die Map-Vorschau auch in einem Unterordner lädt.

Movement, Waffen, Bots und Regeln sind unverändert.

## Was getestet wurde (30.12.2026)

Mit einem lokalen Server, der die Dateien wie Pages unter `/zhop/` ausliefert, in Chrome unter Linux:

- Spiel lädt, beide Karten (Kranplatz und Freibad) starten mit 7 Bots, der Sound-Worker läuft.
- Spiel startet auch ohne CDN (Kopie in `js/vendor`) und mit gesperrtem `localStorage`.
- Bei verbotenem Mausfang steht im Hinweis die Pages-Adresse.
- Die Map-Vorschau `viewer.html` lädt.

Dazu im normalen Betrieb: `npm test` (13 Testdateien), `npm run check` und `node test/lock.mjs`, alle grün.

Noch nicht getestet:

- Die echte Adresse, denn Pages war zu dem Zeitpunkt noch nicht eingeschaltet.
- Der Weg über das CDN. Es war in der Testumgebung gesperrt, three.js kam deshalb aus `js/vendor`.

Bekannt und harmlos: Die Konsole meldet einen 404 für `modules/net/index.js`. Der Online-Modus fehlt noch, das Spiel läuft ohne ihn.
