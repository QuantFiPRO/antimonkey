import { describe,expect,it } from "vitest";
import { PerspectiveCamera,Vector3 } from "three";
import { FOUNDRY_RANGE } from "../../../../shared/data/foundryLedger";
import { DAY_MS,dayTime } from "../../../operations/production/model";
import {
BLENDER_ACTORS,
BRANCH_IN,
BRANCH_OUT,
BRANCH_TURN,
LOT_SLOTS,
SITE_DAY,
blenderActivityAtSeconds,
blenderActorPose,
blenderSiteObstacles,
emptyBlenderPose,
} from "../../../blender/activity/motion/blenderActivity";
import { HERO_CAMERA,HERO_ZOOM,PHOTO_FIT_DISTANCE,PHOTO_FIT_POSITION,projectBlenderAnchor,setPhotoCamera } from "../../../blender/camera/blenderCamera";
import { SITE_LAYOUT,siteGroundHeight,siteRoads } from "../../../blender/world/site/layout/blenderLayout";
import { siteLaneSurfaces,smoothCentreline } from "../../../blender/world/site/roads/blenderRoadSurface";
import { rasterSnowTracks,snowTrackLanes,TRACK_GRID } from "../../../blender/world/environment/weather/blenderSnowTracks";
import { SNOW_SURFACES,branchSnow,snowCover,snowShade } from "../../../blender/world/environment/weather/blenderSeason";
import { CLEARING,CLEARING_SHRUBS,CLEARING_TREES,clearingAt,logPlacement } from "../../../blender/world/environment/vegetation/blenderClearing";
import { constructionAt } from "../../../operations/construction/construction";
import manifest from "../../../assets/thompson-falls-v13.manifest.json";
import { V15_LANES,pose } from "./foundryV16TestFixtures";

