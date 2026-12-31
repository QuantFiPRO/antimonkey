export const IMAGE_DRAG_TYPE = "application/x-lexical-drag";

/** MDXEditor's move payload omits dimensions. Enrich it before its native drop
 * handler recreates the image node, so moving a resized image is lossless. */
export function preserveDraggedImageSize(transfer: Pick<DataTransfer, "getData" | "setData">, image: HTMLImageElement | null): void {
  const raw = transfer.getData(IMAGE_DRAG_TYPE);
  if (!raw || !image) return;
  try {
    const payload = JSON.parse(raw);
    if (payload.type !== "image" || !payload.data) return;
    for (const key of ["width", "height"] as const) {
      const value = Number(image.getAttribute(key));
      if (Number.isFinite(value) && value > 0) payload.data[key] = value;
    }
    transfer.setData(IMAGE_DRAG_TYPE, JSON.stringify(payload));
  } catch { /* Expected fallback: Leave non-editor drag payloads to the normal drop handler. */ }
}
