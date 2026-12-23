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
  const pt = i => [v[i * 3], v[i * 3 + 1], v[i * 3 + 2]];
  const normalOf = t => { const [p, q, r] = t.map(pt), u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], w = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); return l > 1e-12 ? n.map(x => x / l) : [0, 0, 0]; };
  const dotv = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2];
  tris.forEach(t => { t.n = normalOf(t.v); });
  const flatNames = new Set(), faces = [], taken = new Set(), names2 = [...new Set(tris.map(t => t.name))];
  // a name whose triangles all lie in one plane and have one outline is ONE polygon (a box's side, the cap of a cylinder or cone), as long as it fits the limit
  for (const name of names2) {
    const group = tris.map((t, k) => ({t, k})).filter(x => x.t.name === name);
    if (group.length < 2) continue;
    const flat = group.every(({t}) => dotv(t.n, group[0].t.n) > 0.9999 && Math.abs(dotv(pt(t.v[0]), group[0].t.n) - dotv(pt(group[0].t.v[0]), group[0].t.n)) < 1e-5);
    if (!flat) continue;
    flatNames.add(name);   // (all in one plane: if it does not become one polygon it stays triangles, not quads that pair up a fan)
    const directed = new Map();
    for (const {t} of group) t.v.forEach((a, k) => directed.set(`${a}>${t.v[(k + 1) % 3]}`, [a, t.v[(k + 1) % 3]]));
    const boundary = [...directed.values()].filter(([a, b]) => !directed.has(`${b}>${a}`)), next = new Map(boundary.map(([a, b]) => [a, b]));
    if (!boundary.length || next.size !== boundary.length) continue;   // (a hole, or two outlines)
    const loop = [boundary[0][0]];
    while (next.get(loop[loop.length - 1]) !== loop[0] && loop.length <= boundary.length) loop.push(next.get(loop[loop.length - 1]));
    if (loop.length !== boundary.length || loop.length > MAX_FACE_SIDES || loop.some(x => x === undefined)) continue;
    faces.push({name, v: loop}); group.forEach(({k}) => taken.add(k));
  }
  // the rest: two triangles of a name that share an edge and lie in one plane are a quad, every other triangle is a face
  tris.forEach((a, ia) => {
    if (taken.has(ia)) return;
    const ib = flatNames.has(a.name) ? -1 : tris.findIndex((b, j) => j > ia && !taken.has(j) && b.name === a.name && dotv(a.n, b.n) > 0.9999 && a.v.filter(x => b.v.includes(x)).length === 2);
    taken.add(ia);
    if (ib < 0) { faces.push({name: a.name, v: a.v}); return; }
    taken.add(ib);
    const b = tris[ib];
    // rotate a so its shared edge (s, t) comes last in a's order: [x, s, t]; b has t, s in that order then y
    let ra = a.v; while (!b.v.includes(ra[1]) || !b.v.includes(ra[2])) ra = [ra[1], ra[2], ra[0]];
    const [x, s2, t2] = ra, y = b.v.find(q => q !== s2 && q !== t2);
    faces.push({name: a.name, v: [x, s2, y, t2]});
  });
  const mesh = cleanMesh({v, f: faces.map((f, k) => ({id: k + 1, v: f.v}))});
  return {mesh, names: faces.map(f => f.name)};
}

/** A plane as a mesh: one quad of w by d metres lying on y = 0, centred in x and z, facing up (the face is 1). */
export function planeMesh([w, d]) {
  const x = w / 2, z = d / 2;
  return cleanMesh({v: [-x, 0, -z, x, 0, -z, x, 0, z, -x, 0, z], f: [{id: 1, v: [0, 3, 2, 1]}], next: 2});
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

/**
 * A profile turned round the y axis as a closed mesh: profile = [[radius, y] ...] from the bottom up (the first and last radius above 0), sides (3..48) round. Standing on its own y,
 * centred in x and z, the side faces counter-clockwise from outside, the top face up, the bottom one down.
 */
export function latheMesh(profile, sides = 8) {
  const n = Math.max(3, Math.min(48, Math.round(sides))), v = [], f = [];
  for (const [r, y] of profile) for (let i = 0; i < n; i++) { const a = i * 2 * Math.PI / n; v.push(r * Math.cos(a), y, -r * Math.sin(a)); }
  const ring = k => Array.from({length: n}, (_, i) => k * n + i);
  for (let k = 0; k < profile.length - 1; k++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    f.push({id: f.length + 1, v: [k * n + j, (k + 1) * n + j, (k + 1) * n + i, k * n + i]});
  }
  f.push({id: f.length + 1, v: ring(profile.length - 1)});
  f.push({id: f.length + 1, v: ring(0).reverse()});
  return cleanMesh({v, f, next: f.length + 1});
}

/**
 * A curved (ogee) tower hood, radius at the eaves and height: the eaves flare out a little, the belly keeps its width, falls fast over the middle and runs out in a slim neck
 * (a smoothstep between the radius and a tenth of it), the top flat for a lantern to stand on. sides: 4..48 (a church tower: 8).
 */
export function hoodMesh({radius = 3, height = 4, sides = 8} = {}) {
  const R = Math.max(0.2, radius), H = Math.max(0.3, height), steps = 12, top = R * 0.12, base = 0.06 * H;
  const profile = [[R * 1.08, 0], [R, base]];
  for (let i = 1; i <= steps; i++) { const t = i / steps, s = t * t * (3 - 2 * t); profile.push([R + (top - R) * s, base + (H - base) * t]); }
  return latheMesh(profile, Math.max(4, sides));
}
