import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OHLCVPoint } from "../../../../shared/support/model/types";

const point = (time: string, close: number): OHLCVPoint => ({ time, open: close, high: close, low: close, close, volume: 1 });
const live = vi.hoisted(() => ({ history: vi.fn() }));
const bundled = vi.hoisted(() => ({ history: vi.fn(), prices: vi.fn() }));

vi.mock("./influxDailyPrices", () => ({ fetchDailyHistory: live.history, fetchDailyPrices: vi.fn() }));
vi.mock("../../../shell/bundledMarketData", () => ({ bundledDailyHistory: bundled.history, bundledDailyPrices: bundled.prices }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

import { setDesktopIntegrations } from "../../integrations";
import { fetchDailyHistory } from "./influxdb";

describe("fetchDailyHistory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bundled.history.mockResolvedValue([point("2020-01-02T05:00:00.000Z", 1)]);
    setDesktopIntegrations({ influx: true });
  });

  it("uses InfluxDB when it answers", async () => {
    live.history.mockResolvedValue([point("2026-11-12T05:00:00Z", 2.91)]);
    expect(await fetchDailyHistory("UAMY")).toEqual([point("2026-11-12T05:00:00Z", 2.91)]);
    expect(bundled.history).not.toHaveBeenCalled();
  });

  it("falls back to the bundled history when InfluxDB returns nothing", async () => {
    live.history.mockResolvedValue([]);
    expect(await fetchDailyHistory("UAMY")).toEqual([point("2020-01-02T05:00:00.000Z", 1)]);
  });

  it("uses the bundled history when no InfluxDB is configured", async () => {
    setDesktopIntegrations({ influx: false });
    expect(await fetchDailyHistory("UAMY")).toEqual([point("2020-01-02T05:00:00.000Z", 1)]);
    expect(live.history).not.toHaveBeenCalled();
  });
});
