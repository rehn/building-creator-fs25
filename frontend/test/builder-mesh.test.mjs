// Editable meshes in the modeller (Lars, 2026-12-16, "detaljverktygen"): a part of shape "mesh" has its own vertices and faces; the operations are pure.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanMesh, meshGeometry, meshFaceIds, faceNormal, meshBounds, cubeMesh } from "../src/builder/mesh.mjs";
import { moveVertices, extrudeFaces, insetFaces, deleteFaces, subdivideFaces, flipFaces, mergeVertices } from "../src/builder/meshEdit.mjs";

const cube = () => cubeMesh([2, 2, 2]);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);
const topOf = m => m.f.find(f => faceNormal(m, f).unit[1] > 0.99).id;

test("a cube mesh: 8 vertices, 6 quads facing outwards, standing on y = 0 and centred in x and z", () => {
  const m = cube();
  assert.equal(m.v.length, 24); assert.equal(m.f.length, 6);
  for (const f of m.f) { const n = faceNormal(m, f); assert.equal(f.v.length, 4); assert.ok(n.unit.some(c => Math.abs(c) > 0.99)); }
  const b = meshBounds(m);
  assert.deepEqual([b.min, b.max], [[-1, 0, -1], [1, 2, 1]]);
  const out = m.f.every(f => { const c = f.v.reduce((s, i) => s.map((x, k) => x + m.v[i * 3 + k] / 4), [0, 0, 0]), n = faceNormal(m, f).unit; return n.reduce((s, x, k) => s + x * (c[k] - [0, 1, 0][k]), 0) > 0; });
  assert.ok(out, "every face points away from the middle");
});

test("meshGeometry: flat shaded triangles (a vertex per corner of each face), one face id per triangle, uvs, indices in range", () => {
  const g = meshGeometry(cube());
  assert.equal(g.p.length / 3, 24); assert.equal(g.i.length / 3, 12);
  assert.equal(g.n.length, g.p.length); assert.equal(g.uv.length / 2, 24);
  assert.deepEqual(meshFaceIds(cube()).length, 12);
  assert.ok(g.i.every(i => i >= 0 && i < 24));
  assert.equal(g.n[1], g.n[4], "the corners of a face share its normal");
});

test("moveVertices moves only those vertices", () => {
  const m = moveVertices(cube(), [0], [1, 0, 0]);
  near(m.v[0], cube().v[0] + 1, "x of vertex 0"); assert.deepEqual(m.v.slice(3), cube().v.slice(3));
});

test("extrude a face: it moves out along its normal, a wall of quads joins it to the rest (closed: every edge in two faces)", () => {
  const m0 = cube(), id = topOf(m0), r = extrudeFaces(m0, [id], 0.5), m = r.mesh;
  assert.equal(m.f.length, 6 + 4);
  assert.equal(m.v.length / 3, 8 + 4);
  assert.equal(meshBounds(m).max[1], 2.5);
  const edges = new Map();
  for (const f of m.f) f.v.forEach((a, k) => { const b = f.v[(k + 1) % f.v.length], key = [a, b].sort().join("-"); edges.set(key, (edges.get(key) || 0) + 1); });
  assert.ok([...edges.values()].every(c => c === 2), "closed");
  const out = m.f.every(f => { const c = f.v.reduce((s, i) => s.map((x, k) => x + m.v[i * 3 + k] / f.v.length), [0, 0, 0]); return faceNormal(m, f).unit.reduce((s, x, k) => s + x * (c[k] - [0, 1.25, 0][k]), 0) > -1e-9; });
  assert.ok(out, "the walls face outwards");
  assert.equal(Object.keys(r.made).length, 4, "the new walls take their material from the face they come from");
  assert.ok(Object.values(r.made).every(v => v === id));
});

