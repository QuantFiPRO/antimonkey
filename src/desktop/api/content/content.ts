import { pocketBaseFetch } from "../pocketbase/pocketbaseAuth";
import { readFile, BaseDirectory } from "@tauri-apps/plugin-fs";
import type { ContentIdea, ContentIdeaSize } from "../../../shared/support/model/types";
import { requirePocketBase } from "../pocketbase/pocketbase";
import { saveInlineImage } from "./storage/contentLocal";
import type { IdeaAttachmentData, IdeaPatch } from "./storage/contentLocal";
import { notesHtml } from "../notes/notesHtml";
import { ideaFromNote, noteFileName, noteImages, noteMetadata, noteRecordId, rewriteNoteImages, sameNoteValue, type NoteRecord } from "../../../shared/support/editing/notes/record/noteRecord";
import { contentBoardLayout, placeContentCard } from "../../../shared/utils/features/editorial/content/board/contentBoard";
import { DEFAULT_SPAN, formatSpan, parseSpan } from "../../../shared/utils/features/editorial/content/text/contentSpans";
import { noteImageSources } from "../../../shared/support/editing/notes/media/noteMedia.mjs";

export { saveInlineImage };
export type { IdeaAttachmentData, IdeaPatch };
export const ideaImages = noteImages;
function uploadCopy(data: IdeaAttachmentData): IdeaAttachmentData {
  const extension = data.kind === "image" ? data.name.match(/\.([a-z0-9]{1,6})$/i)?.[1] ?? "png" : data.kind === "csv" ? "csv" : "md";
  return { ...data, name: `${crypto.randomUUID()}.${extension}` };
}
const COLLECTION = "uamy_notes";
const records = new Map<string, NoteRecord>();
const endpoint = () => `${requirePocketBase()}/api/collections/${COLLECTION}/records`;
const fileUrl = (id: string, name: string) => `${requirePocketBase()}/api/files/${COLLECTION}/${id}/${encodeURIComponent(name)}`;

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await pocketBaseFetch(url, init);
  if (!response.ok) {
    throw new Error(`Notes could not be saved or loaded (PocketBase ${response.status}).`);
  }
  return response.status === 204 ? undefined as T : await response.json() as T;
}

function remember(record: NoteRecord): ContentIdea {
  const idea = ideaFromNote(record, name => fileUrl(record.id, name));
  records.set(idea.id, record);
  return idea;
}

export async function loadIdeas(): Promise<ContentIdea[]> {
  const all: NoteRecord[] = [];
  let page = 1;
  let pages = 1;
  do {
    const data = await request<{ items: NoteRecord[]; totalPages: number }>(`${endpoint()}?perPage=200&page=${page}&sort=created`);
    if (!Array.isArray(data.items)) throw new Error("PocketBase returned an invalid Notes list.");
    all.push(...data.items);
    pages = data.totalPages;
  } while (++page <= pages);
  records.clear();
  const ideas: ContentIdea[] = [];
  for (const record of all.sort((a, b) => (a.metadata?.order ?? 0) - (b.metadata?.order ?? 0))) {
    const idea = remember(record);
    if (!record.metadata?.deletedAt) ideas.push(idea);
  }
  return ideas;
}

