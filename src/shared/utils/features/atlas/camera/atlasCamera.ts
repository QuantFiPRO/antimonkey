import { geoNaturalEarth1,type GeoProjection } from "d3-geo";
import type { LonLat } from "../../../../data/atlas/atlas";

/**
 * Geometry for the Atlas map, kept free of React and the DOM so it can be
 * tested and reused by any surface that draws the same map.
 *
 * Every layer is drawn in one projected plane: the whole sphere in Natural
 * Earth, fitted into PLANE_WIDTH × PLANE_HEIGHT units. The world view and all
 * the regional views are that same plane seen through a camera, so moving
 * from the world to a region is a camera move over one map, never a switch to
 * a different one.
 */

export const PLANE_WIDTH = 960;
export const PLANE_HEIGHT = 500;

/** How much of the viewport the whole world takes at the base zoom. Under 1 leaves a little air around the globe. */
export const WORLD_FILL = 0.94;
/** Zoom range, relative to the base zoom that fits the world. */
export const MIN_ZOOM = 0.85;
export const MAX_ZOOM = 48;

export type Point = readonly [x: number, y: number];

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Viewport {
  width: number;
  height: number;
}

/**
 * Where the camera looks: the plane point at the viewport's centre and the
 * scale in screen pixels per plane unit. Keeping the centre (not a corner)
 * means a resize leaves the view where it was.
 */
export interface Camera {
  cx: number;
  cy: number;
  k: number;
}

let projection: GeoProjection | null = null;

export function atlasProjection(): GeoProjection {
  if (!projection) {
    projection = geoNaturalEarth1().fitExtent(
      [
        [0, 0],
        [PLANE_WIDTH, PLANE_HEIGHT],
      ],
      { type: "Sphere" },
    );
  }
  return projection;
}

export function projectLonLat(at: LonLat): Point {
  const p = atlasProjection()([at[0], at[1]]);
  if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
    throw new Error(`Cannot project ${at[0]}, ${at[1]}`);
  }
  return [p[0], p[1]];
}

/** Plane point back to longitude/latitude, or null off the sphere. */
export function invertPoint(p: Point): LonLat | null {
  const ll = atlasProjection().invert?.([p[0], p[1]]);
  if (!ll || !Number.isFinite(ll[0]) || !Number.isFinite(ll[1])) return null;
  if (Math.abs(ll[0]) > 180 || Math.abs(ll[1]) > 90) return null;
  return [ll[0], ll[1]];
}

export const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

// ─── Camera ─────────────────────────────────────────────────────────────────

export function baseZoom(vp: Viewport): number {
  return Math.min(vp.width / PLANE_WIDTH, vp.height / PLANE_HEIGHT) * WORLD_FILL;
}

export function relativeZoom(cam: Camera, vp: Viewport): number {
  return cam.k / baseZoom(vp);
}

/** The base fit: the whole sphere, centred. Every relative zoom is measured from it. */
export function worldCamera(vp: Viewport): Camera {
  return { cx: PLANE_WIDTH / 2, cy: PLANE_HEIGHT / 2, k: baseZoom(vp) };
}

export function clampCamera(cam: Camera, vp: Viewport): Camera {
  const base = baseZoom(vp);
  return {
    cx: clamp(cam.cx, 0, PLANE_WIDTH),
    cy: clamp(cam.cy, 0, PLANE_HEIGHT),
    k: clamp(cam.k, base * MIN_ZOOM, base * MAX_ZOOM),
  };
}

export function toScreen(cam: Camera, vp: Viewport, p: Point): Point {
  return [(p[0] - cam.cx) * cam.k + vp.width / 2, (p[1] - cam.cy) * cam.k + vp.height / 2];
}

export function toPlane(cam: Camera, vp: Viewport, s: Point): Point {
  return [(s[0] - vp.width / 2) / cam.k + cam.cx, (s[1] - vp.height / 2) / cam.k + cam.cy];
}

/** SVG transform that draws plane units at the camera's position and scale. */
export function planeTransform(cam: Camera, vp: Viewport): string {
  const tx = vp.width / 2 - cam.cx * cam.k;
  const ty = vp.height / 2 - cam.cy * cam.k;
  return `translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${cam.k.toFixed(5)})`;
}

export function panBy(cam: Camera, vp: Viewport, dx: number, dy: number): Camera {
  return clampCamera({ cx: cam.cx - dx / cam.k, cy: cam.cy - dy / cam.k, k: cam.k }, vp);
}

/**
 * The same zoom, panned the least distance that puts plane point `p` at least
 * `margin` px inside the view. A point already in view leaves the camera as it is.
 */
