import { readFileSync, readdirSync } from "node:fs";
import { dirname,relative,resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
text,
safeFileName,
imageTypeOf,
usable,
PUBLIC_DATA_DIR,
COLLECTIONS,
publicTranscript,
publicProject,
publicCalendarEvent,
withNoteFiles,
fileNames,
} from "./public-records.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SEED_PATH = resolve(HERE, "../../../src/shared/data/market/uamyChartSeed.json");
/** The committed public snapshot (refresh-bundled-data.mjs). Desktop serves it too. */
export const BUNDLED_PUBLIC_DIR = resolve(HERE, "../../../public", PUBLIC_DATA_DIR);

export { PUBLIC_DATA_DIR };

/** A dated event can consist of a title or an image. */
export const hasCalendarContent = (record) => text(record.date).trim() !== "" && (text(record.event).trim() !== "" || fileNames(record.image).length > 0);

/**
 * Builds public records from a list, downloading the picture of each record that
 * has one through `readFile(collectionId, id, name)`. A picture is copied only
 * for a record that is exported, under `files/<kind>/<id>/`, so the path carries
 * no PocketBase collection id. A picture that cannot be read is dropped so the
 * page never shows a broken image. `accept` filters records out before anything
 * is fetched for them.
 */
async function withPictures(items, kind, pictureField, build, readFile, files, accept = () => true) {
  const out = [];
  for (const item of items.filter((record) => usable(record) && accept(record))) {
    let picture = "";
    const name = fileNames(item[pictureField])[0] ?? "";
    if (name) {
      const safe = safeFileName(name);
      const bytes = imageTypeOf(safe) && typeof item.collectionId === "string" ? await readFile(item.collectionId, item.id, name) : null;
      if (bytes) {
        files.set(`${PUBLIC_DATA_DIR}/files/${kind}/${item.id}/${safe}`, bytes);
        picture = safe;
      }
    }
    out.push(build(item, picture));
  }
  return out;
}

/** Lists a deploy must never publish empty. Notes may be none: unpublishing them all has to go live. */
const NEVER_EMPTY = ["transcripts", "projects", "calendar"];

/**
 * Everything the public pages read, as `{ "data/public/x.json": string | Buffer }`.
 * With `requireLive` (a deploy), an unreadable list, or an empty one that must
 * have records, throws instead of publishing.
 * `io` is injected so the projection is testable without a network:
 *   list(collectionName, query) -> record[]   (throws when unreachable)
 *   readFile(collectionId, id, name) -> Buffer | null
 *   readSeed() -> string
 */
export async function buildPublicData(io, log = console, { requireLive = false } = {}) {
  const files = new Map();
  const lists = {};
  for (const [key, { name, query }] of Object.entries(COLLECTIONS)) {
    try {
      const items = await io.list(name, query);
      if (!Array.isArray(items)) throw new Error("not a record list");
      lists[key] = items;
    } catch (error) {
      const reason = `${name} is unavailable (${error instanceof Error ? error.message : error})`;
      if (requireLive) throw new Error(`[public-data] ${reason}; refusing to build a deploy without it.`);
      log.warn(`[public-data] WARNING: ${reason}; publishing an EMPTY ${key} list. No fallback data is used.`);
      lists[key] = [];
    }
    if (requireLive && NEVER_EMPTY.includes(key) && lists[key].length === 0) {
      throw new Error(`[public-data] ${name} returned no records; refusing to build a deploy with an empty ${key} list.`);
    }
  }

  const transcripts = lists.transcripts.filter(usable).map(publicTranscript);
  const projects = await withPictures(lists.projects, "projects", "picture", (item, picture) => publicProject(item, picture), io.readFile, files);
  const calendar = (await withPictures(lists.calendar, "calendar", "image", (item, image) => publicCalendarEvent(item, image), io.readFile, files, hasCalendarContent))
    .filter(hasCalendarContent);
  const notes = await withNoteFiles(lists.notes, io.readFile, files);

  files.set(`${PUBLIC_DATA_DIR}/transcripts.json`, JSON.stringify(transcripts));
  files.set(`${PUBLIC_DATA_DIR}/projects.json`, JSON.stringify(projects));
  files.set(`${PUBLIC_DATA_DIR}/calendar.json`, JSON.stringify(calendar));
  files.set(`${PUBLIC_DATA_DIR}/notes.json`, JSON.stringify(notes));
  files.set(`${PUBLIC_DATA_DIR}/chart.json`, io.readSeed());
  log.log(
    `[public-data] ${transcripts.length} transcripts, ${projects.length} projects, ${calendar.length} calendar events, ${notes.length} notes, ` +
      `${[...files.keys()].filter((path) => path.includes("/files/")).length} pictures`,
  );
  return files;
}

