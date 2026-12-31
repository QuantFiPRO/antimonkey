import { describe,it,expect } from "vitest";
import {
computeDailyReturns,
dollarVolumeRecords,
enrichRows,
moveTier,
moveTone,
rangeTier,
sigmaTier,
volumeMultipleTier,
volumeTrend,
SIGMA_OUTLIER,
withRollingVolume,
type DailyBar,
} from "../historical";
import { bar } from "../series/historicalFixtures";

describe("enrichRows", () => {
  /** Build a closing series from percent moves so streak/z tests read declaratively. */
  function fromMoves(moves: number[], startClose = 100, volume = 1_000_000) {
    const bars: DailyBar[] = [bar("2026-01-01", startClose, volume)];
    let close = startClose;
    moves.forEach((pct, i) => {
      close = close * (1 + pct / 100);
      const d = new Date(Date.UTC(2026, 0, 2 + i)).toISOString().slice(0, 10);
      bars.push(bar(d, close, volume));
    });
    return enrichRows(withRollingVolume(computeDailyReturns(bars)));
  }

  it("counts a run of down sessions", () => {
    const rows = fromMoves([-1, -1, -1, -1, -1]);
    expect(rows.map((r) => r.streak)).toEqual([1, 2, 3, 4, 5]);
    expect(rows.every((r) => r.streakTone === "down")).toBe(true);
  });

  it("counts a run of up sessions", () => {
    const rows = fromMoves([1, 1, 1, 1]);
    expect(rows.map((r) => r.streak)).toEqual([1, 2, 3, 4]);
    expect(rows.every((r) => r.streakTone === "up")).toBe(true);
  });

  it("resets the streak when direction flips", () => {
    const rows = fromMoves([-1, -1, -1, 2, -1]);
    expect(rows.map((r) => r.streak)).toEqual([1, 2, 3, 1, 1]);
    expect(rows.map((r) => r.streakTone)).toEqual(["down", "down", "down", "up", "down"]);
  });

  it("breaks a streak on a flat session", () => {
    const rows = fromMoves([-1, -1, 0, -1, -1]);
    expect(rows.map((r) => r.streak)).toEqual([1, 2, 1, 1, 2]);
    expect(rows[2].streakTone).toBe("flat");
  });

  it("computes range against the previous close", () => {
    const bars: DailyBar[] = [
      bar("2026-01-02", 100),
      { date: "2026-01-05", open: 96, high: 104, low: 94, close: 95, volume: 1_000 },
    ];
    const rows = enrichRows(withRollingVolume(computeDailyReturns(bars)));
    expect(rows[0].rangePct).toBeCloseTo(10, 10); // (104-94)/100
  });

  it("expresses volume as a multiple of the trailing 30-session average", () => {
    const bars: DailyBar[] = Array.from({ length: 31 }, (_, i) =>
      bar(new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), 100 + i, 1_000_000)
    );
    bars.push(bar("2026-02-01", 130, 5_000_000));
    const rows = enrichRows(withRollingVolume(computeDailyReturns(bars)));
    const last = rows[rows.length - 1];
    // Trailing 30 average is (29 x 1M + 5M)/30; the multiple is measured against it.
    expect(last.volumeMultiple).toBeCloseTo(5_000_000 / last.avgVolume30, 10);
    expect(last.volumeMultiple).toBeGreaterThan(3);
  });

  it("reports 0 volume multiple before the 30-session average exists", () => {
    expect(fromMoves([1, 1, 1])[0].volumeMultiple).toBe(0);
  });

  it("leaves the z-score null until the prior window is complete", () => {
    const rows = fromMoves(Array.from({ length: 40 }, () => 1));
    expect(rows[29].zScore).toBeNull();
    expect(rows[30]).toBeDefined();
  });

  it("returns null when the prior window had no variance", () => {
    // 30 identical moves then another identical one: sigma is 0, so z is undefined.
    const rows = fromMoves(Array.from({ length: 40 }, () => 1));
    expect(rows[35].zScore).toBeNull();
  });

  it("flags a shock as a large positive or negative z-score", () => {
    const calm = Array.from({ length: 30 }, (_, i) => (i % 2 === 0 ? 0.5 : -0.4));
    const crash = enrichRows(withRollingVolume(computeDailyReturns(
      (() => {
        const bars: DailyBar[] = [bar("2026-01-01", 100)];
        let close = 100;
        [...calm, -25].forEach((pct, i) => {
          close = close * (1 + pct / 100);
          bars.push(bar(new Date(Date.UTC(2026, 0, 2 + i)).toISOString().slice(0, 10), close));
        });
        return bars;
      })()
    )));
    const shock = crash[crash.length - 1];
    expect(shock.zScore).not.toBeNull();
    expect(shock.zScore!).toBeLessThan(-3);
    expect(Math.abs(shock.zScore!)).toBeGreaterThan(SIGMA_OUTLIER);
  });

  it("measures the move against the window that ends before it", () => {
    // If the shock were inside its own window it would inflate sigma and shrink z.
    const calm = Array.from({ length: 30 }, (_, i) => (i % 2 === 0 ? 0.5 : -0.4));
    const rows = enrichRows(withRollingVolume(computeDailyReturns(
      (() => {
        const bars: DailyBar[] = [bar("2026-01-01", 100)];
        let close = 100;
        [...calm, -25, -25].forEach((pct, i) => {
          close = close * (1 + pct / 100);
          bars.push(bar(new Date(Date.UTC(2026, 0, 2 + i)).toISOString().slice(0, 10), close));
        });
        return bars;
      })()
    )));
    const first = rows[rows.length - 2];
    const second = rows[rows.length - 1];
    // The second -25% sits in a window that now contains the first one, so its
    // z-score is far tamer despite being the same move.
    expect(Math.abs(first.zScore!)).toBeGreaterThan(Math.abs(second.zScore!));
  });

  it("handles an empty series", () => {
    expect(enrichRows([])).toEqual([]);
  });
});

