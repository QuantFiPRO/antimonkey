import type { FinancialBookPageSide, FinancialBookPageId } from "../../state/config";

export const PAGE_TEXTURE_SIZE = { width: 2560, height: 3584 } as const;

/** One authored coordinate/physics contract shared by Blender and Three.js. */
export const FINANCIAL_BOOK_GEOMETRY = {
  pageWidth: 2.65,
  pageHeight: 3.72,
  stackFloor: 0.055,
  initialLeftSheets: 80,
  initialRightSheets: 80,
  sheetThickness: 0.0015,
  durationSeconds: 1.35,
  morphPoseCount: 32,
  fps: 60,
} as const;

/**
 * Concealed three-ring binder mechanism. Each slim ring is centred over the
 * gutter at the page-turn pivot, so the punched holes printed on every page
 * travel along the ring as a sheet turns. Depths are measured from the page
 * centre toward the head (Blender +Y); insets from the page's gutter edge.
 */
export const FINANCIAL_BOOK_BINDING = {
  ringDepths: [1.44, 0, -1.44],
  ringRadius: 0.107,
  wireRadius: 0.0085,
  holeInset: 0.099,
  holeRadius: 0.042,
} as const;

/** Punch-hole centres in print units for a page side; the gutter is inner. */
export function punchHoles(side: FinancialBookPageSide) {
  const unit = PAGE_TEXTURE_SIZE.width / FINANCIAL_BOOK_GEOMETRY.pageWidth;
  const inset = FINANCIAL_BOOK_BINDING.holeInset * unit;
  return FINANCIAL_BOOK_BINDING.ringDepths.map((depth) => ({
    x: side === "right" ? inset : PAGE_TEXTURE_SIZE.width - inset,
    y: (0.5 - depth / FINANCIAL_BOOK_GEOMETRY.pageHeight) * PAGE_TEXTURE_SIZE.height,
    radius: FINANCIAL_BOOK_BINDING.holeRadius * unit,
  }));
}

export interface PrintRect { x: number; y: number; width: number; height: number }
export type BookPageAction = "next" | "previous";

/**
 * Printed page controls in normalized, top-origin page UV coordinates. The
 * print renderer draws inside these rectangles and the scene raycasts against
 * exactly the same values, so a printed control and its hit area cannot drift.
 * The turn corners sit at the outer foot of each page. Closing belongs to
 * the hardcover, never to the printed page.
 */
export const BOOK_ACTION_RECTS = {
  next: { x: 1 - 1100 / 2560, y: 1 - 300 / 3584, width: 1100 / 2560, height: 300 / 3584 },
  previous: { x: 0, y: 1 - 300 / 3584, width: 1100 / 2560, height: 300 / 3584 },
} as const satisfies Record<BookPageAction, PrintRect>;

/** Upper outer rim of the left hardcover, clear of the paper and Index tab. */
export const COVER_CLOSE_CONTROL = { x: -2.755, y: .052, z: -1.78, size: .16 } as const;

export interface FinancialBookImage {
  id: string;
  description: string;
  attribution: string | null;
  sourceUrl: string | null;
  rights: "project-owner-public-redistribution" | "unverified-local-reference-only";
  publicDistributionAllowed: boolean;
  assignment: FinancialBookPageId | "front-cover" | "future-history" | "unassigned";
  /** Normalized x/y/width/height. Apply before any page texture uses this photograph. */
  requiredCrop?: readonly [number, number, number, number];
  redactionReason?: string;
  /** Framing for a page's photograph; editorial composition, not redaction. */
  compositionCrop?: readonly [number, number, number, number];
  /**
   * How the framed photograph sits in its page band: the vertical anchor when
   * the band is shallower than the frame, and how far the band dissolves into
   * dark stock at its head and foot (print units; 0 is a clean edge).
   */
  frame?: { anchor?: "top" | "middle" | "bottom"; fadeTop?: number; fadeBottom?: number };
  /** Midtone lift for a low-key original, applied in the neutral black-and-white print. */
  gamma?: number;
}

/** Owner explicitly authorized all supplied photographs for public redistribution, 2026-10-25. */
const LOCAL = { attribution: null, sourceUrl: null, rights: "project-owner-public-redistribution", publicDistributionAllowed: true } as const;

export const FINANCIAL_BOOK_IMAGES: readonly FinancialBookImage[] = [
  // The March 11, 2026 NYSE opening bell, framed whole: banner, group and the bell podium.
  { id: "bell-ringing", description: "Company group at the NYSE opening bell; the banner is dated March 11, 2026.", ...LOCAL, assignment: "company-overview", compositionCrop: [0, 0, 1, .86] },
  { id: "thompson-falls-smelter", description: "Thompson Falls smelter aerial; locked as the first photograph in the book.", ...LOCAL, assignment: "executive-index" },
  { id: "furnace-interior", description: "Industrial furnace/interior; exact facility and capture date remain unverified.", ...LOCAL, assignment: "income-editorial" },
  // The sign's text ends at 54.1% of the height and the address begins at 56.0%; the
  // retained crop ends between them. The band shows the building and the whole lettered
  // sign, and ends cleanly at the crop rather than fading over the sign.
  { id: "stibnite-hill-sign", description: "Stibnite Hill sign and building. Bottom address must be excluded before texture generation.", ...LOCAL, assignment: "historical-editorial", requiredCrop: [0, 0, 1, 0.55], redactionReason: "The address near the sign bottom is outside the retained crop.", frame: { anchor: "bottom", fadeTop: 360, fadeBottom: 0 } },
  { id: "bolivia-team", description: "Supplied Bolivia employee photograph; low-resolution image, capture date unverified.", ...LOCAL, assignment: "market-editorial" },
  { id: "excavation", description: "Excavator and exposed rock; location/date unverified.", ...LOCAL, assignment: "cash-flow-editorial" },
  { id: "operations-team", description: "Supplied operations employee collage; Fairbanks attribution requires verification.", ...LOCAL, assignment: "unassigned" },
  // The UAMY/USAC display beside the entrance and the NEW YORK STOCK EXCHANGE lintel stay in frame.
  { id: "nyse-building", description: "NYSE exterior with the UAMY listing display; opens the analyst coverage chapter.", ...LOCAL, assignment: "analyst-library", compositionCrop: [0, .39, 1, .40], frame: { anchor: "middle", fadeTop: 100, fadeBottom: 60 } },
  { id: "radersburg", description: "Supplied photograph of a company ceremony at Radersburg, Montana; capture date unverified.", ...LOCAL, assignment: "institutions-editorial", compositionCrop: [.075, 0, .82, 1], frame: { anchor: "middle", fadeTop: 260, fadeBottom: 300 } },
  { id: "thompson-falls-dusk", description: "Thompson Falls facility and pond at dusk; tipped onto the front cover.", ...LOCAL, assignment: "front-cover", gamma: .62 },
];

export function assertImageUsage(image: FinancialBookImage, destination: "local-preview" | "public"): void {
  if (destination === "public" && !image.publicDistributionAllowed) {
    throw new Error(`Photograph ${image.id} has no verified public redistribution permission.`);
  }
}
