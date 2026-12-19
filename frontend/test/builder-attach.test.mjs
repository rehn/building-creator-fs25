// A part on a face (Lars, 2026-12-19: the next pipe on the end of a pipe): a new part standing on a flat face of another, its base in the middle of that face and pointing straight out of it, with the size of the
// pipe (or of the face) it grows from. Pure maths plus a source check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitize, addPart, centreOf, turnMatrix } from "../src/builder/model.mjs";
import { faceFrame, addPartOnFace, eulerForUp } from "../src/builder/attach.mjs";

const near = (a, b, msg, tol = 2e-3) => assert.ok(Math.abs(a - b) < tol, `${msg}: ${a} vs ${b}`);
const nearV = (a, b, msg) => a.forEach((x, i) => near(x, b[i], `${msg}[${i}]`));
const up = p => { const R = turnMatrix(p); return [R[0][1], R[1][1], R[2][1]]; };   // (where the part's own up goes)
const pipe = extra => addPart(sanitize({}), {shape: "pipe", r: 0.3, t: 0.05, h: 2, x: 1, y: 0, z: 0, ...extra});

test("eulerForUp: angles that turn the part's up to the direction (rotZ 0), also straight up, straight down and sideways", () => {
  for (const n of [[0, 1, 0], [0, -1, 0], [1, 0, 0], [0, 0, 1], [-1, 0, 0], [0.6, 0.64, -0.48], [-0.3, -0.5, 0.81]]) {
    const len = Math.hypot(...n), d = n.map(v => v / len), e = eulerForUp(d), p = sanitize({parts: [{shape: "box", ...e}]}).parts[0];
    nearV(up(p), d, `up for ${d}`);
  }
});

test("faceFrame: the middle and the outward direction of a flat face, in the prop (turned parts too); null for a curved face", () => {
  let m = pipe();
  const top = faceFrame(m.parts[0], "top"), bottom = faceFrame(m.parts[0], "bottom");
  nearV(top.centre, [1, 2, 0], "top centre"); nearV(top.normal, [0, 1, 0], "top normal"); nearV(bottom.centre, [1, 0, 0], "bottom centre"); nearV(bottom.normal, [0, -1, 0], "bottom normal");
  assert.equal(faceFrame(m.parts[0], "outer"), null); assert.equal(faceFrame(m.parts[0], "nonsense"), null);
  m = pipe({rotZ: 90});   // (lying along -x: its top end is turned to the side)
  const t = faceFrame(m.parts[0], "top");
  near(Math.abs(t.normal[0]), 1, "along x"); near(Math.hypot(t.normal[1], t.normal[2]), 0, "no other way");
  const c = centreOf(m.parts[0]);
  nearV(t.centre, c.map((v, i) => v + t.normal[i] * 1), "one metre (half the height) from the middle of the part");
  const box = addPart(sanitize({}), {shape: "box", w: 2, h: 1, d: 4, x: 0, y: 0, z: 0});
  nearV(faceFrame(box.parts[0], "pz").centre, [0, 0.5, 2], "front of a box"); nearV(faceFrame(box.parts[0], "py").normal, [0, 1, 0], "top of a box");
});

test("a pipe on the end of a pipe: the same pipe size, starting at the middle of the end and going on the same way", () => {
  const m = pipe(), r = addPartOnFace(m, 1, "top", "pipe"), n = r.model.parts.find(p => p.id === r.id);
  assert.equal(r.model.parts.length, 2); assert.equal(n.shape, "pipe"); assert.equal(n.r, 0.3); assert.equal(n.t, 0.05); assert.equal(n.h, 2); assert.equal(n.seg, m.parts[0].seg);
  nearV(n.x === undefined ? [] : [n.x, n.y, n.z], [1, 2, 0], "its base is on the end of the first pipe");
  nearV(up(n), [0, 1, 0], "going on up");
  // and from the bottom end, going down
  const d = addPartOnFace(m, 1, "bottom", "pipe"), q = d.model.parts.find(p => p.id === d.id);
  nearV(up(q), [0, -1, 0], "going down"); nearV(centreOf(q), [1, -1, 0], "its middle one metre under the first pipe");
});

test("on a turned pipe the new one goes on along it, base on the end", () => {
  const m = pipe({rotX: 35, rotY: 50, y: 1}), top = faceFrame(m.parts[0], "top"), r = addPartOnFace(m, 1, "top", "pipe"), n = r.model.parts.find(p => p.id === r.id);
  nearV(up(n), top.normal, "the same way");
  const base = centreOf(n).map((v, i) => v - up(n)[i] * n.h / 2);
  nearV(base, top.centre, "starting at the middle of the end");
});