export function pinnedFirst(list: ContentIdea[]): ContentIdea[] {
  return [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
}

function checked(record: NoteRecord, title: string, markdown: string, isPublic: boolean, metadata: unknown): void {
  if (record.title !== title || record.markdown !== markdown || record.isPublic !== isPublic
    || !sameNoteValue(record.metadata, metadata)) {
    // PocketBase can silently ignore unknown fields. Never report a partial save as success.
    throw new Error("PocketBase did not preserve all note fields. Keep your draft and check the uamy_notes schema.");
  }
}

async function saveNote(idea: ContentIdea, order: number, uploads: IdeaAttachmentData[] = []): Promise<ContentIdea> {
  const previous = records.get(idea.id);
  const id = previous?.id ?? noteRecordId(idea.id);
  const aliases = { ...(previous?.metadata?.aliases ?? {}) };
  for (const name of previous?.file ?? []) aliases[name] = name;
  const staged = [...uploads];
  // Inline images are staged locally by the rich editor, then uploaded with the note.
  for (const source of noteImageSources(idea.description ?? "")) {
    const name = noteFileName(source);
    if (!aliases[name] && !staged.some(item => item.name === name)
      && /^(?:asset:|https?:\/\/asset\.localhost)/i.test(source) && /^[a-z0-9_.-]+$/i.test(name)) {
      const bytes = await readFile(`content/images/${name}`, { baseDir: BaseDirectory.AppData });
      staged.push({ kind: "image", bytes, name, mime: /\.jpe?g$/i.test(name) ? "image/jpeg" : "image/png" });
    }
  }
  const metadata = noteMetadata(idea, order, aliases);
  const markdown = rewriteNoteImages(idea.description ?? "", aliases, name => fileUrl(id, name));
  const payload = { title: idea.text, markdown, editor: notesHtml(idea.text, markdown), isPublic: idea.isPublic === true, metadata };
  let body: BodyInit;
  let headers: Record<string, string> | undefined;
  if (staged.length) {
    const form = new FormData();
    if (!previous) form.append("id", id);
    for (const [key, value] of Object.entries(payload)) form.append(key, typeof value === "object" ? JSON.stringify(value) : String(value));
    for (const upload of staged) form.append(previous ? "file+" : "file", new Blob([new Uint8Array(upload.bytes)], { type: upload.mime }), upload.name);
    body = form;
  } else {
    body = JSON.stringify({ ...payload, ...(!previous ? { id } : {}) });
    headers = { "Content-Type": "application/json" };
  }
  let saved = await request<NoteRecord>(previous ? `${endpoint()}/${id}` : endpoint(), { method: previous ? "PATCH" : "POST", body, headers });
  checked(saved, payload.title, payload.markdown, payload.isPublic, metadata);
  // File fields receive server-generated names; confirm every uploaded file before linking it.
  if (staged.length) {
    if ((previous?.file ?? []).some(name => !saved.file.includes(name))) throw new Error("PocketBase did not retain the original attachments.");
    const added = saved.file.filter(name => !(previous?.file ?? []).includes(name));
    if (added.length !== staged.length) throw new Error("PocketBase did not preserve every attachment. The original files are still local.");
    staged.forEach((upload, index) => { aliases[upload.name] = added[index]; });
    const finalMetadata = noteMetadata(idea, order, aliases);
    const finalMarkdown = rewriteNoteImages(idea.description ?? "", aliases, name => fileUrl(id, name));
    saved = await request<NoteRecord>(`${endpoint()}/${id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ metadata: finalMetadata, markdown: finalMarkdown, editor: notesHtml(idea.text, finalMarkdown) }),
    });
    checked(saved, idea.text, finalMarkdown, idea.isPublic === true, finalMetadata);
  }
  return remember(saved);
}

export async function saveOrder(ideas: ContentIdea[]): Promise<void> {
  for (const [index, idea] of ideas.entries()) {
    const record = records.get(idea.id);
    if (!record) throw new Error("Reload Notes before rearranging.");
    const metadata = { ...record.metadata!, order: index, col: idea.col, row: idea.row, pinned: idea.pinned, size: idea.size };
    // Omitted optional values must also clear the saved pin/size/position.
    const normalized = JSON.parse(JSON.stringify(metadata));
    if (sameNoteValue(normalized, record.metadata)) continue;
    const saved = await request<NoteRecord>(`${endpoint()}/${record.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ metadata: normalized }) });
    if (!sameNoteValue(saved.metadata, normalized)) throw new Error("PocketBase did not confirm the saved note layout.");
    remember(saved);
  }
}

export async function createIdea(all: ContentIdea[], text: string, description: string, attachment?: IdeaAttachmentData | IdeaAttachmentData[], isPublic = false): Promise<ContentIdea[]> {
  const originals = attachment ? Array.isArray(attachment) ? attachment : [attachment] : [];
  const uploads = originals.map(uploadCopy);
  const idea: ContentIdea = { id: crypto.randomUUID(), text, description, created: new Date().toISOString(), isPublic };
  const images = uploads.filter(item => item.kind === "image");
  if (images.length !== uploads.length && uploads.length !== 1) throw new Error("Use multiple images or one document attachment.");
  if (images.length) idea.images = images.map(item => item.name);
  const document = uploads.find(item => item.kind !== "image");
  if (document) idea.attachment = { kind: document.kind as "csv" | "markdown", file: document.name, name: originals[0].name, mime: document.mime, preview: new TextDecoder().decode(document.bytes.subarray(0, 48_000)) };
  const saved = await saveNote(idea, 0, uploads);
  const next = pinnedFirst(all.some(item => item.row != null) ? placeContentCard([saved, ...all], saved.id, { row: 1, col: 1 }) : [saved, ...all]);
  await saveOrder(next);
  return next;
}

