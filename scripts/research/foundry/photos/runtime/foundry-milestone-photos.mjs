/**
 * Foundry milestone photographs: `virtual:foundry-milestone-photos` maps a photo id
 * (src/foundry/ui/status/milestones/milestonePhotos.ts) to a bundled URL.
 *
 * Both builds (desktop and public) resolve the same map, from the committed allowlist in
 * foundry-milestone-approved-photos.mjs: each listed derivative under src/foundry/milestone-photos/
 * is checked against its SHA-256 and imported with `?url`, so Vite serves it in dev and emits it
 * as a hashed, cacheable asset in the build. A file that is missing, altered or not on the
 * allowlist fails the build rather than silently dropping a milestone image. Nothing under
 * references/ is read at build time, so a clean checkout builds identically anywhere.
 *
 * `optimizeMilestonePhoto` is the one-off Pillow downscale that scripts/research/foundry/photos/prepare/foundry-milestone-photos-prepare.mjs
 * uses to make those committed derivatives from the full-size originals.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { FOUNDRY_MILESTONE_ASSET_PREFIX, FOUNDRY_MILESTONE_PHOTO_DIR, approvedMilestonePhotos } from "../manifest/foundry-milestone-approved-photos.mjs";

export { FOUNDRY_MILESTONE_ASSET_PREFIX };
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../../..");
const run = promisify(execFile);

export const FOUNDRY_MILESTONE_PHOTO_MODULE = "virtual:foundry-milestone-photos";
const RESOLVED_ID = `\0${FOUNDRY_MILESTONE_PHOTO_MODULE}`;
/** A long edge of 720 px covers the 156 px photo column at any device pixel ratio, with room for its zoom. */
export const FOUNDRY_MILESTONE_PHOTO_SETTINGS = Object.freeze({ edge: 720, quality: 82 });

const PHOTO_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const JPEG_SIGNATURE = Buffer.from("ffd8ff", "hex");
const RESIZE = [
  "import os, sys",
  "from PIL import Image, ImageOps",
  "source, target, edge, quality = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])",
  "image = Image.open(source)",
  "image.load()",
  "image = ImageOps.exif_transpose(image).convert('RGB')",
  "image.thumbnail((edge, edge), Image.Resampling.LANCZOS)",
  "image.save(target + '.part', 'JPEG', quality=quality, progressive=True, optimize=True)",
  "os.replace(target + '.part', target)",
].join("\n");

/**
 * Pillow downscale into `target` (a progressive JPEG with no metadata). Run isolated (`-I`) from the
 * repository root with the paths as arguments: the originals are untrusted downloads.
 */
export async function optimizeMilestonePhoto({ source, target, edge, quality, python = "python" }) {
  await run(python, ["-I", "-c", RESIZE, source, target, String(edge), String(quality)], { cwd: root, windowsHide: true });
}

/** The bytes of one allowlisted photograph, or an error that names exactly what is wrong with it. */
export async function readApprovedPhoto({ repoRoot = root, photoId, entry, dir = FOUNDRY_MILESTONE_PHOTO_DIR }) {
  if (!PHOTO_ID.test(photoId)) throw new Error(`Invalid Foundry milestone photo id: ${photoId}`);
  if (entry.file !== `${FOUNDRY_MILESTONE_ASSET_PREFIX}${photoId}.jpg`) throw new Error(`Foundry milestone photo ${photoId} must be named ${FOUNDRY_MILESTONE_ASSET_PREFIX}${photoId}.jpg.`);
  const folder = `${resolve(repoRoot, dir)}${sep}`;
  const file = resolve(folder, entry.file);
  if (!file.startsWith(folder)) throw new Error(`Foundry milestone photo ${photoId} must resolve beneath ${dir}/.`);
  let bytes;
  try { bytes = await readFile(file); } catch { throw new Error(`Approved Foundry milestone photo ${photoId} is missing: ${dir}/${entry.file}`); }
  if (!bytes.subarray(0, 3).equals(JPEG_SIGNATURE)) throw new Error(`Approved Foundry milestone photo ${photoId} is not a JPEG.`);
  if (createHash("sha256").update(bytes).digest("hex") !== entry.sha256) throw new Error(`Approved Foundry milestone photo ${photoId} does not match its allowlisted SHA-256.`);
  return { file, bytes };
}

export function foundryMilestonePhotosPlugin({ repoRoot = root, approved = approvedMilestonePhotos, dir = FOUNDRY_MILESTONE_PHOTO_DIR } = {}) {
  return {
    name: "antimonkey-foundry-milestone-photos",
    resolveId(id) { return id === FOUNDRY_MILESTONE_PHOTO_MODULE ? RESOLVED_ID : null; },
    async load(id) {
      if (id !== RESOLVED_ID) return null;
      const imports = [], entries = [];
      for (const [photoId, entry] of Object.entries(approved)) {
        const { file } = await readApprovedPhoto({ repoRoot, photoId, entry, dir });
        this.addWatchFile?.(file);
        imports.push(`import photo${imports.length} from ${JSON.stringify(`${file.replace(/\\/g, "/")}?url`)};`);
        entries.push(`${JSON.stringify(photoId)}: photo${entries.length}`);
      }
      return `${imports.join("\n")}${imports.length ? "\n" : ""}export default Object.freeze({ ${entries.join(", ")} });\n`;
    },
  };
}
