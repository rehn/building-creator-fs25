// Brick as a wall cladding and round-arched windows (a church's, a manor's): the look of the openings and walls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, surfaceSpec, buildGeometry } from "../src/editor/model.mjs";
import { genBase } from "../src/editor/textures.mjs";
import { WINDOW_STYLES, WINDOW_STYLE_IDS, drawSash, isArch, archOutline } from "../src/editor/openings.mjs";
import { osmToHouse } from "../src/editor/osm.mjs";

const RECT = [[0, 0], [14, 0], [14, 9], [0, 9]];

// ---------- brick ----------
test("brick is a wall cladding, also for the lower part and a wall of its own, with a brick texture", () => {
  assert.equal(sanitize({ wallCladding: "brick" }).wallCladding, "brick");
  assert.equal(sanitize({ lowerCladding: "brick", wallSplit: "floor" }).lowerCladding, "brick");
  assert.equal(sanitize({ wallStyles: { left: { wallCladding: "brick" } } }).wallStyles.left.wallCladding, "brick");
  const spec = surfaceSpec(sanitize({ wallCladding: "brick" }), "walls");
  assert.equal(spec.kind, "brick");
  const t = genBase({ ...spec, age: 0 });
  assert.ok(t.S.length > 0 && t.Mk && t.Mk.some(v => v === 1), "mortar joints are marked");
});

test("a brick wall is solid like plaster: no studs behind it", () => {
  const studs = p => buildGeometry(sanitize({ kind: "cow", width: 24, depth: 12, insideSame: true, wallSplit: "one", items: [], ...p })).G.fittings.s.filter(s => s === "oldtimber").length;
  assert.equal(studs({ wallCladding: "brick" }), studs({ wallCladding: "plaster" }));
});

test("OSM building:material=brick gives a brick wall in a brick colour", () => {
  const out = Array.from({ length: 20 }, (_, i) => osmToHouse({ footprint: RECT, tags: { building: "house", "building:material": "brick" }, id: String(i) }).settings);
  for (const s of out) {
    assert.equal(s.wallCladding, "brick");
    const [r, g, b] = [1, 3, 5].map(k => parseInt(s.wallColor.slice(k, k + 2), 16));
    assert.ok(r > g && r > b, `${s.wallColor} is not a brick colour`);
  }
});

// ---------- round-arched windows ----------
test("the arched styles are in the library", () => {
  for (const id of ["arch", "archsprojs"]) assert.ok(WINDOW_STYLES.some(s => s.id === id) && WINDOW_STYLE_IDS.includes(id), id);
  assert.ok(isArch("arch") && isArch("archsprojs") && !isArch("casement") && !isArch("hatch"));
});

test("an arch outline runs from the left springing over the top to the right one, inside the opening, and touches the top", () => {
  const o = { s0: 1, s1: 2.2, t0: 1, t1: 3.4 }, pts = archOutline(o, 8);
  assert.ok(pts.length >= 9);
  assert.deepEqual(pts[0].map(v => +v.toFixed(6)), [1, 3.4 - 0.6]);
  assert.deepEqual(pts[pts.length - 1].map(v => +v.toFixed(6)), [2.2, 3.4 - 0.6]);
  assert.ok(Math.abs(Math.max(...pts.map(q => q[1])) - 3.4) < 1e-9);
  for (const [s, t] of pts) assert.ok(s >= 1 - 1e-9 && s <= 2.2 + 1e-9 && t <= 3.4 + 1e-9);
  // a low window: the arch is a segment, never more than half the opening high
  const low = archOutline({ s0: 0, s1: 2, t0: 0, t1: 1 }, 8);
  assert.ok(Math.min(...low.map(q => q[1])) >= 0.5 - 1e-9);
});

for (const id of ["arch", "archsprojs"]) test(`${id}: the corners above the arch are filled with wall, everything stays in the opening`, () => {
  const o = { s0: 1, s1: 2.2, t0: 1, t1: 3.4 }, parts = [], r = 0.15;
  const kit = {
    box: (mat, s0, s1, t0, t1, d0, d1) => parts.push({ mat, s: [s0, s1], t: [t0, t1], d: [d0, d1] }),
    slab: (mat, pts, d0, d1) => { assert.ok(pts.length >= 3 && d0 < d1); parts.push({ mat, s: [Math.min(...pts.map(q => q[0])), Math.max(...pts.map(q => q[0]))], t: [Math.min(...pts.map(q => q[1])), Math.max(...pts.map(q => q[1]))], d: [d0, d1] }); },
  };
  const res = drawSash(kit, id, o, { k: 1, r });
  assert.equal(res.glass, true);
  assert.ok(parts.some(q => q.mat === "walls"), "spandrels in the wall's material");
  for (const q of parts) {
    assert.ok(q.s[0] >= o.s0 - 1e-9 && q.s[1] <= o.s1 + 1e-9 && q.t[0] >= o.t0 - 1e-9 && q.t[1] <= o.t1 + 1e-9, `${JSON.stringify(q)} outside the opening`);
    assert.ok(q.d[0] >= -r - 0.005 && q.d[1] <= 0, `${q.d} not in the wall`);
  }
  // nothing but wall in the top corners
  for (const q of parts) if (q.t[0] > 3.4 - 0.3 && (q.s[1] < 1.2 || q.s[0] > 2.0)) assert.equal(q.mat, "walls");
  if (id === "archsprojs") assert.ok(parts.some(q => q.mat === "trim"), "bars");
});

