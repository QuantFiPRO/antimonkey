import { describe, expect, it } from "vitest";
import {
  INCOME_METRICS,
  comparisonValue,
  financialChange,
  formatFinancialChange,
  formatFinancialCompact,
  formatFinancialValue,
  normalizeFinancialHistory,
} from "./financials";

const row = (fiscal_quarter: string, period_date: string, fields: Record<string, unknown> = {}) => ({
  fiscal_quarter, period_date, currency: "USD", source: "edgar_xbrl", ...fields,
});

describe("UAMY income statement mapping", () => {
  it("keeps standalone quarters and filed annual periods separate and in newest-first order", () => {
    const history = normalizeFinancialHistory([
      row("q1_2026", "2026-03-31", { rev: 6_784_069 }),
      row("y_2025", "2025-12-31", { rev: 20_000_000 }),
      row("q2_2026", "2026-06-30", { rev: 7_925_601 }),
      row("q3_2026", "2026-09-30", { rev: 999 }),
    ], [], "2026-08-01");
    expect(history.quarterly.map((period) => [period.label, period.values.rev])).toEqual([
      ["Q2 '26", 7_925_601], ["Q1 '26", 6_784_069],
    ]);
    expect(history.annual.map((period) => [period.label, period.values.rev])).toEqual([
      ["2026 YTD", 14_709_670], ["2025", 20_000_000],
    ]);
    expect(history.annual[0].source).toBe("derived_ytd");
  });

  it("preserves negative values and shows a corroborated zero EPS separately from missing data", () => {
    const history = normalizeFinancialHistory([
      row("q2_2026", "2026-06-30", { ni: 110_290, eps: 0, cogs: 0 }),
      row("q1_2026", "2026-03-31", { ni: -11_294_490, eps: -0.08 }),
    ], [{ quarter: 2, year: 2026, eps_actual: 0, has_eps_actual: true }], "2026-08-01");
    expect(history.quarterly[0].values.eps).toBe(0);
    expect(history.quarterly[0].values.cogs).toBeNull();
    expect(history.quarterly[1].values.ni).toBe(-11_294_490);
    expect(history.quarterly[1].values.eps).toBe(-0.08);
    expect(normalizeFinancialHistory([row("q2_2026", "2026-06-30", { eps: 0 })], [], "2026-08-01")
      .quarterly[0].values.eps).toBeNull();
    expect(normalizeFinancialHistory([row("q2_2026", "2026-06-30", { eps: 0 })], [
      { quarter: 2, year: 2026, eps_actual: 0, has_eps_actual: true, report_date: "2026-08-11" },
      { quarter: 2, year: 2026, eps_actual: 0.01, has_eps_actual: true, report_date: "2026-08-12" },
    ], "2026-08-13").quarterly[0].values.eps).toBeNull();
  });

  it("derives annual values only from four standalone quarters, carrying missing fields and period-end shares", () => {
    const history = normalizeFinancialHistory([
      row("q1_2025", "2025-03-31", { rev: 2, ni: -5, eps: -0.05, shares_outstanding: 100 }),
      row("q2_2025", "2025-06-30", { rev: 3, ni: 2, eps: 0.02, shares_outstanding: 110 }),
      row("q3_2025", "2025-09-30", { rev: 4, ni: 2, eps: 0.02, shares_outstanding: 120 }),
      row("q4_2025", "2025-12-31", { rev: 5, ni: 2, eps: 0.02, shares_outstanding: 130 }),
      row("q1_2026", "2026-03-31", { rev: 6 }),
      row("q2_2026", "2026-06-30", { rev: 7 }),
    ], [], "2026-08-01");
    expect(history.annual.map((period) => period.label)).toEqual(["2026 YTD", "2025"]);
    expect(history.annual[0].values.rev).toBe(13);
    expect(history.annual[0].values.ni).toBeNull();
    expect(history.annual[1].source).toBe("derived_four_quarters");
    expect(history.annual[1].values.rev).toBe(14);
    expect(history.annual[1].values.ni).toBe(1);
    expect(history.annual[1].values.sga).toBeNull();
    expect(history.annual[1].values.shares_outstanding).toBe(130);
    expect(history.annual[1].values.eps).toBeCloseTo(0.01);
  });

  it("adds QFP income/cash flow fields and computes margins from matching revenue", () => {
    const history = normalizeFinancialHistory([
      row("q2_2026", "2026-06-30", { rev: 100, gp: 25, oi: -10, ocf: -4, capex: -3, fcf: -7, sbc: 5, dividends: 0 }),
    ], [], "2026-08-01");
    const values = history.quarterly[0].values;
    expect(values.gross_margin).toBe(25);
    expect(values.operating_margin).toBe(-10);
    expect(values.ocf_margin).toBe(-4);
    expect(values.sbc_rev).toBe(5);
    expect(values.capex).toBe(-3);
    expect(values.dividends).toBeNull();
    expect(history.annual).toHaveLength(0);
  });

  it("compares quarters YoY and YTD with the same quarters of the prior year", () => {
    const history = normalizeFinancialHistory([
      row("q1_2025", "2025-03-31", { rev: 10 }),
      row("q2_2025", "2025-06-30", { rev: 20 }),
      row("q3_2025", "2025-09-30", { rev: 30 }),
      row("q4_2025", "2025-12-31", { rev: 40 }),
      row("q1_2026", "2026-03-31", { rev: 15 }),
      row("q2_2026", "2026-06-30", { rev: 25 }),
    ], [], "2026-08-01");
    const q2 = history.quarterly[0];
    const ytd = history.annual[0];
    expect(comparisonValue(history, "quarterly", q2, "rev")).toBe(20);
    expect(comparisonValue(history, "annual", ytd, "rev")).toBe(30);
    expect(financialChange(ytd.values.rev, 30, "delta")).toBe(10);
    expect(financialChange(ytd.values.rev, 30, "percent")).toBeCloseTo(33.333, 2);
    expect(financialChange(40, 0, "percent")).toBeNull();
  });

  it("formats dollars, per-share values and share counts with their own units", () => {
    const revenue = INCOME_METRICS.find((metric) => metric.key === "rev")!;
    const eps = INCOME_METRICS.find((metric) => metric.key === "eps")!;
    const shares = INCOME_METRICS.find((metric) => metric.key === "shares_outstanding")!;
    const margin = INCOME_METRICS.find((metric) => metric.key === "gross_margin")!;
    expect(formatFinancialValue(-11_294_490, revenue)).toBe("-$11,294,490");
    expect(formatFinancialValue(0, eps)).toBe("$0.00");
    expect(formatFinancialValue(-0.08, eps)).toBe("-$0.08");
    expect(formatFinancialValue(149_471_369, shares)).toBe("149,471,369");
    expect(formatFinancialValue(null, revenue)).toBe("—");
    expect(formatFinancialCompact(7_925_601, revenue)).toMatch(/^\$7\.9M$/);
    expect(formatFinancialValue(18.25, margin)).toBe("18.3%");
    expect(formatFinancialChange(-2.5, margin, "delta")).toBe("−2.5 pp");
  });
});
