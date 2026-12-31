import type { TimelineRecord,TimelineDraft } from "../../../shared/support/model/types";
import { deleteRecord, pbFetch, pocketBaseUrl, requirePocketBase } from "./pocketbaseRecords";
import { pocketBaseFailure, pocketBaseFetch, signInProblem } from "./pocketbaseAuth";
import { showAppToast } from "../../../shared/utils/ui/toast";

// ─── Timeline ────────────────────────────────────────────────────────────────

const TIMELINE_COLLECTION = "uamy_timeline";

export interface TimelineImageUpload {
  blob: Blob;
  filename: string;
}

/**
 * How a save changes an event's images: one upload replaces them all, a list
 * of uploads is a new event's images, `remove`/`add` drops saved files by name
 * and appends new ones, `null` clears every image and `undefined` leaves them.
 */
export type TimelineImageChange =
  | TimelineImageUpload | TimelineImageUpload[] | { remove: string[]; add: TimelineImageUpload[] } | null | undefined;

let lastError = "";
/** Why the last create or update failed, in PocketBase's own words. */
export const timelineSaveError = (): string => lastError;
function fail(reason: string): null {
  lastError = reason;
  console.error(`[PB] ${TIMELINE_COLLECTION} save failed: ${reason}`);
  return null;
}

/**
 * The image field is one file name while its Max select is 1 and an array of
 * names above that. The app reads `image` as the first and `images` as all.
 */
export function normalizeTimelineRecord(record: TimelineRecord): TimelineRecord {
  const raw: unknown = record.image;
  const images = (Array.isArray(raw) ? raw : [raw]).filter((name): name is string => typeof name === "string" && name !== "");
  return { ...record, image: images[0] ?? "", images };
}

export async function fetchTimeline(): Promise<TimelineRecord[]> {
  const records = (await pbFetch<TimelineRecord>(TIMELINE_COLLECTION, "sort=date&perPage=500")).map(normalizeTimelineRecord);
  // The collection answers only the owner's account: an anonymous read is an
  // empty 200, not an error, so say why instead of drawing a blank calendar.
  const problem = records.length === 0 ? signInProblem() : "";
  if (problem) showAppToast(`PocketBase returned no calendar events${problem}`, "error", 10000);
  return records;
}

// Files upload as multipart; `null` clears the stored files; `undefined` leaves them
// alone. PocketBase's `image+` appends to a multi-file field and `image-` drops files
// by name. The multipart branch deliberately sets NO Content-Type: plugin-http builds a
// real Request and forwards the browser's generated boundary header, so setting the
// header by hand would strip the boundary and PocketBase would reject the body.
function timelineBody(draft: Partial<TimelineDraft>, image?: TimelineImageChange) {
  const edit = image && !Array.isArray(image) && "add" in image ? image : null;
  const files: TimelineImageUpload[] = edit ? edit.add
    : Array.isArray(image) ? image : image && "blob" in image ? [image] : [];
  if (files.length) {
    const form = new FormData();
    for (const [key, value] of Object.entries(draft)) form.append(key, String(value));
    for (const name of edit?.remove ?? []) form.append("image-", name);
    for (const file of files) form.append(edit ? "image+" : "image", file.blob, file.filename);
    return { body: form as BodyInit, headers: undefined };
  }
  const payload: Record<string, unknown> = { ...draft };
  if (image === null) payload.image = null;
  if (edit?.remove.length) payload["image-"] = edit.remove;
  return {
    body: JSON.stringify(payload),
    headers: { "Content-Type": "application/json" } as Record<string, string>,
  };
}

// PocketBase can ignore unknown fields. Check before a details write so an older
// schema cannot silently discard the caption while saving the rest of the event.
// Returns why the write must not go ahead, or null when it may.
async function timelineDetailsBlocked(draft: Partial<TimelineDraft>): Promise<string | null> {
  if (draft.details === undefined) return null;
  const res = await pocketBaseFetch(
    `${requirePocketBase()}/api/collections/${TIMELINE_COLLECTION}/records?perPage=1&fields=id,details`,
    { method: "GET" },
  );
  if (res.status !== 200) return pocketBaseFailure(res.status, await res.text());
  const data = await res.json() as { items?: Array<{ details?: unknown }> };
  if (!data.items?.length) return `PocketBase returned no calendar events to this desktop${signInProblem()}`;
  return typeof data.items[0].details === "string" ? null : "The calendar collection has no details field yet";
}

function savedTimelineEvent(raw: TimelineRecord, draft: Partial<TimelineDraft>): TimelineRecord | null {
  const record = normalizeTimelineRecord(raw);
  // Multipart serialization changes textarea LF line endings to CRLF. The
  // saved caption is still intact; only substantive text changes fail verification.
  const normalizeLineEndings = (text: string) => text.replace(/\r\n?/g, "\n");
  if (draft.details !== undefined && (typeof record.details !== "string"
    || normalizeLineEndings(record.details) !== normalizeLineEndings(draft.details))) {
    return fail("PocketBase did not keep the additional information");
  }
  return record;
}

export async function createTimelineEvent(
  draft: TimelineDraft,
  image?: TimelineImageChange,
): Promise<TimelineRecord | null> {
  try {
    lastError = "";
    const blocked = await timelineDetailsBlocked(draft);
    if (blocked) return fail(blocked);
    const url = `${requirePocketBase()}/api/collections/${TIMELINE_COLLECTION}/records`;
    const { body, headers } = timelineBody(draft, image);
    const res = await pocketBaseFetch(url, { method: "POST", headers, body });
    if (res.status !== 200 && res.status !== 201) {
      return fail(pocketBaseFailure(res.status, await res.text()));
    }
    return savedTimelineEvent(await res.json() as TimelineRecord, draft);
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
}

export async function updateTimelineEvent(
  id: string,
  patch: Partial<TimelineDraft>,
  image?: TimelineImageChange,
): Promise<TimelineRecord | null> {
  try {
    lastError = "";
    const blocked = await timelineDetailsBlocked(patch);
    if (blocked) return fail(blocked);
    const url = `${requirePocketBase()}/api/collections/${TIMELINE_COLLECTION}/records/${id}`;
    const { body, headers } = timelineBody(patch, image);
    const res = await pocketBaseFetch(url, { method: "PATCH", headers, body });
    if (res.status !== 200) {
      return fail(pocketBaseFailure(res.status, await res.text()));
    }
    return savedTimelineEvent(await res.json() as TimelineRecord, patch);
  } catch (e) {
    return fail(e instanceof Error ? e.message : String(e));
  }
}

export const deleteTimelineEvent = (id: string) => deleteRecord(TIMELINE_COLLECTION, id);

export function timelineImageUrl(rec: Pick<TimelineRecord, "collectionId" | "id" | "image">): string | null {
  const base = pocketBaseUrl();
  return rec.image && base
    ? `${base}/api/files/${rec.collectionId}/${rec.id}/${rec.image}`
    : null;
}
