import { Box3, LoadingManager, type Group, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import assetUrl from "../../../assets/thompson-falls-v13.glb?url";
import { afterLoaderPaint } from "../../../startup/startup";
import { measureStartupAsync, measureStartupStage, startStartupStage } from "../../../startup/diagnostics/startupDiagnostics";
import { inspectBlenderGlb, type GlbPreflight } from "./blenderAssetContract";
import { disposeBlenderScene, indexBlenderObject, validateExpansionRoot, type BlenderSceneIndex } from "../../scene/blenderScene";
import { beginBlenderReport, blenderStage, BlenderStartupError, noteBlenderStage } from "../diagnostics/blenderDiagnostics";
import { buildForest, type Forest } from "../../world/environment/vegetation/forest/blenderForest";
import { buildClearing, type Clearing } from "../../world/environment/vegetation/blenderClearing";
import { applyLookMaterials, type LookReport } from "../../world/environment/light/blenderLook";
import { applySiteLayout, repairOcclusionTexture, type SiteLayoutReport } from "../../world/site/layout/blenderLayout";

export interface BlenderAsset {
  scene: Group; index: BlenderSceneIndex; preflight: GlbPreflight;
  /** Camera-LOD forest regrouped from the exported instances (V13). */
  forest: Forest;
  /** V16 pre-expansion trees and brush and the 2025 clearing's log deck (date-driven). */
  clearing: Clearing;
  /** Blender-authored actor library, detached from the scene and cloned per actor. */
  actors: Object3D | null;
  look: LookReport;
  /** V15 photo-fitted layout corrections applied at load. */
  site: SiteLayoutReport;
}
/** The library rides in the same GLB but is never drawn in place. */
export function detachActorLibrary(scene: Object3D): Object3D | null {
  let library: Object3D | null = null;
  scene.traverse(object => { if (!library && object.userData.foundryActorLibrary) library = object; });
  const found = library as Object3D | null;
  if (found) { found.parent?.remove(found); found.updateMatrixWorld(true); }
  return found;
}
const cancelled = () => new DOMException("Foundry asset load cancelled", "AbortError");
function assertLive(signal: AbortSignal) { if (signal.aborted) throw cancelled(); }

export function assetTaskYield(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    assertLive(signal);
    const cancel = () => { clearTimeout(timer); reject(cancelled()); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(); }, 0);
    signal.addEventListener("abort", cancel, { once: true });
  });
}

/** Separate worker failures from an invalid export/network response: only worker
 * unavailability gets a fetch fallback. A bad asset must select the rollback. */
async function fetchAsset(signal: AbortSignal): Promise<{ buffer: ArrayBuffer; preflight: GlbPreflight }> {
  assertLive(signal);
  try {
    return await new Promise((resolve, reject) => {
      let worker: Worker;
      noteBlenderStage("worker-start");
      try { worker = measureStartupStage("blender-worker-start", () => new Worker(new URL("./blenderAssets.worker.ts", import.meta.url), { type: "module" })); }
      catch { reject(new Error("worker-unavailable")); return; }
      const finish = () => { worker.terminate(); signal.removeEventListener("abort", cancel); };
      const cancel = () => { finish(); reject(cancelled()); };
      signal.addEventListener("abort", cancel, { once: true });
      worker.onmessage = event => {
        if (event.data.progress) { noteBlenderStage(event.data.progress.stage, event.data.progress.details); return; }
        finish();
        if (event.data.error) reject(new BlenderStartupError(event.data.stage ?? "asset-fetch", event.data.error, { transport: "worker" }));
        else resolve(event.data);
      };
      worker.onerror = event => { event.preventDefault(); finish(); reject(new Error("worker-unavailable")); };
      worker.onmessageerror = () => { finish(); reject(new Error("worker-unavailable")); };
      worker.postMessage({ url: new URL(assetUrl, location.href).href });
    });
  } catch (error) {
    assertLive(signal);
    if (!(error instanceof Error) || error.message !== "worker-unavailable") throw error;
    await afterLoaderPaint(signal);
    const buffer = await blenderStage("asset-fetch", async () => {
      const response = await fetch(assetUrl, { signal });
      noteBlenderStage("asset-fetch", { transport: "document", status: response.status, workerUnavailable: true });
      if (!response.ok) throw new Error(`Foundry asset request failed (${response.status})`);
      return response.arrayBuffer();
    });
    await assetTaskYield(signal);
    return { buffer, preflight: await blenderStage("glb-preflight", async () => inspectBlenderGlb(buffer), { bytes: buffer.byteLength }) };
  }
}

