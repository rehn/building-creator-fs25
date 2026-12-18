// The maths of the UV window (UvWindow.tsx): where the face's island is drawn on the texture and what a drag on it changes. Pure, no DOM.
// A window shows a square of the texture plane, {u0, v0, span} = its lower left corner and its side in repeats; `size` is the canvas side in pixels (y runs down on the canvas, v runs up).
import { faceUvPoints } from "./model.mjs";

const num = (v, d) => (Number.isFinite(v) ? v : d);

/** The window for an island: centred on its place without the edits, big enough for it with the edits (at least 2 repeats). */
export function windowOf(base, t = {}) {
  const lo = [0, 1].map(k => Math.min(...base.map(p => p[k]))), hi = [0, 1].map(k => Math.max(...base.map(p => p[k])));
  const moved = faceUvPoints(base, t), mlo = [0, 1].map(k => Math.min(...moved.map(p => p[k]))), mhi = [0, 1].map(k => Math.max(...moved.map(p => p[k])));
  const cu = (lo[0] + hi[0]) / 2, cv = (lo[1] + hi[1]) / 2;
  const reach = Math.max(...[0, 1].map(k => Math.max(Math.abs(mlo[k] - (k ? cv : cu)), Math.abs(mhi[k] - (k ? cv : cu)))));
  const span = Math.min(60, Math.max(2, reach * 2 * 1.3));
  return {u0: cu - span / 2, v0: cv - span / 2, span};
}
export const toScreen = (win, size, [u, v]) => [(u - win.u0) / win.span * size, size - (v - win.v0) / win.span * size];
export const toUv = (win, size, [x, y]) => [win.u0 + x / size * win.span, win.v0 + (size - y) / size * win.span];

/** The patch {du, dv} when the island is dragged from screen point `from` to `to`. */
export function moveBy(t, win, size, from, to) {
  const a = toUv(win, size, from), b = toUv(win, size, to);
  return {du: num(t.du, 0) + b[0] - a[0], dv: num(t.dv, 0) + b[1] - a[1]};
}

/** The patch {su, sv} when a corner is dragged from `from` to `to` (screen points) with the island's middle at `centre` (screen). Uniform; free: each way on its own, along the island's own axes. */
export function scaleBy(t, win, size, centre, from, to, free = false) {
  const c = toUv(win, size, centre), a = toUv(win, size, from), b = toUv(win, size, to), r = -(num(t.rot, 0)) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r);
  const rel = p => { const x = p[0] - c[0], y = p[1] - c[1]; return [x * cs - y * sn, x * sn + y * cs]; };   // (in the island's own axes)
  const ra = rel(a), rb = rel(b), su = num(t.su, 1), sv = num(t.sv, 1), keep = (v, ratio) => Math.sign(v || 1) * Math.min(20, Math.max(0.05, Math.abs(v) * ratio));
  if (free) {
    const fu = Math.abs(ra[0]) > 1e-9 ? Math.abs(rb[0] / ra[0]) : 1, fv = Math.abs(ra[1]) > 1e-9 ? Math.abs(rb[1] / ra[1]) : 1;
    return {su: keep(su, fu), sv: keep(sv, fv)};
  }
  const da = Math.hypot(ra[0], ra[1]), ratio = da > 1e-9 ? Math.hypot(rb[0], rb[1]) / da : 1;
  return {su: keep(su, ratio), sv: keep(sv, ratio)};
}

/** The patch {rot} when the turn knob is dragged from `from` to `to` (screen points) about `centre`; snap: to steps of that many degrees (0 = free). */
export function turnBy(t, centre, from, to, snap = 0) {
  const ang = p => Math.atan2(-(p[1] - centre[1]), p[0] - centre[0]) * 180 / Math.PI;   // (anticlockwise on the screen)
  let rot = num(t.rot, 0) + ang(to) - ang(from);
  if (snap > 0) rot = Math.round(rot / snap) * snap;
  return {rot: ((rot % 360) + 360) % 360};
}

/** The offset [du, dv] of a corner (its offset so far `from0`) when it is dragged from screen point `from` to `to`. */
export function cornerBy(from0, win, size, from, to) {
  const a = toUv(win, size, from), b = toUv(win, size, to), o = from0 || [0, 0];
  return [num(o[0], 0) + b[0] - a[0], num(o[1], 0) + b[1] - a[1]];
}
