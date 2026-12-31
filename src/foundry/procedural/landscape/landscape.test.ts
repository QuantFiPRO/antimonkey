import { describe, expect, it } from "vitest";
import {
  CANOPY_TEXELS_PER_UNIT, CROWN_VARIANTS, GROUND_GLSL, KEY_LIGHT, LIVE_SHADOW, buildCanopyMap, buildTerrainGeometry, crownGeometries,
  liveShadowCoverage, plantShrubs, plantTrees, type CrownKind,
} from "./landscape";
import { TERRAIN, creekZ, onBench, roadClearance } from "../terrain/layout/layout";
import sceneSource from "../scene/ProceduralFoundryScene.tsx?raw";
import terrainSource from "../terrain/surface/sceneTerrain.tsx?raw";

const trees = plantTrees(), shrubs = plantShrubs(trees);
const KINDS: readonly CrownKind[] = ["fir", "pine", "broadleaf", "shrub"];

describe("the landscape round the plant", () => {
  it("plants the same valley every time", () => {
    const again = plantTrees();
    expect(again).toHaveLength(trees.length);
    expect(again.slice(0, 50)).toEqual(trees.slice(0, 50));
    expect(plantShrubs(again)).toEqual(shrubs);
  });

  it("keeps the bench, the roads and the creek clear", () => {
    for (const tree of trees) {
      expect(onBench(tree.x, tree.z, 3.5)).toBe(false);
      expect(roadClearance(tree.x, tree.z)).toBeGreaterThanOrEqual(2.4);
      expect(Math.abs(tree.z - creekZ(tree.x))).toBeGreaterThanOrEqual(3);
    }
    for (const shrub of shrubs) expect(onBench(shrub.x, shrub.z, 1.2)).toBe(false);
  });

  it("mixes fir, pine and creekside broadleaf, with only a scatter of dead crowns", () => {
    const count = (kind: string) => trees.filter(tree => tree.kind === kind).length;
    expect(count("fir")).toBeGreaterThan(trees.length * 0.4);
    expect(count("pine")).toBeGreaterThan(trees.length * 0.2);
    expect(count("broadleaf")).toBeGreaterThan(50);
    expect(trees.filter(tree => tree.kind === "broadleaf").every(tree => Math.abs(tree.z - creekZ(tree.x)) < 9)).toBe(true);
    // Red-phase crowns are the only ones warmer in red than in green.
    expect(trees.filter(tree => tree.color[0] > tree.color[1]).length).toBeLessThan(trees.length * 0.02);
  });

  it("builds unit crowns (radius 1, height 1) that face outward and up", () => {
    for (const kind of KINDS) {
      const variants = crownGeometries(kind);
      expect(variants).toHaveLength(CROWN_VARIANTS);
      for (const geometry of variants) {
        const position = geometry.getAttribute("position"), normal = geometry.getAttribute("normal");
        let reach = 0, top = 0, highest = 0;
        for (let i = 0; i < position.count; i++) {
          reach = Math.max(reach, Math.hypot(position.getX(i), position.getZ(i)));
          if (position.getY(i) > top) { top = position.getY(i); highest = i; }
        }
        expect(reach, kind).toBeCloseTo(1, 6);
        expect(top, kind).toBeCloseTo(1, 6);
        // Faces turned the right way: the crown's top is lit from above, not inside out.
        expect(normal.getY(highest), kind).toBeGreaterThan(0.5);
        expect(geometry.getAttribute("color").count).toBe(position.count);
      }
    }
  });

  it("stays inside a triangle budget the playback frame rate can carry", () => {
    const triangles = (kind: CrownKind) => crownGeometries(kind).map(geometry => geometry.getIndex()!.count / 3);
    const perKind = Object.fromEntries(KINDS.map(kind => [kind, triangles(kind)])) as Record<CrownKind, number[]>;
    const total = trees.reduce((sum, tree) => sum + perKind[tree.kind][tree.variant], 0) + shrubs.reduce((sum, shrub) => sum + perKind.shrub[shrub.variant], 0);
    expect(total).toBeLessThan(1_600_000);
  });

  it("shades the ground under the stands and casts their shadows to the south-east", () => {
    const map = buildCanopyMap(trees, shrubs);
    expect(map.width).toBe(TERRAIN.width * CANOPY_TEXELS_PER_UNIT);
    expect(map.data).toHaveLength(map.width * map.height * 2);
    // One tree on its own: dense under its crown, its shadow off to the south-east only.
    const big = { ...trees.find(tree => tree.kind === "fir")!, x: 0, z: 0, radius: 1.8, height: 9 };
    const lone = buildCanopyMap([big], []);
    const at = (x: number, z: number, channel: number) => lone.data[(Math.floor((z / TERRAIN.depth + 0.5) * lone.height) * lone.width + Math.floor((x / TERRAIN.width + 0.5) * lone.width)) * 2 + channel];
    expect(at(big.x, big.z, 0)).toBeGreaterThan(100);
    expect(at(big.x + 6, big.z + 6, 0)).toBe(0);
    // The key light is north-west (negative x and z), so shade falls towards positive x and z.
    expect(KEY_LIGHT[0]).toBeLessThan(0);
    expect(KEY_LIGHT[2]).toBeLessThan(0);
    expect(at(big.x + big.height * 0.35, big.z + big.height * 0.3, 1)).toBeGreaterThan(at(big.x - big.height * 0.35, big.z - big.height * 0.3, 1));
  });

  it("knows where the live shadow map reaches, in the light's own frame", () => {
    expect(liveShadowCoverage(0, 0, 0)).toBe(1);
    expect(liveShadowCoverage(170, 0, 130)).toBe(0);
    expect(sceneSource).toContain("position={[...KEY_LIGHT]}");
    expect(sceneSource).toContain("shadow-camera-left={-LIVE_SHADOW.halfWidth}");
    expect(GROUND_GLSL).toContain(LIVE_SHADOW.halfWidth.toFixed(1));
    expect(terrainSource).toContain("castShadow={live}");
  });

  it("tells the ground shader what each place is made of", () => {
    const terrain = buildTerrainGeometry(), ground = terrain.getAttribute("aGround");
    expect(ground.count).toBe(terrain.getAttribute("position").count);
    // Session 3: w carries the baked hillshade, so graded surfaces from the site map shade like the ground round them.
    expect(ground.itemSize).toBe(4);
    expect(GROUND_GLSL).toContain("vec3 amGroundDetail(vec3 base, vec3 world, vec4 g)");
    expect(GROUND_GLSL).toContain("uniform sampler2D amSite;");
    expect(terrainSource).toContain("amGroundDetail(diffuseColor.rgb, vAmWorld, vAmGround)");
  });
});
