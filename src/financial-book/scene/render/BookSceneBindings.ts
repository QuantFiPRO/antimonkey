import type { PrintHover } from "../geometry/turn/turnScene";
import {
AnimationMixer,
BoxGeometry,
BufferGeometry,
Group,
LineBasicMaterial,
LineSegments,
LoopOnce,
Matrix4,
Mesh,
MeshBasicMaterial,
MeshStandardMaterial,
Object3D,
PlaneGeometry,
Quaternion,
Texture,
Vector3,
} from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
chapterNavigation,
COVER_CLOSE_CONTROL,
FINANCIAL_BOOK_CHAPTERS,
FINANCIAL_BOOK_SPREADS,
type FinancialBookChapter,
} from "../../edition/state/config";
import { BookTurnState,DEFAULT_BOOK_PHYSICS,type BookPhysicalConfig } from "../../edition/state/navigation/turnState";
import { PacketThicknessGeometry,StackProfileGeometry } from "../geometry/stackGeometry";
import { type PageBinding,bindPage,required } from "../geometry/turn/turnScenePrint";

export const BOOK_NODE_NAMES = {
  leftPage: "Page_Surface_Left", rightPage: "Page_Surface_Right",
  front: "Turning_Sheet_Front", back: "Turning_Sheet_Back", edge: "Turning_Sheet_Edge",
  leftStack: "Stack_Left", rightStack: "Stack_Right",
} as const;

export interface TabBinding {
  node: Object3D; chapterId: string; sheetIndex: number; base: Vector3; edgeVertex: number; innerVertex: number; depthVertex: number; depthSign: number;
  offset: number; normalGap: number; depthGap: number; leftRest: Vector3;
  basisInverse: Quaternion; baseWorldQuaternion: Quaternion; leftQuaternion: Quaternion; rightQuaternion: Quaternion;
  bodyMaterials: MeshStandardMaterial[]; labelMaterials: MeshStandardMaterial[];
}
/** Eased geometric phase is still sampled absolutely, so reversing never accumulates drift. */

const FRONT_HALF = ["Cover_Front", "Cover_Edge_Stitch_-1", "Stack_Left", "Page_Surface_Left", "Cover_Corner_Guard_LF", "Cover_Corner_Guard_LH"] as const;
/** Closed-binder geometry: the hinge height that seats the front block on the rear one, and the slide that centres it. */
export const BOOK_CLOSE = { seconds: 1.05, hingeY: .245, centreShift: 1.36, spine: { minX: -.125, maxX: .02 } } as const;

/** Numerical morph sampling uses the same Three.js mixer as the browser renderer. */
export abstract class BookSceneBindings {
  readonly state: BookTurnState;
  readonly root: Object3D;
  protected readonly mixer: AnimationMixer;
  protected readonly action;
  protected readonly clipDuration: number;
  protected readonly pages: Record<"left" | "right" | "front" | "back", PageBinding>;
  protected readonly edge: Object3D;
  protected readonly edgeBaselineY: number;
  protected readonly stacks: { left: Object3D; right: Object3D; leftScale: number; rightScale: number; leftProfile: StackProfileGeometry; rightProfile: StackProfileGeometry };
  protected readonly tabs: TabBinding[];
  protected readonly textures: ReadonlyMap<string, Texture>;
  protected readonly packet: PacketThicknessGeometry;
  protected hoveredChapter: string | null = null;
  protected printHover: PrintHover | null = null;
  protected hoverAmount = 0;
  protected hoverReleasing = false;
  /** 0 open, 1 closed; advanced by the close animation. */
  protected closeAmount = 0;
  protected closeTarget = 0;
  protected readonly frontHalf: Group;
  protected readonly spineWrap: Mesh;
  protected readonly coverArt: Mesh;
  protected readonly closeControl: Group;
  protected readonly closeInk: LineSegments<BufferGeometry, LineBasicMaterial>;
  protected readonly halfMatrix = new Matrix4();
  protected readonly halfQuaternion = new Quaternion();

