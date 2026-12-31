import { memo, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { BufferGeometry, Color, Float32BufferAttribute, ShaderMaterial, type Mesh } from "three";
import type { SceneProps } from "../../../ui/screens/FoundryScene";
import { FURNACE_SLOTS, type GroundPoint } from "../../../procedural/terrain/layout/layout";
import { DAY_MS } from "../../../operations/production/model";
import { stagePath } from "../../../operations/playback/routes/routes";
import { activitySeconds } from "../../../operations/playback/activity";
import { PlantParts } from "../../../procedural/scene/render/sceneKit";
import { BLENDER_PROCESS_ROUTES, blenderFurnacePosition, blenderIllustratedHeat, blenderInteriorParts, expansionWorldToLocal } from "./blenderInterior";
import { BLENDER_SLAB_TOP, blenderGroundHeight } from "../../activity/motion/blenderActivity";
import { useShadowRefresh } from "../../world/environment/light/blenderShadows";

type Props = Pick<SceneProps, "state" | "cutaway" | "construction" | "clock" | "reduced" | "forecast" | "route" | "progress" | "onSelect" | "onHover" | "selected" | "hovered" | "flow">
  & { canSelect?: () => boolean; legacyInterior?: boolean };

/** Inside the corrected expansion footprint (51 x 36.5 m). */
export function onExpansionPad(x: number, z: number) { const [lx, , lz] = expansionWorldToLocal([x, 0, z]); return Math.abs(lx) <= 25.5 && Math.abs(lz) <= 18.25; }
/** Polyline resampled every `step` metres and draped onto the exported ground (or, once poured,
 * onto the expansion slab, which stands above the graded pad). */
export function drapeRoute(points: readonly GroundPoint[], step = 1.5, lift = .18, slab = false): { x: number; y: number; z: number; d: number }[] {
  const out: { x: number; y: number; z: number; d: number }[] = [];
  let travelled = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1], [bx, bz] = points[i], length = Math.hypot(bx - ax, bz - az);
    const count = Math.max(1, Math.ceil(length / step));
    for (let k = i === 1 ? 0 : 1; k <= count; k++) {
      const t = k / count, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      const ground = blenderGroundHeight(x, z);
      out.push({ x, y: (slab && onExpansionPad(x, z) ? Math.max(ground, BLENDER_SLAB_TOP) : ground) + lift, z, d: travelled + length * t });
    }
    travelled += length;
  }
  return out;
}
/** Flat ribbon (width metres) along a draped polyline; uv.x = distance for dashes. */
export function ribbonGeometry(segments: readonly (readonly { x: number; y: number; z: number; d: number }[])[], width = .9): BufferGeometry {
  const position: number[] = [], uv: number[] = [], index: number[] = [];
  for (const line of segments) {
    if (line.length < 2) continue;
    const base = position.length / 3;
    line.forEach((p, i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz) || 1, nx = -dz / length * width / 2, nz = dx / length * width / 2;
      position.push(p.x + nx, p.y, p.z + nz, p.x - nx, p.y, p.z - nz);
      uv.push(p.d, 0, p.d, 1);
      if (i) { const q = base + (i - 1) * 2; index.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    });
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

/**
 * Material flow, on request only: a narrow trace on the ground along the documented
 * process sequence of the selected route, with slow dashes giving direction. It replaces
 * V12's red arrows floating 23 m above the forest. It sits under buildings like paint on
 * the yard, and never claims a surveyed conveyor or a real truck route; vehicles carry
 * the actual loads in the activity layer.
 */
function GroundFlow({ route: routeId, progress, clock, reduced, forecast, state, construction }: Props) {
  const route = BLENDER_PROCESS_ROUTES[routeId], legacy = state.facilities.expansion.installedFurnaces === null;
  const slab = construction.slab >= 1 || construction.phase === "commissioning";
  const geometry = useMemo(() => {
    const lines = route.stages.slice(0, Math.max(0, progress.reachable)).map(stage => drapeRoute(stagePath(stage, legacy).points, 1.5, .18, slab));
    // Stages chain end-to-start; continue distance so the dashes flow without a seam.
    let offset = 0;
    const chained = lines.map(line => { const shifted = line.map(p => ({ ...p, d: p.d + offset })); offset += line.length ? line[line.length - 1].d : 0; return shifted; });
    return ribbonGeometry(chained);
  }, [route, progress.reachable, legacy, slab]);
  const material = useMemo(() => new ShaderMaterial({
    uniforms: { color: { value: new Color(route.color) }, phase: { value: 0 }, opacity: { value: .62 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `uniform vec3 color; uniform float phase; uniform float opacity; varying vec2 vUv;
      void main() {
        float across = 1.0 - smoothstep(0.32, 0.5, abs(vUv.y - 0.5));
        float dash = smoothstep(0.0, 0.12, fract((vUv.x - phase) / 5.0)) * (1.0 - smoothstep(0.55, 0.7, fract((vUv.x - phase) / 5.0)));
        gl_FragColor = vec4(color, opacity * across * (0.35 + 0.65 * dash));
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false,
  }), [route.color]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(() => {
    material.uniforms.phase.value = reduced ? 0 : activitySeconds(clock.at) * 1.6;
    material.uniforms.opacity.value = forecast ? .25 : .62;
  });
  if (route.scene !== "thompson-falls") return null;
  return <mesh name="Illustrative_ground_flow" geometry={geometry} material={material} renderOrder={2} raycast={() => undefined} />;
}

export const BlenderInterior = memo(function BlenderInterior(props: Props) {
  const { state, cutaway, construction, route, progress, forecast, clock, reduced, onSelect, onHover, selected, hovered, flow, legacyInterior = false } = props;
  const legacy = state.facilities.expansion.installedFurnaces === null;
  const parts = useMemo(() => blenderInteriorParts(state, construction), [state, construction]);
  // Each illustrated interior shows only while its own roof is open (scoped cutaway).
  const expansionParts = useMemo(() => parts.filter(part => part.zone !== "legacy"), [parts]);
  const legacyParts = useMemo(() => parts.filter(part => part.zone === "legacy"), [parts]);
  const completeParts = useMemo(() => blenderInteriorParts({ ...state, facilities: { ...state.facilities, expansion: { ...state.facilities.expansion, installedFurnaces: 9 } } }, { phase: "commissioning", grading: 1, slab: 1, frames: 1, walls: 1, roof: 1, equipment: 1 }), []);
  const heat = blenderIllustratedHeat(route, progress, legacy, cutaway, forecast), melt = useRef<Mesh>(null);
  // Interior parts cast into the static sun shadow: refresh it whenever they change.
  const refreshShadows = useShadowRefresh();
  useEffect(() => { refreshShadows(); }, [parts, cutaway, legacyInterior, refreshShadows]);
  useFrame(() => {
    if (!melt.current) return;
    const material = melt.current.material;
    if ("emissiveIntensity" in material) material.emissiveIntensity = reduced ? 1.5 : 1.4 + .15 * Math.sin(clock.at / DAY_MS * 9.1);
  });
  const count = legacy ? Math.floor(construction.equipment * 9) : 9;
  return <group name="Illustrative_engine_interior">
    <group visible={cutaway}><PlantParts parts={expansionParts} highlight={null} /></group>
    <group visible={cutaway && legacyInterior}><PlantParts parts={legacyParts} highlight={null} /></group>
    {/* Shared geometry/materials, bounded instance buffers: the complete-first-
        frame compiler can warm future interior programs before the first seek. */}
    <group name="Interior_compile_warmup" visible={false}>
      <PlantParts parts={completeParts} highlight={null} />
      <mesh><cylinderGeometry args={[1.2, 1.2, .07, 24]} /><meshStandardMaterial color="#ffae64" emissive="#ff6319" emissiveIntensity={1.5} roughness={.4} /></mesh>
    </group>
    {cutaway && FURNACE_SLOTS.slice(0, count).map(slot => {
      const position = blenderFurnacePosition(slot.id)!;
      return <group key={slot.id} position={[...position]}>
        <mesh name={`Illustrative_${slot.id}`} onPointerMove={event => { event.stopPropagation(); onHover(slot.id); }} onPointerOut={() => onHover(null)}
          onClick={event => { event.stopPropagation(); if (event.delta <= 5 && (props.canSelect?.() ?? true)) onSelect({ kind: "furnace", id: slot.id }); }}>
          <cylinderGeometry args={[2.6, 2.6, 4.5, 12]} /><meshBasicMaterial colorWrite={false} depthWrite={false} />
        </mesh>
        {(hovered === slot.id || (selected?.kind === "furnace" && selected.id === slot.id)) && <mesh position={[0, 2, 0]} rotation={[-Math.PI / 2, 0, 0]}><ringGeometry args={[2.5, 2.8, 28]} /><meshBasicMaterial color="#f01414" depthWrite={false} /></mesh>}
      </group>;
    })}
    {heat && <mesh ref={melt} position={[...heat]}><cylinderGeometry args={[1.2, 1.2, .07, 24]} /><meshStandardMaterial color="#ffae64" emissive="#ff6319" emissiveIntensity={1.5} roughness={.4} /></mesh>}
    {flow && <GroundFlow {...props} />}
  </group>;
});
