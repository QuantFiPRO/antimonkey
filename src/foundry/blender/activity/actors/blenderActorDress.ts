import { BoxGeometry, Box3, Matrix4, Mesh, MeshStandardMaterial, Object3D, Vector3, type BufferGeometry, type Material } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * V17 additions to the Blender actor library rigs (the library itself is unchanged). Each piece is
 * fitted to a library part and drawn with the library's own materials where one exists, so recolours,
 * shadows and the rig's transforms apply to it exactly as to the authored meshes:
 * - the DoD visit's SUVs: the library pickup closed over its bed to the cab roof (a full-size
 *   Suburban/Tahoe body is a closed pickup: same 5.9 m length, ~1.95 m height, 3.55 m wheelbase);
 * - the visitors' suits: sleeves in the jacket colour, a white shirt front and dark tie, hair in
 *   place of the hard hat;
 * - a closed dry-van box on the library flatbed for the product shipment.
 */
const slab = (width: number, height: number, depth: number, x: number, y: number, z: number) => new BoxGeometry(width, height, depth).translate(x, y, z);
const merged = (parts: BufferGeometry[]) => { const geometry = mergeGeometries(parts, false); for (const part of parts) part.dispose(); return geometry; };
const nameOf = (object: Object3D) => (typeof object.userData.name === "string" ? object.userData.name : object.name);
function materialNamed(root: Object3D, name: string): Material | null {
  let found: Material | null = null;
  root.traverse(object => {
    if (found || !(object instanceof Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) if (material.name === name) { found = material; break; }
  });
  return found;
}
function part(name: string, geometry: BufferGeometry, material: Material): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.name = name; mesh.userData.name = name; mesh.userData.foundryDress = true;
  mesh.castShadow = false; mesh.receiveShadow = true; mesh.raycast = () => undefined;
  return mesh;
}

// ---- SUV: the pickup's bed closed to the cab roof ----
/** Pickup library frame (+Z forward): bed tailgate z -2.92, cab back wall z -0.56, roof 1.95, paint half-width 1.0;
 * the closed body starts above the rear wheels (tops at 0.82 m) so the bed sides keep their arches. */
export const SUV_REAR_BODY = { rear: -2.95, front: -.49, sill: .86, belt: 1.36, roof: 1.94, half: 1.015 } as const;
let suvGeometry: { body: BufferGeometry; glass: BufferGeometry; lamps: BufferGeometry } | null = null;
function suvParts() {
  if (suvGeometry) return suvGeometry;
  const { rear, front, sill, belt, roof, half } = SUV_REAR_BODY, length = front - rear, mid = (front + rear) / 2;
  const house = half - .07, glassHigh = roof - .08;
  suvGeometry = {
    // Lower body to the belt line, the roof panel, and the C/D pillars standing proud of the glass.
    body: merged([
      slab(half * 2, belt - sill, length, 0, (belt + sill) / 2, mid),
      slab(house * 2 - .04, roof - glassHigh, length + .06, 0, (roof + glassHigh) / 2, mid + .03),
      ...[-1, 1].flatMap(side => [
        slab(.035, glassHigh - belt, .2, side * (house + .005), (glassHigh + belt) / 2, rear + .2),
        slab(.035, glassHigh - belt, .14, side * (house + .005), (glassHigh + belt) / 2, -1.68),
      ]),
      slab(house * 2, .07, .03, 0, glassHigh - .02, rear + .025),
    ]),
    // Tinted rear-quarter and tailgate glass, a little inboard of the body side (a tumblehome).
    glass: slab(house * 2, glassHigh - belt, length - .12, 0, (glassHigh + belt) / 2, mid - .02),
    lamps: merged([-1, 1].map(side => slab(.13, .42, .03, side * (half - .08), 1.12, rear - .01))),
  };
  return suvGeometry;
}
/** Close a cloned library pickup into a full-size SUV body (before recolouring, so the paint swap applies). */
export function dressSuv(root: Object3D): boolean {
  const paint = materialNamed(root, "Actor_Paint"), glass = materialNamed(root, "Actor_Glass"), lamp = materialNamed(root, "Actor_TailLamp");
  const body = root.children.find(child => nameOf(child) === "Actor_CarPickup_Body");
  if (!paint || !glass || !lamp || !body) return false;
  const parts = suvParts();
  body.add(part("Actor_CarSuv_RearBody", parts.body, paint), part("Actor_CarSuv_RearGlass", parts.glass, glass), part("Actor_CarSuv_TailLamps", parts.lamps, lamp));
  return true;
}

