import { describe, expect, it } from "vitest";

import { stylesheetSource } from "../../styles/shell/stylesheetSource";

const TSX = import.meta.glob<string>(["../../components/views/editorial/operators/content/Content.tsx", "../../../desktop/content/board/useContentBoard.ts"], { query: "?raw", import: "default", eager: true });

describe("Content search is centered in the panel toolbar", () => {
  const css = stylesheetSource("content-board.css");

  it("uses equal side tracks with search in the middle track", () => {
    expect(css).toMatch(/\.content-toolbar\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+auto\s+minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/\.content-toolbar > \.content-search\s*\{[^}]*grid-column:\s*2/);
    expect(css).toMatch(/\.content-toolbar-actions\s*\{[^}]*grid-column:\s*3[^}]*justify-self:\s*end/);
  });

  it("puts sort at the board's left boundary and New at its right boundary", () => {
    const tsx = TSX["../../components/views/editorial/operators/content/Content.tsx"];
    expect(tsx).toMatch(/content-toolbar-boundary[^\n]*width: toolbarWidth/);
    expect(TSX["../../../desktop/content/board/useContentBoard.ts"]).toContain("setToolbarWidth(entry.contentRect.width)");
    expect(tsx).toMatch(/content-toolbar-start[\s\S]*content-sort[\s\S]*content-toolbar-actions[\s\S]*content-new-btn/);
    expect(stylesheetSource("content-document.css")).toMatch(/\.content-toolbar-start\s*\{[^}]*grid-column:\s*1/);
    expect(css).toMatch(/\.content-toolbar-actions\s*\{[^}]*grid-column:\s*3[^}]*justify-self:\s*end/);
  });
});

describe("Transcripts Length makes room for 52W", () => {
  const css = stylesheetSource("transcripts.css");
  // The bar is the middle track of .transcript-word-section: 66px label, 48px count,
  // two 10px gaps and 4px padding either side. The column was 340px (198px bar).
  const FIXED = 66 + 48 + 2 * 10 + 2 * 4;

  it("yields exactly the 52W track plus its gap from the desktop bar", () => {
    const width = Number(css.match(/--transcript-length: clamp\([^;]+, (\d+)px\);/)?.[1]);
    expect(width - FIXED).toBe(2 * (340 - FIXED) - 112 - 12);
  });

  it("keeps the word-section tracks, with the bar doubled to 6px (2026-10-14)", () => {
    expect(css).toMatch(/\.transcript-word-section\s*\{[^}]*grid-template-columns:\s*66px minmax\(0, 1fr\) 48px/);
    expect(css).toMatch(/\.transcript-word-bar\s*\{[^}]*height:\s*6px/);
  });
});
