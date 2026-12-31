import { describe,expect,it } from "vitest";
import atlasSourceEntry from "../Atlas.tsx?raw";
import atlasSourcePart1 from "./AtlasView.tsx?raw";
import atlasMapSourceEntry from "../map/AtlasMap.tsx?raw";
import atlasMapSourcePart1 from "../map/canvas/AtlasMapCanvas.tsx?raw";
import inspectorSourceEntry from "../inspector/AtlasInspector.tsx?raw";
import inspectorSourcePart1 from "../inspector/sites/AtlasSiteSearch.tsx?raw";
import { stylesheetSource } from "../../../../styles/shell/stylesheetSource";




const inspectorSource = [inspectorSourceEntry, inspectorSourcePart1].join("\n");
const atlasMapSource = [atlasMapSourceEntry, atlasMapSourcePart1].join("\n");
const atlasSource = [atlasSourceEntry, atlasSourcePart1].join("\n");
const atlasCss = stylesheetSource("atlas.css");

describe("Atlas UI contract", () => {
  it("keeps the Antimony title removed and CSV actions supplied only by the desktop", () => {
    expect(atlasSource).not.toContain("<AtlasToolbar");
    expect(atlasSource).not.toContain("antimony-toolbar-title");
    expect(atlasSource).toContain("regionActions");
  });
  it("keeps ownership colors distinct from country shading and selection", () => {
    expect(atlasCss).toMatch(/\.atlas-marker\.home\s*\{[^}]*color:\s*#f01414/s);
    expect(atlasCss).toMatch(/\.atlas-marker\.peer\s*\{[^}]*color:\s*#b8b8b8/s);
    expect(atlasCss).toMatch(/\.atlas-reticle path\s*\{[^}]*stroke:\s*#ffffff/s);
    expect(atlasMapSource).toContain("atlasIsFuture(m.site)");
    expect(atlasCss).toMatch(/\.atlas-marker\.planned[^}]*stroke-dasharray/s);
  });
  it("drives dormant rendering from site activity", () => {
    expect(atlasMapSource).toContain("isDormantSite(m.site)");
    expect(inspectorSource).toContain("dormant={isDormantSite(site)}");
    expect(atlasCss).toMatch(/\.atlas-marker\.dormant/);
    expect(atlasCss).toMatch(/\.atlas-marker\.dormant[^{]*\{[^}]*stroke-dasharray:\s*2 1/s);
  });

  it("does not box the globe in a second rectangular frame", () => {
    expect(atlasCss).toMatch(/\.atlas-map\s*\{[^}]*border:\s*none/s);
    expect(atlasCss).toMatch(/\.atlas-body\s*\{[^}]*margin-top:\s*0/s);
  });

  it("runs the map and the site rail to the panel's bottom edge, with no inset strip below", () => {
    expect(atlasCss).toMatch(/\.app-panel-body:has\(> \.atlas-page\)\s*\{[^}]*padding-bottom:\s*0;/s);
    expect(atlasCss).toMatch(/\.atlas-page\s*\{[^}]*height:\s*100%/s);
    expect(atlasCss).toMatch(/\.atlas-inspector\s*\{[^}]*border-bottom:\s*none/s);
  });

  it("keeps kinds, operators, and regions on one horizontally scrollable row", () => {
    expect(atlasSource).toContain("atlas-head-start");
    expect(atlasSource).toContain("atlas-head-center");
    expect(atlasSource).toContain('role="group"');
    expect(atlasSource).toContain("atlas-head-regions");
    expect(atlasSource).not.toContain('className="atlas-toolbar"');
    expect(atlasSource).not.toContain("am-page-title");
    expect(atlasCss).toMatch(/\.atlas-head\s*\{[^}]*flex-wrap:\s*nowrap/s);
    expect(atlasCss).toMatch(/\.atlas-head\s*\{[^}]*overflow-x:\s*auto/s);
    expect(atlasCss).toMatch(/\.atlas-head-center\s*\{[^}]*justify-content:\s*center/s);
    expect(atlasCss).toMatch(/\.atlas-head-regions\s*\{[^}]*margin-left:\s*auto/s);
    // No rule forces the regions onto a row of their own any more.
    expect(atlasCss).not.toMatch(/\.atlas-head-regions\s*\{[^}]*grid-column/s);
    expect(atlasCss).not.toMatch(/\.atlas-head-(?:start|regions)\s*\{[^}]*flex-basis:\s*100%/s);
  });

  it("puts the guide button and the build's actions immediately left of the region tabs", () => {
    const regions = atlasSource.slice(atlasSource.indexOf('className="atlas-head-regions"'));
    const actions = regions.indexOf('<div className="atlas-head-actions">');
    const guide = regions.indexOf('className="am-icon-btn atlas-guide-btn"');
    const build = regions.indexOf("{regionActions}");
    expect(actions).toBeGreaterThan(-1);
    expect(guide).toBeGreaterThan(actions);
    expect(build).toBeGreaterThan(guide);
    expect(build).toBeLessThan(regions.indexOf('role="tablist"'));
  });

  it("opens the reading guide from the control row, not a new header or pane", () => {
    expect(atlasSource).toContain('aria-haspopup="dialog"');
    expect(atlasSource).toContain("<BookOpen");
    expect(atlasSource).toContain("{guideOpen && <AtlasGuideModal onClose={closeGuide} />}");
    expect(atlasSource).toContain("guideButtonRef.current?.focus()");
    // The page's own Escape must not also drop the selected site while the guide is open.
    expect(atlasSource).toMatch(/!selectedRef\.current \|\| guideOpenRef\.current\) return;/);
  });

  it("keeps the panel toggle beside UAMY and leaves a restore rail", () => {
    expect(inspectorSource).toContain("onTogglePanel");
    expect(inspectorSource).toContain(">UAMY<");
    expect(inspectorSource).toContain("homeCount");
    expect(inspectorSource).toContain("!group.home &&");
    expect(atlasSource).toContain("atlas-inspector-restore");
  });

  it("hands focus to the replacement panel toggle only after activation", () => {
    expect(atlasSource).toContain("shouldRestorePanelFocus");
    expect(atlasSource).toContain("panelToggleRef.current?.focus()");
    expect(atlasSource).toContain("ref={panelToggleRef}");
    expect(inspectorSource).toContain("ref={props.panelToggleRef}");
    expect(atlasSource).not.toContain("autoFocus");
  });
});
