// The manure heap's parts (Lars, 2026-12-19: each part of the heap is an object of its own, as the liquid manure tank's): where the tip area, the loading trigger with its icon and the info box go for a bunker (the
// heap object, its box w across, d deep, open on +z), in the mod's frame and turned with it. Pure, no imports: objects.mjs (the migration of an old heap), manureheap.mjs (the export and the defaults)
// and lib/modObjects.mjs (Fit to the post) all use it.
export const WALL = 0.6, APRON = 5;
// The tip area is inset from the walls and the opening (0.1 m at the back and the sides, 0.38 m at the opening: manureheap.mjs has the history); the activation trigger is the tip area grown by these.
export const TIP_BACK = 0.1, TIP_SIDE = 0.1, TIP_FRONT = 0.38, TIP_HEIGHT = 6;
export const ACTIVATION = {side: 0.4, back: 0.4, front: 3.48};
const round = v => Math.round(v * 1000) / 1000;

/** A point of the heap's own frame (x across, z towards the opening) in the mod's frame: the heap's middle, turned as the objects are (groundOf). */
function world(o, lx, lz) {
  const a = (o.turn || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [round(o.x + lx * c + lz * s), round(o.z - lx * s + lz * c)];
}

/**
 * The three parts a bunker has to start with, as the objects (without ids): {tip, load, info}. icon = [ix, iz] of the load icon from the loading box's middle (to start with, 2 m out from the opening).
 */
export function partsOf(body, icon = null) {
  const hw = body.w / 2, hd = body.d / 2, y = body.y || 0, turn = body.turn ? {turn: body.turn} : {}, yy = y ? {y} : {};
  const x0 = -hw + WALL + TIP_SIDE, x1 = hw - WALL - TIP_SIDE, z0 = -hd + WALL + TIP_BACK, z1 = hd - TIP_FRONT;
  const [tx, tz] = world(body, (x0 + x1) / 2, (z0 + z1) / 2), [lx, lz] = world(body, 0, hd + 4.9 / 2 - 1), loadW = round(Math.min(7, body.w - 2 * WALL));
  return {
    tip: {type: "heaptip", x: tx, z: tz, ...yy, w: round(x1 - x0), d: round(z1 - z0), h: TIP_HEIGHT, ...turn, ix: 0, iz: 0},
    load: {type: "heapload", x: lx, z: lz, ...yy, w: loadW, d: 4.9, h: 4.4, ...turn, ix: icon ? icon[0] : 0, iz: icon ? icon[1] : round(2 - (hd + 4.9 / 2 - 1) + hd)},
    info: {type: "heapinfo", x: body.x, z: body.z, ...yy, w: round(body.w + 10), d: round(body.d + 10), h: 10, ...turn, ix: 0, iz: 0},
  };
}
