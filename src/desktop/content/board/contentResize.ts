import { useCallback } from "react";
import type { ContentIdea } from "../../../shared/support/model/types";
import { type CardSpan,cycleSpan,parseSpan,spanFromDrag,spansEqual } from "../../../shared/utils/features/editorial/content/text/contentSpans";
const RESIZE_THRESHOLD_PX = 5;

interface CreateContentResizeOptions {
  pendingMutationCount: React.RefObject<number>;
  ideasRef: React.RefObject<ContentIdea[]>;
  trackStep: () => number;
  suppressClick: React.RefObject<boolean>;
  setResize: React.Dispatch<React.SetStateAction<{ id: string; span: CardSpan; } | null>>;
  handleSetSpan: (id: string, span: CardSpan) => Promise<unknown>;
}

export function createContentResize({
  pendingMutationCount, ideasRef, trackStep, suppressClick, setResize, handleSetSpan,
}: CreateContentResizeOptions) {
  const handleResizePointerDown = useCallback((e: React.PointerEvent<HTMLElement>, id: string) => {
    if (e.button !== 0 || pendingMutationCount.current > 0) return;
    e.preventDefault();
    e.stopPropagation();
    const current = ideasRef.current.find((idea) => idea.id === id);
    if (!current) return;
    const handle = e.currentTarget;
    const pointerId = e.pointerId;
    const startX = e.clientX;
    const startY = e.clientY;
    const startSpan = parseSpan(current.size);
    const step = trackStep();
    let span = startSpan;
    let dragging = false;

    // capture routes every move back to the handle even once the pointer outruns the
    // card it started on — without it the gesture dropped and needed a second try
    handle.setPointerCapture(pointerId);
    document.body.classList.add("content-resizing");

    const onMove = (event: PointerEvent) => {
      const dx = event.clientX - startX;
      const dy = event.clientY - startY;
      if (!dragging) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < RESIZE_THRESHOLD_PX) return;
        dragging = true;
        // A shrink drag ends with the pointer over the card body, so the click that
        // follows would be dispatched on the card — their common ancestor — and the
        // grip's own stopPropagation never runs. Pointer capture already retargets
        // that click to the grip; this is the explicit guard, matching the reorder
        // drag, so the note stops opening in preview even if capture is ever lost.
        suppressClick.current = true;
      }
      const next = step > 0 ? spanFromDrag(startSpan, dx, dy, step) : startSpan;
      if (spansEqual(next, span)) return;
      span = next;
      setResize({ id, span: next });
    };

    const finish = (commit: boolean) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      document.body.classList.remove("content-resizing");
      // release the guard only after this gesture's trailing click has been dropped
      if (dragging) setTimeout(() => { suppressClick.current = false; }, 0);
      // a release that never crossed the threshold is a click: step the named shapes
      const target = commit ? (dragging ? span : cycleSpan(startSpan)) : startSpan;
      if (!commit || spansEqual(target, startSpan)) {
        setResize(null);
        return;
      }
      // the index write resolves before the note carries the new span, so keep painting
      // the dragged shape until then — dropping it here snaps the card back to its old
      // shape for a frame, right at the end of the gesture. On a failed write the same
      // clear is what reverts the card, which is correct.
      setResize({ id, span: target });
      void handleSetSpan(id, target).finally(() => setResize(null));
    };

    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      finish(false); // abandon the gesture; the card snaps back to its stored span
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
  }, [handleSetSpan, trackStep]);

  return {
    handleResizePointerDown,
  };
}
