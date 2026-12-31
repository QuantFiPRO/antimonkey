import { Color,LinearSRGBColorSpace,Material,Mesh,MeshStandardMaterial,Vector3,type Texture } from "three";
import { BRANCH_SNOW } from "../weather/blenderSeason";
import { type FoliageKind,ROAD_OFFSET } from "./blenderLighting";

const FOLIAGE_VERTEX_HEAD = /* glsl */ `
uniform vec3 foliageCrown;
uniform float foliageBend;
attribute float instanceForest;
varying vec2 vFoliage;
varying float vForest;
varying vec3 vFoliagePos;
varying float vFoliageUp;
`;
const FOLIAGE_FRAGMENT_HEAD = /* glsl */ `
uniform float foliageBend;
uniform float foliageKind;
uniform float foundryBranchSnow;
varying vec2 vFoliage;
varying float vForest;
varying vec3 vFoliagePos;
varying float vFoliageUp;
float amFrostHash( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
`;
/**
 * V16 winter: a light frosting on the outer, upward-facing needles of the crowns (more on the wide
 * lower tiers) and on shrubs, for the few days after a snowfall that the branches hold it
 * (blenderSeason.ts `branchSnow`). The branch tests a uniform only: at 0 the summer crown is unchanged.
 */
const FOLIAGE_FROST = /* glsl */ `
  if ( foundryBranchSnow > 0.001 && abs( foliageKind - 1.0 ) > 0.5 ) {
    float amGrain = amFrostHash( floor( vFoliagePos * 2.3 ) );
    float amTop = foliageKind < 0.5 ? smoothstep( 0.3, 0.95, vFoliage.y ) * ( 0.55 + 0.45 * ( 1.0 - vFoliage.x ) ) : 0.8;
    float amFrost = foundryBranchSnow * amTop * smoothstep( 0.35, 0.8, vFoliageUp * 0.7 + amGrain * 0.5 );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.84, 0.86, 0.90 ), clamp( amFrost, 0.0, 1.0 ) * 0.8 );
  }
`;
/**
 * Conifer crown shading. Leaves and impostor cards would otherwise shade by card
 * orientation and receive the full sky, which is why V12 forests read as flat, bright
 * cut-outs. Normals follow the crown (a cone around the trunk axis), so the sun-facing
 * side is lit and the far side falls into shade. The canopy's own sky occlusion and the
 * neighbouring trees' (per-instance stand density) scale indirect light; the stand density
 * also limits direct sun to the upper crown, which is what a forest's self-shadowing does.
 */
