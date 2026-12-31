import { describe,expect,it } from "vitest";
import { Vector3 } from "three";
import manifest from "../../../../../assets/thompson-falls-v13.manifest.json";
import { SITE_LAYOUT,exportedGroundHeight,laneGeometry,siteRoads } from "../../layout/blenderLayout";
import {
EARTHWORK,
LANE_LIFT,
gradeGround,
laneHeightAt,
laneNearest,
laneSurfaceHeight,
siteGroundHeight,
siteLaneSurface,
siteLaneSurfaces,
solveLongSection,
} from "../blenderRoadSurface";
import { blenderSiteObstacles } from "../../layout/site/blenderSiteData";
import { TRACK_GRID,rasterSnowTracks,snowTrackLanes } from "../../../environment/weather/blenderSnowTracks";




/** Heights of a triangulated surface at points, by 1 m buckets of its triangles (world = local). */

/** Points across each lane: every metre along it, every 0.4 m across its band (just inside the edges). */


describe("V15.1 lane long sections", () => {
  it("climb and descend smoothly: at most a 6 % grade and an 80 m vertical-curve radius", () => {
    for (const lane of siteLaneSurfaces()) {
      for (let i = 1; i < lane.h.length; i++) expect(Math.abs(lane.h[i] - lane.h[i - 1]) / lane.spacing, `${lane.name} grade at ${i}`).toBeLessThanOrEqual(EARTHWORK.maxGrade + 1e-3);
      for (let i = 1; i < lane.h.length - 1; i++) expect(Math.abs(lane.h[i - 1] - 2 * lane.h[i] + lane.h[i + 1]) / lane.spacing ** 2, `${lane.name} curvature at ${i}`).toBeLessThanOrEqual(1 / EARTHWORK.curveRadius + 2e-3);
      expect(lane.spacing).toBeGreaterThan(.95); expect(lane.spacing).toBeLessThan(1.05);
    }
  });
  it("follow the ground where nothing constrains them, and still dip below the pad where the photo shows a bank", () => {
    const loop = siteLaneSurface("Rear_Service")!;
    // Pad stretches stay on the pad (within a few centimetres of the exported ground).
    for (let i = 0; i < 25; i++) expect(Math.abs(loop.h[i] - loop.ground[i]), `start ${i}`).toBeLessThan(.06);
    for (let i = loop.h.length - 30; i < loop.h.length; i++) expect(Math.abs(loop.h[i] - loop.ground[i]), `end ${i}`).toBeLessThan(.06);
    // In front of the bag yard the road runs well below the pad (the photographed bank).
    expect(Math.min(...loop.h)).toBeLessThan(3.0);
    expect(Math.max(...loop.h) - Math.min(...loop.h)).toBeLessThan(1.6);
  });
  it("meet every road they join at its height: J1, the west end, the spur mouth and the lanes' own junctions", () => {
    const roads = manifest.roads as unknown as { name: string; points: [number, number, number][] }[];
    const at = (name: string, x: number, z: number) => roads.find(road => road.name === name)!.points.reduce((best, p) => Math.hypot(p[0] - x, p[2] - z) < Math.hypot(best[0] - x, best[2] - z) ? p : best)[1];
    const loop = siteLaneSurface("Rear_Service")!, last = loop.h.length - 1, lift = LANE_LIFT.Rear_Service;
    expect(Math.abs(loop.h[0] + lift - at("Front_Approach", 65, -55))).toBeLessThan(.015);
    expect(Math.abs(loop.h[last] + lift - at("Legacy_West_Service", -90, -60))).toBeLessThan(.015);
    const spur = roads.find(road => road.name === "Storage_Loading_Spur")!.points[0], hit = laneNearest(loop, spur[0], spur[2])!;
    expect(Math.abs(laneHeightAt(loop, hit.s) + lift - spur[1])).toBeLessThan(.03);
    for (const [name, other] of [["Yard_Internal", "Rear_Service"], ["Expansion_Link", "Yard_Internal"]] as const) {
      const lane = siteLaneSurface(name)!, base = siteLaneSurface(other)!, join = laneNearest(base, lane.x[0], lane.z[0])!;
      expect(Math.abs(lane.h[0] - (laneHeightAt(base, join.s) - EARTHWORK.crown * Math.min(join.distance, base.half))), name).toBeLessThan(.005);
      // The later lane draws a centimetre over the earlier one where they overlap.
      expect(lane.lift).toBeGreaterThan(base.lift);
    }
  });
  it("never undermines or buries what stands beside a road (the bag field, the feed store, the silo)", () => {
    const keep = blenderSiteObstacles().filter(item => /^(Storage_BulkBag|Legacy_Feedstock|Visible_(Pale_Silo|Silo))/.test(item.name));
    let checked = 0;
    for (const item of keep) for (const [x, z] of item.footprint) {
      const near = siteLaneSurfaces().some(lane => { const hit = laneNearest(lane, x, z); return hit && hit.distance - lane.half < EARTHWORK.toe + 8; });
      if (!near) continue;
      checked++;
      const raw = exportedGroundHeight(x, z), road = laneSurfaceHeight(x, z);
      // A corner standing in a lane (the end store reaches into the expansion link) meets its ribbon instead.
      if (road !== null) expect(Math.abs(road - raw), `${item.name} (${x.toFixed(1)}, ${z.toFixed(1)}) in a lane`).toBeLessThan(.1);
      else expect(Math.abs(gradeGround(x, z, raw) - raw), `${item.name} (${x.toFixed(1)}, ${z.toFixed(1)})`).toBeLessThanOrEqual(EARTHWORK.tolerance + .005);
    }
    expect(checked).toBeGreaterThan(20);
  });
  it("solves bounded, pinned, grade-limited sections (unit)", () => {
    const n = 60, target = Float64Array.from({ length: n }, (_, i) => i < 30 ? 0 : 3);
    const h = solveLongSection(target, new Float64Array(n).fill(-Infinity), new Float64Array(n).fill(Infinity), new Map([[0, 0], [n - 1, 3]]), 50, .1);
    expect(h[0]).toBeCloseTo(0, 4); expect(h[n - 1]).toBeCloseTo(3, 4);
    for (let i = 1; i < n; i++) expect(Math.abs(h[i] - h[i - 1])).toBeLessThanOrEqual(.1 * 1.001);
    const lower = new Float64Array(n).fill(-Infinity); lower[20] = 1;
    expect(solveLongSection(new Float64Array(n), lower, new Float64Array(n).fill(Infinity), new Map(), 50)[20]).toBeGreaterThanOrEqual(1 - 1e-6);
  });
});

