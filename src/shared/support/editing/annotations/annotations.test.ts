import { frame,drawing, epoch, samples } from "./tools/annotationTestFixtures";
import { describe,expect,it } from "vitest";
import { buildMarketCoordinates,domainOf,interpolateDomain,marketCoordinateAt } from "../../../utils/chart/display/render/transition/chartTransition";
import {
CoordinateBridge,
coordinateFrame,
constrainPoint,
indexTimeMapping,
inside,
linearTimeMapping,
marketTimeMapping,
sessionOpen,
} from "./geometry/coordinates";
import { transformDrawing } from "./tools/interaction";
import { PRIMITIVES,translateDrawing } from "./geometry/primitives";
import { type Primitive } from "./geometry/types";
import { buildSessionModel,sessionFractionAt,sessionTimeAt } from "../../../utils/market/sessions/tradingSessions";


describe("extended session drawing coordinates", () => {
  it("keeps compressed session drawings aligned and reversible in a union transition domain", () => {
    const data = [{ x: epoch("2026-10-14T08:02Z"), y: 8 }, { x: epoch("2026-10-14T13:30Z"), y: 9 }, { x: epoch("2026-10-14T21:30Z"), y: 9.2 }];
    const model = buildSessionModel(data, data[2].x)!;
    const points = buildMarketCoordinates([{ x: epoch("2026-10-13T13:30Z"), y: 8 }, ...data]);
    const mapping = marketTimeMapping(points, new Map([[model.key, { open: model.start, close: model.end,
      fraction: { toDomain: time => sessionFractionAt(model, time), fromDomain: fraction => sessionTimeAt(model, fraction) } }]]));
    expect(mapping.toDomain(data[1].x)).toBeCloseTo(1 + sessionFractionAt(model, data[1].x));
    for (const time of [model.start, ...data.map(p => p.x), model.end]) expect(mapping.fromDomain(mapping.toDomain(time))).toBeCloseTo(time, 3);
    expect(mapping.toDomain(points[0].x)).toBe(0);
  });
  it("round-trips pre/post timestamps in transition frames while keeping normal market mapping intact", () => {
    const start = epoch("2026-10-14T08:00Z"), end = epoch("2026-10-15T00:00Z");
    const points = buildMarketCoordinates([{ x: epoch("2026-10-14T13:30Z"), y: 8 }, { x: epoch("2026-10-14T19:59Z"), y: 9 }]);
    const mapping = marketTimeMapping(points, new Map([["2026-10-14", { open: start, close: end }]]));
    for (const time of [start, epoch("2026-10-14T13:30Z"), epoch("2026-10-14T21:30Z"), end]) expect(mapping.fromDomain(mapping.toDomain(time))).toBe(time);
    expect(marketTimeMapping(points).toDomain(points[0].x)).toBe(0);
    expect(mapping.toDomain(points[0].x)).toBeGreaterThan(0);
  });
});





