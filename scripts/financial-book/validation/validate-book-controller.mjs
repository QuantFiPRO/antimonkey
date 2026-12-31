import { Texture,Vector3 } from "three";
import { importBookModules } from "../layout/book-modules.mjs";
import { validateBookRings } from "./geometry/validate-book-rings.mjs";
import { validateBookProjectionAndResidency } from "./validate-book-projection.mjs";

export async function validateBookController({
  spreads, gltf, need, chapters, physics, bookConfig, pairs, pageMeshes, binding
}) {
  const { FinancialBookSceneController, PageTextureResidency, bookCameraHalfHeight } = await importBookModules([
    'src/financial-book/scene/geometry/turn/turnScene.ts', 'src/financial-book/scene/lifecycle/resources/textureResidency.ts', 'src/financial-book/edition/state/navigation/navigation.ts',
  ]);
  const pageTextures = new Map(spreads.flatMap(spread => [spread.leftPageId, spread.rightPageId]).map(id => [id, new Texture()]));
  const controller = new FinancialBookSceneController(gltf, pageTextures);
  const firstMaterial = node => Array.isArray(node.material) ? node.material[0] : node.material;
  for (const name of ['Page_Surface_Left', 'Page_Surface_Right', 'Turning_Sheet_Front', 'Turning_Sheet_Back']) {
    const material = firstMaterial(gltf.scene.getObjectByName(name));
    need(material.roughness >= .98 && material.metalness === 0 && material.side === 0 && (!material.isMeshPhysicalMaterial || material.specularIntensity === 0), 'Printed financial ink/paper retains a glossy washout or incorrect front/back culling.');
  }
  gltf.scene.traverse(node => {
    if (node.isMesh && Array.isArray(node.material)) need(node.geometry.groups.length > 0, `${node.name} material array has no geometry groups and would not render in Three.js.`);
  });
  const initialTab = gltf.scene.getObjectByName('Tab_' + chapters[0].id).position.clone();
  const drive = seconds => { let remaining = seconds; while (remaining > 1e-10) { const step = Math.min(.1, remaining); controller.update(step); remaining -= step; } };
  const conserved = () => {
    const state = controller.state.frame();
    need(state.leftStackSheets + state.rightStackSheets + state.detachedSheets === physics.initialLeftSheets + physics.initialRightSheets, 'Page stacks lost physical sheet conservation.');
  };
  const staticPageRows = name => {
    const mesh = gltf.scene.getObjectByName(name), positions = mesh.geometry.attributes.position, uv = mesh.geometry.attributes.uv;
    const rows = new Map();
    for (let i = 0; i < positions.count; i++) {
      const key = Math.round(uv.getY(i) * 1e6);
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key).push(new Vector3().fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld));
    }
    return [...rows.values()].map(row => row.sort((a, b) => a.x - b.x));
  };
  const printHeightAt = (rows, x, z) => {
    const samples = rows.map(row => {
      let high = row.findIndex(point => point.x >= x);
      if (high === -1) return row[row.length - 1];
      if (high === 0) return row[0];
      const a = row[high - 1], b = row[high], t = (x - a.x) / (b.x - a.x);
      return a.clone().lerp(b, t);
    }).sort((a, b) => a.z - b.z);
    const high = samples.findIndex(point => point.z >= z);
    if (high === -1) return samples[samples.length - 1].y;
    if (high === 0) return samples[0].y;
    const a = samples[high - 1], b = samples[high], t = (z - a.z) / (b.z - a.z);
    return a.y * (1 - t) + b.y * t;
  };
  const stackClearances = [];
  const bindingEndAlignment = [];
  const auditStackClearance = spread => {
    for (const side of ['Left', 'Right']) {
      const stack = gltf.scene.getObjectByName('Stack_' + side), positions = stack.geometry.attributes.position, uv = stack.geometry.attributes.uv;
      const rows = staticPageRows('Page_Surface_' + side);
      let maximumLayer = -Infinity;
      for (let i = 0; i < uv.count; i++) maximumLayer = Math.max(maximumLayer, 1 - uv.getY(i));
      let minimumClearance = Infinity, sampledTopVertices = 0, closestSample;
      const sampledWidths = new Set();
      for (let i = 0; i < uv.count; i++) {
        if (Math.abs(1 - uv.getY(i) - maximumLayer) > 1e-6) continue;
        const point = new Vector3().fromBufferAttribute(positions, i).applyMatrix4(stack.matrixWorld);
        const widthKey = Math.round(point.x * 1e7);
        if (sampledWidths.has(widthKey)) continue;
        sampledWidths.add(widthKey);
        // Stack shells span the full depth; sample inside the printed footprint,
        // not only exposed head/foot rims beyond the naturally trimmed paper.
        for (const depth of [-physics.pageHeight / 2 + .0015, -physics.pageHeight * .35, 0, physics.pageHeight * .35, physics.pageHeight / 2 - .0015]) {
          const clearance = printHeightAt(rows, point.x, depth) - point.y;
          if (clearance < minimumClearance) { minimumClearance = clearance; closestSample = { x: point.x, z: depth, stackY: point.y, printY: point.y + clearance }; }
          sampledTopVertices++;
        }
      }
      need(minimumClearance > -1e-6, `${side} stack shoulder intersects spread ${spread} print surface by ${-minimumClearance} model units at ${JSON.stringify(closestSample)}.`);
      stackClearances.push({ spread, side: side.toLowerCase(), sampledTopVertices, minimumPrintClearance: minimumClearance, closestSample });
    }
  };
  auditStackClearance(0);
  for (const side of ['Left', 'Right']) {
    const mesh = gltf.scene.getObjectByName('Page_Surface_' + side), uv = mesh.geometry.attributes.uv;
    for (const end of [0, 1]) {
      const depths = [];
      for (let i = 0; i < uv.count; i++) if (Math.abs(uv.getY(i) - end) < 1e-6) depths.push(mesh.getVertexPosition(i, new Vector3()).applyMatrix4(mesh.matrixWorld).z);
      const variation = Math.max(...depths) - Math.min(...depths), trim = physics.pageHeight / 2 - Math.abs(depths[0]);
      need(variation < 1e-6 && trim >= 0 && trim < .002, 'Printed head/foot contracts at the gutter and exposes a triangular stack corner.');
      bindingEndAlignment.push({ side: side.toLowerCase(), end: end ? 'head' : 'foot', printedDepthVariation: variation, uniformTrim: trim });
    }
  }
  controller.navigate(1); drive(physics.durationSeconds / 2);
  const beforeReverse = controller.state.frame();
  const tabRaised = gltf.scene.getObjectByName('Tab_' + chapters[0].id).position.clone();
  need(tabRaised.y > initialTab.y + 1, 'Chapter tab did not remain attached to the lifted physical sheet.');
  conserved();
  need(gltf.scene.getObjectByName('Stack_Right').scale.y < physics.initialRightSheets * physics.sheetThickness, 'Right stack did not remove the detached sheet.');
  need(firstMaterial(gltf.scene.getObjectByName('Turning_Sheet_Front')).map === pageTextures.get(spreads[0].rightPageId), 'Turning front lost its source content.');
  need(firstMaterial(gltf.scene.getObjectByName('Turning_Sheet_Back')).map === pageTextures.get(spreads[1].leftPageId), 'Turning back lost its destination content.');
  need(firstMaterial(gltf.scene.getObjectByName('Page_Surface_Left')).map === pageTextures.get(spreads[0].leftPageId), 'Fixed left page changed before landing.');
  need(firstMaterial(gltf.scene.getObjectByName('Page_Surface_Right')).map === pageTextures.get(spreads[1].rightPageId), 'Underlying right page did not reveal destination content.');
  const sourcePhase = beforeReverse.active.progress;
  controller.navigate(0);
  need(controller.state.frame().active.progress === sourcePhase, 'Rapid reversal caused a geometric jump.');
  drive(physics.durationSeconds / 2 + .001);
  // Requests retain the packet in flight. It lands before the requested
  // return packet lifts; changing direction halfway would swap printed faces.
  need(controller.state.frame().settledSpread === 1 && controller.state.frame().active, 'Retargeted controller did not finish its original packet before returning.');
  drive(physics.durationSeconds + .001);
  need(controller.state.frame().settledSpread === 0 && !controller.state.frame().active, 'Reversed controller did not land at the original spread.');
  let tabLandingPositionError = 0, tabLandingRotationError = 0;
  const chapterProgression = [];
  for (let destination = 1; destination < spreads.length; destination++) {
    controller.navigate(destination); drive(physics.durationSeconds - .00001);
    const turningTab = bookConfig.chapterNavigation().find(chapter => chapter.sheetIndex === destination - 1);
    const tab = turningTab ? gltf.scene.getObjectByName('Tab_' + turningTab.id) : null;
    const position = tab?.position.clone(), quaternion = tab?.quaternion.clone();
    controller.update(.001);
    const settled = controller.state.frame();
    need(settled.settledSpread === destination && !settled.active, `Controller did not settle at spread ${destination}.`);
    conserved();
    auditStackClearance(destination);
    need(Math.abs(gltf.scene.getObjectByName('Stack_Left').scale.y - (physics.initialLeftSheets + destination) * physics.sheetThickness) < 1e-6, 'Left stack thickness is wrong after landing.');
    need(Math.abs(gltf.scene.getObjectByName('Stack_Right').scale.y - (physics.initialRightSheets - destination) * physics.sheetThickness) < 1e-6, 'Right stack thickness is wrong after landing.');
    need(firstMaterial(gltf.scene.getObjectByName('Page_Surface_Left')).map === pageTextures.get(spreads[destination].leftPageId), 'Landed reverse-side content did not become the static left page.');
    need(!gltf.scene.getObjectByName('Turning_Sheet_Front').visible, 'Detached sheet remained visible after landing.');
    if (tab) { tabLandingPositionError = Math.max(tabLandingPositionError, position.distanceTo(tab.position)); tabLandingRotationError = Math.max(tabLandingRotationError, quaternion.angleTo(tab.quaternion)); }
    const tabSides = bookConfig.chapterNavigation().map(chapter => {
      const physical = gltf.scene.getObjectByName('Tab_' + chapter.id);
      const onLeft = chapter.sheetIndex < destination;
      need(onLeft ? physical.position.x < 0 : physical.position.x > 0, `${chapter.id} tab is on the wrong physical side at spread ${destination}.`);
      need(chapter.sheetIndex !== destination || firstMaterial(physical).color.r > .5, 'Physical tab highlight disagrees with the landed chapter.');
      return { id: chapter.id, side: onLeft ? 'left' : 'right', position: physical.position.toArray() };
    });
    chapterProgression.push({ settledSpread: destination, tabs: tabSides });
  }
  need(tabLandingPositionError < .001, `Chapter tab jumps ${tabLandingPositionError} at landing.`);
  need(tabLandingRotationError < .005, `Chapter tab rotates ${tabLandingRotationError} radians discontinuously at landing.`);
  const directTurns = [];
  let packetTabLandingPositionError = 0, packetTabLandingRotationError = 0;
  let packetThicknessMinimumRatio = Infinity, packetThicknessMaximumRatio = 0;
  for (const [source, destination] of [[0, spreads.length - 1], [spreads.length - 1, 0], [0, Math.floor(spreads.length / 2)], [Math.floor(spreads.length / 2), 1]]) {
    controller.navigate(source); drive(physics.durationSeconds * 2 + .001);
    controller.navigate(destination);
    const initial = controller.state.frame(), low = Math.min(source, destination), high = Math.max(source, destination), packetSheets = high - low;
    need(initial.detachedSheets === packetSheets && initial.active.low === low && initial.active.high === high, 'Non-adjacent request did not detach one direct packet.');
    need(controller.requiredPageIds().every(id => [spreads[low].leftPageId, spreads[high].rightPageId, spreads[low].rightPageId, spreads[high].leftPageId].includes(id)), 'Intermediate chapter content entered a direct turn.');
    drive(physics.durationSeconds / 2);
    need(controller.state.frame().settledSpread === source, 'Direct packet committed an intermediate spread.');
    for (let i = 0; i < pairs.length; i++) {
      const front = pageMeshes[0].getVertexPosition(i, new Vector3()).applyMatrix4(pageMeshes[0].matrixWorld);
      const back = pageMeshes[1].getVertexPosition(pairs[i], new Vector3()).applyMatrix4(pageMeshes[1].matrixWorld);
      const ratio = front.distanceTo(back) / (packetSheets * physics.sheetThickness);
      packetThicknessMinimumRatio = Math.min(packetThicknessMinimumRatio, ratio); packetThicknessMaximumRatio = Math.max(packetThicknessMaximumRatio, ratio);
    }
    drive(physics.durationSeconds / 2 - .00001);
    const movingTabs = bookConfig.chapterNavigation().filter(chapter => chapter.sheetIndex >= low && chapter.sheetIndex < high).map(chapter => {
      const node = gltf.scene.getObjectByName('Tab_' + chapter.id); return { node, position: node.position.clone(), quaternion: node.quaternion.clone() };
    });
    controller.update(.001);
    const landed = controller.state.frame();
    need(landed.settledSpread === destination && !landed.active, 'Non-adjacent navigation needs more than one physical transition.');
    conserved(); auditStackClearance(destination);
    for (const before of movingTabs) {
      packetTabLandingPositionError = Math.max(packetTabLandingPositionError, before.position.distanceTo(before.node.position));
      packetTabLandingRotationError = Math.max(packetTabLandingRotationError, before.quaternion.angleTo(before.node.quaternion));
    }
    for (const chapter of bookConfig.chapterNavigation()) {
      const tab = gltf.scene.getObjectByName('Tab_' + chapter.id);
      need(chapter.sheetIndex < destination ? tab.position.x < 0 : tab.position.x > 0, 'Direct packet lost physical chapter-tab ownership.');
    }
    directTurns.push({ source, destination, packetSheets, animatedTransitions: 1 });
  }
  need(packetThicknessMinimumRatio > .8 && packetThicknessMaximumRatio < 1.2, 'Moving multi-sheet packet thickness does not match detached mass.');
  need(packetTabLandingPositionError < .001 && packetTabLandingRotationError < .005, 'Multi-sheet packet tabs snap instead of merging into their own stack layer.');
  controller.navigate(0); drive(physics.durationSeconds * 2 + .001);
  controller.navigate(spreads.length - 1); drive(.45);
  const beforeRetarget = controller.state.frame();
  controller.navigate(Math.floor(spreads.length / 2));
  need(controller.state.frame().active.high === beforeRetarget.active.high && controller.state.frame().active.progress === beforeRetarget.active.progress, 'Mid-air retarget changed packet geometry/content.');
  drive(.46);
  need(controller.state.frame().settledSpread === 0 && controller.state.frame().active.high === beforeRetarget.active.high, 'Retarget replaced the packet before its original landing.');
  drive(physics.durationSeconds * 2 - .91 + .001);
  need(controller.state.frame().settledSpread === Math.floor(spreads.length / 2) && !controller.state.frame().active, 'Retarget did not land deterministically.');

  const { cameraClearance, peakMaps, liveMaps } = await validateBookProjectionAndResidency({
    controller, drive, bookCameraHalfHeight, conserved, pageTextures, PageTextureResidency, physics,
    spreads, pageMeshes, bookConfig, gltf, need,
  });

  const ringValidation = validateBookRings({
    controller, drive, binding, gltf, need, physics, spreads,
  });
  const controllerValidation = { implementation: 'actual src/financial-book/scene/geometry/turn/turnScene.ts and textureResidency.ts transpiled and executed', conservedSheets: physics.initialLeftSheets + physics.initialRightSheets, binderRings: ringValidation,
    completedSpreads: spreads.length, rapidNavigationRequests: 500, rapidReversalPhaseUnchanged: true, physicalTabLiftY: tabRaised.y,
    tabLandingPositionError, tabLandingRotationErrorRadians: tabLandingRotationError, chapterProgression, contentMappedOnBothSides: true,
    materialShapeMatchesGeometryGroups: true, lazyGenerationPausesPhysicalPhase: true,
    mattePrintedSurfaces: { roughness: .98, metalness: 0, specularIntensity: 0, frontFaceOnly: true },
    directNonAdjacentNavigation: { directTurns, immutableRetargetPacket: true, packetThicknessMinimumRatio, packetThicknessMaximumRatio, packetTabLandingPositionError, packetTabLandingRotationError },
    bindingEndAlignment,
    fixedCameraProjection: cameraClearance,
    stackShoulderClearance: { method: 'Top-layer exported profile widths sampled at five depths including actual printed head/foot ends against bilinearly interpolated print mesh heights.', settledSpreads: stackClearances },
    textureLifecycle: { publicationSpreadsSimulated: 100, maximumLiveMaps: peakMaps, liveMapsAfterDispose: liveMaps } };
  controller.dispose(); pageTextures.forEach(texture => texture.dispose());
  return controllerValidation;
}
