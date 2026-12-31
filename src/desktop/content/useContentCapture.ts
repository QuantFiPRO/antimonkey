import { useEffect, useCallback, type RefObject } from "react";
import { attachmentFile, clipboardImageFile, fileToIdeaAttachment } from "../../shared/components/views/editorial/operators/content/shell/ContentShared";
import type { InputRef } from "antd";
import type { useContentIdeas } from "./useContentIdeas";

interface ContentCaptureOptions {
  overlayOpen: boolean;
  filtering: boolean;
  searchRef: RefObject<InputRef | null>;
  selectedRef: RefObject<ReadonlySet<string>>;
  layoutUndoRef: ReturnType<typeof useContentIdeas>["layoutUndoRef"];
  undoRef: ReturnType<typeof useContentIdeas>["undoRef"];
  handleCreate: ReturnType<typeof useContentIdeas>["handleCreate"];
  handleUndo: ReturnType<typeof useContentIdeas>["handleUndo"];
  undoLayout: ReturnType<typeof useContentIdeas>["undoLayout"];
  setModalOpen: (open: boolean) => void;
  setQuery: (query: string) => void;
  setTagFilter: (tag: string) => void;
  setSelectedIds: (ids: ReadonlySet<string>) => void;
}

export function useContentCapture({
  overlayOpen, filtering, searchRef, selectedRef, layoutUndoRef, undoRef, handleCreate, handleUndo,
  undoLayout, setModalOpen, setQuery, setTagFilter, setSelectedIds,
}: ContentCaptureOptions) {
  // Ctrl+V anywhere on the page (modal/spotlight closed) captures straight to an idea
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (overlayOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "TEXTAREA" || target.tagName === "INPUT")) return;
      const file = clipboardImageFile(e.clipboardData);
      if (file) {
        e.preventDefault();
        void fileToIdeaAttachment(file)
          .then((attachment) => handleCreate("", "", attachment))
          .catch((error) => console.error("[content] pasted attachment FAILED:", error));
        return;
      }
      const text = e.clipboardData?.getData("text/plain").trim();
      if (text) {
        e.preventDefault();
        handleCreate(text, "");
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [overlayOpen, handleCreate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (overlayOpen) return;
      const target = e.target as HTMLElement | null;
      const typing = Boolean(target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable));

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n") {
        e.preventDefault();
        setModalOpen(true);
        return;
      }
      if (!typing && !e.shiftKey && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && layoutUndoRef.current) {
        e.preventDefault(); undoLayout(); return;
      }
      if (!typing && !e.shiftKey && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && undoRef.current) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if (typing) {
        if (e.key === "Escape" && target === searchRef.current?.nativeElement) {
          setQuery("");
          searchRef.current?.blur();
        }
        return;
      }
      if (e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "Escape") {
        if (filtering) { setQuery(""); setTagFilter(""); }
        selectedRef.current = new Set(); setSelectedIds(selectedRef.current);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [overlayOpen, filtering, handleUndo, undoLayout]);

  return useCallback((data: DataTransfer) => {
    const file = attachmentFile(data);
    if (file) {
      void fileToIdeaAttachment(file)
        .then((attachment) => handleCreate("", "", attachment))
        .catch((error) => console.error("[content] dropped attachment FAILED:", error));
      return;
    }
    const text = (data.getData("text/uri-list") || data.getData("text/plain")).trim();
    if (text) handleCreate(text, "");
  }, [handleCreate]);
}
