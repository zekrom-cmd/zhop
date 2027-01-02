// Frachtaufkleber: Mit T klatscht jeder einen dahin, wohin er schaut. Bots kleben nach einem Kill, am liebsten ins Bild der Todeskamera.
// Gezeichnet wird nur, was als Ereignis 'sticker' { id, motif, x,y,z, nx,ny,nz, a } über den Bus kommt. So sieht jeder dasselbe, auch online.
import { THREE, clamp } from './lib.js';
import { M } from './move.js';
import { World } from './world.js';
import { LIGHT } from './light.js';
import { MAT } from './mapkit.js';
import { frame } from './meshgen.js';
import { MOTIFS, SHEET, FONTS, paintSheet } from './sticker-art.js';

export const RULE = { reach: 5, wait: 0.5, all: 48, each: 8, botWait: 6, botChance: 0.2, pop: 0.12 };
const SIZES = [1, 0.86, 0.72, 0.58], KEY = 'hops-aufkleber';
const RIBS = { [MAT.ribs]: [0.30, 0.8], [MAT.top]: [0.62, 0.45], [MAT.sheet]: [0.42, 0.45] }; // Abstand und Tiefe der Rippen wie in js/scenery.js
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/* ------------------------------------------------------------------ Platz */
const inside = (b, x, y, z, e = 0) => { const P = b.planes; for (let i = 0; i < P.length; i += 4) if (P[i] * x + P[i + 1] * y + P[i + 2] * z > P[i + 3] + e) return false; return true; };
// Prüfpunkte im Rechteck, außen zuerst: Ragt er über, fällt das am Rand auf
const grid = (n) => Array.from({ length: (n + 1) ** 2 }, (_, i) => [(i % (n + 1)) / n - 0.5, Math.floor(i / (n + 1)) / n - 0.5]).sort((a, b) => Math.hypot(...b) - Math.hypot(...a));
const COARSE = grid(7), FINE = grid(22);

// Was um den Punkt p herum auf der Fläche mit Normale n frei ist. seen = Welt aus allem, was man sieht
export function surface(seen, p, n) {
  const [U, V] = frame(n), d = dot(p, n), base = [], over = [], memo = [], R = 1.5;
  seen._each(p[0] - R, p[1] - R, p[2] - R, p[0] + R, p[1] + R, p[2] + R, (b) => {
    let lo = 9, hi = -9;
    for (const v of b.verts) { const h = dot(v, n) - d; lo = Math.min(lo, h); hi = Math.max(hi, h); }
    if (lo < -0.006 && hi > -0.004) base.push(b);
    if (hi > 0.004 && lo < 0.05) over.push(b); // steht vor der Fläche oder liegt als dünner Belag darauf
  });
  const hit = (list, u, v, h, e = 0) => { const x = p[0] + U[0] * u + V[0] * v + n[0] * h, y = p[1] + U[1] * u + V[1] * v + n[1] * h, z = p[2] + U[2] * u + V[2] * v + n[2] * h; for (const b of list) if (inside(b, x, y, z, e)) return true; return false; };
  const loose = (u, v) => !hit(base, u, v, -0.005), covered = (u, v, e) => hit(over, u, v, 0.005, e) || hit(over, u, v, 0.045, e);
  // Grobe Karte der Hindernisse mit 5 cm je Feld, etwas großzügig: So ruckelt es auch im Gerümpel nicht, wo er lange suchen muss
  const near = (u, v) => { const i = Math.round(u * 20), j = Math.round(v * 20); return memo[(i + 40) * 81 + j + 40] ??= covered(i / 20, j / 20, 0.036); };
  const free = (points, bad, cu, cv, w, h, a) => { const c = Math.cos(a), s = Math.sin(a); for (const [i, j] of points) if (bad(cu + c * i * w - s * j * h, cv + s * i * w + c * j * h)) return false; return true; };
  return {
    U, V, base,
    fits: (...r) => free(COARSE, loose, ...r) && (!over.length || free(FINE, (u, v) => covered(u, v), ...r)),
    seems: (...r) => (!over.length || free(COARSE, near, ...r)) && free(COARSE, loose, ...r) && (!over.length || free(FINE, near, ...r)),
  };
}
// Nächste Stelle, an der er ganz aufliegt: erst rücken, dann gerader hängen, dann kleiner. null = passt nirgends hin
export function settle(seen, p, n, m, upright, tilt) {
  const S = surface(seen, p, n), w = m.w / 100 + 0.02, h = m.h / 100 + 0.02;
  const find = (k) => {
    for (const a of [upright + tilt, upright + tilt * 0.25]) for (let r = 0; r <= Math.hypot(w, h) * k / 2 + 0.07; r += 0.07) for (let i = 0, N = r ? 16 : 1; i < N; i++) {
      const u = Math.cos(i / N * 6.2832) * r, v = Math.sin(i / N * 6.2832) * r;
      if (S.seems(u, v, w * k, h * k, a)) return { p: p.map((x, q) => x + S.U[q] * u + S.V[q] * v), a };
    }
    return null;
  };
  const least = find(SIZES.at(-1)); // passt der kleinste nirgends, passt keiner: spart die lange Suche
  return least && (find(SIZES[0]) ?? find(SIZES[1]) ?? find(SIZES[2]) ?? least);
}

