import { useEffect, useState } from "react";
import type { ContentIdea } from "../../../../../../support/model/types";
import { isSingleImageNote } from "../../../../../../support/editing/notes/media/singleImage";

export interface ImageSize { id: string; width: number; height: number }

/** Natural size of a single-picture note, read from the picture already on screen: the
 *  board card (loaded, so the panel opens at its final size) or else the spotlight's own. */
export function useSpotlightImageSize(idea: ContentIdea): { width: number; height: number } | null {
  const single = isSingleImageNote(idea);
  const read = (image: Element | null | undefined): ImageSize | null =>
    image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0
      ? { id: idea.id, width: image.naturalWidth, height: image.naturalHeight } : null;
  const [size, setSize] = useState<ImageSize | null>(() =>
    single ? read(document.querySelector(`[data-idea-id="${CSS.escape(idea.id)}"] img`)) : null);

  useEffect(() => {
    if (!single) { setSize(null); return; }
    const known = read(document.querySelector(`[data-idea-id="${CSS.escape(idea.id)}"] img`));
    if (known) { setSize(known); return; }
    let frame = 0, tries = 0;
    const look = () => {
      const image = document.querySelector(".content-spotlight-document img");
      const found = read(image);
      if (found) { setSize(found); return; }
      if (image instanceof HTMLImageElement) image.addEventListener("load", () => setSize(read(image)), { once: true });
      else if (++tries < 30) frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idea.id, single]);

  return single && size && size.id === idea.id ? size : null;
}
