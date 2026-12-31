import { FINANCIAL_BOOK_SPREADS, REGISTER_PAGE_COUNT, type FinancialBookPageId } from "./config";

/**
 * The reader's place in the binder survives leaving the Financials page and
 * restarting the app: the open spread (stored by page, so a re-paginated
 * edition lands on the same content), whether the binder is shut, and the
 * analyst report on the preview page. Storage failures never block the book.
 *
 * The place goes stale: once nobody has turned a page for BOOK_STATE_TTL_MS
 * (owner, 2026-10-15: 18 hours) the book opens on its contents again. A saved
 * place with no timestamp predates the expiry and counts as stale.
 */
const KEY = "antimonkey:financial-book";

export const BOOK_STATE_TTL_MS = 18 * 60 * 60 * 1000;

export interface StoredBookState { pageId?: FinancialBookPageId; closed?: boolean }

export function readBookState(storage: Pick<Storage, "getItem"> | null = safeStorage(), now = Date.now()): StoredBookState {
  try {
    const value = JSON.parse(storage?.getItem(KEY) ?? "{}");
    if (!value || typeof value !== "object") return {};
    const { savedAt, ...state } = value as StoredBookState & { savedAt?: unknown };
    if (typeof savedAt !== "number" || !(now - savedAt < BOOK_STATE_TTL_MS)) return {};
    return state;
  } catch { /* Expected fallback: Start at the default book position if saved state cannot be read. */ return {}; }
}

export function writeBookState(patch: StoredBookState, storage: Pick<Storage, "getItem" | "setItem"> | null = safeStorage(), now = Date.now()): void {
  try { storage?.setItem(KEY, JSON.stringify({ ...readBookState(storage, now), ...patch, savedAt: now })); } catch { /* Expected fallback: Keep the in-memory book state if storage is disabled or full. */ }
}

/**
 * The spread holding a remembered page, or the contents for an unknown one. A
 * register page beyond a re-paginated register lands on its last spread, so a
 * reader who left in the register returns to it.
 */
export function spreadForPage(pageId: string | undefined): number {
  const register = /^institutions-register-(\d+)$/.exec(pageId ?? "");
  const id = register && Number(register[1]) > REGISTER_PAGE_COUNT ? `institutions-register-${REGISTER_PAGE_COUNT}` : pageId;
  const index = FINANCIAL_BOOK_SPREADS.findIndex((spread) => spread.leftPageId === id || spread.rightPageId === id);
  return index < 0 ? 0 : index;
}

function safeStorage(): Storage | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}
