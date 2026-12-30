// Aussehen von Menü und HUD. Alles hängt an --u (1px bei 1600 × 900) und im Spiel an --h (= --u mal HUD-Größe).
//
// Leitidee: Das Menü ist ein Containerstapel in Kavalierperspektive, lackiert wie die Container in der Karte. Die Schrift steht
// dabei immer gerade zur Bildfläche und bleibt scharf. Im Spiel tragen Zahlen eine dunkle Kontur statt eines Kastens.
const BASE = `
.hu{--rot:#e5432a;--gelb:#f2ae1e;--blau:#0f5aa6;--petrol:#0e9488;--weiss:#f1f0ea;--pflaume:#7b3257;--stahl:#8b98a1;--beton:#c9c5ba;
  --dunkel:#242c33;--matt:#56626b;--neon:#d9f20b;--gold:#ffc02e;--tinte:#1a2229;--u:1px;--h:1px;
  position:absolute;inset:0;isolation:isolate;overflow:hidden;pointer-events:none;color:var(--weiss);
  font:500 calc(var(--u)*20)/1.25 "Saira Condensed","Arial Narrow","Roboto Condensed",system-ui,sans-serif;font-variant-numeric:tabular-nums;-webkit-font-smoothing:antialiased}
.hu *,.hu *::before,.hu *::after{box-sizing:border-box}
:where(.hu) :where(button,input){margin:0;border-radius:0;font:inherit;color:inherit;letter-spacing:inherit}
:where(.hu) :where(button){padding:0;border:0;background:none;text-align:inherit;cursor:pointer}
.hu [hidden]{display:none!important}
.hu-layer{position:absolute;inset:0;visibility:hidden}
.hu-layer.an{visibility:visible}
.hu-st{font-family:"Saira Stencil One",Impact,"Arial Black",sans-serif;font-weight:400;text-transform:uppercase}
`;

/* ------------------------------------------------ Containerstapel */
const STACK = `
.hu-stack{--w:calc(var(--u)*452);position:absolute;left:calc(var(--u)*74);bottom:calc(var(--u)*64);width:var(--w);display:grid;grid-template-columns:1fr 1fr;gap:calc(var(--u)*3);pointer-events:auto}
.hu-box{--c:var(--stahl);--t:var(--weiss);text-align:left;--d:calc(var(--u)*24);--out:0px;position:relative;display:block;width:100%;height:calc(var(--u)*96);color:var(--t);
  transform:translate(calc(var(--out)*-1),calc(var(--out)*.7));transition:transform .13s ease-out;outline:none}
.hu-box.ganz{grid-column:span 2}
.hu-box.hoch{height:calc(var(--u)*124)}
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
.hu-box small{display:block;font:700 calc(var(--u)*19)/1.1 "Saira Condensed","Arial Narrow",sans-serif;opacity:.92;white-space:nowrap}
.hu-box b{--s:calc(var(--u)*30);display:block;font:400 calc(var(--s)*var(--k,1))/1.08 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hu-box.ganz b{--s:calc(var(--u)*40)}
.hu-box.hoch b{--s:calc(var(--u)*70);line-height:1}
.hu-box.rot{--c:var(--rot)}.hu-box.blau{--c:var(--blau)}.hu-box.petrol{--c:var(--petrol)}.hu-box.pflaume{--c:var(--pflaume)}
.hu-box.gelb{--c:var(--gelb);--t:var(--dunkel)}.hu-box.weiss{--c:var(--weiss);--t:var(--dunkel)}.hu-box.stahl{--c:#7d8b95;--t:#fff}
@media (hover:hover){button.hu-box:hover{--out:calc(var(--u)*9);z-index:40!important}}
button.hu-box:focus-visible,button.hu-box.offen{--out:calc(var(--u)*12);z-index:41!important}
button.hu-box:active{--out:calc(var(--u)*3)}
button.hu-box:focus-visible .hu-front{outline:calc(var(--u)*5) solid var(--dunkel);outline-offset:calc(var(--u)*-9)}
button.hu-box.weiss:focus-visible .hu-front,button.hu-box.gelb:focus-visible .hu-front{outline-color:var(--blau)}
/* Warnstreifen, die an High-Cube-Containern wirklich oben an den Ecken kleben */
.hu-box.hoch .hu-front::before{content:"";position:absolute;left:0;right:0;top:0;height:calc(var(--u)*13);
  background:linear-gradient(90deg,transparent calc(var(--u)*92),var(--c) 0 calc(100% - var(--u)*92),transparent 0),repeating-linear-gradient(-55deg,var(--gelb) 0 calc(var(--u)*11),var(--dunkel) 0 calc(var(--u)*22))}
/* Namensschild: der weiße Container oben */
.hu-namebox .hu-front{padding-right:calc(var(--u)*76)}
.hu-namebox input{width:100%;height:calc(var(--u)*50);margin-top:calc(var(--u)*-4);padding:0;border:0;background:none;outline:none;color:var(--dunkel);font:400 calc(var(--u)*38)/1.1 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase;user-select:text;-webkit-user-select:text}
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
.hu-fs{position:absolute;right:calc(var(--u)*28);top:calc(var(--u)*24);width:calc(var(--u)*52);height:calc(var(--u)*52);display:grid;place-items:center;pointer-events:auto}
.hu-fs{background:var(--weiss);color:var(--dunkel)}
.hu-fs svg{width:55%;height:55%}
.hu-fs:hover{background:#fff}.hu-fs:focus-visible{outline:calc(var(--u)*4) solid var(--blau);outline-offset:calc(var(--u)*2)}
`;

