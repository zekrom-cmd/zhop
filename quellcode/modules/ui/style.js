// Aussehen von Menü und HUD. Alles hängt an --u (1px bei 1600 × 900) und im Spiel an --h (= --u mal HUD-Größe).
//
// Leitidee: Das Menü ist ein Containerstapel in Kavalierperspektive, lackiert wie die Container in der Karte. Die Schrift steht
// dabei immer gerade zur Bildfläche und bleibt scharf. Im Spiel tragen Zahlen eine dunkle Kontur statt eines Kastens.
//
// Schrift auf Tafeln wächst mit --u, wird in flachen Fenstern aber nie kleiner als 12px, alles zum Lesen nie kleiner als 13px.
const BASE = `
.hu{--rot:#e5432a;--gelb:#f2ae1e;--blau:#0f5aa6;--petrol:#0e9488;--weiss:#f1f0ea;--pflaume:#7b3257;--gruen:#2e8540;--himmel:#58b7dc;--kleber:#a78fde;--pink:#ff3d8b;--stahl:#8b98a1;--beton:#c9c5ba;
  --dunkel:#242c33;--matt:#56626b;--neon:#d9f20b;--gold:#ffc02e;--tinte:#1a2229;--u:1px;--h:1px;
  position:absolute;inset:0;isolation:isolate;overflow:hidden;pointer-events:none;color:var(--weiss);
  font:500 max(13px,calc(var(--u)*20))/1.25 "Saira Condensed","Arial Narrow","Roboto Condensed",system-ui,sans-serif;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
.hu *,.hu *::before,.hu *::after{box-sizing:border-box}
:where(.hu) :where(button,input){margin:0;border-radius:0;font:inherit;color:inherit;letter-spacing:inherit}
:where(.hu) :where(button){padding:0;border:0;background:none;text-align:inherit;cursor:pointer}
.hu [hidden]{display:none!important}
.hu-layer{position:absolute;inset:0 0 var(--fuss,0px);visibility:hidden} /* --fuss: Balken der Hauptseite am Handy */
.hu-layer.an{visibility:visible}
.hu-st{font-family:"Saira Stencil One",Impact,"Arial Black",sans-serif;font-weight:400;text-transform:uppercase}
`;

/* ------------------------------------------------ Containerstapel */
const STACK = `
.hu-stack{--w:calc(var(--u)*452);position:absolute;left:calc(var(--u)*74);bottom:calc(var(--u)*64);width:var(--w);display:grid;grid-template-columns:repeat(10,1fr);gap:calc(var(--u)*3);pointer-events:auto}
.hu-box{--c:var(--stahl);--t:var(--weiss);text-align:left;--d:calc(var(--u)*24);--out:0px;position:relative;grid-column:span 5;display:block;width:100%;height:calc(var(--u)*96);color:var(--t);
  transform:translate(calc(var(--out)*-1),calc(var(--out)*.7));transition:transform .13s ease-out;outline:none}
.hu-box.ganz{grid-column:span 10}
.hu-box.hoch{height:calc(var(--u)*124)}
.hu-box.flach{height:calc(var(--u)*72)}
.hu-box .hu-front{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:0 calc(var(--u)*24);overflow:hidden;
  background:linear-gradient(90deg,var(--c) calc(var(--u)*9),transparent 0 calc(100% - var(--u)*9),var(--c) 0),
    repeating-linear-gradient(90deg,rgb(255 255 255/.13) 0 calc(var(--u)*1.5),transparent 0 calc(var(--u)*7),rgb(0 0 0/.15) 0 calc(var(--u)*8.5),rgb(0 0 0/.07) 0 calc(var(--u)*13)) var(--c);
  box-shadow:inset 0 calc(var(--u)*4) 0 color-mix(in srgb,var(--c) 78%,#fff),inset 0 calc(var(--u)*-6) 0 color-mix(in srgb,var(--c) 80%,#000)}
/* Oberseite und Türseite liegen in der Tiefe nach rechts oben */
.hu-box::before,.hu-box::after{content:"";position:absolute;transition:width .13s ease-out,height .13s ease-out}
.hu-box::before{left:0;bottom:100%;width:100%;height:calc((var(--d) + var(--out))*.7);transform-origin:0 100%;transform:skewX(-55deg);
  background:repeating-linear-gradient(90deg,rgb(0 0 0/.08) 0 calc(var(--u)*2),transparent 0 calc(var(--u)*20)) color-mix(in srgb,var(--c) 80%,#fff)}
.hu-box::after{left:100%;top:0;height:100%;width:calc(var(--d) + var(--out));transform-origin:0 0;transform:skewY(-35deg);
  background:linear-gradient(90deg,transparent 18%,rgb(255 255 255/.34) 0 25%,transparent 0 36%,rgb(255 255 255/.34) 0 43%,rgb(0 0 0/.3) 0 48%,transparent 0 58%,rgb(255 255 255/.34) 0 65%,transparent 0 76%,rgb(255 255 255/.34) 0 83%,transparent 0) color-mix(in srgb,var(--c) 66%,#000)}
/* Eckbeschläge wie am echten Container */
.hu-box .hu-front::after{content:"";position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(ellipse 34% 30% at 50% 50%,rgb(0 0 0/.55) 96%,transparent) 0 0,radial-gradient(ellipse 34% 30% at 50% 50%,rgb(0 0 0/.55) 96%,transparent) 100% 0,
    radial-gradient(ellipse 34% 30% at 50% 50%,rgb(0 0 0/.55) 96%,transparent) 0 100%,radial-gradient(ellipse 34% 30% at 50% 50%,rgb(0 0 0/.55) 96%,transparent) 100% 100%;
  background-size:calc(var(--u)*12) calc(var(--u)*10);background-repeat:no-repeat}
.hu-box small{display:block;font:700 max(12px,calc(var(--u)*19))/1.1 "Saira Condensed","Arial Narrow",sans-serif;opacity:.92;white-space:nowrap}
.hu-box b{--s:calc(var(--u)*30);display:block;font:400 calc(var(--s)*var(--k,1))/1.08 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hu-box.lang:not(.ganz) b{--s:calc(var(--u)*25);line-height:1;white-space:normal}
.hu-box.ganz b{--s:calc(var(--u)*40)}
.hu-box.hoch b{--s:calc(var(--u)*70);line-height:1}
/* „Mit Freunden“ steht neben „Spielen“, 4 zu 6. Der Satz über „Spielen“ hat dann nur noch gut die halbe Breite und bricht um. */
.hu-box.hoch:not(.ganz){grid-column:span 6}.hu-box.hoch:not(.ganz) .hu-front{padding-top:calc(var(--u)*10)}.hu-box.hoch:not(.ganz) small{white-space:normal;text-wrap:balance}
.hu-box.hoch.freunde{grid-column:span 4;--ecke:42}
.hu-box.freunde .hu-front{padding-inline:calc(var(--u)*18)}
.hu-box.freunde b{--s:calc(var(--u)*32);white-space:normal}
.hu-box.rot{--c:var(--rot)}.hu-box.blau{--c:var(--blau)}.hu-box.petrol{--c:var(--petrol)}.hu-box.pflaume{--c:var(--pflaume)}
.hu-box.gruen{--c:var(--gruen)}.hu-box.himmel{--c:var(--himmel);--t:var(--dunkel)}
.hu-box.klebt{--c:var(--kleber);--t:var(--dunkel)}
.hu-box.gelb{--c:var(--gelb);--t:var(--dunkel)}.hu-box.weiss{--c:var(--weiss);--t:var(--dunkel)}.hu-box.stahl{--c:#7d8b95;--t:#fff}
@media (hover:hover){button.hu-box:hover{--out:calc(var(--u)*9);z-index:40!important}}
button.hu-box:focus-visible,button.hu-box.offen{--out:calc(var(--u)*12);z-index:41!important}
button.hu-box:active{--out:calc(var(--u)*3)}
button.hu-box:focus-visible .hu-front{outline:calc(var(--u)*5) solid var(--dunkel);outline-offset:calc(var(--u)*-9)}
button.hu-box:is(.weiss,.gelb,.himmel):focus-visible .hu-front{outline-color:var(--blau)}
/* Warnstreifen, die an High-Cube-Containern wirklich oben an den Ecken kleben */
.hu-box.hoch .hu-front::before{content:"";position:absolute;left:0;right:0;top:0;height:calc(var(--u)*13);
  background:linear-gradient(90deg,transparent calc(var(--u)*var(--ecke,92)),var(--c) 0 calc(100% - var(--u)*var(--ecke,92)),transparent 0),repeating-linear-gradient(-55deg,var(--gelb) 0 calc(var(--u)*11),var(--dunkel) 0 calc(var(--u)*22))}
/* Namensschild: der weiße Container oben */
.hu-namebox .hu-front{padding-right:calc(var(--u)*76)}
.hu-namebox input{width:100%;height:calc(var(--u)*50);margin-top:calc(var(--u)*-4);padding:0;border:0;background:none;outline:none;color:var(--dunkel);font:400 calc(var(--u)*38*var(--k,1))/1.1 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase;user-select:text;-webkit-user-select:text}
.hu-namebox input::placeholder{color:#8b98a1;opacity:1}
.hu-namebox:focus-within .hu-front{outline:calc(var(--u)*5) solid var(--blau);outline-offset:calc(var(--u)*-5)}
.hu-namebox small{color:var(--matt)}
.hu-dice{position:absolute;right:calc(var(--u)*20);top:50%;width:calc(var(--u)*48);height:calc(var(--u)*48);margin-top:calc(var(--u)*-24);display:grid;place-items:center;color:var(--matt);z-index:2}
.hu-dice svg{width:calc(var(--u)*34);height:calc(var(--u)*34);transition:transform .25s}
.hu-dice:hover{color:var(--dunkel)}.hu-dice:hover svg{transform:rotate(90deg)}
.hu-dice:focus-visible{outline:calc(var(--u)*3) solid var(--blau)}
/* Einmal beim Öffnen: der Stapel wird von unten nach oben aufgesetzt */
@keyframes hu-drop{from{translate:0 calc(var(--u)*-46);opacity:0}60%{opacity:1}to{translate:0 0;opacity:1}}
.hu-stack.neu .hu-box{animation:hu-drop .24s cubic-bezier(.3,.9,.5,1) backwards;animation-delay:calc(var(--r)*45ms)}
/* Dachschild der Fahrschule auf dem obersten Container, die Blinker melden sich beim Betreten des Menüs und beim Zeigen */
.hu-schild{position:absolute;left:calc(var(--u)*18);bottom:calc(100% + var(--u)*6);z-index:30;width:calc(var(--u)*412);height:calc(var(--u)*94);outline:none;transform-origin:50% 100%;transition:transform .13s ease-out}
.hu-schild::before{content:"";position:absolute;left:0;bottom:0;width:calc(100% + var(--u)*12);height:calc(100% + var(--u)*8);background:linear-gradient(#fff calc(var(--u)*8),#b9b5a9 0);
  clip-path:polygon(0 100%,calc(var(--u)*22) calc(var(--u)*8),calc(var(--u)*34) 0,calc(100% - var(--u)*22) 0,100% calc(100% - var(--u)*8),calc(100% - var(--u)*12) 100%)}
.hu-schild > span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:calc(var(--u)*14);color:#c93119;background:linear-gradient(var(--rot) calc(var(--u)*6),var(--weiss) 0 calc(100% - var(--u)*6),var(--rot) 0);clip-path:polygon(0 100%,calc(var(--u)*22) 0,calc(100% - var(--u)*22) 0,100% 100%)}
.hu-schild small{display:block;font-weight:700;font-size:max(12px,calc(var(--u)*19));line-height:1.1;color:var(--dunkel);white-space:nowrap}
.hu-schild b{display:block;font:400 calc(var(--u)*45)/1 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase;white-space:nowrap}
.hu-schild i{flex:none;width:calc(var(--u)*24);height:calc(var(--u)*24);border-radius:50%;background:#a87414;box-shadow:inset 0 0 0 calc(var(--u)*3) var(--dunkel)}
@keyframes hu-blinker{0%,49%{background:#ffcf4a;box-shadow:inset 0 0 0 calc(var(--u)*3) var(--dunkel),0 0 0 calc(var(--u)*6) rgb(242 174 30/.4)}50%,to{background:#a87414;box-shadow:inset 0 0 0 calc(var(--u)*3) var(--dunkel)}}
.hu-layer.an .hu-schild i{animation:hu-blinker .72s .9s 3}
.hu-layer.an .hu-schild:is(:hover,:focus-visible) i{animation-iteration-count:infinite}
.hu-schild:is(:hover,:focus-visible){transform:scale(1.045)}
.hu-schild:active{transform:scale(1.01)}
.hu-schild:focus-visible{--f:calc(var(--u)*4);filter:drop-shadow(var(--f) 0 0 var(--blau)) drop-shadow(calc(var(--f)*-1) 0 0 var(--blau)) drop-shadow(0 calc(var(--f)*-1) 0 var(--blau))}
.hu-stack.neu .hu-schild{animation:hu-drop .24s .29s cubic-bezier(.3,.9,.5,1) backwards}
/* Ganz oder gar nicht: Darunter passt es samt Tiefe nicht mehr über den Stapel (Test „Dachschild“ in demo/clicks.mjs) */
@media (max-height:399px){.hu-schild{display:none}}
@media (max-height:518px){.hu.narrow .hu-schild{display:none}}
.hu-fs{position:absolute;right:calc(var(--u)*28);top:calc(var(--u)*24);width:calc(var(--u)*52);height:calc(var(--u)*52);display:grid;place-items:center;pointer-events:auto}
.hu-fs{background:var(--weiss);color:var(--dunkel)}
.hu-fs svg{width:55%;height:55%}
.hu-fs:hover{background:#fff}.hu-fs:focus-visible{outline:calc(var(--u)*4) solid var(--blau);outline-offset:calc(var(--u)*2)}
`;

