import { afterEach, describe, expect, it, vi } from "vitest";
import { buildPublicData, loadPublicData } from "./export-public-data.mjs";
import { eventRecord, projectRecord, transcriptRecord } from "./public-data-test-fixtures.mjs";

const quiet = { log: () => {}, warn: () => {} };
const full = { uamy_transcripts: [transcriptRecord], uamy_projects: [projectRecord], uamy_timeline: [eventRecord] };
const io = (list) => ({ list, readFile: async () => null, readSeed: () => "{}" });
const from = (lists) => io(async (collection) => lists[collection] ?? []);
const deploy = (source) => buildPublicData(source, quiet, { requireLive: true });

describe("a deploy requires live data", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("builds when every required list has records, even with no notes", async () => {
    await expect(deploy(from(full))).resolves.toBeInstanceOf(Map);
  });

  it("refuses a list it cannot read", async () => {
    const down = io(async () => { throw new Error("connect ETIMEDOUT"); });
    await expect(deploy(down)).rejects.toThrow(/uamy_transcripts is unavailable.*ETIMEDOUT.*refusing/);
  });

  it.each(["uamy_transcripts", "uamy_projects", "uamy_timeline"])("refuses an empty %s", async (collection) => {
    await expect(deploy(from({ ...full, [collection]: [] }))).rejects.toThrow(new RegExp(`${collection} returned no records`));
  });

  it("refuses the committed snapshot when no PocketBase is set", async () => {
    vi.stubEnv("ANTIMONKEY_PB_URL", "");
    vi.stubEnv("ANTIMONKEY_REQUIRE_LIVE_DATA", "1");
    await expect(loadPublicData(quiet)).rejects.toThrow(/ANTIMONKEY_PB_URL is not set; refusing/);
  });

  it("leaves other builds as they were: empty lists are published", async () => {
    await expect(buildPublicData(from({}), quiet)).resolves.toBeInstanceOf(Map);
  });
});
