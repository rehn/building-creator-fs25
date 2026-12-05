// Trees as props of the modeller: a generator that gives a project (the parts of a prop) to open in the modeller and save as an item.
// Pure, no DOM. Same seed, same tree.
import { sanitize } from "./model.mjs";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(+v) ? +v : lo));
const round = v => Math.round(v * 1000) / 1000;
const LEAVES = ["#4f7f2f", "#5f9238", "#3f6b28", "#6a9a3c"], APPLES = ["#b3202a", "#c4302b", "#a51c24"], BARK = "#5b4231", BRANCH = "#6b4a2f";

/** A random number generator that gives 0..1, the same numbers for the same seed (mulberry32). */
function random(seed) {
  let a = (Math.round(+seed) || 0) >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (((t ^ (t >>> 14)) >>> 0) / 4294967296); };
}

/** A cylinder from point a to point b ([x, y, z] in metres), r wide: the part's base is at the lower end of its own axis and it is turned about its middle (rotZ tilts, rotY chooses the way). */
export function limb(a, b, r, extra = {}) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d) || 0.01, dy = d[1] / len, s = Math.sqrt(Math.max(0, 1 - dy * dy));
  const deg = x => x * 180 / Math.PI;
  return {
    shape: "cylinder", r, h: len, seg: 8, collision: false, ...extra,
    x: round((a[0] + b[0]) / 2), y: round((a[1] + b[1]) / 2 - len / 2), z: round((a[2] + b[2]) / 2),
    rotZ: round(deg(Math.acos(Math.max(-1, Math.min(1, dy))))), rotY: s < 1e-6 ? 0 : round(deg(Math.atan2(d[2], -d[0]))),
  };
}

const ball = (c, r, name, color) => ({name, shape: "sphere", r: round(r), seg: 8, x: round(c[0]), y: round(c[1] - r), z: round(c[2]), color, collision: false});

/**
 * An apple tree: a flared trunk, limbs with twigs, a crown of leaf clumps in four greens and apples hanging in it. Only the trunk blocks.
 * height 2..8 m, crown (its width) 2..8 m, apples (how many, 0..40).
 */
export function appleTree({height = 4.5, crown = 4, apples = 14, seed = 1} = {}) {
  const H = clamp(height, 2, 8), C = clamp(crown, 2, 8), n = Math.round(clamp(apples, 0, 40)), rnd = random(seed), k = H / 4.5;
  const trunkTop = 0.36 * H, parts = [];
  // the trunk: a flare at the foot, then two lengths that get thinner
  parts.push({name: "trunk flare", shape: "cone", r: 0.26 * k, h: 0.5 * k, seg: 10, x: 0, y: 0, z: 0, color: BARK, collision: true});
  parts.push({name: "trunk", shape: "cylinder", r: 0.15 * k, h: trunkTop * 0.62, seg: 10, x: 0, y: 0, z: 0, color: BARK, collision: true});
  parts.push({name: "trunk upper", shape: "cylinder", r: 0.12 * k, h: trunkTop * 0.5, seg: 10, x: 0, y: trunkTop * 0.55, z: 0, color: BARK, collision: true});
  // the crown: an ellipsoid from a little above the fork to the top; clump centres are kept inside it by the clump's own radius
  const crownBottom = 0.3 * H, cy = (crownBottom + H) / 2, b = (H - crownBottom) / 2, rr = 0.2 * C;
  const spot = (ux, uy, uz, r) => [ux * (C / 2 - r), cy + uy * (b - r), uz * (C / 2 - r)];
  // limbs, from the fork up and out, with two twigs each that reach into the crown
  const limbs = 5, turn0 = rnd() * Math.PI * 2;
  for (let i = 0; i < limbs; i++) {
    const az = turn0 + i * 2 * Math.PI / limbs + (rnd() - 0.5) * 0.5, reach = (0.2 + 0.1 * rnd()) * C, rise = trunkTop + (0.5 + 0.2 * rnd()) * (cy - trunkTop);
    const from = [0, trunkTop * 0.95, 0], to = [Math.cos(az) * reach, rise, Math.sin(az) * reach];
    parts.push(limb(from, to, 0.07 * k, {name: `limb ${i + 1}`, color: BRANCH, seg: 8}));
    for (let j = 0; j < 2; j++) {
      const az2 = az + (j ? 0.55 : -0.55) + (rnd() - 0.5) * 0.3, tip = [to[0] + Math.cos(az2) * 0.17 * C, to[1] + (0.3 + 0.3 * rnd()) * b, to[2] + Math.sin(az2) * 0.17 * C];
      parts.push(limb(to, tip, 0.035 * k, {name: `limb ${i + 1}${j ? "b" : "a"}`, color: BRANCH, seg: 6}));
    }
  }
  // leaf clumps: one on top, a ring round the widest part, and the rest scattered inside, the lower ones a little smaller
  const clumps = [];
  const clump = (u, size) => { const r = rr * size, c = spot(u[0], u[1], u[2], r); clumps.push({c, r}); parts.push(ball(c, r, `leaves ${clumps.length}`, LEAVES[Math.floor(rnd() * LEAVES.length)])); };
  clump([0, 1, 0], 1);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + turn0; clump([Math.cos(a), 0.1, Math.sin(a)], 1); }
  for (let i = 0; i < 20; i++) {
    const a = rnd() * Math.PI * 2, e = (rnd() * 1.8 - 0.9), rad = Math.sqrt(1 - e * e) * (0.55 + 0.4 * rnd());
    clump([Math.cos(a) * rad, e * 0.95, Math.sin(a) * rad], 0.7 + 0.35 * rnd() - (e < -0.4 ? 0.1 : 0));
  }
  // apples sit on the outside of the clumps, on the lower and outer side where they are seen from the ground
  for (let i = 0; i < n; i++) {
    const cl = clumps[1 + Math.floor(rnd() * (clumps.length - 1))], a = rnd() * Math.PI * 2, e = -0.8 + rnd() * 0.8, f = Math.sqrt(1 - e * e);
    const out = Math.hypot(cl.c[0], cl.c[2]) || 1, ox = cl.c[0] / out, oz = cl.c[2] / out;   // (turned a little towards away from the middle)
    let dx = Math.cos(a) * f + ox * 0.9, dz = Math.sin(a) * f + oz * 0.9, dy = e;
    const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
    const r = (0.065 + 0.02 * rnd()) * Math.max(1, k * 0.9);
    parts.push(ball([cl.c[0] + dx * (cl.r + r * 0.2), cl.c[1] + dy * (cl.r + r * 0.2), cl.c[2] + dz * (cl.r + r * 0.2)], r, `apple ${i + 1}`, APPLES[Math.floor(rnd() * APPLES.length)]));
  }
  return sanitize({parts});
}
