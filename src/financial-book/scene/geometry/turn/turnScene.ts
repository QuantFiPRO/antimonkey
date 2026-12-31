import { LineSegments,Matrix4,Mesh,MeshBasicMaterial,MeshStandardMaterial,Quaternion,Texture,Vector3 } from "three";
import { FINANCIAL_BOOK_PAGES,FINANCIAL_BOOK_SPREADS,type PrintRect } from "../../../edition/state/config";
import type { BookTurnFrame } from "../../../edition/state/navigation/turnState";
import type { PageBinding } from "./turnScenePrint";
import { BOOK_CLOSE,BookSceneBindings,type TabBinding } from "../../render/BookSceneBindings";

export function easedTurnPhase(progress: number): number { return progress ** 3 * (progress * (progress * 6 - 15) + 10); }

export function requiredBookPageIds(frame: BookTurnFrame): string[] {
  const left = FINANCIAL_BOOK_SPREADS[frame.leftSpread], right = FINANCIAL_BOOK_SPREADS[frame.rightSpread];
  const ids = [left.leftPageId, right.rightPageId];
  if (frame.active) {
    ids.push(FINANCIAL_BOOK_SPREADS[frame.active.low].rightPageId, FINANCIAL_BOOK_SPREADS[frame.active.high].leftPageId);
  }
  return [...new Set(ids)];
}

export interface PrintHover { side: "left" | "right"; rect: PrintRect; corner: { x: number; y: number } | null; tone: "light" | "dark" }
const PAGE_TONES = new Map<string, "light" | "dark">(FINANCIAL_BOOK_PAGES.map(page => [page.id, page.tone]));

/** Nodes that belong to the front board and fold over with it when the binder closes. */

/** Fold (0–1) and centring slide (0–1) of the binder for a close amount. */
const smooth = (value: number) => value * value * (3 - 2 * value);

export function closurePose(amount: number) {
  return { swing: smooth(Math.min(1, amount / .78)), slide: smooth(Math.max(0, (amount - .42) / .58)) };
}


export { BOOK_CLOSE } from "../../render/BookSceneBindings";

export class FinancialBookSceneController extends BookSceneBindings {

  requiredPageIds(): string[] { return requiredBookPageIds(this.state.frame()); }
  get texturesReady(): boolean { return this.requiredPageIds().every(id => this.textures.has(id)); }
  refresh(): boolean {
    if (!this.texturesReady) return false;
    this.apply(this.state.frame()); return true;
  }
  navigate(spread: number): BookTurnFrame {
    // A turning sheet carries no hover; release any pressed control immediately.
    for (const page of Object.values(this.pages)) page.uniforms.uHoverAmount.value = 0;
    this.printHover = null; this.hoverAmount = 0; this.hoverReleasing = false;
    const frame = this.state.request(spread); this.refresh(); return frame;
  }
  setHoveredChapter(chapterId: string | null): boolean {
    if (this.hoveredChapter === chapterId) return false;
    this.hoveredChapter = chapterId;
    this.applyTabs(this.state.frame()); return true;
  }
  /** A printed control under the pointer presses its page; null releases it. Resting pages only. */
  setPrintHover(hover: PrintHover | null): boolean {
    if (hover && this.printHover && !this.hoverReleasing && hover.side === this.printHover.side && hover.rect === this.printHover.rect) return false;
    if (!hover) {
      if (!this.printHover || this.hoverReleasing) return false;
      this.hoverReleasing = true;
      return true;
    }
    // A different control starts from rest; any other pressed page is released at once.
    if (!this.printHover || this.printHover.side !== hover.side || this.printHover.rect !== hover.rect) {
      for (const page of [this.pages.left, this.pages.right]) page.uniforms.uHoverAmount.value = 0;
      this.hoverAmount = 0;
    }
    const page = hover.side === "left" ? this.pages.left : this.pages.right;
    page.uniforms.uHoverRect.value.set(hover.rect.x, hover.rect.y, hover.rect.width, hover.rect.height);
    this.printHover = hover; this.hoverReleasing = false;
    return true;
  }

  /** Cancels the raster's oversampling so resting pages sample mip level 0. */
  setPrintLodBias(bias: number): void {
    for (const page of Object.values(this.pages)) page.uniforms.uLodBias.value = bias;
  }

  /** Hover feedback or the cover still easing toward its target. */
  get animating(): boolean {
    return this.closeAmount !== this.closeTarget || (this.printHover !== null && (this.hoverReleasing ? this.hoverAmount > 0 : this.hoverAmount < 1));
  }

  /** The front cover's printed art; it shows only while the board is folded over. */
  setCoverArt(texture: Texture | null): void {
    const material = this.coverArt.material as MeshStandardMaterial;
    material.map = texture; material.needsUpdate = true;
    this.coverArt.visible = !!texture && this.closeAmount > 0;
  }

  /** True once the binder is shut or shutting; pages never turn then. */
  get closed(): boolean { return this.closeTarget === 1 || this.closeAmount > 0; }
  get closeProgress(): number { return this.closeAmount; }
  setCloseHovered(hovered: boolean): void { this.closeInk.material.color.set(hovered ? 0xffffff : 0xb8b1a2); }