test("extrude a negative distance digs into the part; the walls then face the hole", () => {
  const m0 = cube(), id = topOf(m0), m = extrudeFaces(m0, [id], -0.5).mesh;
  assert.equal(meshBounds(m).max[1], 2);
  const walls = m.f.filter(f => !m0.f.some(o => o.id === f.id));
  assert.equal(walls.length, 4);
  for (const w of walls) { const n = faceNormal(m, w).unit; assert.ok(Math.abs(n[1]) < 1e-9); const c = w.v.reduce((s, i) => s.map((x, k) => x + m.v[i * 3 + k] / 4), [0, 0, 0]); assert.ok(n[0] * (0 - c[0]) + n[2] * (0 - c[2]) > 0, "towards the middle of the hole"); }
});

test("inset a face: a smaller face inside it and a ring of quads; the face keeps its id", () => {
  const m0 = cube(), id = topOf(m0), r = insetFaces(m0, [id], 0.25), m = r.mesh;
  assert.equal(m.f.length, 6 + 4); assert.equal(m.v.length / 3, 8 + 4);
  const f = m.f.find(x => x.id === id), b = f.v.map(i => m.v.slice(i * 3, i * 3 + 3));
  for (const p of b) { near(p[1], 2, "stays in the plane"); assert.ok(Math.abs(Math.abs(p[0]) - 0.75) < 1e-9 && Math.abs(Math.abs(p[2]) - 0.75) < 1e-9, `inside by 0.25 on every side: ${p}`); }
  assert.equal(Object.keys(r.made).length, 4);
});

test("delete faces: the faces and the vertices nothing uses any more are gone, ids stay", () => {
  const m0 = cube(), id = topOf(m0), m = deleteFaces(m0, [id]);
  assert.equal(m.f.length, 5); assert.equal(m.v.length / 3, 8);
  assert.equal(deleteFaces(m0, m0.f.map(f => f.id)).f.length, 0);
  const m2 = deleteFaces(m0, m0.f.filter(f => f.id !== m0.f[0].id).map(f => f.id));
  assert.equal(m2.v.length / 3, 4, "the vertices only the deleted faces used are gone");
  assert.ok(m2.f[0].v.every(i => i < 4));
});

test("subdivide: a quad becomes four quads round a new middle vertex, edge middles shared with the neighbours", () => {
  const m0 = cube(), id = topOf(m0), r = subdivideFaces(m0, [id]), m = r.mesh;
  assert.equal(m.f.length, 6 - 1 + 4); assert.equal(m.v.length / 3, 8 + 4 + 1);
  assert.ok(m.f.some(f => f.id === id), "one piece keeps the id");
  const all = subdivideFaces(m0, m0.f.map(f => f.id)).mesh;
  assert.equal(all.f.length, 24); assert.equal(all.v.length / 3, 8 + 12 + 6);
});

test("flip: the winding and so the normal of the faces is reversed", () => {
  const m0 = cube(), id = topOf(m0), m = flipFaces(m0, [id]);
  assert.equal(faceNormal(m, m.f.find(f => f.id === id)).unit[1], -1);
});

test("merge vertices that are closer than a distance (a weld after an extrude): faces that collapse to a line are dropped", () => {
  const m0 = cube(), r = extrudeFaces(m0, [topOf(m0)], 0).mesh, m = mergeVertices(r, 0.001);
  assert.equal(m.v.length / 3, 8);
  assert.equal(m.f.length, 6, "the walls of zero height are gone");
});

test("cleanMesh: keeps a good mesh, drops faces with a bad index or fewer than 3 vertices, rounds, and limits the size", () => {
  const m = cleanMesh({v: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0.123456789, 1, 0], f: [{id: 1, v: [0, 1, 2, 3]}, {id: 2, v: [0, 1, 9]}, {id: 3, v: [0, 1]}]});
  assert.equal(m.f.length, 1); assert.equal(m.v[9], 0.123);
  assert.equal(cleanMesh(null).f.length, 0);
  assert.equal(cleanMesh({v: Array(3 * 5000).fill(0), f: []}).v.length / 3, 2000);
  assert.ok(m.next > 1, "the next free face id");
});

