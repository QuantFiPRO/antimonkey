import {
CanvasTexture,
CylinderGeometry,
IcosahedronGeometry,
MeshBasicMaterial,
MeshStandardMaterial,
PlaneGeometry,
SphereGeometry,
BufferGeometry,
Float32BufferAttribute,
type Material,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Finish,Shape } from "../../plant/plant";

/** One geometry per primitive and one material per finish, shared by the whole scene. */
let kit: { geometry: Record<Shape, BufferGeometry>; material: Record<Finish, Material> } | null = null;
/**
 * A soft, square-ish ambient-occlusion blob: the contact shadow under a building
 * or a vehicle, feathered on every side so nothing sits on a hard-edged dark box.
 */
let blob: CanvasTexture | null = null;
export function blobTexture() {
  if (blob) return blob;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d");
  if (context) {
    // Two feathered passes: a broad falloff and a tighter core where the walls meet the ground.
    for (const [inset, alpha, blur] of [[18, 0.5, 14], [28, 0.42, 6]] as const) {
      context.filter = `blur(${blur}px)`;
      context.fillStyle = `rgba(0, 0, 0, ${alpha})`;
      context.fillRect(inset, inset, 128 - 2 * inset, 128 - 2 * inset);
    }
  }
  blob = new CanvasTexture(canvas);
  return blob;
}
/** A unit square lying on the ground, facing up. */
function groundQuad() {
  const plane = new PlaneGeometry(1, 1);
  plane.rotateX(-Math.PI / 2);
  return plane;
}
/** A flat-shaded solid from a vertex list and faces wound outward. */
function solid(vertices: readonly (readonly number[])[], faces: readonly (readonly number[])[]) {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(faces.flatMap(face => face.flatMap(i => vertices[i])), 3));
  g.computeVertexNormals();
  return g;
}
/** A gable roof: ridge along local X at the top, pitches falling to ±Z. */
const gabledRoof = () => solid([[-.5, -.5, -.5], [.5, -.5, -.5], [-.5, .5, 0], [.5, .5, 0], [-.5, -.5, .5], [.5, -.5, .5]],
  [[0, 2, 1], [1, 2, 3], [2, 4, 3], [3, 4, 5], [0, 4, 2], [1, 3, 5], [0, 1, 4], [1, 5, 4]]);
/** A mono-pitch roof: high along its north (−Z) edge, falling to the south. */
const monoRoof = () => solid([[-.5, -.5, -.5], [.5, -.5, -.5], [-.5, .5, -.5], [.5, .5, -.5], [-.5, -.5, .5], [.5, -.5, .5]],
  [[2, 4, 3], [3, 4, 5], [0, 2, 1], [1, 2, 3], [0, 4, 2], [1, 3, 5], [0, 1, 4], [1, 5, 4]]);
