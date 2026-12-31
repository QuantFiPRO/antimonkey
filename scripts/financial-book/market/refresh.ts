import { mkdir, readFile, writeFile, rename } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { buildFinancialBookSnapshot, type PocketBaseCapture, type SecCompanyFacts, type SecSubmissions, type SnapshotInput } from "../../../src/shared/data/financial-book/evidence/buildSnapshot.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const args = process.argv.slice(2);
const option = (name: string) => {
  const index = args.indexOf(name);
  if (index < 0) return undefined;
  if (!args[index + 1] || args[index + 1].startsWith("--")) throw new Error(`Missing value for ${name}`);
  return args[index + 1];
};
const allowed = new Set(["--offline", "--help", "--as-of", "--output", "--pb-input", "--sec-input", "--summary-input", "--refreshed-at"]);
for (let index = 0; index < args.length; index++) {
  if (!allowed.has(args[index])) throw new Error(`Unknown argument: ${args[index]}`);
  if (args[index] !== "--offline" && args[index] !== "--help") index++;
}
if (args.includes("--help")) {
  console.log("node scripts/financial-book/market/refresh.ts [--offline] [--as-of YYYY-MM-DD] [--output path] [--pb-input capture.json] [--sec-input evidence.json] [--summary-input sourced-summary.json] [--refreshed-at ISO]");
  process.exit(0);
}
const parse = async <T>(path: string): Promise<T> => JSON.parse(await readFile(resolve(repo, path), "utf8")) as T;
const offline = args.includes("--offline");
const now = new Date();
const asOf = option("--as-of") ?? now.toISOString().slice(0, 10);
const refreshedAt = option("--refreshed-at") ?? now.toISOString();
const output = resolve(repo, option("--output") ?? "src/shared/data/financial-book/uamy.v1.json");
const captured = await parse<PocketBaseCapture>(option("--pb-input") ?? "scripts/financial-book/evidence/pocketbase-uamy-20261013.json");
const requestJson = async <T>(url: string, headers: Record<string, string>): Promise<T> => {
  let host = "";
  try { host = new URL(url).hostname; } catch { throw new Error("Invalid source URL"); }
  const response = await fetch(url, { method: "GET", headers, signal: AbortSignal.timeout(30000), redirect: "error" });
  if (!response.ok) throw new Error(`Read-only source ${host} returned ${response.status}; no snapshot was published`);
  return response.json() as Promise<T>;
};
let facts: SecCompanyFacts;
let submissions: SecSubmissions;
let pocketbase = captured;
if (offline) {
  const saved = await parse<{ facts: SecCompanyFacts; submissions: SecSubmissions }>(option("--sec-input") ?? "scripts/financial-book/evidence/sec-uamy-input.v1.json");
  facts = saved.facts;
  submissions = saved.submissions;
} else {
  const agent = process.env.SEC_USER_AGENT;
  if (!agent) throw new Error("Set SEC_USER_AGENT to your declared application/contact identity, or use --offline. Nothing was changed.");
  [facts, submissions] = await Promise.all([
    requestJson<SecCompanyFacts>("https://data.sec.gov/api/xbrl/companyfacts/CIK0000101538.json", { "User-Agent": agent }),
    requestJson<SecSubmissions>("https://data.sec.gov/submissions/CIK0000101538.json", { "User-Agent": agent }),
  ]);
  // The optional server-side provider URL is NEVER imported by app code or persisted.
  const provider = process.env.FINANCIAL_BOOK_PB_URL;
  if (provider && !option("--pb-input")) {
    const base = new URL(provider);
    if (!["https:", "http:"].includes(base.protocol) || base.username || base.password || base.search || base.hash) throw new Error("Invalid PocketBase provider base URL");
    const headers: Record<string, string> = {};
    if (process.env.FINANCIAL_BOOK_PB_TOKEN) headers.Authorization = process.env.FINANCIAL_BOOK_PB_TOKEN;
    const readCollection = async <T>(collection: string, fields: string, sort: string): Promise<T[]> => {
      const rows: T[] = [];
      for (let page = 1; page <= 50; page++) {
        const url = new URL(`${base.href.replace(/\/$/, "")}/api/collections/${collection}/records`);
        url.search = new URLSearchParams({ filter: 'symbol="UAMY"', fields, sort, page: String(page), perPage: "100", skipTotal: "1" }).toString();
        const body = await requestJson<{ items?: T[] }>(url.href, headers);
        if (!Array.isArray(body.items)) throw new Error("Malformed financial source; nothing published");
        rows.push(...body.items);
        if (body.items.length < 100) return rows;
      }
      throw new Error("PocketBase pagination did not terminate; refusing partial snapshot");
    };
    const [financials, earnings, stocks] = await Promise.all([
      readCollection<PocketBaseCapture["financials"][number]>("financials_quarterly", "fiscal_quarter,period_date,currency,source,rev,cogs,gp,rd,sga,oi,ebitda,ni,eps,ocf,capex,fcf,sbc,buybacks,dividends,shares_outstanding,updated", "-period_date"),
      readCollection<PocketBaseCapture["earnings"][number]>("earnings_calendar", "quarter,year,eps_actual,has_eps_actual,report_date,updated,source,eps_estimate,has_eps_estimate,revenue_estimate,has_revenue_estimate", "-report_date,-updated"),
      readCollection<PocketBaseCapture["stocks"][number]>("stocks", "rev_est_next_q,rev_est_next_q2,rev_est_current_y,rev_est_next_y,eps_est_next_q,eps_est_next_q2,eps_est_current_y,eps_est_next_y,shares_outstanding,updated", "-updated"),
    ]);
    pocketbase = { capturedAt: refreshedAt, financials, earnings, stocks, pagination: { financials: false, earnings: false } };
  }
}
const filingAudit = await parse<{ filingFacts: SnapshotInput["filingFacts"]; rejectedEpsAccessions: string[] }>("scripts/financial-book/evidence/filing-face-statement-audit.v1.json");
const snapshot = buildFinancialBookSnapshot({ facts, submissions, pocketbase, asOf, refreshedAt, filingFacts: filingAudit.filingFacts, rejectedEpsAccessions: filingAudit.rejectedEpsAccessions });
if (option("--summary-input")) {
  const summary = await parse<NonNullable<typeof snapshot.executiveSummary>>(option("--summary-input")!);
  if (summary.reportingPeriodEnd !== snapshot.latestReportingPeriod || summary.editorialStatus !== "sourced-research-summary"
    || summary.publicationDate > asOf || !summary.paragraphs.length
    || summary.paragraphs.some((p) => !p.text.trim() || !p.sourceIds.length || p.sourceIds.some((id) => !snapshot.sources.some((s) => s.id === id)))) {
    throw new Error("Editorial summary must match latest period and existing source IDs");
  }
  snapshot.executiveSummary = { ...summary, refreshRequired: false };
}
// Build and validate everything before atomically replacing one local output.
const serialized = JSON.stringify(snapshot, null, 2) + "\n";
await mkdir(resolve(output, ".."), { recursive: true });
const temporary = `${output}.tmp-${process.pid}`;
await writeFile(temporary, serialized, "utf8");
await rename(temporary, output);
console.log(JSON.stringify({ output, snapshotVersion: snapshot.snapshotVersion, latestReportingPeriod: snapshot.latestReportingPeriod,
  quarters: snapshot.history.quarterly.length, annualPeriods: snapshot.history.annual.length, balanceSheets: snapshot.balanceSheets.length,
  bytes: Buffer.byteLength(serialized), sha256: createHash("sha256").update(serialized).digest("hex"),
  editorialSummaryReady: Boolean(snapshot.executiveSummary), estimatesObservedAt: snapshot.estimates.observedAt }, null, 2));
