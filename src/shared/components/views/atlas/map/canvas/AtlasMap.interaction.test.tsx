import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AtlasMap, type AtlasMapHandle } from "../AtlasMap";
import { ATLAS_REGION_BY_ID } from "../../../../../data/atlas/atlas";
import { fitBox, lonLatBox, MAX_ZOOM, MIN_ZOOM, relativeZoom, type Camera } from "../../../../../utils/features/atlas/geo/atlasGeo";

// Exercise the component's real event handlers in Node. This harness supplies
// hooks and a measured element, without a browser, renderer, or synthetic UI.
const hooks = vi.hoisted(() => ({ effects: [] as (() => void | (() => void))[], states: [] as unknown[] }));
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...react, default: react,
    useRef: (current: unknown) => ({ current }),
    useState: (initial: unknown) => {
      const index = hooks.states.length;
      hooks.states.push(typeof initial === "function" ? initial() : initial);
      return [hooks.states[index], (next: unknown) => { hooks.states[index] = typeof next === "function" ? next(hooks.states[index]) : next; }];
    },
    useCallback: (fn: unknown) => fn,
    useMemo: (fn: () => unknown) => fn(),
    useEffect: (fn: () => void | (() => void)) => { hooks.effects.push(fn); },
    useLayoutEffect: (fn: () => void | (() => void)) => { hooks.effects.push(fn); },
    useImperativeHandle: (ref: { current: unknown }, fn: () => unknown) => { ref.current = fn(); },
  };
});
vi.mock("../../../../../utils/features/atlas/geo/atlasBasemap", () => ({
  loadCoarseLayer: () => new Promise(() => {}),
  loadFineLayer: () => new Promise(() => {}),
  loadStateLines: () => new Promise(() => {}),
}));

const cleanups: (() => void)[] = [];
/** `pageWidth` is the Atlas page around the map; a desktop-wide page by default. */
function mount(width = 600, reduced = true, pageWidth = 1440) {
  hooks.effects = []; hooks.states = [];
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  const page = Object.assign(new EventTarget(), { clientWidth: pageWidth });
  const windowTarget = new EventTarget();
  vi.stubGlobal("window", Object.assign(windowTarget, { matchMedia: () => ({ matches: reduced }), setTimeout, clearTimeout }));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => setTimeout(() => fn(performance.now()), 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  const node = {
    clientWidth: width, clientHeight: 600, clientLeft: 0, clientTop: 0,
    closest: () => page, getBoundingClientRect: () => ({ left: 0, top: 0 }),
    setPointerCapture: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(),
  };
  const ref = { current: null as AtlasMapHandle | null }, onSelect = vi.fn(), onRegion = vi.fn();
  const hit = { closest: (selector: string) => selector === "[data-atlas-hit]" ? hit : null };
  const background = { closest: () => null };
  const pointer = (id: number, x: number, y: number, marker = false) => ({
    pointerId: id, pointerType: "touch", button: 0, clientX: x, clientY: y,
    timeStamp: performance.now(), target: marker ? hit : background, currentTarget: node,
  });
  type PointerHandler = (event: ReturnType<typeof pointer>) => void;
  type TestProps = {
    ref: { current: typeof node };
    onClickCapture: (event: { detail: number; preventDefault: () => void; stopPropagation: () => void }) => void;
    onPointerDown: PointerHandler; onPointerMove: PointerHandler; onPointerUp: PointerHandler; onPointerCancel: PointerHandler;
    onClick: () => void; "aria-label"?: string; children?: unknown;
  };
  const root = AtlasMap({ ref, sites: [], links: [], scope: null, selectedId: null, hoveredId: null, onSelect, onHover: vi.fn(), onRegion }) as ReactElement<TestProps>;
  root.props.ref.current = node;
  for (const effect of hooks.effects) { const cleanup = effect(); if (cleanup) cleanups.push(cleanup); }
  const click = (detail = 1) => {
    const event = { detail, preventDefault: vi.fn(), stopPropagation: vi.fn() };
    root.props.onClickCapture(event);
    return event;
  };
  const find = (element: unknown, label: string): TestProps | undefined => {
    if (!element || typeof element !== "object") return;
    const props = (element as ReactElement<TestProps>).props;
    if (!props) return;
    if (props["aria-label"] === label) return props;
    for (const child of [props.children].flat(Infinity)) { const match = find(child, label); if (match) return match; }
  };
  return { node, page, ref, onSelect, onRegion, pointer, click,
    down: root.props.onPointerDown, move: root.props.onPointerMove, up: root.props.onPointerUp, cancel: root.props.onPointerCancel,
    camera: () => hooks.states[1] as Camera,
    control: (label: string) => find(root, label)!,
  };
}
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.useRealTimers(); vi.unstubAllGlobals();
});