/* ------------------------------------------------------ Tafel am Kran */
const BOARD = `
.hu-board{--b:820;position:absolute;left:calc(var(--u)*606);right:calc(var(--u)*60);top:calc(var(--u)*104);max-width:calc(var(--u)*var(--b));max-height:calc(100% - var(--u)*168);display:flex;flex-direction:column;pointer-events:auto;color:var(--dunkel);z-index:60}
.hu-board::before{content:"";position:absolute;left:0;right:0;bottom:100%;height:calc(var(--u)*400);pointer-events:none;
  background:linear-gradient(90deg,transparent 12%,var(--tinte) 0 calc(12% + var(--u)*4),transparent 0 calc(88% - var(--u)*4),var(--tinte) 0 88%,transparent 0)}
.hu-board::after{content:"";position:absolute;left:6%;right:6%;bottom:100%;height:calc(var(--u)*16);background:repeating-linear-gradient(-55deg,var(--gelb) 0 calc(var(--u)*15),var(--dunkel) 0 calc(var(--u)*30))}
@keyframes hu-kran{from{transform:translateY(-104%) rotate(.6deg)}70%{transform:translateY(0) rotate(-.35deg)}to{transform:none}}
.hu-board.neu{animation:hu-kran .3s cubic-bezier(.2,.8,.4,1);transform-origin:50% -60%}
.hu-board header{flex:none;display:flex;align-items:center;gap:calc(var(--u)*18);padding:calc(var(--u)*14) calc(var(--u)*18) calc(var(--u)*14) calc(var(--u)*30);background:var(--c,var(--dunkel));color:var(--t,var(--weiss))}
.hu-board h2{flex:1;margin:0;font:400 calc(var(--u)*36)/1.1 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-board .hu-zu{flex:none;padding:calc(var(--u)*7) calc(var(--u)*18);background:rgb(0 0 0/.22);color:inherit;font-weight:700}
.hu-board .hu-zu:hover{background:rgb(0 0 0/.36)}.hu-board .hu-zu:focus-visible{outline:calc(var(--u)*4) solid;outline-offset:calc(var(--u)*2)}
.hu-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;--bg:var(--weiss);--pad:calc(var(--u)*30);--top:calc(var(--u)*24);padding:var(--top) var(--pad) 0;background:var(--bg);scrollbar-color:var(--stahl) transparent}
/* Unten läuft die Seite aus, solange noch etwas kommt. Am Ende ist es nur der Rand. */
.hu-body::after{content:"";position:sticky;bottom:0;z-index:1;display:block;height:calc(var(--u)*42);margin:0 calc(var(--pad)*-1);background:linear-gradient(transparent,var(--bg) 82%);pointer-events:none}
[role=radio] :is(canvas,.hu-leer){pointer-events:none}
.hu-body{scroll-padding:calc(var(--u)*76) 0 calc(var(--u)*50)}
.hu-body :focus-visible{outline:calc(var(--u)*4) solid var(--blau);outline-offset:calc(var(--u)*2)}
.hu-body .hu-zeile > :is(input,.hu-schalter):focus{outline-offset:calc(var(--u)*-1)} /* sonst liegt der Rahmen auf dem Satz darunter */
.hu-body p{margin:0 0 calc(var(--u)*16);max-width:62ch;color:var(--matt)}
.hu-body .hu-link{max-width:none;padding:calc(var(--u)*14) calc(var(--u)*18);background:#fff;color:var(--dunkel);font-weight:700;overflow-wrap:anywhere;user-select:all;-webkit-user-select:all}
.hu-body h3{margin:calc(var(--u)*22) 0 calc(var(--u)*8);font-size:calc(var(--u)*24);font-weight:800;line-height:1.1}
.hu-body > h3:first-child{margin-top:0}

.hu-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(calc(var(--u)*340),1fr));gap:calc(var(--u)*18)}
.hu-karte{position:relative;display:grid;align-content:start;background:#fff;border:calc(var(--u)*4) solid transparent;color:var(--dunkel)}
.hu-karte{background:#fff}
.hu-karte canvas,.hu-karte .hu-leer{display:block;width:100%;aspect-ratio:16/10;background:linear-gradient(#bcd8e6,#e9e4d6)}
.hu-karte b{padding:calc(var(--u)*8) calc(var(--u)*14) calc(var(--u)*9);font:400 calc(var(--u)*25)/1.1 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-karte:hover{border-color:var(--stahl)}
.hu-karte[aria-checked=true]{border-color:var(--c);background:var(--c);color:var(--t)}
/* Der Haken sagt auch ohne Farbe, was gewählt ist */
.hu-karte[aria-checked=true]::before{content:"";position:absolute;left:0;top:0;z-index:1;width:max(18px,calc(var(--u)*34));aspect-ratio:1;background:var(--c)}
.hu-karte[aria-checked=true]::after{content:"";position:absolute;left:0;top:0;z-index:1;width:max(18px,calc(var(--u)*34));aspect-ratio:1;background:var(--t);clip-path:polygon(16% 50%,28% 38%,42% 52%,72% 22%,84% 34%,42% 76%)}
/* Kartenwahl: vier Spalten, sobald es mehr als drei Kampf-Karten gibt. Parcours und Üben teilen sich eine Reihe, wenn es passt:
   --z ist die Zahl der Karten im Abschnitt, --v die der Spalten, die der Abschnitt davor schon hat. */
.hu-karten{--n:3;display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:calc(var(--u)*20) calc(var(--u)*18)}
.hu:not(.narrow) .hu-karten:has(.kampf .hu-karte:nth-child(4)){--n:4}
.hu-karten section{--s:var(--n);grid-column:span var(--s);grid-row:span 2;display:grid;grid-template-rows:auto auto;grid-template-rows:subgrid;row-gap:0}
.hu-karten .kampf:has(+ .ueben){--s:min(var(--z),var(--n))}
.hu-karten .parcours:has(+ .ueben){--s:clamp(2,var(--z),var(--n))}
.hu-karten section + .ueben{--s:calc(var(--n) - mod(var(--v),var(--n)))}
.hu-karten .hu-grid{grid-template-columns:repeat(var(--s),minmax(0,1fr));row-gap:calc(var(--u)*15)}
.hu:not(.narrow,.flach) .hu-body:has(.hu-karten)::after{height:calc(var(--u)*18)} /* so passen acht Kampf-Karten samt Parcours und Fahrschule ohne Rollen */
.hu-karten .hu-karte{container-type:inline-size;grid-template:auto auto 1fr/minmax(0,1fr);scroll-margin:calc(var(--u)*70) 0 calc(var(--u)*48)}
.hu-karten .hu-karte > :first-child{grid-area:1/1;aspect-ratio:16/9;object-fit:contain}
/* Die schmale Schrift, so passt auch „Kranplatz bei Nacht“ in eine Zeile */
.hu-karten b{padding:3cqw 5.8cqw 3.8cqw;font:800 clamp(12px,12.4cqw,calc(var(--u)*29))/1.1 "Saira Condensed","Arial Narrow",sans-serif;text-transform:none}
.hu-kopf{display:flex;flex-wrap:wrap;align-items:baseline;align-content:start;gap:0 calc(var(--u)*14);padding-bottom:calc(var(--u)*8)}
.hu-kopf h3{margin:0;font:400 calc(var(--u)*24)/1.2 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-kopf p{display:grid;margin:0;line-height:1.2}
.hu-kopf p > *{grid-area:1/1;visibility:hidden}
.hu-kopf p > .an{visibility:inherit}
.hu-karten.eins h3{display:none}
.hu-zeiten{display:grid;grid-auto-flow:column;justify-content:start;gap:7cqw;padding:0 5.8cqw calc(var(--u)*9);font-weight:800;font-size:clamp(13px,10cqw,calc(var(--u)*24));line-height:1.1;white-space:nowrap}
.hu-zeiten small{display:block;font-size:clamp(12px,7cqw,calc(var(--u)*17));font-weight:500;color:var(--matt)}
[aria-checked=true] .hu-zeiten small{color:inherit}
.hu-fertig{--e:min(var(--u),.42cqw);--min:12px;z-index:1;grid-area:1/1;place-self:end;margin:0 3cqw 2.5cqw 0;background:#fff;border-radius:calc(var(--u)*6);transform:rotate(-4deg)}
.hu-fertig .hu-stempel{display:block;transform:none}
.hu-skins{grid-template-columns:repeat(auto-fill,minmax(calc(var(--u)*138),1fr));gap:calc(var(--u)*12)}
.hu-skins .hu-karte :is(canvas,.hu-leer){aspect-ratio:3/4;background:linear-gradient(#cfe3ec,#ece7da)}
.hu-skins .hu-karte b{padding:calc(var(--u)*6) calc(var(--u)*8) calc(var(--u)*8);font:700 max(12px,calc(var(--u)*18))/1.1 "Saira Condensed","Arial Narrow",sans-serif;text-transform:none}

.hu-waffe{display:grid;width:100%;grid-template-columns:calc(var(--u)*190) 1fr calc(var(--u)*190);gap:0 calc(var(--u)*22);align-items:center;padding:calc(var(--u)*10) calc(var(--u)*16);border-left:calc(var(--u)*8) solid transparent}
.hu-waffe + .hu-waffe{margin-top:calc(var(--u)*6)}
.hu-waffe:hover{background:#fff}
.hu-waffe[aria-checked=true]{background:#fff;border-left-color:var(--petrol)}
.hu-waffe svg,.hu-waffe canvas{width:100%;height:calc(var(--u)*74);object-fit:contain}
.hu-waffe b{display:inline-block;margin-right:calc(var(--u)*10);font:400 calc(var(--u)*27)/1.1 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-waffe em{font-style:normal;font-weight:700}
.hu-waffe i{display:block;font-style:normal;color:var(--matt);line-height:1.2}
/* Spielarten: zwei nebeneinander. Bei ungerader Zahl nimmt die erste die ganze Reihe, dann bleibt unten keine allein. */
.hu-board:has(.hu-arten){--b:934}
.hu-body:has(.hu-arten)::after{height:calc(var(--u)*18)}
.hu-arten{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:calc(var(--u)*12)}
.hu-arten > :first-child:nth-last-child(odd){grid-column:1/-1}
.hu-art{position:relative;display:grid;grid-template-columns:calc(var(--u)*50) minmax(0,1fr);gap:calc(var(--u)*14);align-content:start;padding:calc(var(--u)*11) calc(var(--u)*13) calc(var(--u)*12);background:#fff;border:calc(var(--u)*4) solid transparent;color:var(--dunkel)}
.hu-art:hover{border-color:var(--stahl)}
.hu-art[aria-checked=true]{background:var(--himmel);border-color:var(--himmel);box-shadow:inset calc(var(--u)*7) 0 0 var(--dunkel)}
.hu-art svg{display:block;width:100%;overflow:visible}
.hu-art b{font:400 calc(var(--u)*25)/1.15 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
/* „Neu“ an Karten, Spielarten und Aufklebern */
.hu-neu{position:absolute;right:calc(var(--u)*4);top:calc(var(--u)*4);padding:0 calc(var(--u)*8);background:#c93119;color:#fff;font-style:normal;font-weight:800}
.hu-art .hu-neu{right:0;top:0}
.hu-art i{display:block;margin-top:calc(var(--u)*2);max-width:66ch;font-style:normal;color:var(--matt);line-height:1.22}
.hu-art[aria-checked=true] i{color:inherit}
.hu-wert{display:grid;grid-template-columns:4.6em 1fr;gap:calc(var(--u)*10);align-items:center;font-size:max(12px,calc(var(--u)*17));line-height:1.35}
.hu-wert u{display:block;height:calc(var(--u)*9);background:var(--beton);text-decoration:none}
.hu-wert u::before{content:"";display:block;height:100%;width:var(--v);background:var(--dunkel)}

/* Klebt oben. Der Browser rechnet den Rand der Seite mit, deshalb --top. */
.hu-tabs{position:sticky;top:calc(var(--top)*-1);z-index:2;display:flex;flex-wrap:wrap;gap:calc(var(--u)*4);margin:calc(var(--top)*-1) calc(var(--pad)*-1) calc(var(--u)*22);padding:calc(var(--u)*10) calc(var(--u)*30) 0;background:var(--beton)}
.hu-tabs button{padding:calc(var(--u)*7) calc(var(--u)*16) calc(var(--u)*8);font-weight:700;color:var(--dunkel)}
.hu-tabs button:hover{background:rgb(255 255 255/.45)}
.hu-tabs button[aria-selected=true]{background:var(--weiss)}
.hu-zeile{display:grid;grid-template-columns:minmax(calc(var(--u)*150),1fr) minmax(0,1.7fr) calc(var(--u)*88);gap:calc(var(--u)*6) calc(var(--u)*18);align-items:center;min-height:calc(var(--u)*50)}
.hu-zeile > label,.hu-zeile > .hu-l{font-weight:700}
.hu-zeile small{grid-column:2/-1;margin:calc(var(--u)*-5) 0 calc(var(--u)*14);font-size:max(13px,calc(var(--u)*18));line-height:1.2;color:var(--matt)}
.hu-zeile > .hu-knopf{justify-self:start}
.hu-zeile output{font-weight:700;text-align:right;white-space:nowrap}
.hu-zahl{width:100%;height:calc(var(--u)*38);padding:0 calc(var(--u)*8);border:calc(var(--u)*2) solid var(--stahl);background:#fff;text-align:right;font-weight:700;border-radius:0;user-select:text;-webkit-user-select:text;appearance:textfield;-moz-appearance:textfield}
.hu-zahl::-webkit-inner-spin-button{display:none}
/* Schieber: ein Container, der sich mit Farbe füllt */
.hu input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:calc(var(--u)*26);margin:0;background:none;cursor:pointer}
.hu input[type=range]::-webkit-slider-runnable-track{height:calc(var(--u)*18);background:repeating-linear-gradient(90deg,rgb(255 255 255/.16) 0 calc(var(--u)*2),transparent 0 calc(var(--u)*6),rgb(0 0 0/.14) 0 calc(var(--u)*8),transparent 0 calc(var(--u)*11)),linear-gradient(90deg,var(--blau) var(--v,50%),var(--beton) 0)}
.hu input[type=range]::-moz-range-track{height:calc(var(--u)*18);background:repeating-linear-gradient(90deg,rgb(255 255 255/.16) 0 calc(var(--u)*2),transparent 0 calc(var(--u)*6),rgb(0 0 0/.14) 0 calc(var(--u)*8),transparent 0 calc(var(--u)*11)),linear-gradient(90deg,var(--blau) var(--v,50%),var(--beton) 0)}
.hu input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:calc(var(--u)*16);height:calc(var(--u)*32);margin-top:calc(var(--u)*-7);border:0;border-radius:0;background:var(--dunkel)}
.hu input[type=range]::-moz-range-thumb{width:calc(var(--u)*16);height:calc(var(--u)*32);border:0;border-radius:0;background:var(--dunkel)}
.hu-wahl{display:flex;flex-wrap:wrap;gap:calc(var(--u)*4)}
.hu-wahl button{flex:1 1 auto;padding:calc(var(--u)*7) calc(var(--u)*14);background:var(--beton);color:var(--dunkel);font-weight:700;text-align:center}
.hu-wahl button{background:var(--beton);text-align:center}
.hu-wahl button:hover{background:#dcd9d0}
.hu-wahl button[aria-checked=true]{background:var(--blau);color:var(--weiss)}
.hu-schalter{justify-self:start;position:relative;width:calc(var(--u)*66);height:calc(var(--u)*32)}
.hu-schalter{background:var(--stahl)}
.hu-schalter::after{content:"";position:absolute;left:calc(var(--u)*4);top:calc(var(--u)*4);width:calc(var(--u)*26);height:calc(var(--u)*24);background:var(--weiss);transition:transform .12s}
.hu-schalter[aria-checked=true]{background:var(--petrol)}
.hu-schalter[aria-checked=true]::after{transform:translateX(calc(var(--u)*32))}
.hu-knopf{display:inline-block;padding:calc(var(--u)*10) calc(var(--u)*22);font-weight:700}
.hu-knopf{background:var(--dunkel);color:var(--weiss)}
.hu-knopf:hover{background:#35414b}
.hu-knopf.rot{background:var(--rot)}.hu-knopf.rot:hover{background:#f05539}
.hu-knopf.blau{background:var(--blau)}.hu-knopf.blau:hover{background:#176cc2}
.hu-knopf.gelb{background:var(--gelb);color:var(--dunkel)}.hu-knopf.gelb:hover{background:#ffc33d}
.hu-knopf.still{background:var(--beton);color:var(--dunkel)}.hu-knopf.still:hover{background:#dcd9d0}
/* Offene Runde, eigener Raum und Code: enger gesetzt, damit alles ohne Rollen auf die Tafel passt */
.hu-online h3{margin-top:calc(var(--u)*16)}.hu-online p{margin-bottom:calc(var(--u)*10)}
.hu-body:has(> .hu-online:not([hidden]))::after{height:calc(var(--u)*24)}
.hu-reihe{display:flex;flex-wrap:wrap;gap:calc(var(--u)*10);align-items:center}
.hu-feld{height:calc(var(--u)*46);width:calc(var(--u)*220);padding:0 calc(var(--u)*14);border:calc(var(--u)*3) solid var(--stahl);background:#fff;font-weight:700;border-radius:0;user-select:text;-webkit-user-select:text}
.hu-feld::placeholder{color:#7d8b95;opacity:1}
.hu-taste{display:grid;grid-template-columns:minmax(calc(var(--u)*150),1fr) repeat(2,minmax(0,1fr));gap:calc(var(--u)*8);align-items:center;min-height:calc(var(--u)*46)}
.hu-taste > span{font-weight:700}
.hu-taste button{height:calc(var(--u)*38);background:#fff;text-align:center;font-weight:700;box-shadow:inset 0 calc(var(--u)*-3) 0 var(--beton);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hu-taste button:empty{background:none;box-shadow:inset 0 0 0 calc(var(--u)*2) var(--beton)}
.hu-taste button:hover{background:#fdf3dc}
.hu-taste button.wartet{background:var(--gelb);box-shadow:none}
.hu-meldung{min-height:1.3em;font-weight:700;color:#b3270f}
.hu-meldung.gut{color:#0a6b62}
.hu-meldung > button{margin-left:calc(var(--u)*12);padding:calc(var(--u)*3) calc(var(--u)*12)}
.hu-meldung.klebt{position:sticky;z-index:1;margin-inline:calc(var(--pad)*-1);padding:calc(var(--u)*8) var(--pad);background:var(--weiss);box-shadow:0 calc(var(--u)*3) 0 var(--beton)}
/* Schießstand */
.hu-probe{position:relative;height:calc(var(--u)*188);margin-bottom:calc(var(--u)*14);overflow:hidden;background:linear-gradient(90deg,#c3bfb4 0 34%,var(--blau) 0 60%,#2c343b 0 80%,#9fd4e0 0);cursor:none;touch-action:none}
.hu-probe > canvas{position:absolute;left:50%;top:50%;pointer-events:none}
.hu-probe > span{position:absolute;left:34%;top:calc(var(--u)*9);width:26%;color:var(--weiss);font-weight:700;text-align:center;transition:opacity .2s}
.hu-probe > span.weg{opacity:0}
.hu-probe > i{position:absolute;width:6px;height:6px;margin:-3px;border-radius:50%;background:var(--tinte);animation:hu-loch 1.5s linear forwards}
@keyframes hu-loch{0%,60%{opacity:.85}to{opacity:0}}
.hu-figur{position:absolute;bottom:0;width:calc(var(--u)*132);height:calc(var(--u)*176);margin-left:calc(var(--u)*-66);transition:transform .22s ease-in}
.hu-figur canvas{display:block;width:100%;height:100%}
.hu-figur.weg{transform:translateY(-130%) rotate(35deg);transition:transform .3s ease-out}
.hu-farben{display:flex;gap:calc(var(--u)*6)}
.hu-farben button{width:calc(var(--u)*36);height:calc(var(--u)*32);background:var(--f);box-shadow:inset 0 0 0 calc(var(--u)*2) rgb(0 0 0/.35)}
.hu-farben button[aria-checked=true]{box-shadow:inset 0 0 0 calc(var(--u)*2) #fff,0 0 0 calc(var(--u)*4) var(--blau)}
`;

