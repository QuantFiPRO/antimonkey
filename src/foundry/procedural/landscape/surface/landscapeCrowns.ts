import { BufferGeometry, Float32BufferAttribute } from "three";
import { seededRandom } from "../../terrain/layout/layout";
import { type TreeKind, CROWN_VARIANTS } from "./landscapeVegetation";

// ─── Crown meshes (unit size: radius 1, height 1, base at y = 0) ─────────────

type Vec3 = readonly [number, number, number];
/** An indexed mesh with per-vertex shade (vertex colour), every face turned away from a given inside point. */
function meshBuilder() {
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  const at = (i: number): Vec3 => [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
  return {
    vertex(p: Vec3, shade: Vec3) { positions.push(p[0], p[1], p[2]); colors.push(shade[0], shade[1], shade[2]); return positions.length / 3 - 1; },
    tri(a: number, b: number, c: number, inside: Vec3) {
      const [pa, pb, pc] = [at(a), at(b), at(c)];
      const u = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], v = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const out = [(pa[0] + pb[0] + pc[0]) / 3 - inside[0], (pa[1] + pb[1] + pc[1]) / 3 - inside[1], (pa[2] + pb[2] + pc[2]) / 3 - inside[2]];
      if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0) indices.push(a, b, c); else indices.push(a, c, b);
    },
    /** Normalised so the crown spans radius 1 and height 1 exactly, then smooth-shaded. */
    geometry() {
      let reach = 0, top = 0;
      for (let i = 0; i < positions.length; i += 3) { reach = Math.max(reach, Math.hypot(positions[i], positions[i + 2])); top = Math.max(top, positions[i + 1]); }
      for (let i = 0; i < positions.length; i += 3) { positions[i] /= reach; positions[i + 1] /= top; positions[i + 2] /= reach; }
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
      geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      return geometry;
    },
  };
}

const grey = (value: number): Vec3 => [value, value, value];
/** New growth at the branch tips catches the light a touch yellow-green; the gaps between branches sit in shade. */
const FIR_SHADE = { top: grey(1.08), midTip: grey(0.98), tip: [1.06, 1.1, 0.94] as Vec3, midNotch: grey(0.82), notch: grey(0.66) };

/**
 * A Douglas-fir from above: five whorls of ten or eleven branches of uneven
 * length, each whorl turned against the one below and drooping at the tips,
 * narrowing to a spire, so the crown reads round but ragged-edged, layered,
 * lit on its north-west side.
 */
export function firGeometry(seed: number) {
  const random = seededRandom(seed), mesh = meshBuilder(), tiers = 5;
  for (let t = 0; t < tiers; t++) {
    const branches = 9 + Math.floor(random() * 2), ring = branches * 2;
    const f = t / (tiers - 1), rimY = 0.08 + f * 0.64, apexY = t === tiers - 1 ? 1 : rimY + 0.3;
    const reach = (1 - f * 0.76) * (0.9 + random() * 0.2), phase = random() * Math.PI * 2;
    const apex = t === tiers - 1 ? mesh.vertex([0, apexY, 0], FIR_SHADE.top) : -1;
    const rim: number[] = [], mid: number[] = [];
    for (let k = 0; k < ring; k++) {
      const tip = k % 2 === 0, angle = phase + (k / ring) * Math.PI * 2 + (random() - 0.5) * 0.3;
      const r = reach * (tip ? 0.78 + random() * 0.36 : 0.62 + random() * 0.14), y = tip ? rimY - 0.07 * reach : rimY + 0.06 * (apexY - rimY);
      rim.push(mesh.vertex([Math.cos(angle) * r, y, Math.sin(angle) * r], tip ? FIR_SHADE.tip : FIR_SHADE.notch));
      // The whorl bulges a little between apex and rim, so it reads as a dome of foliage rather than a flat cone.
      const m = 0.52, my = apexY + (y - apexY) * m + 0.07 * (apexY - rimY);
      mid.push(mesh.vertex([Math.cos(angle) * r * m, my, Math.sin(angle) * r * m], tip ? FIR_SHADE.midTip : FIR_SHADE.midNotch));
    }
    const inside: Vec3 = [0, rimY - 0.4, 0];
    for (let k = 0; k < ring; k++) {
      const n = (k + 1) % ring;
      // A lower whorl's centre is covered by the whorl above it: only its outer band is ever seen.
      if (t === tiers - 1) mesh.tri(apex, mid[k], mid[n], inside);
      mesh.tri(mid[k], rim[k], rim[n], inside); mesh.tri(mid[k], rim[n], mid[n], inside);
    }
  }
  return mesh.geometry();
}