/* ------------------------------------------------------ Tafel am Kran */
const BOARD = `
.hu-board{position:absolute;left:calc(var(--u)*606);right:calc(var(--u)*60);top:calc(var(--u)*104);max-width:calc(var(--u)*820);max-height:calc(100% - var(--u)*168);display:flex;flex-direction:column;pointer-events:auto;color:var(--dunkel);z-index:60}
.hu-board::before{content:"";position:absolute;left:0;right:0;bottom:100%;height:calc(var(--u)*400);pointer-events:none;
  background:linear-gradient(90deg,transparent 12%,var(--tinte) 0 calc(12% + var(--u)*4),transparent 0 calc(88% - var(--u)*4),var(--tinte) 0 88%,transparent 0)}
.hu-board::after{content:"";position:absolute;left:6%;right:6%;bottom:100%;height:calc(var(--u)*16);background:repeating-linear-gradient(-55deg,var(--gelb) 0 calc(var(--u)*15),var(--dunkel) 0 calc(var(--u)*30))}
@keyframes hu-kran{from{transform:translateY(-104%) rotate(.6deg)}70%{transform:translateY(0) rotate(-.35deg)}to{transform:none}}
.hu-board.neu{animation:hu-kran .3s cubic-bezier(.2,.8,.4,1);transform-origin:50% -60%}
.hu-board header{flex:none;display:flex;align-items:center;gap:calc(var(--u)*18);padding:calc(var(--u)*14) calc(var(--u)*18) calc(var(--u)*14) calc(var(--u)*30);background:var(--c,var(--dunkel));color:var(--t,var(--weiss))}
.hu-board h2{flex:1;margin:0;font:400 calc(var(--u)*36)/1.1 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-board .hu-zu{flex:none;padding:calc(var(--u)*7) calc(var(--u)*18);background:rgb(0 0 0/.22);color:inherit;font-weight:700}
.hu-board .hu-zu:hover{background:rgb(0 0 0/.36)}
.hu-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:calc(var(--u)*24) calc(var(--u)*30) calc(var(--u)*28);background:var(--weiss);scrollbar-color:var(--stahl) transparent}
.hu-body :focus-visible{outline:calc(var(--u)*4) solid var(--blau);outline-offset:calc(var(--u)*2)}
.hu-body p{margin:0 0 calc(var(--u)*16);max-width:62ch;color:var(--matt)}
.hu-body h3{margin:calc(var(--u)*22) 0 calc(var(--u)*8);font-size:calc(var(--u)*24);font-weight:800;line-height:1.1}
.hu-body > h3:first-child{margin-top:0}

.hu-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(calc(var(--u)*340),1fr));gap:calc(var(--u)*18)}
.hu-karte{position:relative;display:grid;align-content:start;background:#fff;border:calc(var(--u)*4) solid transparent;color:var(--dunkel)}
.hu-karte{background:#fff}
.hu-karte canvas,.hu-karte .hu-leer{display:block;width:100%;aspect-ratio:16/10;background:linear-gradient(#bcd8e6,#e9e4d6)}
.hu-karte b{padding:calc(var(--u)*10) calc(var(--u)*14) 0;font:400 calc(var(--u)*26)/1.1 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-karte span{padding:calc(var(--u)*2) calc(var(--u)*14) calc(var(--u)*12);color:var(--matt)}
.hu-karte:hover{border-color:var(--stahl)}
.hu-karte[aria-pressed=true],.hu-karte[aria-checked=true]{border-color:var(--c,var(--rot))}
.hu-karte[aria-pressed=true]::after,.hu-karte[aria-checked=true]::after{content:"Ausgewählt";position:absolute;left:0;top:0;padding:calc(var(--u)*3) calc(var(--u)*12);background:var(--c,var(--rot));color:var(--t,var(--weiss));font-weight:700}
.hu-skins{grid-template-columns:repeat(auto-fill,minmax(calc(var(--u)*138),1fr));gap:calc(var(--u)*12)}
.hu-skins .hu-karte canvas{aspect-ratio:3/4;background:linear-gradient(#cfe3ec,#ece7da)}
.hu-skins .hu-karte b{padding:calc(var(--u)*6) calc(var(--u)*8) calc(var(--u)*8);font:700 calc(var(--u)*18)/1.1 "Saira Condensed","Arial Narrow",sans-serif;text-transform:none}
.hu-skins .hu-karte[aria-checked=true]::after{content:none}
.hu-skins .hu-karte[aria-checked=true] b{background:var(--pflaume);color:var(--weiss)}

.hu-waffe{display:grid;width:100%;grid-template-columns:calc(var(--u)*190) 1fr calc(var(--u)*190);gap:0 calc(var(--u)*22);align-items:center;padding:calc(var(--u)*10) calc(var(--u)*16);border-left:calc(var(--u)*8) solid transparent}
.hu-waffe + .hu-waffe{margin-top:calc(var(--u)*6)}
.hu-waffe:hover{background:#fff}
.hu-waffe[aria-checked=true]{background:#fff;border-left-color:var(--petrol)}
.hu-waffe svg,.hu-waffe canvas{width:100%;height:calc(var(--u)*74);object-fit:contain}
.hu-waffe b{display:inline-block;margin-right:calc(var(--u)*10);font:400 calc(var(--u)*27)/1.1 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-waffe em{font-style:normal;font-weight:700}
.hu-waffe i{display:block;font-style:normal;color:var(--matt);line-height:1.2}
.hu-wert{display:grid;grid-template-columns:4.6em 1fr;gap:calc(var(--u)*10);align-items:center;font-size:calc(var(--u)*17);line-height:1.35}
.hu-wert u{display:block;height:calc(var(--u)*9);background:var(--beton);text-decoration:none}
.hu-wert u::before{content:"";display:block;height:100%;width:var(--v);background:var(--dunkel)}

.hu-tabs{display:flex;flex-wrap:wrap;gap:calc(var(--u)*4);margin:calc(var(--u)*-24) calc(var(--u)*-30) calc(var(--u)*22);padding:calc(var(--u)*10) calc(var(--u)*30) 0;background:var(--beton)}
.hu-tabs button{padding:calc(var(--u)*7) calc(var(--u)*16) calc(var(--u)*8);font-weight:700;color:var(--dunkel)}
.hu-tabs button:hover{background:rgb(255 255 255/.45)}
.hu-tabs button[aria-selected=true]{background:var(--weiss)}
.hu-zeile{display:grid;grid-template-columns:minmax(calc(var(--u)*150),1fr) minmax(0,1.7fr) calc(var(--u)*88);gap:calc(var(--u)*6) calc(var(--u)*18);align-items:center;min-height:calc(var(--u)*50)}
.hu-zeile > label,.hu-zeile > .hu-l{font-weight:700}
.hu-zeile small{grid-column:2/-1;margin:calc(var(--u)*-5) 0 calc(var(--u)*14);font-size:calc(var(--u)*18);line-height:1.2;color:var(--matt)}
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
.hu-knopf.still{background:var(--beton);color:var(--dunkel)}.hu-knopf.still:hover{background:#dcd9d0}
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
.hu-probe{height:calc(var(--u)*170);margin-bottom:calc(var(--u)*14);background:linear-gradient(90deg,#c3bfb4 0 34%,var(--blau) 0 60%,#2c343b 0 80%,#9fd4e0 0);display:grid;place-items:center}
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
.hu-slot em{position:absolute;left:calc(var(--h)*4);top:0;font:800 calc(var(--h)*15)/1.2 "Saira Condensed","Arial Narrow",sans-serif}
.hu-slot.an{flex-basis:calc(var(--h)*92);height:calc(var(--h)*48);margin-top:calc(var(--h)*-12);background:var(--weiss);color:var(--dunkel);box-shadow:0 0 0 calc(var(--h)*3) var(--tinte)}
.hu-slot.leer:not(.an){color:#ff9c88}
.hu-slot.kalt .hu-gun{opacity:.45}

.hu-tempo{left:50%;bottom:calc(var(--h)*20);width:calc(var(--h)*420);margin-left:calc(var(--h)*-210);text-align:center}
.hu-tempo .hu-zahlen{position:relative;display:inline-block;font-size:calc(var(--h)*86)}
.hu-tempo .hu-kmh{position:absolute;left:100%;bottom:calc(var(--h)*7);margin-left:calc(var(--h)*10);font-size:calc(var(--h)*22);line-height:1}
.hu-tempo .hu-plus{position:absolute;left:100%;top:calc(var(--h)*6);margin-left:calc(var(--h)*10);font-size:calc(var(--h)*34);line-height:1;white-space:nowrap}
.hu-tempo .hu-plus.neg{color:#ff9c88}
/* Die letzten Hops als Balken: Höhe = Tempo, neongelb = perfekt, rot = Tempo verloren */
.hu-spur{position:absolute;right:100%;bottom:calc(var(--h)*8);height:calc(var(--h)*58);margin-right:calc(var(--h)*14);display:flex;align-items:flex-end;gap:calc(var(--h)*5)}
.hu-spur i{flex:0 0 calc(var(--h)*9);height:100%;transform-origin:50% 100%;background:#fff;box-shadow:0 0 0 calc(var(--h)*2.5) var(--tinte);transform:scaleY(.08);opacity:0}
.hu-spur i.voll{opacity:1}.hu-spur i.perfekt{background:var(--neon)}.hu-spur i.schlecht{background:var(--rot)}
.hu-tempo .hu-kette{position:absolute;display:block;left:50%;transform:translateX(-50%);white-space:nowrap;bottom:100%;margin-bottom:calc(var(--h)*3);min-height:1.1em;font-size:calc(var(--h)*32);line-height:1.1;color:var(--neon)}
/* Schwung: füllt sich mit Tricks und Tempo, jede Stufe vervielfacht die Punkte */
.hu-schwung{position:relative;width:calc(var(--h)*300);margin:calc(var(--h)*8) auto 0;transition:opacity .3s}
.hu-gold{--e:var(--h);position:relative;display:block;height:calc(var(--e)*13);background:rgb(26 34 41/.72);box-shadow:0 0 0 calc(var(--e)*3) var(--tinte);overflow:hidden}
.hu-gold i{position:absolute;inset:0;transform-origin:0 0;background:var(--gold)}
.hu-gold u{position:absolute;top:0;bottom:0;width:calc(var(--e)*3);margin-left:calc(var(--e)*-1.5);background:var(--tinte)}
.hu-schwung .hu-k{display:flex;justify-content:space-between;height:calc(var(--h)*25);font-size:calc(var(--h)*21);line-height:calc(var(--h)*27);color:var(--gold)}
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
.hu-rang{left:calc(var(--h)*24);top:calc(var(--h)*22);width:calc(var(--h)*236);display:grid;gap:calc(var(--h)*3)}
.hu-platz{--f:var(--stahl);display:grid;grid-template-columns:1.1em 1fr auto;gap:calc(var(--h)*9);align-items:center;height:calc(var(--h)*31);padding:0 calc(var(--h)*11) 0 calc(var(--h)*10);background:rgb(26 34 41/.74);border-left:calc(var(--h)*6) solid var(--f);color:#fff;font-size:calc(var(--h)*20);line-height:1}
.hu-platz b{font-weight:800}
.hu-platz span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.3}
.hu-platz.ich{background:var(--weiss);color:var(--dunkel)}
.hu-netz{font-size:calc(var(--h)*19);padding-top:calc(var(--h)*3)}
.hu-feed{right:calc(var(--h)*24);top:calc(var(--h)*22);display:grid;justify-items:end;gap:calc(var(--h)*4)}
.hu-kill{display:flex;align-items:stretch;height:calc(var(--h)*31);max-width:calc(var(--h)*430);font-size:calc(var(--h)*20);line-height:calc(var(--h)*31);background:rgb(26 34 41/.74);color:#fff;transition:opacity .4s}
.hu-kill span{padding:0 calc(var(--h)*10);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hu-kill em{flex:none;display:grid;place-items:center;font-style:normal}
.hu-kill .hu-gun{height:calc(var(--h)*21);width:calc(var(--h)*52)}
.hu-kill svg{display:block;height:calc(var(--h)*19);width:calc(var(--h)*30)}
.hu-kill .kopf{margin-left:calc(var(--h)*6)}.hu-kill .kopf svg{width:calc(var(--h)*20)}
.hu-kill.mein{background:var(--gelb);color:var(--dunkel)}
.hu-kill.mich{background:var(--rot)}
.hu-kill.alt{opacity:0}

.hu-aim{left:50%;top:50%;width:260px;height:260px;margin:-130px 0 0 -130px}
.hu-erfolg{--e:var(--h);left:50%;top:50%;margin-top:calc(var(--h)*84);transform:translateX(-50%);width:calc(var(--h)*620);max-width:98%;text-align:center;opacity:0;transition:opacity .25s}
.hu-erfolg.an{opacity:1;transition:none}
.hu-erfolg .hu-z{font-size:calc(var(--e)*40);color:var(--gelb)}
.hu-erfolg .hu-k{font-size:calc(var(--e)*30);line-height:1.15}
.hu-erfolg .hu-k.zusatz{font-size:calc(var(--e)*20)}
/* Parcours: Vorsprung oder Rückstand auf die Bestzeit */
.hu-erfolg.vor .hu-z,.hu-erfolg.nach .hu-z{font-size:calc(var(--e)*54);line-height:1}
.hu-erfolg.vor .hu-z{color:#45e3d1}.hu-erfolg.nach .hu-z{color:#ff7d63}
.hu-dmg{left:0;top:0;font-size:calc(var(--h)*28);will-change:transform;visibility:hidden}
.hu-dmg.kopf{color:#ffd15c;font-size:calc(var(--h)*34)}
.hu-richtung{left:50%;top:50%;width:0;height:0;opacity:0}
.hu-richtung svg{position:absolute;left:calc(var(--h)*-100);top:calc(var(--h)*-190);width:calc(var(--h)*200);height:calc(var(--h)*60);overflow:visible}
.hu-rand{inset:0;opacity:0;background:radial-gradient(ellipse at center,transparent 52%,rgb(200 32 12/.62) 100%)}
.hu-nach{left:50%;top:calc(50% + var(--h)*42);transform:translateX(-50%);font-size:calc(var(--h)*22);white-space:nowrap}
`;