  /** Close or open the binder. Closing waits for any turn in flight to land. */
  setClosed(closed: boolean): boolean {
    const target = closed ? 1 : 0;
    if (target === this.closeTarget) return false;
    if (closed && this.state.frame().active) return false;
    for (const page of Object.values(this.pages)) page.uniforms.uHoverAmount.value = 0;
    this.printHover = null; this.hoverAmount = 0; this.hoverReleasing = false;
    this.closeTarget = target; return true;
  }

  private advanceHover(deltaSeconds: number): void {
    if (!this.printHover) return;
    const step = deltaSeconds / .14;
    this.hoverAmount = this.hoverReleasing ? Math.max(0, this.hoverAmount - step) : Math.min(1, this.hoverAmount + step);
    const page = this.printHover.side === "left" ? this.pages.left : this.pages.right;
    // Smoothstep keeps the press soft at both ends.
    page.uniforms.uHoverAmount.value = this.hoverAmount * this.hoverAmount * (3 - 2 * this.hoverAmount);
    if (this.hoverReleasing && this.hoverAmount === 0) { this.printHover = null; this.hoverReleasing = false; }
  }

  update(deltaSeconds: number): BookTurnFrame {
    this.advanceHover(Math.min(.1, Math.max(0, deltaSeconds)));
    if (this.closeAmount !== this.closeTarget) {
      const step = Math.min(.1, Math.max(0, deltaSeconds)) / BOOK_CLOSE.seconds;
      this.closeAmount = this.closeTarget > this.closeAmount ? Math.min(1, this.closeAmount + step) : Math.max(0, this.closeAmount - step);
    }
    // Suspended windows resume a visible turn; a long scheduler gap never skips the animation.
    if (!this.texturesReady) return this.state.frame();
    const frame = this.state.advance(Math.min(0.1, Math.max(0, deltaSeconds)));
    // A retargeted packet lands before lifting the next packet from that spread;
    // its absolute physical phase waits for the destination's four-map set.
    this.refresh(); return frame;
  }

  private applyClosure(): void {
    // The board swings over the hinge first; the closed block then slides to the centre.
    const { swing, slide } = closurePose(this.closeAmount);
    const angle = -Math.PI * swing;
    this.halfMatrix.makeTranslation(0, BOOK_CLOSE.hingeY, 0).multiply(new Matrix4().makeRotationZ(angle)).multiply(new Matrix4().makeTranslation(0, -BOOK_CLOSE.hingeY, 0));
    this.halfQuaternion.setFromAxisAngle(new Vector3(0, 0, 1), angle);
    this.frontHalf.matrix.copy(this.halfMatrix);
    this.root.position.x = -BOOK_CLOSE.centreShift * slide;
    this.coverArt.visible = !!(this.coverArt.material as MeshStandardMaterial).map && this.closeAmount > 0;
    this.closeControl.visible = this.closeAmount === 0 && !this.state.frame().active;
    const height = 2 * BOOK_CLOSE.hingeY * swing;
    this.spineWrap.visible = swing > .02;
    this.spineWrap.scale.y = Math.max(.001, height);
    this.spineWrap.position.set((BOOK_CLOSE.spine.minX + BOOK_CLOSE.spine.maxX) / 2, height / 2, 0);
  }

  private apply(frame: BookTurnFrame): void {
    this.applyClosure();
    const active = frame.active, thickness = this.state.config.sheetThickness;
    const leftSpread = FINANCIAL_BOOK_SPREADS[frame.leftSpread], rightSpread = FINANCIAL_BOOK_SPREADS[frame.rightSpread];
    this.mapPage(this.pages.left, leftSpread.leftPageId); this.mapPage(this.pages.right, rightSpread.rightPageId);
    this.pages.left.node.position.y = this.pages.left.baselineY + thickness * frame.leftSpread;
    this.pages.right.node.position.y = this.pages.right.baselineY - thickness * frame.rightSpread;
    const leftRatio = frame.leftStackSheets / this.state.config.initialLeftSheets, rightRatio = frame.rightStackSheets / this.state.config.initialRightSheets;
    this.stacks.leftProfile.setRatio(leftRatio); this.stacks.rightProfile.setRatio(rightRatio);
    this.stacks.left.scale.y = this.stacks.leftScale * leftRatio;
    this.stacks.right.scale.y = this.stacks.rightScale * rightRatio;
    const visible = !!active;
    this.pages.front.node.visible = visible; this.pages.back.node.visible = visible; this.edge.visible = visible;
    if (active) {
      const low = FINANCIAL_BOOK_SPREADS[active.low], high = FINANCIAL_BOOK_SPREADS[active.high];
      this.mapPage(this.pages.front, low.rightPageId); this.mapPage(this.pages.back, high.leftPageId);
      this.packet.setSheetCount(frame.detachedSheets);
      this.action.paused = false; this.action.enabled = true;
      const phase = easedTurnPhase(active.progress);
      this.mixer.setTime(phase * this.clipDuration);
      // Morph slab is centred on the static page surface; align its visible side exactly
      // with the source/destination surface, including the physical half-sheet thickness.
      const offset = thickness * (-active.low * (1 - phase) + active.high * phase - frame.detachedSheets / 2);
      this.pages.front.node.position.y = this.pages.front.baselineY + offset;
      this.pages.back.node.position.y = this.pages.back.baselineY + offset;
      this.edge.position.y = this.edgeBaselineY + offset;
    }
    this.root.updateMatrixWorld(true);
    this.applyTabs(frame);
    this.root.updateMatrixWorld(true);
  }

