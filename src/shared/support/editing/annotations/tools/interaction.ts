import type { AnnotationController } from "./controller";
import { PRIMITIVES, translateDrawing } from "../geometry/primitives";
import { constrainPoint } from "../geometry/coordinates";
import { selectedDrawing, type Anchor, type CoordinateFrame, type Drawing, type Pixel } from "../geometry/types";

/** Reproject the grab anchor with the CURRENT frame. A header animation or
 * pane resize during a gesture must not introduce a screen-pixel offset. */
export function transformDrawing(original: Drawing, start: Anchor, pointer: Pixel, handle: string | null, frame: CoordinateFrame, shift = false): Drawing {
  if (handle == null) {
    const grab = frame.project(start);
    return translateDrawing(original, pointer.x - grab.x, pointer.y - grab.y, frame);
  }
  const constrained = shift && (original.kind === "line" || original.kind === "curve") && handle !== "2"
    ? constrainPoint(frame.project(original.points[handle === "0" ? 1 : 0]), pointer, false) : pointer;
  return PRIMITIVES[original.kind].resize(original, handle, constrained, frame);
}

/** Only installed on the chart region, never on document/window. Text inputs
 * retain their native undo, clipboard, arrows, and deletion behavior. */
export function annotationKey(controller: AnnotationController, event: {
  target: EventTarget | null; key: string; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean;
  preventDefault(): void; stopPropagation(): void;
}, cancelGesture: () => boolean) {
  const element = event.target instanceof Element ? event.target : null;
  if (element?.closest("input, textarea, select, [contenteditable=true], [role=menu]")) return;
  const state = controller.getSnapshot(), selected = selectedDrawing(state), modifier = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();
  let handled = true;
  if (key === "escape") { if (!cancelGesture()) controller.cancel(); }
  else if (modifier && key === "z" && (state.canUndo || state.canRedo)) { cancelGesture(); if (event.shiftKey) controller.redo(); else controller.undo(); }
  else if (modifier && key === "y" && state.canRedo) { cancelGesture(); controller.redo(); }
  else if (modifier && key === "d" && selected) controller.duplicate();
  else if (modifier && key === "c" && selected) controller.copy();
  else if (modifier && key === "v" && controller.canPaste) controller.paste();
  else if ((key === "delete" || key === "backspace") && selected) controller.remove();
  else if (key === "enter" && selected?.kind === "text") controller.editText(selected);
  else if (key.startsWith("arrow") && selected && !selected.locked && controller.coordinates.current) {
    const step = event.shiftKey ? 10 : 1;
    const dx = key === "arrowleft" ? -step : key === "arrowright" ? step : 0;
    const dy = key === "arrowup" ? -step : key === "arrowdown" ? step : 0;
    controller.replace(translateDrawing(selected, dx, dy, controller.coordinates.current), `nudge:${selected.id}`);
  } else handled = false;
  if (handled) { event.preventDefault(); event.stopPropagation(); }
}
