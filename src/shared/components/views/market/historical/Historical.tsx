import { prepareHistoricalPriceRows, type DisplayHistoricalRow } from "./HistoricalPriceRow";
import { useHistoricalPrices } from "./useHistoricalPrices";
import { useCallback,useEffect,useMemo,useRef,useState,type UIEvent } from "react";
import { usePageData } from "../../../../support/pageData/PageDataContext";
import { dollarVolumeRecords, type DailyBar, type SplitEvent } from "../../../../utils/market/historical/historical";
import { PageLoader } from "../../../shell/loading/orb/LoadingOrb";
import "../../../../styles/market/financials/historical.css";
import type { HistoricalBackfill } from "../../../../utils/market/historical/series/historicalMarketCap";
import { buildHistoricalRows } from "../../../../utils/market/historical/series/historicalRows";

type SortKey =
  | "date"
  | "pctChange"
  | "close"
  | "marketCap"
  | "marketCapChange"
  | "range52w"
  | "dollarVolume"
  | "volume"
  | "volumeMultiple"
  | "avgVolume5"
  | "avgVolume15"
  | "rangePct"
  | "zScore";

/**
 * The column set, in order. Widths and the order columns give way in on a
 * narrow window live in historical.css (`c-*`), so the table always fits the
 * page instead of scrolling sideways.
 *
 * Prev close and the 30-session average volume are not columns: each is fully
 * determined by the ones that are (close and move; volume and RVOL), so they
 * ride along as the Close and RVOL cells' hover text instead.
 *
 * No options columns (owner, 2026-10-15): the retained tape starts on
 * 2026-09-02 and can never be backfilled, so Premium and Net flow were blank
 * for almost every session. The tape lives on the Options Flow page.
 */
const COLUMNS: { key: SortKey; label: string; className: string; title?: string }[] = [
  { key: "date", label: "Date", className: "c-date" },
  { key: "close", label: "Close", className: "c-close" },
  { key: "pctChange", label: "Move %", className: "c-move", title: "Close-to-close move" },
  { key: "marketCap", label: "Est. Cap", className: "c-cap", title: "Estimated market cap · raw session close × the latest SEC-reported common shares outstanding (balance-sheet or cover-page count, net of treasury stock), carried forward" },
  { key: "marketCapChange", label: "Δ Cap", className: "c-capchange", title: "Change from the previous session's estimated cap; share-count changes enter on the date each SEC count is as of" },
  { key: "range52w", label: "52W", className: "c-r52", title: "Where the close sat in its trailing 52-week high–low range" },
  { key: "dollarVolume", label: "$ Vol", className: "c-dollar", title: "Dollar volume · close × volume" },
  { key: "volume", label: "Volume", className: "c-volume" },
  { key: "volumeMultiple", label: "RVOL", className: "c-rvol", title: "Volume as a multiple of its 30-session average" },
  { key: "avgVolume5", label: "Avg 5D", className: "c-avg5", title: "Average volume, last 5 sessions" },
  { key: "avgVolume15", label: "Avg 15D", className: "c-avg15", title: "Average volume, last 15 sessions" },
  { key: "rangePct", label: "Range", className: "c-range", title: "High − low as a % of the previous close" },
  { key: "zScore", label: "σ", className: "c-sigma", title: "Move in standard deviations of the prior 30 sessions" },
];

/** Must match `.hist-table td` height in historical.css — the windowing math depends on it. */
const ROW_HEIGHT = 28;
const OVERSCAN = 12;

/** The value a column sorts on. Null sorts last in either direction. */
function sortValue(row: DisplayHistoricalRow, key: SortKey): number | null {
  if (key === "range52w") return row.range52w ? row.range52w.position : null;
  const raw = row[key as keyof DisplayHistoricalRow];
  return typeof raw === "number" ? raw : null;
}

interface Props {
  symbol: string;
  /** Dashboard chart-snapshot daily bars, shown immediately while a refresh runs. */
  seedBars?: DailyBar[];
}

