/**
 * One real page resize per toggle, with a translation between the two rail
 * positions. Opening keeps the old (wider) panel until motion finishes;
 * closing gives it the new width immediately. In both directions the panel
 * fills the right edge, clipped by the shell, without stretching its canvas,
 * text, or pointer coordinates. No per-frame JS or page remounts.
 */
export function createSidebarTransition(sidebar: HTMLElement) {
  const inset = sidebar.parentElement?.querySelector<HTMLElement>(":scope > .app-inset");
  const panel = inset?.querySelector<HTMLElement>(":scope > .app-panel");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let before: { left: number; width: number } | null = null;
  let animation: Animation | null = null;
  let held: { width: string; flex: string } | null = null;
  let disposed = false;

  const release = () => {
    if (panel && held) {
      panel.style.width = held.width;
      panel.style.flex = held.flex;
      held = null;
    }
  };
  const cancel = () => {
    if (animation) {
      animation.onfinish = null;
      animation.oncancel = null;
      animation.cancel();
      animation = null;
    }
    release();
  };
  const reset = () => { before = null; cancel(); };
  window.addEventListener("resize", reset);
  reducedMotion.addEventListener("change", reset);

  return {
    capture() {
      if (disposed || !inset || !panel) return;
      // Read the current visual position before cancelling: a rapid reversal
      // starts exactly where the previous animation has reached.
      before = { left: inset.getBoundingClientRect().left, width: panel.getBoundingClientRect().width };
    },
    play() {
      const previous = before;
      before = null;
      cancel();
      if (disposed || !previous || !inset || !panel || reducedMotion.matches || typeof inset.animate !== "function") return;
      // These are toggle-time reads only. ResizeObservers see the settled
      // layout after this layout effect, never an interpolated width.
      const delta = previous.left - inset.getBoundingClientRect().left;
      const width = panel.getBoundingClientRect().width;
      if (Math.abs(delta) < 0.5 || width <= 0) return;
      if (previous.width > width) {
        held = { width: panel.style.width, flex: panel.style.flex };
        panel.style.flex = "none";
        panel.style.width = `${previous.width}px`;
      }
      const current = inset.animate([
        { transform: `translate3d(${delta}px, 0, 0)` },
        { transform: "translate3d(0, 0, 0)" },
      ], { duration: 180, easing: "cubic-bezier(0.2, 0, 0, 1)" });
      animation = current;
      current.onfinish = current.oncancel = () => {
        if (animation !== current) return;
        animation = null;
        release();
      };
    },
    dispose() {
      disposed = true;
      reset();
      window.removeEventListener("resize", reset);
      reducedMotion.removeEventListener("change", reset);
    },
  };
}
