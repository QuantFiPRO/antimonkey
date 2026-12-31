import { describe, expect, it } from "vitest";
import { BOOK_EDITION } from "./edition";
import { financialBookSnapshot } from "../index";

const { ownership, dilution, prices, developments } = BOOK_EDITION;
const LB_PER_T = 2204.62262;

describe("2026 edition research snapshots", () => {
  it("prints only a closed 13F quarter, reported after its filing deadline and before the cutoff", () => {
    expect(ownership.edition).toBe(2026);
    expect(ownership.latest.quarter).toBe("Q2_2026");
    expect(ownership.latest.periodEnd).toBe("2026-06-30");
    expect(ownership.latest.filingDeadline <= ownership.cutoff).toBe(true);
    for (const point of ownership.history) expect(point.filingDeadline <= ownership.cutoff).toBe(true);
    const keys = ownership.history.map((point) => Number(point.quarter.slice(3)) * 4 + Number(point.quarter[1]));
    expect(keys.every((key, index) => index === 0 || key > keys[index - 1])).toBe(true);
  });

  it("reconciles to QuantFiPRO's stored ownership summary, the 13F census and the edition's targets", () => {
    // The reconciliation targets supplied for this edition, as stored by QuantFiPRO.
    expect(ownership.latest).toMatchObject({ managers: 240, shares: 89_983_926, pct: 60.2014 });
    expect(ownership.latest.combined).toMatchObject({ institutions: 278, pct: 61.8486 });
    expect(ownership.yearAgo).toMatchObject({ quarter: "Q2_2025", managers: 118, pct: 27.1405, combined: { institutions: 137, pct: 27.8231 } });
    // The combined count is 13F managers plus estimated fund groups, never a census of owners.
    expect(ownership.latest.combined!.institutions).toBe(ownership.latest.managers + ownership.latest.combined!.estimatedFundGroups);
    expect(ownership.latest.combined!.label).toMatch(/estimate/i);
    expect(ownership.methodology.combined).toMatch(/not verified/i);
  });

  it("holds the complete register: every reporting CIK once, long shares only, largest first", () => {
    const { register, latest } = ownership;
    expect(register.complete).toBe(true);
    expect(register.rows).toHaveLength(latest.managers);
    expect(new Set(register.rows.map((row) => row.cik)).size).toBe(register.rows.length);
    expect(register.rows.every((row) => /^\d{10}$/.test(row.cik) && row.shares > 0)).toBe(true);
    expect(register.rows.reduce((sum, row) => sum + row.shares, 0)).toBe(latest.shares);
    expect(register.rows.map((row) => row.rank)).toEqual(register.rows.map((_, index) => index + 1));
    expect(register.rows.every((row, index) => index === 0 || row.shares <= register.rows[index - 1].shares)).toBe(true);
    expect(Math.abs(register.rows.reduce((sum, row) => sum + row.pctOutstanding, 0) - latest.pct!)).toBeLessThan(.001);
    const { reconciliation } = register;
    expect(reconciliation.secCensus.censusCiksMissingFromRegister).toEqual([]);
    expect(reconciliation.secCensus.registerCiksMissingFromCensus).toEqual([]);
    expect(reconciliation.secCensus.shareDifferences.every((entry) => entry.explained)).toBe(true);
    expect(reconciliation.positionChanges.changeDisagreements).toEqual([]);
    expect([reconciliation.positionChanges.new, reconciliation.positionChanges.increased, reconciliation.positionChanges.decreased])
      .toEqual([latest.positions.new, latest.positions.increased, latest.positions.decreased]);
    // The amended Cambridge position is counted once, with its declared chain kept on the row.
    const cambridge = register.rows.find((row) => row.cik === "0001419186")!;
    expect(cambridge.shares).toBe(313_376);
    expect(cambridge.treatment?.declaredChainShares).toBe(626_752);
    // A filer stored under two CIK spellings is one manager.
    expect(reconciliation.findings.some((finding) => finding.kind === "duplicate-cik-row")).toBe(true);
    expect(register.rows.every((row) => row.filing?.url?.startsWith("https://www.sec.gov/Archives/edgar/data/"))).toBe(true);
  });

  it("never carries the private database host or credentials into the bundle", () => {
    for (const snapshot of [ownership, dilution, prices, developments]) {
      const text = JSON.stringify(snapshot);
      expect(text).not.toMatch(/\.ts\.net|pb_auth|password|token/i);
    }
  });

  it("keeps the share bridge on the SEC share count and never counts buybacks twice", () => {
    const latest = dilution.quarters[dilution.quarters.length - 1];
    expect(latest.quarter).toBe("q2_2026");
    expect(latest.sharesEnd).toBe(financialBookSnapshot.history.quarterly.find((period) => period.key === latest.quarter)?.values.shares_outstanding);
    expect(latest.sharesEnd).toBe(149_471_369);
    for (const quarter of dilution.quarters.filter((entry) => entry.reconciles)) {
      expect(quarter.sharesBegin! + quarter.steps.reduce((sum, step) => sum + step.amount, 0)).toBeCloseTo(quarter.sharesEnd, 0);
      // Buyback and withheld counts are labels inside retirements and treasury, never steps of their own.
      expect(quarter.steps.every((step) => ["issuance", "retirement", "treasury", "residual"].includes(step.kind))).toBe(true);
    }
    expect(dilution.quarters.slice(-8).every((quarter) => quarter.reconciles && quarter.matchesSecSnapshot !== false)).toBe(true);
    // Before the August 19 authorization there are no program repurchases in the record.
    expect(dilution.quarters.reduce((sum, quarter) => sum + quarter.buybackShares, 0)).toBe(0);
    expect(latest.buybackClass).toBe("equity_comp");
    expect(latest.steps.find((step) => step.kind === "treasury")?.amount).toBe(-350_581);
  });

  it("labels each price indicator by product, basis and publisher, without splicing or interpolation", () => {
    expect(prices.unit).toBe("USD per pound");
    expect(prices.annual.filter((row) => row.year >= 2023).map((row) => [row.year, row.usdPerLb, row.estimate])).toEqual([[2023, 5.49, false], [2024, 10.24, false], [2025, 25, true]]);
    for (const point of prices.discrete) {
      expect(point.usdPerLb).toBeGreaterThan(0);
      expect(point.product && point.basis && point.publisher && point.sourceUrl).toBeTruthy();
      expect(prices.excluded.some((row) => row.date === point.date)).toBe(false);
    }
    expect(prices.discrete.filter((point) => point.kind === "argus-month")).toHaveLength(6);
    // Customs values are a proxy of one HTS code, month by month, with nothing filled in.
    const months = prices.customsProxy.map((row) => row.month);
    for (let index = 1; index < months.length; index++) {
      const [year, month] = months[index - 1].split("-").map(Number);
      expect(months[index]).toBe(month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`);
    }
    for (const row of prices.customsProxy) expect(row.usdPerLb).toBeCloseTo(row.customsValueUsd / row.quantityKg * 1000 / LB_PER_T, 3);
    expect(prices.methodology.proxy).toMatch(/not a spot price/i);
    for (const form of prices.trade.importSourcesByForm.forms) expect(form.shares.reduce((sum, share) => sum + share.percent, 0)).toBe(100);
  });

  it("records the year's developments precisely: dated, sourced, and qualified where a figure is not an outcome", () => {
    const entries = developments.entries;
    expect(entries.length).toBeGreaterThanOrEqual(6);
    expect(entries.length).toBeLessThanOrEqual(9);
    expect(entries.every((entry) => entry.date.startsWith("2026-"))).toBe(true);
    expect(entries.map((entry) => entry.date)).toEqual([...entries.map((entry) => entry.date)].sort());
    expect(entries.some((entry) => /groundbreaking/i.test(entry.headline))).toBe(false);
    for (const entry of entries) {
      expect(entry.printed.length).toBeLessThanOrEqual(72);
      expect(entry.headline.length).toBeLessThanOrEqual(34);
      expect(entry.source.url).toMatch(/^https:\/\//);
      if (entry.source.kind === "sec-filing") expect(entry.source.accession).toMatch(/^\d{10}-\d{2}-\d{6}$/);
    }
    const byId = Object.fromEntries(entries.map((entry) => [entry.id, entry]));
    expect(byId["funding-applications"].qualification).toMatch(/Applications, not awards/);
    expect(byId["repurchase-authorization"].qualification).toMatch(/not a completed repurchase/);
    expect(byId["americas-jv"].qualification).toMatch(/not a commissioned plant/);
    expect(byId["dla-deliveries"].qualification).toMatch(/not recognized revenue/);
    expect(byId["dla-deliveries"].qualification).toMatch(/contract ceiling/);
    expect(byId["radersburg-acquisition"].printed).toContain("$4.75 million");
    expect(byId["funding-applications"].date).toBe("2026-05-14");
  });
});