const PHI = (1 + Math.sqrt(5)) / 2;
const ICO_VERTICES: readonly Vec3[] = [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]];
const ICO_FACES: readonly Vec3[] = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
/** A unit icosphere, optionally subdivided once (12 or 42 vertices). */
function icosphere(subdivide: boolean) {
  const vertices = ICO_VERTICES.map(v => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l] as Vec3; });
  if (!subdivide) return { vertices, faces: ICO_FACES };
  const cache = new Map<string, number>(), faces: Vec3[] = [];
  const midpoint = (a: number, b: number) => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`, hit = cache.get(key);
    if (hit !== undefined) return hit;
    const m = [(vertices[a][0] + vertices[b][0]) / 2, (vertices[a][1] + vertices[b][1]) / 2, (vertices[a][2] + vertices[b][2]) / 2], l = Math.hypot(m[0], m[1], m[2]);
    vertices.push([m[0] / l, m[1] / l, m[2] / l]); cache.set(key, vertices.length - 1);
    return vertices.length - 1;
  };
  for (const [a, b, c] of ICO_FACES) { const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a); faces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
  return { vertices, faces };
}

interface LobeSpec { x: number; y: number; z: number; r: number }
/**
 * A crown built from lumpy lobes of foliage: each lobe an icosphere pushed in
 * and out at random, flattened, darker underneath and on the inside of the
 * crown, so gaps between lobes read as depth from above.
 */
function lobeGeometry(seed: number, lobes: readonly LobeSpec[], { flatten, jag, subdivide }: { flatten: number; jag: number; subdivide: boolean }) {
  const random = seededRandom(seed), mesh = meshBuilder(), sphere = icosphere(subdivide);
  for (const lobe of lobes) {
    const lift = 0.92 + random() * 0.16;
    const ids = sphere.vertices.map(([vx, vy, vz]) => {
      const bump = 1 + (random() - 0.5) * 2 * jag, px = lobe.x + vx * lobe.r * bump, py = lobe.y + vy * lobe.r * bump * flatten, pz = lobe.z + vz * lobe.r * bump;
      // Light on top, shade below and towards the trunk.
      const outer = Math.min(1, Math.hypot(px, pz) / 0.9), shade = (0.5 + 0.42 * (vy * 0.5 + 0.5) + 0.12 * outer) * lift;
      return mesh.vertex([px, py, pz], [shade, shade * 1.02, shade * 0.97]);
    });
    const inside: Vec3 = [lobe.x, lobe.y, lobe.z];
    for (const [a, b, c] of sphere.faces) mesh.tri(ids[a], ids[b], ids[c], inside);
  }
  return mesh.geometry();
}

/** Ponderosa pine from above: an open crown of eight or so needle tufts round a leader, ground showing between them. */
export function pineGeometry(seed: number) {
  const random = seededRandom(seed), lobes: LobeSpec[] = [{ x: 0, y: 0.8, z: 0, r: 0.36 }], count = 8 + Math.floor(random() * 3);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (random() - 0.5) * 0.5, d = 0.36 + random() * 0.34;
    lobes.push({ x: Math.cos(angle) * d, y: 0.5 + random() * 0.24, z: Math.sin(angle) * d, r: 0.28 + random() * 0.14 });
  }
  return lobeGeometry(seed + 7, lobes, { flatten: 0.66, jag: 0.3, subdivide: false });
}
/** Cottonwood and willow: a few big rounded lobes, a soft cauliflower outline. */
export function broadleafGeometry(seed: number) {
  const random = seededRandom(seed), lobes: LobeSpec[] = [{ x: 0, y: 0.76, z: 0, r: 0.46 }], count = 5 + Math.floor(random() * 2);
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + (random() - 0.5) * 0.6, d = 0.4 + random() * 0.22;
    lobes.push({ x: Math.cos(angle) * d, y: 0.52 + random() * 0.16, z: Math.sin(angle) * d, r: 0.34 + random() * 0.12 });
  }
  return lobeGeometry(seed + 11, lobes, { flatten: 0.76, jag: 0.13, subdivide: true });
}
/** Sagebrush and bitterbrush: two or three low, ragged mounds. */
export function shrubGeometry(seed: number) {
  const random = seededRandom(seed), lobes: LobeSpec[] = [], count = 2 + Math.floor(random() * 2);
  for (let i = 0; i < count; i++) {
    const angle = random() * Math.PI * 2, d = i === 0 ? 0 : 0.25 + random() * 0.15;
    lobes.push({ x: Math.cos(angle) * d, y: 0.45, z: Math.sin(angle) * d, r: 0.42 + random() * 0.14 });
  }
  return lobeGeometry(seed + 13, lobes, { flatten: 0.64, jag: 0.22, subdivide: false });
}

export type CrownKind = TreeKind | "shrub";
const CROWN_BUILDERS: Record<CrownKind, (seed: number) => BufferGeometry> = { fir: firGeometry, pine: pineGeometry, broadleaf: broadleafGeometry, shrub: shrubGeometry };
/** `CROWN_VARIANTS` meshes per kind. */
export function crownGeometries(kind: CrownKind) {
  return Array.from({ length: CROWN_VARIANTS }, (_, variant) => CROWN_BUILDERS[kind](1009 + variant * 97 + kind.length * 13));
}