export function cameraRevealing(cam: Camera, vp: Viewport, p: Point, margin: number): Camera {
  const [sx, sy] = toScreen(cam, vp, p);
  const inset = (value: number, size: number) => {
    const m = Math.min(margin, size / 2);
    return value < m ? value - m : value > size - m ? value - (size - m) : 0;
  };
  const dx = inset(sx, vp.width), dy = inset(sy, vp.height);
  return dx === 0 && dy === 0 ? cam : panBy(cam, vp, -dx, -dy);
}

/** Zoom by `factor`, keeping the plane point under `anchor` (screen px) still. */
export function zoomAround(cam: Camera, vp: Viewport, anchor: Point, factor: number): Camera {
  const base = baseZoom(vp);
  const k = clamp(cam.k * factor, base * MIN_ZOOM, base * MAX_ZOOM);
  const p = toPlane(cam, vp, anchor);
  return clampCamera(
    {
      cx: p[0] - (anchor[0] - vp.width / 2) / k,
      cy: p[1] - (anchor[1] - vp.height / 2) / k,
      k,
    },
    vp,
  );
}

/**
 * The camera that shows `box` whole, `padding` screen px in from every edge,
 * no deeper than `maxRelative` × the base zoom.
 */
export function fitBox(box: Box, vp: Viewport, padding = 36, maxRelative = MAX_ZOOM): Camera {
  const w = Math.max(box.x1 - box.x0, 1e-6);
  const h = Math.max(box.y1 - box.y0, 1e-6);
  const k = Math.min((vp.width - 2 * padding) / w, (vp.height - 2 * padding) / h);
  return clampCamera(
    {
      cx: (box.x0 + box.x1) / 2,
      cy: (box.y0 + box.y1) / 2,
      k: Math.min(Math.max(k, 1e-6), baseZoom(vp) * maxRelative),
    },
    vp,
  );
}

export function pointsBox(points: readonly Point[]): Box {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

/**
 * A longitude/latitude rectangle's footprint in the plane. Natural Earth bends
 * meridians, so the edges are sampled rather than just the four corners.
 */
export function lonLatBox(bounds: readonly [LonLat, LonLat]): Box {
  const [[west, south], [east, north]] = bounds;
  const points: Point[] = [];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const lon = west + ((east - west) * i) / steps;
    const lat = south + ((north - south) * i) / steps;
    points.push(projectLonLat([lon, south]), projectLonLat([lon, north]));
    points.push(projectLonLat([west, lat]), projectLonLat([east, lat]));
  }
  return pointsBox(points);
}

export function sameCamera(a: Camera, b: Camera): boolean {
  return Math.abs(a.cx - b.cx) < 1e-6 && Math.abs(a.cy - b.cy) < 1e-6 && Math.abs(a.k - b.k) < 1e-9;
}

/**
 * A smooth zoom-and-pan between two cameras (van Wijk & Nuij, "Smooth and
 * efficient zooming and panning"): a long move pulls out, travels, and settles
 * back in, instead of sliding across a zoomed-in map. `at(t)` for t in [0, 1];
 * `duration` in ms scales with how far the path really goes.
 */
export function flightPath(from: Camera, to: Camera, vp: Viewport): { at: (t: number) => Camera; duration: number } {
  const rho = Math.SQRT2;
  const w0 = vp.width / from.k;
  const w1 = vp.width / to.k;
  const dx = to.cx - from.cx;
  const dy = to.cy - from.cy;
  const d2 = dx * dx + dy * dy;
  let S: number;
  let view: (t: number) => [number, number, number];

  if (d2 < 1e-12) {
    S = Math.log(w1 / w0) / rho;
    view = (t) => [from.cx + t * dx, from.cy + t * dy, w0 * Math.exp(rho * t * S)];
  } else {
    const d1 = Math.sqrt(d2);
    const b0 = (w1 * w1 - w0 * w0 + 4 * d2) / (2 * w0 * 2 * d1);
    const b1 = (w1 * w1 - w0 * w0 - 4 * d2) / (2 * w1 * 2 * d1);
    const r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
    const r1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1);
    S = (r1 - r0) / rho;
    view = (t) => {
      const s = t * S;
      const coshr0 = Math.cosh(r0);
      const u = (w0 / (2 * d1)) * (coshr0 * Math.tanh(rho * s + r0) - Math.sinh(r0));
      return [from.cx + u * dx, from.cy + u * dy, (w0 * coshr0) / Math.cosh(rho * s + r0)];
    };
  }

  return {
    at: (t) => {
      if (t <= 0) return from;
      if (t >= 1) return to;
      const [cx, cy, w] = view(t);
      return { cx, cy, k: vp.width / w };
    },
    duration: clamp(Math.abs(S) * 1000, 320, 1400),
  };
}