describe("annotation chart coordinates", () => {
  it("does not notify drawing subscribers for identical chart hover frames", () => {
    const bridge = new CoordinateBridge(); let calls = 0;
    const unsubscribe = bridge.subscribe(() => { calls++; });
    bridge.publish(frame); bridge.publish({ ...frame });
    expect(calls).toBe(1);
    bridge.publish({ ...frame, key: "new-domain" }); expect(calls).toBe(2);
    unsubscribe(); bridge.publish({ ...frame, key: "third-domain" }); expect(calls).toBe(2);
  });
  it("roundtrips a pointer between bars without snapping to whole minutes", () => {
    const point = { x: 273.217, y: 196.426 };
    const anchor = frame.unproject(point), projected = frame.project(anchor);
    expect(projected.x).toBeCloseTo(point.x, 4); expect(projected.y).toBeCloseTo(point.y, 8);
  });
  it("uses the existing market coordinates for every represented chart point", () => {
    const mapping = marketTimeMapping(samples);
    for (const p of samples) expect(mapping.toDomain(p.x)).toBeCloseTo(marketCoordinateAt(samples, p.x), 10);
  });
  it("inverts Friday and Monday independently, never into a closed weekend", () => {
    const mapping = marketTimeMapping(samples);
    expect(mapping.fromDomain(0.5)).toBe(epoch("2026-09-18T16:45:00Z"));
    expect(mapping.fromDomain(1.5)).toBe(epoch("2026-09-21T16:45:00Z"));
    expect(mapping.fromDomain(2)).toBe(epoch("2026-09-21T20:00:00Z"));
  });
  it("resolves both sides of the New York daylight saving boundary", () => {
    expect(sessionOpen("2026-03-06")).toBe(epoch("2026-03-06T14:30:00Z"));
    expect(sessionOpen("2026-03-09")).toBe(epoch("2026-03-09T13:30:00Z"));
  });
  it("does not pin old and future annotations to the edges of a shorter range", () => {
    const mapping = marketTimeMapping(samples);
    expect(mapping.toDomain(epoch("2026-09-10T16:00:00Z"))).toBeLessThan(-4);
    expect(mapping.toDomain(epoch("2026-09-25T16:00:00Z"))).toBeGreaterThan(4);
  });
  it("collapses missing holiday sessions consistently with the price series", () => {
    const data = buildMarketCoordinates([{ x: epoch("2026-07-02T16:00:00Z"), y: 10 }, { x: epoch("2026-07-06T16:00:00Z"), y: 12 }]);
    const mapping = marketTimeMapping(data);
    expect(mapping.toDomain(epoch("2026-07-03T16:00:00Z"))).toBe(1);
    expect(mapping.fromDomain(1.5)).toBe(epoch("2026-07-06T16:45:00Z"));
  });
  it("maps a half-day session onto the same unit width as the price series", () => {
    const data = buildMarketCoordinates([{ x: epoch("2026-11-27T14:30:00Z"), y: 2.25 }, { x: epoch("2026-11-27T18:00:00Z"), y: 2.24 },
      { x: epoch("2026-11-30T14:30:00Z"), y: 2.1 }]);
    const mapping = marketTimeMapping(data);
    expect(mapping.toDomain(epoch("2026-11-27T16:15:00Z"))).toBeCloseTo(0.5);
    expect(mapping.fromDomain(0.5)).toBe(epoch("2026-11-27T16:15:00Z"));
    expect(mapping.toDomain(epoch("2026-11-30T14:30:00Z"))).toBe(1);
  });
  it("preserves the same timestamp anchor when changing timeframe and resolution", () => {
    const small = marketTimeMapping(buildMarketCoordinates(samples.slice(2)));
    const anchor = { time: epoch("2026-09-21T17:00:25Z"), price: 15 };
    const oneDay = coordinateFrame(1000, 500, frame.plot, { xMin: 0, xMax: 1, yMin: 8, yMax: 20 }, small, false);
    expect(oneDay.unproject(oneDay.project(anchor)).time).toBeCloseTo(anchor.time, 2);
    expect(frame.project(anchor).x).toBeGreaterThan(oneDay.project(anchor).x);
  });
  it("uses the animated union-domain transform and the same log-price interpolation", () => {
    const to = domainOf(samples), from = { xMin: 1, xMax: 2, yMin: 14, yMax: 16 };
    const domain = interpolateDomain(from, to, 0.4);
    const f = coordinateFrame(1000, 500, frame.plot, domain, marketTimeMapping(samples), true);
    const anchor = { time: epoch("2026-09-21T16:45:00Z"), price: 15 };
    const projected = f.project(anchor);
    expect(projected.x).toBeCloseTo(48 + (1.5 - domain.xMin) / (domain.xMax - domain.xMin) * 900);
    expect(f.unproject(projected).price).toBeCloseTo(15, 9);
  });
  it("responds to zoomed/panned domains and resized indicator panes without changing data", () => {
    const anchor = { time: epoch("2026-09-21T16:45:00Z"), price: 15 };
    for (const plot of [frame.plot, { x: 48, y: 12, width: 420, height: 160 }]) {
      const f = coordinateFrame(520, 250, plot, { xMin: 1, xMax: 2, yMin: 12, yMax: 18 }, marketTimeMapping(samples), false);
      const p = f.project(anchor);
      expect(p.x).toBeCloseTo(plot.x + plot.width / 2); expect(p.y).toBeCloseTo(plot.y + plot.height / 2);
      expect(f.unproject(p)).toEqual(anchor);
    }
  });
  it("supports fractional index and wall-clock chart adapters", () => {
    const index = indexTimeMapping([{ x: 100 }, { x: 200 }, { x: 500 }]);
    for (const time of [50, 100, 170, 350, 500, 600]) expect(index.fromDomain(index.toDomain(time))).toBeCloseTo(time);
    expect(linearTimeMapping().fromDomain(1000)).toBe(1000);
  });
  it("keeps constraints and hit bounds in the price pane", () => {
    expect(constrainPoint({ x: 0, y: 0 }, { x: 100, y: 5 }, false).y).toBe(0);
    expect(constrainPoint({ x: 0, y: 0 }, { x: -100, y: 30 }, true)).toEqual({ x: -100, y: 100 });
    expect(inside({ x: 300, y: 450 }, frame.plot)).toBe(false);
  });
});

