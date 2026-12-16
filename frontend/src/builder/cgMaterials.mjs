// The built-in realistic materials of the modeller: photographed PBR surfaces from ambientCG (https://ambientcg.com/, licence CC0), 1K maps in public/materials/<asset>/
// color.jpg, normal.jpg (OpenGL) and rough.jpg, made by scripts/fetch-materials.mjs. A material row's texture id is "cg" + the asset in lower case. The maps are read in the browser
// (lib/textureMaps.ts). Pure, no DOM. metalness is what a row gets when the material is chosen; meters is the real size of one repeat.
export const CG_MATERIALS = [
  {asset: "Concrete034", label: "Concrete, smooth", meters: 1.5, metalness: 0},
  {asset: "Concrete031", label: "Concrete, rough", meters: 1.5, metalness: 0},
  {asset: "Plaster003", label: "Plaster", meters: 1.5, metalness: 0},
  {asset: "Bricks105", label: "Bricks, old", meters: 1.2, metalness: 0},
  {asset: "Bricks108A", label: "Bricks, red", meters: 1.2, metalness: 0},
  {asset: "Wood099", label: "Wood", meters: 1, metalness: 0},
  {asset: "Planks037A", label: "Planks, weathered", meters: 1.2, metalness: 0},
  {asset: "Planks023A", label: "Planks, painted", meters: 1.2, metalness: 0},
  {asset: "Metal032", label: "Metal, worn", meters: 1, metalness: 0.9},
  {asset: "Metal049A", label: "Metal, brushed", meters: 1, metalness: 0.9},
  {asset: "CorrugatedSteel007A", label: "Corrugated steel", meters: 1.5, metalness: 0.8},
  {asset: "Rust009", label: "Rust", meters: 1, metalness: 0.4},
  {asset: "Asphalt031", label: "Asphalt", meters: 2, metalness: 0},
  {asset: "Gravel041", label: "Gravel", meters: 1, metalness: 0},
  {asset: "Rock058", label: "Rock", meters: 2, metalness: 0},
  {asset: "Rubber004", label: "Rubber", meters: 0.5, metalness: 0},
  {asset: "Tiles107", label: "Tiles", meters: 1, metalness: 0},
];

const BY_ID = new Map(CG_MATERIALS.map(m => ["cg" + m.asset.toLowerCase(), m]));
/** The texture id of a material (a plain id: lower case and digits, as the model keeps). */
export const cgTextureId = asset => "cg" + asset.toLowerCase();
/** The material of a texture id ({asset, label, meters, metalness}), or null for any other id. */
export const parseCgTextureId = id => BY_ID.get(id) ?? null;
/** Where the three pictures of a material are served from. */
export const cgMapUrls = asset => ({color: `/materials/${asset}/color.jpg`, normal: `/materials/${asset}/normal.jpg`, rough: `/materials/${asset}/rough.jpg`});