/* ------------------------------------------------------------------ HUD */
const HUD = `
.hu-game{font-size:calc(var(--h)*20);font-weight:700}
.hu-game > *{position:absolute;contain:layout style}
/* Im Todesbild bleiben nur Uhr, Rangliste und Killfeed stehen */
.hu-game.tot > :not(.hu-rang,.hu-zeit,.hu-feed){visibility:hidden!important}
.hu-rand,.hu-richtung,.hu-dmg{will-change:opacity,transform}
.hu-z{color:#fff;font-weight:800;line-height:.9;letter-spacing:-.01em;-webkit-text-stroke:calc(var(--h)*7) var(--tinte);paint-order:stroke fill}
.hu-k{color:#fff;font-weight:700;-webkit-text-stroke:calc(var(--h)*5) var(--tinte);paint-order:stroke fill}
.hu-hp{left:calc(var(--h)*34);bottom:calc(var(--h)*30);width:calc(var(--h)*272)}
.hu-hp .hu-z{font-size:calc(var(--h)*70);display:flex;align-items:flex-end;gap:calc(var(--h)*10)}
.hu-hp svg{width:calc(var(--h)*46);height:calc(var(--h)*46);margin-bottom:calc(var(--h)*6);overflow:visible;color:var(--petrol)}
.hu-bar{position:relative;height:calc(var(--h)*24);margin-top:calc(var(--h)*7);background:rgb(26 34 41/.72);box-shadow:0 0 0 calc(var(--h)*3) var(--tinte);overflow:hidden}
.hu-bar i{position:absolute;inset:0;transform-origin:0 0;background:var(--petrol)}
.hu-bar i.weg{background:#fff;transition:transform .35s .12s ease-out}
.hu-bar::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 calc(10% - var(--h)*3),rgb(0 0 0/.34) 0 calc(10% - var(--h)*1.5),rgb(255 255 255/.2) 0 10%),linear-gradient(rgb(255 255 255/.24) 22%,transparent 0 78%,rgb(0 0 0/.2) 0)}
/* Was ein Kill an Leben bringt */
.hu-hp .hu-heil{align-self:flex-start;color:#6fe36b;font:inherit;font-size:.5em;line-height:1.1;opacity:0;transition:opacity .25s}
.hu-hp .hu-heil.an{opacity:1;transition:none}
.hu-heil.tick{animation:hu-tick .22s ease-out}.hu-heil.tack{animation:hu-tack .22s ease-out}
.hu-hp.knapp .hu-z{color:#ffb3a3}.hu-hp.knapp svg{color:var(--rot)}
.hu-hp.knapp .hu-bar i.da{background:var(--rot)}
.hu-hp.schutz .hu-bar i.da{background:#fff}

.hu-ammo{right:calc(var(--h)*34);bottom:calc(var(--h)*30);width:calc(var(--h)*420);text-align:right}
.hu-ammo .hu-z{font-size:calc(var(--h)*70)}
.hu-ammo .hu-z span{font-size:calc(var(--h)*34);margin-left:calc(var(--h)*6)}
.hu-ammo .hu-k{font-size:calc(var(--h)*22);line-height:1.2}
.hu-ammo.leer .hu-z b{color:#ff8a72}
.hu-ammo b{font-weight:inherit}
.hu-slots{display:flex;justify-content:flex-end;gap:calc(var(--h)*4);margin-top:calc(var(--h)*8)}
.hu-slot{position:relative;flex:0 0 calc(var(--h)*62);height:calc(var(--h)*36);background:rgb(26 34 41/.72);color:#fff}
.hu-gun{display:block;background:currentColor;-webkit-mask:var(--g) center/contain no-repeat;mask:var(--g) center/contain no-repeat}
.hu-slot .hu-gun{position:absolute;inset:calc(var(--h)*5) calc(var(--h)*5) calc(var(--h)*3) calc(var(--h)*13)}
.hu-slot em{position:absolute;left:calc(var(--h)*4);top:0;font:800 max(10px,calc(var(--h)*15))/1.2 "Saira Condensed","Arial Narrow",sans-serif}
.hu-slot.an{flex-basis:calc(var(--h)*92);height:calc(var(--h)*48);margin-top:calc(var(--h)*-12);background:var(--weiss);color:var(--dunkel);box-shadow:0 0 0 calc(var(--h)*3) var(--tinte)}
.hu-slot.leer:not(.an){color:#ff9c88}
.hu-slot.kalt .hu-gun{opacity:.45}

.hu-tempo{left:50%;bottom:calc(var(--h)*20);width:calc(var(--h)*420);margin-left:calc(var(--h)*-210);text-align:center}
.hu-tempo .hu-zahlen{position:relative;display:inline-block;font-size:calc(var(--h)*86)}
.hu-tempo .hu-kmh{position:absolute;left:100%;bottom:calc(var(--h)*7);margin-left:calc(var(--h)*10);font-size:calc(var(--h)*22);line-height:1;white-space:nowrap}
/* Was der letzte Hop gebracht hat, liest sich mit der Zeile darunter: Hop +3 km/h */
.hu-tempo .hu-plus{position:absolute;left:100%;top:calc(var(--h)*13);margin-left:calc(var(--h)*10);font-size:calc(var(--h)*22);line-height:1;white-space:nowrap}
.hu-plus b{font-weight:800}.hu-plus.neg b{color:#ff9c88}
/* Die letzten Hops als Balken: Höhe = Tempo, neongelb = perfekt, rot = Tempo verloren. Breite über width, denn flex-basis zählt Firefox beim Rahmen nicht mit, dann liegen sie auf der Zahl */
.hu-spur{position:absolute;right:100%;bottom:calc(var(--h)*8);height:calc(var(--h)*58);margin-right:calc(var(--h)*14);display:flex;align-items:flex-end;gap:calc(var(--h)*5)}
.hu-spur i{flex:none;width:calc(var(--h)*9);height:100%;transform-origin:50% 100%;background:#fff;box-shadow:0 0 0 calc(var(--h)*2.5) var(--tinte);transform:scaleY(.08);opacity:0}
.hu-spur i.voll{opacity:1}.hu-spur i.perfekt{background:var(--neon)}.hu-spur i.schlecht{background:var(--rot)}
.hu-tempo .hu-kette{position:absolute;display:block;left:50%;transform:translateX(-50%);white-space:nowrap;bottom:100%;margin-bottom:calc(var(--h)*3);min-height:1.1em;font-size:calc(var(--h)*32);line-height:1.1;color:var(--neon)}
/* Schwung: füllt sich mit Tricks und Tempo, jede Stufe vervielfacht die Punkte */
.hu-schwung{position:relative;width:calc(var(--h)*300);margin:calc(var(--h)*8) auto 0;transition:opacity .3s}
.hu-gold{--e:var(--h);position:relative;display:block;height:calc(var(--e)*13);background:rgb(26 34 41/.72);box-shadow:0 0 0 calc(var(--e)*3) var(--tinte);overflow:hidden}
.hu-gold i{position:absolute;inset:0;transform-origin:0 0;background:var(--gold)}
.hu-gold u{position:absolute;top:0;bottom:0;width:calc(var(--e)*3);margin-left:calc(var(--e)*-1.5);background:var(--tinte)}
.hu-schwung .hu-k{display:flex;justify-content:space-between;height:calc(var(--h)*25);font-size:max(11px,calc(var(--h)*21));line-height:calc(var(--h)*27);color:var(--gold)}
@keyframes hu-auf{from{transform:scale(1.22)}to{transform:none}}
@keyframes hu-blitz{from{filter:brightness(2.2)}to{filter:none}}
.hu-schwung.auf .hu-k{animation:hu-auf .3s ease-out}.hu-schwung.auf .hu-gold{animation:hu-blitz .45s ease-out}

.hu-zeit{left:50%;top:calc(var(--h)*18);transform:translateX(-50%);display:grid;justify-items:center}
.hu-zeit .hu-z{font-size:calc(var(--h)*46)}
.hu-zeit .hu-k{font-size:calc(var(--h)*22);margin-top:calc(var(--h)*3);white-space:nowrap}
/* Letzte zehn Sekunden: rotes Schild, damit die Zahl vor jedem Hintergrund steht */
.hu-zeit.knapp .hu-z{min-width:2.5em;padding:calc(var(--h)*5) calc(var(--h)*14) calc(var(--h)*7);background:var(--rot);box-shadow:0 0 0 calc(var(--h)*3) var(--tinte);text-align:center;-webkit-text-stroke-width:0}
@keyframes hu-tick{from{transform:scale(1.2)}}
@keyframes hu-tack{from{transform:scale(1.2)}}
.hu-zeit.knapp .tick{animation:hu-tick .22s ease-out}.hu-zeit.knapp .tack{animation:hu-tack .22s ease-out}
/* Auftrag der Spielart unter der Uhr. Wer das Paket trägt, sieht ihn auf Pink. */
.hu-zeit .hu-auftrag{--a:var(--himmel);display:none;justify-items:center;margin-top:calc(var(--h)*5);line-height:1.15}
.hu-auftrag.paket{--a:var(--pink)}
.hu-auftrag.kartoffel{--a:#ff5a1f}.hu-ziel.kartoffel svg:first-child path{fill:#ff5a1f}.hu-ziel.scheiben svg:first-child path{fill:#ffc02e}
.hu-auftrag p{display:flex;align-items:center;gap:calc(var(--h)*9);margin:0;font-size:calc(var(--h)*27);white-space:nowrap}
.hu-auftrag b{font-weight:800}
.hu-auftrag em{min-width:1.7em;padding:0 calc(var(--h)*6);background:var(--a);box-shadow:0 0 0 calc(var(--h)*3) var(--tinte);font-style:normal;font-weight:800;text-align:center;-webkit-text-stroke-width:calc(var(--h)*4)}
.hu-auftrag.hot p{padding:calc(var(--h)*2) calc(var(--h)*7) calc(var(--h)*3) calc(var(--h)*13);background:var(--a);box-shadow:0 0 0 calc(var(--h)*3) var(--tinte)}
.hu-auftrag.hot em{background:var(--tinte);box-shadow:none}
.hu-auftrag.eilt em{color:var(--rot);background:#fff;-webkit-text-stroke-width:0}
.hu-auftrag .tick{animation:hu-tick .22s ease-out}.hu-auftrag .tack{animation:hu-tack .22s ease-out}
.hu-auftrag > span:empty{display:none}
.hu-strich{width:calc(var(--h)*240);height:calc(var(--h)*8);margin:calc(var(--h)*7) 0 calc(var(--h)*5);background:rgb(26 34 41/.72);box-shadow:0 0 0 calc(var(--h)*3) var(--tinte);overflow:hidden}
.hu-strich i{display:block;height:100%;background:var(--a);transform-origin:0 0}
/* Zielmarke in der Welt */
.hu-ziel{left:0;top:0;width:0;height:0;visibility:hidden;will-change:transform}
.hu-ziel svg{position:absolute;left:calc(var(--h)*-24);top:calc(var(--h)*-24);width:calc(var(--h)*48);height:calc(var(--h)*48);overflow:visible}
.hu-ziel svg:first-child{left:calc(var(--h)*-13);top:calc(var(--h)*-15);width:calc(var(--h)*26);height:calc(var(--h)*30)}
.hu-ziel b{position:absolute;top:calc(var(--h)*24);left:0;transform:translateX(-50%);font-size:calc(var(--h)*23);font-weight:800;line-height:1.1;white-space:nowrap}
.hu-rang{left:calc(var(--h)*24);top:calc(var(--h)*22);width:calc(var(--h)*236);display:grid;gap:calc(var(--h)*3)}
.hu-platz{--f:var(--stahl);display:grid;grid-template-columns:1.1em 1fr auto;gap:calc(var(--h)*9);align-items:center;height:calc(var(--h)*31);padding:0 calc(var(--h)*11) 0 calc(var(--h)*10);background:rgb(26 34 41/.74);border-left:calc(var(--h)*6) solid var(--f);color:#fff;font-size:max(11px,calc(var(--h)*20));line-height:1}
.hu-platz b{font-weight:800}
.hu-platz span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.3}
.hu-platz.ich{background:var(--weiss);color:var(--dunkel)}
.hu-netz{font-size:max(10px,calc(var(--h)*19));padding-top:calc(var(--h)*3)}
.hu-feed{right:calc(var(--h)*24);top:calc(var(--h)*22);display:grid;justify-items:end;gap:calc(var(--h)*4)}
.hu-kill{display:flex;align-items:stretch;height:calc(var(--h)*31);max-width:calc(var(--h)*430);font-size:max(11px,calc(var(--h)*20));line-height:calc(var(--h)*31);background:rgb(26 34 41/.74);color:#fff;transition:opacity .4s}
.hu-kill span{padding:0 calc(var(--h)*10);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hu-kill em{flex:none;display:grid;place-items:center;font-style:normal}
.hu-kill .hu-gun{height:calc(var(--h)*21);width:calc(var(--h)*52)}
.hu-kill svg{display:block;height:calc(var(--h)*19);width:calc(var(--h)*30)}
.hu-kill .kopf{margin-left:calc(var(--h)*6)}.hu-kill .kopf svg{width:calc(var(--h)*20)}
.hu-kill.mein{background:var(--gelb);color:var(--dunkel)}
.hu-kill.mich{background:var(--rot)}
.hu-kill.alt{opacity:0}
.hu-game.tot .hu-kill:nth-child(n+4){display:none} /* bei großer Anzeige läge „Hops gegangen“ darauf */

.hu-aim{left:50%;top:50%} /* Größe und Rand setzt aim.js */
.hu-angekommen #strafe{visibility:hidden}
.hu-erfolg{--e:var(--h);left:50%;top:50%;margin-top:calc(var(--h)*84);transform:translateX(-50%);width:calc(var(--h)*620);max-width:98%;text-align:center;text-wrap:balance;opacity:0;transition:opacity .25s}
.hu-erfolg.an{opacity:1;transition:none}
.hu-erfolg .hu-z{font-size:calc(var(--e)*var(--k,1)*40);color:var(--gelb)} /* --e und --k misst hud.js */
.hu-erfolg .hu-k{font-size:max(11px,calc(var(--e)*30));line-height:1.15}
.hu-erfolg .hu-k.zusatz{font-size:max(11px,calc(var(--e)*20))}
/* Parcours: Vorsprung oder Rückstand auf die Bestzeit */
.hu-erfolg.vor .hu-z,.hu-erfolg.nach .hu-z{font-size:calc(var(--e)*var(--k,1)*54);line-height:1}
.hu-erfolg.vor .hu-z{color:#45e3d1}.hu-erfolg.nach .hu-z{color:#ff7d63}
.hu-dmg{left:0;top:0;font-size:calc(var(--h)*28);will-change:transform;visibility:hidden}
.hu-dmg.kopf{color:#ffd15c;font-size:calc(var(--h)*34)}
.hu-richtung{left:50%;top:50%;width:0;height:0;visibility:hidden}
.hu-richtung svg{position:absolute;left:calc(var(--h)*-100);top:calc(var(--h)*-190);width:calc(var(--h)*200);height:calc(var(--h)*60);overflow:visible}
.hu:has(.hu-erfolg.an) .hu-richtung svg{top:calc(var(--h)*-250)} /* sonst steckt der Bogen eines Treffers von hinten in der Kill-Meldung */
.hu-rand{inset:0;visibility:hidden;background:radial-gradient(ellipse at center,transparent 52%,rgb(200 32 12/.62) 100%)}
/* Ab 30 Leben: außen fast schwarzrot, damit er auch vor roten Containern absticht, an den Seiten auf Augenhöhe dünner, denn dort tauchen Gegner auf */
.hu-rand.puls{opacity:0;background:radial-gradient(ellipse at center,rgb(168 8 0/0) 58%,rgb(124 0 0/.47) 74%,rgb(68 0 0/.8) 88%,rgb(42 0 0/.94) 100%);box-shadow:inset 0 0 calc(var(--u)*56) calc(var(--u)*10) rgb(84 0 0/.7);transition:opacity .3s,visibility 0s .3s}
.hu-rand.puls.an{visibility:inherit;opacity:1;transition:none;animation:hu-herz 1.15s ease-in-out infinite}
.hu-rand.puls.ruhig{opacity:.45;animation:none}
@keyframes hu-herz{0%,58%,to{opacity:.74}12%{opacity:1}25%{opacity:.8}36%{opacity:.95}}
.hu-nach{left:50%;top:calc(50% + var(--h)*42);transform:translateX(-50%);font-size:max(12px,calc(var(--h)*22));line-height:1.15;white-space:nowrap}
.hu-halt{position:absolute;left:0;right:0;top:100%;height:calc(var(--h)*7);margin-top:calc(var(--h)*4);background:rgb(26 34 41/.72);box-shadow:0 0 0 calc(var(--h)*2.5) var(--tinte);visibility:hidden}
.hu-halt i{position:absolute;inset:0;transform-origin:0 0;background:#fff}
`;

