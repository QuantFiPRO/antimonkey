export const STARTUP_INTRO_VIEWS_KEY = "antimonkey:startup-intro-views";
/** A visitor sees the welcome this many times; every load after that opens straight on the app. */
export const STARTUP_INTRO_MAX_VIEWS = 5;

type ViewStore = Pick<Storage, "getItem" | "setItem">;

/** Decide whether this load plays the welcome, and count it when it does. Call once per page
 *  load, outside React, so StrictMode's double render cannot count a single view twice. When
 *  storage is unavailable the welcome plays, since there is nothing to remember a view with. */
export function claimStartupIntroView(store?: ViewStore): boolean {
  try {
    const storage = store ?? window.localStorage;
    const seen = Number.parseInt(storage.getItem(STARTUP_INTRO_VIEWS_KEY) ?? "", 10);
    const views = Number.isFinite(seen) && seen > 0 ? seen : 0;
    if (views >= STARTUP_INTRO_MAX_VIEWS) return false;
    storage.setItem(STARTUP_INTRO_VIEWS_KEY, String(views + 1));
    return true;
  } catch {
    return true;
  }
}
