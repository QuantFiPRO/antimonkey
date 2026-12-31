import { memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Color, Matrix4, Object3D, type InstancedMesh } from "three";
import { ACTORS, activityContext, actorPose, emptyPose, type ActorKind, type ActorPose } from "../../../operations/playback/activity";
import { worksHeight } from "../../../operations/construction/earthworks";
import { sceneKit } from "../render/sceneKit";
import type { FoundryClock } from "../../../operations/playback/clock/playback";

type Piece = { actor: number; x: number; y: number; z: number; sx: number; sy: number; sz: number; color: Color; shape: "box" | "cylinder" | "dome"; motion?: "leg-left" | "leg-right" | "drum" | "load" | "arm1" | "arm2" | "arm3" | "bucket" | "outrigger" };
/** One pool for the entire workforce and vehicle fleet, sharing the plant's geometry/materials. */
export function activityPieces(): Piece[] {
  const out: Piece[] = [];
  ACTORS.forEach((actor, index) => {
    const add = (x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string, shape: Piece["shape"] = "box", motion?: Piece["motion"]) => out.push({ actor: index, x, y, z, sx, sy, sz, color: new Color(color), shape, motion });
    const kind = actor.kind;
    if (kind === "worker") {
      add(0, 1.05, 0, .48, .65, .3, index % 2 ? "#dd9a32" : "#b3c548");
      add(0, 1.22, -.16, .43, .08, .03, "#e3e4db");
      add(0, 1.58, 0, .29, .3, .28, "#b68b66", "cylinder");
      add(0, 1.72, 0, .42, .19, .42, "#e1e3d9", "dome");
      add(-.15, .4, 0, .16, .75, .22, "#344551", "box", "leg-left");
      add(.15, .4, 0, .16, .75, .22, "#344551", "box", "leg-right");
      add(-.31, 1.0, 0, .14, .6, .17, "#455765", "box", "leg-right");
      add(.31, 1.0, 0, .14, .6, .17, "#455765", "box", "leg-left");
      return;
    }
    const small = kind === "car" || kind === "pickup", compact = kind === "loader" || kind === "forklift";
    const w = small ? 1.65 : compact ? 1.5 : 2.3, length = small ? 4 : compact ? 3.3 : kind === "haul" ? 6 : 7;
    const paint = small ? ["#798c91", "#b2ada0", "#5b656a", "#854c3a"][index % 4] : "#c4a34c";
    add(0, .65, 0, w, .65, length, paint);
    add(0, small ? 1.15 : 1.9, length * .22, w * .86, small ? .45 : 1.3, small ? 1.7 : 1.5, "#263b44");
    add(0, small ? 1.4 : 2.57, length * .22, w * .9, .07, small ? 1.7 : 1.5, paint);
    for (const x of [-w / 2, w / 2]) for (const z of [-length * .32, length * .32]) add(x, .35, z, .24, .65, .7, "#242626");
    if (kind === "pickup") add(0, 1, -1.1, 1.35, .1, 1.25, "#363d3e");
    if (kind === "loader" || kind === "forklift") {
      add(0, 1.25, 1.7, .9, 2.2, .13, "#4b5657");
      for (const x of [-.4, .4]) add(x, .3, 2.15, .1, .12, 1, "#7a8380");
      add(0, .65, 2, 1.15, .8, .9, "#cbc6af", "box", "load");
    }
    if (kind === "haul" || kind === "transport") {
      add(0, 1.15, -1.1, 2.1, .18, 3.5, "#596466");
      for (const x of [-1, 1]) add(x, 1.6, -1.1, .12, .8, 3.5, paint);
      add(0, 1.45, -1.1, 1.7, .6, 3, "#747066", "box", "load");
    }
    if (kind === "mixer") add(0, 1.7, -.8, 1.7, 3.3, 1.7, "#c8d0cf", "cylinder", "drum");
    if (["excavator", "pump", "crane"].includes(kind)) {
      if (kind === "excavator") for (const x of [-1.1, 1.1]) add(x, .35, 0, .6, .65, 4, "#424845");
      for (const motion of ["arm1", "arm2", "arm3"] as const) add(0, 0, 0, .3, .3, 1, kind === "pump" ? "#7290a0" : paint, "box", motion);
      add(0, 0, 0, kind === "pump" ? .15 : 1.2, .55, .7, "#465050", "box", "bucket");
      if (kind === "pump") for (const x of [-2.3, 2.3]) { add(x, .4, 0, 2.1, .2, .3, "#828b8a", "box", "outrigger"); add(x * 1.3, .2, 0, .45, .4, .45, "#727971", "box", "outrigger"); }
    }
  });
  return out;
}
function reach(kind: ActorKind, work: number, joint: number, out: Object3D, moving: boolean, pose: ActorPose, baseY: number, disturbed: boolean) {
  if (moving) {
    // Fold the hydraulic sections over the chassis while travelling.
    out.position.set(0, 2.7 + joint * .16, -.45);
    out.rotation.x = 0; out.scale.z = joint === 4 ? .6 : 3.4; return;
  }
  const pump = kind === "pump", crane = kind === "crane";
  const a = .9 + work * .15, b = pump ? -.24 - work * .12 : -1.1 + work * .2;
  const l1 = pump ? 10 : crane ? 15 : 3.7, l2 = pump ? 8 : crane ? 1.5 : 3;
  const y1 = 2.2 + Math.sin(a) * l1, z1 = Math.cos(a) * l1;
  const y2 = y1 + Math.sin(b) * l2, z2 = z1 + Math.cos(b) * l2;
  const z3 = z2 + (pump ? 2.5 : .5);
  const y3 = crane ? 8 + work * 2 : worksHeight(pose.x + Math.sin(pose.angle) * z3, pose.z + Math.cos(pose.angle) * z3, disturbed) - baseY + .35 + work * .4;
  let ya = 2.2, za = 0, yb = y1, zb = z1;
  if (joint === 2) { ya = y1; za = z1; yb = y2; zb = z2; }
  if (joint >= 3) { ya = y2; za = z2; yb = y3; zb = z3; }
  if (joint === 4) { out.position.set(0, y3, z3); out.rotation.x = work * .3; return; }
  out.position.set(0, (ya + yb) / 2, (za + zb) / 2);
  out.rotation.x = -Math.atan2(yb - ya, zb - za); out.scale.z = Math.hypot(yb - ya, zb - za);
}
export const FacilityActivity = memo(function FacilityActivity({ clock, reduced, forecast }: { clock: FoundryClock; reduced: boolean; forecast: boolean }) {
  const boxes = useRef<InstancedMesh>(null), cylinders = useRef<InstancedMesh>(null), domes = useRef<InstancedMesh>(null);
  const pool = useMemo(() => ({ pieces: activityPieces(), poses: ACTORS.map(() => emptyPose()), bases: ACTORS.map(() => new Matrix4()), object: new Object3D(), local: new Object3D(), matrix: new Matrix4(),
    meshes: { box: null, cylinder: null, dome: null } as Record<Piece["shape"], InstancedMesh | null>, count: { box: 0, cylinder: 0, dome: 0 } }), []);
  const kit = sceneKit();
  useFrame(() => {
    const { meshes, count } = pool;
    meshes.box = boxes.current; meshes.cylinder = cylinders.current; meshes.dome = domes.current;
    if (!meshes.box || !meshes.cylinder || !meshes.dome) return;
    count.box = 0; count.cylinder = 0; count.dome = 0;
    const context = activityContext(clock.at, reduced);
    for (let i = 0; i < ACTORS.length; i++) {
      const actor = ACTORS[i], pose = actorPose(actor, clock.at, reduced, forecast, pool.poses[i], context);
      const sx = Math.sin(pose.angle), sz = Math.cos(pose.angle);
      const front = worksHeight(pose.x + sx * 1.5, pose.z + sz * 1.5, context.mine.disturbed), rear = worksHeight(pose.x - sx * 1.5, pose.z - sz * 1.5, context.mine.disturbed);
      pool.object.position.set(pose.x, actor.kind === "worker" ? worksHeight(pose.x, pose.z, context.mine.disturbed) + .1 : (front + rear) / 2 + .1, pose.z);
      pool.object.rotation.order = "YXZ";
      pool.object.rotation.set(actor.kind === "worker" ? 0 : -Math.atan2(front - rear, 3), pose.angle, 0);
      pool.object.scale.setScalar(1); pool.object.updateMatrix(); pool.bases[i].copy(pool.object.matrix);
    }
    for (const part of pool.pieces) {
      const pose = pool.poses[part.actor];
      if (!pose.visible || (part.motion === "load" && !pose.loaded) || (part.motion === "outrigger" && pose.traveling)) continue;
      const object = pool.local, actor = ACTORS[part.actor];
      object.position.set(part.x, part.y, part.z); object.scale.set(part.sx, part.sy, part.sz); object.rotation.set(0, 0, 0);
      if (part.motion === "leg-left" || part.motion === "leg-right") object.rotation.x = pose.work * .38 * (part.motion === "leg-left" ? 1 : -1);
      if (part.motion === "drum") { object.rotation.x = Math.PI / 2; object.rotation.y = reduced ? 0 : clock.at / 86_400_000 * .4; }
      if (part.motion?.startsWith("arm")) reach(actor.kind, pose.work, Number(part.motion.slice(3)), object, pose.traveling, pose, pool.bases[part.actor].elements[13], context.mine.disturbed);
      if (part.motion === "bucket") {
        reach(actor.kind, pose.work, 4, object, pose.traveling, pose, pool.bases[part.actor].elements[13], context.mine.disturbed);
        if (actor.id === "mine-excavator" && context.mine.hammer) {
          object.scale.set(.3, 1.5, .35); object.position.y -= .4 + pose.work * .2;
        }
      }
      object.updateMatrix(); pool.matrix.multiplyMatrices(pool.bases[part.actor], object.matrix);
      const mesh = meshes[part.shape]!, index = count[part.shape]++;
      mesh.setMatrixAt(index, pool.matrix); mesh.setColorAt(index, part.color);
    }
    for (const shape of SHAPES) {
      const mesh = meshes[shape]!; mesh.count = count[shape]; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });
  return <group>
    <instancedMesh ref={boxes} args={[kit.geometry.box, kit.material.matte, 400]} frustumCulled={false} castShadow receiveShadow />
    <instancedMesh ref={cylinders} args={[kit.geometry.cylinder, kit.material.matte, 30]} frustumCulled={false} castShadow receiveShadow />
    <instancedMesh ref={domes} args={[kit.geometry.dome, kit.material.matte, 30]} frustumCulled={false} castShadow receiveShadow />
  </group>;
});
const SHAPES = ["box", "cylinder", "dome"] as const;
