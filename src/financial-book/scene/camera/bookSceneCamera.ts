import { OrthographicCamera,Vector3 } from "three";
import { FINANCIAL_BOOK_GEOMETRY } from "../../edition/state/config";
import { BookReadingCamera,READING_PAGE_CENTER } from "./readingCamera";
import type { BookSceneLifecycle } from "../lifecycle/mountFinancialBookScene";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

interface CreateSceneCameraOptions {
  lifecycle: BookSceneLifecycle;
  activePage: React.RefObject<number>;
  readerCamera: BookReadingCamera;
  viewport: () => { width: number; height: number; };
  aspect: () => number;
  pageControls: React.RefObject<HTMLElement | null>;
  singlePageRef: React.RefObject<boolean>;
  gltf: GLTF;
}

export function createSceneCamera({
  lifecycle, activePage, readerCamera, viewport, aspect, pageControls, singlePageRef, gltf,
}: CreateSceneCameraOptions) {
      const camera = new OrthographicCamera(-3, 3, 2.06, -2.06, 8, 22);
      camera.position.set(0, 14, .9); camera.lookAt(0, .13, 0);
      const controlPoint = new Vector3();
      const frameCamera = (seconds = 0) => {
        if (!lifecycle.runtime) return;
        const physical = lifecycle.runtime.state.frame();
        const side = activePage.current % 2 ? "right" : "left";
        const { x, halfHeight } = readerCamera.advance(seconds, viewport(), side, lifecycle.runtime.closed, !!physical.active);
        camera.top = halfHeight; camera.bottom = -halfHeight;
        camera.left = -halfHeight * aspect(); camera.right = halfHeight * aspect();
        camera.position.set(x, 14, .9); camera.lookAt(x, .13, 0);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        const controls = pageControls.current;
        if (controls) {
          controls.style.visibility = singlePageRef.current && !lifecycle.runtime.closed && !physical.active && !readerCamera.animating ? "visible" : "hidden";
          // Follow the real paper foot in screen space, including the stack height.
          const page = gltf.scene.getObjectByName(side === "left" ? "Page_Surface_Left" : "Page_Surface_Right");
          const paperY = page?.getWorldPosition(controlPoint).y ?? .18;
          const centre = side === "left" ? -READING_PAGE_CENTER : READING_PAGE_CENTER;
          controlPoint.set(centre - FINANCIAL_BOOK_GEOMETRY.pageWidth / 2, paperY, FINANCIAL_BOOK_GEOMETRY.pageHeight / 2).project(camera);
          const left = (controlPoint.x + 1) * viewport().width / 2;
          const bottom = (1 - controlPoint.y) * viewport().height / 2;
          controlPoint.set(centre + FINANCIAL_BOOK_GEOMETRY.pageWidth / 2, paperY, FINANCIAL_BOOK_GEOMETRY.pageHeight / 2).project(camera);
          controls.style.left = `${Math.max(4, left)}px`;
          controls.style.width = `${Math.min(viewport().width - 8, (controlPoint.x + 1) * viewport().width / 2 - left)}px`;
          controls.style.top = `${Math.min(viewport().height - 44, bottom - 44)}px`;
        }
      };

  return {
    camera, frameCamera,
  };
}
