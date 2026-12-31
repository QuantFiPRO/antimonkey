/** USGS market facts are distinct from UAMY's SEC financial statements. */
export type MarketFactStatus = "published-number" | "withheld" | "not-available";

export interface AntimonyMarketFact {
  value: number | null;
  status: MarketFactStatus;
  estimated: boolean;
  comparison: "equal" | "greater-than";
  unit: "metric-tonnes-antimony-content" | "percent";
  printed: string;
  sourceId: string;
  sourcePage: 1 | 2;
  rounded?: boolean;
  note?: string;
}

export interface AntimonyMineCountry {
  country: string;
  isoCode: string;
  production2024: AntimonyMarketFact;
  production2025: AntimonyMarketFact;
  reserves: AntimonyMarketFact;
}

export interface AntimonyUsYear {
  year: number;
  mineProduction: AntimonyMarketFact;
  primarySmelterProduction: AntimonyMarketFact;
  secondarySmelterProduction: AntimonyMarketFact;
  importsOreAndConcentrates: AntimonyMarketFact;
  importsOxide: AntimonyMarketFact;
  importsUnwroughtAndPowder: AntimonyMarketFact;
  exportsOxide: AntimonyMarketFact;
  exportsUnwroughtAndPowder: AntimonyMarketFact;
  apparentConsumption: AntimonyMarketFact;
  netImportReliance: AntimonyMarketFact;
}

export interface AntimonyMarketSnapshot {
  schemaVersion: 1;
  snapshotVersion: string;
  observedAt: string;
  edition: 2026;
  estimatedProductionYear: 2025;
  sources: Array<{
    id: string;
    title: string;
    url: string;
    publicationDate: string;
    editionRevisionDate: string;
    pdfSha256?: string;
    note?: string;
  }>;
  worldMine: {
    countries: AntimonyMineCountry[];
    total2024: AntimonyMarketFact;
    total2025: AntimonyMarketFact;
    reserves: AntimonyMarketFact;
    coverageNote: string;
  };
  unitedStates: {
    history: AntimonyUsYear[];
    importSources: {
      periodStart: "2021-01-01";
      periodEnd: "2024-12-31";
      category: "total-metal-and-oxide";
      unit: "percent";
      shares: Array<{ country: string; percent: number }>;
      sourceId: string;
      sourcePage: 1;
    };
    processingCapacity: {
      value: null;
      unit: "metric-tonnes-antimony-content-per-year";
      status: "not-available";
      note: string;
    };
  };
  definitions: Array<{ term: string; text: string; sourceId: string }>;
  limitations: string[];
}
