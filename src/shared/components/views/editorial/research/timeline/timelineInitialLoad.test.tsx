import { renderToStaticMarkup } from "react-dom/server";
import { describe,expect,it,vi } from "vitest";
import { Timeline } from "./Timeline";
import { ROW_H } from "./TimelineMarkers";
import { PageDataProvider } from "../../../../../support/pageData/PageDataContext";
import type { PageData } from "../../../../../support/pageData/contract";
import { timelineFrame } from "../../../../../utils/features/editorial/timeline/layout/timelineLayout";
import source from "./Timeline.tsx?raw";
import { stylesheetSource } from "../../../../../styles/shell/stylesheetSource";

const css = stylesheetSource("timeline.css");

// The Node server renderer and Vite-transformed components must share React's
// hook dispatcher (see AtlasAntimonyFields.test.ts). Test-only.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...react, default: react };
});
// The orb draws on a client-only canvas; stand it in with the canvas element it renders.
vi.mock("thinking-orbs", async (importOriginal) => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...await importOriginal<typeof import("thinking-orbs")>(), ThinkingOrb: ({ state, size, theme, frame, speed, ...props }: Record<string, unknown>) =>
    react.createElement("canvas", { ...props, "data-state": state, "data-size": size, "data-theme": theme, "data-scaled": frame ? "true" : undefined, "data-speed": speed }) };
});

/** A page-data stub whose transcripts have not arrived yet. */
const pending = { edition: "web", transcripts: () => new Promise(() => {}) } as unknown as PageData;

describe("Timeline first frame", () => {
  it("draws nothing but the shared loader while the transcript history is on its way", () => {
    // The catalysts are bundled and would lay out a 2025-onwards board on their own.
    for (const width of [0, 1200]) expect(timelineFrame("loading", width, false)).toEqual({ loader: true, rows: false, openAtToday: false });
    const html = renderToStaticMarkup(<PageDataProvider value={pending}><Timeline /></PageDataProvider>);
    expect(html).toContain("page-loader");
    expect(html).toContain("Loading timeline");
    expect(html).not.toContain("timeline-row");
    expect(html).not.toContain("timeline-event");
    expect(html).not.toContain("timeline-brand");
    expect(html).not.toMatch(/\b2025\b/);
  });

  it("lays out once the history settles and the board is measured, opening on today exactly once", () => {
    expect(timelineFrame("ready", 0, false)).toEqual({ loader: false, rows: false, openAtToday: false });
    expect(timelineFrame("ready", 1200, false)).toEqual({ loader: false, rows: true, openAtToday: true });
    // Later refreshes, resizes and day roll-overs keep the reader where they are.
    expect(timelineFrame("ready", 900, true)).toEqual({ loader: false, rows: true, openAtToday: false });
  });

  it("still draws the catalysts, with the error, when transcripts fail", () => {
    expect(timelineFrame("failed", 1200, false)).toEqual({ loader: false, rows: true, openAtToday: true });
    expect(source).toContain("Could not load transcripts. Showing catalysts only.");
  });

  it("measures before paint against a reserved scrollbar gutter, with no timers or second reposition", () => {
    expect(source).toMatch(/useLayoutEffect\(\(\) => \{\s*const el = boardRef\.current;/);
    expect(source).toContain("timelineFrame(transcriptsState, width, initiallyScrolled.current).openAtToday");
    expect(source).toContain("{frame.rows &&");
    expect(source).not.toMatch(/setTimeout|requestAnimationFrame|scrollIntoView/);
    expect(source.match(/scroll\.scrollTop =/g)).toHaveLength(1);
    expect(source).toContain("ref={row.index === layout.today.row ? todayRowRef : undefined}");
    // timelineOpening.test.ts checks phone and desktop openings with this row height.
    expect(ROW_H).toBe(213);
    expect(css).toMatch(/\.timeline-scroll \{[^}]*scrollbar-gutter:\s*stable/s);
  });
});
