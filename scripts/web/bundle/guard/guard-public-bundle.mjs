import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import { createHash } from "node:crypto";
import { PUBLIC_CALENDAR_EVENT_KEYS, PUBLIC_PROJECT_KEYS, PUBLIC_TRANSCRIPT_KEYS, PUBLIC_NOTE_KEYS } from "../../data/export-public-data.mjs";
import { hasPrivatePath } from "./public-path-guard.mjs";
import { FORBIDDEN_OUTPUT } from "./public-text-rules.mjs";
import { foundryMilestonePhotoPaths } from "../../../research/foundry/photos/manifest/foundry-milestone-photo-paths.mjs";
import { approvedMilestonePhotos } from "../../../research/foundry/photos/manifest/foundry-milestone-approved-photos.mjs";
import { isVerifiedSecDisclosure, SEC_LETTER_FIXTURE, verifiedSecLetterText } from "../../data/public-sec-disclosures.mjs";

const outputDir = resolve(process.argv[2] ?? "dist-public");
const publicPhotoManifest = JSON.parse(readFileSync(resolve("src/assets/photographs/manifest.json"), "utf8"));
if (publicPhotoManifest.authorization !== "project-owner-public-redistribution") throw new Error("Public photographs require recorded owner authorization.");
const approvedPublicPhotos = publicPhotoManifest.photographs;
function approvedPublicPhotoAsset(name) {
  return Object.keys(approvedPublicPhotos).find(id => new RegExp(`^assets/public-photo-${id}-[\\w-]{6,}\\.jpg$`).test(name)) ?? null;
}

/** The approved photo id an emitted `assets/foundry-milestone-<id>-<hash>.jpg` names, or null. */
function approvedMilestoneAsset(name) {
  return Object.keys(approvedMilestonePhotos).find(photoId => new RegExp(`^assets/foundry-milestone-${photoId}-[\\w-]{6,}\\.jpg$`).test(name)) ?? null;
}
// Unapproved local photographs: the full-size originals of the approved ones (by recorded digest, so a clean
// checkout still knows them) and every other picture kept loose in the Foundry and facility reference folders.
// None may be emitted, whatever it is called. The Blender, video and film folders beneath them are not scanned.
const PRIVATE_PHOTO_FOLDERS = ["references/thompson-falls", "references/thompson-falls/milestone-photos", "references/other-facilities"];
const PRIVATE_PHOTO_FILE = /\.(?:jpe?g|jfif|png|webp|heic|avif|gif)$/i;
const privateMilestoneDigests = new Set([
  ...Object.values(approvedMilestonePhotos).map(photo => photo.originalSha256),
  ...Object.values(foundryMilestonePhotoPaths).map(path => resolve(path)),
  ...PRIVATE_PHOTO_FOLDERS.flatMap(folder => existsSync(resolve(folder))
    ? readdirSync(resolve(folder)).filter(name => PRIVATE_PHOTO_FILE.test(name)).map(name => resolve(folder, name)) : []),
].map(item => (/^[0-9a-f]{64}$/.test(item) ? item : existsSync(item) && statSync(item).isFile() ? createHash("sha256").update(readFileSync(item)).digest("hex") : null)).filter(Boolean));

const TEXT_EXTENSIONS = new Set([".css", ".html", ".js", ".json", ".map", ".svg", ".txt"]);

function extensionOf(path) {
  const match = /(?:\.[^.\\/]+)$/.exec(path);
  return match?.[0].toLowerCase() ?? "";
}

function walk(path) {
  const files = [];
  for (const name of readdirSync(path)) {
    const child = resolve(path, name);
    if (statSync(child).isDirectory()) files.push(...walk(child));
    else files.push(child);
  }
  return files;
}

if (!existsSync(outputDir)) {
  throw new Error(`Public output directory does not exist: ${outputDir}`);
}

