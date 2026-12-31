import { memo,useEffect,useLayoutEffect,useMemo,useRef } from "react";
import { useFrame,useThree,type ThreeEvent } from "@react-three/fiber";
import {
AdditiveBlending,
BoxGeometry,
CylinderGeometry,
IcosahedronGeometry,
MeshBasicMaterial,
MeshStandardMaterial,
Object3D,
RingGeometry,
type InstancedMesh,
type Mesh,
} from "three";
import { DAY_MS } from "../../../operations/production/model";
import {
FURNACE_RADIUS,
FURNACE_SLOTS,
HALL,
ILLUSTRATED_VESSELS,
KETTLES,
LEGACY_VESSEL,
ZONES,
terrainHeight,
type FoundrySelection,
type GroundPoint,
type ZoneId,
} from "../../terrain/layout/layout";
import { BATH_Y } from "../../plant/plant";
import { FLOW_OPACITY,ROUTES,routeParcel,type MaterialForm,type ProcessRoute,type RouteProgress } from "../../../operations/playback/routes/routes";
import { glowTexture } from "../render/sceneKit";
import type { FoundryClock } from "../../../operations/playback/clock/playback";
import { FLOW_Y, FlowLine, Truck } from "./sceneRouteVehicles";

export interface FlowProps { route: ProcessRoute; progress: RouteProgress; legacy: boolean; clock: FoundryClock; cutaway: boolean; reduced: boolean; forecast: boolean }


const PARCELS = 10;
/** Overlay height above every roof except the stacks (the store yard's roofs reach about 14), so route marks read in both cutaway modes. */
type SceneForm = Exclude<MaterialForm, "stibnite-ore" | "concentrate">;
const FORM_LOOK: Record<SceneForm, { scale: [number, number, number]; y: (inHall: boolean) => number }> = {
  "purchased-feed": { scale: [1.5, 0.9, 1.5], y: hall => hall ? 3.5 : 0.9 },
  "metal-flake": { scale: [1.3, 0.22, 0.95], y: hall => hall ? 3.45 : 0.6 },
  molten: { scale: [1.05, 0.3, 1.05], y: () => 1.95 },
  ingot: { scale: [1.35, 0.45, 0.7], y: () => 1.05 },
  "product-undisclosed": { scale: [1.15, 0.95, 1.15], y: () => 0.9 },
};
const SCENE_FORMS = Object.keys(FORM_LOOK) as SceneForm[];
const inHall = (x: number, z: number) => x > HALL.minX && x < HALL.maxX && z > HALL.minZ && z < HALL.maxZ;