export function Historical({ symbol, seedBars }: Props) {
  const data = usePageData();
  const columns = data.sharesHistory ? COLUMNS : COLUMNS.filter(column => !["marketCap", "marketCapChange"].includes(column.key));
  const [storedBars, setStoredBars] = useState<DailyBar[]>(() => seedBars ?? []);
  const [liveBars, setLiveBars] = useState<DailyBar[]>([]);
  const [splits, setSplits] = useState<SplitEvent[]>([]);
  const [backfill, setBackfill] = useState<HistoricalBackfill | null>(null);
  const [loading, setLoading] = useState(() => (seedBars?.length ?? 0) === 0);
  const [error, setError] = useState<string | null>(null);

  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(720);

  useEffect(() => {
    if (seedBars && seedBars.length > 0) {
      setStoredBars((prev) => (prev.length > 0 ? prev : seedBars));
    }
  }, [seedBars]);

  useHistoricalPrices({
    setError, data, symbol, setStoredBars, setLiveBars, setSplits, setBackfill, setLoading, seedBars,
  });

  // Whole history is built once per load from the persisted backfill; sorting below never recomputes it.
  const rows = useMemo(() => buildHistoricalRows({
    storedBars, liveBars, splits, backfill, observations: data.sharesHistory?.(symbol) ?? [],
  }), [storedBars, liveBars, splits, backfill, data, symbol]);

  const latestDate = rows.length > 0 ? rows[rows.length - 1].date : "";

  // Computed over the chronological series, then keyed by date — the table gets
  // re-sorted, so a positional lookup would attach the wrong flag to every row.
  const dollarRecords = useMemo(() => {
    const tiers = dollarVolumeRecords(rows.map((r) => r.dollarVolume));
    return new Map(rows.map((r, i) => [r.date, tiers[i]]));
  }, [rows]);

  const sorted = useMemo(() => {
    const dir = sortDir === "asc" ? 1 : -1;
    const next = [...rows];
    next.sort((a, b) => {
      if (sortKey === "date") return a.date < b.date ? -dir : a.date > b.date ? dir : 0;
      // Rows with no value (no z-score yet, no retained tape) sort to the bottom
      // in either direction rather than pretending to be 0.
      const va = sortValue(a, sortKey);
      const vb = sortValue(b, sortKey);
      if (va === null || vb === null) {
        if (va === vb) return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
        return va === null ? 1 : -1;
      }
      const diff = va - vb;
      // Stable, predictable secondary ordering: newest session first.
      if (diff !== 0) return diff * dir;
      return a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
    });
    return next;
  }, [rows, sortKey, sortDir]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setScrollTop(0);
  }, [sortKey, sortDir]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setViewportHeight(el.clientHeight));
    observer.observe(el);
    setViewportHeight(el.clientHeight);
    return () => observer.disconnect();
  }, [loading]);

  const onScroll = useCallback((e: UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  // Windowed rendering: the table holds every session, but only the visible slice
  // is in the DOM. 6,600 rows x 12 columns would otherwise be ~80k cells.
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const endIndex = Math.min(
    sorted.length,
    Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + OVERSCAN
  );
  const visible = sorted.slice(startIndex, endIndex);
  const padTop = startIndex * ROW_HEIGHT;
  const padBottom = Math.max(0, (sorted.length - endIndex) * ROW_HEIGHT);

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
      return;
    }
    setSortKey(key);
    setSortDir("desc");
  }

  const {
    renderRow,
  } = prepareHistoricalPriceRows({
    latestDate, dollarRecords, data,
  });

  if (loading && rows.length === 0) {
    return (
      <div className="historical-page">
        <PageLoader label="Loading full daily history" />
      </div>
    );
  }

  if (error && rows.length === 0) {
    return (
      <div className="historical-page">
        <div className="hist-empty am-empty am-empty-error">{error}</div>
      </div>
    );
  }

  return (
    <div className="historical-page">
      <div className="hist-table-scroll am-edge-scroll" ref={scrollRef} onScroll={onScroll}>
        <table className="hist-table">
          <thead>
            <tr>
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`${col.className}${col.key === "date" || col.key === "range52w" ? "" : " num"}${sortKey === col.key ? " sorted" : ""}`}
                  title={col.title}
                  aria-sort={sortKey === col.key ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
                  onClick={() => toggleSort(col.key)}
                >
                  <span className="th-label">
                    {col.label}
                    {sortKey === col.key && <i>{sortDir === "asc" ? "▲" : "▼"}</i>}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* Spacers only set row height. Spanning hidden columns creates empty table tracks. */}
            {padTop > 0 && (
              <tr className="spacer" aria-hidden="true">
                <td style={{ height: padTop }} />
              </tr>
            )}
            {visible.map(renderRow)}
            {padBottom > 0 && (
              <tr className="spacer" aria-hidden="true">
                <td style={{ height: padBottom }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
