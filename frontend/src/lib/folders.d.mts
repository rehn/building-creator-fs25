export function folderNames(...lists: ((string | undefined)[] | undefined)[]): string[];
export function folderView<T>(list: T[], folders: string[], sel: string, folderOf?: (x: T) => string): { hasLoose: boolean; now: string; shown: T[] };
