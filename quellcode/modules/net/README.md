# Online-Modus

Freunde kommen per Link in dieselbe Runde, Bots füllen auf. Wie es innen gebaut ist, steht in [DESIGN.md](DESIGN.md).

Es gibt zwei Wege, das Spiel und die Regeln sind dieselben:
- **Direkt, ohne Server und ohne Konto:** Die Browser verbinden sich miteinander, und der Raum läuft bei dem, der ihn aufmacht. Dafür reicht eine Seite wie GitHub Pages. Das ist ausgeschaltet, bis es jemand einschaltet.
- **Über einen Server:** `server/node.mjs` lokal oder `server/worker.js` bei Cloudflare. Nur damit gibt es offene Runden mit Fremden.

## Ausprobieren
Im Hauptordner, ohne npm und ohne Konto:
```
node modules/net/server/node.mjs 8080
```
Dann `http://localhost:8080` in zwei Fenstern öffnen und im Menü auf „Mit Freunden“. Leute im selben WLAN nehmen die Adressen, die der Server beim Start nennt.
Ohne Server und ohne Schalter (Artifact, GitHub Pages) meldet das Modul `off`, und das Menü bietet online nicht an.
Läuft der Server woanders als das Spiel, steht seine Adresse in `globalThis.HOPS_SERVER`, gesetzt vor `js/main.js`.

## Direkt spielen einschalten
```html
<script>globalThis.HOPS_DIRECT = true;</script> <!-- vor js/main.js -->
```
Mehr braucht es nicht, das Menü zeigt den Knopf dann von selbst. Die Seite muss über https laufen und darf nicht im Rahmen einer anderen stecken, sonst bleibt online aus. Wer einen eigenen Server hat, lässt die Zeile weg.

Auf die Seite gehören außer dem Spiel, das offline ohnehin dabei ist:
- `modules/net/index.js`, alles aus `modules/net/client/` und `modules/net/shared/`
- aus `modules/net/server/` nur `tab.js`, `room.js`, `match.js`, `judge.js`, `clean.js`, `options.js`, `maps.js` und `admin.js`

Nicht dazu gehören `test/`, `*.mjs`, `server/worker.js`, `server/wrangler.jsonc` und die beiden Textdateien.

Was man wissen sollte:
- **IP-Adressen:** Wer zusammen spielt, dessen Browser sehen gegenseitig ihre IP-Adresse. Das ist bei jeder direkten Verbindung so. Den Link also nur Leuten schicken, denen man vertraut.
- **Fremde Dienste:** Vor dem Klick auf „Mit Freunden“ oder „Beitreten“ geht keine Verbindung nach außen, auch nicht beim Öffnen eines Einladungslinks. Danach finden sich die Browser über kostenlose öffentliche Vermittler (PeerJS, EMQX, Mosquitto, shiftr.io) und fragen bei Google und Cloudflare nach der eigenen Adresse (STUN).
  Diese Dienste sehen die IP-Adresse und verschlüsselte Nachrichten, sonst nichts. Namen und Spielzüge gehen nie dort durch. Einer davon reicht, die anderen sind Reserve.
- **Nicht jede Leitung geht:** Manche Handynetze und strenge Router lassen keine direkte Verbindung zu. Dann kommt nach etwa fünfzehn Sekunden „Eure Router lassen keine direkte Verbindung zu. Lass jemand anderen den Raum aufmachen.“
- **Der Gastgeber ist der Server:** Macht er zu, übernimmt nach ein paar Sekunden ein anderer, die Punkte fangen dabei neu an. Er braucht rund 1,4 Mbit/s Upload bei sieben Gästen, ein Gast 20 kB/s Download.
- **Nach einem Update:** Hat einer die Seite noch von vorher offen, kommen beide nicht zusammen, und das Spiel sagt, wer neu laden muss. Der Raumcode bleibt dabei derselbe. Das klappt nur mit dem Paket aus `tools/pages.sh`, dort steckt die Fassung im Namen des Ordners mit den Skripten.
- Raumcodes sind fünf Zeichen lang. Wer den Code kennt oder errät, kommt rein.

Ausprobiert ist es mit echten Chrome- und Firefox-Fenstern, auch gemischt, und mit nachgebauten Routern. Noch nie lief es über das echte Internet oder in Safari.

