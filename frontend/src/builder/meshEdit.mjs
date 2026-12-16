// Editing an editable mesh (mesh.mjs): every operation takes a mesh and gives a new one. Pure, no DOM. Operations that add faces also say which face each new one comes from
// ({made: {newId: fromId}}), so the model can give it the material of that face.
import { cleanMesh, faceNormal, faceCentre, MAX_VERTICES, MAX_FACES } from "./mesh.mjs";

const at = (m, i) => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];
const add = (a, b) => a.map((x, k) => x + b[k]), sub = (a, b) => a.map((x, k) => x - b[k]), mul = (a, s) => a.map(x => x * s);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm = a => { const l = Math.hypot(...a); return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0]; };
const copy = m => ({v: [...m.v], f: m.f.map(f => ({id: f.id, v: [...f.v]})), next: m.next});
const ekey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
const room = (m, verts, faces) => m.v.length / 3 + verts <= MAX_VERTICES && m.f.length + faces <= MAX_FACES;

/** The vertices vids moved by d. */
export function moveVertices(m, vids, d) {
  const out = copy(m);
  for (const i of vids) for (let k = 0; k < 3; k++) out.v[i * 3 + k] += d[k];
  return cleanMesh(out);
}

/**
 * The faces fids pulled out `dist` along their normals (a vertex shared by several goes along their average): they keep their ids, a wall of quads joins them to what they were part of.
 * A negative dist pushes them in, the walls then face the hole. -> {mesh, made}.
 */
export function extrudeFaces(m, fids, dist) {
  const set = new Set(fids), sel = m.f.filter(f => set.has(f.id));
  if (!sel.length) return {mesh: m, made: {}};
  const out = copy(m), dup = new Map(), push = new Map();
  for (const f of sel) { const n = faceNormal(m, f).unit; for (const i of f.v) push.set(i, add(push.get(i) || [0, 0, 0], n)); }
  const directed = new Set(sel.flatMap(f => f.v.map((a, k) => `${a}>${f.v[(k + 1) % f.v.length]}`)));
  const edges = sel.flatMap(f => f.v.map((a, k) => ({f, a, b: f.v[(k + 1) % f.v.length]}))).filter(e => !directed.has(`${e.b}>${e.a}`));
  if (!room(m, push.size, edges.length)) return {mesh: m, made: {}};
  for (const [i, n] of push) { dup.set(i, out.v.length / 3); out.v.push(...add(at(m, i), mul(norm(n), dist))); }
  const made = {};
  for (const e of edges) {
    const a2 = dup.get(e.a), b2 = dup.get(e.b), quad = [e.a, e.b, b2, a2], id = out.next++;
    const wall = {v: quad}, n = faceNormal(out, wall).unit, mid = mul(add(at(m, e.a), at(m, e.b)), 0.5), away = dot(n, sub(mid, faceCentre(m, e.f)));
    if ((dist >= 0 ? away : -away) < 0) quad.reverse();
    out.f.push({id, v: quad}); made[id] = e.f.id;
  }
  for (const f of out.f) if (set.has(f.id) && sel.some(s => s.id === f.id)) f.v = f.v.map(i => dup.get(i));
  return {mesh: cleanMesh(out), made};
}

/** Each of the faces fids shrunk towards its middle by `amount` (an inset of that width on every side, as far as it fits); a ring of quads joins it to its old edge. -> {mesh, made}. */
export function insetFaces(m, fids, amount) {
  const set = new Set(fids), sel = m.f.filter(f => set.has(f.id)), out = copy(m), made = {};
  if (!sel.length || !room(m, sel.reduce((s, f) => s + f.v.length, 0), sel.reduce((s, f) => s + f.v.length, 0))) return {mesh: m, made};
  for (const f of sel) {
    const c = faceCentre(m, f), n = f.v.length;
    let apothem = 0;
    f.v.forEach((a, k) => { const p = at(m, a), q = at(m, f.v[(k + 1) % n]), e = norm(sub(q, p)), w = sub(c, p); apothem += Math.hypot(...sub(w, mul(e, dot(w, e)))) / n; });
    const k = apothem > 1e-9 ? Math.max(0.05, 1 - amount / apothem) : 1, inner = f.v.map(a => { out.v.push(...add(c, mul(sub(at(m, a), c), k))); return out.v.length / 3 - 1; });
    const target = out.f.find(x => x.id === f.id);
    f.v.forEach((a, j) => { const b = f.v[(j + 1) % n], id = out.next++; out.f.push({id, v: [a, b, inner[(j + 1) % n], inner[j]]}); made[id] = f.id; });
    target.v = inner;
  }
  return {mesh: cleanMesh(out), made};
}

/** The mesh without the faces fids and without the vertices no face uses any more (the others are numbered again). */
export function deleteFaces(m, fids) {
  const set = new Set(fids), keep = m.f.filter(f => !set.has(f.id)), used = [...new Set(keep.flatMap(f => f.v))].sort((a, b) => a - b), to = new Map(used.map((o, n) => [o, n]));
  return cleanMesh({v: used.flatMap(i => at(m, i)), f: keep.map(f => ({id: f.id, v: f.v.map(i => to.get(i))})), next: m.next});
}

/** Each of the faces fids split into one quad per corner round a new middle vertex (edge middles are shared by the faces that meet there); the first piece keeps the id. -> {mesh, made}. */
export function subdivideFaces(m, fids) {
  const set = new Set(fids), sel = m.f.filter(f => set.has(f.id)), out = copy(m), made = {}, mids = new Map();
  const corners = sel.reduce((s, f) => s + f.v.length, 0);
  if (!sel.length || !room(m, corners + sel.length, corners)) return {mesh: m, made};
  const mid = (a, b) => {
    const k = ekey(a, b);
    if (!mids.has(k)) { mids.set(k, out.v.length / 3); out.v.push(...mul(add(at(m, a), at(m, b)), 0.5)); }
    return mids.get(k);
  };
  for (const f of sel) {
    const n = f.v.length, c = out.v.length / 3; out.v.push(...faceCentre(m, f));
    const ms = f.v.map((a, k) => mid(a, f.v[(k + 1) % n])), target = out.f.find(x => x.id === f.id);
    const pieces = f.v.map((a, k) => [a, ms[k], c, ms[(k + n - 1) % n]]);
    target.v = pieces[0];
    for (const p of pieces.slice(1)) { const id = out.next++; out.f.push({id, v: p}); made[id] = f.id; }
  }
  return {mesh: cleanMesh(out), made};
}

/** The faces fids turned inside out (their corners in the other order). */
export function flipFaces(m, fids) {
  const set = new Set(fids), out = copy(m);
  for (const f of out.f) if (set.has(f.id)) f.v.reverse();
  return out;
}

/** Vertices closer than `dist` made one (the first); a face that is left with fewer than 3 different corners goes, and so do the vertices nothing uses. */
export function mergeVertices(m, dist = 0.001) {
  const n = m.v.length / 3, to = Array.from({length: n}, (_, i) => i);
  for (let i = 0; i < n; i++) { if (to[i] !== i) continue; for (let j = i + 1; j < n; j++) if (to[j] === j && Math.hypot(...sub(at(m, i), at(m, j))) <= dist) to[j] = i; }
  const faces = [];
  for (const f of m.f) {
    const v = f.v.map(i => to[i]).filter((a, k, all) => a !== all[(k + 1) % all.length]);
    if (new Set(v).size >= 3) faces.push({id: f.id, v});
  }
  return deleteFaces({v: m.v, f: faces, next: m.next}, []);
}
