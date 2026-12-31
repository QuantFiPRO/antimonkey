import { expect,it } from "vitest";
import seedValue from "../../../data/market/uamyChartSeed.json";
import { emptyChartSnapshot,pruneChartSnapshot,sameEtSession,selectChartWindow,validateChartSnapshot } from "./chartSeries";
import { bar } from "./chartSeriesTestData";

export function testChartSnapshotRangeSelection() {
  it("trims 15Y from the daily tier to fifteen years, between 10Y and MAX", () => {
    const now = Date.parse("2026-09-20T16:00:00Z");
    const snapshot = emptyChartSnapshot("UAMY", now);
    snapshot.tiers["1h"] = [bar("2025-09-22T13:30:00Z", 50), bar("2026-09-18T13:30:00Z", 51)];
    snapshot.tiers["1d"] = [
      bar("2000-02-24T14:30:00Z", 1),
      bar("2011-09-01T13:30:00Z", 2), // just over 15 years back: outside
      bar("2011-10-03T13:30:00Z", 3), // inside 15Y, outside 10Y
      bar("2017-06-01T13:30:00Z", 4),
      bar("2026-09-18T13:30:00Z", 11),
    ];

    const ten = selectChartWindow(snapshot, "10Y", now);
    const fifteen = selectChartWindow(snapshot, "15Y", now);
    const max = selectChartWindow(snapshot, "MAX", now);

    expect(fifteen.resolution).toBe("1d");
    expect(fifteen.bars.map(point => point.close)).toEqual([3, 4, 11]);
    expect(ten.bars.map(point => point.close)).toEqual([4, 11]);
    expect(max.bars.map(point => point.close)).toEqual([1, 2, 3, 4, 11]);
    const years = (fifteen.bars[fifteen.bars.length - 1].time - fifteen.bars[0].time) / (365.25 * 86_400_000);
    expect(years).toBeGreaterThan(14.9);
    expect(years).toBeLessThanOrEqual(15.1);
  });

  it("keeps the bundled 15Y window on daily bars reaching back fifteen years", () => {
    const seed = validateChartSnapshot(seedValue)!;
    const now = Date.parse("2026-09-20T16:00:00Z");
    const fifteen = selectChartWindow(seed, "15Y", now);
    expect(fifteen.resolution).toBe("1d");
    expect(fifteen.bars[0].time).toBeGreaterThanOrEqual(now - 5490 * 86_400_000);
    expect(fifteen.bars[0].time).toBeLessThan(Date.parse("2011-10-01T00:00:00Z"));
  });

  it("does not let the bundled MAX window collapse onto the 1W span", () => {
    const seed = validateChartSnapshot(seedValue);
    expect(seed).not.toBeNull();
    const now = Date.parse("2026-09-20T16:00:00Z");
    const max = selectChartWindow(seed!, "MAX", now);
    const week = selectChartWindow(seed!, "1W", now);
    const weekStart = now - 7 * 86_400_000;

    expect(max.resolution).toBe("1d");
    expect(max.bars[0].time).toBe(seed!.tiers["1d"][0].time);
    expect(max.bars[0].time).toBeLessThan(Date.parse("2001-01-01T00:00:00Z"));
    expect(max.bars[0].time).toBeLessThan(weekStart);
    expect(week.bars[0].time).toBeGreaterThanOrEqual(weekStart);
    expect(max.bars[max.bars.length - 1].time - max.bars[0].time).toBeGreaterThan(
      (week.bars[week.bars.length - 1].time - week.bars[0].time) * 20,
    );
  });

  it("prefers the finest tier with at least two visible bars as a last resort", () => {
    const now = Date.parse("2026-09-20T16:00:00Z");
    const snapshot = emptyChartSnapshot("UAMY", now);
    snapshot.tiers["1m"] = [
      bar("2026-09-18T13:30:00Z", 10),
      bar("2026-09-18T13:31:00Z", 11),
    ];
    snapshot.tiers["5m"] = [
      bar("2026-09-18T13:30:00Z", 10),
      bar("2026-09-18T13:35:00Z", 11),
    ];

    expect(selectChartWindow(snapshot, "1W", now).resolution).toBe("1m");
  });

  it("selects today's complete 5m session over yesterday's complete 1m session", () => {
    const snapshot = emptyChartSnapshot("UAMY", Date.parse("2026-09-20T12:00:00Z"));
    snapshot.tiers["1m"] = [
      bar("2026-09-17T13:30:00Z", 10),
      bar("2026-09-17T13:31:00Z", 11),
    ];
    snapshot.tiers["5m"] = [
      bar("2026-09-18T13:30:00Z", 20),
      bar("2026-09-18T13:35:00Z", 21),
    ];

    const selected = selectChartWindow(snapshot, "1D", Date.parse("2026-09-20T12:00:00Z"));

    expect(selected.resolution).toBe("5m");
    expect(selected.bars.map((point) => point.close)).toEqual([20, 21]);
  });

  it("selects 1m when 1m and 5m both complete the newest session", () => {
    const snapshot = emptyChartSnapshot("UAMY", Date.parse("2026-09-20T12:00:00Z"));
    snapshot.tiers["1m"] = [
      bar("2026-09-18T13:30:00Z", 10),
      bar("2026-09-18T13:31:00Z", 11),
    ];
    snapshot.tiers["5m"] = [
      bar("2026-09-18T13:30:00Z", 20),
      bar("2026-09-18T13:35:00Z", 21),
    ];

    const selected = selectChartWindow(snapshot, "1D", Date.parse("2026-09-20T12:00:00Z"));

    expect(selected.resolution).toBe("1m");
    expect(selected.bars.map((point) => point.close)).toEqual([10, 11]);
  });

  it("keeps the latest complete fine-grained session when daily has a newer single bar", () => {
    const snapshot = emptyChartSnapshot("UAMY", Date.parse("2026-09-20T12:00:00Z"));
    snapshot.tiers["1m"] = [
      bar("2026-09-18T13:30:00Z", 10),
      bar("2026-09-18T13:31:00Z", 11),
    ];
    snapshot.tiers["1d"] = [bar("2026-09-19T13:30:00Z", 12)];

    const selected = selectChartWindow(snapshot, "1D", Date.parse("2026-09-20T12:00:00Z"));

    expect(selected.resolution).toBe("1m");
    expect(selected.bars.map((point) => point.close)).toEqual([10, 11]);
  });

  it("accepts live quote updates only for the cached bar's ET session", () => {
    const fridayClose = Date.parse("2026-09-18T20:00:00Z");
    expect(sameEtSession(fridayClose, Date.parse("2026-09-18T22:00:00Z"))).toBe(true);
    expect(sameEtSession(fridayClose, Date.parse("2026-09-20T16:00:00Z"))).toBe(false);
  });

  it("keeps daily history while pruning expired high-resolution points", () => {
    const now = Date.parse("2026-09-20T12:00:00Z");
    const snapshot = emptyChartSnapshot("UAMY", now);
    snapshot.tiers["1m"] = [bar("2026-01-01T15:00:00Z", 1), bar("2026-09-18T15:00:00Z", 2)];
    snapshot.tiers["1d"] = [bar("2000-02-24T14:30:00Z", 1), bar("2026-09-18T13:30:00Z", 2)];
    const pruned = pruneChartSnapshot(snapshot, now);
    expect(pruned.tiers["1m"]).toHaveLength(1);
    expect(pruned.tiers["1d"]).toHaveLength(2);
  });

  it("rejects incompatible or malformed persisted snapshots", () => {
    expect(validateChartSnapshot({ version: 99, symbol: "UAMY", tiers: {} })).toBeNull();
    expect(validateChartSnapshot({ version: 1, symbol: "UAMY", generatedAt: 1, tiers: { "1d": [{ time: "bad" }] } })).toBeNull();
  });

  it("ships a valid real-data UAMY seed with every tier", () => {
    const seed = validateChartSnapshot(seedValue);
    expect(seed?.symbol).toBe("UAMY");
    for (const resolution of ["1m", "5m", "15m", "1h", "1d"] as const) {
      expect(seed?.tiers[resolution].length, resolution).toBeGreaterThan(1);
    }

    const daily = seed!.tiers["1d"];
    expect(daily.length).toBeGreaterThanOrEqual(5000);
    expect(daily[0].time).toBeLessThan(Date.parse("2001-01-01T00:00:00Z"));

    for (let i = 1; i < daily.length; i++) {
      expect(daily[i].time, `daily bar ${i}`).toBeGreaterThan(daily[i - 1].time);
    }

    const gapsDays: number[] = [];
    for (let i = 1; i < daily.length; i++) {
      gapsDays.push((daily[i].time - daily[i - 1].time) / 86_400_000);
    }
    gapsDays.sort((a, b) => a - b);
    const mid = Math.floor(gapsDays.length / 2);
    const medianGap =
      gapsDays.length % 2 === 0
        ? (gapsDays[mid - 1] + gapsDays[mid]) / 2
        : gapsDays[mid];
    expect(medianGap).toBeLessThanOrEqual(4);
  });
}
