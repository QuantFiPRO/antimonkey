import { describe,expect,it } from "vitest";
import { ATLAS_SITES,ATLAS_SITE_BY_ID } from "../../../data/atlas/atlas";
import { ATLAS_PANEL_COLLAPSED_KEY,atlasPanelCollapsedAfterPick,atlasPanelStartsCollapsed,atlasQueryWords,atlasSiteMatches,visibleGroups } from "./atlasList";
import atlasSourceEntry from "../../../components/views/atlas/Atlas.tsx?raw";
import atlasSourcePart1 from "../../../components/views/atlas/view/AtlasView.tsx?raw";
import mapSourceEntry from "../../../components/views/atlas/map/AtlasMap.tsx?raw";
import mapSourcePart1 from "../../../components/views/atlas/map/canvas/AtlasMapCanvas.tsx?raw";
import cameraSourceEntry from "../../../components/views/atlas/map/camera/useAtlasCamera.ts?raw";
import cameraSourcePart1 from "../../../components/views/atlas/map/camera/useAtlasViewport.ts?raw";
import cameraSourcePart2 from "../../../components/views/atlas/map/camera/useAtlasPointerGestures.ts?raw";
import inspectorSourceEntry from "../../../components/views/atlas/inspector/AtlasInspector.tsx?raw";
import inspectorSourcePart1 from "../../../components/views/atlas/inspector/sites/AtlasSiteSearch.tsx?raw";
import { stylesheetSource } from "../../../styles/shell/stylesheetSource";





const mapSource = [mapSourceEntry, mapSourcePart1].join("\n");
const inspectorSource = [inspectorSourceEntry, inspectorSourcePart1].join("\n");
const cameraSource = [cameraSourceEntry, cameraSourcePart1, cameraSourcePart2].join("\n");
const atlasSource = [atlasSourceEntry, atlasSourcePart1].join("\n");
const atlasCss = stylesheetSource("atlas.css");

describe("the Atlas rail search", () => {
  it("splits a query into lower-case words, and a blank query into none", () => {
    expect(atlasQueryWords("  Thompson   FALLS ")).toEqual(["thompson", "falls"]);
    expect(atlasQueryWords("   ")).toEqual([]);
  });

  it("matches every word across name, place and operator, and keeps everything for no words", () => {
    const falls = ATLAS_SITE_BY_ID.get("thompson-falls")!;
    expect(atlasSiteMatches(falls, ["thompson"])).toBe(true);
    expect(atlasSiteMatches(falls, ["uamy", "montana"])).toBe(true);
    expect(atlasSiteMatches(falls, ["thompson", "australia"])).toBe(false);
    expect(ATLAS_SITES.every((site) => atlasSiteMatches(site, []))).toBe(true);
  });

  it("lives behind a magnifier in the rail header instead of a permanent field", () => {
    expect(inspectorSource).not.toContain("atlas-site-search");
    expect(inspectorSource).not.toContain("scopeLabel(");
    expect(inspectorSource).toContain('aria-label={open ? "Close search" : "Search sites"}');
    expect(inspectorSource).toContain("aria-expanded={open}");
    expect(inspectorSource).toContain('if (event.key !== "Escape") return;');
    // Shutting the field always clears the filter.
    expect(inspectorSource).toContain('onClose={() => { setQuery(""); setSearchOpen(false); }}');
    expect(atlasCss).toMatch(/\.atlas-inspector-head\s*\{[^}]*height:\s*34px/s);
    expect(atlasCss).toMatch(/\.atlas-search\.open\s*\{[^}]*flex-grow:\s*1/s);
  });
});

describe("the Atlas rail list", () => {
  const groups = [
    { key: "a", sites: [1, 2, 3] },
    { key: "b", sites: [4, 5] },
    { key: "c", sites: [6, 7, 8, 9] },
  ];

  it("draws the first rows across groups in order, each group keeping its full count", () => {
    const shown = visibleGroups(groups, 4);
    expect(shown.map((group) => group.key)).toEqual(["a", "b"]);
    expect(shown.map((group) => group.rows)).toEqual([[1, 2, 3], [4]]);
    expect(shown[1].sites).toEqual([4, 5]);
  });

  it("reaches every row as the limit grows, appending at the foot", () => {
    const all = groups.flatMap((group) => group.sites);
    for (let limit = 0; limit <= all.length + 2; limit++) {
      const rows = visibleGroups(groups, limit).flatMap((group) => group.rows);
      expect(rows).toEqual(all.slice(0, limit));
    }
  });

  it("has no fixed pager: more rows come from a control inside the scrolling list", () => {
    expect(inspectorSource).not.toContain("atlas-list-pages");
    expect(atlasCss).not.toContain(".atlas-list-pages");
    expect(inspectorSource).toContain("atlas-list-more");
    const list = inspectorSource.slice(inspectorSource.indexOf("function SiteList("), inspectorSource.indexOf("function SiteRow("));
    expect(list.indexOf("atlas-list-more")).toBeGreaterThan(list.indexOf('className="atlas-inspector-scroll"'));
  });
});

