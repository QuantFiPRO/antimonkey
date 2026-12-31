import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Mesh,Object3D,OrthographicCamera,Raycaster,Vector2,type WebGLRenderer } from "three";
import { analystRowAt } from "../../edition/content/research/analystLayout";
import { spreadForPage } from "../../edition/state/bookState";
import { analystReportPageId, FINANCIAL_BOOK_PAGES, FINANCIAL_BOOK_SPREADS } from "../../edition/state/config";
import { FinancialBookSceneController } from "../geometry/turn/turnScene";
import { printActionAt } from "../../edition/state/navigation/navigation";
import { PAGE_TONE } from "../lifecycle/resources/bookSceneResources";
import type { BookSceneLifecycle } from "../lifecycle/mountFinancialBookScene";

interface BindBookScenePointerOptions {
  lifecycle: BookSceneLifecycle;
  camera: OrthographicCamera;
  renderer: WebGLRenderer;
  gltf: GLTF;
  navigation: { tabY: number; tabHeight: number; sheetIndex: number; indexRect: { x: number; y: number; width: number; height: number; } | null; id: string; label: string; tabLabel?: string | undefined; roman: string; startSpread: number | null; status: "available" | "planned"; }[];
  singlePageRef: React.RefObject<boolean>;
  wake: React.RefObject<(() => void) | null>;
  element: HTMLDivElement;
  setTooltip: React.Dispatch<React.SetStateAction<{ x: number; y: number; } | null>>;
  setClosedState: React.Dispatch<React.SetStateAction<boolean>>;
  requestPage: React.RefObject<((page: number) => void) | null>;
}

