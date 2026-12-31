import { describe, expect, it } from "vitest";
import { antimonyMarketSnapshot, marketFactDisplay, marketProductionRanking, validateAntimonyMarketSnapshot } from "./market";

describe("official antimony market evidence", () => {
  it("preserves published zero, withheld output, unavailable reserves and reserve bounds", () => {
    const countries = antimonyMarketSnapshot.worldMine.countries;
    const us = countries.find((country) => country.isoCode === "US")!;
    const canada = countries.find((country) => country.isoCode === "CA")!;
    const iran = countries.find((country) => country.isoCode === "IR")!;
    expect(us.production2025.value).toBeNull();
    expect(marketFactDisplay(us.production2025)).toBe("Withheld");
    expect(canada.production2025.value).toBe(0);
    expect(marketFactDisplay(canada.production2025)).toBe("0");
    expect(iran.reserves.value).toBeNull();
    expect(marketFactDisplay(iran.reserves)).toBe("Not available");
    expect(marketFactDisplay(antimonyMarketSnapshot.worldMine.reserves)).toBe(">2,000,000");
    expect(us.reserves.note).toContain("Idaho");
    expect(us.reserves.note).toContain("not UAMY");
    expect(antimonyMarketSnapshot.unitedStates.processingCapacity.value).toBeNull();
  });

  it("ranks only disclosed mine-output country cells and retains source estimate years", () => {
    const ranked = marketProductionRanking();
    expect(ranked.map(({ country, fact }) => [country.country, fact.value])).toEqual([
      ["China", 40000], ["Russia", 32000], ["Tajikistan", 22000], ["Bolivia", 5000], ["Burma", 4500],
    ]);
    expect(ranked.every(({ fact }) => fact.estimated && fact.sourcePage === 2)).toBe(true);
    expect(marketProductionRanking(antimonyMarketSnapshot, 2024, 2).map(({ fact }) => fact.value)).toEqual([40000, 40000]);
    expect(antimonyMarketSnapshot.worldMine.total2025.value).toBe(110000);
    expect(antimonyMarketSnapshot.worldMine.total2025.rounded).toBe(true);
    const rowSum = antimonyMarketSnapshot.worldMine.countries.reduce((sum, country) => sum + (country.production2025.value ?? 0), 0);
    expect(rowSum).not.toBe(antimonyMarketSnapshot.worldMine.total2025.value);
    expect(antimonyMarketSnapshot.worldMine.coverageNote).toContain("exclude United States");
  });

  it("keeps US imports, primary output and four-year source shares separate", () => {
    const history = antimonyMarketSnapshot.unitedStates.history;
    expect(history.map((year) => year.netImportReliance.value)).toEqual([85, 81, 81, 86, 91]);
    expect(history.map((year) => year.importsOxide.value)).toEqual([19100, 17000, 14000, 24000, 39000]);
    expect(history[4].primarySmelterProduction.value).toBe(700);
    expect(history[4].primarySmelterProduction.estimated).toBe(true);
    expect(antimonyMarketSnapshot.unitedStates.importSources.periodEnd).toBe("2024-12-31");
    expect(antimonyMarketSnapshot.sources[0].publicationDate).toBe("2026-02-06");
    expect(antimonyMarketSnapshot.sources[0].pdfSha256).toHaveLength(64);
  });

  it("rejects a falsely zeroed withheld cell, an inferred capacity and misdated import shares", () => {
    const badWithheld = structuredClone(antimonyMarketSnapshot);
    badWithheld.worldMine.countries[0].production2025.value = 0;
    expect(() => validateAntimonyMarketSnapshot(badWithheld)).toThrow("must remain null");
    const badCapacity = structuredClone(antimonyMarketSnapshot) as unknown as { unitedStates: { processingCapacity: { value: number } } };
    badCapacity.unitedStates.processingCapacity.value = 700;
    expect(() => validateAntimonyMarketSnapshot(badCapacity)).toThrow("processing-capacity");
    const badPeriod = structuredClone(antimonyMarketSnapshot) as unknown as { unitedStates: { importSources: { periodEnd: string } } };
    badPeriod.unitedStates.importSources.periodEnd = "2025-12-31";
    expect(() => validateAntimonyMarketSnapshot(badPeriod)).toThrow("four-year coverage");
  });
});
