import { MODE_FRAMES, resolvePreset, type ModeFrame, type OrbSize, type OrbState } from "thinking-orbs/engine";

/**
 * Pure orb geometry shared by the main-thread orb and the page orb's worker.
 * It imports the canvas-free engine entry only, so the worker bundle never
 * pulls in React or the library's component.
 */
export const TUNED_ORB_SIZES: readonly OrbSize[] = [20, 32, 64];
export const isTunedOrbSize = (size: number): size is OrbSize => (TUNED_ORB_SIZES as readonly number[]).includes(size);

/** Between tuned sizes: draw on the next tuned canvas up, using the next tuned design down. */
export function orbGeometry(size: number): { canvas: OrbSize; design: OrbSize; tuned: boolean } {
  const tuned = isTunedOrbSize(size);
  return {
    tuned,
    canvas: tuned ? size : TUNED_ORB_SIZES.find(tunedSize => tunedSize > size) ?? 64,
    design: tuned ? size : [...TUNED_ORB_SIZES].reverse().find(tunedSize => tunedSize < size) ?? 20,
  };
}

/** One stable frame function per (state, design) — the orb restarts its loop when `frame` changes identity. */
const scaledFrames = new Map<string, ModeFrame>();
export function scaledFrame(state: OrbState, design: OrbSize): ModeFrame {
  const key = `${state}-${design}`;
  let frame = scaledFrames.get(key);
  if (!frame) {
    const { mode, opts } = resolvePreset(state, design);
    const draw = MODE_FRAMES[mode];
    frame = (size, t) => {
      const k = size / design;
      const { dots, lines } = draw(design, t, opts);
      return {
        dots: dots.map((dot) => ({ ...dot, x: dot.x * k, y: dot.y * k, r: dot.r * k })),
        lines: lines.map((line) => ({ ...line, x1: line.x1 * k, y1: line.y1 * k, x2: line.x2 * k, y2: line.y2 * k, w: line.w * k })),
      };
    };
    scaledFrames.set(key, frame);
  }
  return frame;
}
