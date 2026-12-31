import { useMemo } from "react";
import type { ChartBar } from "../../../../shared/utils/chart/series/chartSeriesTiers";
import type { PublicMarketData } from "../../../../shared/utils/market/sessions/prices/yahooMarket";
import { sidebarEarnings } from "../../../../shared/utils/market/sessions/quotes/sidebarMarket";
import { useMediaQuery } from "../../../../shared/utils/ui/layout/useMediaQuery";
import { fiftyTwoWeekRange, formatShares, recentVolumes } from "./todayModel";
import { VolumeHistogram, YearScale, type Tone } from "./TodayInstruments";
import "./todayPanel.css";

/** "1 DTE" next to a row of timeframe buttons reads as a range; say it in words. */
const whenLabel = (dte: string) => {
  const days = Number.parseInt(dte, 10);
  return dte === "TODAY" ? "Today" : days === 1 ? "Tomorrow" : `in ${days} days`;
};

/** $478.9M: one decimal is all a phone line has room for. */
const compactDollars = (value: number) => value >= 1e9 ? `$${(value / 1e9).toFixed(1)}B`
  : value >= 1e6 ? `$${(value / 1e6).toFixed(1)}M` : `$${(value / 1e3).toFixed(0)}K`;

/** Phone-only readouts under the dashboard chart. The chart already shows
 * the day, so this adds only what it cannot: volume against normal, where
 * the price sits in its year, the next earnings date and the company's size.
 * Each readout is one label, one figure with its qualifier, one picture. */
export function PublicTodayPanel({ market, price, previousClose, dailyBars, now }: {
  market: PublicMarketData | null;
  price: number | null;
  previousClose: number | null;
  dailyBars: readonly ChartBar[];
  now: number;
}) {
  const mobile = useMediaQuery("(max-width: 760px)");
  const quote = market?.quote;
  const year = useMemo(() => fiftyTwoWeekRange(dailyBars, now, quote), [dailyBars, now, quote]);
  const volume = useMemo(() => recentVolumes(dailyBars, quote?.timestamp ?? now, quote?.volume ?? 0),
    [dailyBars, quote, now]);
  if (!mobile || !market || !quote) return null;

  const change = price != null && previousClose ? (price - previousClose) / previousClose : null;
  const tone: Tone = change == null ? "neutral" : change >= 0 ? "up" : "down";
  const earnings = sidebarEarnings(market.nextEarningsDate ? new Date(market.nextEarningsDate) : null, now);
  const earningsDay = earnings.estimated ? `Est. ${earnings.short}` : earnings.short;
  const offHigh = year && price != null ? Math.max(0, Math.round((1 - price / year.high) * 100)) : null;

  return <section className="today-panel" aria-label="Today">
    <div className="today-pair">
      {volume.today > 0 && <div className="today-module">
        <span className="today-caption">Volume</span>
        <span className="today-figure">{formatShares(volume.today)}
          {volume.average && <small>{(volume.today / volume.average).toFixed(2)}× avg</small>}</span>
        <VolumeHistogram {...volume} tone={tone} />
      </div>}
      {year && price != null && offHigh != null && <div className="today-module">
        <span className="today-caption">52 week</span>
        <span className="today-figure">{offHigh === 0 ? "High" : `−${offHigh}%`}
          {offHigh > 0 && <small>from high</small>}</span>
        <YearScale low={year.low} high={year.high} price={price} />
      </div>}
    </div>

    <div className="today-strip">
      <span className="today-strip-item">
        <span className="today-caption">Earnings</span>{earningsDay}
        <b className="today-when">{whenLabel(earnings.dte)}</b>
      </span>
      {market.marketCap ? <span className="today-strip-item">
        <span className="today-caption">Mcap</span>{compactDollars(market.marketCap)}
      </span> : null}
    </div>
  </section>;
}
