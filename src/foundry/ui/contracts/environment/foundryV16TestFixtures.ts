import { FOUNDRY_RANGE } from "../../../../shared/data/foundryLedger";
import { dayTime } from "../../../operations/production/model";
import { BLENDER_ACTORS,blenderActorPose,emptyBlenderPose } from "../../../blender/activity/motion/blenderActivity";

export const V15_LANES: Record<string, number[][]> = {
  Rear_Service: [[65, -55], [61, -64], [54, -68], [47, -72], [39, -76], [33, -79], [25.5, -84.6], [18, -90], [8, -95.4], [-3.5, -98.8], [-14, -99.4], [-23, -99.6], [-31, -99], [-37, -98.2], [-46, -94], [-53, -90.6], [-59.5, -86.8], [-65, -82.4], [-71, -76.4], [-80, -67.6], [-90, -60]],
  Yard_Internal: [[38, -77.6], [33, -71.6], [22, -68.4], [8, -67.9], [-6, -67.9], [-17, -67], [-25, -64]],
  Expansion_Link: [[-25, -64], [-27.5, -59.2], [-31.5, -55.3], [-46, -54.8], [-55, -52], [-58.2, -45], [-58.2, -36], [-57, -30.8]],
};

export const start = dayTime(FOUNDRY_RANGE.start), end = dayTime(FOUNDRY_RANGE.end);

export const pose = (id: string, at: number) => blenderActorPose(BLENDER_ACTORS.find(actor => actor.id === id)!, at, false, false, emptyBlenderPose());
