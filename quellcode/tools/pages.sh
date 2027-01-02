#!/bin/bash
# Baut das Paket für die eigene Seite (GitHub Pages) in einen leeren Ordner: bash tools/pages.sh <ordner> [--direkt]
# Ohne --direkt ist es genau das Spiel aus dem Link. Mit --direkt kann man von Browser zu Browser zusammen spielen, ohne Server.
# --direkt nur nach einem Ja zum Online-Modus: Mitspieler sehen gegenseitig ihre IP-Adresse, und zum Finden helfen fremde Vermittler (modules/net/README.md).
set -e
Z=${1:?Zielordner fehlt}; D=$2
cd "$(dirname "$0")/.."
[ -e "$Z" ] && [ -n "$(ls -A "$Z")" ] && { echo "$Z ist nicht leer"; exit 2; }
mkdir -p "$Z"
{ find index.html og.jpg js modules -type f \( -name '*.js' -o -name '*.html' -o -name '*.css' -o -name '*.jpg' \) | grep -vE '(^|/)(test|tests|tools|range|demo|dev|scene|viewer|preview|server|bilder)/|\.test\.|look\.html|viewer|demo\.|/index\.html$'
  [ "$D" = --direkt ] && printf 'modules/net/server/%s.js\n' tab room match judge clean options maps admin; } | sort | while read -r f; do mkdir -p "$Z/$(dirname "$f")"; cp "$f" "$Z/$f"; done
if [ "$D" = --direkt ]; then
  python3 - "$Z/index.html" <<'P'
import re, sys
p = sys.argv[1]; s = open(p, encoding='utf8').read(); m = re.search(r'<script type="module" src="js/main\.js"', s)
if not m: sys.exit('js/main.js steht nicht in index.html')
open(p, 'w', encoding='utf8').write(s[:m.start()] + '<script>globalThis.HOPS_DIRECT = true;</script>\n' + s[m.start():])
P
fi
# Alle Skripte kommen in einen Ordner, dessen Name sich mit jeder Fassung ändert. Sonst mischt der Browser nach einem Update bis zu zehn Minuten lang alte und neue Dateien (so lange merkt er sich, was von GitHub Pages kommt).
# Beim Hochladen den Ordner der vorigen Fassung noch liegen lassen: Wer die alte index.html offen hat, lädt von dort nach.
# Vorne steht die Zeit: Haben zwei Freunde verschiedene Fassungen offen, sieht das Spiel daran, wer von beiden neu laden muss (modules/net/shared/proto.js).
V=v-$(date -u +%y%m%d%H%M)-$(cd "$Z" && find js modules -type f | sort | xargs cat | sha1sum | cut -c1-8)
mkdir "$Z/$V"; mv "$Z/js" "$Z/modules" "$Z/$V/"
sed -i -E "s#(href|src)=\"(js|modules)/#\1=\"$V/\2/#g" "$Z/index.html"
echo "$(find "$Z" -type f | wc -l) Dateien, $(du -sk "$Z" | cut -f1) KB, direkt spielen: $([ "$D" = --direkt ] && echo an || echo aus), Skripte in $V"
