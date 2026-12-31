import { Mesh,Object3D,OrthographicCamera,Scene } from "three";
import { materialTextures,uploadTexturesInSlices } from "../../../../shared/utils/ui/motion/render/textureWarmup";
import type { BookSceneLifecycle } from "../mountFinancialBookScene";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

interface PrepareSceneForFirstFrameOptions {
  scene: Scene;
  lifecycle: BookSceneLifecycle;
  gltf: GLTF;
  camera: OrthographicCamera;
  wake: React.RefObject<(() => void) | null>;
}

export async function prepareSceneForFirstFrame({
  scene, lifecycle, gltf, camera, wake,
}: PrepareSceneForFirstFrameOptions) {
      // Upload all already-decoded material maps and prepare shaders under the
      // black shared-orb overlay. Reveal only after the fully textured render.
      // Maps upload a slice per task while the driver compiles in parallel,
      // so the GPU process keeps presenting frames (and the orb) meanwhile.
      const textures = materialTextures(scene);
      // Prepare the mapped morph material variant too. Idle turning faces are
      // hidden, so sharing an already resident page here reveals no content and
      // allocates no additional raster; navigation assigns its exact faces.
      const warmPage = lifecycle.residency!.resources.values().next().value;
      for (const name of ["Turning_Sheet_Front", "Turning_Sheet_Back"]) {
        gltf.scene.getObjectByName(name)?.traverse(node => {
          if (!(node instanceof Mesh) || !warmPage) return;
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
            if ("map" in material) { material.map = warmPage; material.needsUpdate = true; }
          }
        });
      }
      const compiling = lifecycle.renderer!.compileAsync(scene, camera);
      await new Promise<void>(resolve => uploadTexturesInSlices(lifecycle.renderer!, textures, resolve, { live: () => !lifecycle.cancelled && !lifecycle.drawFailed }));
      await compiling;
      if (lifecycle.cancelled || lifecycle.drawFailed) return;
      if (lifecycle.renderer!.getContext().isContextLost()) throw new Error("The WebGL context is unavailable. Financial text, tables and sources remain available.");
      // compileAsync prepares materials; a hidden render also uploads morph
      // arrays, vertex buffers and the moving paper's shadow-depth program.
      const turningNodes = ["Turning_Sheet_Front", "Turning_Sheet_Back", "Turning_Sheet_Edge"]
        .map(name => gltf.scene.getObjectByName(name)).filter((node): node is Object3D => !!node);
      const visibility = turningNodes.map(node => node.visible);
      try {
        turningNodes.forEach(node => { node.visible = true; });
        if (turningNodes.length) lifecycle.renderer!.render(scene, camera);
      } finally { turningNodes.forEach((node, index) => { node.visible = visibility[index]; }); }
      if (!lifecycle.cancelled && !lifecycle.drawFailed) { lifecycle.runtime!.refresh(); lifecycle.prepared = true; wake.current?.(); }
}
