import { describe, expect, it } from "vitest";
import { ATLAS_COUNTRY_LABEL, ATLAS_SITES, ATLAS_SITE_BY_ID } from "../../atlas";
import { antimonyFactsForSite, atlasGradeLabel, ATLAS_ANTIMONY_BY_ID } from "./atlasAntimony";
import audit from "../../../../../../docs/research/atlas-inventory-audit-2026-10-05.json";
import { ATLAS_ADVERSARIES } from "../atlasCoverage";

const facts = (id: string) => antimonyFactsForSite(ATLAS_SITE_BY_ID.get(id)!);

describe("antimony figures and measurement boundaries", () => {
  it("has two explicit values for every node, including unknowns and facilities", () => {
    for (const site of ATLAS_SITES) {
      const values = antimonyFactsForSite(site);
      for (const value of [values.grade, values.amount]) {
        expect(value.text.trim(), site.id).not.toBe("");
        expect(value.basis, site.id).toBeDefined();
        if (!["not-reported", "not-applicable"].includes(value.basis)) expect(value.source, site.id).toMatch(/^https:\/\//);
        if (value.source) expect(new URL(value.source).protocol).toBe("https:");
      }
      expect(ATLAS_COUNTRY_LABEL[site.country], site.id).toBeDefined();
    }
    for (const id of Object.keys(ATLAS_ANTIMONY_BY_ID)) expect(ATLAS_SITE_BY_ID.has(id), id).toBe(true);
  });

  it("does not turn samples, shipments, historical products or targets into resources", () => {
    expect(facts("bukkulla").grade).toMatchObject({ basis: "sample", text: "22.9% Sb · historic dump sample" });
    expect(facts("bukkulla").amount.basis).toBe("not-reported");
    expect(facts("west-gore").grade.basis).toBe("historic-grade");
    expect(facts("west-gore").amount.basis).toBe("not-reported");
    expect(facts("stibnite-hill").grade.basis).toBe("shipment");
    expect(facts("antimony-resources").amount.basis).toBe("exploration-target");
    expect(facts("treasure-creek").grade.basis).toBe("intercept");
    expect(facts("treasure-creek").amount.basis).toBe("not-reported");
    expect(facts("quarry").amount.basis).toBe("not-reported");
  });

  it("does not borrow an adjacent project's assays or substitute a gold resource", () => {
    expect(facts("hurley").grade.basis).toBe("not-reported");
    expect(facts("nam-sentinel").amount.basis).toBe("not-reported");
    expect(facts("maverick-springs").amount.basis).toBe("not-reported");
    expect(facts("new-polaris").amount.text).toBe("5,630 t Indicated · 1,195 t Inferred");
  });

  it("retains base-case resource categories without adding subdomains or reserves twice", () => {
    expect(facts("limo-butte").grade.text).toBe("0.21% M&I · 0.09% Inferred");
    expect(facts("limo-butte").amount.text).toBe("31,800 t M&I · 75,700 t Inferred");
    expect(facts("costerfield").amount.text).toBe("42,000 t M&I · 12,900 t Inferred");
    expect(facts("stibnite-gold").amount.basis).toBe("reserve");
    expect(facts("crucero").amount.text).toBe("51,000 t Indicated · 37,000 t Inferred");
  });

  it("labels derived historical metal and leaves facility resources inapplicable", () => {
    const amount = facts("beaver-brook").amount;
    expect(amount.basis).toBe("historic-resource");
    expect(amount.calculated).toBe(true);
    expect(amount.containedTonnes).toBeCloseTo(amount.oreTonnes! * amount.gradePct! / 100, 5);
    for (const id of ["thompson-falls", "sohar-antimony", "port-pirie-antimony", "dallas-hq"]) {
      expect(facts(id).grade.basis).toBe("not-applicable");
      expect(facts(id).amount.basis).toBe("not-applicable");
      expect(atlasGradeLabel(ATLAS_SITE_BY_ID.get(id)!)).toBeUndefined();
    }
  });
});

describe("global inventory source reconciliation", () => {
  it("accounts for every selected source record exactly once", () => {
    const records = audit.records;
    expect(records.length).toBe(Object.values(audit.sourceCounts).reduce((a, b) => a + b, 0));
    expect(new Set(records.map(r => r.record)).size).toBe(records.length);
    const represented = new Map<string, string>();
    for (const site of ATLAS_SITES) for (const id of site.inventory?.recordIds ?? []) {
      expect(represented.has(id), `${id} counted twice`).toBe(false);
      represented.set(id, site.id);
    }
    for (const row of records) {
      if ("site" in row) expect(represented.get(row.record), row.record).toBe(row.site);
      else expect(represented.has(row.record)).toBe(false);
    }
    expect(audit.sourceCounts.mrds).toBe(4972);
    expect(audit.dispositions.excluded).toBe(57);
    expect(audit.dispositions["not-antimony"]).toBe(1019);
    expect(audit.mappedNodes).toBe(ATLAS_SITES.filter(site => site.id.startsWith("mrds-") || site.id.startsWith("egdi-") || site.id.startsWith("min4eu-")).length);
  });

  it("excludes the requested countries by location, including only genuine source records", () => {
    expect(ATLAS_ADVERSARIES.map(country => country.label)).toEqual(["China", "Russia"]);
    expect(new Set(audit.records.filter(r => r.disposition === "excluded").map(r => "country" in r ? r.country : undefined))).toEqual(new Set(["CN", "RU"]));
    expect(new Set(ATLAS_SITES.map(site => site.country)).size).toBeGreaterThanOrEqual(55);
    for (const site of ATLAS_SITES.filter(s => s.inventory && s.operator === "archival-inventory")) {
      expect(site.commodities).toContain("Sb");
      expect(site.status).toMatch(/historic|unverified/);
      expect(site.compliance).toBeUndefined();
    }
  });

  it("never treats MRDS quality letters or migrated tonnages as mineral figures", () => {
    for (const site of ATLAS_SITES.filter(s => s.id.startsWith("mrds-"))) {
      const values = antimonyFactsForSite(site);
      expect(values.grade.text).not.toMatch(/^[ABC]$/);
      expect(values.amount.basis).toBe("not-reported");
    }
    expect(audit.unverifiedMrdsResourceRecords.length).toBeGreaterThan(0);
  });

  it("uses remaining resources rather than extracted metal in European records", () => {
    const ingurtosu = ATLAS_SITES.find(s => s.name.toLowerCase() === "ingurtosu")!;
    expect(antimonyFactsForSite(ingurtosu).amount.containedTonnes).toBe(320);
    const semnon = ATLAS_SITES.find(s => s.name === "Le Semnon")!;
    expect(antimonyFactsForSite(semnon).amount.containedTonnes).toBe(19500);
    for (const name of ["Tafone", "Ty Gardien", "Luri", "Méria", "La Coëfferie"]) {
      expect(ATLAS_SITES.filter(site => site.name === name), name).toHaveLength(1);
    }
    const gardien = ATLAS_SITES.find(s => s.name === "Ty Gardien")!;
    expect(antimonyFactsForSite(gardien).amount.containedTonnes).toBe(2785);
    const coefferie = ATLAS_SITES.find(s => s.name === "La Coëfferie")!;
    expect(coefferie.at[0]).toBeLessThan(0);
    expect(coefferie.at[1]).toBeGreaterThan(47);
    expect(coefferie.sources).toContain("brgm-semnon");
  });
});
