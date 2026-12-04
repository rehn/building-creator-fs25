// Items and textures are in the app's folders like buildings, props and mods: the same tabs over the list and the same Move choice on a card.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = f => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

test("the API knows the folder of an item and of a texture, and what a folder holds", () => {
  const api = src("lib/api.ts");
  assert.match(api, /interface Asset \{[^]*?folder\?: string[^]*?\n\}/);
  assert.match(api, /interface Texture \{[^]*?folder\?: string[^]*?\n\}/);
  assert.match(api, /interface AppFolder \{[^}]*items\?: number[^}]*textures\?: number/s);
  assert.match(api, /updateAsset: \(id: string, patch: \{[^}]*folder\?: string/);
  assert.match(api, /updateTexture: \(id: string, patch: \{[^}]*folder\?: string/);
});

for (const page of ["items", "textures"]) {
  test(`${page}: folder tabs over the list, a Move choice on each card, one list of folders`, () => {
    const s = src(`app/${page}/page.tsx`);
    assert.match(s, /<FolderTabs[\s>]/);
    assert.match(s, /<FolderSelect[\s>]/);
    assert.match(s, /useFolders\(/);
    assert.match(s, /folderView\(/);
  });
}

test("the four lists use the one row of folder tabs", () => {
  for (const page of ["items", "textures", "mods", "page"]) {
    const s = src(page === "page" ? "app/page.tsx" : `app/${page}/page.tsx`);
    assert.match(s, /<FolderTabs[\s>]/, page);
  }
});
