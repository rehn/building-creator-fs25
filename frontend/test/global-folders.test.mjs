// The folders are the app's own (docs/PLAN_MALLAR.md: Lars, 2026-11-25): buildings, props and mods use the same ones and one can be made before anything is in it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { folderNames } from "../src/lib/folders.mjs";

const src = p => readFileSync(new URL("../src/" + p, import.meta.url), "utf8");

test("the folder names of several lists are one list: no empty name, no twice, in order", () => {
  assert.deepEqual(folderNames(["Hallsberg", "", "Askersund"], ["hallsberg", "Askersund"], undefined), ["Askersund", "hallsberg", "Hallsberg"]);
  assert.deepEqual(folderNames([], []), []);
});

test("the api can list and make folders, and a mod has one", () => {
  const api = src("lib/api.ts");
  assert.match(api, /folders: \(\) =>/);
  assert.match(api, /createFolder: \(name: string\) =>/);
  assert.match(api, /interface Mod \{[^}]*folder\?: string/s);
  assert.match(api, /updateMod: \(id: string, patch: \{[^}]*folder\?: string/);
});

test("the pages for buildings and mods choose a folder with the same select and read the app's folders", () => {
  // (a building's and a prop's card is ProjectCard, which has the select)
  assert.match(src("components/ProjectCard.tsx"), /<FolderSelect[\s>]/);
  for (const page of ["app/page.tsx", "components/PropList.tsx", "app/mods/page.tsx", "app/mods/[id]/page.tsx"]) {
    const s = src(page);
    assert.match(s, /<FolderSelect[\s>]|<ProjectCard[\s>]/, page + " has the folder select");
    assert.match(s, /useFolders\(/, page + " reads the app's folders");
  }
});

test("a folder can be renamed and deleted from the lists of buildings, mods, items and textures", () => {
  const api = src("lib/api.ts");
  assert.match(api, /renameFolder: \(from: string, to: string\)/);
  assert.match(api, /deleteFolder: \(name: string\)/);
  for (const page of ["app/page.tsx", "app/mods/page.tsx", "app/items/page.tsx", "app/textures/page.tsx"]) {
    const s = src(page);
    assert.match(s, /<FolderTabs[\s>]/, page + " has the folder tabs, with rename and delete for the folder shown");
    assert.match(s, /appFolders\.rename\(/);
    assert.match(s, /appFolders\.remove\(/);
  }
  assert.match(src("components/FolderTabs.tsx"), /<FolderActions[\s>]/);
});

// Lars could not add a folder and saw nothing: a folder that could not be made (the server did not answer or did not know the route) was dropped without a word in the select.
test("a folder that cannot be made is told, in the select of every page that has one", () => {
  const sel = src("components/FolderSelect.tsx");
  assert.match(sel, /onError\?: \(message: string\) => void/);
  assert.ok(!/catch \{ return; \}/.test(sel), "the failure is not dropped");
  assert.match(sel, /onError\?\.\(/);
  assert.match(src("components/ProjectCard.tsx"), /<FolderSelect[\s\S]{0,500}?onError=\{onError\}/);
  for (const page of ["app/mods/page.tsx", "app/mods/[id]/page.tsx"]) assert.match(src(page), /<FolderSelect[\s\S]{0,500}?onError=\{setError\}/, page);   // (the attributes have "=>" in them: no [^>])
});