/* ------------------------------------------ Rangliste, Tod, Rundenende */
const TABLE = `
.hu-tab{position:absolute;left:50%;top:50%;width:min(calc(var(--u)*860),calc(100% - 24px));max-height:calc(100% - 24px);transform:translate(-50%,-50%);display:flex;flex-direction:column;background:var(--weiss);color:var(--dunkel)}
.hu-tab header{display:flex;align-items:baseline;gap:calc(var(--u)*16);padding:calc(var(--u)*12) calc(var(--u)*24);background:var(--blau);color:var(--weiss)}
.hu-tab h2{flex:1;margin:0;font:400 calc(var(--u)*30)/1.2 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-tab header span{font-weight:700}
.hu-liste{width:100%;border-collapse:collapse;font-size:max(13px,calc(var(--u)*21))}
.hu-liste th{padding:calc(var(--u)*9) calc(var(--u)*10) calc(var(--u)*5);font-size:max(12px,calc(var(--u)*18));font-weight:700;color:var(--matt);text-align:right}
.hu-liste td{padding:calc(var(--u)*4) calc(var(--u)*10);font-weight:700;text-align:right;height:calc(var(--u)*34);line-height:1.1}
.hu-liste tr > :nth-child(1){width:3em;padding-left:calc(var(--u)*24)}
.hu-liste tr > :nth-child(2){text-align:left}
.hu-liste tr > :last-child,.hu-liste:not(.net) tr > :nth-child(7){padding-right:calc(var(--u)*24)}
.hu-liste tbody tr:nth-child(odd){background:rgb(36 44 51/.06)}
.hu-liste tbody tr.ich{background:var(--gelb)}
.hu-ende .hu-scroll{padding:0}
.hu-ende .hu-liste tr.ich td{position:sticky;top:0;bottom:0;background:var(--gelb);z-index:1}
.hu-liste tbody tr.tot td{opacity:.62}
.hu-liste .hu-wer{display:flex;align-items:center;gap:calc(var(--u)*10);min-width:0}
.hu-liste .hu-wer i{flex:none;width:calc(var(--u)*10);height:calc(var(--u)*22);background:var(--f)}
.hu-liste .hu-wer span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hu-liste .punkte{font-weight:800}
.hu-scroll{flex:1;min-height:0;overflow:auto;padding-bottom:calc(var(--u)*8)}

.hu-tot{position:absolute;left:50%;top:max(17%,calc(var(--h)*132));transform:translateX(-50%);display:grid;grid-template-columns:minmax(0,1fr);justify-items:center;text-align:center;width:min(calc(var(--h)*760),96%)}
@keyframes hu-stempel{from{transform:scale(1.35);opacity:0}to{transform:none;opacity:1}}
.hu-tot h2{margin:0;color:#fff;font:400 calc(var(--h)*82)/1 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase;letter-spacing:.015em;white-space:nowrap;-webkit-text-stroke:calc(var(--h)*10) var(--tinte);paint-order:stroke fill;animation:hu-stempel .14s ease-out}
.hu-tot .hu-von{position:relative;display:grid;grid-template-columns:auto auto;justify-content:center;align-items:center;gap:0 calc(var(--h)*16);margin-top:calc(var(--h)*16);max-width:100%;padding:calc(var(--h)*8) calc(var(--h)*26) calc(var(--h)*9) calc(var(--h)*20);background:var(--weiss);color:var(--dunkel);border-left:calc(var(--h)*10) solid var(--f,var(--rot));line-height:1.2}
.hu-tot .hu-von b{font-size:calc(var(--h)*32);font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hu-tot .hu-von .hu-gun{width:calc(var(--h)*112);height:calc(var(--h)*42)}
.hu-tot .hu-von svg{width:calc(var(--h)*66);height:calc(var(--h)*42);color:var(--blau)}
.hu-tot .hu-von.bild{padding-left:calc(var(--h)*126)}
.hu-tot .hu-von canvas{position:absolute;left:0;bottom:0;width:calc(var(--h)*116);height:calc(var(--h)*116)}
.hu-tot .hu-von span{grid-column:1/-1;text-wrap:balance;font-size:calc(var(--h)*22);font-weight:700}
.hu-tot .hu-k{margin-top:calc(var(--h)*8);font-size:calc(var(--h)*22)}
.hu-tot .hu-k.nach{padding:calc(var(--h)*2) calc(var(--h)*13) calc(var(--h)*3);background:#c93119;font-size:calc(var(--h)*24);-webkit-text-stroke-width:0}
.hu.auftrag .hu-tot{top:max(17%,calc(var(--h)*180))} /* unter der Uhr stehen dann drei Zeilen mehr */
.hu-weiter{position:absolute;left:50%;bottom:13%;transform:translateX(-50%);display:grid;justify-items:center;gap:calc(var(--h)*8);font-size:calc(var(--h)*26)}
.hu-weiter .hu-bar{width:calc(var(--h)*320);margin:0}
.hu-weiter .hu-bar i{background:var(--gelb)}

.hu-ende{position:absolute;left:calc(var(--u)*70);top:50%;transform:translateY(-50%);width:min(calc(var(--u)*660),calc(100% - 24px));max-height:calc(100% - var(--u)*40);display:flex;flex-direction:column;gap:calc(var(--u)*14);pointer-events:auto}
.hu-ende .hu-tab{position:static;transform:none;width:100%;max-height:none;min-height:0}
.hu-ende h1{width:100%;padding:calc(var(--u)*6);margin:calc(var(--u)*-6);white-space:nowrap;color:#fff;font:400 calc(var(--u)*72*var(--k,1))/1 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase;letter-spacing:.02em;-webkit-text-stroke:calc(var(--u)*9) var(--tinte);paint-order:stroke fill}
.hu-ende .hu-tab header{background:var(--rot)}
/* Lieferschein: was du in der Runde hingelegt hast. Oben perforiert, Rekorde bekommen einen Stempel. */
.hu-schein{position:relative;padding:calc(var(--u)*14) calc(var(--u)*24) calc(var(--u)*14);background:#fff;color:var(--dunkel)}
.hu-schein::before{content:"";position:absolute;left:0;right:0;top:calc(var(--u)*-6);height:calc(var(--u)*12);background:radial-gradient(circle at 50% 100%,#fff 42%,transparent 45%) 0 0/calc(var(--u)*14) 50% repeat-x}
.hu-schein h3{width:max-content;margin:0 0 calc(var(--u)*4);font:400 max(12px,calc(var(--u)*22))/1.2 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-schein dl{display:grid;grid-template-columns:1fr 1fr;gap:0 calc(var(--u)*32);margin:0}
.hu-schein div{display:flex;align-items:baseline;gap:calc(var(--u)*8);min-width:0;border-bottom:calc(var(--u)*2) dotted var(--beton);line-height:1.45}
.hu-schein .ganz,.hu-schein p{grid-column:1/-1}
.hu-schein .ganz{align-items:center}
.hu-schein .ganz dt{flex:none}
.hu-schein .hu-gold{--e:var(--u);flex:1;min-width:calc(var(--u)*60);max-width:calc(var(--u)*220);margin:0 auto 0 calc(var(--u)*10)}
.hu-schein p{margin:calc(var(--u)*3) 0 calc(var(--u)*5);font-size:max(13px,calc(var(--u)*18));line-height:1.2;color:var(--matt)}
.hu-schein dt{flex:1;white-space:nowrap}
.hu-schein dd{margin:0;font-weight:800;font-size:max(13px,calc(var(--u)*22));white-space:nowrap}
.hu-schein em{flex:none;padding:0 calc(var(--u)*7);border:calc(var(--u)*2.5) solid var(--rot);color:#c93119;font:800 max(12px,calc(var(--u)*17))/1.2 "Saira Condensed","Arial Narrow",sans-serif;transform:rotate(-5deg)}
/* Unten, wo man auf einem Lieferschein unterschreibt: der eigene Name zum Ändern */
.hu-schein .hu-namen{align-items:center;gap:calc(var(--u)*8);margin-top:calc(var(--u)*10);border:0}
.hu-namen label{position:relative;flex:1;display:flex;align-items:center;gap:calc(var(--u)*12);min-width:0;white-space:nowrap}
.hu-namen input{flex:1;width:0;min-width:0;height:max(24px,calc(var(--u)*38));padding:0 max(22px,calc(var(--u)*36)) 0 calc(var(--u)*10);border:0;border-bottom:calc(var(--u)*3) solid var(--dunkel);background:var(--weiss);outline:none;color:var(--dunkel);font-size:max(13px,calc(var(--u)*23));font-weight:800;text-overflow:ellipsis;user-select:text;-webkit-user-select:text}
.hu-namen input:hover{background:#e6e3da}
.hu-namen input:focus{background:#fff;outline:calc(var(--u)*4) solid var(--blau)}
.hu-namen label svg{position:absolute;right:calc(var(--u)*10);width:max(12px,calc(var(--u)*19));height:max(12px,calc(var(--u)*19));color:var(--matt);pointer-events:none}
.hu-namen input:focus + svg{display:none}
.hu-namen .hu-dice{position:static;flex:none;width:max(24px,calc(var(--u)*38));height:max(24px,calc(var(--u)*38));margin:0}
.hu-ende .ich{cursor:text}
.hu-ende .hu-knopf{font-size:calc(var(--u)*26);padding:calc(var(--u)*12) calc(var(--u)*30)}
.hu-gleich{margin:0;padding:calc(var(--u)*12) calc(var(--u)*24);background:#fff;color:var(--dunkel);font-size:calc(var(--u)*26);font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap}
.hu-ende .hu-knopf:focus-visible{outline:calc(var(--u)*4) solid #fff;outline-offset:calc(var(--u)*2)}
/* Noch nicht scharf: stahlgrau, --q füllt sie mit ihrer Farbe. Scharf springen sie der Reihe nach an. */
.hu-ende .hu-reihe:not(.scharf) .hu-knopf{--k:var(--dunkel);background:linear-gradient(var(--k) 0 0) 0 0/calc(var(--q)*100%) 100% no-repeat #6b7882;color:rgb(255 255 255/.72);cursor:default}
.hu-ende .hu-reihe:not(.scharf) .rot{--k:var(--rot)}.hu-ende .hu-reihe:not(.scharf) .blau{--k:var(--blau)}.hu-ende .hu-reihe:not(.scharf) .gelb{--k:#ab7711}
@keyframes hu-scharf{from{transform:scale(.94);filter:brightness(1)}45%{transform:scale(1.06);filter:brightness(1.6)}to{transform:none;filter:none}}
.hu-reihe.scharf .hu-knopf{animation:hu-scharf .26s ease-out}
.hu-reihe.scharf .hu-knopf + .hu-knopf{animation-delay:.05s}
/* Blitzerfoto: ein Abzug mit Messstreifen, mit Warnband oben rechts aufgeklebt. Neben der Rangliste stünde es vor dem Siegertreppchen. */
.hu-blitz{position:absolute;right:calc(var(--u)*16);top:calc(var(--u)*20);width:calc(var(--u)*280);margin:0;padding:calc(var(--u)*10);background:#fff;color:var(--dunkel);transform:rotate(2.6deg);transform-origin:50% 0}
.hu-blitz > i{position:absolute;left:50%;top:calc(var(--u)*-12);width:calc(var(--u)*76);margin-left:calc(var(--u)*-38);height:calc(var(--u)*21);transform:rotate(-9deg);background:repeating-linear-gradient(-55deg,var(--gelb) 0 calc(var(--u)*11),var(--dunkel) 0 calc(var(--u)*22))}
.hu-mess{display:flex;align-items:baseline;gap:calc(var(--u)*10);padding:calc(var(--u)*1) calc(var(--u)*9) calc(var(--u)*2);background:#12171c;color:#fff;font-size:max(12px,calc(var(--u)*18));font-weight:700;white-space:nowrap}
.hu-mess span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis}
.hu-mess b{font-size:calc(var(--u)*24);font-weight:800}
.hu-blitz canvas{display:block;width:100%;aspect-ratio:8/5;object-fit:cover;filter:grayscale(1);background:#12171c}
.hu-blitz strong{display:block;margin-top:calc(var(--u)*8);font:400 calc(var(--u)*27)/1.15 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase;white-space:nowrap}
.hu-raser{display:block;margin:calc(var(--u)*2) calc(var(--u)*-10) 0;padding:calc(var(--u)*1) calc(var(--u)*10);font-size:max(13px,calc(var(--u)*22));font-weight:700;line-height:1.25;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hu-blitz.ich .hu-raser{background:var(--gelb)}
.hu-blitz.neu canvas{animation:hu-foto .55s .5s ease-out}
@keyframes hu-foto{0%,100%{filter:grayscale(1)}14%{filter:grayscale(1) brightness(8)}}
.hu-pause{background:rgb(26 34 41/.34)}
.hu-raum{position:absolute;right:calc(var(--u)*60);bottom:calc(var(--u)*64);max-width:calc(var(--u)*520);padding:calc(var(--u)*20) calc(var(--u)*26);background:var(--weiss);color:var(--dunkel);pointer-events:auto}
.hu-raum b{display:block;font:400 calc(var(--u)*44)/1.1 "Saira Stencil One",Impact,sans-serif;user-select:text;-webkit-user-select:text}
.hu-raum p{margin:calc(var(--u)*4) 0 calc(var(--u)*12);color:var(--matt)}
.hu-raum .hu-link{padding:calc(var(--u)*8) calc(var(--u)*12);background:#fff;color:var(--dunkel);font-weight:700;line-height:1.25;overflow-wrap:anywhere;user-select:all;-webkit-user-select:all}
/* Tastenhilfe in Startmenü und Pause: Farben und Tasten wie bei den Tipps im Spiel (#tips in der index.html) */
.hu-hilfe{position:absolute;right:calc(var(--u)*60);display:grid;gap:calc(var(--u)*9) .5em;max-width:calc(100% - var(--u)*666);margin:0;padding:calc(var(--u)*15) calc(var(--u)*20);list-style:none;background:#10283ad9;color:#fff;font-size:max(calc(var(--u)*20),13px);font-weight:700;line-height:1.2;white-space:nowrap}
.hu-layer.erst .hu-hilfe{animation:hu-ein .2s .5s backwards}@keyframes hu-ein{from{opacity:0}} /* erst steht der Stapel, sonst fällt das Dachschild durch sie durch */
.hu-hilfe.drei{grid-template-columns:repeat(3,auto auto)}.hu-hilfe.zwei{grid-template-columns:repeat(2,auto auto)}
.hu-hilfe li{display:grid;grid-column:span 2;grid-template-columns:subgrid;align-items:center}
.hu-hilfe.drei li:not(:nth-child(3n+1)) span,.hu-hilfe.zwei li:nth-child(2n) span{margin-left:var(--luft,1em)}
.hu-hilfe span{display:flex;align-items:center;justify-content:flex-end;gap:.25em}
.hu-hilfe kbd{padding:.12em .5em;background:#fbfaf4;color:#10283a;font:inherit}
.hu-hilfe.frei{display:flex;flex-wrap:wrap;gap:0 1.4em}
.hu-hilfe.frei li{display:block;line-height:1.75;white-space:normal;text-wrap:balance} /* ausgewogen, sonst steht das Wort allein in der zweiten Zeile */
.hu-hilfe.frei span{display:inline;margin-right:.25em}
.hu-hilfe.frei kbd{display:inline-block;line-height:1.2;white-space:nowrap}
/* Was gerade läuft: nimmt die Breite der Tasten und macht das Schild nie breiter */
.hu-hilfe li.hu-lied{grid-column:1/-1;display:flex;align-items:center;gap:.45em;width:0;min-width:100%;padding-top:calc(var(--u)*3);line-height:1.2;font-weight:600}
.hu-lied b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:inherit}
.hu-lied svg{flex:none;height:.95em}
.hu:has(> .hu-pause.an) :is(.hu-hp,.hu-ammo,.hu-tempo),.hu.narrow:has(> .hu-pause.an) .hu-aim{visibility:hidden} /* da stehen der Stapel und die Tasten davor */
.hu.narrow:has(> .hu-pause.an > .hu-raum:not([hidden])) :is(.hu-rang,.hu-zeit,.hu-feed){visibility:hidden!important} /* davor hängt die Raumkarte */
body:has(.hu-layer.an > .hu-tab) #tips{visibility:hidden} /* sonst liegt der Tipp auf den unteren Zeilen der Rangliste */
.hu-weg{position:absolute;left:50%;top:calc(var(--u)*92);transform:translateX(-50%);padding:calc(var(--u)*8) calc(var(--u)*20);background:var(--gelb);color:var(--dunkel);font-weight:700;white-space:nowrap}
.hu-fehler{position:absolute;left:50%;top:calc(var(--u)*28);transform:translateX(-50%);max-width:min(calc(var(--u)*620),calc(100% - 24px));padding:calc(var(--u)*12) calc(var(--u)*22);background:var(--gelb);color:var(--dunkel);font-weight:700;pointer-events:auto;z-index:80}
`;

