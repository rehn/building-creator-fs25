// The built-in realistic materials of the modeller: photographed PBR surfaces from ambientCG (https://ambientcg.com/, licence CC0), 1K maps in public/materials/<asset>/
// color.jpg, normal.jpg (OpenGL) and rough.jpg, made by scripts/fetch-materials.mjs. A material row's texture id is "cg" + the asset in lower case. The maps are read in the browser
// (lib/textureMaps.ts). Pure, no DOM. metalness is what a row gets when the material is chosen (metalMap: there is a metal.jpg, then a row starts at 1 and the map decides where the metal is); aoMap: there is an ao.jpg (ambient occlusion); meters is the real size of one repeat.
export const CG_MATERIALS = [
  {asset: "Concrete034", label: "Concrete, smooth", meters: 1.5, metalness: 0},
  {asset: "Concrete031", label: "Concrete, rough", meters: 1.5, metalness: 0, aoMap: true},
  // (four that repeat without showing it: even grain or speckle, no joints or blotches that stand out when the picture is laid in a grid; Lars, 2026-12-19)
  {asset: "Concrete025", label: "Concrete, speckled", meters: 1.2, metalness: 0, aoMap: true},
  {asset: "Concrete020", label: "Concrete, plain grey", meters: 1.5, metalness: 0},
  {asset: "Concrete037", label: "Concrete, fine grain", meters: 1.2, metalness: 0, aoMap: true},
  {asset: "Concrete027", label: "Concrete, streaked", meters: 1.5, metalness: 0, aoMap: true},
  {asset: "Plaster003", label: "Plaster", meters: 1.5, metalness: 0},
  {asset: "Bricks105", label: "Bricks, old", meters: 1.2, metalness: 0, aoMap: true},
  {asset: "Bricks108A", label: "Bricks, red", meters: 1.2, metalness: 0, aoMap: true},
  {asset: "Wood099", label: "Wood", meters: 1, metalness: 0},
  {asset: "Planks037A", label: "Planks, weathered", meters: 1.2, metalness: 0, metalMap: true, aoMap: true},
  {asset: "Planks023A", label: "Planks, painted", meters: 1.2, metalness: 0, metalMap: true, aoMap: true},
  {asset: "Metal032", label: "Metal, worn", meters: 1, metalness: 0.9, metalMap: true},
  {asset: "Metal049A", label: "Metal, brushed", meters: 1, metalness: 0.9, metalMap: true},
  {asset: "CorrugatedSteel007A", label: "Corrugated steel", meters: 1.5, metalness: 0.8, metalMap: true, aoMap: true},
  {asset: "Rust009", label: "Rust", meters: 1, metalness: 0.4, aoMap: true},
  {asset: "Asphalt031", label: "Asphalt", meters: 2, metalness: 0, aoMap: true},
  {asset: "Gravel041", label: "Gravel", meters: 1, metalness: 0, aoMap: true},
  {asset: "Rock058", label: "Rock", meters: 2, metalness: 0, aoMap: true},
  {asset: "Rubber004", label: "Rubber", meters: 0.5, metalness: 0},
  {asset: "Tiles107", label: "Tiles", meters: 1, metalness: 0, aoMap: true},
  {asset: "RoofingTiles014A", label: "Roof tiles, clay", meters: 1, metalness: 0, aoMap: true},
  {asset: "RoofingTiles006", label: "Roof tiles, terracotta", meters: 1, metalness: 0, aoMap: true},
  {asset: "Ground037", label: "Grass and soil", meters: 2, metalness: 0, aoMap: true},
  {asset: "Grass004", label: "Grass", meters: 2, metalness: 0, aoMap: true},
  {asset: "Gravel023", label: "Gravel, pale", meters: 1, metalness: 0, aoMap: true},
  {asset: "Wood066", label: "Wood, dark", meters: 1, metalness: 0},
  {asset: "WoodFloor043", label: "Planks, old", meters: 1.2, metalness: 0, metalMap: true, aoMap: true},
  {asset: "Bricks059", label: "Bricks, red with pale mortar", meters: 1.2, metalness: 0, aoMap: true},
  {asset: "Bricks075A", label: "Stone wall", meters: 1.5, metalness: 0, aoMap: true},
  {asset: "PaintedPlaster017", label: "Plaster, white", meters: 1.5, metalness: 0},
  {asset: "Concrete042A", label: "Concrete, dark", meters: 1.5, metalness: 0, metalMap: true, aoMap: true},
  {asset: "Metal038", label: "Metal, dull grey", meters: 1, metalness: 0.9, metalMap: true},
  {asset: "CorrugatedSteel005", label: "Steel, grey", meters: 1.5, metalness: 0.8, metalMap: true, aoMap: true},
  {asset: "Rust003", label: "Rust, red-brown", meters: 1, metalness: 0.4, metalMap: true},
  {asset: "PaintedMetal006", label: "Metal, peeling green paint", meters: 1, metalness: 0.5, metalMap: true, aoMap: true},
  {asset: "Tiles074", label: "Tiles, black and white", meters: 1, metalness: 0},
  {asset: "Leather011", label: "Leather, red", meters: 0.5, metalness: 0},
  {asset: "Fabric030", label: "Fabric, grey", meters: 0.5, metalness: 0, aoMap: true},
  {asset: "PavingStones070", label: "Cobblestones", meters: 1.5, metalness: 0, aoMap: true},
  {asset: "Moss002", label: "Moss", meters: 1, metalness: 0, aoMap: true},
  {asset: "Metal011", label: "Galvanized sheet", meters: 1, metalness: 0.9, metalMap: true},
  {asset: "Metal001", label: "Galvanized, spangled", meters: 1, metalness: 0.9, metalMap: true},
];

const BY_ID = new Map(CG_MATERIALS.map(m => ["cg" + m.asset.toLowerCase(), m]));
/** The texture id of a material (a plain id: lower case and digits, as the model keeps). */
export const cgTextureId = asset => "cg" + asset.toLowerCase();
/** The material of a texture id ({asset, label, meters, metalness}), or null for any other id. */
export const parseCgTextureId = id => BY_ID.get(id) ?? null;
/** Where the pictures of a material are served from: the 1K maps, or with quality "2k" the 2048 pixel ones (in 2k/, for the export). metal and ao are there only for the materials with metalMap / aoMap. */
export const cgMapUrls = (asset, quality = "1k") => { const d = `/materials/${asset}/${quality === "2k" ? "2k/" : ""}`; return {color: d + "color.jpg", normal: d + "normal.jpg", rough: d + "rough.jpg", metal: d + "metal.jpg", ao: d + "ao.jpg"}; };
