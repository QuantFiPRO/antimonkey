// Desktop Notes only. Keep local-file and Tauri imports outside the public graph.
import { invoke, isTauri } from "@tauri-apps/api/core";
import { appDataDir } from "@tauri-apps/api/path";
import { readFile, BaseDirectory } from "@tauri-apps/plugin-fs";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { pocketBaseUrl } from "../pocketbase/pocketbaseRecords";
import { clipboardPng, writeImageClipboard, MAX_CLIPBOARD_IMAGE_BYTES } from "../../../shared/utils/ui/export/image/imageClipboard";

const filename = /^[A-Za-z0-9_-][A-Za-z0-9._-]*\.(?:png|jpe?g|webp|gif|svg|bmp|avif|ico)$/i;
const mimeFor = (name: string) => /\.jpe?g$/i.test(name) ? "image/jpeg" : /\.svg$/i.test(name) ? "image/svg+xml" : /\.png$/i.test(name) ? "image/png" : "";

/** Resolve only a filename in the existing Notes image scope. Never read an
 * arbitrary path from an image URL, and never expand filesystem capabilities. */
export async function localNoteImageName(source: string, dataDirectory: () => Promise<string> = appDataDir): Promise<string | null> {
  if (filename.test(source)) return source;
  let url: URL;
  try { url = new URL(source); } catch { return null; }
  if (url.protocol !== "asset:" && !(["http:", "https:"].includes(url.protocol) && url.hostname === "asset.localhost")) return null;
  let path: string;
  try { path = decodeURIComponent(url.pathname).replace(/^\//, "").replace(/\\/g, "/"); } catch { return null; }
  const directory = `${(await dataDirectory()).replace(/\\/g, "/").replace(/\/+$/, "")}/content/images/`;
  if (!path.toLowerCase().startsWith(directory.toLowerCase())) throw new Error("This local image is outside the Notes image folder.");
  const name = path.slice(directory.length);
  if (!filename.test(name)) throw new Error("This local image path is not supported.");
  return name;
}

export async function loadNoteImage(source: string): Promise<Blob> {
  const desktop = isTauri();
  const localName = desktop ? await localNoteImageName(source) : null;
  if (localName) {
    const bytes = await readFile(`content/images/${localName}`, { baseDir: BaseDirectory.AppData });
    return new Blob([new Uint8Array(bytes)], { type: mimeFor(localName) });
  }
  if (!source.startsWith("/") && !/^[a-z][a-z0-9+.-]*:/i.test(source)) throw new Error("This image URL is not supported.");
  let url: URL;
  try { url = new URL(source, window.location.href); } catch { throw new Error("This image URL is not supported."); }
  if (!["http:", "https:", "blob:"].includes(url.protocol) && !(url.protocol === "data:" && /^data:image\//i.test(source))) {
    throw new Error("This image URL is not supported.");
  }
  try {
    const base = pocketBaseUrl();
    const managedImage = base !== null && url.href.startsWith(`${base}/api/files/`);
    const external = ["http:", "https:"].includes(url.protocol) && url.origin !== window.location.origin;
    if (desktop && external && !managedImage) {
      const response = new Uint8Array(await invoke<ArrayBuffer>("download_note_image", { url: url.href }));
      const separator = response.subarray(0, 128).indexOf(10);
      if (separator < 0) throw new Error("Image download returned an invalid response.");
      const type = new TextDecoder().decode(response.subarray(0, separator));
      return new Blob([response.subarray(separator + 1)], { type });
    }
    const response = await (desktop && managedImage ? tauriFetch(url.href) : fetch(url.href));
    if (!response.ok) throw new Error(`Image request failed (${response.status}).`);
    const length = Number(response.headers.get("content-length"));
    if (length > MAX_CLIPBOARD_IMAGE_BYTES) throw new Error("This image is too large to copy.");
    const blob = await response.blob();
    if (blob.type && !blob.type.startsWith("image/") && blob.type !== "application/octet-stream") throw new Error("The image URL did not return an image.");
    return blob;
  } catch (error) {
    if (error instanceof TypeError) throw new Error("Could not load this image. The image server may block clipboard access.");
    throw error instanceof Error ? error : new Error(String(error));
  }
}

export function copyNoteImage(source: string): Promise<void> {
  return writeImageClipboard(() => loadNoteImage(source).then(clipboardPng), isTauri() ? async (png) => {
    // This carries encoded image bytes over IPC, never a URL or text clipboard operation.
    await invoke("copy_note_image", { png: Array.from(new Uint8Array(await png.arrayBuffer())) });
  } : undefined);
}
