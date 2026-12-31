import type { ContentIdea } from "../../../model/types";
import { noteImageSources } from "./noteMedia.mjs";

const IMAGE_MARKUP = /!\[[^\]\r\n]*\]\([^)\r\n]*\)|<img\b[^>]*>/gi;

/** A note whose body is one picture and nothing else; the title is only its caption. */
export function isSingleImageNote(idea: Pick<ContentIdea, "image" | "images" | "description" | "attachment">): boolean {
  if (idea.attachment) return false;
  const body = idea.description ?? "";
  const stored = [...new Set([...(idea.image ? [idea.image] : []), ...(idea.images ?? [])])];
  const inline = noteImageSources(body);
  return stored.length + inline.length === 1 && body.replace(IMAGE_MARKUP, "").trim() === "";
}

export interface SpotlightFit { width: number; height: number; imageWidth: number }

const PAD = 24;
const CAPTION = 56;
const MIN_WIDTH = 380;
const MIN_HEIGHT = 240;
/** Small pictures grow to fill the panel, but not past a soft, still-sharp enlargement. */
const MAX_ENLARGE = 2;

/** Size the spotlight to the picture: its own aspect ratio, as large as the window allows. */
export function fitSpotlightToImage(
  image: { width: number; height: number }, limit: { width: number; height: number }, captioned: boolean,
): SpotlightFit {
  const caption = captioned ? CAPTION : 0;
  const scale = Math.min(MAX_ENLARGE, (limit.width - 2 * PAD) / image.width, (limit.height - 2 * PAD - caption) / image.height);
  const imageWidth = Math.max(1, Math.round(image.width * scale));
  return {
    imageWidth,
    width: Math.min(limit.width, Math.max(MIN_WIDTH, imageWidth + 2 * PAD)),
    height: Math.min(limit.height, Math.max(MIN_HEIGHT, Math.round(image.height * scale) + 2 * PAD + caption)),
  };
}