/* ---------- edges, loop cut, bevel (Lars, 2026-12-16) ---------- */
import { edgeId, edgeEnds, meshEdges } from "../src/builder/mesh.mjs";
import { loopCut, bevelEdges } from "../src/builder/meshEdit.mjs";

const closed = m => { const e = new Map(); for (const f of m.f) f.v.forEach((a, k) => { const key = `${a}>${f.v[(k + 1) % f.v.length]}`; e.set(key, (e.get(key) || 0) + 1); }); return [...e.entries()].every(([k, c]) => { const [a, b] = k.split(">"); return c === 1 && e.get(`${b}>${a}`) === 1; }); };
const volume = m => { let v = 0; for (const f of m.f) for (let k = 1; k < f.v.length - 1; k++) { const p = i => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]], a = p(f.v[0]), b = p(f.v[k]), c = p(f.v[k + 1]); v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return v; };

test("edge ids: a pair of vertex numbers as one number, either order, and back", () => {
  assert.equal(edgeId(3, 7), edgeId(7, 3));
  assert.deepEqual(edgeEnds(edgeId(7, 3)), [3, 7]);
});

test("meshEdges: each edge once with the faces on it (a cube has 12, each between two faces)", () => {
  const m = cube(), e = meshEdges(m);
  assert.equal(e.length, 12);
  assert.ok(e.every(x => x.faces.length === 2));
  assert.deepEqual(e.map(x => x.id), [...new Set(e.map(x => x.id))]);
});

test("loop cut: an edge of a cube cuts the ring of 4 faces round it: 4 new vertices, 4 more faces, still closed, the same volume", () => {
  const m0 = cube(), id = meshEdges(m0).find(x => { const [a, b] = edgeEnds(x.id); return Math.abs(m0.v[a * 3 + 1] - m0.v[b * 3 + 1]) > 1; }).id;   // a vertical edge: the ring runs round the sides
  const r = loopCut(m0, id, 1), m = r.mesh;
  assert.equal(m.v.length / 3, 8 + 4); assert.equal(m.f.length, 6 + 4);
  assert.ok(closed(m), "closed"); near(volume(m), volume(m0), "volume");
  assert.equal(Object.keys(r.made).length, 4);
  const ys = [...Array(m.v.length / 3)].map((_, i) => m.v[i * 3 + 1]).filter(y => y > 0 && y < 2);
  assert.equal(ys.length, 4); assert.ok(ys.every(y => Math.abs(y - 1) < 1e-9), "in the middle");
});

test("loop cut with 2 cuts splits each face of the ring in 3, evenly; the ring stops at a face that is not a quad", () => {
  const m0 = cube(), id = meshEdges(m0)[0].id, m = loopCut(m0, id, 2).mesh;
  assert.equal(m.f.length, 6 + 8); assert.ok(closed(m)); near(volume(m), volume(m0), "volume");
  const tri = { v: [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1], f: [{ id: 1, v: [0, 1, 3, 2] }, { id: 2, v: [0, 2, 4] }], next: 3 };
  const r = loopCut(tri, edgeId(0, 1), 1).mesh;
  assert.equal(r.f.length, 3, "only the quad is cut");
});

test("bevel one edge of a cube: a strip of one quad, the two end faces get a corner each; closed, a little less volume", () => {
  const m0 = cube(), id = meshEdges(m0)[0].id, r = bevelEdges(m0, [id], 0.2), m = r.mesh;
  assert.equal(m.f.length, 7); assert.equal(m.v.length / 3, 10);
  assert.ok(closed(m), "closed"); assert.ok(volume(m) < volume(m0) && volume(m) > volume(m0) - 0.2 * 0.2 / 2 * 2 - 1e-9, "a wedge of 0.2 x 0.2 / 2 x 2 m is cut off");
  assert.equal(Object.keys(r.made).length, 1);
});

