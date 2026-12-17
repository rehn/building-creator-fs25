import type { Material } from "./model.mjs";
export interface MaterialPreview {
  setTexture(id: string, picture: { width: number; height: number; rgba: Uint8Array | Uint8ClampedArray; normal?: Uint8Array | Uint8ClampedArray; rough?: Uint8Array | Uint8ClampedArray; metal?: Uint8Array | Uint8ClampedArray; ao?: Uint8Array | Uint8ClampedArray }): void;
  hasTexture(id: string): boolean;
  show(row: Material | null): void;
  dispose(): void;
}
export function createMaterialPreview(canvas: HTMLCanvasElement): MaterialPreview;
