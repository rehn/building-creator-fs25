// The Faces card (Lars, 2026-12-19): Material and Rotation as two rows with a label and a select, for one face or several, and the UV window shows every chosen face when several are chosen (a source check: the page needs a browser).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => readFileSync(new URL(f, import.meta.url), "utf8"), builder = read("../src/builder/Builder.tsx"), uv = read("../src/builder/UvWindow.tsx"), css = read("../src/app/globals.css");

test("the card has the rows Material and Rotation (a label and a select each), for one face or several chosen ones", () => {
  assert.match(builder, /className="frow"><span>\{t\("Material"\)\}/);
  assert.match(builder, /className="frow"><span>\{t\("Rotation"\)\}/);
  assert.doesNotMatch(builder, /Material of this face/); assert.doesNotMatch(builder, /Turn the texture/);
  assert.match(css, /\.frow \{[^}]*grid-template-columns/);
  assert.match(builder, /setFacesMaterial\(model, part\.id, faceSel/);   // (several faces: all of them)
});

test("with several faces chosen the window draws all of them (UvPreview), with one face it is the editing window", () => {
  assert.match(builder, /faceSel\.length > 1 && <UvPreview/);
  assert.match(builder, /<UvWindow model=\{model\} part=\{part\} face=\{face\}/);
  assert.match(uv, /export function UvPreview/); assert.match(uv, /faceUvPoints\(base, part\.faceUv/);
});
