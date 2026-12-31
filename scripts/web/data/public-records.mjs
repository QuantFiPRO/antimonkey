import { mapNoteImages,noteImageSources } from "../../../src/shared/support/editing/notes/media/noteMedia.mjs";
import { withSecProvenance } from "./public-sec-disclosures.mjs";

export const PUBLIC_DATA_DIR = "data/public";
export const usable = (record) => record !== null && typeof record === "object" && typeof record.id === "string" && record.id !== "";

/** Exactly the keys each exported record carries. */
export const PUBLIC_TRANSCRIPT_KEYS = ["id", "title", "text", "type", "date", "length", "transcript"];
export const PUBLIC_PROJECT_KEYS = ["id", "project_name", "location", "phase", "status", "percent_complete", "capacity_size", "picture"];
export const PUBLIC_CALENDAR_EVENT_KEYS = ["id", "event", "date", "type", "image", "details", "notes"];
export const PUBLIC_NOTE_KEYS = ["id", "text", "description", "created", "updated", "pinned", "size", "col", "row", "images", "attachment"];

// `fields` makes PocketBase itself withhold everything else, so a private column
// never leaves the server; the constructors below are the second lock.
// `collectionId` is requested only to fetch pictures and is never exported.
export const COLLECTIONS = {
  transcripts: {
    name: "uamy_transcripts",
    query: `sort=-date&perPage=500&fields=${PUBLIC_TRANSCRIPT_KEYS.join(",")}`,
  },
  projects: {
    name: "uamy_projects",
    query: `sort=-percent_complete&perPage=50&fields=collectionId,${PUBLIC_PROJECT_KEYS.join(",")}`,
  },
  calendar: {
    name: "uamy_timeline",
    query: `sort=date&perPage=500&fields=collectionId,${PUBLIC_CALENDAR_EVENT_KEYS.join(",")}`,
  },
  notes: {
    name: "uamy_notes",
    query: "perPage=500&filter=isPublic%3Dtrue&fields=collectionId,id,title,markdown,file,metadata,isPublic,created,updated",
  },
};

export const text = (value) => (typeof value === "string" ? value : "");
const count = (value) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const publicText = value => text(value).replace(/https?:\/\/[a-z0-9.-]+\.ts\.net[^\s)\]<>]*/gi, "[private link]")
  .replace(/(?:file:\/\/|(?<![A-Za-z0-9])[A-Za-z]:[\\/](?!\/)|(?<![A-Za-z0-9:/])\/(?:home|Users|var\/lib)\/)[^\s)\]<>]*/g, "[local path]")
  .replace(/%?\bAPP(?:DATA|CACHE)\b%?(?:[\\/][^\s)\]<>]*)?/gi, "[local path]");

/**
 * A record that verifiably is the company's own SEC exhibit (scripts/web/data/public-sec-disclosures.mjs) leaves
 * with its filing, date and sec.gov link appended; every other record is published exactly as stored.
 */
export function publicTranscript(record) {
  return {
    id: text(record.id),
    title: text(record.title),
    text: text(record.text),
    type: text(record.type),
    date: text(record.date),
    length: count(record.length),
    transcript: withSecProvenance(text(record.id), text(record.transcript)),
  };
}

/** `picture` is the emitted static file name, or "" when there is none. */
export function publicProject(record, picture = "") {
  return {
    id: text(record.id),
    project_name: text(record.project_name),
    location: text(record.location),
    phase: text(record.phase),
    status: text(record.status),
    percent_complete: count(record.percent_complete),
    capacity_size: text(record.capacity_size),
    picture,
  };
}

/** Calendar notes are approved for public display. */
export function publicCalendarEvent(record, image = "") {
  return {
    id: text(record.id),
    event: text(record.event),
    date: text(record.date),
    type: text(record.type),
    image,
    details: text(record.details),
    notes: publicText(record.notes),
  };
}

