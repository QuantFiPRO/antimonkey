import { describe, expect, it } from "vitest";
import { ATLAS_LINKS, ATLAS_OPERATOR_BY_ID, ATLAS_SITES, ATLAS_SITE_BY_ID, isDormantSite } from "../../../atlas";
import { antimonyFactsForSite } from "../../../inventory/antimony/atlasAntimony";
import { ATLAS_UPDATE_SITES, ATLAS_UPDATE_SOURCES, UPDATE_CHECKED } from "./atlasUpdateResearch";
import type { AtlasCapacity } from "../../strategy/atlasStrategyTypes";
import { DEFAULT_ATLAS_LAYERS, atlasComparableCapacity, atlasIsFuture, atlasSitesForLayers } from "../../../../../utils/features/atlas/atlasStrategy";

const site = (id: string) => ATLAS_SITE_BY_ID.get(id)!;
const capacities = (id: string) => [site(id).capacity, ...site(id).additionalCapacities ?? []].filter((value): value is AtlasCapacity => Boolean(value));
const touches = (id: string) => ATLAS_LINKS.some(link => link.from === id || link.to === id);

describe("October 10 Atlas update", () => {
  it("dates every new source and shows the additions on the default layer", () => {
    for (const [id, source] of Object.entries(ATLAS_UPDATE_SOURCES)) {
      expect(source, id).toMatchObject({ legacy: false, checked: UPDATE_CHECKED });
      expect(source.captured, id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(source.ref, id).toMatch(/^https:\/\//);
    }
    const shown = new Set(atlasSitesForLayers(ATLAS_SITES, DEFAULT_ATLAS_LAYERS).map(node => node.id));
    for (const added of ATLAS_UPDATE_SITES) expect(shown.has(added.id), added.id).toBe(true);
  });

  it("adds XTPT's two Nevada properties once, with no resource, production or offtake", () => {
    const xtpt = ATLAS_SITES.filter(node => node.operator === "xtpt");
    expect(xtpt.map(node => node.id)).toEqual(["american-antimony-project", "stibium-creek"]);
    expect(ATLAS_OPERATOR_BY_ID.get("xtpt")?.ticker).toBe("XTPT");
    for (const node of xtpt) {
      expect(node, node.id).toMatchObject({ kind: "project", operatingState: "exploration", region: "western-us", admin: "Nevada", locationPrecision: "approximate" });
      expect(node.capacity, node.id).toBeUndefined();
      expect(antimonyFactsForSite(node).amount.basis, node.id).toBe("not-reported");
      expect(touches(node.id), node.id).toBe(false);
      for (const other of ["last-chance", "limo-butte", "maverick-springs"]) expect(node.at).not.toEqual(site(other).at);
    }
    expect(antimonyFactsForSite(site("american-antimony-project")).grade.basis).toBe("intercept");
    expect(site("american-antimony-project").feedChemistry?.arsenic?.level).toBe("unknown");
  });

  it("records ReElement's antimony work as a proposed circuit with no antimony capacity", () => {
    const node = site("reelement-marion");
    expect(node).toMatchObject({ kind: "processing", operatingState: "planned" });
    expect(capacities(node.id)).toEqual([]);
    expect(atlasIsFuture(node)).toBe(true);
    expect(node.metrics?.find(metric => metric.label.startsWith("Demonstrated"))?.value).toMatch(/pilot/);
    expect(node.metrics?.find(metric => metric.label.startsWith("Multi-mineral"))?.label).toMatch(/not Sb/);
  });

  it("keeps Frontier's proposed refinery distinct from Treasure Creek and unsited", () => {
    const frontier = site("frontier-antimony-refinery");
    const creek = site("treasure-creek");
    expect(frontier).toMatchObject({ operator: "fxg", kind: "smelter", processRole: "refinery", operatingState: "planned", locationPrecision: "approximate" });
    expect(capacities(frontier.id)).toEqual([]);
    expect(frontier.region).toBeUndefined();
    expect(frontier.at).not.toEqual(creek.at);
    expect(frontier.locationNote).toMatch(/not a candidate site/);
    expect(touches(frontier.id)).toBe(false);
    expect(creek).toMatchObject({ kind: "project", operatingState: "exploration" });
    expect(antimonyFactsForSite(creek).grade.source).toMatch(/^https:\/\/announcements\.asx\.com\.au\//);
  });

  it("keeps Campine's ATO nameplate and its additional recycled-metal target as separate products", () => {
    const [ato, metal, ...rest] = capacities("campine-beerse");
    expect(ato).toMatchObject({ value: 18000, unit: "t-ato-y", status: "nameplate", source: "campine-ato-2025" });
    expect(metal).toMatchObject({ value: 800, maximum: 1000, unit: "t-sb-metal-y", status: "target", scope: "additional" });
    expect(rest).toEqual([]);
  });

  it("labels SPMP idle only on dated evidence and keeps its mixed design capacity", () => {
    const sohar = site("sohar-antimony");
    expect(sohar).toMatchObject({ operatingState: "dormant", activity: "dormant" });
    expect(isDormantSite(sohar)).toBe(true);
    expect(sohar.status).toMatch(/early 2024/);
    for (const id of ["spmp-release-2020", "spmp-commerce-2025", "spmp-argus-2024"]) expect(sohar.sources).toContain(id);
    expect(sohar.capacity).toMatchObject({ value: 20000, unit: "t-antimony-products-y", status: "nameplate" });
    expect(atlasComparableCapacity(sohar)).toBeNull();
  });

  it("keeps Sunshine's antimony plant proposed and its capacity potential", () => {
    const sunshine = site("sunshine-antimony");
    expect(sunshine).toMatchObject({ operatingState: "planned", capacity: { value: 15649, unit: "t-antimony-products-y", status: "potential" } });
    expect(sunshine.metrics?.find(metric => metric.label === "Historic antimony plant")?.value).toMatch(/^Demolished/);
    expect(atlasIsFuture(sunshine)).toBe(true);
  });

  it("audits UAMY and Americas units without adding plant capacities or treating targets as output", () => {
    expect(site("thompson-falls").capacity).toMatchObject({ value: 230, unit: "source-tons-month", status: "nameplate" });
    expect(site("madero").capacity).toMatchObject({ value: 200, unit: "source-tons-month", status: "nameplate" });
    expect(site("radersburg-mill").capacity).toMatchObject({ unit: "source-tons-ore-day", status: "nameplate" });
    for (const id of ["antimony-jv", "bolivia-hydromet"]) expect(site(id).capacity?.status, id).toBe("target");
    for (const id of ["thompson-falls", "madero", "antimony-jv"]) expect(site(id).additionalCapacities ?? [], id).toEqual([]);
    expect(site("madero").at).toEqual([-102.188, 25.719]);
    expect(site("antimony-jv").detail).not.toMatch(/managing member/);
    expect(site("galena").detail).toContain("no dedicated Galena antimony plant");
    expect(ATLAS_LINKS.find(link => link.from === "galena" && link.to === "teck-trail")).toMatchObject({ feedForm: "concentrate", status: "active", source: "usas-offtake-2025" });
    expect(ATLAS_LINKS.some(link => link.from === "galena" && link.to === "antimony-jv")).toBe(false);
  });
});
