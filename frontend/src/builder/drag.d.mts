export const SNAP: number;
export function snapTo(v: number, step?: number): number;
export function rayPlane(origin: number[], dir: number[], point: number[], normal: number[]): number[] | null;
export function dragTarget(start: number[], from: number[], to: number[], vertical?: boolean): number[];
export function rectsOverlap(a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }): boolean;
export function screenRect(pts: number[][]): { x0: number; y0: number; x1: number; y1: number };
export function toggleId(ids: number[], id: number): number[];
export function rangeIds(a: number, b: number): number[];