/** A filled bulk bag: soft vertical edges, sides bellied a little, the top puffed round its spout. */
function bulkBag() {
  const g = new RoundedBoxGeometry(1, 1, 1, 3, 0.16), p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), belly = 1 + 0.07 * (1 - (2 * y) ** 2);
    p.setXYZ(i, x * belly, y + (y > 0.2 ? 0.09 * Math.max(0, 1 - 2.2 * (x * x + z * z)) : 0), z * belly);
  }
  g.computeVertexNormals();
  return g;
}
/** A tank's domed head: a hemisphere from y = 0 to 1, radius ½. */
function dome() {
  const g = new SphereGeometry(0.5, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  g.scale(1, 2, 1);
  return g;
}

/** Value noise in GLSL, shared by the materials that weather in world space. */
export const NOISE_GLSL = /* glsl */ `
float amHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float amNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(amHash(i), amHash(i + vec2(1.0, 0.0)), u.x), mix(amHash(i + vec2(0.0, 1.0)), amHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float amFbm(vec2 p) { return amNoise(p) * 0.5714 + amNoise(p * 2.03 + vec2(17.1, 9.7)) * 0.2857 + amNoise(p * 4.1 + vec2(3.3, 21.9)) * 0.1429; }
`;
/** World position, world-up of the normal, and the instance's own axes, for every kit material. */
const KIT_VERTEX_HEAD = /* glsl */ `
varying vec3 vAmWorld;
varying float vAmUp;
varying float vAmRib;
varying float vAmFall;
varying vec3 vAmRibAxis;
varying float vAmSeed;
`;
const KIT_VERTEX_BODY = /* glsl */ `
#ifdef USE_INSTANCING
  mat4 amInstance = instanceMatrix;
#else
  mat4 amInstance = mat4(1.0);
#endif
  vec4 amWorld4 = modelMatrix * amInstance * vec4(transformed, 1.0);
  vAmWorld = amWorld4.xyz;
  vAmUp = normalize(mat3(modelMatrix) * mat3(amInstance) * objectNormal).y;
  vec3 amAxis = normalize((modelMatrix * amInstance * vec4(1.0, 0.0, 0.0, 0.0)).xyz);
  vAmRib = dot(amWorld4.xyz, amAxis);
  vAmFall = position.z;
  vAmRibAxis = normalize((viewMatrix * vec4(amAxis, 0.0)).xyz);
  vAmSeed = fract(sin(dot(amInstance[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
`;
/**
 * Corrugated sheet. The ribs repeat along each sheet's own X axis (down the pitch of a
 * gable or mono roof) and are drawn by bending the normal, so they catch the sun from
 * the north-west; where they would be finer than a pixel they fade to their average
 * instead of shimmering. Sheets differ a little in tone, a few have rusted, streaks
 * run towards the eaves and grime gathers there.
 */
const ROOF_FRAGMENT_COLOR = /* glsl */ `
  float amPanel = floor(vAmRib / 0.92);
  float amTint = amHash(vec2(amPanel, vAmSeed * 91.0));
  diffuseColor.rgb *= 0.9 + 0.17 * amTint;
  float amRust = smoothstep(0.88, 0.98, amTint) * (0.5 + 0.5 * amNoise(vAmWorld.xz * 0.9));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.43, 0.27, 0.17), amRust * 0.6);
  float amStreak = amNoise(vec2(vAmRib * 3.1, vAmFall * 2.2 + vAmSeed * 13.0));
  diffuseColor.rgb *= 1.0 - 0.12 * smoothstep(0.55, 0.92, amStreak) * smoothstep(0.05, 0.45, abs(vAmFall));
  diffuseColor.rgb *= 1.0 - 0.13 * smoothstep(0.32, 0.5, abs(vAmFall));
  diffuseColor.rgb *= 0.93 + 0.13 * amFbm(vAmWorld.xz * 0.18 + vAmSeed * 7.0);
`;
const ROOF_FRAGMENT_NORMAL = /* glsl */ `
  float amPitch = 0.46;
  float amAA = 1.0 - smoothstep(0.35, 0.8, fwidth(vAmRib) / amPitch);
  float amWave = sin(vAmRib * 6.2831853 / amPitch);
  normal = normalize(normal + vAmRibAxis * (cos(vAmRib * 6.2831853 / amPitch) * 0.55 * amAA));
  diffuseColor.rgb *= 1.0 - 0.09 * amAA * smoothstep(0.2, 1.0, -amWave) - 0.04 * (1.0 - amAA);
`;
/** Concrete, block, earth and painted steel seen from above: broad mottling, fine grain, stains on whatever faces up. */
const MATTE_FRAGMENT_COLOR = /* glsl */ `
  float amB = amFbm(vAmWorld.xz * 0.32 + vAmWorld.y * 0.1);
  float amF = amNoise(vAmWorld.xz * 2.7 + vAmSeed * 5.0);
  diffuseColor.rgb *= 0.9 + 0.16 * amB + 0.07 * (amF - 0.5);
  float amStain = smoothstep(0.6, 0.8, amFbm(vAmWorld.xz * 0.11 + 4.0)) * smoothstep(0.5, 0.9, vAmUp);
  diffuseColor.rgb *= 1.0 - 0.17 * amStain;
`;
const METAL_FRAGMENT_COLOR = /* glsl */ `
  diffuseColor.rgb *= 0.94 + 0.1 * amFbm(vAmWorld.xz * 0.6 + vAmSeed * 3.0);
`;
const METAL_FRAGMENT_ROUGHNESS = /* glsl */ `
  roughnessFactor = clamp(roughnessFactor + 0.14 * (amFbm(vAmWorld.xz * 0.8 + 2.0) - 0.5), 0.12, 1.0);
`;
const ROOF_FRAGMENT_ROUGHNESS = /* glsl */ `
  roughnessFactor = clamp(roughnessFactor + 0.28 * amRust + 0.12 * (amFbm(vAmWorld.xz * 0.5) - 0.5), 0.15, 1.0);
`;
/** Patch a standard material with the kit's world-space weathering. */
function weathered(material: MeshStandardMaterial, key: string, color: string, roughness = "", normal = "") {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${KIT_VERTEX_HEAD}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${KIT_VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${KIT_VERTEX_HEAD}\n${NOISE_GLSL}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${color}`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\n${roughness}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${normal}`);
  };
  material.customProgramCacheKey = () => `foundry-${key}`;
  return material;
}
export function sceneKit() {
  kit ??= {
    geometry: {
      // Softly rounded edges catch the light, so buildings and equipment read as
      // modelled objects rather than raw blocks. The radius is a share of each
      // instance's own size, which keeps thin members crisp and big pads soft.
      box: new RoundedBoxGeometry(1, 1, 1, 2, 0.07),
      gable: gabledRoof(),
      wedge: monoRoof(),
      cylinder: new CylinderGeometry(0.5, 0.5, 1, 32),
      octagon: new CylinderGeometry(0.5, 0.5, 1, 8),
      rock: new IcosahedronGeometry(0.5, 2),
      // Stockpiles: a low heap with a rounded crown, not a pyramid.
      cone: new CylinderGeometry(0.08, 0.5, 1, 24, 3),
      shadow: groundQuad(),
      bag: bulkBag(),
      dome: dome(),
    },
    material: {
      matte: weathered(new MeshStandardMaterial({ roughness: 0.86, metalness: 0.02, envMapIntensity: 0.6 }), "matte", MATTE_FRAGMENT_COLOR),
      metal: weathered(new MeshStandardMaterial({ roughness: 0.42, metalness: 0.34, envMapIntensity: 0.95 }), "metal", METAL_FRAGMENT_COLOR, METAL_FRAGMENT_ROUGHNESS),
      roof: weathered(new MeshStandardMaterial({ roughness: 0.46, metalness: 0.48, envMapIntensity: 1 }), "roof", ROOF_FRAGMENT_COLOR, ROOF_FRAGMENT_ROUGHNESS, ROOF_FRAGMENT_NORMAL),
      shade: new MeshBasicMaterial({ color: "#000000", map: blobTexture(), transparent: true, opacity: 0.8, depthWrite: false }),
    },
  };
  return kit;
}
