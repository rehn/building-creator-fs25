// UV editing of a face: a move, a scale (a negative one mirrors), a free turn of the texture on a face (part.faceUv), applied on top of the automatic uvs. Pure, no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, partUv, partMesh, faceOfTriangle, setFaceUv, faceUvIsland, transformUv, toMeshPart, editMesh } from "../src/builder/model.mjs";
import { extrudeFaces } from "../src/builder/meshEdit.mjs";
import { atlasLayout, partAtlasUv } from "../src/builder/atlas.mjs";

const T = "aaa111";
const base = extra => ({shape: "box", w: 2, h: 1, d: 1, color: "#336699", ...extra});
const textured = (faceUv, extra) => sanitize({materials: [{id: 1, color: "#cc0000", texture: {id: T, meters: 1}}], parts: [base({faces: {pz: 1, py: 1}, faceUv, ...extra})]});
/** the uvs of the vertices of a face, [[u, v], ...] */
function faceUvs(m, face) {
  const p = m.parts[0], g = partMesh(p), uv = partUv(m, p), names = faceOfTriangle(p), vs = new Set();
  names.forEach((f, t) => { if (f === face) for (let k = 0; k < 3; k++) vs.add(g.i[t * 3 + k]); });
  return [...vs].map(v => [uv[v * 2], uv[v * 2 + 1]]);
}
const min = (pts, k) => Math.min(...pts.map(p => p[k])), max = (pts, k) => Math.max(...pts.map(p => p[k]));
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ""} ${a} vs ${b}`);

test("faceUv is kept for the faces the shape has: du, dv, su, sv (not 0, at most 20 either way), rot (degrees, 0 to 360); the default is no entry", () => {
  const p = sanitize({parts: [base({faceUv: {
    pz: {du: 0.5, dv: -1, su: 2, sv: -0.5, rot: 45}, py: {du: 0, dv: 0, su: 1, sv: 1, rot: 0}, nz: {su: 99, sv: 0, rot: -90}, side: {du: 1}, px: "x", nx: {du: "x", rot: 720},
  }})]}).parts[0];
  assert.deepEqual(p.faceUv.pz, {du: 0.5, dv: -1, su: 2, sv: -0.5, rot: 45});
  assert.equal(p.faceUv.py, undefined, "the default is not kept");
  assert.deepEqual(p.faceUv.nz, {su: 20, rot: 270}, "a scale of 0 is the default, 99 is cut to 20, -90 is 270");
  assert.equal(p.faceUv.side, undefined, "a box has no side");
  assert.equal(p.faceUv.px, undefined);
  assert.equal(p.faceUv.nx, undefined, "720 turns is 0 and a bad number is the default: nothing left");
});

test("transformUv: identity, move, scale and turn about the middle of the points", () => {
  const sq = [[0, 0], [2, 0], [2, 1], [0, 1]], same = (a, b) => a.forEach((p, i) => { near(p[0], b[i][0]); near(p[1], b[i][1]); });
  same(transformUv(sq, {}), sq);
  same(transformUv(sq, {du: 1, dv: -2}), sq.map(([u, v]) => [u + 1, v - 2]));
  same(transformUv(sq, {su: 2}), [[-1, 0], [3, 0], [3, 1], [-1, 1]]);
  same(transformUv(sq, {su: -1}), [[2, 0], [0, 0], [0, 1], [2, 1]]);
  same(transformUv(sq, {rot: 90}), [[1.5, -0.5], [1.5, 1.5], [0.5, 1.5], [0.5, -0.5]]);   // (anticlockwise about (1, 0.5))
});

test("partUv: a move shifts the face's uvs, and the texture repeats so only the part after the whole repeat shows", () => {
  const a = faceUvs(textured({}), "pz"), b = faceUvs(textured({pz: {du: 0.25, dv: 0.5}}), "pz");
  near(min(a, 0), 0); near(min(a, 1), 0);
  near(min(b, 0), 0.25); near(min(b, 1), 0.5);
  near(max(b, 0) - min(b, 0), max(a, 0) - min(a, 0), "the size is the same");
});

test("partUv: uvs are shifted by whole repeats so the face starts inside the first one (a texture repeats, so nothing changes)", () => {
  const b = faceUvs(textured({pz: {du: -3.25, dv: 7.5}}), "pz");
  near(min(b, 0), 0.75); near(min(b, 1), 0.5);
});

test("partUv: a scale and a turn change the size of the face on the texture", () => {
  const a = faceUvs(textured({}), "pz"), b = faceUvs(textured({pz: {su: 2, sv: 3}}), "pz"), c = faceUvs(textured({pz: {rot: 90}}), "pz");
  near(max(b, 0) - min(b, 0), 2 * (max(a, 0) - min(a, 0))); near(max(b, 1) - min(b, 1), 3 * (max(a, 1) - min(a, 1)));
  near(max(c, 0) - min(c, 0), max(a, 1) - min(a, 1)); near(max(c, 1) - min(c, 1), max(a, 0) - min(a, 0));
});

test("partUv: a face without a texture, and the other faces, are not touched", () => {
  const m = textured({pz: {du: 0.5}}), plain = textured({});
  assert.deepEqual(faceUvs(m, "py"), faceUvs(plain, "py"));
  const colour = sanitize({materials: [{id: 1, color: "#cc0000"}], parts: [base({faces: {pz: 1}, faceUv: {pz: {du: 0.5}}})]});
  assert.deepEqual(partUv(colour, colour.parts[0]), partMesh(colour.parts[0]).uv);
});

test("setFaceUv merges a change into the face's entry, the default removes it, an unknown part changes nothing", () => {
  let m = textured({});
  m = setFaceUv(m, 1, "pz", {du: 0.5});
  m = setFaceUv(m, 1, "pz", {rot: 30});
  assert.deepEqual(m.parts[0].faceUv.pz, {du: 0.5, rot: 30});
  m = setFaceUv(setFaceUv(m, 1, "pz", {du: 0}), 1, "pz", {rot: 0});
  assert.deepEqual(m.parts[0].faceUv, {});
  assert.deepEqual(setFaceUv(m, 99, "pz", {du: 1}).parts[0].faceUv, {});
});

test("faceUvIsland: the face's triangles on the texture with the move, scale and turn left out (what the UV window draws a frame for)", () => {
  const m = textured({pz: {du: 3, rot: 90}}), i = faceUvIsland(m, m.parts[0], "pz");
  assert.equal(i.tris.length, 2);
  near(min(i.base, 0), 0); near(max(i.base, 0), 2); near(max(i.base, 1), 1);
});

test("the atlas keeps a moved, scaled and turned face inside its row (v from 0 up, within the tiles)", () => {
  const m = textured({pz: {du: 0.3, dv: -5.2, su: 1.5, rot: 33}}), L = atlasLayout(m, {width: 64}), row = L.rows.find(r => r.kind === "texture");
  const g = partMesh(m.parts[0]), uv = partAtlasUv(m, m.parts[0], L), top = 1 - row.y / L.height, bottom = 1 - (row.y + row.h) / L.height;
  const names = faceOfTriangle(m.parts[0]);
  names.forEach((f, t) => { if (f === "pz") for (let k = 0; k < 3; k++) { const v = uv[g.i[t * 3 + k] * 2 + 1]; assert.ok(v >= bottom - 1e-9 && v <= top + 1e-9, `v ${v} in ${bottom}..${top}`); } });
});

test("faceUv follows the faces of a mesh part: a made face takes the one it comes from, and turning a shape into a mesh starts again", () => {
  let m = textured({pz: {du: 0.5}});
  m = toMeshPart(m, 1);
  assert.deepEqual(m.parts[0].faceUv, {});
  const f = m.parts[0].mesh.f[0].id, name = "f" + f;
  m = setFaceUv(m, 1, name, {du: 0.25});
  const before = Object.keys(m.parts[0].faceUv).length;
  m = editMesh(m, 1, mesh => extrudeFaces(mesh, [f], 0.5));
  assert.deepEqual(m.parts[0].faceUv[name], {du: 0.25}, "the extruded face keeps its own");
  const walls = m.parts[0].mesh.f.filter(x => x.id !== f && m.parts[0].faceUv["f" + x.id]);
  assert.ok(walls.length >= 4 && before === 1, "the walls of the extrusion take the move of the face they come from");
});
