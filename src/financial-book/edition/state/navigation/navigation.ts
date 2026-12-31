import { BOOK_ACTION_RECTS, FINANCIAL_BOOK_PAGES, FINANCIAL_BOOK_SPREADS, pageActions, type BookPageAction, type FinancialBookPageId, type PrintRect } from "../config";

/** A physical page index: left, right, then the next spread's left. */
export function readingPage(key: string, target: number): number | null {
  return keyboardSpread(key, target, FINANCIAL_BOOK_PAGES.length);
}

/** Keyboard destinations use the latest requested spread, including rapid reversals. */
export function keyboardSpread(key: string, target: number, count = FINANCIAL_BOOK_SPREADS.length): number | null {
  const destination = key === "ArrowRight" || key === "PageDown" ? target + 1
    : key === "ArrowLeft" || key === "PageUp" ? target - 1
      : key === "Home" ? 0 : key === "End" ? count - 1 : null;
  return destination === null ? null : Math.max(0, Math.min(count - 1, destination));
}

/**
 * Fixed publication framing: the binder, its tabs and a narrow band of desk.
 * Navigation and closing never change scale.
 */
export function bookCameraHalfHeight(aspect: number, _progress: number | null = null): number {
  return Math.max(2.035, 2.98 / Math.max(.1, aspect));
}

const contains = (rect: PrintRect, u: number, v: number) => u >= rect.x && u <= rect.x + rect.width && v >= rect.y && v <= rect.y + rect.height;

/**
 * The printed control under a page UV (top-origin). Only the outer lower
 * corners turn pages: the right page forwards, the left page back.
 */
export function printActionAt(pageId: FinancialBookPageId, u: number, v: number, singlePage = false): { action: BookPageAction; rect: PrintRect; destination?: number; page?: number; corner: { x: number; y: number } | null } | null {
  const index = FINANCIAL_BOOK_PAGES.findIndex(page => page.id === pageId);
  const actions = singlePage ? (["previous", "next"] as const).flatMap(action => {
    const page = index + (action === "next" ? 1 : -1);
    return page >= 0 && page < FINANCIAL_BOOK_PAGES.length ? [{ action, rect: BOOK_ACTION_RECTS[action], destination: Math.floor(page / 2), page }] : [];
  }) : pageActions(pageId);
  const hit = actions.find((entry) => contains(entry.rect, u, v));
  if (!hit) return null;
  return { ...hit, corner: hit.action === "next" ? { x: 1, y: 1 } : hit.action === "previous" ? { x: 0, y: 1 } : null };
}
