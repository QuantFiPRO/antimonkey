interface ReleaseContentDragOptions {
  rafId: number;
  heldBoard: HTMLDivElement | null;
  previousMinHeight: string | null;
  cancelBoardDrag: React.RefObject<(() => void) | null>;
  onCancel: () => void;
  cleanupBoardDrag: React.RefObject<(() => void) | null>;
  cleanup: () => void;
  onMove: (ev: PointerEvent) => void;
  onUp: () => void;
  onKey: (event: KeyboardEvent) => void;
  suppressClick: React.RefObject<boolean>;
}

export function releaseContentDrag({
  rafId, heldBoard, previousMinHeight, cancelBoardDrag, onCancel, cleanupBoardDrag, cleanup, onMove,
  onUp, onKey, suppressClick,
}: ReleaseContentDragOptions) {
      cancelAnimationFrame(rafId);
      if (heldBoard && previousMinHeight !== null) heldBoard.style.minHeight = previousMinHeight;
      if (cancelBoardDrag.current === onCancel) cancelBoardDrag.current = null;
      if (cleanupBoardDrag.current === cleanup) cleanupBoardDrag.current = null;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      // let the click that follows this pointerup through only if we never dragged
      setTimeout(() => {
        suppressClick.current = false;
      }, 0);
}
