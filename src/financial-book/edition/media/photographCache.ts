/**
 * Prepared photographs kept between visits in Cache Storage, so a returning
 * reader skips the decode, crop, tone and JPEG re-encode of each original.
 * The stored value is the exact JPEG data URI the preparation produced, so a
 * cached page is byte-for-byte the page a fresh preparation would print.
 * Bump the version whenever preparation changes what it outputs.
 */
const CACHE_NAME = "antimonkey-book-photographs";
const VERSION = "v1";

const storage = (): CacheStorage | undefined => {
  try { return typeof caches === "undefined" ? undefined : caches; } catch { return undefined; }
};

const requestFor = (imageId: string, key: string) =>
  new Request(`https://book-photographs.invalid/${VERSION}/${encodeURIComponent(imageId)}?${encodeURIComponent(key)}`);

export async function readCachedPhotograph(imageId: string, key: string): Promise<string | undefined> {
  const store = storage();
  if (!store) return undefined;
  try {
    const response = await (await store.open(CACHE_NAME)).match(requestFor(imageId, key));
    const dataUri = response ? await response.text() : undefined;
    return dataUri?.startsWith("data:image/") ? dataUri : undefined;
  } catch { return undefined; }
}

export async function writeCachedPhotograph(imageId: string, key: string, dataUri: string): Promise<void> {
  const store = storage();
  if (!store) return;
  try {
    const cache = await store.open(CACHE_NAME), request = requestFor(imageId, key);
    // One entry per photograph: a re-exported or re-framed image replaces its predecessor.
    const prefix = request.url.slice(0, request.url.indexOf("?") + 1).replace(`/${VERSION}/`, "/");
    for (const stale of await cache.keys()) {
      const url = stale.url.replace(/\/v\d+\//, "/");
      if (stale.url !== request.url && url.startsWith(prefix)) await cache.delete(stale);
    }
    await cache.put(request, new Response(dataUri, { headers: { "Content-Type": "text/plain" } }));
  } catch { /* Expected fallback: without Cache Storage each visit prepares the photograph again. */ }
}
