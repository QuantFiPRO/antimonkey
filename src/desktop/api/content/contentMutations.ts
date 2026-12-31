import { remove } from "@tauri-apps/plugin-fs";
import type { ContentIdea,ContentIdeaSize } from "../../../shared/support/model/types";
import { DEFAULT_SPAN,formatSpan,parseSpan } from "../../../shared/utils/features/editorial/content/text/contentSpans";
import { contentBoardLayout,placeContentCard,withBoardPositions } from "../../../shared/utils/features/editorial/content/board/contentBoard";
import {
IMAGES_DIR,
opts,
FILES_DIR,
ideaImages,
ensureDirs,
pinnedFirst,
saveIndex,
writeAttachment,
type IdeaAttachmentData,
type StoredAttachment,
} from "./storage/contentStorage";

export type { IdeaAttachmentData } from "./storage/contentStorage";

export interface IdeaPatch {
  text: string;
  description: string;
  // undefined = keep current attachment, null = remove it, data = replace it
  attachment?: IdeaAttachmentData | null;
  // Image edits preserve named existing files and append freshly staged images.
  // Supplying this replaces a document attachment, if one exists.
  images?: {
    keep: string[];
    add: IdeaAttachmentData[];
  };
  /** true persists the flag, false clears it, omitted leaves it alone. */
  isPublic?: boolean;
}

async function removeStoredFiles(idea: ContentIdea): Promise<void> {
  for (const image of ideaImages(idea)) {
    await remove(`${IMAGES_DIR}/${image}`, opts).catch((e) => console.error("[content] image remove FAILED:", e));
  }
  if (idea.attachment) {
    await remove(`${FILES_DIR}/${idea.attachment.file}`, opts).catch((e) => console.error("[content] file remove FAILED:", e));
  }
}

export async function createIdea(
  all: ContentIdea[],
  text: string,
  description: string,
  attachment?: IdeaAttachmentData | IdeaAttachmentData[],
): Promise<ContentIdea[] | null> {
  const stagedPaths: string[] = [];
  try {
    await ensureDirs();
    const id = crypto.randomUUID();
    const idea: ContentIdea = { id, text, created: new Date().toISOString() };
    if (description) idea.description = description;
    const attachments = attachment ? (Array.isArray(attachment) ? attachment : [attachment]) : [];
    if (attachments.some((item) => item.kind !== "image") && (attachments.length !== 1 || attachments[0].kind === "image")) {
      throw new Error("A note can contain multiple images or one document attachment.");
    }
    if (attachments.length > 0) {
      const storedAttachments: StoredAttachment[] = [];
      for (const item of attachments) {
        const stored = await writeAttachment(item);
        storedAttachments.push(stored);
        stagedPaths.push(stored.path);
      }
      const images = storedAttachments.flatMap((stored) => stored.image ? [stored.image] : []);
      if (images.length > 0) idea.images = images;
      const document = storedAttachments.find((stored) => stored.attachment)?.attachment;
      if (document) idea.attachment = document;
    }
    const next = pinnedFirst(all.some((item) => item.row != null)
      ? placeContentCard([idea, ...all], idea.id, { row: 1, col: 1 })
      : [idea, ...all]);
    await saveIndex(next);
    return next;
  } catch (e) {
    await Promise.all(stagedPaths.map((path) => remove(path, opts).catch(() => {})));
    console.error("[content] create FAILED:", e);
    return null;
  }
}

