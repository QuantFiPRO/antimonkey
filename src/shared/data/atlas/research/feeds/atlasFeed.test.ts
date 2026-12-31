import { describe, expect, it } from "vitest";
import { ATLAS_LINKS, ATLAS_SITES, ATLAS_SITE_BY_ID, ATLAS_SOURCES, isHomeSite } from "../../atlas";
import { antimonyFactsForSite } from "../../inventory/antimony/atlasAntimony";
import { ATLAS_FEED_LAYER_MOVES, ATLAS_FEED_SOURCES, FEED_CHECKED } from "./atlasFeedResearch";
import feedAudit from "../../../../../../docs/research/atlas-audit-2026-10-11.json";
import { DEFAULT_ATLAS_LAYERS, atlasContaminantLabel, atlasLayerForSite, atlasSitesForLayers } from "../../../../utils/features/atlas/atlasStrategy";

const site = (id: string) => ATLAS_SITE_BY_ID.get(id)!;
const link = (from: string, to: string) => ATLAS_LINKS.find(item => item.from === from && item.to === to)!;

describe("October 11 Atlas classification and feed pass", () => {
  it("moves nodes that are not antimony projects to the adjacent layer without deleting them", () => {
    for (const id of Object.keys(ATLAS_FEED_LAYER_MOVES)) {
      expect(site(id), id).toBeDefined();
      expect(atlasLayerForSite(site(id)), id).toBe("adjacent");
      expect(atlasSitesForLayers(ATLAS_SITES, DEFAULT_ATLAS_LAYERS).some(node => node.id === id), id).toBe(false);
      expect(atlasSitesForLayers(ATLAS_SITES, { archive: false, adjacent: true }).some(node => node.id === id), id).toBe(true);
    }
    expect(feedAudit.deleted).toEqual([]);
    expect(feedAudit.nodes.filter(row => row.action === "RECLASSIFY").map(row => row.id).sort()).toEqual(Object.keys(ATLAS_FEED_LAYER_MOVES).sort());
  });

  it("keeps UAMY's stated feed limits on UAMY's own facilities, as stated and with their basis", () => {
    const holders = ATLAS_SITES.filter(node => node.feedChemistry?.statedSpecs?.length);
    expect(holders.map(node => node.id).sort()).toEqual(["antimony-jv", "madero", "radersburg-mill", "thompson-falls"]);
    for (const node of holders) {
      expect(isHomeSite(node), node.id).toBe(true);
      expect(["smelter", "processing"]).toContain(node.kind);
      for (const spec of node.feedChemistry!.statedSpecs!) {
        expect(ATLAS_SOURCES[spec.source], `${node.id} ${spec.source}`).toBeDefined();
        expect(spec.statedBy).toMatch(/UAMY/);
        expect(spec.asOf).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
    const tf = site("thompson-falls").feedChemistry!.statedSpecs!;
    // The deck prints elemental Sb; the April 1 remark names stibnite. Neither is converted into the other.
    expect(tf.map(spec => spec.text)).toEqual([">10% Sb · <0.2% Pb, As, S", "At least 10% stibnite · no more than 0.2% of deleterious elements"]);
    expect(tf[0].basis).toMatch(/elemental Sb, not stibnite content/);
    expect(tf[1].note).toMatch(/different measures/);
    expect(tf[0].note).toMatch(/not an industry threshold/i);
  });

  it("never marks a deposit incompatible, or hides it, for falling under 10%", () => {
    const deposits = ATLAS_SITES.filter(node => (node.kind === "mine" || node.kind === "project") && node.operator !== "archival-inventory");
    for (const node of deposits) {
      expect(node.feedChemistry?.statedSpecs, node.id).toBeUndefined();
      expect(node.feedChemistry?.compatibility ?? "unknown", node.id).not.toBe("known-problematic");
    }
    // Low-grade resources stay on the default layer.
    for (const id of ["stibnite-gold", "limo-butte", "crucero", "ricciardo"]) {
      expect(antimonyFactsForSite(site(id)).grade.text, id).toMatch(/^0\./);
      expect(atlasLayerForSite(site(id)), id).toBe("strategic");
    }
  });

  it("classifies only disclosed routes, keeping their impurities unmeasured", () => {
    for (const [from, to, material] of [["radersburg-mill", "thompson-falls", "concentrate"], ["radersburg-mill", "madero", "concentrate"], ["bolivia-hydromet", "thompson-falls", "metal-flake"], ["galena", "teck-trail", "concentrate"]] as const) {
      const chemistry = link(from, to).chemistry!;
      expect(chemistry, `${from}>${to}`).toMatchObject({ material, compatibility: "direct-smelter", compatibilityFor: [to] });
      expect(chemistry.arsenic, `${from}>${to}`).toEqual({ level: "unknown" });
      expect(ATLAS_SOURCES[chemistry.source!], `${from}>${to}`).toBeDefined();
    }
    expect(link("galena", "teck-trail").chemistry!.note).toMatch(/Not evidence that this concentrate suits a primary stibnite smelter/);
    // The earlier hauled-ore classification is kept, not overwritten.
    expect(link("stibnite-hill", "radersburg-mill").chemistry?.compatibility).toBe("preconcentration-required");
    for (const legacy of ATLAS_LINKS.filter(item => item.status === "planned" || item.status === "historic")) expect(legacy.chemistry, `${legacy.from}>${legacy.to}`).toBeUndefined();
  });

  it("tells a measured impurity, a nearby-geology value and no measurement apart", () => {
    expect(atlasContaminantLabel("arsenic", { level: "unknown" })).toBe("Arsenic: not measured");
    expect(atlasContaminantLabel("lead", { level: "low", value: "0.05% Pb", measurement: "feed-assay" })).toBe("Lead: 0.05% Pb · measured");
    const xtpt = site("american-antimony-project").feedChemistry!.arsenic!;
    expect(xtpt.measurement).toBe("geological-context");
    expect(atlasContaminantLabel("arsenic", xtpt)).toMatch(/^Arsenic: not measured in feed · nearby geology: /);
    // Every stored impurity value says what it measured.
    for (const node of ATLAS_SITES) for (const element of ["arsenic", "lead", "iron"] as const) {
      const value = node.feedChemistry?.[element];
      if (value?.value) expect(value.measurement, `${node.id} ${element}`).toBeDefined();
    }
  });

  it("dates the new source and keeps it public-safe", () => {
    for (const [id, source] of Object.entries(ATLAS_FEED_SOURCES)) {
      expect(source, id).toMatchObject({ legacy: false, checked: FEED_CHECKED, captured: "2026-04-01" });
      expect(source.ref, id).toMatch(/^https:\/\//);
    }
  });
});
