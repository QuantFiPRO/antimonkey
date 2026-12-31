import { renderAtlasMapCanvas } from "./canvas/AtlasMapCanvas";
import { useEffect,useMemo,useRef } from "react";
import { ATLAS_SITE_BY_ID,siteLabel,type AtlasLink } from "../../../../data/atlas/atlas";
import {
arcPath,
fitBox,
placeLabels,pointsBox,
projectLonLat,
relativeZoom,type LabelRequest,
type Point,
type ScreenItem
} from "../../../../utils/features/atlas/geo/atlasGeo";
import { atlasMarkerDiameter,atlasReticleRadius,atlasSiteProminence } from "../../../../utils/features/atlas/atlasStrategy";
import { AmButton } from "../../../ui";
import { layoutMarks,LABEL_FONT,DETAIL_FROM,AtlasTip } from "./canvas/atlasMapLayers";
import type { AtlasMapProps } from "./atlasMapTypes";
import { useAtlasCamera } from "./camera/useAtlasCamera";

export { layoutMarks } from "./canvas/atlasMapLayers";
export type { AtlasMapHandle } from "./atlasMapTypes";

export function AtlasMap({
  ref,
  sites,
  links,
  scope,
  selectedId,
  hoveredId,
  readoutOpen = true,
  onSelect,
  onHover,
  onRegion,
}: AtlasMapProps) {
  const {
    containerRef, readoutRef, vp, camera, moving, dragging, coarse, fine, stateLines, basemapFailed,
    vpRef, suppressGestureClick, flyTo, zoomCentre, resetView, updateReadout, onPointerDown,
    onPointerMove, endPointer, onDoubleClick,
  } = useAtlasCamera({
    scope, onSelect, selectedId, onRegion, ref,
  });

  // ─── Layout ───────────────────────────────────────────────────────────────

  const planeOf = useMemo(() => new Map(sites.map((s) => [s.id, projectLonLat(s.at)] as const)), [sites]);

  const layout = useMemo(
    () => (camera && vp ? layoutMarks(sites, planeOf, camera, vp) : null),
    [sites, planeOf, camera, vp],
  );

  const selectedSite = selectedId ? ATLAS_SITE_BY_ID.get(selectedId) ?? null : null;
  const selectedOperator = selectedSite?.operator ?? null;
  // Wherever the selection shows right now — its marker, its fan slot, or the
  // badge it is folded into — so the reticle never loses it on a zoom-out.
  const selectedAt = selectedId ? layout?.at.get(selectedId) ?? null : null;
  const reticleRadius = atlasReticleRadius(selectedSite ? atlasMarkerDiameter(selectedSite) : 18);

  const linkPaths = useMemo(() => {
    if (!layout) return [];
    // Flows whose ends land on the same screen points draw once. Keyed by the
    // first flow's ids, not by coordinates, so a camera move never remounts
    // a path (which would restart its dash animation).
    const byEnds = new Map<string, { key: string; d: string; active: boolean; status: AtlasLink["status"] }>();
    for (const link of links) {
      const a = layout.linkAt.get(link.from);
      const b = layout.linkAt.get(link.to);
      if (!a || !b || Math.hypot(a[0] - b[0], a[1] - b[1]) < 4) continue;
      const ends = `${Math.round(a[0])},${Math.round(a[1])}>${Math.round(b[0])},${Math.round(b[1])}:${link.status}`;
      const active = link.from === selectedId || link.to === selectedId;
      const drawn = byEnds.get(ends);
      if (drawn) drawn.active ||= active;
      else byEnds.set(ends, { key: `${link.from}>${link.to}`, d: arcPath(a, b), active, status: link.status });
    }
    return [...byEnds.values()];
  }, [layout, links, selectedId]);

  // A marker the pointer was on can fold into a badge on a zoom-out and never
  // see its pointer leave; drop that hover so the rail row does not stay lit.
  const mapHover = useRef<string | null>(null);
  useEffect(() => {
    const id = mapHover.current;
    if (id && layout && !layout.sites.some((m) => m.site.id === id)) {
      mapHover.current = null;
      onHover(null);
    }
  }, [layout, onHover]);

  const labels = useMemo(() => {
    if (!layout || !vp || moving) return [];
    const requests: LabelRequest[] = layout.sites.map((m) => ({
      id: m.site.id,
      x: m.x,
      y: m.y,
      text: siteLabel(m.site),
      priority: m.site.id === selectedId ? 100 : m.site.id === hoveredId ? 90 : atlasSiteProminence(m.site),
      radius: atlasMarkerDiameter(m.site) / 2,
    }));
    const obstacles: ScreenItem[] = [
      ...layout.sites.map((m) => ({ id: m.site.id, x: m.x, y: m.y, radius: atlasMarkerDiameter(m.site) / 2 + 2 })),
      ...layout.counts.map((c) => ({ id: c.key, x: c.x, y: c.y })),
      ...layout.regions.map((r) => ({ id: r.region.id, x: r.x, y: r.y })),
    ];
    return placeLabels(requests, obstacles, vp, {
      fontSize: LABEL_FONT,
      gap: 10,
      markerRadius: 8,
      blocked: layout.regions.map((r) => r.label.box),
    });
  }, [layout, vp, moving, selectedId, hoveredId]);

  const rel = camera && vp ? relativeZoom(camera, vp) : 1;
  const detailed = rel >= DETAIL_FROM;
  // With the rail open the selected site's readout is already on screen, and a
  // hover card beside its reticle would only cover its label. With the rail
  // folded away the card is all there is, so the selected site gets one too.
  const tipId = hoveredId ?? (!readoutOpen ? selectedId : null);
  const hoveredMark =
    !moving && tipId && (tipId !== selectedId || !readoutOpen)
      ? layout?.sites.find((m) => m.site.id === tipId) ?? null
      : null;

  const fitGroup = (ids: readonly string[]) => {
    const view = vpRef.current;
    if (!view) return;
    const points = ids.map((id) => planeOf.get(id)).filter((p): p is Point => Boolean(p));
    if (points.length) flyTo(fitBox(pointsBox(points), view, 64));
  };

  return (
    <div
      ref={containerRef}
      className={`atlas-map${dragging ? " dragging" : ""}${moving ? " moving" : ""}${selectedAt ? " has-selection" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endPointer(e, false)}
      onPointerCancel={(e) => endPointer(e, true)}
      onPointerLeave={() => updateReadout(null)}
      onDoubleClick={onDoubleClick}
      onClickCapture={event => {
        if (!suppressGestureClick.current || event.detail === 0) return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {renderAtlasMapCanvas({
        vp, camera, layout, coarse, fine, detailed, moving, stateLines, rel, linkPaths, selectedAt,
        reticleRadius, onRegion, fitGroup, selectedOperator, selectedId, hoveredId, onSelect, mapHover,
        onHover, labels,
      })}

      {hoveredMark && vp && <AtlasTip mark={hoveredMark} vp={vp} />}

      <div className="atlas-controls">
        <AmButton className="am-icon-btn" title="Zoom in (+)" tooltipPlacement="left" aria-label="Zoom in" onClick={() => zoomCentre(1.6)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </AmButton>
        <AmButton className="am-icon-btn" title="Zoom out (−)" tooltipPlacement="left" aria-label="Zoom out" onClick={() => zoomCentre(1 / 1.6)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </AmButton>
        <AmButton className="am-icon-btn" title="Reset view (0)" tooltipPlacement="left" aria-label="Reset view" onClick={resetView}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square">
            <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
          </svg>
        </AmButton>
      </div>

      <div className="atlas-readout" aria-hidden="true">
        <span ref={readoutRef} />
        <span className="atlas-readout-zoom">×{rel < 10 ? rel.toFixed(1) : Math.round(rel)}</span>
      </div>

      {basemapFailed && !fine && <div className="atlas-map-status">Base map unavailable</div>}
    </div>
  );
}
