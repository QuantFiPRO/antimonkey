import type { FinancialBookSnapshot } from "../../../shared/data/financial-book/schema/schema";
import type { ShareholderLetterPage } from "../../../shared/data/financial-book/company/shareholderLetter";
import type { FinancialMode } from "../../../shared/utils/market/financials/financials";
import { assertImageUsage, FINANCIAL_BOOK_IMAGES, type FinancialBookPageId } from "../../edition/state/config";
import { EVIDENCE_MARKS } from "../../edition/content/content";
import { hairline, label, labelWidth, paragraph, text, textColumn } from "../svg";
import { measureText } from "../typeset";
import { TYPE, type Palette } from "../theme";

export interface PagePhotograph { imageId: string; dataUri: string; cropApplied: boolean }
export interface RenderPageOptions {
  pageId: FinancialBookPageId;
  snapshot: FinancialBookSnapshot;
  mode?: FinancialMode;
  periodKey?: string;
  photo?: PagePhotograph;
  /** The official USAC lockup (red peaks, white type on black), embedded once by the asset adapter. */
  logoDataUri?: string;
  /** Private desktop letterhead as printed on the supplied letter; the lockup stands in otherwise. */
  letterheadDataUri?: string;
  /** Private desktop signature from the supplied letter; never in the public edition. */
  signatureDataUri?: string;
  destination?: "local-preview" | "public";
  /** Supplied-PDF text comes exclusively from the private desktop adapter. */
  letterPages?: readonly ShareholderLetterPage[];
  /** The report shown on the Analyst Coverage preview page. */
  /** Private desktop first-page renders of supplied analyst reports, by report id. */
  analystCovers?: Readonly<Record<string, string>>;
}

export interface PageContext {
  options: RenderPageOptions;
  pageId: FinancialBookPageId;
  tone: "light" | "dark";
  p: Palette;
  column: ReturnType<typeof textColumn>;
}

const RASTER_URI = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export const isRasterUri = (value: string | undefined) => !!value && RASTER_URI.test(value);

export function photoMarkup(options: RenderPageOptions, x: number, y: number, width: number, height: number, focus = "xMidYMid") {
  if (!options.photo) return "";
  const record = FINANCIAL_BOOK_IMAGES.find((image) => image.id === options.photo!.imageId);
  if (!record) throw new Error("Unknown photograph. Register provenance and rights in the image manifest first.");
  if (options.pageId === "executive-index" && record.id !== "thompson-falls-smelter") throw new Error("The opening photograph is locked to the Thompson Falls smelter reference.");
  assertImageUsage(record, options.destination ?? "local-preview");
  if (record.requiredCrop && !options.photo.cropApplied) throw new Error(`Required address crop was not applied to ${record.id}.`);
  if (!RASTER_URI.test(options.photo.dataUri)) throw new Error("Page photographs must be preprocessed raster data URIs.");
  return `<image x="${x}" y="${y}" width="${width}" height="${height}" href="${options.photo.dataUri}" preserveAspectRatio="${focus} slice"/>`;
}

/** The official lockup's painted box inside its 1500 × 900 black frame. */
export const LOCKUP_BOX = { x: 100, y: 305, width: 1285, height: 275 } as const;

/**
 * The official USAC lockup — red peaks, white USAC, US ANTIMONY — on a dark
 * page. Screen blending drops the file's black field, so only the mark prints.
 */
export function logoMarkup(options: RenderPageOptions, centerX: number, y: number, width: number) {
  if (!options.logoDataUri) return "";
  if (!RASTER_URI.test(options.logoDataUri)) throw new Error("USAC logo must be an embedded raster data URI.");
  const height = width * LOCKUP_BOX.height / LOCKUP_BOX.width;
  return `<svg id="usac-authentic-logo" x="${centerX - width / 2}" y="${y}" width="${width}" height="${height}" viewBox="${LOCKUP_BOX.x} ${LOCKUP_BOX.y} ${LOCKUP_BOX.width} ${LOCKUP_BOX.height}"><image width="1500" height="900" href="${options.logoDataUri}" style="mix-blend-mode:screen"/></svg>`;
}

