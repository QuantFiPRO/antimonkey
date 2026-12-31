import { describe, expect, expectTypeOf, it } from "vitest";
import { ATLAS_CURATED_SITES, ATLAS_LINKS, ATLAS_SITES, ATLAS_SITE_BY_ID, ATLAS_SOURCES, operatorOf, type AtlasSite } from "../../atlas";
import { ATLAS_GLOBAL_PROJECTS } from "./atlasGlobalResearch";
import strategicAudit from "../../../../../../docs/research/antimony-strategic-audit-2026-10-05.json";
import updateAudit from "../../../../../../docs/research/atlas-update-2026-10-10.json";
import feedAudit from "../../../../../../docs/research/atlas-audit-2026-10-11.json";
import { NAV_ITEMS } from "../../../../../desktop/shell/navigation/navigation";
import { PUBLIC_PAGES } from "../../../../../public/shell/publicPages";
import { DEFAULT_ATLAS_LAYERS, SMELTER_DIAMETER, SMELTER_DIAMETER_MAX, atlasCapacityLabel, atlasComparableCapacity, atlasCompatibilityLabel, atlasIsFuture, atlasLayerForSite, atlasMarkerDiameter, atlasMarkerSizeNote, atlasMarkerTone, atlasReticleRadius, atlasSiteProminence, atlasSitesForLayers } from "../../../../utils/features/atlas/atlasStrategy";
import { clusterByDistance, placeLabels, projectLonLat, worldCamera } from "../../../../utils/features/atlas/geo/atlasGeo";
import { layoutMarks } from "../../../../components/views/atlas/map/AtlasMap";
import { centeredHeaderPlacement } from "../../../../utils/ui/layout/centeredHeaderPlacement";
import type { AtlasCapacity } from "./atlasStrategyTypes";

const site = (id: string) => ATLAS_SITE_BY_ID.get(id)!;
const curated = () => atlasSitesForLayers(ATLAS_SITES, DEFAULT_ATLAS_LAYERS);

