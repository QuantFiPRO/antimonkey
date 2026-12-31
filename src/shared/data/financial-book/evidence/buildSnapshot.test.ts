import { describe, expect, it } from "vitest";
import { buildFinancialBookSnapshot, type SnapshotInput, type SecCompanyFacts, type SecSubmissions, type PocketBaseCapture } from "./buildSnapshot";
import { comparisonValue } from "../../../utils/market/financials/financials";
import { financialBookComparisonValue } from "../market/comparison";
import secInput from "../../../../../scripts/financial-book/evidence/sec-uamy-input.v1.json";
import pbInput from "../../../../../scripts/financial-book/evidence/pocketbase-uamy-20261013.json";
import filingAudit from "../../../../../scripts/financial-book/evidence/filing-face-statement-audit.v1.json";
import bundled from "../uamy.v1.json";

const input: SnapshotInput = {
  facts: secInput.facts as SecCompanyFacts,
  submissions: secInput.submissions as SecSubmissions,
  pocketbase: pbInput as PocketBaseCapture,
  asOf: bundled.availableThrough,
  refreshedAt: bundled.lastRefresh,
  filingFacts: filingAudit.filingFacts,
  rejectedEpsAccessions: filingAudit.rejectedEpsAccessions,
};
const fixture = () => structuredClone(input);

