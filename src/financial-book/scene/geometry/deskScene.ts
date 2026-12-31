import { CanvasTexture, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry } from "three";

/**
 * A dark, polished maple desk that fills the whole panel at any aspect: a
 * large plane whose wood is computed per fragment (no image asset), lit and
 * shadowed like the binder. Each glued board is cut from its own log: most are
 * flat-sawn, so growth rings open into irregular cathedral arches, and a few
 * are rift-sawn with straight, drifting lines. The finish is a hard clear coat:
 * under a fixed overhead camera its gloss is the reflection of a window, which
 * lies on the coat itself and so stays clean across the grain.
 */
const WOOD = /* glsl */ `
varying vec2 vDeskPosition;
float deskHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float deskNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(deskHash(i), deskHash(i + vec2(1.0, 0.0)), u.x), mix(deskHash(i + vec2(0.0, 1.0)), deskHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float deskFbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * deskNoise(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; } return v; }
float deskSheen;
/** rgb: linear albedo; a: roughness. Boards run left to right. */
vec4 deskWood(vec2 p) {
  const float board = 0.86;
  float row = (p.y + 0.31) / board;
  float strip = floor(row), within = fract(row);
  float seed = deskHash(vec2(strip, 3.7)), seed2 = deskHash(vec2(strip, 11.3)), seed3 = deskHash(vec2(strip, 29.1));
  float x = p.x + seed * 41.0;
  // Rings are the log's cylinders cut by the board's face: radius from a pith
  // beside the board, swept along the length by the log's taper. Flat-sawn
  // boards sit near the pith (arches); rift-sawn boards far from it (lines).
  float rift = step(0.74, seed2);
  float centre = (strip + 0.5) * board - 0.31;
  float pith = rift > 0.5 ? centre - 1.4 - 0.8 * seed3 : centre + (seed3 - 0.5) * 0.6;
  // The cut wanders toward and away from the pith, so arches open and close.
  float depth = (rift > 0.5 ? 0.3 : 0.05 + 0.16 * seed3) + (deskFbm(vec2(x * 0.09 + 3.0, seed2 * 5.0)) - 0.5) * 0.16;
  float across = p.y - pith;
  float taper = (0.008 + 0.018 * seed) * (seed2 < 0.37 ? -1.0 : 1.0);
  // Taper wanders too, so arches neither repeat nor line up from board to board.
  float sweep = x * taper + (deskFbm(vec2(x * 0.07, seed * 7.0)) - 0.5) * 0.5;
  float warp = (deskFbm(vec2(x * 0.16, p.y * 1.7 + seed * 5.0)) - 0.5) * 0.09 + (deskNoise(vec2(x * 0.7, p.y * 5.0)) - 0.5) * 0.012;
  float radius = sqrt(across * across + depth * depth) + sweep + warp;
  float rings = radius * (15.0 + 7.0 * seed3);
  float ring = fract(rings);
  // Ring width varies year to year; latewood is a narrow, darker band.
  float year = deskHash(vec2(floor(rings), strip));
  float bandWidth = 0.045 + 0.035 * year;
  float footprint = fwidth(rings), aa = max(0.002, footprint * 0.65);
  float lateWood = smoothstep(0.5 - bandWidth - aa, 0.5 - bandWidth + aa, ring)
    * (1.0 - smoothstep(0.5 + bandWidth - aa, 0.5 + bandWidth + aa, ring));
  // Unresolved rings converge to their average rather than shimmer on resize.
  lateWood = mix(lateWood, 2.0 * bandWidth, smoothstep(0.3, 0.8, footprint));
  // Pores and fibre run with the grain at two scales.
  float pores = deskNoise(vec2(x * 5.5, p.y * 150.0 + 17.0)) * 0.6 + deskNoise(vec2(x * 13.0, p.y * 330.0 + 3.0)) * 0.4;
  pores = mix(pores, 0.5, smoothstep(0.4, 1.2, fwidth(p.y) * 330.0));
  float fibre = deskNoise(vec2(x * 1.3 + seed * 9.0, p.y * 70.0));
  // Maple's small ray flecks across the grain.
  float fleck = smoothstep(0.88, 0.97, deskNoise(vec2(x * 24.0, p.y * 8.0 + seed * 5.0)));
  // Occasional long mineral streaks, as hard maple carries.
  float mineral = smoothstep(0.66, 0.82, deskFbm(vec2(x * 0.22 + seed3 * 3.0, p.y * 7.0 + seed * 13.0)));
  float mottle = deskFbm(vec2(x * 0.24, p.y * 0.9 + seed * 3.0));
  // Chatoyance: a soft, irregular shimmer, never a repeating wave.
  // Reuse the broad figure and fibre for a satin shimmer instead of another
  // full fractal evaluation on every desk fragment.
  deskSheen = smoothstep(0.26, 0.7, mottle * 0.65 + fibre * 0.35);
  vec3 base = mix(vec3(0.016, 0.0075, 0.0032), vec3(0.035, 0.017, 0.007), mottle);
  // Glued boards differ in tone, as boards from different trees do.
  vec3 colour = base * (0.84 + 0.28 * seed) * mix(vec3(1.0), vec3(1.05, 0.98, 0.94), seed3);
  colour *= 1.0 - 0.3 * lateWood;
  colour *= 0.93 + 0.14 * fibre;
  colour *= 0.96 + 0.06 * pores;
  colour *= 1.0 + 0.07 * fleck;
  colour *= 1.0 - 0.19 * mineral * (1.0 - rift);
  colour *= 0.93 + 0.13 * deskSheen;
  float seam = 1.0 - smoothstep(0.001, 0.004 + fwidth(row), min(within, 1.0 - within));
  colour *= 1.0 - 0.2 * seam;
  vec2 lamp = p / vec2(8.0, 5.4);
  colour *= 0.42 + 0.76 * exp(-dot(lamp, lamp) * 1.7);
  return vec4(colour, 0.14 + 0.018 * lateWood + 0.012 * pores);
}
/**
 * The clear coat's reflection: a soft-edged window with its glazing bars at
 * the upper left, and the room's faint glow. It belongs to the coat, so the
 * wood beneath only tempers it slightly at the board seams.
 */
vec3 deskReflection(vec2 p) {
  vec2 w = (p - vec2(-3.6, -2.5)) / vec2(2.9, 1.5);
  float edge = max(abs(w.x), abs(w.y));
  float window = 1.0 - smoothstep(0.55, 1.05, edge + (deskNoise(p * 3.0) - 0.5) * 0.06);
  float bars = 1.0 - 0.32 * (1.0 - smoothstep(0.0, 0.06, abs(w.x))) - 0.32 * (1.0 - smoothstep(0.0, 0.09, abs(w.y + 0.1)));
  vec2 v = p / vec2(10.0, 6.6);
  float room = 0.22 * exp(-dot(v, v) * 1.4);
  return vec3(0.025, 0.021, 0.016) * window * bars + vec3(0.0105, 0.0088, 0.007) * room * (0.85 + 0.15 * deskSheen);
}
`;