// ---- Visitors: dark suits, no PPE ----
/** Where the hair sits on the library worker's head (head: y 1.50-1.75, z -0.09-0.09). */
export const HAIR_BOX = new Box3(new Vector3(-.078, 1.695, -.1), new Vector3(.078, 1.785, .075));
let shirtGeometry: { shirt: BufferGeometry; tie: BufferGeometry } | null = null;
/** Shirt front (a narrow white V of the open jacket) and tie, on the torso's front face (z 0.12). */
function shirtParts() {
  shirtGeometry ??= {
    shirt: merged([slab(.07, .1, .012, 0, 1.43, .124), slab(.04, .08, .012, 0, 1.345, .124)]),
    tie: merged([slab(.024, .2, .01, 0, 1.38, .132), slab(.034, .025, .01, 0, 1.468, .132)]),
  };
  return shirtGeometry;
}
/**
 * Dress a recoloured library worker as a visitor in a dark suit: the hard hat's mesh becomes the hair
 * (refitted onto the head, in the hat's recoloured material), the shirt-coloured sleeves take the
 * jacket's material, and a shirt front and tie go on the torso. Call after recolouring.
 */
export function dressSuit(root: Object3D, tieColour: string): Material[] {
  root.updateMatrixWorld(true);
  let torso: Object3D | null = null, jacket: Material | null = null, shirt: Material | null = null;
  const sleeves: Mesh[] = [];
  root.traverse(object => {
    const name = nameOf(object);
    if (name === "Actor_Worker_Torso" && !torso) torso = object;
    if (!(object instanceof Mesh)) return;
    const material = object.material as Material;
    if (material.name === "Actor_HiVis") jacket = material;
    if (/_Arm[LR]_1$/.test(name)) sleeves.push(object);
    else if (material.name === "Actor_Shirt") shirt = material;
    if (material.name === "Actor_HardHat") {
      // Refit the hat into the hair volume, in root space, then back into the mesh's own frame.
      const toRoot = object.matrixWorld.clone(), geometry = object.geometry.clone().applyMatrix4(toRoot);
      geometry.computeBoundingBox();
      const from = geometry.boundingBox!, size = from.getSize(new Vector3()), target = HAIR_BOX.getSize(new Vector3());
      const fit = new Matrix4().makeTranslation(HAIR_BOX.min.x, HAIR_BOX.min.y, HAIR_BOX.min.z)
        .multiply(new Matrix4().makeScale(target.x / size.x, target.y / size.y, target.z / size.z))
        .multiply(new Matrix4().makeTranslation(-from.min.x, -from.min.y, -from.min.z));
      geometry.applyMatrix4(fit).applyMatrix4(toRoot.invert());
      object.geometry = geometry; object.name = "Actor_Worker_Hair"; object.userData.foundryDress = true;
    }
  });
  if (jacket) for (const sleeve of sleeves) sleeve.material = jacket;
  const owned: Material[] = [];
  if (torso && shirt) {
    const tie = new MeshStandardMaterial({ name: "Actor_Tie", color: tieColour, roughness: .55, metalness: 0 });
    owned.push(tie);
    const parts = shirtParts(), host = torso as Object3D, local = new Matrix4().copy(host.matrixWorld).invert();
    for (const mesh of [part("Actor_Worker_ShirtFront", parts.shirt, shirt), part("Actor_Worker_Tie", parts.tie, tie)]) { mesh.applyMatrix4(local); host.add(mesh); }
  }
  return owned;
}

