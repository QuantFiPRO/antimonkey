/**
 * Common shares outstanding for UAMY, assembled from SEC filings only.
 *
 * Period-end counts come from balance sheets (XBRL CommonStockSharesOutstanding
 * less TreasuryStockCommonShares from 2011; the filing text before that). Cover
 * counts come from each filing's cover page as of the date it states. A cover is
 * rejected, with its reason kept, when its date is not after the period the
 * filing reports, or when it is lower than that filing's period-end count or
 * the latest balance sheet before it. Prospectus totals and offering closes
 * date the large raises that fall between periodic filings.
 */
import type { ShareObservation } from "../../../../src/shared/utils/market/historical/series/historicalMarketCap.ts";

type Fact = [end: string, value: number, accession: string, form: string, filed: string];

export interface XbrlCapture {
  symbol: string;
  cik: number;
  capturedAt: string;
  sources: string[];
  reportDates: Record<string, string>;
  facts: Record<"periodEnd" | "treasury" | "cover", Fact[]>;
}

export interface FilingCounts {
  filings: {
    period: string; form: string; accession: string; filed: string;
    periodEnd: { shares: number; quote: string };
    cover: { asOf: string; shares: number; quote: string };
  }[];
  /** Totals a prospectus states, or an offering close added to one, between periodic filings. */
  offerings: { date: string; shares: number; kind: string; form: string; accession: string; basis: string }[];
}

export interface RejectedObservation extends ShareObservation { reason: string }

const CONCEPTS = {
  periodEnd: ["us-gaap", "CommonStockSharesOutstanding"],
  treasury: ["us-gaap", "TreasuryStockCommonShares"],
  cover: ["dei", "EntityCommonStockSharesOutstanding"],
} as const;

