import {
Box3,
Color,
DoubleSide,
Material,
Mesh,
MeshBasicMaterial,
MeshStandardMaterial,
NotEqualStencilFunc,
Object3D,
PlaneGeometry,
Quaternion,
ReplaceStencilOp,
ShadowMaterial,
Vector3,
} from "three";
import { blobTexture } from "../../../procedural/scene/render/sceneKit";
import {
blenderGroundHeight,
DECK_STACK_X,
DECK_STACKS,
emptyBlenderPose,
type ActorRig,
type BlenderActor,
type BlenderActorPose,
} from "../motion/blenderActivity";
import { deckStacks,dressSuit,dressSuv,dressVan } from "./blenderActorDress";
import { sunDirection } from "../../world/environment/light/blenderLook";

/** Library root names (Blender-authored, references/thompson-falls/blender-v13/ACTORS.md). */
export const ACTOR_ROOTS: Readonly<Record<ActorRig, readonly string[]>> = {
  sedan: ["Actor_CarSedan"], suv: ["Actor_CarPickup"], pickup: ["Actor_CarPickup"], semi: ["Actor_SemiTractor", "Actor_SemiTrailer"],
  forklift: ["Actor_Forklift"], loader: ["Actor_WheelLoader"], excavator: ["Actor_Excavator"], worker: ["Actor_Worker"],
};
const nameOf = (object: Object3D) => (typeof object.userData.name === "string" ? object.userData.name : object.name);
export function findNode(root: Object3D, name: string): Object3D | null {
  let found: Object3D | null = null;
  root.traverse(object => { if (!found && nameOf(object) === name) found = object; });
  return found;
}
export interface Part { node: Object3D; rest: Quaternion; restPosition: Vector3; radius: number; front: boolean }
export interface ContactShadow { mesh: Mesh; offset: Vector3; groundOffset: number }
/** One rig root's sun shadow: its meshes flattened onto the local ground plane (see actorSunShadowMaterial). */
export interface SunShadow { root: Object3D; material: ShadowMaterial; uniforms: SunShadowUniforms; meshes: Mesh[] }
export interface ActorRigInstance {
  actor: BlenderActor; roots: Object3D[]; pose: BlenderActorPose;
  wheels: Part[]; trailerWheels: Part[]; parts: Map<string, Part>; shadows: ContactShadow[]; sunShadows: SunShadow[]; cargo: { bags: Object3D | null; ingots: Object3D | null };
  /** V17 deck stacks on a flatbed trailer, one per DECK_STACKS entry (empty for other rigs and the van). */
  deck: { bags: Object3D[]; ingots: Object3D[] };
  /** V17 dry-van box (the site semi's shipment trips), or null. */
  van: Object3D | null;
  /** Materials this rig owns beyond its recolours (disposed with it). */
  owned: Material[];
}
const SHADOW_GEOMETRY = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
let shadowMaterial: MeshBasicMaterial | null = null;
function contactShadowMaterial() {
  // Contact occlusion only (the sun shadow is drawn separately): the soft blob is a canvas
  // texture; without a DOM (Node tests) the material is still valid.
  shadowMaterial ??= new MeshBasicMaterial({ color: "#000000", map: typeof document === "undefined" ? null : blobTexture(), transparent: true, opacity: ACTOR_SHADOW.contact, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: ACTOR_SHADOW.biasUnits });
  return shadowMaterial;
}

/**
 * Actors cast the V11 sun's shadow. Each mesh is drawn a second time, flattened along the sun
 * direction onto the ground plane under its rig, so a semi, a forklift's raised mast or a
 * walking worker throws the same long north-west shadow as the buildings beside it. The
 * static sun shadow map is sampled at the flattened point: ground already in a building's
 * shadow is left alone. The stencil buffer admits one shadow fragment per pixel, so parts that
 * overlap (wheels and body, tractor and trailer) never darken twice.
 */
