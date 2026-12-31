import { useState,useEffect,useCallback,useRef } from "react";
import type { IdeaAttachmentData } from "../../../../../../../desktop/api/content/content";
import { AmButton } from "../../../../../ui";
import { TrashIcon } from "../../../../../ui/forms/TrashIcon";

export type StagedAttachment = IdeaAttachmentData & { preview: string | null };

export const ATTACHMENT_ACCEPT = "image/*,.md,.markdown,.csv,text/markdown,text/csv";
export const ATTACHMENT_TYPE_ERROR = "Attach an image, Markdown file, or CSV file.";
const DOCUMENT_SIZE_ERROR = "Markdown and CSV files must be 10 MB or smaller.";
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
const IMAGE_FILE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".bmp", ".avif", ".ico"];

export function attachmentKind(file: File): IdeaAttachmentData["kind"] | null {
  const name = file.name.toLowerCase();
  if (file.type.startsWith("image/") || IMAGE_FILE_EXTENSIONS.some((extension) => name.endsWith(extension))) return "image";
  if (file.type === "text/markdown" || name.endsWith(".md") || name.endsWith(".markdown")) return "markdown";
  if (["text/csv", "application/csv"].includes(file.type) || name.endsWith(".csv")) return "csv";
  return null;
}

export function attachmentFiles(data: DataTransfer | null): File[] {
  if (!data) return [];
  const files: File[] = [];
  for (const file of Array.from(data.files)) {
    if (attachmentKind(file)) files.push(file);
  }
  if (files.length === 0) {
    for (const item of Array.from(data.items)) {
      if (item.kind !== "file") continue;
      const file = item.getAsFile();
      if (file && attachmentKind(file)) files.push(file);
    }
  }
  return files;
}

export function attachmentFile(data: DataTransfer | null): File | null {
  return attachmentFiles(data)[0] ?? null;
}

export function clipboardImageFile(data: DataTransfer | null): File | null {
  if (!data) return null;
  for (const file of Array.from(data.files)) {
    if (attachmentKind(file) === "image") return file;
  }
  for (const item of Array.from(data.items)) {
    const file = item.getAsFile();
    if (file && attachmentKind(file) === "image") return file;
  }
  return null;
}

export async function fileToIdeaAttachment(file: File): Promise<IdeaAttachmentData> {
  const kind = attachmentKind(file);
  if (!kind) throw new Error(ATTACHMENT_TYPE_ERROR);
  if (kind !== "image" && file.size > MAX_DOCUMENT_BYTES) {
    throw new Error(DOCUMENT_SIZE_ERROR);
  }
  const buf = await file.arrayBuffer();
  const mime = file.type || (kind === "markdown" ? "text/markdown" : kind === "csv" ? "text/csv" : "application/octet-stream");
  return { kind, bytes: new Uint8Array(buf), mime, name: file.name || (kind === "image" ? "Pasted image" : `attachment.${kind === "markdown" ? "md" : "csv"}`) };
}

export function hasFiles(data: DataTransfer | null): boolean {
  return Boolean(data && Array.from(data.types).includes("Files"));
}

// ─── Attachment staging ──────────────────────────────────────

export function AttachmentPreview({
  kind,
  name,
  imagePreview,
  onRemove,
}: {
  kind: IdeaAttachmentData["kind"];
  name: string;
  imagePreview?: string | null;
  onRemove: () => void;
}) {
  return (
    <div className="content-modal-preview">
      {kind === "image" && imagePreview ? (
        <>
          <img src={imagePreview} alt="" draggable={false} />
          <AmButton
            className="content-preview-remove content-preview-remove-overlay"
            title="Remove attachment"
            aria-label="Remove attachment"
            onClick={onRemove}
          >
            <TrashIcon size={16} />
          </AmButton>
        </>
      ) : (
        <div className="content-modal-file">
          <span className="content-file-kind">{kind === "markdown" ? "MD" : kind === "csv" ? "CSV" : "IMG"}</span>
          <span className="content-modal-file-name" title={name}>{name}</span>
          <AmButton
            className="content-preview-remove"
            title="Remove attachment"
            aria-label="Remove attachment"
            onClick={onRemove}
          >
            <TrashIcon size={16} />
          </AmButton>
        </div>
      )}
    </div>
  );
}