export function bindBookScenePointer({
  lifecycle, camera, renderer, gltf, navigation, singlePageRef, wake, element, setTooltip,
  setClosedState, requestPage,
}: BindBookScenePointerOptions) {
      const raycaster = new Raycaster(), mouse = new Vector2();
      type Hit = { destination?: number; page?: number; chapterId?: string; open?: boolean; close?: boolean; hover?: Parameters<FinancialBookSceneController["setPrintHover"]>[0] };
      const hitTarget = (event: PointerEvent): Hit | null => {
        if (!lifecycle.renderer || !lifecycle.runtime || lifecycle.drawFailed || !lifecycle.firstFrameRendered) return null;
        const rect = lifecycle.renderer.domElement.getBoundingClientRect();
        mouse.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
        raycaster.setFromCamera(mouse, camera);
        const hit = raycaster.intersectObject(gltf.scene, true).find(item => {
          if (!(item.object instanceof Mesh)) return false;
          let ancestor: Object3D | null = item.object;
          while (ancestor) { if (!ancestor.visible) return false; ancestor = ancestor.parent; }
          return true;
        });
        if (!hit) return null;
        let node = hit.object, tabId: string | null = null, leftPage = false, rightPage = false, closeControl = false;
        while (node) {
          if (node.name.startsWith("Tab_")) tabId = node.name.replace(/^Tab_(?:Label_)?/, "").replace(/_Back$/, "");
          if (node.name === "Page_Surface_Left") leftPage = true;
          if (node.name === "Page_Surface_Right") rightPage = true;
          if (node.name === "Book_Close_Control") closeControl = true;
          if (!node.parent) break; node = node.parent;
        }
        // A shut binder opens from anywhere; its tabs open it at their chapter.
        if (lifecycle.runtime.closed) {
          const chapter = tabId ? navigation.find(item => item.id === tabId) : null;
          return lifecycle.runtime.closeProgress === 1 ? { open: true, ...(chapter ? { destination: chapter.startSpread!, chapterId: chapter.id } : {}) } : null;
        }
        const frame = lifecycle.runtime.state.frame();
        if (closeControl && !frame.active) return { close: true };
        if (tabId) {
          const chapter = navigation.find(item => item.id === tabId);
          return chapter?.startSpread !== null && chapter?.startSpread !== undefined ? { destination: chapter.startSpread, chapterId: chapter.id } : null;
        }
        if (!hit.uv || frame.active || (!leftPage && !rightPage)) return null;
        const entry = FINANCIAL_BOOK_SPREADS[lifecycle.currentSpread];
        const pageId = leftPage ? entry.leftPageId : entry.rightPageId, side = leftPage ? "left" as const : "right" as const;
        const tone = PAGE_TONE.get(pageId) ?? "light";
        if (pageId === "executive-index") {
          if (hit.uv.x >= .54 && hit.uv.x <= .92 && hit.uv.y >= .26 && hit.uv.y <= .29) return { destination: spreadForPage("idaho-jv-agreement"), hover: { side, rect: { x: .54, y: .26, width: .38, height: .03 }, corner: null, tone } };
          const row = navigation.find(item => item.indexRect && hit.uv!.x >= item.indexRect.x && hit.uv!.x <= item.indexRect.x + item.indexRect.width && hit.uv!.y >= item.indexRect.y && hit.uv!.y <= item.indexRect.y + item.indexRect.height);
          if (row?.indexRect) return { destination: row.startSpread!, chapterId: row.id, hover: { side, rect: row.indexRect, corner: null, tone } };
        }
        if (pageId === "analyst-library") {
          const row = analystRowAt(hit.uv.x, hit.uv.y);
          // A library row turns to that report's own page.
          if (row) {
            const pageId = analystReportPageId(row.report.id);
            return { destination: spreadForPage(pageId), page: FINANCIAL_BOOK_PAGES.findIndex((page) => page.id === pageId), hover: { side, rect: row.rect, corner: null, tone } };
          }
        }
        const action = printActionAt(pageId, hit.uv.x, hit.uv.y, singlePageRef.current);
        if (!action) return null;
        return action.destination !== undefined ? { destination: action.destination, page: action.page, hover: { side, rect: action.rect, corner: action.corner, tone } } : null;
      };
      lifecycle.pointer = event => {
        if (event.button !== 0 || !lifecycle.runtime) return;
        const action = hitTarget(event);
        if (!action) return;
        clearTimeout(lifecycle.entranceTimer);
        element.focus({ preventScroll: true });
        if (action.open) {
          lifecycle.pendingDestination = action.destination ?? null;
          setTooltip(null);
          if (lifecycle.runtime.setClosed(false)) { setClosedState(false); wake.current?.(); }
        } else if (action.close) {
          if (lifecycle.runtime.setClosed(true)) { setClosedState(true); wake.current?.(); }
        } else if (action.destination !== undefined) requestPage.current?.(action.page ?? action.destination * 2);
      };
      let hoveredChapter: string | null = null, hoveredClose = false;
      lifecycle.pointerMove = event => {
        const action = hitTarget(event);
        if (lifecycle.renderer) lifecycle.renderer.domElement.style.cursor = action ? "pointer" : "default";
        // A shut binder names what a click does, quietly, beside the pointer.
        const bounds = element.getBoundingClientRect();
        setTooltip(action?.open && event.pointerType !== "touch" ? { x: event.clientX - bounds.left, y: event.clientY - bounds.top } : null);
        const chapter = action?.chapterId && !action.hover ? action.chapterId : null;
        let changed = false;
        if (chapter !== hoveredChapter) { hoveredChapter = chapter; lifecycle.runtime?.setHoveredChapter(chapter); changed = true; }
        if (lifecycle.runtime?.setPrintHover(action?.hover ?? null)) changed = true;
        if (hoveredClose !== !!action?.close) { hoveredClose = !!action?.close; lifecycle.runtime?.setCloseHovered(hoveredClose); changed = true; }
        if (changed) wake.current?.();
      };
      lifecycle.pointerLeave = () => {
        if (lifecycle.renderer) lifecycle.renderer.domElement.style.cursor = "default";
        setTooltip(null);
        let changed = lifecycle.runtime?.setPrintHover(null) ?? false;
        if (hoveredClose) { hoveredClose = false; lifecycle.runtime?.setCloseHovered(false); changed = true; }
        if (hoveredChapter) { hoveredChapter = null; lifecycle.runtime?.setHoveredChapter(null); changed = true; }
        if (changed) wake.current?.();
      };
      renderer.domElement.addEventListener("pointerup", lifecycle.pointer);
      renderer.domElement.addEventListener("pointermove", lifecycle.pointerMove);
      renderer.domElement.addEventListener("pointerleave", lifecycle.pointerLeave);
}
