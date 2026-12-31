import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChartBar, ChartSnapshot } from "../../shared/utils/chart/series/chartSeries";
import type { PublicMarketData } from "../../shared/utils/market/sessions/prices/yahooMarket";

const DAY = 86_400_000;
const bar = (time: number, close: number): ChartBar => ({ time, open: close, high: close, low: close, close, volume: 1000 });

// Sessions stamped at the 09:30 ET open, as Yahoo does.
const OPEN = Date.UTC(2026, 8, 14, 13, 30);
const snapshot: ChartSnapshot = {
  version: 1,
  symbol: "UAMY",
  generatedAt: OPEN + 4 * DAY,
  tiers: { "1m": [], "5m": [], "15m": [], "1h": [], "1d": [bar(OPEN, 10), bar(OPEN + DAY, 11), bar(OPEN + 2 * DAY, 9.9)] },
};

async function loadProvider(files: Record<string, unknown>) {
  vi.resetModules();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const name = url.replace("/data/public/", "");
      return name in files ? { ok: true, json: async () => files[name] } : { ok: false, json: async () => ({}) };
    }),
  );
  return (await import("./webPageData")).webPageData;
}

afterEach(() => vi.unstubAllGlobals());

describe("web page data", () => {
  it("fills calendar dates beyond the seed and replaces overlapping sessions from the public feed", async () => {
    await loadProvider({ "chart.json": snapshot });
    const { withPublicMarket } = await import("./webPageData");
    const market = { symbol: "UAMY", tiers: { ...snapshot.tiers, "1d": [bar(OPEN + 2 * DAY, 9), bar(Date.UTC(2026, 9, 2, 13, 30), 12)] } } as PublicMarketData;
    const data = withPublicMarket(market);
    const prices = await data.dailyPrices("UAMY");
    expect(prices.map(price => price.date)).toEqual(["2026-09-14", "2026-09-15", "2026-09-16", "2026-10-02"]);
    expect(prices.map(price => price.close)).toEqual([10, 11, 9, 12]);
    expect(prices.at(-1)?.pctChange).toBeCloseTo(100 / 3);
    expect((await data.dailyHistory("UAMY")).at(-1)?.close).toBe(12);
    expect(await data.dailyPrices("OTHER")).toEqual([]);
    expect(data.timelineEditing).toBeUndefined();
  });
  it("is the web edition, with no authoring and no options tape", async () => {
    const data = await loadProvider({});
    expect(data.edition).toBe("web");
    expect(data.timelineEditing).toBeUndefined();
    expect(data.optionsFlow).toBeUndefined();
  });

  it("serves daily history, closes and moves from the market snapshot", async () => {
    const data = await loadProvider({ "chart.json": snapshot });
    const history = await data.dailyHistory("UAMY");
    expect(history.map((point) => point.close)).toEqual([10, 11, 9.9]);
    expect(history[0].time).toBe(new Date(OPEN).toISOString());

    const prices = await data.dailyPrices("UAMY");
    expect(prices.map((price) => price.date)).toEqual(["2026-09-14", "2026-09-15", "2026-09-16"]);
    expect(prices[0].pctChange).toBe(0);
    expect(prices[1].pctChange).toBeCloseTo(10, 6);
    expect(prices[2].pctChange).toBeCloseTo(-10, 6);
  });

  it("has no separate recent bars or splits: the snapshot is already adjusted", async () => {
    const data = await loadProvider({ "chart.json": snapshot });
    expect(await data.recentDailyBars("UAMY")).toEqual([]);
    expect(await data.splitEvents("UAMY")).toEqual([]);
  });

  it("answers for its own symbol only, and survives a missing or invalid snapshot", async () => {
    const data = await loadProvider({ "chart.json": snapshot });
    expect(await data.dailyHistory("OTHER")).toEqual([]);
    expect(await data.chartSnapshot("OTHER")).toBeNull();
    expect((await data.chartSnapshot("UAMY"))?.symbol).toBe("UAMY");

    const missing = await loadProvider({});
    expect(await missing.chartSnapshot("UAMY")).toBeNull();
    expect(await missing.dailyPrices("UAMY")).toEqual([]);
    const invalid = await loadProvider({ "chart.json": { version: 99 } });
    expect(await invalid.chartSnapshot("UAMY")).toBeNull();
  });

  it("reads the static record lists, treating a missing or malformed file as empty", async () => {
    const data = await loadProvider({ "transcripts.json": [{ id: "t1", title: "Q2" }], "projects.json": { not: "a list" } });
    expect((await data.transcripts()).map((t) => [t.id, t.title])).toEqual([["t1", "Q2"]]);
    expect(await data.projects()).toEqual([]);
    expect(await data.timeline()).toEqual([]);
  });

  it("drops records with no id and non-record entries", async () => {
    const data = await loadProvider({ "calendar.json": [{ event: "no id" }, null, "x", { id: "e1", event: "ok" }] });
    expect((await data.timeline()).map((e) => e.id)).toEqual(["e1"]);
  });

  it("hands pages only the approved public fields, whatever a static file carries", async () => {
    const stray = {
      collectionId: "c",
      collectionName: "uamy_private",
      created: "2026-01-01",
      updated: "2026-01-02",
      notes: "PRIVATE",
      file_path: "C:/Users/x/secret.db",
      internal_flag: true,
    };
    const data = await loadProvider({
      "calendar.json": [{ ...stray, notes: "Public note", id: "e1", event: "E", date: "2026-08-11 13:00:00.000Z", type: "earnings", image: "a.png" }],
      "transcripts.json": [{ ...stray, id: "t1", title: "T", text: "d", type: "Audio", date: "2026-08-11", length: 5, transcript: "<p>b</p>", datetime: "x" }],
      "projects.json": [{ ...stray, id: "p1", project_name: "P", phase: "Planning", percent_complete: 10, picture: "p.png", target_completion: "Q4" }],
    });
    const [event] = await data.timeline();
    const [transcript] = await data.transcripts();
    const [project] = await data.projects();
    // The withheld fields are present for the page types but empty.
    expect(event).toEqual({ id: "e1", event: "E", date: "2026-08-11 13:00:00.000Z", type: "earnings", image: "a.png", details: "", collectionId: "", notes: "Public note", created: "", updated: "" });
    expect(transcript).toMatchObject({ id: "t1", transcript: "<p>b</p>", length: 5, datetime: "", created: "", updated: "" });
    expect(project).toMatchObject({ id: "p1", project_name: "P", picture: "p.png", collectionId: "", collectionName: "", target_completion: "", created: "", updated: "" });
    const everything = JSON.stringify([event, transcript, project]);
    expect(everything).not.toMatch(/PRIVATE|secret|uamy_private|internal_flag|file_path|2026-01-0/);
  });

  it("reads the calendar from calendar.json, never the retired names", async () => {
    const requested: string[] = [];
    vi.resetModules();
    vi.stubGlobal("fetch", vi.fn(async (url: string) => { requested.push(url); return { ok: false, json: async () => ({}) }; }));
    const data = (await import("./webPageData")).webPageData;
    await Promise.all([data.timeline(), data.transcripts(), data.projects()]);
    expect(requested.sort()).toEqual(["/api/calendar", "/data/public/calendar.json", "/data/public/projects.json", "/data/public/transcripts.json"]);
  });

  it("refreshes live calendar data and uses the public image endpoint", async () => {
    vi.resetModules();
    let title = "First";
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, headers: { get: () => "application/json" }, json: async () => [{ id: "123456789abcde0", event: title, image: "photo.png", notes: "PRIVATE" }] })));
    const data = (await import("./webPageData")).webPageData;
    const [first] = await data.timeline();
    expect(first.notes).toBe("PRIVATE");
    expect(data.timelineImageUrl(first)).toBe("/api/calendar/files/123456789abcde0/photo.png");
    title = "Updated";
    expect((await data.timeline())[0].event).toBe("Updated");
  });

  it("reads public details and calendar notes", async () => {
    const data = await loadProvider({
      "calendar.json": [{ id: "e1", event: "NYSE visit", date: "2026-10-01 12:00:00.000Z", details: "Source: https://www.facebook.com/NYSE\nLonger caption.", notes: "PRIVATE" }],
    });
    const [event] = await data.timeline();
    expect(event.details).toBe("Source: https://www.facebook.com/NYSE\nLonger caption.");
    expect(event.notes).toBe("PRIVATE");
  });

  it.each(["facebook", "twitter"])("retains manual %s event images and public context through the public adapter", async type => {
    const data = await loadProvider({
      "calendar.json": [{ id: "social", type, event: "Social update", date: "2026-10-12 12:00:00.000Z", image: "paste.jpg", details: "Public caption", notes: "PRIVATE" }],
    });
    const [event] = await data.timeline();
    expect(event).toMatchObject({ type, details: "Public caption", notes: "PRIVATE" });
    expect(data.timelineImageUrl(event)).toBe("/data/public/files/calendar/social/paste.jpg");
  });

  it("points pictures at the emitted static files, never a private host or collection id", async () => {
    const data = await loadProvider({});
    const project = { collectionId: "", id: "p1", picture: "a b.jpg" };
    expect(data.projectPictureUrl(project)).toBe("/data/public/files/projects/p1/a%20b.jpg");
    expect(data.projectPictureUrl({ ...project, picture: "" })).toBeNull();
    expect(data.timelineImageUrl({ collectionId: "", id: "e1", image: "x.png" })).toBe("/data/public/files/calendar/e1/x.png");
    expect(data.timelineImageUrl({ collectionId: "", id: "e1", image: "" })).toBeNull();
  });
});
