import { describe, expect, it } from "vitest";
import { DataTexture, RedFormat, UnsignedByteType } from "three";
import { TRACK_GRID, TRACK_PROFILE, TRACK_SCALE, buildSnowTrackTexture, neutralSnowTrackTexture, rasterSnowTracks, simplifyLane, siteSnowTrackTexture, snowTrackLanes, type TrackGrid } from "./blenderSnowTracks";
import manifest from "../../../../assets/thompson-falls-v13.manifest.json";
import siteLayout from "../../../../assets/site-layout-v15.json";
import { siteRoads } from "../../site/layout/blenderLayout";

// A 40 x 20 m patch at 0.25 m texels with one 6 m lane running east along z = 10.
const grid: TrackGrid = { minX: 0, minZ: 0, sizeX: 40, sizeZ: 20, width: 160, height: 80 };
const lane = { width: 6, points: [[8, 10], [38, 10]] as [number, number][] };
const at = (factor: Float32Array, x: number, z: number, g = grid) =>
  factor[Math.floor((z - g.minZ) / g.sizeZ * g.height) * g.width + Math.floor((x - g.minX) / g.sizeX * g.width)];
/** The cross-section at x = 20 m, texel centres from z = 10 outwards (north side). */
const section = (factor: Float32Array) => Array.from({ length: 40 }, (_, k) => ({ z: 10.125 + k * .25, value: at(factor, 20, 10.125 + k * .25) }));

