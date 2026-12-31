import { afterEach, vi } from "vitest";
import { LineChart } from "./LineChart";
import { createCanvas } from "@napi-rs/canvas";

const hooks = vi.hoisted(() => ({ effects: [] as Array<() => unknown>, refs: [] as Array<{ current: unknown }> }));
vi.mock("react", async () => ({ ...await vi.importActual<typeof import("react")>("react"),
  useEffect: (effect: () => unknown) => { hooks.effects.push(effect); }, useRef: (current: unknown) => { const ref = { current }; hooks.refs.push(ref); return ref; },
  useState: (initial: unknown) => [initial, () => {}], useCallback: (fn: unknown) => fn,
}));

/** A canvas gradient that remembers where it was anchored and what its stops were. */
type Gradient = { args: number[]; stops: Array<[number, string]>; native?: CanvasGradient; addColorStop(position: number, color: string): void };
export const gradientOf = (value: unknown) => value as Gradient;
export const SHADE = "rgba(0,0,0,0.14)";
/** The "sunglasses" over a completed session: one fillRect with stronger black shading. */
export const isShade = (c: { op: string; fill: unknown }) => c.op === "fillRect" && (c.fill as Gradient | undefined)?.stops?.some(([, color]) => color === SHADE);

/** Command-level renderer validation; no application, browser, screenshot or GPU is involved. */
export function rendererHarness(width = 900, height = 480, capturePaths = false, raster?: CanvasRenderingContext2D) {
  hooks.effects = []; hooks.refs = [];
  type PathCommand = { op: string; args: unknown[] };
  const commands: Array<{ op: string; args: unknown[]; font: string; alpha: number; fill: unknown; stroke?: string; path?: PathCommand[] }> = [];
  const state = { font: "", globalAlpha: 1, fillStyle: "", strokeStyle: "", textAlign: "left" };
  let path: PathCommand[] = [];
  const stack: typeof state[] = [];
  const ctx = new Proxy(state, { get(target, key) {
    if (key in target) return target[key as keyof typeof target];
    if (key === "measureText") return (text: string) => ({ width: text.length * 6 });
    if (key === "getTransform") return () => raster?.getTransform() ?? { a: 1, b: 0, c: 0, d: 1 };
    if (key === "createLinearGradient") return (...args: number[]) => {
      const native = raster?.createLinearGradient(...args as [number, number, number, number]);
      const gradient: Gradient = { args, stops: [], native, addColorStop(position, color) { gradient.stops.push([position, color]); native?.addColorStop(position, color); } };
      return gradient;
    };
    if (key === "save") return () => { stack.push({ ...state }); raster?.save(); };
    if (key === "restore") return () => { Object.assign(state, stack.pop() ?? {}); raster?.restore(); };
    return (...args: unknown[]) => {
      const op = String(key);
      if (capturePaths && op === "beginPath") path = [];
      if (capturePaths && ["moveTo", "lineTo", "arc", "rect", "closePath"].includes(op)) path.push({ op, args });
      const command = { op, args, font: state.font, alpha: state.globalAlpha, fill: state.fillStyle };
      commands.push(capturePaths ? { ...command, stroke: state.strokeStyle, path: op === "stroke" || op === "fill" ? [...path] : undefined } : command);
      if (raster) {
        const method = Reflect.get(raster, key);
        if (typeof method === "function") Reflect.apply(method, raster, args);
      }
    };
  }, set(target, key, value) {
    Reflect.set(target, key, value);
    if (raster) Reflect.set(raster, key, (value as Gradient)?.native ?? value);
    return true;
  } }) as unknown as CanvasRenderingContext2D;
  let move: ((event: MouseEvent) => void) | undefined;
  let leave: (() => void) | undefined;
  let resize: (() => void) | undefined;
  const canvas = { width: 0, height: 0, parentElement: {}, getContext: () => ctx,
    getBoundingClientRect: () => ({ width, height, left: 0, top: 0 }),
    addEventListener: (name: string, listener: (event: MouseEvent) => void) => { if (name === "mousemove") move = listener; if (name === "mouseleave") leave = listener as unknown as () => void; }, removeEventListener() {},
  } as unknown as HTMLCanvasElement;
  vi.stubGlobal("window", { devicePixelRatio: 1, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) });
  vi.stubGlobal("document", { fonts: { check: () => true }, createElement: () => createCanvas(1, 1) });
  vi.stubGlobal("ResizeObserver", class { constructor(fn: () => void) { resize = fn; } observe() {} disconnect() {} });
  vi.stubGlobal("requestAnimationFrame", (fn: () => void) => { fn(); return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  return { canvas, commands, ctx, mount: () => hooks.effects.map(effect => effect()).filter((fn): fn is () => void => typeof fn === "function"),
    leave: () => leave?.(),
    attachMarker: (marker: unknown) => { hooks.refs[1].current = marker; },
    paintExport: (target = ctx, cssWidth = width, cssHeight = height, view: { grid: boolean; watermark: boolean; dateAxis?: boolean; priceAxis?: boolean } = { grid: false, watermark: false }) => {
      const painter = hooks.refs.map(ref => ref.current).find(value => value && typeof value === "object" && "paint" in value) as { paint: (ctx: CanvasRenderingContext2D, width: number, height: number, view: { grid: boolean; watermark: boolean; dateAxis?: boolean; priceAxis?: boolean }) => unknown };
      return painter.paint(target, cssWidth, cssHeight, view);
    },
    resize: (nextWidth: number, nextHeight: number) => { width = nextWidth; height = nextHeight; resize?.(); },
    hover: (y = 80, x = width / 2) => move?.({ clientX: x, clientY: y } as MouseEvent) };
}
afterEach(() => vi.unstubAllGlobals());

export const data = ["2026-10-09", "2026-10-12", "2026-10-14"].map((date, i) => ({ x: Date.parse(`${date}T13:30Z`), y: 8 + i }));
export const props = (h: ReturnType<typeof rendererHarness>) => ({ data, color: "#00cc66", label: "UAMY", formatValue: String,
  canvasRef: { current: h.canvas }, hideLabel: true, hideValue: true, showDateAxis: true, edgeToEdge: true,
  xScaleMode: "market" as const, rangeLabel: "1W", watermarkLabel: "", interactive: true });

export function renderLineChart(chartProps: Parameters<typeof LineChart>[0]) {
  return LineChart(chartProps);
}