describe("drawing geometry", () => {
  it("reprojects the grab anchor when the header changes plot size during a drag", () => {
    const d = drawing("curve"), grab = frame.unproject({ x: 180, y: 150 });
    const resized = coordinateFrame(1000, 500, { ...frame.plot, height: 340 }, { xMin: 0, xMax: 2, yMin: 8, yMax: 20 }, marketTimeMapping(samples), false);
    const point = resized.project(grab);
    const moved = transformDrawing(d, grab, { x: point.x + 30, y: point.y + 15 }, null, resized);
    d.points.forEach((anchor, i) => {
      expect(resized.project(moved.points[i]).x - resized.project(anchor).x).toBeCloseTo(30, 4);
      expect(resized.project(moved.points[i]).y - resized.project(anchor).y).toBeCloseTo(15, 8);
    });
  });
  it("resizes an endpoint against the newest chart frame", () => {
    const d = drawing(), resized = coordinateFrame(500, 250, { x: 48, y: 12, width: 400, height: 180 }, { xMin: 0, xMax: 2, yMin: 8, yMax: 20 }, marketTimeMapping(samples), false);
    const moved = transformDrawing(d, d.points[0], { x: 120, y: 140 }, "0", resized);
    expect(resized.project(moved.points[0]).x).toBeCloseTo(120, 4);
    expect(resized.project(moved.points[0]).y).toBeCloseTo(140, 8);
    expect(moved.points[1]).toEqual(d.points[1]);
  });
  it.each(["line", "curve", "rectangle", "ellipse", "spotlight", "horizontal", "text"] as Primitive[])("provides finite geometry for %s", kind => {
    const g = PRIMITIVES[kind].geometry(drawing(kind), frame);
    expect(g.path).not.toMatch(/NaN|Infinity|undefined/);
    expect(g.bounds.width).toBeGreaterThanOrEqual(0);
  });
  it("translates every curve point equally in log and compressed market space", () => {
    const f = coordinateFrame(1000, 500, frame.plot, { xMin: 0, xMax: 2, yMin: 1, yMax: 100 }, marketTimeMapping(samples), true);
    const d = drawing("curve"), moved = translateDrawing(d, 380, 30, f);
    d.points.forEach((a, i) => {
      const before = f.project(a), after = f.project(moved.points[i]);
      expect(after.x - before.x).toBeCloseTo(380, 4); expect(after.y - before.y).toBeCloseTo(30, 8);
    });
  });
  it("edits an endpoint without moving the other endpoints/control point", () => {
    const d = drawing("curve"), changed = PRIMITIVES.curve.resize(d, "0", { x: 200, y: 70 }, frame);
    expect(changed.points[1]).toEqual(d.points[1]); expect(changed.points[2]).toEqual(d.points[2]);
    expect(frame.project(changed.points[0]).x).toBeCloseTo(200, 4);
  });
  it("bends a quadratic curve independently of its endpoints", () => {
    const d = drawing("curve"), changed = PRIMITIVES.curve.resize(d, "2", { x: 250, y: 40 }, frame);
    expect(changed.points.slice(0, 2)).toEqual(d.points.slice(0, 2));
    expect(PRIMITIVES.curve.geometry(changed, frame).path).not.toBe(PRIMITIVES.curve.geometry(d, frame).path);
  });
  it.each(["rectangle", "ellipse", "spotlight"] as Primitive[])("supports corners and edge handles for %s", kind => {
    const d = drawing(kind), changed = PRIMITIVES[kind].resize(d, "e", { x: 450, y: 80 }, frame);
    const before = PRIMITIVES[kind].geometry(d, frame).bounds, after = PRIMITIVES[kind].geometry(changed, frame).bounds;
    expect(after.height).toBeCloseTo(before.height); expect(after.width).toBeCloseTo(350, 4);
    expect(PRIMITIVES[kind].handles(d, frame)).toHaveLength(8);
  });
  it("retains ellipse shape when corner placement is reversed", () => {
    const d = drawing("ellipse"); d.points.reverse();
    const box = PRIMITIVES.ellipse.geometry(d, frame).bounds;
    expect(box.width).toBeCloseTo(200, 4); expect(box.height).toBeCloseTo(150);
  });
  it("measures multiline text with padding and configurable font size", () => {
    const d = drawing("text"), a = PRIMITIVES.text.geometry(d, frame);
    const b = PRIMITIVES.text.geometry({ ...d, style: { ...d.style, fontSize: 28, padding: 12 } }, frame);
    expect(a.lines).toHaveLength(2); expect(b.bounds.height).toBeGreaterThan(a.bounds.height);
  });
});