/** `biasUnits`: constant depth bias (no slope factor, which would darken the feet of what casts). */
export const ACTOR_SHADOW = { opacity: .45, contact: .32, lift: .03, biasUnits: -12 } as const;
export interface SunShadowUniforms { groundPoint: { value: Vector3 }; groundNormal: { value: Vector3 }; sunToward: { value: Vector3 } }
export function actorSunShadowMaterial(): ShadowMaterial {
  // Double-sided: flattening reverses the winding of every face turned away from the sun.
  const material = new ShadowMaterial({ color: 0x000000, opacity: ACTOR_SHADOW.opacity, depthWrite: false, side: DoubleSide });
  material.name = "Foundry_ActorSunShadow";
  // In front of terrain, yard and roads (which carry their own, smaller bias); the 3 cm lift does the rest.
  material.polygonOffset = true; material.polygonOffsetFactor = 0; material.polygonOffsetUnits = ACTOR_SHADOW.biasUnits;
  material.stencilWrite = true; material.stencilRef = 1; material.stencilFunc = NotEqualStencilFunc; material.stencilZPass = ReplaceStencilOp;
  const uniforms: SunShadowUniforms = { groundPoint: { value: new Vector3() }, groundNormal: { value: new Vector3(0, 1, 0) }, sunToward: { value: sunDirection() } };
  material.userData.sunShadow = uniforms;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform vec3 groundPoint;\nuniform vec3 groundNormal;\nuniform vec3 sunToward;")
      // Shadow-map lookups use the ground's normal at the flattened point.
      .replace("#include <defaultnormal_vertex>", "#include <defaultnormal_vertex>\n\ttransformedNormal = normalize( ( viewMatrix * vec4( groundNormal, 0.0 ) ).xyz );")
      .replace("#include <project_vertex>", `vec4 amWorld = modelMatrix * vec4( transformed, 1.0 );
	float amAbove = max( dot( amWorld.xyz - groundPoint, groundNormal ), 0.0 );
	amWorld.xyz -= sunToward * ( amAbove / max( dot( sunToward, groundNormal ), 0.05 ) );
	vec4 mvPosition = viewMatrix * amWorld;
	gl_Position = projectionMatrix * mvPosition;`)
      .replace("#include <worldpos_vertex>", "vec4 worldPosition = amWorld;");
    // ShadowMaterial draws where the surface IS shadowed; an actor shadow belongs where it is lit.
    shader.fragmentShader = shader.fragmentShader.replace("opacity * ( 1.0 - getShadowMask() )", "opacity * getShadowMask()");
  };
  material.customProgramCacheKey = () => "foundry-actor-sun-shadow-v14";
  return material;
}
/** Shadow copies of every mesh under a root, parented to their source so they follow its rig. */
export function sunShadow(root: Object3D): SunShadow {
  const material = actorSunShadowMaterial(), sources: Mesh[] = [], meshes: Mesh[] = [];
  root.traverse(object => { if (object instanceof Mesh && !object.userData.foundrySunShadow) sources.push(object); });
  for (const source of sources) {
    const shadow = new Mesh(source.geometry, material);
    shadow.name = `${source.name}_SunShadow`;
    shadow.userData.foundrySunShadow = true;
    shadow.castShadow = false; shadow.receiveShadow = true; shadow.frustumCulled = false; shadow.renderOrder = 2;
    shadow.raycast = () => undefined;
    source.add(shadow); meshes.push(shadow);
  }
  return { root, material, uniforms: material.userData.sunShadow as SunShadowUniforms, meshes };
}
const _a = new Vector3();
/** The ground plane under a point: height and slope from the exported terrain grid. */
export function placeSunShadow(shadow: SunShadow, x: number, y: number, z: number) {
  const step = .75, dx = blenderGroundHeight(x + step, z) - blenderGroundHeight(x - step, z), dz = blenderGroundHeight(x, z + step) - blenderGroundHeight(x, z - step);
  shadow.uniforms.groundPoint.value.set(x, y + ACTOR_SHADOW.lift, z);
  shadow.uniforms.groundNormal.value.copy(_a.set(-dx / (2 * step), 1, -dz / (2 * step)).normalize());
}
function part(node: Object3D, front = false): Part {
  const box = new Box3().setFromObject(node, true), size = box.getSize(new Vector3());
  // setFromObject is world-space; wheels are axis-aligned at rest in the library frame.
  return { node, rest: node.quaternion.clone(), restPosition: node.position.clone(), radius: Math.max(.15, Math.max(size.y, size.z) / 2), front };
}
/** Soft contact shadow under the body's real footprint (the trailer's root is its kingpin,
 * 1.22 m up at the front, so the footprint centre is offset from the root). */
function contactShadow(root: Object3D): ContactShadow {
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root, true), size = box.getSize(new Vector3()), center = box.getCenter(new Vector3());
  const mesh = new Mesh(SHADOW_GEOMETRY, contactShadowMaterial());
  mesh.scale.set(size.x * 1.2 + .4, 1, size.z * 1.08 + .4);
  mesh.renderOrder = 1; mesh.raycast = () => undefined;
  return { mesh, offset: new Vector3(center.x, 0, center.z), groundOffset: box.min.y };
}