describe("the Antimony page's first open", () => {
  it("starts with the site rail folded on first use and keeps a saved choice either way", () => {
    expect(atlasPanelStartsCollapsed(null)).toBe(true);
    expect(atlasPanelStartsCollapsed("1")).toBe(true);
    expect(atlasPanelStartsCollapsed("0")).toBe(false);
    expect(ATLAS_PANEL_COLLAPSED_KEY).toBe("antimonkey:atlas:panelCollapsed");
    expect(atlasSource).toContain("atlasPanelStartsCollapsed(window.localStorage.getItem(ATLAS_PANEL_COLLAPSED_KEY))");
    expect(atlasSource).toContain('window.localStorage.setItem(ATLAS_PANEL_COLLAPSED_KEY, next ? "1" : "0")');
  });

  it("only re-frames on resize while the view still rests on its scope, so a reader's zoom and pan survive", () => {
    expect(cameraSource).toContain("if (!cam || !prev || restsOn(cam, scopeCamera(prev, scopeRef.current))) commit(scopeCamera(next, scopeRef.current));");
    expect(cameraSource).toContain("else commit(clampCamera({ cx: cam.cx, cy: cam.cy, k: (cam.k / baseZoom(prev)) * baseZoom(next) }, next));");
    // The camera is never reset from a props-driven effect.
    expect(cameraSource).not.toMatch(/useEffect\(\(\) => \{[^}]*frameWorld\(/);
  });
});

describe("picking a site while the rail is folded", () => {
  it("opens the rail for any pick and leaves it as it was when the selection clears", () => {
    expect(atlasPanelCollapsedAfterPick(true, true)).toBe(false);
    expect(atlasPanelCollapsedAfterPick(false, true)).toBe(false);
    expect(atlasPanelCollapsedAfterPick(true, false)).toBe(true);
    expect(atlasPanelCollapsedAfterPick(false, false)).toBe(false);
  });

  it("routes every pick through selectSite, which opens the rail without touching the saved choice", () => {
    const select = atlasSource.slice(atlasSource.indexOf("const selectSite = useCallback("), atlasSource.indexOf("const toggleKind"));
    expect(select).toContain("setPanelCollapsed(collapsed => atlasPanelCollapsedAfterPick(collapsed, true))");
    // Opening for a pick is not a preference: only the toggle writes storage.
    expect(select).not.toContain("localStorage");
    expect(atlasSource.match(/localStorage\.setItem/g)).toHaveLength(1);
    // Map markers (single or fanned out) and rail rows, related sites included, all select through it.
    expect(atlasSource).toContain("onSelect={(id) => selectSite(id, false)}");
    expect(atlasSource).toContain("onSelect={(id) => selectSite(id, true)}");
    expect(mapSource).toContain("onClick={() => onSelect(m.site.id)}");
    // A cluster badge still zooms in rather than picking.
    expect(mapSource).toContain("onClick={() => fitGroup(c.ids)}");
    // The rail's toggle still folds and restores it, and a fresh pick replaces the readout in place.
    expect(atlasSource).toContain("onTogglePanel={togglePanel}");
    expect(atlasSource).toContain("selected={selected}");
  });

  it("keeps a marker clicked on the map in view as the rail takes its width", () => {
    expect(atlasSource).toContain("if (!fly) mapRef.current?.keepInView(site.id);");
    expect(cameraSource).toContain("commit(cameraRevealing(cameraRef.current, next, projectLonLat(site.at), REVEAL_MARGIN))");
    // The open rail is passed down, so the map's hover tag defers to the readout.
    expect(atlasSource).toContain("readoutOpen={inspectorAvailable && !panelCollapsed}");
  });
});
