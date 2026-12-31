/** Geometry export has no dependency on page rasters, local photos or financial rows. */
import { writeFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { importBookConfig } from "./book-modules.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const config = await importBookConfig();
const output = join(repo, "references/financial-book/blender-v7/textures/model-layout.json");
await mkdir(dirname(output), { recursive: true });
await writeFile(output, `${JSON.stringify({
  schemaVersion: 1, prototypeVersion: "v7", geometry: config.FINANCIAL_BOOK_GEOMETRY, binding: config.FINANCIAL_BOOK_BINDING,
  chapters: config.chapterNavigation(), spreads: config.FINANCIAL_BOOK_SPREADS,
}, null, 2)}\n`);
console.log("Wrote V7 physical geometry, binder and chapter layout; no photographs or financial pixels required.");
