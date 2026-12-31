/** Package/audit only the original content-free model. Photos never enter this asset. */
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { importBookConfig } from "../layout/book-modules.mjs";
import { compressGlb, glbContentSha256, isMeshoptCompressed, readGlb } from "./meshopt-glb.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const { values } = parseArgs({ options: { check: { type: "boolean", default: false }, source: { type: "string" } } });
const target = join(repo, "src/financial-book/assets/financial-book-v7.glb");
const manifestPath = join(repo, "src/financial-book/assets/financial-book-v7.manifest.json");
const source = resolve(repo, values.source ?? "references/financial-book/blender-v7/financial-book-v7.glb");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const need = (test, message) => { if (!test) throw new Error(message); };
const config = await importBookConfig();
const geometryContract = {
  geometry: config.FINANCIAL_BOOK_GEOMETRY,
  binding: config.FINANCIAL_BOOK_BINDING,
  chapters: config.chapterNavigation().map(({ id, roman, label, tabLabel, startSpread, sheetIndex, tabY, tabHeight }) =>
    ({ id, roman, label, tabLabel, startSpread, sheetIndex, tabY, tabHeight })),
};
const geometryContractSha256 = sha256(JSON.stringify(geometryContract));
const buildSources = [
  "references/financial-book/blender-v2/scripts/make_materials.py",
  "references/financial-book/blender-v7/scripts/build_book.py",
  "references/financial-book/blender-v7/scripts/make_materials.py",
  "scripts/financial-book/layout/write-model-layout.mjs",
];
const buildSourceHashes = Object.fromEntries(await Promise.all(buildSources.map(async path =>
  // Git's Windows checkout can convert LF to CRLF without changing the source.
  [path, sha256((await readFile(join(repo, path), "utf8")).replace(/\r\n/g, "\n"))])));
let bytes;
try { bytes = await readFile(values.check ? target : source); }
catch { throw new Error(`Financial Book V7 model is missing. Restore the tracked runtime asset or run pnpm financial-book:model using the documented installed Blender/Python dependencies.`); }
// The runtime asset is Blender's export with lossless meshopt geometry
// compression. contentSha256 hashes the decoded JSON and buffer views, so the
// check proves the shipped file still decodes to exactly what Blender wrote.
let uncompressedBytes;
if (!values.check) {
  need(!isMeshoptCompressed(readGlb(bytes).json), "Pass Blender's uncompressed export as --source.");
  const exported = bytes; uncompressedBytes = exported.length; bytes = await compressGlb(exported);
  need(await glbContentSha256(bytes) === await glbContentSha256(exported), "Meshopt packaging did not decode back to the Blender export.");
}
need(isMeshoptCompressed(readGlb(bytes).json), "Runtime GLB must use lossless EXT_meshopt_compression.");
const contentSha256 = await glbContentSha256(bytes);
need(bytes.length > 20 && bytes.readUInt32LE(0) === 0x46546c67 && bytes.readUInt32LE(4) === 2 && bytes.readUInt32LE(8) === bytes.length && bytes.readUInt32LE(16) === 0x4e4f534a, "Invalid GLB 2.0 runtime asset.");
const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString("utf8"));
need(bytes.length < 8 * 2 ** 20, "V7 exceeds the 8 MiB physical-model transfer budget.");
const allowedImages = new Set(["leather-normal", "leather-charcoal", "leather-orm", "paper-normal", "paper-ivory"]);
need((json.images ?? []).length === allowedImages.size && json.images.every(image => allowedImages.has(image.name) && !image.uri), "Runtime GLB contains unapproved/external images; only the five original leather/paper PBR maps are allowed.");
need(!(json.buffers ?? []).some(buffer => buffer.uri), "Runtime GLB must be self-contained.");
need(!/pb_auth|password|credential|[A-Za-z]:\\|file:\/\/|\\Users\\|\/home\//i.test(JSON.stringify(json)), "Runtime GLB contains private machine metadata.");
for (const index of config.FINANCIAL_BOOK_BINDING.ringDepths.keys()) {
  const ring = json.nodes.find(node => node.name === `Binder_Ring_${index + 1}`);
  need(ring && Math.abs(ring.extras?.ring_radius - config.FINANCIAL_BOOK_BINDING.ringRadius) < 1e-9 && Math.abs(ring.extras?.depth - config.FINANCIAL_BOOK_BINDING.ringDepths[index]) < 1e-9, "Model binder rings do not match the printed punch-hole configuration.");
}
for (const chapter of config.chapterNavigation()) {
  const tab = json.nodes.find(node => node.name === `Tab_${chapter.id}`);
  need(tab && tab.extras?.start_spread === chapter.startSpread, `Model chapter ${chapter.id} does not match the current physical page allocation.`);
}
const manifest = {
  schemaVersion: 1, prototypeVersion: "v7", asset: "financial-book-v7.glb", bytes: bytes.length,
  sha256: sha256(bytes), contentFree: true, thirdPartyPhotographs: false,
  compression: "EXT_meshopt_compression, lossless (no quantization or filters)",
  uncompressedBytes, contentSha256,
  geometryContractSha256, buildSourceHashes,
  sourceHashNormalization: "UTF-8 with CRLF normalized to LF",
  generatedBy: "Blender 4.5.14 LTS; Python 3.12.8; NumPy 2.2.6; Pillow 12.3.0; meshoptimizer 1.1.1",
  reproduction: "pnpm financial-book:model (installed tool paths documented in references/financial-book/blender-v7/HANDOFF.md)",
};
if (values.check) {
  const saved = JSON.parse(await readFile(manifestPath, "utf8"));
  need(saved.sha256 === manifest.sha256 && saved.bytes === manifest.bytes && saved.contentFree === true && saved.thirdPartyPhotographs === false
    && saved.contentSha256 === contentSha256, "Tracked Financial Book V7 asset/manifest mismatch. Rebuild or restore both tracked files.");
  need(saved.geometryContractSha256 === geometryContractSha256, "Financial Book chapter/geometry configuration changed. Run pnpm financial-book:model before building desktop.");
  need(JSON.stringify(saved.buildSourceHashes) === JSON.stringify(buildSourceHashes), "Financial Book geometry/material build sources changed. Regenerate the V7 runtime asset.");
} else {
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, bytes);
  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}
console.log(JSON.stringify({ checked: values.check, asset: "src/financial-book/assets/financial-book-v7.glb", bytes: manifest.bytes, sha256: manifest.sha256, contentFree: true }));
