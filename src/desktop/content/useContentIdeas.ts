import { useState, useEffect, useCallback, useRef, type RefObject } from "react";
import type { ContentIdea } from "../../shared/support/model/types";
import {
  loadIdeas,
  createIdea,
  updateIdea,
  deleteIdea,
  restoreIdea,
  purgeIdeaFiles,
  setPinned,
  setIdeaSize,
  pinnedFirst,
  saveOrder,
  sweepOrphanFiles,
  type IdeaAttachmentData,
  type IdeaPatch,
} from "../api/content/content";
import { restoreBoardPositions } from "../../shared/utils/features/editorial/content/board/contentBoard";
import { type CardSpan, formatSpan, parseSpan, spansEqual } from "../../shared/utils/features/editorial/content/text/contentSpans";

export const UNDO_MS = 9000;
export const LAYOUT_UNDO_MS = 5000;

interface PendingUndo {
  idea: ContentIdea;
  index: number;
  timer: number;
}

export function useContentIdeas(
  cancelBoardDrag: RefObject<(() => void) | null>,
  cleanupBoardDrag: RefObject<(() => void) | null>,
  onDeleteFailure: (id: string) => void,
) {
  const [ideas, setIdeas] = useState<ContentIdea[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState("");
  const [undo, setUndo] = useState<ContentIdea | null>(null);
  const [layoutUndo, setLayoutUndo] = useState<number | null>(null);
  const layoutUndoRef = useRef<{ snapshot: ContentIdea[]; timer: number; key: number } | null>(null);
  const layoutUndoKey = useRef(0);
  const ideasRef = useRef(ideas);
  ideasRef.current = ideas;
  const mutationQueue = useRef<Promise<void>>(Promise.resolve());
  const pendingMutationCount = useRef(0);
  const undoRef = useRef<PendingUndo | null>(null);

  useEffect(() => () => {
    cleanupBoardDrag.current?.();
    if (layoutUndoRef.current) window.clearTimeout(layoutUndoRef.current.timer);
  }, []);

  const applyIdeas = useCallback((next: ContentIdea[]) => {
    ideasRef.current = next;
    setIdeas(next);
  }, []);

  const clearLayoutUndo = useCallback(() => {
    if (layoutUndoRef.current) window.clearTimeout(layoutUndoRef.current.timer);
    layoutUndoRef.current = null; setLayoutUndo(null);
  }, []);

  const offerLayoutUndo = useCallback((snapshot: ContentIdea[]) => {
    clearLayoutUndo();
    const key = ++layoutUndoKey.current;
    const timer = window.setTimeout(() => { layoutUndoRef.current = null; setLayoutUndo(null); }, LAYOUT_UNDO_MS);
    layoutUndoRef.current = { snapshot, key, timer }; setLayoutUndo(key);
  }, [clearLayoutUndo]);

  const enqueueMutation = useCallback((mutation: (current: ContentIdea[]) => Promise<ContentIdea[] | null>, keepLayoutUndo = false) => {
    // A drag previews a snapshot. End it before a paste/edit can change that snapshot.
    cancelBoardDrag.current?.();
    if (!keepLayoutUndo) clearLayoutUndo();
    pendingMutationCount.current++;
    const run = mutationQueue.current
      .then(() => mutation(ideasRef.current))
      .catch((error) => {
        console.error("[content] queued mutation FAILED:", error);
        setFailure(error instanceof Error ? error.message : "Could not save the note.");
        return null;
      });
    mutationQueue.current = run
      .then((next) => {
        if (next) { applyIdeas(next); setFailure(""); }
      })
      .finally(() => {
        pendingMutationCount.current--;
      });
    return run;
  }, [applyIdeas, clearLayoutUndo]);

  // The undo window is the only thing keeping a deleted note's files alive.
  const purgePending = useCallback(() => {
    const pending = undoRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    undoRef.current = null;
    void purgeIdeaFiles(pending.idea).catch(error => setFailure(String(error)));
  }, []);

  useEffect(() => {
    pendingMutationCount.current++;
    // Sweep runs inside the mutation queue, so a paste landing mid-sweep can't
    // have its freshly written file mistaken for an orphan.
    const initialLoad = loadIdeas().then((loaded) => {
      applyIdeas(pinnedFirst(loaded));
      setLoading(false);
      return sweepOrphanFiles();
    }).catch(error => { setLoading(false); setFailure(error instanceof Error ? error.message : "Could not load notes."); });
    mutationQueue.current = initialLoad.finally(() => {
      pendingMutationCount.current--;
    });
    // explosion hosts live on document.body outside React; don't let a burst
    // outlive the page when the user navigates away mid-explosion
    return () => {
      document.querySelectorAll(".content-explosion").forEach((el) => el.remove());
      purgePending();
    };
  }, [applyIdeas, purgePending]);

  const handleCreate = useCallback((title: string, description: string, attachment?: IdeaAttachmentData | IdeaAttachmentData[], isPublic = false) => {
    return enqueueMutation((current) => createIdea(current, title, description, attachment, isPublic));
  }, [enqueueMutation]);

  const handleUpdate = useCallback((id: string, patch: IdeaPatch) => {
    return enqueueMutation((current) => updateIdea(current, id, patch));
  }, [enqueueMutation]);

  const handleTogglePin = useCallback((id: string) => {
    const idea = ideasRef.current.find((i) => i.id === id);
    if (!idea) return;
    void enqueueMutation((current) => setPinned(current, id, !idea.pinned));
  }, [enqueueMutation]);

  // resolves once the note itself carries the new span, so a caller can hold a live
  // preview until then
  const handleSetSpan = useCallback((id: string, span: CardSpan): Promise<unknown> => {
    const idea = ideasRef.current.find((item) => item.id === id);
    if (!idea || spansEqual(parseSpan(idea.size), span)) return Promise.resolve();
    return enqueueMutation((current) => setIdeaSize(current, id, formatSpan(span)));
  }, [enqueueMutation]);

  // ghost the card until the file delete commits — the fs IPC can outlast the animations
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const handleDelete = useCallback((id: string) => {
    const current = ideasRef.current;
    const index = current.findIndex((i) => i.id === id);
    const snapshot = index >= 0 ? current[index] : null;
    purgePending(); // one undo slot; the previous note's files are now forfeit
    setPendingDeleteId(id);
    void enqueueMutation((c) => deleteIdea(c, id, true)).then((next) => {
      if (!next) onDeleteFailure(id);
      if (next && snapshot) {
        const timer = window.setTimeout(() => {
          undoRef.current = null;
          setUndo(null);
          void purgeIdeaFiles(snapshot).catch(error => setFailure(String(error)));
        }, UNDO_MS);
        undoRef.current = { idea: snapshot, index, timer };
        setUndo(snapshot);
      }
      setPendingDeleteId((p) => (p === id ? null : p));
    });
  }, [enqueueMutation, onDeleteFailure, purgePending]);

  const handleUndo = useCallback(() => {
    const pending = undoRef.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    undoRef.current = null;
    setUndo(null);
    void enqueueMutation((current) => restoreIdea(current, pending.idea, pending.index));
  }, [enqueueMutation]);

  const persistOrder = useCallback(() => {
    void enqueueMutation(async (current) => {
      await saveOrder(current);
      return current;
    }, true);
  }, [enqueueMutation]);

  const undoLayout = useCallback(() => {
    const pending = layoutUndoRef.current;
    if (!pending) return;
    clearLayoutUndo();
    void enqueueMutation(async current => {
      const restored = restoreBoardPositions(current, pending.snapshot);
      await saveOrder(restored); return restored;
    });
  }, [clearLayoutUndo, enqueueMutation]);

  return {
    ideas, loading, failure, undo, layoutUndo, layoutUndoRef, ideasRef, pendingMutationCount,
    undoRef, applyIdeas, offerLayoutUndo, handleCreate, handleUpdate, handleTogglePin,
    handleSetSpan, pendingDeleteId, handleDelete, handleUndo, persistOrder, undoLayout,
  };
}
