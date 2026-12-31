import { type Viewport,type Box,type Camera,baseZoom,clamp,PLANE_HEIGHT,projectLonLat,PLANE_WIDTH } from "./atlasCamera";

export const WORLD_VIEW_ZOOM = 1.2;

/**
 * How far the World tab's opening frame lowers the map, as a share of the view
 * height (the camera sits that much further north). Antarctica then runs off
 * the bottom edge instead of filling the foot of the view (owner request,
 * 2026-10-15). World tab only; region frames are untouched.
 */
export const WORLD_VIEW_DROP = 0.08;

/**
 * The lowering stops once the view's bottom edge reaches this latitude, so
 * Antarctica's coast always stays in view as a band along the bottom.
 */
export const WORLD_VIEW_SOUTH_EDGE_LAT = -72;

/**
 * The World tab's view: WORLD_VIEW_ZOOM × the base fit, so the globe reads
 * larger — but never so deep that `content` (the footprint of the drawn sites)
 * loses its `padding` px of margin, and never shallower than the base fit.
 * Along an axis where the zoomed view is smaller than the plane it centres on
 * the content (held inside the plane's edges), so what the extra zoom trims is
 * open ocean at the projection's ends rather than a site; along an axis that
 * still shows the whole plane it stays centred on the plane. Then the map is
 * lowered by WORLD_VIEW_DROP, never past WORLD_VIEW_SOUTH_EDGE_LAT and never so
 * far that the southernmost site loses its margin.
 */
export function worldViewCamera(vp: Viewport, content: Box, padding = 28): Camera {
  const base = baseZoom(vp);
  const fit = Math.min(
    (vp.width - 2 * padding) / Math.max(content.x1 - content.x0, 1e-6),
    (vp.height - 2 * padding) / Math.max(content.y1 - content.y0, 1e-6),
  );
  const k = Math.max(base, Math.min(base * WORLD_VIEW_ZOOM, fit));
  const centre = (lo: number, hi: number, size: number, half: number) =>
    2 * half >= size ? size / 2 : clamp((lo + hi) / 2, half, size - half);
  const halfHeight = vp.height / (2 * k);
  const centred = centre(content.y0, content.y1, PLANE_HEIGHT, halfHeight);
  const southEdge = projectLonLat([0, WORLD_VIEW_SOUTH_EDGE_LAT])[1];
  const lowest = Math.max(
    southEdge - halfHeight, // the bottom edge rests on the south-edge latitude
    content.y1 - (halfHeight - padding / k), // the southernmost site keeps its margin
  );
  const lowered = Math.max(centred - (WORLD_VIEW_DROP * vp.height) / k, lowest);
  return {
    cx: centre(content.x0, content.x1, PLANE_WIDTH, vp.width / (2 * k)),
    cy: clamp(Math.min(centred, lowered), 0, PLANE_HEIGHT),
    k,
  };
}

/** Zoom inside the allowed range and a centre that stays on the map. */
