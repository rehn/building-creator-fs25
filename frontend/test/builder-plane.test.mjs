// A plane to make an object from (Lars, 2026-12-19): one quad lying on the ground as a mesh part, in mesh editing with its face chosen, so it can be pulled out into a box, a roof, a bench ... Pure maths plus a source check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { planeMesh, faceNormal, meshBounds } from "../src/builder/mesh.mjs";
import { sanitize, addPlane, editMesh, partFaces } from "../src/builder/model.mjs";
import { extrudeFaces, fillHoles } from "../src/builder/meshEdit.mjs";

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);
/** every edge is used by two faces, one each way (a closed mesh) */
const closed = m => { const d = new Map(); for (const f of m.f) f.v.forEach((a, k) => { const key = `${a}>${f.v[(k + 1) % f.v.length]}`; d.set(key, (d.get(key) || 0) + 1); }); return [...d.keys()].every(k => { const [a, b] = k.split(">"); return d.get(k) === 1 && d.get(`${b}>${a}`) === 1; }); };

test("planeMesh: one quad of the size, lying on y = 0 and centred, facing up", () => {
  const m = planeMesh([2, 3]), b = meshBounds(m);
  assert.equal(m.v.length / 3, 4); assert.equal(m.f.length, 1); assert.equal(m.f[0].v.length, 4);
  near(b.max[0] - b.min[0], 2, "w"); near(b.max[2] - b.min[2], 3, "d"); near(b.min[1], 0, "on the ground"); near(b.max[1], 0, "flat"); near((b.min[0] + b.max[0]) / 2, 0, "centred x"); near((b.min[2] + b.max[2]) / 2, 0, "centred z");
  near(faceNormal(m, m.f[0]).unit[1], 1, "faces up");
});

test("addPlane: a mesh part named plane01 (then plane02), 1 by 1 metre unless told, with its face chosen as face 1; it keeps a size the model can hold", () => {
  let m = addPlane(sanitize({}));
  const p = m.parts[0];
  assert.equal(p.shape, "mesh"); assert.equal(p.name, "plane01"); assert.equal(p.mesh.f.length, 1);
  near(p.w, 1, "w"); near(p.d, 1, "d"); assert.ok(p.h > 0 && p.h <= 0.011, "no height of its own");
  assert.equal(partFaces(p)[0].id, "f1");
  m = addPlane(m, {w: 2, d: 0.5, x: 3}); assert.equal(m.parts[1].name, "plane02"); near(m.parts[1].w, 2, "w"); near(m.parts[1].d, 0.5, "d"); assert.equal(m.parts[1].x, 3);
});

test("a plane is made into an object: extrude its face (an open box), fill the hole (a closed one)", () => {
  let m = addPlane(sanitize({}));
  m = editMesh(m, 1, mesh => extrudeFaces(mesh, [1], 0.8));
  const open = m.parts[0].mesh; assert.equal(open.f.length, 5); assert.ok(!closed(open));
  m = editMesh(m, 1, mesh => fillHoles(mesh));
  const solid = m.parts[0].mesh; assert.equal(solid.f.length, 6); assert.ok(closed(solid), "closed");
  near(m.parts[0].h, 0.8, "0.8 high");
});

test("the parts menu has + Plane, which makes the plane and starts mesh editing with its face chosen", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(src, /\+ Plane/); assert.match(src, /addPlane\(/); assert.match(src, /setEdit\(\{ kind: "face" \}\); setMeshSel\(\[1\]\)/);
});
