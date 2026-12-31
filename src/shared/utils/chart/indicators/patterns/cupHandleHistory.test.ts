import { expect, it } from "vitest";
import seed from "@/shared/data/market/uamyChartSeed.json";
import { detectCupHandle } from "./cupHandle";

it("recognizes a broad early-March UAMY candidate using only the history available then", () => {
  // A shape regression, not evidence of trading performance or proof that this
  // is the exact formation identified in the original TradingView research.
  const asOf = Date.parse("2026-03-05T13:30:00Z");
  const bars = seed.tiers["1h"].filter(bar => bar.time >= asOf - 93 * 86400000 && bar.time <= asOf);
  const pattern = detectCupHandle(bars);
  expect(pattern).not.toBeNull();
  const dateAt = (i: number) => new Date(pattern!.bars[i].time).toISOString().slice(0, 10);
  expect(dateAt(pattern!.left)).toBe("2026-01-22");
  expect(dateAt(pattern!.right)).toBe("2026-03-02");
  expect(pattern!.bars[pattern!.end].time).toBeLessThanOrEqual(asOf);
});