describe("strategic Antimony page", () => {
  it("keeps the route id and the Atlas name on both builds; Antimony is the price page", () => {
    expect(NAV_ITEMS.find(item => item.id === "atlas")).toMatchObject({ label: "Atlas" });
    expect(NAV_ITEMS.find(item => item.id === "antimony")).toMatchObject({ label: "Antimony", desktopOnly: false });
    expect(NAV_ITEMS.find(item => item.id === "atlas")).not.toHaveProperty("badge");
    expect(PUBLIC_PAGES.find(item => item.id === "atlas")?.label).toBe("Atlas");
  });
  it("excludes every archive before drawing/listing, including curated historical records", () => {
    expect(DEFAULT_ATLAS_LAYERS).toEqual({ archive: false, adjacent: false });
    expect(curated().length).toBeLessThan(100);
    expect(curated().some(node => node.operator === "archival-inventory")).toBe(false);
    expect(atlasSitesForLayers(ATLAS_SITES, { archive: true, adjacent: true })).toHaveLength(ATLAS_SITES.length);
    for (const id of ["margeries-dal-north", "qila-abdullah", "haji-sardar", "spintangi"]) expect(atlasLayerForSite(site(id))).toBe("archive");
    expect(ATLAS_SITES.filter(node => node.operator === "archival-inventory").length).toBeGreaterThan(3900);
  });
  it("retains adjacent assets off by default", () => {
    for (const id of ["bear-river-zeolite", "dallas-hq", "fostung", "sudbury-cobalt", "mt-carbine", "fox-logistics", "lucette"]) {
      expect(site(id), id).toBeDefined();
      expect(curated().some(node => node.id === id), id).toBe(false);
      expect(atlasSitesForLayers(ATLAS_SITES, { archive: false, adjacent: true }).some(node => node.id === id), id).toBe(true);
    }
  });
  it("labels legacy map pins approximate while retaining reported technical-report coordinates", () => {
    // Thompson Falls now carries the 10-K's GPS coordinates rather than a legacy map pin.
    expect(site("thompson-falls")).toMatchObject({ at: [-115.591828, 47.548077], locationPrecision: undefined });
    expect(site("stibnite-hill").locationPrecision).toBe("approximate");
    expect(site("central-idaho").locationPrecision).toBe("approximate");
    expect(site("antimony-resources").locationPrecision).toBeUndefined();
  });
  it("audits each pre-existing curated row once and keeps the artifact aligned with the shipped snapshot", () => {
    const originalIds = [...ATLAS_CURATED_SITES, ...ATLAS_GLOBAL_PROJECTS].map(node => node.id).sort();
    expect(strategicAudit.reviewedExistingNodes).toBe(75);
    expect(strategicAudit.nodes.filter(row => row.action !== "ADD").map(row => row.id).sort()).toEqual(originalIds);
    // The dated audits stay historical artifacts: October 5, plus the October 10
    // additions, less the October 11 moves to the adjacent layer, make the shipped set.
    const moved = new Map(feedAudit.movedOutOfDefault.map(row => [row.id, row.to]));
    expect(strategicAudit.defaultSiteCount + updateAudit.addedDefaultNodes - moved.size).toBe(curated().length);
    expect(strategicAudit.siteCount + updateAudit.addedNodes.length).toBe(ATLAS_SITES.length);
    expect(updateAudit.siteCount).toBe(ATLAS_SITES.length);
    expect(feedAudit).toMatchObject({ siteCount: ATLAS_SITES.length, defaultSiteCount: curated().length, reviewedDefaultNodes: updateAudit.defaultSiteCount, deleted: [] });
    const revised = new Map(updateAudit.nodes.filter(row => row.action === "UPDATE").map(row => [row.id, row]));
    for (const row of strategicAudit.nodes) {
      // The subsequent presentation pass adds a sourced ore-feed nameplate to
      // Radersburg only; rows the October 10 pass revised are checked against it.
      const later = revised.get(row.id);
      if (later) expect(site(row.id).capacity ?? null).toEqual(later.after.capacity);
      else if (row.id === "radersburg-mill") expect(site(row.id).capacity).toMatchObject({ value: 150, source: "uamy-august-slide-5", unit: "source-tons-ore-day" });
      else expect(site(row.id).capacity ?? null).toEqual(row.capacity);
      expect(atlasLayerForSite(site(row.id))).toBe(moved.get(row.id) ?? later?.after.defaultLayer ?? row.defaultLayer);
    }
    for (const row of updateAudit.nodes) {
      expect(site(row.id).at, row.id).toEqual(row.after.at);
      expect(site(row.id).additionalCapacities ?? [], row.id).toEqual(row.after.additionalCapacities);
    }
    expect(strategicAudit.candidatesNotAdded.map(row => row.name).join(" ")).toContain("Olimpiada");
  });
  it("contains the minimum curated China and Russian supply nodes", () => {
    for (const id of ["hsikwangshan-mine", "hsikwangshan-plant", "hunan-gold-chenzhou", "zhaxikang"]) expect(site(id).country).toBe("CN");
    for (const id of ["sentachan", "sarylakh"]) {
      expect(site(id)).toMatchObject({ country: "RU", kind: "mine", operatingState: "operating" });
      expect(site(id).capacity).toBeUndefined();
      expect(operatorOf(site(id)).supplyContext?.text).toContain("together");
    }
    expect(site("hsikwangshan-mine").capacity).toMatchObject({ value: 600000, unit: "t-ore-y" });
    expect(site("hsikwangshan-plant").capacity).toMatchObject({ value: 40000, unit: "t-sb-metal-intermediate-y" });
    expect(site("hunan-gold-chenzhou").capacity?.scope).toBe("operator");
    expect(site("hsikwangshan-mine").at).not.toEqual(site("hsikwangshan-plant").at);
  });
  it.each([
    ["hillgrove", "mine", "ramp-up"], ["port-pirie-antimony", "smelter", "ramp-up"],
    ["stibnite-gold", "project", "construction"], ["radersburg-mill", "processing", "operating"],
    ["bolivia-hydromet", "processing", "ramp-up"], ["konchoch", "smelter", "operating"],
    ["sunshine-antimony", "smelter", "planned"], ["antimony-jv", "smelter", "planned"],
    ["kadamzhay", "smelter", "operating"],
  ])("updates %s's supply state", (id, kind, operatingState) => {
    expect(site(id)).toMatchObject({ kind, operatingState });
    expect(site(id).status).not.toBe("Developer");
  });
  it("keeps capacity measures explicit, sourced, dated and non-additive", () => {
    for (const node of ATLAS_SITES) for (const capacity of [node.capacity, ...node.additionalCapacities ?? []].filter((value): value is AtlasCapacity => Boolean(value))) {
      expect(capacity.value, node.id).toBeGreaterThan(0);
      expect(capacity.unit, node.id).toBeTruthy();
      expect(capacity.status, node.id).toMatch(/^(actual|nameplate|target|potential)$/);
      expect(capacity.product, node.id).toBeTruthy();
      expect(capacity.asOf, node.id).toBeTruthy();
      expect(ATLAS_SOURCES[capacity.source], node.id).toBeDefined();
      expect(atlasCapacityLabel(capacity)).toContain(capacity.status);
    }
    // Compile-time contracts, checked by tsc as well as data integrity above.
    expectTypeOf<Omit<AtlasCapacity, "unit">>().not.toExtend<AtlasCapacity>();
    expectTypeOf<Omit<AtlasCapacity, "status">>().not.toExtend<AtlasCapacity>();
    expect(site("thompson-falls").capacity?.value).toBe(230);
    expect(site("campine-beerse").additionalCapacities?.[0]).toMatchObject({ status: "target", scope: "additional", value: 800, maximum: 1000 });
    expect(site("costerfield").capacity).toMatchObject({ value: 1298, status: "actual", unit: "t-sb-content-y" });
    expect(site("sohar-antimony").capacity?.unit).toBe("t-antimony-products-y");
    expect(atlasIsFuture(site("sunshine-antimony"))).toBe(true);
    expect(atlasIsFuture(site("antimony-jv"))).toBe(true);
  });
  it("does not invent contaminant attribution or unknown incompatibility", () => {
    expect(atlasCompatibilityLabel()).toBe("Unknown · not established");
    expect(atlasCompatibilityLabel({ compatibility: "unknown" })).not.toMatch(/incompatible/i);
    for (const id of ["hillgrove", "costerfield"]) expect(site(id).feedChemistry).toBeUndefined();
    expect(site("madero").feedChemistry?.complexFeedCapable).toBe(true);
    expect(site("madero").feedChemistry?.arsenic?.level).toBe("unknown");
    const batch = ATLAS_LINKS.find(link => link.from === "stibnite-hill" && link.to === "radersburg-mill")!;
    // The disclosure says "tons" without a ton basis, so none is asserted.
    expect(batch).toMatchObject({ feedForm: "ore", status: "active", volume: { value: 576, unit: "tons (basis not stated)", basis: "feed" } });
    expect(batch.chemistry?.arsenic?.level).toBe("unknown");
    expect(site("stibnite-hill").feedChemistry).toBeUndefined();
  });
});