/* -------------------------------------------------------- Stempelkarte */
const STAMPS = `
.hu-stempel{display:inline-block;max-width:100%;padding:calc(var(--e)*4) calc(var(--e)*8) calc(var(--e)*3);border:calc(var(--e)*6) double var(--i);border-radius:calc(var(--e)*6);color:var(--i);transform:rotate(var(--a));
  font:400 max(var(--min,0px),calc(var(--e)*24*var(--l)))/1.05 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase;white-space:nowrap;-webkit-mask:var(--rauh) var(--p) 0/calc(var(--e)*128);mask:var(--rauh) var(--p) 0/calc(var(--e)*128)}
:is(.hu-stempel,.hu-register button).blau{--i:#14509a}:is(.hu-stempel,.hu-register button).rot{--i:#c22a14}:is(.hu-stempel,.hu-register button).petrol{--i:#0a766c}
:is(.hu-stempel,.hu-register button).pink{--i:#d1156a}:is(.hu-stempel,.hu-register button).orange{--i:#bd6200}:is(.hu-stempel,.hu-register button).lila{--i:#6b3aa3}
@keyframes hu-knall{from{transform:rotate(calc(var(--a) + var(--schwenk,9deg))) scale(var(--wucht,2.3));opacity:0}45%{opacity:1}60%{transform:rotate(var(--a)) scale(.93)}to{transform:rotate(var(--a));opacity:1}}
.hu-stempel.knall{animation:hu-knall .22s .17s ease-in backwards}
.hu-stempel.leer{opacity:0}
/* Die Karte: gelbliche Pappe mit gedruckten Feldern */
.hu-pappe{--e:var(--u);--bg:#f5e8c8;--top:0px;position:relative}
/* Register: alle Gruppen auf einen Blick, hell sind die, die man gerade sieht */
.hu-register{position:sticky;top:0;z-index:2;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:calc(var(--u)*4);margin:0 calc(var(--u)*-30) calc(var(--u)*20);padding:calc(var(--u)*10) calc(var(--u)*30) 0;background:#d6c28f}
.hu-register button{display:flex;flex-direction:column;align-items:stretch;padding:calc(var(--u)*7) calc(var(--u)*9) calc(var(--u)*10);background:#e6d6ab;color:var(--dunkel);line-height:1.15}
.hu-register button.an{background:#f5e8c8}
.hu-register button:hover{background:#fbf3de}
.hu-register b{display:block;font-size:max(12px,calc(var(--u)*21));font-weight:800;white-space:nowrap}
.hu-register button > span{display:flex;justify-content:space-between;font-size:max(12px,calc(var(--u)*17));color:#574c33;white-space:nowrap}
.hu-register small{font:inherit}
.hu-register .kurz,.hu.flach .hu-register small:not(.kurz){display:none}.hu.flach .hu-register .kurz{display:inline} /* flach ist neben „+5“ kein Platz für „von“ */
.hu-register em{padding:0 calc(var(--u)*5);background:var(--i);color:#fff;font-style:normal;font-weight:800}
.hu-register u{display:block;height:calc(var(--u)*7);margin-top:calc(var(--u)*5);background:#c9b57f;overflow:hidden}
.hu-register i{display:block;height:100%;background:var(--i);transform-origin:0 0}
.hu-pappe .hu-werte{display:grid;grid-template-columns:1fr 1fr;gap:0 calc(var(--u)*34)}
.hu-werte div{display:flex;align-items:baseline;justify-content:space-between;gap:calc(var(--u)*12);padding:calc(var(--u)*7) 0 calc(var(--u)*5);border-bottom:calc(var(--u)*2) dotted #a8976d}
.hu-pappe .hu-werte dt{color:var(--dunkel)}
.hu-pappe .hu-werte dd{flex:none;margin:0;border:0;font:800 max(13px,calc(var(--u)*23))/1.2 "Saira Condensed","Arial Narrow",sans-serif;text-transform:none}
.hu-pappe dl{display:flex;align-items:baseline;gap:calc(var(--u)*12);margin:0}
.hu-pappe dt{color:#6d6148}
.hu-pappe dd{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;margin:0 calc(var(--u)*14) 0 0;border-bottom:calc(var(--u)*2) dotted #a8976d;font:400 calc(var(--u)*25)/1.3 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase;white-space:nowrap}
.hu-pappe dd:last-child{flex:none;margin:0}
.hu-pappe h3{font:400 max(12px,calc(var(--u)*23))/1.2 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-pappe ul{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:0;padding:calc(var(--u)*2) 0 0 calc(var(--u)*2);list-style:none}
.hu-pappe li{display:flex;flex-direction:column;align-items:flex-start;min-height:calc(var(--u)*104);margin:calc(var(--u)*-2) 0 0 calc(var(--u)*-2);padding:calc(var(--u)*10) calc(var(--u)*13) calc(var(--u)*11);border:calc(var(--u)*2) solid #c4b48a;line-height:1.15}
.hu-pappe li > b{font-weight:800;font-size:max(14px,calc(var(--u)*22))}
.hu-pappe li > span:not(.hu-stempel){margin-top:calc(var(--u)*3);font-size:max(13px,calc(var(--u)*18));color:#6d6148}
.hu-pappe li.voll{background:#fbf3de}
.hu-pappe li.voll > span:not(.hu-stempel){margin-top:calc(var(--u)*9);color:var(--dunkel)}
.hu-stand{display:flex;align-items:center;gap:calc(var(--u)*9);width:100%;margin-top:auto;padding-top:calc(var(--u)*6)}
.hu-stand u{flex:1;height:calc(var(--u)*7);background:#dccca2;overflow:hidden}
.hu-stand i{display:block;height:100%;background:var(--dunkel);transform-origin:0 0}
.hu-stand em{font-style:normal;font-weight:700;font-size:max(12px,calc(var(--u)*17));white-space:nowrap}
/* Im Spiel: ein Frachtanhänger unter der Rangliste */
.hu-marke{--e:var(--h);left:calc(var(--h)*24);top:calc(var(--h)*196);width:calc(var(--h)*270);display:grid;justify-items:start;font-size:max(11px,calc(var(--h)*20));padding:calc(var(--h)*11) calc(var(--h)*14) calc(var(--h)*9) calc(var(--h)*34);color:var(--dunkel);visibility:hidden;transform:translateX(-115%);transition:transform .2s ease-in,visibility 0s .2s}
.hu-marke.an{visibility:inherit;transform:none;transition:transform .16s ease-out}
/* Auf Kursen und bei der Scheibenjagd fehlt die Rangliste, da hängt er ganz oben. Rechts schiebt das Hauptspiel im Ziel seine Ergebnistafel herein (#tour, #jagd).
   Nur in der Fahrschule gehört die linke Seite dem Fahrlehrer, dafür ist rechts frei. Schmal hängt er dort unter der Tafel: Tipps gibt es da keine. */
.hu .kurs .hu-marke{top:calc(var(--h)*22)}
.hu:not(.narrow) .kurs.schule .hu-marke{left:auto;right:calc(var(--h)*24)}
.hu:not(.narrow) .kurs.schule .hu-marke:not(.an){transform:translateX(115%)}
.hu-marke::before{content:"";position:absolute;inset:0;z-index:-1;background:radial-gradient(circle at calc(var(--h)*17) 50%,transparent calc(var(--h)*5),#c4b48a calc(var(--h)*5.5) calc(var(--h)*8),#f5e8c8 calc(var(--h)*8.5));clip-path:polygon(calc(var(--h)*18) 0,100% 0,100% 100%,calc(var(--h)*18) 100%,0 calc(100% - var(--h)*18),0 calc(var(--h)*18))}
.hu-marke > span:not(.hu-stempel){margin-top:calc(var(--h)*7);line-height:1.12}
.hu-marke small{font-size:max(10px,calc(var(--h)*17));color:#6d6148}
.hu-marke .neu{margin-top:calc(var(--h)*5 + 2px);color:var(--dunkel);font-weight:700;white-space:nowrap}
.hu-marke kbd{padding:0 .4em;background:var(--dunkel);color:#fff;font:inherit}
/* Auf dem Lieferschein */
.hu-schein .hu-frisch{--e:var(--u);align-items:center;gap:calc(var(--u)*7);margin:calc(var(--u)*2) 0 calc(var(--u)*6);border:0;line-height:1}
.hu-schein .hu-frisch.oben{position:absolute;right:calc(var(--u)*20);top:calc(var(--u)*7);margin:0}
.hu-frisch > *{flex:none}
.hu-frisch .hu-stempel{--wucht:1.12;--schwenk:2deg;font-size:max(var(--min,0px),calc(var(--u)*21*var(--l)))}
.hu-frisch b:not(:empty){padding-left:calc(var(--u)*4);font-weight:800}
`;

