import type { BuilderProject, Part, Material } from "./model.mjs";
export const BAND_WIDTH: number, MAX_BANDS: number, MASK_HEIGHT: number;
export interface WeatherPlan { dirt: "dirt" | "rust"; moss: "moss" | "rust"; shared: boolean; rust: boolean }
export interface WeatherProfiles { bands: { dirt: number; moss: number }[]; bandOf(row: Material | null): number; plan: WeatherPlan }
export interface WeatherBounds { h: number; len: number; x0: number; z0: number }
export function bandCount(profiles: WeatherProfiles): number;
export function weatherMask(y: number, along: number, reach: number, seed?: number): number;
export function weatherProfiles(model: unknown): WeatherProfiles | null;
export function weatherBounds(model: unknown): WeatherBounds;
export function weatherUv(model: unknown, part: Part, profiles: WeatherProfiles, bounds: WeatherBounds): number[];
export function weatherMaskPixels(profiles: WeatherProfiles, bounds: WeatherBounds): { width: number; height: number; rgba: Uint8ClampedArray };
export function weatherShader(shader: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }, maskUniform: { value: unknown }, colours?: { red?: number[]; blue?: number[] }): void;
