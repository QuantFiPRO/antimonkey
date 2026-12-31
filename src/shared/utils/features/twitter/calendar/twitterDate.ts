// Pure helpers for the Twitter calendar. Posts carry UTC `created_at` stamps;
// the calendar buckets them by the LOCAL day they were published, which is the
// day the user remembers posting on. Everything here is testable without Tauri.
import type { TwitterPost, TwitterUrlEntity } from "../../../../../desktop/api/twitter/twitter";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** "2026-09-01T02:30:00.000Z" -> local "YYYY-MM-DD"; invalid input -> "". */
export function localDateKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "8:42 PM" in local time; "" for invalid input. */
export function localTimeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/** "Sep 1, 2026, 8:42 PM" for the detail view. */
export function localDateTimeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

/** Sync-status stamp: time only when it happened today, otherwise date + time. */
export function syncTimeLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return sameDay ? time : `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })} ${time}`;
}

/** Seconds -> "45m", "31h", "2d 4h" (collector staleness). */
export function ageLabel(secs: number | null | undefined): string {
  if (secs === null || secs === undefined || !Number.isFinite(secs) || secs < 0) return "";
  const h = Math.floor(secs / 3600);
  if (h < 1) return `${Math.max(1, Math.floor(secs / 60))}m`;
  if (h < 48) return `${h}h`;
  const d = Math.floor(h / 24);
  const rem = h - d * 24;
  return rem > 0 ? `${d}d ${rem}h` : `${d}d`;
}

/** Unix seconds -> "9:03 PM" (rate-limit reset stamps). */
export function epochTimeLabel(epochSecs: number): string {
  return new Date(epochSecs * 1000).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export interface MonthRef {
  year: number;
  /** 0-indexed, like Date#getMonth. */
  month: number;
}

/** Earliest key's month through the current month; the current month alone when
 *  there are no keys. Never ends before the latest key either. */
export function monthRange(dateKeys: string[], now: Date = new Date()): { start: MonthRef; end: MonthRef } {
  const current: MonthRef = { year: now.getFullYear(), month: now.getMonth() };
  let start: MonthRef | null = null;
  let end: MonthRef = current;
  for (const key of dateKeys) {
    const m = /^(\d{4})-(\d{2})/.exec(key);
    if (!m) continue;
    const ref = { year: Number(m[1]), month: Number(m[2]) - 1 };
    if (!start || ref.year < start.year || (ref.year === start.year && ref.month < start.month)) start = ref;
    if (ref.year > end.year || (ref.year === end.year && ref.month > end.month)) end = ref;
  }
  return { start: start ?? current, end };
}

export type PostKind = "article" | "video" | "gif" | "photo" | "link" | "quote" | "text";

export function postKind(post: Pick<TwitterPost, "post_type" | "media" | "link_url" | "link_image_url">): PostKind {
  if (post.post_type === "article") return "article";
  const media = post.media ?? [];
  if (media.some((m) => m.type === "video")) return "video";
  if (media.some((m) => m.type === "animated_gif")) return "gif";
  if (media.some((m) => m.type === "photo" || m.url)) return "photo";
  if (post.post_type === "quote") return "quote";
  if (post.link_url) return "link";
  return "text";
}

const TCO = /https?:\/\/t\.co\/[A-Za-z0-9]+/g;

export type TextSegment = { kind: "text"; text: string } | { kind: "link"; href: string; label: string };

/** Splits post text into plain runs and links. Media t.co links (the ones X
 *  appends for attached photos/videos) are dropped; other t.co links resolve to
 *  their expanded URL and show the display URL. */
export function textSegments(text: string, entities: { urls?: TwitterUrlEntity[] } | null | undefined): TextSegment[] {
  const byUrl = new Map<string, TwitterUrlEntity>();
  for (const u of entities?.urls ?? []) byUrl.set(u.url, u);
  const out: TextSegment[] = [];
  let last = 0;
  for (const m of text.matchAll(TCO)) {
    const idx = m.index ?? 0;
    const ent = byUrl.get(m[0]);
    const before = text.slice(last, idx);
    if (ent?.media_key) {
      // Drop the media link and the whitespace that led to it.
      out.push({ kind: "text", text: before.replace(/\s+$/, "") });
    } else {
      out.push({ kind: "text", text: before });
      const href = ent?.unwound_url ?? ent?.expanded_url ?? m[0];
      out.push({ kind: "link", href, label: ent?.display_url ?? href.replace(/^https?:\/\//, "") });
    }
    last = idx + m[0].length;
  }
  out.push({ kind: "text", text: text.slice(last) });
  return out.filter((s) => s.kind === "link" || s.text.length > 0);
}

/** The text a post should display: the long-form body when X sent one. */
export function displayText(post: Pick<TwitterPost, "text" | "full_text">): string {
  return (post.full_text && post.full_text.trim()) || post.text;
}

/** Plain-text preview for calendar cells: links resolved, media links dropped. */
export function previewText(post: Pick<TwitterPost, "text" | "full_text" | "entities">): string {
  return textSegments(displayText(post), post.entities)
    .map((s) => (s.kind === "text" ? s.text : s.label))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}

export function formatCount(n: number | undefined | null): string {
  if (n === undefined || n === null) return "";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`;
  return String(n);
}