/** The configured PocketBase (ANTIMONKEY_PB_URL), or null when none is set. */
export const configuredPbUrl = () => process.env.ANTIMONKEY_PB_URL?.trim().replace(/\/+$/, "") || null;

/** The real sources: your PocketBase over HTTP, and the committed Yahoo chart seed. */
export function liveIo(pbUrl = configuredPbUrl()) {
  const timeout = () => AbortSignal.timeout(60_000);
  return {
    async list(collection, query) {
      if (!pbUrl) throw new Error("ANTIMONKEY_PB_URL is not set");
      const items = []; let page = 1, pages = 1;
      do {
        const res = await fetch(`${pbUrl}/api/collections/${collection}/records?${query}&page=${page}`, { signal: timeout() });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (!Array.isArray(json.items)) throw new Error("response has no record list");
        items.push(...json.items); pages = json.totalPages || 1;
      } while (++page <= pages);
      return items;
    },
    async readFile(collectionId, id, name) {
      if (!pbUrl) return null;
      try {
        const res = await fetch(`${pbUrl}/api/files/${collectionId}/${id}/${encodeURIComponent(name)}`, { signal: timeout() });
        return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
      } catch {
        return null;
      }
    },
    readSeed: () => readFileSync(SEED_PATH, "utf8"),
  };
}

/** The committed snapshot as the same `{ "data/public/x": body }` map, with a fresh chart. */
export function bundledPublicData(dir = BUNDLED_PUBLIC_DIR, readSeed = () => readFileSync(SEED_PATH, "utf8")) {
  const files = new Map();
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const path = `${PUBLIC_DATA_DIR}/${relative(dir, resolve(entry.parentPath, entry.name)).replaceAll("\\", "/")}`;
    files.set(path, path.endsWith(".json") ? readFileSync(resolve(entry.parentPath, entry.name), "utf8") : readFileSync(resolve(entry.parentPath, entry.name)));
  }
  files.set(`${PUBLIC_DATA_DIR}/chart.json`, readSeed());
  return files;
}

let cached;
/**
 * One snapshot per build or dev-server run: live from ANTIMONKEY_PB_URL when it
 * is set, otherwise the committed snapshot, so a fresh clone builds a full site.
 * `pnpm deploy:web` sets ANTIMONKEY_REQUIRE_LIVE_DATA=1, which forbids both that
 * fallback and missing data, so a deploy never replaces the site with less.
 */
export function loadPublicData(log = console) {
  const requireLive = process.env.ANTIMONKEY_REQUIRE_LIVE_DATA === "1";
  if (!cached && !configuredPbUrl()) {
    if (requireLive) return Promise.reject(new Error("[public-data] ANTIMONKEY_PB_URL is not set; refusing to build a deploy from the committed snapshot."));
    log.log("[public-data] ANTIMONKEY_PB_URL is not set; using the bundled snapshot in public/data/public.");
  }
  cached ??= configuredPbUrl() ? buildPublicData(liveIo(), log, { requireLive }) : Promise.resolve(bundledPublicData());
  return cached;
}

export { fileNames } from "./public-records.mjs";
export { PUBLIC_TRANSCRIPT_KEYS, PUBLIC_PROJECT_KEYS, PUBLIC_CALENDAR_EVENT_KEYS, PUBLIC_NOTE_KEYS, publicTranscript, publicProject, publicCalendarEvent, publicNote, publicNoteFileNames, safeFileName } from "./public-records.mjs";
