/** Pointer lifetime and edge scrolling shared by box selection and group movement. */
export function beginBoardGesture(event: PointerEvent, page: HTMLElement, board: HTMLElement, callbacks: {
  move(point: { x: number; y: number }): void;
  finish(commit: boolean, active: boolean): void;
}) {
  const pointerId = event.pointerId, startX = event.clientX, startY = event.clientY;
  let x = startX, y = startY, active = false, stopped = false, raf = 0;
  const update = () => { const rect = board.getBoundingClientRect(); callbacks.move({ x: x - rect.left, y: y - rect.top }); };
  const frame = () => {
    if (stopped) return;
    const rect = page.getBoundingClientRect(), before = page.scrollTop;
    const dy = y < rect.top + 64 ? -Math.min(28, (rect.top + 64 - y) / 4)
      : y > rect.bottom - 64 ? Math.min(28, (y - rect.bottom + 64) / 4) : 0;
    if (dy) page.scrollTop += dy;
    if (page.scrollTop !== before) update();
    raf = requestAnimationFrame(frame);
  };
  const move = (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    x = next.clientX; y = next.clientY;
    if (!active) {
      if (Math.hypot(x - startX, y - startY) < 6) return;
      active = true; raf = requestAnimationFrame(frame);
    }
    update();
  };
  const dispose = () => {
    stopped = true; cancelAnimationFrame(raf);
    window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancelPointer); window.removeEventListener("keydown", key);
    if (page.hasPointerCapture(pointerId)) page.releasePointerCapture(pointerId);
    document.body.classList.remove("content-board-selecting");
  };
  const finish = (commit: boolean) => { if (stopped) return; dispose(); callbacks.finish(commit, active); };
  const up = (next: PointerEvent) => { if (next.pointerId === pointerId) { if (active) move(next); finish(true); } };
  const cancelPointer = (next: PointerEvent) => { if (next.pointerId === pointerId) finish(false); };
  const key = (next: KeyboardEvent) => { if (next.key === "Escape") { next.preventDefault(); finish(false); } };
  page.setPointerCapture(pointerId); document.body.classList.add("content-board-selecting");
  window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancelPointer); window.addEventListener("keydown", key);
  return { cancel: () => finish(false), dispose };
}
