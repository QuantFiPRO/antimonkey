import { describe, expect, it } from "vitest";
import { Matrix4, PerspectiveCamera, Vector3 } from "three";
import { chooseTreeLods, FOREST_LOD, footprintDistance, nearBuilding, type ForestTree } from "./blenderForest";

const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
const tree = (x: number, z: number, facility = false): ForestTree => ({ matrix: new Matrix4().makeTranslation(x, 0, z), position: new Vector3(x, 8, z), radius: 8, variant: 0, density: .5, source: "mid", facility });

describe("forest detail around the plant", () => {
  it("measures distance to a building outline, zero inside it", () => {
    expect(footprintDistance(5, 5, square)).toBe(0);
    expect(footprintDistance(13, 5, square)).toBeCloseTo(3, 6);
    expect(footprintDistance(13, 14, square)).toBeCloseTo(5, 6);
    expect(nearBuilding(30, 5, FOREST_LOD.facilityMetres, [square])).toBe(true);
    expect(nearBuilding(36, 5, FOREST_LOD.facilityMetres, [square])).toBe(false);
  });
  it("draws facility trees at full detail anywhere in range, ahead of the distance rule", () => {
    const camera = new PerspectiveCamera(30, 1.6, 2.5, 3000);
    camera.position.set(0, 60, 420); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(true);
    const trees = [tree(0, 0, true), tree(8, -6, true), tree(30, 300), tree(0, -60), tree(400, -3000, true)];
    const choice = chooseTreeLods(trees, camera);
    expect(Array.from(choice)).toEqual([0, 0, 0, 1, 2]);
  });
});
