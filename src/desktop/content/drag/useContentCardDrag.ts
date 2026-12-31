import type { UseContentCardDragOptions } from "./contentCardDragTypes";
import { releaseContentDrag } from "./contentDragCleanup";
import { canBeginContentCardDrag } from "./contentDragStart";
import { useCallback } from "react";
import { flushSync } from "react-dom";
import type { ContentIdea } from "../../../shared/support/model/types";
import { trashArmed,withinBoardBand } from "../../../shared/utils/features/editorial/content/board/motion/dragTargets";
import { boardReadingOrder,dropRow,placeContentCard,sameBoardPositions,withBoardPositions } from "../../../shared/utils/features/editorial/content/board/contentBoard";
import { dropColumn } from "../../../shared/utils/features/editorial/content/text/contentSpans";
import { parseSpan } from "../../../shared/utils/features/editorial/content/text/contentSpans";

const DRAG_THRESHOLD_PX = 6;



export function useContentCardDrag({
  pendingMutationCount, canReorderRef, suppressClick, selectedRef, setSelectedIds,
  handleGroupPointerDown, dragRef, settleTimer, explodeAtTrash, setDrag, cancelBoardDrag, ideasRef,
  gridRef, trashRef, lastTrashRect, trackStep, applyIdeas, pageRef, cleanupBoardDrag, handleDelete,
  setDroppedId, offerLayoutUndo, persistOrder, cardRefs, landImpact,
}: UseContentCardDragOptions) {
  const handleCardPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>, id: string) => {
    if (!canBeginContentCardDrag({
      e, pendingMutationCount, canReorderRef, suppressClick, selectedRef, id, setSelectedIds,
      handleGroupPointerDown, dragRef, settleTimer, explodeAtTrash, setDrag, cancelBoardDrag,
    })) return;
    const idea = ideasRef.current.find((i) => i.id === id);
    if (!idea) return;
    const el = e.currentTarget;
    const heldBoard = gridRef.current;
    let previousMinHeight: string | null = null;
    const startX = e.clientX;
    const startY = e.clientY;
    const pointerId = e.pointerId;
    let rect: DOMRect | null = null;
    let offX = 0;
    let offY = 0;
    let active = false;
    let overTrash = false;
    let trashEnteredAt = 0;
    let lastClientX = startX;
    let lastClientY = startY;
    let lastMoveT = 0;
    let smoothVx = 0; // px/ms, exponentially smoothed
    let appliedTilt = 0;
    let rafId = 0;
    let startIdeas: ContentIdea[] | null = null;
    let dragOrigin: ContentIdea[] | null = null;

    // shared per-frame work: position/tilt the clone, hit-test trash + reorder targets
    const step = (cx: number, cy: number, rehit: boolean) => {
      if (!rect) return;
      const tilt = Math.max(-10, Math.min(10, smoothVx * 5));
      const tiltChanged = Math.abs(tilt - appliedTilt) > 0.05;
      if (rehit) {
        const pointer = { x: cx, y: cy };
        const left = cx - offX;
        const top = cy - offY;
        const noteBox = {
          left,
          top,
          right: left + rect.width,
          bottom: top + rect.height,
          width: rect.width,
          height: rect.height,
        };

        // Only deliberate pointer entry into the sidebar arms deletion.
        const bin = trashRef.current?.getBoundingClientRect();
        if (bin) lastTrashRect.current = bin;
        const nowOverTrash = !!bin && trashArmed(pointer, noteBox, bin);
        if (nowOverTrash !== overTrash) {
          overTrash = nowOverTrash;
          trashEnteredAt = nowOverTrash ? performance.now() : 0;
        }

        // Rows and columns follow the held note's edges. Empty cells do not change
        // any neighbour; actual collisions resolve from the original board each time.
        if (!overTrash && dragOrigin) {
          const board = gridRef.current?.getBoundingClientRect();
          const held = dragOrigin.find((item) => item.id === id);
          const cellStep = trackStep();
          if (board && held && cellStep > 0 && withinBoardBand(pointer, board)) {
            const next = placeContentCard(dragOrigin, id, {
              col: dropColumn(left, board.left, cellStep, parseSpan(held.size).cols),
              row: dropRow(top, board.top, cellStep),
            });
            if (!sameBoardPositions(ideasRef.current, next)) flushSync(() => applyIdeas(next));
          }
        }
      }
      if (rehit || tiltChanged) {
        appliedTilt = tilt;
        setDrag({ id, idea, w: rect.width, h: rect.height, x: cx - offX, y: cy - offY, settling: false, overTrash, tilt });
      }
    };

    // frame loop while dragging: decay the velocity lean and auto-scroll at the page edges
    const frame = () => {
      smoothVx *= 0.88;
      let scrolledNow = false;
      const page = pageRef.current;
      if (page) {
        const pr = page.getBoundingClientRect();
        const EDGE = 80;
        let dy = 0;
        // the trash zone lives in the bottom scroll band; aiming for it must not scroll the grid away
        if (!overTrash && lastClientY < pr.top + EDGE) dy = -Math.ceil((pr.top + EDGE - lastClientY) / 5);
        else if (!overTrash && lastClientY > pr.bottom - EDGE) dy = Math.ceil((lastClientY - (pr.bottom - EDGE)) / 5);
        if (dy !== 0) {
          const before = page.scrollTop;
          page.scrollTop = before + dy;
          scrolledNow = page.scrollTop !== before; // cards moved under the pointer; re-target
        }
      }
      step(lastClientX, lastClientY, scrolledNow);
      rafId = requestAnimationFrame(frame);
    };

    const onMove = (ev: PointerEvent) => {
      if (!active) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD_PX) return;
        active = true;
        suppressClick.current = true;
        if (heldBoard) { previousMinHeight = heldBoard.style.minHeight; heldBoard.style.minHeight = `${heldBoard.getBoundingClientRect().height}px`; }
        startIdeas = ideasRef.current;
        dragOrigin = withBoardPositions(startIdeas);
        // settle any residual thump/quake first: a mid-animation rect would bake a rotated
        // or squashed bounding box into the clone, and a pending quake would shiver the ghost
        for (const animation of el.getAnimations()) {
          if (animation.id === "quake" || animation.id === "land") animation.finish();
        }
        rect = el.getBoundingClientRect();
        offX = startX - rect.left;
        offY = startY - rect.top;
        // seed the velocity trackers from the activation point; otherwise the first frame
        // divides the ≥6px threshold jump by ~1ms and snaps the card to full tilt on pickup
        lastClientX = ev.clientX;
        lastClientY = ev.clientY;
        lastMoveT = performance.now();
        smoothVx = 0;
        rafId = requestAnimationFrame(frame);
        try {
          el.setPointerCapture(pointerId);
        } catch {
          // Expected fallback: The card can unmount before capture; window listeners still track the pointer.
        }
        step(ev.clientX, ev.clientY, true);
        return;
      }
      const now = performance.now();
      const dt = Math.max(now - lastMoveT, 1);
      smoothVx = smoothVx * 0.75 + ((ev.clientX - lastClientX) / dt) * 0.25;
      lastMoveT = now;
      lastClientX = ev.clientX;
      lastClientY = ev.clientY;
      step(ev.clientX, ev.clientY, true);
    };

    const cleanup = () => {
      releaseContentDrag({
        rafId, heldBoard, previousMinHeight, cancelBoardDrag, onCancel, cleanupBoardDrag, cleanup,
        onMove, onUp, onKey, suppressClick,
      });
    };

    const onUp = () => {
      cleanup();
      if (!active) return;
      // dwell requirement: a flick-drop that only grazed the zone must not delete
      if (overTrash && performance.now() - trashEnteredAt >= 150) {
        if (startIdeas) flushSync(() => applyIdeas(startIdeas!));
        // shrink the clone into the can while the delete closes the grid gap
        handleDelete(id);
        const t = trashRef.current?.getBoundingClientRect() ?? lastTrashRect.current;
        if (t) {
          setDrag((d) =>
            d
              ? { ...d, x: t.left + t.width / 2 - d.w / 2, y: t.top + t.height / 2 - d.h / 2, settling: true, trashing: true, tilt: 0 }
              : d,
          );
          window.clearTimeout(settleTimer.current);
          settleTimer.current = window.setTimeout(() => {
            const d = dragRef.current;
            if (d?.settling && d.id === id) {
              explodeAtTrash();
              // a late transitionend must see the drag as ended before React commits
              dragRef.current = null;
              setDrag(null);
            }
          }, 340);
        } else {
          setDrag(null);
        }
        return;
      }
      setDroppedId(id);
      if (startIdeas && dragOrigin && !sameBoardPositions(dragOrigin, withBoardPositions(ideasRef.current))) {
        offerLayoutUndo(startIdeas);
        flushSync(() => applyIdeas(boardReadingOrder(ideasRef.current)));
        persistOrder();
      } else if (startIdeas) flushSync(() => applyIdeas(startIdeas!));
      const slot = cardRefs.current.get(id);
      if (slot) {
        // snap any in-flight FLIP to its end state so we measure the true slot
        slot.getAnimations().forEach((a) => a.finish());
        const r = slot.getBoundingClientRect();
        setDrag((d) => (d ? { ...d, x: r.left, y: r.top, w: r.width, h: r.height, settling: true, tilt: 0 } : d));
        // transitionend never fires if the clone is already exactly on its slot
        window.clearTimeout(settleTimer.current);
        settleTimer.current = window.setTimeout(() => {
          const d = dragRef.current;
          if (d?.settling && d.id === id) {
            // a late transitionend must see the drag as ended before React commits
            dragRef.current = null;
            setDrag(null);
            landImpact(id);
          }
        }, 340);
      } else {
        setDrag(null);
      }
    };

    const onCancel = () => {
      cleanup();
      if (active && startIdeas) flushSync(() => applyIdeas(startIdeas!));
      setDrag(null);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onCancel(); };

    cancelBoardDrag.current = onCancel;
    cleanupBoardDrag.current = cleanup;
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
  }, [landImpact, handleDelete, explodeAtTrash, persistOrder, trackStep, applyIdeas, handleGroupPointerDown, offerLayoutUndo]);


  return {
    handleCardPointerDown,
  };
}
