import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AtlasInspector } from "./inspector/AtlasInspector";
import { PageDataProvider } from "../../../support/pageData/PageDataContext";
import type { PageData } from "../../../support/pageData/contract";
import { ATLAS_SITES, ATLAS_SITE_BY_ID, type AtlasSite } from "../../../data/atlas/atlas";

// The Node server renderer and Vite-transformed components must share React's
// hook dispatcher. Keep this test-only; production resolution is unchanged.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...react, default: react };
});
vi.mock("../../ui", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { AmButton: ({ children, tooltipPlacement: _placement, ...props }: Record<string, unknown>) => react.createElement("button", props, children) };
});
vi.mock("./inspector/sites/AtlasSitePhotos", () => ({ AtlasSitePhotos: () => null }));

const provider = { projects: async () => [], projectPictureUrl: () => null } as unknown as PageData;
function markup(selected: AtlasSite | null) {
  return renderToStaticMarkup(createElement(PageDataProvider, { value: provider, children: createElement(AtlasInspector, {
    scope: null, sites: ATLAS_SITES, selected, hoveredId: null, panelToggleRef: null,
    onSelect() {}, onBack() {}, onHover() {}, onTogglePanel() {},
  }) }));
}

describe("Atlas antimony readout", () => {
  it("leads mine/project readouts with geology while retaining figure basis", () => {
    const cases = ["wild-cattle-creek", "bukkulla", "antimony-resources", "crucero"]
      .map(id => ATLAS_SITE_BY_ID.get(id)!)
      .concat(ATLAS_SITES.find(site => site.inventory && !site.antimony && site.operator === "archival-inventory")!);
    for (const site of cases) {
      const html = markup(site);
      const labels = [...html.matchAll(/<dt>(.*?)<\/dt>/g)].map(match => match[1]);
      expect(labels.slice(0, 4), site.id).toEqual(["Type", "Antimony grade", "Antimony amount", "Status"]);
      expect(html).toContain("data-basis=");
    }
  });

  it("leads facilities with status, role and capacity, omitting facility geology placeholders", () => {
    const html = markup(ATLAS_SITE_BY_ID.get("thompson-falls")!);
    const labels = [...html.matchAll(/<dt>(.*?)<\/dt>/g)].map(match => match[1]);
    expect(labels.slice(0, 5)).toEqual(["Type", "Status", "Role", "Supply state", "Sb processing / output"]);
    expect(html).toContain("230 source tons/month (basis unstated) · nameplate");
    expect(html).not.toContain("N/A");
    expect(html).toContain('href="https://www.sec.gov/');
  });

  it("shows UAMY's stated feed limits apart from feed chemistry, and unmeasured impurities as not measured", () => {
    const tf = markup(ATLAS_SITE_BY_ID.get("thompson-falls")!);
    expect((tf.match(/<dt>Stated feed spec<\/dt>/g) ?? []).length).toBe(2);
    expect(tf).toContain("&gt;10% Sb · &lt;0.2% Pb, As, S");
    expect(tf).toContain("At least 10% stibnite");
    expect(tf).not.toContain("<dt>Feed chemistry</dt>");
    const madero = markup(ATLAS_SITE_BY_ID.get("madero")!);
    expect(madero).toContain('data-measurement="none">Arsenic: not measured');
    expect(madero).not.toMatch(/arsenic: unknown/i);
    // A route classification shows on the receiving smelter too.
    expect(tf).toContain("Direct smelter feed");
  });

  it("renders future targets explicitly and never treats unknown compatibility as incompatible", () => {
    for (const id of ["sunshine-antimony", "antimony-jv", "port-pirie-antimony"]) {
      const html = markup(ATLAS_SITE_BY_ID.get(id)!);
      expect(html).toMatch(/data-capacity-status="(potential|target)"/);
      expect(html).not.toContain('data-capacity-status="actual"');
      expect(html).toContain("Unknown · not established");
      expect(html).not.toMatch(/incompatible/i);
    }
  });

  it("keeps thousands of sites searchable with a bounded first draw and a way to the rest", () => {
    const html = markup(null);
    expect(html).toContain('aria-label="Search sites"');
    expect(html).toContain('aria-label="Search sites by name, country or operator"');
    expect((html.match(/<button[^>]*class="atlas-row(?: |")/g) ?? []).length).toBe(120);
    expect(html).toContain("atlas-list-more");
    expect(html).toContain(`${(ATLAS_SITES.length - 120).toLocaleString()} not shown`);
    expect(html).not.toContain("Next sites");
  });

  it("says what a smelter's marker size means, after its capacity facts", () => {
    const labels = (id: string) => [...markup(ATLAS_SITE_BY_ID.get(id)!).matchAll(/<dt>(.*?)<\/dt>/g)].map(match => match[1]);
    const falls = labels("thompson-falls");
    expect(falls.indexOf("Marker size")).toBeGreaterThan(falls.indexOf("Sb processing / output"));
    expect(markup(ATLAS_SITE_BY_ID.get("konchoch")!)).toContain("Scaled to 5,000 t Sb metal/y nameplate");
    expect(labels("wild-cattle-creek")).not.toContain("Marker size");
  });
});
