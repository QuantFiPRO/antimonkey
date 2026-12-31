import { AmbientLight,Color,DirectionalLight,Mesh,MeshStandardMaterial,PMREMGenerator,Scene,type WebGLRenderer } from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createDesk } from "../geometry/deskScene";
import { compileEnvironmentPrograms } from "../lifecycle/resources/bookSceneResources";
import type { BookSceneLifecycle } from "../lifecycle/mountFinancialBookScene";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

interface CreateLitBookSceneOptions {
  gltf: GLTF;
  renderer: WebGLRenderer;
  lifecycle: BookSceneLifecycle;
}

export async function createLitBookScene({
  gltf, lifecycle, renderer,
}: CreateLitBookSceneOptions) {
      const scene = new Scene(); scene.background = new Color("#0b0806"); scene.add(gltf.scene);
      // The authored desk stays in the model archive; the live desk is a
      // full-panel maple surface that also receives the binder's shadow.
      const authoredDesk = gltf.scene.getObjectByName("Desk_Walnut"); if (authoredDesk) authoredDesk.visible = false;
      lifecycle.desk = createDesk(); scene.add(lifecycle.desk.desk, lifecycle.desk.contact, lifecycle.desk.occlusion);
      const ambient = new AmbientLight("#ffffff", .46);
      const key = new DirectionalLight("#ffffff", 2.6); key.position.set(-3.4, 7, -1.8); key.castShadow = true;
      const fill = new DirectionalLight("#f1f4ff", .34); fill.position.set(3, 5, 2.4);
      lifecycle.shadowLight = key;
      key.shadow.mapSize.set(2048, 2048); key.shadow.camera.left = -4.6; key.shadow.camera.right = 4.6;
      key.shadow.camera.top = 3.6; key.shadow.camera.bottom = -3.6; key.shadow.radius = 3;
      key.shadow.normalBias = 0.0005; key.shadow.bias = -0.00002;
      scene.add(ambient, key, fill);
      // Only the binder's metal hardware reflects a studio environment.
      const metals: MeshStandardMaterial[] = [];
      gltf.scene.traverse(node => {
        if (!(node instanceof Mesh)) return;
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
          if (material instanceof MeshStandardMaterial && material.metalness > .5 && !metals.includes(material)) metals.push(material);
        }
      });
      if (metals.length) {
        const generator = new PMREMGenerator(renderer);
        const room = new RoomEnvironment();
        // fromScene would link its programs synchronously, stalling the GPU
        // process (and every frame on screen) for the whole driver compile.
        try {
          await compileEnvironmentPrograms(renderer, generator, room);
          if (!lifecycle.cancelled && !lifecycle.drawFailed) lifecycle.environment = generator.fromScene(room, .035);
        } finally {
          room.traverse(node => { if (node instanceof Mesh) { node.geometry.dispose(); (Array.isArray(node.material) ? node.material : [node.material]).forEach(material => material.dispose()); } });
          generator.dispose();
        }
        if (lifecycle.cancelled || lifecycle.drawFailed || !lifecycle.environment) return;
        for (const material of metals) { material.envMap = lifecycle.environment.texture; material.envMapIntensity = .85; material.needsUpdate = true; }
      }

  return {
    scene,
  };
}
