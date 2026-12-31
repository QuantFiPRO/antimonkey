/**
 * Versioned research snapshots for one annual edition of the Financial Book.
 * Each file under editions/<year>/ is generated or curated by a reproducible,
 * source-audited script; the book reads them locally and makes no request.
 */

export interface OwnershipCohort { managers: number; shares: number; pct: number | null }

export interface OwnershipHistoryPoint {
  quarter: string;
  periodEnd: string;
  /** Statutory 13F deadline for the quarter; positions are as of periodEnd. */
  filingDeadline: string;
  managers: number;
  shares: number;
  pct: number | null;
  combined: { institutions: number; shares: number; pct: number | null; fundSeries: number | null } | null;
  sharesOutstanding: number | null;
  positions: { new: number | null; increased: number | null; decreased: number | null };
}

/** "closed": the filer reported the position at zero, a full exit. A missing report is never an exit. */
export type PositionStatus = "new" | "increased" | "decreased" | "unchanged" | "closed";

export interface RegisterRow {
  rank: number;
  cik: string;
  /** QuantFiPRO's presentation name; the SEC filer name is kept beside it. */
  name: string;
  filerName: string;
  institutionType: string | null;
  shares: number;
  pctOutstanding: number;
  change: { shares: number; status: PositionStatus; priorShares: number | null };
  filingDate: string | null;
  filing: { accessions: string[]; forms: string[]; amendmentTypes: string[]; reportType: string; url: string | null } | null;
  treatment?: { kind: string; declaredChainShares: number; note: string };
}

export interface OwnershipSnapshot {
  schemaVersion: 1;
  edition: number;
  symbol: string;
  cusip: string;
  cutoff: string;
  generatedAt: string;
  source: {
    publisher: string; collections: string[]; readAt: string; qfpModules: Record<string, string>;
    summaryUpdated: Record<string, string>; secCensus: { path: string; sha256: string; cutoff: string }; primary: string;
  };
  methodology: Record<"basis" | "managers" | "combined" | "denominator" | "positions" | "changes" | "exclusions", string>;
  latest: OwnershipCohort & {
    quarter: string; periodEnd: string; filingDeadline: string; sharesOutstanding: number;
    dealers: OwnershipCohort | null; legacyDealerExclusion: boolean | null;
    combined: { institutions: number; shares: number; pct: number | null; fundSeries: number; estimatedFundGroups: number; label: string; description: string } | null;
    positions: { new: number; increased: number; decreased: number };
  };
  yearAgo: (OwnershipCohort & { quarter: string; combined: { institutions: number; pct: number | null } | null }) | null;
  history: OwnershipHistoryPoint[];
  register: {
    quarter: string; periodEnd: string; basisShares: number;
    /** True only when the rows reconcile with the stored summary and the SEC census. */
    complete: boolean;
    reconciliation: {
      summaryManagers: number; registerManagers: number; summaryShares: number; registerShares: number;
      managersReconcile: boolean; sharesReconcile: boolean;
      secCensus: {
        path: string; sha256: string; cutoff: string; positiveCiks: number; declaredChainShares: number;
        registerCiksMissingFromCensus: string[]; censusCiksMissingFromRegister: string[];
        shareDifferences: { cik: string; register: number; census: number; explained: boolean }[];
      };
      positionChanges: {
        new: number; increased: number; decreased: number; unchanged: number;
        summaryNew: number | null; summaryIncreased: number | null; summaryDecreased: number | null;
        priorQuarter: string; priorQuarterRows: number; changeDisagreements: unknown[];
      };
      treatments: { cik: string; storedShares: number; treatment: string; shares: number; declaredChainShares: number; accessions: string[]; note: string }[];
      findings: { kind: string; quarter: string; cik: string; shares: number; note?: string }[];
    };
    rows: RegisterRow[];
  };
}

export interface BridgeStep { kind: "issuance" | "retirement" | "treasury" | "residual"; label: string; amount: number }
export interface IssuanceSource { key: string; label: string; shares: number | null; value: number | null }

export interface DilutionQuarter {
  quarter: string;
  periodEnd: string;
  sharesBegin: number | null;
  sharesEnd: number;
  netChange: number | null;
  qoqPct: number | null;
  yoyPct: number | null;
  /** QuantFiPRO's chain-linked dilution since the first quarter on file. */
  cumulativePct: number | null;
  grossIssued: number | null;
  retired: number | null;
  treasuryDelta: number | null;
  residual: number | null;
  withheldShares: number;
  buybackShares: number;
  steps: BridgeStep[];
  reconciles: boolean;
  reconciliationDifference: number | null;
  issuance: IssuanceSource[];
  quality: "full" | "partial" | "drift_only";
  splitSuspect: boolean;
  splitLabel: string | null;
  buybackClass: "trusted" | "equity_comp" | "no_data";
  sharesSource: string;
  secSnapshotShares: number | null;
  matchesSecSnapshot: boolean | null;
}

export interface DilutionSnapshot {
  schemaVersion: 1;
  edition: number;
  symbol: string;
  cutoff: string;
  generatedAt: string;
  source: { publisher: string; collections: string[]; readAt: string; qfpModules: Record<string, string>; primary: string; reconciledAgainst: string };
  methodology: Record<"identity" | "buybacks" | "issuance" | "rates" | "cumulative" | "treasury", string>;
  quarters: DilutionQuarter[];
}

export interface DevelopmentSource { title: string; url: string; accession: string | null; kind: "sec-filing" | "company-disclosure"; publicationDate: string }

export interface CompanyDevelopment {
  id: string;
  date: string;
  /** Printed day and month; the year is the edition's. */
  dateLabel: string;
  headline: string;
  /** One printed line: a shortened, exact statement of the source. */
  printed: string;
  status: string;
  facts: string[];
  qualification: string;
  quote: string;
  source: DevelopmentSource;
  additionalSources?: DevelopmentSource[];
}

export interface DevelopmentsSnapshot { schemaVersion: 1; edition: number; reviewedOn: string; method: string; entries: CompanyDevelopment[] }

export interface PricePoint {
  date: string;
  precision: "day" | "month";
  usdPerLb: number;
  kind: "argus-month" | "rotterdam-point";
  product: string;
  basis: string;
  publisher: string;
  sourceUrl: string;
  note: string | null;
}

export interface AntimonyPriceSnapshot {
  schemaVersion: 1;
  edition: number;
  cutoff: string;
  window: { start: string; end: string };
  unit: string;
  conversion: string;
  source: { publisher: string; files: Record<string, { path: string; sha256: string }> };
  methodology: Record<"summary" | "annual" | "monthly" | "rotterdam" | "proxy" | "excludedSeries", string>;
  annual: { year: number; usdPerLb: number; estimate: boolean }[];
  discrete: PricePoint[];
  customsProxy: { month: string; usdPerLb: number; customsValueUsd: number; quantityKg: number; lineItems: number; thin: boolean; sourceUrl: string; retrieved: string }[];
  excluded: { date: string; usdPerLb: number; source: string; reason: string }[];
  trade: {
    importSourcesByForm: {
      period: string; source: { title: string; url: string; publicationDate: string };
      forms: { form: string; hts: string; shares: { country: string; percent: number }[] }[];
    };
    exportControls: { date: string; label: string; short: string; text: string; source: { title: string; url: string } }[];
    monthlyUnwroughtImports: { month: string; tonnes: number; thin: boolean }[];
  };
}
