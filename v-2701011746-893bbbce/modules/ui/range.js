// Schießstand in den Optionen: Das Fadenkreuz folgt der Maus, gedrückt halten schießt. So sieht man Farbe, Streuung und Treffer
// auf hellem und dunklem Grund, bevor es ernst wird. Tempo und Streuung sind die der ersten Waffe, die Größe ist die aus dem Spiel.
import { h, css, on, still } from './dom.js';
import { createAim } from './aim.js';

const RAD = Math.PI / 180, PLACES = [17, 70]; // wo die beiden Figuren stehen, in Prozent der Breite
const W = 48, H = 64; // so grob wird getroffen

export function createRange(cx) {
  const S = cx.settings, gun = { rate: 0.09, spread: 0.55 * RAD, bloom: 0.16 * RAD, bloomMax: 1.5 * RAD, bloomCool: 7 * RAD, ...cx.weapons[0] };
  const view = h('canvas'), aim = createAim(view), note = h('span', '', 'Klick zum Testen'), el = h('div', 'hu-probe');
  const P = { show: true, spread: 0, cross: S.crosshair, version: 0, reload: -1, hook: -1, hooked: false, scale: 1 };
  let loop = 0, last = 0, next = 0, shotT = -9, bloom = 0, fire = false, at = null;

  // Zwei Figuren zum Draufhalten, jedes Mal andere, nie die eigene
  const crowd = cx.skins.map((s, i) => [s, i]).filter(([, i]) => i !== S.skin).sort(() => Math.random() - 0.5);
  const foes = PLACES.slice(0, crowd.length).map((x, k) => {
    const [skin, i] = crowd[k], pic = cx.pics.skin(skin, i % 5), f = { el: h('div', 'hu-figur', cx.pics.frame(pic)), life: 4, solid: null, top: 0 };
    f.el.style.left = x + '%';
    pic.then((c) => {
      if (!c) return;
      const small = h('canvas'); small.width = W; small.height = H;
      const q = small.getContext('2d', { willReadFrequently: true }); q.drawImage(c, 0, 0, W, H);
      const d = q.getImageData(0, 0, W, H).data;
      f.solid = (px, py) => d[(py * W + px) * 4 + 3] > 90;
      while (f.top < H - 1 && !Array.from({ length: W }, (_, px) => f.solid(px, f.top)).some(Boolean)) f.top++;
    });
    return f;
  });
  el.setAttribute('aria-hidden', 'true');
  el.append(...foes.map((f) => f.el), view, note);

  function shoot() {
    const box = el.getBoundingClientRect(), a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * P.spread, x = at.x + Math.cos(a) * r, y = at.y + Math.sin(a) * r;
    bloom = Math.min(gun.bloomMax, bloom + gun.bloom);
    for (const f of foes) {
      if (!f.solid || f.life <= 0) continue;
      const b = f.el.getBoundingClientRect(), px = Math.floor((x - b.left) / b.width * W), py = Math.floor((y - b.top) / b.height * H);
      if (px < 0 || py < 0 || px >= W || py >= H || !f.solid(px, py)) continue;
      const head = py < f.top + (H - f.top) * 0.27;
      f.life -= head ? 2 : 1;
      aim.hit(f.life <= 0 ? 'kill' : head ? 'head' : 'body');
      if (f.life <= 0) { on(f.el, 'weg', true); setTimeout(() => { f.life = 4; on(f.el, 'weg', false); }, 900); }
      else if (!still()) f.el.firstChild.animate?.([{ transform: `translateX(${x < b.left + b.width / 2 ? 5 : -5}px)` }, { transform: 'none' }], 90);
      return;
    }
    const hole = h('i'); hole.style.left = x - box.left + 'px'; hole.style.top = y - box.top + 'px';
    view.before(hole); setTimeout(() => hole.remove(), 1500);
  }
  function frame(t) {
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)), now = t / 1000; last = t;
    if (fire && at && now >= next) { next = now + gun.rate; shotT = now; shoot(); }
    bloom = Math.max(0, bloom - (now - shotT < 0.12 ? 0.25 : 1) * gun.bloomCool * dt);
    P.spread = Math.tan(gun.spread + bloom) / (Math.tan(S.fov * RAD / 2) * 9 / 16) * cx.root.clientHeight / 2;
    aim.draw(dt, P);
    loop = el.isConnected && (fire || now - shotT < 0.6) ? requestAnimationFrame(frame) : 0;
  }
  const wake = () => { if (!loop) { last = performance.now(); loop = requestAnimationFrame(frame); } };
  function move(e) {
    const b = el.getBoundingClientRect();
    at = e && { x: e.clientX, y: e.clientY };
    css(view, 'transform', e ? `translate(${(e.clientX - b.left - b.width / 2).toFixed(1)}px,${(e.clientY - b.top - b.height / 2).toFixed(1)}px)` : 'none');
  }
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerdown', (e) => { if (e.button) return; e.preventDefault(); move(e); fire = true; on(note, 'weg', true); wake(); });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(t, (e) => { fire = false; if (t !== 'pointerup' || e.pointerType !== 'mouse') move(null); });
  return { el, paint() { P.version++; wake(); } };
}
