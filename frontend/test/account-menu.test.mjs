// The top bar keeps the work (Buildings, Mods, Items, Textures); everything about the account is in one menu: language, API, admin, version and
// log out (docs/DESIGN.md 4.1). The word "Settings" is left to the editors' own settings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => readFileSync(new URL(`../src/components/${f}`, import.meta.url), "utf8");

test("log out is in the account menu, not a button of its own in the top bar", () => {
  const bar = read("TopBar.tsx"), menu = read("SettingsMenu.tsx");
  assert.ok(!/api\.logout/.test(bar) && !/Log out/.test(bar), "the bar has no log-out button");
  assert.match(menu, /api\.logout/, "the menu logs out");
  assert.match(menu, /role="menuitem"[^>]*>\s*Log out/, "as a menu item");
});

test("the menu button is called Account, not Settings", () => {
  const menu = read("SettingsMenu.tsx");
  assert.match(menu, /aria-label="Account"/);
  assert.ok(!/aria-label="Settings"/.test(menu));
});

test("the menu lists the user, language, API, admin (for admins), log out and the version in that order", () => {
  const menu = read("SettingsMenu.tsx");
  const at = s => { const i = menu.indexOf(s); assert.ok(i > 0, s + " is in the menu"); return i; };
  const order = [at("menu-head"), at("<span>Language</span>"), at('href="/api-access"'), at('href="/admin"'), at("Log out"), at("menu-foot")];
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});
