// The map app reads a prop through the buildings API like any building (GET /api/v1/buildings, kind "prop"), so a prop needs a model on the server too:
// "Update mod" on the modeller page builds the prop's game mod (the prop as a one-post mod) and its obj, and keeps them (PUT /api/projects/{id}/model). Lars, 2026-12-02.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makePropPackage } from "../src/editor/modExport.mjs";

const src = p => readFileSync(new URL("../src/" + p, import.meta.url), "utf8");
const prop = {format: "fs25-builder", parts: [{shape: "box", name: "Tank", w: 4, h: 2, d: 2, x: 10, z: -6, color: "#336699"}]};

test("a prop's package has what the server asks of a game mod, and the prop's own files", async () => {
  const {files, warnings} = await makePropPackage({name: "Tank", data: prop});
  for (const f of ["modDesc.xml", "house.xml", "house.i3d", "posts/p1/prop.i3d"]) assert.ok(files.has(f), f);
  assert.deepEqual(warnings.filter(w => /map app/.test(w)), [], "no complaint about the model");
});

test("the model is the prop's own meshes, with its middle at the placeable's origin", async () => {
  const {model} = await makePropPackage({name: "Tank", data: prop});
  assert.ok(model.obj.includes("\nv ") && model.obj.includes("\nf "), "vertices and faces");
  assert.match(model.mtl, /^newmtl /m);
  const v = [...model.obj.matchAll(/^v (\S+) (\S+) (\S+)$/gm)].map(m => [+m[1], +m[2], +m[3]]);
  const range = a => [Math.min(...v.map(p => p[a])), Math.max(...v.map(p => p[a]))];
  const [x0, x1] = range(0), [z0, z1] = range(2);
  assert.ok(Math.abs(x1 - x0 - 4) < 0.01 && Math.abs(z1 - z0 - 2) < 0.01, "4 m by 2 m");
  assert.ok(Math.abs(x0 + x1) < 0.01 && Math.abs(z0 + z1) < 0.01, "centred, as the one placeable of a mod is");
});

test("the modeller page has Send to map app, which keeps the package for the saved version and downloads nothing", () => {
  const page = src("app/builder/[id]/page.tsx");
  assert.match(page, /label: t\("Send to map app"\)[^}]*onClick: updateMod/);
  assert.match(page, /makePropPackage\(/);
  assert.match(page, /api\.putModel\(id, version\.current, /);
  const body = /async function updateMod\(\)[^]*?\n  }\n/.exec(page);   // (the function itself: other functions of the page download files)
  assert.ok(body && !/a\.download/.test(body[0]), "nothing is downloaded");
});