export async function updateIdea(all: ContentIdea[], id: string, patch: IdeaPatch): Promise<ContentIdea[] | null> {
  const previous = all.find(item => item.id === id);
  if (!previous) return null;
  const idea = { ...previous, text: patch.text, description: patch.description, updated: new Date().toISOString(), isPublic: patch.isPublic ?? previous.isPublic };
  let uploads: IdeaAttachmentData[] = [];
  if (patch.images) {
    uploads = patch.images.add.map(uploadCopy);
    idea.images = [...patch.images.keep, ...uploads.map(item => item.name)];
    delete idea.image; delete idea.attachment;
  } else if (patch.attachment !== undefined) {
    delete idea.image; delete idea.images; delete idea.attachment;
    if (patch.attachment) {
      uploads = [uploadCopy(patch.attachment)];
      if (patch.attachment.kind === "image") idea.images = [uploads[0].name];
      else idea.attachment = { kind: patch.attachment.kind, file: uploads[0].name, name: patch.attachment.name, mime: patch.attachment.mime, preview: new TextDecoder().decode(patch.attachment.bytes.subarray(0, 48_000)) };
    }
  }
  const saved = await saveNote(idea, all.findIndex(item => item.id === id), uploads);
  return all.map(item => item.id === id ? saved : item);
}

export async function deleteIdea(all: ContentIdea[], id: string, keepFiles = false): Promise<ContentIdea[]> {
  const record = records.get(id);
  if (!record) throw new Error("Reload Notes before deleting.");
  if (keepFiles) {
    const metadata = { ...record.metadata, deletedAt: new Date().toISOString() };
    const saved = await request<NoteRecord>(`${endpoint()}/${record.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ metadata, isPublic: false }) });
    if (!saved.metadata?.deletedAt || saved.isPublic) throw new Error("PocketBase did not confirm deletion.");
    records.set(id, saved);
  } else {
    await request(`${endpoint()}/${record.id}`, { method: "DELETE" }); records.delete(id);
  }
  return all.filter(item => item.id !== id);
}

export async function purgeIdeaFiles(idea: ContentIdea): Promise<void> {
  const record = records.get(idea.id);
  if (!record?.metadata?.deletedAt) return;
  await request(`${endpoint()}/${record.id}`, { method: "DELETE" }); records.delete(idea.id);
}

export async function restoreIdea(all: ContentIdea[], idea: ContentIdea, index: number): Promise<ContentIdea[]> {
  const saved = await saveNote(idea, index);
  const next = [...all]; next.splice(Math.max(0, Math.min(index, next.length)), 0, saved);
  await saveOrder(next); return next;
}

export async function setPinned(all: ContentIdea[], id: string, pinned: boolean): Promise<ContentIdea[]> {
  const idea = all.find(item => item.id === id);
  if (!idea) return all;
  const rest = all.filter(item => item.id !== id);
  const updated = { ...idea, pinned };
  const next = pinned ? [updated, ...rest] : [...rest.filter(item => item.pinned), updated, ...rest.filter(item => !item.pinned)];
  const layout = contentBoardLayout(all);
  let firstNormalRow = 1;
  for (const item of rest) {
    if (item.pinned) firstNormalRow = Math.max(firstNormalRow, layout.get(item.id)!.row + parseSpan(item.size).rows);
  }
  const placed = all.some(item => item.row != null) ? placeContentCard(next, id, { row: pinned ? 1 : firstNormalRow, col: 1 }) : next;
  await saveOrder(placed); return placed;
}

export async function setIdeaSize(all: ContentIdea[], id: string, size: ContentIdeaSize): Promise<ContentIdea[]> {
  const position = contentBoardLayout(all).get(id);
  if (!position) return all;
  const next = placeContentCard(all, id, position, size).map(item => item.id === id && (size === "standard" || size === formatSpan(DEFAULT_SPAN)) ? { ...item, size: undefined } : item);
  await saveOrder(next); return next;
}

// Cloud attachments are retained until the note's undo window expires; never sweep the legacy backup.
export async function sweepOrphanFiles(): Promise<void> {}
export function imageSrc(_idea: ContentIdea, image = noteImages(_idea)[0]): string { return image ?? ""; }
export async function readAttachmentText(idea: ContentIdea): Promise<string> {
  if (!idea.attachment) return "";
  const response = await pocketBaseFetch(idea.attachment.file);
  if (!response.ok) throw new Error("Could not read the note attachment.");
  return response.text();
}
