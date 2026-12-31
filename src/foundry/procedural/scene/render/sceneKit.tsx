import { memo,useEffect,useLayoutEffect,useMemo,useRef } from "react";
import { useThree } from "@react-three/fiber";
import {
CanvasTexture,
Color,
Euler,
Matrix4,
PMREMGenerator,
Quaternion,
SRGBColorSpace,
BufferGeometry,
Vector3,
type InstancedMesh,
type Material,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Finish,Part,PartZone,Shape } from "../../plant/plant";
import { measureStartupStage } from "../../../startup/diagnostics/startupDiagnostics";
import { sceneKit } from "./scenePartMaterials";

/** A soft radial sprite for heat halos. Drawn once. */
let glow: CanvasTexture | null = null;
export function glowTexture() {
  if (glow) return glow;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "rgba(255,190,110,1)"); gradient.addColorStop(0.35, "rgba(255,120,40,0.55)"); gradient.addColorStop(1, "rgba(255,80,20,0)");
    context.fillStyle = gradient; context.fillRect(0, 0, 128, 128);
  }
  glow = new CanvasTexture(canvas);
  glow.colorSpace = SRGBColorSpace;
  return glow;
}

const dimmed = (color: Color) => {
  const hsl = { h: 0, s: 0, l: 0 };
  color.getHSL(hsl);
  return color.setHSL(hsl.h, hsl.s * 0.8, hsl.l * 0.84);
};
/** Heading last: pitch and roll (lying tanks, inclined belts) are applied in the part's own frame first. */
const ORDER = "YXZ";
function PartGroup({ shape, finish, parts, highlight }: { shape: Shape; finish: Finish; parts: readonly Part[]; highlight: ReadonlySet<PartZone> | null }) {
  const mesh = useRef<InstancedMesh>(null);
  const { invalidate } = useThree();
  const { geometry, material } = sceneKit();
  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target) return;
    const matrix = new Matrix4(), position = new Vector3(), rotation = new Quaternion(), euler = new Euler(0, 0, 0, ORDER), scale = new Vector3();
    parts.forEach((part, index) => {
      position.set(part.x, part.y, part.z);
      rotation.setFromEuler(euler.set(part.rx ?? 0, part.ry, part.rz ?? 0, ORDER));
      scale.set(part.sx, part.sy, part.sz);
      target.setMatrixAt(index, matrix.compose(position, rotation, scale));
    });
    target.instanceMatrix.needsUpdate = true;
    target.computeBoundingSphere();
    invalidate();
  }, [parts, invalidate]);
  useLayoutEffect(() => {
    const target = mesh.current;
    if (!target || finish === "shade") return;
    const color = new Color();
    parts.forEach((part, index) => {
      color.set(part.color);
      // Unrelated process areas recede; the roads, walls and terrain stay put.
      if (highlight && part.zone !== "site" && !highlight.has(part.zone)) dimmed(color);
      target.setColorAt(index, color);
    });
    if (target.instanceColor) target.instanceColor.needsUpdate = true;
    invalidate();
  }, [parts, highlight, finish, invalidate]);
  const shadows = finish !== "shade";
  return <instancedMesh ref={mesh} args={[geometry[shape], material[finish], parts.length]} castShadow={shadows} receiveShadow={shadows} />;
}
/** The plant in roughly a dozen draw calls. */
export const PlantParts = memo(function PlantParts({ parts, highlight }: { parts: readonly Part[]; highlight: ReadonlySet<PartZone> | null }) {
  const groups = useMemo(() => {
    const byKey = new Map<string, Part[]>();
    for (const part of parts) {
      const key = `${part.shape}|${part.finish}`;
      const list = byKey.get(key);
      if (list) list.push(part); else byKey.set(key, [part]);
    }
    return [...byKey.entries()].map(([key, list]) => ({ key: `${key}|${list.length}`, shape: list[0].shape, finish: list[0].finish, parts: list }));
  }, [parts]);
  return <>{groups.map(group => <PartGroup key={group.key} shape={group.shape} finish={group.finish} parts={group.parts} highlight={highlight} />)}</>;
});
/** Soft studio reflections so steel and galvanised roofs read as metal from straight above. */
export function SceneEnvironment() {
  const { gl, scene, invalidate } = useThree();
  useEffect(() => {
    const generator = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = measureStartupStage("environment-pmrem", () => generator.fromScene(room, 0.04));
    scene.environment = target.texture;
    scene.environmentIntensity = 0.5;
    invalidate();
    return () => { scene.environment = null; target.dispose(); generator.dispose(); room.traverse(child => { const mesh = child as { geometry?: BufferGeometry; material?: Material }; mesh.geometry?.dispose(); mesh.material?.dispose(); }); };
  }, [gl, scene, invalidate]);
  return null;
}

export { blobTexture, sceneKit } from "./scenePartMaterials";
