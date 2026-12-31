import {
AgXToneMapping,
Box3,
Color,
DataTexture,
DataUtils,
DirectionalLight,
EquirectangularReflectionMapping,
FogExp2,
HalfFloatType,
LinearFilter,
LinearSRGBColorSpace,
Matrix4,
PMREMGenerator,
RGBAFormat,
SRGBColorSpace,
Vector3,
type Scene,
type WebGLRenderer,
} from "three";
import manifest from "../../../../assets/thompson-falls-v13.manifest.json";

/**
 * V13 look: the authored V11 Blender light, reproduced with physically matched real-time
 * terms instead of V12's front-lit studio rig.
 *
 * V12 lit the reconstruction with a sun placed beside the camera (no visible shadows), an
 * ambient light, a 1.35 hemisphere light and a RoomEnvironment studio map at the same time,
 * then ACES-tonemapped it. Every surface received roughly as much unoccluded fill as sun,
 * and the forest read as bright, saturated cut-outs. V11 rendered with AgX, a 2.0 W/m² sun
 * from the south-south-east and a Nishita sky at 0.35 whose light the valley walls and
 * forest occlude. V13 uses those exact sun values, AgX, a light probe Cycles-rendered at the
 * facility from the same V11 world (sky already occluded by the valley), ground occlusion
 * baked from the same scene, and an explicit canopy model for foliage. No grading filter.
 */
export const LOOK = {
  toneMapping: AgXToneMapping,
  /** Blender view exposure 0 -> scene-linear multiplier 1. */
  exposure: 2 ** manifest.lighting.exposure,
  /** Aerial perspective (exp²), late-afternoon valley air (V17): ~21 % in-scatter at 1.5 km, where V13's
   * clear noon air (0.00024) gave ~12 %; the plant itself, ~430 m from the opening view, stays clear. */
  fogDensity: 0.00032,
  shadowMapSize: 4096,
  /** World-space box the static sun shadow covers: legacy plant, expansion and pad. */
  shadowBounds: new Box3(new Vector3(-175, -8, -125), new Vector3(95, 40, 75)),
} as const;
export type FoliageKind = "canopy" | "bark" | "shrub";
export const FOLIAGE_MATERIALS: Readonly<Record<string, FoliageKind>> = {
  V8_OriginalConifer_Impostor_MASK: "canopy", V7_Original_NeedleSpray_Alpha: "canopy", PBR_ConiferBark: "bark",
  V11_Shrub_DarkConifer: "shrub", V11_Shrub_Sage: "shrub", V11_Shrub_DryRusset: "shrub",
};
export const ROAD_MATERIALS = new Set(["V10_PBR_WornGravelRoad"]);
export const GROUND_MATERIAL = "Terrain_VertexColor_PBR";
export const WATER_MATERIAL = "Basin_Water";
export const WATER_REFLECTION = 0.28;
/** Materials sharing the near-ground planar UV (and so the baked occlusion texture). */
export const PLANAR_GROUND_MATERIALS = new Set([GROUND_MATERIAL, "CutBank_Rock"]);
/**
 * Surfaces exported on top of the terrain, each with the depth bias that keeps it in front.
 * The graded yard is a copy of the terrain 6 mm above it (same material), the exposed cut bank
 * sits 18 mm above it and every road 20-30 mm above terrain or yard. With the 2.5 m near plane
 * one depth step is ~4.5 mm at the plant, so these lifts already separate the layers; a small
 * constant bias (units only) adds margin at the far end of the zoom and at steep stations.
 * No slope factor: at the ~10 degree grazing view one pixel row of ground spans ~0.9 m of
 * depth, so a slope-scaled bias would let the ground overdraw the feet of everything on it.
 * Roads carry more than the yard they cross.
 */
export const GROUND_OVERLAYS: Readonly<Record<string, { factor: number; units: number }>> = {
  Legacy_IndustrialYard_Graded: { factor: 0, units: -4 },
  Terrain_Cutbank_ExposedRock: { factor: 0, units: -4 },
};
export const ROAD_OFFSET = { factor: 0, units: -8 } as const;

