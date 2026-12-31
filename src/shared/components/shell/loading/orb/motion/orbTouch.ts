import type { Dot, OrbFrame } from "thinking-orbs/engine";

/**
 * The page orb's hands-on motion, as pure maths over the library's frames so
 * the worker and the main-thread fallback draw the same thing.
 *
 * - Drag spins the dotted sphere under the finger or mouse; let go and it
 *   keeps spinning with the flick's momentum, slows, and settles back.
 * - It leans to face the pointer: a hovering cursor, or a finger resting on it,
 *   and the dots nearest the pointer swell and brighten.
 * - Holding it grows it (the CSS side, `data-touched`); the draw crossfades to
 *   the denser 64px design while it is large.
 *
 * Each projected dot is lifted back onto the unit sphere (the library draws a
 * sphere of radius 0.82 × half the canvas), turned, projected again and
 * re-shaded by its new depth with the library's own depth ramp.
 *
 * Pointer positions arrive in orb units: (0, 0) is the centre, 1 the rim, +y up.
 */
type Quat = [number, number, number, number];
const IDENTITY: Quat = [1, 0, 0, 0];
const R_BASE = 0.6, R_DEPTH = 1.7, INK_SPAN = 0.54;
/** Radians of turn per orb radius dragged. */
const DRAG_GAIN = 1.5;
const FRICTION = 1.5, SETTLE = 0.9, LEAN = 0.6, LEAN_RATE = 7, GROW_IN = 12, GROW_OUT = 4;
/** Pointer moves within this many orb radii count as hovering near it. */
const HOVER_REACH = 4;

const mul = (a: Quat, b: Quat): Quat => [
  a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
  a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
  a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
  a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
];
const axis = (x: number, y: number, z: number, angle: number): Quat => {
  const s = Math.sin(angle / 2);
  return [Math.cos(angle / 2), x * s, y * s, z * s];
};
const normalize = (q: Quat): Quat => {
  const length = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / length, q[1] / length, q[2] / length, q[3] / length];
};
/** Normalised blend towards `target` — close enough to slerp for these small steps. */
const toward = (q: Quat, target: Quat, f: number): Quat => {
  const sign = q[0] * target[0] + q[1] * target[1] + q[2] * target[2] + q[3] * target[3] < 0 ? -1 : 1;
  return normalize([0, 1, 2, 3].map(i => q[i] + (sign * target[i] - q[i]) * f) as Quat);
};
/** Screen-axis turn: `dx` about the vertical axis, `dy` about the horizontal one. */
const turn = (dx: number, dy: number) => mul(axis(0, 1, 0, dx), axis(1, 0, 0, -dy));
function rotate(q: Quat, x: number, y: number, z: number): [number, number, number] {
  const [w, a, b, c] = q;
  const ix = w * x + b * z - c * y, iy = w * y + c * x - a * z, iz = w * z + a * y - b * x, iw = -a * x - b * y - c * z;
  return [ix * w - iw * a - iy * c + iz * b, iy * w - iw * b - iz * a + ix * c, iz * w - iw * c - ix * b + iy * a];
}
const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export type OrbPointer = { phase: "down" | "move" | "up" | "leave"; x: number; y: number; at: number };

export class OrbTouch {
  private spin: Quat = IDENTITY;
  private lean: Quat = IDENTITY;
  private velocity: [number, number] = [0, 0];
  private pointer: { x: number; y: number } | null = null;
  private pressed = false;
  private dragFrom: { x: number; y: number; at: number } | null = null;
  private last: number | null = null;
  /** 0 at rest, 1 fully grown; eased on the same clock as the frames. */
  grow = 0;

  handle({ phase, x, y, at }: OrbPointer) {
    if (phase === "leave") { if (!this.pressed) this.pointer = null; return; }
    if (phase === "down") {
      this.pressed = true; this.velocity = [0, 0];
      this.pointer = { x, y }; this.dragFrom = { x, y, at };
      return;
    }
    if (phase === "up") {
      this.pressed = false; this.dragFrom = null;
      // A finger lifts away; a mouse is still there, so it keeps the lean.
      this.pointer = Math.hypot(x, y) < HOVER_REACH ? { x, y } : null;
      return;
    }
    this.pointer = Math.hypot(x, y) < HOVER_REACH || this.pressed ? { x, y } : null;
    if (!this.pressed || !this.dragFrom) return;
    const dx = (x - this.dragFrom.x) * DRAG_GAIN, dy = (y - this.dragFrom.y) * DRAG_GAIN;
    const dt = Math.max(1 / 240, at - this.dragFrom.at);
    this.spin = normalize(mul(turn(dx, dy), this.spin));
    this.velocity = [this.velocity[0] * .4 + .6 * dx / dt, this.velocity[1] * .4 + .6 * dy / dt];
    this.dragFrom = { x, y, at };
  }

  /** A touch that ended off the orb (pointer cancelled, page hidden). */
  release() { this.pressed = false; this.dragFrom = null; this.pointer = null; }

  /** True while anything is still moving, so an idle orb costs nothing extra. */
  get active() {
    return this.pressed || this.pointer !== null || this.grow > .001 || Math.hypot(...this.velocity) > .05
      || Math.abs(this.spin[0]) < .99999 || Math.abs(this.lean[0]) < .99999;
  }

  step(now: number) {
    const dt = this.last === null ? 0 : Math.min(.05, Math.max(0, now - this.last));
    this.last = now;
    if (!this.pressed) {
      const decay = Math.exp(-FRICTION * dt);
      this.velocity = [this.velocity[0] * decay, this.velocity[1] * decay];
      this.spin = normalize(mul(turn(this.velocity[0] * dt, this.velocity[1] * dt), this.spin));
      if (Math.hypot(...this.velocity) < .5) this.spin = toward(this.spin, IDENTITY, ease(SETTLE, dt));
    }
    const p = this.pointer;
    const clamp = (v: number) => Math.max(-1.2, Math.min(1.2, v));
    this.lean = toward(this.lean, p ? turn(clamp(p.x) * LEAN, clamp(p.y) * LEAN) : IDENTITY, ease(LEAN_RATE, dt));
    // Grows only while held, in step with the CSS scale the page sets for a press.
    this.grow += ((this.pressed ? 1 : 0) - this.grow) * ease(this.pressed ? GROW_IN : GROW_OUT, dt);
  }

  /** Turn and re-shade one frame drawn at `size` CSS px. */
  apply(frame: OrbFrame, size: number): OrbFrame {
    const turnBy = mul(this.lean, this.spin);
    const lens = this.pointer;
    if (Math.abs(turnBy[0]) > .99999 && !lens) return frame;
    const c = size / 2, R = c * .82;
    const dots: Dot[] = frame.dots.map(dot => {
      const before = (dot.z + 1) / 2;
      const [x, y, z] = rotate(turnBy, (dot.x - c) / R, (c - dot.y) / R, dot.z);
      const depth = (Math.max(-1, Math.min(1, z)) + 1) / 2;
      let r = dot.r * (R_BASE + R_DEPTH * depth) / (R_BASE + R_DEPTH * before);
      let white = dot.white - INK_SPAN * (depth - before);
      if (lens) {
        const d2 = (x - lens.x) ** 2 + (y - lens.y) ** 2;
        const near = Math.exp(-d2 / .2) * (z > -.1 ? 1 : .3);
        r *= 1 + .9 * near; white -= .3 * near;
      }
      return { ...dot, x: c + x * R, y: c - y * R, z, r, white: Math.max(0, Math.min(1, white)) };
    });
    dots.sort((a, b) => a.z - b.z);
    return { dots, lines: frame.lines };
  }
}
