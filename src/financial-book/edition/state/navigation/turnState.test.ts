import { describe, expect, it } from "vitest";
import { BookTurnState, DEFAULT_BOOK_PHYSICS } from "./turnState";

const book = (spreadCount = 8) => new BookTurnState({ ...DEFAULT_BOOK_PHYSICS, spreadCount });
function conserved(state: BookTurnState) {
  const frame = state.frame();
  expect(frame.leftStackSheets + frame.rightStackSheets + frame.detachedSheets).toBe(160);
  expect(frame.leftStackSheets).toBeGreaterThan(0);
  expect(frame.rightStackSheets).toBeGreaterThan(0);
  if (frame.active) expect(frame.active.progress).toBeGreaterThanOrEqual(0);
  if (frame.active) expect(frame.active.progress).toBeLessThanOrEqual(1);
}

describe("physical financial-book navigation", () => {
  it("detaches a real sheet, keeps both sides associated and merges it at landing", () => {
    const state = book();
    state.request(1);
    expect(state.advance(DEFAULT_BOOK_PHYSICS.durationSeconds / 2)).toMatchObject({ leftSpread: 0, rightSpread: 1, leftStackSheets: 80, rightStackSheets: 79, detachedSheets: 1, active: { low: 0, progress: 0.5 } });
    conserved(state);
    expect(state.advance(DEFAULT_BOOK_PHYSICS.durationSeconds / 2)).toMatchObject({ settledSpread: 1, leftStackSheets: 81, rightStackSheets: 79, detachedSheets: 0, active: null });
    conserved(state);
  });

  it("lands the current sheet before honoring a request back to its source", () => {
    const state = book();
    state.request(1); state.advance(DEFAULT_BOOK_PHYSICS.durationSeconds * .6);
    const before = state.frame();
    const pending = state.request(0);
    expect(pending.active).toEqual(before.active);
    expect(pending.leftSpread).toBe(before.leftSpread);
    expect(pending.rightSpread).toBe(before.rightSpread);
    expect(state.advance(DEFAULT_BOOK_PHYSICS.durationSeconds * .5)).toMatchObject({ settledSpread: 1, targetSpread: 0, active: { origin: 1, direction: -1 } });
    state.advance(DEFAULT_BOOK_PHYSICS.durationSeconds);
    expect(state.frame().settledSpread).toBe(0);
    expect(state.frame().active).toBeNull();
    conserved(state);
  });

  it("turns directly to a non-adjacent chapter in one conserved physical packet", () => {
    const state = book(); state.request(7);
    expect(state.frame()).toMatchObject({ leftSpread: 0, rightSpread: 7, leftStackSheets: 80, rightStackSheets: 73, detachedSheets: 7, active: { low: 0, high: 7, origin: 0 } });
    const duration = DEFAULT_BOOK_PHYSICS.durationSeconds, steps = Math.round(duration / .05) - 1;
    const frames = Array.from({ length: steps }, () => state.advance(.05));
    frames.forEach(frame => { expect(frame.settledSpread).toBe(0); expect(frame.rightSpread).toBe(7); conserved(state); });
    expect(state.advance(duration - steps * .05 + 1e-6)).toMatchObject({ settledSpread: 7, targetSpread: 7, active: null });
    state.request(0);
    expect(state.frame()).toMatchObject({ detachedSheets: 7, active: { low: 0, high: 7, origin: 7, progress: 1, direction: -1 } });
    expect(state.advance(duration + 1e-6)).toMatchObject({ settledSpread: 0, active: null });
    conserved(state);
  });

  it("coalesces repeated selections while preserving in-flight packet ownership", () => {
    const state = book();
    state.request(7); state.advance(0.4);
    for (let i = 0; i < 10_000; i++) { state.request(i % 8); conserved(state); }
    state.request(4);
    const frames = Array.from({ length: Math.ceil(DEFAULT_BOOK_PHYSICS.durationSeconds * 5 / .1) }, () => state.advance(0.1));
    frames.forEach(frame => {
      if (frame.active) expect(frame.rightSpread - frame.leftSpread).toBe(frame.detachedSheets);
    });
    expect(state.frame()).toMatchObject({ settledSpread: 4, targetSpread: 4, active: null });
    conserved(state);
  });

  it.each([[0, 1, 3], [7, 6, 2], [0, 7, 3], [7, 0, 4]])("finishes %i → %i then continues immediately to %i without rewinding", (start, first, latest) => {
    const state = book(), duration = DEFAULT_BOOK_PHYSICS.durationSeconds;
    state.reset(start); state.request(first); state.advance(duration * .4);
    const before = state.frame();
    state.request(latest);
    expect(state.frame().active).toEqual(before.active);
    expect(state.frame().targetSpread).toBe(latest);
    const continued = state.advance(duration * .7);
    expect(continued).toMatchObject({ settledSpread: first, targetSpread: latest, active: { origin: first, low: Math.min(first, latest), high: Math.max(first, latest) } });
    expect(continued.active!.progress).toBeCloseTo(latest > first ? .1 : .9);
    conserved(state);
    state.advance(duration);
    expect(state.frame()).toMatchObject({ settledSpread: latest, active: null });
    conserved(state);
  });

  it("replaces pending destinations and cancels the continuation when the current landing is reselected", () => {
    const state = book(), duration = DEFAULT_BOOK_PHYSICS.durationSeconds;
    state.request(1); state.advance(duration * .4);
    const before = state.frame().active;
    for (const destination of [7, 4, 0, 6, 1]) {
      state.request(destination);
      expect(state.frame().active).toEqual(before);
    }
    expect(state.advance(duration)).toMatchObject({ settledSpread: 1, targetSpread: 1, active: null });
    conserved(state);
  });

  it("supports arbitrary spread counts, clamps invalid requests and ignores bad delta time", () => {
    const state = book(3);
    state.request(99); expect(state.frame().targetSpread).toBe(2);
    state.advance(DEFAULT_BOOK_PHYSICS.durationSeconds * 2); expect(state.frame().settledSpread).toBe(2);
    state.request(-9); state.advance(DEFAULT_BOOK_PHYSICS.durationSeconds * 2); expect(state.frame().settledSpread).toBe(0);
    state.request(NaN); state.advance(Infinity); expect(state.frame().active).toBeNull();
    expect(() => book(0)).toThrow();
    expect(() => book(81)).toThrow("Right page stack");
  });

  it("returns immutable frame copies so a renderer cannot corrupt state", () => {
    const state = book(); state.request(1);
    const frame = state.frame(); frame.active!.progress = 0.9;
    expect(state.frame().active!.progress).toBe(0);
  });

  it("maintains physical chapter progression across five chapters and rapid endpoint reversals", () => {
    const state = book(5);
    for (const destination of [4, 0, 3, 1, 4, 0]) {
      state.request(destination);
      for (let frame = 0; frame < 1000 && state.frame().active; frame++) {
        state.advance(1 / 60); conserved(state);
        expect(state.frame().rightSpread).toBeLessThan(5);
      }
      expect(state.frame().settledSpread).toBe(destination);
      expect(state.frame().leftStackSheets).toBe(80 + destination);
      expect(state.frame().rightStackSheets).toBe(80 - destination);
      state.request(destination === 0 ? 4 : 0); state.advance(1 / 60);
      const phase = state.frame().active!.progress;
      state.request(destination);
      expect(state.frame().active!.progress).toBe(phase);
      state.advance(1 / 60); conserved(state);
    }
  });

  it("starts on a remembered spread and re-seats a resting book without a turn", () => {
    const state = new BookTurnState({ ...DEFAULT_BOOK_PHYSICS, spreadCount: 8 }, 5);
    expect(state.frame()).toMatchObject({ settledSpread: 5, targetSpread: 5, active: null, leftStackSheets: 85, rightStackSheets: 75 });
    expect(new BookTurnState({ ...DEFAULT_BOOK_PHYSICS, spreadCount: 8 }, 40).frame().settledSpread).toBe(7);
    state.request(6);
    expect(state.reset(0).settledSpread).toBe(5);
    state.advance(DEFAULT_BOOK_PHYSICS.durationSeconds + 1e-6);
    expect(state.reset(0)).toMatchObject({ settledSpread: 0, targetSpread: 0, active: null });
    conserved(state);
  });
});
