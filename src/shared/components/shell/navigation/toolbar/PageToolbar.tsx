import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * The content panel's toolbar row, supplied by AppShell. A page never looks
 * the row up in the document: it is handed down, so it exists only inside the
 * shell that owns it, in either build.
 */
const PageToolbarContext = createContext<HTMLElement | null>(null);

export const PageToolbarProvider = PageToolbarContext.Provider;

/** The toolbar row element, or null until the shell has mounted it. */
export function usePageToolbarTarget(): HTMLElement | null {
  return useContext(PageToolbarContext);
}

/**
 * A page's contextual controls, rendered into the top of the inset content
 * panel. The page owns them — state, handlers and layout — and the shell owns
 * where they sit. `className` lays the controls out; `.page-toolbar` only
 * supplies zero-specificity flex defaults.
 */
export function PageToolbar({
  children,
  className = "",
  label = "Page controls",
}: {
  children: ReactNode;
  className?: string;
  label?: string;
}) {
  const target = usePageToolbarTarget();
  if (!target) return null;
  return createPortal(
    <div className={`page-toolbar${className ? ` ${className}` : ""}`} role="group" aria-label={label}>
      {children}
    </div>,
    target,
  );
}
