import { createContext, useContext, useLayoutEffect } from "react";

/**
 * While a page shows its loader, the orb is the page: the shell holds back the
 * page's background effect and hides its toolbar controls, so nothing
 * page-specific shows around the orb but the panel's own dark ground.
 *
 * AppShell provides `register`; each mounted PageLoader calls it once and
 * releases it on unmount. Outside a shell (tests, the book prototype) it is a
 * no-op.
 */
type Register = () => () => void;

const PageLoadingContext = createContext<Register>(() => () => {});

export const PageLoadingProvider = PageLoadingContext.Provider;

/**
 * The shell's one orb slot: a layer over the whole content panel. Every page's
 * orb is drawn there, so it lands on the same pixel on every page whatever
 * the page's own box, toolbar or padding. Null outside a shell.
 */
const PageOrbSlotContext = createContext<HTMLElement | null>(null);

export const PageOrbSlotProvider = PageOrbSlotContext.Provider;

export function usePageOrbSlot(): HTMLElement | null {
  return useContext(PageOrbSlotContext);
}

/** Mark the page as loading for as long as the calling component is mounted. */
export function usePageLoadingSignal(): void {
  const register = useContext(PageLoadingContext);
  // A layout effect, so the shell re-renders before the first paint and a
  // background never flashes up behind a fresh loader.
  useLayoutEffect(() => register(), [register]);
}
