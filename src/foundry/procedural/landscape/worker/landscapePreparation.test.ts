import { expect, it } from "vitest";
import { buildLandscapeData, landscapeTransfers, packGeometry, unpackGeometry } from "./landscapePreparation";
import { buildTerrainGeometry, plantTrees, plantShrubs } from "../landscape";
import { groundHeight } from "../../terrain/terrain";
import { testTimeout } from "../../../../shared/support/lib/testTimeout";

it("measures the remaining cold main-thread heightfield initialization", () => {
  const start = performance.now();
  expect(Number.isFinite(groundHeight(0, 0))).toBe(true);
  console.info("FOUNDRY_COLD_HEIGHTFIELD_MS", +(performance.now() - start).toFixed(2));
});

it("prepares the existing landscape as transferable data without changing terrain or vegetation", async () => {
  const stages: Record<string, number> = {};
  let yields = 0;
  const data = await buildLandscapeData(async () => { yields++; }, (stage, build) => {
    const start = performance.now(), result = build();
    stages[stage] = +(performance.now() - start).toFixed(2);
    return result;
  });
  expect(yields).toBe(6);
  expect(data.ground.field).toBeInstanceOf(Float32Array);
  expect(data.trees).toEqual(plantTrees());
  expect(data.shrubs).toEqual(plantShrubs(data.trees));
  const original = buildTerrainGeometry(), restored = unpackGeometry(structuredClone(data.terrain));
  expect(packGeometry(restored)).toEqual(packGeometry(original));
  expect(data.canopy.data).toHaveLength(data.canopy.width * data.canopy.height * 2);
  expect(data.site.data).toHaveLength(data.site.width * data.site.height * 4);
  const transfers = landscapeTransfers(data);
  expect(transfers).toHaveLength(new Set(transfers).size);
  const transferred = structuredClone(data, { transfer: transfers });
  expect(transferred.terrain.attributes.position.array.length).toBe(101441 * 3);
  expect(data.terrain.attributes.position.array.byteLength).toBe(0);
  expect(data.ground.field.byteLength).toBe(0);
  console.info("FOUNDRY_PREPARATION_STAGES_MS", JSON.stringify(stages));
}, testTimeout(30_000));