test("bevel all 12 edges of a cube: the chamfered cube, 24 vertices and 26 faces (6 + 12 strips + 8 corners), closed", () => {
  const m0 = cube(), m = bevelEdges(m0, meshEdges(m0).map(x => x.id), 0.2).mesh;
  assert.equal(m.v.length / 3, 24); assert.equal(m.f.length, 26); assert.ok(closed(m));
  assert.ok(volume(m) < volume(m0));
  const b = meshBounds(m); assert.deepEqual([b.min, b.max], [[-1, 0, -1], [1, 2, 1]]);
});

test("bevel the four edges round the top face: the top shrinks, a strip runs round it", () => {
  const m0 = cube(), top = m0.f.find(f => faceNormal(m0, f).unit[1] > 0.99), ids = top.v.map((a, k) => edgeId(a, top.v[(k + 1) % 4])), m = bevelEdges(m0, ids, 0.25).mesh;
  assert.ok(closed(m));
  assert.equal(m.f.length, 6 + 4, "four strips that meet at the corners, no gap to fill");
  const t = m.f.find(f => faceNormal(m, f).unit[1] > 0.99), xs = t.v.map(i => m.v[i * 3]);
  assert.ok(Math.max(...xs) - Math.min(...xs) < 2 - 0.4, "the top is smaller");
});

test("bevel ignores an edge that is not between two faces, and a width too big is held back", () => {
  const open = { v: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], f: [{ id: 1, v: [0, 1, 2, 3] }], next: 2 };
  assert.equal(bevelEdges(open, [edgeId(0, 1)], 0.2).mesh.f.length, 1);
  const m = bevelEdges(cube(), meshEdges(cube()).map(x => x.id), 50).mesh;
  assert.ok(closed(m));
});

/* ---------- a rounded bevel and sliding a loop cut (Lars, 2026-12-16) ---------- */
import { slideEdges } from "../src/builder/meshEdit.mjs";

test("a rounded bevel: the strip is `segments` quads, the profile bulges out towards the old edge, still closed", () => {
  const m0 = cube(), id = meshEdges(m0)[0].id, flat = bevelEdges(m0, [id], 0.4, 1).mesh, round = bevelEdges(m0, [id], 0.4, 4).mesh;
  assert.equal(round.f.length, flat.f.length + 3 + 2, "three more quads in the strip, and a small cap at each end where the curve leaves the straight edge of the end face");
  assert.ok(closed(round), "closed");
  assert.ok(volume(round) > volume(flat) && volume(round) < volume(m0), "between the chamfer and the sharp edge");
  const all = bevelEdges(m0, meshEdges(m0).map(x => x.id), 0.3, 3).mesh;
  assert.ok(closed(all), "all edges, closed");
  const b = meshBounds(all); assert.deepEqual([b.min, b.max], [[-1, 0, -1], [1, 2, 1]]);
  assert.ok(volume(all) < volume(m0) && volume(all) > volume(bevelEdges(m0, meshEdges(m0).map(x => x.id), 0.3, 1).mesh));
});

test("a rounded bevel along the top rim: closed, and the strips meet at the corners", () => {
  const m0 = cube(), top = m0.f.find(f => faceNormal(m0, f).unit[1] > 0.99), ids = top.v.map((a, k) => edgeId(a, top.v[(k + 1) % 4])), m = bevelEdges(m0, ids, 0.3, 3).mesh;
  assert.ok(closed(m));
});

test("loopCut tells which edges it made (the new loop), so they can be slid", () => {
  const m0 = cube(), id = meshEdges(m0)[0].id, r = loopCut(m0, id, 1);
  assert.equal(r.loop.length, 4);
  const have = new Set(meshEdges(r.mesh).map(e => e.id));
  assert.ok(r.loop.every(e => have.has(e)));
  assert.equal(loopCut(m0, id, 2).loop.length, 8);
});