function contactShadow(blur: number, inset: number, opacity: number) {
  const canvas = document.createElement("canvas"); canvas.width = 256; canvas.height = 256;
  const context = canvas.getContext("2d");
  if (context) {
    // An alpha map reads the green channel: white is shadow, black is clear.
    context.fillStyle = "#000"; context.fillRect(0, 0, 256, 256);
    context.filter = `blur(${blur}px)`; context.fillStyle = "#fff";
    context.fillRect(inset, inset, 256 - inset * 2, 256 - inset * 2);
  }
  const texture = new CanvasTexture(canvas);
  const mesh = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: 0x000000, alphaMap: texture, transparent: true, opacity, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  return { mesh, texture, canvas, core: 256 - inset * 2 };
}

export function createDesk() {
  // Under a fixed overhead camera a clear coat's highlight is one even sheen; the gloss
  // instead comes from the reflected window, which lies on the coat above the wood.
  const material = new MeshPhysicalMaterial({ color: 0xffffff, roughness: .18, metalness: 0, specularIntensity: .18 });
  // Like the print, the wood is shown without the filmic toe, which crushes a dark
  // finish to one flat tone; its albedo is set for direct display instead.
  material.toneMapped = false;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vDeskPosition;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvDeskPosition = (modelMatrix * vec4(transformed, 1.0)).xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${WOOD}`)
      .replace("#include <color_fragment>", "#include <color_fragment>\nvec4 deskSurface = deskWood(vDeskPosition);\ndiffuseColor.rgb *= deskSurface.rgb;")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = deskSurface.a;")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += deskReflection(vDeskPosition);");
  };
  material.customProgramCacheKey = () => "financial-book-desk-maple-v10";
  const desk = new Mesh(new PlaneGeometry(48, 32), material);
  desk.name = "Desk_Maple"; desk.rotation.x = -Math.PI / 2; desk.position.y = -.003; desk.receiveShadow = true;

  // Two contact layers: a tight, dark line where the boards touch the wood and a
  // broad, faint occlusion around the binder.
  const tight = contactShadow(5, 30, .62), broad = contactShadow(26, 54, .3);
  tight.mesh.name = "Desk_Contact_Shadow"; tight.mesh.position.y = -.0022;
  broad.mesh.name = "Desk_Contact_Occlusion"; broad.mesh.position.y = -.0026;

  return {
    desk, contact: tight.mesh, occlusion: broad.mesh,
    /** Fit the contact shadows to the binder's footprint for its fold and slide. */
    fit(swing: number, slide: number) {
      const width = 5.74 + (2.965 - 5.74) * swing, depth = 3.96;
      const centre = 1.3575 * swing - 1.36 * slide;
      tight.mesh.scale.set((width + .02) * 256 / tight.core, (depth + .02) * 256 / tight.core, 1);
      broad.mesh.scale.set((width + .16) * 256 / broad.core, (depth + .16) * 256 / broad.core, 1);
      tight.mesh.position.x = centre; broad.mesh.position.x = centre;
    },
    dispose() {
      desk.geometry.dispose(); material.dispose();
      for (const layer of [tight, broad]) {
        layer.mesh.geometry.dispose(); (layer.mesh.material).dispose(); layer.texture.dispose();
        layer.canvas.width = 1; layer.canvas.height = 1;
      }
    },
  };
}