## Einbau
```js
const net = createNet({ bus, settings });
const info = await net.join({ name, skin, room, rules }); // room: '' nächste offene Runde, 'NEU' eigener Raum, sonst Code oder Einladungslink. info: map, rules, room, link
G = net.game({ map, world, weapons });                    // wie createGame, dazu G.online = true
net.leave();                                              // geht jederzeit, auch solange join() noch verbindet oder die Karte lädt
net.rename(name);                                         // auch mitten in der Runde. Alle bekommen das Ereignis rename { id, name, was }
net.vote({ map, rules });                                 // Stimme für die nächste Runde, auch einzeln, '' nimmt sie zurück
```
**Abstimmen:** Nach jeder Runde in einem privaten Raum kommt das Ereignis `votes` mit dem ganzen Stand, nach jeder Stimme noch einmal. Gewinnt eine andere Karte oder Spielart, kommt danach `next { map, rules }`.
Wer das Spiel steuert, lädt dann `net.at.map` und ruft noch einmal `net.game()`. Niemand verlässt dabei den Raum. Einzelheiten in DESIGN.md unter „Abstimmung und Umzug“.

**Admin:** In privaten Räumen darf mitten in der Runde alles umstellen, wer den Schlüssel aus `js/chef.js` hat, egal wer den Raum aufgemacht hat. `createNet({ prove })` bekommt die Funktion, die unterschreibt. `net.admin({ do, … })` schickt einen Befehl, `G.admin` und das Ereignis `admin { rules, boss, fill, level, god }` sagen, was gilt, `boss === 'me'` heißt, wir sind es, `null`, dass keiner da ist. Einzelheiten in DESIGN.md unter „Admin“.

`settings.map`, `settings.bots`, `settings.difficulty` und die Spielart `rules` gelten für den, der den Raum aufmacht. Offene Runden sind immer Frei für alle. Zustände und Ereignis `net` stehen oben in `index.js`.

**Neue Spielart?** Online geht nur, was in `server/options.js` steht, alles andere wird Frei für alle. Hat sie eigene Regeln, die der Mitspieler sehen muss, braucht sie erst eigene Nachrichten, siehe „Spielarten“ in DESIGN.md. Bis dahin gehört in `js/modes.js` `online: false` dazu, sonst bietet das Menü sie für den eigenen Raum an. Ein Test meldet sich, wenn beides nicht zusammenpasst.
Neue Kampfkarten aus `modules/maps` sind von selbst dabei.

## Tests
| Befehl | Prüft | Dauer |
|---|---|---|
| `node --test modules/net/test/*.test.mjs` | Schiedsrichter, Spielerseite, Datenformat, direkte Verbindung mit künstlichem Netz (läuft bei `npm test` mit) | 25 s |
| `node --test modules/net/test/lang/*.test.mjs` | dasselbe länger: ganze Runden und Treffer bei schlechtem Netz | 1 min |
| `node --test modules/net/test/server/rooms.test.mjs` | lokaler Server mit echten WebSockets | 30 s |
| `node --test modules/net/test/server/worker.test.mjs` | derselbe Code im Laufzeitsystem von Cloudflare, alles lokal. Braucht `miniflare` und `esbuild`, siehe Dateikopf | 35 s |
| `node modules/net/test/browser/online.mjs` | zwei Chrome-Fenster spielen über den lokalen Server gegeneinander | 75 s |
| `node modules/net/test/browser/direkt.mjs` | bis zu drei Chrome-Fenster spielen ohne Server, mit Vermittlern auf demselben Rechner. `--nur wort` nimmt nur einen Teil, `--paket ordner` spielt statt der Dateien hier das, was `bash tools/pages.sh ordner --direkt` gebaut hat (geht auch bei `firefox.mjs`) | 6 min |
| `node modules/net/test/browser/firefox.mjs` | Firefox und Chrome spielen ohne Server zusammen, in jeder Mischung. Braucht ein Firefox und `puppeteer-core`, siehe Dateikopf | 90 s |
| `node modules/net/test/lab/run.mjs` | wie glatt Gegner bei schlechter Leitung laufen | 1 min |
| `node modules/net/test/lab/chaos.mjs` | Dauertest: Leitungen reißen und stauen sich, Rechner hängen, Tabs liegen im Hintergrund, und danach muss jeder Client wieder zum Match passen. `1-200` dahinter nimmt andere Seeds, eine einzelne Zahl erzählt genau diesen Lauf | 20 bis 45 s |

## Stand
Online laufen Frei für alle, Waffenleiter, Eilpaket, Nur Sniper, Heiße Kartoffel und Sonderschicht, mit Schwung, Haken, Streaks, Aufklebern, Rangliste, Ping, Rundenwechsel, Umbenennen, Abstimmen über die nächste Runde und Wiederkommen nach einem Abriss. Auch nach dem Neuladen der Seite sind die Punkte noch da.
Scheibenjagd und Parcours spielt man allein.

Für offene Runden mit Fremden fehlt noch etwas: Das Match prüft Tempo, Höhe, Feuerrate, Schaden und freie Sicht, aber wer selbst am Code dreht, kann immer noch besser zielen als alle anderen. Und eine Person kann beliebig viele Räume aufmachen.
