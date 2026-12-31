import { describe, expect, it } from "vitest";
import { ATLAS_SITE_BY_ID, ATLAS_SOURCES } from "../../atlas/atlas";
import { withPresentationResearch } from "../../atlas/research/feeds/atlasPresentationResearch";
import { UAMY_PRESENTATION_EVENTS } from "./uamyPresentationEvents";

describe("August presentation reconciliation", () => {
  it("keeps current operating evidence and separates capacity from resource and output", () => {
    const hill = ATLAS_SITE_BY_ID.get("stibnite-hill")!;
    expect(hill.sources).toContain("strategy-stibnite-hill");
    expect(ATLAS_SITE_BY_ID.get("thompson-falls")!.capacity?.value).toBe(230);
    expect(ATLAS_SITE_BY_ID.get("thompson-falls")!.detail).toContain("not added");
    expect(ATLAS_SITE_BY_ID.get("antimony-jv")!.status).toContain("2028");
    expect(ATLAS_SITE_BY_ID.get("antimony-jv")!.detail).toContain("2027 roadmap");
    expect(ATLAS_SITE_BY_ID.get("puerto-blanco")!.activity).toBe("dormant");
    expect(ATLAS_SITE_BY_ID.get("sudbury-cobalt")!.detail).toContain("not the separate 97-claim");
    expect(ATLAS_SITE_BY_ID.get("fostung")!.detail).toContain("Neither promotional gross-metal value");
  });
  it("does not overwrite a newer capacity, status or mapped position", () => {
    const current = { ...ATLAS_SITE_BY_ID.get("radersburg-mill")!, status: "Later disclosed status", capacity: { ...ATLAS_SITE_BY_ID.get("radersburg-mill")!.capacity!, value: 220 } };
    const merged = withPresentationResearch(current);
    expect(merged.capacity).toEqual(current.capacity);
    expect(merged.status).toBe(current.status);
    expect(merged.at).toEqual(current.at);
  });
  it("links additions to dated individual slides", () => {
    for (const site of ATLAS_SITE_BY_ID.values()) for (const id of site.sources.filter(id => id.startsWith("uamy-august-slide-"))) {
      expect(ATLAS_SOURCES[id].captured).toBe("2026-08-12");
      expect(ATLAS_SOURCES[id].ref).toMatch(/#page=\d+$/);
    }
    for (const event of UAMY_PRESENTATION_EVENTS) expect(event.detail).toMatch(/#page=\d+/);
    expect(UAMY_PRESENTATION_EVENTS.find(event => event.title.includes("Bolivia Test"))).toMatchObject({ certainty: "target", when: { kind: "range", start: "2026-10-01", end: "2026-10-31" } });
    for (const event of UAMY_PRESENTATION_EVENTS.filter(event => event.certainty === "target")) expect(event.when.kind).not.toBe("day");
  });
});
