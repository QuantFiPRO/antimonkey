import { useEffect,useMemo,useRef } from "react";
import { useFrame,useThree } from "@react-three/fiber";
import { ConeGeometry,MeshBasicMaterial,Object3D,type Group,type InstancedMesh,type Mesh } from "three";
import { DAY_MS } from "../../../operations/production/model";
import { TRUCK_PATHS,groundHeight,pointAlong,type GroundPoint } from "../../terrain/layout/layout";
import { dlaDispatchAvailable,stagePath,truckPose,type TruckRole } from "../../../operations/playback/routes/routes";
import { sceneKit } from "../render/sceneKit";
import type { FlowProps } from "./sceneMotion";

export const FLOW_Y = 15.5;
const FLOW_SPACING = 2.4;
/** A map-style flow line above the roofs: animated where material can go, faint where it cannot yet. */
export function FlowLine({ route, progress, legacy, clock, reduced, forecast }: FlowProps) {
  const { invalidate } = useThree();
  const line = useMemo(() => {
    const segments: { a: GroundPoint; b: GroundPoint; start: number; length: number; stage: number }[] = [];
    let total = 0;
    route.stages.forEach((stage, index) => {
      const points = stagePath(stage, legacy).points;
      for (let i = 1; i < points.length; i++) {
        const length = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
        if (length > 0) segments.push({ a: points[i - 1], b: points[i], start: total, length, stage: index });
        total += length;
      }
    });
    return { segments, total };
  }, [route, legacy]);
  const geometry = useMemo(() => new ConeGeometry(0.42, 0.95, 3), []);
  const bright = useMemo(() => new MeshBasicMaterial({ color: route.color, transparent: true, opacity: 0.85, depthWrite: false }), [route.color]);
  const faint = useMemo(() => new MeshBasicMaterial({ color: route.color, transparent: true, opacity: 0.22, depthWrite: false }), [route.color]);
  useEffect(() => () => { geometry.dispose(); bright.dispose(); faint.dispose(); }, [geometry, bright, faint]);
  // Faded in the forecast, changed in place so nothing is rebuilt when the playhead crosses over.
  useEffect(() => { bright.opacity = forecast ? 0.3 : 0.85; invalidate(); }, [bright, forecast, invalidate]);
  const live = useRef<InstancedMesh>(null), dormant = useRef<InstancedMesh>(null);
  const capacity = Math.ceil(line.total / FLOW_SPACING) + 2;
  const object = useMemo(() => { const value = new Object3D(); value.rotation.order = "YXZ"; return value; }, []);
  useFrame(() => {
    const offset = reduced ? 0 : (clock.at / DAY_MS * 1.6) % FLOW_SPACING;
    let liveCount = 0, dormantCount = 0, segment = 0;
    // Chevrons glide continuously along the joined stage paths; only their phase follows the clock.
    for (let distance = offset; distance < line.total; distance += FLOW_SPACING) {
      while (segment < line.segments.length - 1 && distance > line.segments[segment].start + line.segments[segment].length) segment++;
      const { a, b, start, length, stage } = line.segments[segment];
      const point = pointAlong([a, b], (distance - start) / length);
      const reachable = stage < progress.reachable;
      const mesh = reachable ? live.current : dormant.current;
      if (!mesh) continue;
      object.position.set(point.x, FLOW_Y, point.z);
      object.rotation.set(Math.PI / 2, point.angle, 0);
      object.updateMatrix();
      mesh.setMatrixAt(reachable ? liveCount++ : dormantCount++, object.matrix);
    }
    for (const [mesh, count] of [[live.current, liveCount], [dormant.current, dormantCount]] as const) {
      if (!mesh) continue;
      mesh.count = count; mesh.instanceMatrix.needsUpdate = true;
    }
  });
  return <>
    <instancedMesh ref={live} args={[geometry, bright, capacity]} frustumCulled={false} renderOrder={2} />
    <instancedMesh ref={dormant} args={[geometry, faint, capacity]} frustumCulled={false} renderOrder={2} />
  </>;
}

