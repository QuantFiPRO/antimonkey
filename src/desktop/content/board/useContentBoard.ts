import { useContentBoardLayoutMotion } from "./useContentBoardLayoutMotion";
import { createContentResize } from "./contentResize";
import { useState,useEffect,useCallback,useLayoutEffect,useMemo,useRef } from "react";
import { flushSync } from "react-dom";
import type { ContentIdea } from "../../../shared/support/model/types";
import { explodeAt } from "../../../shared/components/views/editorial/operators/content/shell/ContentShared";
import {
boardReadingOrder,
contentBoardLayout,
moveContentCards,
placeContentCard,
sameBoardPositions,
withBoardPositions,
} from "../../../shared/utils/features/editorial/content/board/contentBoard";
import { boardSelectionBounds,notesInSelection,selectionBox,type SelectionBox } from "../../../shared/support/editing/notes/board/interaction/gestures/boardSelection";
import { beginBoardGesture } from "../../../shared/support/editing/notes/board/interaction/gestures/boardGesture";
import { GRID_COLS,type CardSpan,formatSpan } from "../../../shared/utils/features/editorial/content/text/contentSpans";
import { packContentBoard } from "../../../shared/utils/features/editorial/content/board/contentPack";
import { animateContentCardLanding } from "./contentBoardMotion";
import type { DragState } from "./contentBoardTypes";
import { useContentCardDrag } from "../drag/useContentCardDrag";

// a resize only takes over once the pointer clearly means it; below this a release
// is treated as a plain click on the handle, which steps through the preset cycle
const GRID_GAP_PX = 16;

interface UseContentBoardOptions {
  canReorder: boolean;
  visibleIdeas: ContentIdea[];
  groupDragging: boolean;
  selectedRef: React.RefObject<ReadonlySet<string>>;
  pendingMutationCount: React.RefObject<number>;
  modalOpen: boolean;
  spotlight: { id: string; rect: DOMRect; } | null;
  dragRef: React.RefObject<DragState | null>;
  cancelBoardDrag: React.RefObject<(() => void) | null>;
  ideasRef: React.RefObject<ContentIdea[]>;
  setMarquee: React.Dispatch<React.SetStateAction<SelectionBox | null>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>;
  cleanupBoardDrag: React.RefObject<(() => void) | null>;
  setGroupDragging: React.Dispatch<React.SetStateAction<boolean>>;
  applyIdeas: (next: ContentIdea[]) => void;
  offerLayoutUndo: (snapshot: ContentIdea[]) => void;
  persistOrder: () => void;
  handleSetSpan: (id: string, span: CardSpan) => Promise<unknown>;
  settleTimer: React.RefObject<number>;
  setDrag: React.Dispatch<React.SetStateAction<DragState | null>>;
  handleDelete: (id: string) => void;
}

