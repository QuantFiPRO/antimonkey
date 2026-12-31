import { renderAtlas } from "./view/AtlasView";
import { useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,type ReactNode } from "react";
import {
ATLAS_LINKS,ATLAS_SITES,
ATLAS_SITE_BY_ID,
isHomeSite,
type AtlasRegionId,
type AtlasSiteKind
} from "../../../data/atlas/atlas";
import { type AtlasMapHandle } from "./map/AtlasMap";
import { DEFAULT_ATLAS_LAYERS,atlasLayerForSite,atlasSitesForLayers } from "../../../utils/features/atlas/atlasStrategy";
import { ATLAS_PANEL_COLLAPSED_KEY,atlasPanelCollapsedAfterPick,atlasPanelStartsCollapsed } from "../../../utils/features/atlas/atlasList";

/**
 * ATLAS — UAMY's operating footprint and the sites around it, from the world
 * down to a single property. One map and one dataset serve every level: the
 * World tab and each region tab are camera frames over the same map, and
 * clicking a region badge, a row or a marker moves through the same hierarchy.
 *
 * Static data and bundled geometry only, so this page renders the same in the
 * desktop app and as a plain web page. A build adds its own actions beside
 * the region tabs (the desktop's CSV export) through `regionActions`; nothing
 * private is imported here.
 *
 * The panel toolbar holds only the ANTIMONY title; the page's one control row
 * under it reads kinds and layers | operators and feed | actions and regions,
 * and wraps the regions onto a second line only when the row runs out of room.
 */

/** Whether the site rail is folded away, so the map keeps the full width. Folded on first use. */
function readPanelCollapsed(): boolean {
  try {
    return atlasPanelStartsCollapsed(window.localStorage.getItem(ATLAS_PANEL_COLLAPSED_KEY));
  } catch {
    return atlasPanelStartsCollapsed(null);
  }
}