/* ------------------------------------------ Rangliste, Tod, Rundenende */
const TABLE = `
.hu-tab{position:absolute;left:50%;top:50%;width:min(calc(var(--u)*860),calc(100% - 24px));max-height:calc(100% - 24px);transform:translate(-50%,-50%);display:flex;flex-direction:column;background:var(--weiss);color:var(--dunkel)}
.hu-tab header{display:flex;align-items:baseline;gap:calc(var(--u)*16);padding:calc(var(--u)*12) calc(var(--u)*24);background:var(--blau);color:var(--weiss)}
.hu-tab h2{flex:1;margin:0;font:400 calc(var(--u)*30)/1.2 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-tab header span{font-weight:700}
.hu-liste{width:100%;border-collapse:collapse;font-size:calc(var(--u)*21)}
.hu-liste th{padding:calc(var(--u)*9) calc(var(--u)*10) calc(var(--u)*5);font-size:calc(var(--u)*18);font-weight:700;color:var(--matt);text-align:right}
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

.hu-tot{position:absolute;left:50%;top:17%;transform:translateX(-50%);display:grid;justify-items:center;text-align:center;width:min(calc(var(--h)*760),96%)}
@keyframes hu-stempel{from{transform:scale(1.35);opacity:0}to{transform:none;opacity:1}}
.hu-tot h2{margin:0;color:#fff;font:400 calc(var(--h)*82)/1 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase;letter-spacing:.015em;white-space:nowrap;-webkit-text-stroke:calc(var(--h)*10) var(--tinte);paint-order:stroke fill;animation:hu-stempel .14s ease-out}
.hu-tot .hu-von{position:relative;display:grid;grid-template-columns:auto auto;justify-content:center;align-items:center;gap:0 calc(var(--h)*16);margin-top:calc(var(--h)*16);max-width:100%;padding:calc(var(--h)*8) calc(var(--h)*26) calc(var(--h)*9) calc(var(--h)*20);background:var(--weiss);color:var(--dunkel);border-left:calc(var(--h)*10) solid var(--f,var(--rot));line-height:1.2}
.hu-tot .hu-von b{font-size:calc(var(--h)*32);font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hu-tot .hu-von .hu-gun{width:calc(var(--h)*112);height:calc(var(--h)*42)}
.hu-tot .hu-von svg{width:calc(var(--h)*66);height:calc(var(--h)*42);color:var(--blau)}
.hu-tot .hu-von.bild{padding-left:calc(var(--h)*126)}
.hu-tot .hu-von canvas{position:absolute;left:0;bottom:0;width:calc(var(--h)*116);height:calc(var(--h)*116)}
.hu-tot .hu-von span{grid-column:1/-1;font-size:calc(var(--h)*22);font-weight:700}
.hu-tot .hu-k{margin-top:calc(var(--h)*8);font-size:calc(var(--h)*22)}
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
.hu-schein h3{margin:0 0 calc(var(--u)*4);font:400 calc(var(--u)*22)/1.2 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase}
.hu-schein dl{display:grid;grid-template-columns:1fr 1fr;gap:0 calc(var(--u)*32);margin:0}
.hu-schein div{display:flex;align-items:baseline;gap:calc(var(--u)*8);min-width:0;border-bottom:calc(var(--u)*2) dotted var(--beton);line-height:1.45}
.hu-schein .ganz,.hu-schein p{grid-column:1/-1}
.hu-schein .ganz{align-items:center}
.hu-schein .ganz dt{flex:none}
.hu-schein .hu-gold{--e:var(--u);flex:1;min-width:calc(var(--u)*60);max-width:calc(var(--u)*220);margin:0 auto 0 calc(var(--u)*10)}
.hu-schein p{margin:calc(var(--u)*3) 0 calc(var(--u)*5);font-size:calc(var(--u)*18);line-height:1.2;color:var(--matt)}
.hu-schein dt{flex:1;white-space:nowrap}
.hu-schein dd{margin:0;font-weight:800;font-size:calc(var(--u)*22);white-space:nowrap}
.hu-schein em{flex:none;padding:0 calc(var(--u)*7);border:calc(var(--u)*2.5) solid var(--rot);color:#c93119;font:800 calc(var(--u)*17)/1.2 "Saira Condensed","Arial Narrow",sans-serif;transform:rotate(-5deg)}
.hu-ende .hu-knopf{font-size:calc(var(--u)*26);padding:calc(var(--u)*12) calc(var(--u)*30)}
.hu-ende .hu-knopf:focus-visible{outline:calc(var(--u)*4) solid #fff;outline-offset:calc(var(--u)*2)}
.hu-pause{background:rgb(26 34 41/.34)}
.hu-raum{position:absolute;right:calc(var(--u)*60);bottom:calc(var(--u)*64);max-width:calc(var(--u)*520);padding:calc(var(--u)*20) calc(var(--u)*26);background:var(--weiss);color:var(--dunkel);pointer-events:auto}
.hu-raum b{display:block;font:400 calc(var(--u)*44)/1.1 "Saira Stencil One",Impact,sans-serif;user-select:text;-webkit-user-select:text}
.hu-raum p{margin:calc(var(--u)*4) 0 calc(var(--u)*12);color:var(--matt)}
.hu-weg{position:absolute;left:50%;top:calc(var(--u)*92);transform:translateX(-50%);padding:calc(var(--u)*8) calc(var(--u)*20);background:var(--gelb);color:var(--dunkel);font-weight:700;white-space:nowrap}
.hu-fehler{position:absolute;left:50%;top:calc(var(--u)*28);transform:translateX(-50%);max-width:min(calc(var(--u)*620),calc(100% - 24px));padding:calc(var(--u)*12) calc(var(--u)*22);background:var(--gelb);color:var(--dunkel);font-weight:700;pointer-events:auto;z-index:80}
`;