/** Clone a rig from the library and record its animated parts (shared geometry/materials). */
export function buildActorRig(library: Object3D, actor: BlenderActor): ActorRigInstance | null {
  const roots: Object3D[] = [];
  for (const name of ACTOR_ROOTS[actor.rig]) {
    const source = findNode(library, name);
    if (!source) return null;
    const clone = source.clone(true);
    clone.position.set(0, 0, 0); clone.quaternion.identity(); clone.scale.set(1, 1, 1);
    clone.updateMatrixWorld(true);
    roots.push(clone);
  }
  // V17 visit vehicles: the library pickup closed over its bed into a full-size SUV, black and chrome-free.
  if (actor.rig === "suv") dressSuv(roots[0]);
  // V17 product shipment: a closed dry-van box on the flatbed.
  const van = actor.vanBody && roots[1] ? dressVan(roots[1]) : null;
  // V17 flatbed deck stacks: clones of the forklift's own loads, before shadows are made for the rig.
  const deck = { bags: [] as Object3D[], ingots: [] as Object3D[] };
  if (actor.rig === "semi" && roots[1]) {
    deck.bags = deckStacks(roots[1], findNode(library, "Actor_Forklift_Load"), DECK_STACKS, DECK_STACK_X, "Actor_SemiTrailer_DeckBags");
    deck.ingots = deckStacks(roots[1], findNode(library, "Actor_Forklift_LoadIngots"), DECK_STACKS, DECK_STACK_X, "Actor_SemiTrailer_DeckIngots");
  }
  // Recolours: vehicle paint, and a visitor's clothing (jacket over the hi-vis vest and its stripes).
  const recolour = new Map<string, Color>();
  if (actor.paint) recolour.set("Actor_Paint", new Color(actor.paint));
  if (actor.rig === "suv") recolour.set("Actor_Chrome", new Color("#1a1b1d")).set("Actor_RimSteel", new Color("#2c2e32")).set("Actor_Glass", new Color("#101316"));
  if (actor.outfit) {
    const { jacket, trousers, shirt, hat, shoes } = actor.outfit;
    recolour.set("Actor_HiVis", new Color(jacket)).set("Actor_Reflective", new Color(jacket)).set("Actor_Trousers", new Color(trousers));
    if (shirt) recolour.set("Actor_Shirt", new Color(shirt));
    if (hat) recolour.set("Actor_HardHat", new Color(hat));
    if (shoes) recolour.set("Actor_Boot", new Color(shoes));
  }
  const paints = new Map<Material, Material>();
  for (const root of roots) root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    object.castShadow = false; object.receiveShadow = true; object.raycast = () => undefined;
    if (!recolour.size) return;
    const swap = (material: Material) => {
      const colour = material instanceof MeshStandardMaterial ? recolour.get(material.name) : undefined;
      if (!colour) return material;
      let clone = paints.get(material);
      if (!clone) { clone = material.clone(); (clone as MeshStandardMaterial).color.copy(colour); clone.userData.foundryRecolour = true; paints.set(material, clone); }
      return clone;
    };
    object.material = Array.isArray(object.material) ? object.material.map(swap) : swap(object.material);
  });
  // Black SUV paint reads as a deep gloss, not flat plastic.
  if (actor.rig === "suv") for (const [source, clone] of paints) if (source.name === "Actor_Paint" && clone instanceof MeshStandardMaterial) { clone.roughness = .26; clone.metalness = .45; }
  // V17 visitors: dark suits with a white shirt front and tie, hair instead of a hard hat.
  const owned = actor.outfit?.tie ? dressSuit(roots[0], actor.outfit.tie) : [];
  const wheels: Part[] = [], trailerWheels: Part[] = [], parts = new Map<string, Part>();
  // GLTFLoader turns a multi-material node into a Group whose child meshes reuse the name; the
  // pivot is the node itself (visited first, pre-order), never a child inside an already-rigged part.
  const rigged = new Set<Object3D>();
  const insideRigged = (object: Object3D) => { for (let p = object.parent; p; p = p.parent) if (rigged.has(p)) return true; return false; };
  roots.forEach((root, i) => root.traverse(object => {
    const name = nameOf(object);
    if (object === root || insideRigged(object)) return;
    if (/^Actor_[A-Za-z]+_Wheel_[A-Z0-9]+$/.test(name)) {
      rigged.add(object);
      (i === 0 ? wheels : trailerWheels).push(part(object, /_Wheel_F[LR]$/.test(name)));
    } else if (/^Actor_[A-Za-z]+_(Mast|MastInner|Carriage|Load|LoadIngots|Front|Arm|Bucket|House|Boom|Stick|Torso|LegL|LegR|ArmL|ArmR)$/.test(name)) {
      const key = name.replace(/^Actor_[A-Za-z]+_/, "");
      if (!parts.has(key)) parts.set(key, part(object));
    }
  }));
  const trailer = roots[1];
  const cargo = { bags: trailer ? findNode(trailer, "Actor_SemiTrailer_Cargo") : null, ingots: trailer ? findNode(trailer, "Actor_SemiTrailer_CargoIngots") : null };
  const shadows = actor.rig === "worker" ? [] : roots.map(contactShadow);
  const sunShadows = roots.map(sunShadow);
  for (const root of roots) root.visible = false;
  return { actor, roots, pose: emptyBlenderPose(), wheels, trailerWheels, parts, shadows, sunShadows, cargo, deck, van, owned };
}
