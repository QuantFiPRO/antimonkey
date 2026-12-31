import type { FlowTape, OptionPrint } from "../../../../../desktop/api/markets/options/optionsTape";
import { classifyPrint, FLOW_MAX_QUOTE_AGE_MS, printWeight, summarizeFlowBySession, type FlowTotals } from "../flow/optionsFlow";

/** UI-only translation of QFP's stock flow controls to fields on the UAMY tape. */
export type StockFlowFilter = "all" | "calls" | "puts" | "bullish" | "bearish" | "large";
export type StockFlowSort = "time" | "expiration" | "strike" | "size" | "price" | "premium";
export type SortDirection = "asc" | "desc";

export interface CapturedSession {
  date: string;
  totals: FlowTotals;
  /** Today's retained session can still be receiving prints. */
  partial: boolean;
}

export interface StockFlowChartBucket {
  key: string;
  label: string;
  callPremium: number;
  putPremium: number;
  callSize: number;
  putSize: number;
  prints: number;
}

export function intradayStockFlowBuckets(prints: readonly OptionPrint[], from: number, to: number, bucketMs: number): StockFlowChartBucket[] {
  if (!(bucketMs > 0) || !(to > from)) return [];
  const first = Math.floor(from / bucketMs) * bucketMs;
  const last = Math.floor((to - 1) / bucketMs) * bucketMs;
  const rows: StockFlowChartBucket[] = [];
  for (let start = first; start <= last; start += bucketMs) {
    rows.push({ key: String(start), label: new Date(start).toISOString(), callPremium: 0, putPremium: 0, callSize: 0, putSize: 0, prints: 0 });
  }
  for (const print of prints) {
    const time = Date.parse(print.time);
    const index = Math.floor((time - first) / bucketMs);
    const row = rows[index];
    if (!row || time >= to || time < from) continue;
    row.prints++;
    if (print.right === "call") {
      row.callPremium += Math.max(0, print.premium);
      row.callSize += Math.max(0, print.size);
    } else {
      row.putPremium += Math.max(0, print.premium);
      row.putSize += Math.max(0, print.size);
    }
  }
  return rows;
}

export function historicalStockFlowBuckets(sessions: readonly CapturedSession[]): StockFlowChartBucket[] {
  return sessions.map(({ date, totals }) => ({
    key: date,
    label: date,
    callPremium: totals.callPremium,
    putPremium: totals.putPremium,
    callSize: 0,
    putSize: 0,
    prints: totals.trades,
  }));
}

export function filterStockFlowPrints(
  prints: readonly OptionPrint[],
  filter: StockFlowFilter,
  bucketStart: number | null,
  bucketMs: number,
  contract: string | null,
): OptionPrint[] {
  return prints.filter((print) => {
    if (contract && print.contract !== contract) return false;
    const time = Date.parse(print.time);
    if (bucketStart !== null && !(time >= bucketStart && time < bucketStart + bucketMs)) return false;
    if (filter === "calls" || filter === "puts") return print.right === (filter === "calls" ? "call" : "put");
    if (filter === "large") return printWeight(print) !== "ordinary";
    if (filter === "all") return true;
    const flow = classifyPrint(print, FLOW_MAX_QUOTE_AGE_MS);
    return flow.classified && flow.bullishSign === (filter === "bullish" ? 1 : -1);
  });
}

export function sortStockFlowPrints(prints: readonly OptionPrint[], sort: StockFlowSort, direction: SortDirection): OptionPrint[] {
  const factor = direction === "asc" ? 1 : -1;
  const value = (print: OptionPrint): number => {
    switch (sort) {
      case "time": return Date.parse(print.time);
      case "expiration": return Date.parse(`${print.expiration}T00:00:00Z`);
      case "strike": return print.strike;
      case "size": return print.size;
      case "price": return print.price;
      case "premium": return print.premium;
    }
  };
  return [...prints].sort((a, b) => {
    const av = value(a);
    const bv = value(b);
    const comparison = Number.isFinite(av) && Number.isFinite(bv) ? av - bv : Number.isFinite(av) ? -1 : Number.isFinite(bv) ? 1 : 0;
    return comparison * factor || b.time.localeCompare(a.time) || a.contract.localeCompare(b.contract);
  });
}

/** A daily row means captured UAMY prints only, never complete-market premium. */
export function capturedSessionRows(tape: FlowTape, todayEt: string): CapturedSession[] {
  const sessions = summarizeFlowBySession(tape.prints, FLOW_MAX_QUOTE_AGE_MS, { truncated: tape.truncated });
  return [...sessions].map(([date, totals]) => ({
    date,
    totals,
    partial: date === todayEt,
  }));
}

/** A highlight based on observed size, not a fabricated unusual-flow score. */
export function isLargeCapturedPrint(print: OptionPrint): boolean {
  return printWeight(print) !== "ordinary";
}
