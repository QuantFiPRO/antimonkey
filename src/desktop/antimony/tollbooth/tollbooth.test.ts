import { describe, expect, test } from "vitest";
import bundledProjects from "../../../../public/data/public/projects.json";
import { LINE_NODES, LINE_ROUTES } from "./tollboothChain";
import { edgeObstructions, edgePath, firstParagraph, lineEdges, lineLayout, nodeStatus, sourceLinks, toOfftakeRow, weakerStatus, type OfftakeRow, type ProjectRow } from "./tollboothLine";
import { daysUntil, oreSegments, primaryRelationship, radarPoints, radarSector, scoreRadius, supplyCells } from "./tollboothMarket";
import { US_SUPPLY, WORLD_MINE_2025, WORLD_MINE_TOTAL_2025 } from "./tollboothSupply";

describe("The Line layout", () => {
  test("every route edge is unique and every route node is laid out", () => {
    const edges = lineEdges()
    expect(new Set(edges.map((e) => e.id)).size).toBe(edges.length)
    expect(edges).toHaveLength(13)
    const ids = new Set(LINE_NODES.map((n) => n.id))
    for (const route of LINE_ROUTES) for (const id of route.path) expect(ids.has(id)).toBe(true)
  })

  test("nodes in a column never overlap and columns never touch", () => {
    for (const width of [700, 820, 900, 1180, 1440]) {
      const layout = lineLayout(width)
      for (const stage of ["feed", "concentrate", "smelt", "deliver"] as const) {
        const boxes = [...layout.boxes.values()].filter((b) => b.stage === stage).sort((a, b) => a.y - b.y)
        for (let i = 1; i < boxes.length; i += 1) expect(boxes[i].y).toBeGreaterThanOrEqual(boxes[i - 1].y + boxes[i - 1].h + 8)
      }
      for (let i = 1; i < layout.columns.length; i += 1) {
        expect(layout.columns[i].x).toBeGreaterThan(layout.columns[i - 1].x + layout.columns[i - 1].w + 40)
      }
      expect(layout.columns.at(-1)!.x + layout.columns.at(-1)!.w).toBeLessThanOrEqual(width + 0.5)
    }
  })

  test("no edge runs behind a node it does not connect", () => {
    for (const width of [700, 760, 820, 880, 1180, 1600]) {
      const layout = lineLayout(width)
      const blocked = lineEdges().map((edge) => [edge.id, edgeObstructions(layout, edge)] as const).filter(([, hits]) => hits.length)
      expect(blocked).toEqual([])
    }
  })

  test("edges run from the right side of the source to the left side of the target", () => {
    const layout = lineLayout(1200)
    const from = layout.boxes.get("thompson-falls")!
    const to = layout.boxes.get("dla")!
    expect(edgePath(from, to).startsWith(`M${(from.x + from.w).toFixed(1)},`)).toBe(true)
    expect(edgePath(from, to).endsWith(`${to.x.toFixed(1)},${(to.y + to.h / 2).toFixed(1)}`)).toBe(true)
  })

  test("status follows the project phase and the weaker end of an edge", () => {
    const projects = [
      { id: "proj_bolivia", project_name: "Bolivia Hydromet Facility", phase: "ramping" },
      { id: "proj_mt_smelter", project_name: "Montana Smelter", phase: "operational" },
    ] as ProjectRow[]
    const bolivia = LINE_NODES.find((n) => n.id === "bolivia")!
    const smelter = LINE_NODES.find((n) => n.id === "thompson-falls")!
    expect(nodeStatus(bolivia, projects)).toBe("ramping")
    expect(nodeStatus(smelter, projects)).toBe("live")
    expect(weakerStatus("live", "ramping")).toBe("ramping")
    expect(weakerStatus("planned", "live")).toBe("planned")
  })

  test("curated status splits into the lead paragraph and labeled sources", () => {
    const status = "Commissioned in Q2 2026.\n\n[August 12, 2026 presentation]\nSlide 5. Sources: https://usantimony.com/x/UAMY-Investor-Presentation_2026-0812.pdf#page=5 and https://usantimony.com/x/Q2_2026_EPR_8.11.26-AsFiled.pdf."
    expect(firstParagraph(status)).toBe("Commissioned in Q2 2026.")
    expect(sourceLinks(status).map((l) => l.label)).toEqual(["Investor deck, p. 5", "Operating results"])
  })
})

