import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChartHeader } from "./ChartHeader";

const hooks = vi.hoisted(() => ({ element: null as unknown, setup: null as null | (() => void | (() => void)) }));
vi.mock("react", async () => {
  const actual = await vi.importActual<typeof import("react")>("react");
  return { ...actual, useRef: (initial: unknown) => ({ current: initial === null ? hooks.element : initial }),
    useState: (initial: unknown) => [initial, vi.fn()], useLayoutEffect: (setup: typeof hooks.setup) => { hooks.setup = setup; } };
});

describe("ChartHeader observation lifecycle", () => {
  let toolbarWidth: number;
  let panelWidth: number;
  let resize: () => void;
  let disconnect: ReturnType<typeof vi.fn>;
  let observed: unknown[];
  let frames: Map<number, FrameRequestCallback>;
  let header: { dataset: Record<string, string>; style: { setProperty: ReturnType<typeof vi.fn> } };
  let controls: { dataset: Record<string, string>; scrollLeft: number; querySelector: () => unknown; getBoundingClientRect: () => { left: number; right: number } };
  const flush = () => {
    const queued = [...frames.values()];
    frames.clear();
    queued.forEach(callback => callback(0));
  };

  beforeEach(() => {
    toolbarWidth = 360;
    panelWidth = 1400;
    observed = [];
    frames = new Map();
    disconnect = vi.fn();
    let id = 0;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.set(++id, callback); return id; });
    vi.stubGlobal("cancelAnimationFrame", (frame: number) => frames.delete(frame));
    vi.stubGlobal("getComputedStyle", () => ({ columnGap: "12px" }));
    vi.stubGlobal("document", { fonts: { ready: Promise.resolve() } });
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resize = callback; }
      observe(element: unknown) { observed.push(element); }
      disconnect = disconnect;
    });
    const content = { getBoundingClientRect: () => ({ width: toolbarWidth }), querySelectorAll: () => [] };
    controls = { dataset: {}, scrollLeft: 40, querySelector: () => content,
      getBoundingClientRect: () => ({ left: 142, right: panelWidth - 340 }) };
    const quote = { getBoundingClientRect: () => ({ right: 130, width: 116, top: 6, bottom: 34 }) };
    const ranges = { querySelectorAll: () => [], getBoundingClientRect: () => ({ left: panelWidth - 328, top: 6, bottom: 34 }) };
    const plot = { getBoundingClientRect: () => ({ left: 0, width: panelWidth }) };
    header = { dataset: {}, style: { setProperty: vi.fn() } };
    hooks.element = Object.assign(header, {
      getBoundingClientRect: () => ({ left: 0, width: panelWidth }),
      querySelector: (selector: string) => ({ ".chart-controls": controls, ".chart-header-price": quote, ".chart-range-btns": ranges })[selector],
      parentElement: { querySelector: () => plot },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("uses compact phone controls without measuring bottom ranges into the top row", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    const result = ChartHeader({ children: null, plotInsets: { left: 48, right: 0 } });
    hooks.setup?.();
    expect(result.props.value).toMatchObject({ stage: 10, mobile: true });
    expect(header.dataset.toolbarCenter).toBe("available");
    expect(observed).toHaveLength(0);
    expect(frames.size).toBe(0);
  });

  it("coalesces rapid observations and remeasures dynamic widths without changing the plot", () => {
    ChartHeader({ children: null, plotInsets: { left: 48, right: 0 } });
    const cleanup = hooks.setup?.();
    expect(observed).toHaveLength(6);
    expect(header.dataset.toolbarCenter).toBe("plot");
    expect(controls.scrollLeft).toBe(0);
    panelWidth = 1000;
    resize(); resize(); resize();
    expect(frames.size).toBe(1);
    flush();
    expect(header.dataset.toolbarCenter).toBe("available");
    panelWidth = 1400;
    toolbarWidth = 720;
    resize(); flush();
    expect(header.dataset.toolbarCenter).toBe("available");
    toolbarWidth = 300;
    controls.scrollLeft = 80;
    resize(); flush();
    expect(header.dataset.toolbarCenter).toBe("plot");
    expect(controls.scrollLeft).toBe(0);
    if (cleanup) cleanup();
  });

  it("disconnects and cancels a pending frame; late observer callbacks cannot write", () => {
    ChartHeader({ children: null, plotInsets: { left: 48, right: 0 } });
    const cleanup = hooks.setup?.();
    resize();
    const writes = header.style.setProperty.mock.calls.length;
    if (cleanup) cleanup();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(frames.size).toBe(0);
    resize(); flush();
    expect(header.style.setProperty).toHaveBeenCalledTimes(writes);
  });

  it("keeps Download keyboard focus when moving to the corner and back on expansion", () => {
    const part = (name: string, width: number) => ({ dataset: { chartSize: name }, getBoundingClientRect: () => ({ width }) });
    const content = controls.querySelector() as { querySelectorAll: () => unknown[] };
    content.querySelectorAll = () => [part("settings", 600), part("download", 28)];
    const element = hooks.element as { querySelector(selector: string): unknown; parentElement: { querySelector(selector: string): unknown } };
    const ranges = element.querySelector(".chart-range-btns") as { querySelectorAll: () => unknown[] };
    ranges.querySelectorAll = () => [{ dataset: { chartRange: "1D" }, getBoundingClientRect: () => ({ width: 340 }) }];
    const focusedDownload = { closest: (selector: string) => selector.includes("data-chart-size") ? { dataset: { chartSize: "download" } } : null };
    const focusedCorner = { closest: (selector: string) => selector === ".chart-download-corner" ? {} : null };
    const doc = { activeElement: focusedDownload as { closest(selector: string): unknown }, fonts: { ready: Promise.resolve() } };
    vi.stubGlobal("document", doc);
    const cornerFocus = vi.fn(() => { doc.activeElement = focusedCorner; });
    const headerFocus = vi.fn();
    const originalQuery = element.parentElement.querySelector;
    element.parentElement.querySelector = selector => selector === ".chart-content" ? originalQuery(selector)
      : { focus: selector === ".chart-download-corner button" ? cornerFocus : headerFocus };
    ChartHeader({ children: null, plotInsets: { left: 48, right: 0 } });
    const cleanup = hooks.setup?.();
    panelWidth = 1119; resize(); flush(); flush();
    expect(cornerFocus).toHaveBeenCalledOnce();
    panelWidth = 1400; resize(); flush(); flush();
    expect(headerFocus).toHaveBeenCalledOnce();
    if (cleanup) cleanup();
  });
});
