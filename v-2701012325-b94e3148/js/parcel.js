// Eilpaket zum Ansehen: Karton mit Klebeband und Wecker, Lichtsäule darüber, Ring zum Abliefern.
// Die Regeln stehen in js/modes.js, hier wird nur gezeichnet. Alles ums Paket ist Pink, diese Farbe gibt es sonst nirgends im Spiel.
import { THREE, clamp, damp, lin } from './lib.js';

export const PINK = 0xff3d8b;
const CARD = 0xc89a62, WHITE = 0xf6f1e7, INK = 0x20262c;

// Kisten und Zylinder zu einem Netz mit Eckenfarben zusammenfassen
function merge(parts) {
  const pos = [], nor = [], col = [];
  for (const [geo, color, x = 0, y = 0, z = 0, rx = 0, rz = 0] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.rotateX(rx); g.rotateZ(rz); g.translate(x, y, z);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    const c = lin(color);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(...c);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const box = (x, y, z) => new THREE.BoxGeometry(x, y, z), rod = (r, h, n = 14) => new THREE.CylinderGeometry(r, r, h, n);
const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

export function createParcel({ scene, bus, fx }) {
  const all = new THREE.Group();
  all.visible = false;
  scene.add(all);

  /* ------------------------------------------------------------------ Paket */
  const body = merge([
    [box(0.66, 0.46, 0.52), CARD],
    [box(0.13, 0.475, 0.535), PINK], [box(0.675, 0.475, 0.11), PINK],
    [box(0.2, 0.13, 0.01), WHITE, 0.2, 0.06, 0.262], [box(0.13, 0.02, 0.012), INK, 0.2, 0.085, 0.264], [box(0.09, 0.02, 0.012), INK, 0.18, 0.04, 0.264],
    [rod(0.155, 0.09), PINK, 0, 0.275], [rod(0.128, 0.012), WHITE, 0, 0.325],
    [rod(0.05, 0.05, 8), INK, 0.12, 0.3, -0.1, 0.5, -0.5], [rod(0.05, 0.05, 8), INK, -0.12, 0.3, -0.1, 0.5, 0.5],
  ]);
  const parcel = new THREE.Group(), mesh = new THREE.Mesh(body, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  const hand = new THREE.Mesh(merge([[box(0.022, 0.012, 0.1), INK, 0, 0.336, -0.045]]), mesh.material); // gleiches Material, gleicher Shader
  const rimMat = new THREE.MeshBasicMaterial({ color: PINK, side: THREE.BackSide, toneMapped: false });
  const rim = new THREE.Mesh(box(0.76, 0.56, 0.62), rimMat);
  mesh.castShadow = true;
  parcel.add(mesh, hand, rim);
  all.add(parcel);

  /* ------------------------------------------------------------ Lichtsäulen */
  const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0);
  const beam = (r, h) => {
    const m = new THREE.Mesh(beamGeo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { c: { value: new THREE.Color(...lin(PINK)) }, k: { value: 1 }, t: { value: 0 }, soft: { value: 1 } },
      vertexShader: 'varying float y; varying vec3 n, v; void main(){ y = position.y; vec4 p = modelViewMatrix * vec4(position, 1.); v = -p.xyz; n = normalMatrix * normal; gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform vec3 c; uniform float k, t, soft; varying float y; varying vec3 n, v; void main(){
        float f = abs(dot(normalize(n), normalize(v))), a = k * pow(1. - y, 1.6) * smoothstep(0., .5, f) * smoothstep(0., .03, y + soft) * (.42 + .1 * sin(y * 46. - t * 5.));
        if (a < .004) discard; gl_FragColor = vec4(mix(c, vec3(1.), .25 * f), a);${END}}`,
    }));
    m.scale.set(r, h, r); m.renderOrder = 4; m.frustumCulled = false;
    all.add(m);
    return m;
  };
  const mark = beam(0.17, 24), tower = beam(0.55, 34);
  let eye = null; // die Kamera, mit der gezeichnet wird
  tower.onBeforeRender = (r, s, camera) => { eye = camera; };

  /* ------------------------------------------------------------------- Ring */
  const zone = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    uniforms: { c: { value: new THREE.Color(...lin(PINK)) }, t: { value: 0 }, k: { value: 1 } },
    vertexShader: 'varying vec2 u; void main(){ u = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 c; uniform float t, k; varying vec2 u; void main(){
      float r = length(u), a = atan(u.y, u.x) / 6.28318, w = fwidth(r) * 1.2;
      float dash = smoothstep(.0, .04, abs(fract(a * 14. + t * .22) - .5) - .16);
      float band = smoothstep(.86 - w, .86, r) * smoothstep(1., 1. - w, r) * (.35 + .65 * dash);
      float wave = smoothstep(.10, .0, abs(r - fract(1. - t * .55) * .86)) * .35;           // Wellen laufen nach innen: Hierher
      float x = max(band, max(wave, .13 * step(r, .86)));
      if (r > 1. || x < .01) discard; gl_FragColor = vec4(mix(c, vec3(1.), .18 * band), x * k);${END}}`,
  }));
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, 0.5, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: floor.material.uniforms,
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform vec3 c; uniform float t, k; varying vec2 u; void main(){
      float s = smoothstep(.42, .5, abs(fract(u.x * 14. - t * .22 + u.y * .5) - .5)), a = pow(1. - u.y, 1.7) * (.3 + .25 * s) * k;
      if (a < .01) discard; gl_FragColor = vec4(c, a);${END}}`,
  }));
  floor.position.y = 0.045; floor.renderOrder = wall.renderOrder = 4;
  zone.add(floor, wall);
  all.add(zone);

  /* ------------------------------------------------------------- Ereignisse */
  let beat = 0, pop = 0, t = 0, spin = 0, near = 0;
  bus.on('parcel', (d) => {
    if (d.what === 'tick') beat = 1;
    if (d.what === 'land') fx.dust?.(d.x, d.y - 0.2, d.z, 9, 2.4, 0.13);
    if (d.what === 'grab') { pop = 1; fx.ring?.(d.x, d.y - 0.6, d.z, 2, 0.4, PINK); }
    if (d.what === 'deliver') { fx.ring?.(d.x, d.y + 0.1, d.z, 7, 0.9, PINK); fx.ring?.(d.x, d.y + 0.15, d.z, 4, 0.6, 0xffffff); }
    if (d.what === 'burst') { fx.ring?.(d.x, d.y, d.z, 5, 0.5, PINK); }
  });

  const V = {};
  // G = null: gerade läuft Wiederholung oder Siegerehrung. me = du, wenn du aus der eigenen Figur schaust.
  V.update = (dt, G, me) => {
    const M = G?.mode, P = M?.parcel, Z = M?.goal;
    all.visible = !!P && P.state !== 'wait';
    if (!all.visible) return;
    t += dt; beat = Math.max(0, beat - dt * 6); pop = Math.max(0, pop - dt * 4);
    const f = P.by ? G.byId.get(P.by) : null, mine = !!f && f === me, hot = P.hot ? 1 - clamp(P.left / 20, 0, 1) : 0;
    spin += dt * (P.state === 'free' ? 1.1 : 0);

    if (f) { // Auf dem Rücken
      const v = f.view, s = Math.sin(f.yaw), c = Math.cos(f.yaw);
      parcel.position.set(v.x + s * 0.44, v.y + v.h * 0.66, v.z + c * 0.44);
      parcel.rotation.set(0.12, f.yaw, 0);
    } else {
      parcel.position.set(P.x, P.y + (P.rest ? 0.28 + Math.sin(t * 2.6) * 0.09 : 0), P.z);
      parcel.rotation.set(P.rest ? 0.16 : P.vy * 0.06, spin, P.rest ? 0 : 0.2);
    }
    parcel.scale.setScalar((f ? 0.86 : 1.12) * (1 + beat * (0.06 + hot * 0.12) + pop * 0.2));
    hand.rotation.y = -(P.hot ? 1 - P.left / 20 : 0) * Math.PI * 2;
    rimMat.color.set(beat > 0.45 && hot > 0.55 ? 0xffffff : PINK);

    // Steckt die Kamera fast drin, zum Beispiel wenn du damit stirbst, wäre sonst der ganze Schirm pink
    const shown = !mine && !(eye && eye.position.distanceTo(parcel.position) < 1.2);
    // Säule über dem Paket: liegt es herum, vom Boden aus, sonst über dem Kopf des Trägers
    parcel.visible = mark.visible = shown;
    mark.position.set(parcel.position.x, f ? f.view.y + f.view.h + 0.5 : P.y, parcel.position.z);
    const U = mark.material.uniforms; U.t.value = t; U.k.value = 0.85 + beat * 0.5; U.soft.value = f ? 0 : 1;

    zone.visible = tower.visible = Z.on;
    zone.position.set(Z.x, Z.y, Z.z); zone.scale.set(Z.r, 1.5, Z.r);
    tower.position.set(Z.x, Z.y, Z.z);
    near = damp(near, mine ? 1 : f ? 0.5 : 0.32, 6, dt);
    const F = floor.material.uniforms; F.t.value = t; F.k.value = near + beat * 0.12 * near;
    tower.material.uniforms.k.value = near * 0.9; tower.material.uniforms.t.value = t;
  };
  V.dispose = () => scene.remove(all);
  return V;
}
