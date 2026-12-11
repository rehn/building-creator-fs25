// The manure heap's bunker looks as the game's own (docs/PLAN_GODSELSTACK.md; Lars saw a plain grey box with no texture in the game, 2026-12-09): its concrete is the game's manureConcrete material, and the floor is
// level with the ground so that what is tipped shows from the first litre (it was a slab 0.2 m over the tip area, which hid the first 0.2 m). NOT TRIED IN THE GAME.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeModPackage } from "../src/editor/modExport.mjs";
import { addGroup, settingsFor } from "../src/lib/modObjects.mjs";
import { boxMesh, tileBox } from "../src/editor/i3d.mjs";
import { heapScene } from "../src/editor/functions/manureheap.mjs";

const text = bytes => (typeof bytes === "string" ? bytes : Buffer.from(bytes).toString("latin1"));
const p = settingsFor({width: 14, depth: 8, foundation: 0.3});
const objects = addGroup([], "manureheap", p, [0, 0]);

test("the bunker's boxes are made of the game's manureConcrete material: diffuse, normal and gloss maps", async () => {
  const r = await makeModPackage({name: "Stack", posts: [], objects});
  const i3d = text(r.files.get("house.i3d"));
  for (const k of ["diffuse", "normal", "specular"]) assert.ok(i3d.includes(`$data/placeables/brandless/manureHeap/manureConcrete_${k}.png`), k);
  assert.match(i3d, /<Material name="manureConcrete_mat"[^>]*>\s*<Texture fileId="\d+"\/>\s*<Normalmap fileId="\d+"\/>\s*<Glossmap fileId="\d+"\/>/);
  assert.ok(!i3d.includes("solid_9a9a94_mat"), "no plain grey any more");
  assert.equal((i3d.match(/<Material name="manureConcrete_mat"/g) || []).length, 1, "one material for all the boxes");
});

test("the floor is level with the ground: its top is at most 5 cm over it, and the tip area starts there", () => {
  const seen = {};
  const c = {p: {objects}, solid: (name, b) => { seen[name] = b; return {name}; }, box: (name, b) => { seen[name] = b; return {name}; }, trigger: () => ({})};
  const [o] = objects, {nodes} = heapScene(c);
  const f = seen.heapFloor, top = f.center[1] + f.size[1] / 2, bottom = f.center[1] - f.size[1] / 2;
  assert.ok(top > 0 && top <= (o.y || 0) + 0.05, `the floor's top is ${top}`);
  assert.ok(bottom < 0, "the slab goes down into the ground");
  const tc = seen.tipCollision;
  assert.ok(tc.center[1] + tc.size[1] / 2 <= (o.y || 0) + 0.05, "the tip collision is not over the ground either");
  assert.ok(nodes.length);
});

test("tileBox repeats the picture every tile metres along each face's own sides", () => {
  const g = tileBox(boxMesh([8, 2, 4]), [8, 2, 4], 2);
  const faces = g.uv.length / 8;
  assert.equal(faces, 6);
  // (face 0 is the -x face: its sides are y (2 m) and z (4 m); face 4 is the -z face: x (8 m) and y (2 m))
  assert.deepEqual([...g.uv.slice(0, 8)].map(v => +v.toFixed(3)), [0, 0, 1, 0, 1, 2, 0, 2]);
  assert.deepEqual([...g.uv.slice(4 * 8, 4 * 8 + 8)].map(v => +v.toFixed(3)), [0, 0, 4, 0, 4, 1, 0, 1]);
  assert.equal(g.p.length, boxMesh([8, 2, 4]).p.length, "the shape itself is not changed");
});

test("bunkerOf gives the floor, the three walls and the inside of a heap's box: the one place the export and the 3D view both take them from", async () => {
  const { bunkerOf } = await import("../src/editor/functions/manureheap.mjs");
  const o = {x: 10, z: 20, y: 1, w: 9.6, d: 14.6, h: 3};
  const b = bunkerOf(o);
  assert.equal(b.walls.length, 3);
  assert.deepEqual(b.walls[0], {center: [5.5, 2.5, 20], size: [0.6, 3, 14.6]}, "the back wall, 0.6 m thick (the game's), the box's whole depth");
  assert.deepEqual(b.inside, {x0: 10 - 4.8 + 0.6, x1: 10 + 4.8, z0: 20 - 7.3 + 0.6, z1: 20 + 7.3 - 0.6, y0: 1, h: 3});
  const f = b.floor;
  assert.ok(f.center[1] + f.size[1] / 2 <= 1 + 0.05, "the floor is level with the ground");
});

test("the mod page draws the bunker and has a fill level slider for the heap, a preview that is not saved", () => {
  const view = readFileSync(new URL("../src/editor/modView.mjs", import.meta.url), "utf8");
  assert.match(view, /import \{ bunkerOf, triggersOf \} from "\.\/functions\/manureheap\.mjs"/);
  assert.match(view, /setHeapFill/);
  const page = readFileSync(new URL("../src/app/mods/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /t\("Fill level"\)/);
  assert.match(page, /setHeapFill\(/);
});