// ---- Dry van on the flatbed ----
/** Trailer kingpin frame (+Z forward): deck top y 0.30, front edge z 0.91, rear z -13.72, half-width 1.29. */
export const VAN_BOX = { front: .86, rear: -13.7, floor: .31, top: 2.95, half: 1.295 } as const;
let vanGeometry: { panels: BufferGeometry; trim: BufferGeometry; dark: BufferGeometry } | null = null;
function vanParts() {
  if (vanGeometry) return vanGeometry;
  const { front, rear, floor, top, half } = VAN_BOX, length = front - rear, mid = (front + rear) / 2, height = top - floor;
  const posts: BufferGeometry[] = [];
  for (let z = front - .45; z > rear + .3; z -= 1.22) for (const side of [-1, 1]) posts.push(slab(.03, height - .22, .07, side * (half + .012), floor + height / 2, z));
  vanGeometry = {
    panels: merged([slab(half * 2, height, length, 0, floor + height / 2, mid), slab(half * 2 - .12, height - .2, .03, 0, floor + height / 2, rear - .02)]),
    trim: merged([
      slab(half * 2 + .04, .07, length + .02, 0, top - .035, mid), ...posts,
      // Rear door lock rods.
      ...[-.95, -.35, .35, .95].map(x => slab(.025, height - .3, .025, x, floor + height / 2, rear - .05)),
    ]),
    dark: merged([
      slab(half * 2 + .04, .16, length + .02, 0, floor + .08, mid),
      // Rear door frame and the centre seam.
      slab(half * 2 + .02, .1, .05, 0, top - .05, rear - .01), slab(.06, height, .05, -half + .03, floor + height / 2, rear - .01), slab(.06, height, .05, half - .03, floor + height / 2, rear - .01),
      slab(.03, height - .2, .012, 0, floor + height / 2, rear - .04),
    ]),
  };
  return vanGeometry;
}
let vanMaterials: { panels: MeshStandardMaterial; trim: MeshStandardMaterial; dark: MeshStandardMaterial } | null = null;
/** Weathered white aluminium panels, satin rails, dark frame (shared by every van). */
export function vanMaterial() {
  vanMaterials ??= {
    panels: new MeshStandardMaterial({ name: "Actor_VanPanel", color: "#d4d2ca", roughness: .5, metalness: .18 }),
    trim: new MeshStandardMaterial({ name: "Actor_VanTrim", color: "#9a9c9b", roughness: .42, metalness: .6 }),
    dark: new MeshStandardMaterial({ name: "Actor_VanFrame", color: "#2b2d2f", roughness: .7, metalness: .25 }),
  };
  return vanMaterials;
}
/** Add the van box to a trailer root as one hideable group (hidden until a van trip shows it). */
export function dressVan(trailer: Object3D): Object3D {
  const parts = vanParts(), materials = vanMaterial(), van = new Object3D();
  van.name = "Actor_SemiTrailer_Van"; van.userData.name = van.name; van.visible = false;
  van.add(part("Actor_SemiTrailer_VanPanels", parts.panels, materials.panels), part("Actor_SemiTrailer_VanTrim", parts.trim, materials.trim), part("Actor_SemiTrailer_VanFrame", parts.dark, materials.dark));
  trailer.add(van);
  return van;
}

// ---- Deck stacks on the flatbed ----
/** Library deck top in the trailer frame. */
export const DECK_TOP = .3;
/**
 * Clones of the forklift's own loads (pallet + bulk bag, pallet + ingots), one per deck stack, so a
 * stack on the trailer is exactly what the forks set down. Hidden until the pose says it is there.
 */
export function deckStacks(trailer: Object3D, source: Object3D | null, stacks: readonly number[], x: number, name: string): Object3D[] {
  if (!source) return [];
  return stacks.map((z, i) => {
    const load = source.clone(true);
    load.name = `${name}_${i}`;
    // The forks arrive square to the trailer's side, so a load lies a quarter turn from the deck axis.
    load.position.set(x, DECK_TOP, z); load.rotation.set(0, Math.PI / 2, 0); load.scale.set(1, 1, 1);
    load.traverse(object => { object.visible = true; if (object instanceof Mesh) { object.castShadow = false; object.receiveShadow = true; object.raycast = () => undefined; } });
    load.visible = false;
    trailer.add(load);
    return load;
  });
}
