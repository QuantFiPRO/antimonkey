import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_CHART_IMAGE_BACKGROUND,
  DEFAULT_CHART_IMAGE_TITLE,
  loadChartImagePrefs,
  saveChartImagePrefs,
} from "./chartImageExport";

const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const visibility = { dateAxis: true, priceAxis: true, ticker: true, spot: true, change: true };

function memoryStorage() {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value); },
    },
  });
  return store;
}

afterEach(() => {
  if (original) Object.defineProperty(globalThis, "localStorage", original);
  else delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe("chart export preferences", () => {
  it("starts from the Antimonkey title on the chart's own black", () => {
    expect(loadChartImagePrefs()).toEqual({
      title: DEFAULT_CHART_IMAGE_TITLE,
      background: DEFAULT_CHART_IMAGE_BACKGROUND,
      logo: true,
      date: true,
      ...visibility,
    });
  });

  it("remembers export visibility but never the dashboard's grid or watermark", () => {
    const store = memoryStorage();
    const hidden = { dateAxis: false, priceAxis: false, ticker: false, spot: false, change: false };
    saveChartImagePrefs({ title: "Desk notes", background: "#ffffff", logo: false, date: true, ...hidden, watermark: false, grid: true });
    expect(loadChartImagePrefs()).toEqual({ title: "Desk notes", background: "#ffffff", logo: false, date: true, ...hidden });
    expect(JSON.parse([...store.values()][0])).not.toHaveProperty("grid");
    expect(JSON.parse([...store.values()][0])).not.toHaveProperty("watermark");
  });

  it("keeps an empty title, and falls back field by field on junk", () => {
    const store = memoryStorage();
    store.set("antimonkey:chart-export:prefs", JSON.stringify({ title: "", background: 7, logo: "yes", dateAxis: "no", priceAxis: null, ticker: 0, spot: "yes", change: [] }));
    expect(loadChartImagePrefs()).toEqual({ title: "", background: DEFAULT_CHART_IMAGE_BACKGROUND, logo: true, date: true, ...visibility });
  });

  it("keeps all five additions visible for preferences saved before these controls existed", () => {
    const store = memoryStorage();
    store.set("antimonkey:chart-export:prefs", JSON.stringify({ title: "Desk notes", logo: false, date: false }));
    expect(loadChartImagePrefs()).toMatchObject({ ...visibility, title: "Desk notes", logo: false, date: false });
  });
});
