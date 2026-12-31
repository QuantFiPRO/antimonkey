import {
BufferGeometry,
Group,
InstancedBufferAttribute,
InstancedMesh,
Matrix4,
MeshStandardMaterial,
Vector3,
type Material,
type Object3D,
} from "three";
import manifest from "../../../../../assets/thompson-falls-v13.manifest.json";
import { FOLIAGE_MATERIALS,foliageMaterial,LOOK,type FoliageKind } from "../../light/blenderLook";
import { buildLandmarkNeedles,buildLandmarkTrunk,isStretchedTree,LANDMARK_PINE,landmarkMatrix } from "../blenderHeroTree";
import {
type Forest,
type LodSource,
type TreeLod,
metadata,
variantOf,
TREE_LODS,
type ForestTree,
nearBuilding,
fillTrees,
StandGrid,
densityOf,
type ForestSet,
} from "./blenderForestPlanning";

/** Regroups every exported conifer instance by variant. `pause` lets the loader yield between
 * the CPU stages so the loading orb keeps animating (no GPU objects exist yet). */
export async function buildForest(scene: Object3D, pause: () => Promise<void> = async () => undefined): Promise<Forest> {
  scene.updateMatrixWorld(true);
  const sources = new Map<string, LodSource>();
  const exported: InstancedMesh[] = [];
  const shrubs: InstancedMesh[] = [];
  const raw: { matrix: Matrix4; variant: number; lod: TreeLod }[] = [];
  scene.traverse(object => {
    if (!(object instanceof InstancedMesh) || !metadata(object, "foundryVegetation")) return;
    const lod = metadata(object, "foundryLod") as string;
    if (lod === "shrub") { shrubs.push(object); return; }
    const variant = variantOf(object);
    if (variant === undefined || !TREE_LODS.includes(lod as TreeLod)) return;
    exported.push(object);
    const key = `${variant}:${lod}`, dims = (manifest.vegetation.lodMeshes as Record<string, { lod: string; variant: number; base: number; height: number; radius: number }>);
    const measured = Object.values(dims).find(entry => entry.variant === variant && entry.lod === lod)!;
    const source = sources.get(key) ?? { lod: lod as TreeLod, variant, parts: [], crown: { base: measured.base, height: measured.height, radius: measured.radius } };
    if (!source.parts.some(part => part.geometry === object.geometry)) source.parts.push({ geometry: object.geometry, material: object.material as Material });
    sources.set(key, source);
    // A multi-material source node becomes a Group of sibling InstancedMeshes with identical
    // matrices (its extras live on the Group); read one. A single-primitive node IS the mesh.
    const ownsMetadata = object.userData.foundryTreeVariant !== undefined;
    if (!ownsMetadata && object.parent && object.parent.children.find(child => child instanceof InstancedMesh) !== object) return;
    const local = new Matrix4();
    for (let i = 0; i < object.count; i++) { object.getMatrixAt(i, local); raw.push({ matrix: new Matrix4().multiplyMatrices(object.matrixWorld, local), variant, lod: lod as TreeLod }); }
  });
  await pause();
  const trees: ForestTree[] = raw.map(({ matrix, variant, lod }) => {
    const position = new Vector3().setFromMatrixPosition(matrix), scale = new Vector3().setFromMatrixScale(matrix);
    const crown = [...sources.values()].find(source => source.variant === variant)!.crown;
    return { matrix, position: position.clone().add(new Vector3(0, crown.height * scale.y * .5, 0)), radius: Math.max(crown.height * scale.y * .5, crown.radius * scale.x), variant, density: 0, source: lod,
      facility: nearBuilding(position.x, position.z) };
  });
  // V15 backdrop forest: far-detail conifers in the canopy gaps the export left (blenderForestFill.ts).
  trees.push(...fillTrees(scene, raw, sources));
  await pause();
  const treeX = Float64Array.from(trees, tree => tree.position.x), treeZ = Float64Array.from(trees, tree => tree.position.z);
  const stands = new StandGrid(treeX, treeZ);
  trees.forEach((tree, i) => { tree.density = densityOf(stands.count(treeX[i], treeZ[i], i)); });
  for (const mesh of exported) { mesh.parent?.remove(mesh); mesh.dispose(); }
  // The stretched landmark pine is rebuilt below and never drawn from the LOD sets or casters.
  const landmarks = trees.filter(tree => isStretchedTree(tree.matrix) && sources.has(`${tree.variant}:near`));
  if (landmarks.length) trees.splice(0, trees.length, ...trees.filter(tree => !landmarks.includes(tree)));
  await pause();

  // V11's near/mid/far meshes of one variant differ by up to ~7 % in height: map the drawn
  // LOD's vertical extent onto the instance's authored one (V12 did this at export time).
  const corrections = new Map<string, Matrix4>();
  for (const a of sources.values()) for (const b of sources.values()) {
    if (a.variant !== b.variant) continue;
    const k = a.crown.height / b.crown.height;
    corrections.set(`${a.variant}:${a.lod}>${b.lod}`, new Matrix4().makeTranslation(0, a.crown.base, 0).multiply(new Matrix4().makeScale(1, k, 1)).multiply(new Matrix4().makeTranslation(0, -b.crown.base, 0)));
  }
  const drawn = (tree: ForestTree, lod: TreeLod) => {
    const correction = corrections.get(`${tree.variant}:${tree.source}>${lod}`);
    return correction ? tree.matrix.clone().multiply(correction) : tree.matrix;
  };
  // Precomputed once: LOD swaps during an orbit only copy 16 floats per instance.
  const lodMatrices: Float32Array[] = [];
  for (const lod of TREE_LODS) { const out = new Float32Array(trees.length * 16); trees.forEach((tree, i) => drawn(tree, lod).toArray(out, i * 16)); lodMatrices.push(out); await pause(); }
  const byVariant = new Map<number, Uint32Array>();
  for (const variant of new Set(trees.map(tree => tree.variant))) byVariant.set(variant, Uint32Array.from(trees.flatMap((tree, i) => tree.variant === variant ? [i] : [])));
  const root = new Group(); root.name = "V13_Forest_LOD"; scene.add(root);
  const sets: ForestSet[] = [];
  const materialFor = (material: Material, crown: LodSource["crown"]) => {
    const kind: FoliageKind = FOLIAGE_MATERIALS[material.name] ?? "canopy";
    return material instanceof MeshStandardMaterial ? foliageMaterial(material, kind, crown) : material;
  };
  for (const source of sources.values()) {
    const capacity = trees.filter(tree => tree.variant === source.variant).length;
    const set: ForestSet = { lod: source.lod, variant: source.variant, meshes: [], forest: [] };
    for (const part of source.parts) {
      const forest = new InstancedBufferAttribute(new Float32Array(capacity), 1);
      part.geometry.setAttribute("instanceForest", forest);
      const mesh = new InstancedMesh(part.geometry, materialFor(part.material, source.crown), capacity);
      mesh.name = `V13_Trees_${source.lod}_${source.variant}_${set.meshes.length}`;
      mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false;
      mesh.userData = { foundryPhase: "static", foundryVegetation: true, foundryLod: source.lod };
      mesh.raycast = () => undefined;
      root.add(mesh); set.meshes.push(mesh); set.forest.push(forest);
    }
    sets.push(set);
  }
  // Static sun-shadow casters: detailed crowns inside the facility shadow box. They draw only in
  // the shadow pass (count drops to zero right after it), so the main pass is unaffected.
  const casters: InstancedMesh[] = [];
  const boxTrees = trees.filter(tree => LOOK.shadowBounds.containsPoint(new Vector3(tree.position.x, LOOK.shadowBounds.min.y + 1, tree.position.z)));
  for (const source of sources.values()) {
    if (source.lod !== "mid") continue;
    const own = boxTrees.filter(tree => tree.variant === source.variant);
    if (!own.length) continue;
    for (const part of source.parts) {
      const geometry = new BufferGeometry();
      for (const [name, attribute] of Object.entries(part.geometry.attributes)) if (name !== "instanceForest") geometry.setAttribute(name, attribute);
      geometry.setIndex(part.geometry.index);
      const mesh = new InstancedMesh(geometry, materialFor(part.material, source.crown), own.length);
      own.forEach((tree, i) => mesh.setMatrixAt(i, drawn(tree, "mid")));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.name = `V13_TreeShadow_${source.variant}`;
      mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false; mesh.count = 0;
      mesh.userData = { foundryPhase: "static", foundryVegetation: true, foundryShadowOnly: own.length };
      mesh.onAfterShadow = () => { mesh.count = 0; };
      mesh.raycast = () => undefined;
      root.add(mesh); casters.push(mesh);
    }
  }
  // The landmark pine: one dense near-detail tree, always drawn, casting the static sun shadow.
  const heroes: InstancedMesh[] = [];
  const heroCrown = { base: LANDMARK_PINE.crownBase, height: LANDMARK_PINE.height - LANDMARK_PINE.crownBase, radius: LANDMARK_PINE.crownRadius };
  for (const tree of landmarks) {
    const near = sources.get(`${tree.variant}:near`)!;
    for (const part of near.parts) {
      const canopy = (FOLIAGE_MATERIALS[part.material.name] ?? "canopy") === "canopy";
      const geometry = canopy ? buildLandmarkNeedles(part.geometry) : buildLandmarkTrunk(part.geometry);
      geometry.setAttribute("instanceForest", new InstancedBufferAttribute(new Float32Array([tree.density]), 1));
      const mesh = new InstancedMesh(geometry, materialFor(part.material, heroCrown), 1);
      mesh.setMatrixAt(0, landmarkMatrix(tree.matrix)); mesh.instanceMatrix.needsUpdate = true;
      mesh.name = `V14_LandmarkPine_${canopy ? "Crown" : "Trunk"}`;
      mesh.castShadow = true; mesh.receiveShadow = false; mesh.computeBoundingSphere();
      mesh.userData = { foundryPhase: "static", foundryVegetation: true, foundryLandmark: true };
      mesh.raycast = () => undefined;
      root.add(mesh); heroes.push(mesh);
    }
  }
  // Shrubs keep their exported batches; they receive the same canopy model by stand density.
  await pause();
  const local = new Matrix4(), world = new Vector3();
  for (const mesh of shrubs) {
    const density = new Float32Array(mesh.count);
    for (let i = 0; i < mesh.count; i++) {
      world.setFromMatrixPosition(local.fromArray(mesh.instanceMatrix.array, i * 16).premultiply(mesh.matrixWorld));
      density[i] = densityOf(stands.count(world.x, world.z) + 1);
    }
    mesh.geometry.setAttribute("instanceForest", new InstancedBufferAttribute(density, 1));
    const material = mesh.material as Material;
    if (material instanceof MeshStandardMaterial) mesh.material = foliageMaterial(material, "shrub", { base: 0, height: 1, radius: 1 });
    mesh.castShadow = false;
  }
  const forest: Forest = { root, trees, sets, casters, shrubs, heroes, counts: { near: 0, mid: 0, far: 0 }, drawn, lodMatrices, byVariant };
  return forest;
}

