import { afterEach,describe,expect,it,vi } from "vitest";
import { createSidebarTransition } from "./sidebarTransition";
import { stylesheetSource } from "../../../../styles/shell/stylesheetSource";

const sidebarCss = stylesheetSource("sidebar.css");

/** A flex panel with an optional held width and a compositor-only offset.
 * Layout notifications model what all page ResizeObservers consume. */
function harness() {
  let rail = 48, offset = 0, reduced = false;
  let laidOutWidth = 946;
  const layoutWidths: number[] = [];
  const listeners = new Map<string, () => void>();
  const mediaListeners = new Map<string, () => void>();
  const style = { width: "", flex: "" };
  const rect = vi.fn(() => ({ left: rail + offset, width: 1000 - rail }));
  const width = () => style.width ? Number.parseFloat(style.width) : 994 - rail;
  const panel = { style, getBoundingClientRect: vi.fn(() => ({ width: width() })) };
  const animations: Array<{ cancel: ReturnType<typeof vi.fn>; onfinish: (() => void) | null; oncancel: (() => void) | null }> = [];
  const animate = vi.fn((_keyframes: Keyframe[], _options: KeyframeAnimationOptions) => {
    const animation = { cancel: vi.fn(() => { offset = 0; }), onfinish: null, oncancel: null };
    animations.push(animation);
    return animation;
  });
  const inset = { getBoundingClientRect: rect, querySelector: () => panel, animate };
  const sidebar = { parentElement: { querySelector: () => inset } };
  vi.stubGlobal("window", {
    matchMedia: () => ({ get matches() { return reduced; },
      addEventListener: (event: string, cb: () => void) => mediaListeners.set(event, cb),
      removeEventListener: (event: string) => mediaListeners.delete(event) }),
    addEventListener: (event: string, cb: () => void) => listeners.set(event, cb),
    removeEventListener: (event: string) => listeners.delete(event),
  });
  const controller = createSidebarTransition(sidebar as unknown as HTMLElement);
  const observeLayout = () => {
    const next = width();
    if (next !== laidOutWidth) { layoutWidths.push(next); laidOutWidth = next; }
  };
  return { controller, animate, animations, panel, rect, layoutWidths, listeners, mediaListeners,
    toggle(next: number) { controller.capture(); rail = next; controller.play(); observeLayout(); },
    frame(x: number) { offset = x; observeLayout(); },
    finish() { offset = 0; animations.at(-1)?.onfinish?.(); observeLayout(); },
    reduce() { reduced = true; mediaListeners.get("change")?.(); observeLayout(); },
    resize() { listeners.get("resize")?.(); observeLayout(); },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("sidebar layout and compositor transition", () => {
  it.each([156, 240])("resizes pages once per toggle with a %ipx expanded rail, never on animation frames", expanded => {
    const h = harness();
    h.toggle(expanded);
    expect(h.panel.style.width).toBe("946px");
    expect(h.layoutWidths).toEqual([]);
    const reads = h.rect.mock.calls.length + h.panel.getBoundingClientRect.mock.calls.length;
    for (let frame = 0; frame < 12; frame++) h.frame((48 - expanded) * (1 - frame / 12));
    expect(h.rect.mock.calls.length + h.panel.getBoundingClientRect.mock.calls.length).toBe(reads);
    expect(h.layoutWidths).toEqual([]);
    h.finish();
    expect(h.layoutWidths).toEqual([994 - expanded]);
    expect(h.panel.style).toEqual({ width: "", flex: "" });

    h.toggle(48);
    expect(h.layoutWidths).toEqual([994 - expanded, 946]);
    for (let frame = 0; frame < 12; frame++) h.frame((expanded - 48) * (1 - frame / 12));
    h.finish();
    expect(h.layoutWidths).toHaveLength(2);
    expect(h.animate).toHaveBeenLastCalledWith([
      { transform: `translate3d(${expanded - 48}px, 0, 0)` },
      { transform: "translate3d(0, 0, 0)" },
    ], { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" });
    h.controller.dispose();
    expect(sidebarCss).not.toMatch(/transition:[^;]*(?:min-width|\bwidth)\b/);
  });

  it("retargets from the current visual position and ignores a cancelled animation's late finish", () => {
    const h = harness();
    h.toggle(156);
    const oldFinish = h.animations[0].onfinish;
    h.frame(-60); // The page has reached x=96.
    h.toggle(48);
    expect(h.animations[0].cancel).toHaveBeenCalledOnce();
    expect(h.animate.mock.calls.at(-1)?.[0]).toEqual([
      { transform: "translate3d(48px, 0, 0)" }, { transform: "translate3d(0, 0, 0)" },
    ]);
    h.frame(20);
    h.toggle(156);
    expect(h.panel.style.width).toBe("946px");
    oldFinish?.();
    expect(h.panel.style.width).toBe("946px");
    h.finish();
    expect(h.panel.style.width).toBe("");
    h.controller.dispose();
  });

  it("uses immediate layout under reduced motion, including a preference change during motion", () => {
    const h = harness();
    h.toggle(156);
    h.reduce();
    expect(h.animations[0].cancel).toHaveBeenCalledOnce();
    expect(h.panel.style.width).toBe("");
    h.toggle(48);
    expect(h.animate).toHaveBeenCalledOnce();
    expect(h.layoutWidths).toEqual([838, 946]);
    h.controller.dispose();
  });

  it("releases held geometry on window resize, unmount, and external animation cancellation", () => {
    const h = harness();
    h.toggle(156); h.resize();
    expect(h.panel.style.width).toBe("");
    h.toggle(48); h.finish(); h.toggle(156);
    h.animations.at(-1)?.oncancel?.();
    expect(h.panel.style.width).toBe("");
    h.toggle(48); h.finish(); h.toggle(156);
    h.controller.dispose();
    expect(h.panel.style).toEqual({ width: "", flex: "" });
    expect(h.listeners.size + h.mediaListeners.size).toBe(0);
    const calls = h.animate.mock.calls.length;
    h.controller.capture(); h.controller.play();
    expect(h.animate).toHaveBeenCalledTimes(calls);
  });

  it("does nothing on mount or a batched toggle that returns to the original position", () => {
    const h = harness();
    h.controller.play();
    h.toggle(48);
    expect(h.animate).not.toHaveBeenCalled();
    expect(h.panel.style.width).toBe("");
    h.controller.dispose();
  });
});
