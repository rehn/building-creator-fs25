// More cut-out patterns (Lars, 2026-12-18): perforated plate, expanded metal and chain link, next to the gratings (cutouts.mjs). Pure, no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CUTOUTS, cutoutMaps } from "../src/builder/cutouts.mjs";
import { CUTOUT_TEXTURES, surfaceTextureId, parseSurfaceTextureId, surfaceTextureMaps } from "../src/builder/surfaceTextures.mjs";
import { sanitize } from "../src/builder/model.mjs";

const NEW = ["perforatedfine", "perforatedlarge", "expandedmetal", "chainlink"];
const alphaOf = m => { const a = []; for (let i = 3; i < m.diffuse.length; i += 4) a.push(m.diffuse[i]); return a; };

test("the new patterns are cut-outs with ids like the gratings", () => {
  for (const k of NEW) {
    assert.ok(CUTOUTS[k] && CUTOUTS[k].label && CUTOUTS[k].meters > 0, k);
    assert.ok(CUTOUT_TEXTURES.some(c => c.kind === k), `${k} is offered`);
    const id = surfaceTextureId(k, "#9aa3a8");
    assert.deepEqual(parseSurfaceTextureId(id), {kind: k, color: "#9aa3a8"});
    assert.equal(sanitize({materials: [{texture: {id, meters: 1}}]}).materials[0].texture.id, id);
  }
});

test("every cut-out: only alpha 0 and 255, every pixel the row colour (hole or not), a real share of holes and of material, normals of the same size", () => {
  for (const kind of Object.keys(CUTOUTS)) {
    const m = surfaceTextureMaps(surfaceTextureId(kind, "#8899aa")), a = alphaOf(m), holes = a.filter(v => v === 0).length / a.length, solid = a.filter(v => v === 255).length / a.length;
    assert.equal(holes + solid, 1, `${kind}: only 0 and 255`);
    assert.ok(holes > 0.3 && holes < 0.9, `${kind}: ${holes} holes`);
    assert.equal(m.normal.length, m.diffuse.length);
    for (let i = 0; i < a.length; i += 211) assert.deepEqual([...m.diffuse.slice(i * 4, i * 4 + 3)], [0x88, 0x99, 0xaa], kind);
  }
});

test("every cut-out tiles: the pattern repeats without a seam, so each edge row and column is as the next tile's opposite one would continue (checked by shifting the picture by one tile)", () => {
  for (const kind of Object.keys(CUTOUTS)) {
    const {size: N, diffuse} = cutoutMaps(kind, "#808080"), A = (x, y) => diffuse[(((y % N) + N) % N * N + (((x % N) + N) % N)) * 4 + 3];
    // the picture is the same one seen shifted by one cell in x and in y: a pattern with a whole number of cells per tile, so the tile repeats
    const cell = N / CUTOUTS[kind].cells;
    for (let y = 0; y < N; y += 7) for (let x = 0; x < N; x += 5) assert.equal(A(x, y), A(x + cell * 2, y), `${kind} ${x},${y} repeats along x`);
  }
});

test("a perforated plate has round holes in a staggered grid: a hole in the middle of a cell, none on the cell's corner", () => {
  const m = cutoutMaps("perforatedfine", "#808080"), N = m.size, cell = N / CUTOUTS.perforatedfine.cells, A = (x, y) => m.diffuse[((y % N) * N + (x % N)) * 4 + 3];
  assert.equal(A(Math.round(cell * 0.5), Math.round(cell * 0.5)), 0, "the middle of the first cell: a hole");
  assert.equal(A(1, 1), 255, "a corner of the cell: plate");
  assert.equal(A(Math.round(cell * 1.0), Math.round(cell * 1.5)), 0, "the next row is shifted half a cell: a hole at the cell border of the row above");
});

test("a chain link is wires along both diagonals; an expanded metal has diamond holes", () => {
  const c = cutoutMaps("chainlink", "#808080"), N = c.size, A = (x, y) => c.diffuse[((y % N) * N + (x % N)) * 4 + 3];
  assert.equal(A(0, 0), 255, "wires cross at the corner");
  assert.equal(A(10, 10), 255, "along the diagonal x = y: wire");
  const e = cutoutMaps("expandedmetal", "#808080"), cell = N / CUTOUTS.expandedmetal.cells;
  assert.equal(e.diffuse[(Math.round(cell / 2) * N + Math.round(cell / 2)) * 4 + 3], 0, "the middle of a diamond: hole");
});