describe("moveTone", () => {
  it("classifies by the displayed value", () => {
    expect(moveTone(1.2)).toBe("up");
    expect(moveTone(-1.2)).toBe("down");
    expect(moveTone(0)).toBe("flat");
    // Rounds to "-0.00%" on screen, so it must not render red.
    expect(moveTone(-0.001)).toBe("flat");
    expect(moveTone(0.004)).toBe("flat");
    expect(moveTone(0.006)).toBe("up");
  });
});

describe("emphasis tiers", () => {
  it("leaves ordinary sessions unemphasised", () => {
    expect(moveTier(1.4)).toBe(0);
    expect(rangeTier(6)).toBe(0);
    expect(volumeMultipleTier(1.3)).toBe(1);
    expect(sigmaTier(1.1)).toBe(0);
  });

  it("ramps move emphasis with magnitude, in either direction", () => {
    expect(moveTier(4)).toBe(1);
    expect(moveTier(-4)).toBe(1);
    expect(moveTier(9)).toBe(2);
    expect(moveTier(-24.47)).toBe(3); // today's UAMY session
  });

  it("ramps range and volume-multiple emphasis", () => {
    expect(rangeTier(12)).toBe(1);
    expect(rangeTier(20)).toBe(2);
    expect(rangeTier(45)).toBe(3);
    expect(volumeMultipleTier(2.5)).toBe(2);
    expect(volumeMultipleTier(4.72)).toBe(3);
    expect(volumeMultipleTier(9)).toBe(3);
  });

  it("puts the sigma step exactly on the 3-sigma line", () => {
    expect(sigmaTier(2.5)).toBe(1);
    expect(sigmaTier(SIGMA_OUTLIER)).toBe(1); // not past it yet
    expect(sigmaTier(3.01)).toBe(2);
    expect(sigmaTier(-3.01)).toBe(2);
    expect(sigmaTier(6)).toBe(3);
    expect(sigmaTier(null)).toBe(0);
  });

  it("flags a dollar-volume record only against its trailing window", () => {
    const values = Array.from({ length: 40 }, () => 100);
    values[35] = 500; // a genuine standout
    const tiers = dollarVolumeRecords(values, 10, 20);
    expect(tiers[35]).toBe(2);
    expect(tiers[34]).toBe(0);
  });

  it("does not flag the opening window, which has nothing to beat", () => {
    const values = Array.from({ length: 40 }, (_, i) => i + 1); // strictly rising
    const tiers = dollarVolumeRecords(values, 10, 20);
    // Every session is an all-time high here, but the first windows stay unflagged.
    expect(tiers.slice(0, 9).every((t) => t === 0)).toBe(true);
    expect(tiers[19]).toBe(2);
  });

  it("stops flagging once a bigger day sits inside the window", () => {
    const values = Array.from({ length: 40 }, () => 100);
    values[20] = 900;
    values[24] = 500; // large, but the 900 is still in the trailing window
    const tiers = dollarVolumeRecords(values, 10, 20);
    expect(tiers[20]).toBe(2);
    expect(tiers[24]).toBe(0);
  });

  it("re-bases after a step change instead of flagging every later session", () => {
    // The failure mode this replaced: a symbol whose dollar volume jumps an order
    // of magnitude and stays there. A percentile over all history paints the whole
    // post-jump tape; a trailing window flags the jump and then goes quiet.
    const values = [
      ...Array.from({ length: 300 }, () => 1_000_000),
      ...Array.from({ length: 300 }, () => 100_000_000),
    ];
    const tiers = dollarVolumeRecords(values);
    const postJump = tiers.slice(300);
    expect(postJump[0]).toBe(2); // the step itself is the record
    // Only a handful of the following 299 elevated sessions stay flagged.
    expect(postJump.slice(1).filter((t) => t > 0).length).toBeLessThan(15);
  });

  it("ignores zero-volume sessions", () => {
    const tiers = dollarVolumeRecords(new Array(40).fill(0), 10, 20);
    expect(tiers.every((t) => t === 0)).toBe(true);
  });

  it("handles an empty series", () => {
    expect(dollarVolumeRecords([])).toEqual([]);
  });

  it("colours only a meaningfully expanding or contracting tape", () => {
    expect(volumeTrend(1_000, 1_000)).toBe("flat");
    expect(volumeTrend(1_100, 1_000)).toBe("flat"); // inside the noise band
    expect(volumeTrend(1_500, 1_000)).toBe("up");
    expect(volumeTrend(700, 1_000)).toBe("down");
    expect(volumeTrend(0, 1_000)).toBe("flat");
    expect(volumeTrend(1_000, 0)).toBe("flat");
  });
});
