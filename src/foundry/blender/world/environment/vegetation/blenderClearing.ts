import { CylinderGeometry, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type BufferGeometry, type Material } from "three";
import type { ConstructionState } from "../../../../operations/construction/construction";
import { expansionLocalToWorld } from "../../../scene/interior/blenderInterior";
import { siteGroundHeight } from "../../site/roads/blenderRoadSurface";
import type { Forest } from "./forest/blenderForest";

/**
 * V16 pre-expansion ground and the 2025 clearing.
 *
 * Before the expansion the site was not bare. The closest pre-construction aerial available, the
 * USDA NAIP orthophoto of October 19, 2021 (public domain; USGS NAIP image service, raster
 * m_4711528_sw_11_060_20211019), registered to this model on the red barns, the pond and the
 * hillside hut, shows the future pad as an already cleared working yard (bare earth, trailers and
 * stockpiles) with one or two trees in it, a tree line along the access road on its far side and
 * brush at its edges. That is what is drawn: sparse, never a forest. Plants keep clear of the
 * roads and of everything the construction era stages around the pad.
 *
 * The clearing follows the existing illustrative preparation window (construction.ts, May 1 to
 * October 1, 2025) in its 24 geometry steps: equipment arrives, brush goes first, trees are felled
 * and lie for a step or two, are bucked into a temporary log deck at the field edge, and the deck is
 * hauled away before grading gives way to the foundation. No clearing date is on record; the steps
 * are drawn as steady work, and seeking to any date rebuilds the same state.
 *
 * Coordinates are in the expansion's local frame (x along the 51 m side, z along 36.5 m; +x is the
 * hillside end, -x the access-road side, -z the red barns), mapped to the world by the pad pose.
 */