describe("Atlas touch event paths", () => {
  it.each([false, true])("pans with one finger, including a gesture starting on a marker (%s)", marker => {
    const h = mount(), before = h.camera();
    h.down(h.pointer(1, 180, 200, marker));
    h.move(h.pointer(1, 230, 220, marker));
    expect(h.camera().cx).not.toBe(before.cx);
    expect(h.camera().cy).not.toBe(before.cy);
    h.up(h.pointer(1, 230, 220, marker));
    expect(h.click().stopPropagation).toHaveBeenCalledOnce();
    expect(h.click(0).stopPropagation).not.toHaveBeenCalled(); // Keyboard controls remain usable after a drag.
    vi.runAllTimers();
    expect(h.onSelect).not.toHaveBeenCalled();
  });
  it("leaves a stationary marker tap to its native click without deselecting or capturing it", () => {
    const h = mount(), before = h.camera();
    h.down(h.pointer(1, 180, 200, true));
    h.up(h.pointer(1, 180, 200, true));
    expect(h.node.setPointerCapture).not.toHaveBeenCalled();
    expect(h.click().stopPropagation).not.toHaveBeenCalled();
    expect(h.camera()).toEqual(before);
    vi.runAllTimers();
    expect(h.onSelect).not.toHaveBeenCalled();
  });
  it.each([false, true])("pinches from the map or a marker (%s), keeping zoom limits and suppressing accidental selection", marker => {
    const h = mount(), before = h.camera().k;
    h.down(h.pointer(1, 200, 300, marker));
    h.down(h.pointer(2, 300, 300, true));
    expect(h.node.setPointerCapture).toHaveBeenCalledWith(1);
    expect(h.node.setPointerCapture).toHaveBeenCalledWith(2);
    h.move(h.pointer(2, 500, 300, true));
    expect(h.camera().k).toBeGreaterThan(before);
    h.move(h.pointer(2, 100_000, 300, true));
    expect(relativeZoom(h.camera(), { width: 600, height: 600 })).toBeLessThanOrEqual(MAX_ZOOM);
    h.up(h.pointer(2, 500, 300, true));
    const released = h.camera();
    h.move(h.pointer(1, 100, 100, marker));
    expect(h.camera()).toEqual(released); // A lifted pinch does not jump into a drag.
    h.up(h.pointer(1, 100, 100, marker));
    expect(h.click().stopPropagation).toHaveBeenCalledOnce();
  });
  it("cancels a touch without scheduling deselection, then accepts the next marker tap", () => {
    const h = mount();
    h.down(h.pointer(1, 180, 200));
    h.cancel(h.pointer(1, 180, 200));
    h.down(h.pointer(2, 250, 250, true));
    h.up(h.pointer(2, 250, 250, true));
    expect(h.click().stopPropagation).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(h.onSelect).not.toHaveBeenCalled();
  });
  it("interpolates the existing West US frame and settles on it when motion is allowed", () => {
    const h = mount(600, false), world = h.camera();
    const target = fitBox(lonLatBox(ATLAS_REGION_BY_ID.get("western-us")!.bounds), { width: 600, height: 600 }, 36);
    h.ref.current!.frameRegion("western-us");
    expect(h.camera()).toEqual(world);
    vi.advanceTimersByTime(160);
    expect(h.camera()).not.toEqual(world);
    expect(h.camera()).not.toEqual(target);
    vi.advanceTimersByTime(2000);
    expect(h.camera()).toEqual(target);
  });
  // Content-width cases for phone, large phone, Mini, iPad and laptop with
  // expanded/collapsed rails, plus the raw tablet/phone container widths.
  it.each([172, 264, 256, 348, 470, 662, 522, 714, 1078, 1270, 320, 390, 768, 834])("keeps manual region, World, reset and zoom controls at %ipx with reduced motion", width => {
    const h = mount(width), world = h.camera();
    h.ref.current!.frameRegion("western-us");
    expect(h.camera()).toEqual(fitBox(lonLatBox(ATLAS_REGION_BY_ID.get("western-us")!.bounds), { width, height: 600 }, 36));
    h.ref.current!.frameWorld();
    expect(h.camera()).toEqual(world);
    for (let i = 0; i < 40; i++) h.control("Zoom in").onClick();
    expect(relativeZoom(h.camera(), { width, height: 600 })).toBeCloseTo(MAX_ZOOM);
    for (let i = 0; i < 40; i++) h.control("Zoom out").onClick();
    expect(relativeZoom(h.camera(), { width, height: 600 })).toBeCloseTo(MIN_ZOOM);
    h.control("Reset view").onClick();
    expect(h.camera()).toEqual(world);
  });
});

describe("Atlas first view", () => {
  const westernUs = (width: number) => fitBox(lonLatBox(ATLAS_REGION_BY_ID.get("western-us")!.bounds), { width, height: 600 }, 36);
  // Phone pages, an iPad portrait page and a slim window: the very first
  // camera is the western US frame, with no world view and no flight after it.
  it.each([[360, 360], [390, 390], [430, 430], [768, 768], [600, 1000]])("opens a %ipx map on a %ipx page straight on the western US", (width, page) => {
    const h = mount(width, false, page);
    expect(h.camera()).toEqual(westernUs(width));
    expect(h.onRegion).toHaveBeenCalledOnce();
    expect(h.onRegion).toHaveBeenCalledWith("western-us");
    vi.advanceTimersByTime(5000);
    expect(h.camera()).toEqual(westernUs(width));
    expect(h.onRegion).toHaveBeenCalledOnce();
  });
  it.each([1024, 1280, 1440])("keeps the world on a %ipx desktop page", page => {
    const h = mount(900, false, page);
    expect(h.camera()).not.toEqual(westernUs(900));
    vi.advanceTimersByTime(5000);
    expect(h.onRegion).not.toHaveBeenCalled();
  });
  it("lets the World tab leave the western US start", () => {
    const h = mount(390, true, 390);
    h.ref.current!.frameWorld();
    expect(h.camera()).not.toEqual(westernUs(390));
  });
});