test("slide the loop: its vertices move along the edges across it, all the same way, the volume stays and the mesh stays closed", () => {
  const m0 = cube(), vertical = meshEdges(m0).find(x => { const [a, b] = edgeEnds(x.id); return Math.abs(m0.v[a * 3 + 1] - m0.v[b * 3 + 1]) > 1; }).id;
  const cut = loopCut(m0, vertical, 1), moved = slideEdges(cut.mesh, cut.loop, 0.3), ys = loop => [...new Set(loop.flatMap(edgeEnds))].map(i => moved.v[i * 3 + 1]);
  const y = ys(cut.loop);
  assert.ok(y.every(v => Math.abs(v - y[0]) < 1e-9) && Math.abs(Math.abs(y[0] - 1) - 0.3) < 1e-9, `all at the same height, 0.3 from the middle: ${y}`);
  assert.ok(closed(moved)); near(volume(moved), volume(m0), "volume");
  const back = slideEdges(moved, cut.loop, -0.3);
  assert.deepEqual(back.v.map(v => Math.round(v * 1000) / 1000), cut.mesh.v.map(v => Math.round(v * 1000) / 1000), "the other way brings it back");
  const far = slideEdges(cut.mesh, cut.loop, 50), y2 = ys2(far);
  function ys2(mm) { return [...new Set(cut.loop.flatMap(edgeEnds))].map(i => mm.v[i * 3 + 1]); }
  assert.ok(y2.every(v => v >= 0 && v <= 2), "held inside the edge it slides along");
});

/* ---------- bevel on vertices and a direction to drag a loop cut in (Lars, 2026-12-16) ---------- */
import { bevelVertices, slideDirection } from "../src/builder/meshEdit.mjs";

test("bevel one vertex of a cube: its corner is cut off by a triangle: 3 new vertices instead of 1, one more face, closed, a w^3/6 corner gone", () => {
  const m0 = cube(), r = bevelVertices(m0, [0], 0.5), m = r.mesh;
  assert.equal(m.v.length / 3, 8 - 1 + 3); assert.equal(m.f.length, 7);
  assert.ok(closed(m), "closed");
  near(volume(m0) - volume(m), 0.5 ** 3 / 6, "the corner that was cut off");
  assert.equal(Object.keys(r.made).length, 1);
  assert.equal(m.f.filter(f => f.v.length === 3).length, 1);
});

test("bevel all 8 vertices: 24 vertices, 14 faces (6 octagons and 8 triangles), closed", () => {
  const m0 = cube(), m = bevelVertices(m0, [...Array(8).keys()], 0.4).mesh;
  assert.equal(m.v.length / 3, 24); assert.equal(m.f.length, 14); assert.ok(closed(m));
  assert.equal(m.f.filter(f => f.v.length === 8).length, 6);
});

test("bevel vertices ignores a vertex that is not there, and holds the width back to under half of the edges", () => {
  assert.equal(bevelVertices(cube(), [99], 0.3).mesh.f.length, 6);
  assert.equal(bevelVertices(cube(), [], 0.3).mesh.f.length, 6);
  assert.ok(closed(bevelVertices(cube(), [...Array(8).keys()], 50).mesh));
});

test("slideDirection: the way a loop slides (its average direction): along y for the loop cut round the sides of a cube, null when there is nothing to slide", () => {
  const m0 = cube(), vertical = meshEdges(m0).find(x => { const [a, b] = edgeEnds(x.id); return Math.abs(m0.v[a * 3 + 1] - m0.v[b * 3 + 1]) > 1; }).id, cut = loopCut(m0, vertical, 1);
  const d = slideDirection(cut.mesh, cut.loop);
  assert.ok(Math.abs(Math.abs(d[1]) - 1) < 1e-9 && Math.abs(d[0]) < 1e-9 && Math.abs(d[2]) < 1e-9, `along y: ${d}`);
  const moved = slideEdges(cut.mesh, cut.loop, 0.2 * Math.sign(d[1]));
  assert.ok(Math.abs(moved.v[[...new Set(cut.loop.flatMap(edgeEnds))][0] * 3 + 1] - 1) > 0.19, "the positive direction is the way a positive slide goes (up when d[1] > 0)");
  assert.equal(slideDirection(m0, []), null);
});