export function useContentBoard({
  canReorder, visibleIdeas, groupDragging, selectedRef, pendingMutationCount, modalOpen, spotlight,
  dragRef, cancelBoardDrag, ideasRef, setMarquee, setSelectedIds, cleanupBoardDrag, setGroupDragging,
  applyIdeas, offerLayoutUndo, persistOrder, handleSetSpan, settleTimer, setDrag, handleDelete,
}: UseContentBoardOptions) {
  // ─── Drag to reorder ───────────────────────────────────────
  // the pointer parks on the card it just dropped; hold its hover state off until it leaves
  const [droppedId, setDroppedId] = useState<string | null>(null);
  const suppressClick = useRef(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const trashRef = useRef<HTMLDivElement>(null);
  const lastTrashRect = useRef<DOMRect | null>(null);
  const [toolbarWidth, setToolbarWidth] = useState<number>();
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const observer = new ResizeObserver(([entry]) => setToolbarWidth(entry.contentRect.width));
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);

  const pageRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef(new Map<string, HTMLDivElement>());
  const prevPos = useRef(new Map<string, { left: number; top: number }>());

  // ─── Drag to resize ────────────────────────────────────────
  // the live span while the handle is held: the card renders this instead of its stored
  // span, so the board reflows under the pointer and only the release writes to disk
  const [resize, setResize] = useState<{ id: string; span: CardSpan } | null>(null);
  const resizeRef = useRef<{ id: string; span: CardSpan } | null>(null);
  resizeRef.current = resize;

  const boardPositions = useMemo(() => {
    if (!canReorder) return new Map<string, { row: number; col: number }>();
    const positions = contentBoardLayout(visibleIdeas);
    const position = resize ? positions.get(resize.id) : null;
    return resize && position
      ? contentBoardLayout(placeContentCard(visibleIdeas, resize.id, position, formatSpan(resize.span)))
      : positions;
  }, [visibleIdeas, canReorder, resize]);

  // Row tracks are held square with column tracks, which makes a note's aspect ratio
  // just cols:rows and a diagonal drag read evenly on both axes. The board is fluid, so
  // the track has to be measured rather than fixed.
  const trackStep = useCallback(() => {
    const grid = gridRef.current;
    if (!grid) return 0;
    const track = (grid.clientWidth - GRID_GAP_PX * (GRID_COLS - 1)) / GRID_COLS;
    if (track <= 0) return 0;
    const value = `${track.toFixed(2)}px`;
    // idempotent: this also runs from a ResizeObserver, which the write would re-trigger
    if (grid.style.getPropertyValue("--content-row") !== value) {
      grid.style.setProperty("--content-row", value);
    }
    return track + GRID_GAP_PX;
  }, []);

  useLayoutEffect(() => {
    trackStep();
  }, [trackStep, visibleIdeas.length]);

  // leaving the page mid-gesture would otherwise strand the cursor lock on the body
  useEffect(() => () => document.body.classList.remove("content-resizing"), []);

  useContentBoardLayoutMotion({
    visibleIdeas, cardRefs, prevPos, resizeRef, groupDragging, selectedRef, resize, gridRef, trackStep,
  });
  // burst out of the can's mouth when the trash-shrink finishes
  const explodeAtTrash = useCallback(() => {
    const t = trashRef.current?.getBoundingClientRect() ?? lastTrashRect.current;
    if (t) explodeAt(t.left + t.width / 2, t.top + t.height / 2 - 8, { count: 22, power: 75 });
  }, []);

  const landImpact = useCallback((id: string) => {
    animateContentCardLanding(cardRefs.current, id, () => setDroppedId((d) => (d === id ? null : d)));
  }, []);

  const canReorderRef = useRef(canReorder);
  canReorderRef.current = canReorder;

  const handleBoardPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !canReorderRef.current || pendingMutationCount.current > 0 || modalOpen || spotlight) return;
    if ((event.target as HTMLElement).closest(".content-card, .page-toolbar, button, input, a")) return;
    const page = pageRef.current, grid = gridRef.current, step = trackStep();
    if (!page || !grid || step <= 0 || dragRef.current || resizeRef.current) return;
    if (event.clientX >= page.getBoundingClientRect().left + page.clientWidth) return;
    cancelBoardDrag.current?.(); event.preventDefault();
    const rect = grid.getBoundingClientRect(), start = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const bounds = boardSelectionBounds(ideasRef.current, step, GRID_GAP_PX);
    const previous = selectedRef.current, additive = event.shiftKey || event.ctrlKey || event.metaKey;
    const gesture = beginBoardGesture(event.nativeEvent, page, grid, {
      move: point => {
        const box = selectionBox(start, { x: Math.max(0, Math.min(rect.width, point.x)), y: Math.max(0, Math.min(rect.height, point.y)) });
        setMarquee(box);
        const selected = notesInSelection(bounds, box);
        if (additive) previous.forEach(id => selected.add(id));
        selectedRef.current = selected; setSelectedIds(selected);
      },
      finish: (commit, active) => {
        setMarquee(null);
        if (!commit) { selectedRef.current = previous; setSelectedIds(previous); }
        else if (!active && !additive) { selectedRef.current = new Set(); setSelectedIds(selectedRef.current); }
        cancelBoardDrag.current = null; cleanupBoardDrag.current = null;
      },
    });
    cancelBoardDrag.current = gesture.cancel; cleanupBoardDrag.current = gesture.dispose;
  }, [modalOpen, spotlight, trackStep]);

  const handleGroupPointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const page = pageRef.current, grid = gridRef.current, step = trackStep();
    if (!page || !grid || step <= 0) return;
    cancelBoardDrag.current?.(); event.preventDefault(); event.stopPropagation();
    const original = ideasRef.current, frozen = withBoardPositions(original);
    const selected = new Set(frozen.filter(idea => selectedRef.current.has(idea.id)).map(idea => idea.id));
    const rect = grid.getBoundingClientRect(), start = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    const previousMinHeight = grid.style.minHeight;
    // Keep the scroll range steady while a selection lifts away from the bottom.
    grid.style.minHeight = `${rect.height}px`;
    let row = 0, col = 0;
    const gesture = beginBoardGesture(event.nativeEvent, page, grid, {
      move: point => {
        suppressClick.current = true; setGroupDragging(true);
        const dr = Math.round((point.y - start.y) / step), dc = Math.round((point.x - start.x) / step);
        if (dr === row && dc === col) return;
        row = dr; col = dc;
        const next = moveContentCards(frozen, selected, { row, col });
        if (!sameBoardPositions(ideasRef.current, next)) flushSync(() => applyIdeas(next));
      },
      finish: (commit, active) => {
        grid.style.minHeight = previousMinHeight;
        cancelBoardDrag.current = null; cleanupBoardDrag.current = null; setGroupDragging(false);
        if (active) setTimeout(() => { suppressClick.current = false; }, 0);
        if (!commit || sameBoardPositions(frozen, withBoardPositions(ideasRef.current))) { applyIdeas(original); return; }
        offerLayoutUndo(original);
        applyIdeas(boardReadingOrder(ideasRef.current)); persistOrder();
      },
    });
    cancelBoardDrag.current = gesture.cancel;
    cleanupBoardDrag.current = () => { gesture.dispose(); grid.style.minHeight = previousMinHeight; };
  }, [applyIdeas, offerLayoutUndo, persistOrder, trackStep]);

  // Re-pack every note at its current size; Undo (button or Ctrl+Z) puts the old positions back.
  const handleArrange = useCallback(() => {
    if (pendingMutationCount.current > 0 || dragRef.current || resizeRef.current) return;
    cancelBoardDrag.current?.();
    const original = ideasRef.current, packed = packContentBoard(original);
    if (sameBoardPositions(withBoardPositions(original), packed)) return;
    offerLayoutUndo(original);
    applyIdeas(boardReadingOrder(packed)); persistOrder();
    selectedRef.current = new Set(); setSelectedIds(selectedRef.current);
  }, [applyIdeas, offerLayoutUndo, persistOrder]);

  const {
    handleResizePointerDown,
  } = createContentResize({
    pendingMutationCount, ideasRef, trackStep, suppressClick, setResize, handleSetSpan,
  });

  const {
    handleCardPointerDown,
  } = useContentCardDrag({
    pendingMutationCount, canReorderRef, suppressClick, selectedRef, setSelectedIds,
    handleGroupPointerDown, dragRef, settleTimer, explodeAtTrash, setDrag, cancelBoardDrag, ideasRef,
    gridRef, trashRef, lastTrashRect, trackStep, applyIdeas, pageRef, cleanupBoardDrag, handleDelete,
    setDroppedId, offerLayoutUndo, persistOrder, cardRefs, landImpact,
  });

  return {
    droppedId, setDroppedId, suppressClick, gridRef, trashRef, toolbarWidth, pageRef, cardRefs, resize,
    boardPositions, explodeAtTrash, landImpact, handleBoardPointerDown, handleResizePointerDown,
    handleCardPointerDown, handleArrange,
  };
}
