// What a list with folder tabs shows: all, one folder, or what is in none (the same rules on the lists of buildings, mods, items and textures).
import { test } from "node:test";
import assert from "node:assert/strict";
import { folderView } from "../src/lib/folders.mjs";

const list = [{ id: 1, folder: "Ladan" }, { id: 2, folder: "Ladan" }, { id: 3, folder: "" }, { id: 4 }];

test("all shows everything, a folder shows what is in it, and the loose are the ones in none", () => {
  assert.equal(folderView(list, ["Ladan"], "*").shown.length, 4);
  assert.deepEqual(folderView(list, ["Ladan"], "Ladan").shown.map(x => x.id), [1, 2]);
  assert.deepEqual(folderView(list, ["Ladan"], "").shown.map(x => x.id), [3, 4]);
  assert.equal(folderView(list, ["Ladan"], "").hasLoose, true);
});

test("a tab that has gone away falls back to all", () => {
  assert.equal(folderView(list, ["Ladan"], "Borta").now, "*");
  assert.equal(folderView([{ id: 1, folder: "Ladan" }], ["Ladan"], "").now, "*", "nothing is loose any more");
  assert.equal(folderView(list, [], "").now, "*", "no folders: no tabs, so all");
});

test("a folder with nothing in it is a tab with an empty list", () => {
  const v = folderView(list, ["Ladan", "Tom"], "Tom");
  assert.equal(v.now, "Tom");
  assert.deepEqual(v.shown, []);
});
