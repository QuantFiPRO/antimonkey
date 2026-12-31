import { createServer } from "node:http";
import { readFile, realpath, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { publicMarketMiddleware } from "./feeds/market/public-market.mjs";
import { notesFeedMiddleware } from "./feeds/notes-feed.mjs";
import { calendarFeedMiddleware } from "./feeds/calendar/calendar-feed.mjs";

const root = await realpath(resolve("dist-public"));
const market = publicMarketMiddleware();
const notes = notesFeedMiddleware();
const calendar = calendarFeedMiddleware();
const contentTypes = { html: "text/html; charset=utf-8", js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8",
  json: "application/json", svg: "image/svg+xml", png: "image/png", ico: "image/x-icon", jpg: "image/jpeg", jpeg: "image/jpeg",
  webp: "image/webp", gif: "image/gif", avif: "image/avif", csv: "text/csv; charset=utf-8", md: "text/plain; charset=utf-8",
  ttf: "font/ttf", woff2: "font/woff2", glb: "model/gltf-binary" };

createServer((req, res) => market(req, res, () => notes(req, res, () => calendar(req, res, () => {
  void (async () => {
    try {
      if (req.method !== "GET" && req.method !== "HEAD") { res.statusCode = 405; res.end(); return; }
      const path = decodeURIComponent((req.url ?? "/").split("?", 1)[0]);
      if (path.startsWith("/api/") || path.includes("\0") || path.includes("\\") || path.split("/").some(part => part.startsWith("."))) throw new Error("Unsupported path");
      const file = await realpath(resolve(root, `.${path === "/" ? "/index.html" : path}`));
      if (!file.startsWith(`${root}${sep}`) || !(await stat(file)).isFile()) throw new Error("Unsupported path");
      const type = contentTypes[file.split(".").pop()];
      if (!type) throw new Error("Unsupported asset");
      res.setHeader("Content-Type", type);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");
      res.end(req.method === "HEAD" ? undefined : await readFile(file));
    } catch { res.statusCode = 404; res.end("Not found"); }
  })();
})))).listen(Number(process.env.PUBLIC_PORT ?? 5174), process.env.PUBLIC_HOST ?? "127.0.0.1", () => {
  console.log(`Antimonkey public server: http://${process.env.PUBLIC_HOST ?? "127.0.0.1"}:${process.env.PUBLIC_PORT ?? 5174}`);
});
