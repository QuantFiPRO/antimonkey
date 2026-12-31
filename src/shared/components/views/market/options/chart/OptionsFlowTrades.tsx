import { useEffect, useMemo, useState, type KeyboardEvent } from "react";
import type { OptionPrint } from "../../../../../../desktop/api/markets/options/optionsTape";
import { FLOW_MAX_QUOTE_AGE_MS, LARGE_PREMIUM_USD, LARGE_SIZE, classifyPrint, printKey } from "../../../../../utils/market/options/flow/optionsFlow";
import { contractLabel, etBucketLabel, etStamp, formatExpiry, formatStrike } from "../../../../../utils/market/options/optionsContract";
import { describePrintRead, formatUsd } from "../../../../../utils/market/options/adapters/optionsFlowView";
import { filterStockFlowPrints, isLargeCapturedPrint, sortStockFlowPrints, type StockFlowFilter, type StockFlowSort, type SortDirection } from "../../../../../utils/market/options/adapters/optionsFlowStockAdapter";
import { LoadingOrb, PAGE_ORB_SIZE } from "../../../../shell/loading/orb/LoadingOrb";

const FILTERS: Array<{ key: StockFlowFilter; label: string }> = [
  { key: "all", label: "All" }, { key: "calls", label: "Calls" }, { key: "puts", label: "Puts" },
  { key: "bullish", label: "Bullish" }, { key: "bearish", label: "Bearish" },
  { key: "large", label: "Unusual" },
];
const AGE = (ms: number | null) => ms === null ? "—" : ms < 1000 ? `${Math.round(ms)}ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)}s` : `${(ms / 60_000).toFixed(0)}m`;
const MONEY = (value: number | null) => value === null ? "—" : `$${value.toFixed(2)}`;

interface Props {
  prints: OptionPrint[];
  bucketStart: number | null;
  bucketMs: number;
  onClearBucket: () => void;
  contract: string | null;
  onContractChange: (contract: string | null) => void;
  onTradeSelect: (print: OptionPrint) => void;
  selectedPrintKey: string | null;
  loading?: boolean;
  historical?: boolean;
}

