// An apple tree as a prop of the modeller: a trunk with limbs, a crown of leaf clumps and apples, ready to be saved as an item.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, placedMesh, MAX_PARTS } from "../src/builder/model.mjs";
import { appleTree, limb } from "../src/builder/trees.mjs";
import { makeItem } from "../src/builder/item.mjs";

const top = p => { const g = placedMesh(p); let hi = -Infinity; for (let k = 1; k < g.p.length; k += 3) hi = Math.max(hi, g.p[k] + p.y); return hi; };
const bounds = parts => { const b = {min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity]}; for (const p of parts) { const g = placedMesh(p); for (let k = 0; k < g.p.length; k += 3) for (let a = 0; a < 3; a++) { const v = g.p[k + a] + [p.x, p.y, p.z][a]; b.min[a] = Math.min(b.min[a], v); b.max[a] = Math.max(b.max[a], v); } } return b; };

test("a limb is a cylinder whose two ends are where it was asked to go", () => {
  for (const [a, b] of [[[0, 1, 0], [1.5, 2.5, 0]], [[0, 1, 0], [-1, 2, 1]], [[1, 1, 1], [1, 3, 1]], [[0, 2, 0], [0.5, 2.2, -2]]]) {
    const part = sanitize({parts: [limb(a, b, 0.1, {color: "#6b4a2f"})]}).parts[0], g = placedMesh(part);
    const ends = [0, 1].map(e => { const want = e ? b : a; let best = Infinity; for (let k = 0; k < g.p.length; k += 3) best = Math.min(best, Math.hypot(g.p[k] + part.x - want[0], g.p[k + 1] + part.y - want[1], g.p[k + 2] + part.z - want[2])); return best; });
    assert.ok(ends[0] < 0.11 && ends[1] < 0.11, `ends of ${a} to ${b} are ${ends.map(v => v.toFixed(2))} from the points`);
  }
});

test("the tree is as high and as wide as asked, with a trunk to walk into and a crown to walk under", () => {
  const m = appleTree({height: 5, crown: 4.5}), b = bounds(m.parts);
  assert.ok(Math.abs(b.max[1] - 5) < 0.4 && Math.abs(b.min[1]) < 0.01, `height ${b.min[1]}..${b.max[1]}`);
  assert.ok(b.max[0] - b.min[0] > 3.5 && b.max[0] - b.min[0] < 5.5 && b.max[2] - b.min[2] > 3.5, "the crown is about 4.5 m across");
  assert.ok(m.parts.some(p => p.collision), "the trunk has collision");
  assert.ok(m.parts.filter(p => p.collision).every(p => top(p) < 2.5 && p.r <= 0.3), "only the trunk, not the crown or the apples, blocks");
});

test("it has leaves in several greens, red apples, and a detailed but light set of parts", () => {
  const m = appleTree({}), greens = new Set(m.parts.filter(p => /^leaves/.test(p.name)).map(p => p.color));
  assert.ok(greens.size >= 3, "leaves in at least three greens");
  assert.ok(m.parts.filter(p => /^apple/.test(p.name)).length >= 8 && m.parts.filter(p => /^apple/.test(p.name)).every(p => p.shape === "sphere" && p.r < 0.1));
  assert.ok(m.parts.filter(p => /^limb/.test(p.name)).length >= 5, "limbs");
  assert.ok(m.parts.length > 40 && m.parts.length < MAX_PARTS, `${m.parts.length} parts`);
  assert.deepEqual(appleTree({seed: 3}), appleTree({seed: 3}), "the same seed makes the same tree");
  assert.notDeepEqual(appleTree({seed: 3}).parts.map(p => p.x), appleTree({seed: 4}).parts.map(p => p.x), "another seed makes another tree");
  assert.equal(appleTree({apples: 0}).parts.some(p => /^apple/.test(p.name)), false, "no apples when asked for none");
});

test("sizes outside the range are brought into it, and the tree can be made an item", () => {
  const b = bounds(appleTree({height: 100, crown: 0}).parts);
  assert.ok(b.max[1] < 9.5 && b.max[0] - b.min[0] > 1, "tall trees are at most 8 m, crowns at least 2 m");
  const item = makeItem(appleTree({}), {name: "Apple tree"});
  assert.ok(item.files.has("Apple_tree.i3d") && item.meta.box.max[1] > 3);
});