const FOLIAGE_LIGHT = /* glsl */ `
  if ( foliageKind < 1.5 ) {
    float crownSky = ( 0.30 + 0.70 * vFoliage.x ) * ( 0.55 + 0.45 * vFoliage.y );
    float standSky = mix( 0.78, 0.30, vForest );
    float sky = foliageKind < 0.5 ? crownSky * standSky : 0.18 * standSky;
    float sun = foliageKind < 0.5 ? mix( 1.0, smoothstep( 0.05, 0.9, vFoliage.x ), 0.8 * vForest ) * ( 0.62 + 0.38 * vFoliage.y ) : 0.35;
    reflectedLight.indirectDiffuse *= sky;
    reflectedLight.indirectSpecular *= sky;
    reflectedLight.directDiffuse *= sun;
    reflectedLight.directSpecular *= sun * 0.5;
  } else {
    reflectedLight.indirectDiffuse *= mix( 0.62, 0.38, vForest );
  }
`;
/** V17 foliage albedo multipliers (linear): conifer needles and shrubs; bark unchanged. */
export const FOLIAGE_ALBEDO: Readonly<Partial<Record<FoliageKind, readonly [number, number, number]>>> = { canopy: [1.5, 1.38, 1.05], shrub: [1.08, 1.04, .9] };
export interface FoliageUniforms { foliageCrown: { value: Vector3 }; foliageBend: { value: number }; foliageKind: { value: number } }
/** Clone-per-geometry so each variant can carry its own crown dimensions (shared program). */
export function foliageMaterial(source: MeshStandardMaterial, kind: FoliageKind, crown: { base: number; height: number; radius: number }): MeshStandardMaterial {
  const material = source.clone();
  // V17: needles lighter and warmer (deep green, not black-green, under the warm sun); scrub a touch warmer.
  const tint = FOLIAGE_ALBEDO[kind];
  if (tint) material.color.multiply(new Color().setRGB(tint[0], tint[1], tint[2], LinearSRGBColorSpace));
  const uniforms: FoliageUniforms = {
    foliageCrown: { value: new Vector3(crown.base, Math.max(crown.height, 0.01), Math.max(crown.radius, 0.01)) },
    foliageBend: { value: kind === "bark" ? 0 : 1 },
    foliageKind: { value: kind === "canopy" ? 0 : kind === "bark" ? 1 : 2 },
  };
  const frost = { foundryBranchSnow: BRANCH_SNOW };
  // Alpha-to-coverage softens alpha-tested needle edges with the existing MSAA buffer.
  if (material.alphaTest > 0) material.alphaToCoverage = true;
  material.userData.foliage = uniforms;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms, frost);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${FOLIAGE_VERTEX_HEAD}`)
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>
  if ( foliageBend > 0.5 ) {
    float amRadial = length( position.xz );
    objectNormal = normalize( vec3( position.x, amRadial * 0.55 + foliageCrown.z * 0.35, position.z ) );
  }
  vFoliageUp = objectNormal.y;
  vFoliagePos = position;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
  vFoliage.x = clamp( ( position.y - foliageCrown.x ) / foliageCrown.y, 0.0, 1.0 );
  vFoliage.y = clamp( length( position.xz ) / max( foliageCrown.z * ( 1.0 - 0.85 * vFoliage.x ), 0.05 ), 0.0, 1.0 );
  #ifdef USE_INSTANCING
    vForest = instanceForest;
  #else
    vForest = 0.5;
  #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${FOLIAGE_FRAGMENT_HEAD}`)
      // Crown normals must not flip on the back of a double-sided card.
      .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>
  if ( foliageBend > 0.5 ) normal = normalize( vNormal );`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${FOLIAGE_FROST}`)
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>\n${FOLIAGE_LIGHT}`);
  };
  material.customProgramCacheKey = () => `foundry-foliage-v16-${material.alphaTest > 0 ? "mask" : "opaque"}`;
  return material;
}

const ROAD_VERTEX_HEAD = /* glsl */ `varying vec2 vGroundAoUv;`;
const ROAD_FRAGMENT_HEAD = /* glsl */ `uniform sampler2D groundAoMap;\nvarying vec2 vGroundAoUv;`;
/** Planar-UV contract of the baked near-ground occlusion (bake_lighting_v13.py). */
export function groundOcclusionUv(x: number, z: number): [number, number] { return [(x + 184) / 344, (z + 168) / 288]; }
/** Roads have strip UVs; project the ground occlusion through world XZ instead. */
export function roadMaterial(source: MeshStandardMaterial, groundAo: Texture): MeshStandardMaterial {
  const material = source.clone();
  material.onBeforeCompile = shader => {
    shader.uniforms.groundAoMap = { value: groundAo };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${ROAD_VERTEX_HEAD}`)
      .replace("#include <worldpos_vertex>", `#include <worldpos_vertex>
  vec4 amGroundWorld = modelMatrix * vec4( transformed, 1.0 );
  vGroundAoUv = vec2( ( amGroundWorld.x + 184.0 ) / 344.0, ( amGroundWorld.z + 168.0 ) / 288.0 );`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${ROAD_FRAGMENT_HEAD}`)
      .replace("#include <aomap_fragment>", `#include <aomap_fragment>
  float amGroundAo = texture2D( groundAoMap, clamp( vGroundAoUv, 0.0, 1.0 ) ).r;
  reflectedLight.indirectDiffuse *= amGroundAo;
  reflectedLight.indirectSpecular *= amGroundAo;`);
  };
  material.customProgramCacheKey = () => "foundry-road-v13";
  biasOverlay(material, ROAD_OFFSET);
  return material;
}
export function biasOverlay(material: Material, { factor, units }: { factor: number; units: number }) {
  material.polygonOffset = true; material.polygonOffsetFactor = factor; material.polygonOffsetUnits = units;
}

/** Largest UV error (in UV units) of a mesh against the world-XZ near-ground contract. */
export function planarUvError(mesh: Mesh): number {
  const position = mesh.geometry.getAttribute("position"), uv = mesh.geometry.getAttribute("uv");
  if (!position || !uv) return 0;
  mesh.updateWorldMatrix(true, false);
  const world = new Vector3();
  let error = 0;
  for (let i = 0; i < position.count; i++) {
    world.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    const [u, v] = groundOcclusionUv(world.x, world.z);
    error = Math.max(error, Math.abs(uv.getX(i) - u), Math.abs(uv.getY(i) - v));
  }
  return error;
}
/**
 * The near-ground colour map and the baked occlusion share one planar contract in world XZ.
 * V13 exported the graded yard's UVs from the yard's own origin (-25, -48.5 m), so it painted
 * the ground and occlusion found 25 m east and 48.5 m south of where it lies: dark forest floor
 * in front of the red barns, and open-ground brightness inside building shadows. Lying 6 mm
 * above the correctly mapped terrain, the two layers traded pixels whenever the camera moved,
 * which is the white shimmer in the plant's shadows. Any planar-ground mesh off the contract is
 * re-mapped through world XZ (a private copy of the attribute if its geometry is shared).
 */
export function repairPlanarGroundUv(mesh: Mesh, shared = false): boolean {
  if (planarUvError(mesh) <= 2e-3) return false;
  const position = mesh.geometry.getAttribute("position"), source = mesh.geometry.getAttribute("uv");
  if (shared) mesh.geometry = mesh.geometry.clone();
  const uv = source.clone(), world = new Vector3();
  for (let i = 0; i < position.count; i++) {
    world.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
    const [u, v] = groundOcclusionUv(world.x, world.z);
    uv.setXY(i, u, v);
  }
  mesh.geometry.setAttribute("uv", uv);
  return true;
}