describe("V16 entrance road", () => {
  const branch = siteRoads().find(road => road.name === "Entrance_Branch")!;
  const surface = siteLaneSurfaces().find(lane => lane.name === "Entrance_Branch")!;
  it("forms the main entrance's Y at J1 and connects to the red barns and expansion by Legacy_Yard_Lane", () => {
    const lane = SITE_LAYOUT.lanes.find(item => item.name === "Entrance_Branch")!;
    expect(lane.points[0]).toEqual([65, -55]);
    const yard = (manifest.roads as { name: string; points: number[][] }[]).find(item => item.name === "Legacy_Yard_Lane")!;
    const tail = lane.points[lane.points.length - 1];
    expect(Math.min(...yard.points.map(p => Math.hypot(p[0] - tail[0], p[2] - tail[1])))).toBeLessThan(1);
    // The V11 stub it replaces is hidden and out of the road graph.
    expect(lane.replaces).toBe("Road_Through_Fork_Connector");
    expect(siteRoads().some(road => road.name === "Through_Fork_Connector")).toBe(false);
    // The approved right-side lanes are untouched.
    for (const name of ["Rear_Service", "Yard_Internal", "Expansion_Link"]) {
      expect(SITE_LAYOUT.lanes.find(item => item.name === name)!.points, name).toEqual(V15_LANES[name]);
    }
    expect(surface.pinned).toEqual([0, surface.x.length - 1]);
  });
  it("is drivable: lane width, level surface, gentle grade, a car's turning radius", () => {
    expect(branch.width).toBeGreaterThanOrEqual(4.5);
    let maxGrade = 0;
    for (let i = 1; i < surface.h.length; i++) maxGrade = Math.max(maxGrade, Math.abs(surface.h[i] - surface.h[i - 1]) / surface.spacing);
    expect(maxGrade).toBeLessThan(.02);
    const line = smoothCentreline(SITE_LAYOUT.lanes.find(item => item.name === "Entrance_Branch")!.points);
    let minRadius = Infinity;
    for (let i = 4; i < line.length - 4; i++) {
      const [ax, az] = line[i - 4], [bx, bz] = line[i], [cx, cz] = line[i + 4];
      const area = Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2;
      if (area > 1e-6) minRadius = Math.min(minRadius, Math.hypot(bx - ax, bz - az) * Math.hypot(cx - bx, cz - bz) * Math.hypot(cx - ax, cz - az) / (4 * area));
    }
    // A pickup's steering limit (0.6 rad over a 3.55 m wheelbase) turns at ~5.2 m.
    expect(minRadius).toBeGreaterThan(6);
    // Level cross-section: the drawn surface across the lane differs only by the crown.
    for (let i = 0; i < surface.x.length; i += 5) {
      const centre = siteGroundHeight(surface.x[i], surface.z[i]);
      const a = Math.max(0, i - 1), b = Math.min(surface.x.length - 1, i + 1), l = Math.hypot(surface.x[b] - surface.x[a], surface.z[b] - surface.z[a]);
      const nx = -(surface.z[b] - surface.z[a]) / l, nz = (surface.x[b] - surface.x[a]) / l;
      for (const side of [-1, 1]) expect(Math.abs(siteGroundHeight(surface.x[i] + nx * side * 1.9, surface.z[i] + nz * side * 1.9) - centre)).toBeLessThan(.05);
    }
  });
  it("keeps clear of buildings, equipment and poles", () => {
    const solids = blenderSiteObstacles().filter(item => item.phase === "static" && /_(Walls|Foundation)$|Collector|WhiteTank/.test(item.name));
    const segment = (px: number, pz: number, ax: number, az: number, bx: number, bz: number) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(ax + dx * t - px, az + dz * t - pz); };
    const toLane = (x: number, z: number) => { let best = Infinity; for (let i = 0; i < surface.x.length - 1; i++) best = Math.min(best, segment(x, z, surface.x[i], surface.z[i], surface.x[i + 1], surface.z[i + 1])); return best - surface.half; };
    for (const item of solids) for (let i = 0; i < item.footprint.length; i++) {
      const [ax, az] = item.footprint[i], [bx, bz] = item.footprint[(i + 1) % item.footprint.length];
      for (let k = 0; k <= 8; k++) expect(toLane(ax + (bx - ax) * k / 8, az + (bz - az) * k / 8), item.name).toBeGreaterThan(.9);
    }
    for (const item of SITE_LAYOUT.equipment.filter(entry => entry.shape === "box" && entry.at && !entry.frame)) {
      const [x, , z] = item.at!, [sx, , sz] = item.size!;
      for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) expect(toLane(x + dx * sx / 2, z + dz * sz / 2), item.id).toBeGreaterThan(.4);
    }
    for (const pole of SITE_LAYOUT.power.poles) expect(toLane(pole.at[0], pole.at[1]), pole.id).toBeGreaterThan(3);
  });
  it("is used: a maintenance pickup drives in, turns in the yard and drives out, on the drawn surface", () => {
    const pickup = BLENDER_ACTORS.find(actor => actor.id === "v16-branch-pickup")!;
    let onBranch = 0;
    const headings: number[] = [];
    for (let seconds = 0; seconds < 12 * SITE_DAY; seconds += .2) {
      const p = blenderActorPose(pickup, blenderActivityAtSeconds(seconds), false, false, emptyBlenderPose());
      if (!p.visible) continue;
      expect(Math.abs(p.y - .02 - siteGroundHeight(p.x, p.z)), `pickup floats at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`).toBeLessThan(.12);
      expect(Math.abs(p.steer)).toBeLessThanOrEqual(.6);
      if (Math.hypot(p.x - 26.2, p.z + 43.2) < 3 && p.traveling) { onBranch++; headings.push(p.angle); }
    }
    expect(onBranch).toBeGreaterThan(10);
    // It passes the USAC building both ways: in (heading west-south-west) and back out after its turn.
    const turnedRound = headings.some(a => headings.some(b => Math.abs(Math.cos(a - b) + 1) < .05));
    expect(turnedRound).toBe(true);
    for (const path of [BRANCH_IN, BRANCH_TURN, BRANCH_OUT]) expect(path.total).toBeGreaterThan(5);
  });
  it("is plowed in winter: the snow tracks follow the branch, and no longer the hidden stub", () => {
    const factor = rasterSnowTracks(snowTrackLanes(siteRoads()));
    const at = (x: number, z: number) => factor[Math.floor((z - TRACK_GRID.minZ) / TRACK_GRID.sizeZ * TRACK_GRID.height) * TRACK_GRID.width + Math.floor((x - TRACK_GRID.minX) / TRACK_GRID.sizeX * TRACK_GRID.width)];
    for (let i = 10; i < surface.x.length - 10; i += 8) expect(at(surface.x[i], surface.z[i]), `${surface.x[i].toFixed(1)},${surface.z[i].toFixed(1)}`).toBeLessThan(.75);
    expect(at(54, -30)).toBeCloseTo(1, 1);
  });
  it("moved the south staff bay across the branch and the fan box off it, nothing else", () => {
    expect(LOT_SLOTS).toEqual([[45.2, -63.6], [45.2, -57.4], [45.2, -46.6]]);
    // The fan box moved 3.7 m from V15's (12.4, -37.2), against its filter box.
    const fan = SITE_LAYOUT.equipment.find(item => item.id === "fan-unit")!.at!;
    expect(fan).toEqual([11.2, 3.8, -40.7]);
    expect(Math.hypot(fan[0] - 12.4, fan[2] + 37.2)).toBeLessThan(4);
  });
});

