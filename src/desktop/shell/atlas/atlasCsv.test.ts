import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ATLAS_LINKS,
  ATLAS_OPERATORS,
  ATLAS_REGIONS,
  ATLAS_SITES,
  ATLAS_SOURCES,
  ATLAS_SITE_BY_ID,
  operatorOf,
} from "../../../shared/data/atlas/atlas";
import { antimonyFactsForSite } from "../../../shared/data/atlas/inventory/antimony/atlasAntimony";
import { ATLAS_ADVERSARIES } from "../../../shared/data/atlas/inventory/atlasCoverage";
import { ATLAS_PHOTOS } from "../../../shared/data/atlas/inventory/photos/atlasPhotos";
import type { ProjectRecord } from "../../../shared/support/model/types";
import { buildAtlasCsv } from "./atlasCsv";

/** Independent reader for the quoted CSV, including escaped quotes and line breaks. */
function readCsv(csv: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let consumed = 1; // UTF-8 BOM
  const fields = /"((?:[^"]|"")*)"(,|\r\n)/g;
  for (const match of csv.matchAll(fields)) {
    if (match.index !== consumed) throw new Error(`Malformed CSV at character ${consumed}`);
    consumed += match[0].length;
    row.push(match[1].replace(/""/g, '"'));
    if (match[2] === "\r\n") { rows.push(row); row = []; }
  }
  expect(consumed).toBe(csv.length);
  const [headers, ...data] = rows;
  expect(new Set(headers).size).toBe(headers.length);
  return data.map(values => {
    if (values.length !== headers.length) throw new Error("CSV row has the wrong number of columns");
    return Object.fromEntries(headers.map((header, index) => [header, values[index]]));
  });
}

const exportedAt = new Date("2026-10-05T14:15:16.000Z");
const csv = buildAtlasCsv({ exportedAt, projectImagesChecked: true });
const rows = readCsv(csv);
const siteRows = new Map(rows.filter(row => row.recordType === "site").map(row => [row.id, row]));

/** Check original fields against the parsed file, including every nested value. */
function expectFields(record: object, row: Record<string, string>, prefix = "") {
  for (const [key, value] of Object.entries(record)) {
    const column = prefix ? `${prefix}.${key}` : key;
    if (Array.isArray(value)) expect(JSON.parse(row[column]), column).toEqual(value);
    else if (value !== null && typeof value === "object") expectFields(value, row, column);
    else expect(row[column] ?? "", column).toBe(value === null || value === undefined ? "" : String(value));
  }
}

