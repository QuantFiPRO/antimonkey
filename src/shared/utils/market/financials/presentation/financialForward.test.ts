import { describe, expect, it } from "vitest";
import { normalizeFinancialHistory } from "../financials";
import { buildFinancialForwardSeries, forwardPointsForMode } from "./financialForward";

const history = normalizeFinancialHistory([
  { fiscal_quarter: "q1_2025", period_date: "2025-03-31", rev: 7_000_005, eps: 0.02 },
  { fiscal_quarter: "q2_2025", period_date: "2025-06-30", rev: 10_525_123, eps: 0.03 },
  { fiscal_quarter: "q3_2025", period_date: "2025-09-30", rev: 8_701_951, eps: -0.04 },
  { fiscal_quarter: "q4_2025", period_date: "2025-12-31", rev: 13_030_629, eps: -0.0021 },
  { fiscal_quarter: "q1_2026", period_date: "2026-03-31", rev: 6_784_069, eps: -0.08 },
  { fiscal_quarter: "q2_2026", period_date: "2026-06-30", rev: 7_925_601, eps: 0 },
], [{ quarter: 2, year: 2026, eps_actual: 0, has_eps_actual: true }], "2026-08-01");

const estimates = {
  rev_est_next_q: 21_700_000,
  rev_est_next_q2: 34_112_500,
  rev_est_current_y: 64_094_670,
  rev_est_next_y: 227_633_330,
  eps_est_next_q: -0.01,
  eps_est_next_q2: 0.01,
  eps_est_current_y: -0.07,
  eps_est_next_y: 0.10,
  shares_outstanding: 149_669_384,
};

describe("UAMY forward chart values", () => {
  it("keeps reported YTD separate from the current-year consensus cap", () => {
    const series = buildFinancialForwardSeries("rev", history, estimates);
    expect(history.annual[0].label).toBe("2026 YTD");
    expect(history.annual[0].values.rev).toBe(14_709_670);
    expect(series.currentYearCap).toEqual({ key: "y_2026", full: 64_094_670 });
    expect(forwardPointsForMode(series, "annual")[0]).toEqual({
      key: "y_2027", label: "2027", value: 227_633_330, tier: "estimate",
    });
    expect(series.annual[1].tier).toBe("projected");
    expect(series.annual[1].value).toBeGreaterThan(330_000_000);
  });

  it("uses QFP next-quarter consensus before quarterly projections", () => {
    const series = buildFinancialForwardSeries("rev", history, estimates);
    expect(series.quarterly.slice(0, 2).map((point) => [point.key, point.value, point.tier])).toEqual([
      ["q3_2026", 21_700_000, "estimate"],
      ["q4_2026", 34_112_500, "estimate"],
    ]);
    expect(series.quarterly[2].tier).toBe("projected");
    expect(buildFinancialForwardSeries("gp", history, estimates).annual).toEqual([]);
    expect(buildFinancialForwardSeries("rev", history, null).annual).toEqual([]);
  });
});
