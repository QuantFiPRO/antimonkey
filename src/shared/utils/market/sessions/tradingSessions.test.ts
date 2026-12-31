import { describe, expect, it } from "vitest";
import { activeTradingSegment, buildSessionModel, chartSessionShades, isTradingDate, observationRuns, pricePathRuns, sessionFractionAt, sessionTimeAt, sessionSchedule, shadedSessionRanges, tradingDateKey, tradingSegment } from "./tradingSessions";
import { appendFreshQuote } from "../../chart/axis/price/chartPriceStyle";
import { emptyChartSnapshot, mergeChartSnapshots, selectChartWindow } from "../../chart/series/chartSeries";
import { parseYahooBars } from "./prices/yahooMarket";
const time = Date.parse;
const points = (...times: string[]) => times.map(x => ({ x: time(x), y: 8 }));
describe("observed extended sessions in ET", () => {
  it("extends only the Gradient path across sparse sessions, midnight and the evening boundary without inserting data", () => {
    const data = points("2026-10-14T04:00Z", "2026-10-14T07:59Z", "2026-10-14T08:02Z", "2026-10-14T13:30Z", "2026-10-14T19:59Z", "2026-10-14T20:01Z", "2026-10-14T23:59Z", "2026-10-15T00:01Z", "2026-10-15T05:00Z");
    const original = structuredClone(data);
    const gradient = pricePathRuns(data, 60_000, true);
    expect(gradient.every(run => run.fill)).toBe(true);
    for (let i = 1; i < data.length; i++) expect(gradient.some(run => run.from <= i - 1 && run.to >= i)).toBe(true);
    expect(data).toEqual(original);
    expect(pricePathRuns(data).some(run => !run.fill)).toBe(true);
    expect(pricePathRuns(points("2026-10-14T19:59Z", "2026-10-15T13:30Z"), 60_000, true).map(run => [run.from, run.to])).toEqual([[0, 0], [1, 1]]);
  });
  it("keeps the completed sessions shaded through overnight, on both sides of DST", () => {
    for (const [date, cutoff] of [["2026-10-14", "2026-10-15T00:00Z"], ["2026-11-04", "2026-11-05T01:00Z"]]) {
      const schedule = sessionSchedule(date);
      const data = [{ x: schedule.pre }, { x: schedule.open }, { x: schedule.close + 60_000 }];
      const at = time(cutoff);
      const closed = buildSessionModel(data, at)!;
      expect(shadedSessionRanges(closed)).toEqual([{ from: 0, to: 1, featherFrom: false, featherTo: false }]);
      const expected = [{ from: 0, to: sessionFractionAt(closed, schedule.close), featherFrom: false, featherTo: true }];
      expect(chartSessionShades(closed, at - 1)).toEqual(expected);
      expect(chartSessionShades(closed, at)).toEqual(expected);
      expect(chartSessionShades(closed, at + 5 * 3_600_000)).toEqual(expected);
      const after = buildSessionModel(data, schedule.close + 600_000)!;
      expect(chartSessionShades(after, at)).toEqual(shadedSessionRanges(after)); // partial shade is unrelated
    }
  });
  it("classifies open/close boundaries on both sides of DST", () => {
    for (const [key, pre, open, close] of [["2026-03-06", "09:00", "14:30", "21:00"], ["2026-03-09", "08:00", "13:30", "20:00"], ["2026-11-02", "09:00", "14:30", "21:00"]]) {
      expect(tradingSegment(time(`${key}T${pre}Z`))).toBe("premarket");
      expect(tradingSegment(time(`${key}T${open}Z`))).toBe("regular");
      expect(tradingSegment(time(`${key}T${close}Z`))).toBe("afterhours");
      expect(sessionSchedule(key).open).toBe(time(`${key}T${open}Z`));
    }
  });
  it("respects holidays, weekends and equity half-day closes without assuming all Fridays close early", () => {
    for (const key of ["2026-07-03", "2026-11-26", "2027-03-26", "2027-06-18", "2026-10-10"]) expect(isTradingDate(key)).toBe(false);
    expect(sessionSchedule("2026-11-27").close).toBe(time("2026-11-27T18:00Z"));
    expect(sessionSchedule("2026-12-24").close).toBe(time("2026-12-24T18:00Z"));
    expect(sessionSchedule("2026-07-02").close).toBe(time("2026-07-02T20:00Z"));
    expect(tradingSegment(time("2026-11-27T18:00Z"))).toBe("afterhours");
  });
  it("does not enlarge a regular-only snapshot or claim overnight availability", () => {
    const model = buildSessionModel(points("2026-10-14T13:30Z", "2026-10-14T19:59Z"), time("2026-10-14T18:00Z"))!;
    expect(model.start).toBe(time("2026-10-14T13:30Z")); expect(model.end).toBe(time("2026-10-14T20:00Z"));
    expect(model.spans.some(s => s.segment === "overnight")).toBe(false);
    expect(activeTradingSegment(time("2026-10-14T02:00Z"))).toBeNull();
  });
  it("expands for real pre/post observations and updates which segment is emphasized", () => {
    const data = points("2026-10-14T08:01Z", "2026-10-14T13:31Z", "2026-10-14T21:20Z");
    for (const [now, segment] of [["2026-10-14T12:00Z", "premarket"], ["2026-10-14T18:00Z", "regular"], ["2026-10-14T22:00Z", "afterhours"]]) {
      const model = buildSessionModel(data, time(now))!;
      expect(model.start).toBe(time("2026-10-14T08:00Z")); expect(model.end).toBe(time("2026-10-15T00:00Z"));
      // Premarket is several contiguous spans (its density windows); the emphasized *segment* is still one.
      expect([...new Set(model.spans.filter(s => s.active).map(s => s.segment))]).toEqual([segment]);
    }
  });
  it("keeps authentic overnight observations together through midnight and Sunday/Monday", () => {
    const data = points("2026-10-12T00:30Z", "2026-10-12T05:00Z", "2026-10-12T13:30Z");
    expect(data.map(p => tradingDateKey(p.x))).toEqual(["2026-10-12", "2026-10-12", "2026-10-12"]);
    expect(activeTradingSegment(time("2026-10-12T00:30Z"), true)).toBe("overnight");
    expect(activeTradingSegment(time("2026-10-12T05:00Z"), true)).toBe("overnight");
    expect(activeTradingSegment(time("2026-10-10T01:00Z"), true)).toBeNull();
    expect(activeTradingSegment(time("2026-10-11T05:00Z"), true)).toBeNull();
  });
  it("keeps observation runs disjoint across absent minutes and session boundaries", () => {
    const data = points("2026-10-14T13:28Z", "2026-10-14T13:29Z", "2026-10-14T13:30Z", "2026-10-14T13:35Z");
    expect(observationRuns(data).map(run => [run.from, run.to])).toEqual([[0, 1], [2, 2], [3, 3]]);
  });
  it("connects sparse sourced premarket vertices without filling regular/overnight gaps or creating observations", () => {
    const data = points("2026-10-14T05:00Z", "2026-10-14T06:30Z", "2026-10-14T08:02Z", "2026-10-14T12:58Z", "2026-10-14T13:30Z", "2026-10-14T13:35Z");
    const original = data.map(p => ({ ...p }));
    expect(observationRuns(data, 60_000, true).map(run => [run.from, run.to])).toEqual([[0, 0], [1, 1], [2, 3], [4, 4], [5, 5]]);
    expect(data).toEqual(original);
  });
  it("bridges the last premarket vertex to the first regular vertex and keeps extended segments unfilled", () => {
    const data = points("2026-10-14T05:00Z", "2026-10-14T05:01Z", "2026-10-14T08:02Z", "2026-10-14T13:18Z", "2026-10-14T13:30Z", "2026-10-14T13:31Z", "2026-10-14T20:01Z", "2026-10-14T20:02Z", "2026-10-14T20:40Z");
    const runs = pricePathRuns(data);
    expect(runs.map(run => [run.from, run.to, run.fill])).toEqual([[0, 1, false], [2, 4, true], [4, 5, true], [6, 7, false], [8, 8, false]]);
    expect(observationRuns(data, 60_000, true)[1].to).toBe(3); // candle/Volume observations remain disjoint
  });
  it("connects sourced regular prices across missing minutes without changing observations or joining different trading dates", () => {
    const data = points("2026-10-14T13:29Z", "2026-10-14T13:30Z", "2026-10-14T13:31Z", "2026-10-14T13:33Z", "2026-10-14T13:38Z", "2026-10-14T20:01Z", "2026-10-14T20:08Z", "2026-10-15T13:30Z", "2026-10-15T13:35Z");
    const original = data.map(p => ({ ...p }));
    expect(pricePathRuns(data).map(run => [run.from, run.to, run.fill])).toEqual([
      [0, 1, true], [1, 4, true], [5, 5, false], [6, 6, false], [7, 8, true],
    ]);
    expect(observationRuns(data).map(run => [run.from, run.to])).toEqual([[0, 0], [1, 2], [3, 3], [4, 4], [5, 5], [6, 6], [7, 7], [8, 8]]);
    expect(data).toEqual(original);
    const separateDays = points("2026-10-14T19:59Z", "2026-10-15T13:30Z");
    expect(pricePathRuns(separateDays).map(run => [run.from, run.to])).toEqual([[0, 0], [1, 1]]);
  });
  it("allocates 15% to premarket with reversible timestamps across DST, half days and sourced post/overnight sessions", () => {
    for (const key of ["2026-03-06", "2026-03-09", "2026-11-27"]) {
      const schedule = sessionSchedule(key);
      for (const extended of [[], [{ x: schedule.post - 60_000 }], [{ x: schedule.pre - 2 * 60_000 }, { x: schedule.post - 60_000 }]]) {
        const data = [...extended.filter(p => p.x < schedule.pre), { x: schedule.pre + 120_000 }, { x: schedule.open }, { x: schedule.close - 60_000 }, ...extended.filter(p => p.x > schedule.close)];
        const model = buildSessionModel(data, schedule.open)!;
        const pre = model.spans.filter(s => s.segment === "premarket");
        const preWidth = pre.at(-1)!.fractionEnd - pre[0].fractionStart;
        const post = model.spans.find(s => s.segment === "afterhours");
        if (post) expect((post.fractionEnd - post.fractionStart) / preWidth).toBeCloseTo(0.675);
        else expect(preWidth).toBeCloseTo(0.15);
        expect(pre[0].start).toBe(schedule.pre); expect(pre.at(-1)!.end).toBe(schedule.open);
        const regular = model.spans.find(s => s.segment === "regular")!;
        expect(regular.fractionEnd - regular.fractionStart).toBeGreaterThan(0.5);
        if (post) expect(regular.fractionEnd - regular.fractionStart).toBeCloseTo(0.85 / (extended.length > 1 ? 1.41 : 1.25));
        expect(model.spans.at(-1)!.fractionEnd).toBe(1);
        for (const p of data) expect(sessionTimeAt(model, sessionFractionAt(model, p.x))).toBeCloseTo(p.x, 3);
        for (const fraction of [-0.02, 0, 0.075, 0.15, 0.7, 1, 1.02]) expect(sessionFractionAt(model, sessionTimeAt(model, fraction))).toBeCloseTo(fraction);
      }
    }
  });
  it("squeezes the sparse 4-6 AM stretch hardest and gives 6-8 and 8-open progressively more, in chronological order", () => {
    const { pre, open } = sessionSchedule("2026-10-14"), hour = 3_600_000;
    for (const data of [[{ x: pre + 60_000 }, { x: open }], [{ x: pre + 5 * hour }, { x: open }]]) {
      const model = buildSessionModel(data, open)!;
      const at = (hours: number) => sessionFractionAt(model, pre + hours * hour);
      const early = at(2) - at(0), middle = at(4) - at(2), late = sessionFractionAt(model, open) - at(4);
      expect(early + middle + late).toBeCloseTo(0.15);
      // Clock shares are 120 / 120 / 90 minutes; width per minute must rise from window to window.
      const perMinute = [early / 120, middle / 120, late / 90];
      expect(perMinute[0]).toBeLessThan(perMinute[1] * 0.5);
      expect(perMinute[1]).toBeLessThan(perMinute[2]);
      expect(early).toBeLessThan(0.15 * 120 / 330 / 2);
      // Strictly increasing through every window edge: only the density changes, never the order.
      const edges = [0, 1, 2, 3, 4, 5, 5.5].map(at);
      expect(edges.every((value, i) => i === 0 || value > edges[i - 1])).toBe(true);
    }
  });
  it("shades completed sessions as merged ranges and feathers only the edges that meet the live session", () => {
    const { pre, open, close } = sessionSchedule("2026-10-14");
    // Only what has been observed by "now" exists in the session, as in a live chart.
    const model = (now: number) => buildSessionModel([{ x: pre + 60_000 }, { x: open + 60_000 }, { x: close + 60_000 }].filter(p => p.x <= now), now)!;
    // Live premarket: nothing is complete yet.
    expect(shadedSessionRanges(model(pre + 3_600_000))).toEqual([]);
    // Live regular: premarket is dimmed as one range, softened only where it meets the open.
    const regular = model(open + 3_600_000);
    expect(shadedSessionRanges(regular)).toEqual([{ from: 0, to: sessionFractionAt(regular, open), featherFrom: false, featherTo: true }]);
    // Live after-hours: premarket and regular are one range (no hairline at the open), softened only at the close.
    const after = model(close + 600_000);
    expect(shadedSessionRanges(after)).toEqual([{ from: 0, to: sessionFractionAt(after, close), featherFrom: false, featherTo: true }]);
    // A completed session between two live-or-unshaded neighbours is softened on both sides.
    const middle = { ...after, spans: after.spans.map(s => ({ ...s, active: s.segment !== "regular", observed: true })) };
    const [only] = shadedSessionRanges(middle);
    expect(only).toMatchObject({ featherFrom: true, featherTo: true });
  });
  it("keeps fixed segment allocations through intraday progression without changing regular-only geometry", () => {
    const schedule = sessionSchedule("2026-10-14");
    for (const latest of [schedule.pre + 60_000, schedule.open + 60_000, schedule.close - 60_000]) {
      const model = buildSessionModel([{ x: schedule.pre }, { x: latest }], latest)!;
      expect(sessionFractionAt(model, schedule.open)).toBeCloseTo(0.15);
      expect(sessionFractionAt(model, schedule.close)).toBe(1);
    }
    const regular = buildSessionModel([{ x: schedule.open }, { x: schedule.close - 60_000 }], schedule.open)!;
    expect(sessionFractionAt(regular, schedule.open)).toBe(0);
    expect(sessionFractionAt(regular, (schedule.open + schedule.close) / 2)).toBe(0.5);
  });
  it("never overwrites regular close with an undated, future, stale or after-hours quote", () => {
    const data = points("2026-10-14T19:58Z", "2026-10-14T19:59Z"), now = time("2026-10-14T21:00Z");
    for (const quote of [{ price: 9 }, { price: 9, timestamp: now + 1 }, { price: 9, timestamp: time("2026-10-14T19:59:30Z") }, { price: 9, timestamp: now }]) expect(appendFreshQuote(data, quote, now)).toBe(data);
    const fresh = appendFreshQuote(data, { price: 9, timestamp: time("2026-10-14T19:59:30Z") }, time("2026-10-14T19:59:45Z"));
    expect(fresh[2]).toEqual({ x: time("2026-10-14T19:59:30Z"), y: 9 }); expect(fresh[1]).toEqual(data[1]);
  });
  it("retains genuine current-day quote extension on historical ranges while isolating 1D sessions", () => {
    const data = points("2026-10-09T13:30Z", "2026-10-12T19:59Z"), now = time("2026-10-13T15:00Z");
    const quote = { price: 9, timestamp: now - 10_000 };
    expect(appendFreshQuote(data, quote, now)).toBe(data);
    expect(appendFreshQuote(data, quote, now, false)[2]).toEqual({ x: now - 10_000, y: 9 });
  });
  it("skips null upstream closes and replaces old forward-filled caches only for refreshed source sessions", () => {
    const stamps = [time("2026-10-14T08:00Z"), time("2026-10-14T08:01Z"), time("2026-10-14T13:30Z")];
    const parsed = parseYahooBars({ chart: { result: [{ meta: { dataGranularity: "1m" }, timestamp: stamps.map(t => t / 1000), indicators: { quote: [{ close: [8, null, 9] }] } }] } }, "1m");
    expect(parsed.map(b => b.time)).toEqual([stamps[0], stamps[2]]);
    const old = emptyChartSnapshot("UAMY", 1), next = emptyChartSnapshot("UAMY", 2);
    old.tiers["1m"] = stamps.map(t => ({ time: t, open: 8, high: 8, low: 8, close: 8, volume: 0 }));
    next.tiers["1m"] = parsed; next.observedOneMinuteSessions = ["2026-10-14"];
    const merged = mergeChartSnapshots(old, next);
    expect(merged.tiers["1m"]).toEqual(parsed);
    expect(selectChartWindow(merged, "1D", stamps[2]).bars).toEqual(parsed);
  });
});