/** Visual tokens only: their number and pace are not inventory or throughput. */
function RouteParcels({ route, progress, legacy, clock, reduced, forecast }: FlowProps) {
  const { invalidate } = useThree();
  const looks = useMemo(() => ({
    geometry: {
      "purchased-feed": new IcosahedronGeometry(0.5, 0), "metal-flake": new BoxGeometry(1, 1, 1), molten: new CylinderGeometry(0.5, 0.5, 1, 16),
      ingot: new BoxGeometry(1, 1, 1), "product-undisclosed": new BoxGeometry(1, 1, 1),
    } satisfies Record<SceneForm, unknown>,
    material: {
      "purchased-feed": new MeshStandardMaterial({ color: "#8a7558", roughness: 0.95 }),
      "metal-flake": new MeshStandardMaterial({ color: "#c9d6de", roughness: 0.3, metalness: 0.8 }),
      molten: new MeshStandardMaterial({ color: "#ffb36b", emissive: "#ff6a1a", emissiveIntensity: 2.4, roughness: 0.4 }),
      ingot: new MeshStandardMaterial({ color: "#dfe4e7", roughness: 0.28, metalness: 0.85 }),
      "product-undisclosed": new MeshStandardMaterial({ color: "#d3d6d0", roughness: 0.85 }),
    } satisfies Record<SceneForm, unknown>,
  }), []);
  useEffect(() => () => { for (const form of SCENE_FORMS) { looks.geometry[form].dispose(); looks.material[form].dispose(); } }, [looks]);
  useEffect(() => {
    for (const form of SCENE_FORMS) {
      const material = looks.material[form];
      material.transparent = forecast;
      material.opacity = forecast ? FLOW_OPACITY.forecast : FLOW_OPACITY.reported;
      material.depthWrite = !forecast;
      material.needsUpdate = true;
    }
    invalidate();
  }, [looks, forecast, invalidate]);
  const meshes = useRef<Partial<Record<SceneForm, InstancedMesh | null>>>({});
  const object = useMemo(() => new Object3D(), []);
  // Parcel 0 is the one the stage rail follows; a ring marks it on the map.
  const tracker = useRef<Mesh>(null);
  const ring = useMemo(() => ({ geometry: new RingGeometry(1.25, 1.6, 32), material: new MeshBasicMaterial({ color: route.color, transparent: true, opacity: 0.95, depthWrite: false }) }), [route.color]);
  useEffect(() => () => { ring.geometry.dispose(); ring.material.dispose(); }, [ring]);
  useFrame(() => {
    const used: Record<SceneForm, number> = { "purchased-feed": 0, "metal-flake": 0, molten: 0, ingot: 0, "product-undisclosed": 0 };
    // Reduced motion freezes the illustration at the start of its cycle: still informative, never moving.
    const at = reduced ? 0 : clock.at;
    for (let i = 0; i < PARCELS; i++) {
      const parcel = routeParcel(route, at, i, PARCELS, progress.reachable, legacy);
      if (i === 0 && tracker.current) {
        tracker.current.visible = !!parcel;
        if (parcel) tracker.current.position.set(parcel.x, FLOW_Y + 0.4, parcel.z);
      }
      if (!parcel || !(parcel.form in FORM_LOOK)) continue;
      const form = parcel.form as SceneForm;
      // Melt dwelling in a vessel is shown by the vessel's own glow.
      if (form === "molten" && !parcel.moving) continue;
      const mesh = meshes.current[form];
      if (!mesh) continue;
      const look = FORM_LOOK[form];
      // Parcels ride the graded ground: the yards stand at different levels and the ramps between them climb.
      object.position.set(parcel.x, terrainHeight(parcel.x, parcel.z) + look.y(inHall(parcel.x, parcel.z)), parcel.z);
      object.rotation.set(0, parcel.angle + (form === "purchased-feed" ? i : 0), 0);
      object.scale.set(...look.scale);
      object.updateMatrix();
      mesh.setMatrixAt(used[form]++, object.matrix);
    }
    for (const form of SCENE_FORMS) {
      const mesh = meshes.current[form];
      if (!mesh) continue;
      mesh.count = used[form];
      mesh.instanceMatrix.needsUpdate = true;
    }
  });
  return <>
    {SCENE_FORMS.map(form => <instancedMesh key={form} ref={mesh => { meshes.current[form] = mesh; }} args={[looks.geometry[form], looks.material[form], PARCELS]} castShadow frustumCulled={false} />)}
    <mesh ref={tracker} geometry={ring.geometry} material={ring.material} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3} visible={false} />
  </>;
}

/** The vessel a route borrows to show heat. One glowing vessel is an illustration, never a duty claim. */
export function illustratedVessel(route: ProcessRoute, legacy: boolean): GroundPoint | null {
  if (route.scene !== "thompson-falls") return null;
  if (route.id === "purchased" && legacy) return LEGACY_VESSEL;
  const id = ILLUSTRATED_VESSELS[route.id as keyof typeof ILLUSTRATED_VESSELS];
  const slot = FURNACE_SLOTS.find(candidate => candidate.id === id);
  return slot ? [slot.x, slot.z] : null;
}
function VesselGlow({ route, progress, legacy, clock, cutaway, reduced, forecast }: FlowProps) {
  const vessel = illustratedVessel(route, legacy);
  const melt = useMemo(() => new MeshStandardMaterial({ color: "#ffb062", emissive: "#ff5f12", emissiveIntensity: 2.2, roughness: 0.35 }), []);
  const halo = useMemo(() => new MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0.65 }), []);
  useEffect(() => () => { melt.dispose(); halo.dispose(); }, [melt, halo]);
  useFrame(() => {
    // A slow, deterministic shimmer; still under reduced motion.
    const flicker = reduced ? 1 : 0.88 + 0.12 * Math.sin(clock.at / DAY_MS * 9.1) * Math.sin(clock.at / DAY_MS * 3.7 + 1);
    melt.emissiveIntensity = 2.2 * flicker;
    halo.opacity = 0.55 * flicker;
  });
  const melting = route.stages.findIndex(stage => stage.dwellForm === "molten");
  // No heat is drawn in the forecast: nothing reported says a vessel ran then.
  if (forecast || !vessel || !cutaway || melting < 0 || progress.reachable <= melting) return null;
  const radius = legacy && route.id === "purchased" ? 1.9 : FURNACE_RADIUS;
  const kettles = route.id === "purchased" && !legacy;
  return <group>
    <mesh position={[vessel[0], BATH_Y, vessel[1]]} material={melt}><cylinderGeometry args={[radius * 0.6, radius * 0.6, 0.06, 28]} /></mesh>
    <mesh position={[vessel[0], BATH_Y + 0.08, vessel[1]]} rotation={[-Math.PI / 2, 0, 0]} material={halo}><planeGeometry args={[radius * 3.6, radius * 3.6]} /></mesh>
    {kettles && KETTLES.map(([x, z]) => <mesh key={`${x}`} position={[x, 1.95, z]} material={melt}><cylinderGeometry args={[0.8, 0.8, 0.05, 20]} /></mesh>)}
  </group>;
}

