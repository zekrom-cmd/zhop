// Blitzer: Wer zu schnell durchs Messfeld hüpft, wird geblitzt und von der Kamera im Kasten schwarz-weiß fotografiert.
// map.radars = [{ x, y, z (Linse), box: [x0, z0, x1, z1], y0, y1, limit (m/s) }], gebaut mit radar() aus js/mapkit.js.
import { THREE } from './lib.js';
import { speedOf } from './move.js';

const PIC = [520, 340], CALM = 3.5; // so lange hat ein Blitzer danach Ruhe
const two = (n) => String(n).padStart(2, '0');

export function createRadar({ scene, stage, bus, settings }) {
  const light = document.body.appendChild(document.createElement('div')), card = document.body.appendChild(document.createElement('figure'));
  light.id = 'blitzlicht'; card.id = 'blitz';
  const cam = new THREE.PerspectiveCamera(50, 1.5, 0.05, 900), look = new THREE.Vector3();
  const glow = document.createElement('canvas'); glow.width = glow.height = 64;
  const c2 = glow.getContext('2d'), grad = c2.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, '#fff'); grad.addColorStop(0.25, '#ffd9b8'); grad.addColorStop(1, '#ff5a2000');
  c2.fillStyle = grad; c2.fillRect(0, 0, 64, 64);
  const star = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(glow), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  star.visible = false; star.renderOrder = 5; scene.add(star);
  const T = { best: null, last: null };
  let list = [], lit = 0, shown = 0, own = 0, always = false; // own = mein schnellstes Foto der Runde, always = Übungskurs: jedes Mal ein Foto

  T.setMap = (map) => { list = (map.radars ?? []).map((r) => ({ ...r, rest: 0, inside: new Set() })); T.best = T.last = null; shown = own = 0; always = !!map.course; card.className = ''; star.visible = false; };
  bus.on('match', (d) => {
    lit = shown = 0; star.visible = false; card.className = ''; // auch am Ende: In Wiederholung, Siegerehrung und Menü läuft update() nicht
    if (d.phase !== 'play') return;
    T.best = T.last = null; own = 0;
    for (const r of list) { r.rest = 0; r.inside.clear(); }
  });

  // Pro Bild. snap(cam, Bildgröße) macht das Foto, null = gerade nicht (Tests ohne Bild)
  T.update = (dt, G, me, snap) => {
    if (lit > 0) { lit -= dt; star.visible = lit > 0; star.material.opacity = Math.min(1, lit / 0.1); }
    if (shown > 0 && (shown -= dt) <= 0) card.className = 'weg';
    if (!G || G.match.phase !== 'play') return;
    for (const r of list) {
      r.rest -= dt;
      for (const f of G.fighters) {
        const s = f.s, on = f.alive && s.x > r.box[0] && s.x < r.box[2] && s.z > r.box[1] && s.z < r.box[3] && s.y > r.y0 && s.y < r.y1, v = on ? speedOf(s) : 0;
        if (!on) { r.inside.delete(f.id); continue; }
        if (r.inside.has(f.id) || v < r.limit || r.rest > 0) continue;
        r.inside.add(f.id); r.rest = CALM;
        shoot(r, f, v, f === me, snap);
      }
    }
  };

  function shoot(r, f, v, mine, snap) {
    const kmh = Math.floor(v * 3.6 + 1e-6);
    const news = mine && (always || kmh > own); // auf dem Kampfplatz nur melden, wenn es schneller war als vorher
    if (news) own = kmh;
    lit = 0.17;
    bus.emit('radar', { id: f.id, v, limit: r.limit, x: r.x, y: r.y, z: r.z });
    const flash = () => { star.position.set(r.x, r.y - 0.4, r.z); star.scale.setScalar(5.5); star.material.opacity = 1; star.visible = true; }; // erst nach dem Foto, sonst blendet er die eigene Kamera
    if (!news && kmh <= (T.best?.kmh ?? 0)) return flash();
    const p = f.view, gap = Math.hypot(p.x - r.x, p.y + 1 - r.y, p.z - r.z);
    cam.position.set(r.x, r.y, r.z); look.set(p.x, p.y + 0.95, p.z); cam.lookAt(look);
    cam.fov = Math.min(78, 2 * Math.atan(1.3 / gap) * 180 / Math.PI);
    const picture = snap?.(cam, ...PIC) ?? null, shot = { picture, canvas: picture, kmh, name: f.name, id: f.id, limit: r.limit * 3.6 };
    flash();
    if (kmh > (T.best?.kmh ?? 0)) T.best = shot;
    if (!news) return;
    T.last = shot;
    if (settings.flashes !== false) { light.className = ''; void light.offsetWidth; light.className = 'an'; }
    if (!picture) return;
    const d = new Date(), line = (tag, s) => Object.assign(document.createElement(tag), { textContent: s }), cap = document.createElement('figcaption');
    cap.append(line('b', `${kmh} km/h`), line('span', `erlaubt ${Math.round(r.limit * 3.6)}`), line('span', `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`));
    card.replaceChildren(cap, picture);
    card.className = 'an'; shown = 3.4;
  }
  return T;
}