test("a bent pipe after a pipe has the pipe's radius and wall; a bend's end takes a pipe; a box face takes a pipe as wide as the face is; a group is kept; no shape or face, nothing", () => {
  let m = pipe(); m = sanitize({...m, groups: [{id: 1, name: "line"}], parts: [{...m.parts[0], group: 1}]});
  const b = addPartOnFace(m, 1, "top", "bend"), bend = b.model.parts.find(p => p.id === b.id);
  assert.equal(bend.shape, "bend"); assert.equal(bend.r, 0.3); assert.equal(bend.t, 0.05); assert.equal(bend.group, 1);
  const bendEnd = addPartOnFace(b.model, bend.id, "end", "pipe"), after = bendEnd.model.parts.find(p => p.id === bendEnd.id);
  assert.equal(after.shape, "pipe"); assert.equal(after.r, 0.3);
  const box = addPart(sanitize({}), {shape: "box", w: 2, h: 1, d: 4}), on = addPartOnFace(box, 1, "pz", "pipe"), pp = on.model.parts.find(p => p.id === on.id);
  assert.equal(pp.shape, "pipe"); near(pp.r, 0.5, "half the shorter side of the face (2 by 1)");
  const same = [addPartOnFace(m, 1, "outer", "pipe"), addPartOnFace(m, 1, "top", "mesh"), addPartOnFace(m, 9, "top", "pipe")];
  for (const x of same) { assert.equal(x.id, null); assert.equal(x.model.parts.length, 1); }
});

test("a ball can stand on a face too: its base (the bottom of the ball) on the middle of the face", () => {
  const m = pipe(), r = addPartOnFace(m, 1, "top", "sphere"), n = r.model.parts.find(p => p.id === r.id);
  assert.equal(n.shape, "sphere"); near(n.r, 0.3, "the radius of the pipe");
  const base = centreOf(n).map((v, i) => v - up(n)[i] * n.h / 2);
  nearV(base, [1, 2, 0], "its bottom on the end of the pipe");
});

test("the + Box, + Cylinder ... buttons put the new part on the chosen flat face; there is no separate button for it in the Faces card", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(src, /const add = \(shape: Part\["shape"\]\) => \{\s*if \(part && face && faceFrame\(part, face\)\)/);
  assert.match(src, /addPartOnFace\(model, part\.id, face, shape\)/);
  assert.doesNotMatch(src, /Put on this face/); assert.doesNotMatch(src, /attachShape/);
});

const boxOf = (m, r) => m.parts.find(p => p.id === r.id), axesOf = p => { const R = turnMatrix(p); return [0, 1, 2].map(i => [R[0][i], R[1][i], R[2][i]]); };

test("a box on a face of a box keeps the box's axes: w, h and d are along the shape's x, y and z, the size across the face is the face's, 1 metre out", () => {
  const src = addPart(sanitize({}), {shape: "box", w: 2, h: 1, d: 4, x: 0, y: 0, z: 0});
  const rf = addPartOnFace(src, 1, "pz", "box"), front = boxOf(rf.model, rf);
  assert.deepEqual([front.rotX, front.rotY, front.rotZ], [0, 0, 0]); assert.deepEqual([front.w, front.h, front.d], [2, 1, 1]);
  nearV(centreOf(front), [0, 0.5, 2.5], "its middle half a metre out of the front");
  const r2 = addPartOnFace(src, 1, "py", "box"), top = boxOf(r2.model, r2);
  assert.deepEqual([top.w, top.h, top.d], [2, 1, 4]); nearV(centreOf(top), [0, 1.5, 0], "on top"); assert.deepEqual([top.rotX, top.rotY, top.rotZ], [0, 0, 0]);
  const r3 = addPartOnFace(src, 1, "nx", "box"), left = boxOf(r3.model, r3);
  assert.deepEqual([left.w, left.h, left.d], [1, 1, 4]); nearV(centreOf(left), [-1.5, 0.5, 0], "on the left");
});

test("a turned box: the new box is turned the same, so its width is still along the shape's x", () => {
  const src = addPart(sanitize({}), {shape: "box", w: 2, h: 1, d: 4, x: 3, y: 1, z: -2, rotY: 90, rotX: 20});
  const r = addPartOnFace(src, 1, "pz", "box"), n = boxOf(r.model, r), frame = faceFrame(src.parts[0], "pz");
  assert.deepEqual([n.rotX, n.rotY, n.rotZ], [20, 90, 0]); assert.deepEqual([n.w, n.h, n.d], [2, 1, 1]);
  const a = axesOf(src.parts[0]), b = axesOf(n);
  for (let i = 0; i < 3; i++) nearV(b[i], a[i], `axis ${i}`);
  nearV(centreOf(n), frame.centre.map((v, i) => v + frame.normal[i] * 0.5), "half a metre out of the face");
});

test("a box on the end of a pipe: as wide as the pipe in the pipe's x and z, 1 metre along its axis (h), turned as the pipe is", () => {
  const m = pipe({rotX: 30}), r = addPartOnFace(m, 1, "top", "box"), n = boxOf(r.model, r);
  assert.deepEqual([n.w, n.h, n.d], [0.6, 1, 0.6]); assert.equal(n.rotX, 30);
  const face = faceFrame(m.parts[0], "top");
  nearV(centreOf(n), face.centre.map((v, i) => v + face.normal[i] * 0.5), "on the end");
});

test("a box on a slanted face (not across an axis of the part) still stands out of the face: h along the normal", () => {
  const mesh = {v: [-1, 0, -1, 1, 0, -1, 1, 1, 1, -1, 1, 1], f: [{id: 1, v: [0, 3, 2, 1]}], next: 2};   // (one quad tipped 45 degrees)
  const m = addPart(sanitize({}), {shape: "mesh", mesh}), r = addPartOnFace(m, 1, "f1", "box"), n = boxOf(r.model, r), frame = faceFrame(m.parts[0], "f1");
  nearV(up(n), frame.normal, "up along the normal"); assert.ok(n.w > 0 && n.d > 0);
});
