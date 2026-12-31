import { readTextFile,readFile,writeTextFile,writeFile,remove,mkdir,exists,BaseDirectory } from "@tauri-apps/plugin-fs";
import { appDataDir } from "@tauri-apps/api/path";
import { convertFileSrc } from "@tauri-apps/api/core";
import type { ContentIdea, ContentAttachment, ContentAttachmentKind } from "../../../../shared/support/model/types";
import { appendMarkdown } from "../../../../shared/utils/features/editorial/content/text/noteText";

export const IMAGES_DIR = "content/images";
export const FILES_DIR = "content/files";
const INDEX_FILE = "content/ideas.json";
const PUBLIC_FILE = "content/public-notes.json";
export const opts = { baseDir: BaseDirectory.AppData };

let appDataPath = "";

const EXT_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
};
const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "gif", "svg", "bmp", "avif", "ico"]);
const ATTACHMENT_PREVIEW_BYTES = 48_000;
const ATTACHMENT_PREVIEW_CHARS = 12_000;

export interface IdeaAttachmentData {
  kind: "image" | ContentAttachmentKind;
  bytes: Uint8Array;
  mime: string;
  name: string;
}

export interface StoredAttachment {
  image?: string;
  attachment?: ContentAttachment;
  path: string;
}

function imageExtension(data: IdeaAttachmentData): string {
  const fromName = data.name.toLowerCase().match(/\.([a-z0-9]{1,8})$/)?.[1];
  return EXT_BY_MIME[data.mime] ?? (fromName && IMAGE_EXTENSIONS.has(fromName) ? fromName : "png");
}

export async function writeAttachment(data: IdeaAttachmentData): Promise<StoredAttachment> {
  if (data.kind === "image") {
    const image = `${crypto.randomUUID()}.${imageExtension(data)}`;
    const path = `${IMAGES_DIR}/${image}`;
    await writeFile(path, data.bytes, opts);
    return { image, path };
  }

  const file = `${crypto.randomUUID()}.${data.kind === "markdown" ? "md" : "csv"}`;
  const path = `${FILES_DIR}/${file}`;
  await writeFile(path, data.bytes, opts);
  const preview = new TextDecoder().decode(data.bytes.subarray(0, ATTACHMENT_PREVIEW_BYTES)).slice(0, ATTACHMENT_PREVIEW_CHARS);
  return {
    attachment: { kind: data.kind, file, name: data.name, mime: data.mime, preview },
    path,
  };
}

export async function ensureDirs(): Promise<void> {
  if (!appDataPath) appDataPath = (await appDataDir()).replace(/[\\/]+$/, "");
  if (!(await exists(IMAGES_DIR, opts))) {
    await mkdir(IMAGES_DIR, { ...opts, recursive: true });
  }
  if (!(await exists(FILES_DIR, opts))) {
    await mkdir(FILES_DIR, { ...opts, recursive: true });
  }
}

export async function saveIndex(ideas: ContentIdea[]): Promise<void> {
  await writeTextFile(INDEX_FILE, JSON.stringify(ideas, null, 2), opts);
  try {
    await publishPublicNotes(ideas);
  } catch (e) {
    console.error("[content] public notes publish FAILED:", e);
  }
}

export async function loadIdeas(): Promise<ContentIdea[]> {
  await ensureDirs();
  if (!(await exists(INDEX_FILE, opts))) return [];
  const raw = await readTextFile(INDEX_FILE, opts);
  // Array order in the file is the canonical display order.
  const parsed = JSON.parse(raw) as ContentIdea[];
  return migrateMarkdownAttachments(parsed);
}

// Markdown used to be stored the way a CSV is: as a file, with the note only holding a
// pointer and a cached preview. That gave one kind of content two storage paths, two
// editors (the note body, which was empty, and a separate "Edit Markdown"), and a
// filename strip on the card. It is note text now.
//
// This converts the old shape on load. It follows the same rule as the orphan sweep:
// the copy goes to disk first, a note whose file cannot be read is left exactly as it
// was, and only files that were successfully inlined are removed. A stranded file is
// cheap; a note whose content was dropped on the floor is not.
export async function migrateMarkdownAttachments(all: ContentIdea[]): Promise<ContentIdea[]> {
  const stale = all.filter((idea) => idea.attachment?.kind === "markdown");
  if (stale.length === 0) return all;

  // capability scope only covers $APPDATA/content/**, so the copy lives inside it
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backup = `content/backup-${stamp}`;
  const migrated = new Map<string, ContentIdea>();
  const spent: string[] = [];

  try {
    await mkdir(backup, { ...opts, recursive: true });
    await writeTextFile(`${backup}/ideas.json`, JSON.stringify(all, null, 2), opts);

    for (const idea of stale) {
      const attachment = idea.attachment;
      if (!attachment) continue;
      let text: string;
      try {
        text = await readTextFile(`${FILES_DIR}/${attachment.file}`, opts);
      } catch (e) {
        console.error("[content] markdown migration SKIPPED (unreadable):", attachment.file, e);
        continue; // leave this note untouched rather than emptying it
      }
      await writeTextFile(`${backup}/${attachment.file}`, text, opts);
      const next: ContentIdea = { ...idea, description: appendMarkdown(idea.description ?? "", text) };
      delete next.attachment;
      migrated.set(idea.id, next);
      spent.push(attachment.file);
    }
  } catch (e) {
    console.error("[content] markdown migration ABORTED:", e);
    return all; // no backup means no conversion
  }

  if (migrated.size === 0) return all;

  const next = all.map((idea) => migrated.get(idea.id) ?? idea);
  try {
    await saveIndex(next);
  } catch (e) {
    console.error("[content] markdown migration index write FAILED:", e);
    return all;
  }
  // only now, with the new index committed and a copy aside, are the originals spare
  for (const file of spent) {
    try {
      await remove(`${FILES_DIR}/${file}`, opts);
    } catch (e) {
      console.error("[content] migrated markdown left behind:", file, e);
    }
  }
  console.info(`[content] inlined ${migrated.size} markdown attachment(s); copy in ${backup}`);
  return next;
}

