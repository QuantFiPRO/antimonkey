import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Box3, Matrix4, Texture, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import manifest from "../../../../assets/thompson-falls-v13.manifest.json";
import {
  applySiteLayout, catenaryPoints, laneGeometry, OCCLUSION_REPAIR, repairOcclusion, resampleLane, selectEditInstances, signedDistance, SITE_LAYOUT,
  siteEditMatrix, siteRoads,
} from "./blenderLayout";
import { phaseVisible, NO_CUTAWAY, canonicalNodeName, validateExpansionRoot } from "../../../scene/blenderScene";
import { EARTHWORK, laneHeightAt, laneNearest, siteLaneSurface } from "../roads/blenderRoadSurface";
import { constructionAt } from "../../../../operations/construction/construction";
import { dayTime } from "../../../../operations/production/model";
import { HERO_CAMERA, projectBlenderAnchor, setPhotoCamera } from "../../../camera/blenderCamera";
import { PerspectiveCamera } from "three";

async function runtimeScene() {
  const file = readFileSync(new URL("../../../../assets/thompson-falls-v13.glb", import.meta.url));
  const loader = new GLTFLoader();
  loader.register(() => ({ name: "test-texture-decode-stub", loadTexture: async () => new Texture() }));
  const { scene } = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), "");
  return scene;
}
const named = (root: Object3D, name: string) => { let found: Object3D | undefined; root.traverse(o => { if (!found && canonicalNodeName(o) === name) found = o; }); return found; };
const worldBox = (object: Object3D) => new Box3().setFromObject(object);

describe("V15 site layout data", () => {
  it("builds edit matrices as translate · pivot · shear · rotate · scale · pivot⁻¹", () => {
    const m = siteEditMatrix({ id: "t", pivot: [10, 2, -5], rotate: 90, scale: [2, 1, 1], translate: [1, 0, 0] });
    // A point 1 m east of the pivot: scaled to 2 m, turned 90° about +Y (east -> north = -Z), moved 1 m east.
    expect(new Vector3(11, 2, -5).applyMatrix4(m).toArray().map(v => +v.toFixed(6))).toEqual([11, 2, -7]);
    // Shear keeps the slope line and scales heights above it.
    const incline = SITE_LAYOUT.edits.find(edit => edit.id === "incline")!, shear = siteEditMatrix(incline);
    expect(new Vector3(40, 3.98, -37).applyMatrix4(shear).y).toBeCloseTo(3.98, 6);
    const top = new Vector3(45, 23.79, 0).applyMatrix4(shear).y;
    expect(top).toBeLessThan(22); expect(top).toBeGreaterThan(19);
  });
  it("replaces only the middle of the V11 loop road: same name, width and end points", () => {
    const old = manifest.roads.find(road => road.name === "Rear_Service")!, now = siteRoads().find(road => road.name === "Rear_Service")!;
    const ends = (points: readonly (readonly number[])[]) => [points[0], points[points.length - 1]].map(([x, , z]) => [Math.round(x), Math.round(z)]);
    expect(ends(now.points).sort()).toEqual(ends(old.points).sort());
    expect(now.width).toBe(old.width);
    // The middle follows the pad edge, ~10 m further out than V11's arc.
    const southmost = (points: readonly (readonly number[])[]) => Math.min(...points.filter(([x]) => Math.abs(x + 15) < 6).map(([, , z]) => z));
    expect(southmost(now.points)).toBeLessThan(southmost(old.points) - 7);
    expect(siteRoads().map(road => road.name)).toEqual(expect.arrayContaining(["Yard_Internal", "Expansion_Link"]));
    for (const road of siteRoads()) for (const [x, y, z] of road.points) expect(Number.isFinite(x + y + z)).toBe(true);
  });
  it("resamples lanes evenly and lays ribbons on the graded lane surface with strip UVs", () => {
    const line = resampleLane([[0, 0], [10, 0]], 2);
    expect(line).toHaveLength(6); expect(line[5]).toEqual([10, 0]);
    // V15.1: the ribbon is the lane's own surface (crown and lift), never draped edge by edge on the grid.
    const lane = SITE_LAYOUT.lanes.find(item => item.name === "Yard_Internal")!, geometry = laneGeometry(lane);
    const position = geometry.getAttribute("position"), uv = geometry.getAttribute("uv");
    const surface = siteLaneSurface(lane.name)!;
    for (let i = 0; i < position.count; i++) {
      const hit = laneNearest(surface, position.getX(i), position.getZ(i))!;
      expect(position.getY(i)).toBeCloseTo(laneHeightAt(surface, hit.s) - EARTHWORK.crown * Math.min(hit.distance, surface.half) + surface.lift, 2);
      expect([0, .5, 1]).toContain(uv.getY(i));
    }
  });
  it("sags conductors between attachment points", () => {
    const points = catenaryPoints(new Vector3(0, 10, 0), new Vector3(40, 10, 0));
    expect(points[0].y).toBe(10); expect(points[points.length - 1].y).toBe(10);
    expect(points[12].y).toBeCloseTo(10 - (.012 * 40 + .4), 6);
  });
  it("repairs the occlusion map: vacated ground takes its surroundings' level, new objects gain contact shade", () => {
    const width = 344, height = 288, data = new Uint8ClampedArray(width * height * 4).fill(230);
    // A dark old footprint at x 0..10, z 0..10 (1 px per metre in this test grid).
    for (let r = 168; r < 178; r++) for (let c = 184; c < 194; c++) data[(r * width + c) * 4] = 60;
    const square = (x0: number, z0: number, x1: number, z1: number) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    const out = repairOcclusion(data, width, height, { vacated: [square(0, 0, 10, 10)], occupied: [square(40, 40, 50, 50)] });
    expect(out[(172 * width + 188) * 4]).toBe(230);
    const wall = out[(213 * width + 234) * 4], far = out[(213 * width + 240) * 4];
    expect(wall).toBeLessThan(230 * (OCCLUSION_REPAIR.contact + .1)); expect(far).toBe(230);
    expect(signedDistance(5, 5, square(0, 0, 10, 10))).toBe(-5);
  });
});

