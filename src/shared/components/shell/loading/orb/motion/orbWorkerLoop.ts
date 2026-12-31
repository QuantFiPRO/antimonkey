import { paintFrame, resolvePreset, type OrbSize, type OrbState } from "thinking-orbs/engine";
import { OrbPhase } from "./orbInteraction";
import { scaledFrame } from "./orbFrames";
import { OrbTouch, type OrbPointer } from "./orbTouch";

/**
 * The page orb's frame loop, written as plain logic so it runs unchanged in a
 * dedicated worker (`orbWorker.ts`) and in unit tests. It reproduces
 * `ThinkingOrb`'s drawing exactly — dpr transform, clearRect, `paintFrame`
 * with the dark theme, effective speed = the design preset's speed — and adds
 * the click boost integrated off the main thread.
 *
 * Clock: every time in the protocol is the page's `performance.now()` in
 * seconds. The worker rebuilds that clock from `origin` (the page's
 * `performance.timeOrigin`), so the worker's frames continue the phase of the
 * main thread's placeholder frame and a boost lands where it was clicked.
 */

/** The still frame the library paints under prefers-reduced-motion. */
export const ORB_REDUCED_TIME = 0.6;
/** The largest CSS scale the orb is shown at: pressed, it grows to the 64px design's own size. */
export const ORB_PEAK_SCALE = 1.55;
const MAX_BACKING_SCALE = 3;

export type OrbWorkerInit = {
  type: "init";
  canvas: OffscreenCanvas;
  state: OrbState;
  design: OrbSize;
  /** The canvas's logical (tuned) size the frame is drawn at. */
  size: number;
  /** Device pixels per logical pixel for the backing store. */
  scale: number;
  /** The page's performance.timeOrigin (ms since epoch). */
  origin: number;
  reduced: boolean;
  visible: boolean;
};
export type OrbWorkerMessage =
  | OrbWorkerInit
  | { type: "boost"; at: number }
  | ({ type: "pointer" } & OrbPointer)
  | { type: "release" }
  | { type: "reduced"; value: boolean }
  | { type: "visible"; value: boolean }
  | { type: "dispose" };
export type OrbWorkerReply = { type: "ready" } | { type: "failed" };
/**
 * One worker thread serves every page orb for the page's lifetime; each
 * mounted orb is a session on it, so a page load never waits for a worker
 * to boot (which needs the busy main thread) before its orb can move.
 */
export type OrbWorkerEnvelope = { session: number; message: OrbWorkerMessage };
export type OrbWorkerReplyEnvelope = { session: number; reply: OrbWorkerReply };

/**
 * Backing resolution: the library's `min(2, dpr)` — so the orb at rest is
 * unchanged on every ordinary display — raised only when the boosted CSS size
 * would need more device pixels than that (dpr above 2), capped at 3.
 */
export function orbBackingScale(canvasSize: number, cssSize: number, dpr: number) {
  const ratio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return Math.max(Math.min(2, ratio), Math.min(MAX_BACKING_SCALE, (cssSize * ORB_PEAK_SCALE * ratio) / canvasSize));
}

/**
 * When a boost starts: at the click, but never before the last frame already
 * drawn (that would jump the phase) and never in the future.
 */
export function boostStart(at: number, lastFrame: number, now: number) {
  return Math.min(now, Math.max(at, lastFrame));
}

export type OrbPainter = (time: number, touch?: OrbTouch) => void;

/**
 * One frame of the orb on a 2D context, exactly as ThinkingOrb draws it at
 * rest. Touched, it is turned by `touch`, and while grown it crossfades to the
 * 64px design, whose denser dots hold up at the larger size.
 */
