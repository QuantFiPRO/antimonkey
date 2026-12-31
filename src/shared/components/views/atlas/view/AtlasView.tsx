import { ATLAS_KIND_LABEL,ATLAS_REGIONS,ATLAS_SITES,isHomeSite,type AtlasRegionId,type AtlasSiteKind } from "../../../../data/atlas/atlas";
import { AtlasMap,type AtlasMapHandle } from "../map/AtlasMap";
import { AtlasInspector } from "../inspector/AtlasInspector";
import { AtlasGlyphIcon } from "../inspector/AtlasGlyph";
import { AmButton } from "../../../ui";
import { AtlasGuideModal } from "../inspector/AtlasGuideModal";
import { BookOpen } from "lucide-react";
import { atlasLayerForSite } from "../../../../utils/features/atlas/atlasStrategy";
import type { AtlasSite,AtlasLink } from "../../../../data/atlas/inventory/atlasTypes";
import type { CSSProperties } from "react";

/** The toggle's swatch: brand red for UAMY and its feed lines, neutral for peers. */
const swatch = (color: string) => ({ "--swatch": color }) as CSSProperties;
const HOME_RED = "#f01414";
const PEER_GREY = "#b8b8b8";

/** The Smelters toggle's tooltip: what a smelter's size on the map means. */
const SMELTER_SIZE_LEGEND =
  "Smelters. Size shows a disclosed facility nameplate capacity in t Sb metal/y (log scale, up to 1.5×); every other smelter is drawn at one standard size. UAMY's own smelters carry a red furnace mouth.";

interface RenderAtlasOptions {
  pageRef: React.RefObject<HTMLDivElement | null>;
  hiddenKinds: ReadonlySet<AtlasSiteKind>;
  toggleKind: (kind: AtlasSiteKind) => void;
  scope: AtlasRegionId | null;
  showHome: boolean;
  showPeers: boolean;
  layers: { archive: boolean; adjacent: boolean; };
  setLayers: React.Dispatch<React.SetStateAction<{ archive: boolean; adjacent: boolean; }>>;
  setShowHome: React.Dispatch<React.SetStateAction<boolean>>;
  setShowPeers: React.Dispatch<React.SetStateAction<boolean>>;
  showFeed: boolean;
  setShowFeed: React.Dispatch<React.SetStateAction<boolean>>;
  guideButtonRef: React.RefObject<HTMLButtonElement | null>;
  setGuideOpen: React.Dispatch<React.SetStateAction<boolean>>;
  regionActions: React.ReactNode;
  chooseScope: (next: AtlasRegionId | null) => void;
  mapRef: React.RefObject<AtlasMapHandle | null>;
  drawn: AtlasSite[];
  links: AtlasLink[];
  selectedId: string | null;
  hoveredId: string | null;
  inspectorAvailable: boolean;
  panelCollapsed: boolean;
  selectSite: (id: string | null, fly: boolean) => void;
  setHoveredId: React.Dispatch<React.SetStateAction<string | null>>;
  panelToggleRef: React.RefObject<HTMLButtonElement | null>;
  togglePanel: () => void;
  listed: AtlasSite[];
  selected: AtlasSite | null;
  setSelectedId: React.Dispatch<React.SetStateAction<string | null>>;
  guideOpen: boolean;
  closeGuide: () => void;
}

