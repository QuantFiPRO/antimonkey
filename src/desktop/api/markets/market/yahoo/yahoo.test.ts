import { afterEach, expect, it, vi } from "vitest";
import { fetchYahooIntraday } from "./yahoo";

const request = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/plugin-http", () => ({ fetch: request }));
afterEach(() => vi.restoreAllMocks());

it("retains the complete sourced one-minute week rather than only the latest session", async () => {
  const now = Date.parse("2026-10-14T23:00Z");
  vi.spyOn(Date, "now").mockReturnValue(now);
  const times = ["2026-10-08T13:30Z", "2026-10-09T13:31Z", "2026-10-14T08:02Z", "2026-10-14T13:30Z", "2026-10-14T21:10Z"].map(Date.parse);
  request.mockResolvedValue({ status: 200, json: async () => ({ chart: { result: [{ meta: { dataGranularity: "1m" }, timestamp: times.map(t => t / 1000),
    indicators: { quote: [{ close: [8, 9, 8, null, 7], volume: [10, 20, 0, null, 1] }] } }] } }) });
  const points = await fetchYahooIntraday("UAMY");
  expect(points.map(p => Date.parse(p.time))).toEqual([times[0], times[1], times[2], times[4]]);
  const query = new URL(request.mock.calls[0][0]).searchParams;
  expect(query.get("interval")).toBe("1m"); expect(query.get("includePrePost")).toBe("true");
  expect(Number(query.get("period2"))).toBe(now / 1000);
  expect(Number(query.get("period2")) - Number(query.get("period1"))).toBe(7 * 86_400);
});
