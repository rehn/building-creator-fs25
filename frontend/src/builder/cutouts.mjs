// Cut-out textures for the modeller: a picture whose holes have alpha 0. The game's base shader throws away pixels whose diffuse alpha is under 0.5
// (shaders/baseShader.ogsfx, doAlphaTest, in the opaque technique), so a surface with holes (the grating of a stair's steps) is an ordinary material with such a texture.
// Made here, like the building surfaces (surfaceTextures.mjs, which gives them an id). Pure, no DOM.

const N = 512;   // (pixels on a side; one tile is `meters` wide in the world)

/**
 * The cut-outs: key (a surface kind in a texture id), label, pattern, cells (cells along a tile side; a whole number of them divides the tile, an even number for the staggered ones),
 * meters (the world size of a tile) and the size of the pattern: bar (grating: a bar's width as a share of a cell), hole (perforated: the radius of a hole in cells; expanded: the half diagonal
 * of a diamond in cells), wire (chain link: the width of a wire in cells).
 */
export const CUTOUTS = {
  gratingfine: {label: "Grating, fine", pattern: "grating", cells: 8, bar: 0.14, meters: 0.4},
  gratingheavy: {label: "Grating, heavy", pattern: "grating", cells: 4, bar: 0.22, meters: 0.4},
  perforatedfine: {label: "Perforated plate, fine", pattern: "perforated", cells: 8, hole: 0.34, meters: 0.4},
  perforatedlarge: {label: "Perforated plate, large", pattern: "perforated", cells: 4, hole: 0.34, meters: 0.4},
  expandedmetal: {label: "Expanded metal", pattern: "expanded", cells: 8, hole: 0.42, meters: 0.4},
  chainlink: {label: "Chain link fence", pattern: "chainlink", cells: 8, wire: 0.07, meters: 0.5},
};

const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

/** Whether pixel (x, y) of a tile (y runs down) is material (true) or a hole, for the cut-out `def`. */
function solidAt(def, x, y) {
  const cell = N / def.cells, fx = x / cell, fy = y / cell, mod1 = v => v - Math.floor(v);
  switch (def.pattern) {
    case "perforated": {   // round holes in rows, every other row shifted half a cell
      const row = Math.floor(fy), cx = mod1(fx - (row % 2 ? 0.5 : 0)) - 0.5, cy = mod1(fy) - 0.5;
      return Math.hypot(cx, cy) >= def.hole;
    }
    case "expanded": return Math.abs(mod1(fx) - 0.5) + Math.abs(mod1(fy) - 0.5) >= def.hole;   // diamond holes
    case "chainlink": {   // wires along both diagonals
      const d = v => Math.min(mod1(v), 1 - mod1(v));
      return d((x + y) / cell) < def.wire || d((x - y) / cell) < def.wire;
    }
    default: {   // grating: a bar along the first row and column of every cell, so the tile starts with a bar and repeats without a seam
      const bar = Math.max(2, Math.round(cell * def.bar)), px = x % cell, py = y % cell;
      return px < bar || py < bar;
    }
  }
}

/**
 * The maps of a cut-out in a colour ("#rrggbb"): {size, diffuse, normal} (square RGBA, row by row from the top). The material is opaque in the colour, the holes have alpha 0 but the same
 * colour, so that the smaller mip levels do not go dark at the edges. The normal map leans the edge of the material towards the holes (two pixels in), so the edges catch the light.
 */
export function cutoutMaps(kind, color) {
  const def = CUTOUTS[kind], [r, g, b] = hex(color), solid = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) solid[y * N + x] = solidAt(def, x, y) ? 1 : 0;
  const at = (x, y) => solid[(((y % N) + N) % N) * N + (((x % N) + N) % N)];
  const diffuse = new Uint8ClampedArray(N * N * 4), normal = new Uint8ClampedArray(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = (y * N + x) * 4, on = solid[y * N + x];
    diffuse.set([r, g, b, on ? 255 : 0], o);
    // an edge faces the hole next to it: nx > 0 when there is a hole to the right, ny > 0 when there is one below (the picture's y runs down, the normal's green up)
    let nx = 0, ny = 0;
    if (on) { for (const d of [1, 2]) { nx += (at(x + d, y) ? 0 : 1) - (at(x - d, y) ? 0 : 1); ny += (at(x, y + d) ? 0 : 1) - (at(x, y - d) ? 0 : 1); } }
    const lean = v => Math.max(-1, Math.min(1, v));
    normal.set([128 + lean(nx) * 40, 128 - lean(ny) * 40, 235, 255], o);
  }
  return {size: N, diffuse, normal};
}
