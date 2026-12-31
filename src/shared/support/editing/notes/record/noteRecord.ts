import type { ContentAttachment, ContentIdea } from "../../../model/types";
import { mapNoteImages } from "../media/noteMedia.mjs";

export interface NoteMetadata {
  version: 1;
  sourceId: string;
  created: string;
  updated?: string;
  order: number;
  pinned?: boolean;
  size?: ContentIdea["size"];
  col?: number;
  row?: number;
  images: string[];
  attachment?: ContentAttachment;
  aliases?: Record<string, string>;
  deletedAt?: string;
}

export interface NoteRecord {
  id: string;
  title: string;
  markdown: string;
  editor: string;
  isPublic: boolean;
  file: string[];
  metadata: NoteMetadata | null;
  created: string;
  updated: string;
}

/** JSON objects may be returned in a different key order by PocketBase. */
export function sameNoteValue(left: unknown, right: unknown): boolean {
  const sorted = (value: unknown): unknown => Array.isArray(value) ? value.map(sorted)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, v]) => [key, sorted(v)])) : value;
  return JSON.stringify(sorted(left)) === JSON.stringify(sorted(right));
}

export function noteFileName(value: string): string {
  try { return decodeURIComponent(new URL(value).pathname.split("/").pop() ?? ""); }
  catch { return value; }
}

export function noteImages(idea: ContentIdea): string[] {
  return [...new Set([...(idea.image ? [idea.image] : []), ...(idea.images ?? [])])];
}

export function noteMetadata(idea: ContentIdea, order: number, aliases: Record<string, string> = {}): NoteMetadata {
  return {
    version: 1, sourceId: idea.id, created: idea.created, order,
    ...(idea.updated ? { updated: idea.updated } : {}),
    ...(idea.pinned ? { pinned: true } : {}),
    ...(idea.size ? { size: idea.size } : {}),
    ...(idea.col != null ? { col: idea.col } : {}),
    ...(idea.row != null ? { row: idea.row } : {}),
    images: noteImages(idea).map(value => aliases[noteFileName(value)] ?? noteFileName(value)),
    ...(idea.attachment ? { attachment: { ...idea.attachment, file: aliases[noteFileName(idea.attachment.file)] ?? noteFileName(idea.attachment.file) } } : {}),
    ...(Object.keys(aliases).length ? { aliases } : {}),
  };
}

/** Stable migration IDs make retries resumable without creating duplicate notes. */
export function noteRecordId(sourceId: string): string {
  const id = sourceId.replace(/-/g, "").toLowerCase().slice(0, 15);
  if (!/^[a-z0-9]{15}$/.test(id)) throw new Error("Invalid note identity");
  return id;
}

export function rewriteNoteImages(markdown: string, aliases: Record<string, string>, srcFor: (name: string) => string): string {
  return mapNoteImages(markdown, (url) => {
    const name = noteFileName(url);
    const stored = aliases[name];
    return stored ? srcFor(stored) : url;
  });
}

export function ideaFromNote(record: NoteRecord, srcFor: (name: string) => string): ContentIdea {
  const meta = record.metadata;
  const files = Array.isArray(record.file) ? record.file : [];
  const images = meta?.images ?? files.filter(name => /\.(png|jpe?g|gif|webp|avif|svg)$/i.test(name));
  const aliases = Object.fromEntries(files.map(name => [name, name]));
  Object.assign(aliases, meta?.aliases ?? {});
  const availableFiles = new Set(files);
  const imageSources: string[] = [];
  for (const name of images) {
    if (availableFiles.has(name)) imageSources.push(srcFor(name));
  }
  return {
    id: meta?.sourceId || record.id, text: record.title || "", created: meta?.created || record.created,
    description: rewriteNoteImages(record.markdown || "", aliases, srcFor),
    isPublic: record.isPublic === true,
    ...(meta?.updated ? { updated: meta.updated } : {}),
    ...(meta?.pinned ? { pinned: true } : {}),
    ...(meta?.size ? { size: meta.size } : {}),
    ...(meta?.col != null ? { col: meta.col } : {}),
    ...(meta?.row != null ? { row: meta.row } : {}),
    ...(images.length ? { images: imageSources } : {}),
    ...(meta?.attachment ? { attachment: { ...meta.attachment, file: srcFor(meta.attachment.file) } } : {}),
  };
}
