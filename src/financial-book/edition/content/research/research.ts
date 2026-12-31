import { BOOK_EDITION } from "../../../../shared/data/financial-book/schema/edition";
import type { DilutionQuarter, OwnershipSnapshot, RegisterRow } from "../../../../shared/data/financial-book/schema/edition";
import { REGISTER_PAGE_COUNT } from "../../state/config";

/**
 * Print models for the edition's research snapshots. Figures come from the
 * QuantFiPRO-computed files unchanged; these functions only select, page and
 * label them. Nothing here recalculates ownership or dilution.
 */

const quarterLabel = (quarter: string) => {
  const match = /^[Qq]([1-4])_(\d{4})$/.exec(quarter);
  return match ? `Q${match[1]} ${match[2]}` : quarter;
};

export { quarterLabel };

/* ---------------------------------------------------------------- ownership */

/** Quarters shown in the printed ownership history: the latest five years. */
export const OWNERSHIP_CHART_QUARTERS = 20;

export function buildOwnershipModel(snapshot: OwnershipSnapshot = BOOK_EDITION.ownership) {
  const latest = snapshot.latest, prior = snapshot.yearAgo;
  const history = snapshot.history.slice(-OWNERSHIP_CHART_QUARTERS).map((point) => ({
    quarter: point.quarter, year: Number(point.quarter.slice(3)), q: Number(point.quarter[1]),
    pct: point.pct, managers: point.managers,
  }));
  const pointChange = latest.pct !== null && prior?.pct != null ? latest.pct - prior.pct : null;
  return {
    snapshot, latest, prior, history,
    quarter: quarterLabel(latest.quarter), priorQuarter: prior ? quarterLabel(prior.quarter) : null,
    periodEndLabel: longDate(latest.periodEnd),
    pointChange,
    managerChange: prior ? latest.managers - prior.managers : null,
    shareChangePct: prior && prior.shares > 0 ? (latest.shares - prior.shares) / prior.shares * 100 : null,
  };
}

export interface RegisterPage {
  page: number;
  pageCount: number;
  rows: RegisterRow[];
  first: number;
  last: number;
  total: number;
  isLast: boolean;
}

/**
 * The complete register, paged evenly across the register's printed pages:
 * largest position first, a readable ledger line each.
 */
export function registerPage(page: number, snapshot: OwnershipSnapshot = BOOK_EDITION.ownership, pageCount = REGISTER_PAGE_COUNT): RegisterPage {
  const rows = snapshot.register.rows;
  if (page < 1 || page > pageCount) throw new Error(`No register page ${page}.`);
  const perPage = Math.ceil(rows.length / pageCount);
  const slice = rows.slice((page - 1) * perPage, page * perPage);
  return {
    page, pageCount, rows: slice, total: rows.length, isLast: page === pageCount,
    first: slice.length ? slice[0].rank : 0, last: slice.length ? slice[slice.length - 1].rank : 0,
  };
}

/* ----------------------------------------------------------------- dilution */

/** Quarters charted on the dilution page and listed in the bridge table. */
export const DILUTION_CHART_QUARTERS = 20;
export const BRIDGE_TABLE_QUARTERS = 8;

/**
 * Rebases QuantFiPRO's chain-linked cumulative dilution to the first charted
 * quarter. The chain is multiplicative, so the ratio of two chained factors is
 * the chained change between them; no split falls inside the window.
 */
function rebasedCumulative(window: readonly DilutionQuarter[]): (number | null)[] {
  const base = window[0]?.cumulativePct;
  if (base === null || base === undefined) return window.map(() => null);
  return window.map((quarter) => quarter.cumulativePct === null ? null : ((1 + quarter.cumulativePct / 100) / (1 + base / 100) - 1) * 100);
}

export function buildDilutionModel(quarters: readonly DilutionQuarter[] = BOOK_EDITION.dilution.quarters) {
  const chart = quarters.slice(-DILUTION_CHART_QUARTERS);
  if (chart.some((quarter) => quarter.splitSuspect)) throw new Error("A split-sized step falls inside the printed dilution window; review the window before printing.");
  const latest = chart[chart.length - 1];
  const threeYearsAgo = quarters.find((quarter) => quarter.quarter === `${latest.quarter.slice(0, 3)}${Number(latest.quarter.slice(3)) - 3}`) ?? null;
  const cumulative = rebasedCumulative(chart);
  const threeYear = threeYearsAgo && threeYearsAgo.cumulativePct !== null && latest.cumulativePct !== null
    ? ((1 + latest.cumulativePct / 100) / (1 + threeYearsAgo.cumulativePct / 100) - 1) * 100 : null;
  return {
    latest, chart, cumulative, threeYear, threeYearsAgo,
    table: quarters.slice(-BRIDGE_TABLE_QUARTERS),
  };
}

export function buildBridgeModel(quarters: readonly DilutionQuarter[] = BOOK_EDITION.dilution.quarters) {
  const latest = quarters[quarters.length - 1];
  if (!latest.reconciles || latest.sharesBegin === null) throw new Error(`The ${latest.quarter} share bridge does not reconcile; it cannot be printed.`);
  const table = quarters.slice(-BRIDGE_TABLE_QUARTERS);
  // Activity columns that are zero across the whole printed history are omitted, as QFP does.
  const columns = (["grossIssued", "retired", "treasuryDelta", "residual"] as const).filter((key) => table.some((quarter) => (quarter[key] ?? 0) !== 0));
  return {
    latest, table, columns,
    programRepurchases: quarters.reduce((sum, quarter) => sum + quarter.buybackShares, 0),
    treasuryClass: latest.buybackClass,
  };
}

/* ------------------------------------------------------------------ helpers */

export function longDate(value: string) {
  return new Date(`${value}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export const signed = (value: number, text: string) => `${value > 0 ? "+" : value < 0 ? "−" : ""}${text}`;

export const formatSignedPercent = (value: number | null, digits = 1) => value === null ? "—" : signed(value, `${Math.abs(value).toFixed(digits)}%`);
