// Places a toolbar title over the horizontal center of a content element — the
// calendar grid's Wednesday column, the Atlas page — instead of the toolbar's
// own center, so it stays put whichever rails are open. The title is absolutely
// positioned inside its page toolbar, so that toolbar element (its offsetParent)
// is the coordinate space; everything is re-measured when the content, the
// toolbar or the groups beside the title change size (rail toggles resize the
// content) or a CSS transition ends.
import { useLayoutEffect, useState, type RefObject } from "react";
import { usePageToolbarTarget } from "../../../components/shell/navigation/toolbar/PageToolbar";
import { centeredHeaderPlacement } from "./centeredHeaderPlacement";

export interface NavPlacement {
  /** px from the toolbar's left edge to the nav's center; null before the first measurement. */
  navCenter: number | null;
  /** px from the toolbar's left edge to the nav's right edge. */
  navRight: number | null;
}

export function useGridCenteredNav(
  gridRef: RefObject<HTMLElement | null>,
  navRef: RefObject<HTMLElement | null>,
  leftGroupRef: RefObject<HTMLElement | null>,
  active: boolean,
  rightGroupRef?: RefObject<HTMLElement | null>,
): NavPlacement {
  const [placement, setPlacement] = useState<NavPlacement>({ navCenter: null, navRight: null });
  // The toolbar row arrives from the shell after the first commit; reading it
  // here re-runs the measurement once the portalled title actually exists.
  const toolbarRow = usePageToolbarTarget();

  useLayoutEffect(() => {
    const grid = gridRef.current;
    const nav = navRef.current;
    const toolbar = nav?.offsetParent instanceof HTMLElement ? nav.offsetParent : null;
    if (!active || !toolbarRow || !grid || !nav || !toolbar) return;

    const measure = () => {
      const g = grid.getBoundingClientRect();
      const t = toolbar.getBoundingClientRect();
      if (g.width === 0 || t.width === 0) return;
      const next = centeredHeaderPlacement(
        g,
        t,
        nav.offsetWidth,
        leftGroupRef.current?.offsetWidth ?? 0,
        rightGroupRef?.current?.offsetWidth ?? 0,
      );
      setPlacement((prev) => (prev.navCenter === next.navCenter && prev.navRight === next.navRight ? prev : next));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(grid);
    ro.observe(toolbar);
    ro.observe(nav);
    if (leftGroupRef.current) ro.observe(leftGroupRef.current);
    if (rightGroupRef?.current) ro.observe(rightGroupRef.current);
    window.addEventListener("resize", measure);
    // Rail collapse/expand animates width; the content resizes during it and
    // the final frame lands on transitionend.
    document.addEventListener("transitionend", measure, true);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      document.removeEventListener("transitionend", measure, true);
    };
  }, [toolbarRow, gridRef, navRef, leftGroupRef, rightGroupRef, active]);

  return placement;
}
