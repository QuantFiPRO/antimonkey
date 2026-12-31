import { useState,useEffect,useCallback,useMemo,useRef } from "react";
import type { SelectionBox } from "../../../../../../support/editing/notes/board/interaction/gestures/boardSelection";
import { message,type InputRef } from "antd";
import { copyNoteImage } from "../../../../../../../desktop/api/notes/noteImageClipboard";
import { imageClipboardError } from "../../../../../../utils/ui/export/image/imageClipboard";
import { useContentIdeas } from "../../../../../../../desktop/content/useContentIdeas";
import { useContentCapture } from "../../../../../../../desktop/content/useContentCapture";
import type { DragState } from "../../../../../../../desktop/content/board/contentBoardTypes";
import { useContentBoard } from "../../../../../../../desktop/content/board/useContentBoard";
import { type SortMode,type VisibilityMode,SORT_KEY,SORT_LABELS,VISIBILITY_KEY,VISIBILITY_LABELS,matchesFilter,matchesVisibility,sortIdeas } from "../board/contentFilters";

interface UseContentPageOptions {

}

export function useContentPage({

}: UseContentPageOptions) {
  const [modalOpen, setModalOpen] = useState(false);
  const [spotlight, setSpotlight] = useState<{ id: string; rect: DOMRect } | null>(null);
  const [query, setQuery] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>(() => {
    const stored = localStorage.getItem(SORT_KEY);
    return stored && stored in SORT_LABELS ? (stored as SortMode) : "manual";
  });
  const [visibility, setVisibility] = useState<VisibilityMode>(() => {
    const stored = localStorage.getItem(VISIBILITY_KEY);
    return stored && stored in VISIBILITY_LABELS ? (stored as VisibilityMode) : "both";
  });
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const selectedRef = useRef(selectedIds); selectedRef.current = selectedIds;
  const [marquee, setMarquee] = useState<SelectionBox | null>(null);
  const [groupDragging, setGroupDragging] = useState(false);
  const [pageDrag, setPageDrag] = useState(false);
  const [cardMenu, setCardMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const [clipboardMessage, clipboardMessageHolder] = message.useMessage();

  const handleCopyImage = useCallback((source: string) => {
    // Start synchronously inside the menu click to retain browser clipboard activation.
    void copyNoteImage(source).then(() => {
      void clipboardMessage.success({ key: "note-image-copy", content: "Image copied", duration: 2 });
    }).catch((error) => {
      void clipboardMessage.error({ key: "note-image-copy", content: imageClipboardError(error), duration: 4 });
    });
  }, [clipboardMessage]);

  // antd's Input exposes focus/select/blur on its own ref object; `nativeElement`
  // is the field itself, which the Escape check compares against.
  const searchRef = useRef<InputRef>(null);
  const cancelBoardDrag = useRef<(() => void) | null>(null);
  const cleanupBoardDrag = useRef<(() => void) | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;
  // Clear the settle fallback before it can fire into the next drag of this card.
  const settleTimer = useRef<number>(0);
  const handleDeleteFailure = useCallback((id: string) => {
    if (dragRef.current?.id === id && dragRef.current.trashing) {
      window.clearTimeout(settleTimer.current);
      setDrag(null);
    }
  }, []);
  const {
    ideas, loading, failure, undo, layoutUndo, layoutUndoRef, ideasRef, pendingMutationCount,
    undoRef, applyIdeas, offerLayoutUndo, handleCreate, handleUpdate, handleTogglePin,
    handleSetSpan, pendingDeleteId, handleDelete, handleUndo, persistOrder, undoLayout,
  } = useContentIdeas(cancelBoardDrag, cleanupBoardDrag, handleDeleteFailure);

  useEffect(() => {
    localStorage.setItem(SORT_KEY, sortMode);
  }, [sortMode]);
  useEffect(() => {
    localStorage.setItem(VISIBILITY_KEY, visibility);
  }, [visibility]);

  // ─── Derived list ──────────────────────────────────────────

  const normalizedQuery = query.trim().toLowerCase();
  const filtering = Boolean(normalizedQuery || tagFilter);
  // Reordering needs display order to equal stored order; a filter or a sort breaks that.
  // A visibility filter hides notes from the stored board, so it breaks that equality too.
  const canReorder = sortMode === "manual" && !filtering && visibility === "both";

  const visibleIdeas = useMemo(() => {
    const shown = visibility === "both" ? ideas : ideas.filter((i) => matchesVisibility(i, visibility));
    const filtered = filtering ? shown.filter((i) => matchesFilter(i, normalizedQuery, tagFilter)) : shown;
    return sortIdeas(filtered, sortMode);
  }, [ideas, filtering, normalizedQuery, tagFilter, sortMode, visibility]);

  const {
    droppedId, setDroppedId, suppressClick, gridRef, trashRef, toolbarWidth, pageRef, cardRefs, resize,
    boardPositions, explodeAtTrash, landImpact, handleBoardPointerDown, handleResizePointerDown,
    handleCardPointerDown, handleArrange,
  } = useContentBoard({
    canReorder, visibleIdeas, groupDragging, selectedRef, pendingMutationCount, modalOpen, spotlight,
    dragRef, cancelBoardDrag, ideasRef, setMarquee, setSelectedIds, cleanupBoardDrag, setGroupDragging,
    applyIdeas, offerLayoutUndo, persistOrder, handleSetSpan, settleTimer, setDrag, handleDelete,
  });

  const overlayOpen = modalOpen || Boolean(spotlight);
  const dropFile = useContentCapture({
    overlayOpen, filtering, searchRef, selectedRef, layoutUndoRef,
    undoRef, handleCreate, handleUndo, undoLayout, setModalOpen, setQuery, setTagFilter,
    setSelectedIds,
  });

  // ─── Spotlight wiring ──────────────────────────────────────

  const spotlightIndex = spotlight ? visibleIdeas.findIndex((i) => i.id === spotlight.id) : -1;
  // Editing an open note can drop it out of the active filter (say you delete the
  // tag you filtered by). Fall back to the full list so the spotlight stays put
  // instead of slamming shut mid-edit; the pager hides itself when off-list.
  const spotlightIdea = !spotlight
    ? null
    : spotlightIndex >= 0
      ? visibleIdeas[spotlightIndex]
      : ideas.find((i) => i.id === spotlight.id) ?? null;

  const navigateSpotlight = useCallback((delta: number) => {
    setSpotlight((current) => {
      if (!current) return current;
      const list = visibleIdeas;
      const at = list.findIndex((i) => i.id === current.id);
      if (at < 0 || list.length < 2) return current;
      const next = list[(at + delta + list.length) % list.length];
      // the outgoing card is only visibility:hidden, so its slot still measures —
      // keep the close animation aimed at whatever card is showing now
      const rect = cardRefs.current.get(next.id)?.getBoundingClientRect() ?? current.rect;
      return { id: next.id, rect };
    });
  }, [visibleIdeas]);

  const applyTagFilter = useCallback((tag: string) => {
    cancelBoardDrag.current?.(); selectedRef.current = new Set(); setSelectedIds(selectedRef.current);
    setTagFilter((current) => (current === tag ? "" : tag));
    setSpotlight(null);
  }, []);

  return {
    modalOpen, setModalOpen, spotlight, setSpotlight, query, setQuery, tagFilter, setTagFilter,
    sortMode, setSortMode, selectedIds, setSelectedIds, marquee, groupDragging, pageDrag, setPageDrag,
    cardMenu, setCardMenu, clipboardMessageHolder, handleCopyImage, searchRef, cancelBoardDrag, drag,
    setDrag, dragRef, settleTimer, loading, failure, undo, layoutUndo, ideasRef, handleCreate,
    handleUpdate, handleTogglePin, handleSetSpan, pendingDeleteId, handleDelete, handleUndo, undoLayout,
    filtering, canReorder, visibleIdeas, droppedId, setDroppedId, suppressClick, gridRef, trashRef,
    toolbarWidth, pageRef, cardRefs, resize, boardPositions, explodeAtTrash, landImpact,
    handleBoardPointerDown, handleResizePointerDown, handleCardPointerDown, overlayOpen, dropFile,
    spotlightIndex, spotlightIdea, navigateSpotlight, applyTagFilter, visibility, setVisibility, handleArrange,
  };
}
