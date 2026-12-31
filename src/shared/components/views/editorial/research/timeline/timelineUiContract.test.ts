import { describe,expect,it } from "vitest";
import { stylesheetSource } from "../../../../../styles/shell/stylesheetSource";
import sourceEntry from "./Timeline.tsx?raw";
import sourcePart1 from "./TimelineMarkers.tsx?raw";


const source = [sourceEntry, sourcePart1].join("\n");
const css = stylesheetSource("timeline.css");

describe("Timeline UI contract", () => {
  it("uses content-aware capped cards", () => {
    expect(css).toMatch(/width:\s*max-content/);
    expect(css).toMatch(/max-width:\s*252px/);
    expect(css).toMatch(/white-space:\s*nowrap/);
    expect(source).toContain("estimateEventCardWidth");
    expect(source).not.toContain("card-capped");
    expect(css).not.toContain(".timeline-event.card-capped");
  });

  it("renders certainty and an offset TODAY connector", () => {
    expect(source).toContain("event.certainty");
    expect(source).toContain("timeline-today-link");
    expect(css).toMatch(/\.timeline-event\.estimated/);
    expect(css).toMatch(/\.timeline-event\.target/);
  });
});
