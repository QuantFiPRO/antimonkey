import type { EcosystemRecord } from "../../../support/model/types";
import source from "./uamyPresentationOfftake.json";

/** Offtake is read-only to the desktop's ordinary PocketBase client. Disclosed
 * source relationships still belong in the app; database identities deduplicate
 * them when an authorized operator applies the prepared upserts later. */
export function withPresentationOfftake(records: readonly EcosystemRecord[]): EcosystemRecord[] {
  const current = records.map(record => {
    if (record.Ticker === "SDRC") {
      return { ...record, Business_Name: "Sidney Resources", Link: "https://sidneyresources.com/", sourceAsOf: "2026-10-08",
        Research_Note: "SDRC identifies Sidney Resources. The stored Sunshine & Recovery name was inconsistent with this ticker. Issuer identity checked October 8, 2026; the remaining fields retain the dated database record." };
    }
    if (/^(TMGLF|TMG\.AX|AT4\.AX|ATALF)$/i.test(record.Ticker) || /Trigg Minerals/i.test(record.Business_Name)) {
      return { ...record, Ticker: "AT4.AX", Business_Name: "American Tungsten & Antimony", Link: "https://ataa.com/", sourceAsOf: "2026-10-08",
        Research_Note: "Formerly Trigg Minerals (TMG / TMGLF). Current listings: ASX AT4 and OTCQB ATALF. The issuer lists Antimony Canyon and Central Idaho in its U.S. portfolio. Identity checked October 8, 2026. No confirmed USAC supply agreement is inferred." };
    }
    const update = source.updates.find(item => item.id === record.id);
    if (!update) return record;
    const patch = Object.fromEntries(Object.entries(update.set).filter(([key, value]) =>
      record[key as keyof EcosystemRecord] === update.expected[key as keyof typeof update.expected]
      || record[key as keyof EcosystemRecord] === value));
    const context = `\n\n[August 12, 2026 presentation]\n${update.append.text}`;
    const relevance = typeof patch.UAMY_Relevance === "string" ? patch.UAMY_Relevance : record.UAMY_Relevance;
    return { ...record, ...patch, sourceAsOf: "2026-08-12", UAMY_Relevance: record.UAMY_Relevance.includes(context) ? record.UAMY_Relevance : `${relevance}${context}` };
  });
  for (const item of source.records) {
    if (current.some(record => record.id === item.id)) continue;
    current.push({ id: item.id, Ticker: "", Market_Cap: 0, sourceAsOf: "2026-08-12", ...item.payload });
  }
  return current;
}
