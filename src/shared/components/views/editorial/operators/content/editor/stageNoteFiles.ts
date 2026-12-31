import type { DragEvent } from "react";
import type { MarkdownEditorHandle } from "./ContentMarkdownEditor";
import { attachmentKind, hasFiles } from "../shell/ContentShared";

export function noteFileDragHandlers(setActive: (active: boolean) => void) {
  return {
    onDragEnter(event: DragEvent<HTMLElement>) {
      if (hasFiles(event.dataTransfer)) setActive(true);
    },
    onDragOver(event: DragEvent<HTMLElement>) {
      if (!hasFiles(event.dataTransfer)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setActive(true);
    },
    onDragLeave(event: DragEvent<HTMLElement>) {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setActive(false);
    },
  };
}

export function stageNoteFiles(
  files: File[],
  editor: MarkdownEditorHandle | null,
  attach: (files: File[]) => Promise<boolean>,
  setError: (message: string) => void,
): void {
  const images = files.filter(file => attachmentKind(file) === "image");
  if (images.length) void editor?.insertImages(images);
  const documents = files.filter(file => attachmentKind(file) !== "image");
  if (!documents.length) return;
  void attach(documents).then(
    staged => { if (staged) setError(""); },
    (error: unknown) => setError(error instanceof Error ? error.message : "Could not read this file."),
  );
}