/* ----------------------------------------------------------- Aufkleber */
const STICKERS = `
/* --cm = echte Breite des Motivs, --g = wie groß ein Zentimeter hier ist: So stimmen die Größen untereinander */
.hu-motiv{--g:1.2;display:block;flex:none;width:calc(var(--u)*var(--cm)*var(--g));transform:rotate(var(--a));filter:drop-shadow(calc(var(--u)*1) calc(var(--u)*2.5) 0 rgb(0 0 0/.3));transition:transform .13s ease-out}
.hu-motiv canvas{display:block;width:100%;height:100%}
/* Drei auf einem Haufen: links, rechts, obendrauf */
.hu-haufen{--g:.88;display:grid;place-items:center;width:calc(var(--u)*var(--g)*198);height:calc(var(--u)*var(--g)*104)}
.hu-haufen .hu-motiv{--g:inherit;grid-area:1/1}
.hu-haufen .hu-motiv:nth-child(1){translate:calc(var(--u)*var(--g)*-46) calc(var(--u)*var(--g)*-5)}
.hu-haufen .hu-motiv:nth-child(2){translate:calc(var(--u)*var(--g)*46) calc(var(--u)*var(--g)*-8)}
.hu-haufen .hu-motiv:nth-child(3){translate:0 calc(var(--u)*var(--g)*6)}
/* Vorne auf dem Container klebt, was gerade gewählt ist */
.hu-box.klebt .hu-front{padding-right:calc(var(--u)*92)}
.hu-box.klebt b{--s:calc(var(--u)*25);line-height:1;white-space:normal}
.hu-klebt{position:absolute;right:calc(var(--u)*6);top:50%;width:calc(var(--u)*84);display:grid;place-items:center;transform:translateY(-50%);pointer-events:none}
.hu-klebt > .hu-motiv{--g:.72}
.hu-klebt > .hu-haufen{--g:.43}
/* Mit „1 neu“ braucht die obere Zeile die ganze Breite, dann rückt er darunter */
.hu-box.news .hu-klebt{top:66%}
.hu-box.news .hu-klebt > .hu-motiv{--g:.52}
@keyframes hu-patsch{from{transform:translateY(-50%) scale(1.5);opacity:0}}
.hu-klebt.patsch{animation:hu-patsch .13s ease-in}
/* Die Tafel: ein Stück Containerwand, darauf alles, was man hat */
.hu-wand{position:relative;z-index:2;margin:0 calc(var(--pad)*-1);padding-bottom:calc(var(--u)*8);
  background:repeating-linear-gradient(90deg,rgb(255 255 255/.16) 0 calc(var(--u)*3),transparent 0 calc(var(--u)*16),rgb(0 0 0/.13) 0 calc(var(--u)*19),rgb(0 0 0/.06) 0 calc(var(--u)*30)) var(--kleber);
  box-shadow:inset 0 calc(var(--u)*6) 0 color-mix(in srgb,var(--kleber) 78%,#fff),inset 0 calc(var(--u)*-8) 0 color-mix(in srgb,var(--kleber) 80%,#000)}
.hu-wand > div{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));padding:calc(var(--u)*20) calc(var(--pad) - var(--u)*8) 0}
/* Geht die Wand unten weiter, verschwinden die Aufkleber in ihr statt im Weiß der Tafel */
.hu-wand::after{content:"";position:sticky;bottom:0;display:block;height:calc(var(--u)*30);margin-top:calc(var(--u)*-6);background:inherit;-webkit-mask:linear-gradient(transparent,#000 80%);mask:linear-gradient(transparent,#000 80%);pointer-events:none}
.hu-kleber{position:relative;display:grid;place-items:center;height:calc(var(--u)*138);border:calc(var(--u)*4) solid transparent;color:var(--dunkel)}
.hu-kleber.alle{grid-column:span 2;align-content:center;gap:calc(var(--u)*8)}
.hu-kleber b{font:400 calc(var(--u)*25)/1 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-kleber:is(:hover,:focus-visible) .hu-motiv{transform:rotate(calc(var(--a)*.3)) scale(1.06)}
.hu-kleber:focus-visible{outline-color:var(--dunkel)} /* Blau geht auf Flieder unter */
.hu-kleber[aria-checked=true]{border-color:var(--weiss)}
.hu-kleber[aria-checked=true]::after{content:"Ausgewählt";position:absolute;left:calc(var(--u)*-4);top:calc(var(--u)*-4);padding:calc(var(--u)*1) calc(var(--u)*10);background:var(--weiss);font-weight:700;transform:translateY(-50%)}
.hu-body p:has(> kbd){text-wrap:balance}
/* Mit dem Controller muss der Rahmen immer zu sehen sein, nicht nur, wenn der Browser es für richtig hält */
.pad button.hu-box:focus{--out:calc(var(--u)*12);z-index:41!important}
.pad button.hu-box:focus .hu-front{outline:calc(var(--u)*6) solid var(--dunkel);outline-offset:calc(var(--u)*-9)}
.pad button.hu-box:is(.weiss,.gelb,.himmel):focus .hu-front{outline-color:var(--blau)}
.pad .hu-dice:focus,.pad .hu-schild:focus,.pad .hu-zu:focus,.pad .hu-body :focus,.pad .hu-ende .hu-knopf:focus{outline:calc(var(--u)*5) solid var(--blau);outline-offset:calc(var(--u)*2)}
.pad .hu-zu:focus{outline-color:currentColor}.pad .hu-ende .hu-knopf:focus{outline-color:#fff}.pad .hu-kleber:focus{outline-color:var(--dunkel)}
.pad .hu-farben button:focus{outline-color:var(--dunkel);outline-offset:calc(var(--u)*3)} /* blau ist dort schon die gewählte */
.pad .hu-fs:focus{outline:calc(var(--u)*5) solid var(--blau);outline-offset:calc(var(--u)*2)}
.hu-body kbd{display:inline-block;padding:0 .5em;background:var(--dunkel);color:#fff;font:inherit;font-weight:700}
.hu-offen{display:grid;grid-template-columns:repeat(auto-fill,minmax(max(190px,40%),1fr));gap:calc(var(--u)*14) calc(var(--u)*24);margin:0;padding:0;list-style:none}
.hu-offen li{display:grid;grid-template-columns:calc(var(--u)*84) 1fr;gap:calc(var(--u)*14);align-items:center;font-size:max(13px,calc(var(--u)*18));line-height:1.15;color:var(--matt);text-wrap:balance}
.hu-offen .hu-motiv{--g:.68;justify-self:center;filter:none}
.hu-offen b{display:block;font-size:max(14px,calc(var(--u)*22));font-weight:800;color:var(--dunkel)}
`;

