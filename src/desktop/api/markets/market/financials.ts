import { pocketBaseFetch } from "../../pocketbase/pocketbaseAuth";
import { requirePocketBase } from "../../pocketbase/pocketbase";
import {
  normalizeFinancialHistory,
  type FinancialData,
  type FinancialEstimates,
  type RawFinancialPeriod,
  type ReportedEpsActual,
} from "../../../../shared/utils/market/financials/financials";

const PAGE_SIZE = 200;
const FINANCIAL_FIELDS = "fiscal_quarter,period_date,currency,source,rev,cogs,gp,rd,sga,oi,ebitda,ni,eps,ocf,capex,fcf,sbc,buybacks,dividends,shares_outstanding";
const ESTIMATE_FIELDS = "rev_est_next_q,rev_est_next_q2,rev_est_current_y,rev_est_next_y,eps_est_next_q,eps_est_next_q2,eps_est_current_y,eps_est_next_y,shares_outstanding";

async function readRecords<T>(collection: string, filter: string, fields: string, sort: string): Promise<T[]> {
  const rows: T[] = [];
  for (let page = 1; ; page++) {
    const params = new URLSearchParams({ filter, fields, sort, page: String(page), perPage: String(PAGE_SIZE), skipTotal: "1" });
    const response = await pocketBaseFetch(`${requirePocketBase()}/api/collections/${collection}/records?${params}`, { method: "GET" });
    if (!response.ok) throw new Error(`Financial data request failed (${response.status})`);
    const body = await response.json() as { items?: T[] };
    if (!Array.isArray(body.items)) throw new Error("Invalid financial data response");
    rows.push(...body.items);
    if (body.items.length < PAGE_SIZE) return rows;
  }
}

/** UAMY's existing QuantFiPRO PocketBase records, read through the desktop transport only. */
export async function fetchUamyFinancials(): Promise<FinancialData> {
  const financials = await readRecords<RawFinancialPeriod>(
    "financials_quarterly", 'symbol="UAMY"', FINANCIAL_FIELDS, "-period_date",
  );
  // financials_quarterly stores missing and reported zero identically. QFP's
  // earnings actual presence bit confirms the one zero we can safely display.
  const epsActuals = await readRecords<ReportedEpsActual>(
    "earnings_calendar", 'symbol="UAMY" && has_eps_actual=true',
    "quarter,year,eps_actual,has_eps_actual,report_date,updated", "-report_date,-updated",
  ).catch(() => []);
  // Stock consensus is already in QFP's read-only PocketBase source. Financials
  // still render when the optional stock estimate record is unavailable.
  const estimates = await readRecords<FinancialEstimates>(
    "stocks", 'symbol="UAMY"', ESTIMATE_FIELDS, "-updated",
  ).then((rows) => rows[0] ?? null).catch(() => null);
  return { history: normalizeFinancialHistory(financials, epsActuals), estimates };
}
