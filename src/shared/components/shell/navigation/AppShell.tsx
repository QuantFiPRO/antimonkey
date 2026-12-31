import { useCallback, useState, type ReactNode } from "react";
import { PageToolbarProvider } from "./toolbar/PageToolbar";
import { PageLoadingProvider, PageOrbSlotProvider } from "../loading/pageLoading";
import "../../../styles/shell/layout/shell.css";
import { SidebarDropProvider } from "./sidebar/SidebarDropSlot";

/**
 * The inset layout both builds share: the rail on the charcoal frame, the page
 * in a darker panel in front of it, and (desktop only) a trailing rail. It
 * carries no data of its own — each build hands it the rail, the page and the
 * page's background (see pageBackgrounds.tsx: one node, or none, for the page
 * on screen).
 *
 * While any PageLoader is mounted the page is loading: its background is not
 * mounted at all and its toolbar row is hidden (kept in layout, so nothing
 * shifts when the page arrives) — the orb shows alone on the panel black.
 */
export function AppShell({
  sidebar,
  trailing,
  background = null,
  children,
}: {
  sidebar: ReactNode;
  trailing?: ReactNode;
  background?: ReactNode;
  children: ReactNode;
}) {
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  const [orbSlot, setOrbSlot] = useState<HTMLDivElement | null>(null);
  const [loaders, setLoaders] = useState(0);
  const registerLoader = useCallback(() => {
    setLoaders((count) => count + 1);
    return () => setLoaders((count) => count - 1);
  }, []);
  const loading = loaders > 0;

  return (
    <SidebarDropProvider>
    <div className="app-shell">
      {sidebar}
      <div className="app-inset">
        <main className="app-panel" data-page-loading={loading || undefined}>
          {!loading && background}
          <div ref={setToolbar} className="app-panel-toolbar" aria-hidden={loading || undefined} />
          <PageToolbarProvider value={toolbar}>
            <PageLoadingProvider value={registerLoader}>
              <PageOrbSlotProvider value={orbSlot}>
                <div className="app-panel-body">{children}</div>
              </PageOrbSlotProvider>
            </PageLoadingProvider>
          </PageToolbarProvider>
          <div ref={setOrbSlot} className="app-panel-orb" />
        </main>
      </div>
      {trailing}
    </div>
    </SidebarDropProvider>
  );
}