describe("V16 opening camera", () => {
  it("is the photo-fitted view about two zoom steps closer, same direction, roll and field of view", () => {
    const target = new Vector3(...HERO_CAMERA.target), photo = new Vector3(...PHOTO_FIT_POSITION), hero = new Vector3(...HERO_CAMERA.position);
    expect(hero.distanceTo(target) / photo.distanceTo(target)).toBeCloseTo(HERO_ZOOM, 3);
    expect(HERO_ZOOM).toBeGreaterThan(.95 ** 2 - .05); expect(HERO_ZOOM).toBeLessThan(.95 ** 2 + .03);
    expect(hero.clone().sub(target).normalize().angleTo(photo.clone().sub(target).normalize())).toBeLessThan(1e-5);
    expect(PHOTO_FIT_DISTANCE).toBeCloseTo(photo.distanceTo(target), 6);
  });
  it("keeps the plant centred and the whole expansion, roof included, in frame at desktop and laptop sizes", () => {
    const corners = [[-131, 4, -3], [-100, 4, 37], [-71, 4, 15], [-102, 4, -26], [-131, 16, -3], [-100, 16, 37], [-71, 16, 15], [-102, 16, -26]];
    for (const [w, h] of [[1650, 985], [1440, 800], [1280, 720], [1100, 700]]) {
      const camera = new PerspectiveCamera(); setPhotoCamera(camera, HERO_CAMERA, w, h, true);
      for (const point of corners) { const a = projectBlenderAnchor(point, camera, w, h); expect(a.visible, `${w}x${h} ${point}`).toBe(true); expect(a.top / h).toBeGreaterThan(.06); }
      const gable = projectBlenderAnchor([33.5, 10, -57], camera, w, h);
      expect(gable.left / w).toBeGreaterThan(.3); expect(gable.left / w).toBeLessThan(.5);
    }
  });
});

describe("V16 winters", () => {
  const at = (date: string) => dayTime(date);
  it("covers both reported winters: late-October dustings only on shade, a November build, full Dec-Feb cover, a March thaw", () => {
    for (const year of [2024, 2025]) {
      let lateOctoberShade = 0, lateOctoberOpen = 0, november = 0;
      for (let day = 18; day <= 31; day++) { const t = Date.UTC(year, 9, day); lateOctoberShade = Math.max(lateOctoberShade, snowShade(t)); lateOctoberOpen = Math.max(lateOctoberOpen, snowCover(t)); }
      for (let day = 1; day <= 30; day++) november = Math.max(november, snowCover(Date.UTC(year, 10, day)));
      expect(lateOctoberShade, `${year} late October`).toBeGreaterThan(.08); expect(lateOctoberOpen).toBe(0);
      expect(november).toBeGreaterThan(.3);
      for (const month of [11, 0, 1]) expect(snowCover(Date.UTC(month === 11 ? year : year + 1, month, 20)), `${year} ${month}`).toBeGreaterThan(.95);
      expect(snowCover(Date.UTC(year + 1, 3, 2))).toBeLessThan(.05);
      expect(snowShade(Date.UTC(year + 1, 3, 6))).toBeGreaterThan(.05);
      expect(snowCover(Date.UTC(year + 1, 6, 1))).toBe(0); expect(snowShade(Date.UTC(year + 1, 6, 1))).toBe(0);
    }
    // Two winters, not one copy: their dates differ.
    const curve = (year: number) => Array.from({ length: 40 }, (_, i) => snowCover(Date.UTC(year, 10, 1) + i * 3 * DAY_MS).toFixed(3)).join();
    expect(curve(2024)).not.toBe(curve(2025));
  });
  it("frosts the conifers only for a few days after snowfalls, never in summer", () => {
    let winterMax = 0, frostedDays = 0;
    for (let t = at("2024-12-01"); t < at("2025-03-01"); t += DAY_MS) { const b = branchSnow(t); winterMax = Math.max(winterMax, b); if (b > .05) frostedDays++; }
    expect(winterMax).toBeGreaterThan(.4); expect(frostedDays).toBeGreaterThan(8); expect(frostedDays).toBeLessThan(60);
    for (let t = at("2025-05-01"); t < at("2025-10-01"); t += DAY_MS) expect(branchSnow(t)).toBe(0);
  });
  it("puts snow on the unheated storage roofs and barns, never on the heated process buildings", () => {
    expect(SNOW_SURFACES.V7_QA_PaintedDeepGreenRoof.kind).toBe("roof");
    expect(SNOW_SURFACES.V11_PBR_PaleCreamRoof.kind).toBe("roof");
    expect(SNOW_SURFACES.PBR_Weathered_GalvanizedRoof).toBeUndefined();
  });
});