describe("V15 site layout on the committed GLB", () => {
  it("applies every edit, lane, pole and equipment item without touching the expansion", async () => {
    const scene = await runtimeScene();
    const before = worldBox(named(scene, "Legacy_Feedstock_StorageShed")!);
    const { report, footprints, casters } = applySiteLayout(scene);
    expect(report.missing).toEqual([]);
    expect(report.lanes).toBe(SITE_LAYOUT.lanes.length);
    expect(report.poles).toBe(SITE_LAYOUT.power.poles.length);
    expect(report.equipment).toBe(SITE_LAYOUT.equipment.length);
    expect(report.cloned).toBeGreaterThan(60);
    expect(casters.length).toBeGreaterThan(SITE_LAYOUT.equipment.length);
    expect(footprints.vacated.length).toBeGreaterThan(0); expect(footprints.occupied.length).toBeGreaterThan(0);
    expect(() => validateExpansionRoot(scene as never)).not.toThrow();
    // The front shed is hidden for every construction state; the old loop road is gone.
    const shed = named(scene, "Legacy_SmallEastServiceShed")!;
    expect(shed.visible).toBe(false);
    shed.traverse(child => expect(phaseVisible(child.userData, constructionAt(dayTime("2027-01-01")), NO_CUTAWAY)).toBe(false));
    expect(named(scene, "Road_Rear_Service")!.visible).toBe(false);
    // The feed store moved toward the loop road and no longer reaches the internal road.
    const after = worldBox(named(scene, "Legacy_Feedstock_StorageShed")!);
    expect(after.max.z).toBeLessThan(before.max.z);
    const lane = SITE_LAYOUT.lanes.find(item => item.name === "Yard_Internal")!;
    const laneEdge = Math.min(...lane.points.filter(([x]) => x < -12 && x > -26).map(([, z]) => z)) - lane.width / 2;
    expect(after.max.z).toBeLessThan(laneEdge);
    // The incline is lower; the rust box at its head is a small box.
    expect(worldBox(named(scene, "Legacy_DiagonalUpslope_ASSEMBLY")!).max.y).toBeLessThan(22);
    const vessel = worldBox(named(scene, "Visible_Upslope_RustVessel")!);
    expect(vessel.max.y - vessel.min.y).toBeLessThan(10);
  });
  it("moves the feed store's ridge vent with its roof (V15 left it floating 13 m up between buildings)", async () => {
    const scene = await runtimeScene();
    const vent = named(scene, "Legacy_Storage_MonitorVent")!, before = worldBox(vent);
    // The vent is the store's roof monitor: a sibling of the store node, centred on its old ridge.
    expect(vent.parent && canonicalNodeName(vent.parent)).not.toBe("Legacy_Feedstock_StorageShed");
    applySiteLayout(scene);
    const roof = worldBox(named(scene, "Legacy_Feedstock_StorageShed_Roof")!), after = worldBox(vent), centre = after.getCenter(new Vector3());
    expect(centre.distanceTo(before.getCenter(new Vector3()))).toBeGreaterThan(8);
    // Over the moved roof, sitting on its ridge.
    expect(centre.x).toBeGreaterThan(roof.min.x + 2); expect(centre.x).toBeLessThan(roof.max.x - 2);
    expect(centre.z).toBeGreaterThan(roof.min.z + 2); expect(centre.z).toBeLessThan(roof.max.z - 2);
    expect(after.min.y).toBeGreaterThan(roof.max.y - 1); expect(after.min.y).toBeLessThan(roof.max.y + .1);
    // Its matrix is the store's own edit, and it is drawn in every historical state and roof mode.
    const store = SITE_LAYOUT.edits.find(edit => edit.id === "feed-store")!;
    expect(store.nodes).toContain("Legacy_Storage_MonitorVent");
    for (const date of ["2025-04-01", "2025-09-01", "2026-05-20", "2028-06-01"]) for (const cutaway of [NO_CUTAWAY, new Set(["expansion", "legacy-process"] as const)]) {
      vent.traverse(child => expect(phaseVisible(child.userData, constructionAt(dayTime(date)), cutaway as never), date).toBe(true));
    }
    // Nothing else stays behind at the old ridge.
    const left: string[] = [];
    scene.traverse(object => {
      if (!(object as { isMesh?: boolean }).isMesh) return;
      for (let node: Object3D | null = object; node; node = node.parent) if (!node.visible) return;
      const box = worldBox(object);
      if (box.min.y > 9 && box.containsPoint(new Vector3(-24.4, box.min.y + .1, -76))) left.push(canonicalNodeName(object));
    });
    expect(left).toEqual([]);
  });
  it("keeps the moved bag field off the new lanes and inside the loop road", async () => {
    const scene = await runtimeScene();
    applySiteLayout(scene);
    const loop = siteRoads().find(road => road.name === "Rear_Service")!;
    const batches = selectEditInstances(scene, { id: "probe", within: { root: "10_Storage_ROOT", min: [-20, -100], max: [30, -60] } });
    const bags = batches.flatMap(({ mesh, indices }) => indices.map(i => { const m = new Matrix4(); mesh.getMatrixAt(i, m); return { name: mesh.name, at: new Vector3().setFromMatrixPosition(m.premultiply(mesh.matrixWorld)) }; }));
    expect(bags.length).toBeGreaterThan(150);
    for (const bag of bags) {
      const x = bag.at.x, z = bag.at.z;
      const nearestLoop = Math.min(...loop.points.map(([px, , pz]) => Math.hypot(px - x, pz - z)));
      expect(nearestLoop, `${bag.name} (${x.toFixed(1)}, ${z.toFixed(1)})`).toBeGreaterThan(loop.width / 2);
      expect(z, bag.name).toBeLessThan(-71.4);
    }
  });
  it("frames the plant in the opening view: the USAC gable and the feed store are on screen", async () => {
    const camera = new PerspectiveCamera();
    setPhotoCamera(camera, HERO_CAMERA, 1650, 985, true);
    for (const point of [[33.5, 10, -57], [-20, 8, -84], [2.5, 8, -84.3], [-100.9, 10, 5.8]]) {
      const anchor = projectBlenderAnchor(point, camera, 1650, 985);
      expect(anchor.visible, point.join(",")).toBe(true);
      expect(anchor.top).toBeGreaterThan(985 * .2); expect(anchor.top).toBeLessThan(985 * .8);
    }
  });
});