  constructor(gltf: GLTF, textures: ReadonlyMap<string, Texture>, options: {
    physics?: Partial<Omit<BookPhysicalConfig, "spreadCount">>;
    chapters?: readonly FinancialBookChapter[];
    initialSpread?: number;
    closed?: boolean;
  } = {}) {
    this.root = gltf.scene; this.textures = textures;
    this.state = new BookTurnState({ ...DEFAULT_BOOK_PHYSICS, ...options.physics, spreadCount: FINANCIAL_BOOK_SPREADS.length }, options.initialSpread ?? 0);
    this.closeAmount = this.closeTarget = options.closed ? 1 : 0;
    const clip = gltf.animations.find(candidate => candidate.name === "PageTurn");
    if (!clip || clip.duration <= 0) throw new Error("Financial book asset has no PageTurn clip.");
    this.clipDuration = clip.duration;
    this.mixer = new AnimationMixer(this.root);
    this.action = this.mixer.clipAction(clip).setLoop(LoopOnce, 1);
    this.action.clampWhenFinished = true; this.action.play();
    this.pages = {
      left: bindPage(this.root, BOOK_NODE_NAMES.leftPage, 1), right: bindPage(this.root, BOOK_NODE_NAMES.rightPage, 0),
      front: bindPage(this.root, BOOK_NODE_NAMES.front, 0), back: bindPage(this.root, BOOK_NODE_NAMES.back, 1),
    };
    this.edge = required(this.root, BOOK_NODE_NAMES.edge);
    this.edgeBaselineY = this.edge.position.y;
    this.packet = new PacketThicknessGeometry(this.firstMesh(this.pages.front.node).geometry, this.firstMesh(this.pages.back.node).geometry, this.firstMesh(this.edge).geometry);
    const left = required(this.root, BOOK_NODE_NAMES.leftStack), right = required(this.root, BOOK_NODE_NAMES.rightStack);
    for (const [node, expectedSheets] of [[left, this.state.config.initialLeftSheets], [right, this.state.config.initialRightSheets]] as const) {
      const authoredSheets = Number(node.userData.base_sheets);
      if (authoredSheets !== expectedSheets || Math.abs(node.scale.y / authoredSheets - this.state.config.sheetThickness) > 1e-6) {
        throw new Error("Financial book paper configuration differs from the asset. Regenerate the GLB from the shared geometry configuration.");
      }
      if (node.userData.stack_profile_encoding !== "layer-from-uv-v") throw new Error("Book stack profile encoding is missing. Regenerate the V2 GLB.");
    }
    const leftMesh = this.firstMesh(left), rightMesh = this.firstMesh(right);
    if (leftMesh.geometry === rightMesh.geometry) throw new Error("Book stack profiles need independent geometry.");
    this.stacks = { left, right, leftScale: left.scale.y, rightScale: right.scale.y,
      leftProfile: new StackProfileGeometry(leftMesh.geometry), rightProfile: new StackProfileGeometry(rightMesh.geometry) };
    this.root.traverse(node => { if (node instanceof Mesh) { node.castShadow = true; node.receiveShadow = true; } });
    this.root.updateMatrixWorld(true);
    const sheetMesh = this.firstMesh(this.pages.front.node);
    const source = sheetMesh.geometry.attributes.position;
    const sourcePoint = new Vector3(), edgePoint = new Vector3(), innerPoint = new Vector3();
    const sheetWorld = sheetMesh.matrixWorld;
    this.tabs = chapterNavigation(options.chapters ?? FINANCIAL_BOOK_CHAPTERS).map(chapter => {
      const node = required(this.root, `Tab_${chapter.id}`), base = node.position.clone();
      const tabWorld = node.getWorldPosition(new Vector3());
      let edgeVertex = 0, innerVertex = 0, depthVertex = 0, bestEdge = Infinity, bestInner = Infinity, bestDepth = Infinity;
      // The nearest two points at the fore-edge define a tab's sheet attachment and tangent.
      let maximumX = -Infinity;
      for (let i = 0; i < source.count; i++) maximumX = Math.max(maximumX, sourcePoint.fromBufferAttribute(source, i).applyMatrix4(sheetWorld).x);
      for (let i = 0; i < source.count; i++) {
        sourcePoint.fromBufferAttribute(source, i).applyMatrix4(sheetWorld);
        const depthDistance = Math.abs(sourcePoint.z - tabWorld.z);
        const edgeScore = Math.abs(maximumX - sourcePoint.x) * 20 + depthDistance;
        const innerScore = Math.abs(maximumX - 0.08 - sourcePoint.x) * 20 + depthDistance;
        if (edgeScore < bestEdge) { bestEdge = edgeScore; edgeVertex = i; }
        if (innerScore < bestInner) { bestInner = innerScore; innerVertex = i; }
      }
      edgePoint.fromBufferAttribute(source, edgeVertex).applyMatrix4(sheetWorld);
      innerPoint.fromBufferAttribute(source, innerVertex).applyMatrix4(sheetWorld);
      const tangent = edgePoint.clone().sub(innerPoint).normalize();
      for (let i = 0; i < source.count; i++) {
        sourcePoint.fromBufferAttribute(source, i).applyMatrix4(sheetWorld);
        const score = Math.abs(maximumX - sourcePoint.x) * 20 + Math.abs(sourcePoint.z - edgePoint.z - 0.15);
        if (sourcePoint.z > edgePoint.z + 0.01 && score < bestDepth) { bestDepth = score; depthVertex = i; }
      }
      if (!Number.isFinite(bestDepth)) {
        // A tab at the last depth row uses the preceding row with the same positive orientation.
        for (let i = 0; i < source.count; i++) {
          sourcePoint.fromBufferAttribute(source, i).applyMatrix4(sheetWorld);
          const score = Math.abs(maximumX - sourcePoint.x) * 20 + Math.abs(sourcePoint.z - edgePoint.z + 0.15);
          if (sourcePoint.z < edgePoint.z - 0.01 && score < bestDepth) { bestDepth = score; depthVertex = i; }
        }
      }
      if (!Number.isFinite(bestDepth)) throw new Error("Turning sheet cannot provide a physical tab depth tangent.");
      const depth = sourcePoint.fromBufferAttribute(source, depthVertex).applyMatrix4(sheetWorld).sub(edgePoint);
      const depthSign = depth.z < 0 ? -1 : 1; depth.multiplyScalar(depthSign);
      depth.addScaledVector(tangent, -depth.dot(tangent)).normalize();
      const normal = depth.clone().cross(tangent).normalize();
      const sourceBasis = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(tangent, normal, depth));
      const displacement = tabWorld.clone().sub(edgePoint);
      displacement.y += (chapter.sheetIndex + 0.5) * this.state.config.sheetThickness;
      const bodyMaterials: MeshStandardMaterial[] = [], labelMaterials: MeshStandardMaterial[] = [];
      node.traverse(child => {
        if (!(child instanceof Mesh)) return;
        const wasArray = Array.isArray(child.material);
        const clones = (wasArray ? child.material as MeshStandardMaterial[] : [child.material]).map(material => {
          if (!(material instanceof MeshStandardMaterial)) throw new Error(`${child.name} needs a PBR tab material.`);
          const own = material.clone();
          (child.name.startsWith("Tab_Label_") ? labelMaterials : bodyMaterials).push(own);
          return own;
        });
        child.material = wasArray ? clones : clones[0];
      });
      return {
        node, chapterId: chapter.id, sheetIndex: chapter.sheetIndex, base, edgeVertex, innerVertex, depthVertex, depthSign,
        offset: displacement.dot(tangent), normalGap: displacement.dot(normal), depthGap: displacement.dot(depth),
        basisInverse: sourceBasis.invert(), baseWorldQuaternion: node.getWorldQuaternion(new Quaternion()),
        leftRest: new Vector3(), leftQuaternion: new Quaternion(), rightQuaternion: node.quaternion.clone(),
        bodyMaterials, labelMaterials,
      };
    });
    this.neutralizeStock();
    // The front board, its signatures and print fold over a hinge in the gutter.
    // The group is the identity while open, so its children keep their coordinates.
    this.frontHalf = new Group(); this.frontHalf.name = "Front_Half"; this.frontHalf.matrixAutoUpdate = false;
    for (const name of FRONT_HALF) { const node = this.root.getObjectByName(name); if (node) this.frontHalf.add(node); }
    this.root.add(this.frontHalf);
    const leather = this.firstMesh(required(this.root, "Cover_Front")).material as MeshStandardMaterial;
    // The front cover's outside faces the desk while open; its art faces up once closed.
    const coverGeometry = new PlaneGeometry(2.788, 3.868);
    coverGeometry.applyMatrix4(new Matrix4().makeBasis(new Vector3(-1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, -1, 0)));
    this.coverArt = new Mesh(coverGeometry, new MeshStandardMaterial({ transparent: true, roughness: .62, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.coverArt.name = "Cover_Front_Art"; this.coverArt.position.set(-1.43, -.0012, 0); this.coverArt.visible = false; this.coverArt.receiveShadow = true;
    this.frontHalf.add(this.coverArt);
    this.closeControl = new Group(); this.closeControl.name = "Book_Close_Control";
    this.closeControl.position.set(COVER_CLOSE_CONTROL.x, COVER_CLOSE_CONTROL.y, COVER_CLOSE_CONTROL.z);
    const closeHit = new Mesh(new PlaneGeometry(COVER_CLOSE_CONTROL.size, COVER_CLOSE_CONTROL.size), new MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    closeHit.rotation.x = -Math.PI / 2;
    const points = [[0,-.038,0,.038],[-.038,-.019,-.014,0],[-.014,0,-.038,.019],[.038,-.019,.014,0],[.014,0,.038,.019]];
    this.closeInk = new LineSegments(new BufferGeometry().setFromPoints(points.flatMap(([x1,z1,x2,z2]) => [new Vector3(x1,.0008,z1), new Vector3(x2,.0008,z2)])), new LineBasicMaterial({ color: 0xb8b1a2, toneMapped: false }));
    this.closeControl.add(closeHit, this.closeInk); this.frontHalf.add(this.closeControl);
    // A closed binder's spine stands over the rings at the hinge edge.
    this.spineWrap = new Mesh(new BoxGeometry(BOOK_CLOSE.spine.maxX - BOOK_CLOSE.spine.minX, 1, 3.94), leather);
    this.spineWrap.name = "Spine_Closed"; this.spineWrap.castShadow = true; this.spineWrap.receiveShadow = true; this.spineWrap.visible = false;
    this.root.add(this.spineWrap);
    // Derive each tab's landed position from the exported endpoint, including its paper tangent.
    // This avoids a small position/rotation jump when a moving tab becomes part of the left stack.
    this.mixer.setTime(this.clipDuration); this.root.updateMatrixWorld(true);
    for (const tab of this.tabs) {
      const attachment = this.tabAttachment(tab, sheetMesh);
      attachment.position.y += (tab.sheetIndex + 0.5) * this.state.config.sheetThickness;
      tab.leftRest.copy(attachment.position); tab.leftQuaternion.copy(attachment.quaternion);
    }
    this.action.paused = false; this.action.enabled = true; this.mixer.setTime(0);
    this.refresh();
  }

  abstract refresh(): boolean;
  protected abstract tabAttachment(tab: TabBinding, mesh: Mesh, packetDepth?: number): { position: Vector3; quaternion: Quaternion };

  protected firstMesh(node: Object3D): Mesh {
    let result: Mesh | undefined;
    node.traverse(child => { if (!result && child instanceof Mesh) result = child; });
    if (!result) throw new Error(`No mesh in ${node.name}.`);
    return result;
  }

  private neutralizeStock(): void {
    const seen = new Set<string>();
    this.root.traverse(node => {
      if (!(node instanceof Mesh)) return;
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        if (!(material instanceof MeshStandardMaterial) || seen.has(material.uuid)) continue;
        seen.add(material.uuid);
        if (material.name === "Warm_Ivory_Paper") material.color.setRGB(.97, 1, 1.09);
        if (material.name === "Paper_Edge") material.color.setRGB(.6, .595, .58);
      }
    });
  }

}
