import bundledMarket from "./antimony-market.v1.json";
import type { AntimonyMarketFact, AntimonyMarketSnapshot, AntimonyMineCountry } from "./marketSchema";

/** Pure validation prevents withheld cells, reserve bounds and capacity from becoming zeros. */
export function validateAntimonyMarketSnapshot(value: unknown): AntimonyMarketSnapshot {
  const snapshot = value as AntimonyMarketSnapshot;
  if (!snapshot || snapshot.schemaVersion !== 1 || snapshot.edition !== 2026
      || snapshot.estimatedProductionYear !== 2025 || !Number.isFinite(Date.parse(snapshot.observedAt))) {
    throw new Error("Invalid antimony market edition or observation timestamp.");
  }
  const sourceIds = new Set(snapshot.sources?.map((source) => source.id));
  if (!sourceIds.size || snapshot.sources.some((source) => !/^https:\/\/(?:pubs\.)?usgs\.gov\//.test(source.url)
      || !/^\d{4}-\d{2}-\d{2}$/.test(source.publicationDate))) {
    throw new Error("Antimony market facts require dated official USGS sources.");
  }
  const facts: AntimonyMarketFact[] = [
    ...snapshot.worldMine.countries.flatMap((country) => [country.production2024, country.production2025, country.reserves]),
    snapshot.worldMine.total2024, snapshot.worldMine.total2025, snapshot.worldMine.reserves,
    ...snapshot.unitedStates.history.flatMap((year) => [year.mineProduction, year.primarySmelterProduction,
      year.secondarySmelterProduction, year.importsOreAndConcentrates, year.importsOxide,
      year.importsUnwroughtAndPowder, year.exportsOxide, year.exportsUnwroughtAndPowder,
      year.apparentConsumption, year.netImportReliance]),
  ];
  for (const fact of facts) {
    if (!fact || !sourceIds.has(fact.sourceId) || (fact.sourcePage !== 1 && fact.sourcePage !== 2)
        || typeof fact.estimated !== "boolean" || !fact.printed
        || !["metric-tonnes-antimony-content", "percent"].includes(fact.unit)
        || !["equal", "greater-than"].includes(fact.comparison)) {
      throw new Error("Antimony market fact is missing source, units or publication semantics.");
    }
    if (fact.status === "published-number") {
      if (typeof fact.value !== "number" || !Number.isFinite(fact.value) || fact.value < 0
          || (fact.unit === "percent" && fact.value > 100)) {
        throw new Error("Invalid published antimony market number.");
      }
    } else if (!["withheld", "not-available"].includes(fact.status) || fact.value !== null
        || fact.comparison !== "equal") {
      throw new Error("Withheld and unavailable antimony facts must remain null.");
    }
  }
  if (snapshot.worldMine.countries.length !== new Set(snapshot.worldMine.countries.map((country) => country.isoCode)).size
      || !snapshot.worldMine.countries.some((country) => country.isoCode === "US" && country.production2025.status === "withheld")
      || snapshot.unitedStates.processingCapacity.value !== null
      || snapshot.unitedStates.processingCapacity.status !== "not-available") {
    throw new Error("Antimony coverage or processing-capacity semantics are invalid.");
  }
  const sourceShares = snapshot.unitedStates.importSources;
  if (sourceShares.periodStart !== "2021-01-01" || sourceShares.periodEnd !== "2024-12-31"
      || sourceShares.category !== "total-metal-and-oxide" || !sourceIds.has(sourceShares.sourceId)
      || sourceShares.shares.some((share) => !Number.isFinite(share.percent) || share.percent < 0 || share.percent > 100)
      || sourceShares.shares.reduce((sum, share) => sum + share.percent, 0) !== 100) {
    throw new Error("US import-source shares require the disclosed four-year coverage and complete percentages.");
  }
  return snapshot;
}

/** Local bundled evidence only; no request, credentials or UAMY snapshot mutation. */
export const antimonyMarketSnapshot = validateAntimonyMarketSnapshot(bundledMarket);

export function marketFactDisplay(fact: AntimonyMarketFact): string {
  if (fact.status === "withheld") return "Withheld";
  if (fact.status === "not-available" || fact.value === null) return "Not available";
  return `${fact.comparison === "greater-than" ? ">" : ""}${fact.value.toLocaleString("en-US")}`;
}

/** Excludes withheld cells, zero output and aggregate totals from country ranking. */
export function marketProductionRanking(snapshot: AntimonyMarketSnapshot = antimonyMarketSnapshot,
  year: 2024 | 2025 = 2025, limit = 5): Array<{ country: AntimonyMineCountry; fact: AntimonyMarketFact }> {
  const key = year === 2025 ? "production2025" : "production2024";
  return snapshot.worldMine.countries.map((country) => ({ country, fact: country[key] }))
    .filter(({ fact }) => fact.status === "published-number" && fact.comparison === "equal" && fact.value !== null && fact.value > 0)
    .sort((left, right) => right.fact.value! - left.fact.value! || left.country.country.localeCompare(right.country.country))
    .slice(0, Math.max(0, Math.floor(limit)));
}
