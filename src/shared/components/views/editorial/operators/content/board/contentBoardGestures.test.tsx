import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement } from "react";
import type { ContentIdea } from "../../../../../../support/model/types";

const hooks = vi.hoisted(() => ({ states: [] as unknown[], refs: [] as { current: unknown }[], effects: [] as (() => void)[], stateAt: 0, refAt: 0 }));
const storage = vi.hoisted(() => ({ loadIdeas: vi.fn(), saveOrder: vi.fn(), sweepOrphanFiles: vi.fn() }));
vi.mock("react", async importOriginal => ({ ...await importOriginal<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = hooks.stateAt++;
    if (!(index in hooks.states)) hooks.states[index] = typeof initial === "function" ? initial() : initial;
    return [hooks.states[index], (next: unknown) => { hooks.states[index] = typeof next === "function" ? next(hooks.states[index]) : next; }];
  },
  useRef: (initial: unknown) => { const index = hooks.refAt++; return hooks.refs[index] ??= { current: initial }; },
  useEffect: (effect: () => void) => { hooks.effects.push(effect); },
  useLayoutEffect: () => {}, useMemo: (fn: () => unknown) => fn(), useCallback: (fn: unknown) => fn,
}));
vi.mock("../../../../../../../desktop/api/content/content", () => ({ ...storage, createIdea: vi.fn(), updateIdea: vi.fn(), deleteIdea: vi.fn(), restoreIdea: vi.fn(), purgeIdeaFiles: vi.fn(), setPinned: vi.fn(), setIdeaSize: vi.fn(), pinnedFirst: (ideas: ContentIdea[]) => ideas, imageSrc: vi.fn() }));
vi.mock("antd", () => ({ Dropdown: "dropdown", Select: "select", message: { useMessage: () => [{}, null] } }));
vi.mock("../../../../../ui", () => ({ AmButton: "button" }));
vi.mock("../../../../../shell/navigation/toolbar/PageToolbar", () => ({ PageToolbar: "toolbar" }));
vi.mock("../attachments/ContentAttachmentView", () => ({ ContentAttachmentView: "attachment" }));
vi.mock("../editor/ContentNoteMarkdown", () => ({ openExternal: vi.fn() }));
vi.mock("./ContentNewIdeaModal", () => ({ NewIdeaModal: "modal" }));
vi.mock("../shell/ContentSpotlight", () => ({ Spotlight: "spotlight" }));
vi.mock("../shell/ContentShared", () => ({ PlusIcon: "icon", TrashIcon: "icon", UndoIcon: "icon", attachmentFile: vi.fn(), clipboardImageFile: vi.fn(), explodeAt: vi.fn(), fileToIdeaAttachment: vi.fn(), hasFiles: vi.fn() }));
vi.mock("../../../../../../support/editing/notes/board/NoteCard", () => ({ NoteCardBody: "body" }));
vi.mock("../../../../../../support/editing/notes/board/NotesSearch", () => ({ NotesSearch: "search" }));
vi.mock("../../../../../shell/loading/orb/LoadingOrb", () => ({ PageLoader: "loader" }));
vi.mock("../../../../../../support/editing/notes/board/interaction/noteContextMenu", () => ({ noteContextMenu: vi.fn() }));
vi.mock("../../../../../../../desktop/api/notes/noteImageClipboard", () => ({ copyNoteImage: vi.fn() }));
import { Content } from "../Content";

