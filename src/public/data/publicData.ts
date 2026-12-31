/**
 * The public-safe shapes of the three record lists the web build publishes
 * (Calendar, Transcripts, Projects), and the only way the web provider turns
 * them into page records.
 *
 * scripts/web/data/export-public-data.mjs writes exactly these keys, built field by field
 * from an allowlist. They are deliberately NOT the desktop record shapes in
 * ../types: nothing here names a PocketBase administrative field (collection id
 * or name, created, updated), or a file path. Calendar notes are public.
 * A test holds the script's key lists equal to the ones below.
 *
 * The shared page UI still reads the `PageData` contract's record types, so the
 * mappers fill the fields the public build withholds with empty values. They copy
 * only the keys below, so a stray field in a static file never reaches a page.
 */
import type { ProjectRecord, TimelineRecord, TranscriptRecord } from "../../shared/support/model/types";

export interface PublicCalendarEvent {
  id: string;
  event: string;
  /** PocketBase date: "YYYY-MM-DD HH:mm:ss.SSSZ". */
  date: string;
  type: string;
  /** Emitted static file name under files/calendar/<id>/, or "". */
  image: string;
  /** Public context/source text, shown only after opening the day. */
  details: string;
  notes: string;
}

export interface PublicTranscript {
  id: string;
  title: string;
  /** The one-line description shown on the card. */
  text: string;
  type: string;
  date: string;
  /** Word count. */
  length: number;
  /** The transcript body (HTML) the Transcripts page renders. */
  transcript: string;
}

export interface PublicProject {
  id: string;
  project_name: string;
  location: string;
  phase: string;
  status: string;
  percent_complete: number;
  capacity_size: string;
  /** Emitted static file name under files/projects/<id>/, or "". */
  picture: string;
}

/** `true` per key: adding or removing a key of the interface is a type error here. */
type KeyMap<T> = { [K in keyof T]-?: true };

const CALENDAR_EVENT_KEYS: KeyMap<PublicCalendarEvent> = { id: true, event: true, date: true, type: true, image: true, details: true, notes: true };
const TRANSCRIPT_KEYS: KeyMap<PublicTranscript> = { id: true, title: true, text: true, type: true, date: true, length: true, transcript: true };
const PROJECT_KEYS: KeyMap<PublicProject> = {
  id: true,
  project_name: true,
  location: true,
  phase: true,
  status: true,
  percent_complete: true,
  capacity_size: true,
  picture: true,
};

export const PUBLIC_CALENDAR_EVENT_KEYS = Object.keys(CALENDAR_EVENT_KEYS) as ReadonlyArray<keyof PublicCalendarEvent>;
export const PUBLIC_TRANSCRIPT_KEYS = Object.keys(TRANSCRIPT_KEYS) as ReadonlyArray<keyof PublicTranscript>;
export const PUBLIC_PROJECT_KEYS = Object.keys(PROJECT_KEYS) as ReadonlyArray<keyof PublicProject>;

const text = (value: unknown): string => (typeof value === "string" ? value : "");
const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);
const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object";

/** Reads a static list; anything but an array of objects with an id is empty. */
function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => isRecord(item) && text(item.id) !== "") : [];
}

export function publicCalendarEvents(value: unknown): PublicCalendarEvent[] {
  return records(value).map((r) => ({ id: text(r.id), event: text(r.event), date: text(r.date), type: text(r.type), image: text(r.image), details: text(r.details), notes: text(r.notes) }));
}

export function publicTranscripts(value: unknown): PublicTranscript[] {
  return records(value).map((r) => ({
    id: text(r.id),
    title: text(r.title),
    text: text(r.text),
    type: text(r.type),
    date: text(r.date),
    length: count(r.length),
    transcript: text(r.transcript),
  }));
}

export function publicProjects(value: unknown): PublicProject[] {
  return records(value).map((r) => ({
    id: text(r.id),
    project_name: text(r.project_name),
    location: text(r.location),
    phase: text(r.phase),
    status: text(r.status),
    percent_complete: count(r.percent_complete),
    capacity_size: text(r.capacity_size),
    picture: text(r.picture),
  }));
}

/** The page record for a public event: PocketBase ids and stamps are empty. */
export const toTimelineRecord = (event: PublicCalendarEvent): TimelineRecord => ({
  ...event,
  collectionId: "",
  created: "",
  updated: "",
});

export const toTranscriptRecord = (transcript: PublicTranscript): TranscriptRecord => ({
  ...transcript,
  datetime: "",
  created: "",
  updated: "",
});

export const toProjectRecord = (project: PublicProject): ProjectRecord => ({
  ...project,
  collectionId: "",
  collectionName: "",
  target_completion: "",
  created: "",
  updated: "",
});