/** The tree toggle: every tree set, caster and landmark (one root) and the exported shrub batches. */
export function showVegetation(forest: Pick<Forest, "root" | "shrubs">, visible: boolean) {
  forest.root.visible = visible;
  for (const mesh of forest.shrubs) mesh.visible = visible;
}

/** Enable caster instances for exactly the next shadow-map render. */
export function armForestShadows(forest: Forest) {
  for (const mesh of forest.casters) mesh.count = mesh.userData.foundryShadowOnly as number;
}

/** Writes the per-LOD instance buffers. Returns whether anything changed. */
export function applyTreeLods(forest: Forest, choice: Uint8Array): boolean {
  const counts: Record<TreeLod, number> = { near: 0, mid: 0, far: 0 };
  for (const set of forest.sets) {
    const want = TREE_LODS.indexOf(set.lod), matrices = forest.lodMatrices[want], members = forest.byVariant.get(set.variant) ?? new Uint32Array();
    const targets = set.meshes.map(mesh => mesh.instanceMatrix.array as Float32Array), densities = set.forest.map(attribute => attribute.array as Float32Array);
    let count = 0;
    for (const i of members) {
      if (choice[i] !== want) continue;
      const from = matrices.subarray(i * 16, i * 16 + 16);
      for (const target of targets) target.set(from, count * 16);
      for (const density of densities) density[count] = forest.trees[i].density;
      count++;
    }
    for (const mesh of set.meshes) { mesh.count = count; mesh.instanceMatrix.needsUpdate = true; }
    for (const attribute of set.forest) attribute.needsUpdate = true;
    counts[set.lod] += count;
  }
  const changed = TREE_LODS.some(lod => counts[lod] !== forest.counts[lod]);
  forest.counts = counts;
  return changed;
}

export { FOREST_LOD, type ForestTree, footprintDistance, nearBuilding, type Forest, chooseTreeLods } from "./blenderForestPlanning";