/** The native r186 EXT_mesh_gpu_instancing implementation is retained. A loader
 * plugin schedules mesh assembly across tasks, and native ImageBitmap decoding
 * stays asynchronous. No procedural landscape is prepared in Blender mode. */
export async function loadBlenderAssets(signal: AbortSignal): Promise<BlenderAsset> {
  beginBlenderReport(assetUrl, true);
  noteBlenderStage("asset-url");
  await afterLoaderPaint(signal);
  const { buffer, preflight } = await measureStartupAsync("blender-fetch-preflight", () => fetchAsset(signal), undefined, signal);
  assertLive(signal);
  noteBlenderStage("glb-preflight", { bytes: preflight.bytes, nodes: preflight.nodes, instancingNodes: preflight.instancingNodes });
  const manager = new LoadingManager();
  let failedTexture = false;
  // GLTFLoader can otherwise resolve with null textures after image failures.
  manager.onError = () => { failedTexture = true; };
  const loader = new GLTFLoader(manager);
  // Once parsing starts, let its owned resources reach a complete disposable
  // scene even if navigation cancels. No canvas/GPU is created before it returns.
  const parsingSignal = new AbortController().signal;
  loader.register(parser => {
    let queue = Promise.resolve(), count = 0;
    return { name: "ANTIMONKEY_cooperative_meshes", loadMesh(index) {
      // Serializing initiation (not texture downloads) bounds each CPU batch.
      const scheduled = queue.then(async () => { if (count++ % 8 === 0) await assetTaskYield(parsingSignal); });
      queue = scheduled;
      return scheduled.then(() => parser.loadMesh(index));
    } };
  });
  let scene: Group | undefined;
  let library: Object3D | null = null;
  let indexed = () => {};
  try {
    const gltf = await blenderStage("gltf-parse", () => measureStartupAsync("blender-gltf-decode", () => loader.parseAsync(buffer, ""), undefined, signal));
    scene = gltf.scene;
    assertLive(signal);
    if (failedTexture) throw new BlenderStartupError("gltf-parse", "An embedded GLB texture could not be decoded; see the preceding Three.js resource error.");
    indexed = startStartupStage("blender-scene-index", undefined, signal);
    noteBlenderStage("scene-index");
    validateExpansionRoot(scene);
    const actors = library = detachActorLibrary(scene);
    // V15: photo-fitted layout corrections, before indexing so construction, picking and shadows see them.
    const site = measureStartupStage("blender-site-layout", () => applySiteLayout(scene!));
    const index: BlenderSceneIndex = { objects: [], roofs: [], zones: new Map(), materials: new Set(), pickBlockers: [], bounds: new Box3() };
    const objects: Group[] = [];
    scene.traverse(object => objects.push(object as Group));
    for (let offset = 0; offset < objects.length; offset += 48) {
      await assetTaskYield(signal);
      for (const object of objects.slice(offset, offset + 48)) indexBlenderObject(index, object);
    }
    if (!index.roofs.length || !index.zones.has("smelting") || !index.zones.has("legacy")) throw new Error("Foundry semantic node mapping is incomplete");
    await assetTaskYield(signal);
    // Forest regrouping and material policy are CPU-only (no GPU objects exist yet).
    const forest = await measureStartupAsync("blender-forest", () => buildForest(scene!, () => assetTaskYield(signal)), undefined, signal);
    if (!forest.trees.length || !forest.sets.length) throw new Error("Foundry forest instances are missing");
    const clearing = measureStartupStage("blender-clearing", () => buildClearing(forest));
    for (const mesh of site.casters) mesh.castShadow = true;
    const look = applyLookMaterials(scene);
    if (look.groundTexture) measureStartupStage("blender-occlusion-repair", () => repairOcclusionTexture(look.groundTexture!, site.footprints));
    scene.updateMatrixWorld(true);
    return { scene, index, preflight, forest, clearing, actors, look, site: site.report };
  } catch (error) {
    if (scene) disposeBlenderScene(scene);
    if (library) disposeBlenderScene(library);
    if (error instanceof BlenderStartupError || (error instanceof Error && error.name === "AbortError")) throw error;
    throw new BlenderStartupError("scene-index", error);
  }
  finally { indexed(); }
}
