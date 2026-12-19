// The registry of the mod's game functions (docs/PLAN_FUNKTIONER.md): what each function IS, written once. A function is something a mod can do in the game (the player sleeps, repairs, buys
// vehicles, sells grain ...) and it is made of game objects (boxes in the mod's plan, editor/objects.mjs). The lists the rest of the app uses are made from this one: the groups of object types
// (objects.mjs SHARED_GROUPS), the groups of the mod page (lib/modObjects.mjs GROUPS) and the types of placeable to choose from (PLACEABLE_TYPES). How a function is exported (its nodes and XML) stays in
// kinds/gameobjects.mjs SHARED, under the same id; a test keeps the two together. Pure data and no imports, so that objects.mjs can use it without a cycle.
//
//   id            the group's id (also the key of SHARED)
//   name          what the group is called on the mod page
//   category      one of CATEGORIES (how the mod page will sort them)
//   types         the object types it owns: they go together (a shop counter needs its delivery place)
//   gameType      the game's own placeable type for a mod with just this function; null when the game has none and the mod defines it
//   placeableName what the choice of placeable type is called (the game's type is added after it by the page)

/** How the functions are sorted on the mod page (tabs with a count; a category with nothing to add is not shown). */
export const CATEGORIES = [
  {id: "animals", name: "Animals"},
  {id: "trade", name: "Buy and sell"},
  {id: "production", name: "Production"},
  {id: "services", name: "Services"},
  {id: "storage", name: "Storage"},
];

/** The functions every mod can have, in the order the mod page lists them. */
export const FUNCTIONS = [
  {id: "sleep", name: "Sleep point", category: "services", types: ["sleep"], gameType: "farmhouse", placeableName: "Farmhouse: the player can sleep"},
  {id: "workshop", name: "Vehicle workshop", category: "services", types: ["workshop", "workshopplayer"], gameType: "garageWorkshopSolarPanels", placeableName: "Garage with a workshop"},
  {id: "vehicleshop", name: "Vehicle shop", category: "services", types: ["counter", "spawn"], gameType: null, placeableName: "Vehicle shop: the mod defines its type"},
  {id: "intake", name: "Grain intake", category: "trade", types: ["intake"], gameType: "sellingStation", placeableName: "Selling point: grain intake"},
  {id: "pump", name: "Fuel area", category: "trade", types: ["pump"], gameType: "buyingStation", placeableName: "Buying station: fuel area"},
  {id: "warehouse", name: "Pallet shop", category: "trade", types: ["palletcounter", "palletspawn", "unload"], gameType: "warehouse", placeableName: "Warehouse: pallet shop"},
  {id: "manureheap", name: "Manure heap", category: "storage", types: ["heap", "heaptip", "heapload", "heapinfo"], gameType: "manureHeap", placeableName: "Manure heap"},
  {id: "liquidmanure", name: "Liquid manure tank", category: "storage", types: ["tank", "tankplane", "tankinfo"], gameType: "siloExtension", placeableName: "Liquid manure tank"},
];

/** The object types of each function, by id (objects.mjs SHARED_GROUPS). */
export const GROUP_TYPES = Object.fromEntries(FUNCTIONS.map(f => [f.id, f.types]));
/** The function with this id, or undefined. */
export const functionOf = id => FUNCTIONS.find(f => f.id === id);
