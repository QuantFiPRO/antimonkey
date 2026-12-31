import { fetchFlowHistoryPrints } from "./optionsTapeQuery";

/** The one underlying this tape holds. Nothing else may be joined to it. */
export const OPTIONS_TAPE_SYMBOL = "UAMY";

export type TradeSide =
  | "below_bid" | "at_bid" | "below_mid" | "mid"
  | "above_mid" | "at_ask" | "above_ask" | "outside_quote" | "unknown";

export type QuoteSource = "websocket_nbbo" | "rest_nbbo" | "snapshot_cache" | "none";
export type CaptureSource = "live_websocket" | "rest_recovery";

export interface OptionPrint {
  time: string;
  contract: string;
  expiration: string;
  right: "call" | "put";
  strike: number;
  price: number;
  size: number;
  premium: number;
  exchange: number | null;
  conditions: string | null;
  /** NBBO at or before the print. Null when no such quote existed. */
  bid: number | null;
  ask: number | null;
  bidSize: number | null;
  askSize: number | null;
  mid: number | null;
  spread: number | null;
  spreadPct: number | null;
  /** How stale the matched quote was, in ms. Null when unmatched. */
  quoteAgeMs: number | null;
  quoteSource: QuoteSource | null;
  side: TradeSide | null;
  captureSource: CaptureSource | null;
  /** Live capture only — absent on REST-recovered prints. */
  iv: number | null;
  delta: number | null;
  gamma: number | null;
  openInterest: number | null;
  spot: number | null;
}

/**
 * One shared, in-memory copy of the retained tape (the flow fields only).
 *
 * The Options page and the Historical page's flow columns read from it on
 * demand. A copy older than `FLOW_TAPE_TTL_MS` is refreshed on the
 * next request while callers keep drawing the one they already have.
 */
const FLOW_TAPE_TTL_MS = 5 * 60_000;

export interface FlowTape {
  prints: OptionPrint[];
  truncated: boolean;
  fetchedAt: number;
}

let flowTapeCache: FlowTape | null = null;
let flowTapeInflight: Promise<FlowTape> | null = null;

/** The cached tape, if any has loaded yet — never triggers a read. */
export function peekFlowTape(): FlowTape | null {
  return flowTapeCache;
}

/** The cached tape when fresh; otherwise one (shared) read of the retained tape. */
export function loadFlowTape(): Promise<FlowTape> {
  if (flowTapeCache && Date.now() - flowTapeCache.fetchedAt < FLOW_TAPE_TTL_MS) {
    return Promise.resolve(flowTapeCache);
  }
  if (!flowTapeInflight) {
    flowTapeInflight = fetchFlowHistoryPrints()
      .then((result) => {
        flowTapeCache = { ...result, fetchedAt: Date.now() };
        return flowTapeCache;
      })
      .finally(() => {
        flowTapeInflight = null;
      });
  }
  return flowTapeInflight;
}

export { fetchSessionPrints, fetchPrintsSince } from "./optionsTapeQuery";

export { fetchAvailableSessions } from "./optionsTapeResearch";
