/**
 * Lossless EXT_meshopt_compression for the book GLB.
 *
 * Every geometry/animation buffer view is meshopt-encoded with no filters and
 * no quantization, so the decoded bytes are identical to Blender's export: the
 * runtime still reads Float32 positions, the stack node scales and the morph
 * poses exactly as authored. The JSON is kept as written apart from the buffer
 * layout. Images stay raw (they are already PNG/JPEG). Every encoded view is
 * decoded again and compared byte for byte before the result is returned.
 */
import { createHash } from "node:crypto";
import { MeshoptDecoder } from "meshoptimizer/decoder";
import { MeshoptEncoder } from "meshoptimizer/encoder";

const EXT = "EXT_meshopt_compression";
const GLB_MAGIC = 0x46546c67, JSON_CHUNK = 0x4e4f534a, BIN_CHUNK = 0x004e4942;
const COMPONENT_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const align4 = n => Math.ceil(n / 4) * 4;

export function readGlb(bytes) {
  if (bytes.readUInt32LE(0) !== GLB_MAGIC || bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length) throw new Error("Not a GLB 2.0 file.");
  const jsonLength = bytes.readUInt32LE(12);
  if (bytes.readUInt32LE(16) !== JSON_CHUNK) throw new Error("GLB is missing its JSON chunk.");
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString("utf8"));
  const binAt = 20 + jsonLength;
  const bin = binAt < bytes.length && bytes.readUInt32LE(binAt + 4) === BIN_CHUNK
    ? bytes.subarray(binAt + 8, binAt + 8 + bytes.readUInt32LE(binAt)) : Buffer.alloc(0);
  return { json, bin };
}

export function writeGlb(json, bin) {
  const text = Buffer.from(JSON.stringify(json), "utf8");
  const jsonChunk = Buffer.alloc(align4(text.length), 0x20); text.copy(jsonChunk);
  const binChunk = Buffer.alloc(align4(bin.length)); Buffer.from(bin).copy(binChunk);
  const out = Buffer.alloc(12 + 8 + jsonChunk.length + 8 + binChunk.length);
  out.writeUInt32LE(GLB_MAGIC, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(jsonChunk.length, 12); out.writeUInt32LE(JSON_CHUNK, 16); jsonChunk.copy(out, 20);
  const binAt = 20 + jsonChunk.length;
  out.writeUInt32LE(binChunk.length, binAt); out.writeUInt32LE(BIN_CHUNK, binAt + 4); binChunk.copy(out, binAt + 8);
  return out;
}

/** How each buffer view can be encoded, from the accessors that read it. */
function plans(json) {
  const plan = json.bufferViews.map(() => null);
  const indexAccessors = new Set();
  for (const mesh of json.meshes ?? []) for (const primitive of mesh.primitives)
    if (primitive.indices !== undefined) indexAccessors.add(primitive.indices);
  const reject = new Set((json.images ?? []).map(image => image.bufferView));
  const consider = (view, stride, mode) => {
    if (view === undefined || reject.has(view)) return;
    const length = json.bufferViews[view].byteLength;
    const fits = json.bufferViews[view].byteStride === undefined && length % stride === 0;
    if (!fits || (plan[view] && (plan[view].stride !== stride || plan[view].mode !== mode))) { reject.add(view); plan[view] = null; return; }
    plan[view] = { stride, mode, count: length / stride };
  };
  json.accessors.forEach((accessor, index) => {
    const size = COMPONENT_BYTES[accessor.componentType] * COMPONENTS[accessor.type];
    if (accessor.byteOffset) reject.add(accessor.bufferView);
    // INDICES, not TRIANGLES: the triangle codec may rotate a triangle's corners.
    if (indexAccessors.has(index)) consider(accessor.bufferView, size, "INDICES");
    else if (size % 4 === 0 && size <= 256) consider(accessor.bufferView, size, "ATTRIBUTES");
    else reject.add(accessor.bufferView);
    if (accessor.sparse) {
      reject.add(accessor.sparse.indices.bufferView);
      const values = accessor.sparse.values.bufferView;
      if (size % 4 === 0 && size <= 256) consider(values, size, "ATTRIBUTES"); else reject.add(values);
    }
  });
  return plan.map((entry, view) => (reject.has(view) ? null : entry));
}

export const isMeshoptCompressed = json => (json.extensionsUsed ?? []).includes(EXT);

/** Returns a new GLB whose geometry decodes to exactly the input bytes. */
export async function compressGlb(bytes) {
  const { json, bin } = readGlb(bytes);
  if (isMeshoptCompressed(json)) throw new Error("GLB is already meshopt-compressed.");
  if ((json.buffers ?? []).length !== 1 || json.buffers[0].uri !== undefined) throw new Error("Expected one embedded GLB buffer.");
  if (json.bufferViews.some(view => (view.buffer ?? 0) !== 0)) throw new Error("Expected every buffer view in the GLB buffer.");
  await MeshoptEncoder.ready; await MeshoptDecoder.ready;
  const plan = plans(json);
  const raw = [], packed = [];
  let rawLength = 0, packedLength = 0, fallbackLength = 0;
  json.bufferViews = json.bufferViews.map((view, index) => {
    const source = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    const entry = plan[index];
    const encoded = entry && MeshoptEncoder.encodeGltfBuffer(source, entry.count, entry.stride, entry.mode);
    if (!encoded || encoded.length >= source.length) {
      const { byteOffset, ...rest } = view;
      const placed = { ...rest, buffer: 0, byteOffset: rawLength };
      if (placed.byteOffset === 0) delete placed.byteOffset;
      raw.push([rawLength, source]); rawLength = align4(rawLength + source.length);
      return placed;
    }
    const decoded = new Uint8Array(entry.count * entry.stride);
    MeshoptDecoder.decodeGltfBuffer(decoded, entry.count, entry.stride, encoded, entry.mode);
    if (!Buffer.from(decoded).equals(source)) throw new Error(`Meshopt round trip changed buffer view ${index}.`);
    const placed = { ...view, buffer: 1, byteOffset: fallbackLength };
    fallbackLength = align4(fallbackLength + view.byteLength);
    packed.push([packedLength, encoded]);
    placed.extensions = { ...view.extensions, [EXT]: { buffer: 0, byteOffset: packedLength, byteLength: encoded.length, byteStride: entry.stride, count: entry.count, mode: entry.mode } };
    packedLength = align4(packedLength + encoded.length);
    return placed;
  });
  const out = Buffer.alloc(rawLength + packedLength);
  for (const [at, data] of raw) Buffer.from(data).copy(out, at);
  for (const [at, data] of packed) Buffer.from(data).copy(out, rawLength + at);
  for (const view of json.bufferViews) if (view.extensions?.[EXT]) view.extensions[EXT].byteOffset += rawLength;
  json.buffers = [{ byteLength: out.length }, { byteLength: fallbackLength, extensions: { [EXT]: { fallback: true } } }];
  json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), EXT])];
  json.extensionsRequired = [...new Set([...(json.extensionsRequired ?? []), EXT])];
  return writeGlb(json, out);
}

