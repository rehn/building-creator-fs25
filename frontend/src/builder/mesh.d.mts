export interface MeshFace { id: number; v: number[] }
export interface Mesh { v: number[]; f: MeshFace[]; next: number }
export const MAX_VERTICES: number, MAX_FACES: number, MAX_FACE_SIDES: number;
export function cleanMesh(raw: unknown): Mesh;
export function faceNormal(m: Mesh, f: MeshFace): { len: number; unit: number[] };
export function faceCentre(m: Mesh, f: MeshFace): number[];
export function meshBounds(m: Mesh): { min: number[]; max: number[] };
export function meshFaceIds(m: Mesh): number[];
export function planarUv(p: number[], n: number[]): number[];
export function meshGeometry(m: Mesh): { p: number[]; n: number[]; uv: number[]; i: number[] };
export function meshFromGeometry(g: { p: number[]; i: number[] }, names: string[], dy?: number): { mesh: Mesh; names: string[] };
export function cubeMesh(size: number[]): Mesh;
export function planeMesh(size: number[]): Mesh;
export function edgeId(a: number, b: number): number;
export function edgeEnds(id: number): [number, number];
export function meshEdges(m: Mesh): { id: number; faces: number[] }[];
export function latheMesh(profile: number[][], sides?: number): Mesh;
export function hoodMesh(opts?: { radius?: number; height?: number; sides?: number }): Mesh;
