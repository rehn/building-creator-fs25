// The app's folders are one list for the buildings, the props and the mods (backend/internal/store/folders.go): the ones that were made, and the ones something is in.
/** The names of several lists of folders as one: no empty name, none twice, in order. */
export const folderNames = (...lists) => [...new Set(lists.flatMap(l => l ?? []).filter(Boolean))].sort((a, b) => a.localeCompare(b));

/**
 * What a list with folder tabs shows. sel is the tab asked for: "*" all, "" what is in no folder, or a folder; a tab that has nothing to show any more (a folder that is gone,
 * "no folder" when nothing is loose or there are no folders) falls back to all. `folderOf` says which folder an item is in ("" or missing: none).
 */
export function folderView(list, folders, sel, folderOf = x => x.folder ?? "") {
  const hasLoose = list.some(x => !folderOf(x));
  const now = sel === "*" || (sel === "" ? hasLoose && folders.length > 0 : folders.includes(sel)) ? sel : "*";
  return { hasLoose, now, shown: list.filter(x => now === "*" || folderOf(x) === now) };
}
