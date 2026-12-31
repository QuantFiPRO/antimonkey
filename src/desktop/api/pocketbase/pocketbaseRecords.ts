import { pocketBaseFetch } from "./pocketbaseAuth";

import { requirePocketBase } from "../integrations";

// The user's own PocketBase from ANTIMONKEY_PB_URL; see src/desktop/api/integrations.ts.
export { pocketBaseUrl, requirePocketBase } from "../integrations";

export async function pbFetch<T>(collection: string, params: string, allPages = false, options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<T[]> {
  const items: T[] = [];
  let page = 1, pages = 1;
  do {
    const url = `${requirePocketBase()}/api/collections/${collection}/records?${params}${allPages ? `&page=${page}` : ""}`;
    const controller = new AbortController();
    let rejectCancelled: ((error: Error) => void) | undefined;
    const cancellation = options?.signal ? new Promise<never>((_, reject) => { rejectCancelled = reject; }) : undefined;
    const abort = () => { controller.abort(); rejectCancelled?.(new DOMException("Request cancelled", "AbortError")); };
    options?.signal?.addEventListener("abort", abort, { once: true });
    if (options?.signal?.aborted) abort();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      const started = performance.now();
      const response = await pocketBaseFetch(url, options ? { method: "GET", signal: controller.signal } : { method: "GET" });
      if (response.status !== 200) {
        if (options) void response.body?.cancel().catch(() => {});
        throw new Error(`Could not load ${collection} (HTTP ${response.status}).`);
      }
      if (!options) return await response.json() as { items: T[]; totalPages?: number };
      const headersAt = performance.now();
      const bytes = await response.arrayBuffer();
      const bodyAt = performance.now();
      const data = JSON.parse(new TextDecoder().decode(bytes)) as { items: T[]; totalPages?: number };
      console.debug("[Transcripts] page loaded", { page, bytes: bytes.byteLength,
        headersMs: headersAt - started, bodyMs: bodyAt - headersAt, parseMs: performance.now() - bodyAt });
      return data;
    };
    let data: { items: T[]; totalPages?: number };
    try {
      if (options?.timeoutMs) {
        const deadline = new Promise<never>((_, reject) => {
          timer = setTimeout(() => { reject(new Error(`Loading ${collection} timed out.`)); controller.abort(); }, options.timeoutMs);
        });
        data = await Promise.race(cancellation ? [read(), deadline, cancellation] : [read(), deadline]);
      } else {
        data = cancellation ? await Promise.race([read(), cancellation]) : await read();
      }
    } catch (error) {
      if (options) console.debug("[Transcripts] page failed", { page, cancelled: !!options.signal?.aborted, error: String(error) });
      throw error;
    } finally {
      clearTimeout(timer);
      options?.signal?.removeEventListener("abort", abort);
    }
    if (!Array.isArray(data.items)) throw new Error(`Invalid record list for ${collection}.`);
    items.push(...data.items);
    pages = allPages ? data.totalPages || 1 : 1;
  } while (++page <= pages);
  return items;
}

export async function deleteRecord(collection: string, id: string): Promise<boolean> {
  try {
    const url = `${requirePocketBase()}/api/collections/${collection}/records/${encodeURIComponent(id)}`;
    const response = await pocketBaseFetch(url, { method: "DELETE" });
    if (response.status === 204 || response.status === 200) return true;
    console.error(`[PB] delete ${collection} HTTP ${response.status}`);
    return false;
  } catch (error) {
    // Expected fallback: False reports that the delete failed.
    console.error(`[PB] delete ${collection} FAILED:`, error);
    return false;
  }
}
