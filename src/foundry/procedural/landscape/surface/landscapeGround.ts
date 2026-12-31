import { Color } from "three";
import { TERRAIN } from "../../terrain/layout/layout";
import { SITE_MAP } from "../../terrain/terrain";
import type { CrownKind } from "./landscapeCrowns";
import type { Tree,Shrub } from "./landscapeVegetation";
import { smoothstep,SHADOW_STEP,LIGHT_AXES,LIVE_SHADOW } from "./landscapeTerrain";

// ─── Canopy map: shade under and beside every crown ──────────────────────────

export const CANOPY_TEXELS_PER_UNIT = 4;
/** How much of a crown's footprint each kind shades: dense fir most, open pine least. */
const CANOPY_DENSITY: Record<CrownKind, number> = { fir: 0.85, pine: 0.62, broadleaf: 0.72, shrub: 0.4 };
/** Crown radius at a fraction of the tree's height, for the shape of its cast shadow. */
function crownReach(kind: CrownKind, t: number) {
  if (kind === "fir") return t < 0.08 ? 0 : Math.max(0, 1 - (t - 0.08) / 0.95);
  return t < 0.3 ? 0 : Math.sqrt(Math.max(0, 1 - ((t - 0.66) / 0.38) ** 2));
}

/**
 * Two channels over the whole terrain, `CANOPY_TEXELS_PER_UNIT` texels a unit,
 * row-major with z rising down the rows: R is the soft occlusion under each
 * crown (litter and shade), G a baked cast shadow along the key light for the
 * ground beyond the live shadow map's reach.
 */
export interface GroundFootprint { readonly x: number; readonly z: number; readonly w: number; readonly d: number; readonly ry: number }
export function buildCanopyMap(trees: readonly Tree[], shrubs: readonly Shrub[], footprints: readonly GroundFootprint[] = []) {
  const s = CANOPY_TEXELS_PER_UNIT, s4 = s, width = TERRAIN.width * s, height = TERRAIN.depth * s;
  const occlusion = new Float32Array(width * height), shadow = new Float32Array(width * height);
  const stamp = (field: Float32Array, x: number, z: number, radius: number, strength: number, hardness: number) => {
    const cx = (x / TERRAIN.width + 0.5) * width, cz = (z / TERRAIN.depth + 0.5) * height, unit = 1 / (radius * s), r = radius * s * 1.5;
    for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(height - 1, Math.ceil(cz + r)); j++) {
      const dz = (j + 0.5 - cz) * unit;
      for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(width - 1, Math.ceil(cx + r)); i++) {
        const dx = (i + 0.5 - cx) * unit, d2 = dx * dx + dz * dz;
        if (d2 >= 2.25) continue;
        const v = strength * (1 - smoothstep(hardness, 1.5, Math.sqrt(d2))), k = j * width + i;
        field[k] = 1 - (1 - field[k]) * (1 - v);
      }
    }
  };
  const cast = (x: number, z: number, kind: CrownKind, radius: number, tall: number, strength: number) => {
    for (let t = 0.16; t <= 1.001; t += 0.14) {
      const reach = crownReach(kind, t) * radius;
      if (reach > 0.05) stamp(shadow, x + SHADOW_STEP[0] * tall * t, z + SHADOW_STEP[1] * tall * t, reach, strength, 0.55);
    }
  };
  for (const tree of trees) {
    stamp(occlusion, tree.x, tree.z, tree.radius * 1.15, CANOPY_DENSITY[tree.kind], 0.2);
    cast(tree.x, tree.z, tree.kind, tree.radius, tree.height, CANOPY_DENSITY[tree.kind]);
  }
  for (const shrub of shrubs) {
    stamp(occlusion, shrub.x, shrub.z, shrub.radius * 1.1, CANOPY_DENSITY.shrub, 0.3);
    cast(shrub.x, shrub.z, "shrub", shrub.radius, shrub.height, 0.5);
  }
  // Buildings darken the ground where their walls meet it: a soft skirt round each footprint (three's turn: local = R(−ry)·world).
  for (const { x, z, w, d, ry } of footprints) {
    const reach = 1.7, half = Math.hypot(w, d) / 2 + reach, c = Math.cos(ry), s = Math.sin(ry);
    const cx = (x / TERRAIN.width + 0.5) * width, cz = (z / TERRAIN.depth + 0.5) * height;
    for (let j = Math.max(0, Math.floor(cz - half * s4)); j <= Math.min(height - 1, Math.ceil(cz + half * s4)); j++) {
      for (let i = Math.max(0, Math.floor(cx - half * s4)); i <= Math.min(width - 1, Math.ceil(cx + half * s4)); i++) {
        const px = (i + 0.5) / width * TERRAIN.width - TERRAIN.width / 2 - x, pz = (j + 0.5) / height * TERRAIN.depth - TERRAIN.depth / 2 - z;
        const lx = px * c - pz * s, lz = px * s + pz * c;
        const out = Math.hypot(Math.max(0, Math.abs(lx) - w / 2), Math.max(0, Math.abs(lz) - d / 2));
        const v = 0.62 * (1 - smoothstep(0, reach, out)), k = j * width + i;
        if (v > 0) occlusion[k] = 1 - (1 - occlusion[k]) * (1 - v);
      }
    }
  }
  const data = new Uint8Array(width * height * 2);
  for (let k = 0; k < width * height; k++) { data[k * 2] = Math.round(occlusion[k] * 255); data[k * 2 + 1] = Math.round(shadow[k] * 255); }
  return { data, width, height };
}

