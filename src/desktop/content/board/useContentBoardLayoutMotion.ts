import { useEffect,useLayoutEffect } from "react";
import type { ContentIdea } from "../../../shared/support/model/types";
import type { CardSpan } from "../../../shared/utils/features/editorial/content/text/contentSpans";

interface UseContentBoardLayoutMotionOptions {
  visibleIdeas: ContentIdea[];
  cardRefs: React.RefObject<Map<string, HTMLDivElement>>;
  prevPos: React.RefObject<Map<string, { left: number; top: number; }>>;
  resizeRef: React.RefObject<{ id: string; span: CardSpan; } | null>;
  groupDragging: boolean;
  selectedRef: React.RefObject<ReadonlySet<string>>;
  resize: { id: string; span: CardSpan; } | null;
  gridRef: React.RefObject<HTMLDivElement | null>;
  trackStep: () => number;
}

export function useContentBoardLayoutMotion({
  visibleIdeas, cardRefs, prevPos, resizeRef, groupDragging, selectedRef, resize, gridRef, trackStep,
}: UseContentBoardLayoutMotionOptions) {
  // FLIP: whenever the order changes, slide each card from its old slot to its new one
  useLayoutEffect(() => {
    const next = new Map<string, { left: number; top: number }>();
    for (const idea of visibleIdeas) {
      const el = cardRefs.current.get(idea.id);
      if (!el) continue;
      const pos = { left: el.offsetLeft, top: el.offsetTop };
      const prev = prevPos.current.get(idea.id);
      // the card under the pointer must not slide away from it; only neighbours flip
      const resizing = resizeRef.current?.id === idea.id || (groupDragging && selectedRef.current.has(idea.id));
      if (prev && !resizing && (prev.left !== pos.left || prev.top !== pos.top)) {
        // a running land thump or quake would be composite-replaced mid-motion; settle it first
        for (const animation of el.getAnimations()) {
          if (animation.id === "land" || animation.id === "quake") animation.finish();
        }
        // hand off from an in-flight flip: start the new slide from the card's current
        // painted offset instead of teleporting it back to the stale layout origin
        let cx = 0;
        let cy = 0;
        const inFlight = el.getAnimations().filter((a) => a.id === "flip");
        if (inFlight.length) {
          const t = getComputedStyle(el).transform;
          if (t && t !== "none") {
            const m = new DOMMatrixReadOnly(t);
            cx = m.e;
            cy = m.f;
          }
          inFlight.forEach((a) => a.cancel());
        }
        el.animate(
          [
            { transform: `translate(${prev.left - pos.left + cx}px, ${prev.top - pos.top + cy}px)` },
            { transform: "translate(0px, 0px)" },
          ],
          {
            // a resize steps fast and repeatedly; a shorter slide keeps neighbours with
            // the pointer instead of lagging a step behind it
            duration: resizeRef.current ? 170 : 280,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            id: "flip",
          },
        );
      }
      next.set(idea.id, pos);
    }
    prevPos.current = next;
  }, [visibleIdeas, resize, groupDragging]);

  // window resizes / sidebar collapse reflow the grid without an ideas change;
  // re-snapshot positions so the next FLIP doesn't slide cards in from stale spots
  useEffect(() => {
    const parent = gridRef.current?.offsetParent;
    if (!parent) return;
    const ro = new ResizeObserver(() => {
      trackStep(); // a narrower board means shorter row tracks; keep them square
      const next = new Map<string, { left: number; top: number }>();
      for (const [cid, el] of cardRefs.current) next.set(cid, { left: el.offsetLeft, top: el.offsetTop });
      prevPos.current = next;
    });
    ro.observe(parent);
    return () => ro.disconnect();
  }, [trackStep]);

}