export function renderAtlas({
  pageRef, hiddenKinds, toggleKind, scope, showHome, showPeers, layers, setLayers, setShowHome,
  setShowPeers, showFeed, setShowFeed, guideButtonRef, setGuideOpen, regionActions, chooseScope, mapRef,
  drawn, links, selectedId, hoveredId, inspectorAvailable, panelCollapsed, selectSite, setHoveredId,
  panelToggleRef, togglePanel, listed, selected, setSelectedId, guideOpen, closeGuide,
}: RenderAtlasOptions) {
  return (
    <div ref={pageRef} className="atlas-page">
      <div className="am-page-head atlas-head">
        <div className="atlas-head-start" role="group" aria-label="Site kinds and layers">
          {(["mine", "project", "smelter", "processing"] as const).map((kind) => (
            <AmButton
              key={kind}
              className={`am-toggle atlas-kind-toggle${hiddenKinds.has(kind) ? "" : " active"}`}
              aria-pressed={!hiddenKinds.has(kind)}
              title={kind === "smelter" ? SMELTER_SIZE_LEGEND : undefined}
              onClick={() => toggleKind(kind)}
            >
              <AtlasGlyphIcon kind={kind} size={11} />
              <span>{ATLAS_KIND_LABEL[kind]}{kind === "processing" ? "" : "s"}</span>
            </AmButton>
          ))}
          {(["archive", "adjacent"] as const).filter(layer => ATLAS_SITES.some(site => atlasLayerForSite(site) === layer && (scope === null || site.region === scope) && !hiddenKinds.has(site.kind) && (isHomeSite(site) ? showHome : showPeers))).map(layer => <AmButton key={layer}
            className={`am-toggle atlas-layer-toggle${layers[layer] ? " active" : ""}`} aria-pressed={layers[layer]}
            aria-label={layer === "archive" ? "Occurrences" : "Adjacent assets"}
            onClick={() => setLayers(previous => ({ ...previous, [layer]: !previous[layer] }))}>
            {layer === "archive" ? "Occurrences" : <span>Adjacent<span className="atlas-label-extra"> assets</span></span>}
          </AmButton>)}
        </div>
        <div className="atlas-head-center" role="group" aria-label="Operators and feed">
          <AmButton
            className={`am-toggle${showHome ? " active" : ""}`}
            style={swatch(HOME_RED)}
            aria-pressed={showHome}
            onClick={() => setShowHome((v) => !v)}
          >
            UAMY
          </AmButton>
          <AmButton
            className={`am-toggle${showPeers ? " active" : ""}`}
            style={swatch(PEER_GREY)}
            aria-pressed={showPeers}
            onClick={() => setShowPeers((v) => !v)}
          >
            Peers
          </AmButton>
          <AmButton
            className={`am-toggle atlas-feed-toggle${showFeed ? " active" : ""}`}
            style={swatch(HOME_RED)}
            aria-pressed={showFeed}
            title="Sourced current and dated planned/historic feed routes"
            onClick={() => setShowFeed((v) => !v)}
          >
            Feed
          </AmButton>
        </div>
        <div className="atlas-head-regions">
          <div className="atlas-head-actions">
            <AmButton
              ref={guideButtonRef}
              className="am-icon-btn atlas-guide-btn"
              title="How to read this map"
              aria-label="How to read the Antimony map"
              aria-haspopup="dialog"
              onClick={() => setGuideOpen(true)}
            >
              <BookOpen aria-hidden="true" />
            </AmButton>
            {regionActions}
          </div>
          <div className="am-tabs" role="tablist" aria-label="Region">
            <AmButton
              className={`am-tab${scope === null ? " active" : ""}`}
              role="tab"
              aria-selected={scope === null}
              onClick={() => chooseScope(null)}
            >
              World
            </AmButton>
            {ATLAS_REGIONS.map((region) => (
              <AmButton
                key={region.id}
                className={`am-tab${scope === region.id ? " active" : ""}`}
                role="tab"
                aria-selected={scope === region.id}
                onClick={() => chooseScope(region.id)}
              >
                {region.label}
              </AmButton>
            ))}
          </div>
        </div>
      </div>

      <div className="atlas-body">
        <AtlasMap
          ref={mapRef}
          sites={drawn}
          links={links}
          scope={scope}
          selectedId={selectedId}
          hoveredId={hoveredId}
          readoutOpen={inspectorAvailable && !panelCollapsed}
          onSelect={(id) => selectSite(id, false)}
          onHover={setHoveredId}
          onRegion={chooseScope}
        />
        {inspectorAvailable && (panelCollapsed ? (
          <aside className="atlas-inspector-restore">
            <AmButton
              ref={panelToggleRef}
              className="am-icon-btn atlas-panel-toggle atlas-panel-restore"
              title="Show site panel"
              tooltipPlacement="left"
              aria-label="Show site panel"
              aria-expanded={false}
              onClick={togglePanel}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </AmButton>
          </aside>
        ) : (
          <AtlasInspector
            scope={scope}
            sites={listed}
            selected={selected}
            hoveredId={hoveredId}
            onSelect={(id) => selectSite(id, true)}
            onBack={() => setSelectedId(null)}
            onHover={setHoveredId}
            onTogglePanel={togglePanel}
            panelToggleRef={panelToggleRef}
          />
        ))}
      </div>
      {guideOpen && <AtlasGuideModal onClose={closeGuide} />}
    </div>
  );
}
