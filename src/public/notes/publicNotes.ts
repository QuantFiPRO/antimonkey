import type { ContentIdea } from "../../shared/support/model/types";

export type PublicNote = Pick<ContentIdea, "id" | "text" | "description" | "created" | "updated" | "pinned" | "size" | "col" | "row" | "images" | "attachment">;
const KEYS: { [K in keyof PublicNote]-?: true } = { id: true, text: true, description: true, created: true, updated: true, pinned: true, size: true, col: true, row: true, images: true, attachment: true };
export const PUBLIC_NOTE_KEYS = Object.keys(KEYS) as ReadonlyArray<keyof PublicNote>;
const text = (value: unknown) => typeof value === "string" ? value : "";
const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object";

/** The public board accepts approved fields and assets owned by that note only. */
export function publicNotes(value: unknown): PublicNote[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is Record<string, unknown> => object(item) && /^[a-z0-9]{15}$/.test(text(item.id))).map(item => {
    const id = text(item.id);
    const asset = (value: unknown): value is string => typeof value === "string" && new RegExp(`^/(?:api/notes/files|data/public/files/notes)/${id}/[A-Za-z0-9._-]+$`).test(value);
    const attachment = object(item.attachment) && asset(item.attachment.file) && ["csv", "markdown"].includes(text(item.attachment.kind)) ? {
      kind: item.attachment.kind as "csv" | "markdown", file: item.attachment.file,
      name: text(item.attachment.name), mime: text(item.attachment.mime), preview: text(item.attachment.preview),
    } : undefined;
    return {
      id, text: text(item.text), description: text(item.description), created: text(item.created), updated: text(item.updated),
      pinned: item.pinned === true,
      size: typeof item.size === "string" && /^(?:compact|standard|wide|tall|\d{1,2}(?:\.5)?x\d{1,3}(?:\.5)?)$/.test(item.size) ? item.size as ContentIdea["size"] : "standard",
      col: typeof item.col === "number" && Number.isInteger(item.col * 2) && item.col >= 1 && item.col <= 12.5 ? item.col : undefined,
      row: typeof item.row === "number" && Number.isInteger(item.row * 2) && item.row >= 1 && item.row <= 10000 ? item.row : undefined,
      images: Array.isArray(item.images) ? item.images.filter(asset) : [],
      ...(attachment ? { attachment } : {}),
    };
  });
}
