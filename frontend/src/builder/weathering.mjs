// Weathering textures for the modeller: rust, moss or dirt that is thick at the foot of a wall and thins out upwards, with an uneven edge. Like a grating they are a picture with holes (alpha 0, the game
// throws such pixels away, see cutouts.mjs), meant for a thin part put in front of a face (weatherPart.mjs) with the picture once over that face ("fit"): the foot of the picture is the foot of the wall.
// Made here, with value noise, so nothing is saved and every pipeline (view, atlas, export) treats them as any texture. Pure, no DOM.

const N = 512;

/** The weatherings: key (a texture kind), label, pattern (rust: streaks running down, moss: round blotches, dirt: soft and wide), reach (the share of the height of the picture it stops at, 0 to 1; it is thickest at the foot), color (its own colour, which the row has). */
export const WEATHERING = {
  rustlow: {label: "Rust, low", pattern: "rust", reach: 0.3, color: "#8a4b25"},
  rusthigh: {label: "Rust, high", pattern: "rust", reach: 0.6, color: "#8a4b25"},
  mosslow: {label: "Moss, low", pattern: "moss", reach: 0.3, color: "#52702c"},
  mosshigh: {label: "Moss, high", pattern: "moss", reach: 0.6, color: "#52702c"},
  dirtlow: {label: "Dirt, low", pattern: "dirt", reach: 0.3, color: "#4b3a2a"},
  dirthigh: {label: "Dirt, high", pattern: "dirt", reach: 0.6, color: "#4b3a2a"},
};

const SHAPE = {rust: {fx: 7, fy: 2.4, seed: 11}, moss: {fx: 9, fy: 9, seed: 23}, dirt: {fx: 4, fy: 3, seed: 37}};
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

// value noise: a random number at every whole point, smoothly in between; fbm: four of them, each twice as fine and half as strong (0 to 1)
const hash = (x, y, seed) => { let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const smooth = t => t * t * (3 - 2 * t);
function noise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), tx = smooth(x - xi), ty = smooth(y - yi);
  const a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed), c = hash(xi, yi + 1, seed), d = hash(xi + 1, yi + 1, seed);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}
export function fbm(x, y, seed) { let v = 0, amp = 0.5, f = 1, sum = 0; for (let o = 0; o < 4; o++) { v += amp * noise(x * f, y * f, seed + o * 7); sum += amp; amp /= 2; f *= 2; } return v / sum; }

/**
 * The maps of a weathering in a colour ("#rrggbb"): {size, diffuse, normal} (square RGBA, row by row from the top: the top of the picture is the top of the wall). Alpha is 255 where the weathering is
 * and 0 where it is not; the colours are the colour in lighter and darker patches (a hole has a colour too, so that the small mips do not go dark at the edges), the edge a little darker.
 * The normal map leans the edge of every patch towards the hole next to it.
 */
export function weatheringMaps(kind, color) {
  const w = WEATHERING[kind], sh = SHAPE[w.pattern], base = hex(color), dark = base.map(v => v * 0.55), light = base.map(v => Math.min(255, v * 1.35));
  const solid = new Uint8Array(N * N), edge = new Uint8Array(N * N), diffuse = new Uint8ClampedArray(N * N * 4), normal = new Uint8ClampedArray(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    // grad: 1 at the foot, 0 half way to the reach, -1 at the reach; the noise (big patches and a fine grain) decides on both sides of that, so the foot is covered and the top of it is a few specks
    const v = 1 - y / N, grad = 1 - 2 * v / w.reach, i = y * N + x;
    const val = (fbm(x / N * sh.fx, y / N * sh.fy, sh.seed) - 0.5) * 1.6 + (fbm(x / N * 40, y / N * 40, sh.seed + 50) - 0.5) * 0.5 + grad * 0.5;
    solid[i] = val > 0 ? 1 : 0; edge[i] = val < 0.12 ? 1 : 0;
    const t = fbm(x / N * 18, y / N * 18, sh.seed + 100), k = edge[i] && solid[i] ? 0.82 : 1;
    for (let c = 0; c < 3; c++) diffuse[i * 4 + c] = (dark[c] + (light[c] - dark[c]) * t) * k;
    diffuse[i * 4 + 3] = solid[i] ? 255 : 0;
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= N || y >= N ? 0 : solid[y * N + x]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let nx = 0, ny = 0;
    if (solid[y * N + x]) for (const d of [1, 2]) { nx += (at(x + d, y) ? 0 : 1) - (at(x - d, y) ? 0 : 1); ny += (at(x, y + d) ? 0 : 1) - (at(x, y - d) ? 0 : 1); }
    const lean = q => Math.max(-1, Math.min(1, q)), o = (y * N + x) * 4;
    normal.set([128 + lean(nx) * 40, 128 - lean(ny) * 40, 235, 255], o);
  }
  return {size: N, diffuse, normal};
}

// ---- A rust picture for the game's shader: the shader lays a picture out in the world and repeats it, so this one tiles (a noise that wraps at the edges).
const periodic = (x, y, period, seed) => {
  const xi = Math.floor(x), yi = Math.floor(y), tx = smooth(x - xi), ty = smooth(y - yi), w = v => ((v % period) + period) % period;
  const a = hash(w(xi), w(yi), seed), b = hash(w(xi + 1), w(yi), seed), c = hash(w(xi), w(yi + 1), seed), d = hash(w(xi + 1), w(yi + 1), seed);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
};
/** A tiling noise (0 to 1) at (u, v) of the unit square: five octaves, the first with `base` cells across. */
function tileFbm(u, v, base, seed) { let sum = 0, amp = 0.5, norm = 0, cells = base; for (let o = 0; o < 5; o++) { sum += amp * periodic(u * cells, v * cells, cells, seed + o * 13); norm += amp; amp /= 2; cells *= 2; } return sum / norm; }

/** The rust picture (what stands in for the game's dirt or moss picture on a prop with rust): {size: 512, rgba} opaque, orange and brown in patches with darker pits and a few bright flecks, tiling. */
export function rustPicture() {
  const size = 512, rgba = new Uint8ClampedArray(size * size * 4), dark = [88, 40, 18], mid = [150, 72, 28], bright = [196, 104, 42];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size, v = y / size, big = tileFbm(u, v, 4, 5), fine = tileFbm(u, v, 32, 9), pit = tileFbm(u, v, 12, 21);
    const t = Math.min(1, Math.max(0, big * 1.3 - 0.15)), base = t < 0.5 ? dark.map((d, c) => d + (mid[c] - d) * t * 2) : mid.map((m, c) => m + (bright[c] - m) * (t - 0.5) * 2);
    const k = (0.82 + 0.36 * fine) * (pit > 0.62 ? 0.7 : 1), o = (y * size + x) * 4;
    for (let c = 0; c < 3; c++) rgba[o + c] = base[c] * k;
    rgba[o + 3] = 255;
  }
  return {size, rgba};
}
