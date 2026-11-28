// The map app reads a mod through the buildings API, which wants an obj and an mtl of the whole mod next to its zip (PUT /api/mods/{id}/package/model).
// makeModPackage gives them as `model`, made from the i3d of the package.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeModPackage } from "../src/editor/modExport.mjs";

const house = {id: "a", kind: "building", name: "Huset", x: 20, z: 10, y: 0, rot: 0, data: {kind: "house", width: 10, depth: 8}};

test("model.obj holds the mod's meshes, in the placeable's frame, and model.mtl is there", async () => {
  const {model} = await makeModPackage({name: "Gård", posts: [house], objects: []});
  assert.ok(model.obj.includes("\nv ") && model.obj.includes("\nf "), "vertices and faces");
  assert.match(model.mtl, /^newmtl /m);
  const xs = [...model.obj.matchAll(/^v (\S+) (\S+) (\S+)$/gm)].map(m => +m[1]);
  assert.ok(Math.max(...xs) - Math.min(...xs) > 9, "the house is about 10 m wide");
});

test("the mod page sends the model after the zip, through api.putModPackageModel", () => {
  assert.match(readFileSync(new URL("../src/lib/api.ts", import.meta.url), "utf8"), /putModPackageModel:[\s\S]*\/package\/model\?version=/);
  assert.match(readFileSync(new URL("../src/app/mods/[id]/page.tsx", import.meta.url), "utf8"), /api\.putModPackageModel\(mod\.id, mod\.version, pkg\.model\)/);
});
