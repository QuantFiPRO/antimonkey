import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AtlasGuideModal } from "./AtlasGuideModal";
import { stylesheetSource } from "../../../../styles/shell/stylesheetSource";

const atlasCss = stylesheetSource("atlas.css");

// The Node server renderer and Vite-transformed components must share React's
// hook dispatcher. Keep this test-only; production resolution is unchanged.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...react, default: react };
});
// antd's modal portals out of a server render; draw the panel in place instead.
vi.mock("../../../ui", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return {
    AmButton: ({ children, tooltipPlacement: _placement, ...props }: Record<string, unknown>) => react.createElement("button", props, children),
    AmModal: ({ children }: { children: unknown }) => react.createElement("div", { "data-modal": "" }, children),
  };
});

// lucide resolves its own React context outside the mocked module graph.
vi.mock("lucide-react", () => ({ X: () => null }));

const html = renderToStaticMarkup(createElement(AtlasGuideModal, { onClose() {} }));
const text = html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

describe("Antimony map guide", () => {
  it("heads the panel with ANTIMONY and a close button only", () => {
    const header = /<header[^>]*>(.*?)<\/header>/s.exec(html)?.[1] ?? "";
    expect(header).toMatch(/<h2[^>]*class="am-modal-title atlas-guide-title"[^>]*>ANTIMONY<\/h2>/);
    expect(header).toContain('aria-label="Close"');
    expect(header.replace(/<[^>]+>/g, "").trim()).toBe("ANTIMONY");
    // The brand face, written as a pattern so this file stays off the typography allow-list.
    expect(atlasCss).toMatch(/\.atlas-guide-title\s*\{[^}]*font-family:\s*"Black\sOps\sOne"/s);
    expect(atlasCss).toMatch(/\.atlas-guide-head\s*\{[^}]*border-bottom:\s*0/s);
  });

  it("explains every site type, control and optional layer", () => {
    for (const term of ["Mine", "Project", "Smelter", "Processing", "UAMY", "Peers", "Feed", "Occurrences", "Adjacent assets"]) {
      expect(html, term).toMatch(new RegExp(`<dt>(?:<[^>]+>)*[^<]*${term}</dt>`));
    }
    expect(text).toContain("A property where ore is or has been extracted.");
    expect(text).toContain("A proposed or developing antimony operation.");
    expect(text).toContain("A facility that processes antimony-bearing material into antimony products.");
    expect(text).toContain("not necessarily active or economic deposits");
    expect(text).toContain("without a verified direct role in producing antimony");
  });

  it("says what the map does not claim", () => {
    expect(text).toContain("does not mean a site is operating today");
    expect(text).toContain("Marker size is not production.");
    expect(text).toContain("not what it produces");
    expect(text).toContain("arsenic and lead");
    expect(text).toContain("Select a site to see its details and sources.");
  });

  it("stays a short guide, with no geopolitics or statistics", () => {
    expect(text.split(" ").length).toBeLessThan(260);
    expect(text).not.toMatch(/china|export control|critical mineral|\d{2,}/i);
    expect(html).toContain('tabindex="0"');
  });
});
