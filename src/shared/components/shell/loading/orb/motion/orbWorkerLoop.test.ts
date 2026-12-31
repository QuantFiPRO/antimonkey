import { describe, expect, it } from "vitest";
import { resolvePreset } from "thinking-orbs/engine";
import { OrbPhase } from "./orbInteraction";
import { OrbTouch } from "./orbTouch";
import { boostStart, ORB_REDUCED_TIME, orbBackingScale, OrbWorkerLoop, type OrbLoopHost, type OrbWorkerInit, type OrbWorkerReply } from "./orbWorkerLoop";
import { orbWorkerSupported } from "../worker/orbWorkerClient";
import workerSource from "../worker/orbWorker.ts?raw";
import loopSource from "./orbWorkerLoop.ts?raw";
import framesSource from "./orbFrames.ts?raw";

const ORIGIN = 1_700_000_000_000;
const SPEED = resolvePreset("solving", 32).speed;
const last = (values: number[]) => values[values.length - 1];

/** A fake worker scope: manual clock, manual frame queue, recorded replies and paints. */
function harness() {
  let epoch = ORIGIN + 10_000;
  let nextId = 1;
  const queue = new Map<number, () => void>();
  const replies: OrbWorkerReply[] = [];
  const paints: number[] = [];
  const host: OrbLoopHost = {
    epochNow: () => epoch,
    schedule: callback => { const id = nextId++; queue.set(id, callback); return id; },
    cancel: id => { queue.delete(id); },
    post: message => { replies.push(message); },
  };
  const loop = new OrbWorkerLoop(host, () => time => { paints.push(time); });
  const init = (extra: Partial<OrbWorkerInit> = {}) => loop.handle({
    type: "init", canvas: {} as OffscreenCanvas, state: "solving", design: 32, size: 64, scale: 2, origin: ORIGIN, reduced: false, visible: true, ...extra,
  });
  /** Advance the clock by `ms` and run one queued frame. */
  const tick = (ms = 16) => {
    epoch += ms;
    const [id, callback] = [...queue.entries()][0] ?? [];
    if (id === undefined) return false;
    queue.delete(id);
    callback();
    return true;
  };
  return { loop, init, tick, queue, replies, paints, advance: (ms: number) => { epoch += ms; } };
}