export function createOrbPainter(canvas: OffscreenCanvas, state: OrbState, design: OrbSize, size: number, scale: number): OrbPainter | undefined {
  canvas.width = Math.round(size * scale);
  canvas.height = Math.round(size * scale);
  // CPU raster: a 2D context on a worker that wants the GPU must first have
  // the main thread create its GPU context, and its draws then queue behind
  // WebGL work (shader links, texture uploads) in the GPU process — exactly
  // what the heavy 3D pages load while the orb shows. A ~100px orb rasterises
  // in well under a millisecond on the CPU.
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return undefined;
  const frameFn = scaledFrame(state, design);
  const largeFn = design < 64 ? scaledFrame(state, 64) : null;
  // The engine types its painter for the DOM context; the offscreen context has the same drawing API.
  const target = ctx as unknown as CanvasRenderingContext2D;
  return (time, touch) => {
    target.setTransform(scale, 0, 0, scale, 0, 0);
    target.clearRect(0, 0, size, size);
    const large = largeFn && touch ? touch.grow * touch.grow * (3 - 2 * touch.grow) : 0;
    const draw = (fn: typeof frameFn, alpha: number) => {
      target.globalAlpha = alpha;
      const frame = fn(size, time, {});
      paintFrame(target, touch ? touch.apply(frame, size) : frame, true);
    };
    if (large < .99) draw(frameFn, 1 - large);
    if (largeFn && large > .01) draw(largeFn, large);
    target.globalAlpha = 1;
  };
}

export interface OrbLoopHost {
  /** Milliseconds since the epoch (`performance.timeOrigin + performance.now()` in the worker). */
  epochNow(): number;
  schedule(callback: () => void): number;
  cancel(handle: number): void;
  post(message: OrbWorkerReply): void;
}
type PainterFactory = (init: OrbWorkerInit) => OrbPainter | undefined;

export class OrbWorkerLoop {
  private painter: OrbPainter | undefined;
  private phase: OrbPhase | undefined;
  private touch = new OrbTouch();
  private speed = 1;
  private origin = 0;
  private reduced = false;
  private visible = true;
  private running = false;
  private disposed = false;
  private ready = false;
  private handleId = 0;
  private lastFrame = -Infinity;
  constructor(private host: OrbLoopHost,
    private makePainter: PainterFactory = init => createOrbPainter(init.canvas, init.state, init.design, init.size, init.scale)) {}

  /** The page clock, in seconds. */
  now() { return (this.host.epochNow() - this.origin) / 1000; }

  handle(message: OrbWorkerMessage) {
    if (this.disposed) return;
    switch (message.type) {
      case "init": return this.init(message);
      case "boost": {
        if (!this.phase || this.reduced) return;
        const now = this.now();
        this.phase.activate(boostStart(message.at, this.lastFrame, now));
        return;
      }
      case "pointer": {
        if (this.reduced || !this.painter) return;
        this.touch.handle({ phase: message.phase, x: message.x, y: message.y, at: message.at });
        return;
      }
      case "release": { this.touch.release(); return; }
      case "reduced": {
        this.reduced = message.value;
        this.phase?.setReduced(message.value);
        if (!this.painter) return;
        if (this.reduced) { this.stop(); this.painter(ORB_REDUCED_TIME); }
        else { this.paint(); this.start(); }
        return;
      }
      case "visible": {
        this.visible = message.value;
        if (this.visible) this.start(); else this.stop();
        return;
      }
      case "dispose": {
        this.stop();
        this.disposed = true;
        this.painter = undefined;
        return;
      }
    }
  }

  private init(init: OrbWorkerInit) {
    if (this.painter) return;
    this.origin = init.origin;
    this.speed = resolvePreset(init.state, init.design).speed;
    this.phase = new OrbPhase(this.speed);
    this.reduced = init.reduced;
    this.visible = init.visible;
    this.phase.setReduced(this.reduced);
    this.painter = this.makePainter(init);
    if (!this.painter) { this.host.post({ type: "failed" }); return; }
    if (this.reduced) { this.painter(ORB_REDUCED_TIME); this.markReady(); return; }
    this.paint();
    if (this.visible) this.start(); else this.markReady();
  }

  private paint() {
    if (!this.painter || !this.phase) return;
    const now = this.now();
    this.lastFrame = now;
    this.touch.step(now);
    this.painter(this.phase.frameTime(now * this.speed), this.touch.active ? this.touch : undefined);
  }

  private start() {
    if (this.running || this.reduced || !this.visible || !this.painter) return;
    this.running = true;
    this.handleId = this.host.schedule(this.loop);
  }

  private stop() {
    if (!this.running) return;
    this.running = false;
    this.host.cancel(this.handleId);
  }

  private loop = () => {
    if (!this.running) return;
    this.paint();
    this.markReady();
    this.handleId = this.host.schedule(this.loop);
  };

  private markReady() {
    if (this.ready) return;
    this.ready = true;
    this.host.post({ type: "ready" });
  }
}