describe("entire desktop Atlas CSV", () => {
  it("exports new strategic fields and hidden records independently of UI layers", () => {
    expect(siteRows.get("hsikwangshan-plant")!["capacity.unit"]).toBe("t-sb-metal-intermediate-y");
    expect(siteRows.get("sunshine-antimony")!["capacity.status"]).toBe("potential");
    expect(siteRows.get("thompson-falls")!.strategicTier).toBe("system-critical");
    expect(siteRows.get("madero")!["feedChemistry.arsenic.level"]).toBe("unknown");
    expect(siteRows.get("madero")!.processRole).toBe("smelter");
    expect(siteRows.get("dallas-hq")!.defaultLayer).toBe("adjacent");
    expect(siteRows.get("qila-abdullah")!.defaultLayer).toBe("archive");
    expect(JSON.parse(siteRows.get("campine-beerse")!.additionalCapacities)[0].scope).toBe("additional");
  });
  it("exports every site exactly once and round-trips every stored field", () => {
    expect(siteRows.size).toBe(ATLAS_SITES.length);
    expect(rows.filter(row => row.recordType === "site")).toHaveLength(ATLAS_SITES.length);
    for (const site of ATLAS_SITES) {
      const row = siteRows.get(site.id)!;
      const { antimony, ...stored } = site;
      expectFields(stored, row);
      if (antimony) expectFields(antimony, row, "storedAntimony");
      expectFields(antimonyFactsForSite(site), row, "antimony");
      expectFields(operatorOf(site), row, "operatorDetails");
      expect(JSON.parse(row.sourceDetails)).toEqual(site.sources.map(id => ({ id, ...ATLAS_SOURCES[id] })));
      expect(row.longitude).toBe(String(site.at[0]));
      expect(row.latitude).toBe(String(site.at[1]));
      expect(row.exportedAt).toBe(exportedAt.toISOString());
    }
  });

  it("preserves all reference tables and feed relationships, including unused sources", () => {
    for (const [type, records] of [
      ["operator", ATLAS_OPERATORS],
      ["source", Object.entries(ATLAS_SOURCES).map(([id, source]) => ({ id, ...source }))],
      ["region", ATLAS_REGIONS],
      ["feed_link", ATLAS_LINKS],
      ["coverage_exclusion", ATLAS_ADVERSARIES],
    ] as const) {
      const selected = rows.filter(row => row.recordType === type);
      expect(selected).toHaveLength(records.length);
      records.forEach((record, index) => expectFields(record, selected[index]));
    }
    for (const site of ATLAS_SITES) {
      expect(JSON.parse(siteRows.get(site.id)!.incomingLinks)).toEqual(ATLAS_LINKS.filter(link => link.to === site.id));
      expect(JSON.parse(siteRows.get(site.id)!.outgoingLinks)).toEqual(ATLAS_LINKS.filter(link => link.from === site.id));
    }
  });

  it("retains dated measurement qualifiers and archival identities for agent review", () => {
    expect(siteRows.get("bukkulla")!["antimony.grade.basis"]).toBe("sample");
    expect(siteRows.get("stibnite-gold")!["antimony.grade.basis"]).toBe("reserve");
    expect(siteRows.get("stibnite-gold")!["antimony.grade.asOf"]).toBe("2020-12");
    expect(siteRows.get("thompson-falls")!["antimony.amount.basis"]).toBe("not-applicable");
    const archival = ATLAS_SITES.find(site => site.id.startsWith("mrds-"))!;
    expect(JSON.parse(siteRows.get(archival.id)!["inventory.recordIds"])).toEqual(archival.inventory!.recordIds);
    const summary = rows.find(row => row.recordType === "export")!;
    expect(summary.siteCount).toBe(String(ATLAS_SITES.length));
    expect(summary.countryCount).toBe(String(new Set(ATLAS_SITES.map(site => site.country)).size));
    expect(summary.inventoryCaptured).toBe("2026-10-05");
  });

  it("exports image flags for bundled and matching project images without image URLs", () => {
    for (const site of ATLAS_SITES) {
      expect(siteRows.get(site.id)!.hasImage).toBe(String(Boolean(ATLAS_PHOTOS[site.id]?.length)));
    }
    const project = { project_name: "Bolivia Hydromet Facility", picture: "private-photo.jpg" } as ProjectRecord;
    const withProjects = readCsv(buildAtlasCsv({ projects: [project], projectPictureUrl: () => "https://private.invalid/private-photo.jpg", projectImagesChecked: true }));
    const bolivia = withProjects.find(row => row.recordType === "site" && row.id === "bolivia-hydromet")!;
    expect(bolivia.hasImage).toBe("true");
    expect(bolivia.imageCount).toBe("1");
    expect(JSON.stringify(withProjects).includes("private-photo.jpg")).toBe(false);
    expect(csv.includes("data:image")).toBe(false);
    expect(Object.values(ATLAS_PHOTOS).flat().some(photo => csv.includes(photo.src))).toBe(false);
  });

  it("still exports all research when project photos cannot be checked, preserving unknown flags", () => {
    const offline = readCsv(buildAtlasCsv({ exportedAt }));
    expect(offline.filter(row => row.recordType === "site")).toHaveLength(ATLAS_SITES.length);
    expect(offline.find(row => row.id === "bolivia-hydromet")!.hasImage).toBe("");
    expect(offline.find(row => row.id === "hillgrove")!.hasImage).toBe("false");
    expect(offline.find(row => row.id === "mrds-10000257")!.hasImage).toBe("false");
  });

  it("round-trips commas, quotes, newlines and Unicode in research text", () => {
    const site = ATLAS_SITE_BY_ID.get("hillgrove")!;
    const note = site.note;
    try {
      site.note = 'Research, "quoted"\nSecond line\r\nHalıköy · ≈1.1%';
      const parsed = readCsv(buildAtlasCsv({ exportedAt }));
      expect(parsed.find(row => row.recordType === "site" && row.id === site.id)!.note).toBe(site.note);
    } finally { site.note = note; }
  });

  it("hands the button to the Atlas region row from the desktop app only, keeping the shared Atlas free of it", () => {
    const app = readFileSync("src/desktop/shell/app/App.tsx", "utf8");
    expect(app).toContain("<Atlas regionActions={<AtlasCsvButton />} />");
    expect(app).toContain('import("../atlas/AtlasCsvButton")');
    for (const shared of ["src/shared/components/views/atlas/Atlas.tsx", "src/shared/components/views/atlas/view/AtlasView.tsx"]) {
      expect(readFileSync(shared, "utf8"), shared).not.toContain("AtlasCsvButton");
    }
    const publicViews = readFileSync("src/public/shell/publicPageViews.tsx", "utf8");
    expect(publicViews).not.toContain("AtlasCsvButton");
    expect(publicViews).toContain("view: <Atlas />");
  });
});
