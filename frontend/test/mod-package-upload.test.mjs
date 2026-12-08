// Generate game mod on the mod page also sends the zip to the server (PUT /api/mods/{id}/package, with the mod's version), so that other programs
// (the map app) can fetch it (docs/PLAN_MALLAR.md step 3b).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("the api has putModPackage, which sends the zip with the mod's version", () => {
  const src = readFileSync(new URL("../src/lib/api.ts", import.meta.url), "utf8");
  assert.match(src, /putModPackage:/);
  assert.match(src, /\/package\?version=/);
  assert.match(src, /application\/zip/);
});
test("Generate game mod sends what it made", () => {
  const src = readFileSync(new URL("../src/app/mods/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(src, /api\.putModPackage\(m\.id, m\.version, blob\)/);
});

// The map app gets a new package when Lars asks for one: "Send to map app" (once "Update mod") makes the same package as Generate, keeps it on the server and downloads nothing (Lars, 2026-11-30).
test("Send to map app builds and keeps the package without downloading it", () => {
  const src = readFileSync(new URL("../src/app/mods/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(src, /async function generate\(download = true, leaving\?: /);
  assert.match(src, /if \(download\) \{[^}]*a\.download = file/s);
  assert.match(src, /label: t\("Send to map app"\)[^}]*onClick: \(\) => generate\(false\)/);
  assert.match(src, /onClick=\{\(\) => generate\(\)\}[^>]*>\{t\("Generate game mod"\)\}/);
  // one build, not a second one
  assert.equal((src.match(/makeModPackage\(/g) ?? []).length, 1);
});

// Leaving the mod page with changes that are not on the server yet sends them (Lars, 2026-11-30): the pictures are taken before the view is taken down.
test("leaving the page with unsent changes updates the mod", () => {
  const src = readFileSync(new URL("../src/app/mods/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(src, /unsent\.current = true/);
  assert.match(src, /unsent\.current = false/);
  // the cleanup of the view effect: the snapshot is made first, then the view is disposed
  assert.match(src, /leaveRef\.current\(\);\s*v\.dispose\(\)/);
  assert.match(src, /if \(!unsent\.current[^\n]*\) return;/);
  assert.match(src, /generate\(false, \{[^}]*pictures/s);
});
