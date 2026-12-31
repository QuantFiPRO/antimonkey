import { liveIo, publicNote, publicNoteFileNames } from "../data/export-public-data.mjs";

const QUERY = "perPage=500&filter=isPublic%3Dtrue&fields=id,title,markdown,file,metadata,isPublic,created,updated";
const mime = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif", svg: "image/svg+xml", csv: "text/csv", md: "text/plain; charset=utf-8" };

/** Read-only, fixed-collection service. The browser never receives the private storage host. */
export function createNotesFeed({ io = liveIo(), now = Date.now } = {}) {
  let cache, at = 0, pending;
  async function snapshot() {
    if (cache && now() - at < 15000) return cache;
    if (pending) return pending;
    pending = io.list("uamy_notes", QUERY).then(items => {
      if (!Array.isArray(items)) throw Error("Invalid notes list");
      const records = items.filter(item => /^[a-z0-9]{15}$/.test(item?.id) && item.isPublic === true && !item.metadata?.deletedAt)
        .sort((a, b) => (a.metadata?.order ?? 0) - (b.metadata?.order ?? 0));
      const allowed = new Map(records.map(record => [record.id, new Set(publicNoteFileNames(record))]));
      const notes = records.map(record => publicNote(record, new Map([...allowed.get(record.id)].map(name => [name, `/api/notes/files/${record.id}/${encodeURIComponent(name)}`]))));
      cache = { notes, allowed }; at = now(); return cache;
    }).finally(() => { pending = undefined; });
    return pending;
  }
  return {
    async list() { return (await snapshot()).notes; },
    async file(id, name) {
      if (!(await snapshot()).allowed.get(id)?.has(name)) return null;
      return io.readFile("uamy_notes", id, name);
    },
  };
}

export function notesFeedMiddleware(service = createNotesFeed()) {
  return (req, res, next) => {
    const path = (req.url ?? "").split("?", 1)[0];
    if (path !== "/api/notes" && !path.startsWith("/api/notes/")) { next(); return; }
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "GET" || (req.url ?? "").includes("?")) { res.statusCode = 405; res.end(); return; }
    void (async () => {
      try {
        res.setHeader("Cache-Control", "no-store");
        if (path === "/api/notes") {
          res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(await service.list())); return;
        }
        const match = /^\/api\/notes\/files\/([a-z0-9]{15})\/([A-Za-z0-9._-]+)$/.exec(path);
        const type = match && mime[match[2].split(".").pop()?.toLowerCase()];
        if (!match || !type) { res.statusCode = 404; res.end(); return; }
        const bytes = await service.file(match[1], match[2]);
        if (!bytes) { res.statusCode = 404; res.end(); return; }
        res.setHeader("Content-Type", type); res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox"); res.end(bytes);
      } catch {
        res.statusCode = 503; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ error: "Notes unavailable" }));
      }
    })();
  };
}

export function notesFeedPlugin() {
  const middleware = notesFeedMiddleware();
  return { name: "antimonkey-notes-feed", configureServer(server) { server.middlewares.use(middleware); }, configurePreviewServer(server) { server.middlewares.use(middleware); } };
}
