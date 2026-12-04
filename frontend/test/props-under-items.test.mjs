// Props (made in the modeller) and items (imported, or a prop saved as an item) are two kinds of thing to place: they are one page, Items, with a tab for each.
// The page of buildings is for buildings only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const src = f => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

test("the page of buildings has no props: no tab, no group, no chooser entry, no link to My items", () => {
  const s = src("app/page.tsx");
  for (const gone of ["/builder/", "newProp", "Empty prop", "No props yet", 'href="/items"', "isProp(h)) ?"]) assert.ok(!s.includes(gone), gone);
  assert.ok(!/role="tablist" aria-label=\{t\("What to show"\)\}/.test(s), "no Buildings | Props row");
  assert.match(s, /!isProp\(/, "props are left out of the list");
});

test("the Items page has a tab for items and one for props, and New prop is its primary button on the props tab", () => {
  const s = src("app/items/page.tsx");
  assert.match(s, /aria-label=\{t\("What to show"\)\}/);
  assert.match(s, /<PropList[\s>]/);
  assert.match(s, /New prop/);
  assert.match(s, /api\.createProject\(t\("New prop"\)|api\.createProject\("New prop"/);
});

test("props and buildings share one card", () => {
  assert.ok(existsSync(new URL("../src/components/ProjectCard.tsx", import.meta.url)));
  for (const f of ["app/page.tsx", "components/PropList.tsx"]) assert.match(src(f), /<ProjectCard[\s>]/, f);
});

test("the top bar says Props & items, and a prop's editor goes back to it", () => {
  assert.match(src("components/TopBar.tsx"), /\["\/items", "Props & items"\]/);
  assert.match(src("app/builder/[id]/page.tsx"), /back=\{\{ href: "\/items#props"/);
});
