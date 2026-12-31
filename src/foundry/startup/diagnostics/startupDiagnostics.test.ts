import { describe, expect, it, vi } from "vitest";
import { measureStartupAsync, measureStartupStage, startStartupStage } from "./startupDiagnostics";

const timing = () => ({ mark: vi.fn(), measure: vi.fn(), clearMarks: vi.fn() });
describe("Foundry startup timing", () => {
  it("records one named measurement and cleans its mark even when completed twice", () => {
    const clock = timing(), done = startStartupStage("terrain-cache-install", clock);
    const mark = clock.mark.mock.calls[0][0];
    expect(clock.measure).not.toHaveBeenCalled();
    done(); done();
    expect(clock.measure).toHaveBeenCalledExactlyOnceWith("foundry:terrain-cache-install", mark);
    expect(clock.clearMarks).toHaveBeenCalledExactlyOnceWith(mark);
  });
  it("preserves synchronous results and failures", () => {
    const clock = timing(), result = {};
    expect(measureStartupStage("capability", () => result, clock)).toBe(result);
    expect(() => measureStartupStage("capability", () => { throw new Error("driver"); }, clock)).toThrow("driver");
    expect(clock.measure).toHaveBeenCalledTimes(2);
  });
  it("measures asynchronous completion or failure without changing the result", async () => {
    const clock = timing(), result = {};
    await expect(measureStartupAsync("module", async () => result, clock)).resolves.toBe(result);
    await expect(measureStartupAsync("module", async () => { throw new Error("module"); }, clock)).rejects.toThrow("module");
    expect(clock.measure).toHaveBeenCalledTimes(2);
  });
  it("leaves initialization functional on hosts without User Timing", () => {
    const clock = { mark: () => { throw new Error("unsupported"); }, measure: vi.fn(), clearMarks: vi.fn() };
    expect(measureStartupStage("capability", () => 42, clock)).toBe(42);
    expect(clock.measure).not.toHaveBeenCalled();
  });
  it("cleans successful marks even when the host cannot create a measurement", () => {
    const clock = { mark: vi.fn(), measure: () => { throw new Error("unsupported"); }, clearMarks: vi.fn() };
    expect(measureStartupStage("capability", () => 42, clock)).toBe(42);
    expect(clock.clearMarks).toHaveBeenCalledOnce();
  });
  it("cleans navigation-cancelled asynchronous marks while owned decoding finishes safely", async () => {
    const clock = timing(), controller = new AbortController();
    let resolve!: (value: number) => void;
    const task = measureStartupAsync("decode", () => new Promise<number>(done => { resolve = done; }), clock, controller.signal);
    controller.abort();
    expect(clock.clearMarks).toHaveBeenCalledOnce();
    resolve(42); await expect(task).resolves.toBe(42);
    expect(clock.measure).toHaveBeenCalledOnce(); expect(clock.clearMarks).toHaveBeenCalledOnce();
  });
});
