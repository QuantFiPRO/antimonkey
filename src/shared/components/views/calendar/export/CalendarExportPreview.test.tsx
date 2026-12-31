import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarExportPreview } from "../../../charts/export/ImageExportPreview";
import { downloadImageExport, type CalendarImageExport, type CalendarImagePreview } from "../../../../utils/ui/export/image/imageExport";
import { loadCalendarImageOptions } from "../../../../utils/features/calendar/export/calendarExport";
import { ExportDialog, ExportTitleField, ExportVisibility } from "../../../charts/export/ExportControls";

// Evaluate handlers and layout effects in Node, without mounting a browser UI.
const hooks = vi.hoisted(() => ({
  states: [] as unknown[], refs: [] as { current: unknown }[],
  memos: [] as { fn: unknown; deps: unknown[] }[],
  effects: [] as { deps: unknown[]; run: () => void | (() => void); cleanup?: () => void; pending: boolean }[],
  stateIndex: 0, refIndex: 0, memoIndex: 0, effectIndex: 0,
}));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = hooks.stateIndex++;
    if (!(index in hooks.states)) hooks.states[index] = initial;
    return [hooks.states[index], (next: unknown) => {
      hooks.states[index] = typeof next === "function" ? next(hooks.states[index]) : next;
    }];
  },
  useRef: (initial: unknown) => hooks.refs[hooks.refIndex++] ??= { current: initial },
  useCallback: (fn: unknown, deps: unknown[]) => {
    const index = hooks.memoIndex++;
    const previous = hooks.memos[index];
    if (previous && previous.deps.every((value, i) => value === deps[i])) return previous.fn;
    hooks.memos[index] = { fn, deps };
    return fn;
  },
  useLayoutEffect: (run: () => void | (() => void), deps: unknown[]) => {
    const index = hooks.effectIndex++;
    const previous = hooks.effects[index];
    if (previous && previous.deps.every((value, i) => value === deps[i])) return;
    previous?.cleanup?.();
    hooks.effects[index] = { deps, run, pending: true };
  },
}));
vi.mock("../../../../utils/ui/export/image/imageExport", () => ({ downloadImageExport: vi.fn() }));

type ElementProps = {
  children?: ReactNode; className?: string; defaultValue?: string; disabled?: boolean; role?: string;
  ref: { current: unknown };
  onClick: () => void | Promise<void>;
  onChange: (value: string | { target: { value: string } }) => void;
};
type Element = ReactElement<ElementProps>;
function elements(node: ReactNode): Element[] {
  return Children.toArray(node).flatMap(child => {
    if (!isValidElement<ElementProps>(child)) return [];
    if (child.type === ExportDialog || child.type === ExportTitleField || child.type === ExportVisibility) {
      return [child, ...elements((child.type as unknown as (props: ElementProps) => ReactNode)(child.props))];
    }
    return [child, ...elements(child.props.children)];
  });
}
function button(tree: ReactNode, label: string): Element {
  return elements(tree).find(element => element.props.children === label && element.props.onClick)!;
}
let calendar: CalendarImageExport;
let preview: CalendarImagePreview;
let stage: { style: Record<string, string>; append: ReturnType<typeof vi.fn> };
let viewport: { style: Record<string, string>; clientWidth: number };
let onClose: ReturnType<typeof vi.fn<() => void>>;
function render() {
  hooks.stateIndex = hooks.refIndex = hooks.memoIndex = hooks.effectIndex = 0;
  const tree = CalendarExportPreview({ calendar, onClose });
  for (const element of elements(tree)) {
    if (element.props.className === "calendar-export-live-stage") element.props.ref.current = stage;
    if (element.props.className === "calendar-export-live-viewport") element.props.ref.current = viewport;
  }
  for (const effect of hooks.effects) {
    if (effect.pending) { effect.pending = false; effect.cleanup = effect.run() || undefined; }
  }
  return tree;
}
function deferred() {
  let resolve!: (blob: Blob) => void;
  const promise = new Promise<Blob>(done => { resolve = done; });
  return { promise, resolve };
}
beforeEach(() => {
  vi.clearAllMocks();
  hooks.states = []; hooks.refs = []; hooks.memos = []; hooks.effects = [];
  vi.stubGlobal("window", { innerHeight: 1000, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: vi.fn() });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:calendar");
  stage = { style: {}, append: vi.fn() };
  viewport = { style: {}, clientWidth: 1000 };
  preview = { element: { getBoundingClientRect: () => ({ width: 1424, height: 700 }), remove: vi.fn() } as unknown as HTMLElement,
    update: vi.fn() };
  calendar = { filename: "calendar.png", defaults: loadCalendarImageOptions("NOVEMBER 2026"),
    createPreview: vi.fn(() => preview), render: vi.fn().mockResolvedValue(new Blob(["PNG"])) };
  onClose = vi.fn();
});
afterEach(() => {
  hooks.effects.forEach(effect => effect.cleanup?.());
  vi.restoreAllMocks(); vi.unstubAllGlobals();
});

