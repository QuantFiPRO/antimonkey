import { memo } from "react";
import { atlasGradeLabel } from "../../../../../data/atlas/inventory/antimony/atlasAntimony";
import { ATLAS_KIND_LABEL,ATLAS_REGIONS,isHomeSite,operatorOf,type AtlasRegion,type AtlasRegionId,type AtlasSite } from "../../../../../data/atlas/atlas";
import {
centroid,
clusterByDistance,
estimateTextWidth,
relativeZoom,
spiderOffsets,
toScreen,
type Box,
type Camera,
type Point,
type ScreenItem,
type Viewport,
} from "../../../../../utils/features/atlas/geo/atlasGeo";
import { basemapFrame,type BasemapLayer } from "../../../../../utils/features/atlas/geo/atlasBasemap";
import { atlasCapacityLabel,atlasLayerForSite,atlasMarkerDiameter,atlasMarkerSizeNote } from "../../../../../utils/features/atlas/atlasStrategy";

const GATHER_BELOW = 2;
/** From this zoom, once the map is still, the 1:50m coast and the state lines draw. */
export const DETAIL_FROM = 2.5;
/** Markers closer than this many px group. */
const CLUSTER_PX = 16;
/** A group this size or smaller fans out around its point; larger shows a count. */
const FAN_MAX = 6;
export const LABEL_FONT = 10;

interface SiteMark {
  site: AtlasSite;
  x: number;
  y: number;
  /** The shared point a fanned-out marker hangs from. */
  fan?: Point;
}

interface CountMark {
  key: string;
  ids: string[];
  x: number;
  y: number;
  home: boolean;
}

interface RegionMark {
  region: AtlasRegion;
  x: number;
  y: number;
  count: number;
  home: boolean;
  label: { x: number; anchor: "start" | "end"; text: string; box: Box };
}

export interface MarkLayout {
  gathered: boolean;
  sites: SiteMark[];
  counts: CountMark[];
  regions: RegionMark[];
  /** The true shared point of each fan, drawn as a small square under its legs. */
  hubs: Point[];
  /** Where each drawn site currently shows — its marker, fan slot or badge. */
  at: Map<string, Point>;
  /**
   * Where a flow line meets each site: `at`, except for a site gathered into
   * a region badge, whose line keeps its true position — a region badge can
   * sit far from some of its sites (Canada's is near Quebec; Maxus is in BC).
   */
  linkAt: Map<string, Point>;
}


export function layoutMarks(
  sites: readonly AtlasSite[],
  planeOf: ReadonlyMap<string, Point>,
  cam: Camera,
  vp: Viewport,
): MarkLayout {
  const gathered = relativeZoom(cam, vp) < GATHER_BELOW;
  const siteById = new Map(sites.map((site) => [site.id, site]));
  const at = new Map<string, Point>();
  const linkAt = new Map<string, Point>();
  const regions: RegionMark[] = [];
  const hubs: Point[] = [];
  const loose: AtlasSite[] = [];

  if (gathered) {
    // Only geology/prospect inventory gathers. Mines and conversion facilities
    // remain visible at world scale, regardless of their ownership or region.
    const byRegion = new Map<AtlasRegionId, AtlasSite[]>();
    for (const site of sites) {
      if (site.region && (atlasLayerForSite(site) === "archive" || (site.kind === "project" && atlasMarkerDiameter(site) < 9) || site.kind === "occurrence")) {
        const members = byRegion.get(site.region);
        if (members) members.push(site);
        else byRegion.set(site.region, [site]);
      } else {
        loose.push(site);
      }
    }
    for (const region of ATLAS_REGIONS) {
      const members = byRegion.get(region.id);
      if (!members?.length) continue;
      const [x, y] = toScreen(cam, vp, centroid(members.map((s) => planeOf.get(s.id)!)));
      const text = region.label.toUpperCase();
      const w = estimateTextWidth(text, 9) + 2;
      const right = x + 13 + w <= vp.width - 4;
      const lx = right ? x + 13 : x - 13;
      regions.push({
        region,
        x,
        y,
        count: members.length,
        home: members.some(isHomeSite),
        label: {
          x: lx,
          anchor: right ? "start" : "end",
          text,
          box: right ? { x0: lx, y0: y - 7, x1: lx + w, y1: y + 7 } : { x0: lx - w, y0: y - 7, x1: lx, y1: y + 7 },
        },
      });
      for (const s of members) {
        at.set(s.id, [x, y]);
        linkAt.set(s.id, toScreen(cam, vp, planeOf.get(s.id)!));
      }
    }
  } else {
    loose.push(...sites);
  }

  const items: ScreenItem[] = loose.map((site) => {
    const [x, y] = toScreen(cam, vp, planeOf.get(site.id)!);
    return { id: site.id, x, y, radius: atlasMarkerDiameter(site) / 2 };
  });
  const itemById = new Map(items.map((item) => [item.id, item]));
  const marks: SiteMark[] = [];
  const counts: CountMark[] = [];

  // Archive clusters cannot swallow a strategic hub, even at deep zoom.
  const strata = [items.filter(item => atlasLayerForSite(siteById.get(item.id)!) !== "archive"), items.filter(item => atlasLayerForSite(siteById.get(item.id)!) === "archive")];
  for (const group of strata.flatMap(stratum => clusterByDistance(stratum, CLUSTER_PX))) {
    if (group.length === 1) {
      const item = itemById.get(group[0])!;
      marks.push({ site: siteById.get(item.id)!, x: item.x, y: item.y });
      at.set(item.id, [item.x, item.y]);
      continue;
    }
    const hub = centroid(group.map((id) => [itemById.get(id)!.x, itemById.get(id)!.y] as Point));
    const largest = Math.max(...group.map(id => atlasMarkerDiameter(siteById.get(id)!)));
    if (group.length <= FAN_MAX || group.some(id => atlasMarkerDiameter(siteById.get(id)!) >= 12)) {
      // Circumference approximation alone under-spaces pairs on small rings.
      const gap = largest + 8;
      const offsets = spiderOffsets(group.length, Math.max(gap, gap * Math.PI / (group.length * Math.sin(Math.PI / group.length))));
      hubs.push(hub);
      group.forEach((id, n) => {
        const x = hub[0] + offsets[n][0];
        const y = hub[1] + offsets[n][1];
        marks.push({ site: siteById.get(id)!, x, y, fan: hub });
        at.set(id, [x, y]);
      });
    } else {
      counts.push({
        key: group.join("|"),
        ids: group,
        x: hub[0],
        y: hub[1],
        home: group.some((id) => isHomeSite(siteById.get(id)!)),
      });
      for (const id of group) at.set(id, hub);
    }
  }

  for (const [id, point] of at) if (!linkAt.has(id)) linkAt.set(id, point);
  return { gathered, sites: marks, counts, regions, hubs, at, linkAt };
}