const files = walk(outputDir);
const textFiles = files.filter((path) => TEXT_EXTENSIONS.has(extensionOf(path)));
// Runtime model metadata is public too. Inspect the GLB JSON chunk with the
// same rules as source text, and reject references to non-bundled resources.
const modelFiles = files.filter(path => extensionOf(path) === ".glb");
if (!textFiles.some((path) => path.endsWith("index.html"))) {
  throw new Error(`Public output is missing index.html: ${outputDir}`);
}

const failures = [];
const bookManifestPath = resolve("src/financial-book/assets/financial-book-v7.manifest.json");
const bookManifest = existsSync(bookManifestPath) ? JSON.parse(readFileSync(bookManifestPath, "utf8")) : null;
// Names may be removed by minification. Long private source-text prefixes give
// the output guard an independent check against accidental full-letter copying.
const privateLetterPath = resolve("src/financial-book/private/shareholderLetterFullText.ts");
// The letter body is the company's own SEC Exhibit 99.1 and is printed in the public binder. A paragraph is
// exempt only while the stored copy verified against the exhibit still hashes to its pinned digest and contains
// it word for word; the PDF-only text (the forward-looking notice) stays fingerprinted, and a changed copy
// exempts nothing.
const secLetterFixture = resolve(SEC_LETTER_FIXTURE);
const isSecLetterText = verifiedSecLetterText(existsSync(secLetterFixture) ? readFileSync(secLetterFixture, "utf8") : null) ?? (() => false);
const privateLetterFingerprints = existsSync(privateLetterPath)
  ? [...readFileSync(privateLetterPath, "utf8").matchAll(/"text"\s*:\s*("(?:\\.|[^"\\])*")/g)]
    .map(match => JSON.parse(match[1])).filter(value => value.length > 160 && !isSecLetterText(value))
    .map(value => value.slice(0, 120)) : [];
const PUBLIC_TRANSCRIPTS = "data/public/transcripts.json";
/**
 * The text the private-letter fingerprints are matched against. Only a record that is the verified copy of
 * the company's own SEC exhibit (scripts/web/data/public-sec-disclosures.mjs: listed id, source footer, body digest)
 * is left out of the published transcript list; the letter anywhere else, or an edited copy, still fails.
 */
function fingerprintText(path, text) {
  if (relative(outputDir, path).replace(/\\/g, "/") !== PUBLIC_TRANSCRIPTS) return text;
  try {
    const records = JSON.parse(text);
    return Array.isArray(records) ? JSON.stringify(records.filter(record => !isVerifiedSecDisclosure(record))) : text;
  } catch { return text; }
}
for (const path of [...textFiles, ...modelFiles]) {
  let text;
  if (extensionOf(path) === ".glb") {
    const bytes = readFileSync(path);
    if (bytes.length < 20 || bytes.readUInt32LE(0) !== 0x46546c67 || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length || bytes.readUInt32LE(16) !== 0x4e4f534a || bytes.readUInt32LE(12) > bytes.length - 20) {
      failures.push(`invalid runtime model: ${path}`); continue;
    }
    text = bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString("utf8");
    const model = JSON.parse(text);
    if ([...(model.buffers ?? []), ...(model.images ?? [])].some(item => item.uri && !item.uri.startsWith("data:"))) failures.push(`runtime model has an external dependency: ${path}`);
    if (/financial-book/i.test(relative(outputDir, path))) {
      const approvedImages = new Set(["leather-normal", "leather-charcoal", "leather-orm", "paper-normal", "paper-ivory"]);
      const hash = createHash("sha256").update(bytes).digest("hex");
      if (!bookManifest || bookManifest.contentFree !== true || bookManifest.thirdPartyPhotographs !== false || bookManifest.prototypeVersion !== "v7" || bookManifest.sha256 !== hash || bookManifest.bytes !== bytes.length) failures.push(`unapproved financial book runtime model: ${path}`);
      if ((model.images ?? []).length !== approvedImages.size || model.images.some(image => !approvedImages.has(image.name) || image.uri)) failures.push(`financial book runtime model contains unapproved artwork: ${path}`);
    }
  } else text = readFileSync(path, "utf8");
  for (const rule of FORBIDDEN_OUTPUT) {
    if (rule.pattern.test(text)) failures.push(`${rule.label}: ${path}`);
  }
  const fingerprinted = fingerprintText(path, text);
  if (privateLetterFingerprints.some(value => fingerprinted.includes(value) || fingerprinted.includes(JSON.stringify(value).slice(1, -1)))) failures.push(`unlicensed full shareholder letter text: ${path}`);
  if (hasPrivatePath(text, extensionOf(path) === ".js")) failures.push(`local filesystem or database path: ${path}`);
}

// The retired local-file feed is forbidden; notes.json is the approved PocketBase projection.
for (const path of files) {
  if (/public-notes/i.test(relative(outputDir, path))) failures.push(`the retired public notes feed is emitted: ${path}`);
  const name = relative(outputDir, path).replace(/\\/g, "/");
  if (/other-facilities|shareholderLetterFullText|letter-to-shareholders|shareholder.*\.pdf|research_\d{4}|initiating coverage|analyst-cover|financial-book-v[123456]/i.test(name)) failures.push(`private financial book asset is emitted: ${path}`);
  if (/financial-book/i.test(name) && !/^assets\/financial-book-v7-[\w-]+\.glb$/i.test(name)) failures.push(`unapproved financial book asset is emitted: ${path}`);
  if (/milestone-photos/i.test(name) || (/(?:^|\/)foundry-milestone-/i.test(name) && !approvedMilestoneAsset(name))) failures.push(`unapproved Foundry milestone photograph is emitted: ${path}`);
}

// Foundry milestone photographs: a narrow allowlist, not a blanket ban. An emitted image named
// foundry-milestone-* must be one of the approved photographs (scripts/research/foundry/photos/manifest/foundry-milestone-approved-photos.mjs):
// its name carries an approved id and its bytes hash to that id's approved digest. Every text artifact may
// reference only such names, each reference must resolve to an emitted file, and a bundle that references
// any of them carries all of them. Pictures under data/public/files/ are the owner's own published records
// (the Calendar already carries the Radersburg ceremony photograph); the record-list rules below govern those.
const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".jfif", ".png", ".webp", ".avif", ".gif", ".heic"]);
const sha256 = path => createHash("sha256").update(readFileSync(path)).digest("hex");
const emittedMilestoneIds = new Set();
for (const path of files) {
  const name = relative(outputDir, path).replace(/\\/g, "/");
  if (name.startsWith("data/public/files/") || !IMAGE_EXTENSIONS.has(extensionOf(path))) continue;
  const photoId = approvedMilestoneAsset(name);
  const publicPhotoId = approvedPublicPhotoAsset(name);
  if (publicPhotoId) {
    if (sha256(path) !== approvedPublicPhotos[publicPhotoId].sha256) failures.push(`public photograph bytes differ from the approved photograph: ${path}`);
  } else if (/public-photo-/i.test(name)) failures.push(`unapproved public photograph: ${path}`);
  else if (photoId) {
    if (sha256(path) === approvedMilestonePhotos[photoId].sha256) emittedMilestoneIds.add(photoId);
    else failures.push(`Foundry milestone photograph bytes differ from the approved photograph: ${path}`);
  } else if (privateMilestoneDigests.has(sha256(path))) failures.push(`private Foundry milestone photograph bytes are emitted: ${path}`);
}
// Every intended book photograph ships; altered bytes, invented ids and dangling URLs fail closed.
const emittedPublicPhotoIds = new Set(files.map(path => approvedPublicPhotoAsset(relative(outputDir, path).replace(/\\/g, "/"))).filter(Boolean));
let referencesPublicPhotos = false;
for (const path of textFiles) {
  for (const [name] of readFileSync(path, "utf8").matchAll(/public-photo-[\w-]+\.jpg\b/g)) {
    referencesPublicPhotos = true;
    const id = approvedPublicPhotoAsset(`assets/${name}`) ?? Object.keys(approvedPublicPhotos).find(id => approvedPublicPhotos[id].file === name);
    if (!id || !emittedPublicPhotoIds.has(id)) failures.push(`unapproved or missing public photograph reference ${name}: ${path}`);
  }
}
if (referencesPublicPhotos) {
  for (const id of Object.keys(approvedPublicPhotos)) {
    if (!emittedPublicPhotoIds.has(id)) failures.push(`authorized public photograph is missing: ${id}`);
  }
}
const referencedMilestoneIds = new Set();
for (const path of textFiles) {
  for (const [name] of readFileSync(path, "utf8").matchAll(/foundry-milestone-[\w-]+\.(?:jpe?g|jfif|png|webp|avif|gif|heic)\b/gi)) {
    // Chunks name the hashed file; the Vite manifest also names the committed source file it came from.
    const photoId = approvedMilestoneAsset(`assets/${name}`) ?? Object.keys(approvedMilestonePhotos).find(id => approvedMilestonePhotos[id].file === name) ?? null;
    if (!photoId) failures.push(`unapproved Foundry milestone photograph reference ${name}: ${path}`);
    else if (!emittedMilestoneIds.has(photoId)) failures.push(`approved Foundry milestone photograph ${photoId} is referenced but not emitted: ${path}`);
    else referencedMilestoneIds.add(photoId);
  }
}
if (referencedMilestoneIds.size > 0) {
  for (const photoId of Object.keys(approvedMilestonePhotos)) {
    if (!emittedMilestoneIds.has(photoId)) failures.push(`approved Foundry milestone photograph is missing from the public output: ${photoId}`);
  }
}

