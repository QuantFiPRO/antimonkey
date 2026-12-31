import { memo,useEffect,useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { Euler,Mesh,Object3D,Quaternion,Vector3 } from "three";
import type { SceneProps } from "../../../ui/screens/FoundryScene";
import { BLENDER_ACTORS,blenderActorPose,blenderGroundHeight,TRAILER,type BlenderActorPose,type StageGroup } from "./blenderActivity";
import {
type Part,
type ContactShadow,
type ActorRigInstance,
placeSunShadow,
buildActorRig,
findNode,
sunShadow,
type SunShadow,
} from "../actors/blenderActorRig";

const _q = new Quaternion(), _e = new Euler(0, 0, 0, "YXZ");
function rotate(item: Part | undefined, x: number, y = 0, z = 0) {
  if (!item) return;
  item.node.quaternion.copy(item.rest).multiply(_q.setFromEuler(_e.set(x, y, z, "YXZ")));
}
function placeRoot(root: Object3D, x: number, y: number, z: number, heading: number, pitch: number) {
  root.position.set(x, y, z);
  root.quaternion.setFromEuler(_e.set(pitch, heading, 0, "YXZ"));
}
const _offset = new Vector3();
function placeShadow(shadow: ContactShadow | undefined, root: Object3D, visible: boolean) {
  if (!shadow) return;
  shadow.mesh.visible = visible;
  if (!visible) return;
  const heading = _e.setFromQuaternion(root.quaternion, "YXZ").y;
  _offset.copy(shadow.offset).applyAxisAngle(Y_AXIS, heading).add(root.position);
  shadow.mesh.position.set(_offset.x, blenderGroundHeight(_offset.x, _offset.z) + .05, _offset.z);
  shadow.mesh.rotation.set(0, heading, 0);
}
const Y_AXIS = new Vector3(0, 1, 0);

/** Apply one deterministic pose to a rig. Pure with respect to the pose (no accumulated state). */
export function applyActorPose(rig: ActorRigInstance, pose: BlenderActorPose) {
  const [body, trailer] = rig.roots;
  for (const root of rig.roots) root.visible = pose.visible;
  if (!pose.visible) { for (const shadow of rig.shadows) shadow.mesh.visible = false; return; }
  placeRoot(body, pose.x, pose.y, pose.z, pose.angle, pose.pitch);
  // Poses stand 2 cm above the surface they drive or walk on.
  if (rig.sunShadows[0]) placeSunShadow(rig.sunShadows[0], pose.x, pose.y - .02, pose.z);
  for (const wheel of rig.wheels) rotate(wheel, pose.odometer / wheel.radius, wheel.front ? pose.steer : 0);
  if (trailer) {
    placeRoot(trailer, pose.trailer.x, pose.trailer.y, pose.trailer.z, pose.trailer.angle, pose.trailer.pitch);
    if (rig.sunShadows[1]) placeSunShadow(rig.sunShadows[1], pose.trailer.x, pose.trailer.y - TRAILER.kingpinHeight - .02, pose.trailer.z);
    for (const wheel of rig.trailerWheels) rotate(wheel, pose.odometer / wheel.radius);
    if (rig.cargo.bags) rig.cargo.bags.visible = pose.cargo === "bags";
    if (rig.cargo.ingots) rig.cargo.ingots.visible = pose.cargo === "ingots";
    if (rig.van) rig.van.visible = pose.van;
    for (let i = 0; i < rig.deck.bags.length; i++) rig.deck.bags[i].visible = (pose.deckBags >> i & 1) === 1;
    for (let i = 0; i < rig.deck.ingots.length; i++) rig.deck.ingots[i].visible = (pose.deckIngots >> i & 1) === 1;
  }
  // Contact shadows follow this frame's transforms (never the previous frame's).
  rig.shadows.forEach((shadow, i) => placeShadow(shadow, rig.roots[i], true));
  const p = rig.parts;
  switch (rig.actor.rig) {
    case "forklift": {
      // Carriage lifts 0-3 m along the mast; the inner mast telescopes at half that rate.
      const carriage = p.get("Carriage"), inner = p.get("MastInner"), lift = pose.mast * 3;
      if (carriage) carriage.node.position.copy(carriage.restPosition).setY(carriage.restPosition.y + lift);
      if (inner) inner.node.position.copy(inner.restPosition).setY(inner.restPosition.y + lift * .5);
      rotate(p.get("Mast"), pose.loaded && pose.traveling ? -.06 : 0);
      const bag = p.get("Load"), ingots = p.get("LoadIngots");
      if (bag) bag.node.visible = pose.loaded && pose.cargo !== "ingots";
      if (ingots) ingots.node.visible = pose.loaded && pose.cargo === "ingots";
      break;
    }
    case "loader":
      rotate(p.get("Arm"), -pose.arm * .95);
      rotate(p.get("Bucket"), (pose.bucket - .5) * -1.1 + pose.arm * .5);
      break;
    case "excavator":
      rotate(p.get("House"), 0, pose.swing);
      rotate(p.get("Boom"), -(pose.boom - .3) * .9);
      rotate(p.get("Stick"), (pose.stick - .7) * 1.1);
      rotate(p.get("Bucket"), (pose.bucket - .5) * 1.6);
      break;
    case "worker": {
      // Stride eases in and out with walking speed; the body rises a little over each step.
      const stride = pose.traveling ? pose.stride : 0, swing = Math.sin(pose.walk) * .46 * stride;
      rotate(p.get("LegL"), swing); rotate(p.get("LegR"), -swing);
      const idle = pose.work ? .18 : 0;
      rotate(p.get("ArmL"), -swing * .8 - idle); rotate(p.get("ArmR"), swing * .8 - idle * .6);
      rotate(p.get("Torso"), .05 * stride);
      body.position.y += .025 * stride * Math.abs(Math.cos(pose.walk));
      break;
    }
    default: break;
  }
}


export const BlenderActivity = memo(function BlenderActivity({ clock, reduced, forecast, library }: Pick<SceneProps, "clock" | "reduced" | "forecast" | "construction"> & { library: Object3D | null }) {
  const rigs = useMemo(() => library ? BLENDER_ACTORS.map(actor => buildActorRig(library, actor)).filter((rig): rig is ActorRigInstance => rig !== null) : [], [library]);
  // Loads resting in their slots, exactly where the forks set them down or pick them up: per
  // forklift and slot group (V13 bag and product slots, V15 feed slots), counted by its pose.
  const staged = useMemo(() => {
    if (!library) return [];
    return rigs.flatMap((rig, rigIndex) => (rig.actor.stages ?? []).map((group: StageGroup) => {
      const source = findNode(library, group.load === "ingots" ? "Actor_Forklift_LoadIngots" : "Actor_Forklift_Load");
      const loads = group.slots.map(slot => {
        if (!source) return null;
        const load = source.clone(true);
        const ground = blenderGroundHeight(slot.x, slot.z);
        load.position.set(slot.x, ground, slot.z); load.quaternion.setFromAxisAngle(Y_AXIS, slot.angle); load.visible = false;
        load.traverse(object => { object.visible = true; if (object instanceof Mesh) { object.castShadow = false; object.receiveShadow = true; object.raycast = () => undefined; } });
        load.visible = false;
        // A resting load throws the same sun shadow as the forklift that set it down.
        placeSunShadow(load.userData.sunShadow = sunShadow(load), slot.x, ground, slot.z);
        return load;
      }).filter((load): load is Object3D => load !== null);
      return { rigIndex, count: group.count, loads };
    }));
  }, [library, rigs]);
  useEffect(() => () => {
    // Paint clones and shadow materials are per rig; geometry and library materials belong to the GLB scene.
    for (const rig of rigs) {
      for (const root of rig.roots) root.traverse(object => {
        if (object instanceof Mesh) for (const material of Array.isArray(object.material) ? object.material : [object.material]) if (material.userData.foundryRecolour) material.dispose();
      });
      for (const shadow of rig.sunShadows) shadow.material.dispose();
      for (const material of rig.owned) material.dispose();
    }
  }, [rigs]);
  useEffect(() => () => { for (const group of staged) for (const load of group.loads) (load.userData.sunShadow as SunShadow | undefined)?.material.dispose(); }, [staged]);
  useFrame(() => {
    for (const rig of rigs) applyActorPose(rig, blenderActorPose(rig.actor, clock.at, reduced, forecast, rig.pose));
    for (const group of staged) {
      const pose = rigs[group.rigIndex].pose, count = pose.visible ? pose[group.count] : 0;
      for (let i = 0; i < group.loads.length; i++) group.loads[i].visible = i < count;
    }
  });
  return <group name="V13_deterministic_site_activity">
    {rigs.flatMap(rig => [...rig.roots, ...rig.shadows.map(shadow => shadow.mesh)]).map(object => <primitive key={object.uuid} object={object} dispose={null} />)}
    {staged.flatMap(group => group.loads).map(load => <primitive key={load.uuid} object={load} dispose={null} />)}
  </group>;
});

export { ACTOR_ROOTS, findNode, type ActorRigInstance, ACTOR_SHADOW, actorSunShadowMaterial, buildActorRig } from "../actors/blenderActorRig";
