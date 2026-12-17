// How a material row looks in the three.js views (the part view and the material preview): the parameters of a MeshStandardMaterial. Pure, no three.js.
// row: a material row (or null: a face without one); map: the row's loaded texture (userData.normal / rough / metal are a realistic material's other maps) or null; fallbackColor: what a face without a texture is drawn in.

/** -> {map?, color?, normalMap?, roughnessMap?, metalnessMap?, roughness, metalness, envMapIntensity} */
export function standardParams(row, map, fallbackColor) {
  const rough = map?.userData?.rough, smooth = row ? row.smoothness : 0.3;
  return {
    ...(map ? {map, ...(rough && row.tint ? {color: row.color} : {})} : {color: fallbackColor}),   // (a realistic material is tinted by the row's colour when it asks)
    ...(map?.userData?.normal ? {normalMap: map.userData.normal} : {}),
    ...(rough ? {roughnessMap: rough} : {}),   // (with a roughness map the map gives the shine, as in the export)
    ...(map?.userData?.metal ? {metalnessMap: map.userData.metal} : {}),
    ...(map?.userData?.hasAlpha ? {alphaTest: 0.5} : {}),   // (a picture with holes: the game cuts at alpha 0.5)
    ...(map?.userData?.ao ? {aoMap: map.userData.ao, aoMapIntensity: row.occlusion} : {}),   // (an occlusion map: three reads the red channel and the second uv set)
    roughness: rough ? row.roughness : 1 - smooth,
    metalness: row ? row.metalness : 0,
    envMapIntensity: 0.25 + 0.6 * smooth ** 2,
  };
}
