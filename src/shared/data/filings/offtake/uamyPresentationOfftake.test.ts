import { describe, expect, it } from "vitest";
import type { EcosystemRecord } from "../../../support/model/types";
import { withPresentationOfftake } from "./uamyPresentationOfftake";
import source from "./uamyPresentationOfftake.json";
import manifest from "../presentation/uamyPresentationImport.json";

describe("read-only Offtake source enrichment", () => {
  it("matches SDRC's logo to its actual issuer while retaining the stored data date", () => {
    const old = { ...withPresentationOfftake([])[0], id: "sdrc", Ticker: "SDRC", Business_Name: "Sunshine & Recovery Inc", updated: "2026-03-10 02:39:50.281Z" };
    expect(withPresentationOfftake([old])[0]).toMatchObject({ id: "sdrc", Business_Name: "Sidney Resources", Link: "https://sidneyresources.com/", updated: old.updated });
  });
  it("updates the existing Trigg identity without changing its record timestamp or adding a duplicate", () => {
    const old = { ...withPresentationOfftake([])[0], id: "trigg", Ticker: "TMGLF", Business_Name: "Trigg Minerals Ltd", updated: "2025-11-07 17:05:05.451Z" };
    const next = withPresentationOfftake([old]);
    expect(next.filter(record => record.Ticker === "AT4.AX")).toHaveLength(1);
    expect(next[0]).toMatchObject({ id: old.id, updated: old.updated, sourceAsOf: "2026-10-08", Business_Name: "American Tungsten & Antimony" });
    expect(withPresentationOfftake(next)).toEqual(next);
  });
  it("shows the five disclosed relationships with unknown identifiers left unknown", () => {
    const records = withPresentationOfftake([]);
    expect(records).toHaveLength(5);
    expect(records.every(row => row.Ticker === "" && row.Market_Cap === 0)).toBe(true);
    expect(records.find(row => row.Business_Name === "Defense Logistics Agency")!.UAMY_Relevance).toContain("not guaranteed revenue");
    expect(records.find(row => row.Country === "Canada")!.Business_Name).toContain("Undisclosed");
    expect(records.find(row => row.Country === "Canada")!.UAMY_Relevance).toContain("not 120 tons of elemental Sb");
  });
  it("deduplicates later database upserts and preserves later owner edits", () => {
    const records = withPresentationOfftake([]).map(row => ({ ...row, UAMY_Relevance: "Later owner disclosure" }));
    expect(withPresentationOfftake(records)).toEqual(records);
    const usas: EcosystemRecord = { ...records[0], id: source.updates[0].id, Business_Name: "Later company name", UAMY_Relevance: "New operating facility disclosure" };
    const merged = withPresentationOfftake([usas])[0];
    expect(merged.Business_Name).toBe(usas.Business_Name);
    expect(merged.UAMY_Relevance).toContain(usas.UAMY_Relevance);
  });
  it("corrects the old Thompson Falls hydromet description while preserving market data", () => {
    const update = source.updates[0];
    const usas: EcosystemRecord = { ...withPresentationOfftake([])[0], id: update.id, Business_Name: update.expected.Business_Name, UAMY_Relevance: update.expected.UAMY_Relevance, Market_Cap: 123, Ticker: "USAS" };
    const merged = withPresentationOfftake([usas])[0];
    expect(merged.UAMY_Relevance).toContain("Silver Valley, Idaho");
    expect(merged.UAMY_Relevance).not.toContain("Thompson Falls hydromet");
    expect(merged.Market_Cap).toBe(123);
    expect(withPresentationOfftake(withPresentationOfftake([usas]))).toEqual(withPresentationOfftake([usas]));
  });
  it("keeps the displayed facts aligned with the pending database manifest", () => {
    expect(source.updates).toEqual(manifest.updates.filter(item => item.collection === "uamy_offtake"));
    expect(source.records.map(({ id, ...item }) => item)).toEqual(manifest.records.filter(item => item.collection === "uamy_offtake"));
  });
});