  private applyTabs(frame: BookTurnFrame): void {
    const active = frame.active;
    const mesh = this.firstMesh(this.pages.front.node);
    for (const tab of this.tabs) {
      const selected = tab.chapterId === FINANCIAL_BOOK_SPREADS[frame.settledSpread].chapterId;
      for (const material of tab.bodyMaterials) {
        if (selected) material.color.setRGB(0.84, 0.835, 0.82);
        else material.color.setRGB(0.014, 0.014, 0.014);
        material.roughness = selected ? 0.84 : 0.77;
        material.emissive.setRGB(.09, .09, .09); material.emissiveIntensity = tab.chapterId === this.hoveredChapter ? .35 : 0;
      }
      for (const material of tab.labelMaterials) {
        if (selected) material.color.setRGB(0.009, 0.009, 0.009);
        else material.color.setRGB(0.6, 0.6, 0.6);
        material.metalness = selected ? 0 : 0.72; material.roughness = selected ? 0.83 : 0.32;
      }
      if (active && tab.sheetIndex >= active.low && tab.sheetIndex < active.high) {
        const attachment = this.tabAttachment(tab, mesh, -(tab.sheetIndex - active.low) * this.state.config.sheetThickness);
        tab.node.position.copy(attachment.position); tab.node.quaternion.copy(attachment.quaternion);
      } else {
        const onLeft = tab.sheetIndex < (active?.low ?? frame.settledSpread);
        tab.node.position.copy(onLeft ? tab.leftRest : tab.base);
        tab.node.quaternion.copy(onLeft ? tab.leftQuaternion : tab.rightQuaternion);
        // Tabs on the turned signatures fold over with the front board.
        if (onLeft && this.closeAmount > 0) { tab.node.position.applyMatrix4(this.halfMatrix); tab.node.quaternion.premultiply(this.halfQuaternion); }
      }
    }
  }

  protected tabAttachment(tab: TabBinding, mesh: Mesh, packetDepth = 0): { position: Vector3; quaternion: Quaternion } {
    const edge = mesh.getVertexPosition(tab.edgeVertex, new Vector3()).applyMatrix4(mesh.matrixWorld);
    const inner = mesh.getVertexPosition(tab.innerVertex, new Vector3()).applyMatrix4(mesh.matrixWorld);
    const tangent = edge.clone().sub(inner).normalize();
    const depth = mesh.getVertexPosition(tab.depthVertex, new Vector3()).applyMatrix4(mesh.matrixWorld).sub(edge);
    // Exported grid row order is unchanged by the turn, including subtle twist.
    depth.multiplyScalar(tab.depthSign);
    depth.addScaledVector(tangent, -depth.dot(tangent)).normalize();
    const normal = depth.clone().cross(tangent).normalize();
    edge.addScaledVector(tangent, tab.offset);
    edge.addScaledVector(normal, tab.normalGap + packetDepth).addScaledVector(depth, tab.depthGap);
    const quaternion = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(tangent, normal, depth))
      .multiply(tab.basisInverse).multiply(tab.baseWorldQuaternion);
    if (tab.node.parent) {
      tab.node.parent.worldToLocal(edge);
      quaternion.premultiply(tab.node.parent.getWorldQuaternion(new Quaternion()).invert());
    }
    return { position: edge, quaternion };
  }


  private mapPage(page: PageBinding, pageId: string): void {
    const texture = this.textures.get(pageId);
    if (!texture) throw new Error(`Missing page texture ${pageId}.`);
    page.uniforms.uPaperTone.value = PAGE_TONES.get(pageId) === "dark" ? 1 : 0;
    for (const material of page.materials) {
      if (material.map !== texture) { material.map = texture; material.color.set(0xffffff); material.needsUpdate = true; }
    }
  }
  /** The model's ivory stock and brown edges read yellow under neutral light; set them to white paper. */

  dispose(): void {
    this.closeControl.traverse(node => { if (node instanceof Mesh || node instanceof LineSegments) { node.geometry.dispose(); (node.material as MeshBasicMaterial).dispose(); } });
    this.coverArt.geometry.dispose(); (this.coverArt.material as MeshStandardMaterial).dispose();
    this.spineWrap.geometry.dispose();
    this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.root);
    Object.values(this.pages).forEach(page => page.materials.forEach(material => material.dispose()));
    this.tabs.forEach(tab => [...tab.bodyMaterials, ...tab.labelMaterials].forEach(material => material.dispose()));
  }
}
