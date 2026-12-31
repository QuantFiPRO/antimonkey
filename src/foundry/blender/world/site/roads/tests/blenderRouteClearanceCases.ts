import { expect,it } from "vitest";
import { emptyPose,sampleTravel } from "../../../../../operations/playback/activity";
import { insidePolygon } from "../../../../../operations/site";
import { BLENDER_CAR_PATH,blenderPathHeight } from "../../../../activity/motion/blenderActivity";
import type { GroundPoint } from "../../../../../procedural/terrain/layout/layout";
import { SITE_OBSTACLES,STATIC_IGNORED } from "../../../../activity/schedule/blenderActivityTestFixtures";
import type { TravelPath } from "../../../../../operations/playback/activity";

export function testRouteClearance(paths: readonly TravelPath[]) {
  it("keeps centrelines out of authored footprints for every route", () => {
    const obstacles = SITE_OBSTACLES.filter(obstacle => !STATIC_IGNORED.test(obstacle.name) && obstacle.phase === "static");
    for (const path of paths) {
      const pose = emptyPose();
      for (let distance = 0; distance <= path.total; distance += .8) {
        sampleTravel(path, distance, pose);
        const hits = obstacles.filter(obstacle => insidePolygon(pose.x, pose.z, obstacle.footprint as GroundPoint[]));
        expect(hits.map(hit => hit.name), `(${pose.x.toFixed(1)},${pose.z.toFixed(1)})`).toEqual([]);
      }
    }
    expect(blenderPathHeight(BLENDER_CAR_PATH, 0)).toBeGreaterThan(-10);
  });
}