// The exported record lists carry exactly their approved keys, and only pictures
// that an exported record points at.
const dataDir = resolve(outputDir, "data/public");
const RECORD_LISTS = [
  { file: "transcripts.json", keys: PUBLIC_TRANSCRIPT_KEYS, picture: null },
  { file: "projects.json", keys: PUBLIC_PROJECT_KEYS, picture: { field: "picture", kind: "projects" } },
  { file: "calendar.json", keys: PUBLIC_CALENDAR_EVENT_KEYS, picture: { field: "image", kind: "calendar" } },
  { file: "notes.json", keys: PUBLIC_NOTE_KEYS, picture: null },
];
const referencedPictures = new Set();
for (const { file, keys, picture } of RECORD_LISTS) {
  const path = resolve(dataDir, file);
  if (!existsSync(path)) {
    failures.push(`missing public data file: ${path}`);
    continue;
  }
  let records;
  try {
    records = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    failures.push(`unreadable public data file: ${path}`);
    continue;
  }
  if (!Array.isArray(records)) {
    failures.push(`public data file is not a record list: ${path}`);
    continue;
  }
  for (const record of records) {
    const extra = Object.keys(record ?? {}).filter((key) => !keys.includes(key));
    if (extra.length > 0) failures.push(`${file} record ${record?.id} carries unapproved field(s) ${extra.join(", ")}`);
    if (picture && record?.[picture.field]) {
      referencedPictures.add(resolve(dataDir, "files", picture.kind, record.id, record[picture.field]));
    }
    if (file === "notes.json") {
      const sources = [...(Array.isArray(record.images) ? record.images : []), ...(record.attachment?.file ? [record.attachment.file] : [])];
      for (const match of String(record.description ?? "").matchAll(/!\[[^\]]*\]\((\/data\/public\/files\/notes\/[^)]+)\)/g)) sources.push(match[1]);
      for (const src of sources) {
        if (!new RegExp(`^/data/public/files/notes/${record.id}/[A-Za-z0-9._-]+$`).test(src)) failures.push(`unapproved note asset URL: ${record.id}`);
        else referencedPictures.add(resolve(outputDir, src.slice(1)));
      }
    }
  }
}
for (const path of files) {
  if (path.startsWith(resolve(dataDir, "files")) && !referencedPictures.has(path)) {
    failures.push(`public picture no exported record points at: ${path}`);
  }
}

if (failures.length > 0) {
  throw new Error(`Public bundle boundary violations:\n${failures.map((failure) => `- ${failure}`).join("\n")}`);
}

console.log(`Public bundle guard passed (${files.length} files scanned, ${textFiles.length} text artifacts and ${modelFiles.length} runtime models inspected).`);
