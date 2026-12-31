import { buildMarketCoordinates } from "../../../../utils/chart/display/render/transition/chartTransition";
import { coordinateFrame,marketTimeMapping } from "../geometry/coordinates";
import type { StorageLike } from "../document/persistence";
import { completePoints } from "../geometry/primitives";
import { DEFAULT_STYLE,type Drawing,type Primitive } from "../geometry/types";

export const epoch = Date.parse;

export const samples = buildMarketCoordinates([
  { x: epoch("2026-09-18T13:30:00Z"), y: 10 },
  { x: epoch("2026-09-18T20:00:00Z"), y: 12 },
  { x: epoch("2026-09-21T13:30:00Z"), y: 14 },
  { x: epoch("2026-09-21T20:00:00Z"), y: 16 },
]);

export const frame = coordinateFrame(1000, 500, { x: 48, y: 12, width: 900, height: 400 }, { xMin: 0, xMax: 2, yMin: 8, yMax: 20 }, marketTimeMapping(samples), false);

export const drawing = (kind: Primitive = "line"): Drawing => ({ id: "drawing-1", kind, points: completePoints(kind, frame.unproject({ x: 100, y: 100 }), frame.unproject({ x: 300, y: 250 }), frame), style: { ...DEFAULT_STYLE }, text: "Support\nSecond line", locked: false });

export function storage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>(); return { data, getItem: key => data.get(key) ?? null, setItem: (key, value) => { data.set(key, value); } };
}
