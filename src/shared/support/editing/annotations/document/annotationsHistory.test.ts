import { describe,expect,it } from "vitest";
import { AnnotationController } from "../tools/controller";
import { DrawingHistory } from "./history";
import { parseDocument,sanitizeStyle,storageKey } from "./persistence";
import { translateDrawing } from "../geometry/primitives";
import { DEFAULT_STYLE,emptyDocument } from "../geometry/types";
import { drawing,storage,frame } from "../tools/annotationTestFixtures";

describe("local document and history", () => {
  it("serializes all primitive styles, anchors, z-order and shared spotlight settings", () => {
    const document = { ...emptyDocument(), objects: [drawing("line"), { ...drawing("spotlight"), id: "spot-1" }, { ...drawing("spotlight"), id: "spot-2" }] };
    expect(parseDocument(JSON.stringify(document))).toEqual(document);
  });
  it("rejects incompatible versions and tolerates damaged individual records", () => {
    expect(parseDocument('{"version":2,"objects":[]}')).toBeNull();
    expect(parseDocument("broken")).toBeNull();
    const document = { ...emptyDocument(), objects: [drawing(), drawing(), { ...drawing(), id: "bad", points: [{ time: null, price: 3 }] }] };
    expect(parseDocument(JSON.stringify(document))?.objects).toHaveLength(1);
  });
  it("bounds malformed style data without accepting arbitrary CSS", () => {
    const s = sanitizeStyle({ color: "url(secret)", fontSize: 1e6, width: -4, fillOpacity: 50 });
    expect(s.color).toBe(DEFAULT_STYLE.color); expect(s.fontSize).toBe(72); expect(s.width).toBe(0); expect(s.fillOpacity).toBe(1);
  });
  it("accepts safe alpha-capable colors and rejects out-of-range channels", () => {
    expect(sanitizeStyle({ color: "rgba(12, 34, 56, 0.42)" }).color).toBe("rgba(12, 34, 56, 0.42)");
    expect(sanitizeStyle({ fill: "#22d3ee80" }).fill).toBe("#22d3ee80");
    expect(sanitizeStyle({ color: "rgba(999, 0, 0, 1)" }).color).toBe(DEFAULT_STYLE.color);
  });
  it("migrates manager-era visibility fields by restoring the drawing", () => {
    const legacy = { ...emptyDocument(), objects: [{ ...drawing(), hidden: true }] };
    const restored = parseDocument(JSON.stringify(legacy));
    expect(restored?.objects).toHaveLength(1);
    expect(restored?.objects[0]).not.toHaveProperty("hidden");
  });
  it("coalesces continuous style edits but keeps distinct completed gestures", () => {
    const h = new DrawingHistory(), a = emptyDocument(), b = { ...a, objects: [drawing()] }, c = { ...b, spotlight: { color: "#000000", opacity: 0.3 } };
    h.record(a, "color", 0); h.record(b, "color", 100); h.record(c, "move", 200);
    expect(h.undo(c)).toBe(c); expect(h.undo(c)).toBe(a); expect(h.canUndo).toBe(false);
  });
  it("clears redo after a new command", () => {
    const h = new DrawingHistory(), a = emptyDocument(), b = { ...a, objects: [drawing()] };
    h.record(a); h.undo(b); expect(h.canRedo).toBe(true); h.record(a); expect(h.canRedo).toBe(false);
  });
  it("persists per symbol across fresh controllers without a timeframe in the key", () => {
    const local = storage(), c = new AnnotationController("UAMY", local); c.add(drawing());
    expect(new AnnotationController("uamy", local).getSnapshot().document.objects).toHaveLength(1);
    expect(new AnnotationController("AAPL", local).getSnapshot().document.objects).toHaveLength(0);
    expect(local.data.has(storageKey("UAMY"))).toBe(true);
  });
  it("never overwrites an unreadable existing storage payload", () => {
    const local = storage(); local.setItem(storageKey("UAMY"), "unrecognized format");
    const c = new AnnotationController("UAMY", local); c.add(drawing());
    expect(c.getSnapshot().storageError).toBeTruthy(); expect(local.getItem(storageKey("UAMY"))).toBe("unrecognized format");
  });
  it("reports unavailable storage while keeping drawings usable in memory", () => {
    const c = new AnnotationController("UAMY", { getItem: () => null, setItem: () => { throw Error("quota"); } });
    c.add(drawing()); expect(c.getSnapshot().document.objects).toHaveLength(1); expect(c.getSnapshot().storageError).toMatch(/memory only/);
  });
  it("undoes create, transform, delete and reapplies them with redo", () => {
    const local = storage(), c = new AnnotationController("UAMY", local), d = drawing(); c.add(d);
    const moved = translateDrawing(d, 30, 20, frame); c.replace(moved); c.remove();
    expect(new AnnotationController("UAMY", local).getSnapshot().document.objects).toHaveLength(0);
    c.undo(); expect(c.getSnapshot().document.objects[0]).toEqual(moved);
    expect(new AnnotationController("UAMY", local).getSnapshot().document.objects[0]).toEqual(moved);
    c.undo(); expect(c.getSnapshot().document.objects[0]).toEqual(d);
    c.undo(); expect(c.getSnapshot().document.objects).toHaveLength(0);
    c.redo(); c.redo(); c.redo(); expect(c.getSnapshot().document.objects).toHaveLength(0);
    expect(new AnnotationController("UAMY", local).getSnapshot().document.objects).toHaveLength(0);
  });
  it("treats locking as a guard against style edits, transforms and deletion", () => {
    const c = new AnnotationController("UAMY", storage()); c.add(drawing()); c.toggleLock();
    const locked = c.getSnapshot().document.objects[0];
    c.style({ color: "#ff0000" }); c.replace(translateDrawing(locked, 30, 0, frame)); c.remove();
    expect(c.getSnapshot().document.objects[0]).toEqual(locked);
    c.toggleLock(locked.id); c.select(locked.id); c.remove(); expect(c.getSnapshot().document.objects).toHaveLength(0);
  });
  it("keeps text edit drafts out of history until saved and supports cancellation", () => {
    const c = new AnnotationController("UAMY", storage()), d = drawing("text");
    c.editText(d, true); c.text("Draft"); expect(c.getSnapshot().canUndo).toBe(false);
    c.finishText(true); expect(c.getSnapshot().document.objects).toHaveLength(0);
    c.editText(d, true); c.text("Confirmed"); c.finishText();
    expect(c.getSnapshot().document.objects[0].text).toBe("Confirmed"); c.undo(); expect(c.getSnapshot().document.objects).toHaveLength(0);
  });
  it("retains per-tool styling without leaking text borders into lines", () => {
    const c = new AnnotationController("UAMY", storage()); c.activate("text"); c.style({ fill: "#ff0000", fillOpacity: 0.5, fontSize: 24 });
    const text = c.create("text", [frame.unproject({ x: 100, y: 100 })]);
    expect(text.style.fill).toBe("#ff0000"); expect(text.style.fillOpacity).toBe(0.5); expect(text.style.fontSize).toBe(24);
    c.activate("line"); expect(c.getSnapshot().defaults.width).toBe(2);
  });
  it("duplicates into independent anchors and maintains deterministic z-order", () => {
    const c = new AnnotationController("UAMY", storage()); c.coordinates.publish(frame); c.add(drawing()); c.duplicate();
    const [a, b] = c.getSnapshot().document.objects;
    expect(a.id).not.toBe(b.id); expect(frame.project(b.points[0]).x - frame.project(a.points[0]).x).toBeCloseTo(16, 4);
    c.reorder("back"); expect(c.getSnapshot().document.objects.map(o => o.id)).toEqual([b.id, a.id]);
    c.undo(); expect(c.getSnapshot().document.objects.map(o => o.id)).toEqual([a.id, b.id]);
  });
  it("previews continuous style changes without writes and commits once", () => {
    const local = storage(), c = new AnnotationController("UAMY", local); c.add(drawing());
    let writes = 0;
    const originalSet = local.setItem;
    local.setItem = (key, value) => { writes++; originalSet(key, value); };
    c.previewStyle({ opacity: 0.8 }); c.previewStyle({ opacity: 0.5 }); c.previewStyle({ opacity: 0.25 });
    expect(writes).toBe(0); expect(c.getSnapshot().document.objects[0].style.opacity).toBe(0.25);
    c.completePreview(); expect(writes).toBe(1);
    expect(new AnnotationController("UAMY", local).getSnapshot().document.objects[0].style.opacity).toBe(0.25);
    c.undo(); expect(new AnnotationController("UAMY", local).getSnapshot().document.objects[0].style.opacity).toBe(1);
  });
  it("persists rectangle fill opacity without changing stroke opacity", () => {
    const local = storage(), c = new AnnotationController("UAMY", local);
    c.add(drawing("rectangle"));
    c.previewStyle({ fillOpacity: 0.72 });
    c.completePreview();
    const restored = new AnnotationController("UAMY", local).getSnapshot().document.objects[0].style;
    expect(restored.fillOpacity).toBe(0.72);
    expect(restored.opacity).toBe(1);
  });
  it("shares one outside color/darkness across multiple independently movable spotlights", () => {
    const c = new AnnotationController("UAMY", storage()); c.add(drawing("spotlight")); c.add({ ...drawing("spotlight"), id: "spot-2" });
    c.spotlight({ color: "#331144", opacity: 0.8 });
    expect(c.getSnapshot().document.spotlight).toEqual({ color: "#331144", opacity: 0.8 });
    expect(c.getSnapshot().document.objects).toHaveLength(2); c.remove();
    expect(c.getSnapshot().document.objects).toHaveLength(1); expect(c.getSnapshot().document.spotlight.opacity).toBe(0.8);
  });
});
