import type { MarkLayout } from "./atlasMapLayers";
import { ATLAS_ADVERSARIES } from "../../../../../data/atlas/inventory/atlasCoverage";
import { ATLAS_SITE_BY_ID,isDormantSite,isHomeSite,operatorOf } from "../../../../../data/atlas/atlas";
import { planeTransform,projectLonLat,toScreen,type Point,type PlacedLabel } from "../../../../../utils/features/atlas/geo/atlasGeo";
import { AtlasGlyphShape,atlasGlyphDiameter } from "../../inspector/AtlasGlyph";
import { atlasIsFuture,atlasMarkerDiameter } from "../../../../../utils/features/atlas/atlasStrategy";
import { GeoLayers } from "./atlasMapLayers";
import type { Viewport,Camera } from "../../../../../utils/features/atlas/camera/atlasCamera";
import type { BasemapLayer } from "../../../../../utils/features/atlas/geo/atlasBasemap";
import type { AtlasRegionId } from "../../../../../data/atlas/inventory/atlasTypes";

interface RenderAtlasMapCanvasOptions {
  vp: Viewport | null;
  camera: Camera | null;
  layout: MarkLayout | null;
  coarse: BasemapLayer | null;
  fine: BasemapLayer | null;
  detailed: boolean;
  moving: boolean;
  stateLines: string | null;
  rel: number;
  linkPaths: { key: string; d: string; active: boolean; status: "active" | "planned" | "historic" | undefined; }[];
  selectedAt: Point | null;
  reticleRadius: number;
  onRegion: (id: AtlasRegionId) => void;
  fitGroup: (ids: readonly string[]) => void;
  selectedOperator: string | null;
  selectedId: string | null;
  hoveredId: string | null;
  onSelect: (id: string | null) => void;
  mapHover: React.RefObject<string | null>;
  onHover: (id: string | null) => void;
  labels: PlacedLabel[];
}

