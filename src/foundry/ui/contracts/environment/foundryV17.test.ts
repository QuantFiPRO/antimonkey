import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Box3, Mesh, MeshStandardMaterial, PerspectiveCamera, Texture, Vector3, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { REPORTED_THROUGH } from "../../../../shared/data/foundryLedger";
import { activitySeconds } from "../../../operations/playback/activity";
import {
  BACKOUT_ROAD, BLENDER_ACTORS, BLENDER_CAR_BACKOUT, BLENDER_ROADS, DECK_STACK_X, DECK_STACKS, DELIVERY, blenderActivityAtSeconds, blenderActorPose, deckPoint,
  emptyBlenderPose, type BlenderActor,
} from "../../../blender/activity/motion/blenderActivity";
import { detachActorLibrary } from "../../../blender/assets/loader/blenderAssets";
import { HERO_CAMERA, projectBlenderAnchor, setPhotoCamera } from "../../../blender/camera/blenderCamera";
import { applyActorPose, buildActorRig, findNode } from "../../../blender/activity/motion/blenderSceneActivity";
import { HAIR_BOX } from "../../../blender/activity/actors/blenderActorDress";
import { dayTime } from "../../../operations/production/model";
import { testTimeout } from "../../../../shared/support/lib/testTimeout";

const FIRST = activitySeconds(dayTime("2024-08-15")), END = activitySeconds(dayTime("2028-09-30"));
const pose = (actor: BlenderActor, seconds: number, out = emptyBlenderPose()) => {
  const at = blenderActivityAtSeconds(seconds);
  return blenderActorPose(actor, at, false, at > REPORTED_THROUGH, out);
};
const byId = (id: string) => BLENDER_ACTORS.find(actor => actor.id === id)!;

