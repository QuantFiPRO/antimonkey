import type { QuoteData } from "../../../../support/model/types";
import type { ChartSnapshot } from "../../../chart/series/chartSeries";
import { easternClock, isTradingDate, sessionSchedule, tradingDateKey, tradingSegment } from "../tradingSessions";

export interface RegularClose { price: number; time: number }
const valid = (value: number | undefined | null): value is number => value != null && Number.isFinite(value) && value > 0;
const percent = (price: number | null, baseline: number | null) => price != null && baseline != null && baseline > 0 ? (price - baseline) / baseline * 100 : null;

/** Display values only. Keep the provider's regular quote and all OHLCV intact;
 * a genuine later minute observation may supply the displayed extended price. */
export function sessionQuote(quote: QuoteData | null, tiers: ChartSnapshot["tiers"] | null | undefined, now: number) {
  const daily = (tiers?.["1d"] ?? []).filter(bar => bar.time <= now && valid(bar.close)).sort((a, b) => a.time - b.time);
  const minutes = (tiers?.["1m"] ?? []).filter(bar => bar.time <= now && valid(bar.close));
  const lastDaily = daily[daily.length - 1];
  const rawTime = quote?.timestamp;
  const usableQuote = quote && valid(quote.price) && (rawTime == null || Number.isFinite(rawTime) && rawTime <= now) ? quote : null;
  const quoteKey = rawTime != null && usableQuote ? easternClock(rawTime).key : lastDaily ? easternClock(lastDaily.time).key : null;
  const minute = minutes.reduce<typeof minutes[number] | undefined>((last, bar) => !last || bar.time > last.time ? bar : last, undefined);
  const minuteIsNewer = minute && (!usableQuote || (quoteKey == null || tradingDateKey(minute.time) >= quoteKey) && (rawTime == null || minute.time > rawTime));
  const price = minuteIsNewer ? minute.close : usableQuote?.price ?? lastDaily?.close ?? null;
  const timestamp = minuteIsNewer ? minute.time : usableQuote?.timestamp ?? lastDaily?.time ?? null;
  const key = timestamp != null ? tradingDateKey(timestamp) : quoteKey;
  let regularClose: RegularClose | null = null;
  for (const bar of daily) {
    const date = easternClock(bar.time).key, close = sessionSchedule(date).close;
    if (isTradingDate(date) && now >= close) regularClose = { price: bar.close, time: close };
  }
  // regularMarketTime can be a few seconds after the auction. It is explicitly
  // a regular-session quote; do not misclassify that timestamp as an AH trade.
  if (usableQuote && rawTime != null && quoteKey) {
    const close = sessionSchedule(quoteKey).close;
    if (isTradingDate(quoteKey) && now >= close && rawTime >= close && rawTime <= close + 300_000
      && (!regularClose || close >= regularClose.time)) regularClose = { price: usableQuote.price, time: close };
  }
  const prior = key ? [...daily].reverse().find(bar => easternClock(bar.time).key < key) : undefined;
  const recentPrior = prior && timestamp != null && timestamp - prior.time <= 5 * 86_400_000 ? prior.close : null;
  const previousClose = key === quoteKey && valid(usableQuote?.previousClose) ? usableQuote.previousClose : recentPrior;
  const currentDaily = key ? [...daily].reverse().find(bar => easternClock(bar.time).key === key) : undefined;
  const regularPrice = key === quoteKey && usableQuote ? usableQuote.price : currentDaily?.close ?? price;
  const segment = timestamp != null ? tradingSegment(timestamp) : null;
  const extended = !!minuteIsNewer && (segment === "afterhours" || segment === "overnight");
  // An older completed day cannot masquerade as this day's after-hours base.
  if (segment === "afterhours" && timestamp != null && regularClose
    && easternClock(regularClose.time).key !== easternClock(timestamp).key) regularClose = null;
  const changePercent = extended ? percent(price, regularClose?.price ?? null)
    : percent(price, previousClose) ?? usableQuote?.changePercent ?? null;
  return {
    price, timestamp, previousClose, regularClose,
    regularChangePercent: percent(regularPrice, previousClose),
    changePercent,
  };
}