export interface ClearingTree { readonly id: string; readonly at: readonly [number, number]; readonly scale: number; readonly yaw: number; readonly variant: number; readonly fell: number; readonly fallYaw: number }
export interface ClearingShrub { readonly at: readonly [number, number]; readonly scale: number; readonly yaw: number; readonly kind: number; readonly clear: number }
const local = ([x, z]: readonly [number, number]): [number, number] => { const [wx, , wz] = expansionLocalToWorld([x, 0, z]); return [wx, wz]; };
/** Deterministic 0..1 from an integer. */
const hash = (n: number) => { let h = Math.imul(n ^ 0x5bd1e995, 0x27d4eb2d); h ^= h >>> 15; h = Math.imul(h, 0x165667b1); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
/** Preparation steps (of 24, about 6.4 days each from May 1, 2025) at which work reaches each item. */
export const CLEARING = {
  /** Brush is cleared over steps 1-3, nearest the access road first. */
  brush: [1, 3],
  /** A felled tree lies this many steps before it is bucked into the deck. */
  lie: 2,
  logsPerTree: 3,
  /** The deck is loaded out from this step, this many logs a step. */
  haulFrom: 7, haulPerStep: 5,
} as const;
/** `fall`: the felling direction in the pad frame. The tree line drops diagonally along itself, clear of
 * the loader working the pad's access end; the yard trees drop toward the hillside end. */
const TREE_SPOTS: readonly { at: [number, number]; scale: number; fell: number; fall: [number, number] }[] = [
  // The tree line between the pad and the west access road.
  { at: [-29.4, -9.2], scale: .62, fell: 2, fall: [.55, .84] }, { at: [-29.6, -2.1], scale: .74, fell: 2, fall: [.5, .87] },
  { at: [-28.7, 4.4], scale: .56, fell: 3, fall: [.55, .84] }, { at: [-27.9, 10.4], scale: .64, fell: 3, fall: [.6, .8] },
  // One or two trees in the yard, toward its hillside end (clear of the excavator working at pad (11, 5)).
  { at: [16.6, -.8], scale: .58, fell: 4, fall: [1, .12] }, { at: [17.4, -7.6], scale: .5, fell: 4, fall: [1, -.1] },
];
export const CLEARING_TREES: readonly ClearingTree[] = TREE_SPOTS.map((spot, i) => ({
  id: `clearing-tree-${i}`, at: local(spot.at), scale: spot.scale, yaw: hash(10 + i) * Math.PI * 2, variant: i % 4, fell: spot.fell,
  fallYaw: Math.atan2(...((): [number, number] => { const [ax, az] = local(spot.at), [bx, bz] = local([spot.at[0] + spot.fall[0], spot.at[1] + spot.fall[1]]); return [bx - ax, bz - az]; })()),
}));
/** Brush patches: along the field edge, the yard's hillside half and under the tree line. */
const SHRUB_PATCHES: readonly { centre: [number, number]; spread: [number, number]; count: number }[] = [
  { centre: [10, 21], spread: [9, 2.6], count: 10 },
  { centre: [14, -2], spread: [8, 11], count: 14 },
  { centre: [-28.6, 1], spread: [1.8, 11], count: 9 },
];
export const CLEARING_SHRUBS: readonly ClearingShrub[] = SHRUB_PATCHES.flatMap((patch, p) => Array.from({ length: patch.count }, (_, k) => {
  const n = p * 100 + k, x = patch.centre[0] + (hash(n * 3) - .5) * 2 * patch.spread[0], z = patch.centre[1] + (hash(n * 3 + 1) - .5) * 2 * patch.spread[1];
  // Cleared from the access-road side (-x) toward the hillside end (+x).
  const order = Math.min(1, Math.max(0, (x + 31) / 52));
  return { at: local([x, z]), scale: .5 + hash(n * 3 + 2) * .4, yaw: hash(n * 7) * Math.PI * 2, kind: n % 3, clear: Math.round(CLEARING.brush[0] + order * (CLEARING.brush[1] - CLEARING.brush[0])) };
}));
/** Where the felled timber is decked: the field edge beyond the pad's north-west face (pad frame). */
export const LOG_DECK = { at: local([8, 27]), yaw: Math.atan2(...((): [number, number] => { const [ax, az] = local([8, 27]), [bx, bz] = local([9, 27]); return [bx - ax, bz - az]; })()), perLayer: 6, length: 5.2, radius: .2 } as const;

export type TreeState = "standing" | "felled" | "gone";
export interface ClearingState { trees: TreeState[]; shrubs: boolean[]; logs: number; step: number }
/** The clearing as a pure function of the construction state (so seeking in either direction matches playback). */
export function clearingAt(construction: Pick<ConstructionState, "phase" | "grading">): ClearingState {
  const before = construction.phase === "preconstruction", after = !before && construction.phase !== "preparation";
  const step = before ? -1 : after ? 99 : Math.round(construction.grading * 24);
  const trees = CLEARING_TREES.map((tree): TreeState => step < tree.fell ? "standing" : step < tree.fell + CLEARING.lie ? "felled" : "gone");
  const shrubs = CLEARING_SHRUBS.map(shrub => step < shrub.clear);
  const bucked = CLEARING_TREES.filter(tree => step >= tree.fell + CLEARING.lie).length * CLEARING.logsPerTree;
  const hauled = step < CLEARING.haulFrom ? 0 : (step - CLEARING.haulFrom + 1) * CLEARING.haulPerStep;
  return { trees, shrubs, logs: after ? 0 : Math.max(0, bucked - hauled), step };
}
/** The key the clearing's drawing depends on (changes only when an item changes). */
export const clearingKey = (state: ClearingState) => `${state.trees.join("")}|${state.shrubs.map(Number).join("")}|${state.logs}`;

/** Log i of the deck (pad-local stacking: rows side by side, layers set into the gaps below). */
export function logPlacement(i: number): { x: number; y: number; z: number; yaw: number } {
  const layer = Math.floor(i / LOG_DECK.perLayer), slot = i % LOG_DECK.perLayer, d = LOG_DECK.radius * 2;
  const across = (slot - (LOG_DECK.perLayer - 1) / 2) * d + (layer % 2) * LOG_DECK.radius;
  const [x, z] = LOG_DECK.at, c = Math.cos(LOG_DECK.yaw), s = Math.sin(LOG_DECK.yaw);
  // Logs lie along the deck's yaw; `across` steps sideways (perpendicular, on the ground).
  const px = x + c * across, pz = z - s * across;
  return { x: px, y: siteGroundHeight(px, pz) + LOG_DECK.radius + layer * d * .87, z: pz, yaw: LOG_DECK.yaw };
}

// ---- three.js ----

export interface Clearing { root: Group; trees: InstancedMesh[][]; shrubs: InstancedMesh[]; logs: InstancedMesh; key: string }
const _m = new Matrix4(), _q = new Quaternion(), _s = new Vector3(), _p = new Vector3(), _up = new Vector3(0, 1, 0), _x = new Vector3(1, 0, 0);
function withOwnForest(geometry: BufferGeometry, count: number, density: number): BufferGeometry {
  const copy = geometry.clone();
  copy.setAttribute("instanceForest", new InstancedBufferAttribute(new Float32Array(count).fill(density), 1));
  return copy;
}
/**
 * Builds the pre-expansion plants from the forest's own mid-detail conifers and exported shrubs, and
 * a bark-textured log deck, under the forest root (so the tree toggle hides them too). CPU only.
 */
export function buildClearing(forest: Forest): Clearing {
  const root = new Group(); root.name = "V16_PreExpansion_Clearing"; root.userData = { foundryPhase: "static", foundryVegetation: true };
  const trees: InstancedMesh[][] = [0, 1, 2, 3].map(variant => {
    const set = forest.sets.find(item => item.lod === "mid" && item.variant === variant) ?? forest.sets.find(item => item.variant === variant);
    if (!set) return [];
    const count = CLEARING_TREES.filter(tree => tree.variant === variant).length;
    return set.meshes.map(source => {
      const mesh = new InstancedMesh(withOwnForest(source.geometry, count, .25), source.material as Material, Math.max(1, count));
      mesh.name = `V16_ClearingTrees_${variant}`; mesh.count = 0; mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false;
      mesh.userData = { foundryPhase: "static", foundryVegetation: true }; mesh.raycast = () => undefined;
      root.add(mesh); return mesh;
    });
  });
  // One exported shrub batch per shrub material: dark conifer scrub, sage and dry russet brush.
  const byMaterial = ["V11_Shrub_DarkConifer", "V11_Shrub_Sage", "V11_Shrub_DryRusset"].map(name => forest.shrubs.find(mesh => (mesh.material as Material).name === name) ?? forest.shrubs[0]);
  const shrubs = [0, 1, 2].flatMap(kind => {
    const source = byMaterial[kind];
    if (!source) return [];
    const count = CLEARING_SHRUBS.filter(shrub => shrub.kind === kind).length;
    const mesh = new InstancedMesh(withOwnForest(source.geometry, count, .3), source.material as Material, Math.max(1, count));
    mesh.name = `V16_ClearingBrush_${kind}`; mesh.count = 0; mesh.castShadow = false; mesh.receiveShadow = true; mesh.frustumCulled = false;
    mesh.userData = { foundryPhase: "static", foundryVegetation: true }; mesh.raycast = () => undefined;
    root.add(mesh); return [mesh];
  });
  let bark: MeshStandardMaterial | null = null;
  for (const set of forest.sets) for (const mesh of set.meshes) if (!bark && (mesh.material as Material).name === "PBR_ConiferBark") bark = mesh.material as MeshStandardMaterial;
  const logMaterial = new MeshStandardMaterial({ name: "V16_LogDeck_Bark", color: bark?.color ?? "#5b4a3a", map: bark?.map ?? null, normalMap: bark?.normalMap ?? null, roughness: .92, metalness: 0 });
  // Lying along +Z, so the deck yaw (heading from +Z toward +X) points each log along the deck.
  const logGeometry = new CylinderGeometry(LOG_DECK.radius, LOG_DECK.radius * 1.08, LOG_DECK.length, 10, 1).rotateX(Math.PI / 2);
  const capacity = CLEARING_TREES.length * CLEARING.logsPerTree;
  const logs = new InstancedMesh(logGeometry, logMaterial, capacity);
  logs.name = "V16_LogDeck"; logs.count = 0; logs.castShadow = true; logs.receiveShadow = true; logs.frustumCulled = false;
  logs.userData = { foundryPhase: "static" }; logs.raycast = () => undefined;
  root.add(logs);
  forest.root.add(root);
  return { root, trees, shrubs, logs, key: "" };
}
/** Felled: laid along its fall direction, lifted so the crown rests on the ground. */
function treeMatrix(tree: ClearingTree, state: TreeState, out: Matrix4): Matrix4 {
  const [x, z] = tree.at, y = siteGroundHeight(x, z);
  if (state === "standing") return out.compose(_p.set(x, y - .3, z), _q.setFromAxisAngle(_up, tree.yaw), _s.setScalar(tree.scale));
  // Rotate the trunk axis (+Y) down toward the fall direction: a quarter turn about the horizontal axis across it.
  const fall = new Quaternion().setFromAxisAngle(_up, tree.fallYaw), tip = new Quaternion().setFromAxisAngle(_x, Math.PI / 2 - .06);
  _q.copy(fall).multiply(tip).multiply(new Quaternion().setFromAxisAngle(_up, tree.yaw));
  return out.compose(_p.set(x, y + 1.6 * tree.scale, z), _q, _s.setScalar(tree.scale));
}
/** Applies the clearing state for a construction state (idempotent; cheap when nothing changed). */
export function applyClearing(clearing: Clearing, construction: Pick<ConstructionState, "phase" | "grading">): boolean {
  const state = clearingAt(construction), key = clearingKey(state);
  if (key === clearing.key) return false;
  clearing.key = key;
  for (let variant = 0; variant < clearing.trees.length; variant++) {
    let n = 0;
    CLEARING_TREES.forEach((tree, i) => { if (tree.variant !== variant || state.trees[i] === "gone") return; treeMatrix(tree, state.trees[i], _m); for (const mesh of clearing.trees[variant]) mesh.setMatrixAt(n, _m); n++; });
    for (const mesh of clearing.trees[variant]) { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; }
  }
  clearing.shrubs.forEach((mesh, kind) => {
    let n = 0;
    CLEARING_SHRUBS.forEach((shrub, i) => {
      if (shrub.kind !== kind || !state.shrubs[i]) return;
      const [x, z] = shrub.at;
      mesh.setMatrixAt(n++, _m.compose(_p.set(x, siteGroundHeight(x, z) - .05, z), _q.setFromAxisAngle(_up, shrub.yaw), _s.setScalar(shrub.scale)));
    });
    mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
  });
  for (let i = 0; i < state.logs; i++) { const log = logPlacement(i); clearing.logs.setMatrixAt(i, _m.compose(_p.set(log.x, log.y, log.z), _q.setFromAxisAngle(_up, log.yaw), _s.setScalar(1))); }
  clearing.logs.count = state.logs; clearing.logs.instanceMatrix.needsUpdate = true;
  return true;
}
