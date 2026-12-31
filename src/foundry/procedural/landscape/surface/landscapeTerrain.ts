import { BufferGeometry,Color,Float32BufferAttribute } from "three";
import { TERRAIN,creekZ,groundHeight,roadClearance,siteDistance } from "../../terrain/layout/layout";
import { SHOULDER } from "../../terrain/terrain";
import { fbm,valueNoise } from "../../terrain/noise";

export const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
export const smoothstep = (edge0: number, edge1: number, value: number) => { const t = clamp01((value - edge0) / (edge1 - edge0)); return t * t * (3 - 2 * t); };

/** The key light, shared with the scene's directional light so baked and live shadows agree. */
export const KEY_LIGHT: readonly [number, number, number] = [-62, 104, -52];
/** Sun from the north-west, the cartographic convention, so relief reads from straight above. */
export const SUN = (() => { const v = [-0.48, 0.78, -0.4], l = Math.hypot(...v); return v.map(c => c / l); })();
/** Ground offset per unit of height for a shadow cast by the key light (south-east, as the light is north-west). */
export const SHADOW_STEP = (() => { const [x, y, z] = KEY_LIGHT; return [-x / y, -z / y] as const; })();
/** The key light's shadow camera: half its width and height, in the light's own view. Outside it the canopy map's baked shadow takes over. */
export const LIVE_SHADOW = { halfWidth: 108, halfHeight: 92 } as const;
/**
 * The shadow camera's right and up axes (three's lookAt with the default up),
 * so coverage is tested in its own space: on the ground its footprint is a
 * rectangle turned about 40°, not a box aligned with the plant.
 */
export const LIGHT_AXES = (() => {
  const length = Math.hypot(...KEY_LIGHT), d = KEY_LIGHT.map(c => -c / length);
  const flat = Math.hypot(d[2], d[0]), right = [-d[2] / flat, 0, d[0] / flat];
  const up = [right[1] * d[2] - right[2] * d[1], right[2] * d[0] - right[0] * d[2], right[0] * d[1] - right[1] * d[0]];
  return { right, up } as const;
})();
/** How fully the live shadow map reaches a point: 1 well inside it, 0 beyond it, a short feather between. */
export function liveShadowCoverage(x: number, y: number, z: number) {
  const u = x * LIGHT_AXES.right[0] + z * LIGHT_AXES.right[2], v = x * LIGHT_AXES.up[0] + y * LIGHT_AXES.up[1] + z * LIGHT_AXES.up[2];
  return (1 - smoothstep(LIVE_SHADOW.halfWidth - 10, LIVE_SHADOW.halfWidth, Math.abs(u))) * (1 - smoothstep(LIVE_SHADOW.halfHeight - 10, LIVE_SHADOW.halfHeight, Math.abs(v)));
}

/** The ground's slope (rise per unit) and the horizontal direction it faces, from the graded heightfield. */
export function slopeAt(x: number, z: number, e = 0.9) {
  const dx = (groundHeight(x + e, z) - groundHeight(x - e, z)) / (2 * e), dz = (groundHeight(x, z + e) - groundHeight(x, z - e)) / (2 * e);
  return { slope: Math.hypot(dx, dz), dx, dz };
}
/** The developed ground and its roads, with room for the widest bank: beyond it, nothing has been graded. */
const WORKS = { minX: -100, maxX: 85, minZ: -72, maxZ: 40 } as const;
/** How far beyond the earthworks a point lies: 0 on a pad, its bank, or a road's cut (capped at 30 well away from them). */
export function clearOfWorks(x: number, z: number) {
  if (x < WORKS.minX || x > WORKS.maxX || z < WORKS.minZ || z > WORKS.maxZ) return Math.min(30, roadClearance(x, z) - SHOULDER);
  const { distance, bank } = siteDistance(x, z);
  return Math.min(distance - bank, roadClearance(x, z) - SHOULDER);
}

/**
 * Clustered stands of timber: 0 = open meadow, 1 = closed forest. Stands come
 * and go over ~35 units with groves inside them; the cleared margin round the
 * works thins to scattered trees, the slopes close up, and the valley floor
 * opens into meadow.
 */