// ─── Ground shader ───────────────────────────────────────────────────────────

/** A colour as a linear-space GLSL vec3 (the shader works in linear light). */
const lin = (hex: string) => { const c = new Color(hex); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; };
const f1 = (value: number) => value.toFixed(1);

/**
 * Fine ground detail laid over the terrain in the fragment shader, in world space so
 * it holds at any zoom. Natural ground: grass in drier and greener patches, forest
 * litter under the stands, rock with cracks. Over it, from the site map, the earth-
 * works: raw soil on the cut and fill banks with rills running down the slope, graded
 * gravel on the pads, gravel roads, and wheel tracks and stains where vehicles run.
 * Then the baked hillshade, the canopy map's litter shade and building skirts, and,
 * beyond the live shadow map, the trees' baked shadows.
 */
export const GROUND_GLSL = /* glsl */ `
uniform sampler2D amCanopy;
uniform sampler2D amSite;
varying vec4 vAmGround;
varying vec3 vAmWorld;
varying vec3 vAmNormalW;
float amHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float amNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(amHash(i), amHash(i + vec2(1.0, 0.0)), u.x), mix(amHash(i + vec2(0.0, 1.0)), amHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float amFbm(vec2 p) { return amNoise(p) * 0.5714 + amNoise(p * 2.03 + vec2(17.1, 9.7)) * 0.2857 + amNoise(p * 4.1 + vec2(3.3, 21.9)) * 0.1429; }
vec3 amGroundDetail(vec3 base, vec3 world, vec4 g) {
  vec2 w = world.xz;
  vec2 canopy = texture2D(amCanopy, w / vec2(${f1(TERRAIN.width)}, ${f1(TERRAIN.depth)}) + 0.5).rg;
  vec2 suv = (w - vec2(${f1(SITE_MAP.minX)}, ${f1(SITE_MAP.minZ)})) / vec2(${f1(SITE_MAP.width)}, ${f1(SITE_MAP.depth)});
  vec4 site = (suv.x > 0.0 && suv.y > 0.0 && suv.x < 1.0 && suv.y < 1.0) ? texture2D(amSite, suv) : vec4(0.0);
  float patches = amFbm(w * 0.06), clumps = amFbm(w * 0.29 + 11.0), fine = amNoise(w * 1.7 + 3.0), speck = amNoise(w * 4.6 + 7.0), grain = amNoise(w * 9.3 + 1.0);
  // Natural ground.
  float dry = smoothstep(0.34, 0.72, patches + (clumps - 0.5) * 0.5);
  vec3 grass = base * mix(vec3(0.93, 1.01, 0.88), vec3(1.1, 1.05, 0.9), dry);
  grass *= (0.86 + 0.28 * clumps) * (0.9 + 0.2 * fine) * (1.0 - 0.22 * smoothstep(0.7, 0.9, speck));
  vec3 litter = base * vec3(0.8, 0.74, 0.62) * (0.82 + 0.3 * fine) * (1.0 - 0.18 * smoothstep(0.6, 0.85, speck));
  float cracks = (1.0 - smoothstep(0.0, 0.035, abs(amNoise(w * 0.8 + 9.0) - 0.5))) + (1.0 - smoothstep(0.0, 0.03, abs(amNoise(w * 2.1) - 0.5))) * 0.6;
  vec3 rock = base * (0.8 + 0.4 * amFbm(w * 0.7 + 5.0)) * (0.92 + 0.16 * fine) * (1.0 - 0.3 * clamp(cracks, 0.0, 1.0));
  vec3 color = (grass * g.x + rock * g.y + litter * g.z) / max(1e-3, g.x + g.y + g.z);
  // Earthworks. Rills run straight down a bank: noise stretched along its fall.
  vec2 fall = normalize(vAmNormalW.xz + vec2(1e-4, 0.0));
  float rills = amNoise(vec2(dot(w, vec2(-fall.y, fall.x)) * 3.4, dot(w, fall) * 0.32));
  vec3 soil = mix(${lin("#8a6a4c")}, ${lin("#6f5a45")}, amFbm(w * 0.4 + 2.0)) * (0.8 + 0.34 * rills) * (0.9 + 0.2 * grain);
  soil = mix(soil, ${lin("#7c7a70")}, smoothstep(0.62, 0.82, amFbm(w * 0.5 + 6.0)) * 0.6);
  float banked = site.b * smoothstep(0.15, 0.55, site.b + (fine - 0.5) * 0.5);
  color = mix(color, soil, banked);
  vec3 yard = mix(${lin("#86816e")}, ${lin("#77735f")}, amFbm(w * 0.2 + 3.0)) * (0.9 + 0.2 * grain) * (1.0 + 0.1 * smoothstep(0.78, 0.95, speck) - 0.12 * (1.0 - smoothstep(0.05, 0.22, speck)));
  color = mix(color, yard, site.g);
  vec3 road = ${lin("#8e8878")} * (0.92 + 0.12 * amFbm(w * 0.5 + 8.0)) * (0.9 + 0.2 * grain);
  color = mix(color, road, site.r);
  // Wear: tracked and compacted gravel, and stains.
  color *= 1.0 - 0.3 * site.a * (0.75 + 0.25 * grain);
  color *= vAmGround.w;
  // Litter and shade under crowns, skirts of shade round buildings.
  color = mix(color, color * vec3(0.96, 0.86, 0.72), canopy.r * 0.5 * (1.0 - site.g)) * (1.0 - 0.45 * canopy.r);
  float u = abs(dot(world, vec3(${LIGHT_AXES.right.map(c => c.toFixed(5)).join(", ")}))), v = abs(dot(world, vec3(${LIGHT_AXES.up.map(c => c.toFixed(5)).join(", ")})));
  float live = (1.0 - smoothstep(${f1(LIVE_SHADOW.halfWidth - 10)}, ${f1(LIVE_SHADOW.halfWidth)}, u)) * (1.0 - smoothstep(${f1(LIVE_SHADOW.halfHeight - 10)}, ${f1(LIVE_SHADOW.halfHeight)}, v));
  return color * (1.0 - 0.45 * canopy.g * (1.0 - live));
}
`;