describe("V15.1 lane ribbons", () => {
  it("are level across every section (crown only), keep their width, face up and never fold", () => {
    for (const lane of SITE_LAYOUT.lanes) {
      const geometry = laneGeometry(lane), position = geometry.getAttribute("position"), normal = geometry.getAttribute("normal"), rows = position.count / 3;
      const surface = siteLaneSurface(lane.name)!;
      let previous: Vector3[] | null = null;
      for (let r = 0; r < rows; r++) {
        const [left, crown, right] = [0, 1, 2].map(k => new Vector3().fromBufferAttribute(position, 3 * r + k));
        expect(Math.abs(left.y - right.y), `${lane.name} row ${r} tilt`).toBeLessThan(1e-3);
        expect(crown.y - left.y).toBeCloseTo(EARTHWORK.crown * lane.width / 2, 4);
        expect(Math.hypot(left.x - right.x, left.z - right.z)).toBeCloseTo(lane.width, 3);
        expect(crown.y).toBeCloseTo(surface.h[r] + surface.lift, 4);
        if (previous) {
          // Both edges and the crown move forward along the lane: no edge doubles back at a bend.
          const forward = new Vector3(crown.x - previous[1].x, 0, crown.z - previous[1].z).normalize();
          for (const k of [0, 2]) expect(new Vector3([left, crown, right][k].x - previous[k].x, 0, [left, crown, right][k].z - previous[k].z).dot(forward), `${lane.name} row ${r} edge ${k}`).toBeGreaterThan(.2);
        }
        previous = [left, crown, right];
      }
      for (let v = 0; v < normal.count; v++) expect(normal.getY(v), `${lane.name} normal ${v}`).toBeGreaterThan(.99);
    }
  });
  it("no longer bank across the pad edge (V15 tilted the loop road up to ~24° there)", () => {
    // The V15 ribbon sampled each edge on the ground grid on its own.
    const loop = siteLaneSurface("Rear_Service")!;
    let worstV15 = 0;
    for (let i = 1; i < loop.x.length - 1; i++) {
      const l = Math.hypot(loop.x[i + 1] - loop.x[i - 1], loop.z[i + 1] - loop.z[i - 1]), nx = -(loop.z[i + 1] - loop.z[i - 1]) / l, nz = (loop.x[i + 1] - loop.x[i - 1]) / l;
      worstV15 = Math.max(worstV15, Math.abs(exportedGroundHeight(loop.x[i] + nx * loop.half, loop.z[i] + nz * loop.half) - exportedGroundHeight(loop.x[i] - nx * loop.half, loop.z[i] - nz * loop.half)) / loop.width);
    }
    expect(Math.atan(worstV15) * 180 / Math.PI).toBeGreaterThan(20);
    const geometry = laneGeometry(SITE_LAYOUT.lanes[0]), position = geometry.getAttribute("position");
    for (let r = 0; r < position.count / 3; r++) expect(Math.abs(position.getY(3 * r) - position.getY(3 * r + 2))).toBeLessThan(1e-3);
  });
});

