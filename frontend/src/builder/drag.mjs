// The maths of dragging a part in the modeller's view (view.mjs does the rest). Pure, no DOM; points are [x, y, z].
export const SNAP = 0.05;   // a part moves in steps of 5 cm

/** v to the nearest step (no step: as it is), without float dust and without -0. */
export function snapTo(v, step = SNAP) {
  const r = step > 0 ? Math.round(v / step) * step : v;
  return Math.round(r * 1000) / 1000 + 0;   // (+ 0: -0 becomes 0)
}

/** Where the ray from origin along dir meets the plane through point with the normal; null when it runs along the plane or the plane is behind it. */
export function rayPlane(origin, dir, point, normal) {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], den = dot(dir, normal);
  if (Math.abs(den) < 1e-9) return null;
  const t = dot(point.map((p, i) => p - origin[i]), normal) / den;
  return t < 0 ? null : origin.map((o, i) => o + dir[i] * t);
}

/** The place of a part dragged from `from` to `to` (points of the mouse on the plane it is dragged in), starting at start: sideways keeps its height, vertical changes only the height. Snapped. */
export function dragTarget(start, from, to, vertical = false, step = SNAP) {
  const d = to.map((v, i) => v - from[i]);
  return vertical ? [start[0], snapTo(start[1] + d[1], step), start[2]] : [snapTo(start[0] + d[0], step), start[1], snapTo(start[2] + d[2], step)];
}

/** Do two screen rectangles {x0, y0, x1, y1} (corners in any order) touch or cross? */
export function rectsOverlap(a, b) {
  const lo = (p, q) => Math.min(p, q), hi = (p, q) => Math.max(p, q);
  return lo(a.x0, a.x1) <= hi(b.x0, b.x1) && hi(a.x0, a.x1) >= lo(b.x0, b.x1) && lo(a.y0, a.y1) <= hi(b.y0, b.y1) && hi(a.y0, a.y1) >= lo(b.y0, b.y1);
}
/** The rectangle round screen points [[x, y] ...]. */
export function screenRect(pts) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return {x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys)};
}
/** The chosen ids with id added (or taken out when it was in). */
export const toggleId = (ids, id) => ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id];
/** Every id from a to b, whichever is the bigger (a range in the tree). */
export const rangeIds = (a, b) => Array.from({length: Math.abs(b - a) + 1}, (_, k) => Math.min(a, b) + k);

/* ---------- Handles: slide along an axis, turn about one (rays are {origin, dir}) ---------- */
export const ANGLE_STEP = 5;   // a turn goes in steps of 5 degrees
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub3 = (a, b) => a.map((v, i) => v - b[i]);
/** Where on the axis line (through point p0, unit direction axis) a ray comes closest to it, as the distance from p0; null when the ray runs along the axis. */
export function axisParam(origin, dir, p0, axis) {
  const w = sub3(p0, origin), b = dot3(axis, dir), c = dot3(dir, dir), d = dot3(axis, w), e = dot3(dir, w), den = c - b * b;
  return Math.abs(den) < 1e-9 * c ? null : (b * e - c * d) / den;
}
/** How far the mouse (ray `now`) has slid along the axis through `at` since it was taken (ray `start`), in steps of 5 cm; 0 when it cannot tell. */
export function slideAlong(now, start, at, axis, step = SNAP) {
  const a = axisParam(start.origin, start.dir, at, axis), b = axisParam(now.origin, now.dir, at, axis);
  return a === null || b === null ? 0 : snapTo(b - a, step);
}
/** The angle (degrees, right-handed about the axis "x", "y" or "z") the mouse has turned about the axis through `centre` from ray `start` to ray `now`; null when a ray misses the turning plane. */
export function turnAngle(now, start, centre, axis) {
  const n = {x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1]}[axis];
  const a = rayPlane(start.origin, start.dir, centre, n), b = rayPlane(now.origin, now.dir, centre, n);
  if (!a || !b) return null;
  const u = sub3(a, centre), v = sub3(b, centre), cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return Math.atan2(dot3(n, cross), dot3(u, v)) * 180 / Math.PI;
}
/** An angle to the nearest step of 5 degrees, -0 is 0. */
export const snapAngle = (deg, step = ANGLE_STEP) => snapTo(deg, step);
