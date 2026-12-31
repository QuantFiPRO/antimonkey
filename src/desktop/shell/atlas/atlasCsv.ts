import {
  ATLAS_COUNTRY_LABEL,
  ATLAS_KIND_LABEL,
  ATLAS_LINKS,
  ATLAS_OPERATORS,
  ATLAS_REGIONS,
  ATLAS_REGION_BY_ID,
  ATLAS_SITES,
  ATLAS_SOURCES,
  isDormantSite,
  isHomeSite,
  isLegacySite,
  operatorOf,
} from "../../../shared/data/atlas/atlas";
import { antimonyFactsForSite, atlasGradeLabel } from "../../../shared/data/atlas/inventory/antimony/atlasAntimony";
import { ATLAS_ADVERSARIES } from "../../../shared/data/atlas/inventory/atlasCoverage";
import { captured as inventoryCaptured } from "../../../shared/data/atlas/inventory/atlasInventorySnapshot.json";
import { photosForAtlasSite } from "../../../shared/data/atlas/inventory/photos/atlasPhotos";
import type { ProjectRecord } from "../../../shared/support/model/types";
import { atlasLayerForSite, atlasMarkerDiameter } from "../../../shared/utils/features/atlas/atlasStrategy";

interface AtlasCsvOptions {
  exportedAt?: Date;
  projects?: readonly ProjectRecord[];
  projectPictureUrl?: (project: ProjectRecord) => string | null;
  projectImagesChecked?: boolean;
}

type Cell = string | number | boolean | null | undefined;
type CsvRow = Record<string, Cell>;

/** Flatten objects into named columns; JSON arrays preserve order and every element. */
function flatten(record: Record<string, unknown>, prefix = "", row: CsvRow = {}): CsvRow {
  for (const [key, value] of Object.entries(record)) {
    const column = prefix ? `${prefix}.${key}` : key;
    if (Array.isArray(value)) row[column] = JSON.stringify(value);
    else if (value !== null && typeof value === "object") flatten(value as Record<string, unknown>, column, row);
    else row[column] = value as Cell;
  }
  return row;
}

function csvCell(value: Cell): string {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

/** The entire stored Atlas, independent of the map's filters, search or pagination. */
export function buildAtlasCsv({
  exportedAt = new Date(),
  projects = [],
  projectPictureUrl = () => null,
  projectImagesChecked = false,
}: AtlasCsvOptions = {}): string {
  const exported = exportedAt.toISOString();
  const rows: CsvRow[] = [];
  const add = (recordType: string, record: Record<string, unknown>) =>
    rows.push(flatten({ recordType, exportedAt: exported, ...record }));

  for (const site of ATLAS_SITES) {
    const imageCount = photosForAtlasSite(site, projects, projectPictureUrl).length;
    // A missing Projects response must not turn an unknown UAMY photo into false.
    const imageAvailabilityKnown = projectImagesChecked || site.operator !== "uamy";
    add("site", {
      ...site,
      defaultLayer: atlasLayerForSite(site),
      markerDiameter: atlasMarkerDiameter(site),
      longitude: site.at[0],
      latitude: site.at[1],
      countryName: ATLAS_COUNTRY_LABEL[site.country],
      kindLabel: ATLAS_KIND_LABEL[site.kind],
      isHome: isHomeSite(site),
      isDormant: isDormantSite(site),
      isLegacy: isLegacySite(site),
      displayGrade: atlasGradeLabel(site),
      storedAntimony: site.antimony,
      antimony: antimonyFactsForSite(site),
      operatorDetails: operatorOf(site),
      regionDetails: site.region ? ATLAS_REGION_BY_ID.get(site.region) : undefined,
      sourceDetails: site.sources.map(id => ({ id, ...ATLAS_SOURCES[id] })),
      incomingLinks: ATLAS_LINKS.filter(link => link.to === site.id),
      outgoingLinks: ATLAS_LINKS.filter(link => link.from === site.id),
      hasImage: imageCount > 0 ? true : imageAvailabilityKnown ? false : null,
      imageCount: imageAvailabilityKnown ? imageCount : undefined,
      projectImagesChecked,
    });
  }

  // Retain the full reference tables, including entries no site currently uses.
  for (const operator of ATLAS_OPERATORS) add("operator", { ...operator });
  for (const [id, source] of Object.entries(ATLAS_SOURCES)) add("source", { id, ...source });
  for (const region of ATLAS_REGIONS) add("region", { ...region });
  for (const link of ATLAS_LINKS) add("feed_link", { ...link });
  for (const exclusion of ATLAS_ADVERSARIES) add("coverage_exclusion", { ...exclusion, scope: "historical inventory snapshot only", curatedStrategicSitesIncluded: true });
  add("export", {
    schemaVersion: 2,
    inventoryCaptured,
    siteCount: ATLAS_SITES.length,
    countryCount: new Set(ATLAS_SITES.map(site => site.country)).size,
    projectImagesChecked,
    arrayEncoding: "JSON",
    note: "Stored Atlas snapshot for research review. Source capture/as-of dates describe freshness; exportedAt is only the download time. Image content and image URLs are omitted. Empty hasImage means project photo availability could not be checked.",
  });

  const columns = [...new Set(rows.flatMap(row => Object.keys(row)))];
  // UTF-8 BOM preserves international names in spreadsheet applications.
  return "\uFEFF" + [
    columns.map(csvCell).join(","),
    ...rows.map(row => columns.map(column => csvCell(row[column])).join(",")),
  ].join("\r\n") + "\r\n";
}
