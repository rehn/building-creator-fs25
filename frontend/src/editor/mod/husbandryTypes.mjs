// The game's husbandry placeable types: which of the game's parts each has, and which of the app's game objects the game reads for it.
// The types and their parts are copied from the game's dataS/placeableTypes.xml (uploaded by Lars as xmlDoku, 2026-12-07; the test compares with that file when it is at hand).
// What a part does is from its name and from the XML of the game's own barns, not from the game's scripts (they are not at hand): the labels and the `objects` below are the app's reading.
// Pure, no DOM.

/** The parts every husbandry has (the game's baseHusbandry, on top of simplePlaceable). */
const BASE = ["husbandry", "husbandryAnimals", "husbandryFood", "husbandryFence", "infoTrigger", "solarPanels", "incomePerHour"];

/** The game's husbandry types: {animal, parent, own: the parts it has itself on top of its parent's}. */
export const HUSBANDRY_TYPES = {
  cowHusbandryPasture: {animal: "cow", parent: "baseHusbandry", own: ["husbandryWater", "husbandryMeadow"]},
  cowHusbandryPastureStraw: {animal: "cow", parent: "baseHusbandry", own: ["husbandryWater", "husbandryMeadow", "husbandryStraw"]},
  cowHusbandryBarn: {animal: "cow", parent: "baseHusbandry", own: ["husbandryWater", "husbandryStraw", "husbandryLiquidManure", "husbandryMeadow"]},
  cowHusbandryBarnMilk: {animal: "cow", parent: "baseHusbandry", own: ["husbandryWater", "husbandryMilk", "husbandryStraw", "husbandryLiquidManure", "husbandryMeadow"]},
  cowHusbandry: {animal: "cow", parent: "cowHusbandryBarnMilk", own: []},
  cowHusbandryBarnMilkFeedingRobot: {animal: "cow", parent: "cowHusbandry", own: ["husbandryFeedingRobot"]},
  sheepHusbandry: {animal: "sheep", parent: "baseHusbandry", own: ["husbandryWater", "husbandryPallets", "husbandryMeadow"]},
  pigHusbandryPasture: {animal: "pig", parent: "baseHusbandry", own: ["husbandryWater", "husbandryMeadow"]},
  pigHusbandry: {animal: "pig", parent: "baseHusbandry", own: ["husbandryLiquidManure", "husbandryWater", "husbandryStraw", "husbandryMeadow"]},
  horseHusbandryPasture: {animal: "horse", parent: "baseHusbandry", own: ["husbandryWater", "husbandryMeadow"]},
  horseHusbandry: {animal: "horse", parent: "baseHusbandry", own: ["husbandryWater", "husbandryStraw", "husbandryMeadow"]},
  chickenHusbandry: {animal: "chicken", parent: "baseHusbandry", own: ["husbandryPallets"]},
  chickenHusbandryPasture: {animal: "chicken", parent: "baseHusbandry", own: ["husbandryPallets", "husbandryMeadow"]},
};

/** The parts: a label for the person, and the app's game objects the game reads for it (objects.mjs OBJECT_TYPES). */
export const SPECIALIZATIONS = {
  husbandry: {label: "Husbandry", objects: []},
  husbandryAnimals: {label: "Animals", objects: ["loading"]},
  husbandryFood: {label: "Feed", objects: ["food", "bales"]},
  husbandryFence: {label: "Fence", objects: ["pasture"]},
  infoTrigger: {label: "Info box", objects: []},
  solarPanels: {label: "Solar panels", objects: []},
  incomePerHour: {label: "Income per hour", objects: []},
  husbandryWater: {label: "Water", objects: []},
  husbandryMeadow: {label: "Pasture meadow", objects: []},
  husbandryStraw: {label: "Straw bedding", objects: ["straw"]},
  husbandryLiquidManure: {label: "Liquid manure", objects: []},
  husbandryMilk: {label: "Milk", objects: []},
  husbandryPallets: {label: "Pallets", objects: ["pallets"]},
  husbandryFeedingRobot: {label: "Feeding robot", objects: []},
};

/** All the parts a type has, its parents' first, each once; [] for a type that is not a husbandry's. */
export function specializationsOf(name) {
  const t = HUSBANDRY_TYPES[name];
  if (!t) return [];
  return [...new Set([...(t.parent === "baseHusbandry" ? BASE : specializationsOf(t.parent)), ...t.own])];
}

/** The parts the app writes no XML for yet (the milk's robots and configurations, the feeding robot): a type that has one is shown but not offered. */
const UNWRITTEN = ["husbandryMilk", "husbandryFeedingRobot"];
/** What a type is: {name, animal, parent, specializations, functions: [{spec, label}], objects: the app's game objects the game reads for it}; null for a type that is not one. */
export function typeInfo(name) {
  const t = HUSBANDRY_TYPES[name];
  if (!t) return null;
  const specs = specializationsOf(name), known = specs.filter(s => SPECIALIZATIONS[s]);
  return {name, animal: t.animal, parent: t.parent, specializations: specs,
    writable: !specs.some(s => UNWRITTEN.includes(s)),
    functions: known.map(spec => ({spec, label: SPECIALIZATIONS[spec].label})),
    objects: [...new Set(known.flatMap(s => SPECIALIZATIONS[s].objects))]};
}

/** The types of an animal ("cow", "sheep", "pig", "horse", "chicken"): [typeInfo]. */
export const typesFor = animal => Object.keys(HUSBANDRY_TYPES).filter(n => HUSBANDRY_TYPES[n].animal === animal).map(typeInfo);

/** Does the type read this game object? true / false; null when the object has nothing to do with a husbandry or the type is not one. */
export function typeSupports(name, objectType) {
  if (!Object.values(SPECIALIZATIONS).some(s => s.objects.includes(objectType))) return null;
  return HUSBANDRY_TYPES[name] ? typeInfo(name).objects.includes(objectType) : null;
}

const OF_MOD = {hens: "chicken", cows: "cow", sheep: "sheep"};
/** The types a mod's animals ("hens", "cows", "sheep") can have that the app writes all the parts of: [typeInfo]. */
export const usableTypes = animal => (OF_MOD[animal] ? typesFor(OF_MOD[animal]).filter(t => t.writable) : []);

/** The types of the game's objects in `objects` ([{type}]) that the chosen type does not read: the game ignores them without a word. */
export const objectProblemsOf = (name, objects) => [...new Set((objects || []).map(o => o.type))].filter(t => typeSupports(name, t) === false);

/** The type the app writes when the person chose none: the pen of the animal's, the barn with the straw for a cow yard that has a straw area. */
export const autoType = (animal, objects) => (animal === "cows" ? ((objects || []).some(o => o.type === "straw") ? "cowHusbandryBarn" : "cowHusbandryPasture") : animal === "sheep" ? "sheepHusbandry" : "chickenHusbandryPasture");
