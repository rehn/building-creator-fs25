// The ceiling over the ground floor has a look of its own: as the inside look gives it (a house's is painted, a barn's is boards on beams), or a surface and
// a colour chosen for the building (Inside > Ceiling). Only the underside of the ceiling changes: the same rooms, the same walls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, buildGeometry, SCHEMA, CEILING_SURFACES } from "../src/editor/model.mjs";

const fit = p => buildGeometry(sanitize(p)).G.fittings;
const tris = p => fit(p).i.length / 3;
const colors = p => { const g = fit(p); return new Set(g.c ? Array.from({length: g.c.length / 3}, (_, i) => g.c.slice(i * 3, i * 3 + 3).map(v => v.toFixed(3)).join(",")) : []); };

test("the ceiling is the inside look's until it is chosen", () => {
  for (const kind of ["house", "shed", "cow"]) {
    const p = sanitize({kind});
    assert.equal(p.ceilingSurface, "kind");
    assert.match(p.ceilingColor, /^#[0-9a-f]{6}$/i);
  }
  assert.equal(sanitize({ceilingSurface: "lava"}).ceilingSurface, "kind", "an unknown surface is the inside look's");
  for (const [id] of CEILING_SURFACES) assert.equal(sanitize({ceilingSurface: id}).ceilingSurface, id);
});

test("the settings are in the Ceiling section, next to the checkbox", () => {
  const g = SCHEMA.find(x => x.title === "Ceiling");
  assert.deepEqual(g.fields.map(f => f.k), ["ceiling", "ceilingSurface", "ceilingColor"]);
});

test("a ceiling of the building's own is drawn in its colour", () => {
  const own = {kind: "house", ceilingSurface: "wood", ceilingColor: "#3355aa"};
  assert.ok([...colors(own)].some(c => !colors({kind: "house"}).has(c)), "a new colour appears");
  assert.notDeepEqual([...colors(own)].sort(), [...colors({kind: "house"})].sort());
});

test("boards on beams have beams; painted or planked has none", () => {
  const house = {kind: "house"};
  assert.ok(tris({...house, ceilingSurface: "boards"}) > tris(house), "beams are added to a house's ceiling when it is boards");
  const barn = {kind: "shed", ceiling: true};
  assert.ok(tris({...barn, ceilingSurface: "whitewash"}) < tris(barn), "a barn's ceiling has its beams, and loses them when it is painted");
  assert.equal(tris({...barn, ceilingSurface: "boards"}), tris(barn), "boards are what a barn has");
});

test("without a ceiling the look of it changes nothing", () => {
  const base = {kind: "shed", ceiling: false};
  assert.equal(tris({...base, ceilingSurface: "boards", ceilingColor: "#112233"}), tris(base));
  assert.deepEqual([...colors({...base, ceilingSurface: "boards", ceilingColor: "#112233"})].sort(), [...colors(base)].sort());
});

test("the same walls and rooms: only the underside of the ceiling changes", () => {
  const a = buildGeometry(sanitize({kind: "house"})), b = buildGeometry(sanitize({kind: "house", ceilingSurface: "wood", ceilingColor: "#3355aa"}));
  for (const k of ["walls", "roof", "collision"]) assert.equal(JSON.stringify(a.G[k]?.p ?? null), JSON.stringify(b.G[k]?.p ?? null), k);
});
