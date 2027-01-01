// Seile der Greifhaken für alle anderen Kämpfer: ein Draw Call, nur wenn gerade jemand hängt.
const SEG = 16;
export function createRopes({ THREE, scene, max = 24 }) {
  const pos = [], idx = [];
  for (let i = 0; i <= SEG; i++) pos.push(i / SEG, -1, 0, i / SEG, 1, 0);
  for (let i = 0; i < SEG; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  // Kleiner Anker am Ende: z = 1 markiert ihn, x läuft entlang des Seils, y quer (zwei Ebenen)
  const o = pos.length / 3;
  for (const pl of [1, 2]) for (const [x, y] of [[-0.02, 0.025], [-0.02, -0.025], [0.13, -0.02], [0.13, 0.02], [0.10, 0.11], [0.02, 0.12], [0.10, -0.11], [0.02, -0.12]]) pos.push(x, y, pl);
  for (const q of [o, o + 8]) idx.push(q, q + 1, q + 2, q, q + 2, q + 3, q + 3, q + 4, q + 5, q + 2, q + 7, q + 6);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const [A, B, C] = [4, 3, 4].map((k) => new THREE.InstancedBufferAttribute(new Float32Array(max * k), k).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('aA', A); g.setAttribute('aB', B); g.setAttribute('aC', C); g.instanceCount = 0; // aC: Farbe eines Geists, w = 0 normales Seil
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { uPx: { value: 0.002 } },
    vertexShader: `attribute vec4 aA, aC; attribute vec3 aB; uniform float uPx; varying vec3 vC; varying float vL; varying vec4 vG;
      void main() {
        vG = aC;
        vec3 a = aA.xyz, d = aB - a; float len = length(d), age = aA.w; d /= max(len, .001);
        vec3 s = normalize(cross(d, vec3(.01, 1., .02))), u = cross(s, d), p;
        float go = min(1., age / .07);
        if (position.z < .5) {
          float t = position.x * go, w = max(0., 1. - age / .32);
          p = a + d * len * t + (s * sin(t * 17. - age * 50.) + u * cos(t * 13. - age * 42.)) * .28 * w * sin(t * 3.1416);
          vec3 e = cameraPosition - p; float far = length(e);
          p += normalize(cross(d, e / far)) * position.y * max(.016, far * uPx * .7);
          vC = vec3(.86, .30, .07); vL = t * len;
        } else {
          p = a + d * (len * go - .13 + position.x) + (position.z < 1.5 ? s : u) * position.y;
          vC = vec3(.05, .06, .08); vL = -1.;
        }
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `varying vec3 vC; varying float vL; varying vec4 vG;
      void main() { vec3 c = vL < 0. ? vC : mix(vC, vec3(.95, .90, .78), step(.5, fract(vL * 2.2)));
        if (vG.w > 0.) { if (vL >= 0. && fract(vL * 1.6) > .15 + .4 * vG.w) discard; c = vG.rgb; } // Geist: gestrichelt in seiner Farbe
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false; m.visible = false; m.name = 'Haken-Seile';
  scene.add(m);
  let n = 0;
  return {
    mesh: m,
    begin(px) { n = 0; if (px) m.material.uniforms.uPx.value = px; },
    add(x, y, z, bx, by, bz, age, r = 0, q = 0, b = 0, w = 0) { if (n >= max) return; A.setXYZW(n, x, y, z, age); B.setXYZ(n, bx, by, bz); C.setXYZW(n, r, q, b, w); n++; },
    end() { g.instanceCount = n; m.visible = n > 0; if (n) A.needsUpdate = B.needsUpdate = C.needsUpdate = true; },
    dispose() { scene.remove(m); g.dispose(); m.material.dispose(); },
  };
}
