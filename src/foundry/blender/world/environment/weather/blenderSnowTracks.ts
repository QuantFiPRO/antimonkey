import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat, UnsignedByteType } from "three";
import { siteRoads } from "../../site/layout/blenderLayout";

/**
 * Winter tracks on the driven ground: a soft single-channel mask, rasterised once at load from
 * the site's road centrelines (`siteRoads()` in blenderLayout.ts), that the snow shader (blenderSeason.ts) multiplies
 * into its cover. Each lane reads as a plowed, packed strip (most snow gone, wet gravel showing),
 * two darker wheel ruts 1.8 m apart down its middle, and a low plow berm along each edge that
 * holds a little more snow than the open ground beside it.
 *
 * The mask stores a snow factor: 1 is untouched ground, below 1 is cleared (the ruts lowest),
 * above 1 is a berm. The texture packs it into a byte as factor / TRACK_SCALE, so untouched
 * ground is byte 204 and the shader decodes `texel * TRACK_SCALE`.
 */
export const TRACK_SCALE = 1.25;
/** Snow left on a lane centre (packed, plowed), the extra taken by a rut, the berm's gain. */
export const TRACK_PROFILE = { plowedLeft: .45, rutDepth: .35, rutHalfGauge: .9, rutWidth: .35, bermGain: .18, bermOffset: .75, bermHalfWidth: .95 } as const;
/** Planar near-ground contract (groundOcclusionUv in blenderLook.ts): u = (x + 184) / 344, v = (z + 168) / 288. */
export const TRACK_GRID = { minX: -184, minZ: -168, sizeX: 344, sizeZ: 288, width: 1024, height: 858 } as const;
export type TrackGrid = { minX: number; minZ: number; sizeX: number; sizeZ: number; width: number; height: number };
/** One driven centreline in glTF ground metres ([x, z]) with its carriageway width. */
export type TrackLane = { width: number; points: readonly (readonly [number, number])[] };
type RoadLike = { width: number; points: readonly (readonly number[])[] };
type LaneLike = { width: number; points: readonly (readonly number[])[] };

/** Manifest roads carry [x, y, z]; the V15 layout lanes carry ground [x, z]. */
export function snowTrackLanes(roads: readonly RoadLike[], lanes: readonly LaneLike[] = []): TrackLane[] {
  const out: TrackLane[] = [];
  for (const road of roads) if (road.points.length > 1) out.push({ width: road.width, points: road.points.map(p => [p[0], p[2]] as const) });
  for (const lane of lanes) if (lane.points.length > 1) out.push({ width: lane.width, points: lane.points.map(p => [p[0], p[1]] as const) });
  return out;
}

/** Ramer-Douglas-Peucker: drops centreline points within `tolerance` metres of the simplified
 * line. The exported centrelines are densely sampled (~1-2 m) even on straights; simplifying
 * first cuts the overlapping segment stamps several-fold without moving a lane. */
export function simplifyLane(points: readonly (readonly [number, number])[], tolerance: number): (readonly [number, number])[] {
  if (points.length < 3) return points.slice();
  const keep = new Uint8Array(points.length); keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    const [ax, az] = points[first], [bx, bz] = points[last], dx = bx - ax, dz = bz - az, length2 = dx * dx + dz * dz;
    let worst = -1, worstD2 = tolerance * tolerance;
    for (let k = first + 1; k < last; k++) {
      const [x, z] = points[k];
      const t = length2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / length2)) : 0;
      const px = ax + t * dx - x, pz = az + t * dz - z, d2 = px * px + pz * pz;
      if (d2 > worstD2) { worstD2 = d2; worst = k; }
    }
    if (worst > 0) { keep[worst] = 1; stack.push([first, worst], [worst, last]); }
  }
  return points.filter((_, k) => keep[k]);
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/**
 * The snow factor per texel (row-major, row 0 at grid.minZ): 1 far from every lane. Profiles are
 * widened by the texel footprint (a box filter folded into each Gaussian or edge), so a 0.35 m rut
 * on a ~0.34 m texel neither aliases nor vanishes; mipmaps then average it into the lane at range.
 */