/** Read the three share concepts and the accession-to-period map from SEC's JSON APIs. */
export async function fetchXbrlCapture(cik: number, symbol: string, userAgent: string, capturedAt: string): Promise<XbrlCapture> {
  const padded = String(cik).padStart(10, "0");
  const sources = [`https://data.sec.gov/api/xbrl/companyfacts/CIK${padded}.json`, `https://data.sec.gov/submissions/CIK${padded}.json`];
  const read = async (url: string) => {
    const response = await fetch(url, { headers: { "User-Agent": userAgent }, signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`SEC returned ${response.status} for ${url}; nothing was written`);
    return response.json();
  };
  const [companyFacts, submissions] = await Promise.all(sources.map(read));
  const facts = {} as XbrlCapture["facts"];
  const accessions = new Set<string>();
  for (const [key, [taxonomy, concept]] of Object.entries(CONCEPTS) as [keyof typeof CONCEPTS, readonly [string, string]][]) {
    const units = companyFacts.facts?.[taxonomy]?.[concept]?.units?.shares ?? [];
    facts[key] = units
      .map((fact: { end: string; val: number; accn: string; form: string; filed: string }): Fact => [fact.end, fact.val, fact.accn, fact.form, fact.filed])
      .sort((a: Fact, b: Fact) => a[0].localeCompare(b[0]) || a[4].localeCompare(b[4]) || a[2].localeCompare(b[2]));
    for (const fact of facts[key]) accessions.add(fact[2]);
  }
  if (facts.periodEnd.length === 0 || facts.cover.length === 0) throw new Error("SEC company facts carry no share counts; nothing was written");
  const recent = submissions.filings.recent as { accessionNumber: string[]; reportDate: string[] };
  const reportDates: Record<string, string> = {};
  recent.accessionNumber.forEach((accession, index) => {
    if (accessions.has(accession) && recent.reportDate[index]) reportDates[accession] = recent.reportDate[index];
  });
  return { symbol, cik, capturedAt, sources, reportDates, facts };
}

/** One fact per date: the filing that reports that period if there is one, else the latest filer. */
function factByDate(facts: readonly Fact[], reportDates: Record<string, string>): Map<string, Fact> {
  const byDate = new Map<string, Fact>();
  for (const fact of facts) {
    const held = byDate.get(fact[0]);
    const own = (candidate: Fact) => reportDates[candidate[2]] === candidate[0];
    if (!held || (own(fact) && !own(held)) || (own(fact) === own(held) && fact[4] >= held[4])) byDate.set(fact[0], fact);
  }
  return byDate;
}

interface Cover { observation: ShareObservation; period: string; periodShares: number | undefined; filed: string }

export function buildShareObservations(filingCounts: FilingCounts, xbrl: XbrlCapture) {
  const periodEnds = new Map<string, ShareObservation>();
  const treasury = factByDate(xbrl.facts.treasury, xbrl.reportDates);
  for (const [date, fact] of factByDate(xbrl.facts.periodEnd, xbrl.reportDates)) {
    const held = treasury.get(date)?.[1] ?? 0;
    periodEnds.set(date, { date, shares: fact[1] - held, kind: "period-end", form: fact[3], accession: fact[2] });
  }
  const covers: Cover[] = [];
  for (const filing of filingCounts.filings) {
    const existing = periodEnds.get(filing.period);
    if (existing && existing.shares !== filing.periodEnd.shares) {
      throw new Error(`${filing.accession}: filing text ${filing.periodEnd.shares} disagrees with XBRL ${existing.shares} at ${filing.period}`);
    }
    if (!existing) {
      periodEnds.set(filing.period, { date: filing.period, shares: filing.periodEnd.shares, kind: "period-end", form: filing.form, accession: filing.accession });
    }
    covers.push({
      observation: { date: filing.cover.asOf, shares: filing.cover.shares, kind: "cover", form: filing.form, accession: filing.accession },
      period: filing.period, periodShares: filing.periodEnd.shares, filed: filing.filed,
    });
  }
  for (const fact of xbrl.facts.cover) {
    const period = xbrl.reportDates[fact[2]] ?? "";
    covers.push({
      observation: { date: fact[0], shares: fact[1], kind: "cover", form: fact[3], accession: fact[2] },
      period, periodShares: periodEnds.get(period)?.shares, filed: fact[4],
    });
  }

  const rejected: RejectedObservation[] = [];
  const accepted = new Map(periodEnds);
  const balanceSheets = [...periodEnds.values()].sort((a, b) => a.date.localeCompare(b.date));
  const coverByDate = new Map<string, Cover>();
  for (const cover of covers) {
    const { observation } = cover;
    const latest = balanceSheets.filter(row => row.date < observation.date).at(-1);
    let reason = "";
    if (!cover.period) reason = "The filing's reporting period is unknown, so the cover cannot be checked.";
    else if (observation.date <= cover.period) reason = `Cover date is not after the ${cover.period} period the filing reports; the date is misprinted.`;
    else if (cover.periodShares !== undefined && observation.shares < cover.periodShares) {
      reason = `Below the same filing's ${cover.period} balance-sheet count of ${cover.periodShares}; a stale or misprinted cover figure.`;
    } else if (latest && observation.shares < latest.shares) {
      reason = `Below the ${latest.date} balance-sheet count of ${latest.shares} (${latest.accession}) that precedes it; the cover restates an older count.`;
    }
    if (reason) { rejected.push({ ...observation, reason }); continue; }
    const held = coverByDate.get(observation.date);
    if (!held || cover.filed >= held.filed) coverByDate.set(observation.date, cover);
  }
  for (const [date, cover] of coverByDate) if (!accepted.has(date)) accepted.set(date, cover.observation);
  for (const { basis: _basis, ...offering } of filingCounts.offerings) {
    const latest = balanceSheets.filter(row => row.date < offering.date).at(-1);
    if (latest && offering.shares < latest.shares) throw new Error(`${offering.accession}: ${offering.shares} on ${offering.date} is below the ${latest.date} balance sheet`);
    if (!accepted.has(offering.date)) accepted.set(offering.date, offering);
  }

  const observations = [...accepted.values()].sort((a, b) => a.date.localeCompare(b.date));
  observations.forEach((row, index) => {
    const prior = observations[index - 1];
    if (prior && (row.shares > prior.shares * 2 || row.shares < prior.shares / 2)) {
      throw new Error(`Implausible share step ${prior.shares} -> ${row.shares} at ${row.date} (${row.accession}); fix the evidence first`);
    }
  });
  rejected.sort((a, b) => a.date.localeCompare(b.date) || (a.accession ?? "").localeCompare(b.accession ?? ""));
  return { observations, rejected };
}
