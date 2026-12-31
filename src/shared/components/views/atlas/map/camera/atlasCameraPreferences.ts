import type { AtlasRegionId } from "../../../../../data/atlas/atlas";
import type { Camera } from "../../../../../utils/features/atlas/geo/atlasGeo";

/** A site kept in view through a resize lands at least this far inside the edge. */
export const REVEAL_MARGIN = 48;

export const reduceMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/** Two cameras show the same view, give or take a flight's rounding. */
export const restsOn = (a: Camera, b: Camera) =>
  Math.abs(a.cx - b.cx) < 0.05 && Math.abs(a.cy - b.cy) < 0.05 && Math.abs(a.k / b.k - 1) < 1e-3;

/** Where a page narrower than a desktop opens, instead of the whole world. */
export const NARROW_START: AtlasRegionId = "western-us";

/** A page this narrow (phones, tablets, a slim window) opens on `NARROW_START`. */
export const opensOnRegion = (pageWidth: number) => pageWidth > 0 && pageWidth < 1024;
