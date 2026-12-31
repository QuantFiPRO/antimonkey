/**
 * Where the milestone notice sits. It is centred on the whole Foundry panel, not on
 * whatever room the top band leaves between the route tabs and the compass: centring
 * inside that remainder pushes it right of centre by half the tabs' width. When the
 * panel is too narrow for a centred notice to clear both, it drops to its own row
 * under the band, still centred.
 *
 * V15.1: up to 800 px wide, so a short milestone description reads on one line at desktop width.
 * V16: a notice carrying a photograph may grow to `photoMaxWidth`, inside the same clearances.
 */
export const NOTICE_LAYOUT = { maxWidth: 800, photoMaxWidth: 900, minWidth: 640, gap: 14, edge: 16, top: 14, below: 10 } as const;
export interface NoticePlacement {
  readonly top: number; readonly width: number; readonly inBand: boolean;
  /** The widest notice this row can hold (clear of both controls, or inside the panel edges), before any cap. */
  readonly room?: number;
}

/**
 * @param width     the panel's width
 * @param leftEdge  the right edge of the controls on the left, from the panel's left
 * @param rightEdge the left edge of the controls on the right, from the panel's left
 * @param bandBottom the bottom of the top band, from the panel's top
 */
export function noticePlacement(width: number, leftEdge: number, rightEdge: number, bandBottom: number): NoticePlacement {
  const { maxWidth, minWidth, gap, edge, top, below } = NOTICE_LAYOUT;
  // The widest notice centred on the panel that still keeps `gap` from both sides.
  const half = Math.min(width / 2 - leftEdge, rightEdge - width / 2) - gap;
  if (2 * half >= minWidth) {
    const room = Math.floor(2 * half);
    return { top, width: Math.min(maxWidth, room), inBand: true, room };
  }
  const room = Math.max(0, width - 2 * edge);
  return { top: Math.round(bandBottom + below), width: Math.min(maxWidth, room), inBand: false, room };
}
/** A notice with a photograph: a little wider than a text notice, never past the row's room. */
export const photoNoticeWidth = (placement: NoticePlacement) => Math.min(NOTICE_LAYOUT.photoMaxWidth, Math.max(placement.width, placement.room ?? placement.width));
export const samePlacement = (a: NoticePlacement, b: NoticePlacement) => a.top === b.top && a.width === b.width && a.inBand === b.inBand && a.room === b.room;