describe("Calendar live export preview", () => {
  it("keeps one mounted preview across every option change without generating images", () => {
    let tree = render();
    for (const label of ["Logo", "Legend", "Grid", "Day labels", "Weekends", "Prices", "Change", "Images", "Notes", "Today"]) {
      button(tree, label).props.onClick();
      tree = render();
    }
    elements(tree).find(element => element.type === "input")!.props.onChange({ target: { value: "New title" } });
    tree = render();
    expect(elements(tree).some(element => element.props.defaultValue === "#000000")).toBe(false);
    expect(calendar.createPreview).toHaveBeenCalledOnce();
    expect(stage.append).toHaveBeenCalledExactlyOnceWith(preview.element);
    expect(preview.element.remove).not.toHaveBeenCalled();
    expect(preview.update).toHaveBeenLastCalledWith({ ...calendar.defaults, title: "New title",
      logo: false, legend: false, grid: false, weekdays: false, weekends: false, prices: false,
      change: false, images: false, notes: false, today: false });
    expect(calendar.render).not.toHaveBeenCalled();
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  it("rasterizes once on Save using the latest preview options and downloads those bytes", async () => {
    const png = new Blob(["configured PNG"]);
    vi.mocked(calendar.render).mockResolvedValueOnce(png);
    const initial = render();
    button(initial, "Weekends").props.onClick();
    const configured = render();
    await button(configured, "Save").props.onClick();
    expect(calendar.render).toHaveBeenCalledExactlyOnceWith({ ...calendar.defaults, weekends: false });
    expect(downloadImageExport).toHaveBeenCalledWith({ blob: png, filename: "calendar.png" });
    expect(onClose).toHaveBeenCalledOnce();
    expect(localStorage.setItem).toHaveBeenCalledOnce();
  });

  it("keeps the preview in place while saving and prevents duplicate saves or option changes", async () => {
    const pending = deferred();
    vi.mocked(calendar.render).mockReturnValue(pending.promise);
    const initial = render();
    const saving = button(initial, "Save").props.onClick();
    button(initial, "Save").props.onClick();
    button(initial, "Images").props.onClick();
    const busy = render();
    expect(button(busy, "Saving…").props.disabled).toBe(true);
    expect(elements(busy).find(element => element.type === "fieldset")?.props.disabled).toBe(true);
    expect(preview.update).toHaveBeenCalledOnce();
    expect(stage.append).toHaveBeenCalledOnce();
    expect(calendar.render).toHaveBeenCalledOnce();
    pending.resolve(new Blob(["PNG"])); await saving;
  });

  it("retains the configured preview after failure and permits another Save", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(calendar.render).mockRejectedValueOnce(new Error("capture failed"));
    await button(render(), "Save").props.onClick();
    const failed = render();
    expect(elements(failed).some(element => element.props.role === "alert")).toBe(true);
    expect(button(failed, "Save").props.disabled).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    await button(failed, "Save").props.onClick();
    expect(downloadImageExport).toHaveBeenCalledOnce();
    expect(calendar.createPreview).toHaveBeenCalledOnce();
  });

  it("cancels without rasterizing and removes the preview on unmount", () => {
    button(render(), "Cancel").props.onClick();
    hooks.effects.forEach(effect => effect.cleanup?.()); hooks.effects = [];
    expect(onClose).toHaveBeenCalledOnce();
    expect(calendar.render).not.toHaveBeenCalled();
    expect(preview.element.remove).toHaveBeenCalledOnce();
  });

  it("discards a save that completes after Cancel", async () => {
    const pending = deferred();
    vi.mocked(calendar.render).mockReturnValue(pending.promise);
    const tree = render();
    const saving = button(tree, "Save").props.onClick();
    button(tree, "Cancel").props.onClick();
    pending.resolve(new Blob(["discarded PNG"])); await saving;
    expect(onClose).toHaveBeenCalledOnce();
    expect(downloadImageExport).not.toHaveBeenCalled();
  });
});
