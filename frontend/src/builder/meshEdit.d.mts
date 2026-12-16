import type { Mesh } from "./mesh.mjs";
export interface MeshResult { mesh: Mesh; made: Record<number, number> }
export function moveVertices(m: Mesh, vids: number[], d: number[]): Mesh;
export function extrudeFaces(m: Mesh, fids: number[], dist: number): MeshResult;
export function insetFaces(m: Mesh, fids: number[], amount: number): MeshResult;
export function deleteFaces(m: Mesh, fids: number[]): Mesh;
export function subdivideFaces(m: Mesh, fids: number[]): MeshResult;
export function flipFaces(m: Mesh, fids: number[]): Mesh;
export function mergeVertices(m: Mesh, dist?: number): Mesh;
export function loopCut(m: Mesh, edge: number, count?: number): MeshResult;
export function bevelEdges(m: Mesh, edges: number[], width: number): MeshResult;
