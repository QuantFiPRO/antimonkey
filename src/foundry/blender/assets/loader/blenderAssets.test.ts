import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Box3, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Texture, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { inspectBlenderGlb } from "./blenderAssetContract";
import { applyConstruction, canonicalNodeName, cutawayScopes, disposeBlenderScene, EXPANSION_V11, indexBlenderObject, NO_CUTAWAY, selectionFromNode, validateExpansionRoot, type BlenderSceneIndex, type RoofScope } from "../../scene/blenderScene";
import { buildForest, chooseTreeLods, applyTreeLods } from "../../world/environment/vegetation/forest/blenderForest";
import { isStretchedTree } from "../../world/environment/vegetation/blenderHeroTree";
import { applyLookMaterials, groundOcclusionUv, planarUvError } from "../../world/environment/light/blenderLook";
import { PerspectiveCamera } from "three";
import { constructionAt } from "../../../operations/construction/construction";
import { dayTime } from "../../../operations/production/model";
import manifest from "../../../assets/thompson-falls-v13.manifest.json";
import { testTimeout } from "../../../../shared/support/lib/testTimeout";

function runtimeBinary() {
  const file = readFileSync(new URL("../../../assets/thompson-falls-v13.glb", import.meta.url));
  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
}

describe("committed Blender runtime asset", () => {
  it("contains one embedded scene with all construction stages and native GPU instances", () => {
    const glb = runtimeBinary(), checked = inspectBlenderGlb(glb);
    expect(checked.bytes).toBeGreaterThan(100_000);
    expect(checked.bytes).toBeLessThan(20_000_000);
    expect(checked.phases).toEqual(expect.arrayContaining(["foundation", "steel", "enclosure", "roof", "temporary"]));
    expect(checked.instancingNodes).toBeGreaterThan(0);
    expect(() => inspectBlenderGlb(glb.slice(0, 40))).toThrow();
    expect(manifest.expansion.correctionAlreadyApplied).toBe(true);
    expect(manifest.roofNodes.some(name => /Terrain_|_Foundation$|_Walls$|_Window_/.test(name))).toBe(false);
  });

  it("parses with the installed Three GLTFLoader and preserves named hierarchy, metre scale and instances", async () => {
    const binary = runtimeBinary();
    const loader = new GLTFLoader();
    // Node-only geometry initialization benchmark: deliberately excludes browser
    // image decoding, GPU upload, shader compilation, rendering and visual QA.
    loader.register(() => ({ name: "test-texture-decode-stub", loadTexture: async () => new Texture() }));
    const started = performance.now();
    const { scene } = await loader.parseAsync(binary, "");
    const geometryParseMs = performance.now() - started;
    const index: BlenderSceneIndex = { objects: [], roofs: [], zones: new Map(), materials: new Set(), pickBlockers: [], bounds: new Box3() };
    const indexStart = performance.now();
    validateExpansionRoot(scene);
    let instances = 0, instancedMeshes = 0, triangles = 0, meshes = 0;
    const names = new Set<string>();
    scene.traverse(object => {
      names.add(canonicalNodeName(object));
      indexBlenderObject(index, object);
      if (object instanceof InstancedMesh) { instances += object.count; instancedMeshes++; }
      if (object instanceof Mesh) {
        meshes++;
        triangles += (object.geometry.index?.count ?? object.geometry.getAttribute("position").count) / 3 * (object instanceof InstancedMesh ? object.count : 1);
      }
    });
    const semanticIndexMs = performance.now() - indexStart;
    expect(instances).toBeGreaterThan(10_000);
    expect(instancedMeshes).toBeGreaterThan(0);
    expect(index.roofs.length).toBeGreaterThan(5);
    expect(index.zones.has("legacy")).toBe(true);
    expect(index.zones.has("smelting")).toBe(true);
    expect(names.has("EXPANSION_51x36_5m_APPROX")).toBe(true);
    expect([...index.materials].length).toBeLessThan(80);
    const legacyIds = new Set((index.zones.get("legacy") ?? []).map(node => {
      const selection = selectionFromNode(node);
      return selection?.kind === "zone" ? selection.objectId : null;
    }));
    expect(legacyIds.has("Legacy_USAC_ProcessBuilding")).toBe(true);
    expect(legacyIds.has("Legacy_Front_Link")).toBe(true);
    const phaseRoots = ["EXPANSION_51x36_5m_APPROX", "Expansion_Steel_PHASE", "Expansion_Enclosure_PHASE", "Expansion_Roof_PHASE"];
    for (const name of phaseRoots) {
      let matched = false;
      scene.traverse(node => {
        if (canonicalNodeName(node) !== name) return;
        matched = true;
        expect(node.getWorldPosition(new Vector3()).distanceTo(new Vector3(...EXPANSION_V11.position)), name).toBeLessThan(.02);
        const axis = new Vector3(1, 0, 0).transformDirection(node.matrixWorld);
        expect(Math.atan2(-axis.z, axis.x), name).toBeCloseTo(EXPANSION_V11.yaw, 3);
      });
      expect(matched, name).toBe(true);
    }
    const transforms = new Map(index.objects.map(node => [node.uuid, node.matrixWorld.toArray()]));
    const stateAt = (date: string) => {
      applyConstruction(index, constructionAt(dayTime(date)), NO_CUTAWAY);
      scene.updateMatrixWorld(true);
      for (const node of index.objects) expect(node.matrixWorld.toArray(), canonicalNodeName(node)).toEqual(transforms.get(node.uuid));
      return index.objects.filter(node => node.visible).map(canonicalNodeName).sort();
    };
    const steelDate = stateAt("2026-01-20");
    stateAt("2026-06-01"); stateAt("2025-04-01");
    expect(stateAt("2026-01-20")).toEqual(steelDate);
    // Legacy roofs stay on in every state; the cutaway opens only the illustrated interiors.
    const scope = (node: { userData: { foundryRoofScope?: RoofScope } }) => node.userData.foundryRoofScope;
    applyConstruction(index, constructionAt(dayTime("2026-06-01")), NO_CUTAWAY);
    expect(index.roofs.every(node => node.visible)).toBe(true);
    applyConstruction(index, constructionAt(dayTime("2026-06-01")), cutawayScopes(true, false));
    expect(index.roofs.filter(node => scope(node) === "expansion").every(node => !node.visible)).toBe(true);
    expect(index.roofs.filter(node => scope(node) !== "expansion").every(node => node.visible)).toBe(true);
    applyConstruction(index, constructionAt(dayTime("2025-07-01")), cutawayScopes(true, true));
    expect(index.roofs.filter(node => scope(node) === "legacy").length).toBeGreaterThan(25);
    expect(index.roofs.filter(node => scope(node) === "legacy").every(node => node.visible)).toBe(true);
    expect(index.roofs.filter(node => scope(node) === "legacy-process").every(node => !node.visible)).toBe(true);
    for (const date of ["2025-04-01", "2025-11-20", "2026-03-01", "2026-05-14", "2028-09-30"]) {
      applyConstruction(index, constructionAt(dayTime(date)), NO_CUTAWAY);
      expect(index.roofs.filter(node => scope(node) !== "expansion").every(node => node.visible), date).toBe(true);
    }
    // Runtime forest: every exported conifer regrouped by variant, LOD chosen from the camera.
    const forestStart = performance.now(), forest = await buildForest(scene), forestMs = performance.now() - forestStart;
    let shrubs = 0;
    for (const mesh of forest.shrubs) shrubs += mesh.count;
    // The landmark pine is the one tree drawn outside the LOD sets (two parts: crown and trunk).
    expect(forest.heroes.map(mesh => mesh.name).sort()).toEqual(["V14_LandmarkPine_Crown", "V14_LandmarkPine_Trunk"]);
    const filled = forest.trees.filter(tree => tree.filled);
    expect(forest.trees.length - filled.length + 1 + shrubs).toBe(manifest.vegetation.retainedInstances);
    // V15 backdrop gap fill: far-detail trees only, outside the plant's clearing, sized like the export.
    expect(filled.length).toBeGreaterThan(15_000); expect(filled.length).toBeLessThan(32_000);
    expect(filled.every(tree => tree.source === "far" && Math.hypot(tree.position.x + 6, tree.position.z + 54) >= 150)).toBe(true);
    expect(forest.trees.every(tree => !isStretchedTree(tree.matrix))).toBe(true);
    const pine = new Box3(), instance = new Matrix4(), vertex = new Vector3();
    for (const mesh of forest.heroes) {
      mesh.updateMatrixWorld(true); mesh.getMatrixAt(0, instance);
      const position = mesh.geometry.getAttribute("position");
      for (let i = 0; i < position.count; i++) pine.expandByPoint(vertex.fromBufferAttribute(position, i).applyMatrix4(instance).applyMatrix4(mesh.matrixWorld));
    }
    const pineSize = pine.getSize(new Vector3()), pineBase = new Vector3((pine.min.x + pine.max.x) / 2, pine.min.y, (pine.min.z + pine.max.z) / 2);
    expect(pineSize.y).toBeGreaterThan(25); expect(pineSize.y).toBeLessThan(28);
    // Crown about 6.5 m across, like the drone frame's (V11 stretched a 2.4 m-radius pole).
    expect(Math.max(pineSize.x, pineSize.z)).toBeGreaterThan(5); expect(Math.max(pineSize.x, pineSize.z)).toBeLessThan(7.6);
    // V11 TALL_PINE, in front of the red barns' west end.
    expect(Math.hypot(pineBase.x + 77.78, pineBase.z + 16.5)).toBeLessThan(1.5);
    expect(forest.heroes.every(mesh => mesh.castShadow && mesh.count === 1)).toBe(true);
    expect(forest.casters.length).toBeGreaterThan(0);
    expect(forest.casters.reduce((sum, mesh) => sum + (mesh.userData.foundryShadowOnly as number), 0)).toBeLessThan(forest.trees.length);
    const camera = new PerspectiveCamera(manifest.camera.verticalFovDegrees, manifest.camera.aspect, .5, 4000);
    camera.position.fromArray(manifest.camera.position); camera.quaternion.fromArray(manifest.camera.quaternion); camera.updateMatrixWorld(true);
    const lodStart = performance.now(), choice = chooseTreeLods(forest.trees, camera); applyTreeLods(forest, choice); const lodMs = performance.now() - lodStart;
    expect(forest.counts.mid).toBeGreaterThan(300);
    expect(forest.counts.near + forest.counts.mid + forest.counts.far).toBe(forest.trees.length);
    // Trees beside the buildings are full detail in the photograph view; the budget stays small.
    const facility = forest.trees.map((tree, i) => ({ tree, i })).filter(({ tree }) => tree.facility);
    expect(facility.length).toBeGreaterThan(20); expect(facility.length).toBeLessThan(120);
    const facilityNear = facility.filter(({ i }) => choice[i] === 0).length;
    expect(facilityNear).toBeGreaterThan(15);
    expect(facility.every(({ i }) => choice[i] !== 1)).toBe(true);
    expect(forest.counts.near).toBeLessThanOrEqual(160);
    // Ground occlusion: shipped in the GLB, projected onto roads through world XZ.
    const yardBefore = (() => { let found: Mesh | null = null; scene.traverse(node => { if (!found && node instanceof Mesh && canonicalNodeName(node) === "Legacy_IndustrialYard_Graded") found = node; }); return found as Mesh | null; })();
    expect(yardBefore, "graded yard overlay").not.toBeNull();
    // V13's export mapped the yard from its own origin: it painted ground 25 m east, 48.5 m south.
    expect(planarUvError(yardBefore!)).toBeGreaterThan(.05);
    const look = applyLookMaterials(scene);
    expect(look.groundOcclusion).toBe(true);
    expect(look.roadMaterials).toBe(1);
    expect(look.planarUvRepairs).toBe(1);
    // Terrain, yard, bank, roads and the distant ridges take the winter cover, and (V16) the unheated
    // storage roofs and the red barns' two roofs; the heated process buildings' roofs never do.
    expect(look.snowMaterials).toBe(8);
    expect(planarUvError(yardBefore!)).toBeLessThan(1e-4);
    expect((yardBefore!.material as MeshStandardMaterial).polygonOffset).toBe(true);
    scene.traverse(node => {
      if (node instanceof Mesh && canonicalNodeName(node) === "Terrain_Valley_GradedBanks") expect((node.material as MeshStandardMaterial).polygonOffset).toBe(false);
      if (node instanceof Mesh && canonicalNodeName(node).startsWith("Road_")) expect((node.material as MeshStandardMaterial).polygonOffset, canonicalNodeName(node)).toBe(true);
    });
    let checkedUv = 0;
    scene.traverse(node => {
      if (!(node instanceof Mesh) || canonicalNodeName(node) !== "Terrain_Valley_GradedBanks" || checkedUv) return;
      const position = node.geometry.getAttribute("position"), uv = node.geometry.getAttribute("uv"), world = new Vector3();
      for (let i = 0; i < position.count; i += Math.max(1, Math.floor(position.count / 40))) {
        world.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
        const [u, v] = groundOcclusionUv(world.x, world.z);
        expect(uv.getX(i)).toBeCloseTo(u, 2); expect(uv.getY(i)).toBeCloseTo(v, 2); checkedUv++;
      }
    });
    expect(checkedUv).toBeGreaterThan(20);
    console.info("FOUNDRY_V13_FOREST_CPU", JSON.stringify({ trees: forest.trees.length, shrubs, forestMs: +forestMs.toFixed(1), lodMs: +lodMs.toFixed(2), counts: forest.counts }));
    console.info("FOUNDRY_V13_INITIALIZATION_CPU", JSON.stringify({ bytes: binary.byteLength, geometryParseWithoutImageDecodeMs: +geometryParseMs.toFixed(2), semanticIndexMs: +semanticIndexMs.toFixed(2), meshes, instancedMeshes, instances, effectiveTriangles: triangles }));
    disposeBlenderScene(scene);
  }, testTimeout(20_000));
});