/* ----------------------------- Schmaler Rahmen neben einem Chat, weniger Bewegung */
const NARROW = `
.hu.narrow .hu-stack{left:calc(var(--u)*22);bottom:calc(var(--u)*30);--w:min(calc(var(--u)*520),calc(100% - var(--u)*62))}
.hu.narrow .hu-board{left:calc(var(--u)*12);right:calc(var(--u)*12);top:calc(var(--u)*52);max-width:none;max-height:calc(100% - var(--u)*72)}
.hu.narrow .hu-body{padding:calc(var(--u)*18) calc(var(--u)*18) calc(var(--u)*22)}
.hu.narrow .hu-tabs{margin:calc(var(--u)*-18) calc(var(--u)*-18) calc(var(--u)*16);padding:calc(var(--u)*8) calc(var(--u)*12) 0}
.hu.narrow .hu-tabs button{padding-inline:calc(var(--u)*11)}
.hu.narrow .hu-grid:not(.hu-skins){grid-template-columns:1fr}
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
.hu.narrow .hu-tempo{bottom:calc(var(--h)*96);width:calc(var(--h)*300);margin-left:calc(var(--h)*-150)}
.hu.narrow .hu-tempo .hu-zahlen{font-size:calc(var(--h)*68)}
.hu.narrow .hu-schwung{width:calc(var(--h)*210)}
.hu.narrow .hu-spur{height:calc(var(--h)*46)}
.hu.narrow .hu-rang{left:calc(var(--h)*12);top:calc(var(--h)*12);width:calc(var(--h)*216)}
.hu.narrow .hu-zeit{left:auto;right:calc(var(--h)*14);top:calc(var(--h)*8);transform:none;justify-items:end}
.hu.narrow .hu-feed{right:calc(var(--h)*12);top:calc(var(--h)*88)}
.hu.narrow .hu-kill{max-width:calc(var(--h)*300)}
.hu.narrow .hu-nach{top:calc(50% + var(--h)*34)}
/* Der Stempel „Hops gegangen“ braucht den Platz unter der zweiten Zeile */
.hu.narrow .hu-game.tot .hu-kill:nth-child(n+3){display:none}
.hu.narrow .hu-liste .weg{display:none}
.hu.narrow .hu-tot h2{font-size:calc(var(--h)*54)}
.hu.narrow .hu-ende{left:12px;top:auto;bottom:calc(var(--u)*16);transform:none;max-height:66%;gap:calc(var(--u)*11)}
.hu.narrow .hu-ende h1{font-size:calc(var(--u)*56*var(--k,1))}
.hu.narrow .hu-ende .hu-tab header{display:none}
.hu.narrow .hu-schein dl{gap:0 calc(var(--u)*18)}
.hu.narrow .hu-raum{left:calc(var(--u)*22);right:calc(var(--u)*22);bottom:auto;top:calc(var(--u)*22)}
@media (prefers-reduced-motion:reduce){.hu *,.hu *::before,.hu *::after{animation:none!important;transition:none!important}}
`;

export const CSS = BASE + STACK + BOARD + HUD + TABLE + NARROW;