describe("winter tracks on the driven ground", () => {
  it("plows the lane centre, cuts two darker ruts, banks a brighter berm, and leaves open ground alone", () => {
    const factor = rasterSnowTracks([lane], grid);
    const centre = at(factor, 20, 10.1), rows = section(factor);
    const rut = rows.reduce((low, row) => (row.value < low.value ? row : low));
    const berm = rows.reduce((high, row) => (row.value > high.value ? row : high));
    // Packed centre: most snow gone, not bare.
    expect(centre).toBeGreaterThan(.35); expect(centre).toBeLessThan(.6);
    // Ruts are the darkest ground, 0.9 m off the centreline (1.8 m gauge), on both sides.
    expect(rut.value).toBeLessThan(centre - .15);
    expect(Math.abs(rut.z - 10 - TRACK_PROFILE.rutHalfGauge)).toBeLessThan(.26);
    expect(at(factor, 20, 10 - (rut.z - 10))).toBeCloseTo(rut.value, 2);
    expect(Math.min(...factor)).toBeCloseTo(rut.value, 2);
    // The berm just outside the lane edge holds the most snow, above untouched ground.
    expect(berm.value).toBeGreaterThan(1.1);
    expect(berm.z).toBeGreaterThan(10 + lane.width / 2); expect(berm.z).toBeLessThan(10 + lane.width / 2 + 1.6);
    expect(Math.max(...factor) - berm.value).toBeLessThan(.02);
    expect(Math.max(...factor)).toBeLessThanOrEqual(TRACK_SCALE);
    // Away from the lane (and past its ends) the factor is exactly 1.
    expect(at(factor, 20, 17)).toBe(1); expect(at(factor, 20, 2)).toBe(1); expect(at(factor, 1, 10)).toBe(1);
    // Soft, not stepped: no jump across the lane bigger than a fraction of the full range.
    for (let k = 1; k < rows.length; k++) expect(Math.abs(rows[k].value - rows[k - 1].value)).toBeLessThan(.3);
  });
  it("lets a crossing lane's surface win over the other's berm", () => {
    const crossing = { width: 6, points: [[24.6, 0], [24.6, 20]] as [number, number][] };
    const alone = rasterSnowTracks([lane], grid), both = rasterSnowTracks([lane, crossing], grid);
    // On the crossing lane's centreline, inside the first lane's berm band.
    const probe = [24.6, 10 + lane.width / 2 + TRACK_PROFILE.bermOffset] as const;
    expect(at(alone, ...probe)).toBeGreaterThan(1.1);
    expect(at(both, ...probe)).toBeLessThan(.6);
    // Order does not matter.
    const reversed = rasterSnowTracks([crossing, lane], grid);
    for (let k = 0; k < both.length; k++) expect(reversed[k]).toBeCloseTo(both[k], 6);
  });
  it("reads manifest roads ([x, y, z]) and V15 yard lanes ([x, z]) as ground centrelines", () => {
    const lanes = snowTrackLanes([{ width: 5, points: [[1, 9, 2], [3, 9, 4]] }], [{ width: 7, points: [[5, 6], [7, 8]] }]);
    expect(lanes).toEqual([{ width: 5, points: [[1, 2], [3, 4]] }, { width: 7, points: [[5, 6], [7, 8]] }]);
    // The site mask reads the drawn road graph only: one centreline per road, the V15 loop in
    // place of V11's Rear_Service (never both), the V15 yard lanes added.
    const roads = siteRoads(), site = snowTrackLanes(roads);
    expect(site).toHaveLength(roads.length);
    expect(roads.filter(road => road.name === "Rear_Service")).toHaveLength(1);
    // Simplification keeps the ends and the shape, dropping only redundant samples.
    const straight = simplifyLane([[0, 0], [1, 0], [2, 0.001], [3, 0], [3, 4]], .03);
    expect(straight).toEqual([[0, 0], [3, 0], [3, 4]]);
  });
  it("packs into a mipmapped single-channel texture on the near-ground UV contract", () => {
    const neutral = neutralSnowTrackTexture();
    expect((neutral.image.data as Uint8Array)[0] / 255 * TRACK_SCALE).toBeCloseTo(1, 5);
    const started = performance.now();
    const texture = buildSnowTrackTexture(siteRoads());
    const elapsed = performance.now() - started;
    expect(texture).toBeInstanceOf(DataTexture);
    expect(texture.format).toBe(RedFormat); expect(texture.type).toBe(UnsignedByteType);
    expect(texture.generateMipmaps).toBe(true); expect(texture.flipY).toBe(false);
    const { width, height, data } = texture.image as { width: number; height: number; data: Uint8Array };
    expect([width, height]).toEqual([TRACK_GRID.width, TRACK_GRID.height]);
    // u = (x + 184) / 344, v = (z + 168) / 288: a road centreline is cleared, the far corner untouched.
    const byte = (x: number, z: number) => data[Math.floor((z + 168) / 288 * height) * width + Math.floor((x + 184) / 344 * width)];
    const rear = siteRoads().find(road => road.name === "Rear_Service")!, mid = rear.points[Math.floor(rear.points.length / 2)];
    expect(byte(mid[0], mid[2])).toBeLessThan(150);
    const west = manifest.roads.find(road => road.name === "West_Access")!.points[40];
    expect(byte(west[0], west[2])).toBeLessThan(150);
    const yard = siteLayout.lanes[0].points[2];
    expect(byte(yard[0], yard[1])).toBeLessThan(150);
    expect(byte(150, 110)).toBe(204);
    // V11's superseded loop (hidden at runtime) is not ploughed where it strays from the drawn roads.
    const drawn = siteRoads().flatMap(road => road.points);
    const stray = manifest.roads.find(road => road.name === "Rear_Service")!.points
      .filter(([x, , z]) => drawn.every(([dx, , dz]) => Math.hypot(dx - x, dz - z) > 9));
    expect(stray.length).toBeGreaterThan(0);
    for (const [x, , z] of stray) expect(byte(x, z), `${x},${z}`).toBe(204);
    // Built once at load: generous bound here (loaded CI machines), ~10-20 ms warm in practice.
    expect(elapsed).toBeLessThan(400);
    expect(siteSnowTrackTexture()).toBe(siteSnowTrackTexture());
    const shared = (siteSnowTrackTexture().image as { data: Uint8Array }).data;
    let differing = 0;
    for (let k = 0; k < data.length; k++) if (shared[k] !== data[k]) differing++;
    expect(differing).toBe(0);
  });
});