/* ----------------------------- Schmaler Rahmen neben einem Chat, flaches Fenster, weniger Bewegung */
const NARROW = `
.hu.narrow .hu-stack{left:calc(var(--u)*22);bottom:calc(var(--u)*30);--w:min(calc(var(--u)*520),calc(100% - var(--u)*62))}
.hu.handy .hu-stack{bottom:calc(var(--u)*14)}
.hu.narrow .hu-hilfe{--luft:.4em;left:calc(var(--u)*22);right:auto;width:min(calc(var(--u)*520),calc(100% - var(--u)*62));max-width:none;padding-inline:calc(var(--u)*16)}
.hu.narrow .hu-hilfe.drei{grid-template-columns:repeat(3,auto 1fr)}.hu.narrow .hu-hilfe.zwei{grid-template-columns:repeat(2,auto 1fr)}
.hu.narrow:has(.hu-board) .hu-fehler{display:none} /* sonst liegt der Hinweis auf dem Titel der Tafel */
.hu.narrow .hu-board{left:calc(var(--u)*12);right:calc(var(--u)*12);top:calc(var(--u)*52);max-width:none;max-height:calc(100% - var(--u)*72)}
.hu.narrow .hu-body{--pad:calc(var(--u)*18);--top:calc(var(--u)*18)}
.hu.narrow .hu-pappe{--top:0px}
.hu.narrow .hu-pappe ul{grid-template-columns:repeat(2,minmax(0,1fr))}
.hu.narrow .hu-register:has(> :nth-child(7)){grid-template-columns:repeat(4,minmax(0,1fr))}
.hu.narrow .hu-pappe .hu-werte{grid-template-columns:1fr}
.hu.narrow .hu-register{grid-auto-flow:row;grid-template-columns:repeat(3,minmax(0,1fr));margin:0 calc(var(--u)*-18) calc(var(--u)*16);padding:calc(var(--u)*8) calc(var(--u)*12) 0}
.hu.narrow .hu-marke{--h:min(var(--rand),var(--u));left:calc(var(--h)*12);top:calc(var(--h)*176);width:calc(var(--h)*250);font-size:calc(var(--h)*20)}
.hu.narrow .hu-post{width:max-content;padding-inline:calc(var(--h)*29) calc(var(--h)*8)} /* sonst reicht er unter die langen Namen im Killfeed */
.hu.narrow .kurs .hu-marke{top:calc(var(--h)*12)}
.hu.narrow .kurs.schule .hu-marke{top:auto;bottom:calc(var(--hu-tipps,21%) - var(--h)*8)}
.hu.narrow .kurs.schule .hu-marke:has(.neu) small:not(.neu){display:none} /* sonst reicht er bis ans Fadenkreuz */
.hu.narrow .hu-wand > div{grid-template-columns:repeat(3,minmax(0,1fr))}
.hu.narrow .hu-kleber.alle{grid-column:1/-1}
.hu.narrow .hu-tabs{gap:0;margin-bottom:calc(var(--u)*16);padding:calc(var(--u)*8) calc(var(--u)*12) 0}
.hu.narrow .hu-tabs button{flex:1 1 auto;padding-inline:calc(var(--u)*7)} /* so passen alle sechs bis 360 px in eine Reihe */
.hu.narrow .hu-arten{grid-template-columns:minmax(0,1fr);gap:calc(var(--u)*7)}
.hu.narrow .hu-art{grid-template-columns:calc(var(--u)*44) minmax(0,1fr);padding:calc(var(--u)*6) calc(var(--u)*11) calc(var(--u)*7) calc(var(--u)*13)}
.hu.narrow .hu-karten{--n:2}
.hu.narrow .hu-karten:has(.kampf .hu-karte:nth-child(5)){--n:3}
.hu.narrow .hu-karten section{--s:min(var(--z),var(--n));grid-column:1/-1}
.hu.narrow .hu-karten .hu-karte:only-child{grid-template:auto 1fr/repeat(2,minmax(0,1fr))}
.hu.narrow .hu-karten .hu-karte:only-child > :is(:first-child,.hu-fertig){grid-row:span 2}
.hu.narrow .hu-waffe{grid-template-columns:calc(var(--u)*130) 1fr;gap:calc(var(--u)*4) calc(var(--u)*14)}
.hu.narrow .hu-waffe > div:last-child{grid-column:1/-1}
.hu.narrow .hu-zeile{grid-template-columns:1fr calc(var(--u)*88);margin-bottom:calc(var(--u)*14);min-height:0}
.hu.narrow .hu-zeile:has(> .hu-wahl,> .hu-farben){grid-template-columns:1fr}
.hu.narrow .hu-zeile > :nth-child(2){grid-column:1/-1;grid-row:2}
.hu.narrow .hu-zeile small{grid-column:1/-1;margin-top:0}
.hu.narrow .hu-zeile.kurz{grid-template-columns:1fr auto}
.hu.narrow .hu-zeile.kurz > :nth-child(2){grid-column:auto;grid-row:auto;justify-self:end}
.hu.narrow .hu-hp{left:calc(var(--h)*18);bottom:calc(var(--h)*20);width:calc(var(--h)*170)}
.hu.narrow .hu-hp .hu-z,.hu.narrow .hu-ammo .hu-z{font-size:calc(var(--h)*54)}
.hu.narrow .hu-ammo{right:calc(var(--h)*18);bottom:calc(var(--h)*20);width:calc(var(--h)*200)}
.hu.narrow .hu-slots{position:absolute;right:0;bottom:100%;margin:0 0 calc(var(--h)*8);flex-direction:column;align-items:flex-end}
.hu.narrow .hu-slot,.hu.narrow .hu-slot.an{flex:none;width:calc(var(--h)*58);height:calc(var(--h)*30);margin:0}
.hu.narrow .hu-slot.an{width:calc(var(--h)*76)}
.hu.narrow .hu-tempo{bottom:calc(var(--h)*102);width:calc(var(--h)*300);margin-left:calc(var(--h)*-150)}
.hu.narrow .hu-tempo .hu-zahlen{font-size:calc(var(--h)*68)}
.hu.narrow .hu-tempo .hu-plus{top:calc(var(--h)*5);font-size:calc(var(--h)*20)}
.hu.narrow .hu-schwung{width:calc(var(--h)*210)}
.hu.narrow .hu-spur{height:calc(var(--h)*46)}
.hu.narrow :is(.hu-rang,.hu-zeit,.hu-feed,.hu-slots,.hu-tempo > *){--h:var(--rand)}
.hu.narrow .hu-rang{left:calc(var(--h)*12);top:calc(var(--h)*12);width:calc(var(--h)*216)}
.hu.narrow .hu-zeit{left:auto;right:calc(var(--h)*14);top:calc(var(--h)*8);transform:none;justify-items:end}
.hu.narrow .hu-feed{right:calc(var(--h)*12);top:calc(var(--h)*88)}
.hu.narrow .hu-auftrag{grid-template-columns:minmax(0,1fr);justify-items:end;max-width:calc(var(--h)*310);text-align:right}
.hu.narrow .hu-auftrag > span{white-space:normal;text-wrap:balance}
.hu.narrow .hu-auftrag p{font-size:calc(var(--h)*23)}
.hu.narrow .hu-auftrag b{white-space:normal;text-wrap:balance}
.hu.narrow .hu-strich{width:calc(var(--h)*180)}
.hu.narrow.auftrag .hu-feed{top:calc(var(--h)*168)}
.hu.narrow .hu-kill{max-width:calc(var(--h)*300)}.hu.narrow:has(.hu-marke.an) .hu-kill{max-width:calc(var(--h)*276)} /* daneben hängt der Zettel */
.hu.narrow .hu-nach{top:calc(50% + var(--h)*34)}
/* Dort liegt im Parcours und mit Strafe-Hilfe ein Balken des Hauptspiels (#strafe, 54,6 % der Höhe), der Satz steht gleich darunter */
.hu-game:is(.kurs,.strafe) .hu-nach{top:calc(54.6% + max(14px,2.3vmin))}
/* Schmal ist im Parcours dafür kein Platz: Links hängt die Tafel des Fahrlehrers, unten stehen die Tipps. Frei ist es rechts neben dem Fadenkreuz. */
.hu.narrow .hu-game.kurs .hu-nach{left:auto;right:10px;top:auto;bottom:calc(50% + 26px);transform:none;width:min-content;font-size:max(12px,min(calc(var(--h)*22),4.4vw));text-align:right;white-space:normal}
/* Der Stempel „Hops gegangen“ braucht den Platz unter der zweiten Zeile */
.hu.narrow .hu-game.tot .hu-kill:nth-child(n+3),.hu.narrow.auftrag .hu-game.tot .hu-feed{display:none}
.hu.narrow .hu-liste .weg{display:none}
.hu.narrow .hu-liste td{white-space:nowrap}.hu.narrow .hu-liste tr > :nth-child(2){width:100%;max-width:0} /* der Name nimmt, was übrig ist, sonst schiebt ein breiter die Tode aus dem Bild */
.hu.narrow .hu-tot{top:max(17%,calc(var(--rand)*168))}
.hu.narrow .hu-tot h2{font-size:min(calc(var(--h)*54),10.9vw);-webkit-text-stroke-width:.185em}
.hu.narrow .hu-ende{left:12px;top:auto;bottom:calc(var(--u)*16);transform:none;max-height:66%;gap:calc(var(--u)*11)}
.hu.narrow .hu-ende h1{font-size:calc(var(--u)*56*var(--k,1))}
.hu.narrow .hu-ende .hu-tab header{display:none}
.hu.narrow .hu-ende .hu-knopf{padding-inline:calc(var(--u)*16)} /* so reichen meist zwei Reihen, online mit Clip sogar eine */
.hu.narrow .hu-gleich{padding-inline:calc(var(--u)*13)}
.hu.narrow .hu-schein dl{gap:0 calc(var(--u)*18)}
.hu.narrow .hu-blitz{width:calc(var(--u)*190);padding:calc(var(--u)*8) calc(var(--u)*8) calc(var(--u)*6)}
.hu.narrow .hu-blitz > i{width:calc(var(--u)*62);margin-left:calc(var(--u)*-31);height:calc(var(--u)*18)}
.hu.narrow .hu-mess{font-size:max(12px,calc(var(--u)*17));padding:0 calc(var(--u)*7) calc(var(--u)*1)}
.hu.narrow .hu-mess b{font-size:calc(var(--u)*21)}
.hu.narrow .hu-blitz canvas{aspect-ratio:2/1}
.hu.narrow .hu-blitz strong{margin-top:calc(var(--u)*5);font-size:calc(var(--u)*18.6)}
.hu.narrow .hu-raser{margin:0 calc(var(--u)*-8);padding:0 calc(var(--u)*8);font-size:calc(var(--u)*20)}
.hu.narrow .hu-frisch:not(.oben,[hidden]) ~ dl p{display:none}
.hu.narrow .hu-raum{left:calc(var(--u)*22);right:calc(var(--u)*22);bottom:auto;top:calc(var(--u)*22)}
/* Flaches Fenster: Die Schrift ist hier größer als ihr Kasten vorsieht, also bekommen die Tafeln mehr Breite */
.hu.flach .hu-board{max-width:max(calc(var(--u)*var(--b)),560px)}
.hu.flach .hu-arten{gap:calc(var(--u)*8)}
.hu.flach .hu-karten :is(canvas,.hu-leer){aspect-ratio:9/5;object-fit:contain}
.hu.flach .hu-pappe{--min:12px}.hu.flach .hu-pappe ul{grid-template-columns:1fr 1fr}
.hu.flach .hu-ende{--min:12px;width:max(calc(var(--u)*660),420px)}
.hu.flach .hu-layer > .hu-tab{width:max(calc(var(--u)*860),540px)}
@media (prefers-reduced-motion:reduce){.hu *,.hu *::before,.hu *::after{animation:none!important;transition:none!important}}
`;

