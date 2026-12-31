import { ANALYST_REPORTS, type AnalystReport } from "../../../../shared/data/financial-book/company/analystCoverage";
import { PAGE_TEXTURE_SIZE, type PrintRect } from "../../state/config";

/**
 * The research library on the Analyst Coverage page: one two-line row per
 * report. The print renderer and the scene's raycast share these rectangles,
 * so a printed row and its click target cannot drift. Rows compress to fit
 * more reports; the binder's physical pages never change.
 */
export const ANALYST_LIBRARY = { top: 2290, bottom: 3330, maxPitch: 262, left: 170, right: 2320 } as const;

export function analystLibraryRows(reports: readonly AnalystReport[] = ANALYST_REPORTS) {
  const pitch = Math.min(ANALYST_LIBRARY.maxPitch, (ANALYST_LIBRARY.bottom - ANALYST_LIBRARY.top) / Math.max(1, reports.length));
  return reports.map((report, index) => {
    const top = ANALYST_LIBRARY.top + index * pitch;
    const rect: PrintRect = {
      x: ANALYST_LIBRARY.left / PAGE_TEXTURE_SIZE.width, y: top / PAGE_TEXTURE_SIZE.height,
      width: (ANALYST_LIBRARY.right - ANALYST_LIBRARY.left) / PAGE_TEXTURE_SIZE.width, height: (pitch - 12) / PAGE_TEXTURE_SIZE.height,
    };
    return { report, top, pitch, baseline: top + Math.min(104, pitch * .42), rect };
  });
}

/** The report row under a page UV on the library page, if any. */
export function analystRowAt(u: number, v: number, reports: readonly AnalystReport[] = ANALYST_REPORTS) {
  return analystLibraryRows(reports).find(({ rect }) => u >= rect.x && u <= rect.x + rect.width && v >= rect.y && v <= rect.y + rect.height) ?? null;
}
