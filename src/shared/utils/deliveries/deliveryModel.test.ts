import { describe, expect, it } from "vitest";
import { ACCEPTANCES, DELIVERY_ORDERS } from "../../data/deliveries/dlaDeliveries";
import { ACCEPTED, ORDERED, ORDER_RANGES, PACE, PIPELINE, SHIPPED_POUNDS, reachedAt } from "./deliveryModel";

describe("DLA delivery data", () => {
  it("ties the shipment groups to the Q3 2026 8-K table", () => {
    expect(ACCEPTED).toBeCloseTo(8.72, 2);
    expect(PIPELINE).toBeCloseTo(6.6, 2);
    expect(ACCEPTED + PIPELINE).toBeCloseTo(15.32, 2);
    expect(SHIPPED_POUNDS).toBe(524_000);
    expect(ACCEPTANCES[ACCEPTANCES.length - 1].total).toBeCloseTo(ACCEPTED, 2);
  });

  it("totals the delivery orders read from USAspending", () => {
    expect(ORDERED).toBeCloseTo(27.31566, 4);
    expect(ORDER_RANGES[ORDER_RANGES.length - 1].to).toBeCloseTo(ORDERED, 6);
  });
});

describe("delivery pace", () => {
  it("returns actual acceptance dates for value already accepted", () => {
    expect(reachedAt(2.6)).toBe(ACCEPTANCES[0].at);
    expect(reachedAt(8.72)).toBe(ACCEPTANCES[2].at);
  });

  it("extends the Jul–Oct pace flat beyond the last acceptance", () => {
    expect(PACE).toBeGreaterThan(24);
    expect(PACE).toBeLessThan(25);
    const last = ORDER_RANGES[ORDER_RANGES.length - 1].to;
    expect(reachedAt(last)).toBeCloseTo(ACCEPTANCES[2].at + (last - 8.72) / PACE, 9);
    expect(reachedAt(last)).toBeLessThan(DELIVERY_ORDERS[2].endsAt);
  });
});