describe("V16 pre-expansion ground and clearing", () => {
  it("stands sparse trees and brush on the future pad's edges before construction, clear of roads and the construction era's props", () => {
    expect(CLEARING_TREES.length).toBeGreaterThanOrEqual(4); expect(CLEARING_TREES.length).toBeLessThanOrEqual(8);
    expect(CLEARING_SHRUBS.length).toBeGreaterThan(20);
    const segment = (px: number, pz: number, a: readonly number[], b: readonly number[]) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(a[0] + dx * t - px, a[1] + dz * t - pz); };
    const roadGap = (x: number, z: number) => Math.min(...siteRoads().map(road => { let best = Infinity; for (let i = 0; i < road.points.length - 1; i++) best = Math.min(best, segment(x, z, [road.points[i][0], road.points[i][2]], [road.points[i + 1][0], road.points[i + 1][2]])); return best - road.width / 2; }));
    const props = (manifest.obstacles as { name: string; phase: string; footprint: number[][] }[]).filter(item => item.phase === "temporary");
    const propGap = (x: number, z: number) => Math.min(...props.map(item => Math.min(...item.footprint.map((p, i) => segment(x, z, p, item.footprint[(i + 1) % item.footprint.length])))));
    for (const tree of CLEARING_TREES) { expect(roadGap(...tree.at), tree.id).toBeGreaterThan(3); expect(propGap(...tree.at), tree.id).toBeGreaterThan(2.5); }
    for (const shrub of CLEARING_SHRUBS) { expect(roadGap(...shrub.at)).toBeGreaterThan(2); expect(propGap(...shrub.at)).toBeGreaterThan(1.5); }
    for (const date of [FOUNDRY_RANGE.start, "2024-12-15", "2025-04-30"]) {
      const state = clearingAt(constructionAt(dayTime(date)));
      expect(state.trees.every(tree => tree === "standing"), date).toBe(true); expect(state.shrubs.every(Boolean), date).toBe(true); expect(state.logs).toBe(0);
    }
  });
  it("clears them through the 2025 preparation steps: brush, then felled trees that lie, are decked and hauled away", () => {
    let previous = clearingAt(constructionAt(dayTime("2025-04-30"))), sawFelled = false, peakLogs = 0;
    for (let t = dayTime("2025-05-01"); t <= dayTime("2025-10-15"); t += DAY_MS / 4) {
      const state = clearingAt(constructionAt(t));
      state.trees.forEach((tree, i) => {
        const order = { standing: 0, felled: 1, gone: 2 };
        expect(order[tree], `tree ${i} goes back`).toBeGreaterThanOrEqual(order[previous.trees[i]]);
        if (tree === "felled") sawFelled = true;
        // Nothing vanishes from standing: every tree lies felled first.
        if (previous.trees[i] === "standing") expect(tree).not.toBe("gone");
      });
      state.shrubs.forEach((standing, i) => { if (standing) expect(previous.shrubs[i]).toBe(true); });
      peakLogs = Math.max(peakLogs, state.logs);
      previous = state;
    }
    expect(sawFelled).toBe(true);
    expect(peakLogs).toBe(CLEARING_TREES.length * CLEARING.logsPerTree);
    expect(clearingAt(constructionAt(dayTime("2025-07-15"))).logs).toBe(0);
    for (const date of ["2025-10-01", "2026-01-01", "2026-06-01"]) {
      const state = clearingAt(constructionAt(dayTime(date)));
      expect(state.trees.every(tree => tree === "gone"), date).toBe(true); expect(state.shrubs.some(Boolean), date).toBe(false); expect(state.logs, date).toBe(0);
    }
    // The deck lies on the ground at the field edge, clear of the pad.
    for (let i = 0; i < 18; i++) { const log = logPlacement(i); expect(log.y - siteGroundHeight(log.x, log.z)).toBeGreaterThan(.15); expect(log.y - siteGroundHeight(log.x, log.z)).toBeLessThan(1.2); }
  });
  it("seeks to the same clearing from either direction", () => {
    const dates = ["2025-05-20", "2025-06-05", "2025-04-01", "2025-08-01", "2025-05-20"].map(dayTime);
    const states = dates.map(t => JSON.stringify(clearingAt(constructionAt(t))));
    expect(states[4]).toBe(states[0]);
  });
});

describe("V16 deterministic seeking", () => {
  it("rebuilds the same actors, snow and clearing for a date whatever was shown before", () => {
    const dates = ["2024-11-05", "2025-06-03", "2025-12-20", "2026-05-20", "2028-02-01"].map(dayTime);
    const snapshot = (t: number) => JSON.stringify({ actors: BLENDER_ACTORS.map(actor => blenderActorPose(actor, t, false, t > dayTime(FOUNDRY_RANGE.reported), emptyBlenderPose())), snow: [snowCover(t), snowShade(t), branchSnow(t)], clearing: clearingAt(constructionAt(t)) });
    const forward = dates.map(snapshot), backward = [...dates].reverse().map(snapshot).reverse();
    expect(backward).toEqual(forward);
    expect(pose("v16-visit-guest-1", dates[0])).toEqual(pose("v16-visit-guest-1", dates[0]));
  });
});