/* ------------------------------------------------------------------- Netz */
const G = 8, VERTS = (G + 1) ** 2 + 4, INDEX = G * G * 6 + 6; // je Aufkleber ein feines Gitter, damit sich eine Ecke wölben kann, darunter sein Schatten
function createMesh(tex) {
  const g = new THREE.BufferGeometry(), n = RULE.all * VERTS, idx = [];
  for (const [name, k] of [['position', 3], ['normal', 3], ['uv', 2], ['aBake', 4], ['aRib', 3]]) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage));
  for (let s = 0; s < RULE.all; s++) {
    const o = s * VERTS, q = o + VERTS - 4;
    idx.push(q, q + 1, q + 3, q, q + 3, q + 2);
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = o + j * (G + 1) + i, b = a + G + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  g.setIndex(idx); g.setDrawRange(0, 0);
  // Licht wie beim Kartenmaterial: Sonne und Schatten kommen live, alles andere aus dem vorberechneten Licht der Wand (aBake). aBake.w = 1 ist der Schatten unter dem Aufkleber
  const mat = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, alphaTest: 0.02, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aBake; attribute vec3 aRib; varying vec4 vBake; varying vec3 vRib, vNw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBake = aBake; vRib = aRib; vNw = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vBake; varying vec3 vRib, vNw;')
      .replace('#include <map_fragment>', `
      vec4 art = texture2D(map, vMapUv, vBake.w * 3.);
      if (vBake.w > .5) art = vec4(0., 0., 0., art.a * .45); else if (!gl_FrontFacing) art.rgb = vec3(.74, .70, .62);
      float rx = (fract(vRib.x / vRib.y + .5) - .5) * 2., ra = abs(rx), rk = clamp(1.6 - fwidth(vRib.x) / vRib.y * 3.2, 0., 1.) * vRib.z;
      float tilt = sign(rx) * smoothstep(.30, .40, ra) * (1. - smoothstep(.62, .72, ra)) * rk;  // schmiegt sich an die Rippen vom Container
      art.rgb *= 1. - .16 * smoothstep(.45, .8, ra) * rk;
      diffuseColor *= art;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (tilt != 0.) normal = normalize(normal + (viewMatrix * vec4(normalize(abs(vNw.y) > .9 ? vec3(1., 0., 0.) : cross(vec3(0., 1., 0.), vNw)), 0.)).xyz * tilt * .85);`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse = diffuseColor.rgb * vBake.rgb * (1. + tilt * .10);');
  };
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'aufkleber'; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.renderOrder = 0.5; // über den Schildern, unter allen Effekten
  return mesh;
}

