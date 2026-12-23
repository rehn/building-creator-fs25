import type { BuilderModel } from "./Builder";
export function projectFileText(model: unknown): string;
export function readProjectFile(text: string): { ok: true; model: BuilderModel; leftOut: number; textures: string[] } | { ok: false; error: "notjson" | "notproject" | "toonew" };
