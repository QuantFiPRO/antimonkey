import { describe, expect, it } from "vitest";
import { MAX_TIMEOUT_SCALE, testTimeout, timeoutScale } from "./testTimeout";

describe("testTimeout", () => {
  it("leaves limits alone without a scale", () => {
    expect(timeoutScale("")).toBe(1);
    expect(testTimeout(60_000, timeoutScale(""))).toBe(60_000);
  });
  it("scales by the host factor the deploy sets", () => {
    expect(testTimeout(60_000, timeoutScale("2.5"))).toBe(150_000);
  });
  it("ignores nonsense and caps the factor", () => {
    expect(timeoutScale("fast")).toBe(1);
    expect(timeoutScale("0.2")).toBe(1);
    expect(timeoutScale("50")).toBe(MAX_TIMEOUT_SCALE);
  });
});
