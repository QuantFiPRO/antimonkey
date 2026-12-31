/** Persisted anchors are epoch milliseconds and price, never viewport pixels. */
export interface Anchor { time: number; price: number }
export interface Pixel { x: number; y: number }
export interface Bounds { x: number; y: number; width: number; height: number }
export type Primitive = "text" | "line" | "rectangle" | "ellipse" | "spotlight" | "curve" | "horizontal";
export interface DrawingStyle {
  color: string;
  width: number;
  opacity: number;
  dash: "solid" | "dashed" | "dotted";
  arrows: "none" | "start" | "end" | "both";
  fill: string;
  fillOpacity: number;
  fontSize: number;
  bold: boolean;
  align: "left" | "center" | "right";
  textColor: string;
  padding: number;
  radius: number;
}
export interface Drawing {
  id: string;
  kind: Primitive;
  points: Anchor[];
  style: DrawingStyle;
  text: string;
  locked: boolean;
}
export interface DrawingDocument {
  version: 1;
  objects: Drawing[];
  spotlight: { color: string; opacity: number };
}
export interface CoordinateFrame {
  /** Changes only when geometry changes, not on ordinary chart tooltip redraws. */
  key: string;
  width: number;
  height: number;
  plot: Bounds;
  project(point: Anchor): Pixel;
  unproject(point: Pixel): Anchor;
}
export interface TextEdit { drawing: Drawing; isNew: boolean }
export interface AnnotationState {
  document: DrawingDocument;
  tool: Primitive | null;
  selectedId: string | null;
  editor: TextEdit | null;
  defaults: DrawingStyle;
  canUndo: boolean;
  canRedo: boolean;
  storageError: string | null;
}
export const DEFAULT_STYLE: DrawingStyle = {
  color: "#22d3ee", width: 2, opacity: 1, dash: "solid", arrows: "none",
  fill: "#22d3ee", fillOpacity: 0.12, fontSize: 14, bold: false,
  align: "left", textColor: "#e8edf3", padding: 8, radius: 0,
};
export const emptyDocument = (): DrawingDocument => ({ version: 1, objects: [], spotlight: { color: "#020617", opacity: 0.65 } });
export const selectedDrawing = (state: AnnotationState) => state.document.objects.find(o => o.id === state.selectedId);