export function rasterSnowTracks(lanes: readonly TrackLane[], grid: TrackGrid = TRACK_GRID): Float32Array {
  const { width, height, minX, minZ, sizeX, sizeZ } = grid;
  const stepX = sizeX / width, stepZ = sizeZ / height, texel = Math.max(stepX, stepZ), soft = texel / 2;
  const P = TRACK_PROFILE;
  // Rut: Gaussian of the given full width at half maximum, convolved with the texel box (energy kept).
  const sigma = P.rutWidth / 2.3548, sigmaT = Math.sqrt(sigma * sigma + texel * texel / 12), rutPeak = sigma / sigmaT;
  const cells = width * height;
  const cleared = new Float32Array(cells), ruts = new Float32Array(cells), berms = new Float32Array(cells);
  const distance = new Float32Array(cells).fill(Infinity);
  // Only texels within reach of a lane are ever visited again: a per-lane list (reset after each
  // lane) and a de-duplicated global list, so nothing loops over the whole grid in script.
  let laneTouched = new Int32Array(4096), allTouched = new Int32Array(4096), laneCount = 0, allCount = 0;
  const seen = new Uint8Array(cells);
  for (const source of lanes) {
    const lane = { width: source.width, points: simplifyLane(source.points, texel * .1) };
    const half = lane.width / 2, reach = half + P.bermOffset + P.bermHalfWidth + soft, reach2 = reach * reach;
    laneCount = 0;
    // Squared distance to the polyline: each segment stamps its own (reach-padded) box.
    for (let s = 1; s < lane.points.length; s++) {
      const [ax, az] = lane.points[s - 1], [bx, bz] = lane.points[s];
      const dx = bx - ax, dz = bz - az, length2 = dx * dx + dz * dz;
      const si0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach - minX) / stepX)), si1 = Math.min(width - 1, Math.ceil((Math.max(ax, bx) + reach - minX) / stepX));
      const sj0 = Math.max(0, Math.floor((Math.min(az, bz) - reach - minZ) / stepZ)), sj1 = Math.min(height - 1, Math.ceil((Math.max(az, bz) + reach - minZ) / stepZ));
      // Along-segment parameter t is linear in x across a row: step it instead of recomputing.
      const inverse = length2 > 0 ? 1 / length2 : 0, tStep = stepX * dx * inverse;
      for (let j = sj0; j <= sj1; j++) {
        const z = minZ + (j + .5) * stepZ, row = j * width, x0 = minX + (si0 + .5) * stepX;
        let x = x0, tRaw = ((x0 - ax) * dx + (z - az) * dz) * inverse;
        for (let i = si0; i <= si1; i++, x += stepX, tRaw += tStep) {
          const t = tRaw < 0 ? 0 : tRaw > 1 ? 1 : tRaw;
          const px = ax + t * dx - x, pz = az + t * dz - z, d2 = px * px + pz * pz, k = row + i;
          if (d2 > reach2 || d2 >= distance[k]) continue;
          if (distance[k] === Infinity) {
            if (laneCount === laneTouched.length) { const grown = new Int32Array(laneCount * 2); grown.set(laneTouched); laneTouched = grown; }
            laneTouched[laneCount++] = k;
          }
          distance[k] = d2;
        }
      }
    }
    // Profile across the lane, merged with the lanes already drawn (cleared ground beats a berm).
    for (let n = 0; n < laneCount; n++) {
      const k = laneTouched[n], d = Math.sqrt(distance[k]);
      distance[k] = Infinity;
      const clear = 1 - smooth(half - .5 - soft, half + .1 + soft, d);
      const offset = (d - P.rutHalfGauge) / sigmaT, rut = clear * rutPeak * Math.exp(-.5 * offset * offset);
      const berm = 1 - smooth(0, P.bermHalfWidth + soft, Math.abs(d - (half + P.bermOffset)));
      if (clear > cleared[k]) cleared[k] = clear;
      if (rut > ruts[k]) ruts[k] = rut;
      if (berm > berms[k]) berms[k] = berm;
      if (!seen[k]) {
        seen[k] = 1;
        if (allCount === allTouched.length) { const grown = new Int32Array(allCount * 2); grown.set(allTouched); allTouched = grown; }
        allTouched[allCount++] = k;
      }
    }
  }
  const factor = new Float32Array(cells).fill(1);
  for (let n = 0; n < allCount; n++) {
    const k = allTouched[n], c = cleared[k];
    factor[k] = Math.min(TRACK_SCALE, Math.max(0, 1 + P.bermGain * berms[k] * (1 - c) - c * (1 - P.plowedLeft) - ruts[k] * P.rutDepth));
  }
  return factor;
}

/** Packs a factor raster into the mipmapped single-channel texture the snow shader samples. */
export function snowTrackTexture(factor: Float32Array, width: number, height: number): DataTexture {
  const bytes = new Uint8Array(width * height);
  for (let k = 0; k < bytes.length; k++) bytes[k] = Math.round(Math.min(1, Math.max(0, factor[k] / TRACK_SCALE)) * 255);
  const texture = new DataTexture(bytes, width, height, RedFormat, UnsignedByteType);
  texture.name = "FoundrySnowTracks";
  texture.colorSpace = NoColorSpace;
  texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = width > 1 || height > 1 ? LinearMipmapLinearFilter : LinearFilter;
  texture.generateMipmaps = width > 1 || height > 1;
  texture.anisotropy = 4;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** The snow-track texture for a set of manifest roads and V15 yard lanes, on the near-ground grid. */
export function buildSnowTrackTexture(roads: readonly RoadLike[], lanes: readonly LaneLike[] = [], grid: TrackGrid = TRACK_GRID): DataTexture {
  return snowTrackTexture(rasterSnowTracks(snowTrackLanes(roads, lanes), grid), grid.width, grid.height);
}

/** One texel of untouched ground: what the shader samples before (or without) the site tracks. */
export function neutralSnowTrackTexture(): DataTexture {
  return snowTrackTexture(new Float32Array([1]), 1, 1);
}

let site: DataTexture | null = null;
/** The Thompson Falls tracks, built once and shared, from the drawn road graph only
 * (`siteRoads()`: manifest roads with the V15 loop road in place of V11's Rear_Service, plus the
 * V15 yard lanes), so the superseded loop is never ploughed through the bag yard. */
export function siteSnowTrackTexture(): DataTexture {
  return site ??= buildSnowTrackTexture(siteRoads());
}
