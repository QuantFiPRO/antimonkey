/** SVG images need embedded bytes: resolve emitted files only for resident pages. */
const artwork = new Map<string, Promise<string | undefined>>();

export function loadBookArtwork(url?: string): Promise<string | undefined> {
  if (!url || url.startsWith("data:image/")) return Promise.resolve(url);
  const cached = artwork.get(url);
  if (cached) return cached;
  const result = fetch(url).then(async response => {
    if (!response.ok) throw new Error(`Artwork returned ${response.status}`);
    const blob = await response.blob();
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }).catch(() => { artwork.delete(url); return undefined; });
  artwork.set(url, result);
  return result;
}
