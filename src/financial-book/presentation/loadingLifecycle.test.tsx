import { renderToStaticMarkup } from "react-dom/server";
import { Object3D } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FinancialBookPrototype } from "./surfaces/FinancialBookPrototype";
import { FINANCIAL_BOOK_SPREADS } from "../edition/state/config";

const mount = vi.hoisted(() => ({ effects: [] as Array<() => void | (() => void)>, ref: 0, element: undefined as unknown, set: vi.fn(), renderer: undefined as unknown, load: vi.fn(), compile: vi.fn(), renders: vi.fn(), disposed: vi.fn(), runtimeDispose: vi.fn(), options: undefined as unknown, setClosed: vi.fn(() => true), cover: vi.fn() }));
vi.mock("react", async () => {
  const { createRequire } = await import("node:module"), react = createRequire(import.meta.url)("react");
  return { ...react, default: react,
    useState: (initial: unknown) => [initial, mount.set],
    useRef: (initial: unknown) => ({ current: mount.ref++ === 0 ? mount.element : initial }),
    useId: () => "book-data",
    useEffect: (effect: () => void | (() => void)) => { mount.effects.push(effect); },
  };
});
vi.mock("../../shared/components/shell/loading/orb/LoadingOrb", async () => {
  const { createRequire } = await import("node:module"), react = createRequire(import.meta.url)("react");
  return { PageLoader: () => react.createElement("div", { "data-shared-orb": "42" }) };
});
vi.mock("three", async importOriginal => {
  const actual = await importOriginal<typeof import("three")>();
  return { ...actual, WebGLRenderer: function () { return mount.renderer; } };
});
vi.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({ GLTFLoader: class { loadAsync = mount.load; setMeshoptDecoder() { return this; } } }));
vi.mock("../scene/geometry/turn/turnScene", () => ({ closurePose: () => ({ swing: 0, slide: 0 }), FinancialBookSceneController: class {
  constructor(_gltf: unknown, _textures: unknown, options: unknown) { mount.options = options; }
  state = { frame: () => ({ settledSpread: 0, targetSpread: 0, active: null }) };
  texturesReady = true;
  requiredPageIds = () => ["executive-index", "company-overview"];
  refresh = vi.fn(); update = () => this.state.frame(); navigate = () => this.state.frame();
  setHoveredChapter = vi.fn(); setPrintHover = vi.fn(() => false); setPrintLodBias = vi.fn(); animating = false; dispose = mount.runtimeDispose;
  closed = false; closeProgress = 0; setCoverArt = mount.cover; setClosed = mount.setClosed; setCloseHovered = vi.fn();
} }));

