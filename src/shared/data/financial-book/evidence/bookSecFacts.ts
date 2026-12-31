import type { BookSource,FieldEvidence } from "../schema/schema.ts";
import type { SnapshotInput, SecFact } from "./buildSnapshot";
import { financialForm, unitFor } from "./bookEvidenceRules";

interface IndexBookSecFactsOptions {
  input: SnapshotInput;
  fromYear: number;
}

export function indexBookSecFacts({
  input, fromYear,
}: IndexBookSecFactsOptions) {
  const sources = new Map<string, BookSource>();
  const filingMetadata = new Map<string, { date: string; end: string; document: string; form: string }>();
  const recent = input.submissions.filings.recent;
  recent.accessionNumber.forEach((accn, i) => {
    filingMetadata.set(accn, { date: recent.filingDate[i], end: recent.reportDate[i], document: recent.primaryDocument[i], form: recent.form[i] });
  });
  const sourceFor = (fact: SecFact) => {
    const id = `sec:${fact.accn}`;
    const meta = filingMetadata.get(fact.accn);
    sources.set(id, {
      id, kind: "sec-filing", title: `UAMY ${fact.form}, filed ${fact.filed}`,
      url: `https://www.sec.gov/Archives/edgar/data/101538/${fact.accn.replace(/-/g, "")}/${meta?.document ?? `${fact.accn}-index.htm`}`,
      publicationDate: fact.filed, reportingPeriodEnd: meta?.end ?? null, accession: fact.accn,
    });
    return id;
  };
  const factsFor = (tags: string[], unit: string) => tags.flatMap((tag) =>
    (input.facts.facts["us-gaap"]?.[tag]?.units[unit] ?? [])
      .filter((fact) => {
        if (!financialForm(fact.form) || fact.filed > input.asOf || fact.end > input.asOf || fact.end < `${fromYear}-01-01` || !Number.isFinite(fact.val)) return false;
        if (tag === "EarningsPerShareDiluted") {
          if (input.rejectedEpsAccessions?.includes(fact.accn)) return false;
          if (Math.abs(fact.val) > 1000) throw new Error(`Unexpected EPS magnitude in ${fact.accn}; requires face-statement review, not automatic correction`);
        }
        return true;
      })
      .map((fact) => ({ fact, tag })));
  const select = (tags: string[], unit: string, start: string | undefined, end: string, beforeAccession?: string) => {
    const candidates = factsFor(tags, unit).filter(({ fact }) => fact.start === start && fact.end === end
      && (!beforeAccession || fact.accn === beforeAccession));
    candidates.sort((a, b) => b.fact.filed.localeCompare(a.fact.filed) || b.fact.accn.localeCompare(a.fact.accn));
    // Multiple conflicting values within one filing/context must not be guessed.
    const latest = candidates[0];
    if (!latest) return null;
    const sameFiling = candidates.filter(({ fact }) => fact.accn === latest.fact.accn);
    if (new Set(sameFiling.map(({ fact }) => fact.val)).size > 1) return null;
    return latest;
  };
  const evidenceFor = (fact: SecFact, tag: string, key: string): FieldEvidence => ({
    sourceIds: [sourceFor(fact)], publicationDate: fact.filed, method: "reported", xbrlTag: `us-gaap:${tag}`, unit: unitFor(key),
  });

  return {
    sources, sourceFor, factsFor, select, evidenceFor,
  };
}
