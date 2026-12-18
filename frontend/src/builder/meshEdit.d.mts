import type { Mesh } from "./mesh.mjs";
export interface MeshResult { mesh: Mesh; made: Record<number, number> }
export function moveVertices(m: Mesh, vids: number[], d: number[]): Mesh;
export function extrudeFaces(m: Mesh, fids: number[], dist: number): MeshResult;
export function insetFaces(m: Mesh, fids: number[], amount: number): MeshResult;
export function deleteFaces(m: Mesh, fids: number[]): Mesh;
export function subdivideFaces(m: Mesh, fids: number[]): MeshResult;
export function flipFaces(m: Mesh, fids: number[]): Mesh;
export function mergeVertices(m: Mesh, dist?: number): Mesh;
export function loopCut(m: Mesh, edge: number, count?: number): MeshResult & { loop: number[] };
export function bevelEdges(m: Mesh, edges: number[], width: number, segments?: number): MeshResult;
export function slideEdges(m: Mesh, edges: number[], dist: number): Mesh;
export function slideDirection(m: Mesh, edges: number[]): number[] | null;
export function bevelVertices(m: Mesh, vertices: number[], width: number): MeshResult;
export function faceFromVertices(m: Mesh, vertices: number[]): MeshResult;
export function scaleVertices(m: Mesh, vertices: number[], s: number | number[], centre?: number[]): Mesh;
export function rotateVertices(m: Mesh, vertices: number[], axis: 0 | 1 | 2, degrees: number, centre?: number[]): Mesh;
export function fillHoles(m: Mesh, vertices?: number[] | null): MeshResult;
export function mirrorMesh(m: Mesh, axis: 0 | 1 | 2, side?: 1 | -1, eps?: number): MeshResult;
