import { describe, expect, it } from "vitest";
import historical from "./Historical.tsx?raw";
import css from "../../../../styles/market/financials/historical.css?raw";

describe("Historical columns", () => {
  it("has no options columns: the tape starts 2026-09-02 and can never be backfilled", () => {
    expect(historical).not.toMatch(/optionsPremium|netFlow|c-premium|c-flow|flowBySession/);
    expect(css).not.toMatch(/c-premium|c-flow|\.flow\b/);
  });
  it("reads at the 12px body size with 10px column heads", () => {
    expect(css).toMatch(/\.hist-table \{[^}]*font-size: var\(--fs-body\);/);
    expect(css).toMatch(/\.hist-table th \{[^}]*font-size: 10px;/);
  });
});
