import type { DrawingDocument } from "../geometry/types";

/** Immutable document snapshots; a complete pointer gesture is one command. */
export class DrawingHistory {
  private past: DrawingDocument[] = [];
  private future: DrawingDocument[] = [];
  private lastKey = "";
  private lastTime = 0;
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  record(before: DrawingDocument, key = "", now = Date.now()) {
    if (!key || key !== this.lastKey || now - this.lastTime > 650) {
      this.past.push(before);
      if (this.past.length > 100) this.past.shift();
    }
    this.lastKey = key; this.lastTime = now; this.future = [];
  }
  undo(current: DrawingDocument) {
    const previous = this.past.pop();
    if (!previous) return current;
    this.future.push(current); this.lastKey = ""; return previous;
  }
  redo(current: DrawingDocument) {
    const next = this.future.pop();
    if (!next) return current;
    this.past.push(current); this.lastKey = ""; return next;
  }
}
