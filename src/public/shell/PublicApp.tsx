import { useEffect, useMemo, useState, type ReactNode } from "react";
import { isPublicPage, publicPageFromHash, type PublicPageId } from "./publicPages";
import { PUBLIC_PAGE_VIEWS } from "./publicPageViews";
import { PublicSidebar } from "./PublicSidebar";
import { isMarketOpen } from "../../shared/utils/ui/formatters";
import { AntimonkeyConfigProvider } from "../../shared/support/theme/AntimonkeyConfigProvider";
import { PageDataProvider } from "../../shared/support/pageData/PageDataContext";
import { withPublicMarket } from "../data/webPageData";
import { PublicMarketProvider, usePublicMarket } from "../markets/market/PublicMarketContext";
import { ImageExportPreviewHost } from "../../shared/components/charts/export/ImageExportPreview";
import { AppShell } from "../../shared/components/shell/navigation/AppShell";
import { sharedPageBackground } from "../../shared/components/shell/background/pageBackgrounds";

function pageFromLocation(): PublicPageId {
  return publicPageFromHash(window.location.hash);
}

export function PublicApp() {
  const [activePage, setActivePage] = useState<PublicPageId>(pageFromLocation);
  const [marketOpen, setMarketOpen] = useState(isMarketOpen);

  useEffect(() => {
    const onHashChange = () => setActivePage(pageFromLocation());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setMarketOpen(isMarketOpen()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const navigate = (page: string) => {
    if (!isPublicPage(page) || page === activePage) return;
    window.location.hash = page;
  };

  return (
    <AntimonkeyConfigProvider>
        <PublicMarketProvider>
        <PublicPageData>
        <AppShell
          background={sharedPageBackground(activePage)}
          sidebar={<PublicSidebar activeId={activePage} onNavigate={navigate} marketOpen={marketOpen} />}
        >
          {PUBLIC_PAGE_VIEWS[activePage].view}
        </AppShell>
        <ImageExportPreviewHost />
        </PublicPageData>
        </PublicMarketProvider>
    </AntimonkeyConfigProvider>
  );
}

function PublicPageData({ children }: { children: ReactNode }) {
  const { data } = usePublicMarket();
  const provider = useMemo(() => withPublicMarket(data), [data]);
  return <PageDataProvider value={provider}>{children}</PageDataProvider>;
}
