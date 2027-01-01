// Schatten der Sonne auf zwei Tiefenkarten mit derselben Sonnenkamera:
//   [0] die Karte. Sie bewegt sich nie, deshalb wird sie nur einmal gemalt und bleibt stehen.
//   [1] alles andere mit castShadow (Figuren). Das malt three wie gewohnt, in jedem Bild.
// Der Eingriff sitzt in den Shader-Bausteinen von three (Version fest in js/lib.js) und gilt für jedes beleuchtete Material
// der Seite, auch in den Modulen. Die Grafikkarte vergleicht die Tiefe selbst und mischt je Griff vier Pixel. Vier Griffe
// ergeben so genau das Bild von PCFSoftShadowMap, das dafür sechzehn braucht.
import { THREE } from './lib.js';

const depth = () => {
  const t = new THREE.DepthTexture(1, 1, THREE.UnsignedShortType);
  t.compareFunction = THREE.LessEqualCompare;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  return t;
};
const maps = [depth(), depth()], C = THREE.ShaderChunk;
for (const k of ['lambert', 'phong', 'toon', 'standard', 'physical']) THREE.ShaderLib[k].uniforms.sunMaps = { value: maps };
// Die Abfrage muss ohne Ableitungen auskommen, sonst darf sie nicht in Zweigen und Schleifen stehen und die Grafikkarte rechnet immer alles.
// Unter Windows übersetzt der Browser nach Direct3D, dort leistet das nur textureGrad, überall sonst textureLod.
const TAP = /Windows/.test(navigator.userAgent) ? 'textureGrad( m, vec3( p, z ), vec2( 0. ), vec2( 0. ) )' : 'textureLod( m, vec3( p, z ), 0. )';
const ASKING = /* glsl */`
  uniform highp sampler2DShadow sunMaps[ 2 ];
  float sunTap( highp sampler2DShadow m, vec2 p, float z ) { return ${TAP}; }
  float sunSoft( highp sampler2DShadow m, vec2 a, vec2 b, float z, vec4 w ) {
    return dot( w, vec4( sunTap( m, a, z ), sunTap( m, vec2( b.x, a.y ), z ), sunTap( m, vec2( a.x, b.y ), z ), sunTap( m, b, z ) ) );
  }
  float sunLight( vec3 c, vec2 size ) {
    if ( c.z > 1. || any( greaterThan( abs( c.xy - .5 ), vec2( .5 ) ) ) ) return 1.;
    vec2 u = c.xy * size, f = fract( u + .5 ), p = 2. - f, q = 1. + f, a = ( u - f - 1. + 1. / p ) / size, b = ( u - f + 1. + f / q ) / size;
    vec4 w = vec4( p.x * p.y, q.x * p.y, p.x * q.y, q.x * q.y ) / 9.;
    float s = sunSoft( sunMaps[ 0 ], a, b, c.z, w );
    if ( s == 0. ) return 0.; // die Karte verdeckt schon alles
    float g = sunSoft( sunMaps[ 1 ], a, b, c.z, w );
    if ( g == 0. || max( s, g ) > .999 ) return min( s, g );
    // Hier kreuzen sich die weichen Ränder beider Schatten. Wie viel zusammen noch durchkommt, steht nur in den einzelnen Texeln,
    // jede Näherung gibt helle Spalte oder harte Kanten. Das trifft rund einen von hundert Bildpunkten.
    s = 0.;
    for ( int i = 0; i < 16; i ++ ) {
      vec2 k = vec2( i & 3, i >> 2 ), h = min( vec2( 1. ), min( k + 1. - f, 3. - k + f ) ), t = ( u - f - 1. + k ) / size;
      s += h.x * h.y * sunTap( sunMaps[ 0 ], t, c.z ) * sunTap( sunMaps[ 1 ], t, c.z );
    }
    return s / 9.;
  }
`;
C.shadowmap_pars_fragment += `\n#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0\n${ASKING}\n#endif\n`;
// Hier fragt three seine eigene Schattenkarte ab. Flächen, die von der Sonne weg zeigen, brauchen gar keine Abfrage.
const ASK = /directLight\.color \*= [^;]*directionalShadowMap\[ i \][^;]*;/;
if (!ASK.test(C.lights_fragment_begin)) console.error('js/shadow.js passt nicht zu dieser Version von three, die Schatten fehlen');
C.lights_fragment_begin = C.lights_fragment_begin.replace(ASK,
  'if ( receiveShadow && dot( geometryNormal, directLight.direction ) > 0. ) directLight.color *= sunLight( vDirectionalShadowCoord[ i ].xyz + vec3( 0., 0., directionalLightShadow.shadowBias ), directionalLightShadow.shadowMapSize );');

