import { describe,expect,it } from "vitest";
import shell from "../../../styles/shell/layout/shell.css?raw";
import { stylesheetSource } from "../../../styles/shell/stylesheetSource";

const primitives = stylesheetSource("primitives.css");

const PAGES = import.meta.glob<string>(["../../**/*.tsx", "../../../../public/**/*.tsx"], { query: "?raw", import: "default", eager: true });
const STYLES = import.meta.glob<string>("../../../styles/**/*.css", { query: "?raw", import: "default", eager: true });

describe("edge scrollbars", () => {
  it("puts each main scroller's bar on the panel's right border", () => {
    expect(shell).toMatch(/--panel-pad: 24px;\s*padding: var\(--panel-pad\);/);
    expect(primitives).toMatch(/\.app-panel-body \.am-edge-scroll \{[^}]*margin-right: calc\(-1 \* var\(--panel-pad, 24px\)\);/);
    expect(primitives).toMatch(/\.am-edge-scroll \{[^}]*scrollbar-gutter: stable;/);
    for (const [page, scroller] of [["../../views/editorial/research/transcripts/index/TranscriptIndex.tsx", "transcripts-grid am-edge-scroll"], ["../../views/market/historical/Historical.tsx", "hist-table-scroll am-edge-scroll"],
      ["../../views/market/contracts/offtake/Offtake.tsx", "offtake-grid am-edge-scroll"], ["../../views/editorial/research/timeline/Timeline.tsx", "timeline-scroll am-edge-scroll"], ["../../views/editorial/operators/content/Content.tsx", "content-page am-edge-scroll"],
      ["../../../../public/notes/NotesPage.tsx", "notes-public-page am-edge-scroll"]]) {
      expect(PAGES[page], page).toContain(scroller);
    }
  });

  it("runs each scroller to the panel's bottom edge, and to the top edge where a page has no toolbar", () => {
    expect(primitives).toMatch(/\.app-panel-body:has\(\.am-edge-scroll\) \{\s*padding-bottom: 0;/);
    for (const [sheet, page] of [["../../../styles/pages/editorial/research/timeline/timeline.css", "timeline-page"], ["../../../styles/market/financials/historical.css", "historical-page"], ["../../../styles/market/commercial/offtake.css", "offtake-page"]]) {
      expect(stylesheetSource(sheet.split("/").at(-1)!), sheet).toMatch(new RegExp(`\\.app-panel-body:has\\(> \\.${page}\\) \\{\\s*padding-top: 0;`));
    }
  });

  it("skins one bar for all of them, and nothing switches the skin off", () => {
    expect(primitives).toContain(".am-edge-scroll::-webkit-scrollbar-thumb {");
    for (const file of Object.keys(STYLES)) {
      if (!/(transcripts|historical|offtake|timeline|content|notes-public)\.css$/.test(file)) continue;
      const css = stylesheetSource(file.split("/").at(-1)!);
      // `scrollbar-width` / `scrollbar-color` would hand Chromium's platform bar back.
      expect(css, file).not.toMatch(/scrollbar-(width|color)\s*:/);
      expect(css, file).not.toMatch(/\.(transcripts-grid|hist-table-scroll|offtake-grid|timeline-scroll|content-page)::-webkit-scrollbar/);
    }
  });
});