/**
 * The letterhead exactly as the supplied letter prints it, when the private
 * adapter provides it; otherwise the official lockup recoloured for paper.
 */
export function letterheadMarkup(options: RenderPageOptions, centerX: number, y: number, width: number) {
  if (options.letterheadDataUri) {
    if (!RASTER_URI.test(options.letterheadDataUri)) throw new Error("USAC letterhead must be an embedded raster data URI.");
    // The source mark is 405 × 262 with an alpha channel.
    const height = width * 262 / 405;
    return `<image id="usac-letterhead" x="${centerX - width / 2}" y="${y}" width="${width}" height="${height}" href="${options.letterheadDataUri}"/>`;
  }
  if (!options.logoDataUri || !RASTER_URI.test(options.logoDataUri)) return "";
  const height = width * LOCKUP_BOX.height / LOCKUP_BOX.width;
  return `<svg id="usac-letterhead" x="${centerX - width / 2}" y="${y}" width="${width}" height="${height}" viewBox="${LOCKUP_BOX.x} ${LOCKUP_BOX.y} ${LOCKUP_BOX.width} ${LOCKUP_BOX.height}"><image width="1500" height="900" href="${options.logoDataUri}" filter="url(#letterhead)"/></svg>`;
}

/** Title baseline of every light research page; units sit just beneath it. */
export const TITLE_BASELINE = 420;
export const CONTENT_START = 560;

/** Baseline of the thin rule a data page carries directly beneath its title. */
export const TITLE_RULE = TITLE_BASELINE + 64;

/**
 * Page title and an optional unit line. No descriptive subtitles: the page
 * shows what it is. Data pages (records, charts, ledgers) set the title on a
 * thin light-grey rule, so their body reads as one composed table.
 */
const unitsBeside = (context: PageContext, title: string, units?: string) =>
  !units || measureText(title, TYPE.pageTitle, "serif") + labelWidth(units, 42, 4) + 80 < context.column.width;

/** Where a title block's rule falls: beneath the title, or beneath units set under it. */
export const titleRuleY = (context: PageContext, title: string, units?: string) =>
  unitsBeside(context, title, units) ? TITLE_RULE : TITLE_BASELINE + 126;

export function titleBlock(context: PageContext, title: string, units?: string, options: { rule?: boolean } = {}) {
  const { column, p } = context;
  let svg = text(title, column.left - 6, TITLE_BASELINE, TYPE.pageTitle, { face: "serif", fill: p.ink, attributes: 'data-role="page-title"' });
  // Units share the title line when they fit beside it, otherwise sit just beneath,
  // and the rule then closes the heading below them.
  const beside = unitsBeside(context, title, units);
  const rule = titleRuleY(context, title, units);
  if (options.rule) svg += `<path d="M${column.left} ${rule}H${column.right}" stroke="#bcb9b1" stroke-width="2.2" data-role="title-rule"/>`;
  if (!units) return svg;
  return svg + (beside ? label(units, column.right, TITLE_BASELINE - 4, 40, p.ink3, "end", 4) : label(units, column.left, TITLE_BASELINE + 84, 40, p.ink3, "start", 4));
}

export function sectionTitle(context: PageContext, value: string, y: number, note?: string) {
  const { column, p } = context;
  let svg = text(value, column.left - 3, y, TYPE.sectionTitle, { face: "serif", fill: p.ink });
  if (note) svg += label(note, column.right, y - 6, 42, p.ink3, "end", 4);
  return svg + hairline(column.left, y + 34, column.right, p.rule, 2.2, .7);
}

/** One-line legend for derived quarters, printed only where a mark appears. */
export function evidenceLegend(context: PageContext, marks: readonly string[], y: number) {
  const { column, p } = context;
  const lines = Object.values(EVIDENCE_MARKS).filter((entry) => entry.printed && marks.includes(entry.mark)).map((entry) => `${entry.mark} ${entry.text}`);
  let svg = "", cursor = y;
  for (const line of lines) {
    const block = paragraph(line, column.left, cursor, column.width, TYPE.note, 76, { face: "sans", fill: p.ink3 });
    svg += block.svg; cursor = block.bottom + 76;
  }
  return { svg, bottom: lines.length ? cursor - 76 : y - 76 };
}

export function longDate(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}
