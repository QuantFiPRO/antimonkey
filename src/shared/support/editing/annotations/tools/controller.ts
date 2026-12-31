import { CoordinateBridge } from "../geometry/coordinates";
import { DrawingHistory } from "../document/history";
import { loadDocument, sanitizeStyle, storageKey, type StorageLike } from "../document/persistence";
import { DEFAULT_STYLE, selectedDrawing, type AnnotationState, type Drawing, type DrawingDocument, type DrawingStyle, type Primitive, type Anchor } from "../geometry/types";

export class AnnotationController {
  readonly coordinates = new CoordinateBridge();
  private listeners = new Set<() => void>();
  private history = new DrawingHistory();
  private state: AnnotationState;
  private copied: Drawing | null = null;
  private previewOrigin: DrawingDocument | null = null;
  private styles = Object.fromEntries((["text", "line", "rectangle", "ellipse", "spotlight", "curve", "horizontal"] as const)
    .map(kind => [kind, { ...DEFAULT_STYLE, ...(kind === "text" ? { color: "#64748b", width: 0, fill: "#0b1220", fillOpacity: 0.85 } : {}) }])) as Record<Primitive, DrawingStyle>;
  private persistBlocked: boolean;
  constructor(readonly symbol: string, private storage?: StorageLike) {
    const loaded = loadDocument(symbol, storage);
    this.persistBlocked = !!loaded.error;
    this.state = { document: loaded.document, tool: null, selectedId: null, editor: null,
      defaults: { ...DEFAULT_STYLE }, canUndo: false, canRedo: false, storageError: loaded.error };
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private emit(patch: Partial<AnnotationState>) {
    this.state = { ...this.state, ...patch, canUndo: this.history.canUndo, canRedo: this.history.canRedo };
    this.listeners.forEach(fn => fn());
  }
  private persist(document: DrawingDocument) {
    if (this.persistBlocked) return;
    try { (this.storage ?? localStorage).setItem(storageKey(this.symbol), JSON.stringify(document)); }
    catch { this.emit({ storageError: "Drawing changes are in memory only: local storage is full or unavailable." }); }
  }
  /** Continuous controls preview in memory. The final pointer/key completion is
   * one history entry and one local-storage write. */
  completePreview() {
    const before = this.previewOrigin;
    if (!before) return;
    this.previewOrigin = null;
    if (JSON.stringify(before) === JSON.stringify(this.state.document)) return;
    this.history.record(before);
    this.emit({});
    this.persist(this.state.document);
  }
  private commit(document: DrawingDocument, key = "") {
    this.completePreview();
    if (JSON.stringify(document) === JSON.stringify(this.state.document)) return;
    this.history.record(this.state.document, key);
    this.emit({ document }); this.persist(document);
  }
  activate(tool: Primitive | null) {
    this.completePreview();
    this.finishText();
    this.emit({ tool: this.state.tool === tool ? null : tool, selectedId: null, defaults: tool ? this.styles[tool] : this.state.defaults });
  }
  select(id: string | null) { this.completePreview(); this.finishText(); this.emit({ selectedId: id, tool: null }); }
  cancel() { this.completePreview(); this.emit({ tool: null, selectedId: null, editor: null }); }
  create(kind: Primitive, points: Anchor[]): Drawing {
    const style = { ...this.styles[kind] };
    return { id: crypto.randomUUID(), kind, points, style, text: "", locked: false };
  }
  add(drawing: Drawing) {
    this.commit({ ...this.state.document, objects: [...this.state.document.objects, drawing] });
    this.emit({ selectedId: drawing.id, tool: null });
  }
  replace(drawing: Drawing, key = "") {
    const existing = this.state.document.objects.find(o => o.id === drawing.id);
    if (!existing || existing.locked) return;
    this.commit({ ...this.state.document, objects: this.state.document.objects.map(o => o.id === drawing.id ? drawing : o) }, key);
  }
  style(patch: Partial<DrawingStyle>) {
    this.completePreview();
    this.applyStyle(patch, true);
  }
  previewStyle(patch: Partial<DrawingStyle>) {
    this.applyStyle(patch, false);
  }
  private applyStyle(patch: Partial<DrawingStyle>, commit: boolean) {
    if (this.state.editor) {
      this.emit({ editor: { ...this.state.editor, drawing: { ...this.state.editor.drawing, style: sanitizeStyle({ ...this.state.editor.drawing.style, ...patch }) } } });
      return;
    }
    const selected = selectedDrawing(this.state);
    if (selected) {
      if (selected.locked) return;
      const style = sanitizeStyle({ ...selected.style, ...patch });
      this.styles[selected.kind] = style;
      if (commit) this.replace({ ...selected, style }, `style:${selected.id}:${Object.keys(patch).join()}`);
      else {
        this.previewOrigin ??= this.state.document;
        this.emit({ document: { ...this.state.document, objects: this.state.document.objects.map(o => o.id === selected.id ? { ...selected, style } : o) } });
      }
    } else {
      const defaults = sanitizeStyle({ ...this.state.defaults, ...patch });
      if (this.state.tool) this.styles[this.state.tool] = defaults;
      this.emit({ defaults });
    }
  }
  spotlight(patch: Partial<DrawingDocument["spotlight"]>) {
    this.commit({ ...this.state.document, spotlight: { ...this.state.document.spotlight, ...patch } }, `spotlight:${Object.keys(patch).join()}`);
  }
  previewSpotlight(patch: Partial<DrawingDocument["spotlight"]>) {
    this.previewOrigin ??= this.state.document;
    this.emit({ document: { ...this.state.document, spotlight: { ...this.state.document.spotlight, ...patch } } });
  }
  editText(drawing: Drawing, isNew = false) {
    if (drawing.locked) return;
    this.emit({ editor: { drawing, isNew }, selectedId: isNew ? null : drawing.id, tool: null });
  }
  text(value: string) {
    if (this.state.editor) this.emit({ editor: { ...this.state.editor, drawing: { ...this.state.editor.drawing, text: value.slice(0, 4000) } } });
  }
  finishText(cancel = false) {
    const edit = this.state.editor;
    if (!edit) return;
    this.emit({ editor: null });
    if (cancel || !edit.drawing.text.trim()) return;
    this.styles.text = edit.drawing.style;
    if (edit.isNew) this.add(edit.drawing); else this.replace(edit.drawing);
  }
  remove(id = this.state.selectedId) {
    if (!id || this.state.document.objects.find(o => o.id === id)?.locked) return;
    this.commit({ ...this.state.document, objects: this.state.document.objects.filter(o => o.id !== id) });
    this.emit({ selectedId: null, editor: null });
  }
  duplicate(id = this.state.selectedId) {
    const original = this.state.document.objects.find(o => o.id === id);
    if (original) this.pasteDrawing(original);
  }
  private pasteDrawing(original: Drawing) {
    const frame = this.coordinates.current;
    const points = original.points.map(p => {
      if (!frame) return { ...p };
      const xy = frame.project(p); return frame.unproject({ x: xy.x + 16, y: xy.y + 16 });
    });
    this.add({ ...original, points, id: crypto.randomUUID(), locked: false });
  }
  copy() { const drawing = selectedDrawing(this.state); if (drawing) this.copied = drawing; }
  paste() { if (this.copied) this.pasteDrawing(this.copied); }
  get canPaste() { return !!this.copied; }
  toggleLock(id = this.state.selectedId) {
    this.finishText();
    this.commit({ ...this.state.document, objects: this.state.document.objects.map(o => o.id === id ? { ...o, locked: !o.locked } : o) });
  }
  reorder(direction: "front" | "back" | "forward" | "backward", id = this.state.selectedId) {
    const objects = [...this.state.document.objects], index = objects.findIndex(o => o.id === id);
    if (index < 0 || objects[index].locked) return;
    const [object] = objects.splice(index, 1);
    const target = direction === "front" ? objects.length : direction === "back" ? 0 : Math.max(0, Math.min(objects.length, index + (direction === "forward" ? 1 : -1)));
    objects.splice(target, 0, object); this.commit({ ...this.state.document, objects });
  }
  undo() {
    this.completePreview();
    if (!this.history.canUndo) return;
    const document = this.history.undo(this.state.document);
    this.emit({ document, editor: null, tool: null, selectedId: null }); this.persist(document);
  }
  redo() {
    this.completePreview();
    if (!this.history.canRedo) return;
    const document = this.history.redo(this.state.document);
    this.emit({ document, editor: null, tool: null, selectedId: null }); this.persist(document);
  }
}