export function createSticker({ scene, bus, G: game, store, deeds, settings = {}, rng = Math.random }) {
  const S = {}, list = S.list = [], last = new Map(), before = new Map();
  const round = () => (typeof game === 'function' ? game() : game);
  let seen = null, light = null, plan = null, botT = -9, painted = false, warm = false, gone = false, used = [];
  try { used = JSON.parse(store?.getItem(KEY) ?? '[]'); if (!Array.isArray(used)) used = []; } catch { /* von vorn */ }

  const cv = globalThis.document?.fonts ? document.createElement('canvas') : null, tex = cv ? new THREE.CanvasTexture(cv) : new THREE.Texture();
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mesh = S.mesh = createMesh(tex), A = mesh.geometry.attributes;
  mesh.onAfterRender = () => { if (painted) warm = true; };
  scene.add(mesh);
  const air = () => globalThis.scheduler?.yield?.() ?? new Promise((r) => { setTimeout(r); }); // zwischendurch darf der Browser zeichnen und Klicks annehmen
  if (cv) Promise.all(FONTS.map((f) => document.fonts.load(f, 'AÄ0'))).catch(() => {}).then(() => paintSheet(cv, air)).then(() => { if (!gone) tex.needsUpdate = painted = true; });

  /* -------------------------------------------------------------- Zeichnen */
  // Vorberechnetes Licht der Fläche: aus den Dreiecken des Kartennetzes, auf denen der Aufkleber liegt
  function lightOn(p, n, U, V) {
    const T = [], out = [0.62, 0.6, 0.56];
    if (light) {
      const P = light.attributes.position.array, N = light.attributes.normal.array, I = light.index.array, d = dot(p, n), [nx, ny, nz] = n, [ux, uy, uz] = U, [vx, vy, vz] = V, [px, py, pz] = p;
      // Im Index steht jedes Dreieck mehrmals (sortFaces in js/scenery.js), einmal genügt. Arrays gibt es erst für die paar, die nah genug liegen
      for (let i = 0, end = Math.min(I.length, light.drawRange.count); i < end; i += 3) {
        const a = I[i] * 3;
        if (Math.abs(P[a] * nx + P[a + 1] * ny + P[a + 2] * nz - d) > 0.02 || N[a] * nx + N[a + 1] * ny + N[a + 2] * nz < 0.99) continue;
        const b = I[i + 1] * 3, c = I[i + 2] * 3, ax = P[a] - px, ay = P[a + 1] - py, az = P[a + 2] - pz, bx = P[b] - px, by = P[b + 1] - py, bz = P[b + 2] - pz, cx = P[c] - px, cy = P[c + 1] - py, cz = P[c + 2] - pz;
        const au = ax * ux + ay * uy + az * uz, bu = bx * ux + by * uy + bz * uz, cu = cx * ux + cy * uy + cz * uz;
        if (Math.min(au, bu, cu) >= 0.8 || Math.max(au, bu, cu) <= -0.8) continue;
        const av = ax * vx + ay * vy + az * vz, bv = bx * vx + by * vy + bz * vz, cv = cx * vx + cy * vy + cz * vz;
        if (Math.min(av, bv, cv) < 0.8 && Math.max(av, bv, cv) > -0.8) T.push([[au, av, a], [bu, bv, b], [cu, cv, c]]);
      }
    }
    const B = light?.attributes.aBake.array, lit = (v, k) => (B[v + k] / 255) ** 2 * LIGHT.max;
    return (u, v) => {
      let best = -1e9, r = out;
      for (const [a, b, c] of T) {
        const D = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]) || 1e-9;
        const i = ((b[1] - c[1]) * (u - c[0]) + (c[0] - b[0]) * (v - c[1])) / D, j = ((c[1] - a[1]) * (u - c[0]) + (a[0] - c[0]) * (v - c[1])) / D, m = Math.min(i, j, 1 - i - j);
        if (m <= best) continue;
        best = m; const x = clamp(i, 0, 1), y = clamp(j, 0, 1 - x);
        r = [0, 1, 2].map((k) => lit(a[2], k) * x + lit(b[2], k) * y + lit(c[2], k) * (1 - x - y));
        if (m >= 0) break;
      }
      return r;
    };
  }
  function build(m, d) {
    const n = [d.nx, d.ny, d.nz], p = [d.x, d.y, d.z], { U, V, base, fits } = surface(seen, p, n), c = Math.cos(d.a), s = Math.sin(d.a);
    // Die Größe steht nicht im Ereignis: Jeder nimmt die größte, die an dieser Stelle passt
    const k = SIZES.find((q) => fits(0, 0, (m.w / 100 + 0.01) * q, (m.h / 100 + 0.01) * q, d.a)) ?? SIZES.at(-1), w = m.w / 100 * k, h = m.h / 100 * k;
    const X = U.map((x, i) => x * c + V[i] * s), Y = V.map((x, i) => x * c - U[i] * s), at = SHEET.at[m.id], lit = lightOn(p, n, U, V);
    // Rippen der Containerwand unter dem Aufkleber
    let rib = null;
    for (const b of base) b.faces.forEach((f, i) => {
      const r = RIBS[MAT[b.mats?.[i] || b.mat]], v0 = b.verts[f[0]];
      if (rib || !r || dot(b.normals[i], n) < 0.999 || Math.abs(dot(v0, n) - dot(p, n)) > 0.01 || !inside(b, ...p.map((x, q) => x - n[q] * 0.005))) return;
      const F = frame(n, b.dir), e = F.map((ax) => { const l = f.map((q) => dot(b.verts[q], ax)); return [Math.min(...l), Math.max(...l)]; });
      rib = (q) => { const u = dot(q, F[0]), v = dot(q, F[1]); return [u - e[0][0], r[0], Math.min(u - e[0][0], e[0][1] - u, v - e[1][0], e[1][1] - v) > 0.17 ? r[1] : 0]; };
    });
    const pos = [], nor = [], uv = [], bake = [], ribs = [];
    const add = (x, y, lift, N, dark) => {
      const q = p.map((o, i) => o + X[i] * x + Y[i] * y + n[i] * lift);
      pos.push(...q); nor.push(...N); bake.push(...lit(x * c - y * s, x * s + y * c), dark); ribs.push(...(rib && !dark ? rib(q) : [0, 1, 0]));
    };
    // Eine gelöste Ecke, oben rechts oder unten links. Der Zufall kommt aus dem Winkel, damit sie bei allen gleich aussieht
    const dice = Math.abs(Math.round(d.a * 1000) * 7919) % 97, side = dice % 2 ? 1 : -1, rows = m.peel && dice > 30 ? m.peel : 0;
    const dl = Math.hypot(w, h), dx = side * h / dl, dy = side * w / dl, step = w * h / dl / G, R = rows * step / (0.6 + dice / 160);
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
      const t = Math.max(0, rows - (side > 0 ? 2 * G - i - j : i + j)) * step, a = rows ? t / R : 0, x = (i / G - 0.5) * w, y = (j / G - 0.5) * h, in_ = R * Math.sin(a) - t;
      add(x + (a ? dx * in_ : 0), y + (a ? dy * in_ : 0), 0.005 + (a ? R * (1 - Math.cos(a)) : 0), a ? n.map((o, q) => o * Math.cos(a) - (X[q] * dx + Y[q] * dy) * Math.sin(a)) : n, 0);
      uv.push((at.x + i / G * at.w) / SHEET.W, 1 - (at.y + (1 - j / G) * at.h) / SHEET.H);
    }
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { add((i - 0.5) * w + 0.008, (j - 0.5) * h - 0.012, 0.003, n, 1); uv.push((at.x + i * at.w) / SHEET.W, 1 - (at.y + (1 - j) * at.h) / SHEET.H); }
    return { id: d.id, motif: m.id, p, n, w, h, k, pos, nor, uv, bake, ribs, age: 0 };
  }
  // Alte unten, neue oben: Die Reihenfolge im Puffer ist die Reihenfolge beim Zeichnen
  function write(all) {
    list.forEach((s, i) => {
      if (all) { A.normal.array.set(s.nor, i * VERTS * 3); A.uv.array.set(s.uv, i * VERTS * 2); A.aBake.array.set(s.bake, i * VERTS * 4); A.aRib.array.set(s.ribs, i * VERTS * 3); }
      if (!all && s.still) return;
      const t = clamp(s.age / RULE.pop, 0, 1), k = 1 + 0.55 * (1 - t) ** 2, P = A.position.array, o = i * VERTS * 3; // von groß nach passend, bremst erst an der Wand
      for (let q = 0; q < s.pos.length; q++) { const a = q % 3; P[o + q] = s.p[a] + (s.pos[q] - s.p[a]) * k + s.n[a] * 0.12 * (1 - t); }
      s.still = t === 1;
    });
    A.position.needsUpdate = true;
    if (all) A.normal.needsUpdate = A.uv.needsUpdate = A.aBake.needsUpdate = A.aRib.needsUpdate = true;
    mesh.geometry.setDrawRange(0, list.length * INDEX);
    mesh.visible = list.length > 0 || !warm; // einmal leer mitlaufen lassen, dann ruckelt der erste nicht
  }
  function draw(d) {
    const m = MOTIFS.find((q) => q.id === d?.motif);
    if (!m || !seen || d.replay || ![d.x, d.y, d.z, d.nx, d.ny, d.nz, d.a].every(Number.isFinite) || Math.abs(Math.hypot(d.nx, d.ny, d.nz) - 1) > 0.01) return;
    if (list.filter((s) => s.id === d.id).length >= RULE.each) list.splice(list.findIndex((s) => s.id === d.id), 1);
    if (list.length >= RULE.all) list.shift();
    list.push(build(m, d));
    for (const s of list) s.still = false;
    write(true);
  }
  S.clear = () => { list.length = 0; last.clear(); plan = null; botT = -9; write(false); };

  /* --------------------------------------------------------------- Kleben */
  function choose(f) {
    const mine = f.kind === 'me', mayUse = (m) => !mine || !m.deed || deeds?.done(m.deed);
    const wish = mine && settings.sticker ? MOTIFS.find((m) => m.id === settings.sticker && mayUse(m)) : null;
    if (wish) return wish; // im Menü ausgesucht. Ohne Wahl wechselt es von selbst
    const all = MOTIFS.filter((m) => m.id !== before.get(f.id) && mayUse(m));
    const fresh = mine ? all.filter((m) => !used.includes(m.id)) : []; // Was du noch nie geklebt hast, kommt zuerst: So merkst du, dass ein Stempel ein neues Motiv gebracht hat
    const earned = fresh.filter((m) => m.deed), from = earned.length ? earned : fresh.length ? fresh : all;
    return from[Math.floor(rng() * from.length)];
  }
  // look = Blick dessen, der ihn lesen soll
  function stick(f, { p, n }, look) {
    const m = choose(f), [U, V] = frame(n);
    // An Wänden hängt er gerade, auf Boden, Schrägen und Decken so, wie der Leser ihn vor sich hat: oben im Bild ist oben
    const l = Math.hypot(...look), up = look.map((x, i) => (i === 1) - x * look[1] / l / l), upright = Math.abs(n[1]) > 0.35 ? Math.atan2(-dot(up, U), dot(up, V)) : 0;
    const spot = settle(seen, p, n, m, upright, (rng() < 0.5 ? -1 : 1) * (0.05 + rng() * 0.11));
    if (!spot) return false;
    before.set(f.id, m.id);
    if (f.kind === 'me' && !used.includes(m.id)) { used.push(m.id); try { store?.setItem(KEY, JSON.stringify(used)); } catch { /* gilt dann nur für heute */ } }
    bus.emit('sticker', { id: f.id, motif: m.id, x: spot.p[0], y: spot.p[1], z: spot.p[2], nx: n[0], ny: n[1], nz: n[2], a: spot.a });
    return true;
  }
  const eye = (f) => [f.s.x, f.s.y + (f.s.h < M.tall ? M.eyeLow : M.eye), f.s.z];
  // Was in dieser Richtung zuerst kommt. Ist das nur ein dünner Belag, etwa ein Strich auf dem Boden, dann auch die Fläche darunter
  const hits = (e, d) => {
    const out = [];
    for (let k = 0, t = 0; k < 2; k++, t += 0.002) {
      const H = seen.ray(...e.map((x, i) => x + d[i] * t), ...d, k ? 0.15 : RULE.reach);
      if (!H.brush) break;
      t += H.t; out.push({ t, p: e.map((x, i) => x + d[i] * t), n: [H.nx, H.ny, H.nz] });
    }
    return out;
  };
  S.place = (f) => {
    const now = round()?.time ?? 0; S.far = false; // far = keine Fläche in Reichweite, dann sagt js/tips.js warum
    if (!seen || !f?.alive || now - (last.get(f.id) ?? -9) < RULE.wait) return false;
    const c = Math.cos(f.pitch), d = [-Math.sin(f.yaw) * c, Math.sin(f.pitch), -Math.cos(f.yaw) * c];
    const near = hits(eye(f), d);
    if (!near.some((h) => stick(f, h, d))) { S.far = !near.length; return false; }
    last.set(f.id, now);
    return true;
  };
  // Ein Bot gibt an: nächste Fläche um ihn herum. Hat er einen Menschen erwischt, dann eine, die dessen Todeskamera zeigt (steht hinter dem Opfer, schaut zum Schützen)
  function brag(f, prey) {
    const e = eye(f), v = prey && prey.kind !== 'bot' ? prey.s : null, spots = [];
    const l = v ? Math.hypot(v.x - e[0], v.z - e[2]) || 1 : 1, cam = v && [v.x + (v.x - e[0]) / l * 3, v.y + 2.3, v.z + (v.z - e[2]) / l * 3];
    const to = cam && e.map((x, i) => x - cam[i]), tl = cam && Math.hypot(...to);
    for (let i = 0; i < 64; i++) {
      const a = (i % 16) / 16 * 6.2832, b = [-1, -0.45, 0, 0.35][i >> 4], d = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)], [h] = hits(e, d);
      if (!h) continue;
      const { p, n, t } = h, s = cam && p.map((x, q) => x - cam[q]), sl = s && Math.hypot(...s);
      let worth = -t - (n[1] > 0.5 ? 1 : 0);
      if (cam) { const face = -dot(n, s) / sl; if (face > 0.2 && dot(s, to) / sl / tl > 0.8 && seen.sees(...cam, ...p.map((x, q) => x + n[q] * 0.05))) worth += 10 + 3 * face; }
      spots.push({ h, worth, look: s ?? d });
    }
    return spots.sort((a, b) => b.worth - a.worth).slice(0, 6).some((q) => stick(f, q.h, q.look));
  }

  const off = [
    bus.on('sticker', draw),
    bus.on('match', (d) => { if (d.phase === 'play') S.clear(); }),
    bus.on('kill', (d) => {
      const g = round(), f = g?.byId.get(d.from);
      if (d.replay || plan || f?.kind !== 'bot' || d.from === d.to || g.time - botT < RULE.botWait || rng() >= RULE.botChance) return;
      plan = { by: d.from, to: d.to, at: g.time + 0.35 }; // kurz nach dem Schuss, dann schaut die Todeskamera schon hin
    }),
  ];
  S.setMap = (map, world) => {
    // Geklebt wird auf das, was man sieht: ohne unsichtbare Grenzen, mit Zierkörpern
    // Zierkörpern fehlen die Flächen, die man nie sieht. Ohne sie reicht so ein Körper hier unendlich weit und verdeckt die halbe Hallenwand, deshalb macht ihn sein Kasten wieder rundum zu.
    const shut = (b) => { const n = b.planes.length, P = new Float64Array(n + 24); P.set(b.planes); for (let i = 0; i < 3; i++) { const q = n + i * 8; P[q + i] = 1; P[q + 3] = b.max[i]; P[q + 4 + i] = -1; P[q + 7] = -b.min[i]; } return { ...b, planes: P }; };
    seen = map ? new World([...(map.solids ?? world?.brushes ?? []), ...(map.decor ?? []).map(shut)].filter((b) => !b.clip), undefined, false) : null;
    light = null; scene.traverse((o) => { if (o.geometry?.attributes?.aBake && o !== mesh) light = o.geometry; });
    S.clear();
  };
  S.update = (dt) => {
    const g = round();
    if (plan && g && g.time >= plan.at) { const { by, to } = plan, f = g.byId.get(by); plan = null; if (f?.alive && brag(f, g.byId.get(to))) botT = g.time; }
    let move = false;
    for (const s of list) if (!s.still) { s.age += dt; move = true; }
    if (move) write(false); else mesh.visible = list.length > 0 || !warm;
  };
  S.dispose = () => { gone = true; off.forEach((fn) => fn()); scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); tex.dispose(); list.length = 0; };
  return S;
}
