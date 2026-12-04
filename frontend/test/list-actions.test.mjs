// The cards of the four lists (buildings and props, mods, items, textures) end their actions the same way: what changes the thing (Rename, Edit),
// Duplicate where there is one, and Delete last, in red. The picture and the name open the thing, so there is no Open button besides them
// (docs/DESIGN.md 4.4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = f => readFileSync(new URL(`../src/app/${f}/page.tsx`, import.meta.url), "utf8");
const actionRows = s => [...s.matchAll(/<div className="actions">([^]*?)<\/div>/g)].map(m => [...m[1].matchAll(/>\s*([^<>{}]+|\{t\("[^"]*"\)\})\s*<\/(?:button|Link)>/g)].map(x => x[1].replace(/\{t\("|"\)\}/g, "").trim()));

test("a card of the lists has no Open button: the picture and the name open it", () => {
  assert.ok(!actionRows(src("mods")).flat().includes("Open"));
  assert.ok(!actionRows(src("")).flat().includes("Open"));
});

test("Delete is the last action of every card, and items and textures say Edit, not Change", () => {
  for (const page of ["", "mods", "items", "textures"]) {
    for (const row of actionRows(src(page))) if (row.includes("Delete")) assert.equal(row.at(-1), "Delete", `${page || "buildings"}: ${row.join(", ")}`);
  }
  for (const page of ["items", "textures"]) assert.ok(!actionRows(src(page)).flat().includes("Change"), page);
  assert.ok(actionRows(src("items")).flat().includes("Edit"));
  assert.ok(actionRows(src("textures")).flat().includes("Edit"));
});
