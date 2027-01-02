// Übersetzt alle Shader, bevor es losgeht. three übersetzt einen Shader sonst erst, wenn sein Netz zum ersten Mal im Bild ist,
// und so lange steht das Spiel (unter Windows 20 bis einige 100 ms je Shader).
//   start()  zeichnet zur Probe: Statt zu zeichnen, bestellt es nur die Shader dafür und kehrt sofort zurück.
//            Der Grafiktreiber übersetzt sie nebenher auf mehreren Kernen, während hier die Karte gebaut wird.
//   ready()  wartet, ohne zu blockieren, bis alle fertig sind, und zeichnet dann alles einmal richtig, auch Unsichtbares, in ein einziges Pixel.
//            Danach liegen auch alle Puffer und Texturen auf der Grafikkarte.
// Hat ein Modul eine eigene Szene, bekommt start() eine Funktion (renderer, all, probe) dafür, die all(szene, zeichnen) ruft.
// Sie läuft einmal zur Probe (probe = true) und dann bei jedem ready() richtig.
import { THREE } from './lib.js';

export function createWarm(stage, samples = []) {
  const { renderer, scene } = stage, gl = renderer.getContext(), tiny = new THREE.WebGLRenderTarget(1, 1), done = new WeakSet();
  const W = { busy: false };
  const parts = [];
  // Beides fragt beim ersten Mal die Grafikkarte und wartet auf Antwort. Hat sie schon Shader in Arbeit, dauert das, also jetzt gleich
  renderer.setRenderTarget(tiny); renderer.setRenderTarget(null); renderer.capabilities.getMaxAnisotropy();

  // Solange fn läuft, ist alles sichtbar, auch was gerade leer ist oder außerhalb des Bildes liegt
  function all(root, fn) {
    const undo = [], lamps = new Set();
    const put = (o, k, v) => { const old = o[k]; if (old !== v) { undo.push(() => { o[k] = old; }); o[k] = v; } };
    root.traverseVisible((o) => { if (o.isLight) lamps.add(o); });
    root.traverse((o) => {
      if (o.isLight) return put(o, 'visible', lamps.has(o)); // eine Lampe mehr hieße andere Shader
      put(o, 'visible', true); put(o, 'frustumCulled', false);
      const g = o.geometry;
      if (o.isInstancedMesh) put(o, 'count', Math.max(1, o.count));
      if (g?.isInstancedBufferGeometry) put(g, 'instanceCount', Math.max(1, g.instanceCount));
      if (g) put(g.drawRange, 'count', Math.max(3, g.drawRange.count));
    });
    renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true);
    try { fn(); } finally { renderer.setScissorTest(false); for (const f of undo.reverse()) f(); }
  }
  function draw(list, probe) {
    all(scene, () => stage.render(0));
    for (const f of list) f(renderer, all, probe);
    stage.frame = 0; // zählt nicht als Bild
  }

  // Im Schattenpass nimmt three eigene Materialien und dreht die Seite um. renderer.compile() kennt sie nicht
  const plain = [0, 1, 2].map(() => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  const shadowOf = (o) => {
    const { side, shadowSide } = [o.material].flat()[0], to = shadowSide ?? [THREE.BackSide, THREE.FrontSide, THREE.DoubleSide][side], m = o.customDepthMaterial ?? plain[to];
    m.side = to;
    return Object.create(o, { material: { value: m } });
  };
  // Tritt bei der Probe an die Stelle von renderer.render
  function order(root, camera) {
    renderer.compile(root, camera);
    let sun = false;
    root.traverseVisible((o) => { sun ||= o.isLight && o.castShadow; });
    if (!sun) return;
    const list = [], target = renderer.getRenderTarget();
    root.traverse((o) => { if (o.castShadow && o.material) list.push(shadowOf(o)); });
    renderer.setRenderTarget(tiny); // Shader für Texturen sind andere als fürs Bild, und Nebel gibt es dort nicht
    renderer.compile({ traverse: (f) => list.forEach(f), traverseVisible() {} }, camera, { traverseVisible: (f) => root.traverseVisible(f) });
    renderer.setRenderTarget(target);
  }

  W.start = (...more) => {
    const { render, clear, setRenderTarget } = renderer;
    W.busy = true; parts.push(...more);
    if (samples.length) scene.add(...samples);
    renderer.render = order; renderer.clear = () => {};
    renderer.setRenderTarget = (t) => setRenderTarget.call(renderer, t && tiny); // große Texturen gar nicht erst anlegen
    try { draw(more, true); } finally {
      Object.assign(renderer, { render, clear, setRenderTarget });
      if (samples.length) scene.remove(...samples.splice(0));
    }
    gl.flush();
  };

  async function wait(tell) {
    let bad = 0;
    for (const end = performance.now() + 15000; ; await new Promise((r) => setTimeout(r, 4))) {
      const list = renderer.info.programs;
      let open = 0;
      for (const p of list) {
        if (done.has(p)) continue;
        if (!p.isReady()) { open++; continue; }
        done.add(p);
        const ok = gl.getProgramParameter(p.program, gl.LINK_STATUS);
        if (!ok) bad++;
        renderer.debug.checkShaderErrors = !ok; // die Protokolle kosten vier Rückfragen, nur bei Fehlern holen
        p.getUniforms(); p.getAttributes();
        renderer.debug.checkShaderErrors = true;
      }
      tell?.(1 - open / list.length);
      if (!open || performance.now() > end) break;
    }
    if (bad && stage.sun.castShadow && !gl.isContextLost()) { stage.sun.castShadow = false; console.warn(`Schatten aus, ${bad} Shader gehen auf dieser Grafikkarte nicht`); } // der heikelste Teil. Ohne ihn übersetzt three alle noch mal
    draw(parts, false);
  }
  let run = null;
  // Was auch schiefgeht: Danach läuft das Spiel, notfalls mit Rucklern
  W.ready = (tell) => (W.busy ? run ??= wait(tell).catch((e) => console.error('warm:', e)).finally(() => { W.busy = false; run = null; }) : Promise.resolve());
  return W;
}
