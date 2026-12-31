import type { ContentIdea } from "../../../model/types";
import { imageTag, noteImageSources } from "../media/noteMedia.mjs";

/** Legacy attachment order is the viewer's existing order. Inline media stays
 * exactly where authored. Nothing is written until the author explicitly saves. */
export function noteDocument(idea: ContentIdea): string {
  const body = idea.description ?? "";
  const inline = new Set(noteImageSources(body));
  const images = [...new Set([...(idea.image ? [idea.image] : []), ...(idea.images ?? [])])].filter(src => !inline.has(src));
  return [images.map(src => imageTag({ src })).join(" "), body].filter(Boolean).join("\n\n");
}
