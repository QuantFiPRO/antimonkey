import type { AtlasSite } from "../atlas";
import snapshot from "./atlasInventorySnapshot.json";

/** Generated public, offline data; source-level reconciliation is in the audit. */
export const ATLAS_INVENTORY_SITES = snapshot.sites as unknown as readonly AtlasSite[];
const ATLAS_INVENTORY_CURATED_RECORDS: Readonly<Record<string, readonly string[]>> = snapshot.curatedRecords;

export function withInventoryRecords(site: AtlasSite): AtlasSite {
  const records = ATLAS_INVENTORY_CURATED_RECORDS[site.id];
  if (!records?.length) return site;
  const mrds = records.find(id => id.startsWith("mrds:"));
  return { ...site, inventory: { recordIds: records, importance: "Reconciled archival record", source: mrds ? `https://mrdata.usgs.gov/mrds/show-mrds.php?dep_id=${mrds.slice(5)}` : "https://maps.europe-geology.eu/?mapname=egdi_geoera_frame" } };
}
