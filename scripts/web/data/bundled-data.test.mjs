import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { bundledPublicData, PUBLIC_DATA_DIR } from "./export-public-data.mjs";
import { DESKTOP_SEEDS } from "./refresh-bundled-data.mjs";

const PRIVATE = /\.ts\.net|\/api\/files|\/pb\/|"collectionId"|pb_auth/i;

describe("the bundled data a fresh clone runs on", () => {
  const files = bundledPublicData();

  it("holds the bundled lists plus a chart built from the committed seed", () => {
    for (const name of ["projects", "calendar", "notes", "chart"]) {
      const body = files.get(`${PUBLIC_DATA_DIR}/${name}.json`);
      expect(typeof body, name).toBe("string");
      expect(JSON.parse(body).length ?? Object.keys(JSON.parse(body)).length, name).toBeGreaterThan(0);
    }
  });

  it("names every picture it references and carries no private host or PocketBase detail", () => {
    for (const [kind, field] of [["projects", "picture"], ["calendar", "image"]]) {
      for (const record of JSON.parse(files.get(`${PUBLIC_DATA_DIR}/${kind}.json`))) {
        if (record[field]) expect(files.has(`${PUBLIC_DATA_DIR}/files/${kind}/${record.id}/${record[field]}`), `${kind} ${record.id}`).toBe(true);
      }
    }
    for (const [path, body] of files) if (path.endsWith(".json") && !path.endsWith("chart.json")) expect(body, path).not.toMatch(PRIVATE);
  });

  it("keeps only the allowlisted desktop fields, without private Leadership notes", () => {
    for (const [name, { keys }] of Object.entries(DESKTOP_SEEDS)) {
      const records = JSON.parse(readFileSync(resolve("public/data/desktop", `${name}.json`), "utf8"));
      expect(records.length, name).toBeGreaterThan(0);
      for (const record of records) expect(Object.keys(record).every(key => keys.includes(key)), name).toBe(true);
      expect(JSON.stringify(records), name).not.toMatch(PRIVATE);
    }
    expect(DESKTOP_SEEDS.leadership.keys).not.toContain("notes");
  });
});
