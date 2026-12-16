// An editable mesh of the modeller (a part of shape "mesh"): vertices and polygon faces of its own. Pure, no DOM. The part's mesh is in its own frame like every shape's: standing on y = 0,
// centred on x = z = 0 (meshEdit.mjs keeps it so). Data: {v: [x, y, z, ...], f: [{id, v: [vertex numbers, counter-clockwise seen from outside]}], next: the next free face id}.
// A face has a stable id ("f" + id is the name its material is kept under), unlike a vertex number, which changes when vertices go.
import { boxMesh } from "../editor/i3d.mjs";

export const MAX_VERTICES = 2000, MAX_FACES = 2000, MAX_FACE_SIDES = 32;
const r3 = v => Math.round(v * 1000) / 1000 + 0;

/** A mesh as the model keeps it: numbers rounded to a millimetre, faces with a bad vertex number or fewer than 3 corners dropped, ids whole numbers and not taken, sizes limited. */
export function cleanMesh(raw) {
  const rawV = raw && Array.isArray(raw.v) ? raw.v.slice(0, MAX_VERTICES * 3) : [], n = Math.floor(rawV.length / 3);
  const v = rawV.slice(0, n * 3).map(x => (Number.isFinite(x) ? Math.max(-500, Math.min(500, r3(x))) : 0));
  const used = new Set(), f = [];
  for (const q of (raw && Array.isArray(raw.f) ? raw.f : [])) {
    if (f.length >= MAX_FACES) break;
    if (!q || !Array.isArray(q.v) || q.v.length < 3 || q.v.length > MAX_FACE_SIDES || !q.v.every(i => Number.isInteger(i) && i >= 0 && i < n)) continue;
    const id = Number.isInteger(q.id) && q.id > 0 && !used.has(q.id) ? q.id : Math.max(0, ...used) + 1;
    used.add(id); f.push({id, v: [...q.v]});
  }
  return {v, f, next: Math.max(0, ...used) + 1};
}

const at = (m, i) => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];
/** The normal of a face by Newell's method: {len (twice the area), unit}. A face with no area has the unit normal [0, 1, 0]. */
export function faceNormal(m, f) {
  const n = [0, 0, 0];
  f.v.forEach((a, k) => {
    const p = at(m, a), q = at(m, f.v[(k + 1) % f.v.length]);
    n[0] += (p[1] - q[1]) * (p[2] + q[2]); n[1] += (p[2] - q[2]) * (p[0] + q[0]); n[2] += (p[0] - q[0]) * (p[1] + q[1]);
  });
  const len = Math.hypot(...n);
  return {len, unit: len > 1e-12 ? n.map(x => x / len) : [0, 1, 0]};
}
/** The middle of a face's corners. */
export const faceCentre = (m, f) => f.v.reduce((s, i) => { const p = at(m, i); return [s[0] + p[0] / f.v.length, s[1] + p[1] / f.v.length, s[2] + p[2] / f.v.length]; }, [0, 0, 0]);
/** The box round the vertices: {min, max} ([0,0,0] twice for none). */
export function meshBounds(m) {
  const n = m.v.length / 3;
  if (!n) return {min: [0, 0, 0], max: [0, 0, 0]};
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], m.v[i * 3 + k]); max[k] = Math.max(max[k], m.v[i * 3 + k]); }
  return {min, max};
}

/** The face id of each triangle of meshGeometry (a face of n corners is n - 2 triangles). */
export const meshFaceIds = m => m.f.flatMap(f => Array(f.v.length - 2).fill(f.id));

/** The planar uvs of a point on a face with unit normal n: seen along the strongest axis, in metres. */
export function planarUv(p, n) {
  const a = n.map(Math.abs);
  if (a[0] >= a[1] && a[0] >= a[2]) return n[0] > 0 ? [-p[2], p[1]] : [p[2], p[1]];
  if (a[1] >= a[2]) return n[1] > 0 ? [p[0], -p[2]] : [p[0], p[2]];
  return n[2] > 0 ? [p[0], p[1]] : [-p[0], p[1]];
}

