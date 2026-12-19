// Editing an editable mesh (mesh.mjs): every operation takes a mesh and gives a new one. Pure, no DOM. Operations that add faces also say which face each new one comes from
// ({made: {newId: fromId}}), so the model can give it the material of that face.
import { cleanMesh, faceNormal, faceCentre, MAX_VERTICES, MAX_FACES, MAX_FACE_SIDES } from "./mesh.mjs";

const at = (m, i) => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];
const add = (a, b) => a.map((x, k) => x + b[k]), sub = (a, b) => a.map((x, k) => x - b[k]), mul = (a, s) => a.map(x => x * s);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], norm = a => { const l = Math.hypot(...a); return l > 1e-12 ? mul(a, 1 / l) : [0, 0, 0]; };
const copy = m => ({v: [...m.v], f: m.f.map(f => ({id: f.id, v: [...f.v]})), next: m.next});
const ekey = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`);
const room = (m, verts, faces) => m.v.length / 3 + verts <= MAX_VERTICES && m.f.length + faces <= MAX_FACES;

/** The vertices vids moved by d (weights: a Map from a vertex to how much of d it gets, for a soft selection; default all of it). */
export function moveVertices(m, vids, d, weights = null) {
  const out = copy(m);
  for (const i of vids) { const w = weights ? weights.get(i) ?? 1 : 1; for (let k = 0; k < 3; k++) out.v[i * 3 + k] += d[k] * w; }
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

/* ---------- Edges: loop cut and bevel ---------- */
import { edgeId, edgeEnds, meshEdges } from "./mesh.mjs";

/**
 * A loop cut: the edge's ring of quads (the faces across the edge, and across their opposite edges, and so on until the ring closes or meets a face that is not a quad or has no neighbour)
 * is cut by `count` lines parallel to the edge, evenly spaced. -> {mesh, made}; a face that is cut gives its first piece the id, the others take their material from it.
 */
export function loopCut(m, eid, count = 1) {
  const n = Math.max(1, Math.min(16, Math.round(count))), edges = new Map(meshEdges(m).map(e => [e.id, e])), byId = new Map(m.f.map(f => [f.id, f])), start = edges.get(eid);
  if (!start) return {mesh: m, made: {}, loop: []};
  const [a, b] = edgeEnds(eid), pieces = [], seen = new Set();
  const walk = (face, p, q) => {   // enter `face` through the edge p-q; leave through the opposite one, and on into the next face
    while (face && !seen.has(face.id) && face.v.length === 4) {
      seen.add(face.id);
      const i = face.v.findIndex((x, k) => (x === p && face.v[(k + 1) % 4] === q) || (x === q && face.v[(k + 1) % 4] === p)), v = k => face.v[(i + k) % 4];
      const forward = v(0) === p, [p2, q2] = forward ? [v(3), v(2)] : [v(2), v(3)];
      pieces.push({face, A: [p, q], B: [p2, q2]});
      const next = edges.get(edgeId(p2, q2));
      if (!next || next.faces.length !== 2) return;
      face = byId.get(next.faces.find(x => x !== face.id)); p = p2; q = q2;
    }
  };
  for (const fid of start.faces) walk(byId.get(fid), a, b);   // (an edge on the border of the mesh has one face: the ring is cut from there)
  const out = copy(m), made = {}, cuts = new Map(), loop = [];
  if (!room(m, pieces.length * n, pieces.length * n)) return {mesh: m, made, loop};
  const cutsOf = (p, q) => {   // the new vertices on edge p-q, listed from p to q
    const id = edgeId(p, q);
    if (!cuts.has(id)) {
      const list = [];
      for (let k = 1; k <= n; k++) { const t = k / (n + 1); list.push(out.v.length / 3); out.v.push(...add(at(m, p), mul(sub(at(m, q), at(m, p)), t))); }
      cuts.set(id, {p, list});
    }
    const c = cuts.get(id);
    return c.p === p ? c.list : [...c.list].reverse();
  };
  for (const {face, A, B} of pieces) {
    const LA = [A[0], ...cutsOf(...A), A[1]], LB = [B[0], ...cutsOf(...B), B[1]], target = out.f.find(x => x.id === face.id), want = faceNormal(m, face).unit;
    for (let k = 1; k <= n; k++) loop.push(edgeId(LA[k], LB[k]));
    for (let k = 0; k <= n; k++) {
      let quad = [LA[k], LA[k + 1], LB[k + 1], LB[k]];
      if (dot(faceNormal(out, {v: quad}).unit, want) < 0) quad = quad.reverse();
      if (k === 0) target.v = quad; else { const id = out.next++; out.f.push({id, v: quad}); made[id] = face.id; }
    }
  }
  return {mesh: cleanMesh(out), made, loop};
}

/**
 * A bevel of the edges eids, `width` wide: each edge becomes a strip of `segments` quads (1: a chamfer, more: rounded, the profile a quadratic curve through the old corner so it meets both faces smoothly), the faces on both sides shrink away from it, and at a vertex the corner is filled
 * (a triangle where three beveled edges meet, and so on). An edge that is not between exactly two faces is left alone; the width is held to under half of the edges it works on.
 * -> {mesh, made}: the new strips and corners take their material from a face next to them.
 */
export function bevelEdges(m, eids, width, segments = 1) {
  const seg = Math.max(1, Math.min(16, Math.round(segments)));
  const edges = new Map(meshEdges(m).map(e => [e.id, e])), sel = new Set(eids.filter(id => edges.get(id) && edges.get(id).faces.length === 2));
  if (!sel.size || !(width > 0)) return {mesh: m, made: {}};
  const touched = new Set([...sel].flatMap(edgeEnds)), byId = new Map(m.f.map(f => [f.id, f])), out = copy(m), made = {};
  const lenOf = (a, b) => Math.hypot(...sub(at(m, a), at(m, b))), unit = (a, b) => norm(sub(at(m, b), at(m, a)));
  const along = new Map();   // the vertex a short way along an unselected edge from v
  const pv = (v, x) => {
    const key = v * 4096 + x;
    if (!along.has(key)) { along.set(key, out.v.length / 3); out.v.push(...add(at(m, v), mul(unit(v, x), Math.min(width, 0.45 * lenOf(v, x))))); }
    return along.get(key);
  };
  const faces = m.f.map(f => {
    const n = f.v.length, corner = f.v.map((v, i) => {
      const p = f.v[(i + n - 1) % n], q = f.v[(i + 1) % n], sp = sel.has(edgeId(p, v)), sq = sel.has(edgeId(v, q));
      if (!touched.has(v)) return [v];
      if (!sp && !sq) return [pv(v, p), pv(v, q)];
      if (sp && !sq) return [pv(v, q)];
      if (!sp && sq) return [pv(v, p)];
      const d = Math.min(width, 0.45 * lenOf(v, p), 0.45 * lenOf(v, q)), id = out.v.length / 3;
      out.v.push(...add(at(m, v), mul(add(unit(v, p), unit(v, q)), d)));
      return [id];
    });
    return {face: f, corner};
  });
  const info = new Map(faces.map(x => [x.face.id, x]));
  const next = () => out.next++;
  const target = new Map(out.f.map(f => [f.id, f]));
  for (const {face, corner} of faces) target.get(face.id).v = corner.flat();
  // a strip for each selected edge; its profile at each end runs from the corner of the first face to the corner of the second, bulging towards the old vertex
  const place = (f, a, b) => f.v.findIndex((x, k) => x === a && f.v[(k + 1) % f.v.length] === b);
  const vat = i => [out.v[i * 3], out.v[i * 3 + 1], out.v[i * 3 + 2]], profiles = new Map(), firstOf = new Map();
  const profile = (id, v, c1, c2) => {   // [c1, ...in between, c2]
    const key = `${id}:${v}`;
    if (!profiles.has(key)) {
      const list = [c1], P = vat(c1), Q = vat(c2), C = at(m, v);
      for (let k = 1; k < seg; k++) { const t = k / seg, u = 1 - t; list.push(out.v.length / 3); out.v.push(...[0, 1, 2].map(q => u * u * P[q] + 2 * u * t * C[q] + t * t * Q[q])); }
      list.push(c2); profiles.set(key, list);
    }
    return profiles.get(key);
  };
  for (const id of sel) {
    const [a, b] = edgeEnds(id), [f1, f2] = edges.get(id).faces.map(x => byId.get(x));
    const [first, second] = place(f1, a, b) >= 0 ? [f1, f2] : [f2, f1], i = place(first, a, b), j = place(second, b, a);
    const A = info.get(first.id).corner, B = info.get(second.id).corner, n1 = first.v.length, n2 = second.v.length;
    firstOf.set(id, first.id);
    const la = profile(id, a, A[i][0], B[(j + 1) % n2][0]), lb = profile(id, b, A[(i + 1) % n1][0], B[j][0]), fid0 = first.id;
    for (let k = 0; k < seg; k++) { const fid = next(); out.f.push({id: fid, v: [lb[k], la[k], la[k + 1], lb[k + 1]]}); made[fid] = fid0; }
  }
  // a cap at each touched vertex where the new faces leave a hole
  for (const v of touched) {
    const round = [];
    let f = m.f.find(x => x.v.includes(v));
    const startFace = f;
    for (let guard = 0; f && guard < 64; guard++) {
      const i = f.v.indexOf(v), x = f.v[(i + 1) % f.v.length], e = edges.get(edgeId(v, x));
      round.push({f, i, x});
      if (!e || e.faces.length !== 2) { f = null; break; }
      f = byId.get(e.faces.find(id => id !== f.id));
      if (f === startFace) break;
    }
    if (!f || f !== startFace) continue;   // (an open fan: the hole is left)
    const ring = round.flatMap(({f: g, i, x}) => {
      const corner = info.get(g.id).corner[i], id = edgeId(v, x);
      if (!sel.has(id)) return corner;
      const mid = profiles.get(`${id}:${v}`).slice(1, -1);   // (the curve across the selected edge this face leaves by, from this face's corner to the next face's)
      return [...corner, ...(firstOf.get(id) === g.id ? mid : [...mid].reverse())];
    }).filter((c, k, all) => c !== all[(k + 1) % all.length]);
    if (new Set(ring).size < 3) continue;
    // the cap must run each edge it shares with a face the other way (a closed mesh): count the edges that run the same way as an existing face and turn the cap if there are more of them
    const dir = new Set(out.f.flatMap(g => g.v.map((a, k) => `${a}>${g.v[(k + 1) % g.v.length]}`)));
    let same = 0, opposite = 0;
    ring.forEach((a, k) => { const b = ring[(k + 1) % ring.length]; if (dir.has(`${a}>${b}`)) same++; if (dir.has(`${b}>${a}`)) opposite++; });
    if (same > opposite) ring.reverse();
    else if (same === opposite) { const sumN = round.reduce((s, {f: g}) => add(s, faceNormal(m, g).unit), [0, 0, 0]); if (dot(faceNormal(out, {v: ring}).unit, sumN) < 0) ring.reverse(); }
    const cid = next(); out.f.push({id: cid, v: ring}); made[cid] = round[0].f.id;
  }
  return {mesh: deleteFaces(cleanMesh(out), []), made};
}

/**
 * For the edges eids (a loop): for each vertex of it the neighbour it slides towards, the positive way and the negative way ({pos, neg}: Map vertex -> neighbour vertex). The positive side is
 * the first chosen edge's first face; it is carried from edge to edge through the faces that share an unchosen edge at their vertex. A vertex where this cannot be told is left out.
 */
function slideTargets(m, eids) {
  const edges = new Map(meshEdges(m).map(e => [e.id, e])), byId = new Map(m.f.map(f => [f.id, f])), sel = new Set(eids.filter(id => edges.has(id))), pos = new Map(), neg = new Map();
  if (!sel.size) return {pos, neg};
  const neigh = (f, c) => { const i = f.v.indexOf(c), n = f.v.length; return i < 0 ? [] : [f.v[(i + 1) % n], f.v[(i + n - 1) % n]]; };
  const free = (f, c) => neigh(f, c).filter(x => !sel.has(edgeId(c, x)));   // (the edges at c in face f that are not in the loop)
  const side = new Map();   // edge -> the face on its positive side
  for (const start of sel) {
    if (side.has(start)) continue;
    side.set(start, edges.get(start).faces[0]);
    const queue = [start];
    while (queue.length) {
      const e = queue.shift(), F = byId.get(side.get(e));
      for (const c of edgeEnds(e)) for (const e2 of sel) {
        if (side.has(e2) || !edgeEnds(e2).includes(c)) continue;
        const f2 = edges.get(e2).faces.map(x => byId.get(x)).find(g => free(g, c).some(x => free(F, c).includes(x)));
        if (f2) { side.set(e2, f2.id); queue.push(e2); }
      }
    }
  }
  for (const e of sel) {
    if (!side.has(e)) continue;
    const front = byId.get(side.get(e)), back = edges.get(e).faces.map(x => byId.get(x)).find(g => g.id !== front.id);
    for (const c of edgeEnds(e)) {
      if (!pos.has(c)) { const x = free(front, c)[0]; if (x !== undefined) pos.set(c, x); }
      if (!neg.has(c) && back) { const x = free(back, c)[0]; if (x !== undefined) neg.set(c, x); }
    }
  }
  return {pos, neg};
}

/**
 * The edges eids (a loop, such as the one loopCut makes) slid `dist` metres along the edges across them: their vertices all move the same way, towards the side of the first edge's
 * first face when dist is positive, the other way when negative; each stays inside the edge it slides along. The mesh keeps its shape: the vertices stay on their faces.
 */
export function slideEdges(m, eids, dist) {
  if (!dist) return m;
  const {pos, neg} = slideTargets(m, eids), out = copy(m), targets = dist > 0 ? pos : neg;
  for (const [c, x] of targets) {
    const d = sub(at(m, x), at(m, c)), len = Math.hypot(...d);
    if (len < 1e-9) continue;
    const step = Math.min(Math.abs(dist), len);
    for (let k = 0; k < 3; k++) out.v[c * 3 + k] = at(m, c)[k] + d[k] / len * step;
  }
  return cleanMesh(out);
}

/** The way a positive slide of the edges eids goes: the average direction from their vertices to the ones they slide towards (a unit vector in the mesh's own axes), or null when they cannot slide. */
export function slideDirection(m, eids) {
  const {pos} = slideTargets(m, eids);
  let sum = [0, 0, 0];
  for (const [c, x] of pos) sum = add(sum, norm(sub(at(m, x), at(m, c))));
  const len = Math.hypot(...sum);
  return len > 1e-9 ? mul(sum, 1 / len) : null;
}

/**
 * A bevel (chamfer) of the vertices vids: each is cut off by a plane `width` along its edges (held to under half of an edge): the vertex is replaced by one on each edge and a face
 * fills the cut (a triangle at a corner of three edges). -> {mesh, made}: the new faces take their material from a face next to them.
 */
export function bevelVertices(m, vids, width) {
  const n = m.v.length / 3, sel = new Set(vids.filter(v => Number.isInteger(v) && v >= 0 && v < n && m.f.some(f => f.v.includes(v))));
  if (!sel.size || !(width > 0)) return {mesh: m, made: {}};
  const edges = new Map(meshEdges(m).map(e => [e.id, e])), byId = new Map(m.f.map(f => [f.id, f])), out = copy(m), made = {}, along = new Map();
  const lenOf = (a, b) => Math.hypot(...sub(at(m, a), at(m, b)));
  const pv = (v, x) => {   // the vertex on edge v-x a short way from v
    const key = v * 4096 + x;
    if (!along.has(key)) { along.set(key, out.v.length / 3); out.v.push(...add(at(m, v), mul(norm(sub(at(m, x), at(m, v))), Math.min(width, 0.45 * lenOf(v, x))))); }
    return along.get(key);
  };
  const corner = (f, i) => {
    const v = f.v[i], k = f.v.length;
    return sel.has(v) ? [pv(v, f.v[(i + k - 1) % k]), pv(v, f.v[(i + 1) % k])] : [v];
  };
  const newPoly = new Map(m.f.map(f => [f.id, f.v.flatMap((_, i) => corner(f, i))]));
  for (const f of out.f) f.v = newPoly.get(f.id);
  for (const v of sel) {
    const round = [];
    let f = m.f.find(x => x.v.includes(v));
    const startFace = f;
    for (let guard = 0; f && guard < 64; guard++) {
      const i = f.v.indexOf(v), x = f.v[(i + 1) % f.v.length], e = edges.get(edgeId(v, x));
      round.push({f, i});
      if (!e || e.faces.length !== 2) { f = null; break; }
      f = byId.get(e.faces.find(id => id !== f.id));
      if (f === startFace) break;
    }
    if (!f || f !== startFace) continue;   // (an open fan: the hole is left)
    const ring = round.flatMap(({f: g, i}) => corner(g, i)).filter((c, k, all) => c !== all[(k + 1) % all.length]);
    if (new Set(ring).size < 3) continue;
    const dir = new Set(out.f.flatMap(g => g.v.map((a, k) => `${a}>${g.v[(k + 1) % g.v.length]}`)));
    let same = 0, opposite = 0;
    ring.forEach((a, k) => { const b = ring[(k + 1) % ring.length]; if (dir.has(`${a}>${b}`)) same++; if (dir.has(`${b}>${a}`)) opposite++; });
    if (same > opposite) ring.reverse();
    const cid = out.next++; out.f.push({id: cid, v: ring}); made[cid] = round[0].f.id;
  }
  return {mesh: deleteFaces(cleanMesh(out), []), made};
}

/**
 * A face with the vertices vids as its corners (3 to 32 different ones): put in order round their middle in their plane, and turned so it closes the mesh (it runs the edges it shares with other
 * faces the other way) or, with no shared edge, points away from the middle of the mesh. Nothing for fewer than three, for points in a line, or when a face with those corners is already there.
 * -> {mesh, made}: the new face takes its material from the face it shares most corners with.
 */
export function faceFromVertices(m, vids) {
  const n = m.v.length / 3, ids = [...new Set(vids.filter(v => Number.isInteger(v) && v >= 0 && v < n))];
  if (ids.length < 3 || ids.length > 32 || m.f.length >= MAX_FACES) return {mesh: m, made: {}};
  const key = a => [...a].sort((x, y) => x - y).join(",");
  if (m.f.some(f => f.v.length === ids.length && key(f.v) === key(ids))) return {mesh: m, made: {}};
  const P = ids.map(i => at(m, i)), c = mul(P.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / P.length);
  // the plane: the normal from the two directions that spread the points most
  const far = (from, test) => P.reduce((best, p) => (test(p) > test(best) ? p : best), from);
  const p1 = far(P[0], p => Math.hypot(...sub(p, P[0]))), dir = norm(sub(p1, P[0])), p2 = far(P[0], p => Math.hypot(...sub(sub(p, P[0]), mul(dir, dot(sub(p, P[0]), dir)))));
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  let nrm = norm(cross(sub(p1, P[0]), sub(p2, P[0])));
  if (!dot(nrm, nrm)) return {mesh: m, made: {}};
  const u = norm(sub(P[0], c).some(x => Math.abs(x) > 1e-9) ? sub(P[0], c) : sub(p1, c)), w = cross(nrm, u);
  const ring = ids.map((id, k) => ({id, a: Math.atan2(dot(sub(P[k], c), w), dot(sub(P[k], c), u))})).sort((x, y) => x.a - y.a).map(x => x.id);   // (counter-clockwise seen from nrm)
  // which way it faces: against the faces it shares edges with, else away from the middle of the mesh
  const dir2 = new Set(m.f.flatMap(g => g.v.map((a, k) => `${a}>${g.v[(k + 1) % g.v.length]}`)));
  let same = 0, opposite = 0;
  ring.forEach((a, k) => { const b = ring[(k + 1) % ring.length]; if (dir2.has(`${a}>${b}`)) same++; if (dir2.has(`${b}>${a}`)) opposite++; });
  let flip = same > opposite;
  if (same === opposite) { const lo = [0, 1, 2].map(k => Math.min(...Array.from({length: n}, (_, i) => m.v[i * 3 + k]))), hi = [0, 1, 2].map(k => Math.max(...Array.from({length: n}, (_, i) => m.v[i * 3 + k]))); flip = dot(nrm, sub(c, mul(add(lo, hi), 0.5))) < 0; }
  if (flip) ring.reverse();
  const out = copy(m), id = out.next++, sharedMost = m.f.map(f => ({f, k: f.v.filter(v => ids.includes(v)).length})).sort((x, y) => y.k - x.k)[0];
  out.f.push({id, v: ring});
  return {mesh: cleanMesh(out), made: sharedMost && sharedMost.k >= 2 ? {[id]: sharedMost.f.id} : {}};
}

/* ---------- Scale, rotate, fill holes, mirror ---------- */
const middleOf = (m, vids) => mul(vids.reduce((s, i) => add(s, at(m, i)), [0, 0, 0]), 1 / vids.length);
const valid = (m, vids) => [...new Set(vids.filter(v => Number.isInteger(v) && v >= 0 && v < m.v.length / 3))];

/** The vertices vids scaled about `centre` (default: their own middle) by `s`: one number for all axes, or [sx, sy, sz] (the mesh's own axes). */
export function scaleVertices(m, vids, s, centre, weights = null) {
  const ids = valid(m, vids), k = Array.isArray(s) ? s : [s, s, s];
  if (!ids.length) return m;
  const c = centre || middleOf(m, ids), out = copy(m);
  for (const i of ids) { const w = weights ? weights.get(i) ?? 1 : 1; for (let a = 0; a < 3; a++) out.v[i * 3 + a] = c[a] + (m.v[i * 3 + a] - c[a]) * (1 + (k[a] - 1) * w); }
  return cleanMesh(out);
}

/** The vertices vids turned `degrees` (right-handed) about an axis through `centre` (default: their own middle): 0, 1 or 2 for the mesh's own x, y or z, or a direction [x, y, z] in the mesh's frame. */
export function rotateVertices(m, vids, axis, degrees, centre, weights = null) {
  const ids = valid(m, vids), k = Array.isArray(axis) ? norm(axis) : [0, 1, 2].includes(axis) ? [0, 1, 2].map(i => (i === axis ? 1 : 0)) : [0, 0, 0];
  if (!ids.length || !dot(k, k)) return m;
  const c = centre || middleOf(m, ids), out = copy(m);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (const i of ids) {   // (Rodrigues; a vertex of a soft selection turns by its share of the angle)
    const r = degrees * (weights ? weights.get(i) ?? 1 : 1) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r);
    const v = sub(at(m, i), c), kv = cross(k, v), along = dot(k, v) * (1 - cs);
    for (let a = 0; a < 3; a++) out.v[i * 3 + a] = c[a] + v[a] * cs + kv[a] * sn + k[a] * along;
  }
  return cleanMesh(out);
}

/** The vertices vids stretched by `k` along the direction `dir` ([x, y, z] in the mesh's frame) about `centre` (default: their own middle); the other directions stay. */
export function scaleAlong(m, vids, dir, k, centre, weights = null) {
  const ids = valid(m, vids), d = norm(dir);
  if (!ids.length || !dot(d, d)) return m;
  const c = centre || middleOf(m, ids), out = copy(m);
  for (const i of ids) { const v = sub(at(m, i), c), g = (k - 1) * (weights ? weights.get(i) ?? 1 : 1) * dot(v, d); for (let a = 0; a < 3; a++) out.v[i * 3 + a] = c[a] + v[a] + d[a] * g; }
  return cleanMesh(out);
}

/**
 * Every open hole (a loop of edges that only one face uses) closed by a face of its own, facing out like its neighbours (3 to 32 corners; longer loops stay open). With vids only the holes
 * one of those vertices is on. -> {mesh, made}: the new face takes the material of the face at the first edge of its loop.
 */
export function fillHoles(m, vids) {
  const want = vids ? new Set(vids) : null, used = new Set(m.f.flatMap(f => f.v.map((a, k) => `${a}>${f.v[(k + 1) % f.v.length]}`)));
  const holeEdges = new Map();   // (the edges a new face would run: b -> a for each open edge a -> b)
  for (const f of m.f) f.v.forEach((a, k) => { const b = f.v[(k + 1) % f.v.length]; if (!used.has(`${b}>${a}`)) { if (!holeEdges.has(b)) holeEdges.set(b, []); holeEdges.get(b).push({to: a, face: f.id}); } });
  const out = copy(m), made = {};
  for (const start of [...holeEdges.keys()]) {
    while (holeEdges.get(start)?.length) {
      const loop = [start], first = holeEdges.get(start).shift(); let cur = first.to, ok = true;
      while (cur !== start) {
        const list = holeEdges.get(cur);
        if (!list || !list.length || loop.length > MAX_FACE_SIDES) { ok = false; break; }
        loop.push(cur); cur = list.shift().to;
      }
      if (!ok || loop.length < 3 || loop.length > MAX_FACE_SIDES || (want && !loop.some(v => want.has(v))) || out.f.length >= MAX_FACES) continue;
      const id = out.next++;
      out.f.push({id, v: loop}); made[id] = first.face;
    }
  }
  return {mesh: cleanMesh(out), made};
}

/**
 * The mesh mirrored across the plane at its largest (side 1) or smallest (side -1) coordinate on axis 0, 1 or 2, joined to it: the faces that lie in that plane (a wall that would be inside)
 * are dropped, the vertices on the plane are shared by both halves, the mirrored faces run the other way round so they face out. -> {mesh, made}: a mirrored face takes the material of its source.
 */
export function mirrorMesh(m, axis, side = 1, eps = 1e-4) {
  if (![0, 1, 2].includes(axis) || !m.v.length) return {mesh: m, made: {}};
  const n = m.v.length / 3, coords = Array.from({length: n}, (_, i) => m.v[i * 3 + axis]), plane = side >= 0 ? Math.max(...coords) : Math.min(...coords);
  const on = i => Math.abs(m.v[i * 3 + axis] - plane) <= eps;
  const base = deleteFaces(m, m.f.filter(f => f.v.every(on)).map(f => f.id)), N = base.v.length / 3;
  const flat = i => Math.abs(base.v[i * 3 + axis] - plane) <= eps, off = [...Array(N).keys()].filter(i => !flat(i));
  if (!off.length || !room(base, off.length, base.f.length)) return {mesh: m, made: {}};
  const out = copy(base), to = new Map(), made = {};
  for (const i of off) { to.set(i, out.v.length / 3); const p = at(base, i); p[axis] = 2 * plane - p[axis]; out.v.push(...p); }
  for (const f of base.f) { const id = out.next++; out.f.push({id, v: f.v.map(i => (to.has(i) ? to.get(i) : i)).reverse()}); made[id] = f.id; }
  return {mesh: cleanMesh(out), made};
}

/** The way the faces fids face as one unit vector (their normals added, a bigger face counting more); null when they pull against each other or there are none. */
export function facesDirection(m, fids) {
  const set = new Set(fids), sum = [0, 0, 0];
  for (const f of m.f) if (set.has(f.id)) { const {len, unit} = faceNormal(m, f); for (let k = 0; k < 3; k++) sum[k] += unit[k] * len; }
  const l = Math.hypot(...sum);
  return l > 1e-9 ? sum.map(x => x / l) : null;
}

/**
 * Recalculate normals: the faces made to agree (two faces that share an edge run it in opposite ways) and to face out, each separate piece of the mesh for itself. A closed piece faces out when its volume
 * is positive; an open one (a box without its lid) when its faces point away from its middle. fids: only the pieces that one of those faces is in (null: all of them). inward: face to the middle instead
 * (a room seen from inside). An edge that more than two faces share does not join pieces. Faces keep their ids and the vertices are not touched; a face that is turned has its corners in the other order.
 */
export function recalcNormals(m, fids = null, {inward = false} = {}) {
  const out = copy(m), faces = out.f, nf = faces.length;
  if (!nf) return out;
  const edges = new Map();   // (undirected edge -> [{f: face index, a, b}])
  faces.forEach((f, i) => f.v.forEach((a, k) => { const b = f.v[(k + 1) % f.v.length], key = ekey(a, b); if (!edges.has(key)) edges.set(key, []); edges.get(key).push({f: i, a, b}); }));
  const flip = new Array(nf).fill(false), piece = new Array(nf).fill(-1), pieces = [];
  for (let s0 = 0; s0 < nf; s0++) {
    if (piece[s0] >= 0) continue;
    const id = pieces.length, list = [s0], queue = [s0]; piece[s0] = id;
    while (queue.length) {
      const i = queue.shift();
      faces[i].v.forEach((a, k) => {
        const b = faces[i].v[(k + 1) % faces[i].v.length], users = edges.get(ekey(a, b));
        if (users.length !== 2) return;   // (an open edge or one that more than two faces share: not a join)
        const other = users.find(u => u.f !== i);
        if (!other || piece[other.f] >= 0) return;
        const mineForward = !flip[i];   // (does face i run the edge a -> b as it stands now: it is stored that way, so unless it is turned)
        const theirsForward = other.a === a;   // (the neighbour as it is stored, not turned yet)
        flip[other.f] = mineForward === theirsForward;   // (they must run it in opposite ways: if they agree the neighbour is turned)
        piece[other.f] = id; list.push(other.f); queue.push(other.f);
      });
    }
    pieces.push(list);
  }
  const want = fids ? new Set(fids) : null;
  for (const list of pieces) {
    if (want && !list.some(i => want.has(faces[i].id))) { for (const i of list) flip[i] = false; continue; }   // (a piece that is not asked for is left as it is, also in how its faces agree)
    const cyc = i => (flip[i] ? [...faces[i].v].reverse() : faces[i].v), used = new Set(list.flatMap(i => cyc(i)));
    const closed = list.every(i => faces[i].v.every((a, k) => edges.get(ekey(a, faces[i].v[(k + 1) % faces[i].v.length])).length === 2));
    // which side is out: a closed piece by its volume (the sum of v0 . (v1 x v2) over the triangles of its faces), an open one by where its faces point
    const mid = [0, 0, 0]; for (const v of used) for (let k = 0; k < 3; k++) mid[k] += m.v[v * 3 + k] / used.size;
    let vol = 0, away = 0;
    for (const i of list) {
      const c = cyc(i), p = c.map(v => at(m, v));
      for (let k = 1; k < c.length - 1; k++) { const a = p[0], b = p[k], d = p[k + 1]; vol += (a[0] * (b[1] * d[2] - b[2] * d[1]) + a[1] * (b[2] * d[0] - b[0] * d[2]) + a[2] * (b[0] * d[1] - b[1] * d[0])) / 6; }
      const n = [0, 0, 0]; p.forEach((q, k) => { const r = p[(k + 1) % p.length]; n[0] += (q[1] - r[1]) * (q[2] + r[2]); n[1] += (q[2] - r[2]) * (q[0] + r[0]); n[2] += (q[0] - r[0]) * (q[1] + r[1]); });
      const centre = p.reduce((s, q) => [s[0] + q[0] / p.length, s[1] + q[1] / p.length, s[2] + q[2] / p.length], [0, 0, 0]);
      away += dot(n, sub(centre, mid));
    }
    const outward = closed ? vol > 0 : away > 0, turn = inward ? outward : !outward;
    for (const i of list) flip[i] = turn ? !flip[i] : flip[i];
  }
  faces.forEach((f, i) => { if (flip[i]) f.v.reverse(); });
  return out;
}

/* ---------- Dissolve edges, merge faces ---------- */
const runs = (f, a, b) => f.v.some((x, k) => x === a && f.v[(k + 1) % f.v.length] === b);   // (does the face run the edge a -> b)
const crossOf = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * The faces on the two sides of the edge a-b made one (in out, changed in place): the corners of one, then the corners of the other, the edge gone. The merged face keeps the lower id. A vertex of the edge
 * that is left in that one face only, on a straight line between its neighbours, goes too. Nothing for an edge that is not shared by exactly two faces, or when the face would touch itself or get too many corners.
 */
function dissolveOne(out, a, b) {
  const using = out.f.filter(f => runs(f, a, b) || runs(f, b, a)), A = using.find(f => runs(f, a, b)), B = using.find(f => runs(f, b, a));
  if (using.length !== 2 || !A || !B || A === B) return false;
  const rot = (v, from) => { const k = v.indexOf(from); return [...v.slice(k), ...v.slice(0, k)]; };
  const pa = rot(A.v, b), pb = rot(B.v, a), merged = [...pa, ...pb.slice(1, -1)];   // (A from b round to a, then B from a round to just before b)
  if (new Set(merged).size !== merged.length || merged.length > MAX_FACE_SIDES) return false;
  const keep = A.id < B.id ? A : B, drop = keep === A ? B : A;
  keep.v = merged; out.f.splice(out.f.indexOf(drop), 1);
  for (const v of [a, b]) {
    if (keep.v.length <= 3 || out.f.filter(f => f.v.includes(v)).length !== 1) continue;
    const k = keep.v.indexOf(v), n = keep.v.length, p = at(out, keep.v[(k + n - 1) % n]), q = at(out, keep.v[(k + 1) % n]), c = at(out, v), u = sub(c, p), w = sub(q, c);
    if (Math.hypot(...crossOf(u, w)) <= 1e-4 * Math.hypot(...u) * Math.hypot(...w) && dot(u, w) > 0) keep.v.splice(k, 1);
  }
  return true;
}
const tidy = out => deleteFaces(cleanMesh(out), []);   // (the vertices nothing uses any more go, the others are numbered again)

/** The edges eids (numbers from edgeId) dissolved: the two faces of each become one. -> the mesh (the same one when nothing could be done). The vertices are numbered again, so a choice of vertices does not hold. */
export function dissolveEdges(m, eids) {
  const out = copy(m);
  let any = false;
  for (const e of new Set(eids)) { const [a, b] = edgeEnds(e); if (dissolveOne(out, a, b)) any = true; }
  return any ? tidy(out) : m;
}

/** The faces fids that touch merged: all the edges between two chosen faces dissolved, so every group of chosen faces that join is one face. -> the mesh (the same one when nothing could be done). */
export function mergeFaces(m, fids) {
  const out = copy(m), set = new Set(fids);
  let any = false, again = true;
  while (again) {
    again = false;
    for (const f of out.f) {
      if (!set.has(f.id)) continue;
      for (let k = 0; k < f.v.length && !again; k++) {
        const a = f.v[k], b = f.v[(k + 1) % f.v.length], other = out.f.find(g => g !== f && set.has(g.id) && runs(g, b, a));
        if (other && dissolveOne(out, a, b)) { again = true; any = true; }
      }
      if (again) break;
    }
  }
  return any ? tidy(out) : m;
}

/* ---------- Bridge ---------- */
/**
 * A bridge between two faces: both are taken away and a tunnel of quads joins the rings of their corners where they were (`segments` quads along it, rings of new vertices between). The corners are matched
 * so that the sum of the squares of the distances between the pairs is the smallest, the second ring being walked the other way round (as it must, to close the mesh). Nothing unless exactly two different
 * faces with the same number of corners that share no vertex. The vertices stay as they are (the new ones come last), so a choice of vertices still holds. -> {mesh, made}: every new face takes the material of the
 * first face.
 */
export function bridgeFaces(m, fids, {segments = 1} = {}) {
  const ids = [...new Set(fids)], A = ids.length === 2 ? m.f.find(f => f.id === ids[0]) : null, B = ids.length === 2 ? m.f.find(f => f.id === ids[1]) : null;
  const seg = Math.max(1, Math.min(16, Math.round(segments) || 1));
  if (!A || !B || A.v.length !== B.v.length || A.v.some(v => B.v.includes(v)) || !room(m, A.v.length * (seg - 1), A.v.length * seg - 2)) return {mesh: m, made: {}};
  const n = A.v.length;
  let best = 0, cost = Infinity;
  for (let s = 0; s < n; s++) {   // (corner i of A goes with corner s - i of B)
    let c = 0;
    for (let i = 0; i < n; i++) { const d = sub(at(m, A.v[i]), at(m, B.v[(((s - i) % n) + n) % n])); c += dot(d, d); }
    if (c < cost - 1e-12) { cost = c; best = s; }
  }
  const out = copy(m), rings = [[...A.v]], partner = i => B.v[(((best - i) % n) + n) % n];
  for (let k = 1; k < seg; k++) rings.push(A.v.map((a, i) => { const p = at(m, a), q = at(m, partner(i)), t = k / seg; out.v.push(...add(p, mul(sub(q, p), t))); return out.v.length / 3 - 1; }));
  rings.push(A.v.map((_, i) => partner(i)));
  out.f = out.f.filter(f => f.id !== A.id && f.id !== B.id);
  const made = {};
  for (let k = 0; k < seg; k++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, id = out.next++;
    out.f.push({id, v: [rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]]}); made[id] = A.id;   // (along the first ring's own edge, so the new face runs it as the face did: the neighbours run it the other way)
  }
  return {mesh: cleanMesh(out), made};
}

/* ---------- Soft selection ---------- */
/** How much of a move, turn or stretch a vertex `d` metres from the chosen ones gets when the soft selection reaches `radius` metres: 1 on the spot, 0 at the radius and beyond, a smooth curve between (0.5 half way). */
export function softWeight(d, radius) {
  if (!(radius > 0)) return d <= 0 ? 1 : 0;
  return d >= radius ? 0 : 0.5 * (1 + Math.cos(Math.PI * d / radius));
}
/** The middle of some vertices. */
export const vertexMiddle = (m, vids) => middleOf(m, valid(m, vids));

/** The soft selection of the chosen vertices vids: {ids: the chosen and every vertex within `radius` of one, weights: Map from each to its share (1 for a chosen one)}. */
export function softSelection(m, vids, radius) {
  const chosen = valid(m, vids), weights = new Map(chosen.map(i => [i, 1]));
  if (radius > 0 && chosen.length) {
    const n = m.v.length / 3, near = chosen.map(i => at(m, i));
    for (let i = 0; i < n; i++) {
      if (weights.has(i)) continue;
      const p = at(m, i); let d = Infinity;
      for (const q of near) d = Math.min(d, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
      const w = softWeight(d, radius);
      if (w > 0) weights.set(i, w);
    }
  }
  return {ids: [...weights.keys()], weights};
}
/** moveVertices with a soft selection (radius 0: the plain move). */
export function softMove(m, vids, d, radius) {
  if (!(radius > 0)) return moveVertices(m, vids, d);
  const s = softSelection(m, vids, radius);
  return moveVertices(m, s.ids, d, s.weights);
}
/** scaleVertices with a soft selection: about the middle of the chosen vertices (or `centre`). */
export function softScale(m, vids, scale, radius, centre) {
  if (!(radius > 0)) return scaleVertices(m, vids, scale, centre);
  const s = softSelection(m, vids, radius);
  return scaleVertices(m, s.ids, scale, centre || vertexMiddle(m, vids), s.weights);
}
/** rotateVertices with a soft selection. */
export function softRotate(m, vids, axis, degrees, radius, centre) {
  if (!(radius > 0)) return rotateVertices(m, vids, axis, degrees, centre);
  const s = softSelection(m, vids, radius);
  return rotateVertices(m, s.ids, axis, degrees, centre || vertexMiddle(m, vids), s.weights);
}
/** scaleAlong with a soft selection. */
export function softScaleAlong(m, vids, dir, k, radius, centre) {
  if (!(radius > 0)) return scaleAlong(m, vids, dir, k, centre);
  const s = softSelection(m, vids, radius);
  return scaleAlong(m, s.ids, dir, k, centre || vertexMiddle(m, vids), s.weights);
}

/* ---------- Simplify ---------- */
/**
 * Fewer faces for a mesh with as little change of shape as can be: the faces are made triangles (a quad is two, the second with a new id that takes the material of the first), then the edge whose
 * collapse changes the shape least is collapsed again and again until `target` triangles are left (default: `ratio` of them, 0.5). The cost of a collapse is the quadric error of Garland and Heckbert: the
 * sum of the squared distances from the new place to the planes of the faces round the two ends, the new place the better of the two ends and their middle. Collapses that would flip a face, change what
 * the mesh is joined to (the link condition) or pull the border of an open mesh in are not done; a border stays where it is (its corners too). It stops when nothing can be collapsed or the cheapest
 * collapse costs more than maxError (squared metres). -> {mesh, made} (the same mesh when it is small enough already).
 */
export function simplifyMesh(m, {ratio = 0.5, target, maxError = Infinity} = {}) {
  const tris = [], made = {};
  let next = m.next;
  for (const f of m.f) for (let k = 1; k < f.v.length - 1; k++) {
    const id = k === 1 ? f.id : next++;
    if (k > 1) made[id] = f.id;
    tris.push({id, v: [f.v[0], f.v[k], f.v[k + 1]], dead: false});
  }
  const goal = Math.max(4, Math.round(target ?? tris.length * ratio));
  if (tris.length <= goal) return {mesh: m, made: {}};
  const n = m.v.length / 3, P = Array.from({length: n}, (_, i) => at(m, i)), alive = new Array(n).fill(true), Q = Array.from({length: n}, () => new Float64Array(10));
  const addPlane = (q, nrm, p, w) => {   // (the plane nrm . x = nrm . p, weight w, into the quadric q)
    const [a, b, c] = nrm, d = -dot(nrm, p);
    q[0] += w * a * a; q[1] += w * a * b; q[2] += w * a * c; q[3] += w * a * d; q[4] += w * b * b; q[5] += w * b * c; q[6] += w * b * d; q[7] += w * c * c; q[8] += w * c * d; q[9] += w * d * d;
  };
  const err = (q, p) => { const [x, y, z] = p; return q[0] * x * x + 2 * q[1] * x * y + 2 * q[2] * x * z + 2 * q[3] * x + q[4] * y * y + 2 * q[5] * y * z + 2 * q[6] * y + q[7] * z * z + 2 * q[8] * z + q[9]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const triNormal = (a, b, c) => cross(sub(b, a), sub(c, a));   // (twice the area along the normal)
  const uses = new Map(), vertTris = Array.from({length: n}, () => new Set());
  tris.forEach((t, i) => { t.v.forEach((a, k) => { const b = t.v[(k + 1) % 3], key = ekey(a, b); uses.set(key, (uses.get(key) || 0) + 1); vertTris[a].add(i); }); });
  tris.forEach(t => {
    const nn = triNormal(P[t.v[0]], P[t.v[1]], P[t.v[2]]), area = Math.hypot(...nn) / 2, u = norm(nn);
    if (area < 1e-14) return;
    for (const v of t.v) addPlane(Q[v], u, P[t.v[0]], area);
    t.v.forEach((a, k) => {   // (a border edge: a plane through it across the face, so the border is not pulled in)
      const b = t.v[(k + 1) % 3];
      if (uses.get(ekey(a, b)) !== 1) return;
      const e = sub(P[b], P[a]), w = norm(cross(e, u)), len = Math.hypot(...e);
      if (len < 1e-12) return;
      addPlane(Q[a], w, P[a], 1000 * len); addPlane(Q[b], w, P[a], 1000 * len);
    });
  });
  let count = tris.length;
  while (count > goal) {
    const edges = new Map(), edgeUse = new Map();
    tris.forEach((t, i) => { if (!t.dead) t.v.forEach((a, k) => { const b = t.v[(k + 1) % 3], key = ekey(a, b); edgeUse.set(key, (edgeUse.get(key) || 0) + 1); if (!edges.has(key)) edges.set(key, [Math.min(a, b), Math.max(a, b)]); }); });
    const border = new Set(); for (const [key, c] of edgeUse) if (c === 1) { const [a, b] = edges.get(key); border.add(a); border.add(b); }
    const list = [];
    for (const [key, [a, b]] of edges) {
      const q = new Float64Array(10); for (let k = 0; k < 10; k++) q[k] = Q[a][k] + Q[b][k];
      const edgeBorder = edgeUse.get(key) === 1;
      const cands = border.has(a) && border.has(b) ? (edgeBorder ? [P[a], P[b], mul(add(P[a], P[b]), 0.5)] : []) : border.has(a) ? [P[a]] : border.has(b) ? [P[b]] : [P[a], P[b], mul(add(P[a], P[b]), 0.5)];
      let best = null, cost = Infinity;
      for (const c of cands) { const e = err(q, c); if (e < cost - 1e-15) { cost = e; best = c; } }
      if (best) list.push({a, b, cost, pos: best, shared: edgeUse.get(key)});
    }
    list.sort((x, y) => x.cost - y.cost);
    let done = false;
    for (const c of list) {
      if (c.cost > maxError) return finishSimplify(m, tris, P, made, next, count < tris.length);
      const na = new Set(), nb = new Set();
      for (const i of vertTris[c.a]) for (const v of tris[i].v) if (v !== c.a) na.add(v);
      for (const i of vertTris[c.b]) for (const v of tris[i].v) if (v !== c.b) nb.add(v);
      let common = 0; for (const v of na) if (nb.has(v)) common++;
      if (common !== c.shared) continue;   // (the link condition: collapsing would join what is not joined)
      let ok = true;
      for (const [vs, other] of [[vertTris[c.a], c.b], [vertTris[c.b], c.a]]) {
        for (const i of vs) {
          const t = tris[i]; if (t.v.includes(other)) continue;
          const before = triNormal(P[t.v[0]], P[t.v[1]], P[t.v[2]]), moved = t.v.map(v => (v === c.a || v === c.b ? c.pos : P[v])), after = triNormal(...moved);
          if (Math.hypot(...after) < 1e-12 || dot(norm(before), norm(after)) < 0.2) { ok = false; break; }
        }
        if (!ok) break;
      }
      if (!ok) continue;
      P[c.a] = c.pos; for (let k = 0; k < 10; k++) Q[c.a][k] += Q[c.b][k];
      for (const i of [...vertTris[c.b]]) {
        const t = tris[i]; t.v = t.v.map(v => (v === c.b ? c.a : v));
        if (new Set(t.v).size < 3) { t.dead = true; count--; for (const v of t.v) vertTris[v].delete(i); } else vertTris[c.a].add(i);
      }
      vertTris[c.b].clear(); alive[c.b] = false; done = true; break;
    }
    if (!done) break;
  }
  return finishSimplify(m, tris, P, made, next, count < tris.length);
}

function finishSimplify(m, tris, P, made, next, changed) {
  if (!changed) return {mesh: m, made: {}};
  const live = tris.filter(t => !t.dead), used = [...new Set(live.flatMap(t => t.v))].sort((x, y) => x - y), map = new Map(used.map((v, i) => [v, i])), v = [];
  for (const i of used) v.push(...P[i]);
  const f = live.map(t => ({id: t.id, v: t.v.map(x => map.get(x))})), keep = {};
  for (const t of live) if (made[t.id] !== undefined) keep[t.id] = made[t.id];
  return {mesh: cleanMesh({v, f, next}), made: keep};
}

/* ---------- Cut with a plane (knife) ---------- */
/**
 * A cut with a plane (bisect): the plane `normal . p = at` (normal: 0, 1 or 2 for the mesh's own x, y or z, or a vector) goes through the faces and splits every one it crosses along it. New vertices come
 * on the edges it crosses; a face next to such an edge that the plane does not split (one not in `faces`, or one it only touches) gets the vertex as a corner too, so nothing cracks open. A face is split when
 * the plane passes through exactly two of its corners, not next to each other (the new ones included); a face that is touched along an edge or lies in the plane is left alone. faces: only those faces are split
 * (null: all). -> {mesh, made, verts}: made gives the second half of a split face the material of the first; verts are the new vertices and the corners of the split faces that lie on the plane (the cut line).
 * The same mesh comes back when nothing was cut.
 */
export function cutWithPlane(m, normal, at0, {faces = null} = {}) {
  const nrm = Array.isArray(normal) ? norm(normal) : [0, 1, 2].map(i => (i === normal ? 1 : 0)), EPS = 1e-4;
  if (!dot(nrm, nrm) || !m.f.length) return {mesh: m, made: {}, verts: []};
  const n = m.v.length / 3, dist = Array.from({length: n}, (_, i) => dot(nrm, at(m, i)) - at0), want = faces ? new Set(faces) : null;
  const cutAt = new Map();   // (undirected edge -> the vertex on it)
  const cross = (a, b) => (dist[a] > EPS && dist[b] < -EPS) || (dist[a] < -EPS && dist[b] > EPS);
  const out = copy(m), crossing = [];
  for (const f of m.f) {
    if (want && !want.has(f.id)) continue;
    f.v.forEach((a, k) => { const b = f.v[(k + 1) % f.v.length], key = ekey(a, b); if (cross(a, b) && !cutAt.has(key)) { cutAt.set(key, -1); crossing.push([a, b, key]); } });
  }
  if (!crossing.length && !m.f.some(f => (!want || want.has(f.id)) && f.v.filter(v => Math.abs(dist[v]) <= EPS).length === 2 && f.v.some(v => dist[v] > EPS) && f.v.some(v => dist[v] < -EPS))) return {mesh: m, made: {}, verts: []};
  if (!room(m, crossing.length, crossing.length)) return {mesh: m, made: {}, verts: []};
  const total = dist.slice();
  for (const [a, b, key] of crossing) {
    const t = dist[a] / (dist[a] - dist[b]), p = add(at(m, a), mul(sub(at(m, b), at(m, a)), t));
    out.v.push(...p); const id = out.v.length / 3 - 1; cutAt.set(key, id); total[id] = 0;
  }
  const made = {}, verts = new Set(crossing.map(([, , key]) => cutAt.get(key))), faces2 = [];
  let split = false;
  for (const f of out.f) {
    const ring = [];
    f.v.forEach((a, k) => { const b = f.v[(k + 1) % f.v.length]; ring.push(a); const c = cutAt.get(ekey(a, b)); if (c !== undefined && c >= 0) ring.push(c); });
    const onPlane = ring.map((v, i) => [v, i]).filter(([v]) => Math.abs(total[v]) <= EPS), isTarget = !want || want.has(f.id);
    if (isTarget && onPlane.length === 2 && ((onPlane[1][1] - onPlane[0][1]) % ring.length + ring.length) % ring.length > 1 && ((onPlane[0][1] - onPlane[1][1]) % ring.length + ring.length) % ring.length > 1) {
      const [i, j] = [onPlane[0][1], onPlane[1][1]], A = ring.slice(i, j + 1), B = [...ring.slice(j), ...ring.slice(0, i + 1)], id = out.next++;
      faces2.push({id: f.id, v: A}, {id, v: B}); made[id] = f.id; split = true; for (const [v] of onPlane) verts.add(v);
    } else faces2.push({id: f.id, v: ring});
  }
  if (!split && !crossing.length) return {mesh: m, made: {}, verts: []};
  out.f = faces2;
  return {mesh: cleanMesh(out), made, verts: [...verts]};
}
