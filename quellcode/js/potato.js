// Heiße Kartoffel zum Ansehen: Sie glüht auf dem Rücken des Trägers, raucht und hat eine Lunte. Geht sie hoch, regnet es Pommes.
// Trägst du sie selbst, jonglierst du sie in der linken Hand, und der Bildrand glüht mit. Die Regeln stehen in js/modes.js, hier wird nur gezeichnet.
// Orangerot gehört der Kartoffel und heißt überall dasselbe: Abstand halten.
import { THREE, clamp, damp, lerp, lin, rand } from './lib.js';
import { POTATO } from './modes.js';

export const EMBER = 0xff5a1f;
const DARK = 0x6b1f08, CORD = 0xeadfc4, INK = '#1a2229', CREAM = 0xf6e3ae;
const vec = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// Knolle: Kugel mit Beulen und dunklen Augen, Halbmesser rund ein drittel Meter
function lump() {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, v = vec(), m = vec(), col = [], eyes = [];
  for (let i = 0; i < 11; i++) { const y = 1 - (i + 0.5) / 5.5, r = Math.sqrt(1 - y * y), a = i * 2.4 + 0.7; eyes.push(vec(Math.cos(a) * r, y, Math.sin(a) * r)); }
  const near = (q) => Math.max(...eyes.map((e) => e.dot(q)));
  for (let i = 0; i < p.count; i += 3) {
    m.set(0, 0, 0); for (let j = 0; j < 3; j++) m.add(v.fromBufferAttribute(p, i + j));
    const c = lin(near(m.normalize()) > 0.955 ? DARK : EMBER), k = 0.56 + 0.2 * Math.abs(Math.sin(i * 12.9)); // Facetten leicht verschieden hell, dunkler als EMBER, sonst wird es in der Sonne rosa
    for (let j = 0; j < 3; j++) {
      v.fromBufferAttribute(p, i + j);
      const d = 1 + 0.08 * Math.sin(v.x * 3.1 + 1) + 0.07 * Math.sin(v.y * 4.3 + v.z * 2.2) + 0.05 * Math.sin(v.z * 5.1 - v.x * 2) - 0.12 * clamp((near(v) - 0.94) / 0.06, 0, 1);
      p.setXYZ(i + j, v.x * d * 0.29, v.y * d * 0.36, v.z * d * 0.26);
      col.push(c[0] * k, c[1] * k, c[2] * k);
    }
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
const CURVE = new THREE.CatmullRomCurve3([vec(0, 0.3, 0), vec(0.02, 0.42, 0), vec(0.1, 0.5, 0.02), vec(0.21, 0.49, 0.03)]), RINGS = 12, SIDES = 5;

export function createPotato({ scene, camera, bus, fx, hand = null }) {
  const body = lump(), cord = new THREE.TubeGeometry(CURVE, RINGS, 0.022, SIDES), star = new THREE.OctahedronGeometry(0.07);
  const cordMat = new THREE.MeshLambertMaterial({ color: CORD }), starMat = new THREE.MeshBasicMaterial({ color: 0xfff0b0, toneMapped: false, fog: false });
  const tip = vec();

  function build() {
    const g = new THREE.Group(), skin = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0xffffff }), rimMat = new THREE.MeshBasicMaterial({ color: EMBER, side: THREE.BackSide, toneMapped: false });
    skin.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;'); }; // glüht in der eigenen Farbe, die Augen bleiben dunkel
    const mesh = new THREE.Mesh(body, skin), rim = new THREE.Mesh(body, rimMat), fuse = new THREE.Mesh(cord.clone(), cordMat), spark = new THREE.Mesh(star, starMat);
    mesh.castShadow = true; rim.scale.setScalar(1.13);
    g.add(mesh, rim, fuse, spark); g.visible = false;
    // heat = verbrannter Anteil des Zünders, beat = 1 bei jedem Ticken, burn = wie weit die Lunte ab ist
    g.glow = (heat, beat, burn) => {
      skin.emissiveIntensity = 0.35 + heat * 0.55 + beat * (0.2 + heat * 0.4);
      rimMat.color.set(beat > 0.5 && heat > 0.5 ? 0xffffff : EMBER);
      const u = 1 - 0.92 * clamp(burn, 0, 1);
      fuse.geometry.setDrawRange(0, Math.max(1, Math.ceil(u * RINGS)) * SIDES * 6);
      spark.position.copy(CURVE.getPoint(u, tip)); spark.rotation.set(rand(6), rand(6), 0); spark.scale.setScalar(rand(0.7, 1.5));
    };
    return g;
  }

  /* ----------------------------------------------------------------- Pfeil */
  const cv = Object.assign(document.createElement('canvas'), { width: 96, height: 96 }), c = cv.getContext('2d');
  c.lineJoin = 'round'; c.lineWidth = 14; c.strokeStyle = INK; c.fillStyle = '#ff5a1f';
  c.beginPath(); for (const [x, y] of [[36, 12], [60, 12], [60, 44], [82, 44], [48, 84], [14, 44], [36, 44]]) c.lineTo(x, y);
  c.closePath(); c.stroke(); c.fill();
  const arrowMat = new THREE.SpriteMaterial({ map: Object.assign(new THREE.CanvasTexture(cv), { colorSpace: THREE.SRGBColorSpace }), depthTest: false, depthWrite: false, sizeAttenuation: false, fog: false, toneMapped: false });
  const units = [0, 1].map(() => {
    const g = build(), arrow = new THREE.Sprite(arrowMat);
    arrow.scale.setScalar(0.055); arrow.renderOrder = 905; arrow.visible = false;
    scene.add(g, arrow);
    return { g, arrow, by: null, fly: 0, from: vec(), beat: 0, puff: 0 };
  });

  /* ------------------------------------------------ Pommes nach dem Knall */
  const N = 90, fries = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.07, 0.52), new THREE.MeshLambertMaterial(), N), F = Array.from({ length: N }, () => ({ age: 9, life: 0 })), O = new THREE.Object3D();
  fries.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
  fries.frustumCulled = false; fries.visible = false; scene.add(fries);
  let next = 0;
  function rain(x, y, z) {
    for (let i = 0; i < N / 2; i++, next = (next + 1) % N) {
      const a = rand(6.283), v = rand(1.5, 8), k = rand(0.85, 1.1), col = lin(i % 6 ? 0xf2c14e : 0xc98a2b);
      Object.assign(F[next], { age: 0, life: rand(2.2, 3.4), x, y, z, vx: Math.cos(a) * v, vy: rand(4, 13), vz: Math.sin(a) * v, a: rand(6.283), b: rand(6.283), s: rand(4, 14), floor: y - 1 });
      fries.instanceColor.setXYZ(next, col[0] * k, col[1] * k, col[2] * k);
    }
    fries.instanceColor.needsUpdate = true; fries.visible = true;
  }
  function fall(dt) {
    if (!fries.visible) return;
    let on = false;
    F.forEach((f, i) => {
      f.age += dt;
      if (f.age >= f.life) O.scale.setScalar(0);
      else {
        on = true;
        if (f.y > f.floor || f.vy > 0) { f.vy -= 20 * dt; f.x += f.vx * dt; f.y = Math.max(f.floor + 0.04, f.y + f.vy * dt); f.z += f.vz * dt; f.a += f.s * dt; f.b += f.s * 0.6 * dt; if (f.y <= f.floor + 0.04) { f.vy = 0; f.a = 0; f.y = f.floor; } }
        O.position.set(f.x, f.y, f.z); O.rotation.set(f.a, f.b, 0); O.scale.setScalar(Math.min(1, (f.life - f.age) * 4));
      }
      O.updateMatrix(); fries.setMatrixAt(i, O.matrix);
    });
    fries.instanceMatrix.needsUpdate = true; fries.visible = on;
  }

  /* --------------------------------------------- Du hast sie: Hand und Rand */
  const edge = document.createElement('div');
  edge.style.cssText = 'position:fixed;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse 74% 78% at 50% 46%,#ff5a1f00 66%,#ff5a1f8c 88%,#ff3a0ae0 100%)';
  document.querySelector('#c')?.after(edge); // über dem Bild, unter dem HUD
  const mine = new THREE.Group(), own = build(), SMOKE = 9, haze = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x9c948a }), SMOKE);
  own.visible = true; own.scale.setScalar(0.17); haze.frustumCulled = false; mine.visible = false; mine.add(own, haze);
  let arm = null, lift = 0, toss = 0, shine = 0, time = 0;
  if (hand?.scene) {
    hand.scene.add(mine);
    // Eine eigene linke Hand, denn die der Waffe gehört dem Greifhaken. Fehlt das Modul, schwebt die Kartoffel eben.
    import('../modules/weapons/models/arms.js').then(({ createArms }) => {
      arm = createArms().left; mine.add(arm.root); arm.fit({ r: 0.043, along: false }); arm.curl(0.42);
    }).catch(() => {});
  }
  function juggle(dt, P, heat, beat, burn) {
    const busy = hand?.arms?.left?.root.visible; // die andere linke Hand wirft gerade den Haken
    lift = damp(lift, P && !busy ? 1 : 0, P && !busy ? 9 : 14, dt);
    mine.visible = lift > 0.01;
    if (!mine.visible) return;
    if (beat === 1) toss = 1; // bei jedem Ticken fliegt sie hoch, so heiß ist sie
    toss = Math.max(0, toss - dt * lerp(2.6, 6, heat));
    const up = Math.sin(toss * Math.PI) * lerp(0.035, 0.075, heat), y = lerp(-0.52, -0.255, lift) - Math.sin(toss * Math.PI * 2) * 0.008, x = -0.27, z = -0.52;
    mine.quaternion.setFromRotationMatrix(camera.matrixWorld);
    own.position.set(x + 0.004, y + 0.062 + up, z); own.rotation.set(0.5 + toss * 5, 0.6, 1.2 + toss * 3);
    own.glow(heat, beat, burn);
    if (arm) { arm.root.position.set(x, y, z); arm.root.rotation.set(0.35, 0.25, Math.PI / 2 - 0.15); arm.reach(tip.set(-0.35, -0.55, 1)); }
    for (let i = 0; i < SMOKE; i++) {
      const u = (time * (0.7 + heat * 0.6) + i / SMOKE) % 1;
      O.position.set(own.position.x + Math.sin(i * 5 + time * 2) * 0.012 * (1 + u), own.position.y + 0.05 + u * 0.12, z); O.rotation.set(i, time + i, 0); O.scale.setScalar(Math.sin(u * Math.PI) * lerp(0.007, 0.013, heat)); O.updateMatrix(); haze.setMatrixAt(i, O.matrix);
    }
    haze.instanceMatrix.needsUpdate = true;
  }

  /* ------------------------------------------------------------- Ereignisse */
  const ticks = new Set();
  bus.on('potato', (d) => {
    if (d.what === 'tick') ticks.add(d.to);
    if (d.what === 'pass' || d.what === 'get') fx.ring?.(d.x, d.y - 1, d.z, 2.4, 0.45, EMBER);
    if (d.what !== 'boom') return;
    rain(d.x, d.y, d.z);
    fx.ring?.(d.x, d.y - 1, d.z, 8, 0.8, EMBER); fx.ring?.(d.x, d.y - 0.95, d.z, 5, 0.55, 0xffffff);
    for (let i = 0; i < 22; i++) { const a = rand(6.283), v = rand(2, 9); fx.puff?.(d.x, d.y, d.z, Math.cos(a) * v, rand(3, 11), Math.sin(a) * v, rand(0.09, 0.24), rand(0.7, 1.3), i % 4 ? CREAM : EMBER, 20, 0.5); } // Kartoffelbrei
  });

  const V = {};
  // G = null: gerade läuft Siegerehrung. me = du, wenn du aus der eigenen Figur schaust.
  V.update = (dt, G, me) => {
    const list = G?.mode?.potatoes ?? [], marked = me && G?.mode?.hud?.(me)?.at; // den zeigt schon die Marke im HUD
    let held = null, H = 0, B = 0, burnt = 0;
    time += dt;
    units.forEach((u, i) => {
      const P = list[i], f = P?.by ? G.byId.get(P.by) : null, v = f?.view;
      u.g.visible = u.arrow.visible = false;
      if (!f?.alive) { u.by = null; return; }
      u.beat = ticks.has(P.by) ? 1 : Math.max(0, u.beat - dt * 7);
      const heat = 1 - clamp(P.left / P.total, 0, 1), burn = (P.total - P.left) / POTATO.fuse[1], s = Math.sin(f.yaw), k = Math.cos(f.yaw);
      if (u.by !== P.by) { u.fly = u.by ? 1 : 0; u.from.copy(u.g.position); u.by = P.by; } // fliegt im Bogen vom alten zum neuen Träger
      u.g.position.set(v.x + s * 0.43, v.y + v.h * 0.64, v.z + k * 0.43);
      if (u.fly > 0) { u.fly = Math.max(0, u.fly - dt * 5); const q = u.fly * u.fly; u.g.position.lerp(u.from, q); u.g.position.y += Math.sin(q * Math.PI) * 0.8; }
      if (f === me) { held = P; H = heat; B = u.beat; burnt = burn; return; }
      const shake = Math.max(0, heat - 0.7) * 0.12;
      u.g.rotation.set(0.12 + rand(-shake, shake), f.yaw, 0.12 + rand(-shake, shake));
      u.g.scale.setScalar(1 + heat ** 3 * 0.22 + u.beat * (0.05 + heat * 0.13)); // bläht sich auf, bevor sie platzt
      u.g.glow(heat, u.beat, burn);
      u.g.visible = camera.position.distanceTo(u.g.position) > 1.1; // sonst steckt die Kamera drin, zum Beispiel wenn du damit stirbst
      u.arrow.visible = marked !== P;
      u.arrow.position.set(v.x, v.y + v.h + 0.95 + Math.abs(Math.sin(time * 4)) * 0.18, v.z);
      if ((u.puff -= dt) > 0) return;
      u.puff = lerp(0.075, 0.03, heat);
      const g = u.g.position, tone = heat > 0.6 ? 0x5b5550 : 0x8d867d;
      fx.puff?.(g.x + rand(-0.1, 0.1), g.y + 0.38, g.z + rand(-0.1, 0.1), v.vx * 0.3, rand(1, 2), v.vz * 0.3, rand(0.09, 0.15) * (1 + heat), rand(0.6, 1.1), tone, -1.4, 2);
      if (Math.random() < 0.35 + heat * 0.4) fx.puff?.(g.x, g.y + 0.45, g.z, v.vx * 0.5 + rand(-2, 2), rand(1, 4), v.vz * 0.5 + rand(-2, 2), 0.035, rand(0.25, 0.5), 0xffc566, 9, 1); // Funken
    });
    ticks.clear();
    shine = damp(shine, held ? 0.55 + H * 0.3 : 0, held ? 10 : 6, dt);
    const a = held ? shine + B * (0.1 + H * 0.2) : shine;
    if (edge.a !== (edge.a = Math.round(Math.min(1, a) * 50) / 50)) edge.style.opacity = edge.a;
    juggle(dt, held, H, B, burnt);
    fall(dt);
  };
  V.dispose = () => { for (const u of units) scene.remove(u.g, u.arrow); scene.remove(fries); hand?.scene?.remove(mine); edge.remove(); };
  return V;
}
