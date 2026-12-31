import { INCOME_METRICS,type FinancialPeriod } from "../../../utils/market/financials/financials.ts";
import type { BookFinancialPeriod,FieldEvidence } from "../schema/schema.ts";
import type { SecFact, SnapshotInput } from "./buildSnapshot";
import { unitFor, FLOW_TAGS, quarterEnd, latestDate, financialForm } from "./bookEvidenceRules";

interface CreateBookPeriodEnricherOptions {
  pbId: "qfp:financials_quarterly";
  select: (tags: string[], unit: string, start: string | undefined, end: string, beforeAccession?: string | undefined) => { fact: SecFact; tag: string; } | null;
  evidenceFor: (fact: SecFact, tag: string, key: string) => FieldEvidence;
  sourceFor: (fact: SecFact) => string;
  input: SnapshotInput;
}

export function createBookPeriodEnricher({
  pbId, select, evidenceFor, sourceFor, input,
}: CreateBookPeriodEnricherOptions) {
  const enrichPeriod = (base: FinancialPeriod, start: string, presentation: BookFinancialPeriod["presentation"]): BookFinancialPeriod => {
    const period: BookFinancialPeriod = { ...base, values: { ...base.values }, periodStart: start, presentation,
      publicationDate: null, operatingExpenses: null, evidence: {} };
    for (const metric of INCOME_METRICS) {
      if (!("numerator" in metric) && base.values[metric.key] !== null) period.evidence[metric.key] = {
        sourceIds: [pbId], publicationDate: null, method: "normalized-pocketbase", unit: unitFor(metric.key),
        note: "Provider row has no report-publication date or per-field filing provenance. Uncorroborated numeric zero remains null.",
      };
    }
    const end = period.periodEnd;
    const year = Number(end.slice(0, 4));
    const quarter = Math.ceil(Number(end.slice(5, 7)) / 3);
    for (const [key, tags] of Object.entries(FLOW_TAGS)) {
      const unit = unitFor(key);
      let selected = select(tags, unit, start, end);
      let value: number | null = selected?.fact.val ?? null;
      let evidence = selected ? evidenceFor(selected.fact, selected.tag, key) : undefined;
      // Cash-flow statements usually publish cumulative YTD. Subtract compatible
      // cumulative durations. EPS is non-additive and is NEVER subtracted/summed.
      if (!selected && presentation === "quarter" && quarter > 1 && key !== "eps") {
        const current = select(tags, unit, `${year}-01-01`, end);
        if (current) {
          const prior = select(tags, unit, `${year}-01-01`, quarterEnd(year, quarter - 1), current.fact.accn)
            ?? select(tags, unit, `${year}-01-01`, quarterEnd(year, quarter - 1));
          if (prior && prior.fact.filed <= current.fact.filed) {
            value = current.fact.val - prior.fact.val;
            evidence = { sourceIds: [...new Set([sourceFor(current.fact), sourceFor(prior.fact)])],
              publicationDate: latestDate([current.fact.filed, prior.fact.filed]), method: "difference-of-ytd", unit,
              xbrlTag: `us-gaap:${current.tag}`, note: `Cumulative ${current.fact.start}–${current.fact.end} less ${prior.fact.start}–${prior.fact.end}; latest available published operands.` };
          }
        }
      }
      if (evidence && value !== null) {
        if (key === "capex") value = -value; // existing financial convention: signed cash outflow
        if (key === "operatingExpenses") period.operatingExpenses = value;
        else period.values[key as keyof FinancialPeriod["values"]] = value;
        period.evidence[key as keyof typeof period.evidence] = evidence;
      } else if (key === "eps" && (presentation !== "quarter" || quarter === 4)) {
        // Weighted-average share counts can change; summed quarterly EPS is not annual EPS.
        period.values.eps = null;
        delete period.evidence.eps;
      }
    }
    // A face-statement "nil" can be absent from SEC's numeric Company Facts API.
    // Audited overrides must name the exact duration and original filing.
    for (const reviewed of input.filingFacts ?? []) {
      if (reviewed.periodStart !== start || reviewed.periodEnd !== end || reviewed.publicationDate > input.asOf) continue;
      if (!(reviewed.key in period.values) || !Number.isFinite(reviewed.value) || !financialForm(reviewed.form)) continue;
      const existing = period.evidence[reviewed.key as keyof typeof period.evidence];
      if (existing?.method === "reported" && existing.publicationDate && existing.publicationDate > reviewed.publicationDate) continue;
      const id = sourceFor({ end, val: reviewed.value, accn: reviewed.accession, filed: reviewed.publicationDate, form: reviewed.form });
      period.values[reviewed.key as keyof FinancialPeriod["values"]] = reviewed.value;
      period.evidence[reviewed.key as keyof typeof period.evidence] = {
        sourceIds: [id], publicationDate: reviewed.publicationDate, method: "reported",
        unit: unitFor(reviewed.key), note: reviewed.note,
      };
    }
    if (period.operatingExpenses === null && period.values.gp !== null && period.values.oi !== null) {
      period.operatingExpenses = period.values.gp - period.values.oi;
      const ingredients = [period.evidence.gp, period.evidence.oi];
      period.evidence.operatingExpenses = { sourceIds: [...new Set(ingredients.flatMap((e) => e?.sourceIds ?? []))],
        publicationDate: ingredients.every((e) => e?.publicationDate) ? latestDate(ingredients.map((e) => e?.publicationDate)) : null,
        method: "derived", unit: "USD", note: "Gross profit less operating income; not the G&A line alone." };
    }
    if (period.values.ocf !== null && period.values.capex !== null) {
      period.values.fcf = period.values.ocf + period.values.capex;
      const ingredients = [period.evidence.ocf, period.evidence.capex];
      period.evidence.fcf = { sourceIds: [...new Set(ingredients.flatMap((e) => e?.sourceIds ?? []))],
        publicationDate: ingredients.every((e) => e?.publicationDate) ? latestDate(ingredients.map((e) => e?.publicationDate)) : null,
        method: "derived", unit: "USD", note: "Operating cash flow plus signed PP&E purchases; excludes grant proceeds and non-cash additions." };
    }
    for (const metric of INCOME_METRICS) {
      if (!("numerator" in metric)) continue;
      const numerator = period.values[metric.numerator as keyof FinancialPeriod["values"]];
      period.values[metric.key] = numerator !== null && period.values.rev !== null && period.values.rev !== 0
        ? numerator / period.values.rev * 100 : null;
      if (period.values[metric.key] !== null) period.evidence[metric.key] = {
        sourceIds: [...new Set([...(period.evidence[metric.numerator as keyof typeof period.evidence]?.sourceIds ?? []), ...(period.evidence.rev?.sourceIds ?? [])])],
        publicationDate: period.evidence[metric.numerator as keyof typeof period.evidence]?.publicationDate && period.evidence.rev?.publicationDate
          ? latestDate([period.evidence[metric.numerator as keyof typeof period.evidence]?.publicationDate, period.evidence.rev?.publicationDate]) : null,
        method: "derived", unit: "percent",
      };
    }
    // Include a source-matched main filing even if all numeric facts are later comparatives.
    period.publicationDate = latestDate(Object.values(period.evidence).map((e) => e?.publicationDate));
    if (period.values.eps !== null && Math.abs(period.values.eps) > 1000) throw new Error("Unexpected EPS magnitude requires face-statement review");
    period.source = Object.values(period.evidence).some((e) => e?.sourceIds.some((id) => id.startsWith("sec:"))) ? "sec_xbrl" : period.source;
    if (presentation === "year-to-date") period.source = "derived_ytd";
    return period;
  };

  return {
    enrichPeriod,
  };
}
