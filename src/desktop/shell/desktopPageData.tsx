/**
 * The desktop implementation of the page data contract: the Tauri-backed
 * PocketBase, InfluxDB, Yahoo and options-tape clients, plus calendar authoring.
 * Only the desktop entry imports this; the public build has its own
 * (src/public/data/webPageData.ts).
 *
 * PocketBase and InfluxDB are bring-your-own (`.env`). Without PocketBase the
 * editorial pages read the bundled public snapshot (public/data/public, the same
 * files antimonkey.app serves) read-only; without InfluxDB prices come from the
 * bundled UAMY history plus Yahoo, and options flow is absent.
 */
import { loadChartSnapshot } from "../api/markets/charts/chartSeriesCache";
import { fetchDailyHistory, fetchDailyPrices } from "../api/markets/market/influxdb";
import { OPTIONS_TAPE_SYMBOL, loadFlowTape, peekFlowTape, type FlowTape } from "../api/markets/options/optionsTape";
import {
  pocketBaseUrl,
  deleteTimelineEvent,
  fetchProjects,
  fetchTimeline,
  fetchTranscripts,
  fetchTranscriptIndex,
  fetchTranscriptById,
  timelineImageUrl,
} from "../api/pocketbase/pocketbase";
import { fetchRecentDailyBars, fetchSplitEvents } from "../api/markets/market/yahoo/yahoo";
import { CalendarDayModal } from "../../shared/components/views/calendar/day/dialogs/CalendarDayModal";
import type { FlowTotals } from "../../shared/utils/market/options/flow/optionsFlow";
import { FLOW_MAX_QUOTE_AGE_MS, summarizeFlowBySession } from "../../shared/utils/market/options/flow/optionsFlow";
import type { OptionsFlowSource, PageData } from "../../shared/support/pageData/contract";
import sharesHistory from "../data/uamySharesHistory.json";
import { loadHistoricalBackfill } from "../api/markets/market/historicalBackfill";
import { desktopIntegrations } from "../api/integrations";
import { webPageData } from "../../public/data/webPageData";
import { bundledDailyHistory, bundledDailyPrices } from "./bundledMarketData";

const NO_FLOW = new Map<string, FlowTotals>();

function flowByLoadedSession(tape: FlowTape | null): Map<string, FlowTotals> {
  if (!tape) return NO_FLOW;
  return summarizeFlowBySession(tape.prints, FLOW_MAX_QUOTE_AGE_MS, { truncated: tape.truncated });
}

const optionsFlow: OptionsFlowSource = {
  peek: () => flowByLoadedSession(peekFlowTape()),
  // The shared tape copy App prefetches at launch, so this is usually instant.
  load: async (symbol) => (symbol === OPTIONS_TAPE_SYMBOL ? flowByLoadedSession(await loadFlowTape()) : NO_FLOW),
};

const livePageData: PageData = {
  edition: "desktop",

  transcripts: fetchTranscripts,
  transcriptIndex: fetchTranscriptIndex,
  transcriptById: fetchTranscriptById,

  projects: fetchProjects,
  projectPictureUrl: (project) => {
    const base = pocketBaseUrl();
    return project.picture && base ? `${base}/api/files/${project.collectionId}/${project.id}/${project.picture}` : null;
  },

  timeline: fetchTimeline,
  timelineImageUrl,
  dailyPrices: fetchDailyPrices,
  timelineEditing: {
    deleteEvent: deleteTimelineEvent,
    DayModal: CalendarDayModal,
  },

  dailyHistory: fetchDailyHistory,
  recentDailyBars: fetchRecentDailyBars,
  splitEvents: fetchSplitEvents,
  sharesHistory: symbol => symbol === sharesHistory.symbol ? sharesHistory.observations : [],
  historicalBackfill: loadHistoricalBackfill,
  optionsFlow,

  chartSnapshot: loadChartSnapshot,
};

/** The page data for this desktop's integrations, decided once at launch. */
export function createDesktopPageData(): PageData {
  const { pocketBaseUrl: pocketBase, influx } = desktopIntegrations();
  const data: PageData = { ...livePageData };
  if (!pocketBase) {
    const { transcripts, projects, projectPictureUrl, timeline, timelineImageUrl: imageUrl } = webPageData;
    Object.assign(data, { transcripts, projects, projectPictureUrl, timeline, timelineImageUrl: imageUrl });
    delete data.transcriptIndex;
    delete data.transcriptById;
    delete data.timelineEditing;
  }
  if (!influx) {
    // Split-adjusted bars: no split events on top of them.
    Object.assign(data, { dailyHistory: bundledDailyHistory, dailyPrices: bundledDailyPrices, splitEvents: async () => [] });
    delete data.optionsFlow;
  }
  return data;
}
