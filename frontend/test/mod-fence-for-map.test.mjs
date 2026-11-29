// What the map app (fs25map-creator, internal/mybuildings FencePoints) relies on when it reads the fence of a mod's game mod: the FIRST <section> of house.xml has at least
// two <node>s, each is a TransformGroup of house.i3d that has a translation, and the node's own translation is its place in the placeable's frame (what it is under is not
// moved or turned). It places an open chain; the building's wall is what shuts the yard (navContourNodes), as in the game's own husbandries.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeModPackage } from "../src/editor/modExport.mjs";
import { addGroup, settingsFor } from "../src/lib/modObjects.mjs";

const text = bytes => (typeof bytes === "string" ? bytes : Buffer.from(bytes).toString("latin1"));
const post = (id, x, z, rot) => ({id, kind: "building", name: id, x, z, y: 0, rot, data: {kind: "house", width: 10, depth: 8}});

/** The parents of the named node in the i3d's scene, each as its attribute text. */
function ancestorsOf(i3d, name) {
  const stack = [];
  for (const m of i3d.slice(i3d.indexOf("<Scene")).matchAll(/<(\/?)([A-Za-z0-9]+)\b([^>]*?)(\/?)>/g)) {
    const [, close, , attrs, self] = m;
    if (close) { stack.pop(); continue; }
    if (new RegExp(`\\bname="${name}"`).test(attrs)) return {stack, attrs};
    if (!self) stack.push(attrs);
  }
  return null;
}

for (const animal of ["cows", "sheep", "hens"]) {
  test(`${animal}: the fence is readable from house.xml and house.i3d alone`, async () => {
    // two buildings, one turned and away from the middle: the posts are still in the one frame
    const {files} = await makeModPackage({name: "Gård", posts: [post("a", 20, 10, 30), post("b", 40, 25, 0)], animal,
      objects: addGroup([], animal, settingsFor({width: 10, depth: 8}), [20, 10], {wall: "back"})});
    const xml = text(files.get("house.xml")), i3d = text(files.get("house.i3d"));
    const section = /<sections>\s*<section\b[^>]*>([\s\S]*?)<\/section>/.exec(xml);
    assert.ok(section, "a first section");
    const nodes = [...section[1].matchAll(/<node node="([^"]+)"\/>/g)].map(m => m[1]);
    assert.ok(nodes.length >= 2);
    for (const n of nodes) {
      const found = ancestorsOf(i3d, n);
      assert.ok(found, `${n} is in the i3d`);
      assert.match(found.attrs, /\btranslation="[^"]+"/);
      for (const up of found.stack) {
        assert.ok(!/\brotation="(?!0 0 0")/.test(up) && !/\bscale="(?!1 1 1")/.test(up), `${n}: a parent turns or scales (${up})`);
        const t = /\btranslation="([^"]+)"/.exec(up);
        assert.ok(!t || t[1].split(" ").every(v => +v === 0), `${n}: a parent moves (${up})`);
      }
    }
  });
}