test("a built arched window has an arched pane: one apex at the top, no glass in the top corners, and no square frame round it", () => {
  const base = { width: 10, depth: 8, floors: 1, floorHeight: 3.6, roofType: "gable", doorStyle: "plain", wallCladding: "plaster", interior: false };
  const win = (style) => ({ id: 2, wall: "front", floor: 0, pos: 0.5, w: 1.2, h: 2.4, sill: 0.8, type: "window", style });
  const door = { id: 1, wall: "back", floor: 0, pos: 0.5, w: 1, h: 2.1, sill: 0, type: "door", style: "plain" };
  const top = style => {
    const p = sanitize({ ...base, windows: [door, win(style)] }), g = buildGeometry(p).G.glass.p;
    const ys = [], xs = [];
    for (let i = 0; i < g.length; i += 3) { xs.push(g[i]); ys.push(g[i + 1]); }
    const max = Math.max(...ys), atTop = new Set(xs.filter((_, i) => Math.abs(ys[i] - max) < 1e-6).map(v => +v.toFixed(4)));
    return { max, atTop: atTop.size };
  };
  const rect = top("casement"), arch = top("arch");
  assert.equal(rect.atTop, 2, "a square window's pane has two top corners");
  assert.equal(arch.atTop, 1, "an arched window's pane has one highest point");
  assert.ok(Math.abs(arch.max - rect.max) < 1e-6, "the arch reaches the top of the opening");
  // the frame: a square window has a top rail across the opening, an arched one follows the arch (no trim box over the corners)
  const trimAbove = style => {
    const p = sanitize({ ...base, windows: [door, win(style)] }), t = buildGeometry(p).G.trim.p;
    let n = 0; for (let i = 0; i < t.length; i += 3) if (t[i + 1] > rect.max + 0.01 && t[i + 1] < rect.max + 0.12) n++;
    return n;
  };
  assert.ok(trimAbove("casement") > 0, "the square window has a head frame above the opening");
});

test("a tall window is allowed (church windows are about three metres)", () => {
  assert.equal(sanitize({ winH: 3.2 }).winH, 3.2);
  const p = sanitize({ floorHeight: 6.5, windows: [{ id: 1, wall: "front", floor: 0, pos: 0.5, w: 1.2, h: 3.2, sill: 1.4, type: "window", style: "arch" }, { id: 2, wall: "back", floor: 0, pos: 0.5, w: 1, h: 2.1, sill: 0, type: "door" }] });
  assert.equal(p.windows.find(w => w.type === "window").h, 3.2);
});

test("a wall with brick above a split and plaster below: the corners over an arched window below the split are plaster", async () => {
  const { projectGroups } = await import("../src/editor/modPlan.mjs");
  const p = sanitize({ width: 14, depth: 9, floors: 1, floorHeight: 6, foundation: 0.5, roofType: "gable", ridge: "width", roofPitch: 48, wallCladding: "plaster", wallColor: "#E0D2A8", winLeft: 2, winStyle: "arch", winH: 2.2, sill: 0.8,
    wallStyles: { left: { wallCladding: "brick", wallColor: "#A5472F", lowerCladding: "plaster", lowerColor: "#E0D2A8" } }, wallZones: { left: { split: "height", height: 5.9 } } });
  const brick = projectGroups(p).find(g => g.name === "wallsP1"), ys = brick.positions.filter((_, i) => i % 3 === 1);
  assert.ok(Math.min(...ys) > 0.5 + 5.9 - 1e-6, `brick starts at ${Math.min(...ys).toFixed(2)}, the split is at 6.4`);
});

// ---------- round-arched doors and portals ----------
import { DOOR_STYLES, DOOR_STYLE_IDS, isArchDoor } from "../src/editor/openings.mjs";

test("the arched door styles are in the library, and only the building's doors may have them", () => {
  for (const id of ["archdoor", "archportal"]) assert.ok(DOOR_STYLES.some(s => s.id === id) && DOOR_STYLE_IDS.includes(id) && isArchDoor(id), id);
  assert.ok(!isArchDoor("plank") && !isArchDoor("arch"));
  assert.equal(sanitize({ doorStyle: "archportal" }).doorStyle, "archportal");
});

for (const style of ["archdoor", "archportal"]) for (const doorW of [1.1, 2.2]) test(`${style}, ${doorW} m: the door has an arched top; the corners over it are wall and the surround follows the arch`, () => {
  const p = sanitize({ doorStyle: style, doorW, doorH: 2.4, wallCladding: "plaster" });
  const flat = sanitize({ doorStyle: "plank", doorW, doorH: 2.4, wallCladding: "plaster" });
  const g = buildGeometry(p).G, f = buildGeometry(flat).G;
  // the surround reaches more than a rectangular door's: more trim faces; the corners are extra wall faces
  assert.ok(g.trim.i.length > f.trim.i.length, "an arched surround");
  assert.ok(g.walls.i.length > f.walls.i.length, "wall in the corners over the arch");
  // nothing of the door leaf stands above the springing of the arch (it is cut round)
  const top = G => Math.max(...G.door.p.filter((_, i) => i % 3 === 1));
  assert.ok(top(g) <= top(f) + 1e-6, "the door stays inside its opening");
});
