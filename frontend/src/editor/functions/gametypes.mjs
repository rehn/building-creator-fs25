// The specializations each of the game's placeable types has of its own on top of simplePlaceable (sdk/xmlDoku/placeableTypes.xml). Pure data.
export const GAME_TYPES = {
  farmhouse: ["farmhouse", "wardrobe", "cartridgePlayer", "npcSpot"],
  garageWorkshopSolarPanels: ["workshop", "solarPanels", "incomePerHour"],
  sellingStation: ["sellingStation"],
  buyingStation: ["buyingStation"],
  warehouse: ["sellingStation", "palletBuyingStation"],
  manureHeap: ["manureHeap"],
  siloExtension: ["siloExtension"],
};

