import { describe,expect,it } from "vitest";
import { InstancedMesh,Matrix4,Vector3,type Object3D } from "three";
import { GRADED_GROUND,applySiteLayout,exportedGroundHeight } from "../../layout/blenderLayout";
import { EARTHWORK,gradeGround,laneNearest,laneSurfaceHeight,siteLaneSurfaces } from "../blenderRoadSurface";
import { runtimeScene,surfaceSampler,meshNamed,bandPoints } from "../blenderRoadTestFixtures";
import { testTimeout } from "../../../../../../shared/support/lib/testTimeout";

describe("V15.1 graded ground on the committed GLB", () => {
  it("grades the terrain to the lanes: never above a ribbon, crack-free, batters meeting the ground", async () => {
    const scene = await runtimeScene();
    const before = surfaceSampler((meshNamed(scene, GRADED_GROUND.terrain).geometry).clone());
    const { report } = applySiteLayout(scene);
    expect(report.ground?.refinedCells).toBeGreaterThan(600);
    expect(report.ground?.gradedVertices).toBeGreaterThan(5000);
    const terrain = meshNamed(scene, GRADED_GROUND.terrain), sample = surfaceSampler(terrain.geometry);
    // Never above (or level with) the ribbon anywhere inside a lane.
    let inside = 0;
    for (const { lane, x, z } of bandPoints()) {
      const ground = sample(x, z), road = laneSurfaceHeight(x, z)!;
      expect(ground, `${lane} (${x.toFixed(2)}, ${z.toFixed(2)}) has terrain`).not.toBeNull();
      expect(road - ground!, `${lane} terrain shows through at (${x.toFixed(2)}, ${z.toFixed(2)})`).toBeGreaterThan(.02);
      inside++;
    }
    expect(inside).toBeGreaterThan(5000);
    // Crack-free: on every lattice line through the graded area, both sides meet.
    for (const lane of siteLaneSurfaces()) for (let i = 0; i < lane.x.length; i += 4) for (const o of [-14, -9, -5, -3.6, 0, 3.6, 5, 9, 14]) {
      const l = Math.hypot(lane.x[Math.min(i + 1, lane.x.length - 1)] - lane.x[Math.max(i - 1, 0)], lane.z[Math.min(i + 1, lane.z.length - 1)] - lane.z[Math.max(i - 1, 0)]);
      const x = lane.x[i] - (lane.z[Math.min(i + 1, lane.z.length - 1)] - lane.z[Math.max(i - 1, 0)]) / l * o, z = lane.z[i] + (lane.x[Math.min(i + 1, lane.x.length - 1)] - lane.x[Math.max(i - 1, 0)]) / l * o;
      const gx = Math.round(x / 2) * 2, gz = Math.round(z / 2) * 2;
      for (const [ax, az, bx, bz] of [[gx - 1e-3, z, gx + 1e-3, z], [x, gz - 1e-3, x, gz + 1e-3]]) {
        const a = sample(ax, az), b = sample(bx, bz);
        expect(a !== null && b !== null, `hole at (${ax.toFixed(2)}, ${az.toFixed(2)})`).toBe(true);
        // A crack is a step the grading opened: the exported terrain has a few millimetre seams of its
        // own (one, 2.7 mm at (-2.95, -4), lies beside the V16 entrance branch), which grading leaves as they were.
        const exported = Math.abs((before(ax, az) ?? 0) - (before(bx, bz) ?? 0));
        expect(Math.abs(a! - b!), `crack at (${ax.toFixed(2)}, ${az.toFixed(2)})`).toBeLessThan(Math.max(2e-3, exported + 1e-6));
      }
    }
    // Batters: no step anywhere across a section, and untouched ground at the reach.
    for (const lane of siteLaneSurfaces()) for (let i = 0; i < lane.x.length; i += 3) {
      const a = Math.max(0, i - 1), b = Math.min(lane.x.length - 1, i + 1), l = Math.hypot(lane.x[b] - lane.x[a], lane.z[b] - lane.z[a]);
      const nx = -(lane.z[b] - lane.z[a]) / l, nz = (lane.x[b] - lane.x[a]) / l;
      for (const side of [-1, 1]) {
        let last: number | null = null, lastExported: number | null = null;
        for (let o = lane.half + .25; o <= lane.half + EARTHWORK.toe + EARTHWORK.reach; o += .5) {
          const x = lane.x[i] + nx * o * side, z = lane.z[i] + nz * o * side, y = sample(x, z), exported = before(x, z);
          if (y === null || siteLaneSurfaces().some(other => other !== lane && (laneNearest(other, x, z)?.distance ?? Infinity) < other.half + EARTHWORK.toe + 1)) { last = null; continue; }
          // Grading never opens a step; untouched ground keeps the exported slope (V16: the entrance branch
          // ends below the steep bank south of the white tanks, 14 m out).
          if (last !== null) expect(Math.abs(y - last), `${lane.name} step at ${i}/${side} ${o.toFixed(2)} m`).toBeLessThan(Math.max(.6, Math.abs((exported ?? 0) - (lastExported ?? 0)) + 1e-6));
          lastExported = exported;
          last = y;
        }
        const x = lane.x[i] + nx * (lane.half + EARTHWORK.toe + EARTHWORK.reach - .3) * side, z = lane.z[i] + nz * (lane.half + EARTHWORK.toe + EARTHWORK.reach - .3) * side;
        const now = sample(x, z), was = before(x, z);
        const another = siteLaneSurfaces().some(other => other !== lane && laneNearest(other, x, z) !== null);
        if (now !== null && was !== null && !another) expect(Math.abs(now - was), `${lane.name} batter still open at the reach (${i}/${side})`).toBeLessThan(.02);
      }
    }
  }, testTimeout(120_000));
  it("carries the rock face and yard with the ground and clears vegetation from the roads", async () => {
    const scene = await runtimeScene();
    const { report } = applySiteLayout(scene);
    expect(report.ground?.vegetationRemoved).toBeGreaterThan(10);
    expect(report.ground?.overlayVertices).toBeGreaterThan(100);
    const instance = new Matrix4(), at = new Vector3();
    scene.traverse(object => {
      if (!(object instanceof InstancedMesh)) return;
      let vegetation = false;
      for (let node: Object3D | null = object; node; node = node.parent) if (node.userData.foundryVegetation !== undefined) vegetation = true;
      if (!vegetation) return;
      for (let i = 0; i < object.count; i++) {
        object.getMatrixAt(i, instance); at.setFromMatrixPosition(instance.premultiply(object.matrixWorld));
        for (const lane of siteLaneSurfaces()) {
          const hit = laneNearest(lane, at.x, at.z);
          if (hit) expect(hit.distance - lane.half, `${object.name} #${i} on ${lane.name}`).toBeGreaterThan(EARTHWORK.toe + .5);
        }
      }
    });
    // The rock face stays under every ribbon, and wherever it was graded it lies on the graded ground
    // (no saw-tooth along a toe or where the fill meets the bank: it stays above the terrain, a few cm up).
    const rock = meshNamed(scene, GRADED_GROUND.rock), position = rock.geometry.getAttribute("position");
    const terrain = surfaceSampler(meshNamed(scene, GRADED_GROUND.terrain).geometry);
    let onBatter = 0;
    for (let v = 0; v < position.count; v++) {
      const x = position.getX(v), y = position.getY(v), z = position.getZ(v), road = laneSurfaceHeight(x, z);
      if (road !== null) { expect(y, `rock vertex ${v} under a ribbon`).toBeLessThan(road - .04); continue; }
      const raw = exportedGroundHeight(x, z), graded = gradeGround(x, z, raw), ground = terrain(x, z);
      if (Math.abs(graded - raw) < .05 || ground === null) continue;
      onBatter++;
      expect(y - ground, `rock vertex ${v} on a batter at (${x.toFixed(1)}, ${z.toFixed(1)})`).toBeGreaterThan(-.06);
      expect(y - ground, `rock vertex ${v} on a batter at (${x.toFixed(1)}, ${z.toFixed(1)})`).toBeLessThan(.2);
    }
    expect(onBatter).toBeGreaterThan(50);
  }, testTimeout(120_000));
});
