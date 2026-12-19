import type { BuilderProject } from "./model.mjs";
export interface BuilderView {
  show(model: BuilderProject, selectedId: number | number[] | null, selectedFace?: string | string[] | null, edit?: { kind: "vertex" | "edge" | "face"; sel: number[]; slideDir?: number[]; extrudeDir?: number[]; soft?: number[] } | null): void;
  frame(model: BuilderProject): void;
  setTexture(id: string, picture: { width: number; height: number; rgba: Uint8Array | Uint8ClampedArray; normal?: Uint8Array | Uint8ClampedArray; rough?: Uint8Array | Uint8ClampedArray; metal?: Uint8Array | Uint8ClampedArray; ao?: Uint8Array | Uint8ClampedArray }): void;
  hasTexture(id: string): boolean;
  /** "object": a click chooses a part and a drag moves it; "material": a click chooses a face of a part. */
  setMode(mode: "object" | "material"): void;
  /** the steps of a move (metres) and a turn (degrees) that dragging snaps to; 0 is free */
  setSnap(move: number, angle: number): void;
  setWireframe(on: boolean): void;
  /** the handles shown: "move" (arrows), "rotate" (rings) or "none" */
  setTool(name: "move" | "rotate" | "scale" | "none"): void;
  setLook(name: "front" | "side" | "top" | "corner"): void;
  snapshot(): string | null;
  picture(size: number): Promise<{ width: number; height: number; rgba: Uint8ClampedArray } | null>;
  dispose(): void;
}
export function createBuilderView(canvas: HTMLCanvasElement, opts?: { onPick?: (id: number | null, face: string | null, how: { add: boolean }) => void; onSelect?: (ids: number[], add: boolean) => void; onMoveEnd?: (id: number, at: { x: number; y: number; z: number }) => void; onSlide?: (ids: number[], by: number[]) => void; onEditPick?: (ids: number[], add: boolean) => void; onEditSlide?: (by: number[]) => void; onEditExtrude?: (distance: number) => void; onScale?: (ids: number[], axis: "x" | "y" | "z" | "all", factor: number, pivot: number[]) => void; onEditTurn?: (axis: "x" | "y" | "z", degrees: number) => void; onEditScale?: (axis: "x" | "y" | "z" | "all", factor: number) => void; onEditSlideLoop?: (by: number) => void; onTurn?: (ids: number[], axis: "x" | "y" | "z", degrees: number, pivot: number[]) => void }): BuilderView;
