/** The one line a reader sees when the 3D binder cannot run; the text, tables and sources stay usable. */
export const BOOK_UNAVAILABLE = "The 3D view is unavailable. Financial text, tables and sources remain available.";

/**
 * A scene failure is logged for diagnosis and replaced with the quiet notice. Raw
 * engine messages (a CSP refusal quoting the whole policy, a WebGL error) never
 * reach the page.
 */
export function quietBookFailure(reason: unknown): string {
  console.error("[financial-book] 3D view failed", reason);
  return BOOK_UNAVAILABLE;
}
