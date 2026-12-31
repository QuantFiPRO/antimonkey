import { afterEach, describe, expect, it, vi } from "vitest";

const fetchYahooBars = vi.fn(async () => []);
vi.mock("./yahoo", () => ({ fetchYahooBars }));

const { fetchYahooDailyTier, yahooDailyRange } = await import("./yahooDaily");

const DAY = 86_400_000;
const now = Date.parse("2026-11-10T21:00:00Z");

afterEach(() => fetchYahooBars.mockClear());

describe("incremental Yahoo daily refresh", () => {
  it("asks only for the gap since the newest held bar", () => {
    expect(yahooDailyRange(now - DAY, now)).toBe("5d");
    expect(yahooDailyRange(now - 4 * DAY, now)).toBe("5d");
    expect(yahooDailyRange(now - 20 * DAY, now)).toBe("1mo");
    expect(yahooDailyRange(now - 53 * DAY, now)).toBe("3mo");
    expect(yahooDailyRange(now - 300 * DAY, now)).toBe("1y");
    expect(yahooDailyRange(now - 4000 * DAY, now)).toBe("max");
    expect(yahooDailyRange(undefined, now)).toBe("max");
    expect(yahooDailyRange(Number.NaN, now)).toBe("max");
    expect(yahooDailyRange(now + DAY, now)).toBe("5d");
  });

  it("requests the keyless v8 chart endpoint for that range", async () => {
    await fetchYahooDailyTier("UAMY", now - 2 * DAY, now);
    expect(fetchYahooBars).toHaveBeenCalledWith(
      "https://query1.finance.yahoo.com/v8/finance/chart/UAMY?interval=1d&range=5d&includePrePost=false",
    );
  });
});
