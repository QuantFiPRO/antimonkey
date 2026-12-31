/**
 * Refreshes the data a fresh clone runs on, from your own PocketBase
 * (ANTIMONKEY_PB_URL, read-only GETs):
 *
 *   public/data/public/   the public snapshot antimonkey.app serves (allowlisted
 *                         fields, via buildPublicData); the desktop reads it when
 *                         it has no PocketBase, and `pnpm build:web` falls back to it.
 *   public/data/desktop/  read-only Leadership, executive pay and Offtake records
 *                         for desktops without PocketBase.
 *
 *   ANTIMONKEY_PB_URL=https://pb.example.com node scripts/web/data/refresh-bundled-data.mjs
 *
 * Review the diff before committing: everything here becomes public with the repo.
 */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPublicData, configuredPbUrl, liveIo, PUBLIC_DATA_DIR } from "./export-public-data.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../../public");

/** Fields each desktop seed keeps. Leadership `notes` (private commentary) is left out. */
export const DESKTOP_SEEDS = {
  leadership: { collection: "uamy_leadership", query: "sort=joined&perPage=200", keys: ["id", "name", "position", "group", "joined", "background", "created", "updated"] },
  "executive-comp": {
    collection: "executive_comp",
    query: `filter=${encodeURIComponent('symbol = "UAMY"')}&sort=-fiscal_year,-source_filing_date&perPage=100`,
    keys: ["id", "symbol", "exec_name", "fiscal_year", "total", "source_filing_date", "source_url"],
  },
  offtake: {
    collection: "uamy_offtake", query: "perPage=200",
    keys: ["id", "Business_Name", "Country", "DoD", "Last_Update", "Link", "Market_Cap", "Offtake", "Primary_Minerals", "Projects_Asset",
      "Region_District", "Relationship", "Ticker", "Tollbooth_Score", "UAMY_Relevance", "created", "updated"],
  },
};

export const pick = (record, keys) => Object.fromEntries(keys.filter(key => key in record).map(key => [key, record[key]]));

async function main() {
  const pbUrl = configuredPbUrl();
  if (!pbUrl) throw new Error("Set ANTIMONKEY_PB_URL to your PocketBase. Nothing was changed.");
  const io = liveIo(pbUrl);

  const files = await buildPublicData(io);
  files.delete(`${PUBLIC_DATA_DIR}/chart.json`); // built from the committed chart seed at build time
  const publicDir = resolve(ROOT, PUBLIC_DATA_DIR);
  rmSync(publicDir, { recursive: true, force: true });
  for (const [path, body] of files) {
    const target = resolve(ROOT, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, typeof body === "string" ? `${JSON.stringify(JSON.parse(body), null, 1)}\n` : body);
  }

  const desktopDir = resolve(ROOT, "data/desktop");
  mkdirSync(desktopDir, { recursive: true });
  for (const [name, { collection, query, keys }] of Object.entries(DESKTOP_SEEDS)) {
    const records = (await io.list(collection, query)).map(record => pick(record, keys));
    writeFileSync(resolve(desktopDir, `${name}.json`), `${JSON.stringify(records, null, 1)}\n`);
    console.log(`[bundled-data] ${records.length} ${collection} records`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error instanceof Error ? error.message : error); process.exit(1); });
}
