import type { Mesh } from "./mesh.mjs";
export type ObjResult = { mesh: Mesh; size: number[]; error?: undefined } | { error: "empty"; mesh?: undefined } | { error: "toomany"; vertices: number; faces: number; mesh?: undefined } | { error: "toolarge"; size: number; mesh?: undefined };
export function meshFromObj(text: string, opts?: { scale?: number }): ObjResult;
