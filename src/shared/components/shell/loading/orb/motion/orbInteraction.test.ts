import { afterEach, describe, expect, it, vi } from "vitest";
import { isolateOrbKey, OrbInteraction } from "./orbInteraction";

afterEach(() => vi.useRealTimers());
describe("page orb phase and interaction", () => {
  it("preserves normal speed, smoothly reaches 2.3x, holds, and decelerates without resetting phase", () => {
    vi.useFakeTimers();
    const show = vi.fn(), orb = new OrbInteraction(.8, show);
    const phase = (seconds: number) => orb.frameTime(seconds * .8);
    const speed = (seconds: number) => (phase(seconds + .00001) - phase(seconds)) / .00001 / .8;
    expect(phase(10)).toBe(8);
    orb.activate(10);
    expect(phase(10)).toBe(8);
    expect(speed(10)).toBeCloseTo(1, 3);
    expect(speed(10.09)).toBeCloseTo(1.65, 3);
    expect(speed(10.25)).toBeCloseTo(2.3, 3);
    expect(speed(10.68)).toBeCloseTo(1.65, 3);
    expect(speed(11)).toBeCloseTo(1, 3);
    expect(phase(11.1)).toBeGreaterThan(11.1 * .8);
    vi.advanceTimersByTime(1000);
    expect(show.mock.calls).toEqual([[true], [false]]);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("retriggers from the current phase and speed, with one reset timer", () => {
    vi.useFakeTimers();
    const show = vi.fn(), orb = new OrbInteraction(1, show);
    orb.activate(5);
    const before = orb.frameTime(5.5), epsilon = .000001;
    const speed = (orb.frameTime(5.5 + epsilon) - before) / epsilon;
    vi.advanceTimersByTime(500);
    orb.activate(5.5);
    expect(orb.frameTime(5.5)).toBeCloseTo(before, 9);
    expect((orb.frameTime(5.5 + epsilon) - before) / epsilon).toBeCloseTo(speed, 4);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(500);
    expect(show).not.toHaveBeenCalledWith(false);
    vi.advanceTimersByTime(500);
    expect(show).toHaveBeenLastCalledWith(false);
  });
  it("respects reduced motion, including preference changes during activation", () => {
    vi.useFakeTimers();
    const show = vi.fn(), orb = new OrbInteraction(1, show);
    orb.activate(5);
    orb.setReduced(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(show).toHaveBeenLastCalledWith(false);
    show.mockClear();
    orb.activate(5.5);
    expect(show).not.toHaveBeenCalled();
    expect(orb.frameTime(5.5)).toBe(5.5);
  });
  it("cancels reset work on unmount", () => {
    vi.useFakeTimers();
    const show = vi.fn(), orb = new OrbInteraction(1, show);
    orb.activate(5); orb.dispose(); show.mockClear();
    vi.advanceTimersByTime(2000);
    expect(vi.getTimerCount()).toBe(0);
    expect(show).not.toHaveBeenCalled();
  });
  it.each(["Enter", " "])("isolates %j on keydown and keyup while leaving native activation enabled", key => {
    const event = { key, repeat: false, stopPropagation: vi.fn(), preventDefault: vi.fn() };
    isolateOrbKey(event); isolateOrbKey(event);
    expect(event.stopPropagation).toHaveBeenCalledTimes(2);
    expect(event.preventDefault).not.toHaveBeenCalled();
    isolateOrbKey({ ...event, repeat: true });
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
  });
  it("leaves other keys alone", () => {
    const event = { key: "Tab", repeat: false, stopPropagation: vi.fn(), preventDefault: vi.fn() };
    isolateOrbKey(event);
    expect(event.stopPropagation).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });
});
