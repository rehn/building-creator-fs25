// Cut-out textures for the modeller: a picture whose holes have alpha 0. The game's base shader throws away pixels whose diffuse alpha is under 0.5
// (shaders/baseShader.ogsfx, doAlphaTest, in the opaque technique), so a surface with holes (the grating of a stair's steps) is an ordinary material with such a texture.
// Made here, like the building surfaces (surfaceTextures.mjs, which gives them an id). Pure, no DOM.

const N = 512;   // (pixels on a side; one tile is `meters` wide in the world)

/** The cut-outs: key (a surface kind in a texture id), label, cells (grating cells along a tile side), bar (a bar's width as a share of a cell), meters (the world size of a tile). */
export const CUTOUTS = {
  gratingfine: {label: "Grating, fine", cells: 8, bar: 0.14, meters: 0.4},
  gratingheavy: {label: "Grating, heavy", cells: 4, bar: 0.22, meters: 0.4},
};

const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

/**
 * The maps of a cut-out in a colour ("#rrggbb"): {size, diffuse, normal} (square RGBA, row by row from the top). A grating is a grid of bars: the bars (the first `bar` of every
 * cell, so the tile starts with a bar and repeats without a seam) are opaque in the colour, the squares between them have alpha 0 but the same colour, so that the smaller
 * mip levels do not go dark at the edges. The normal map leans the edge of every bar a little, so the bars catch the light.
 */
export function cutoutMaps(kind, color) {
  const def = CUTOUTS[kind], [r, g, b] = hex(color), cell = N / def.cells, bar = Math.max(2, Math.round(cell * def.bar));
  const diffuse = new Uint8ClampedArray(N * N * 4), normal = new Uint8ClampedArray(N * N * 4);
  const tilt = (p, edge) => (p < edge ? -1 : p >= bar - edge ? 1 : 0);   // (which way the bar's edge faces along one axis: 0 in the middle of the bar)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = x % cell, py = y % cell, inX = px < bar, inY = py < bar, o = (y * N + x) * 4;
    diffuse.set([r, g, b, inX || inY ? 255 : 0], o);
    // a bar along y has the pixels inX; its edges lean in x. A bar along x has inY; its edges lean in y (the picture's y runs down, the normal's green up).
    const nx = inX ? tilt(px, 2) : 0, ny = inY ? tilt(py, 2) : 0;
    normal.set([128 + nx * 40, 128 - ny * 40, 235, 255], o);
  }
  return {size: N, diffuse, normal};
}
