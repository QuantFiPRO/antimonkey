import { Material, type MeshStandardMaterial, type Texture, type WebGLProgramParametersWithUniforms } from "three";
import { TRACK_SCALE, neutralSnowTrackTexture, siteSnowTrackTexture } from "./blenderSnowTracks";

/**
 * Seasonal snow on the ground, from the playback date. Thompson Falls sits at ~2,400 ft in a
 * Montana valley: the first dustings come and go through November, cover usually lies from
 * early December through February, then melts out patchily through March, sunny south-facing
 * and driven ground first, shaded, north-facing and higher ground (the forest floor, the
 * ridges) last, with the final traces into early April. The cover follows that usual season
 * (not observed weather), with a small deterministic year-to-year shift so no two winters of
 * the timeline are identical. Nothing is random per frame: the same date gives the same snow.
 *
 * Two values drive the shader: `snowCover` for open, sunny ground and `snowShade` for ground
 * that holds snow longer (always >= the open cover). The shader blends them per fragment by
 * shade (baked occlusion), north-facing slope and elevation.
 *
 * Open ground holds it: the terrain fully, the driven yard and the exposed bank partly, roads
 * (plowed, packed, with wheel ruts from blenderSnowTracks.ts), the distant forested ridges as a
 * lightening between the trees, whiter higher up. Outside the season nothing changes: summer
 * renders exactly as before.
 *
 * V16 (two full winters now, 2024–25 and 2025–26):
 * - late-October dustings touch only shaded, north-facing and higher ground (the ridges);
 * - November's dustings are heavier, so the cover visibly builds before the lasting snow;
 * - in deep winter the forest floor and the ground by the walls hold snow under the canopy and eaves;
 * - conifer crowns and shrubs carry a light frosting for a few days after each snowfall;
 * - roofs follow the buildings: the heated process buildings' galvanized roofs stay bare, while the
 *   unheated storage sheds (painted roofs) and the red barns hold a thinner, faster-melting cover.
 */