/** Only explicit public notes are projected; storage identities and private URLs stay server-side. */
export function publicNote(record, assets = new Map()) {
  const meta = record.metadata && typeof record.metadata === "object" ? record.metadata : {};
  const aliases = meta.aliases && typeof meta.aliases === "object" ? meta.aliases : {};
  const nameOf = value => {
    try { return decodeURIComponent(new URL(value).pathname.split("/").pop()); } catch { return value; }
  };
  let description = mapNoteImages(text(record.markdown), url => {
    const name = nameOf(url);
    const src = assets.get(aliases[name] ?? name);
    if (src) return src;
    return /asset:|asset\.localhost|file:|[a-z0-9-]+\.ts\.net|AppData/i.test(url) ? undefined : url;
  });
  description = description.replace(/https?:\/\/[a-z0-9.-]+\.ts\.net[^\s)\]<>]*/gi, "")
    .replace(/(?:file:\/\/|(?<![A-Za-z0-9])[A-Za-z]:[\\/](?!\/)|(?<![A-Za-z0-9:/])\/(?:home|Users|var\/lib)\/)[^\s)\]<>]*/g, "[local path]")
    .replace(/%?\bAPP(?:DATA|CACHE)\b%?(?:[\\/][^\s)\]<>]*)?/gi, "[local path]");
  const images = (Array.isArray(meta.images) ? meta.images : []).flatMap(name => assets.has(name) ? [assets.get(name)] : []);
  const attachment = meta.attachment && assets.has(meta.attachment.file) ? {
    kind: meta.attachment.kind, name: text(meta.attachment.name), mime: text(meta.attachment.mime),
    file: assets.get(meta.attachment.file), preview: text(meta.attachment.preview),
  } : undefined;
  return {
    id: text(record.id), text: text(record.title), description,
    created: text(meta.created) || text(record.created), updated: text(meta.updated),
    pinned: meta.pinned === true,
    size: typeof meta.size === "string" && /^(?:compact|standard|wide|tall|\d{1,2}x\d{1,3})$/.test(meta.size) ? meta.size : "standard",
    col: Number.isFinite(meta.col) ? Math.max(1, Math.min(12, meta.col)) : undefined,
    row: Number.isFinite(meta.row) ? Math.max(1, meta.row) : undefined,
    images, ...(attachment ? { attachment } : {}),
  };
}

export async function withNoteFiles(items, readFile, files) {
  const notes = [];
  for (const record of items.filter(item => usable(item) && item.isPublic === true && !item.metadata?.deletedAt)
    .sort((a, b) => count(a.metadata?.order) - count(b.metadata?.order))) {
    const assets = new Map();
    for (const name of publicNoteFileNames(record)) {
      if (!imageTypeOf(name) && !/\.(csv|md)$/i.test(name)) continue;
      const bytes = typeof record.collectionId === "string" ? await readFile(record.collectionId, record.id, name) : null;
      if (!bytes) continue;
      const path = `${PUBLIC_DATA_DIR}/files/notes/${record.id}/${safeFileName(name)}`;
      files.set(path, bytes); assets.set(name, `/${path}`);
    }
    notes.push(publicNote(record, assets));
  }
  return notes;
}

export function publicNoteFileNames(record) {
  const referenced = new Set(Array.isArray(record.metadata?.images) ? record.metadata.images : []);
  if (record.metadata?.attachment?.file) referenced.add(record.metadata.attachment.file);
  for (const source of noteImageSources(text(record.markdown))) {
    let name;
    try { name = decodeURIComponent(new URL(source).pathname.split("/").pop()); } catch { name = source; }
    referenced.add(record.metadata?.aliases?.[name] ?? name);
  }
  return (Array.isArray(record.file) ? record.file : []).filter(name => typeof name === "string" && /^[A-Za-z0-9._-]+$/.test(name)
    && (imageTypeOf(name) || /\.(csv|md)$/i.test(name)) && referenced.has(name));
}

/** A file name that any static host serves with the right type. */
/**
 * A PocketBase file field's names: one string while the field holds a single
 * file, an array once its Max select is above 1. Blank names are dropped.
 */
export function fileNames(value) {
  const names = Array.isArray(value) ? value : [value];
  return names.filter((name) => typeof name === "string" && name.trim() !== "");
}

export function safeFileName(name) {
  const cleaned = String(name).replace(/[^A-Za-z0-9._-]+/g, "_");
  return cleaned.replace(/\.(jfif|jpe)$/i, ".jpg");
}

export function imageTypeOf(name) {
  const ext = name.toLowerCase().split(".").pop();
  return { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", avif: "image/avif", svg: "image/svg+xml" }[ext] ?? null;
}
