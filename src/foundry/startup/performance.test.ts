import { expect, it } from "vitest";
import { ACTORS, activityContext, actorPose, emptyPose } from "../operations/playback/activity";
import { activityPieces } from "../procedural/scene/motion/sceneActivity";
import { buildTerrainGeometry, plantTrees, plantShrubs, buildCanopyMap } from "../procedural/landscape/landscape";
import { buildSiteMap } from "../procedural/terrain/terrain";
import { buildPlant, plantFootprints } from "../procedural/plant/plant";
import { constructionAt } from "../operations/construction/construction";
import { dayTime, DAY_MS } from "../operations/production/model";
import { testTimeout } from "../../shared/support/lib/testTimeout";

/** CPU/model measurements only. This does not create a browser, canvas or WebGL renderer. */
it("keeps the fleet in three bounded instance pools and measures scene preparation", () => {
  const start = performance.now();
  const terrain = buildTerrainGeometry(), trees = plantTrees(), shrubs = plantShrubs(trees);
  const canopy = buildCanopyMap(trees, shrubs, plantFootprints()), site = buildSiteMap();
  const sceneMs = performance.now() - start;
  const counts = { box: 0, cylinder: 0, dome: 0 };
  for (const part of activityPieces()) counts[part.shape]++;
  expect(counts.box).toBeLessThanOrEqual(400); expect(counts.cylinder).toBeLessThanOrEqual(30); expect(counts.dome).toBeLessThanOrEqual(30);
  const phases: Record<string, { milliseconds: number; parts: number; batches: number }> = {};
  for (const date of ["2025-04-01", "2025-10-15", "2025-11-15", "2025-12-20", "2026-03-01", "2026-05-14"]) {
    const construction = constructionAt(dayTime(date)), t = performance.now();
    const parts = buildPlant({ expansion: date >= "2026-05-14" ? "installed" : "construction", cutaway: true, construction });
    phases[construction.phase] = { milliseconds: +(performance.now() - t).toFixed(2), parts: parts.length, batches: new Set(parts.map(p => `${p.group}:${p.shape}:${p.finish}`)).size };
    expect(parts.length).toBeLessThan(6000);
  }
  const poses = ACTORS.map(emptyPose), frames = 6000, t = performance.now();
  for (let i = 0; i < frames; i++) {
    const at = dayTime("2025-10-01") + i / 60 * DAY_MS * 30.4375 / 20, context = activityContext(at, false);
    for (let j = 0; j < ACTORS.length; j++) actorPose(ACTORS[j], at, false, false, poses[j], context);
  }
  const actorFrameMs = (performance.now() - t) / frames;
  expect(poses.every(p => Number.isFinite(p.x + p.z))).toBe(true);
  console.info("FOUNDRY_CPU", JSON.stringify({ sceneMs: +sceneMs.toFixed(2), terrainVertices: terrain.getAttribute("position").count,
    trees: trees.length, shrubs: shrubs.length, textureBytes: canopy.data.byteLength + site.data.byteLength, actors: ACTORS.length, instances: counts, actorFrameMs: +actorFrameMs.toFixed(4), phases }));
  terrain.dispose();
}, testTimeout(30_000));