export function sunDirection(): Vector3 { return new Vector3(...manifest.lighting.sun.towardGltf).normalize(); }
/**
 * V17 late-afternoon balance, matched to the owner's aerial of the site (warm low light, golden-tan
 * field, tan dirt, teal-sage cladding, deep conifers): the V11 world is a clear-noon Nishita sky with a
 * white sun, which read cool and flat (blue-grey dirt, mint walls, pinkish field). Same sun direction
 * and baked shadows; only the light's spectrum and the key-to-fill ratio change, as they do through an
 * afternoon. No display-space grade:
 * - sun ~4900 K (linear sRGB, luminance 0.90 of white) at 2.35 W/m²: 5 % more luminance than V11's
 *   white 2.0, so the key stands out a little more against the fill;
 * - sky fill: the baked probe's colour warmed toward afternoon skylight (less blue: turbid valley air
 *   lit by a low sun), at 0.9 of its noon intensity;
 * - haze: the horizon sky's display colour mixed with a sunlit dust tone (the aerial's golden haze
 *   over the far forest).
 */
export const LIGHT_BALANCE = {
  sunColor: [1, .88, .74],
  sunStrength: 2.35,
  skyTint: [1, .95, .84],
  skyIntensity: .9,
  /** sRGB display colour of the sunlit haze, and its share of the fog colour. */
  haze: { color: [.86, .78, .63], mix: .42 },
} as const;
export const SUN = {
  strength: LIGHT_BALANCE.sunStrength,
  color: new Color().setRGB(...(manifest.lighting.sun.color as [number, number, number]), LinearSRGBColorSpace).multiply(new Color().setRGB(...LIGHT_BALANCE.sunColor, LinearSRGBColorSpace)),
};
/** A baked equirect (probe or sky) under the afternoon sky tint. */
export function afternoonSky(map: { width: number; height: number; data: readonly number[] }): { width: number; height: number; data: number[] } {
  const tint = LIGHT_BALANCE.skyTint;
  return { width: map.width, height: map.height, data: map.data.map((value, i) => value * tint[i % 3]) };
}

/** Exported equirect (Three.js equirectUv convention, row 0 straight down) -> half-float texture
 * (always linearly filterable in WebGL2, unlike 32-bit float without an extension). */
