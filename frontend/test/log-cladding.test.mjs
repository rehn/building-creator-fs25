// Log wall (timmer): horizontal round logs as a wall cladding, a texture of its own, no studs behind it (a log wall is solid).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, surfaceSpec, buildGeometry } from "../src/editor/model.mjs";
import { genBase } from "../src/editor/textures.mjs";
import { AGED_KINDS, weather } from "../src/editor/age.mjs";

const barn = (extra = {}) => sanitize({kind: "cow", width: 24, depth: 12, insideSame: true, wallSplit: "one", items: [], ...extra});

test("log is a wall cladding, also for the lower part and a wall of its own, with a texture spec", () => {
  const p = sanitize({wallCladding: "log", panelSpacing: 0.2});
  assert.equal(p.wallCladding, "log");
  const s = surfaceSpec(p, "walls");
  assert.equal(s.kind, "log");
  assert.ok(s.n >= 2 && Math.abs(s.w - s.n * 0.2) < 1e-9 && Math.abs(s.h - s.n * 0.2) < 1e-9);
  assert.equal(sanitize({lowerCladding: "log", wallSplit: "floor"}).lowerCladding, "log");
  assert.equal(barn({wallStyles: {front: {wallCladding: "log"}}}).wallStyles.front.wallCladding, "log");
});

test("the log texture has rounded logs: a dark joint, then a bulge, repeated n times down the wall", () => {
  const spec = surfaceSpec(sanitize({wallCladding: "log", panelSpacing: 0.2}), "walls"), t = genBase({...spec, age: 0}), N = t.N, P = N / spec.n;
  const rowMean = r => { let a = 0; for (let x = 0; x < N; x++) a += t.S[(Math.floor(r) % N) * N + x]; return a / N; };
  const joint = rowMean(1), middle = rowMean(P / 2);
  assert.ok(middle > joint * 1.3, `the log's middle is lighter than the joint (${middle.toFixed(2)} against ${joint.toFixed(2)})`);
  const nextJoint = rowMean(P + 1);
  assert.ok(Math.abs(nextJoint - joint) < 0.2, "the next log starts with a joint too");
  const normalOf = r => t.normal[(Math.floor(r) * N + 4) * 4 + 1];
  assert.notEqual(normalOf(P * 0.2), normalOf(P * 0.8), "the upper and lower half of a log slope opposite ways");
});

test("logs differ in tone, and the surface differs from plain horizontal boards", () => {
  const sp = {n: 6, w: 1.2, h: 1.2, age: 0}, log = genBase({...sp, kind: "log"}), hor = genBase({...sp, kind: "horizontal"});
  const tone = r => { let a = 0; const N = log.N, P = N / 6; for (let y = r * P + P * 0.4; y < r * P + P * 0.6; y++) for (let x = 0; x < N; x++) a += log.S[Math.floor(y) * N + x]; return a / (N * Math.floor(P * 0.2)); };
  assert.ok(new Set([0, 1, 2, 3, 4, 5].map(r => tone(r).toFixed(3))).size > 3, "each log has its own shade");
  assert.ok(log.S.some((v, i) => Math.abs(v - hor.S[i]) > 0.05));
});

test("it weathers like the other wood, and a log wall has no studs behind it", () => {
  assert.ok(AGED_KINDS.includes("log"));
  const N = 128, w = weather({S: new Float32Array(N * N).fill(1), H: new Float32Array(N * N).fill(0.5), Mk: null, N}, "log", 40);
  assert.ok((w.Mk || []).some(v => v > 0) || w.S.some(v => v !== 1), "old logs are marked by age");
  const studs = p => buildGeometry(p).G.fittings.s.filter(s => s === "oldtimber").length;
  assert.equal(studs(barn({wallCladding: "log"})), studs(barn({wallCladding: "plaster"})), "like plaster: solid, nothing behind it");
  assert.ok(studs(barn({wallCladding: "vertical"})) > studs(barn({wallCladding: "log"})) + 200);
});