export const RouteFlow = memo(function RouteFlow(props: FlowProps) {
  const onSite = props.route.scene === "thompson-falls";
  return <group>
    {onSite && <>
      <FlowLine {...props} />
      <RouteParcels {...props} />
      <VesselGlow {...props} />
      <Truck {...props} role="receive" />
    </>}
    <Truck {...props} route={ROUTES.purchased} progress={{ reachable: ROUTES.purchased.stages.length, stages: ROUTES.purchased.stages.map(() => "active"), window: null }} role="dispatch" />
  </group>;
});

const HIT_ZONES = Object.keys(ZONES) as ZoneId[];
/** Invisible pick volumes: furnaces above, zones below (the hall floor included). They draw no colour and write no depth. */
export function Picking({ installed, hovered, selected, onHover, onSelect }: {
  installed: boolean; hovered: string | null; selected: FoundrySelection;
  onHover: (id: string | null) => void; onSelect: (selection: FoundrySelection) => void;
}) {
  const { gl } = useThree();
  const geometry = useMemo(() => new BoxGeometry(1, 1, 1), []);
  const hidden = useMemo(() => new MeshBasicMaterial({ colorWrite: false, depthWrite: false }), []);
  const ring = useMemo(() => ({ geometry: new RingGeometry(FURNACE_RADIUS + 0.55, FURNACE_RADIUS + 0.95, 40), material: new MeshBasicMaterial({ color: "#f01414", transparent: true, opacity: 0.9, depthWrite: false }) }), []);
  useEffect(() => () => { geometry.dispose(); hidden.dispose(); ring.geometry.dispose(); ring.material.dispose(); }, [geometry, hidden, ring]);
  const furnaces = useRef<InstancedMesh>(null), zones = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const object = new Object3D(), mesh = zones.current;
    if (!mesh) return;
    HIT_ZONES.forEach((zone, index) => {
      const { center, size, angle = 0 } = ZONES[zone];
      object.position.set(center[0], terrainHeight(center[0], center[1]) + 0.6, center[1]); object.rotation.set(0, -angle, 0); object.scale.set(size[0], 1.2, size[1]);
      object.updateMatrix(); mesh.setMatrixAt(index, object.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
  }, []);
  // The furnace volumes mount only once furnaces are installed, so they are placed whenever that happens.
  useLayoutEffect(() => {
    const object = new Object3D(), mesh = furnaces.current;
    if (!installed || !mesh) return;
    FURNACE_SLOTS.forEach((slot, index) => { object.position.set(slot.x, 4, slot.z); object.scale.set(5.6, 8, 5.6); object.updateMatrix(); mesh.setMatrixAt(index, object.matrix); });
    mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere();
    // R3F drops hover records without a pointer-out when a mesh unmounts; reset the cursor ourselves.
    return () => { gl.domElement.style.cursor = ""; };
  }, [installed, gl]);
  const pointer = (cursor: string) => { gl.domElement.style.cursor = cursor; };
  const furnace = (event: ThreeEvent<PointerEvent | MouseEvent>) => (event.instanceId === undefined ? null : FURNACE_SLOTS[event.instanceId]?.id ?? null);
  const ringAt = [hovered, selected?.kind === "furnace" ? selected.id : null].filter((id, i, all): id is string => !!id && all.indexOf(id) === i);
  return <group>
    {installed && <instancedMesh ref={furnaces} args={[geometry, hidden, FURNACE_SLOTS.length]}
      onPointerMove={event => { event.stopPropagation(); const id = furnace(event); if (id !== hovered) onHover(id); pointer("pointer"); }}
      onPointerOut={() => { onHover(null); pointer(""); }}
      onClick={event => { event.stopPropagation(); const id = furnace(event); if (id) onSelect({ kind: "furnace", id }); }} />}
    <instancedMesh ref={zones} args={[geometry, hidden, HIT_ZONES.length]}
      onPointerMove={event => { event.stopPropagation(); pointer("pointer"); }}
      onPointerOut={() => pointer("")}
      onClick={event => { event.stopPropagation(); if (event.instanceId !== undefined) onSelect({ kind: "zone", id: HIT_ZONES[event.instanceId] }); }} />
    {installed && ringAt.map(id => { const slot = FURNACE_SLOTS.find(candidate => candidate.id === id)!; return <mesh key={id} geometry={ring.geometry} material={ring.material} position={[slot.x, FLOW_Y + 0.2, slot.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3} />; })}
  </group>;
}
