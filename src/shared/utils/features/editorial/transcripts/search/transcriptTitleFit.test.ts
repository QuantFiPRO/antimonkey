import { describe, expect, it } from "vitest";
import { fitTranscriptTitles } from "./transcriptTitleFit";

function transcriptList(widths: number[], available: Record<string, number>) {
  const dataset: Record<string, string> = {};
  const titles = widths.map(width => ({
    scrollWidth: width,
    get clientWidth() { return available[dataset.titleFit]; },
  }));
  const properties: Record<string, string> = {};
  const style = { setProperty: (key: string, value: string) => { properties[key] = value; },
    removeProperty: (key: string) => { delete properties[key]; } };
  return { dataset, style, properties, querySelectorAll: () => titles } as unknown as HTMLElement & { properties: Record<string, string> };
}

describe("transcript title fitting", () => {
  it("keeps pills and stock prices when every title fits", () => {
    const list = transcriptList([100, 200], { full: 220, "compact-length": 250, "no-length": 270, plain: 280, "price-hidden": 350 });
    fitTranscriptTitles(list);
    expect(list.dataset.titleFit).toBe("full");
    expect(list.dataset.measuringTitles).toBeUndefined();
  });

  it("gives up the progress bars before removing the length column", () => {
    const list = transcriptList([100, 260, 150], { full: 220, "compact-length": 280, "no-length": 300, plain: 320, "price-hidden": 350 });
    fitTranscriptTitles(list);
    expect(list.dataset.titleFit).toBe("compact-length");
  });

  it("removes the length column before type pills", () => {
    const list = transcriptList([290], { full: 220, "compact-length": 280, "no-length": 300, plain: 320, "price-hidden": 350 });
    fitTranscriptTitles(list);
    expect(list.dataset.titleFit).toBe("no-length");
  });

  it("removes type pills when the title still does not fit", () => {
    const list = transcriptList([310], { full: 220, "compact-length": 250, "no-length": 300, plain: 320, "price-hidden": 350 });
    fitTranscriptTitles(list);
    expect(list.dataset.titleFit).toBe("plain");
  });

  it("gives up stock price only after removing pills is insufficient", () => {
    const list = transcriptList([340], { full: 220, "compact-length": 250, "no-length": 270, plain: 280, "price-hidden": 350 });
    fitTranscriptTitles(list);
    expect(list.dataset.titleFit).toBe("price-hidden");
  });

  it("enables horizontal scrolling when a title cannot fit in the available pane", () => {
    const available = { full: 220, "compact-length": 250, "no-length": 270, plain: 280, "price-hidden": 350 };
    const list = transcriptList([900], available);
    fitTranscriptTitles(list);
    expect(list.dataset.titleFit).toBe("price-hidden");
    expect(list.dataset.titleScroll).toBe("");
    expect(list.properties["--transcript-title-width"]).toBe("900px");
    expect(list.dataset.measuringTitles).toBeUndefined();
    available.full = 950;
    fitTranscriptTitles(list);
    expect(list.dataset.titleFit).toBe("full");
    expect(list.dataset.titleScroll).toBeUndefined();
    expect(list.properties["--transcript-title-width"]).toBeUndefined();
  });

  it("restores pills and price when the pane grows or titles change", () => {
    const available = { full: 220, "compact-length": 250, "no-length": 270, plain: 280, "price-hidden": 350 };
    const list = transcriptList([340], available);
    fitTranscriptTitles(list);
    expect(list.dataset.titleFit).toBe("price-hidden");
    available.full = 400;
    fitTranscriptTitles(list);
    expect(list.dataset.titleFit).toBe("full");
  });
});
