// What the /mods pages do to a mod's list of posts before it is saved. A post is a building or a prop (both are projects: a prop is a project of
// kind "prop") with its place in the mod's plan and the mod type it is generated with ("" = as the building is). The server keeps the list
// (backend/internal/store/mods.go) and gives each post its id and its name; these functions never change the list they are given.

/** Metres between two new posts, so a thing added is not put on top of another. */
const GAP = 12;

/** The list with a new post for the project `ref` (a plain one, further along the row); the same list if it is in the mod already. */
export function addPost(items, kind, ref) {
  if (kind !== "prop" && items.some(p => p.ref === ref)) return items;   // (a building is once in a mod; a prop can be put out as many times as wanted)
  return [...items, {id: "", kind, ref, type: "", x: items.length * GAP, z: 0, y: 0, rot: 0}];
}

export const removePost = (items, id) => items.filter(p => p.id !== id);

export const setPostType = (items, id, type) => items.map(p => p.id === id ? {...p, type} : p);

/** The post with its place changed: any of x, z, y (metres; y is how high above the ground it stands) and rot (degrees, kept in 0 to 360). */
export const placePost = (items, id, place) => items.map(p => p.id === id ? {...p, ...place, ...(place.rot === undefined ? {} : {rot: ((place.rot % 360) + 360) % 360})} : p);

/** How many buildings and props the mod holds (the counts on its tabs). */
export function countsOf(items) {
  const n = {building: 0, prop: 0};
  for (const p of items) if (p.kind in n) n[p.kind]++;
  return n;
}

/** The projects that can be added as `kind` ("building" or "prop"): the buildings the mod does not hold yet, and every prop (the same prop can be added again). */
export function choices(projects, items, kind) {
  const held = new Set(items.map(p => p.ref));
  return projects.filter(h => ((h.kind || "house") === "prop") === (kind === "prop") && (kind === "prop" || !held.has(h.id)));
}

/** The list as the server takes it (it works out the names and what is missing itself). */
export const payload = items => items.map(({id, kind, ref, type, x, z, y = 0, rot}) => ({id, kind, ref, type, x, z, y, rot}));

/** What undo and redo on the mod's page keep of a mod: its posts (as they are saved) and its plan data (the game objects, the animals, the inside). Not the name, the folder or the preview. */
export const modState = mod => ({items: payload((mod && mod.items) || []), data: (mod && mod.data) || {}});
/** Whether two such states are the same (a save that changed nothing is not a step). */
export const sameModState = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Whether the mod holds nothing: no building or prop and no game object (a mod of game objects alone can be generated). */
export const isEmpty = (items, objects) => !(items && items.length) && !(objects && objects.length);

