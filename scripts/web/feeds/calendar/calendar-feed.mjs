import { fileNames, hasCalendarContent, liveIo, publicCalendarEvent, PUBLIC_CALENDAR_EVENT_KEYS } from "../../data/export-public-data.mjs";

const query = `sort=date&perPage=500&fields=${PUBLIC_CALENDAR_EVENT_KEYS.join(",")}`;
const mime = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif", svg: "image/svg+xml" };
const validId = value => typeof value === "string" && /^[a-z0-9]{15}$/.test(value);
const validImage = value => typeof value === "string" && /^[A-Za-z0-9._-]+$/.test(value) && Boolean(mime[value.split(".").pop()?.toLowerCase()]);

/** Fixed, read-only projection; storage identities stay server-side. */
export function createCalendarFeed({ io = liveIo(), now = Date.now } = {}) {
  let cache, at = 0, pending;
  async function snapshot() {
    if (cache && now() - at < 15000) return cache;
    if (pending) return pending;
    pending = io.list("uamy_timeline", query).then(items => {
      if (!Array.isArray(items)) throw Error("Invalid calendar list");
      const records = items.filter(item => validId(item?.id)).map(item => { const first = fileNames(item.image)[0]; return publicCalendarEvent(item, validImage(first) ? first : ""); })
        .filter(hasCalendarContent);
      cache = { records, allowed: new Map(records.filter(item => item.image).map(item => [item.id, item.image])) };
      at = now(); return cache;
    }).finally(() => { pending = undefined; });
    return pending;
  }
  return {
    async list() { return (await snapshot()).records; },
    async file(id, name) {
      if ((await snapshot()).allowed.get(id) !== name) return null;
      return io.readFile("uamy_timeline", id, name);
    },
  };
}

export function calendarFeedMiddleware(service = createCalendarFeed()) {
  return (req, res, next) => {
    const path = (req.url ?? "").split("?", 1)[0];
    if (path !== "/api/calendar" && !path.startsWith("/api/calendar/")) { next(); return; }
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method !== "GET" || (req.url ?? "").includes("?")) { res.statusCode = 405; res.end(); return; }
    void (async () => {
      try {
        res.setHeader("Cache-Control", "no-store");
        if (path === "/api/calendar") {
          res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(await service.list())); return;
        }
        const match = /^\/api\/calendar\/files\/([a-z0-9]{15})\/([A-Za-z0-9._-]+)$/.exec(path);
        const type = match && mime[match[2].split(".").pop()?.toLowerCase()];
        if (!match || !type) { res.statusCode = 404; res.end(); return; }
        const bytes = await service.file(match[1], match[2]);
        if (!bytes) { res.statusCode = 404; res.end(); return; }
        res.setHeader("Content-Type", type); res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox"); res.end(bytes);
      } catch { res.statusCode = 503; res.end("Calendar unavailable"); }
    })();
  };
}

export function calendarFeedPlugin() {
  const middleware = calendarFeedMiddleware();
  return { name: "antimonkey-calendar-feed", configureServer(server) { server.middlewares.use(middleware); }, configurePreviewServer(server) { server.middlewares.use(middleware); } };
}
