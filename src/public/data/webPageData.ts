/**
 * The web implementation of the page data contract. Everything is a static file
 * under /data/public/, written at build time by scripts/web/data/export-public-data.mjs.
 * The calendar can also use a read-only public server feed; no Tauri or private
 * host enters the public bundle.
 *
 * Prices come from the committed Yahoo market snapshot (daily bars back to 2000),
 * so they are already split-adjusted: no split events, and no separate "recent
 * bars" feed on top of them.
 */
import type { DailyPrice, OHLCVPoint } from "../../shared/support/model/types";
import type { PublicMarketData } from "../../shared/utils/market/sessions/prices/yahooMarket";
import type { PageData } from "../../shared/support/pageData/contract";
import { validateChartSnapshot, type ChartSnapshot } from "../../shared/utils/chart/series/chartSeries";
import { toSessionDate } from "../../shared/utils/market/historical/historical";
import {
  publicCalendarEvents,
  publicProjects,
  publicTranscripts,
  toProjectRecord,
  toTimelineRecord,
  toTranscriptRecord,
} from "./publicData";

const BASE = "/data/public";

async function loadJson<T>(name: string, fallback: T): Promise<T> {
  try {
    const res = await fetch(`${BASE}/${name}`);
    if (!res.ok) return fallback;
    return (await res.json()) as T;
  } catch {
    return fallback;
  }
}

const once = <T>(load: () => Promise<T>): (() => Promise<T>) => {
  let pending: Promise<T> | null = null;
  return () => (pending ??= load());
};

const snapshot = once(async (): Promise<ChartSnapshot | null> => validateChartSnapshot(await loadJson<unknown>("chart.json", null)));

async function dailyBars(symbol: string): Promise<OHLCVPoint[]> {
  const chart = await snapshot();
  if (!chart || chart.symbol !== symbol) return [];
  return chart.tiers["1d"].map((bar) => ({
    time: new Date(bar.time).toISOString(),
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume,
  }));
}

// Each list is rebuilt key by key from the public shapes, so only approved fields
// reach a page even if a static file carried more.
const transcripts = once(async () => publicTranscripts(await loadJson<unknown>("transcripts.json", [])).map(toTranscriptRecord));
const projects = once(async () => publicProjects(await loadJson<unknown>("projects.json", [])).map(toProjectRecord));
let lastCalendar: ReturnType<typeof toTimelineRecord>[] | null = null;
// antimonkey.app has no live calendar feed: after its 404 the snapshot is the only source, so the rest of the
// visit stops spending a Worker request on every calendar read.
let noLiveCalendar = false;
async function calendar() {
  if (noLiveCalendar) return lastCalendar ??= publicCalendarEvents(await loadJson<unknown>("calendar.json", [])).map(toTimelineRecord);
  try {
    const response = await fetch("/api/calendar", { cache: "no-store" });
    if (response.status === 404) noLiveCalendar = true;
    if (response.ok && response.headers.get("content-type")?.includes("application/json")) {
      const records: unknown = await response.json();
      if (Array.isArray(records)) return lastCalendar = publicCalendarEvents(records).map(event => ({ ...toTimelineRecord(event), collectionId: "public-live" }));
    }
  } catch { /* Expected fallback: Use the published build snapshot when the live calendar feed is unavailable. */ }
  return lastCalendar ??= publicCalendarEvents(await loadJson<unknown>("calendar.json", [])).map(toTimelineRecord);
}

const fileUrl = (kind: "projects" | "calendar", id: string, name: string) =>
  `${BASE}/files/${kind}/${id}/${encodeURIComponent(name)}`;

export const webPageData: PageData = {
  edition: "web",

  transcripts,

  projects,
  projectPictureUrl: (project) => (project.picture ? fileUrl("projects", project.id, project.picture) : null),

  timeline: calendar,
  timelineImageUrl: (event) => (event.image ? event.collectionId === "public-live"
    ? `/api/calendar/files/${event.id}/${encodeURIComponent(event.image)}` : fileUrl("calendar", event.id, event.image) : null),
  async dailyPrices(symbol): Promise<DailyPrice[]> {
    const prices: DailyPrice[] = (await dailyBars(symbol)).map((point) => ({
      date: toSessionDate(point.time),
      close: point.close,
      pctChange: 0,
    }));
    for (let i = 1; i < prices.length; i++) {
      if (prices[i - 1].close > 0) prices[i].pctChange = ((prices[i].close - prices[i - 1].close) / prices[i - 1].close) * 100;
    }
    return prices;
  },

  dailyHistory: dailyBars,
  recentDailyBars: async () => [],
  splitEvents: async () => [],

  chartSnapshot: (symbol) => snapshot().then((chart) => (chart && chart.symbol === symbol ? chart : null)),
};

/** Calendar, transcript closes and Historical share the dashboard's public feed.
 * Preserve the approved older history and replace sessions supplied by the feed.
 */
export function withPublicMarket(market: PublicMarketData | null): PageData {
  if (!market) return webPageData;
  const history = async (symbol: string): Promise<OHLCVPoint[]> => {
    if (symbol !== market.symbol) return [];
    const bySession = new Map((await dailyBars(symbol)).map(bar => [toSessionDate(bar.time), bar]));
    for (const bar of market.tiers["1d"]) {
      const time = new Date(bar.time).toISOString();
      bySession.set(toSessionDate(time), { ...bar, time });
    }
    return [...bySession.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, bar]) => bar);
  };
  return {
    ...webPageData,
    dailyHistory: history,
    async dailyPrices(symbol) {
      const bars = await history(symbol);
      return bars.map((bar, index) => ({ date: toSessionDate(bar.time), close: bar.close,
        pctChange: index > 0 && bars[index - 1].close > 0 ? (bar.close / bars[index - 1].close - 1) * 100 : 0 }));
    },
  };
}