let frames: Map<number, FrameRequestCallback>, nextFrame: number;
let listeners: Map<string, (event: Event) => void>;
let finishCompile: () => void;
const flush = async () => { for (let i = 0; i < 25; i++) await Promise.resolve(); };
beforeEach(() => {
  mount.effects = []; mount.ref = 0; mount.set.mockClear(); mount.renders.mockClear(); mount.disposed.mockClear(); mount.runtimeDispose.mockClear();
  mount.options = undefined; mount.setClosed.mockClear(); mount.cover.mockClear();
  frames = new Map(); nextFrame = 0; listeners = new Map();
  const canvas = { style: {}, setAttribute: vi.fn(), remove: vi.fn(),
    addEventListener: (name: string, handler: (event: Event) => void) => listeners.set(name, handler),
    removeEventListener: (name: string) => listeners.delete(name), getBoundingClientRect: () => ({ left: 0, top: 0, width: 1600, height: 900 }) };
  mount.element = { clientWidth: 1600, clientHeight: 900, appendChild: vi.fn(), focus: vi.fn() };
  mount.renderer = { domElement: canvas, capabilities: { maxTextureSize: 4096, getMaxAnisotropy: () => 8 },
    shadowMap: {}, setPixelRatio: vi.fn(), setSize: vi.fn(), initTexture: vi.fn(),
    compileAsync: mount.compile, render: mount.renders, dispose: mount.disposed, getContext: () => ({ isContextLost: () => false }) };
  mount.compile.mockReset().mockImplementation(() => new Promise<void>(resolve => { finishCompile = resolve; }));
  mount.load.mockResolvedValue({ scene: new Object3D(), animations: [] });
  vi.stubGlobal("window", { devicePixelRatio: 1 });
  vi.stubGlobal("document", { fonts: { ready: Promise.resolve() }, createElement: () => ({ width: 0, height: 0, getContext: () => ({ drawImage: vi.fn(), fillRect: vi.fn() }) }) });
  vi.stubGlobal("Image", class { onload?: () => void; set src(_value: string) { queueMicrotask(() => this.onload?.()); } });
  vi.stubGlobal("ResizeObserver", class { observe = vi.fn(); disconnect = vi.fn(); });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.set(++nextFrame, callback); return nextFrame; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function start(onReady = vi.fn(), renderCover?: () => string) {
  const html = renderToStaticMarkup(<FinancialBookPrototype assetUrl="safe.glb" renderPage={() => "<svg/>"} renderCover={renderCover} detailedData={<table><caption>Reported financial data</caption></table>} onReady={onReady} />);
  mount.effects[0](); const cleanup = mount.effects[1]();
  return { html, onReady, cleanup };
}

describe("financial book first complete frame and failures", () => {
  it("reveals a closed cover at the saved spread, waits 900ms after the first frame, then opens", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.stubGlobal("localStorage", { getItem: () => JSON.stringify({ pageId: FINANCIAL_BOOK_SPREADS[4].leftPageId, savedAt: Date.now() }), setItem: vi.fn() });
    const { cleanup } = start(vi.fn(), () => "<svg/>"); await flush();
    expect(mount.options).toMatchObject({ initialSpread: 4, closed: true });
    expect(mount.cover).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(2000);
    expect(mount.setClosed).not.toHaveBeenCalled();
    finishCompile(); await flush();
    const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(16)); await flush();
    await vi.advanceTimersByTimeAsync(899); expect(mount.setClosed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1); expect(mount.setClosed).toHaveBeenCalledExactlyOnceWith(false);
    cleanup?.();
  });

  it("cancels the delayed entrance when the reader leaves after the cover appears", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }); const { cleanup } = start(); await flush(); finishCompile(); await flush();
    const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(16)); await flush();
    cleanup?.(); await vi.advanceTimersByTimeAsync(1000);
    expect(mount.setClosed).not.toHaveBeenCalled();
  });
  it("keeps the existing orb until textures and shaders are prepared and an entire frame is rendered", async () => {
    const order: string[] = [];
    mount.renders.mockImplementation(() => order.push("complete render"));
    const ready = vi.fn((value: boolean) => { if (value) order.push("reveal"); });
    const { html, cleanup } = start(ready);
    expect(html).toContain('data-shared-orb="42"');
    expect(html).not.toContain("Preparing the financial book");
    expect(html).not.toContain("financial-book-footer");
    expect(html).toContain("Reported financial data");
    await flush();
    expect(mount.compile).toHaveBeenCalled();
    expect(ready.mock.calls).toEqual([[false]]);
    expect(mount.renders).not.toHaveBeenCalled();
    finishCompile(); await flush();
    const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(16)); await flush();
    expect(order).toEqual(["complete render", "reveal"]);
    expect(ready.mock.calls).toEqual([[false], [true]]);
    cleanup?.(); expect(mount.disposed).toHaveBeenCalledOnce();
  });
  it("settles loading into usable native data after model failure", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    mount.load.mockRejectedValue(new Error("WebAssembly.instantiate(): violates the following Content Security Policy directive"));
    const { onReady, cleanup } = start(); await flush();
    expect(onReady.mock.calls).toEqual([[false], [true]]);
    // The raw engine message is logged, never shown: the reader gets the quiet notice.
    expect(mount.set).toHaveBeenCalledWith("The 3D view is unavailable. Financial text, tables and sources remain available.");
    expect(mount.set.mock.calls.flat().join(" ")).not.toContain("Content Security Policy");
    expect(logged).toHaveBeenCalled(); logged.mockRestore();
    expect(mount.renders).not.toHaveBeenCalled(); cleanup?.();
  });
  it("does not reveal an unmounted view when shader preparation completes late", async () => {
    const { onReady, cleanup } = start(); await flush(); cleanup?.(); finishCompile(); await flush();
    expect(onReady.mock.calls).toEqual([[false]]);
    expect(frames.size).toBe(0); expect(mount.renders).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0); expect(mount.runtimeDispose).toHaveBeenCalledOnce();
  });
  it("retains fallback data and diagnostics after WebGL context loss", async () => {
    const { onReady, cleanup } = start(); await flush();
    const event = { preventDefault: vi.fn() } as unknown as Event;
    listeners.get("webglcontextlost")?.(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(mount.set).toHaveBeenCalledWith("The 3D view is unavailable. Financial text, tables and sources remain available.");
    expect(onReady).toHaveBeenLastCalledWith(true); cleanup?.(); finishCompile(); await flush();
  });
  it("handles context loss while initial page rasterization is still pending", async () => {
    let decode: (() => void) | undefined;
    vi.stubGlobal("Image", class { onload?: () => void; set src(_value: string) { decode = () => this.onload?.(); } });
    const { onReady, cleanup } = start(); await flush();
    expect(mount.compile).not.toHaveBeenCalled();
    listeners.get("webglcontextlost")?.({ preventDefault: vi.fn() } as unknown as Event);
    expect(onReady).toHaveBeenLastCalledWith(true);
    decode?.(); await flush(); cleanup?.();
    expect(mount.renders).not.toHaveBeenCalled(); expect(frames.size).toBe(0);
  });
  it("warms hidden turning geometry under the orb, then restores a complete resting frame", async () => {
    const root = new Object3D();
    const sheet = new Object3D(); sheet.name = "Turning_Sheet_Front"; sheet.visible = false; root.add(sheet);
    mount.load.mockResolvedValue({ scene: root, animations: [] });
    const visible: boolean[] = []; mount.renders.mockImplementation(() => visible.push(sheet.visible));
    const { onReady, cleanup } = start(); await flush(); finishCompile(); await flush();
    expect(visible).toEqual([true]); expect(onReady.mock.calls).toEqual([[false]]);
    const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(callback => callback(16)); await flush();
    expect(visible).toEqual([true, false]); expect(onReady).toHaveBeenLastCalledWith(true); cleanup?.();
  });
});
