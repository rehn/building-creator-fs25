// A curved (ogee) tower hood as a mesh part: a profile turned round the y axis, closed, standing on y = 0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hoodMesh, latheMesh, faceNormal, faceCentre, meshBounds } from "../src/builder/mesh.mjs";
import { sanitize, addHood } from "../src/builder/model.mjs";

const closed = m => { const d = new Map(); for (const f of m.f) f.v.forEach((a, k) => { const key = `${a}>${f.v[(k + 1) % f.v.length]}`; d.set(key, (d.get(key) || 0) + 1); }); return [...d.keys()].every(k => { const [a, b] = k.split(">"); return d.get(k) === 1 && d.get(`${b}>${a}`) === 1; }); };

test("latheMesh: a profile turned round y is a closed solid whose side faces look outwards, the ends up and down", () => {
  const m = latheMesh([[1, 0], [1.2, 1], [0.4, 2]], 6);
  assert.equal(m.v.length / 3, 18); assert.equal(m.f.length, 2 * 6 + 2);
  assert.ok(closed(m), "closed");
  for (const f of m.f) {
    const n = faceNormal(m, f).unit, c = faceCentre(m, f);
    if (f.v.length === 6) { assert.ok(Math.abs(n[1]) > 0.99); assert.ok((c[1] > 1) === (n[1] > 0), "the ends face away"); }
    else assert.ok(n[0] * c[0] + n[2] * c[2] > 0, "outwards");
  }
});

test("hoodMesh: stands on y = 0, centred, as wide as the radius (the eaves flare a little) and as high as asked, narrowing to the top, and bulging over the bell", () => {
  const m = hoodMesh({ radius: 3, height: 4, sides: 8 }), b = meshBounds(m);
  assert.ok(closed(m));
  assert.ok(Math.abs(b.min[1]) < 1e-9 && Math.abs(b.max[1] - 4) < 1e-3, "height");
  assert.ok(b.max[0] >= 3 && b.max[0] <= 3.5, "radius with the flare");
  assert.ok(Math.abs(b.min[0] + b.max[0]) < 0.4 && Math.abs(b.min[2] + b.max[2]) < 0.4, "centred");
  const radiusAt = y => Math.max(...Array.from({ length: m.v.length / 3 }, (_, i) => m.v[i * 3 + 1] === y ? Math.hypot(m.v[i * 3], m.v[i * 3 + 2]) : 0));
  const ys = [...new Set(m.v.filter((_, i) => i % 3 === 1))].sort((p, q) => p - q), rs = ys.map(radiusAt);
  for (let i = 3; i < rs.length; i++) assert.ok(rs[i] <= rs[i - 1] + 1e-6, "never wider on the way up (after the eaves)");
  assert.ok(rs[rs.length - 1] < 0.3 * 3, "narrow at the top");
  // an ogee: first it falls slowly (the belly), then fast, then slowly again (the neck): the middle step is the biggest
  const steps = rs.slice(2).map((r, i) => rs[i + 1] - r), mid = Math.floor(steps.length / 2);
  assert.ok(Math.max(...steps) > steps[0] * 1.5 && Math.max(...steps) > steps[steps.length - 1] * 1.5, "an S-curve");
  assert.ok(mid > 0);
});

test("addHood: a mesh part named hood01, hood02, with the sizes given; the sides are at least 4 and the mesh within the limits", () => {
  let m = addHood(sanitize({}));
  const p = m.parts[0]; assert.equal(p.shape, "mesh"); assert.equal(p.name, "hood01");
  assert.ok(p.h > 3 && p.w > 4, "a hood of a tower");
  m = addHood(m, { radius: 1.5, height: 2, sides: 12 }); assert.equal(m.parts[1].name, "hood02");
  assert.ok(Math.abs(m.parts[1].h - 2) < 0.01);
  assert.ok(hoodMesh({ radius: 2, height: 3, sides: 1 }).f.length >= 4 * 12, "at least four sides");
});

test("the parts menu has + Tower hood", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(src, /Tower hood/); assert.match(src, /addHood\(/);
});
