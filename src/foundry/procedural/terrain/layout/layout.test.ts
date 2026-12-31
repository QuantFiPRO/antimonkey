import { describe, expect, it } from "vitest";
import { BENCH, FURNACE_SLOTS, HIGHWAY_Y, HIGHWAY_Z, OVERHEAD_CAMERA, ROADS, TERRACES, TERRAIN, ZONES, groundToScreen, overheadZoom, pointAlong, seededRandom, terrainHeight } from "./layout";
import { insidePolygon, terraceDistance } from "../../../operations/site";

describe("overhead geometry", () => {
  it("locks the camera directly overhead with no horizontal displacement", () => {
    expect(OVERHEAD_CAMERA.position[0]).toBe(OVERHEAD_CAMERA.target[0]);
    expect(OVERHEAD_CAMERA.position[2]).toBe(OVERHEAD_CAMERA.target[2]);
    expect(OVERHEAD_CAMERA.position[1]).toBeGreaterThan(0);
    expect(OVERHEAD_CAMERA.up).toEqual([0, 0, -1]);
  });
  it("frames the whole plant and never shows past the landscape", () => {
    for (const [width, height] of [[860, 740], [1150, 790], [1600, 900], [1600, 500], [375, 900], [1000, 540]]) {
      const zoom = overheadZoom(width, height);
      expect(width / zoom).toBeLessThanOrEqual(TERRAIN.width + 1e-9);
      expect(height / zoom).toBeLessThanOrEqual(TERRAIN.depth + 1e-9);
      if (width / height > 0.9) {
        expect(width / zoom).toBeGreaterThanOrEqual(BENCH.maxX - BENCH.minX);
        expect(height / zoom).toBeGreaterThanOrEqual(BENCH.maxZ - BENCH.minZ);
      }
    }
    expect(overheadZoom(0, 500)).toBe(1);
  });
  it("maps ground to screen linearly from the centre, north up", () => {
    const centre = groundToScreen([0, 0], 800, 600), east = groundToScreen([10, 0], 800, 600), north = groundToScreen([0, -10], 800, 600);
    expect(centre).toEqual({ left: 400, top: 300 });
    expect(east.left - centre.left).toBeCloseTo(10 * overheadZoom(800, 600));
    expect(north.top).toBeLessThan(centre.top);
  });
  it("grades every pad level, steps them down the hillside, keeps the highway flat and raises the hills beyond", () => {
    // Session 3: benches at different levels cut into a slope, instead of one flat bench.
    for (const pad of Object.values(TERRACES)) {
      const xs = pad.outline.map(p => p[0]), zs = pad.outline.map(p => p[1]);
      let inside = 0;
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 2.5) for (let z = Math.min(...zs); z <= Math.max(...zs); z += 2.5) {
        if (!insidePolygon(x, z, pad.outline)) continue;
        inside++;
        expect(terrainHeight(x, z), pad.id).toBe(pad.y);
      }
      expect(inside, pad.id).toBeGreaterThan(4);
    }
    expect(TERRACES.store.y).toBeGreaterThan(TERRACES.upper.y);
    expect(TERRACES.upper.y).toBeGreaterThan(TERRACES.process.y);
    expect(TERRACES.process.y).toBeGreaterThan(TERRACES.lower.y);
    expect(TERRACES.lower.y).toBeGreaterThan(HIGHWAY_Y);
    // An earth bank grades back to natural ground beyond its width; a walled edge drops at once.
    const bank = TERRACES.upper.edges.find(edge => !edge.wall && edge.bank >= 5)!, wall = TERRACES.process.edges.find(edge => edge.wall)!;
    expect(bank.bank).toBeGreaterThan(wall.bank * 3);
    for (const x of [-150, -70, 0, 90, 150]) expect(Math.abs(terrainHeight(x, HIGHWAY_Z) - HIGHWAY_Y)).toBeLessThan(0.05);
    expect(terrainHeight(0, -110)).toBeGreaterThan(25);
    expect(terrainHeight(30, 135)).toBeGreaterThan(14);
    expect(terrainHeight(0, -110)).toBe(terrainHeight(0, -110));
    expect(terraceDistance(TERRACES.process, -13, -10).distance).toBe(0);
  });
  it("places process zones and furnaces on the bench without overlapping the hall", () => {
    for (const zone of Object.values(ZONES).filter(zone => zone !== ZONES.mining)) {
      const [x] = zone.center;
      expect(x - zone.size[0] / 2).toBeGreaterThanOrEqual(BENCH.minX);
      expect(x + zone.size[0] / 2).toBeLessThanOrEqual(BENCH.maxX);
    }
    expect(FURNACE_SLOTS).toHaveLength(9);
    expect(new Set(FURNACE_SLOTS.map(slot => slot.id)).size).toBe(9);
    expect(Object.keys(ROADS)).toContain("highway");
  });
  it("preserves path endpoints and repeats procedural placement from its seed", () => {
    const path = [[-4, 0], [6, 0], [6, 8]] as const;
    expect(pointAlong(path, 0)).toMatchObject({ x: -4, z: 0 });
    expect(pointAlong(path, 1)).toMatchObject({ x: 6, z: 8 });
    expect(pointAlong(path, 0.5)).toMatchObject({ x: 5, z: 0 });
    const a = seededRandom(42), b = seededRandom(42);
    expect(Array.from({ length: 100 }, a)).toEqual(Array.from({ length: 100 }, b));
  });
});