describe("V15.1 one surface for vehicles, ribbons and ground", () => {
  it("drives the lanes on their drawn surface: road points and siteGroundHeight both read the ribbon", () => {
    for (const road of siteRoads().filter(item => SITE_LAYOUT.lanes.some(lane => lane.name === item.name))) {
      const surface = siteLaneSurface(road.name)!;
      for (const [x, y, z] of road.points) {
        const hit = laneNearest(surface, x, z)!;
        expect(y).toBeCloseTo(laneHeightAt(surface, hit.s) + surface.lift, 3);
        // On a lane, the shared ground is the highest ribbon there (overlaps at junctions).
        expect(siteGroundHeight(x, z)).toBeGreaterThanOrEqual(y - 1e-3);
        expect(siteGroundHeight(x, z) - y).toBeLessThan(.03);
      }
    }
    // Off the lanes, nothing changes beyond grading reach.
    expect(siteGroundHeight(-150, 60)).toBeCloseTo(exportedGroundHeight(-150, 60), 6);
    expect(laneSurfaceHeight(-150, 60)).toBeNull();
  });
});

describe("V15.1 winter tracks on the graded lanes", () => {
  it("plough each ribbon where it is drawn: cleared down the crown, ruts at the wheel gauge, open snow beyond the berm", () => {
    const factor = rasterSnowTracks(snowTrackLanes(siteRoads()));
    const at = (x: number, z: number) => factor[Math.floor((z - TRACK_GRID.minZ) / TRACK_GRID.sizeZ * TRACK_GRID.height) * TRACK_GRID.width + Math.floor((x - TRACK_GRID.minX) / TRACK_GRID.sizeX * TRACK_GRID.width)];
    for (const lane of siteLaneSurfaces()) for (let i = 4; i < lane.x.length - 4; i += 6) {
      const a = i - 1, b = i + 1, l = Math.hypot(lane.x[b] - lane.x[a], lane.z[b] - lane.z[a]), nx = -(lane.z[b] - lane.z[a]) / l, nz = (lane.x[b] - lane.x[a]) / l;
      const across = (o: number) => at(lane.x[i] + nx * o, lane.z[i] + nz * o);
      // Clear well inside the ribbon on both sides of the crown (another lane's berm never covers a road).
      for (const o of [-lane.half + 1, 0, lane.half - 1]) expect(across(o), `${lane.name} ${i} at ${o}`).toBeLessThan(.8);
      // Open ground three metres past either edge keeps its snow unless another road is there.
      for (const o of [-(lane.half + 3), lane.half + 3]) {
        const x = lane.x[i] + nx * o, z = lane.z[i] + nz * o;
        if (siteRoads().some(road => road.points.some(([px, , pz]) => Math.hypot(px - x, pz - z) < road.width / 2 + 3))) continue;
        expect(across(o), `${lane.name} ${i} beyond ${o}`).toBeGreaterThan(.95);
      }
    }
  });
});