describe("strategic geometry and shared header anchor", () => {
  it("sizes smelters only by a comparable disclosure, never by tier, ownership or another mass basis", () => {
    const hub = site("thompson-falls");
    // Source tons per month on an unstated basis: not comparable, so standard.
    expect(atlasMarkerDiameter(hub)).toBe(SMELTER_DIAMETER);
    expect(atlasMarkerDiameter({ ...hub, operator: "twinkling-star" })).toBe(atlasMarkerDiameter(hub));
    expect(atlasMarkerDiameter(site("hsikwangshan-mine"))).toBe(12);
    // Every smelter without a facility nameplate in t Sb metal/y draws at one size, whatever its tier.
    for (const id of ["hsikwangshan-plant", "hunan-gold-chenzhou", "sohar-antimony", "port-pirie-antimony", "sunshine-antimony", "nihon-seiko-nakase", "madero", "antimony-jv", "teck-trail"]) {
      expect(atlasComparableCapacity(site(id)), id).toBeNull();
      expect(atlasMarkerDiameter(site(id)), id).toBe(SMELTER_DIAMETER);
    }
    const known = { ...site("konchoch"), capacity: { ...site("konchoch").capacity!, value: 1000 } };
    expect(atlasMarkerDiameter(known)).toBe(SMELTER_DIAMETER);
    expect(atlasMarkerDiameter({ ...known, capacity: { ...known.capacity, value: 10000 } })).toBeGreaterThan(atlasMarkerDiameter(known));
    expect(atlasMarkerDiameter(site("konchoch"))).toBeGreaterThan(SMELTER_DIAMETER);
    // Bounded: no disclosure, however large, draws past 1.5x the standard.
    expect(atlasMarkerDiameter({ ...known, capacity: { ...known.capacity, value: 10_000_000 } })).toBe(SMELTER_DIAMETER_MAX);
    expect(SMELTER_DIAMETER_MAX).toBe(SMELTER_DIAMETER * 1.5);
    // Other bases, and nameplate's neighbours, are never put on the scale.
    expect(atlasMarkerDiameter({ ...known, capacity: { ...known.capacity, unit: "t-ore-y", value: 1000000 } })).toBe(atlasMarkerDiameter({ ...known, capacity: undefined }));
    for (const status of ["actual", "target", "potential"] as const) {
      expect(atlasMarkerDiameter({ ...known, capacity: { ...known.capacity, status, value: 40000 } }), status).toBe(SMELTER_DIAMETER);
    }
    expect(atlasMarkerDiameter({ ...known, capacity: { ...known.capacity, scope: "operator", value: 40000 } })).toBe(SMELTER_DIAMETER);
    expect(atlasMarkerSizeNote(site("konchoch"))).toMatch(/^Scaled to 5,000 t Sb metal\/y nameplate/);
    expect(atlasMarkerSizeNote(hub)).toMatch(/^Standard size/);
    expect(atlasMarkerSizeNote(site("hsikwangshan-mine"))).toBeNull();
    // The rail's ordering keeps the editorial tier, apart from the size.
    expect(atlasSiteProminence(hub)).toBeGreaterThan(atlasSiteProminence(site("madero")));
    expect(atlasSiteProminence(site("hsikwangshan-plant"))).toBeGreaterThan(atlasSiteProminence(site("odas-suda")));
    const archive = { ...hub, operator: "archival-inventory", strategicTier: "system-critical" } as AtlasSite;
    expect(atlasMarkerDiameter(archive)).toBe(3.5);
    expect(atlasMarkerTone(hub)).toBe("home");
    expect(atlasMarkerTone(site("hsikwangshan-plant"))).toBe("peer");
  });
  it("frames every marker diameter with a white reticle outside the glyph", () => {
    for (const node of ATLAS_SITES) expect(atlasReticleRadius(atlasMarkerDiameter(node))).toBeGreaterThan(atlasMarkerDiameter(node) / 2 + 4);
  });
  it("clusters unequal markers across spatial cells and separates their fan slots", () => {
    expect(clusterByDistance([{ id: "big", x: -1, y: 0, radius: 17 }, { id: "small", x: 22, y: 0, radius: 4 }], 16)).toEqual([["big", "small"]]);
    const nodes = [site("hsikwangshan-mine"), site("hsikwangshan-plant")];
    const vp = { width: 1000, height: 550 };
    const layout = layoutMarks(nodes, new Map(nodes.map(node => [node.id, projectLonLat(node.at)])), worldCamera(vp), vp);
    expect(layout.sites).toHaveLength(2);
    const [a, b] = layout.sites;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan((atlasMarkerDiameter(a.site) + atlasMarkerDiameter(b.site)) / 2 + 4);
  });
  it("keeps hubs visible in world view even with the entire archive on", () => {
    const vp = { width: 1200, height: 650 };
    const layout = layoutMarks(ATLAS_SITES, new Map(ATLAS_SITES.map(node => [node.id, projectLonLat(node.at)])), worldCamera(vp), vp);
    for (const id of ["thompson-falls", "madero", "hsikwangshan-plant", "hunan-gold-chenzhou", "sentachan", "sarylakh", "konchoch", "sohar-antimony", "port-pirie-antimony", "nihon-seiko-nakase", "stibnite-gold", "wild-cattle-creek"]) expect(layout.sites.some(mark => mark.site.id === id), id).toBe(true);
  });
  it("places labels clear of unequal marker bounds", () => {
    const [label] = placeLabels([{ id: "hub", x: 50, y: 50, radius: 17, text: "Hub", priority: 32 }], [{ id: "hub", x: 50, y: 50, radius: 17 }], { width: 200, height: 100 }, { fontSize: 10, gap: 10, markerRadius: 8 });
    expect(label.box.x0).toBeGreaterThan(67);
  });
  it("anchors both titles on the same measured content center across sidebar widths", () => {
    for (const sidebar of [60, 220, 292]) {
      const portal = { left: 300, width: 900 };
      const grid = { left: sidebar + 24, width: 1440 - sidebar - 48 };
      const calendar = centeredHeaderPlacement(grid, portal, 250, 80);
      const antimony = centeredHeaderPlacement(grid, portal, 160, 0);
      expect(calendar.navCenter).toBe(antimony.navCenter);
      expect(portal.left + antimony.navCenter).toBe(Math.round(grid.left + grid.width / 2));
    }
  });
});
