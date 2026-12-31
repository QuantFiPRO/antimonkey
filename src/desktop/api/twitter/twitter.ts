import { invoke,convertFileSrc } from "@tauri-apps/api/core";
import { listen,type UnlistenFn } from "@tauri-apps/api/event";
import type { TwitterStatus,TwitterPost,TwitterSyncSummary,TwitterSnapshot,TwitterProgress,TwitterMedia } from "./twitterTypes";

const TWITTER_ACCOUNTS = ["USAC_Bull", "NYSE_UAMY"] as const;
export type TwitterAccount = (typeof TWITTER_ACCOUNTS)[number];
export const DEFAULT_TWITTER_ACCOUNT: TwitterAccount = "USAC_Bull";

export function fetchTwitterStatus(account: TwitterAccount = DEFAULT_TWITTER_ACCOUNT): Promise<TwitterStatus> {
  return invoke<TwitterStatus>("twitter_get_status", { account });
}

export function fetchTwitterPosts(account: TwitterAccount = DEFAULT_TWITTER_ACCOUNT): Promise<TwitterPost[]> {
  return invoke<TwitterPost[]>("twitter_list_posts", { account });
}

/** Kicks off a background sync; progress arrives on the events below. */
export function startTwitterSync(trigger = "manual", account: TwitterAccount = DEFAULT_TWITTER_ACCOUNT): Promise<TwitterStatus> {
  return invoke<TwitterStatus>("twitter_sync", { trigger, account });
}

/** Header refresh: import collector deltas when configured, otherwise fetch
 *  only posts beyond the persisted newest-post cursor. Resolves on completion. */
export function fetchNewTwitterPosts(account: TwitterAccount = DEFAULT_TWITTER_ACCOUNT): Promise<TwitterSyncSummary> {
  return invoke<TwitterSyncSummary>("twitter_fetch_new_posts", { account });
}

/** Stale-data check: the Rust gate starts an incremental sync only when the
 *  last success is old (or the backfill is unfinished) and the last outcome was
 *  not an auth/billing failure. Returns the status when a run was started. */
export function autoSyncTwitter(account: TwitterAccount = DEFAULT_TWITTER_ACCOUNT): Promise<TwitterStatus | null> {
  return invoke<TwitterStatus | null>("twitter_auto_sync", { account });
}

export interface TwitterImportSummary {
  source: string;
  files_seen: number;
  files_imported: number;
  files_skipped: number;
  posts_read: number;
  posts_new: number;
  posts_updated: number;
  media_new: number;
  snapshots_new: number;
  collector_last_run_at: string | null;
  collector_last_outcome: string | null;
  errors: string[];
}

/** Pull the Fedora collector's deltas now. SSH only; never an X call. */
export function importTwitterDeltas(account: TwitterAccount = DEFAULT_TWITTER_ACCOUNT): Promise<TwitterImportSummary> {
  return invoke<TwitterImportSummary>("twitter_import_deltas", { account });
}

export function fetchTwitterSnapshots(account: TwitterAccount = DEFAULT_TWITTER_ACCOUNT): Promise<TwitterSnapshot[]> {
  return invoke<TwitterSnapshot[]>("twitter_list_snapshots", { account });
}

/** One paid lookup for a single post (fresh metrics, or "deleted on X"). */
export function refreshTwitterPost(id: string, account: TwitterAccount = DEFAULT_TWITTER_ACCOUNT): Promise<TwitterPost> {
  return invoke<TwitterPost>("twitter_refresh_post", { id, account });
}

export function openExternal(url: string): Promise<void> {
  return invoke<void>("twitter_open_url", { url });
}

export function onTwitterProgress(cb: (p: TwitterProgress) => void): Promise<UnlistenFn> {
  return listen<TwitterProgress>("twitter:progress", (e) => cb(e.payload));
}

export function onTwitterDone(cb: (s: TwitterSyncSummary) => void): Promise<UnlistenFn> {
  return listen<TwitterSyncSummary>("twitter:done", (e) => cb(e.payload));
}

/** `…/media/ID.jpg` -> `…/media/ID?format=jpg&name=large`; other URLs pass through. */
function photoVariant(url: string, name: "small" | "medium" | "large" | "orig"): string {
  if (!url.includes("pbs.twimg.com/media/") || url.includes("?")) return url;
  const m = /^(.*)\.(jpe?g|png|webp)$/i.exec(url);
  if (!m) return url;
  const ext = m[2].toLowerCase() === "jpeg" ? "jpg" : m[2].toLowerCase();
  return `${m[1]}?format=${ext}&name=${name}`;
}

/** Still image for a media item: local cache first, then the URL X returned. */
export function mediaImageSrc(m: TwitterMedia, cacheDir: string | null | undefined): string | null {
  if (m.cached_file && cacheDir) {
    return convertFileSrc(`${cacheDir.replace(/\\/g, "/").replace(/\/+$/, "")}/${m.cached_file}`);
  }
  return m.url ?? m.preview_image_url ?? null;
}

/** Remote full-size image for the spotlight / detail view (never the cache). */
export function mediaLargeSrc(m: TwitterMedia): string | null {
  if (m.url) return photoVariant(m.url, "large");
  return m.preview_image_url ?? null;
}

/** X profile images come as 48px `_normal`; the analytics header wants the 400px one. */
export function profileImageLarge(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.replace(/_normal(\.[a-z]+)$/i, "_400x400$1");
}

export { type TwitterMedia, type TwitterUrlEntity, type TwitterPost, type TwitterProgress, type TwitterStatus, type TwitterSyncSummary, type TwitterSnapshot } from "./twitterTypes";
