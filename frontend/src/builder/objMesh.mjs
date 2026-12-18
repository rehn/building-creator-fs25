// An .obj file as a mesh part of the modeller (docs/PLAN_BUILDER_ADVANCED.md, "Mesh import"). Pure, no DOM.
// Read: v (vertices), f (faces; corners "v", "v/vt", "v//vn" or "v/vt/vn", negative numbers count back from the last vertex so far). Everything else (normals, uvs, groups, materials, lines) is ignored.
import { cleanMesh, meshBounds, MAX_VERTICES, MAX_FACES, MAX_FACE_SIDES } from "./mesh.mjs";

const MAX_SIZE = 400;   // (metres in any direction: a mesh is kept within +-500)
const r3 = v => Math.round(v * 1000) / 1000 + 0;

/**
 * The mesh of an .obj text, ready to be a part: vertices at the same place (to a millimetre) are one, the ones no face uses are left out, a face with more corners than a mesh face may have becomes
 * a fan of triangles, a face with a bad number or fewer than 3 corners is left out, the units are made metres with `scale` (0.01 for a file in centimetres), and the mesh is put on y = 0 and
 * centred on x and z like every mesh part. -> {mesh, size: [w, h, d]}, or {error: "empty"} (no face), {error: "toomany", vertices, faces} (over the limits of a mesh) or {error: "toolarge", size}.
 */
export function meshFromObj(text, {scale = 1} = {}) {
  const raw = [], faces = [];
  for (const line of String(text).split(/\r?\n/)) {
    const t = line.trim();
    if (t.startsWith("v ")) { const p = t.slice(2).trim().split(/\s+/).slice(0, 3).map(Number); if (p.length === 3 && p.every(Number.isFinite)) raw.push(p.map(x => x * scale)); }
    else if (t.startsWith("f ")) {
      const idx = t.slice(2).trim().split(/\s+/).map(c => { const n = parseInt(c.split("/")[0], 10); return Number.isFinite(n) ? (n < 0 ? raw.length + n : n - 1) : -1; });
      if (idx.length >= 3 && idx.every(i => i >= 0 && i < raw.length)) faces.push(idx);
    }
  }
  const key = new Map(), v = [], used = new Map();
  const place = i => {   // (the vertex number of raw vertex i: the same place is one vertex, numbered when a face first uses it)
    if (used.has(i)) return used.get(i);
    const p = raw[i].map(r3), k = p.join(","); let n = key.get(k);
    if (n === undefined) { n = v.length / 3; v.push(...p); key.set(k, n); }
    used.set(i, n); return n;
  };
  const f = [];
  for (const idx of faces) {
    const corners = idx.map(place).filter((a, k, all) => a !== all[(k + 1) % all.length]);   // (a corner that sits on the next one goes)
    if (new Set(corners).size < 3) continue;
    if (corners.length <= MAX_FACE_SIDES) f.push({id: f.length + 1, v: corners});
    else for (let k = 1; k < corners.length - 1; k++) f.push({id: f.length + 1, v: [corners[0], corners[k], corners[k + 1]]});
  }
  if (!f.length) return {error: "empty"};
  if (v.length / 3 > MAX_VERTICES || f.length > MAX_FACES) return {error: "toomany", vertices: v.length / 3, faces: f.length};
  const b = meshBounds({v, f, next: 1}), size = [b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]];
  if (Math.max(...size) > MAX_SIZE) return {error: "toolarge", size: Math.max(...size)};
  const mid = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const moved = v.map((x, k) => x - mid[k % 3]);
  return {mesh: cleanMesh({v: moved, f, next: f.length + 1}), size};
}
