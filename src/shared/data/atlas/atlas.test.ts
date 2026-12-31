import { describe, expect, it } from "vitest";
import {
  ATLAS_COUNTRY_LABEL,
  ATLAS_CURATED_SITES,
  ATLAS_KINDS,
  ATLAS_LINKS,
  ATLAS_OPERATORS,
  ATLAS_OPERATOR_BY_ID,
  ATLAS_REGIONS,
  ATLAS_REGION_BY_ID,
  ATLAS_SITES,
  ATLAS_SITE_BY_ID,
  ATLAS_SOURCES,
  isDormantSite,
  isHomeSite,
  isLegacySite,
  siteLabel,
} from "./atlas";

const count = <T,>(items: readonly T[], pick: (item: T) => unknown) => {
  const tally = new Map<unknown, number>();
  for (const item of items) tally.set(pick(item), (tally.get(pick(item)) ?? 0) + 1);
  return tally;
};

describe("atlas dataset integrity", () => {
  it("gives every site, operator and region a unique id", () => {
    expect(new Set(ATLAS_SITES.map((s) => s.id)).size).toBe(ATLAS_SITES.length);
    expect(new Set(ATLAS_OPERATORS.map((o) => o.id)).size).toBe(ATLAS_OPERATORS.length);
    expect(new Set(ATLAS_REGIONS.map((r) => r.id)).size).toBe(ATLAS_REGIONS.length);
  });

  it("names only operators, regions and sources that exist", () => {
    for (const site of ATLAS_SITES) {
      expect(ATLAS_OPERATOR_BY_ID.has(site.operator), `${site.id} → operator ${site.operator}`).toBe(true);
      if (site.region) expect(ATLAS_REGION_BY_ID.has(site.region), `${site.id} → region ${site.region}`).toBe(true);
      expect(site.sources.length, `${site.id} has a source`).toBeGreaterThan(0);
      for (const source of site.sources) expect(ATLAS_SOURCES[source], `${site.id} → source ${source}`).toBeDefined();
      expect(ATLAS_KINDS).toContain(site.kind);
      expect(site.note.trim().length, `${site.id} has a note`).toBeGreaterThan(0);
    }
    for (const operator of ATLAS_OPERATORS) {
      expect(ATLAS_SITES.some((s) => s.operator === operator.id), `${operator.id} operates a site`).toBe(true);
    }
  });

  it("keeps every coordinate on the globe", () => {
    for (const site of ATLAS_SITES) {
      const [lon, lat] = site.at;
      expect(Number.isFinite(lon) && Math.abs(lon) <= 180, `${site.id} lon`).toBe(true);
      expect(Number.isFinite(lat) && Math.abs(lat) <= 90, `${site.id} lat`).toBe(true);
    }
  });

  it("puts every regional site inside its region's frame", () => {
    for (const site of ATLAS_SITES) {
      if (!site.region) continue;
      const [[west, south], [east, north]] = ATLAS_REGION_BY_ID.get(site.region)!.bounds;
      const [lon, lat] = site.at;
      expect(lon >= west && lon <= east && lat >= south && lat <= north, `${site.id} inside ${site.region}`).toBe(true);
    }
  });

  it("lists exactly one of each flow, between sites that exist", () => {
    const keys = ATLAS_LINKS.map((l) => `${l.from}>${l.to}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const link of ATLAS_LINKS) {
      expect(ATLAS_SITE_BY_ID.has(link.from), link.from).toBe(true);
      expect(["smelter", "processing"], `${link.to} converts or concentrates feed`).toContain(ATLAS_SITE_BY_ID.get(link.to)?.kind);
      expect(ATLAS_SOURCES[link.source], `${link.from} link source`).toBeDefined();
      expect(link.basis.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("atlas reconciliation of the dp.gg maps", () => {
  it("extends the regional maps into a sourced world inventory", () => {
    const byRegion = count(ATLAS_CURATED_SITES, (s) => s.region ?? "none");
    expect(Object.fromEntries(byRegion)).toEqual({
      "western-us": 15,
      alaska: 11,
      canada: 12,
      australia: 10,
      none: 15,
    });
    expect(ATLAS_CURATED_SITES).toHaveLength(63);
    expect(new Set(ATLAS_CURATED_SITES.map(site => site.country))).toEqual(new Set(["US", "CA", "AU", "MX", "BO", "SK", "OM", "TR", "TJ", "ZA", "BE", "KG", "FR"]));
    for (const source of ["world", "canada", "australia", "western-us", "alaska"]) {
      expect(ATLAS_SITES.some((s) => s.sources.includes(source)), `a site from ${source}`).toBe(true);
    }
  });

  it("keeps a facility that several pages showed as one site", () => {
    const thompsonFalls = ATLAS_SITES.filter((s) => /thompson falls/i.test(s.name) && s.kind === "smelter");
    expect(thompsonFalls).toHaveLength(1);
    expect(thompsonFalls[0].sources).toContain("strategy-uamy-q2");
    expect(ATLAS_SITES.filter((s) => s.kind === "hq")).toHaveLength(1);
    expect(ATLAS_SITE_BY_ID.get("rmx-thompson-falls")?.operator).toBe("rmx");
    expect(ATLAS_SITE_BY_ID.get("rmx-thompson-falls")?.kind).toBe("project");
  });

  it("drops the placeholder pins the old pages used where they had no location", () => {
    // Anchorage stood in for UAMY's and New Age Metals' Alaska claims.
    expect(ATLAS_SITES.some((s) => s.at[0] === -149.9 && s.at[1] === 61.218)).toBe(false);
    // Mexico City stood in for UAMY Mexico; Madero is the sited smelter.
    expect(ATLAS_SITES.some((s) => s.at[0] === -99.133 && s.at[1] === 19.433)).toBe(false);
  });

  it("marks UAMY's own eighteen sites as home", () => {
    expect(ATLAS_OPERATORS.filter((o) => o.home).map((o) => o.id)).toEqual(["uamy"]);
    expect(ATLAS_SITES.filter(isHomeSite).map((s) => s.id)).toEqual([
      "thompson-falls",
      "stibnite-hill",
      "bear-river-zeolite",
      "dallas-hq",
      "madero",
      "fostung",
      "sudbury-cobalt",
      "ester-dome",
      "stibnite-creek",
      "maclaren-river",
      "bolivia-hydromet",
      "radersburg-mill",
      "fox-logistics",
      "nolan-creek",
      "true-north-claims",
      "dome-creek-placer",
      "puerto-blanco",
      // UAMY operates the JV (49%; Americas Gold & Silver holds 51%).
      "antimony-jv",
    ]);
  });

  it("keeps an operator that spans two maps as one operator", () => {
    const trigg = ATLAS_SITES.filter((s) => s.operator === "tmg").map((s) => s.region);
    expect(Object.fromEntries(count(trigg, region => region))).toEqual({ "western-us": 2, australia: 6 });
    expect(ATLAS_SITES.filter((s) => s.operator === "nau").map((s) => s.id)).toEqual(["limo-butte"]);
    expect(ATLAS_SITE_BY_ID.has("nevgold-atlantic")).toBe(false);
  });

  it("keeps the source's own figures and wording", () => {
    const site = (id: string) => ATLAS_SITE_BY_ID.get(id)!;
    expect(site("estelle").grade).toBe("56.7% Sb");
    expect(site("estelle").tags).toContain("DoD DPA ($43.4M)");
    expect(site("stibnite-gold").tags).toContain("Construction");
    expect(site("maxus").name).toBe("Alturas Antimony Project");
    expect(site("maxus").grade).toBeUndefined();
    expect(site("maxus").metrics).toBeUndefined();
    expect(site("fostung").metrics).toContainEqual({ label: "Claims", value: "50 · 1,114 ha" });
    expect(site("thompson-falls").capacity?.value).toBe(230);
    expect(site("hillgrove").compliance).toBe("JORC");
    expect(site("red-mountain").compliance).toBe("NI 43-101");
    expect(ATLAS_OPERATOR_BY_ID.get("ppta")?.marketCap).toEqual({ value: "$3.137B", asOf: "2025-11-30" });
  });

  it("routes current ore through flotation to disclosed conversion destinations", () => {
    expect(ATLAS_LINKS.filter(link => link.status === "active").map(link => `${link.from}>${link.to}`)).toEqual([
      "stibnite-hill>radersburg-mill", "radersburg-mill>thompson-falls", "radersburg-mill>madero", "bolivia-hydromet>thompson-falls",
      // Galena concentrate to Teck Trail under the Ocean Partners offtake (October 10 pass).
      "galena>teck-trail",
    ]);
  });

  it("retains legacy flags only where the pin still relies on the old pages", () => {
    const current = ATLAS_CURATED_SITES.filter((s) => !isLegacySite(s));
    expect(current).toHaveLength(41);
    expect(current.map((s) => s.id)).toEqual(expect.arrayContaining([
      "stibnite-creek",
      "bolivia-hydromet",
      "radersburg-mill", 
      "fox-logistics",
      "nolan-creek",
      "true-north-claims",
      "dome-creek-placer",
      "puerto-blanco",
      "antimony-jv", "wild-cattle-creek", "bukkulla", "maxus", "antimony-resources",
      "churchill", "new-age-metals", "west-gore", "costerfield", "sohar-antimony", "jijikrut-anzob",
    ]));
    // A researched site cites only current sources, each with its capture day.
    for (const site of current) {
      for (const id of site.sources) {
        expect(ATLAS_SOURCES[id].legacy, `${site.id} → ${id}`).toBe(false);
        expect(ATLAS_SOURCES[id].captured).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
  });

  it("pins the USAS–UAMY antimony JV at the Galena Complex it will be built on", () => {
    const jv = ATLAS_SITE_BY_ID.get("antimony-jv")!;
    expect(jv.at).toEqual(ATLAS_SITE_BY_ID.get("galena")!.at);
    expect(jv.region).toBe("western-us");
    expect(jv.kind).toBe("smelter");
    expect(jv.operatingState).toBe("planned");
  });

  it("labels the map with the short name when there is one", () => {
    expect(siteLabel(ATLAS_SITE_BY_ID.get("bear-river-zeolite")!)).toBe("BRZ");
    expect(siteLabel(ATLAS_SITE_BY_ID.get("limo-butte")!)).toBe("Limo Butte");
  });

  it("carries the current UAMY footprint at the supplied coordinates", () => {
    const expected = {
      "bolivia-hydromet": [-65.75, -19.58],
      "radersburg-mill": [-111.63, 46.18],
      "fox-logistics": [-147.628, 64.954],
      "nolan-creek": [-150.2324, 67.4745],
      "true-north-claims": [-147.63, 65.07],
      "dome-creek-placer": [-147.6125, 65.0333],
      "puerto-blanco": [-100.54144, 21.07827],
      "stibnite-creek": [-143.7986, 63.2481],
    } as const;

    for (const [id, at] of Object.entries(expected)) {
      expect(ATLAS_SITE_BY_ID.get(id)?.at, id).toEqual(at);
      expect(isHomeSite(ATLAS_SITE_BY_ID.get(id)!)).toBe(true);
    }
  });

  it("represents Bolivia and Puerto Blanco's dormant state explicitly", () => {
    expect(ATLAS_COUNTRY_LABEL.BO).toBe("Bolivia");
    const puertoBlanco = ATLAS_SITE_BY_ID.get("puerto-blanco")!;
    expect(puertoBlanco.country).toBe("MX");
    expect(puertoBlanco.kind).toBe("processing");
    expect(puertoBlanco.status).toBe("Dormant");
    expect(isDormantSite(puertoBlanco)).toBe(true);
    expect(ATLAS_CURATED_SITES.filter(isDormantSite).map((site) => site.id)).toEqual(["puerto-blanco", "beaver-brook", "cons-murch"]);
  });

  it("renames Tok District to Stibnite Creek without leaving the old id", () => {
    expect(ATLAS_SITE_BY_ID.has("tok-district")).toBe(false);
    expect(ATLAS_SITE_BY_ID.get("stibnite-creek")?.name).toBe("Stibnite Creek Claims");
    expect(ATLAS_LINKS.some((link) => link.from === "stibnite-creek" && link.to === "thompson-falls")).toBe(true);
  });

  it("shows reported work-area coordinates separately from approximate property positions", () => {
    expect(ATLAS_SITE_BY_ID.get("antimony-resources")?.at).toEqual([-66.0125, 45.66972]);
    expect(ATLAS_SITE_BY_ID.get("antimony-resources")?.locationPrecision).toBeUndefined();
    for (const id of ["wild-cattle-creek", "bukkulla", "churchill", "new-age-metals", "new-polaris", "kadamzhay"]) {
      expect(ATLAS_SITE_BY_ID.get(id)?.locationPrecision, id).toBe("approximate");
    }
    expect(ATLAS_SITE_BY_ID.get("bukkulla")?.detail).toContain("not a resource grade");
    expect(ATLAS_SITE_BY_ID.get("kadamzhay")?.detail).toContain("not verified");
  });
});
