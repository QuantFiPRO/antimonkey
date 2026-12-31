import { FrontSide, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Vector4 } from "three";

interface PrintUniforms {
  uHoverRect: { value: Vector4 }; uHoverAmount: { value: number };
  uPaperTone: { value: number }; uGutterSide: { value: number }; uLodBias: { value: number };
}
export interface PageBinding { node: Object3D; baselineY: number; materials: MeshStandardMaterial[]; uniforms: PrintUniforms }

/**
 * Printed-surface shading shared by the four page meshes. Page maps sample
 * mip level 0 at rest (a small negative bias against the 1.25x raster). The
 * stock is given what a print has and a raster lacks: fine fibre grain at
 * display resolution, a lamp's gentle falloff toward the outer edges, and the
 * soft occlusion of the binding. A hovered printed control answers in its ink
 * only (light type brightens on black stock, dark type deepens on white), so
 * the paper itself never changes and no rectangle ever appears.
 */
const PRINT_FRAGMENT = `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv, uLodBias );
  vec3 printColor = sampledDiffuseColor.rgb;
  float dark = step( 0.5, uPaperTone );
  float luminance = dot( printColor, vec3( 0.2126, 0.7152, 0.0722 ) );
  float ink = dark > 0.5 ? smoothstep( 0.02, 0.2, luminance ) : 1.0 - smoothstep( 0.18, 0.6, luminance );
  float inRect = step( uHoverRect.x, vMapUv.x ) * step( vMapUv.x, uHoverRect.x + uHoverRect.z ) * step( uHoverRect.y, vMapUv.y ) * step( vMapUv.y, uHoverRect.y + uHoverRect.w );
  float press = uHoverAmount * inRect * ink;
  printColor = dark > 0.5 ? mix( printColor, min( vec3( 1.0 ), printColor * 1.6 + 0.02 ), press ) : printColor * ( 1.0 - 0.5 * press );
  vec2 fibre = vMapUv * vec2( 880.0, 1232.0 );
  float grain = printNoise( fibre ) * 0.6 + printNoise( fibre * vec2( 0.37, 0.21 ) + 17.0 ) * 0.4;
  // Formation: the soft, cloudy density of a sheet, far coarser than its fibre.
  float formation = printNoise( vMapUv * vec2( 7.0, 9.8 ) + 3.0 ) * 0.65 + printNoise( vMapUv * vec2( 19.0, 26.6 ) + 11.0 ) * 0.35;
  float paper = 1.0 - ink;
  printColor += dark * paper * ( ( grain - 0.5 ) * 0.0026 + ( formation - 0.5 ) * 0.004 );
  printColor *= 1.0 + ( 1.0 - dark ) * paper * ( ( grain - 0.5 ) * 0.028 + ( formation - 0.5 ) * 0.016 );
  // Ink lies on the sheet unevenly: black lifts a little where the fibre shows
  // through, and white ink on black stock thins the same way. Never a flat fill.
  float density = ( grain - 0.5 ) + ( formation - 0.5 ) * 0.5;
  printColor += ( 1.0 - dark ) * ink * ( density * 0.006 + 0.0015 );
  printColor *= 1.0 + dark * ink * density * 0.06;
  float gutter = uGutterSide < 0.5 ? vMapUv.x : 1.0 - vMapUv.x;
  vec2 lamp = vec2( gutter - 0.18, vMapUv.y - 0.46 ) * vec2( 1.0, 0.72 );
  printColor *= 0.955 + 0.045 * exp( -dot( lamp, lamp ) * 2.2 );
  printColor *= 1.0 - 0.15 * ( 1.0 - smoothstep( 0.0, 0.045, gutter ) ) - 0.05 * ( 1.0 - smoothstep( 0.0, 0.16, gutter ) );
  sampledDiffuseColor.rgb = printColor;
  diffuseColor *= sampledDiffuseColor;
#endif`;
const PRINT_NOISE = `
float printHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float printNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p ); vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( printHash( i ), printHash( i + vec2( 1.0, 0.0 ) ), u.x ), mix( printHash( i + vec2( 0.0, 1.0 ) ), printHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}`;

export function required(root: Object3D, name: string): Object3D {
  const node = root.getObjectByName(name);
  if (!node) throw new Error(`Financial book asset is missing ${name}.`);
  return node;
}
export function bindPage(root: Object3D, name: string, gutterSide: 0 | 1): PageBinding {
  const node = required(root, name);
  const materials: MeshStandardMaterial[] = [];
  const uniforms: PrintUniforms = {
    uHoverRect: { value: new Vector4(-1, -1, 0, 0) }, uHoverAmount: { value: 0 },
    uPaperTone: { value: 0 }, uGutterSide: { value: gutterSide }, uLodBias: { value: -0.35 },
  };
  node.traverse(child => {
    if (!(child instanceof Mesh)) return;
    const wasArray = Array.isArray(child.material);
    const clones = (wasArray ? child.material as MeshStandardMaterial[] : [child.material]).map(material => {
      if (!(material instanceof MeshStandardMaterial)) throw new Error(`${name} needs a glTF PBR material.`);
      const own = material.clone();
      // Printed ink is matte. Cover/stack PBR is unaffected; only these cloned
      // print surfaces lose the broad specular sheen that washes out fine type.
      own.roughness = .98; own.metalness = 0; own.side = FrontSide;
      // Print is shown as printed: the renderer's filmic toe would crush the black
      // stock (and every dark photograph) to a flat zero, erasing paper and ink.
      own.toneMapped = false;
      if (own instanceof MeshPhysicalMaterial) own.specularIntensity = 0;
      own.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", `#include <common>\nuniform vec4 uHoverRect; uniform float uHoverAmount; uniform float uPaperTone; uniform float uGutterSide; uniform float uLodBias;${PRINT_NOISE}`)
          .replace("#include <map_fragment>", PRINT_FRAGMENT);
      };
      own.customProgramCacheKey = () => "financial-book-print-v8";
      materials.push(own); return own;
    });
    child.material = wasArray ? clones : clones[0];
    child.castShadow = true; child.receiveShadow = true;
    // Morphs may extend well beyond the undeformed page's bounding volume.
    child.frustumCulled = false;
  });
  if (!materials.length) throw new Error(`${name} has no page mesh.`);
  return { node, baselineY: node.position.y, materials, uniforms };
}
