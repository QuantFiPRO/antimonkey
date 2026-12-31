import type { OrbPointer } from "./orbTouch";
import { ORB_PEAK_SCALE } from "./orbWorkerLoop";

/** Below this travel (orb radii) a press is a tap: the click boost fires, not a spin. */
const TAP_TRAVEL = .18;

/**
 * Feed the page orb's button pointer input in orb units: (0, 0) the centre, 1
 * the drawn rim, +y up. A press is captured, so a drag keeps spinning the orb
 * past its hit circle; a mouse anywhere on the page makes it lean toward the
 * cursor. Only DOM attributes change here (`data-touched` grows it in CSS),
 * never React state, so the canvas is never rebuilt.
 *
 * Returns the cleanup.
 */
export function attachOrbPointer(button: HTMLButtonElement, cssSize: number, send: (pointer: OrbPointer) => void, release: () => void) {
  let pressed: number | null = null, travel = 0, origin: { x: number; y: number } | null = null, suppressClick = false;
  let queued: PointerEvent | null = null, frame = 0;
  const units = (event: PointerEvent) => {
    const box = button.getBoundingClientRect();
    const radius = cssSize / 2 * .82 * (pressed !== null ? ORB_PEAK_SCALE : 1);
    return { x: (event.clientX - (box.left + box.width / 2)) / radius, y: ((box.top + box.height / 2) - event.clientY) / radius };
  };
  const at = () => performance.now() / 1000;
  const touched = (on: boolean) => { button.dataset.touched = String(on); };

  const down = (event: PointerEvent) => {
    if (event.button !== 0 || pressed !== null) return;
    pressed = event.pointerId; travel = 0; suppressClick = false;
    try { button.setPointerCapture(event.pointerId); } catch { /* Expected fallback: Without capture the drag ends at the hit circle's edge. */ }
    touched(true);
    const point = units(event);
    origin = point;
    send({ phase: "down", ...point, at: at() });
  };
  const move = (event: PointerEvent) => {
    if (pressed === null && event.pointerType !== "mouse") return;
    if (pressed !== null && event.pointerId !== pressed) return;
    queued = event;
    if (!frame) frame = requestAnimationFrame(flush);
  };
  const flush = () => {
    frame = 0;
    const event = queued;
    queued = null;
    if (!event) return;
    const point = units(event);
    if (origin) travel = Math.max(travel, Math.hypot(point.x - origin.x, point.y - origin.y));
    send({ phase: "move", ...point, at: at() });
  };
  const up = (event: PointerEvent) => {
    if (event.pointerId !== pressed) return;
    if (frame) { cancelAnimationFrame(frame); flush(); }
    pressed = null; origin = null;
    touched(false);
    suppressClick = travel > TAP_TRAVEL;
    if (event.type === "pointercancel") release();
    else send({ phase: "up", ...units(event), at: at() });
  };
  const leave = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && !event.relatedTarget && pressed === null) send({ phase: "leave", x: 0, y: 0, at: at() });
  };
  // A drag that ends on the button still fires click: it was a spin, not a tap.
  const click = (event: MouseEvent) => {
    if (!suppressClick) return;
    suppressClick = false;
    event.stopImmediatePropagation();
    event.preventDefault();
  };

  button.addEventListener("pointerdown", down);
  button.addEventListener("pointerup", up);
  button.addEventListener("pointercancel", up);
  button.addEventListener("click", click, { capture: true });
  window.addEventListener("pointermove", move, { passive: true });
  document.addEventListener("pointerout", leave);
  return () => {
    if (frame) cancelAnimationFrame(frame);
    button.removeEventListener("pointerdown", down);
    button.removeEventListener("pointerup", up);
    button.removeEventListener("pointercancel", up);
    button.removeEventListener("click", click, { capture: true });
    window.removeEventListener("pointermove", move);
    document.removeEventListener("pointerout", leave);
    delete button.dataset.touched;
    release();
  };
}