/** Draw-ready geometry {p, n, uv, i}: flat shaded, a vertex of its own per corner of each face, each face a fan of triangles. */
export function meshGeometry(m) {
  const g = {p: [], n: [], uv: [], i: []};
  for (const f of m.f) {
    const base = g.p.length / 3, {unit} = faceNormal(m, f);
    for (const a of f.v) { const p = at(m, a); g.p.push(...p); g.n.push(...unit); g.uv.push(...planarUv(p, unit)); }
    for (let k = 1; k < f.v.length - 1; k++) g.i.push(base, base + k, base + k + 1);
  }
  return g;
}

/**
 * A mesh from triangles (geometry g with a name per triangle): equal points are one vertex, the two triangles of a name that share an edge are one quad (a box's faces), every other
 * triangle is a face. -> {mesh, names: the name of each face}. Face ids are 1.. in the order of the faces.
 */
export function meshFromGeometry(g, names, dy = 0) {
  const key = new Map(), v = [], vert = k => {
    const p = [g.p[k * 3], g.p[k * 3 + 1] + dy, g.p[k * 3 + 2]], s = p.map(x => Math.round(x * 1e5)).join(",");
    if (!key.has(s)) { key.set(s, v.length / 3); v.push(...p); }
    return key.get(s);
  };
  const tris = [];
  for (let t = 0; t < g.i.length / 3; t++) tris.push({name: names[t], v: [0, 1, 2].map(k => vert(g.i[t * 3 + k]))});
  const used = new Set(), faces = [];
  tris.forEach((a, ia) => {
    if (used.has(ia)) return;
    const ib = tris.findIndex((b, j) => j > ia && !used.has(j) && b.name === a.name && a.v.filter(x => b.v.includes(x)).length === 2);
    used.add(ia);
    if (ib < 0) { faces.push({name: a.name, v: a.v}); return; }
    used.add(ib);
    const b = tris[ib];
    // rotate a so its shared edge (s, t) comes last in a's order: [x, s, t]; b has t, s in that order then y
    let ra = a.v; while (!b.v.includes(ra[1]) || !b.v.includes(ra[2])) ra = [ra[1], ra[2], ra[0]];
    const [x, s, t] = ra, y = b.v.find(q => q !== s && q !== t);
    faces.push({name: a.name, v: [x, s, y, t]});
  });
  const mesh = cleanMesh({v, f: faces.map((f, k) => ({id: k + 1, v: f.v}))});
  return {mesh, names: faces.map(f => f.name)};
}

const BOX_NAMES = ["nx", "px", "ny", "py", "nz", "pz"];
/** A box as a mesh of 6 quads (ids 1..6 in the order -x +x -y +y -z +z), standing on y = 0. */
export function cubeMesh([w, h, d]) {
  const g = boxMesh([w, h, d]);
  return meshFromGeometry(g, BOX_NAMES.flatMap(n => [n, n]), h / 2).mesh;
}

/** An edge (two vertex numbers, either order) as one number, and back: the smaller number first. Vertex numbers are below 4096 (MAX_VERTICES is 2000). */
export const edgeId = (a, b) => Math.min(a, b) * 4096 + Math.max(a, b);
export const edgeEnds = id => [Math.floor(id / 4096), id % 4096];
/** Every edge of the mesh once: [{id, faces: [ids of the faces it is on]}], in the order the faces meet them. */
export function meshEdges(m) {
  const by = new Map();
  for (const f of m.f) f.v.forEach((a, k) => {
    const id = edgeId(a, f.v[(k + 1) % f.v.length]);
    if (!by.has(id)) by.set(id, {id, faces: []});
    by.get(id).faces.push(f.id);
  });
  return [...by.values()];
}
