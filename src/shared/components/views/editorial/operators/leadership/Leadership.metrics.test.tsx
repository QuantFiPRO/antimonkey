import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PersonInspector } from "./Leadership";
import type { LeadershipRecord } from "../../../../../support/model/types";
import type { RecordPriceBar } from "../../../../../utils/market/sessions/prices/history/recordPrices";

// Match the Node renderer's React dispatcher, as in the other SSR tests.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...react, default: react };
});
vi.mock("../../../../ui", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { AmButton: ({ children, ...props }: Record<string, unknown>) => react.createElement("button", props, children), AmModal: () => null };
});

const person: LeadershipRecord = { id: "rick", name: "Rick Isaak", position: "CFO", joined: "2025-10-01", background: "", notes: "", created: "", updated: "" };
const priceBars: RecordPriceBar[] = [4, 6].map((close, index) => ({ date: index ? "2026-10-23" : "2025-10-01", close, open: close, high: close, low: close, volume: 1, range52w: null }));
const render = (compensation: Parameters<typeof PersonInspector>[0]["compensation"], selected = person) => renderToStaticMarkup(
  <PersonInspector person={selected} group="Executive Leadership" onEdit={() => {}} currentDay="2026-10-26" priceBars={priceBars} compensation={compensation} />,
);

describe("leadership metric cells", () => {
  it("places available compensation after the stock return without a source link", () => {
    const html = render([{ id: "pay", symbol: "UAMY", exec_name: "Richard R. Isaak", fiscal_year: 2025, total: 1475115,
      source_url: "https://www.sec.gov/Archives/proxy.htm", source_filing_date: "2026-04-20" }]);
    expect(html.indexOf("Since recorded date")).toBeLessThan(html.indexOf("Stock since recorded"));
    expect(html.indexOf("Stock since recorded")).toBeLessThan(html.indexOf("Compensation"));
    expect(html).toContain("+50.00%");
    expect(html).toContain("$1,475,115");
    expect(html).not.toContain("reported total");
    expect(html).not.toContain('href="https://www.sec.gov/Archives/proxy.htm"');
  });
  it("keeps missing coverage distinct from loading and zero", () => {
    expect(render(null)).toContain("Loading…");
    expect(render([])).not.toContain("Compensation");
    expect(render([], { ...person, joined: "1968" })).not.toContain("+50.00%");
  });
  it("omits unavailable compensation but preserves a reported zero", () => {
    const base = { id: "pay", symbol: "UAMY", exec_name: "Richard R. Isaak", fiscal_year: 2025,
      source_url: "https://www.sec.gov/Archives/proxy.htm", source_filing_date: "2026-04-20" };
    expect(render([{ ...base, total: null }])).not.toContain("Compensation");
    expect(render([{ ...base, total: 0 }])).toContain("$0");
  });
  it("hides a standalone Board position while preserving specific titles", () => {
    expect(render([], { ...person, position: " Board " })).not.toContain("<p> Board </p>");
    expect(render([], { ...person, position: "Board Chair" })).toContain("<p>Board Chair</p>");
  });
  it("identifies returns based on a partial appointment date", () => {
    const html = render([], { ...person, joined: "Q4 2025" });
    expect(html).toContain("≈ +50.00%");
    expect(html).toContain("Approximate: month, quarter or year starts on its first day.");
  });
});