// Stages images additively while preserving the single-CSV attachment rule.
//
// Markdown is not staged at all: a .md file is note text, so its contents are handed to
// `onMarkdown` for the body field instead of becoming a second copy of the same content
// sitting in a file with its own editor.
export function useStagedAttachments(onMarkdown?: (markdown: string, name: string) => void) {
  const [attachments, setAttachments] = useState<StagedAttachment[]>([]);
  const [pendingCount, setPendingCount] = useState(0);
  const attachGeneration = useRef(0);

  // held in a ref so `attach` keeps a stable identity across renders
  const onMarkdownRef = useRef(onMarkdown);
  onMarkdownRef.current = onMarkdown;

  const previewsRef = useRef<string[]>([]);
  previewsRef.current = attachments.flatMap((attachment) => attachment.preview ? [attachment.preview] : []);
  useEffect(() => () => {
    attachGeneration.current++;
    previewsRef.current.forEach((preview) => URL.revokeObjectURL(preview));
  }, []);

  const attach = useCallback(async (input: File | File[]) => {
    const files = Array.isArray(input) ? input : [input];
    if (files.length === 0) return false;
    const generation = attachGeneration.current;
    setPendingCount((count) => count + 1);
    try {
      // peel markdown off first: it becomes body text, and never occupies the
      // attachment slot, so it can arrive alongside images
      const inline = onMarkdownRef.current ? files.filter((file) => attachmentKind(file) === "markdown") : [];
      for (const file of inline) {
        if (file.size > MAX_DOCUMENT_BYTES) throw new Error(DOCUMENT_SIZE_ERROR);
        const text = await file.text();
        if (generation !== attachGeneration.current) return false;
        onMarkdownRef.current?.(text, file.name);
      }
      const rest = inline.length > 0 ? files.filter((file) => attachmentKind(file) !== "markdown") : files;
      if (rest.length === 0) return true;

      const next = await Promise.all(rest.map(fileToIdeaAttachment));
      if (generation !== attachGeneration.current) return false;
      if (next.some((attachment) => attachment.kind !== "image") && (next.length !== 1 || next[0].kind === "image")) {
        throw new Error("Attach multiple images, or one CSV file.");
      }
      const staged = next.map((attachment, index) => ({
        ...attachment,
        preview: attachment.kind === "image" ? URL.createObjectURL(rest[index]) : null,
      }));
      setAttachments((previous) => {
        if (staged.some((attachment) => attachment.kind !== "image")) {
          previous.forEach((attachment) => {
            if (attachment.preview) URL.revokeObjectURL(attachment.preview);
          });
          return staged;
        }
        const previousImages = previous.every((attachment) => attachment.kind === "image") ? previous : [];
        if (previousImages.length === 0) {
          previous.forEach((attachment) => {
            if (attachment.preview) URL.revokeObjectURL(attachment.preview);
          });
        }
        return [...previousImages, ...staged];
      });
      return true;
    } finally {
      if (generation === attachGeneration.current) setPendingCount((count) => Math.max(0, count - 1));
    }
  }, []);

  const clear = useCallback(() => {
    attachGeneration.current++;
    setPendingCount(0);
    setAttachments((previous) => {
      previous.forEach((attachment) => {
        if (attachment.preview) URL.revokeObjectURL(attachment.preview);
      });
      return [];
    });
  }, []);

  const remove = useCallback((index: number) => {
    setAttachments((previous) => {
      const removed = previous[index];
      if (removed?.preview) URL.revokeObjectURL(removed.preview);
      return previous.filter((_, attachmentIndex) => attachmentIndex !== index);
    });
  }, []);

  return { attachments, isStaging: pendingCount > 0, attach, clear, remove };
}
