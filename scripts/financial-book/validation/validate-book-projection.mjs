import { OrthographicCamera,Vector3 } from "three";

export async function validateBookProjectionAndResidency({
  controller, drive, bookCameraHalfHeight, conserved, pageTextures, PageTextureResidency, physics,
  spreads, pageMeshes, bookConfig, gltf, need,
}) {
  // Project actual deformed vertices at the fixed runtime camera, including
  // packet depth and all six sheet-owned physical tabs; no browser is involved.
  controller.navigate(0); drive(physics.durationSeconds * 2 + .001);
  controller.navigate(spreads.length - 1);
  const cameraClearance = [];
  for (const [width, height] of [[960, 620], [1280, 800], [1560, 900]]) {
    const aspect = width / height, halfHeight = bookCameraHalfHeight(aspect);
    const camera = new OrthographicCamera(-halfHeight * aspect, halfHeight * aspect, halfHeight, -halfHeight, 8, 22);
    camera.position.set(0, 14, .9); camera.lookAt(0, .13, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
    let maximumX = 0, maximumY = 0, minimumZ = Infinity, maximumZ = -Infinity;
    for (let pose = 0; pose <= 108; pose++) {
      if (pose) controller.update(physics.durationSeconds / 108);
      for (const mesh of [...pageMeshes, ...bookConfig.chapterNavigation().map(chapter => gltf.scene.getObjectByName('Tab_' + chapter.id))]) {
        for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
          const projected = mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld).project(camera);
          maximumX = Math.max(maximumX, Math.abs(projected.x)); maximumY = Math.max(maximumY, Math.abs(projected.y));
          minimumZ = Math.min(minimumZ, projected.z); maximumZ = Math.max(maximumZ, projected.z);
        }
      }
    }
    need(maximumX < 1 && maximumY < 1, `Fixed camera crops a raised packet/tab at ${width}x${height}: ${maximumX}, ${maximumY}.`);
    need(minimumZ > -1 && maximumZ < 1, 'Fixed camera near/far planes clip the physical book.');
    cameraClearance.push({ width, height, halfHeight, maximumProjectedAbsoluteX: maximumX, maximumProjectedAbsoluteY: maximumY, minimumProjectedZ: minimumZ, maximumProjectedZ: maximumZ });
    controller.navigate(0); drive(physics.durationSeconds + .001); controller.navigate(spreads.length - 1);
  }
  for (let request = 0; request < 500; request++) {
    const phase = controller.state.frame().active?.progress;
    controller.navigate(request % spreads.length);
    if (phase !== undefined) need(controller.state.frame().active?.progress === phase, 'Rapid multi-chapter navigation reset a physical phase.');
    controller.update(.007); conserved();
  }
  controller.navigate(0); drive(physics.durationSeconds * (spreads.length + 1));
  need(controller.state.frame().settledSpread === 0 && !controller.state.frame().active, 'Multi-chapter reverse traversal did not return to the opening.');
  const retained = new Map(pageTextures);
  for (const id of pageTextures.keys()) if (!controller.requiredPageIds().includes(id)) pageTextures.delete(id);
  controller.navigate(spreads.length - 1);
  const waitingPhase = controller.state.frame().active.progress; controller.update(.1);
  need(controller.state.frame().active.progress === waitingPhase && !controller.texturesReady, 'A turn advanced while its adjacent page content was unavailable.');
  for (const [id, texture] of retained) pageTextures.set(id, texture);
  need(controller.refresh(), 'Controller did not resume after lazy page generation.');
  let liveMaps = 0, peakMaps = 0;
  const residency = new PageTextureResidency(async id => { liveMaps++; peakMaps = Math.max(peakMaps, liveMaps); return id; }, () => { liveMaps--; });
  for (let spread = 0; spread < 100; spread++) { await residency.ensure([spread * 2, spread * 2 + 1, spread * 2 + 2, spread * 2 + 3]); await residency.ensure([spread * 2 + 2, spread * 2 + 3]); }
  residency.dispose(); need(peakMaps === 4 && liveMaps === 0, 'Page texture lifecycle exceeds four resources or leaks on disposal.');
  return { cameraClearance, peakMaps, liveMaps };
}
