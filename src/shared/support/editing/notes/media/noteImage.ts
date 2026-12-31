import type { ContentIdea } from "../../../model/types";
import { noteImages } from "../record/noteRecord";
import { htmlImage } from "./noteMedia.mjs";

const meaningful = (value = "") => value.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();

/** Fail closed: captions, documents, galleries and mixed Markdown are not image-only notes. */
export function imageOnlyNoteSource(idea: ContentIdea): string | null {
  if (meaningful(idea.text) || idea.attachment) return null;
  const images = noteImages(idea).filter(Boolean);
  const description = meaningful(idea.description);
  if (!description) return images.length === 1 ? images[0] : null;
  if (images.length) return null;
  const sizedImage = htmlImage(description);
  if (sizedImage) return sizedImage.src;
  // Also support a note whose sole body is an inline Markdown image. Alt text
  // and the optional image title are image metadata, not a visible caption.
  const image = /^!\[[^\]\r\n]*\]\(\s*(?:<([^<>\r\n]+)>|([^\s()]+))(?:\s+(?:"[^"\r\n]*"|'[^'\r\n]*'))?\s*\)$/.exec(description);
  return image?.[1] ?? image?.[2] ?? null;
}
