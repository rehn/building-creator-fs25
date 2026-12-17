// Fetches the built-in PBR materials of the modeller from ambientCG (CC0, https://ambientcg.com/) into public/materials/<id>/{color,normal,rough}.jpg
// and writes src/builder/cgMaterials.mjs's list is kept by hand. Run when the list below changes: node scripts/fetch-materials.mjs (needs curl, python3 and sharp, which Next brings).
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";

export const IDS = ["Concrete034", "Concrete031", "Metal032", "Metal049A", "CorrugatedSteel007A", "Rust009", "Wood099", "Planks037A", "Planks023A", "Bricks105", "Bricks108A",
  "Asphalt031", "Plaster003", "Rubber004", "Gravel041", "Rock058", "Tiles107",
  "RoofingTiles014A", "RoofingTiles006", "Ground037", "Grass004", "Gravel023", "Wood066", "WoodFloor043", "Bricks059", "Bricks075A", "PaintedPlaster017", "Concrete042A", "Metal038",
  "CorrugatedSteel005", "Rust003", "PaintedMetal006", "Tiles074", "Leather011", "Fabric030", "PavingStones070", "Moss002"];
const SIZE = 1024, QUALITY = 80;
const out = new URL("../public/materials/", import.meta.url).pathname, work = mkdtempSync(join(tmpdir(), "acg-"));

for (const id of IDS) {
  if (existsSync(join(out, id, "color.jpg")) && (existsSync(join(out, id, "metal.jpg")) || existsSync(join(out, id, "no-metal")))) continue;
  const zip = join(work, id + ".zip"), dir = join(work, id);
  execFileSync("curl", ["-sfL", "-o", zip, `https://ambientcg.com/get?file=${id}_1K-JPG.zip`]);
  execFileSync("python3", ["-m", "zipfile", "-e", zip, dir]);
  const find = suffix => readdirSync(dir).find(f => f.endsWith(suffix));
  mkdirSync(join(out, id), { recursive: true });
  for (const [suffix, name] of [["_Color.jpg", "color"], ["_NormalGL.jpg", "normal"], ["_Roughness.jpg", "rough"]]) {
    const f = find(suffix);
    if (!f) throw new Error(`${id} has no ${suffix}`);
    let img = sharp(join(dir, f)).resize(SIZE, SIZE);
    if (name === "rough") img = img.greyscale();
    await img.jpeg({ quality: QUALITY, mozjpeg: true }).toFile(join(out, id, name + ".jpg"));
  }
  // a metalness map (grey, 255 = bare metal) exists only for materials with metal in them; a marker file says it was looked for
  const mf = find("_Metalness.jpg");
  if (mf) await sharp(join(dir, mf)).resize(SIZE, SIZE).greyscale().jpeg({ quality: QUALITY, mozjpeg: true }).toFile(join(out, id, "metal.jpg"));
  else writeFileSync(join(out, id, "no-metal"), "");
  console.log(id, mf ? "(metalness map)" : "");
}
