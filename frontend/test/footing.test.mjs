// Footing depth (Lars, 2026-12-19: in real life the foundation goes down into the ground, and the ground round a house is easier to adjust with some margin): the foundation goes this far under the ground, so no gap shows where the ground rises. Off (0) to start with: nothing changes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, buildGeometry, placementAreas } from "../src/editor/model.mjs";

const minY = (geo, m) => { const g = geo.G[m]; let lo = Infinity; for (let i = 1; i < g.p.length; i += 3) lo = Math.min(lo, g.p[i]); return lo; };
const maxY = (geo, m) => { const g = geo.G[m]; let hi = -Infinity; for (let i = 1; i < g.p.length; i += 3) hi = Math.max(hi, g.p[i]); return hi; };

test("by default the foundation starts on the ground, as it always did", () => {
  const p = sanitize({foundation: 0.4}); assert.equal(p.footing, 0);
  const geo = buildGeometry(p); assert.ok(minY(geo, "foundation") >= 0 - 1e-9);
});

test("with a footing the foundation goes that far under the ground and its top stays where it was", () => {
  const a = buildGeometry(sanitize({foundation: 0.4})), b = buildGeometry(sanitize({foundation: 0.4, footing: 0.5}));
  assert.ok(Math.abs(minY(b, "foundation") + 0.5) < 1e-9, `${minY(b, "foundation")}`);
  assert.ok(Math.abs(maxY(b, "foundation") - maxY(a, "foundation")) < 1e-9, "the same top");
  assert.deepEqual(b.G.walls.p, a.G.walls.p, "the walls are where they were");
});

test("without a plinth a footing is a slab under the walls, up to the ground", () => {
  const b = buildGeometry(sanitize({foundation: 0, footing: 0.4})), none = buildGeometry(sanitize({foundation: 0}));
  assert.ok(minY(none, "foundation") > -0.1, "without it only the door sill goes a few cm down");
  assert.ok(minY(b, "foundation") <= -0.4 + 1e-9, "the slab and the entrance deck go down"); assert.ok(maxY(b, "foundation") <= 1e-9, "its top is the ground");
});

test("the placing test area reaches under the ground by the footing, and the footing is kept in range", () => {
  const geo = buildGeometry(sanitize({foundation: 0.4, footing: 0.6})), t = placementAreas(geo).test;
  assert.ok(t.min[1] <= -0.6 + 1e-9);
  assert.equal(sanitize({footing: 9}).footing, 1.5); assert.equal(sanitize({footing: -1}).footing, 0);
});

test("the doorstep and the steps of an entrance go under the ground too (what sticks out past the plinth at the door)", () => {
  const p = sanitize({foundation: 0.4, footing: 0.5}), geo = buildGeometry(p), g = geo.G.foundation;
  let lo = Infinity, n = 0;
  for (let i = 0; i < g.p.length; i += 3) { const out = Math.abs(g.p[i]) > p.width / 2 + 0.1 || Math.abs(g.p[i + 2]) > p.depth / 2 + 0.1; if (out) { n++; lo = Math.min(lo, g.p[i + 1]); } }
  assert.ok(n > 0, "there is a doorstep beyond the plinth"); assert.ok(Math.abs(lo + 0.5) < 1e-9, `its bottom is ${lo}`);
});
