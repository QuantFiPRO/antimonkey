/**
 * The data boundary for the pages both builds ship (Dashboard, Calendar,
 * Transcripts, Projects, Historical).
 *
 * The page UI reads everything through `usePageData()`; it never imports the
 * desktop data layer (`src/desktop/api/*`: Tauri, PocketBase, InfluxDB, the options
 * tape). Each build supplies its own implementation:
 *
 *   shared page UI  ->  PageData  ->  desktop (src/desktop/shell/desktopPageData.tsx)
 *                                 ->  web     (src/public/data/webPageData.ts)
 *
 * This module and `PageDataContext.tsx` ship in the public bundle, so they may
 * only use types and values that are safe there.
 */
import type { ComponentType } from "react";
import type {
  DailyPrice,
  OHLCVPoint,
  ProjectRecord,
  TimelineRecord,
  TranscriptRecord,
} from "../model/types";
import type { ChartSnapshot } from "../../utils/chart/series/chartSeries";
import type { SplitEvent } from "../../utils/market/historical/historical";
import type { FlowTotals } from "../../utils/market/options/flow/optionsFlow";
import type { CalendarDayModalProps } from "../../components/views/calendar/grid/shared/calendarShared";

/** Options-tape premium per ET session. Desktop only: the tape is private. */
export interface OptionsFlowSource {
  /** What is already cached, so the table can paint without waiting. */
  peek(): Map<string, FlowTotals>;
  /** Empty for a symbol the tape does not cover. */
  load(symbol: string): Promise<Map<string, FlowTotals>>;
}

/** Calendar authoring. Desktop only: the public calendar is read-only. */
export interface TimelineEditing {
  deleteEvent(id: string): Promise<boolean>;
  /** The create/edit dialog; it owns its own writes. */
  DayModal: ComponentType<CalendarDayModalProps>;
}

export interface PageData {
  edition: "desktop" | "web";

  // Transcripts
  transcripts(signal?: AbortSignal): Promise<TranscriptRecord[]>;
  transcriptIndex?(signal?: AbortSignal): Promise<TranscriptRecord[]>;
  transcriptById?(id: string, signal?: AbortSignal): Promise<TranscriptRecord>;

  // Projects
  projects(): Promise<ProjectRecord[]>;
  projectPictureUrl(project: Pick<ProjectRecord, "collectionId" | "id" | "picture">): string | null;

  // Calendar
  timeline(): Promise<TimelineRecord[]>;
  timelineImageUrl(event: Pick<TimelineRecord, "collectionId" | "id" | "image">): string | null;
  dailyPrices(symbol: string): Promise<DailyPrice[]>;
  /** Present only where events can be written. */
  timelineEditing?: TimelineEditing;

  // Historical (and the close column on Transcripts)
  dailyHistory(symbol: string): Promise<OHLCVPoint[]>;
  recentDailyBars(symbol: string): Promise<OHLCVPoint[]>;
  splitEvents(symbol: string): Promise<SplitEvent[]>;
  /** Optional private snapshot of dated common-share observations. */
  sharesHistory?(symbol: string): readonly import("../../utils/market/historical/series/historicalMarketCap").ShareObservation[];
  /** Optional persisted backfill (estimated caps, recovered ranges); null when the symbol has none. */
  historicalBackfill?(symbol: string): Promise<import("../../utils/market/historical/series/historicalMarketCap").HistoricalBackfill | null>;
  /** Present only where the private options tape is reachable. */
  optionsFlow?: OptionsFlowSource;

  // Dashboard
  chartSnapshot(symbol: string): Promise<ChartSnapshot | null>;
}