const original: ContentIdea[] = [
  { id: "left", text: "Keep title", description: "Keep body", images: ["keep.png"], created: "", row: 5, col: 1, size: "6x4" },
  { id: "right", text: "Second", created: "", row: 5, col: 7, size: "6x4" },
];
function makePage() {
  return { clientWidth: 1224, scrollTop: 0, getBoundingClientRect: () => ({ left: 0, top: 0, bottom: 1000 }), setPointerCapture: vi.fn(), hasPointerCapture: () => true, releasePointerCapture: vi.fn() };
}
function makeBoard() {
  return { clientWidth: 1184, style: { minHeight: undefined as string | undefined, getPropertyValue: () => "84.00px", setProperty: vi.fn() }, getBoundingClientRect: () => ({ left: 20, top: 40, width: 1184, height: 800 }) };
}
let surface: EventTarget, page: ReturnType<typeof makePage>, board: ReturnType<typeof makeBoard>;
type TestProps = {
  children?: unknown; className?: string; "data-idea-id"?: string; "aria-label"?: string;
  style: { gridRow: string }; ref: { current: unknown };
  onPointerDown: (event: ReturnType<typeof down>) => void; onClick: () => void;
};
type Element = ReactElement<TestProps>;
const flush = async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); };
const find = (node: unknown, predicate: (node: Element) => boolean): Element | null => {
  if (Array.isArray(node)) { for (const child of node) { const found = find(child, predicate); if (found) return found; } return null; }
  if (!isValidElement<TestProps>(node)) return null;
  return predicate(node) ? node : find(node.props.children, predicate);
};
function requireElement(node: unknown, predicate: (node: Element) => boolean): Element {
  const found = find(node, predicate);
  if (!found) throw new Error("Expected a matching board element");
  return found;
}
function render() {
  hooks.stateAt = 0; hooks.refAt = 0; hooks.effects = [];
  const tree: Element = Content(); tree.props.ref.current = page;
  requireElement(tree, node => Boolean(node.props.className?.startsWith("content-grid"))).props.ref.current = board;
  return tree;
}
const pointer = (type: string, x: number, y: number) => Object.assign(new Event(type), { button: 0, pointerId: 1, clientX: x, clientY: y }) as PointerEvent;
const down = (x: number, y: number) => ({ nativeEvent: pointer("pointerdown", x, y), button: 0, clientX: x, clientY: y, target: { closest: () => null }, preventDefault: vi.fn(), stopPropagation: vi.fn() });
async function start() { render(); hooks.effects[1](); await flush(); return render(); }
function select(tree: Element) {
  tree.props.onPointerDown(down(20, 390));
  surface.dispatchEvent(pointer("pointermove", 1204, 840)); surface.dispatchEvent(pointer("pointerup", 1204, 840));
  return render();
}
function groupDown(tree: Element) {
  requireElement(tree, node => node.props["data-idea-id"] === "left").props.onPointerDown(down(70, 490));
}
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  hooks.states = []; hooks.refs = []; hooks.effects = [];
  surface = new EventTarget(); Object.assign(surface, { setTimeout, clearTimeout });
  vi.stubGlobal("window", surface); vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
  vi.stubGlobal("document", { body: { classList: { add: vi.fn(), remove: vi.fn() } } });
  vi.stubGlobal("requestAnimationFrame", vi.fn(() => 1)); vi.stubGlobal("cancelAnimationFrame", vi.fn());
  page = makePage();
  board = makeBoard();
  storage.loadIdeas.mockReset().mockResolvedValue(structuredClone(original)); storage.saveOrder.mockReset().mockResolvedValue(undefined); storage.sweepOrphanFiles.mockResolvedValue(undefined);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Notes selection, movement and header Undo wiring", () => {
  it("box-selects without saving, moves both notes, and restores their positions from the header", async () => {
    let tree = select(await start());
    expect(requireElement(tree, node => node.props?.["data-idea-id"] === "left").props.className).toContain("content-card-selected");
    expect(requireElement(tree, node => node.props?.["data-idea-id"] === "right").props.className).toContain("content-card-selected");
    expect(storage.saveOrder).not.toHaveBeenCalled();
    groupDown(tree); surface.dispatchEvent(pointer("pointermove", 70, 90)); surface.dispatchEvent(pointer("pointerup", 70, 90)); await flush();
    expect(storage.saveOrder).toHaveBeenCalledOnce();
    expect(storage.saveOrder.mock.calls[0][0].map((idea: ContentIdea) => idea.row)).toEqual([1, 1]);
    tree = render();
    const undo = requireElement(tree, node => node.props?.["aria-label"] === "Undo note arrangement"); expect(undo).not.toBeNull();
    undo.props.onClick(); await flush();
    expect(storage.saveOrder.mock.calls[1][0]).toEqual(original);
    expect(find(render(), node => node.props?.className === "content-layout-undo")).toBeNull();
  });

  it("cancels a group move without saving and expires a committed move's Undo after five seconds", async () => {
    let tree = select(await start()); groupDown(tree);
    expect(board.style.minHeight).toBe("800px");
    surface.dispatchEvent(pointer("pointermove", 70, 90));
    surface.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" }));
    expect(storage.saveOrder).not.toHaveBeenCalled();
    expect(board.style.minHeight).toBeUndefined();
    tree = render(); expect(requireElement(tree, node => node.props?.["data-idea-id"] === "left").props.style.gridRow).toBe("9 / span 8");
    groupDown(tree); surface.dispatchEvent(pointer("pointermove", 70, 90)); surface.dispatchEvent(pointer("pointerup", 70, 90)); await flush();
    await vi.advanceTimersByTimeAsync(4999); expect(find(render(), node => node.props?.className === "content-layout-undo")).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1); expect(find(render(), node => node.props?.className === "content-layout-undo")).toBeNull();
  });

  it("restores a moved group with Ctrl+Z without intercepting an input's text undo", async () => {
    const tree = select(await start()); groupDown(tree);
    surface.dispatchEvent(pointer("pointermove", 70, 90)); surface.dispatchEvent(pointer("pointerup", 70, 90)); await flush();
    render(); const events = vi.spyOn(surface, "addEventListener"); hooks.effects.at(-1)!();
    const onKey = events.mock.calls.find(([type]) => type === "keydown")![1] as EventListener;
    const key = { key: "z", ctrlKey: true, metaKey: false, shiftKey: false, preventDefault: vi.fn() };
    onKey({ ...key, target: { tagName: "INPUT" } } as unknown as Event); await flush();
    expect(storage.saveOrder).toHaveBeenCalledOnce(); expect(key.preventDefault).not.toHaveBeenCalled();
    onKey({ ...key, target: null } as unknown as Event); await flush();
    expect(storage.saveOrder.mock.calls[1][0]).toEqual(original); expect(key.preventDefault).toHaveBeenCalledOnce();
  });

  it("does not save or offer Undo when a selected group is dragged back to its original position", async () => {
    const tree = select(await start()); groupDown(tree);
    surface.dispatchEvent(pointer("pointermove", 70, 90)); surface.dispatchEvent(pointer("pointermove", 70, 490));
    surface.dispatchEvent(pointer("pointerup", 70, 490)); await flush();
    expect(storage.saveOrder).not.toHaveBeenCalled();
    expect(find(render(), node => node.props?.className === "content-layout-undo")).toBeNull();
  });
});
