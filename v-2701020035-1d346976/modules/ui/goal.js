// Auftrag der Spielart: Zeile unter der Uhr und Zielmarke im Bild. Kommt pro Bild als d.goal = { title, text, left?, part?, at?, hot? } oder null.
import { h, text, on, css } from './dom.js';
import { ICONS } from './icons.js';

const NEAR = 5; // Meter, darunter braucht niemand mehr eine Marke
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function createGoal(cx) {
  const title = h('b'), rest = h('em'), more = h('span'), bar = h('i'), track = h('div', 'hu-strich', bar);
  const line = h('div', 'hu-auftrag hu-k', h('p', '', title, rest), more, track);
  const box = ICONS.parcel(), ring = ICONS.ring(), arrow = ICONS.arrow(), dist = h('b', 'hu-k'), spud = ICONS.potato(), prey = ICONS.prey(), disc = ICONS.target(), mark = h('div', 'hu-ziel', arrow, box, ring, spud, prey, disc, dist);
  const P = { x: 0, y: 0, z: 0 };
  let W = 1600, H = 900, u = 1, fresh = true, flip = 0, hangs = [], boxes = null, age = 0;

  // Uhr, Rangliste und Killfeed hängen von oben ins Bild. Wo sie ist, bleibt die Marke darunter (room = so weit reicht sie selbst hinauf), daneben gleitet sie wieder nach oben.
  const below = (x, y, room) => { for (const q of boxes) if (q.height) y += Math.max(0, q.bottom + room * u - y) * clamp(4 / 3 - Math.max(q.left - x, x - q.right) / (90 * u), 0, 1); return Math.min(y, H * 0.42); };

  // Ist das Ziel nicht im Bild, klebt die Marke am linken oder rechten Rand und zeigt, wohin man sich drehen muss
  function place(dt, d, g) {
    const at = g.at, s = d.me.s, away = Math.hypot(at.x - s.x, at.y - s.y, at.z - s.z), show = clamp((away - NEAR) / 1.5, 0, 1);
    css(mark, 'visibility', show > 0 ? 'inherit' : 'hidden');
    if (!show) { fresh = true; return; }
    // In der Welt leicht nachziehen, sonst zittert die Marke über jemandem, der rennt
    const k = fresh || Math.hypot(at.x - P.x, at.y - P.y, at.z - P.z) > 6 ? 1 : 1 - Math.exp(-18 * dt);
    fresh = false;
    P.x += (at.x - P.x) * k; P.y += (at.y - P.y) * k; P.z += (at.z - P.z) * k;
    const v = d.camera.matrixWorldInverse.elements, p = d.camera.projectionMatrix.elements, aim = cx.rules === 'scheiben', foe = cx.rules === 'sonder', y0 = P.y + (foe ? 2 : g.hot ? 2.4 : aim ? 0.6 : 1.2); // foe: der nächste Gegner bei Blutdurst
    const X = v[0] * P.x + v[4] * y0 + v[8] * P.z + v[12], Y = v[1] * P.x + v[5] * y0 + v[9] * P.z + v[13], ahead = -(v[2] * P.x + v[6] * y0 + v[10] * P.z + v[14]);
    const side = 60 * u, low = H - (cx.narrow ? 270 : 200) * u;
    if (!boxes || (age -= dt) <= 0) { boxes = hangs.map((e) => e.getBoundingClientRect()); age = 0.3; } // ihre Texte und Zeilen wechseln
    let x = W / 2 * (1 + p[0] * X / ahead), y = H / 2 * (1 - p[5] * Y / ahead) - (aim || foe ? 62 * u : 0), turn = null; // über der Scheibe oder dem Kopf, nicht davor: Man will ja zielen
    if (ahead < 0.1 || x < side || x > W - side) {
      turn = X > 0 ? 0 : 180;
      x = X > 0 ? W - side : side;
      y = clamp(H / 2 * (1 - p[5] * Y / Math.hypot(X, ahead)), below(x, H * 0.34, 32), H * 0.6);
    } else {
      const top = below(x, (cx.narrow || aim ? 200 : 150) * u, 62);
      if (y < top) { y = top; turn = -90; } else if (y > low) { y = low; turn = 90; }
    }
    mark.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    css(arrow, 'visibility', turn === null ? 'hidden' : 'inherit');
    if (turn !== null) css(arrow, 'transform', `rotate(${turn}deg) translateX(calc(var(--h)*41))`);
    // Vor dem Fadenkreuz wird sie blass, damit sie keinen Gegner verdeckt
    css(mark, 'opacity', (show * (Math.hypot(x - W / 2, y - H / 2) < 90 * u ? 0.45 : 1)).toFixed(2));
    const hot = cx.rules === 'kartoffel', sign = aim ? disc : foe ? prey : hot ? (g.hot ? prey : spud) : g.hot ? ring : box;
    for (const e of [box, ring, spud, prey, disc]) css(e, 'display', e === sign ? 'block' : 'none');
    on(mark, 'kartoffel', hot || foe); on(mark, 'scheiben', aim);
    text(dist, `${Math.round(away)} m`);
  }

  return {
    line, mark,
    size(w, height, scale) { W = w; H = height; u = scale; boxes = null; },
    under(...els) { hangs = els; },
    update(dt, d) {
      const g = d.goal, seconds = Number.isFinite(g?.left) ? Math.max(0, Math.ceil(g.left)) : null, aims = g?.at && d.me?.alive && d.camera;
      css(line, 'display', g ? 'grid' : 'none');
      on(cx.root, 'auftrag', !!g);
      if (!aims) { css(mark, 'visibility', 'hidden'); fresh = true; }
      if (!g) return;
      const name = g.title ?? '', task = g.text ?? '';
      if (title._t !== name || more._t !== task) age = 0; // gleich neu messen
      text(title, name); text(more, task);
      on(line, 'paket', cx.rules === 'paket'); on(line, 'kartoffel', cx.rules === 'kartoffel'); on(line, 'hot', !!g.hot);
      css(rest, 'display', seconds === null ? 'none' : 'inline-block');
      if (seconds !== null && rest._t !== String(seconds)) { // jede Sekunde ein kleiner Schlag, wenn es knapp wird
        text(rest, String(seconds)); flip ^= 1;
        on(rest, 'tick', seconds <= 5 && !!flip); on(rest, 'tack', seconds <= 5 && !flip);
      }
      on(line, 'eilt', seconds !== null && seconds <= 5);
      css(track, 'display', Number.isFinite(g.part) ? 'block' : 'none');
      if (Number.isFinite(g.part)) css(bar, 'transform', `scaleX(${Math.round(clamp(g.part, 0, 1) * 200) / 200})`);
      if (aims) place(dt, d, g); // zuletzt, denn sie weicht den Zeilen aus
    },
  };
}
