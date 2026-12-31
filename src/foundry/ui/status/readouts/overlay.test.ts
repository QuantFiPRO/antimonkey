import { describe,expect,it } from "vitest";
import { NOTICE_LAYOUT,noticePlacement } from "./overlay";
import { stylesheetSource } from "../../../../shared/styles/shell/stylesheetSource";
import experienceSourceEntry from "../../screens/FoundryExperience.tsx?raw";
import experienceSourcePart1 from "./FoundryReadouts.tsx?raw";
import toastSource from "../milestones/FoundryMilestoneToast.tsx?raw";


const experienceSource = [experienceSourceEntry, experienceSourcePart1].join("\n");
const css = stylesheetSource("foundry.css");

/** The notice's left and right edges when centred on a panel `width` wide. */
const span = (width: number, placement: { width: number }) => [width / 2 - placement.width / 2, width / 2 + placement.width / 2];

describe("the milestone notice", () => {
  it("is centred on the whole panel, clear of the route tabs and the compass, at every desktop width", () => {
    // Route tabs from 16 px to their right edge; the compass 40 px wide at the right.
    for (const width of [1000, 1180, 1280, 1440, 1720, 2200]) for (const tabs of [190, 360, 540]) {
      const right = width - 16 - 40, placement = noticePlacement(width, 16 + tabs, right, 60);
      const [left, end] = span(width, placement);
      expect(left + end, `${width}/${tabs}`).toBeCloseTo(width, 6); // symmetric about the true centre
      if (placement.inBand) {
        expect(left).toBeGreaterThanOrEqual(16 + tabs + NOTICE_LAYOUT.gap - 0.5);
        expect(end).toBeLessThanOrEqual(right - NOTICE_LAYOUT.gap + 0.5);
        expect(placement.top).toBe(NOTICE_LAYOUT.top);
      } else {
        // Too tight beside the tabs: its own row under the band, never over them.
        expect(placement.top).toBeGreaterThan(60);
      }
      expect(placement.width).toBeLessThanOrEqual(NOTICE_LAYOUT.maxWidth);
    }
  });

  it("keeps the true centre when the sidebar or checklist rail changes the panel's width", () => {
    const at = (width: number) => noticePlacement(width, 16 + 360, width - 56, 60);
    expect(at(1600).inBand).toBe(true);
    expect(at(1000).inBand).toBe(false);
    for (const width of [1000, 1600]) expect(span(width, at(width)).reduce((a, b) => a + b) / 2).toBeCloseTo(width / 2, 6);
  });

  it("fits narrow panels inside their edges", () => {
    const placement = noticePlacement(420, 404, 404, 120);
    expect(placement.inBand).toBe(false);
    expect(placement.width).toBe(420 - 2 * NOTICE_LAYOUT.edge);
    expect(placement.top).toBe(120 + NOTICE_LAYOUT.below);
  });

  it("is its own overlay on the panel, not a cell of the top band's grid", () => {
    const start = experienceSource.indexOf('<div className="foundry-top">');
    const band = experienceSource.slice(start, experienceSource.indexOf("foundry-compass", start));
    expect(band).toContain("<RouteTabs");
    expect(band).not.toContain("foundry-toast");
    expect(band).not.toContain("FoundryMilestoneToast");
    // V16: the notice is its own component (FoundryMilestoneToast.tsx), rendered once inside the overlay.
    expect(experienceSource.match(/<FoundryMilestoneToast /g)).toHaveLength(1);
    expect(experienceSource).toContain("noticePlacement(");
    expect(css).toMatch(/\.foundry-notice \{[^}]*position: absolute;[^}]*left: 50%;[^}]*transform: translateX\(-50%\)/);
    // Lightweight: no coloured edge, and the close button stays.
    expect(css).not.toMatch(/\.foundry-toast \{[^}]*border-left:/);
    expect(toastSource).toContain('aria-label="Dismiss milestone"');
  });
});