export function forestDensity(x: number, z: number, slope = slopeAt(x, z, 1.6).slope) {
  const stands = fbm(x * 0.028, z * 0.028, 11), groves = valueNoise(x * 0.11, z * 0.11, 23);
  const margin = clamp01((clearOfWorks(x, z) - 1) / 12);
  const floor = smoothstep(26, 40, z) * (1 - smoothstep(58, 68, z));
  return clamp01((smoothstep(0.3, 0.7, stands * 0.72 + groves * 0.36) * (0.55 + 0.45 * margin) + Math.min(1, slope * 1.4) * 0.3) * (1 - floor * 0.7));
}

// ─── Terrain ─────────────────────────────────────────────────────────────────

const mix = (a: Color, b: Color, t: number) => a.clone().lerp(b, clamp01(t));
const P = {
  meadow: new Color("#5d6a40"), dry: new Color("#79764e"), straw: new Color("#857f57"),
  forest: new Color("#3a432d"), rock: new Color("#6c6960"), high: new Color("#868379"), bank: new Color("#77735f"),
};
/** Terrain mesh spacing: one unit, so pad edges, banks and road cuts keep their shape. */
const CELL = 1;

/**
 * The terrain mesh: vertex colours carry the natural ground; `aGround` carries the
 * weights (grass, rock, forest litter) the ground shader textures it with, and the
 * baked hillshade in w, so graded surfaces from the site map are shaded the same way.
 */
export function buildTerrainGeometry() {
  const columns = Math.round(TERRAIN.width / CELL), rows = Math.round(TERRAIN.depth / CELL), geometry = new BufferGeometry();
  const positions = new Float32Array((columns + 1) * (rows + 1) * 3), colors = new Float32Array((columns + 1) * (rows + 1) * 3);
  const ground = new Float32Array((columns + 1) * (rows + 1) * 4), indices: number[] = [];
  for (let j = 0, v = 0; j <= rows; j++) for (let i = 0; i <= columns; i++, v++) {
    const x = (i / columns - 0.5) * TERRAIN.width, z = (j / rows - 0.5) * TERRAIN.depth;
    const h = groundHeight(x, z);
    positions[v * 3] = x; positions[v * 3 + 1] = h - 0.05; positions[v * 3 + 2] = z;
    const { slope, dx, dz } = slopeAt(x, z);
    const nl = Math.hypot(dx, 1, dz), shade = Math.max(0, (-dx * SUN[0] + SUN[1] - dz * SUN[2]) / nl);
    let color: Color, grass = 1, rock = 0, litter = 0;
    const creek = Math.abs(z - creekZ(x));
    if (creek < 4.4) {
      const bank = clamp01((creek - 2.2) / 2.2);
      color = mix(P.bank, P.meadow, bank);
      grass = bank; rock = (1 - bank) * 0.6;
    } else {
      // Grass that dries to straw in the open and on sunny slopes, greener in hollows; litter under the stands; rock on the steeps and high up.
      const dryness = smoothstep(0.35, 0.75, fbm(x * 0.035, z * 0.035, 7) + Math.min(0.2, slope * 0.1) + Math.max(0, dz) * 0.1);
      color = mix(mix(P.meadow, P.dry, dryness), P.straw, dryness * dryness * 0.3);
      const forest = forestDensity(x, z, slope);
      litter = clamp01(forest * 1.1 - 0.15);
      color = mix(color, P.forest, forest * 0.55);
      rock = clamp01((slope - 0.8) * 1.5) + clamp01((h - 44) / 16) * 0.6;
      color = mix(color, P.rock, (slope - 0.8) * 1.5);
      color = mix(color, P.high, (h - 44) / 16);
      grass = clamp01(1 - rock - litter * 0.6);
    }
    colors[v * 3] = color.r; colors[v * 3 + 1] = color.g; colors[v * 3 + 2] = color.b;
    // Baked hillshade, a little hollow darkening low on the valley floor.
    ground[v * 4] = grass; ground[v * 4 + 1] = clamp01(rock); ground[v * 4 + 2] = litter;
    ground[v * 4 + 3] = 0.6 + 0.5 * shade - Math.max(0, Math.min(0.08, (-8 - h) * 0.04));
    if (i < columns && j < rows) { const a = j * (columns + 1) + i; indices.push(a, a + columns + 1, a + 1, a + 1, a + columns + 1, a + columns + 2); }
  }
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("aGround", new Float32BufferAttribute(ground, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
