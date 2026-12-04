// A mod can be copied from the list of mods: Rename, Duplicate, Delete (docs/DESIGN.md 4.4).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = f => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

test("the API has duplicateMod", () => {
  assert.match(src("lib/api.ts"), /duplicateMod: \(id: string\) => request<Mod>\("POST", "\/mods\/" \+ encodeURIComponent\(id\) \+ "\/duplicate"\)/);
});

test("the mod card has Duplicate between Rename and Delete", () => {
  const page = src("app/mods/page.tsx");
  const row = page.slice(page.indexOf('<div className="actions">'), page.indexOf("</div>", page.indexOf('<div className="actions">')));
  const labels = [...row.matchAll(/>\s*([A-Z][a-z]+)\s*<\/button>/g)].map(m => m[1]);
  assert.deepEqual(labels, ["Rename", "Duplicate", "Delete"]);
});
