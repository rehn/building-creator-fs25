// A mod with only game objects (a manure heap, a sleep point ...) and no building or prop is a mod: it can be generated and sent to the map app. Only a mod with nothing in it is empty.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isEmpty } from "../src/lib/mods.mjs";

test("a mod is empty when it holds no posts and no game objects", () => {
  assert.equal(isEmpty([], []), true);
  assert.equal(isEmpty([{id: "a", kind: "building", ref: "x"}], []), false);
  assert.equal(isEmpty([], [{id: 1, type: "heap"}]), false);
  assert.equal(isEmpty([{id: "a"}], [{id: 1}]), false);
  assert.equal(isEmpty(undefined, undefined), true, "a mod that is not loaded yet");
});

test("the buttons that generate the mod and send it to the map app follow isEmpty, not the posts alone", () => {
  const page = readFileSync(new URL("../src/app/mods/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /label: t\("Send to map app"\)[^\n]*disabled: busy \|\| !mod \|\| isEmpty\(draft, objects\)/);
  assert.match(page, /onClick=\{\(\) => generate\(\)\} disabled=\{busy \|\| !mod \|\| isEmpty\(draft, objects\)\}/);
});

test("leaving the page sends a mod of game objects alone to the server too, and its list picture is made", () => {
  const page = readFileSync(new URL("../src/app/mods/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /if \(!unsent\.current \|\| !m \|\| isEmpty\(draftRef\.current, objectsRef\.current\)\) return;/);
  assert.match(page, /if \(!mod \|\| loading \|\| isEmpty\(draft, objects\)\) return;/);
});