export function Atlas({ regionActions }: { regionActions?: ReactNode } = {}) {
  const pageRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<AtlasMapHandle | null>(null);
  const panelToggleRef = useRef<HTMLButtonElement | null>(null);
  const shouldRestorePanelFocus = useRef(false);
  const [scope, setScope] = useState<AtlasRegionId | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hiddenKinds, setHiddenKinds] = useState<ReadonlySet<AtlasSiteKind>>(() => new Set());
  const [showHome, setShowHome] = useState(true);
  const [showPeers, setShowPeers] = useState(true);
  const [showFeed, setShowFeed] = useState(true);
  const [layers, setLayers] = useState<{ archive: boolean; adjacent: boolean }>({ ...DEFAULT_ATLAS_LAYERS });
  const [panelCollapsed, setPanelCollapsed] = useState(readPanelCollapsed);
  const [inspectorAvailable, setInspectorAvailable] = useState(true);
  useLayoutEffect(() => {
    const page = pageRef.current;
    if (!page || typeof ResizeObserver === "undefined") return;
    const measure = () => setInspectorAvailable(page.clientWidth >= 760);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(page);
    return () => observer.disconnect();
  }, []);
  const [guideOpen, setGuideOpen] = useState(false);
  const guideOpenRef = useRef(false);
  guideOpenRef.current = guideOpen;
  const guideButtonRef = useRef<HTMLButtonElement | null>(null);
  const shouldRestoreGuideFocus = useRef(false);
  const closeGuide = useCallback(() => {
    shouldRestoreGuideFocus.current = true;
    setGuideOpen(false);
  }, []);
  useEffect(() => {
    if (guideOpen || !shouldRestoreGuideFocus.current) return;
    shouldRestoreGuideFocus.current = false;
    guideButtonRef.current?.focus();
  }, [guideOpen]);

  const togglePanel = useCallback(() => {
    shouldRestorePanelFocus.current = true;
    setPanelCollapsed((collapsed) => {
      const next = !collapsed;
      try {
        window.localStorage.setItem(ATLAS_PANEL_COLLAPSED_KEY, next ? "1" : "0");
      } catch {
        // Expected fallback: Keep the panel choice for this session when localStorage is disabled.
      }
      return next;
    });
  }, []);

  useEffect(() => {
    if (!shouldRestorePanelFocus.current) return;
    shouldRestorePanelFocus.current = false;
    panelToggleRef.current?.focus();
  }, [panelCollapsed]);

  const selected = selectedId ? ATLAS_SITE_BY_ID.get(selectedId) ?? null : null;
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;

  const visible = useMemo(
    () => atlasSitesForLayers(ATLAS_SITES, layers).filter((s) => !hiddenKinds.has(s.kind) && (isHomeSite(s) ? showHome : showPeers)),
    [hiddenKinds, showHome, showPeers, layers],
  );

  const drawn = visible;
  useEffect(() => {
    if (selectedId && !visible.some(site => site.id === selectedId)) setSelectedId(null);
    if (hoveredId && !visible.some(site => site.id === hoveredId)) setHoveredId(null);
  }, [visible, selectedId, hoveredId]);

  const links = useMemo(() => {
    if (!showFeed) return [];
    const ids = new Set(drawn.map((s) => s.id));
    return ATLAS_LINKS.filter((l) => ids.has(l.from) && ids.has(l.to));
  }, [drawn, showFeed]);

  const listed = useMemo(() => (scope ? visible.filter((s) => s.region === scope) : visible), [visible, scope]);

  const chooseScope = useCallback((next: AtlasRegionId | null) => {
    setScope(next);
    setHoveredId(null);
    setSelectedId((id) => {
      const site = id ? ATLAS_SITE_BY_ID.get(id) : undefined;
      return site && (next === null || site.region === next) ? id : null;
    });
    if (next) mapRef.current?.frameRegion(next);
    else mapRef.current?.frameWorld();
  }, []);

  /**
   * Select a site. One outside the region in view takes the scope with it — to
   * its own region, or to the world if it has none — so the list behind the
   * readout always matches where the map is. From the rail it also flies there;
   * from the map it is already on screen.
   */
  const selectSite = useCallback(
    (id: string | null, fly: boolean) => {
      const site = id ? ATLAS_SITE_BY_ID.get(id) : undefined;
      // Picking swaps the rail's content out from under the pointer, so the
      // row or marker that set the hover never reports leaving it.
      setHoveredId(null);
      if (!site) {
        setSelectedId(null);
        return;
      }
      const layer = atlasLayerForSite(site);
      if (layer !== "strategic") setLayers(previous => ({ ...previous, [layer]: true }));
      setSelectedId(site.id);
      if (scope !== null && site.region !== scope) setScope(site.region ?? null);
      // A pick opens a folded rail so the readout shows at once. Not stored: the
      // saved choice still decides how the next visit starts.
      if (inspectorAvailable && panelCollapsed) {
        setPanelCollapsed(collapsed => atlasPanelCollapsedAfterPick(collapsed, true));
        // The map loses the rail's width; keep the marker just clicked on screen.
        if (!fly) mapRef.current?.keepInView(site.id);
      }
      if (fly) mapRef.current?.focusSite(site.id);
    },
    [scope, panelCollapsed, inspectorAvailable],
  );

  const toggleKind = (kind: AtlasSiteKind) =>
    setHiddenKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });

  // Escape closes the readout, unless it is on its way to a field or the guide
  // is open (its own Escape closes only the guide).
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || !selectedRef.current || guideOpenRef.current) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      event.preventDefault();
      setSelectedId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return renderAtlas({
    pageRef, hiddenKinds, toggleKind, scope, showHome, showPeers, layers, setLayers, setShowHome,
    setShowPeers, showFeed, setShowFeed, guideButtonRef, setGuideOpen, regionActions, chooseScope,
    mapRef, drawn, links, selectedId, hoveredId, inspectorAvailable, panelCollapsed, selectSite,
    setHoveredId, panelToggleRef, togglePanel, listed, selected, setSelectedId, guideOpen, closeGuide,
  });
}
