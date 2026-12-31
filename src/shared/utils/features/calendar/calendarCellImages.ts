import { imageFocusTextFor } from "./imageFocus";

interface ImageEvent { id: string; image: string; images?: string[] }

/**
 * A timeline event's images for a day cell, in order: their addresses and saved
 * crops. `url` turns an event with one `image` name into that file's address,
 * so the desktop and public calendars resolve every image the same way.
 */
export function cellImages<T extends ImageEvent>(event: T, url: (event: T) => string | null) {
  const names = event.images ?? (event.image ? [event.image] : []);
  const images = names.flatMap((name, index) => {
    const src = url({ ...event, image: name });
    return src ? [{ src, focus: imageFocusTextFor(event, name, index) }] : [];
  });
  return { imageSrc: images[0]?.src ?? null, imageSrcs: images.map((image) => image.src), imageFoci: images.map((image) => image.focus) };
}
