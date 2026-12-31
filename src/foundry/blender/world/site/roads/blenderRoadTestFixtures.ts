import { readFileSync } from "node:fs";
import { Mesh,Texture,type BufferGeometry,type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { siteLaneSurfaces } from "./blenderRoadSurface";
import { canonicalNodeName } from "../../../scene/blenderScene";

export async function runtimeScene() {
  const file = readFileSync(new URL("../../../../assets/thompson-falls-v13.glb", import.meta.url));
  const loader = new GLTFLoader();
  loader.register(() => ({ name: "test-texture-decode-stub", loadTexture: async () => new Texture() }));
  const { scene } = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), "");
  return scene;
}

export const meshNamed = (root: Object3D, name: string) => { let found: Mesh | undefined; root.traverse(o => { if (!found && o instanceof Mesh && (canonicalNodeName(o) === name || canonicalNodeName(o.parent!) === name)) found = o; }); return found!; };

export function surfaceSampler(geometry: BufferGeometry) {
  const position = geometry.getAttribute("position"), index = geometry.index!, buckets = new Map<string, number[]>();
  for (let t = 0; t < index.count; t += 3) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k < 3; k++) { const v = index.getX(t + k); minX = Math.min(minX, position.getX(v)); maxX = Math.max(maxX, position.getX(v)); minZ = Math.min(minZ, position.getZ(v)); maxZ = Math.max(maxZ, position.getZ(v)); }
    if (maxX - minX > 40 || maxZ - minZ > 40) continue;
    for (let x = Math.floor(minX); x <= Math.floor(maxX); x++) for (let z = Math.floor(minZ); z <= Math.floor(maxZ); z++) {
      const key = `${x}:${z}`, list = buckets.get(key) ?? []; list.push(t); buckets.set(key, list);
    }
  }
  return (px: number, pz: number): number | null => {
    for (const t of buckets.get(`${Math.floor(px)}:${Math.floor(pz)}`) ?? []) {
      const [a, b, c] = [0, 1, 2].map(k => index.getX(t + k));
      const ax = position.getX(a), az = position.getZ(a), bx = position.getX(b), bz = position.getZ(b), cx = position.getX(c), cz = position.getZ(c);
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-12) continue;
      const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d, l3 = 1 - l1 - l2;
      if (l1 >= -1e-7 && l2 >= -1e-7 && l3 >= -1e-7) return l1 * position.getY(a) + l2 * position.getY(b) + l3 * position.getY(c);
    }
    return null;
  };
}

export function bandPoints(step = 1) {
  const out: { lane: string; x: number; z: number }[] = [];
  for (const lane of siteLaneSurfaces()) for (let i = 0; i < lane.x.length; i += step) {
    const a = Math.max(0, i - 1), b = Math.min(lane.x.length - 1, i + 1), l = Math.hypot(lane.x[b] - lane.x[a], lane.z[b] - lane.z[a]);
    const nx = -(lane.z[b] - lane.z[a]) / l, nz = (lane.x[b] - lane.x[a]) / l;
    for (let o = -lane.half + .05; o <= lane.half - .05 + 1e-9; o += (lane.width - .1) / 16) out.push({ lane: lane.name, x: lane.x[i] + nx * o, z: lane.z[i] + nz * o });
  }
  return out;
}