/* -------------------------------------------------------- Stimmzettel */
// Abstimmung über die nächste Runde: rechts unten neben der Endtafel, im schmalen Fenster mitten darin. Jede Stimme ist ein kleiner Container in der Farbe der Weste, und die Container stapeln sich.
// Gerechnet wird mit --z: wie --u, aber nie größer, als der Zettel breit ist.
const VOTES = `
.hu-layer{--box:min(max(calc(var(--u)*660),420px),calc(100% - var(--u)*106 - 330px))} /* so bleiben dem Zettel auch im kleinen Fenster 330 px */
.hu:not(.narrow) .wahl .hu-ende{width:var(--box);container:tafel/inline-size}
@container tafel (max-width:400px){.hu-ende .hu-liste .weg{display:none}.hu-ende .hu-schein :is(h3,dl,.hu-frisch){display:none}.hu-ende .hu-schein .hu-namen{margin-top:0}}
.hu-stimmen{container:zettel/inline-size;position:absolute;right:calc(var(--u)*16);bottom:calc(var(--u)*20);width:min(calc(var(--u)*800),calc(100% - var(--u)*106 - var(--box)));background:var(--weiss);color:var(--dunkel);pointer-events:auto}
.hu-stimmen > *{--z:min(var(--u),calc(100cqw/800))}
.hu-stimmen header{display:flex;align-items:center;gap:calc(var(--z)*16);padding:calc(var(--z)*7) calc(var(--z)*8) calc(var(--z)*7) calc(var(--z)*20);min-height:calc(var(--z)*54);background:var(--blau);color:var(--weiss);white-space:nowrap}
.hu-stimmen h2{margin:0;font:400 max(15px,calc(var(--z)*30))/1.2 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-stimmen header span{flex:1;font-size:max(13px,calc(var(--z)*22))}
.hu-stimmen header :is(i,b){font-style:normal;font-weight:700}
.hu-stimmen header .hu-knopf{padding:calc(var(--z)*6) calc(var(--z)*16) calc(var(--z)*7);background:var(--weiss);color:var(--dunkel);font-size:max(13px,calc(var(--z)*21))}
.hu-stimmen header .hu-knopf:hover{background:#fff}
.hu-stimmen header .hu-knopf[aria-pressed=true]{background:#0a3f76;color:var(--weiss)}
.hu-stimmen header .hu-knopf:focus-visible{outline:calc(var(--z)*4) solid #fff;outline-offset:calc(var(--z)*2)}
.hu-zettel{display:grid;gap:calc(var(--z)*8);padding:calc(var(--z)*12) calc(var(--z)*14) 0}
.hu-zettel:last-child{padding-bottom:calc(var(--z)*14)}
.hu-zettel.rules{grid-template-columns:repeat(3,minmax(0,1fr))}
.hu-zettel.map{grid-template-columns:repeat(4,minmax(0,1fr))}
.hu-stimme{--d:max(1px,calc(var(--z)*1.5));position:relative;min-width:0;background:#fff;border:max(2px,calc(var(--z)*3)) solid transparent;color:var(--dunkel)}
.hu-stimme b{font:700 max(12px,calc(var(--z)*21))/1.05 "Saira Condensed","Arial Narrow",sans-serif}
.hu-stimme:hover{border-color:var(--stahl)}
.hu-stimme:focus-visible{z-index:1;outline:calc(var(--z)*4) solid var(--blau);outline-offset:calc(var(--z)*2)}
.hu-stimme[aria-checked=true]{background:var(--blau);border-color:var(--blau);color:var(--weiss)}
.hu-stimme.sieg{background:var(--rot);border-color:var(--rot);color:#fff}
.hu-stimme.raus{opacity:.45}
.hu-stimme[aria-disabled=true]{cursor:default}
.rules .hu-stimme{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:0 calc(var(--z)*9);min-height:calc(var(--z)*50);padding:0 calc(var(--z)*8)}
.rules .hu-stimme svg{width:max(17px,calc(var(--z)*29));height:max(17px,calc(var(--z)*29));overflow:visible}
.hu-zahlt{display:flex;align-items:flex-end;gap:calc(var(--z)*8)}
.hu-zahlt u{min-width:1ch;text-decoration:none;font-size:max(13px,calc(var(--z)*23));font-weight:800;line-height:.9;text-align:right}
.hu-stapel{display:flex;flex-wrap:wrap-reverse;justify-content:flex-end;align-content:flex-start;gap:calc(var(--d)*2);width:calc(var(--z)*46)}
.hu-stapel i{width:calc((100% - var(--d)*2*(var(--n) - 1))/var(--n));aspect-ratio:1;border-radius:50%;background:var(--f);box-shadow:0 0 0 var(--d) var(--tinte)} /* ein Punkt je Stimme */
.map .hu-stimme{display:flex;flex-direction:column;justify-content:flex-end;aspect-ratio:16/9.6;overflow:hidden}
.map .hu-stimme > :is(canvas,.hu-leer){position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:linear-gradient(#bcd8e6,#e9e4d6)}
.map .hu-stimme b{position:relative;order:1;padding:calc(var(--z)*2) calc(var(--z)*7) calc(var(--z)*3);background:inherit}
.map .hu-zahlt{position:relative;align-self:flex-end;padding:calc(var(--z)*6) calc(var(--z)*6) calc(var(--z)*5) calc(var(--z)*7);background:#fff;color:var(--dunkel)}
.map .hu-zahlt.leer{visibility:hidden}
.map .hu-stimme[aria-checked=true]::before,.map .hu-stimme[aria-checked=true]::after{content:"";position:absolute;left:0;top:0;z-index:1;width:max(16px,calc(var(--z)*28));aspect-ratio:1;background:inherit}
.map .hu-stimme[aria-checked=true]::after{background:#fff;clip-path:polygon(16% 50%,28% 38%,42% 52%,72% 22%,84% 34%,42% 76%)}
.hu-stimme .hu-stempel{--e:calc(var(--z)*.95);--min:12px}
.map .hu-stempel{position:absolute;inset:0 0 34%;width:max-content;height:max-content;margin:auto;background:#fff}
.rules .hu-stempel{padding:0;border:0;background:none;color:inherit;font:800 max(12px,calc(var(--z)*21))/1 "Saira Condensed","Arial Narrow",sans-serif;text-transform:none;transform:none;-webkit-mask:none;mask:none;animation-name:hu-auf}
.rules .sieg .hu-zahlt{display:none}
/* Wenig Platz: Bei den Spielarten stehen die Stimmen in einer Reihe unter dem Namen */
@container zettel (max-width:600px){
  .hu-stimmen > *{--z:min(var(--u),calc(100cqw/680))}
  .hu-stimmen header i{display:none}
  .rules .hu-stimme{grid-template:auto auto/auto minmax(0,1fr);align-content:center;min-height:max(34px,calc(var(--z)*56))}
  .rules .hu-stimme svg{grid-row:span 2}
  .rules .hu-stimme:not(.sieg):has(.leer) b{grid-row:span 2}
  .rules .hu-zahlt.leer{display:none}
  .rules .hu-zahlt{align-items:center;margin-top:calc(var(--z)*3)}
  .rules .hu-stapel{flex-wrap:nowrap;width:auto}
  .rules .hu-stapel i{flex:0 1 auto;width:max(8px,calc(var(--z)*13));min-width:3px}
  .map .hu-stimme b{font-size:max(12px,calc(var(--z)*19))} /* sonst bricht „Kranplatz bei Nacht“ um */
}
@container zettel (max-width:400px){.hu-zettel.map{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-height:430px),(max-width:860px){.hu .wahl .hu-blitz{display:none}} /* sonst bleibt den Siegern kein Platz */
@media (max-height:430px){ /* ohne Bilder */
  .map .hu-stimme{display:grid;align-content:center;justify-content:start;min-height:36px;padding:0 calc(var(--z)*8);aspect-ratio:auto}
  .map .hu-stimme > :is(canvas,.hu-leer),.map .hu-stimme::before,.map .hu-stimme::after{display:none!important}
  .map .hu-stimme b{order:0;padding:0}
  .map .hu-zahlt{align-self:auto;align-items:center;margin-top:calc(var(--z)*3);padding:0;background:none;color:inherit}
  .map .hu-zahlt.leer{display:none}
  .map .hu-stapel{flex-wrap:nowrap;width:auto}
  .map .hu-stapel i{flex:0 1 auto;width:8px;min-width:3px}
  .map .hu-stempel{position:static;padding:0;border:0;background:none;color:inherit;font:800 12px/1 "Saira Condensed","Arial Narrow",sans-serif;text-transform:none;transform:none;-webkit-mask:none;mask:none;animation-name:hu-auf}
  .map .sieg .hu-zahlt{display:none}
}
.hu.narrow .hu-stimmen{position:relative;right:auto;bottom:auto;flex:none;width:auto}
.hu.narrow .wahl .hu-ende{max-height:84%}
.hu.narrow .wahl .hu-blitz{display:none}
.hu.narrow .wahl .hu-schein :is(h3,dl,.hu-frisch){display:none}
.hu.narrow .wahl .hu-schein .hu-namen{margin-top:0}
`;

export const CSS = BASE + STACK + BOARD + HUD + TABLE + STAMPS + STICKERS + NARROW + VOTES;
