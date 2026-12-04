// The three editors (building, prop, mod) have the same sub-bar: Undo and Redo, a File menu with what is done with the whole thing (backup, send to
// the map app, save as item, delete), and the one primary button last (docs/DESIGN.md "Editor pages"). The same words on every page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = f => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
const building = src("app/projects/[id]/page.tsx"), prop = src("app/builder/[id]/page.tsx"), mod = src("app/mods/[id]/page.tsx");

test("the shell has a File menu and the primary button after it", () => {
  const shell = src("components/EditorShell.tsx");
  assert.match(shell, /file\?: FileItem\[\]/);
  assert.match(shell, /primary\?: ReactNode/);
  assert.ok(shell.indexOf("{actions}") < shell.indexOf("<FileMenu") && shell.indexOf("<FileMenu") < shell.indexOf("{primary}"), "actions, File, primary");
});

test("the menu is a button with aria-haspopup and menu items, closed by Esc and a click outside", () => {
  const m = src("components/FileMenu.tsx");
  assert.match(m, /aria-haspopup="menu"/);
  assert.match(m, /role="menuitem"/);
  assert.match(m, /"Escape"/);
  assert.match(m, /mousedown/);
});

test("each editor passes its File menu to the shell", () => {
  for (const page of [building, prop, mod]) assert.match(page, /file=\{\[/);
});

test("the same words on every page", () => {
  assert.match(building, /label: t\("Import backup"\)/);
  assert.match(building, /label: t\("Export backup"\)/);
  assert.match(prop, /label: t\("Save as item"\)/);
  assert.match(mod, /label: t\("Delete"\)[^}]*danger: true/);
  for (const page of [building, prop, mod]) for (const old of ["Update mod", "Import settings", "Download settings"]) assert.ok(!page.includes(`"${old}"`) && !page.includes(`>${old}<`), `${old} is gone`);
});

test("the primary button of the prop and the mod is the export, last in the bar", () => {
  assert.match(prop, /primary=\{[^]*?Download i3d \+ atlas/);
  assert.match(mod, /primary=\{[^]*?Generate game mod/);
});

test("the mod's card no longer repeats Generate and Update (they are in the bar)", () => {
  const card = mod.slice(mod.indexOf('<h3 className="hx-card-h">{t("Game mod")}</h3>'));
  const end = card.indexOf("</section>");
  assert.ok(!card.slice(0, end).includes("Generate game mod</button>") && !card.slice(0, end).includes('t("Generate game mod")}</button>'), "no button in the card");
});
