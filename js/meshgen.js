// Macht aus den Kartenkörpern ein fein unterteiltes Netz. tools/bake.mjs rechnet dafür das Licht vor,
// deshalb muss die Reihenfolge der Ecken hier immer gleich bleiben.
import { World } from './world.js';
import { MAT } from './mapkit.js';

export function pointIn(world, x, y, z, skip) {
  let hit = false;
  world._each(x, y, z, x, y, z, (b) => {
    if (hit || b === skip) return;
    const P = b.planes;
    for (let i = 0; i < P.length; i += 4) if (P[i] * x + P[i + 1] * y + P[i + 2] * z - P[i + 3] > -0.0015) return;
    hit = true;
  });
  return hit;
}

// Vieleck an einer Geraden abschneiden: behält alles mit s * p[k] >= s * c
function cut(poly, k, c, s) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = s * (a[k] - c), db = s * (b[k] - c);
    if (da >= -1e-7) out.push(a);
    if ((da > 1e-7 && db < -1e-7) || (da < -1e-7 && db > 1e-7)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

export function frame(n, dirDeg = 0) {
  let U, V;
  if (Math.abs(n[1]) > 0.95) {
    const a = dirDeg * Math.PI / 180;
    U = [Math.cos(a), 0, -Math.sin(a)];
    const k = U[0] * n[0] + U[2] * n[2], l = Math.hypot(U[0] - n[0] * k, n[1] * k, U[2] - n[2] * k);
    U = [(U[0] - n[0] * k) / l, -n[1] * k / l, (U[2] - n[2] * k) / l]; // senkrecht zu n, sonst verrutschen flache Schrägen
    V = [n[1] * U[2] - n[2] * U[1], n[2] * U[0] - n[0] * U[2], n[0] * U[1] - n[1] * U[0]];
  } else {
    V = [-n[0] * n[1], 1 - n[1] * n[1], -n[2] * n[1]];
    const l = Math.hypot(...V);
    V = V.map((x) => x / l);
    U = [V[1] * n[2] - V[2] * n[1], V[2] * n[0] - V[0] * n[2], V[0] * n[1] - V[1] * n[0]];
  }
  return [U, V];
}

export function buildMesh(map) {
  const all = [...map.solids, ...map.decor].filter((b) => !b.clip); // clip = unsichtbare Begrenzung
  const hide = new World(all.filter((b) => !b.thin));
  const pos = [], nor = [], uv = [], dim = [], mat = [], col = [], idx = [], face = [];
  let faceId = 0;
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  for (const b of all) {
    b.faces.forEach((f, fi) => {
      const n = b.normals[fi];
      if (n[1] < -0.9 && b.min[1] < (map.low ?? -1)) return; // map.low: so tief ist die Karte von unten sichtbar
      const m = MAT[(b.mats && b.mats[fi]) || b.mat];
      const [U, V] = frame(n, b.dir);
      const p2 = f.map((i) => [dot(b.verts[i], U), dot(b.verts[i], V)]);
      const u0 = Math.min(...p2.map((p) => p[0])), v0 = Math.min(...p2.map((p) => p[1]));
      const du = Math.max(...p2.map((p) => p[0])) - u0, dv = Math.max(...p2.map((p) => p[1])) - v0;
      if (du < 1e-4 || dv < 1e-4) return;
      const d0 = dot(b.verts[f[0]], n);
      const at = (u, v) => [U[0] * u + V[0] * v + n[0] * d0, U[1] * u + V[1] * v + n[1] * d0, U[2] * u + V[2] * v + n[2] * d0];
      const nu = Math.max(1, Math.round(du / b.cell)), nv = Math.max(1, Math.round(dv / b.cell));
      const seen = new Map(), id = faceId++;
      const vert = (u, v) => {
        const k = Math.round((u - u0) * 400) * 100003 + Math.round((v - v0) * 400);
        let i = seen.get(k);
        if (i !== undefined) return i;
        i = pos.length / 3;
        const p = at(u, v);
        pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]);
        uv.push(u - u0, v - v0); dim.push(du, dv); mat.push(m); face.push(id);
        col.push((b.col >> 16) & 255, (b.col >> 8) & 255, b.col & 255);
        seen.set(k, i);
        return i;
      };
      for (let i = 0; i < nu; i++) {
        let strip = cut(cut(p2, 0, u0 + du * i / nu, 1), 0, u0 + du * (i + 1) / nu, -1);
        if (strip.length < 3) continue;
        for (let j = 0; j < nv; j++) {
          const cell = cut(cut(strip, 1, v0 + dv * j / nv, 1), 1, v0 + dv * (j + 1) / nv, -1);
          if (cell.length < 3) continue;
          let cu = 0, cv = 0;
          for (const p of cell) { cu += p[0] / cell.length; cv += p[1] / cell.length; }
          const c = at(cu, cv);
          if (c[1] < Math.min(-3.2, map.low ?? 0)) continue;
          // Zellen, die komplett in anderen Körpern liegen, sieht nie jemand.
          const buried = [[cu, cv], ...cell.map((p) => [cu + (p[0] - cu) * 0.94, cv + (p[1] - cv) * 0.94])].every(([u, v]) => {
            const q = at(u, v);
            return pointIn(hide, q[0] + n[0] * 0.012, q[1] + n[1] * 0.012, q[2] + n[2] * 0.012, b);
          });
          if (buried) continue;
          const ids = cell.map((p) => vert(p[0], p[1]));
          for (let k = 1; k + 1 < ids.length; k++) {
            if (ids[0] === ids[k] || ids[k] === ids[k + 1] || ids[0] === ids[k + 1]) continue;
            idx.push(ids[0], ids[k], ids[k + 1]);
          }
        }
      }
    });
  }
  return {
    count: pos.length / 3, hide,
    pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), dim: new Float32Array(dim),
    mat: new Float32Array(mat), col: new Uint8Array(col), idx: new Uint32Array(idx), face: new Uint32Array(face),
  };
}