/**
 * The static geography. Memoised: a camera move only changes the parent
 * transform. Both coastlines stay mounted and the unused one is `display:
 * none` — swapping them by prop would re-parse ~900 KB of path data every time
 * the map starts or stops moving.
 */
export const GeoLayers = memo(function GeoLayers({
  coarse,
  fine,
  showFine,
  states,
  showStates,
}: {
  coarse: BasemapLayer | null;
  fine: BasemapLayer | null;
  showFine: boolean;
  states: string | null;
  showStates: boolean;
}) {
  const frame = basemapFrame();
  // The fine coast also stands in if the coarse one never arrived.
  const fineOn = fine !== null && (showFine || coarse === null);
  return (
    <>
      <path className="atlas-sphere" d={frame.sphere} />
      <path className="atlas-graticule" d={frame.graticule} />
      {coarse && (
        <g className={fineOn ? "atlas-geo-off" : undefined}>
          <path className="atlas-land" d={coarse.land} />
          {coarse.adversaries.map(country => <path key={country.id} className="atlas-adversary-country" d={country.path}/>)}
          <path className="atlas-borders" d={coarse.borders} />
        </g>
      )}
      {fine && (
        <g className={fineOn ? undefined : "atlas-geo-off"}>
          <path className="atlas-land" d={fine.land} />
          {fine.adversaries.map(country => <path key={country.id} className="atlas-adversary-country" d={country.path}/>)}
          <path className="atlas-borders" d={fine.borders} />
        </g>
      )}
      {states && <path className={`atlas-states${showStates ? "" : " atlas-geo-off"}`} d={states} />}
    </>
  );
});


export function AtlasTip({ mark, vp }: { mark: SiteMark; vp: Viewport }) {
  const operator = operatorOf(mark.site);
  const grade = atlasGradeLabel(mark.site);
  const sizeNote = atlasMarkerSizeNote(mark.site);
  const flip = mark.x > vp.width - 250;
  const gap = atlasMarkerDiameter(mark.site) / 2 + 8;
  const style = {
    left: flip ? undefined : mark.x + gap,
    right: flip ? vp.width - mark.x + gap : undefined,
    top: Math.min(Math.max(4, mark.y - gap), vp.height - 100),
  };
  return (
    <div className="atlas-tip" style={style} role="tooltip">
      <div className="atlas-tip-name">{mark.site.name}</div>
      <div className="atlas-tip-meta">
        <span>{operator.ticker ?? operator.name}</span>
        <span>{ATLAS_KIND_LABEL[mark.site.kind]}</span>
        {mark.site.status && <span>{mark.site.status}</span>}
      </div>
      {grade && <div className="atlas-tip-grade">{grade}</div>}
      {mark.site.capacity && <div className="atlas-tip-grade">{atlasCapacityLabel(mark.site.capacity)}</div>}
      {sizeNote && <div className="atlas-tip-size">{sizeNote}</div>}
    </div>
  );
}