// The stored array order is the display order, and pinned notes lead it. Array.sort
// is stable, so the manual drag order survives inside each group untouched. Every
// write that can disturb the grouping runs through this.
export function pinnedFirst(list: ContentIdea[]): ContentIdea[] {
  return [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
}

export async function saveOrder(ideas: ContentIdea[]): Promise<void> {
  try {
    await ensureDirs();
    await saveIndex(ideas);
  } catch (e) {
    console.error("[content] order save FAILED:", e);
  }
}

const IMAGE_FILE = /([A-Za-z0-9_-]+\.(?:png|jpe?g|webp|gif|svg|bmp|avif|ico))/gi;

function referencedImageFiles(idea: ContentIdea): string[] {
  const names = new Set(ideaImages(idea));
  for (const match of (idea.description ?? "").matchAll(IMAGE_FILE)) names.add(match[1]);
  return [...names];
}

function mimeForImage(name: string): string {
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "webp") return "image/webp";
  if (ext === "gif") return "image/gif";
  if (ext === "svg") return "image/svg+xml";
  if (ext === "bmp") return "image/bmp";
  return "image/png";
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function imageDataUrl(name: string): Promise<string | null> {
  try {
    const bytes = await readFile(`${IMAGES_DIR}/${name}`, opts);
    return `data:${mimeForImage(name)};base64,${bytesToBase64(bytes)}`;
  } catch (e) {
    console.error("[content] public image skipped:", name, e);
    return null;
  }
}

export async function saveInlineImage(data: IdeaAttachmentData): Promise<string> {
  if (data.kind !== "image") throw new Error("Only images can be inserted into a note.");
  await ensureDirs();
  const stored = await writeAttachment(data);
  if (!stored.image) throw new Error("Could not store the image.");
  return imageSrc({ id: "", text: "", created: "", images: [stored.image] }, stored.image);
}

/** Same projection the web build reads from ideas.json. Kept beside the index
 *  so a save and the next web build describe one store. The web build itself
 *  reads ideas.json, not this file. */
export async function publishPublicNotes(ideas: ContentIdea[]): Promise<void> {
  const notes: ContentIdea[] = [];
  for (const idea of ideas) {
    if (idea.isPublic !== true) continue;
    const images = new Map<string, string>();
    for (const name of referencedImageFiles(idea)) {
      const url = await imageDataUrl(name);
      if (url) images.set(name, url);
    }
    let description = idea.description ?? "";
    description = description.replace(/!\[[^\]]*\]\(([^)]+)\)/g, (full, url: string) => {
      for (const [name, dataUrl] of images) {
        if (url.includes(name)) return full.replace(url, dataUrl);
      }
      if (/asset\.localhost|file:|[A-Za-z]:[\\/]|AppData/i.test(url)) return full.replace(url, "");
      return full;
    });
    const rail = ideaImages(idea).flatMap((name) => {
      const url = images.get(name);
      return url ? [url] : [];
    });
    const note: ContentIdea = { id: idea.id, text: idea.text, created: idea.created, isPublic: true };
    if (description) note.description = description;
    if (idea.updated) note.updated = idea.updated;
    if (idea.pinned) note.pinned = true;
    if (idea.size) note.size = idea.size;
    if (idea.col !== undefined) note.col = idea.col;
    if (rail.length > 0) note.images = rail;
    if (idea.attachment && idea.attachment.kind !== "markdown") {
      note.attachment = {
        kind: idea.attachment.kind,
        file: idea.attachment.name,
        name: idea.attachment.name,
        mime: idea.attachment.mime,
        preview: idea.attachment.preview,
      };
    }
    notes.push(note);
  }
  await writeTextFile(PUBLIC_FILE, JSON.stringify(notes, null, 2), opts);
}

export function ideaImages(idea: ContentIdea): string[] {
  const images = [...(idea.image ? [idea.image] : []), ...(idea.images ?? [])];
  return images.filter((image, index) => images.indexOf(image) === index);
}

function imageSrc(idea: ContentIdea, image = ideaImages(idea)[0]): string {
  if (!image || !appDataPath) return "";
  return convertFileSrc(`${appDataPath}/${IMAGES_DIR}/${image}`);
}