export async function updateIdea(all: ContentIdea[], id: string, patch: IdeaPatch): Promise<ContentIdea[] | null> {
  const stagedPaths: string[] = [];
  try {
    const prev = all.find((i) => i.id === id);
    if (!prev) return null;
    const updated: ContentIdea = { ...prev, text: patch.text, updated: new Date().toISOString() };
    if (patch.description) updated.description = patch.description;
    else delete updated.description;
    if (patch.isPublic === true) updated.isPublic = true;
    else if (patch.isPublic === false) delete updated.isPublic;
    if (patch.images !== undefined) {
      await ensureDirs();
      const previousImages = ideaImages(prev);
      const previousImageSet = new Set(previousImages);
      const keptImages = patch.images.keep.filter((image, index, list) => previousImageSet.has(image) && list.indexOf(image) === index);
      if (patch.images.add.some((item) => item.kind !== "image")) {
        throw new Error("Only image attachments can be appended to an image note.");
      }
      const addedImages: string[] = [];
      for (const item of patch.images.add) {
        const stored = await writeAttachment(item);
        stagedPaths.push(stored.path);
        if (stored.image) addedImages.push(stored.image);
      }
      const images = [...keptImages, ...addedImages];
      delete updated.image;
      delete updated.attachment;
      if (images.length > 0) updated.images = images;
      else delete updated.images;
    } else if (patch.attachment !== undefined) {
      await ensureDirs();
      delete updated.image;
      delete updated.images;
      delete updated.attachment;
      if (patch.attachment) {
        // Fresh filenames also prevent stale webview caches when an image is replaced.
        const stored = await writeAttachment(patch.attachment);
        stagedPaths.push(stored.path);
        if (stored.image) updated.images = [stored.image];
        if (stored.attachment) updated.attachment = stored.attachment;
      }
    }
    const next = all.map((i) => (i.id === id ? updated : i));
    await saveIndex(next);
    if (patch.images !== undefined) {
      const keep = new Set(patch.images.keep);
      const removals: Promise<void>[] = [];
      for (const image of ideaImages(prev)) {
        if (!keep.has(image)) removals.push(
          remove(`${IMAGES_DIR}/${image}`, opts).catch((e) => console.error("[content] image remove FAILED:", e)),
        );
      }
      await Promise.all(removals);
      if (prev.attachment) {
        await remove(`${FILES_DIR}/${prev.attachment.file}`, opts).catch((e) => console.error("[content] file remove FAILED:", e));
      }
    } else if (patch.attachment !== undefined) {
      await removeStoredFiles(prev);
    }
    return next;
  } catch (e) {
    await Promise.all(stagedPaths.map((path) => remove(path, opts).catch(() => {})));
    console.error("[content] update FAILED:", e);
    return null;
  }
}

// Undo: the files were never removed, so re-inserting the record is the whole restore.
export async function restoreIdea(all: ContentIdea[], idea: ContentIdea, index: number): Promise<ContentIdea[] | null> {
  try {
    if (all.some((i) => i.id === idea.id)) return all;
    const next = [...all];
    next.splice(Math.max(0, Math.min(index, next.length)), 0, idea);
    // the slot it came from may now sit inside the other pin group
    const restored = idea.row == null ? pinnedFirst(next) : withBoardPositions(pinnedFirst(next), idea.id);
    await saveIndex(restored);
    return restored;
  } catch (e) {
    console.error("[content] restore FAILED:", e);
    return null;
  }
}

export async function setPinned(all: ContentIdea[], id: string, pinned: boolean): Promise<ContentIdea[] | null> {
  try {
    const target = all.find((i) => i.id === id);
    if (!target) return null;
    const updated: ContentIdea = { ...target };
    if (pinned) updated.pinned = true;
    else delete updated.pinned;
    // Pinning floats the note to the front of its group; keep the stored array in
    // display order so drag-to-reorder and the pin float never fight each other.
    const rest = all.filter((i) => i.id !== id);
    const reordered = pinned
      ? [updated, ...rest]
      : [...rest.filter((i) => i.pinned), updated, ...rest.filter((i) => !i.pinned)];
    const layout = contentBoardLayout(all);
    let firstNormalRow = 1;
    for (const idea of rest) {
      if (idea.pinned) firstNormalRow = Math.max(firstNormalRow, layout.get(idea.id)!.row + parseSpan(idea.size).rows);
    }
    const next = all.some((idea) => idea.row != null)
      ? placeContentCard(reordered, id, { row: pinned ? 1 : firstNormalRow, col: 1 })
      : reordered;
    await saveIndex(next);
    return next;
  } catch (e) {
    console.error("[content] pin FAILED:", e);
    return null;
  }
}

// Cards carry a "<cols>x<rows>" span on the twelve-track board. Keeping the default
// span implicit means legacy notes — and notes dragged back to it — stay unmarked.
export async function setIdeaSize(
  all: ContentIdea[],
  id: string,
  size: ContentIdeaSize,
): Promise<ContentIdea[] | null> {
  try {
    const target = all.find((idea) => idea.id === id);
    if (!target) return null;
    const updated: ContentIdea = { ...target, updated: new Date().toISOString() };
    if (size === "standard" || size === formatSpan(DEFAULT_SPAN)) delete updated.size;
    else updated.size = size;
    const position = contentBoardLayout(all).get(id)!;
    const placed = placeContentCard(all, id, position, size);
    const next = placed.map((idea) => idea.id === id ? { ...updated, row: idea.row, col: idea.col } : idea);
    await saveIndex(next);
    return next;
  } catch (e) {
    console.error("[content] size FAILED:", e);
    return null;
  }
}