describe("V17 vehicles drive forwards (the reversing commuter)", () => {
  it("never reverses a vehicle further than a real driver would, anywhere on the timeline", () => {
    // Root cause of the owner's "blue car driving backwards round the loop" (June–July 2026, every
    // 360 s): the commuter's back-out counted seven loop-road vertices past the spur; on the V15 loop
    // road (vertices ~2 m apart) that was ~15 m of reversing along Rear_Service, 32.7 m in all.
    // The commuter backs out of its spur; the wheel loaders back off their piles (V-cycles).
    const limits: Record<string, number> = { "v13-commuter": 24, "v13-loader": 20, "v15-store-loader": 16 };
    const worst = new Map<string, number>();
    for (const actor of BLENDER_ACTORS.filter(item => item.rig !== "worker")) {
      const previous = emptyBlenderPose(), current = emptyBlenderPose();
      let run = 0, seen = false;
      for (let s = FIRST; s < END; s += .1) {
        pose(actor, s, current);
        if (current.visible && seen) {
          const dx = current.x - previous.x, dz = current.z - previous.z, moved = Math.hypot(dx, dz);
          if (moved > 1e-4 && moved < 5) {
            const along = (dx * Math.sin(current.angle) + dz * Math.cos(current.angle)) / moved;
            if (along < -.5) run += moved; else if (along > .5) run = 0;
            worst.set(actor.id, Math.max(worst.get(actor.id) ?? 0, run));
          }
        } else run = 0;
        seen = current.visible; previous.x = current.x; previous.z = current.z;
      }
    }
    for (const [id, metres] of worst) expect(metres, id).toBeLessThanOrEqual(limits[id] ?? 12);
    expect(worst.get("v13-commuter")).toBeGreaterThan(10);
  }, testTimeout(120_000));
  it("backs the commuter out of the spur onto the loop road by a few metres only, then drives off forwards", () => {
    const loop = BLENDER_ROADS.find(road => road.name === "Rear_Service")!.points.map(([x, , z]) => [x, z] as const);
    const spur = BLENDER_ROADS.find(road => road.name === "Storage_Loading_Spur")!.points.map(([x, , z]) => [x, z] as const);
    const near = (points: readonly (readonly [number, number])[], [x, z]: readonly [number, number]) => Math.min(...points.map(p => Math.hypot(p[0] - x, p[1] - z)));
    // Distance reversed on the loop road beyond the spur's mouth.
    let onLoop = 0;
    for (let i = 1; i < BLENDER_CAR_BACKOUT.points.length; i++) {
      const a = BLENDER_CAR_BACKOUT.points[i - 1], b = BLENDER_CAR_BACKOUT.points[i];
      if (near(loop, b) < .3 && near(spur, b) > 1) onLoop += Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    // BACKOUT_ROAD measured from the junction vertex, plus the step from the spur mouth onto the loop.
    expect(onLoop).toBeLessThanOrEqual(BACKOUT_ROAD + 2);
    expect(BLENDER_CAR_BACKOUT.total).toBeLessThan(24);
  });
});

describe("V17 trailer deck stacks", () => {
  it("stands every stack on the trailer's deck at the bay, where the forks set it down, in the opening view", () => {
    const semi = byId("v13-semi"), fork = byId("v13-forklift");
    const atBay = pose(semi, DELIVERY.atBay + 1);
    expect(atBay.visible).toBe(true);
    const camera = new PerspectiveCamera();
    setPhotoCamera(camera, HERO_CAMERA, 1600, 900, true);
    camera.updateMatrixWorld(true);
    for (let stack = 0; stack < DECK_STACKS.length; stack++) {
      // The stack in the live trailer frame matches the precomputed bay point.
      const [x, z] = deckPoint(stack), a = atBay.trailer.angle;
      const local = [x - atBay.trailer.x, z - atBay.trailer.z];
      expect(local[0] * Math.cos(a) - local[1] * Math.sin(a)).toBeCloseTo(DECK_STACK_X, 1);
      expect(local[0] * Math.sin(a) + local[1] * Math.cos(a)).toBeCloseTo(DECK_STACKS[stack], 1);
      // On the deck (half-width 1.29 m, 14.6 m long) with the pallet (±0.55 m) on it.
      expect(Math.abs(DECK_STACK_X) + .55).toBeLessThan(1.36);
      expect(DECK_STACKS[stack]).toBeLessThan(.91 - .55); expect(DECK_STACKS[stack]).toBeGreaterThan(-13.72 + .55);
      const screen = projectBlenderAnchor([x, atBay.trailer.y + .5, z], camera, 1600, 900);
      expect(screen.visible).toBe(true);
    }
    // At each hand-over the forks' load is where the stack appears (1.81 m ahead of the forklift root).
    let handovers = 0;
    const before = emptyBlenderPose(), after = emptyBlenderPose(), forks = emptyBlenderPose();
    for (let s = DELIVERY.atBay; s < DELIVERY.leave; s += .05) {
      pose(semi, s, before); pose(semi, s + .05, after);
      const changed = (before.deckBags ^ after.deckBags) | (before.deckIngots ^ after.deckIngots);
      if (!changed) continue;
      handovers++;
      const stack = Math.log2(changed);
      pose(fork, s + .05, forks);
      const [x, z] = deckPoint(stack);
      expect(Math.hypot(forks.x + Math.sin(forks.angle) * 1.81 - x, forks.z + Math.cos(forks.angle) * 1.81 - z), `stack ${stack} at ${s.toFixed(2)}`).toBeLessThan(.08);
      // Forks at the deck top (1.52 m of the 3 m lift) at the hand-over.
      expect(Math.abs(forks.mast * 3 - 1.52)).toBeLessThan(.05);
    }
    expect(handovers).toBe(5);
  });
});

async function library(): Promise<Object3D> {
  const file = readFileSync(new URL("../../../assets/thompson-falls-v13.glb", import.meta.url));
  const loader = new GLTFLoader();
  loader.register(() => ({ name: "test-texture-decode-stub", loadTexture: async () => new Texture() }));
  const { scene } = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), "");
  return detachActorLibrary(scene)!;
}
const visibleMeshes = (root: Object3D) => {
  const out: Mesh[] = [];
  root.traverseVisible(object => { if (object instanceof Mesh && !object.userData.foundrySunShadow) out.push(object); });
  return out;
};
const lum = (material: MeshStandardMaterial) => .2126 * material.color.r + .7152 * material.color.g + .0722 * material.color.b;

