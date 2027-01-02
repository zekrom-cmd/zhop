// Der Container für die Einblendungen im Video. Früher sah so das Menü aus.
export const KISTE = `
#tr .hu-box{--c:var(--stahl);--t:var(--weiss);padding:0;border-radius:0;background:none;text-align:left;--d:calc(var(--u)*24);--out:0px;position:relative;grid-column:span 5;display:block;width:100%;height:calc(var(--u)*96);color:var(--t);
  transform:translate(calc(var(--out)*-1),calc(var(--out)*.7));transition:transform .13s ease-out;outline:none}
#tr .hu-box.ganz{grid-column:span 10}
#tr .hu-box.hoch{height:calc(var(--u)*124)}
#tr .hu-box.flach{height:calc(var(--u)*72)}
#tr :where(.hu-box) .hu-front{position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;padding:0 calc(var(--u)*24);overflow:hidden;
  background:linear-gradient(90deg,var(--c) calc(var(--u)*9),transparent 0 calc(100% - var(--u)*9),var(--c) 0),
    repeating-linear-gradient(90deg,rgb(255 255 255/.13) 0 calc(var(--u)*1.5),transparent 0 calc(var(--u)*7),rgb(0 0 0/.15) 0 calc(var(--u)*8.5),rgb(0 0 0/.07) 0 calc(var(--u)*13)) var(--c);
  box-shadow:inset 0 calc(var(--u)*4) 0 color-mix(in srgb,var(--c) 78%,#fff),inset 0 calc(var(--u)*-6) 0 color-mix(in srgb,var(--c) 80%,#000)}
/* Oberseite und Türseite liegen in der Tiefe nach rechts oben */
#tr .hu-box::before,#tr .hu-box::after{content:"";position:absolute;transition:width .13s ease-out,height .13s ease-out}
#tr .hu-box::before{left:0;bottom:100%;width:100%;height:calc((var(--d) + var(--out))*.7);transform-origin:0 100%;transform:skewX(-55deg);
  background:repeating-linear-gradient(90deg,rgb(0 0 0/.08) 0 calc(var(--u)*2),transparent 0 calc(var(--u)*20)) color-mix(in srgb,var(--c) 80%,#fff)}
#tr .hu-box::after{left:100%;top:0;height:100%;width:calc(var(--d) + var(--out));transform-origin:0 0;transform:skewY(-35deg);
  background:linear-gradient(90deg,transparent 18%,rgb(255 255 255/.34) 0 25%,transparent 0 36%,rgb(255 255 255/.34) 0 43%,rgb(0 0 0/.3) 0 48%,transparent 0 58%,rgb(255 255 255/.34) 0 65%,transparent 0 76%,rgb(255 255 255/.34) 0 83%,transparent 0) color-mix(in srgb,var(--c) 66%,#000)}
/* Eckbeschläge wie am echten Container */
#tr :where(.hu-box) .hu-front::after{content:"";position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(ellipse 34% 30% at 50% 50%,rgb(0 0 0/.55) 96%,transparent) 0 0,radial-gradient(ellipse 34% 30% at 50% 50%,rgb(0 0 0/.55) 96%,transparent) 100% 0,
    radial-gradient(ellipse 34% 30% at 50% 50%,rgb(0 0 0/.55) 96%,transparent) 0 100%,radial-gradient(ellipse 34% 30% at 50% 50%,rgb(0 0 0/.55) 96%,transparent) 100% 100%;
  background-size:calc(var(--u)*12) calc(var(--u)*10);background-repeat:no-repeat}
#tr .hu-box :is(small,b){color:inherit}
#tr .hu-box small{display:block;font:700 max(12px,calc(var(--u)*19))/1.1 "Saira Condensed","Arial Narrow",sans-serif;opacity:.92;white-space:nowrap}
#tr .hu-box b{--s:calc(var(--u)*30);display:block;font:400 calc(var(--s)*var(--k,1))/1.08 "Saira Stencil One",Impact,sans-serif;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#tr .hu-box.ganz b{--s:calc(var(--u)*40)}
#tr .hu-box.hoch b{--s:calc(var(--u)*70);line-height:1}
#tr .hu-box.rot{--c:var(--rot)}#tr .hu-box.blau{--c:var(--blau)}#tr .hu-box.petrol{--c:var(--petrol)}#tr .hu-box.pflaume{--c:var(--pflaume)}
#tr .hu-box.gruen{--c:var(--gruen)}#tr .hu-box.himmel{--c:var(--himmel);--t:var(--dunkel)}
#tr .hu-box.klebt{--c:var(--kleber);--t:var(--dunkel)}
#tr .hu-box.gelb{--c:var(--gelb);--t:var(--dunkel)}#tr .hu-box.weiss{--c:var(--weiss);--t:var(--dunkel)}#tr .hu-box.stahl{--c:#7d8b95;--t:#fff}
/* Warnstreifen, die an High-Cube-Containern wirklich oben an den Ecken kleben */
#tr .hu-box.hoch .hu-front::before{content:"";position:absolute;left:0;right:0;top:0;height:calc(var(--u)*13);
  background:linear-gradient(90deg,transparent calc(var(--u)*var(--ecke,92)),var(--c) 0 calc(100% - var(--u)*var(--ecke,92)),transparent 0),repeating-linear-gradient(-55deg,var(--gelb) 0 calc(var(--u)*11),var(--dunkel) 0 calc(var(--u)*22))}
`;
