export interface Part {
  id: number; name: string; shape: "box" | "cylinder" | "cone" | "sphere" | "pipe" | "bend" | "mesh";
  /** shape "mesh": its own vertices and faces (mesh.mjs) */
  mesh?: import("./mesh.mjs").Mesh;
  /** shape "mesh" made from another shape: what it was (shapeBack) */
  from?: { shape: Exclude<Part["shape"], "mesh">; w: number; h: number; d: number; r: number; seg: number };
  x: number; y: number; z: number; rotX: number; rotY: number; rotZ: number;
  w: number; h: number; d: number; r: number; seg: number; color: string;
  /** pipe and bend: the wall; bend: the radius and angle (degrees) of the arc the pipe follows */
  t?: number; bendR?: number; bendA?: number;
  /** face id -> material id (a face drawn in a material row instead of the part\u2019s colour) */
  faces: Record<string, number>;
  /** face id -> quarter turn of its texture (90, 180 or 270; none = 0) */
  faceRot: Record<string, number>;
  /** face id -> the user’s uv edit of the face (only what differs from none) */
  faceUv: Record<string, FaceUv>;
  /** solid for players and vehicles (default true) */
  collision: boolean;
  /** put on a face: the side of the part that stands on it (axis 0 x, 1 y, 2 z of the part, side -1 or 1); a size change keeps that side where it is */
  anchor?: { axis: 0 | 1 | 2; side: -1 | 1 };
  /** the id of the group (folder) it is in; none: in no group */
  group?: number;
  hidden?: boolean;
}
export interface MaterialTexture { id: string; meters: number; fit: boolean }
export interface Material { id: number; name: string; color: string; texture: MaterialTexture | null; smoothness: number; metalness: number; tint: boolean; roughness: number; occlusion: number; dirt: number; moss: number; rust: number }
export interface Face { id: string; label: string }
export interface Group { id: number; name: string; hidden?: boolean }
export interface BuilderProject { format: string; version: number; kind: "prop"; item: { id: string } | null; materials: Material[]; groups: Group[]; parts: Part[] }
export const FORMAT: string;
export const VERSION: number;
export const MAX_PARTS: number;
export const SHAPES: string[];
export function sanitize(raw?: unknown): BuilderProject;
export function withItemOf(target: BuilderProject, current: BuilderProject): BuilderProject;
export function partMesh(part: Part): { p: number[]; n: number[]; uv: number[]; i: number[] };
export function exportI3d(model: unknown, opts?: { name?: string; withTextures?: boolean }): { i3d: string; doc: unknown; textures: string[] };
export function textureFiles(id: string): { diffuse: string; normal: string; specular: string };
export function partUv(model: BuilderProject, part: Part): number[];
export function faceMaterial(model: BuilderProject, part: Part, faceId: string): Material | null;
export function addPart(model: unknown, extra?: Partial<Part>): BuilderProject;
export function removePart(model: unknown, id: number): BuilderProject;
export function updatePart(model: unknown, id: number, patch: Partial<Part>): BuilderProject;
export function duplicatePart(model: unknown, id: number): BuilderProject;
export function turnMatrix(part: Part): number[][];
export function placedMesh(part: Part): { p: number[]; n: number[]; uv: number[]; i: number[] };
export function groundPart(model: unknown, id: number): BuilderProject;
export const MAX_MATERIALS: number;
export function partFaces(part: Part): Face[];
export function faceOfTriangle(part: Part): string[];
export function faceColor(model: BuilderProject, part: Part, faceId: string): string;
export function addMaterial(model: unknown, extra?: Partial<Material>): BuilderProject;
export function updateMaterial(model: unknown, id: number, patch: Partial<Material>): BuilderProject;
export function removeMaterial(model: unknown, id: number): BuilderProject;
export function setFaceMaterial(model: unknown, partId: number, faceId: string, materialId: number | null): BuilderProject;
/** a move (du, dv, in repeats of the texture), scale (su, sv, not 0, a negative one mirrors) and turn (rot, degrees) of a face’s texture */
export interface FaceUv { du?: number; dv?: number; su?: number; sv?: number; rot?: number; c?: Record<string, [number, number]> }
export function setFaceUv(model: unknown, partId: number, faceId: string, patch: FaceUv): BuilderProject;
export function layoutFaceUvs(model: unknown, partId: number, faceIds: string[], opts?: { gap?: number }): BuilderProject;
export function setFacesMaterial(model: unknown, partId: number, faceIds: string[], materialId: number | null): BuilderProject;
export function groupUvTransform(model: unknown, partId: number, faceIds: string[], opts?: { du?: number; dv?: number; s?: number; rot?: number; centre?: number[] }): BuilderProject;
export function groupUvBox(model: unknown, partId: number, faceIds: string[]): { lo: number[]; hi: number[] } | null;
export function faceUvPoints(points: number[][], t?: FaceUv): number[][];
export function setFaceUvCorner(model: unknown, partId: number, faceId: string, corner: number, offset: [number, number] | null): BuilderProject;
export function transformUv(points: number[][], t?: FaceUv): number[][];
export function faceUvIsland(model: unknown, part: Part, faceId: string): { base: number[][]; tris: number[][] };
export function setFaceRotation(model: unknown, partId: number, faceId: string, deg: number): BuilderProject;
export function updateParts(model: unknown, ids: number[], patch: Partial<Part>): BuilderProject;
export function moveParts(model: unknown, ids: number[], by: [number, number, number]): BuilderProject;
export function removeParts(model: unknown, ids: number[]): BuilderProject;
export function duplicateParts(model: unknown, ids: number[]): { model: BuilderProject; ids: number[] };
export function groundParts(model: unknown, ids: number[]): BuilderProject;
export function eulerOf(R: number[][]): { rotX: number; rotY: number; rotZ: number };
export function centreOf(part: Part): [number, number, number];
export function pivotOf(model: unknown, ids: number[], kind: string): [number, number, number];
export function scaleParts(model: unknown, ids: number[], opts?: { axis?: "x" | "y" | "z" | "all"; k?: number; pivot?: number[] }): BuilderProject;
export function rotateParts(model: unknown, ids: number[], opts?: { axis?: "x" | "y" | "z"; angle?: number; pivot?: number[] }): BuilderProject;
export function mirrorParts(model: unknown, ids: number[], opts?: { axis?: "x" | "y" | "z"; at?: number; copy?: boolean }): { model: BuilderProject; ids: number[] };
export function revolveParts(model: unknown, ids: number[], opts?: { axis?: "x" | "y" | "z"; pivot?: number[]; count?: number; sweep?: number }): { model: BuilderProject; ids: number[] };
export const MAX_GROUPS: number;
export function nextName(parts: Part[], shape: string): string;
export function copyName(parts: Part[], name: string, suffix?: string): string;
export function addGroup(model: unknown, name?: string): { model: BuilderProject; id: number | null };
export function renameGroup(model: unknown, id: number, name: string): BuilderProject;
export function removeGroup(model: unknown, id: number, opts?: { withParts?: boolean }): BuilderProject;
export function isHidden(model: BuilderProject, part: Part): boolean;
export function setHidden(model: unknown, ids: number[], hidden: boolean): BuilderProject;
export function setGroupHidden(model: unknown, id: number, hidden: boolean): BuilderProject;
export function setGroupOf(model: unknown, ids: number[], groupId: number | null): BuilderProject;
export function inGroups(model: BuilderProject, entries: { part: Part; node: unknown }[]): unknown[];
export function addHood(model: unknown, opts?: { radius?: number; height?: number; sides?: number; [k: string]: unknown }): BuilderProject;
export function addPlane(model: unknown, opts?: { w?: number; d?: number; [k: string]: unknown }): BuilderProject;
export function toMeshPart(model: unknown, id: number): BuilderProject;
export function shapeBack(model: unknown, id: number): BuilderProject;
export function editMesh(model: unknown, id: number, op: (mesh: import("./mesh.mjs").Mesh) => import("./mesh.mjs").Mesh | { mesh: import("./mesh.mjs").Mesh; made?: Record<number, number> }): BuilderProject;