export function renderAtlasMapCanvas({
  vp, camera, layout, coarse, fine, detailed, moving, stateLines, rel, linkPaths, selectedAt,
  reticleRadius, onRegion, fitGroup, selectedOperator, selectedId, hoveredId, onSelect, mapHover,
  onHover, labels,
}: RenderAtlasMapCanvasOptions) {
  return vp && camera && layout && (
        <svg className="atlas-svg" width={vp.width} height={vp.height} role="img" aria-label="Global antimony supply-chain map">
          <g transform={planeTransform(camera, vp)}>
            <GeoLayers
              coarse={coarse}
              fine={fine}
              showFine={detailed && !moving}
              states={stateLines}
              showStates={detailed}
            />
          </g>

          <g className="atlas-adversary-marks" aria-label="Adversary countries">
            {ATLAS_ADVERSARIES.map(country => {
              const [x, y] = toScreen(camera, vp, projectLonLat(country.at));
              if (x < 0 || y < 0 || x > vp.width || y > vp.height) return null;
              return <g key={country.id} transform={`translate(${x} ${y})`}>
                <title>{country.label} · Adversary country shading; strategic facilities included</title>
                <svg x={-9} y={-9} width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path d="M8 20h8v-4c3-1 4-3 4-6a8 8 0 0 0-16 0c0 3 1 5 4 6v4Z"/><circle cx="9" cy="10" r="1.4"/><circle cx="15" cy="10" r="1.4"/><path d="m12 12-1 2h2l-1-2ZM10 17v3m4-3v3"/>
                </svg>
                {country.id !== "408" || rel > 2 ? <text y={21} textAnchor="middle">{country.label}</text> : null}
              </g>;
            })}
          </g>
          <g className="atlas-links" aria-hidden="true">
            {linkPaths.map((link) => (
              <path key={link.key} className={`atlas-link${link.active ? " active" : ""}${link.status && link.status !== "active" ? ` ${link.status}` : ""}`} d={link.d} />
            ))}
          </g>

          {selectedAt && (
            <g className="atlas-crosshair" aria-hidden="true">
              <line x1={0} y1={selectedAt[1]} x2={selectedAt[0] - reticleRadius - 4} y2={selectedAt[1]} />
              <line x1={selectedAt[0] + reticleRadius + 4} y1={selectedAt[1]} x2={vp.width} y2={selectedAt[1]} />
              <line x1={selectedAt[0]} y1={0} x2={selectedAt[0]} y2={selectedAt[1] - reticleRadius - 4} />
              <line x1={selectedAt[0]} y1={selectedAt[1] + reticleRadius + 4} x2={selectedAt[0]} y2={vp.height} />
            </g>
          )}

          <g className="atlas-fans" aria-hidden="true">
            {layout.sites.map((m) =>
              m.fan ? <line key={m.site.id} className="atlas-fan-leg" x1={m.fan[0]} y1={m.fan[1]} x2={m.x} y2={m.y} /> : null,
            )}
            {layout.hubs.map(([x, y]) => (
              <rect key={`${x},${y}`} className="atlas-fan-hub" x={x - 1.5} y={y - 1.5} width={3} height={3} />
            ))}
          </g>

          <g className="atlas-marks">
            {layout.regions.map((r) => (
              <g
                key={r.region.id}
                className={`atlas-badge atlas-region-badge${r.home ? " home" : ""}`}
                transform={`translate(${r.x.toFixed(1)} ${r.y.toFixed(1)})`}
                data-atlas-hit=""
                role="button"
                aria-label={`${r.region.label}: ${r.count} sites`}
                onClick={() => onRegion(r.region.id)}
              >
                <rect className="atlas-badge-box" x={-9} y={-9} width={18} height={18} />
                <text className="atlas-badge-count" x={0} y={0}>
                  {r.count}
                </text>
                <text
                  className="atlas-badge-label"
                  x={r.label.x - r.x}
                  y={0}
                  textAnchor={r.label.anchor}
                >
                  {r.label.text}
                </text>
              </g>
            ))}

            {layout.counts.map((c) => (
              <g
                key={c.key}
                className={`atlas-badge${c.home ? " home" : ""}`}
                transform={`translate(${c.x.toFixed(1)} ${c.y.toFixed(1)})`}
                data-atlas-hit=""
                role="button"
                aria-label={`${c.ids.length} sites · zoom in`}
                onClick={() => fitGroup(c.ids)}
              >
                <rect className="atlas-badge-box" x={-9} y={-9} width={18} height={18} />
                <text className="atlas-badge-count" x={0} y={0}>
                  {c.ids.length}
                </text>
              </g>
            ))}

            {layout.sites.map((m) => {
              const home = isHomeSite(m.site);
              const dormant = isDormantSite(m.site);
              const diameter = atlasMarkerDiameter(m.site);
              const hitSize = Math.max(22, diameter + 8);
              const related = selectedOperator !== null && m.site.operator === selectedOperator && m.site.id !== selectedId;
              return (
                <g
                  key={m.site.id}
                  className={`atlas-marker kind-${m.site.kind} ${home ? "home" : "peer"}${m.site.id === selectedId ? " selected" : ""}${
                    m.site.id === hoveredId ? " hovered" : ""
                  }${related ? " related" : ""}${dormant ? " dormant" : ""}${atlasIsFuture(m.site) ? " planned" : ""}`}
                  transform={`translate(${m.x.toFixed(1)} ${m.y.toFixed(1)})`}
                  data-atlas-hit=""
                  role="button"
                  aria-label={`${m.site.name}, ${operatorOf(m.site).ticker ?? operatorOf(m.site).name}${dormant ? ", Dormant" : ""}`}
                  onClick={() => onSelect(m.site.id)}
                  onPointerEnter={() => {
                    mapHover.current = m.site.id;
                    onHover(m.site.id);
                  }}
                  onPointerLeave={() => {
                    mapHover.current = null;
                    onHover(null);
                  }}
                >
                  <rect className="atlas-hit" x={-hitSize / 2} y={-hitSize / 2} width={hitSize} height={hitSize} />
                  <rect className="atlas-marker-halo" x={-diameter / 2 - 3} y={-diameter / 2 - 3} width={diameter + 6} height={diameter + 6} />
                  <g transform={`scale(${diameter / atlasGlyphDiameter(m.site.kind)})`}><AtlasGlyphShape kind={m.site.kind} /></g>
                </g>
              );
            })}
          </g>

          <g className="atlas-labels" aria-hidden="true">
            {labels.map((l) => {
              const site = ATLAS_SITE_BY_ID.get(l.id);
              return (
                <text
                  key={l.id}
                  className={`atlas-label${site && isHomeSite(site) ? " home" : ""}${l.id === selectedId ? " selected" : ""}`}
                  x={l.x}
                  y={l.y}
                  textAnchor={l.anchor}
                >
                  {l.text}
                </text>
              );
            })}
          </g>

          {selectedAt && (
            <g
              className="atlas-reticle"
              transform={`translate(${selectedAt[0].toFixed(1)} ${selectedAt[1].toFixed(1)})`}
              aria-hidden="true"
            >
              <path d={`M${-reticleRadius} ${-reticleRadius + 6}V${-reticleRadius}H${-reticleRadius + 6}M${reticleRadius - 6} ${-reticleRadius}H${reticleRadius}V${-reticleRadius + 6}M${reticleRadius} ${reticleRadius - 6}V${reticleRadius}H${reticleRadius - 6}M${-reticleRadius + 6} ${reticleRadius}H${-reticleRadius}V${reticleRadius - 6}`} />
            </g>
          )}
        </svg>
      );
}
