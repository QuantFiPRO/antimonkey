/**
 * Read one member of a remote Census merchandise-trade ZIP with HTTP byte
 * ranges, so a month costs a few MB instead of the whole archive. Ported from
 * QuantFiPRO's critical-metals pipeline (fetch-census-import-unit-values.ts).
 */
import { inflateRawSync } from "node:zlib";

const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

async function range(url, start, end) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { headers: { Range: `bytes=${start}-${end}`, "Accept-Encoding": "identity" } });
      if (response.status === 404) return { status: 404 };
      if (response.status !== 206) throw new Error(`${url}: expected 206, got ${response.status}`);
      return { status: 206, total: Number(response.headers.get("content-range")?.match(/\/(\d+)$/)?.[1]), body: new Uint8Array(await response.arrayBuffer()) };
    } catch (error) {
      if (attempt >= 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1500 * 2 ** attempt));
    }
  }
}

function centralEntry(bytes, filename) {
  const data = view(bytes);
  for (let offset = 0; offset + 46 <= bytes.length;) {
    if (data.getUint32(offset, true) !== 0x02014b50) throw new Error(`Invalid central-directory entry at ${offset}`);
    const nameLength = data.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength)).replaceAll("\\", "/").toLowerCase();
    if (name === filename || name.endsWith(`/${filename}`)) {
      return { method: data.getUint16(offset + 10, true), compressedSize: data.getUint32(offset + 20, true), localOffset: data.getUint32(offset + 42, true) };
    }
    offset += 46 + nameLength + data.getUint16(offset + 30, true) + data.getUint16(offset + 32, true);
  }
  return null;
}

/** The member's text, or null when the archive (or member) does not exist. */
export async function remoteZipText(url, member) {
  const head = await range(url, 0, 0);
  if (head.status === 404) return null;
  const size = head.total;
  const tailStart = Math.max(0, size - 131_072);
  const tail = (await range(url, tailStart, size - 1)).body;
  let eocd = -1;
  for (let offset = tail.length - 22; offset >= 0; offset--) if (view(tail).getUint32(offset, true) === 0x06054b50) { eocd = offset; break; }
  if (eocd < 0) throw new Error(`${url}: no end-of-central-directory record`);
  const centralSize = view(tail).getUint32(eocd + 12, true);
  const centralOffset = view(tail).getUint32(eocd + 16, true);
  const central = (await range(url, centralOffset, centralOffset + centralSize - 1)).body;
  const entry = centralEntry(central, member.toLowerCase());
  if (!entry) return null;
  if (entry.method !== 8) throw new Error(`${url}: ${member} is not deflated`);
  const local = (await range(url, entry.localOffset, entry.localOffset + 30 + 131_070 + entry.compressedSize - 1)).body;
  if (view(local).getUint32(0, true) !== 0x04034b50) throw new Error(`${url}: bad local header`);
  const start = 30 + view(local).getUint16(26, true) + view(local).getUint16(28, true);
  return inflateRawSync(local.subarray(start, start + entry.compressedSize)).toString("latin1");
}