export function equirectTexture(map: { width: number; height: number; data: readonly number[] }): DataTexture {
  if (map.data.length !== map.width * map.height * 3) throw new Error("Foundry light probe has the wrong size");
  const rgba = new Uint16Array(map.width * map.height * 4), one = DataUtils.toHalfFloat(1);
  for (let i = 0, j = 0; i < map.data.length; i += 3, j += 4) {
    rgba[j] = DataUtils.toHalfFloat(map.data[i]); rgba[j + 1] = DataUtils.toHalfFloat(map.data[i + 1]); rgba[j + 2] = DataUtils.toHalfFloat(map.data[i + 2]); rgba[j + 3] = one;
  }
  const texture = new DataTexture(rgba, map.width, map.height, RGBAFormat, HalfFloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.colorSpace = LinearSRGBColorSpace;
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

/** Mean radiance of a band of equirect rows (row 0 = nadir). */
export function bandRadiance(map: { width: number; height: number; data: readonly number[] }, fromRow: number, toRow: number): [number, number, number] {
  const sum: [number, number, number] = [0, 0, 0];
  let count = 0;
  for (let row = fromRow; row < toRow; row++) for (let column = 0; column < map.width; column++) {
    const i = (row * map.width + column) * 3;
    sum[0] += map.data[i]; sum[1] += map.data[i + 1]; sum[2] += map.data[i + 2]; count++;
  }
  return sum.map(value => value / Math.max(1, count)) as [number, number, number];
}

/** three.js applies fog after tone mapping, in display space (the fog uniform is converted to the
 * output colour space), so the haze colour is the AgX display value of the horizon sky. */
export function agxDisplay([r, g, b]: readonly number[], exposure = 1): [number, number, number] {
  const m = (a: readonly number[], v: readonly number[]) => [0, 1, 2].map(i => a[i] * v[0] + a[i + 3] * v[1] + a[i + 6] * v[2]);
  let c = m([0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956], [r * exposure, g * exposure, b * exposure]);
  c = m([0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859], c);
  c = c.map(v => Math.min(1, Math.max(0, (Math.log2(Math.max(v, 1e-10)) + 12.47393) / 16.499999)));
  c = c.map(x => { const x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; });
  c = m([1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405], c);
  c = c.map(v => Math.pow(Math.max(0, v), 2.2));
  c = m([1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187], c).map(v => Math.min(1, Math.max(0, v)));
  return c.map(v => v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055) as [number, number, number];
}
export function horizonFogColor(): Color {
  const sky = afternoonSky(manifest.lighting.sky), mid = sky.height / 2;
  // The sky just above the horizon, i.e. what the air between the camera and the far ridges scatters,
  // mixed with the sunlit haze tone (V17).
  const display = agxDisplay(bandRadiance(sky, mid, mid + 2), LOOK.exposure * 0.8), { color, mix } = LIGHT_BALANCE.haze;
  const [r, g, b] = display.map((value, i) => value + (color[i] - value) * mix);
  return new Color().setRGB(r, g, b, SRGBColorSpace);
}

/** Probe IBL + sky background. Returns a disposer; nothing here depends on the camera. */
export function installEnvironment(gl: WebGLRenderer, scene: Scene): () => void {
  const probe = equirectTexture(afternoonSky(manifest.lighting.probe)), sky = equirectTexture(afternoonSky(manifest.lighting.sky));
  const generator = new PMREMGenerator(gl);
  const target = generator.fromEquirectangular(probe);
  scene.environment = target.texture;
  scene.environmentIntensity = LIGHT_BALANCE.skyIntensity;
  scene.background = sky;
  scene.backgroundIntensity = 1;
  scene.fog = new FogExp2(horizonFogColor(), LOOK.fogDensity);
  return () => {
    if (scene.environment === target.texture) scene.environment = null;
    if (scene.background === sky) scene.background = null;
    scene.fog = null;
    target.dispose(); generator.dispose(); probe.dispose(); sky.dispose();
  };
}

/** Fit the orthographic sun-shadow camera to the facility box in light space. */
export function fitSunShadow(light: DirectionalLight, bounds: Box3 = LOOK.shadowBounds, mapSize = LOOK.shadowMapSize) {
  const toward = sunDirection(), center = bounds.getCenter(new Vector3());
  light.target.position.copy(center);
  light.position.copy(center).addScaledVector(toward, 600);
  light.target.updateMatrixWorld(); light.updateMatrixWorld();
  const view = new Matrix4().lookAt(light.position, center, new Vector3(0, 1, 0)).setPosition(light.position).invert();
  const box = new Box3();
  for (const x of [bounds.min.x, bounds.max.x]) for (const y of [bounds.min.y, bounds.max.y]) for (const z of [bounds.min.z, bounds.max.z]) box.expandByPoint(new Vector3(x, y, z).applyMatrix4(view));
  const camera = light.shadow.camera;
  camera.left = box.min.x; camera.right = box.max.x; camera.bottom = box.min.y; camera.top = box.max.y;
  camera.near = Math.max(1, -box.max.z - 20); camera.far = -box.min.z + 20;
  camera.updateProjectionMatrix();
  light.shadow.mapSize.set(mapSize, mapSize);
  light.shadow.bias = -0.00025;
  light.shadow.normalBias = 0.04;
  light.shadow.radius = 2;
  light.shadow.autoUpdate = false;
  light.shadow.needsUpdate = true;
  return { texelMetres: Math.max(box.max.x - box.min.x, box.max.y - box.min.y) / mapSize };
}
