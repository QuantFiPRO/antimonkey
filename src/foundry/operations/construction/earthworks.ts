import { groundHeight } from "../../procedural/terrain/terrain";
import { segmentDistance, smoothstep, type GroundPoint } from "../site";

/** A compressed contextual hillside, north-east of the yard; not surveyed mine coordinates. */
export const MINE = { x: 71, z: -48, width: 13, depth: 11 } as const;
export const MINE_ACCESS: readonly GroundPoint[] = [[63.5, -34.5], [67, -38], [72, -41], [75, -44], [75, -48]];
export function inMineWorks(x: number, z: number, margin = 0) {
  if (Math.abs(x - MINE.x) < MINE.width / 2 + margin && Math.abs(z - MINE.z) < MINE.depth / 2 + margin) return true;
  for (let i = 1; i < MINE_ACCESS.length; i++) if (segmentDistance(x, z, MINE_ACCESS[i - 1], MINE_ACCESS[i]) < 2 + margin) return true;
  return false;
}
/** Shallow cut-and-cover trench, tapering into its banks. Never an invented open pit. */
export function mineCutDepth(x: number, z: number) {
  return 1.7 * (1 - smoothstep(3.2, 5.4, Math.abs(x - 69.5))) * (1 - smoothstep(.7, 2.4, Math.abs(z + 48)));
}
export const worksHeight = (x: number, z: number, disturbed: boolean) => groundHeight(x, z) - (disturbed ? mineCutDepth(x, z) : 0);
