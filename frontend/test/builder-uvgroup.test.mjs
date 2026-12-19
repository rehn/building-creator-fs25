// Editing several faces together in the UV window (Lars, 2026-12-19): the chosen faces are moved, scaled and turned as one, about the middle of the group, each keeping its own place in it. Pure maths plus a source check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitize, addPart, addMaterial, setFaceMaterial, setFacesMaterial, faceUvIsland, faceUvPoints, groupUvTransform, layoutFaceUvs } from "../src/builder/model.mjs";

const T = {id: "aaa111", meters: 1};
const base = () => {
  let m = addMaterial(sanitize({}), {name: "Tex", color: "#cc0000", texture: T});
  m = addMaterial(m, {name: "Plain", color: "#00aa00"}); m = addMaterial(m, {name: "Fit", color: "#0000cc", texture: {id: "bbb222", meters: 1, fit: true}});
  m = addPart(m, {shape: "box", w: 3, h: 1, d: 2, faceUv: {pz: {du: 0.3, su: 1.5, rot: 20, c: {1: [0.1, -0.2]}}, py: {sv: -0.8}}});
  m = setFacesMaterial(m, 1, ["pz", "py", "px", "nx"], 1); m = setFacesMaterial(m, 1, ["ny"], 2);
  return setFacesMaterial(m, 1, ["nz"], 3);
};
/** the corners of a face as the window draws them */
const pts = (m, f) => { const p = m.parts[0]; return faceUvPoints(faceUvIsland(m, p, f).base, p.faceUv[f] ?? {}); };
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 2e-3, `${msg}: ${a} vs ${b}`);   // (the numbers are kept to a thousandth)

/** where a point goes when the group is moved by (du, dv), scaled by s and turned by rot degrees about c */
const moved = ([u, v], {du = 0, dv = 0, s = 1, rot = 0, centre}) => { const a = rot * Math.PI / 180, x = (u - centre[0]) * s, y = (v - centre[1]) * s; return [centre[0] + x * Math.cos(a) - y * Math.sin(a) + du, centre[1] + x * Math.sin(a) + y * Math.cos(a) + dv]; };

test("every corner of every chosen face goes where the group transform says, whatever the faces' own edits and corner offsets were", () => {
  const m = base(), faces = ["pz", "py", "px", "nx"], centre = [0.8, 0.6];
  for (const g of [{du: 0.25, dv: -0.1}, {s: 1.7}, {rot: 40}, {du: -0.3, dv: 0.2, s: 0.6, rot: 135, centre}, {s: 2, rot: 270}]) {
    const params = {centre, ...g}, out = groupUvTransform(m, 1, faces, params);
    for (const f of faces) {
      const before = pts(m, f), after = pts(out, f);
      before.forEach((q, k) => { const w = moved(q, params); near(after[k][0], w[0], `${f} ${k} u ${JSON.stringify(g)}`); near(after[k][1], w[1], `${f} ${k} v`); });
    }
  }
});

test("faces that are not chosen, have no texture or a picture that fits the face are not touched; the project is the same for no change", () => {
  const m = base(), out = groupUvTransform(m, 1, ["pz", "ny", "nz"], {du: 0.4, rot: 30, centre: [0.5, 0.5]});
  for (const f of ["py", "px", "nx", "ny", "nz"]) assert.deepEqual(out.parts[0].faceUv[f], m.parts[0].faceUv[f], f);
  assert.notDeepEqual(out.parts[0].faceUv.pz, m.parts[0].faceUv.pz);
  assert.deepEqual(groupUvTransform(m, 1, ["pz", "py"], {centre: [0.5, 0.5]}), m, "nothing to do");
  assert.deepEqual(groupUvTransform(m, 1, [], {du: 1, centre: [0, 0]}), m); assert.deepEqual(groupUvTransform(m, 9, ["pz"], {du: 1, centre: [0, 0]}), m);
});

test("it composes: two small steps are one big one", () => {
  const m = base(), faces = ["pz", "py"], c = [0.5, 0.5];
  const two = groupUvTransform(groupUvTransform(m, 1, faces, {rot: 20, s: 1.2, centre: c}), 1, faces, {rot: 25, s: 1.5, centre: c});
  const one = groupUvTransform(m, 1, faces, {rot: 45, s: 1.8, centre: c});
  for (const f of faces) pts(one, f).forEach((q, k) => { near(pts(two, f)[k][0], q[0], `${f} u`); near(pts(two, f)[k][1], q[1], `${f} v`); });
});

test("after the layout side by side (the common use) a group move keeps the faces side by side: the distances between the corners of different faces only scale", () => {
  let m = layoutFaceUvs(base(), 1, ["pz", "py", "px", "nx"]);
  const faces = ["pz", "py", "px", "nx"], a = pts(m, "pz")[0], b = pts(m, "nx")[0], out = groupUvTransform(m, 1, faces, {s: 0.5, du: 0.1, centre: [0.5, 0.5]});
  const a2 = pts(out, "pz")[0], b2 = pts(out, "nx")[0];
  near(Math.hypot(a2[0] - b2[0], a2[1] - b2[1]), Math.hypot(a[0] - b[0], a[1] - b[1]) * 0.5, "half the distance");
});

test("the UV preview of several faces can be dragged: move, a corner to scale, the knob to turn, all faces at once", () => {
  const uv = readFileSync(new URL("../src/builder/UvWindow.tsx", import.meta.url), "utf8"), src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(uv, /groupUvTransform\(/); assert.match(uv, /export function UvPreview\(\{ model, part, faces, onChange \}/); assert.match(uv, /onPointerDown/);
  assert.match(src, /<UvPreview model=\{model\} part=\{part\} faces=\{faceSel\} onChange=\{change\}/);
});
