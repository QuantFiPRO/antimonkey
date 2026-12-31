/** Private desktop-only assets. Local photographs are optional and never committed. */
import { readFile, access, mkdir, stat } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { basename, dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { importBookConfig } from "../layout/book-modules.mjs";
import { financialBookAnalystCoverCache, financialBookAnalystCoverDpi, financialBookAnalystReportPaths, financialBookLetterArtworkPaths, financialBookPhotoCache, financialBookPrivateArtworkPaths } from "./photos/private-artwork.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const MODULE_ID = "virtual:financial-book-assets";
const RESOLVED_ID = `\0${MODULE_ID}`;
const run = promisify(execFile);

const mimeOf = file => /\.png$/i.test(file) ? "image/png" : /\.(?:jpe?g|jfif)$/i.test(file) ? "image/jpeg" : null;
async function optionalBytes(file) {
  try { return await readFile(file); }
  catch (error) { if (error.code === "ENOENT") return null; throw error; }
}
const modified = async file => { try { return (await stat(file)).mtimeMs; } catch { return -1; } };

/**
 * First page of a supplied analyst report as a JPEG, rendered with poppler's
 * pdftoppm into the ignored cover cache. Missing tools or files leave the
 * report's printed metadata card in place of the cover.
 */
async function analystCover(repoRoot, id, pdfPath) {
  const pdf = resolve(repoRoot, pdfPath);
  if (await modified(pdf) < 0) return null;
  const cacheDir = resolve(repoRoot, financialBookAnalystCoverCache);
  // The cover is the analyst page's centrepiece: rendered near its printed size, compressed.
  const name = `${id}-r${financialBookAnalystCoverDpi}`;
  const cover = join(cacheDir, `${name}.jpg`);
  if (await modified(cover) < await modified(pdf)) {
    try {
      await mkdir(cacheDir, { recursive: true });
      await run("pdftoppm", ["-f", "1", "-l", "1", "-r", String(financialBookAnalystCoverDpi), "-jpeg", "-jpegopt", "quality=82,progressive=y,optimize=y", "-singlefile", pdf, join(cacheDir, name)], { windowsHide: true });
    } catch { return null; }
  }
  return optionalBytes(cover);
}

/**
 * A private photograph downscaled for the bundle: a long edge of 2,600 pixels
 * still exceeds the 2,048-texel page raster, and a progressive JPEG replaces
 * multi-megabyte originals and PNGs. Pillow does the work when it is installed;
 * otherwise, or if the image cannot be decoded, the original bytes are used.
 */
const PHOTO_EDGE = 2600;
const RESIZE = [
  "import sys",
  "from PIL import Image",
  "image = Image.open(sys.argv[1])",
  "image.load()",
  "image = image.convert('RGB')",
  "image.thumbnail((int(sys.argv[3]), int(sys.argv[3])))",
  "image.save(sys.argv[2], 'JPEG', quality=86, progressive=True, optimize=True)",
].join("\n");
async function optimizedPhoto(repoRoot, file) {
  const info = await stat(file).catch(() => null);
  if (!info) return null;
  const cacheDir = resolve(repoRoot, financialBookPhotoCache);
  const cached = join(cacheDir, `${basename(file).replace(/[^\w.-]/g, "_")}-${info.size}-${Math.round(info.mtimeMs)}-e${PHOTO_EDGE}.jpg`);
  const hit = await optionalBytes(cached);
  if (hit) return hit;
  try {
    await mkdir(cacheDir, { recursive: true });
    await run("python", ["-I", "-c", RESIZE, file, cached, String(PHOTO_EDGE)], { windowsHide: true });
    const bytes = await optionalBytes(cached);
    // Keep whichever is smaller; a small original is already fine.
    return bytes && bytes.length < info.size ? bytes : null;
  } catch { return null; }
}

export function financialBookRuntimeAssetsPlugin({ repoRoot = root, includeLocalArtwork = true, artworkPaths = financialBookPrivateArtworkPaths, letterArtworkPaths = financialBookLetterArtworkPaths, analystReportPaths = financialBookAnalystReportPaths } = {}) {
  let building = false;
  const devArtwork = new Map();
  return {
    name: "antimonkey-desktop-financial-book-assets",
    configResolved(config) {
      if (config.mode === "public") throw new Error("Financial Book assets belong exclusively to the private desktop graph.");
      building = config.command === "build";
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const artwork = devArtwork.get((req.url ?? "").split("?", 1)[0]);
        if (!artwork) { next(); return; }
        res.setHeader("Content-Type", artwork.mime);
        res.setHeader("Cache-Control", "no-cache");
        res.end(artwork.bytes);
      });
    },
    resolveId(id) { return id === MODULE_ID ? RESOLVED_ID : null; },
    async load(id) {
      if (id !== RESOLVED_ID) return null;
      const urls = [];
      // Rollup emits real files in production; desktop dev serves the same
      // optimized bytes through a private, content-addressed route. No image
      // bytes are parsed as JavaScript and nothing is copied to public/.
      const asset = (bytes, mime) => {
        const name = `financial-book-${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.${mime === "image/png" ? "png" : "jpg"}`;
        let expression;
        if (building) {
          const reference = this.emitFile({ type: "asset", name, source: bytes });
          expression = `import.meta.ROLLUP_FILE_URL_${reference}`;
        } else {
          const url = `/@financial-book-artwork/${name}`;
          devArtwork.set(url, { bytes, mime });
          expression = JSON.stringify(url);
        }
        const index = urls.push(expression) - 1;
        return `__BOOK_ARTWORK_URL_${index}__`;
      };
      const serialize = value => JSON.stringify(value).replace(/"__BOOK_ARTWORK_URL_(\d+)__"/g, (_, index) => urls[Number(index)]);
      const modelPath = join(repoRoot, "src/financial-book/assets/financial-book-v7.glb");
      try { await access(modelPath); }
      catch { throw new Error("Tracked Financial Book V7 GLB is missing. Restore it or run pnpm financial-book:model."); }
      // The official lockup — red peaks, white USAC, US ANTIMONY — on black.
      const logo = await readFile(join(repoRoot, "public/brand/usac-lockup.jpg"));
      this.addWatchFile?.(join(repoRoot, "public/brand/usac-lockup.jpg"));
      this.addWatchFile?.(join(repoRoot, "src/financial-book/edition/state/config.ts"));
      const config = await importBookConfig(repoRoot);
      const photographs = {};
      let coverPhotograph = null;
      const letterPath = join(repoRoot, "src/financial-book/private/shareholderLetterFullText.ts");
      let letterImport = "", letterExport = "", letterArtwork = "";
      if (includeLocalArtwork) {
        try {
          await access(letterPath);
          this.addWatchFile?.(letterPath);
          letterImport = `import { privateShareholderLetterPages } from ${JSON.stringify(letterPath.replace(/\\/g, "/"))};\n`;
          letterExport = ", letterPages: privateShareholderLetterPages";
        } catch (error) { if (error.code !== "ENOENT") throw error; }
        // The letter's own letterhead and signature, as the supplied PDF prints them.
        for (const [name, path] of Object.entries(letterArtworkPaths)) {
          const file = resolve(repoRoot, path);
          this.addWatchFile?.(file);
          const bytes = await optionalBytes(file);
          if (bytes && mimeOf(file)) letterArtwork += `, ${name}DataUri: ${serialize(asset(bytes, mimeOf(file)))}`;
        }
      }
      this.addWatchFile?.(join(repoRoot, "scripts/financial-book/assets/photos/private-artwork.mjs"));
      const pageIds = new Set(config.FINANCIAL_BOOK_SPREADS.flatMap(spread => [spread.leftPageId, spread.rightPageId]));
      for (const image of includeLocalArtwork ? config.FINANCIAL_BOOK_IMAGES : []) {
        if (!pageIds.has(image.assignment) && image.assignment !== "front-cover") continue;
        const referencePath = artworkPaths[image.id];
        if (!referencePath) throw new Error(`Missing private artwork path for ${image.id}.`);
        const file = resolve(repoRoot, referencePath);
        if (!file.startsWith(`${resolve(repoRoot, "references")}${process.platform === "win32" ? "\\" : "/"}`)) throw new Error("Private book photographs must resolve beneath references/.");
        this.addWatchFile?.(file);
        const original = await optionalBytes(file);
        if (!original) continue;
        if (!mimeOf(file)) throw new Error(`Unsupported local photograph format for ${image.id}.`);
        const optimized = await optimizedPhoto(repoRoot, file);
        const bytes = optimized ?? original, mime = optimized ? "image/jpeg" : mimeOf(file);
        const source = { imageId: image.id, dataUri: asset(bytes, mime), ...(image.requiredCrop ? { requiredCrop: image.requiredCrop } : {}), ...(image.compositionCrop ? { compositionCrop: image.compositionCrop } : {}), ...(image.gamma ? { gamma: image.gamma } : {}) };
        if (image.assignment === "front-cover") coverPhotograph = source;
        else photographs[image.assignment] = source;
      }
      const analystCovers = {};
      for (const [reportId, path] of includeLocalArtwork ? Object.entries(analystReportPaths) : []) {
        this.addWatchFile?.(resolve(repoRoot, path));
        const bytes = await analystCover(repoRoot, reportId, path);
        if (bytes) analystCovers[reportId] = asset(bytes, "image/jpeg");
      }
      return `${letterImport}import modelUrl from ${JSON.stringify(`${modelPath.replace(/\\/g, "/")}?url`)};\nexport default { modelUrl, logoDataUri: ${serialize(asset(logo, "image/jpeg"))}${letterArtwork}, photographs: ${serialize(photographs)}, coverPhotograph: ${serialize(coverPhotograph)}, analystCovers: ${serialize(analystCovers)}${letterExport} };\n`;
    },
  };
}
