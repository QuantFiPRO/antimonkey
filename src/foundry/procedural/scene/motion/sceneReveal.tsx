import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { AdditiveBlending, CanvasTexture, InstancedMesh, MeshBasicMaterial, Object3D, PlaneGeometry, RingGeometry, SRGBColorSpace, type Group, type Mesh } from "three";
import { FURNACE_RADIUS, FURNACE_SLOTS, HALL } from "../../terrain/layout/layout";
import type { ExpansionPhase } from "../../plant/plant";

/** Real seconds the arrival takes, whatever the playback speed: a reader at 4× sees the same reveal as one at ½×. */
export const REVEAL_SECONDS = 1.15;
/**
 * Should the hall's change of phase be shown arriving, or simply be there? Only when
 * playback carried the playhead across commissioning: a seek, a restart or a jump from
 * the timeline reconstructs the finished state at once, and reduced motion never animates.
 */
export function revealsCommissioning(previous: { phase: ExpansionPhase; revision: number }, next: { phase: ExpansionPhase; revision: number }, reduced: boolean) {
  return !reduced && previous.phase === "construction" && next.phase === "installed" && previous.revision === next.revision;
}
const easeOut = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

/** A soft band of light for the sweep across the hall. Drawn once. */
let band: CanvasTexture | null = null;
function bandTexture() {
  if (band) return band;
  const canvas = document.createElement("canvas");
  canvas.width = 256; canvas.height = 8;
  const context = canvas.getContext("2d");
  if (context) {
    const gradient = context.createLinearGradient(0, 0, 256, 0);
    gradient.addColorStop(0, "rgba(255,244,222,0)"); gradient.addColorStop(0.5, "rgba(255,244,222,0.9)"); gradient.addColorStop(1, "rgba(255,244,222,0)");
    context.fillStyle = gradient; context.fillRect(0, 0, 256, 8);
  }
  band = new CanvasTexture(canvas);
  band.colorSpace = SRGBColorSpace;
  return band;
}

/**
 * A short commissioning emphasis accompanies the retained May notice. Equipment
 * now arrives during construction, so commissioning never shrinks or installs it again.
 */
export function CommissioningReveal({ phase, revision, reduced, running, children }: { phase: ExpansionPhase; revision: number; reduced: boolean; running: boolean; children: ReactNode }) {
  const { invalidate } = useThree();
  const group = useRef<Group>(null), sweep = useRef<Mesh>(null), rings = useRef<InstancedMesh>(null);
  const previous = useRef({ phase, revision });
  const elapsed = useRef<number | null>(null);
  const object = useMemo(() => new Object3D(), []);
  const looks = useMemo(() => ({
    ring: new RingGeometry(FURNACE_RADIUS * 0.9, FURNACE_RADIUS * 1.25, 36),
    dust: new MeshBasicMaterial({ color: "#d8cdb6", transparent: true, opacity: 0, depthWrite: false, fog: false }),
    plane: new PlaneGeometry(1, 1),
    light: new MeshBasicMaterial({ map: bandTexture(), transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, fog: false }),
  }), []);
  useEffect(() => () => { looks.ring.dispose(); looks.dust.dispose(); looks.plane.dispose(); looks.light.dispose(); }, [looks]);
  // Decide before paint, so the finished furnaces never flash up ahead of their arrival.
  useLayoutEffect(() => {
    const next = { phase, revision };
    if (revealsCommissioning(previous.current, next, reduced)) { elapsed.current = 0; invalidate(); }
    else if (reduced || previous.current.revision !== revision || previous.current.phase !== phase) elapsed.current = null;
    previous.current = next;
  }, [phase, revision, reduced, invalidate]);
  useFrame((_, delta) => {
    const t = elapsed.current;
    const visible = t !== null;
    if (sweep.current) sweep.current.visible = visible;
    if (rings.current) rings.current.visible = visible;
    if (t === null) return;
    const now = t + (running ? Math.min(delta, 0.05) : 0);
    elapsed.current = now >= REVEAL_SECONDS ? null : now;
    const k = now / REVEAL_SECONDS;
    // Dust rings, row by row; the light band west to east.
    FURNACE_SLOTS.forEach((slot, index) => {
      const local = Math.min(1, Math.max(0, (k - Math.floor(index / 3) * 0.08) / 0.8));
      object.position.set(slot.x, 0.35, slot.z); object.rotation.set(-Math.PI / 2, 0, 0); object.scale.setScalar(1 + local * 1.6); object.updateMatrix();
      rings.current?.setMatrixAt(index, object.matrix);
    });
    if (rings.current) rings.current.instanceMatrix.needsUpdate = true;
    looks.dust.opacity = 0.55 * (1 - easeOut(k));
    if (sweep.current) sweep.current.position.x = HALL.minX - 6 + (HALL.maxX - HALL.minX + 12) * easeOut(k);
    looks.light.opacity = 0.42 * Math.sin(Math.PI * Math.min(1, k * 1.15));
    if (running) invalidate();
  });
  const depth = HALL.maxZ - HALL.minZ;
  return <>
    <group ref={group}>{children}</group>
    <instancedMesh ref={rings} args={[looks.ring, looks.dust, FURNACE_SLOTS.length]} visible={false} frustumCulled={false} renderOrder={2} />
    <mesh ref={sweep} geometry={looks.plane} material={looks.light} position={[HALL.minX, HALL.height + 2.6, (HALL.minZ + HALL.maxZ) / 2]} rotation={[-Math.PI / 2, 0, 0]} scale={[9, depth + 2, 1]} visible={false} renderOrder={3} />
  </>;
}
