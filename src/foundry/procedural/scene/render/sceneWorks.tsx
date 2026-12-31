import { memo, useEffect, useMemo } from "react";
import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial } from "three";
import { HALL, groundHeight, seededRandom } from "../../terrain/layout/layout";
import { MINE, MINE_ACCESS, worksHeight } from "../../../operations/construction/earthworks";
import type { ConstructionState } from "../../../operations/construction/construction";
import type { Part } from "../../plant/plant";
import { PlantParts } from "./sceneKit";

/** Local ground cover above the permanent heightfield; the rough preconstruction
 * surface lowers to the excavated pad. The rest of the forest mesh never rebuilds. */
function padHeight(x: number, z: number, grading: number) {
  const i = (x - HALL.minX + 2) / (HALL.maxX - HALL.minX + 4) * 42, j = (z - HALL.minZ + 2) / (HALL.maxZ - HALL.minZ + 4) * 28;
  const edge = Math.max(0, Math.min(1, i / 3, j / 3, (42 - i) / 3, (28 - j) / 3));
  return Math.max(0, groundHeight(x, z)) + .015 + (Math.max(0, Math.sin(i * .12) * Math.sin(j * .14)) * 2.4 + .25) * edge * (1 - grading);
}
function padGeometry(grading: number) {
  const geometry = new BufferGeometry(), positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const nx = 42, nz = 28, random = seededRandom(850);
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = HALL.minX - 2 + i * (HALL.maxX - HALL.minX + 4) / nx, z = HALL.minZ - 2 + j * (HALL.maxZ - HALL.minZ + 4) / nz;
    positions.push(x, padHeight(x, z, grading), z);
    const grain = random() * .055;
    colors.push(.18 + grading * .12 + grain, .22 + grading * .055 + grain, .12 + grading * .08 + grain);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; indices.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3)); geometry.setAttribute("color", new Float32BufferAttribute(colors, 3)); geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}
function groundRibbon(points: readonly (readonly [number, number])[], width: number): BufferGeometry {
  const positions: number[] = [], indices: number[] = [];
  // Subdivide each segment so gravel follows the hillside, including its vertical profile.
  const sampled: [number, number][] = [];
  points.slice(1).forEach((b, i) => { const a = points[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); for (let k = 0; k < n; k++) sampled.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); });
  sampled.push([...points[points.length - 1]]);
  sampled.forEach(([x, z], i) => {
    const a = sampled[Math.max(0, i - 1)], b = sampled[Math.min(sampled.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    for (const side of [-1, 1]) { const px = x - (b[1] - a[1]) / d * side * width / 2, pz = z + (b[0] - a[0]) / d * side * width / 2; positions.push(px, worksHeight(px, pz, true) + .045, pz); }
    if (i) { const k = i * 2; indices.push(k - 2, k, k - 1, k - 1, k, k + 1); }
  });
  const geometry = new BufferGeometry(); geometry.setAttribute("position", new Float32BufferAttribute(positions, 3)); geometry.setIndex(indices); geometry.computeVertexNormals(); return geometry;
}
export function worksParts(construction: ConstructionState, disturbed: boolean): Part[] {
  const out: Part[] = [], random = seededRandom(519);
  const part = (shape: Part["shape"], x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string, ry = 0, zone: Part["zone"] = "site", finish: Part["finish"] = "matte") => out.push({ shape, x, y, z, sx, sy, sz, color, ry, zone, finish });
  if (construction.grading < 1) for (let i = 0; i < 25; i++) {
    const x = HALL.minX + 2 + random() * 31, z = HALL.minZ + 2 + random() * 17, height = 1.5 + random() * 3;
    if (i / 25 < construction.grading) continue;
    for (let tier = 0; tier < 3; tier++) part("cone", x, padHeight(x, z, construction.grading) + height * .4 + tier * height * .2, z, 1.6 - tier * .38, height * .65, 1.5 - tier * .36, i % 2 ? "#435a38" : "#34492d");
  }
  if (construction.phase !== "preconstruction" && construction.phase !== "commissioning") {
    for (let i = 0; i < 16; i++) {
      const x = HALL.minX + i * 2.2, z = HALL.maxZ + 1.8;
      part("rock", x, groundHeight(x, z) + .35, z, 2.2, .7 + random() * .5, 1.1, "#8e7c5d", random());
    }
    if (["steel", "enclosure"].includes(construction.phase)) for (let i = 0; i < 8; i++) part("box", -23, groundHeight(-23, 4) + .45 + Math.floor(i / 4) * .23, 4 + (i % 4) * .48, 6.5, .2, .3, "#85382f", 0, "site", "metal");
    if (construction.phase === "foundation") for (const [x, z] of [[-34, -22], [6, 2]]) {
      part("box", x, groundHeight(x, z) + 2.7, z, .12, 5.4, .12, "#8c9291");
      part("box", x, groundHeight(x, z) + 5.5, z, 1.8, .22, .4, "#e5e1cc");
      part("box", x, groundHeight(x, z) + .4, z, 1, .8, 1.3, "#bda35c");
    }
  }
  if (disturbed) {
    // Narrow, flat-lying dark vein between pale excavated rock faces; no open-pit mine invented.
    for (let i = 0; i < 18; i++) {
      const x = MINE.x - 5 + i * .58, z = MINE.z + Math.sin(i * .35) * .5;
      part("rock", x, worksHeight(x, z, true) + .12, z, .8, .3, 1.1, i % 3 ? "#383e3b" : "#65706e", .2, "mining");
      for (const side of [-1, 1]) {
        const rz = z + side * (1.4 + random() * .8);
        part("rock", x, worksHeight(x, rz, true) + .7, rz, 1.3, 1.7, 1.4, i % 3 ? "#aea188" : "#8d826f", random(), "mining");
      }
    }
    for (let i = 0; i < 25; i++) { const x = MINE.x - 5 + random() * 10, z = MINE.z + 3 + random() * 2; part("rock", x, groundHeight(x, z) + .2, z, .4 + random() * .4, .5, .5, "#a29881", random(), "mining"); }
  }
  return out;
}
export const HistoricalWorks = memo(function HistoricalWorks({ construction, disturbed }: { construction: ConstructionState; disturbed: boolean }) {
  const pad = useMemo(() => padGeometry(construction.grading), [construction.grading]);
  const roads = useMemo(() => groundRibbon(MINE_ACCESS, 4), []);
  const soil = useMemo(() => new MeshStandardMaterial({ vertexColors: true, roughness: 1 }), []);
  const gravel = useMemo(() => new MeshStandardMaterial({ color: "#827b65", roughness: 1 }), []);
  const parts = useMemo(() => worksParts(construction, disturbed), [construction, disturbed]);
  useEffect(() => () => pad.dispose(), [pad]);
  useEffect(() => () => { roads.dispose(); soil.dispose(); gravel.dispose(); }, [roads, soil, gravel]);
  return <group>
    {construction.slab < 1 && <mesh geometry={pad} material={soil} receiveShadow />}
    {disturbed && <mesh geometry={roads} material={gravel} receiveShadow />}
    <pointLight position={[-34, 5.5, -22]} color="#fff1d2" intensity={construction.phase === "foundation" ? 18 : 0} distance={22} decay={2} />
    <PlantParts parts={parts} highlight={null} />
  </group>;
});