describe("The Chokepoint", () => {
  test("supply cells add up to apparent consumption in 100 t units", () => {
    const cells = supplyCells(US_SUPPLY.find((y) => y.year === 2025)!)
    expect(cells).toHaveLength(450)
    expect(cells.filter((c) => c === "primary")).toHaveLength(7)
    expect(cells.filter((c) => c === "secondary")).toHaveLength(35)
    expect(cells[0]).toBe("primary")
    expect(cells.at(-1)).toBe("imports")
  })

  test("ore segments keep the leaders and roll the rest into one remainder", () => {
    const segments = oreSegments(WORLD_MINE_2025, WORLD_MINE_TOTAL_2025, 6)
    expect(segments.map((s) => s.label)).toEqual(["China", "Russia", "Tajikistan", "Bolivia", "Burma", "Turkey", "Other"])
    expect(segments.reduce((sum, s) => sum + s.tons, 0)).toBe(WORLD_MINE_TOTAL_2025)
    expect(segments[0].share).toBeCloseTo(40 / 110, 10)
  })

  test("days until counts US Eastern calendar days", () => {
    expect(daysUntil("2026-11-27", new Date("2026-10-27T18:00:00Z"))).toBe(31)
    expect(daysUntil("2026-11-27", new Date("2026-11-28T03:00:00Z"))).toBe(0)
  })
})

describe("Feed Radar", () => {
  const candidate = (over: Partial<OfftakeRow>): OfftakeRow => ({
    id: over.Ticker ?? "x",
    Ticker: "X",
    Business_Name: "X",
    Country: "USA",
    Primary_Minerals: "Antimony",
    UAMY_Relevance: "",
    Projects_Asset: "",
    Region_District: "",
    DoD: false,
    Offtake: "Feedstock",
    Market_Cap: 0,
    Link: "",
    Relationship: ["Potential Partner"],
    Tollbooth_Score: 50,
    ...over,
  })

  test("regions map to sectors with country as the fallback", () => {
    expect(radarSector(candidate({ Region_District: "Silver Valley, Idaho" }))).toBe("rockies")
    expect(radarSector(candidate({ Region_District: "British Columbia, Canada (Slocan Mining Division)" }))).toBe("bc")
    expect(radarSector(candidate({ Region_District: "Fairbanks Mining District, Alaska" }))).toBe("alaska")
    expect(radarSector(candidate({ Region_District: "23 km east of Armidale, New South Wales", Country: "Australia" }))).toBe("australia")
    expect(radarSector(candidate({ Region_District: "Eastern Slovakia near Rožňava", Country: "Canada, USA, Slovakia" }))).toBe("overseas")
    expect(radarSector(candidate({ Region_District: "Canada", Country: "Canada" }))).toBe("east-canada")
    expect(radarSector(candidate({ Region_District: "Worldwide", Country: "Singapore" }))).toBe("overseas")
  })

  test("higher scores sit closer to Thompson Falls", () => {
    expect(scoreRadius(100)).toBeCloseTo(0.1, 10)
    expect(scoreRadius(35)).toBe(1)
    expect(scoreRadius(79)).toBeLessThan(scoreRadius(48))
  })

  test("unscored rows stay off the radar and sector members fan out", () => {
    const points = radarPoints([
      candidate({ Ticker: "A", Region_District: "Nevada", Tollbooth_Score: 79 }),
      candidate({ Ticker: "B", Region_District: "Utah", Tollbooth_Score: 76 }),
      candidate({ Ticker: "C", Region_District: "California", Tollbooth_Score: 49 }),
      candidate({ Ticker: "D", Region_District: "Michigan", Tollbooth_Score: 0 }),
    ])
    expect(points.map((p) => p.row.Ticker)).toEqual(["A", "B", "C"])
    const [a, b, c] = points
    expect(a.angle).toBeCloseTo(Math.PI, 10)
    expect(b.angle).toBeGreaterThan(a.angle)
    expect(c.angle).toBeLessThan(a.angle)
  })

  test("the strongest relationship decides the marker", () => {
    expect(primaryRelationship(["Potential Partner", "Acquisition Target"])).toBe("Acquisition Target")
    expect(primaryRelationship(["Competitor", "Potential Partner"])).toBe("Competitor")
    expect(primaryRelationship(null)).toBe("Potential Partner")
  })
})

describe("bundled projects", () => {
  test("every project node on the line resolves to a bundled project record", () => {
    const projects = bundledProjects as unknown as ProjectRow[];
    for (const node of LINE_NODES.filter((n) => n.project)) expect(projects.some((p) => p.id === node.project!.id), node.id).toBe(true);
  });

  test("offtake relationships arrive as a trimmed list and missing scores read as zero", () => {
    const row = toOfftakeRow({ id: "x", Ticker: "X", Business_Name: "X", Country: "", Market_Cap: 0, Primary_Minerals: "", Projects_Asset: "", Region_District: "", Relationship: "Potential Partner, Competitor", UAMY_Relevance: "", Link: "", DoD: false, Offtake: "" });
    expect(row.Relationship).toEqual(["Potential Partner", "Competitor"]);
    expect(row.Tollbooth_Score).toBe(0);
  });
});
