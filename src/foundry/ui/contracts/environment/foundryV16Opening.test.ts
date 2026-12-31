import { describe,expect,it } from "vitest";
import { PerspectiveCamera } from "three";
import { dayTime } from "../../../operations/production/model";
import { activitySeconds } from "../../../operations/playback/activity";
import { BLENDER_ACTORS,blenderActivityAtSeconds,blenderActorPose,emptyBlenderPose,type BlenderActorPose } from "../../../blender/activity/motion/blenderActivity";
import { HERO_CAMERA,projectBlenderAnchor,setPhotoCamera } from "../../../blender/camera/blenderCamera";
import { start } from "./foundryV16TestFixtures";

describe("V16 opening life", () => {
  /** Projected into the opening view (desktop panel). */
  const camera = new PerspectiveCamera();
  setPhotoCamera(camera, HERO_CAMERA, 1650, 985, true);
  const onScreen = (p: BlenderActorPose) => projectBlenderAnchor([p.x, p.y + 1, p.z], camera, 1650, 985).visible;
  it("is already busy in the first frame of the opening view: arrivals, walkers and parked vehicles", () => {
    const first = activitySeconds(start);
    const visible = (seconds: number) => BLENDER_ACTORS.map(actor => ({ actor, pose: blenderActorPose(actor, blenderActivityAtSeconds(seconds), false, false, emptyBlenderPose()) })).filter(item => item.pose.visible);
    const now = visible(first);
    expect(now.length).toBeGreaterThanOrEqual(7);
    expect(now.filter(item => item.pose.traveling && onScreen(item.pose)).length).toBeGreaterThanOrEqual(1);
    // A worker crossing between buildings and a driver walking, both on screen, in the first frame.
    const walking = now.filter(item => item.actor.rig === "worker" && item.pose.traveling && onScreen(item.pose)).map(item => item.actor.id);
    expect(walking).toEqual(expect.arrayContaining(["v15-walk-south", "v15-driver-a"]));
    // An arriving pickup, the forklift moving bags and a departing vehicle within the first 25 seconds.
    const moments = Array.from({ length: 100 }, (_, i) => visible(first + i * .25));
    const seen = (id: string, test: (p: BlenderActorPose) => boolean) => moments.some(list => list.some(item => item.actor.id === id && test(item.pose)));
    expect(seen("v15-car-c", p => p.traveling && onScreen(p))).toBe(true);
    expect(seen("v15-forklift-gap", p => p.traveling)).toBe(true);
    expect(seen("v15-car-a", p => p.traveling && onScreen(p))).toBe(true);
  });
  it("is the same scene at the start however the playhead got there", () => {
    const a = BLENDER_ACTORS.map(actor => blenderActorPose(actor, start, false, false, emptyBlenderPose()));
    BLENDER_ACTORS.forEach(actor => blenderActorPose(actor, dayTime("2027-01-01"), false, false, emptyBlenderPose()));
    const b = BLENDER_ACTORS.map(actor => blenderActorPose(actor, start, false, false, emptyBlenderPose()));
    expect(b).toEqual(a);
  });
});
