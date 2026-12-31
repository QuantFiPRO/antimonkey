import { describe, expect, it } from "vitest";
import { normalizeFinancialHistory } from "../financials";
import { financialProvenance, financialReportDate, latestFinancialReport, toggleFinancialChange } from "./financialPresentation";

describe("financial statement presentation", () => {
  it("keeps provenance tied to the latest actual report across both display modes", () => {
    const history = normalizeFinancialHistory([
      { fiscal_quarter: "y_2025", period_date: "2025-12-31", rev: 100, source: "edgar_xbrl" },
      { fiscal_quarter: "q1_2026", period_date: "2026-03-31", rev: 20, source: "edgar_xbrl" },
      { fiscal_quarter: "q2_2026", period_date: "2026-06-30", rev: 30, source: "edgar_xbrl" },
    ], [], "2026-10-12");
    const original = structuredClone(history);
    expect(history.annual[0].source).toBe("derived_ytd");
    expect(latestFinancialReport(history)?.source).toBe("edgar_xbrl");
    expect(financialProvenance(latestFinancialReport(history)!)).toBe("SEC EDGAR XBRL via QuantFiPRO · Latest report Q2 '26 · Jun 30, 2026");
    history.quarterly.unshift(normalizeFinancialHistory([
      { fiscal_quarter: "q3_2026", period_date: "2026-09-30", rev: 40, source: "edgar_xbrl" },
    ], [], "2026-10-12").quarterly[0]);
    expect(financialProvenance(latestFinancialReport(history)!)).toBe("SEC EDGAR XBRL via QuantFiPRO · Latest report Q3 '26 · Sep 30, 2026");
    expect(history.annual).toEqual(original.annual);
    expect(history.quarterly.slice(1)).toEqual(original.quarterly);
  });

  it("supports annual-only and empty histories without inventing metadata", () => {
    const history = normalizeFinancialHistory([
      { fiscal_quarter: "y_2025", period_date: "2025-12-31", rev: 100, source: "curated" },
    ], [], "2026-10-12");
    expect(financialProvenance(latestFinancialReport(history)!)).toBe("QuantFiPRO curated · Latest report 2025 · Dec 31, 2025");
    expect(latestFinancialReport({ quarterly: [], annual: [] })).toBeNull();
  });

  it("formats the reporting date in UTC even at calendar boundaries", () => {
    expect(financialReportDate("2026-01-01")).toBe("Jan 1, 2026");
    expect(financialReportDate("2024-02-29")).toBe("Feb 29, 2024");
  });

  it("retains the optional delta/percent YoY toggle semantics", () => {
    expect(toggleFinancialChange("off", "delta")).toBe("delta");
    expect(toggleFinancialChange("delta", "delta")).toBe("off");
    expect(toggleFinancialChange("delta", "percent")).toBe("percent");
    expect(toggleFinancialChange("percent", "percent")).toBe("off");
  });
});
