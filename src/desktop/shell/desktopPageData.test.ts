import { describe, expect, it } from "vitest";
import { setDesktopIntegrations } from "../api/integrations";
import { webPageData } from "../../public/data/webPageData";
import { createDesktopPageData } from "./desktopPageData";
import { bundledDailyHistory, bundledDailyPrices } from "./bundledMarketData";

describe("desktop page data without a .env", () => {
  it("reads the bundled public snapshot read-only and prices from the bundled history", () => {
    setDesktopIntegrations({});
    const data = createDesktopPageData();
    expect(data.transcripts).toBe(webPageData.transcripts);
    expect(data.projects).toBe(webPageData.projects);
    expect(data.timeline).toBe(webPageData.timeline);
    expect(data.timelineEditing).toBeUndefined();
    expect(data.transcriptById).toBeUndefined();
    expect(data.dailyHistory).toBe(bundledDailyHistory);
    expect(data.dailyPrices).toBe(bundledDailyPrices);
    expect(data.optionsFlow).toBeUndefined();
  });

  it("uses the live clients and editing once PocketBase and InfluxDB are configured", () => {
    setDesktopIntegrations({ pocketBaseUrl: "https://pb.example.test/pb", influx: true });
    const data = createDesktopPageData();
    expect(data.transcripts).not.toBe(webPageData.transcripts);
    expect(data.timelineEditing).toBeDefined();
    expect(data.optionsFlow).toBeDefined();
    expect(data.projectPictureUrl({ collectionId: "c", id: "p", picture: "a.jpg" })).toBe("https://pb.example.test/pb/api/files/c/p/a.jpg");
    setDesktopIntegrations({});
  });
});
