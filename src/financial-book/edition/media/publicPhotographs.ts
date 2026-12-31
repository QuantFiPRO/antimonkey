import { FINANCIAL_BOOK_IMAGES, type FinancialBookPageId } from "../state/config";
import { prepareBookPhotograph, type FinancialBookPhotographSource } from "./photographs";

/** Committed, owner-authorized derivatives only. No filesystem adapter or original references. */
const urls = import.meta.glob<string>("../../../assets/photographs/public-photo-*.jpg", { eager: true, query: "?url&no-inline", import: "default" });
const sources = new Map<string, FinancialBookPhotographSource>();
for (const record of FINANCIAL_BOOK_IMAGES) {
  if (record.assignment === "unassigned" || record.assignment === "future-history") continue;
  const dataUri = urls[`../../../assets/photographs/public-photo-${record.id}.jpg`];
  // This copy ships no photographs; a page without one keeps its plain mount.
  if (!record.publicDistributionAllowed || !dataUri) continue;
  sources.set(record.assignment, {
    imageId: record.id, dataUri,
    // Address redaction is baked into the emitted derivative; mark it applied.
    ...(record.requiredCrop ? { requiredCrop: [0, 0, 1, 1] as const } : {}),
    compositionCrop: record.compositionCrop, gamma: record.gamma,
  });
}

export const publicPhotographForPage = (pageId: FinancialBookPageId) => prepareBookPhotograph(sources.get(pageId));
export const publicCoverPhotograph = () => prepareBookPhotograph(sources.get("front-cover"));
