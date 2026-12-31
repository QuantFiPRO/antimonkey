import { describe, expect, it } from "vitest";
import {
  buildMarketCoordinates,
  captureTransitionLayers,
  domainOf,
  easeRangeCrossFade,
  easeRangeTransition,
  fullMarketSessionDomain,
  interpolateDomain,
  marketCoordinateAt,
} from "./chartTransition";

describe("chart range transitions", () => {
  it("collapses closed-market gaps into trading-session units", () => {
    const points = [
      { x: Date.parse("2026-09-18T13:30:00Z"), y: 10 },
      { x: Date.parse("2026-09-18T20:00:00Z"), y: 11 },
      { x: Date.parse("2026-09-21T13:30:00Z"), y: 12 },
    ];

    expect(buildMarketCoordinates(points).map((point) => point.marketX)).toEqual([0, 1, 1]);
  });

  it("ends an exchange half day at its 1 PM close instead of leaving an empty bridge", () => {
    // Thanksgiving Friday 2026: Thursday closed, Friday closes at 1 PM ET.
    const points = buildMarketCoordinates([
      { x: Date.parse("2026-11-25T20:55:00Z"), y: 2.3 },
      { x: Date.parse("2026-11-27T14:30:00Z"), y: 2.25 },
      { x: Date.parse("2026-11-27T16:45:00Z"), y: 2.24 },
      { x: Date.parse("2026-11-27T18:00:00Z"), y: 2.24 },
      { x: Date.parse("2026-11-30T14:30:00Z"), y: 2.1 },
    ]);
    expect(points.map((point) => point.sessionKey)).toEqual(["2026-11-25", "2026-11-27", "2026-11-27", "2026-11-27", "2026-11-30"]);
    expect(points[1].marketX).toBe(1);
    expect(points[2].marketX).toBeCloseTo(1 + 135 / 210);
    expect(points[3].marketX).toBe(2);
    expect(points[4].marketX).toBe(2);
    expect(marketCoordinateAt(points, Date.parse("2026-11-27T17:30:00Z"))).toBeCloseTo(1 + 180 / 210);
  });

  it("keeps full sessions on the 4 PM close, including Fridays outside Thanksgiving week", () => {
    const points = buildMarketCoordinates([
      { x: Date.parse("2026-11-20T18:00:00Z"), y: 1 },
      { x: Date.parse("2026-11-20T21:00:00Z"), y: 1 },
    ]);
    expect(points[0].marketX).toBeCloseTo(210 / 390);
    expect(points[1].marketX).toBe(1);
  });

  it("uses one stable session coordinate across resolution changes", () => {
    const previous = [
      { x: Date.parse("2026-09-21T13:30:00Z"), y: 12 },
      { x: Date.parse("2026-09-21T20:00:00Z"), y: 13 },
    ];
    const target = [
      { x: Date.parse("2026-09-18T13:30:00Z"), y: 10 },
      { x: Date.parse("2026-09-18T20:00:00Z"), y: 11 },
      { x: Date.parse("2026-09-21T13:30:00Z"), y: 12 },
      { x: Date.parse("2026-09-21T20:00:00Z"), y: 13 },
    ];

    const union = buildMarketCoordinates([...previous, ...target]);

    expect(union.slice(0, previous.length).map((point) => point.marketX)).toEqual([1, 2]);
    expect(union.slice(previous.length).map((point) => point.marketX)).toEqual([0, 1, 1, 2]);
  });

  it("maps overlays by represented sessions without advancing through closures", () => {
    const marketPoints = buildMarketCoordinates([
      { x: Date.parse("2026-09-18T14:30:00Z"), y: 10 },
      { x: Date.parse("2026-09-18T19:30:00Z"), y: 11 },
      { x: Date.parse("2026-09-21T14:30:00Z"), y: 12 },
      { x: Date.parse("2026-09-21T19:30:00Z"), y: 13 },
    ]);

    expect(marketCoordinateAt(marketPoints, Date.parse("2026-09-18T20:00:00Z"))).toBe(1);
    expect(marketCoordinateAt(marketPoints, Date.parse("2026-09-19T16:00:00Z"))).toBe(1);
    expect(marketCoordinateAt(marketPoints, Date.parse("2026-09-21T13:30:00Z"))).toBe(1);
    expect(marketCoordinateAt(marketPoints, Date.parse("2026-09-18T16:00:00Z")))
      .toBeCloseTo(150 / 390);
  });

  it("does not allocate a session unit to weekend points", () => {
    const points = [
      { x: Date.parse("2026-09-18T13:30:00Z"), y: 10 },
      { x: Date.parse("2026-09-18T20:00:00Z"), y: 11 },
      { x: Date.parse("2026-09-19T16:00:00Z"), y: 11 },
      { x: Date.parse("2026-09-21T13:30:00Z"), y: 12 },
    ];

    expect(buildMarketCoordinates(points).map((point) => point.marketX)).toEqual([0, 1, 1, 1]);
  });

  it("keeps uncached weekend overlay timestamps on the collapsed boundary", () => {
    const points = buildMarketCoordinates([
      { x: Date.parse("2026-09-18T20:00:00Z"), y: 11 },
      { x: Date.parse("2026-09-19T16:00:00Z"), y: 11 },
      { x: Date.parse("2026-09-21T13:30:00Z"), y: 12 },
    ]);

    expect(marketCoordinateAt(points, Date.parse("2026-09-19T18:00:00Z"))).toBe(1);
  });

  it("derives the numeric extent of market points", () => {
    expect(domainOf([
      { x: 1, y: 12, marketX: 4, sessionKey: "2026-09-18", sessionFraction: 0, weekend: false },
      { x: 2, y: 8, marketX: 5, sessionKey: "2026-09-21", sessionFraction: 0, weekend: false },
      { x: 3, y: 13, marketX: 4.5, sessionKey: "2026-09-18", sessionFraction: 0.5, weekend: false },
    ])).toEqual({ xMin: 4, xMax: 5, yMin: 8, yMax: 13 });
  });

  it("frames a partial intraday series on the full 09:30–16:00 ET session", () => {
    const points = buildMarketCoordinates([
      { x: Date.parse("2026-09-18T14:00:00Z"), y: 10 },
      { x: Date.parse("2026-09-18T15:00:00Z"), y: 12 },
    ]);

    expect(fullMarketSessionDomain(points)).toEqual({
      xMin: 0,
      xMax: 1,
      yMin: 10,
      yMax: 12,
    });
  });

  it("interpolates expansion so the old domain compresses to the right", () => {
    const from = { xMin: 4, xMax: 5, yMin: 10, yMax: 12 };
    const to = { xMin: 0, xMax: 5, yMin: 8, yMax: 13 };

    expect(interpolateDomain(from, to, 0)).toEqual(from);
    expect(interpolateDomain(from, to, 1)).toEqual(to);
    expect(interpolateDomain(from, to, 0.5)).toEqual({
      xMin: 2,
      xMax: 5,
      yMin: 9,
      yMax: 12.5,
    });
  });

  it("uses a clamped monotonic easing curve", () => {
    expect(easeRangeTransition(-1)).toBe(0);
    expect(easeRangeTransition(0)).toBe(0);
    expect(easeRangeTransition(1)).toBe(1);
    expect(easeRangeTransition(2)).toBe(1);
    expect(easeRangeTransition(0.75)).toBeGreaterThan(easeRangeTransition(0.5));
  });

  it("hands red/green layer opacity over symmetrically, at rest at both ends", () => {
    expect(easeRangeCrossFade(-1)).toBe(0);
    expect(easeRangeCrossFade(0)).toBe(0);
    expect(easeRangeCrossFade(0.5)).toBe(0.5);
    expect(easeRangeCrossFade(1)).toBe(1);
    expect(easeRangeCrossFade(2)).toBe(1);
    const samples = Array.from({ length: 101 }, (_, i) => easeRangeCrossFade(i / 100));
    for (let i = 1; i < samples.length; i++) {
      expect(samples[i]).toBeGreaterThanOrEqual(samples[i - 1]);
      // Never more than ~1.5x the linear rate: no frame where a colour jumps in.
      expect(samples[i] - samples[i - 1]).toBeLessThanOrEqual(0.0151);
      // Outgoing and incoming opacity mirror each other.
      expect(samples[i] + samples[100 - i]).toBeCloseTo(1, 10);
    }
    // The old ease-out fade put >25% of the new colour on screen in the first tenth.
    expect(easeRangeCrossFade(0.1)).toBeLessThan(0.05);
    expect(easeRangeTransition(0.1)).toBeGreaterThan(0.25);
  });

  it("captures the currently rendered blend when a transition is retargeted", () => {
    const firstCapture = captureTransitionLayers(
      [{ value: "previous", opacity: 1 }],
      "target",
      0.4,
    );
    expect(firstCapture).toEqual([
      { value: "previous", opacity: 0.6 },
      { value: "target", opacity: 0.4 },
    ]);

    const secondCapture = captureTransitionLayers(firstCapture, "rapid-target", 0.25);
    expect(secondCapture.map((layer) => layer.value)).toEqual([
      "previous",
      "target",
      "rapid-target",
    ]);
    expect(secondCapture[0].opacity).toBeCloseTo(0.45);
    expect(secondCapture[1].opacity).toBeCloseTo(0.3);
    expect(secondCapture[2].opacity).toBeCloseTo(0.25);
    expect(secondCapture.reduce((sum, layer) => sum + layer.opacity, 0)).toBeCloseTo(1);
  });
});
