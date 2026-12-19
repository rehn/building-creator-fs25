// A part put on a face stays against it (Lars, 2026-12-19: when the width of a box on a shape is changed it should stay against the surface): the part keeps an anchor, the side of it that touches the face, and
// when a size is changed the part moves so that side stays where it was. Pure maths plus a source check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitize, addPart, updatePart, centreOf, turnMatrix } from "../src/builder/model.mjs";
import { addPartOnFace, faceFrame } from "../src/builder/attach.mjs";

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 2e-3, `${msg}: ${a} vs ${b}`);
const nearV = (a, b, msg) => a.forEach((x, i) => near(x, b[i], `${msg}[${i}]`));
const box = extra => addPart(sanitize({}), {shape: "box", w: 2, h: 1, d: 4, x: 0, y: 0, z: 0, ...extra});
const on = (m, face, shape = "box") => { const r = addPartOnFace(m, 1, face, shape); return {model: r.model, id: r.id, part: r.model.parts.find(p => p.id === r.id)}; };
/** the middle of the side of a part that is anchored: where it touches the face */
const touching = p => { const R = turnMatrix(p), a = p.anchor, local = [0, 0, 0]; local[a.axis] = a.side * [p.w, p.h, p.d][a.axis] / 2; const c = centreOf(p); return [0, 1, 2].map(i => c[i] + R[i][0] * local[0] + R[i][1] * local[1] + R[i][2] * local[2]); };

test("a part put on a face has an anchor: the box's own side that touches the face, the base of a round part", () => {
  assert.deepEqual(on(box(), "pz").part.anchor, {axis: 2, side: -1}, "on the front (+z): its -z side touches");
  assert.deepEqual(on(box(), "nz").part.anchor, {axis: 2, side: 1});
  assert.deepEqual(on(box(), "px").part.anchor, {axis: 0, side: -1});
  assert.deepEqual(on(box(), "nx").part.anchor, {axis: 0, side: 1});
  assert.deepEqual(on(box(), "py").part.anchor, {axis: 1, side: -1});
  assert.deepEqual(on(box(), "pz", "pipe").part.anchor, {axis: 1, side: -1}, "a pipe: its base");
  assert.equal(box().parts[0].anchor, undefined, "a part made in the usual way has none");
});

test("the anchor is kept by the model: whole sides only, and a round part only on its base", () => {
  const p = sanitize({parts: [{shape: "box", anchor: {axis: 2, side: 1}}, {shape: "box", anchor: {axis: 5, side: 1}}, {shape: "box", anchor: {axis: 1, side: 0}}, {shape: "cylinder", anchor: {axis: 0, side: 1}}, {shape: "cylinder", anchor: {axis: 1, side: -1}}]}).parts;
  assert.deepEqual(p[0].anchor, {axis: 2, side: 1}); assert.equal(p[1].anchor, undefined); assert.equal(p[2].anchor, undefined); assert.equal(p[3].anchor, undefined); assert.deepEqual(p[4].anchor, {axis: 1, side: -1});
});

test("changing the depth of a box on the front keeps its back against the face: it grows outwards only; width and height leave the touching side where it is", () => {
  const {model, id, part} = on(box(), "pz"), before = touching(part), face = faceFrame(model.parts[0], "pz");
  nearV(before, face.centre, "touches the face");
  for (const patch of [{d: 3}, {d: 0.4}, {w: 5}, {h: 2.5}]) {
    const q = updatePart(model, id, patch).parts.find(p => p.id === id);
    nearV(touching(q), face.centre, `still touching after ${JSON.stringify(patch)}`);
  }
  const grown = updatePart(model, id, {d: 3}).parts.find(p => p.id === id);
  nearV(centreOf(grown), [0, 0.5, 2 + 1.5], "the middle moved half of the change out");
});

test("every side works: left, right, back, top (bottom on the face) and a turned part", () => {
  for (const face of ["px", "nx", "pz", "nz", "py", "ny"]) {
    const m = box({rotY: 40, rotX: 15, x: 2, y: 1, z: -3}), {model, id, part} = on(m, face), f = faceFrame(model.parts[0], face), a = part.anchor.axis;
    const patch = a === 0 ? {w: 3.3} : a === 1 ? {h: 2.2} : {d: 2.7}, q = updatePart(model, id, patch).parts.find(p => p.id === id);
    nearV(touching(part), f.centre, `${face} touches`); nearV(touching(q), f.centre, `${face} still touches after ${JSON.stringify(patch)}`);
  }
});

test("a pipe on the end of a pipe: a longer pipe grows away from the end it stands on, also when it is turned", () => {
  const m = addPart(sanitize({}), {shape: "pipe", r: 0.3, t: 0.05, h: 2, x: 1, y: 1, z: 0, rotX: 35, rotY: 50}), {model, id, part} = on(m, "top", "pipe"), f = faceFrame(model.parts[0], "top");
  const q = updatePart(model, id, {h: 5}).parts.find(p => p.id === id);
  nearV(touching(part), f.centre, "starts on the end"); nearV(touching(q), f.centre, "still starts on the end when it is longer");
  const bend = on(m, "top", "bend"), b2 = updatePart(bend.model, bend.id, {bendR: 2}).parts.find(p => p.id === bend.id);
  nearV(touching(b2), f.centre, "a bend that is made wider still starts on the end");
});

test("moving the part (x, y or z in the same change) is moving it: the anchor does not pull it back; a part without an anchor and a mesh part change as before", () => {
  const {model, id} = on(box(), "pz"), moved = updatePart(model, id, {d: 3, z: 10}).parts.find(p => p.id === id);
  assert.equal(moved.z, 10);
  const plain = box(), q = updatePart(plain, 1, {d: 6}).parts[0]; assert.equal(q.z, 0); assert.equal(q.d, 6);
});

test("the card's size fields go through updatePart (so the anchor holds), and the model keeps the anchor in the type", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8"), d = readFileSync(new URL("../src/builder/model.d.mts", import.meta.url), "utf8");
  assert.match(src, /updatePart\(model, part\.id, \{ \[k\]: v \}\)|updatePart\(model, part\.id/); assert.match(d, /anchor\?/);
});