export const SNOW_SEASON = {
  /** Late-October dustings on shaded and higher ground only (the ridges and north slopes). */
  early: { from: [10, 20], every: 6, count: 2, peak: [.14, .24], rise: 1.5, hold: .5, melt: 4 },
  /** First transient dustings: each falls over ~2 days and melts off sunny ground in ~3 (shade ~6). */
  dustings: { from: [11, 2], every: 8, count: 3, peak: [.24, .4], rise: 2, hold: .5, melt: 3, shadeMelt: 6 },
  /** Lasting cover builds from mid-November and is complete by early December. */
  buildFrom: [11, 17], full: [12, 4],
  /** Open ground melts from late February, gone by about the end of March. */
  meltFrom: [2, 24], gone: [3, 30],
  /** Shaded and north-facing ground starts later and keeps the last traces into mid-April. */
  shadeMeltFrom: [3, 8], shadeGone: [4, 16],
  /** One spring squall (mid to late March) re-whitens the melting ground for a few days. */
  squall: { from: [3, 14], span: 16, peak: [.24, .34], rise: 2, hold: .5, melt: 2.5, shadeMelt: 5 },
  /** Each winter's dates shift by up to this many days (deterministic from the winter's year). */
  jitterDays: 4,
  /** Fresh snow loads the conifer crowns for a few days after each snowfall in the lasting season. */
  branches: { every: 7, peak: [.45, .7], rise: .5, hold: .4, melt: 2.6, dusting: .5 },
} as const;
const DAY = 86_400_000;
type MonthDay = readonly [number, number];
/** The July-to-June snow year a date falls in, by the calendar year of its July. */
const snowYear = (at: number) => { const date = new Date(at); return date.getUTCMonth() >= 6 ? date.getUTCFullYear() : date.getUTCFullYear() - 1; };
/** Day of the snow year: 0 on July 1 (so one winter is one continuous span). */
const snowYearDay = (at: number, year: number) => (at - Date.UTC(year, 6, 1)) / DAY;
const seasonDay = ([month, day]: MonthDay, year: number) => (Date.UTC(month >= 7 ? year : year + 1, month - 1, day) - Date.UTC(year, 6, 1)) / DAY;
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
/** Deterministic 0..1 per winter and salt (integer hash: identical in every JS engine). */
function winterHash(year: number, salt: number): number {
  let h = Math.imul(year ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(salt + 0x632be5ab, 0xc2b2ae35);
  h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
const jitter = (year: number, salt: number) => (winterHash(year, salt) * 2 - 1) * SNOW_SEASON.jitterDays;
/** A transient snowfall: rises over `rise` days, holds, then melts off over `melt` days. */
const event = (day: number, start: number, peak: number, rise: number, hold: number, melt: number) =>
  peak * smooth((day - start) / rise) * (1 - smooth((day - start - rise - hold) / melt));
type Exposure = "open" | "shade";
function seasonCover(at: number, exposure: Exposure): number {
  const year = snowYear(at), day = snowYearDay(at, year), S = SNOW_SEASON;
  const lead = jitter(year, 1), late = jitter(year, 2);
  const buildFrom = seasonDay(S.buildFrom, year) + lead, full = seasonDay(S.full, year) + lead * .6;
  const [meltFrom, gone] = exposure === "open"
    ? [seasonDay(S.meltFrom, year) + late, seasonDay(S.gone, year) + late * .75]
    : [seasonDay(S.shadeMeltFrom, year) + late, seasonDay(S.shadeGone, year) + late * .75];
  let cover = Math.min(smooth((day - buildFrom) / (full - buildFrom)), 1 - smooth((day - meltFrom) / (gone - meltFrom)));
  const dust = S.dustings, dustFrom = seasonDay(dust.from, year);
  for (let k = 0; k < dust.count; k++) {
    const start = dustFrom + k * dust.every + winterHash(year, 10 + k) * 5;
    const peak = dust.peak[0] + (dust.peak[1] - dust.peak[0]) * winterHash(year, 20 + k);
    cover = Math.max(cover, event(day, start, peak, dust.rise, dust.hold, exposure === "open" ? dust.melt : dust.shadeMelt));
  }
  const squall = S.squall, squallStart = seasonDay(squall.from, year) + winterHash(year, 30) * squall.span;
  const squallPeak = squall.peak[0] + (squall.peak[1] - squall.peak[0]) * winterHash(year, 31);
  cover = Math.max(cover, event(day, squallStart, squallPeak, squall.rise, squall.hold, exposure === "open" ? squall.melt : squall.shadeMelt));
  if (exposure === "shade") {
    const early = S.early, earlyFrom = seasonDay(early.from, year);
    for (let k = 0; k < early.count; k++) {
      const start = earlyFrom + k * early.every + winterHash(year, 40 + k) * 4;
      cover = Math.max(cover, event(day, start, early.peak[0] + (early.peak[1] - early.peak[0]) * winterHash(year, 50 + k), early.rise, early.hold, early.melt));
    }
  }
  return cover;
}
/**
 * 0 .. ~0.7 frosting on conifer crowns and shrubs: each snowfall in the lasting season loads the
 * branches, which shed it over a few days; the November dustings and the March squall load them
 * lightly. Deterministic per winter, like the ground cover.
 */
export function branchSnow(at: number): number {
  const year = snowYear(at), day = snowYearDay(at, year), S = SNOW_SEASON, B = S.branches, lead = jitter(year, 1);
  const from = seasonDay(S.buildFrom, year) + lead, to = seasonDay(S.meltFrom, year) + jitter(year, 2);
  let load = 0;
  for (let start = from, k = 0; start < to; start += B.every + (winterHash(year, 60 + k) - .5) * 4, k++) {
    load = Math.max(load, event(day, start, B.peak[0] + (B.peak[1] - B.peak[0]) * winterHash(year, 70 + k), B.rise, B.hold, B.melt));
  }
  // The transient falls (November dustings, the March squall) load them lightly, only while they last.
  load = Math.max(load, B.dusting * transientCover(year, day));
  return Math.min(1, load);
}
/** Open-ground cover from the transient snowfalls alone (dustings and the spring squall). */
function transientCover(year: number, day: number): number {
  const S = SNOW_SEASON, dust = S.dustings, dustFrom = seasonDay(dust.from, year);
  let cover = 0;
  for (let k = 0; k < dust.count; k++) {
    const start = dustFrom + k * dust.every + winterHash(year, 10 + k) * 5;
    cover = Math.max(cover, event(day, start, dust.peak[0] + (dust.peak[1] - dust.peak[0]) * winterHash(year, 20 + k), dust.rise, dust.hold, dust.melt));
  }
  const squall = S.squall, squallStart = seasonDay(squall.from, year) + winterHash(year, 30) * squall.span;
  return Math.max(cover, event(day, squallStart, squall.peak[0] + (squall.peak[1] - squall.peak[0]) * winterHash(year, 31), squall.rise, squall.hold, squall.melt));
}
/** 0 (bare) .. 1 (full winter cover) on open, sunny ground for a playback date. */
export function snowCover(at: number): number { return seasonCover(at, "open"); }
/** 0 .. 1 cover on shaded, north-facing or higher ground: never less than `snowCover`, lingering weeks longer. */
export function snowShade(at: number): number { return Math.max(seasonCover(at, "open"), seasonCover(at, "shade")); }

/** How much of the season each ground surface holds (material name, or mesh name for the yard).
 * The driven yard and the roads hold less than open terrain; on top of that the track mask
 * clears their lanes (blenderSnowTracks.ts), so a road is a packed strip with ruts, not bare. */
export type SnowKind = "ground" | "ridge" | "roof";
export const SNOW_SURFACES: Readonly<Record<string, { scale: number; kind: SnowKind }>> = {
  Terrain_VertexColor_PBR: { scale: 1, kind: "ground" },
  Legacy_IndustrialYard_Graded: { scale: .7, kind: "ground" },
  CutBank_Rock: { scale: .55, kind: "ground" },
  V10_PBR_WornGravelRoad: { scale: .5, kind: "ground" },
  V7_Baked_DistantForestGround: { scale: .42, kind: "ridge" },
  // V16 roofs: unheated storage sheds (painted roofs) and the red barns. The heated process
  // buildings' galvanized roofs (PBR_Weathered_GalvanizedRoof) and the expansion hall stay bare.
  V7_QA_PaintedDeepGreenRoof: { scale: .8, kind: "roof" },
  V11_PBR_PaleCreamRoof: { scale: .8, kind: "roof" },
  V11_PBR_FadedBrickRoof: { scale: .8, kind: "roof" },
};
/** One shared value for every snow-capable material: the open-ground cover (`snowCover`). */
export const SNOW = { value: 0 };
/** The lingering cover on shaded / north-facing / higher ground (`snowShade`, >= SNOW). */
export const SNOW_SHADE = { value: 0 };
/** Frosting on conifer crowns and shrubs (`branchSnow`), read by the foliage material (blenderLook.ts). */
export const BRANCH_SNOW = { value: 0 };
/** The plowed-lane / rut / berm mask (blenderSnowTracks.ts). Starts as one neutral texel; the
 * site's tracks are built once, when the first ground material gains snow. */
export const SNOW_TRACKS: { value: Texture } = { value: neutralSnowTrackTexture() };
let tracksInstalled = false;
/** Sets both season values for a playback date (the scene calls this once per hour of history). */
export function applySnowSeason(at: number): void {
  SNOW.value = snowCover(at);
  SNOW_SHADE.value = snowShade(at);
  BRANCH_SNOW.value = branchSnow(at);
}
const SNOW_VERTEX_HEAD = /* glsl */ `varying vec3 vAmSnowWorld;
varying float vAmSnowUp;
varying float vAmSnowNorth;`;
const SNOW_FRAGMENT_HEAD = /* glsl */ `uniform float foundrySnow;
uniform float foundrySnowShade;
uniform float foundrySnowScale;
uniform sampler2D foundrySnowTracks;
varying vec3 vAmSnowWorld;
varying float vAmSnowUp;
varying float vAmSnowNorth;
float amSnowHash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float amSnowNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( amSnowHash( i ), amSnowHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( amSnowHash( i + vec2( 0.0, 1.0 ) ), amSnowHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}`;
/** Cover rises through a two-octave noise field, so the season arrives in drifts and patches,
 * holds on flat ground, thins on slopes and under heavy occlusion (trees, eaves). Shaded,
 * north-facing and higher ground follows the lingering season; sunny south-facing slopes lose
 * their snow first. On ground surfaces the track mask clears the driven lanes (wet, darker
 * gravel, darker ruts) and banks a slightly brighter berm along their edges. The branch tests
 * uniforms only, so it is uniform control flow (safe for the mipmapped mask) and, with both
 * season values at 0, the shader output is exactly the summer material. */
function snowFragment(kind: SnowKind) {
  if (kind === "roof") return /* glsl */ `
  if ( foundrySnow * foundrySnowScale > 0.001 ) {
    // Unheated roofs: the open-ground season, a little later to build and quicker to melt, on the
    // gently pitched faces only (steep faces and trim shed it), broken into drifts.
    float amSeason = pow( foundrySnow, 1.4 );
    float amCover = amSeason * foundrySnowScale;
    float amBreak = amSnowNoise( vAmSnowWorld.xz * 0.21 ) * 0.7 + amSnowNoise( vAmSnowWorld.xz * 0.9 ) * 0.3;
    float amPitch = smoothstep( 0.72, 0.93, vAmSnowUp );
    float amMask = smoothstep( 1.0 - amCover, 1.0 - amCover + 0.22, amBreak * 0.75 + amPitch * 0.25 ) * amPitch;
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.84, 0.86, 0.90 ), amMask * 0.9 );
  }`;
  return /* glsl */ `
  if ( max( foundrySnow, foundrySnowShade ) * foundrySnowScale > 0.001 ) {
    float amSouth = smoothstep( 0.05, 0.35, -vAmSnowNorth );
    float amShade = max( smoothstep( 0.05, 0.35, vAmSnowNorth ), smoothstep( 20.0, 160.0, vAmSnowWorld.y ) );
    ${kind === "ground" ? `#ifdef USE_AOMAP
    float amAo = texture2D( aoMap, vAoMapUv ).r;
    amShade = max( amShade, 1.0 - smoothstep( 0.4, 0.75, amAo ) );
    #endif` : `amShade = max( amShade, 0.85 );`}
    float amSeason = mix( foundrySnow, max( foundrySnow, foundrySnowShade ), amShade ) * ( 1.0 - 0.4 * amSouth * ( 1.0 - foundrySnow ) );
    float amCover = amSeason * foundrySnowScale${kind === "ridge" ? " * mix( 0.75, 1.3, smoothstep( 60.0, 380.0, vAmSnowWorld.y ) )" : ""};
    float amBreak = amSnowNoise( vAmSnowWorld.xz * 0.09 ) * 0.62 + amSnowNoise( vAmSnowWorld.xz * 0.47 ) * 0.38;
    float amFlat = smoothstep( 0.55, 0.9, vAmSnowUp );
    float amMask = smoothstep( 1.0 - amCover, 1.0 - amCover + 0.24, amBreak * 0.82 + amFlat * 0.18 ) * amFlat;
    ${kind === "ground" ? `#ifdef USE_AOMAP
    // Under the canopy and beside the walls less snow lies, but in deep winter it still covers.
    amMask *= mix( smoothstep( 0.22, 0.62, amAo ), 1.0, 0.55 * foundrySnow );
    #endif
    vec2 amTrackUv = vec2( ( vAmSnowWorld.x + 184.0 ) / 344.0, ( vAmSnowWorld.z + 168.0 ) / 288.0 );
    float amTrack = texture2D( foundrySnowTracks, clamp( amTrackUv, 0.0, 1.0 ) ).r * ${TRACK_SCALE.toFixed(2)};
    amTrack = mix( 1.0, amTrack, step( abs( amTrackUv.x - 0.5 ), 0.5 ) * step( abs( amTrackUv.y - 0.5 ), 0.5 ) );
    float amLane = 1.0 - smoothstep( 0.5, 0.98, amTrack );
    float amRut = 1.0 - smoothstep( 0.14, 0.42, amTrack );
    float amBerm = smoothstep( 1.0, 1.18, amTrack );
    amMask = clamp( amMask * min( amTrack, 1.0 ) * ( 1.0 + 0.35 * amBerm ) + amBerm * 0.25 * amCover * amFlat, 0.0, 1.0 );
    diffuseColor.rgb *= 1.0 - min( amSeason, 1.0 ) * ( 0.14 * amLane + 0.12 * amRut );
    diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.80, 0.82, 0.86 ), vec3( 0.86, 0.88, 0.91 ), amBerm ), amMask * 0.94 );` : `diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.64, 0.67, 0.72 ), amMask * mix( 0.5, 0.68, smoothstep( 60.0, 380.0, vAmSnowWorld.y ) ) );`}
  }`;
}
/** Adds the cover to a ground material's shader, after any program edit it already carries. */
export function withSnow(material: MeshStandardMaterial, scale: number, kind: SnowKind): MeshStandardMaterial {
  const previous = material.onBeforeCompile;
  // The default key is the source of `onBeforeCompile` itself: capture it before the wrapper
  // replaces it, or two differently edited materials would share one program.
  const previousSource = previous.toString();
  const previousKey = material.customProgramCacheKey === Material.prototype.customProgramCacheKey ? () => previousSource : material.customProgramCacheKey.bind(material);
  if (kind === "ground" && !tracksInstalled) { tracksInstalled = true; SNOW_TRACKS.value = siteSnowTrackTexture(); }
  const uniforms = { foundrySnow: SNOW, foundrySnowShade: SNOW_SHADE, foundrySnowScale: { value: scale }, foundrySnowTracks: SNOW_TRACKS };
  material.userData.foundrySnow = uniforms;
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    previous.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${SNOW_VERTEX_HEAD}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
  vAmSnowWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
  vec3 amSnowNormal = normalize( mat3( modelMatrix ) * objectNormal );
  vAmSnowUp = amSnowNormal.y;
  vAmSnowNorth = -amSnowNormal.z;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${SNOW_FRAGMENT_HEAD}`)
      .replace("#include <color_fragment>", `#include <color_fragment>${snowFragment(kind)}`);
  };
  material.customProgramCacheKey = () => `${previousKey()}|foundry-snow-${kind}`;
  return material;
}
