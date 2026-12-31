import { AppSidebar } from "../../shared/components/shell/navigation/sidebar/AppSidebar";
import { PUBLIC_PAGES } from "./publicPages";
import { PUBLIC_PAGE_VIEWS } from "./publicPageViews";
import { usePublicMarket } from "../markets/market/PublicMarketContext";
import { averageSidebarVolume, sidebarEarnings } from "../../shared/utils/market/sessions/quotes/sidebarMarket";
import { sessionQuote } from "../../shared/utils/market/sessions/quotes/sessionQuote";

export function PublicSidebar({ activeId, onNavigate, marketOpen }: {
  activeId: string;
  onNavigate: (id: string) => void;
  marketOpen: boolean;
}) {
  const { data, loading, refreshing, error } = usePublicMarket();
  const display = data ? sessionQuote(data.quote, data.tiers, data.fetchedAt) : null;
  return <AppSidebar activeId={activeId} onNavigate={onNavigate} edition="web"
    items={PUBLIC_PAGES.map(page => ({ ...page, icon: PUBLIC_PAGE_VIEWS[page.id].icon }))}
    quote={data ? { ...data.quote, marketCap: data.marketCap,
      price: display?.price ?? data.quote.price, changePercent: display ? display.changePercent : data.quote.changePercent,
      regularClose: display?.regularClose?.price ?? null,
      avg5D: averageSidebarVolume(data.tiers["1d"], 5), avg30D: averageSidebarVolume(data.tiers["1d"], 30), avg90D: averageSidebarVolume(data.tiers["1d"], 90),
    } : null}
    earnings={sidebarEarnings(data?.nextEarningsDate ? new Date(data.nextEarningsDate) : null)}
    loading={loading} loadingLabel={error ?? "Loading quote"} refreshing={refreshing}
    marketOpen={marketOpen} footerLabel={error ? "Unavailable" : null} />;
}