describe("V17 actor dressing on the library rigs", () => {
  it("builds the DoD vehicles as large, closed, black SUVs (not the old sedans)", async () => {
    const lib = await library();
    for (const actor of BLENDER_ACTORS.filter(item => item.rig === "suv")) {
      const rig = buildActorRig(lib, actor)!;
      applyActorPose(rig, { ...emptyBlenderPose(), visible: true });
      rig.roots[0].updateMatrixWorld(true);
      const size = new Box3().setFromObject(rig.roots[0], true).getSize(new Vector3());
      // Suburban/Tahoe proportions: ~5.7-5.9 m long, ~1.9-2 m tall, a little over 2 m wide.
      expect(size.z).toBeGreaterThan(5.7); expect(size.y).toBeGreaterThan(1.9); expect(size.x).toBeGreaterThan(2);
      expect(findNode(rig.roots[0], "Actor_CarSuv_RearBody")).not.toBeNull();
      // Black, chrome-free, tinted.
      for (const mesh of visibleMeshes(rig.roots[0])) {
        const material = mesh.material as MeshStandardMaterial;
        if (["Actor_Paint", "Actor_Chrome", "Actor_Glass", "Actor_RimSteel"].includes(material.name)) expect(lum(material), material.name).toBeLessThan(.03);
      }
    }
  });
  it("dresses the visitors in dark suits with white shirt fronts and ties, bare-headed, no hi-vis; the host keeps PPE", async () => {
    const lib = await library();
    for (const actor of BLENDER_ACTORS.filter(item => item.id.startsWith("v16-visit-guest"))) {
      const rig = buildActorRig(lib, actor)!;
      applyActorPose(rig, { ...emptyBlenderPose(), visible: true });
      const meshes = visibleMeshes(rig.roots[0]), byName = (name: string) => meshes.find(mesh => (mesh.userData.name ?? mesh.name) === name || mesh.name === name);
      for (const mesh of meshes) {
        const material = mesh.material as MeshStandardMaterial;
        // Nothing hi-vis yellow-green, reflective or white-hat coloured is left on a visitor.
        expect(material.color.g > .5 && material.color.b < .2, `${actor.id} ${material.name}`).toBe(false);
        if (["Actor_HiVis", "Actor_Reflective", "Actor_Trousers"].includes(material.name)) expect(lum(material), material.name).toBeLessThan(.03);
      }
      // Sleeves are suit sleeves, not shirt sleeves.
      for (const mesh of meshes.filter(item => /_Arm[LR]_1$/.test(item.userData.name ?? item.name))) expect((mesh.material as MeshStandardMaterial).name).toBe("Actor_HiVis");
      expect(byName("Actor_Worker_ShirtFront")).toBeDefined(); expect(byName("Actor_Worker_Tie")).toBeDefined();
      const hair = byName("Actor_Worker_Hair")!;
      expect(hair).toBeDefined();
      rig.roots[0].updateMatrixWorld(true);
      const box = new Box3().setFromObject(hair, true);
      expect(box.min.distanceTo(HAIR_BOX.min)).toBeLessThan(.01); expect(box.max.distanceTo(HAIR_BOX.max)).toBeLessThan(.01);
      expect(lum(hair.material as MeshStandardMaterial)).toBeLessThan(.05);
    }
    const host = buildActorRig(lib, byId("v16-visit-host-1"))!;
    applyActorPose(host, { ...emptyBlenderPose(), visible: true });
    expect(visibleMeshes(host.roots[0]).some(mesh => (mesh.material as MeshStandardMaterial).name === "Actor_HardHat")).toBe(true);
  });
  it("gives the site semi deck stacks and a dry-van body, each shown only when its pose says so", async () => {
    const lib = await library(), rig = buildActorRig(lib, byId("v15-feed-semi"))!;
    expect(rig.deck.bags).toHaveLength(DECK_STACKS.length); expect(rig.deck.ingots).toHaveLength(DECK_STACKS.length);
    expect(rig.van).not.toBeNull();
    applyActorPose(rig, { ...emptyBlenderPose(), visible: true, deckBags: 0b011 });
    expect(rig.deck.bags.map(load => load.visible)).toEqual([true, true, false]);
    expect(rig.van!.visible).toBe(false);
    applyActorPose(rig, { ...emptyBlenderPose(), visible: true, van: true });
    expect(rig.van!.visible).toBe(true); expect(rig.deck.bags.some(load => load.visible)).toBe(false);
    // The V13 delivery rig has no van.
    expect(buildActorRig(lib, byId("v13-semi"))!.van).toBeNull();
  });
});