export function createSunShadow(renderer, sun) {
  const gl = renderer.getContext(), scene = new THREE.Scene();
  const target = (i) => new THREE.WebGLRenderTarget(sun.shadow.mapSize.x, sun.shadow.mapSize.y, { depthTexture: maps[i], format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const caster = new THREE.Mesh();
  caster.frustumCulled = false;
  scene.add(caster);
  let still = null, fresh = false, probe = null;
  // Rechnet diese Grafikkarte richtig? Ganz vorn muss überall Sonne sein, ganz hinten irgendwo Schatten. Rot ist die eine Antwort, Grün die andere
  const makeProbe = () => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { sunMaps: { value: maps }, size: { value: sun.shadow.mapSize } },
      vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform vec2 size; varying vec2 at; ${ASKING} void main(){ gl_FragColor = vec4(sunLight(vec3(at, 0.), size), sunLight(vec3(at, .9999), size), 0., 1.); }`,
    }));
    mesh.frustumCulled = false;
    const root = new THREE.Scene(); root.add(mesh);
    return { root, to: new THREE.WebGLRenderTarget(64, 64) };
  };
  renderer.domElement.addEventListener('webglcontextrestored', () => { fresh = false; });

  return {
    // Für js/warm.js, einmal nach der ersten Karte. Stimmt die Antwort nicht, dann lieber gar kein Schatten als ein dunkler Hafen
    test(renderer, all, order) {
      if (!sun.castShadow || probe === false) return;
      probe ??= makeProbe();
      renderer.setRenderTarget(probe.to); renderer.render(probe.root, sun.shadow.camera);
      if (!order) {
        const { to, root } = probe, px = new Uint8Array(to.width * to.height * 4);
        renderer.readRenderTargetPixels(to, 0, 0, to.width, to.height, px);
        let front = 255, back = 255;
        for (let i = 0; i < px.length; i += 4) { front = Math.min(front, px[i]); back = Math.min(back, px[i + 1]); }
        to.dispose(); root.children[0].geometry.dispose(); root.children[0].material.dispose(); probe = false;
        if (front < 250 || back > 5) { sun.castShadow = false; console.warn(`Schatten aus, die Grafikkarte rechnet sie falsch (${front}, ${back})`); }
      }
      renderer.setRenderTarget(null);
    },
    // Ab jetzt wirft dieses Netz seinen Schatten hier und nicht mehr in jedem Bild bei three. Mit welchen Seiten, sagen wie dort customDepthMaterial und shadowSide
    setMap(mesh) {
      mesh.castShadow = false;
      caster.geometry = mesh.geometry; caster.material = mesh.customDepthMaterial; caster.material.side = mesh.material.shadowSide;
      fresh = false;
    },
    // Vor jedem Bild, sonst hinge der Schatten der Figuren hinterher, bei Tempo 80 fast einen Meter.
    // Die Karte kommt nur dran, wenn sie neu ist oder die Schattengröße: Wer mapSize ändert, setzt wie bei three üblich sun.shadow.map auf null.
    update() {
      renderer.shadowMap.needsUpdate = true;
      if (!sun.shadow.map) { still?.dispose(); still = target(0); sun.shadow.map = target(1); fresh = false; }
      if (fresh) return;
      const { calls } = renderer.info.render, was = renderer.getRenderTarget();
      // three legt zu jedem Ziel auch eine Farbe an. Hier zählt nur die Tiefe, die Farbe soll niemand löschen oder beschreiben.
      for (const t of [sun.shadow.map, still]) { renderer.setRenderTarget(t); gl.drawBuffers([gl.NONE]); }
      sun.shadow.updateMatrices(sun);
      renderer.clear();
      renderer.render(scene, sun.shadow.camera);
      renderer.setRenderTarget(was);
      fresh = renderer.info.render.calls > calls; // nur wenn wirklich gezeichnet wurde
    },
  };
}
