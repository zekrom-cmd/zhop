// Zusätzliche Oberflächen für die neuen Maps. Die Nummern hängen an MAT aus js/mapkit.js,
// der GLSL-Block kommt in mapMaterial() direkt vor `diffuseColor.rgb = alb;`.
import { MAT } from '../../js/mapkit.js';

Object.assign(MAT, {
  tiles: 40, grass: 41, snow: 42, rock: 43, neon: 44, windows: 45, ice: 46, stripes: 47, arrow: 48, arrowBack: 49, strata: 50, glowArrow: 51, glowArrowBack: 52, ruin: 53, bark: 54,
  rainbow: 55, dots: 56, checker: 57, quilt: 58, tron: 59, glyph: 60, logs: 61, carpet: 62,
});

// Wie stark leuchten Körper (für das vorberechnete Licht)
export const GLOW = { neon: 2.4, glowArrow: 0.9, glowArrowBack: 0.9, windows: 0.25, tron: 0.35 };

export const EXTRA = /* glsl */`
      if (M >= 40) {
        alb = pow(vAlb, vec3(2.2));
        float rim = (1. - smoothstep(.012, .034 + fe, edge)) * clamp(1.3 - fe * 12., 0., 1.) * .75, paint = 1.;
        if (M == 40) {                                   // Schwimmbadfliesen
          float p = .25; vec2 id = floor(vU / p); float k = fine(fe, p);
          alb *= mix(1., .86 + .26 * h21(id + floor(vPw.y)), k) * (.95 + .08 * big);
          alb = mix(alb, vec3(.72, .80, .80), max(line(rep(u, p), .009, fu), line(rep(v, p), .009, fv)) * k * .55);
          paint = .3;
        } else if (M == 41) {                            // Rasen mit Mähstreifen
          alb *= .80 + .26 * mid + .16 * vnoise(vPw.xz * 8.) * fine(fe, .3) + .07 * step(0., rep(vPw.x + vPw.z * .15, 3.));
          paint = 0.;
        } else if (M == 42) {                            // Schnee
          alb *= .95 + .06 * big + .03 * (mid - .5);
          alb += vec3(.5) * step(.996, h21(floor(vPw.xz * 28.) + floor(vPw.y * 28.))) * fine(fe, .08);
          paint = 0.;
        } else if (M == 43) {                            // Fels
          float s = vnoise(vec2(vPw.y * 1.3 + big * 2., vPw.x * .35 + vPw.z * .35));
          alb *= .80 + .28 * s + .12 * mid;
          paint = .25;
        } else if (M == 44) {                            // Leuchtröhre, Leuchtfläche
          glow = alb * (1.5 + .5 * smoothstep(0., .08, edge)); alb *= .12; paint = 0.;
        } else if (M == 45) {                            // Hausfassade mit Fenstern
          vec2 p = vec2(1.6, 1.9), id = floor(vU / p), q = abs(fract(vU / p) - .5); float k = fine(fe, 1.1);
          float w = (1. - smoothstep(.30, .32 + fu, q.x)) * (1. - smoothstep(.30, .32 + fv, q.y)), r = h21(id + floor(vPw.xz * .02 + vNw.xz * 7.));
          vec3 warm = mix(vec3(1., .62, .26), vec3(.45, .78, 1.), step(.72, h21(id + 3.7)));
          alb = mix(alb * (.9 + .12 * big), vec3(.02, .03, .05), w);
          glow = warm * w * step(.58, r) * (.25 + .65 * h21(id + 9.1)) * mix(.42, 1., k); paint = 0.;
        } else if (M == 46) {                            // Eis
          float c = abs(vnoise(vPw.xz * .55 + 3.) - .5), e = abs(vnoise(vPw.xz * 1.9 + 17.) - .5);
          alb *= .9 + .12 * big;
          alb = mix(alb, vec3(.85, .95, 1.), (1. - smoothstep(.0, .018 + fe * .3, c)) * .55 + (1. - smoothstep(.0, .012 + fe * .6, e)) * .22 * fine(fe, .3));
          paint = .3;
        } else if (M == 47) {                            // breite Streifen, Markise
          float s = smoothstep(-fu, fu, rep(u, 1.2) ) - smoothstep(.6 - fu, .6 + fu, abs(rep(u, 1.2)));
          alb = mix(alb, vec3(.86, .86, .82), clamp(s, 0., 1.));
        } else if (M == 48 || M == 49 || M == 51 || M == 52) { // Pfeile in Laufrichtung
          float h = vD.y, d = (M == 48 || M == 51) ? u : vD.x - u, p = max(1.6, h * .9);
          float x = d + abs(v - h * .5) * .8, m = fract(x / p), f = fu / p + .001;
          float a = (smoothstep(.5 - f, .5 + f, m) - smoothstep(.82 - f, .82 + f, m)) * smoothstep(.06, .06 + fe, edge);
          if (M < 51) { alb = mix(alb * (.93 + .1 * big), min(vec3(1.), alb * .25 + vec3(.72)), a * .85); }
          else { glow = alb * a * 2.2; alb *= .16 + .1 * a; }
        } else if (M == 50) {                            // Sandstein in Schichten
          float y = vPw.y + (big - .5) * 1.4 + .25 * mid, b1 = vnoise(vec2(y * 1.15, 4.)), b2 = vnoise(vec2(y * 4.1, 9.));
          alb = mix(alb, alb * vec3(1.16, .80, .62), smoothstep(.35, .75, b1) * .75);
          alb *= .84 + .24 * b2 + .08 * mid;
          paint = .2;
        } else if (M == 53) {                            // große Steinquader
          float hg = .8, wd = 1.5, r = floor(v / hg), uu = u + mod(r, 2.) * wd * .5 + r * .13, t = h21(vec2(floor(uu / wd), r)), k = fine(fe, hg);
          alb *= mix(1., .82 + .32 * t, k) * (.88 + .18 * mid);
          alb *= 1. - .45 * max(line(rep(v, hg), .018, fv), line(rep(uu, wd), .018, fu)) * k;
          paint = .4;
        } else if (M == 54) {                            // Rinde
          alb *= .72 + .4 * vnoise(vec2(u * 7., v * 1.6) + vPw.xz) ;
          paint = .2;
        } else if (M == 55) {                            // Regenbogen: sechs Bänder quer zur Fläche (unten violett, oben rot)
          float b = clamp(v / vD.y, 0., .999) * 6., i = floor(b);
          vec3 c = i < 1. ? vec3(.30, .08, .62) : i < 2. ? vec3(.05, .25, .80) : i < 3. ? vec3(.04, .55, .25) : i < 4. ? vec3(.95, .72, .05) : i < 5. ? vec3(.95, .34, .03) : vec3(.80, .05, .07);
          alb = c * alb * (.92 + .1 * big); alb *= 1. - .25 * line(fract(b) - .5 - .5 * sign(fract(b) - .5), .03, fv / vD.y * 6.);
          glow = alb * .34; alb *= .82; paint = .5;      // leuchtet etwas, auch auf der Schattenseite
        } else if (M == 56) {                            // Punkte
          vec2 p = vec2(u, v) / 1.1; p.x += mod(floor(p.y), 2.) * .5; float r = length(fract(p) - .5);
          alb = mix(alb * (.95 + .08 * big), min(vec3(1.), alb * .3 + vec3(.62)), (1. - smoothstep(.24, .24 + fe * 1.4, r)) * fine(fe, .6));
        } else if (M == 57) {                            // Schachbrett, 1 m
          vec2 p = abs(vNw.y) > .5 ? vPw.xz : vec2(u, v); float c = mod(floor(p.x) + floor(p.y), 2.);
          alb = mix(alb, vec3(.78, .77, .72), mix(.5, c, fine(fe, .7))) * (.94 + .1 * big);
          paint = .3;
        } else if (M == 58) {                            // Flickendecke mit Nähten
          float q = 2.4; vec2 id = floor(vec2(u, v) / q), f = fract(vec2(u, v) / q); float t = h21(id + 2.3), e = min(min(f.x, 1. - f.x), min(f.y, 1. - f.y)) * q;
          vec3 c = t < .25 ? alb : t < .5 ? alb.brg * .9 + .05 : t < .75 ? min(vec3(1.), alb * .35 + .5) : alb.gbr * .8 + .08;
          float w = step(.5, h21(id + 7.7)); c *= mix(1., .86 + .2 * step(0., rep(mix(u, v, step(.5, h21(id + 4.1))), .5)), w * fine(fe, .3));
          alb = mix(c, vec3(.88, .85, .76), line(e - .12, .018, fe) * step(.4, fract((u + v) * 3.)) * fine(fe, .15)) * mix(.78, 1., smoothstep(0., .10, e));
          paint = .2;
        } else if (M == 59) {                            // dunkle Platte, Kanten und Gitter leuchten
          float g = max(line(rep(u, 2.), .018, fu), line(rep(v, 2.), .018, fv)) * fine(fe, 1.2) * .30, k = 1. - smoothstep(.07, .10 + fe, edge);
          glow = alb * (k * 2.1 + g + .05); alb = alb * .05 + vec3(.012, .012, .022); paint = 0.;
        } else if (M == 60) {                            // Stein mit eingemeißelten Zeichen
          float q = .9; vec2 id = floor(vec2(u, v) / q), f = fract(vec2(u, v) / q) - .5; float t = h21(id + 1.7), k = fine(fe, .35);
          vec2 a2 = abs(f), g = vec2(t < .5 ? f.x : f.y, t < .5 ? f.y : f.x);
          float d = t < .2 ? abs(length(f) - .24) : t < .4 ? min(abs(max(a2.x, a2.y) - .27), length(f) - .05) : t < .6 ? abs(abs(g.y) - .13 - .12 * step(0., g.x)) : t < .8 ? min(abs(a2.x + a2.y - .32), max(a2.x, a2.y) - .07) : abs(abs(rep(g.x + abs(g.y) * .6, .24)) - .06);
          float cutv = (1. - smoothstep(.028, .045 + fe, d)) * step(max(a2.x, a2.y), .40);
          alb *= (.88 + .18 * mid) * mix(1., .52, cutv * k) * (1. - .35 * line(max(a2.x, a2.y) - .48, .015, fe) * k);
          paint = .35;
        } else if (M == 61) {                            // Blockhaus: liegende Stämme
          float q = .42, f = rep(v, q) / (q * .5), r = floor(v / q + .5), k = fine(fv, q);
          alb *= mix(.9, .45 + .62 * sqrt(max(0., 1. - f * f * .94)), k) * (.86 + .24 * h21(vec2(r, 3.)) + .08 * (vnoise(vec2(u * .8, v * 16.)) - .5));
          paint = .15;
        } else if (M == 62) {                            // Teppich mit Rand
          float n = vnoise(vPw.xz * 21.) * fine(fe, .08);
          alb *= .88 + .2 * n + .05 * big; alb = mix(alb, min(vec3(1.), alb * .4 + vec3(.5)), (smoothstep(.34, .34 + fe, edge) - smoothstep(.46, .46 + fe, edge)) * .8);
          paint = 0.;
        }
        alb = mix(alb, min(vec3(1.), alb * 1.55 + .03), rim * paint);
      }
`;