describe("page orb worker loop", () => {
  it("draws on the page clock at the design speed, like ThinkingOrb's interactive frame", () => {
    const h = harness();
    h.init();
    // One immediate frame, then its own rAF loop.
    expect(h.paints).toEqual([10 * SPEED]);
    expect(h.queue.size).toBe(1);
    h.tick(16);
    expect(h.paints[1]).toBeCloseTo(10.016 * SPEED, 9);
    expect(h.replies).toEqual([{ type: "ready" }]);
    h.tick(16);
    expect(h.replies).toHaveLength(1);
    expect(h.queue.size).toBe(1);
  });

  it("integrates a click boost off the main thread with the same envelope as the fallback", () => {
    const h = harness();
    h.init();
    h.tick(16);
    const reference = new OrbPhase(SPEED);
    reference.activate(10.016);
    h.loop.handle({ type: "boost", at: 10.016 });
    for (let frame = 0; frame < 70; frame++) {
      h.tick(16);
      const seconds = 10.016 + (frame + 1) * .016;
      expect(last(h.paints)).toBeCloseTo(reference.frameTime(seconds * SPEED), 9);
    }
    // Faster than unboosted, and the phase only ever moves forward.
    expect(last(h.paints)).toBeGreaterThan((10.016 + 70 * .016) * SPEED);
    h.paints.slice(1).forEach((time, index) => expect(time).toBeGreaterThan(h.paints[index]));
  });

  it("never starts a late boost before the last drawn frame, so the phase cannot jump", () => {
    expect(boostStart(9.5, 10, 10.02)).toBe(10);
    expect(boostStart(10.01, 10, 10.02)).toBe(10.01);
    expect(boostStart(11, 10, 10.02)).toBe(10.02);
    const h = harness();
    h.init();
    h.tick(16); // last frame at 10.016
    const before = last(h.paints);
    h.loop.handle({ type: "boost", at: 9 }); // a click delivered late by a busy main thread
    h.tick(0);
    expect(last(h.paints)).toBeCloseTo(before, 9);
  });

  it("paints the library's still frame under reduced motion and ignores boosts", () => {
    const h = harness();
    h.init({ reduced: true });
    expect(h.paints).toEqual([ORB_REDUCED_TIME]);
    expect(h.queue.size).toBe(0);
    expect(h.replies).toEqual([{ type: "ready" }]);
    h.loop.handle({ type: "boost", at: 10 });
    h.loop.handle({ type: "reduced", value: false });
    expect(h.queue.size).toBe(1);
    expect(last(h.paints)).toBe(10 * SPEED);
    h.loop.handle({ type: "reduced", value: true });
    expect(h.queue.size).toBe(0);
    expect(last(h.paints)).toBe(ORB_REDUCED_TIME);
  });

  it("pauses while hidden or offscreen and resumes without a phase reset", () => {
    const h = harness();
    h.init();
    h.loop.handle({ type: "visible", value: false });
    expect(h.queue.size).toBe(0);
    h.advance(5000);
    h.loop.handle({ type: "visible", value: true });
    expect(h.queue.size).toBe(1);
    h.tick(16);
    expect(last(h.paints)).toBeCloseTo(15.016 * SPEED, 9);
    h.loop.handle({ type: "visible", value: true });
    expect(h.queue.size).toBe(1);
  });

  it("stops for good on dispose", () => {
    const h = harness();
    h.init();
    h.loop.handle({ type: "dispose" });
    expect(h.queue.size).toBe(0);
    h.loop.handle({ type: "visible", value: true });
    h.loop.handle({ type: "reduced", value: false });
    expect(h.queue.size).toBe(0);
    expect(h.paints).toHaveLength(1);
  });

  it("reports a missing 2D context so the page falls back to the main-thread orb", () => {
    const replies: OrbWorkerReply[] = [];
    const loop = new OrbWorkerLoop({ epochNow: () => ORIGIN, schedule: () => 1, cancel: () => {}, post: m => { replies.push(m); } }, () => undefined);
    loop.handle({ type: "init", canvas: {} as OffscreenCanvas, state: "solving", design: 32, size: 64, scale: 2, origin: ORIGIN, reduced: false, visible: true });
    expect(replies).toEqual([{ type: "failed" }]);
  });

  it("keeps the library's backing resolution where it covers the held orb and adds pixels only where growth needs them", () => {
    // Held, the 42px orb grows to 42 × 1.55 ≈ 65px: a hair over the 64px canvas, so it gains a hair of resolution.
    expect(orbBackingScale(64, 42, 1)).toBeCloseTo(42 * 1.55 / 64, 9);
    expect(orbBackingScale(64, 42, 2)).toBeCloseTo(42 * 1.55 * 2 / 64, 9);
    expect(orbBackingScale(64, 20, 1.5)).toBe(1.5);
    expect(orbBackingScale(64, 20, 2)).toBe(2);
    // dpr 3: the library caps at 2 (128px); the held orb covers 42 × 1.55 × 3 ≈ 195 device px, capped at 3.
    expect(orbBackingScale(64, 42, 3)).toBe(3);
    expect(orbBackingScale(64, 42, 8)).toBe(3);
    expect(orbBackingScale(64, 20, Number.NaN)).toBe(1);
  });

  it("turns, leans and grows with touch, then settles back to the library's own frame", () => {
    const touch = new OrbTouch();
    const frame = { dots: [{ x: 32, y: 32, z: 1, r: 2, white: .1 }, { x: 58.24, y: 32, z: 0, r: 1, white: .4 }], lines: [] };
    touch.step(0);
    expect(touch.active).toBe(false);
    expect(touch.apply(frame, 64)).toBe(frame);
    touch.handle({ phase: "down", x: 0, y: 0, at: 0 });
    touch.handle({ phase: "move", x: .5, y: 0, at: .016 });
    for (let t = .016; t < .3; t += .016) touch.step(t);
    expect(touch.grow).toBeGreaterThan(.9);
    // Dragged right: the front dot swings right and the front of the sphere faces the finger.
    const turned = touch.apply(frame, 64);
    const front = turned.dots.find(dot => dot.r > 1.5)!;
    expect(front.x).toBeGreaterThan(36);
    expect(turned.dots.map(dot => dot.z)).toEqual([...turned.dots.map(dot => dot.z)].sort((a, b) => a - b));
    touch.handle({ phase: "up", x: 9, y: 9, at: .3 });
    for (let t = .3; t < 12; t += .016) touch.step(t);
    expect(touch.grow).toBeLessThan(.01);
    expect(touch.active).toBe(false);
  });

  it("forwards pointer input to the worker and ignores it under reduced motion", () => {
    const h = harness();
    h.init({ reduced: true });
    h.loop.handle({ type: "pointer", phase: "down", x: 0, y: 0, at: 10 });
    expect(h.queue.size).toBe(0);
  });

  it("uses the worker only where OffscreenCanvas transfer and Worker exist", () => {
    class Canvas { transferControlToOffscreen() {} }
    const full = { window: {}, Worker: class {}, OffscreenCanvas: class {}, HTMLCanvasElement: Canvas };
    expect(orbWorkerSupported(full)).toBe(true);
    expect(orbWorkerSupported({ ...full, window: undefined })).toBe(false);
    expect(orbWorkerSupported({ ...full, Worker: undefined })).toBe(false);
    expect(orbWorkerSupported({ ...full, OffscreenCanvas: undefined })).toBe(false);
    expect(orbWorkerSupported({ ...full, HTMLCanvasElement: class {} })).toBe(false);
    expect(orbWorkerSupported()).toBe(false); // vitest's Node environment keeps the library path
  });

  it("keeps the worker bundle to the canvas-free engine: no React, no library component, nothing private", () => {
    for (const source of [workerSource, loopSource, framesSource]) {
      expect(source).not.toMatch(/from "react"|from "thinking-orbs"(?!\/)|@tauri-apps|\.\.\/(?:api|desktop|private)\//);
    }
    expect(loopSource).toContain('from "thinking-orbs/engine"');
    expect(workerSource).toMatch(/requestAnimationFrame[\s\S]*setTimeout\(callback, 16\)/);
  });
});
