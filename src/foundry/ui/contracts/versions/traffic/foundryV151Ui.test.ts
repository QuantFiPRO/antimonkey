import { describe,expect,it } from "vitest";
import { FOUNDRY_LEDGER } from "../../../../../shared/data/foundryLedger";
import { NOTICE_LAYOUT,noticePlacement } from "../../../status/readouts/overlay";
import { stylesheetSource } from "../../../../../shared/styles/shell/stylesheetSource";
import orbCss from "../../../../../shared/styles/shell/motion/loading-orb.css?raw";

const css = stylesheetSource("foundry.css");

const detail = (id: string) => FOUNDRY_LEDGER.find(event => event.id === id)!.detail;

describe("V15.1 milestone notice", () => {
  it("is up to 800 px wide at desktop sizes, still clear of FEED and the view tools, and wraps on narrow panels", () => {
    expect(NOTICE_LAYOUT.maxWidth).toBe(800);
    // A full desktop panel: FEED strip on the left, view tools on the right.
    const wide = noticePlacement(1650, 16 + 290, 1650 - 16 - 300, 60);
    expect(wide).toMatchObject({ inBand: true, width: 800 });
    // Narrower: it keeps clear of both controls (centred) or drops under the band, never over them.
    const compact = noticePlacement(1280, 16 + 290, 1280 - 16 - 300, 60);
    if (compact.inBand) {
      expect(1280 / 2 - compact.width / 2).toBeGreaterThanOrEqual(16 + 290 + NOTICE_LAYOUT.gap - .5);
      expect(1280 / 2 + compact.width / 2).toBeLessThanOrEqual(1280 - 16 - 300 - NOTICE_LAYOUT.gap + .5);
    } else expect(compact.top).toBeGreaterThan(60);
    const narrow = noticePlacement(700, 300, 400, 90);
    expect(narrow.inBand).toBe(false);
    expect(narrow.width).toBe(700 - 2 * NOTICE_LAYOUT.edge);
    // Same type and padding as V15; the panel edge still bounds it.
    expect(css).toMatch(/\.foundry-notice \{[^}]*max-width: calc\(100% - 32px\)/);
    expect(css).toMatch(/\.foundry-toast \{[^}]*padding: 10px 14px 9px/);
    expect(css).toMatch(/\.foundry-toast p \{[^}]*font-size: 11px/);
  });
  it("reads as plain, confident copy: no defensive 'not X' constructions, methodology or disclaimers", () => {
    expect(detail("expansion-underway")).toBe("Management dates the start of the Thompson Falls expansion to May 2025. Site preparation and construction continue through the year.");
    expect(detail("stibnite-hammer")).toBe("A hydraulic hammer joins the Stibnite Hill program to break harder rock. Ore is hauled to a flotation mill near Radersburg.");
    for (const event of FOUNDRY_LEDGER) {
      expect(event.detail, event.id).not.toMatch(/\bnot\b|\bnever\b|n't\b|illustrative|undisclosed|not disclosed|this dataset|conservativ|\bi\.e\.|visual|animation/i);
      expect(event.detail.length, event.id).toBeLessThan(260);
    }
    // The distinctions the data model keeps still read in the copy: capacity is a capacity, flake is feed.
    expect(detail("commissioning-start")).toMatch(/capacity at "about 230 tons a month/);
    expect(detail("jv-agreement")).toMatch(/feed the Thompson Falls smelter/);
  });
});

describe("V15.1 shared page loader", () => {
  it("holds every page-level orb at 48 % (lowered from V15's 44 %), centred and unscaled", () => {
    const rule = orbCss.slice(orbCss.indexOf(".page-loader-orb > .loading-orb {"));
    expect(rule.slice(0, rule.indexOf("}"))).toMatch(/top: 48%;\s*left: 50%;\s*transform: translate\(-50%, -50%\);/);
    expect(orbCss).not.toMatch(/top:\s*44%/);
  });
});
