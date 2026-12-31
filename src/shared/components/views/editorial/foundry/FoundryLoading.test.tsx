import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Foundry } from "./Foundry";

const mount = vi.hoisted(() => ({ effect: undefined as undefined | (() => (() => void)), set: vi.fn(), imported: vi.fn() }));
vi.mock("react", async () => {
  const { createRequire } = await import("node:module"), react = createRequire(import.meta.url)("react");
  return { ...react, default: react,
    useState: (initial: unknown) => [initial, mount.set],
    useEffect: (effect: () => (() => void)) => { mount.effect = effect; },
    lazy: (load: () => Promise<unknown>) => react.lazy(() => { mount.imported(); return load(); }),
  };
});
vi.mock("../../../shell/loading/orb/LoadingOrb", async () => {
  const { createRequire } = await import("node:module"), react = createRequire(import.meta.url)("react");
  return { PageLoader: ({ label }: { label: string }) => react.createElement("div", { "data-existing-page-loader": label }) };
});

let frames: Map<number, FrameRequestCallback>, nextFrame: number;
function frame(time: number) { const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(time)); }
beforeEach(() => {
  vi.useFakeTimers(); frames = new Map(); nextFrame = 0;
  mount.effect = undefined; mount.set.mockClear(); mount.imported.mockClear();
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.set(++nextFrame, callback); return nextFrame; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("cold Foundry page mount", () => {
  it("renders the existing loader without starting module evaluation, then opens the lazy mount only after paint", async () => {
    expect(renderToStaticMarkup(<Foundry />)).toContain('data-existing-page-loader="Loading Foundry"');
    expect(mount.imported).not.toHaveBeenCalled();
    const cleanup = mount.effect?.();
    expect(mount.set).not.toHaveBeenCalled();
    frame(0); await Promise.resolve(); expect(mount.set).not.toHaveBeenCalled();
    frame(16); await Promise.resolve(); expect(mount.set).not.toHaveBeenCalled();
    await vi.runOnlyPendingTimersAsync();
    expect(mount.set).toHaveBeenCalledExactlyOnceWith(true);
    cleanup?.();
  });
  it.each(["before paint", "between paints", "before task"])("cancels navigation %s without importing or mounting the page", async stage => {
    renderToStaticMarkup(<Foundry />);
    const cleanup = mount.effect?.();
    if (stage !== "before paint") frame(0);
    if (stage === "before task") frame(16);
    cleanup?.(); await vi.runOnlyPendingTimersAsync();
    expect(mount.imported).not.toHaveBeenCalled();
    expect(mount.set).not.toHaveBeenCalled();
    expect(frames.size).toBe(0); expect(vi.getTimerCount()).toBe(0);
  });
});
