import { useState,useEffect,useCallback,useRef } from "react";
import type { ContentIdea } from "../../../../../../support/model/types";
import { type IdeaPatch,ideaImages } from "../../../../../../../desktop/api/content/content";
import { openExternal } from "./ContentNoteMarkdown";
import type { MarkdownEditorHandle } from "./ContentMarkdownEditor";
import { noteDocument } from "../../../../../../support/editing/notes/editor/noteDocument";
import { attachmentFiles,useStagedAttachments } from "../shell/ContentShared";
import { stageNoteFiles } from "./stageNoteFiles";
import { appendMarkdown,extractLinks,wordCount } from "../../../../../../utils/features/editorial/content/text/noteText";
import { Modal } from "antd";
import { fitSpotlightToImage } from "../../../../../../support/editing/notes/media/singleImage";
import { useSpotlightImageSize } from "./useSpotlightImageSize";

interface UseSpotlightEditorOptions {
  idea: ContentIdea;
  rect: DOMRect;
  onClose: () => void;
  onSave: (patch: IdeaPatch) => Promise<boolean>;
  onNavigate: (delta: number) => void;
  onDelete: () => void;
  onTogglePin: () => void;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Clipboard API can be unavailable depending on webview focus; fall back.
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

export function useSpotlightEditor({
  idea, rect, onClose, onSave, onNavigate, onDelete, onTogglePin,
}: UseSpotlightEditorOptions) {
  const [phase, setPhase] = useState<"opening" | "open" | "closing">("opening");
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(idea.text);
  const [editDesc, setEditDesc] = useState(idea.description ?? "");
  const [makePublic, setMakePublic] = useState(Boolean(idea.isPublic));
  const [attachmentRemoved, setAttachmentRemoved] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [fileError, setFileError] = useState("");
  const saving = useRef(false);
  // a dropped .md is note text; append it rather than replacing what has been typed
  const { attachments: stagedAttachments, isStaging, attach, clear: clearStaged, remove: removeStaged } =
    useStagedAttachments((markdown) => setEditDesc((current) => appendMarkdown(current, markdown)));
  const [confirmLinks, setConfirmLinks] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const links = extractLinks(idea.text, idea.description);
  const words = wordCount(idea.text, idea.description);

  const savedImages = ideaImages(idea);
  const editorRef = useRef<MarkdownEditorHandle>(null);
  const [uploading, setUploading] = useState(false);
  const stagedDocument = stagedAttachments.find((attachment) => attachment.kind !== "image");
  const editDocument = stagedDocument ?? (!attachmentRemoved ? idea.attachment : undefined);
  const editHasAttachment = Boolean(editDocument);

  const stageFiles = useCallback((files: File[]) => stageNoteFiles(files, editorRef.current, attach, setFileError), [attach]);

  useEffect(() => {
    // double rAF so the initial transform paints before we transition to center
    let raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => setPhase("open")); });
    return () => cancelAnimationFrame(raf);
  }, []);

  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight });
  const limit = { width: Math.min(viewport.width - (viewport.width <= 760 ? 32 : 128), 1280), height: Math.min(viewport.height * 0.86, 900) };
  const imageSize = useSpotlightImageSize(idea);
  // a lone picture gets a panel shaped like itself; editing needs the full panel back
  const fit = imageSize && !editing ? fitSpotlightToImage(imageSize, limit, Boolean(idea.text)) : null;
  const width = fit?.width ?? limit.width;
  const height = fit?.height ?? limit.height;
  const left = (viewport.width - width) / 2;
  const top = (viewport.height - height) / 2;
  const dx = rect.left + rect.width / 2 - viewport.width / 2;
  const dy = rect.top + rect.height / 2 - viewport.height / 2;
  const fromScale = Math.min(rect.width / width, rect.height / height);
  const fromTransform = `translate(${dx}px, ${dy}px) scale(${fromScale})`;

  useEffect(() => {
    const resize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  // Navigating swaps the idea underneath a mounted spotlight; drop any per-note UI state.
  useEffect(() => {
    setEditing(false);
    setMakePublic(Boolean(idea.isPublic));
    setConfirmLinks(false);
    setCopied(false);
    setAttachmentRemoved(false);
    setFileError("");
    clearStaged();
  }, [idea.id, clearStaged]);

  const close = useCallback(() => {
    setPhase((p) => {
      if (p === "opening") {
        onClose(); // nothing has animated yet; no transition will fire
        return p;
      }
      return "closing";
    });
  }, [onClose]);

  const startEdit = useCallback(() => {
    setEditTitle(idea.text);
    setEditDesc(noteDocument(idea));
    setMakePublic(Boolean(idea.isPublic));
    setAttachmentRemoved(false);
    setDragActive(false);
    setFileError("");
    clearStaged();
    setEditing(true);
  }, [idea, clearStaged]);

  const persist = useCallback(async (isPublic: boolean) => {
    if (saving.current) return;
    saving.current = true;
    const documentAttachment = stagedDocument
      ? { kind: stagedDocument.kind, bytes: stagedDocument.bytes, mime: stagedDocument.mime, name: stagedDocument.name }
      : undefined;
    const saved = await onSave({
      text: editTitle.trim(),
      description: editDesc.trim(),
      isPublic,
      attachment: documentAttachment ?? (attachmentRemoved ? null : undefined),
      // Inline media owns the authored layout; original files remain available.
      images: !documentAttachment && savedImages.length ? { keep: [], add: [] } : undefined,
    });
    saving.current = false;
    if (!saved) { setFileError("Could not save. Your draft is still here."); return; }
    clearStaged();
    setEditing(false);
  }, [onSave, editTitle, editDesc, stagedDocument, attachmentRemoved, savedImages.length, clearStaged]);

  const commit = useCallback(() => {
    if (makePublic && !idea.isPublic) {
      Modal.confirm({
        title: "Are you sure you want to make this public?",
        okText: "Make public",
        cancelText: "Cancel",
        onOk: () => persist(true),
        onCancel: () => setMakePublic(false),
      });
      return;
    }
    persist(makePublic);
  }, [makePublic, idea.isPublic, persist]);

  /** One click flips the published state; going public still asks first. */
  const toggleVisibility = useCallback(() => {
    const save = (isPublic: boolean) => onSave({ text: idea.text, description: idea.description ?? "", isPublic });
    if (idea.isPublic) { void save(false); return; }
    Modal.confirm({
      title: "Are you sure you want to make this public?",
      okText: "Make public",
      cancelText: "Cancel",
      onOk: () => save(true),
    });
  }, [idea.text, idea.description, idea.isPublic, onSave]);

  const openAllLinks = useCallback(() => {
    links.forEach((link, i) => window.setTimeout(() => openExternal(link), i * 120));
    setConfirmLinks(false);
  }, [links]);

  const copyNote = useCallback(() => {
    const text = [idea.text, idea.description].filter(Boolean).join("\n\n");
    void copyText(text).then((ok) => {
      setCopied(ok);
      if (ok) window.setTimeout(() => setCopied(false), 1400);
    });
  }, [idea.text, idea.description]);

  // Shortcuts. Everything but Escape and Ctrl+Enter is suppressed while a field has focus.
  const canSaveEdit = !isStaging && !uploading && (Boolean(editTitle.trim()) || Boolean(editDesc.trim()) || editHasAttachment);
  const handlers = useRef({ close, startEdit, commit, onNavigate, onDelete, onTogglePin, copyNote, editing, canSaveEdit });
  handlers.current = { close, startEdit, commit, onNavigate, onDelete, onTogglePin, copyNote, editing, canSaveEdit };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const h = handlers.current;
      if (e.key === "Escape") {
        if (h.editing) {
          setEditing(false);
          clearStaged();
        } else {
          h.close();
        }
        return;
      }
      if (h.editing) {
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && h.canSaveEdit) {
          e.preventDefault();
          h.commit();
        }
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        h.onNavigate(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        h.onNavigate(1);
      } else if (e.key.toLowerCase() === "e") {
        e.preventDefault();
        h.startEdit();
      } else if (e.key.toLowerCase() === "p") {
        e.preventDefault();
        h.onTogglePin();
      } else if (e.key.toLowerCase() === "c") {
        e.preventDefault();
        h.copyNote();
      } else if (e.key === "Delete") {
        // Delete only — Backspace is too easy to hit reflexively as "go back".
        // Notes can be recovered from the undo toast, so deleting is one action.
        e.preventDefault();
        h.onDelete();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clearStaged]);

  // Ctrl+V anywhere while editing stages a supported file; text still pastes into fields.
  useEffect(() => {
    if (!editing) return;
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(".mdxeditor, [contenteditable=true]")) return;
      const files = attachmentFiles(e.clipboardData);
      if (files.length > 0) {
        e.preventDefault();
        stageFiles(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [editing, stageFiles]);

  return {
    phase, editing, setEditing, editTitle, setEditTitle, editDesc, setEditDesc, makePublic,
    setMakePublic, setAttachmentRemoved, dragActive, setDragActive, fileError, setFileError,
    stagedAttachments, isStaging, clearStaged, removeStaged, confirmLinks, setConfirmLinks, copied,
    fileRef, links, words, editorRef, uploading, setUploading, stagedDocument, editDocument, stageFiles,
    width, height, left, top, fromTransform, close, startEdit, commit, openAllLinks, copyNote,
    canSaveEdit, toggleVisibility, fitImageWidth: fit?.imageWidth,
  };
}