/** Decodes a compressed GLB back to one plain buffer, for audits and tests. */
export async function decompressGlb(bytes) {
  const { json, bin } = readGlb(bytes);
  if (!isMeshoptCompressed(json)) return Buffer.from(bytes);
  await MeshoptDecoder.ready;
  const parts = [];
  let length = 0;
  json.bufferViews = json.bufferViews.map(view => {
    const ext = view.extensions?.[EXT];
    let data = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    if (ext) {
      const decoded = new Uint8Array(ext.count * ext.byteStride);
      MeshoptDecoder.decodeGltfBuffer(decoded, ext.count, ext.byteStride, bin.subarray(ext.byteOffset, ext.byteOffset + ext.byteLength), ext.mode, ext.filter);
      data = Buffer.from(decoded);
    }
    const { extensions, byteOffset, ...rest } = view;
    const others = { ...extensions }; delete others[EXT];
    const placed = { ...rest, buffer: 0, ...(length ? { byteOffset: length } : {}), ...(Object.keys(others).length ? { extensions: others } : {}) };
    parts.push([length, data]); length = align4(length + data.length);
    return placed;
  });
  const out = Buffer.alloc(length);
  for (const [at, data] of parts) data.copy(out, at);
  json.buffers = [{ byteLength: out.length }];
  json.extensionsUsed = json.extensionsUsed.filter(name => name !== EXT);
  json.extensionsRequired = (json.extensionsRequired ?? []).filter(name => name !== EXT);
  if (!json.extensionsUsed.length) delete json.extensionsUsed;
  if (!json.extensionsRequired.length) delete json.extensionsRequired;
  return writeGlb(json, out);
}

/**
 * Hash of what a GLB means rather than how its bytes are laid out: the JSON
 * without buffer placement, plus each buffer view's decoded bytes. Equal for
 * Blender's export and its meshopt-compressed copy.
 */
export async function glbContentSha256(bytes) {
  const { json, bin } = readGlb(await decompressGlb(bytes));
  const hash = createHash("sha256");
  const { buffers, ...rest } = json;
  hash.update(JSON.stringify({ ...rest, bufferViews: json.bufferViews.map(({ buffer, byteOffset, ...view }) => view) }));
  for (const view of json.bufferViews) hash.update(bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength));
  return hash.digest("hex");
}