test("any shape becomes a mesh of polygons: a cylinder is 8 quads and two 8-sided ends, a box 6 quads, a ball quads and triangles at the poles; a big cap stays triangles", async () => {
  const { toMeshPart, addPart, sanitize, SHAPES } = await import("../src/builder/model.mjs");
  const make = extra => toMeshPart(addPart(sanitize({}), extra), 1).parts[0].mesh;
  const cyl = make({shape: "cylinder", r: 1, h: 2, seg: 8});
  assert.deepEqual([cyl.f.length, cyl.f.filter(f => f.v.length === 4).length, cyl.f.filter(f => f.v.length === 8).length], [10, 8, 2]);
  assert.ok(closed(cyl), "closed"); assert.ok(volume(cyl) > 0);
  const cone = make({shape: "cone", r: 1, h: 2, seg: 8});
  assert.equal(cone.f.filter(f => f.v.length === 8).length, 1, "the base is one polygon");
  assert.ok(closed(cone));
  const big = make({shape: "cylinder", r: 1, h: 2, seg: 48});
  assert.equal(big.f.filter(f => f.v.length === 3).length, 96, "48 sides is more than a face may have: the ends stay fans of triangles");
  assert.ok(SHAPES.includes("sphere")); assert.ok(closed(make({shape: "sphere", r: 1, seg: 8})));
  assert.ok(closed(make({shape: "pipe", r: 1, t: 0.2, h: 2, seg: 8})));
});

/* ---------- a face from chosen vertices ---------- */
import { faceFromVertices } from "../src/builder/meshEdit.mjs";

test("make a face from vertices: the hole left by a deleted face is closed again, whatever order the vertices were chosen in, with the normal pointing out", () => {
  const m0 = cube(), id = topOf(m0), top = m0.f.find(f => f.id === id), open = deleteFaces(m0, [id]);
  const verts = [...top.v], scrambled = [verts[2], verts[0], verts[3], verts[1]];
  const idx = scrambled.map(v => { const p = m0.v.slice(v * 3, v * 3 + 3); for (let i = 0; i < open.v.length / 3; i++) if (open.v[i * 3] === p[0] && open.v[i * 3 + 1] === p[1] && open.v[i * 3 + 2] === p[2]) return i; });
  const r = faceFromVertices(open, idx), m = r.mesh;
  assert.equal(m.f.length, 6); assert.ok(closed(m), "closed again"); near(volume(m), volume(m0), "the same volume (so the face points out)");
  assert.equal(Object.keys(r.made).length, 1);
});

test("make a face: a triangle from three vertices, nothing from fewer than three, from the same corners as a face already there, or from points in a line", () => {
  const m0 = cube();
  const tri = faceFromVertices(m0, [0, 1, 2]);
  assert.equal(tri.mesh.f.length, 7); assert.equal(tri.mesh.f[6].v.length, 3);
  assert.equal(faceFromVertices(m0, [0, 1]).mesh.f.length, 6);
  assert.equal(faceFromVertices(m0, m0.f[0].v).mesh.f.length, 6, "there is a face there already");
  const line = { v: [0, 0, 0, 1, 0, 0, 2, 0, 0], f: [], next: 1 };
  assert.equal(faceFromVertices(line, [0, 1, 2]).mesh.f.length, 0);
  assert.equal(faceFromVertices(m0, [0, 0, 1, 2]).mesh.f.at(-1).v.length, 3, "a vertex chosen twice counts once");
});