export function Truck({ route, progress, clock, reduced, forecast, role }: FlowProps & { role: TruckRole }) {
  const group = useRef<Group>(null), load = useRef<Mesh>(null);
  const { geometry, material } = sceneKit();
  const loadColor = route.id === "bolivia" ? "#5b6f7a" : role === "dispatch" ? "#d6dbdd" : "#7a6a52";
  const cab = role === "dispatch" ? "#c5d2d7" : route.id === "bolivia" ? "#6f7f86" : "#9c6e46";
  useFrame(() => {
    const available = role !== "dispatch" || dlaDispatchAvailable(clock.at);
    // Trucks illustrate reported operations only; none drives in the forecast.
    const pose = available && !forecast ? truckPose(route, reduced ? 0 : clock.at, role, progress.reachable, TRUCK_PATHS) : null;
    if (!group.current) return;
    group.current.visible = !!pose;
    if (!pose) return;
    const sx = Math.sin(pose.angle), sz = Math.cos(pose.angle);
    const front = groundHeight(pose.x + sx * 2.5, pose.z + sz * 2.5), rear = groundHeight(pose.x - sx * 2.5, pose.z - sz * 2.5);
    group.current.position.set(pose.x, (front + rear) / 2 + 0.08, pose.z);
    group.current.rotation.order = "YXZ"; group.current.rotation.set(-Math.atan2(front - rear, 5), pose.angle, 0);
    if (load.current) load.current.visible = pose.loaded;
  });
  // Truck-local +Z is forward. Containerised flake versus open ore and palletised product.
  return <group ref={group} visible={false}>
    {/* A feathered contact shadow travels with the truck. */}
    <mesh geometry={geometry.shadow} material={material.shade} position={[0.25, 0.02, -0.6]} scale={[3.8, 1, 10.4]} renderOrder={1} />
    <mesh geometry={geometry.box} position={[0, 1.15, 2.1]} scale={[2.3, 2, 2]} castShadow><meshStandardMaterial attach="material" color={cab} roughness={0.45} metalness={0.25} /></mesh>
    <mesh geometry={geometry.box} position={[0, 2.17, 2.7]} scale={[1.95, .05, .6]}><meshStandardMaterial color="#25363d" roughness={.18} metalness={.4} /></mesh>
    <mesh geometry={geometry.box} position={[0, 2.2, 1.55]} scale={[1.7, .08, .7]}><meshStandardMaterial color="#2c3438" roughness={.6} /></mesh>
    {[-1, 1].map(side => <mesh key={side} geometry={geometry.box} position={[side * 1.32, 1.75, 2.85]} scale={[.32, .26, .1]}><meshStandardMaterial color="#1f2427" roughness={.5} /></mesh>)}
    <mesh geometry={geometry.cylinder} position={[0.85, 2.35, 0.95]} scale={[.22, 1.1, .22]}><meshStandardMaterial color="#9aa2a4" metalness={.7} roughness={.35} /></mesh>
    <mesh geometry={geometry.box} position={[0, .6, 3.2]} scale={[2.4, .3, .18]}><meshStandardMaterial color="#aab3b5" metalness={.8} roughness={.3} /></mesh>
    {[-1.25, 1.25].flatMap(x => [2, -.7, -3.8, -4.6].map(z => <mesh key={`${x}-${z}`} geometry={geometry.box} position={[x, .38, z]} scale={[.35, .7, .8]}><meshStandardMaterial color="#202322" roughness={.9} /></mesh>))}
    {role === "dispatch" && <>
      <mesh geometry={geometry.box} position={[0, 1.65, -2]} scale={[2.35, 2.2, 6.1]} castShadow><meshStandardMaterial color="#a6b5b9" metalness={.35} roughness={.65} /></mesh>
      {Array.from({ length: 12 }, (_, i) => <mesh key={i} geometry={geometry.box} position={[0, 2.77, -4.8 + i * .5]} scale={[2.35, .04, .035]}><meshStandardMaterial color="#d5dfe1" /></mesh>)}
      <mesh geometry={geometry.box} position={[0, 2.79, -1.6]} scale={[1.4, .015, 2.2]}><meshStandardMaterial color="#52676c" /></mesh>
    </>}
    <mesh geometry={geometry.box} position={[0, 0.75, -1.9]} scale={[2.4, 0.5, 5.8]} castShadow><meshStandardMaterial attach="material" color="#3e4543" roughness={0.8} /></mesh>
    <mesh ref={load} geometry={geometry.box} position={[0, route.id === "bolivia" ? 1.95 : 1.45, -1.9]} scale={route.id === "bolivia" ? [2.3, 2.3, 5.6] : [2.1, 0.9, 5.2]} castShadow>
      <meshStandardMaterial attach="material" color={loadColor} roughness={0.7} metalness={route.id === "bolivia" ? 0.3 : 0.1} />
    </mesh>
  </group>;
}