export function OptionsFlowTrades({ prints, bucketStart, bucketMs, onClearBucket, contract, onContractChange, onTradeSelect, selectedPrintKey, loading = false, historical = false }: Props) {
  const [filter, setFilter] = useState<StockFlowFilter>("all");
  const [sort, setSort] = useState<StockFlowSort>("time");
  const [direction, setDirection] = useState<SortDirection>("desc");
  const [visibleLimit, setVisibleLimit] = useState(500);
  const rows = useMemo(() => sortStockFlowPrints(filterStockFlowPrints(prints, filter, bucketStart, bucketMs, contract), sort, direction), [prints, filter, bucketStart, bucketMs, contract, sort, direction]);
  const visible = rows.slice(0, visibleLimit);
  useEffect(() => { setVisibleLimit(500); }, [filter, sort, direction, bucketStart, contract]);
  const sortBy = (key: StockFlowSort) => {
    if (sort === key) setDirection((current) => current === "desc" ? "asc" : "desc");
    else { setSort(key); setDirection("desc"); }
  };
  const heading = (label: string, key?: StockFlowSort, className = "") => <th className={className} scope="col" aria-sort={sort === key ? (direction === "asc" ? "ascending" : "descending") : undefined}>
    {key ? <button type="button" onClick={() => sortBy(key)} aria-label={`Sort by ${label}`}>{label}{sort === key && <span className="qflow-sort-arrow" aria-hidden="true">{direction === "asc" ? "↑" : "↓"}</span>}</button> : label}
  </th>;
  const openOnKeyboard = (event: KeyboardEvent<HTMLTableRowElement>, print: OptionPrint) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onTradeSelect(print); }
  };

  return <section className="qflow-trades" aria-label="Captured options trades">
    <div className="qflow-filters" role="group" aria-label="Trade filters">
      {bucketStart !== null && <button type="button" className="qflow-selection-chip" onClick={onClearBucket}>{etBucketLabel(bucketStart, bucketMs)} ×</button>}
      {contract && <button type="button" className="qflow-selection-chip" onClick={() => onContractChange(null)}>{contractLabel(contract)} ×</button>}
      {FILTERS.map(({ key, label }) => <button type="button" key={key} className={`qflow-filter ${key}${filter === key ? " active" : ""}`} aria-pressed={filter === key} title={key === "large" ? `Captured premium of at least $${LARGE_PREMIUM_USD.toLocaleString()} or size of at least ${LARGE_SIZE}` : undefined} onClick={() => setFilter(key)}>{label}</button>)}
    </div>
    <div className="qflow-table-scroll" aria-busy={loading} onScroll={(event) => {
      const element = event.currentTarget;
      if (element.scrollTop + element.clientHeight >= element.scrollHeight - 200 && visibleLimit < rows.length) {
        setVisibleLimit((limit) => Math.min(limit + 500, rows.length));
      }
    }}>
      {loading && prints.length === 0 ? <div className="qflow-trades-loading"><LoadingOrb label="Loading captured trades" size={PAGE_ORB_SIZE} interactive /></div> : <table className="qflow-table">
        <thead><tr>
          {heading("Time ET", "time")}{heading("C/P", undefined, "center")}{heading("Exp", "expiration")}{heading("Strike", "strike", "right")}
          {heading("Dir", undefined, "center")}{heading("Size", "size", "right")}{heading("Price", "price", "right")}{heading("Prem", "premium", "right")}
          {heading("Bid × Ask", undefined, "right")}{heading("Quote age", undefined, "right")}{heading("Venue", undefined, "right")}{heading("Conds")}
        </tr></thead>
        <tbody>{visible.length === 0 ? <tr><td colSpan={12} className="qflow-table-state">No captured trades match this view.</td></tr> : visible.map((print, index) => {
          const flow = classifyPrint(print, FLOW_MAX_QUOTE_AGE_MS);
          const read = describePrintRead(print);
          const selected = selectedPrintKey === printKey(print);
          return <tr key={`${printKey(print)}-${index}`} className={`${isLargeCapturedPrint(print) ? "large" : ""} ${selected ? "selected" : ""}`} tabIndex={0} onClick={() => onTradeSelect(print)} onKeyDown={(event) => openOnKeyboard(event, print)} aria-label={`${etStamp(print.time)} ${contractLabel(print.contract)} ${formatUsd(print.premium)}`}>
            <td className="muted">{etStamp(print.time, historical)}</td>
            <td className="center"><span className={`qflow-right-badge ${print.right}`}>{print.right === "call" ? "CALL" : "PUT"}</span></td>
            <td className="muted">{formatExpiry(print.expiration)}</td>
            <td className="right"><button type="button" className="qflow-contract-link" title={`Inspect ${contractLabel(print.contract)}`} onClick={(event) => { event.stopPropagation(); onContractChange(contract === print.contract ? null : print.contract); }}>{formatStrike(print.strike)}</button></td>
            <td className="center"><span className={`qflow-read ${read.tone}`} title={read.label}>{flow.classified ? flow.bullishSign > 0 ? "BULL" : flow.bullishSign < 0 ? "BEAR" : "MID" : "—"}</span></td>
            <td className="right">{print.size.toLocaleString()}</td>
            <td className="right">{MONEY(print.price)}</td>
            <td className={`right premium${isLargeCapturedPrint(print) ? " notable" : ""}`}>{formatUsd(print.premium)}</td>
            <td className="right muted" title={print.quoteSource ?? "No quote source"}>{MONEY(print.bid)} × {MONEY(print.ask)}</td>
            <td className={`right ${flow.classified ? "muted" : "faint"}`} title={read.label}>{AGE(print.quoteAgeMs)}</td>
            <td className="right muted">{print.exchange ?? "—"}</td>
            <td className="muted conditions" title={print.conditions ?? ""}>{print.conditions ?? "—"}</td>
          </tr>;
        })}</tbody>
      </table>}
    </div>
  </section>;
}