describe("financial book source semantics", () => {
  it("replays the bundled snapshot exactly from immutable projected evidence", () => {
    expect(buildFinancialBookSnapshot(input)).toEqual(bundled);
  });

  it("matches SEC face-statement totals and preserves nil EPS as qualified reported zero", () => {
    const snapshot = buildFinancialBookSnapshot(input);
    const quarter = snapshot.history.quarterly[0];
    const second = snapshot.history.quarterly.find((p) => p.key === "q2_2026")!;
    const prior = snapshot.history.quarterly.find((p) => p.key === "q2_2025")!;
    expect(quarter.key).toBe("q3_2026");
    expect(quarter.values).toMatchObject({ rev: 10133437, cogs: 5839295, gp: 4294142, oi: -5983345, ni: -9526056, eps: -0.06 });
    expect(quarter.operatingExpenses).toBe(10277487);
    expect(second.values).toMatchObject({ rev: 7925601, oi: -6980900, ni: 110290, eps: 0 });
    expect(second.evidence.eps?.note).toContain("reported rounded display");
    expect(quarter.values.rd).toBeNull();
    expect(prior.values.eps).toBe(0);
    expect(quarter.values.gp! - quarter.operatingExpenses!).toBe(quarter.values.oi);
    expect(snapshot.balanceSheets[0].values).toMatchObject({
      cashAndEquivalents: 30053201, restrictedCash: 821612,
      assets: 190283461, liabilities: 18338326, equity: 171945135, workingCapital: 56232142,
    });
  });

  it("uses duration arithmetic for cash flows and weighted annual EPS, with matched YTD comparison", () => {
    const snapshot = buildFinancialBookSnapshot(input);
    const quarter = snapshot.history.quarterly[0];
    const annual = snapshot.history.annual[0];
    const first = snapshot.history.quarterly.find((p) => p.key === "q1_2026")!;
    const second = snapshot.history.quarterly.find((p) => p.key === "q2_2026")!;
    expect(first.values.capex).toBe(-12581587);
    expect(second.values.capex).toBe(-10231754);
    expect(quarter.values.capex).toBe(-5541195);
    expect(quarter.evidence.capex?.sourceIds).toHaveLength(2);
    expect(quarter.evidence.capex?.method).toBe("difference-of-ytd");
    expect(quarter.values.fcf).toBe(quarter.values.ocf! + quarter.values.capex!);
    expect(annual.label).toBe("2026 YTD");
    expect(annual.values.eps).toBe(-0.14);
    expect(annual.values.capex).toBe(-28354536);
    expect(comparisonValue(snapshot.history, "annual", annual, "rev")).toBe(26227079);
    expect(financialBookComparisonValue(snapshot, "annual", annual, "eps")).toBe(-0.03);
    expect(financialBookComparisonValue(snapshot, "annual", annual, "operatingExpenses")).toBe(11761900);
    for (const period of [...snapshot.history.quarterly, ...snapshot.history.annual, ...snapshot.yearToDateComparatives]) {
      expect(period.values.eps === null || Math.abs(period.values.eps) < 1).toBe(true);
    }
    for (const q4 of snapshot.history.quarterly.filter((p) => p.key.startsWith("q4_"))) {
      expect(q4.values.eps === null || q4.evidence.eps?.method === "reported").toBe(true);
    }
  });

  it("keeps source links and true publication dates attached to every derived financial amount", () => {
    const snapshot = buildFinancialBookSnapshot(input);
    const sourceIds = new Set(snapshot.sources.map((source) => source.id));
    for (const period of [...snapshot.history.quarterly, ...snapshot.history.annual]) {
      for (const evidence of Object.values(period.evidence)) {
        expect(evidence?.sourceIds.length).toBeGreaterThan(0);
        expect(evidence?.sourceIds.every((id) => sourceIds.has(id))).toBe(true);
        expect(!evidence?.publicationDate || evidence.publicationDate <= snapshot.availableThrough).toBe(true);
      }
    }
    expect(snapshot.estimates.publicationDate).toBeNull();
    expect(Object.values(snapshot.estimates.targetPeriods).every((value) => value === null)).toBe(true);
    expect(snapshot.executiveSummary?.paragraphs.some((p) => p.sourceIds.includes("sec:0001104659-26-126237"))).toBe(true);
    expect(snapshot.executiveSummary?.reportingPeriodEnd).toBe("2026-09-30");
  });

  it("refreshes a newly published SEC quarter without stale PB rows or stale editorial prose", () => {
    // Start from the capture as it stood before the September 10-Q, then publish a synthetic one.
    const next = fixture();
    next.asOf = "2026-11-12";
    for (const fact of Object.values(next.facts.facts["us-gaap"])) {
      for (const [unit, rows] of Object.entries(fact.units)) fact.units[unit] = rows.filter((row) => row.accn !== "0001104659-26-126202");
    }
    for (const [tag, value] of [["RevenueFromContractWithCustomerExcludingAssessedTax", 12000000], ["CostOfRevenue", 9000000], ["GrossProfit", 3000000], ["OperatingIncomeLoss", 100000], ["OperatingExpenses", 2900000]] as const) {
      next.facts.facts["us-gaap"][tag].units.USD.push({
        start: "2026-07-01", end: "2026-09-30", val: value,
        filed: "2026-11-10", accn: "0001104659-26-123456", form: "10-Q",
      });
    }
    const snapshot = buildFinancialBookSnapshot(next);
    expect(snapshot.latestReportingPeriod).toBe("2026-09-30");
    expect(snapshot.history.quarterly[0].values.rev).toBe(12000000);
    expect(snapshot.executiveSummary).toBeNull();
    expect(snapshot.omissions.some((note) => note.includes("freshly sourced editorial"))).toBe(true);
    const beforePublication = buildFinancialBookSnapshot({ ...next, asOf: "2026-11-09" });
    expect(beforePublication.latestReportingPeriod).toBe("2026-06-30");
    const revised = fixture();
    revised.facts.facts["us-gaap"].OperatingIncomeLoss.units.USD
      .filter((fact) => fact.start === "2026-07-01" && fact.end === "2026-09-30" && fact.accn === "0001104659-26-126202")
      .forEach((fact) => { fact.val = -5983999; });
    expect(buildFinancialBookSnapshot(revised).executiveSummary).toBeNull();
  });

  it("refuses incomplete provider captures, issuer mismatch and irreconcilable SEC balance sheets", () => {
    expect(() => buildFinancialBookSnapshot({ ...input, refreshedAt: "10/13/2026 04:39:45" })).toThrow("ISO");
    expect(() => buildFinancialBookSnapshot({ ...input, asOf: "2026-02-30" })).toThrow("cutoff");
    expect(() => buildFinancialBookSnapshot({ ...input, rejectedEpsAccessions: [] })).toThrow("face-statement review");
    expect(() => buildFinancialBookSnapshot({ ...input, pocketbase: { ...input.pocketbase, pagination: { financials: true } } })).toThrow("Incomplete");
    expect(() => buildFinancialBookSnapshot({ ...input, facts: { ...input.facts, cik: 1 } })).toThrow("identity");
    const changed = fixture();
    changed.facts.facts["us-gaap"].Assets.units.USD
      .filter((fact) => fact.end === "2026-06-30" && fact.accn === "0001104659-26-094035")
      .forEach((fact) => { fact.val += 100; });
    expect(() => buildFinancialBookSnapshot(changed)).toThrow("does not reconcile");
  });
});
