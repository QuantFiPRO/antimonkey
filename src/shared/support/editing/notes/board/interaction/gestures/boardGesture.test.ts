import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { beginBoardGesture } from "./boardGesture";

let surface: EventTarget, frames: Map<number, FrameRequestCallback>, page: HTMLElement, board: HTMLElement;
const pointer = (type: string, x = 100, y = 100, id = 1) => Object.assign(new Event(type), { clientX: x, clientY: y, pointerId: id }) as PointerEvent;
beforeEach(() => {
  surface = new EventTarget(); frames = new Map(); let serial = 0;
  vi.stubGlobal("window", surface);
  vi.stubGlobal("document", { body: { classList: { add: vi.fn(), remove: vi.fn() } } });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frames.set(++serial, callback); return serial; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => frames.delete(id));
  page = { scrollTop: 0, getBoundingClientRect: () => ({ top: 0, bottom: 600 }), setPointerCapture: vi.fn(), hasPointerCapture: () => true, releasePointerCapture: vi.fn() } as unknown as HTMLElement;
  board = { getBoundingClientRect: () => ({ left: 20, top: 40 - page.scrollTop }) } as HTMLElement;
});
afterEach(() => vi.unstubAllGlobals());
describe("board pointer gestures", () => {
  it("ignores other pointers and small motion, then finishes once and releases its listeners", () => {
    const move = vi.fn(), finish = vi.fn();
    beginBoardGesture(pointer("pointerdown"), page, board, { move, finish });
    surface.dispatchEvent(pointer("pointermove", 102, 102));
    surface.dispatchEvent(pointer("pointermove", 200, 200, 2));
    expect(move).not.toHaveBeenCalled();
    surface.dispatchEvent(pointer("pointermove", 120, 130));
    expect(move).toHaveBeenLastCalledWith({ x: 100, y: 90 });
    surface.dispatchEvent(pointer("pointerup", 120, 130));
    expect(finish).toHaveBeenCalledExactlyOnceWith(true, true);
    expect(frames.size).toBe(0);
    surface.dispatchEvent(pointer("pointermove", 300, 300));
    expect(move).toHaveBeenCalledTimes(2);
  });
  it("continues selection during edge scrolling with a stationary pointer", () => {
    const move = vi.fn(); beginBoardGesture(pointer("pointerdown"), page, board, { move, finish: vi.fn() });
    surface.dispatchEvent(pointer("pointermove", 120, 590));
    const callback = [...frames.values()][0]; frames.clear(); callback(16);
    expect(page.scrollTop).toBeGreaterThan(0);
    expect(move).toHaveBeenLastCalledWith({ x: 100, y: 550 + page.scrollTop });
  });
  it("cancels on Escape and disposal prevents a late callback from moving notes", () => {
    const move = vi.fn(), finish = vi.fn();
    const gesture = beginBoardGesture(pointer("pointerdown"), page, board, { move, finish });
    surface.dispatchEvent(pointer("pointermove", 120, 130));
    const callback = [...frames.values()][0];
    surface.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" }));
    expect(finish).toHaveBeenCalledExactlyOnceWith(false, true);
    callback(32); gesture.cancel();
    expect(finish).toHaveBeenCalledTimes(1); expect(frames.size).toBe(0);
  });
});
