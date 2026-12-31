import type { DragState } from "../board/contentBoardTypes";

interface CanBeginContentCardDragOptions {
  e: React.PointerEvent<HTMLDivElement>;
  pendingMutationCount: React.RefObject<number>;
  canReorderRef: React.RefObject<boolean>;
  suppressClick: React.RefObject<boolean>;
  selectedRef: React.RefObject<ReadonlySet<string>>;
  id: string;
  setSelectedIds: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>;
  handleGroupPointerDown: (event: React.PointerEvent<HTMLDivElement>) => void;
  dragRef: React.RefObject<DragState | null>;
  settleTimer: React.RefObject<number>;
  explodeAtTrash: () => void;
  setDrag: React.Dispatch<React.SetStateAction<DragState | null>>;
  cancelBoardDrag: React.RefObject<(() => void) | null>;
}

export function canBeginContentCardDrag({
  e, pendingMutationCount, canReorderRef, suppressClick, selectedRef, id, setSelectedIds,
  handleGroupPointerDown, dragRef, settleTimer, explodeAtTrash, setDrag, cancelBoardDrag,
}: CanBeginContentCardDragOptions) {
    if (e.button !== 0 || pendingMutationCount.current > 0) return false;
    if (!canReorderRef.current) return false; // sorted or filtered: display order ≠ stored order
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      e.preventDefault(); e.stopPropagation(); suppressClick.current = true;
      const next = new Set(selectedRef.current); if (next.has(id)) next.delete(id); else next.add(id);
      selectedRef.current = next; setSelectedIds(next);
      setTimeout(() => { suppressClick.current = false; }, 0); return false;
    }
    if (selectedRef.current.has(id) && selectedRef.current.size > 1) { handleGroupPointerDown(e); return false; }
    if (!selectedRef.current.has(id)) { selectedRef.current = new Set(); setSelectedIds(selectedRef.current); }
    if (dragRef.current) {
      if (!dragRef.current.settling) return false; // a live drag owns the pointer
      window.clearTimeout(settleTimer.current); // the old settle's fallback must not fire into this gesture
      // don't lose the payoff if this gesture preempts a trash settle (zone is still mounted here)
      if (dragRef.current.trashing) explodeAtTrash();
      setDrag(null); // preempt the settling clone; this gesture takes over
    }
    cancelBoardDrag.current?.();
    e.preventDefault(); // stop text-selection/native drag; click still fires
  return true;
}
