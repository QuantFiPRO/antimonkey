import { validateBookController } from "./validate-book-controller.mjs";
import { inspectSheetDeformation } from "./geometry/validate-sheet-deformation.mjs";
/** CPU-only Three.js and Khronos audit. Does not launch Antimonkey or a browser. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { AnimationMixer,LoopOnce,Vector3 } from 'three';
import { importBookConfig } from '../layout/book-modules.mjs';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const need = (condition, reason) => { if (!condition) throw new Error(reason); };
const { values, positionals } = parseArgs({
  args: process.argv.slice(2), strict: true, allowPositionals: true,
  options: { asset: { type: 'string' }, report: { type: 'string' }, 'validator-path': { type: 'string' }, 'require-khronos': { type: 'boolean', default: false } },
});
need(positionals.length <= 1, 'Pass at most one GLB path.');
need(values.asset === undefined || values.asset.length > 0 && positionals.length === 0, '--asset requires one non-empty path and cannot be combined with a positional path.');
need(values.report === undefined || values.report.length > 0 && values.report.endsWith('.json'), '--report requires a non-empty .json output path.');
need(values['validator-path'] === undefined || values['validator-path'].length > 0, '--validator-path requires a non-empty module path.');
const file = path.resolve(repo, values.asset ?? positionals[0] ?? 'references/financial-book/blender-v7/financial-book-v7.glb');
const output = values.report ? path.resolve(repo, values.report) : null;
const requireKhronos = values['require-khronos'];
const bookConfig = await importBookConfig();
const { FINANCIAL_BOOK_GEOMETRY: physics, FINANCIAL_BOOK_SPREADS: spreads, FINANCIAL_BOOK_CHAPTERS: chapters, FINANCIAL_BOOK_BINDING: binding } = bookConfig;
const bytes = fs.readFileSync(file);
need(bytes.readUInt32LE(0) === 0x46546c67 && bytes.readUInt32LE(4) === 2, 'Asset is not GLB 2.0.');
need(bytes.length === bytes.readUInt32LE(8), 'GLB length is invalid.');
const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
need(!(json.buffers ?? []).some(buffer => buffer.uri), 'GLB has external buffers.');
const allowedImages = new Set(['desk-normal', 'desk-walnut', 'desk-orm', 'leather-normal', 'leather-charcoal', 'leather-orm', 'paper-normal', 'paper-ivory']);
need((json.images ?? []).every(image => allowedImages.has(image.name) && !image.uri), 'Book GLB may contain only generated PBR wood/leather/paper textures.');
need(!/pb_auth|password|credential|[A-Za-z]:\\|file:\/\/|\\Users\\|\/home\//i.test(JSON.stringify(json)), 'Private metadata leaked into the GLB.');
need(bytes.length < 16 * 2 ** 20, 'Book geometry exceeded the 16 MiB audit budget.');

// Only image dimensions are stubbed. Numerical geometry and animation use the actual installed loader.
globalThis.self = globalThis;
const imageDimensions = [];
globalThis.createImageBitmap = async blob => {
  const data = Buffer.from(await blob.arrayBuffer()); let width = 0, height = 0;
  if (data.subarray(1, 4).toString() === 'PNG') { width = data.readUInt32BE(16); height = data.readUInt32BE(20); }
  else if (data[0] === 255 && data[1] === 216) {
    for (let at = 2; at + 9 < data.length;) {
      if (data[at] !== 255) { at++; continue; }
      const marker = data[at + 1];
      if ([192, 193, 194].includes(marker)) { height = data.readUInt16BE(at + 5); width = data.readUInt16BE(at + 7); break; }
      if ([216, 217].includes(marker)) { at += 2; continue; }
      at += 2 + data.readUInt16BE(at + 2);
    }
  }
  need(width > 0 && height > 0, 'Invalid generated texture image header.');
  imageDimensions.push({ width, height });
  return { width, height, close() {} };
};
const loadStart = performance.now();
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
const loaderMs = performance.now() - loadStart;
gltf.scene.updateMatrixWorld(true);
const requiredNames = ['Page_Surface_Left', 'Page_Surface_Right', 'Turning_Sheet_Front', 'Turning_Sheet_Back', 'Turning_Sheet_Edge', 'Stack_Left', 'Stack_Right', ...bookConfig.chapterNavigation().map(chapter => 'Tab_' + chapter.id)];
requiredNames.forEach(name => need(gltf.scene.getObjectByName(name), `Missing independent ${name} node.`));
const pageMeshes = ['Turning_Sheet_Front', 'Turning_Sheet_Back', 'Turning_Sheet_Edge'].map(name => {
  const root = gltf.scene.getObjectByName(name); let mesh;
  root.traverse(node => { if (!mesh && node.isMesh) mesh = node; });
  need(mesh, `No mesh under ${name}.`);
  need(mesh.geometry.morphAttributes.position?.length === physics.morphPoseCount, `${name}: expected ${physics.morphPoseCount} morph poses.`);
  need(mesh.morphTargetInfluences?.length === physics.morphPoseCount, `${name}: Three.js did not create morph weights.`);
  need(mesh.geometry.morphAttributes.normal?.length === physics.morphPoseCount, `${name}: exported morph normals are required for moving physical shading.`);
  return mesh;
});
const clip = gltf.animations.find(animation => animation.name === 'PageTurn');
need(clip, 'Export needs a combined PageTurn animation clip.');
need(Math.abs(clip.duration - physics.durationSeconds) < 0.025, `Unexpected page-turn duration ${clip.duration}.`);
need(clip.tracks.length === 3 && clip.tracks.every(track => track.name.endsWith('.morphTargetInfluences')), 'PageTurn must animate all 3 sheet surfaces.');
const mixer = new AnimationMixer(gltf.scene), action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
action.clampWhenFinished = true; action.play();
const point = new Vector3();
const sample = progress => {
  action.enabled = true; action.paused = false;
  mixer.setTime(progress * clip.duration); gltf.scene.updateMatrixWorld(true);
  return pageMeshes.map(mesh => {
    need(mesh.morphTargetInfluences.every(value => Number.isFinite(value) && value >= -1e-6 && value <= 1 + 1e-6), `${mesh.name} invalid animation weights.`);
    let maxX = -Infinity, minX = Infinity, maxY = -Infinity, minY = Infinity;
    const positions = [];
    for (let index = 0; index < mesh.geometry.attributes.position.count; index++) {
      mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld);
      need(point.toArray().every(Number.isFinite), `${mesh.name} non-finite deformed vertex.`);
      minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x); minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
      positions.push(...point.toArray());
    }
    return { name: mesh.name, bounds: { minX, maxX, minY, maxY }, positions, weights: [...mesh.morphTargetInfluences] };
  });
};
const start = sample(0), raised = sample(0.5), landed = sample(1);
need(start[0].bounds.maxX > 2.5 && start[0].bounds.minX >= -0.05, 'Page did not start on the right.');
need(landed[0].bounds.minX < -2.5 && landed[0].bounds.maxX <= 0.05, 'Page did not land on the left.');
need(raised[0].bounds.maxY > start[0].bounds.maxY + 1, 'Page midpoint has no physical lift.');
need(Math.abs(raised[0].bounds.maxY - raised[1].bounds.maxY) < 0.005, 'Front/back surfaces separated during turn.');
const sampledPoses = physics.morphPoseCount * 4 + 1;
for (let index = 0; index < sampledPoses; index++) sample(index / (sampledPoses - 1));
// Reverse through exactly the same poses: no quaternion/weight accumulation and no endpoint wrapping.
const midBefore = sample(0.37);
sample(1); sample(0.8); sample(0.2);
const midAfter = sample(0.37);
let reverseError = 0;
midBefore.forEach((surface, index) => surface.positions.forEach((value, vertex) => { reverseError = Math.max(reverseError, Math.abs(value - midAfter[index].positions[vertex])); }));
need(reverseError < 1e-7, 'Reverse sampling does not reproduce the same sheet geometry.');
const reset = sample(0);
need(reset[0].positions.every((value, index) => Math.abs(value - start[0].positions[index]) < 1e-7), 'Turn state cannot return to its original geometry.');

const { pairs, deformationValidation } = inspectSheetDeformation({ pageMeshes, physics, sample, start, need });

// Bundle the actual TypeScript controller, not a duplicated validator implementation.
// Three.js stays external, so the controller and this loader share one installed copy.
  const controllerValidation = await validateBookController({
    spreads, gltf, need, chapters, physics, bookConfig, pairs, pageMeshes, binding
  });

let triangles = 0, draws = 0, idleTriangles = 0, idleDraws = 0, meshes = 0;
const geometry = new Set(), materials = new Set();
gltf.scene.traverse(node => {
  if (!node.isMesh) return;
  meshes++; geometry.add(node.geometry.uuid);
  const count = (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3;
  const submissions = Math.max(1, node.geometry.groups.length);
  triangles += count; draws += submissions;
  if (!/^Turning_Sheet_/.test(node.name)) { idleTriangles += count; idleDraws += submissions; }
  (Array.isArray(node.material) ? node.material : [node.material]).forEach(material => materials.add(material.uuid));
});
// Each chapter tab is three submissions (tab, label, reverse label) and about 6k
// triangles; the second shareholder-letter tab takes the audit ceiling to 56. The
// runtime adds its own: the front-cover art, the closed spine and the desk.
need(triangles < 112_000 && draws <= 56, `Book geometry exceeded its 112k triangle / 56 draw submission audit budget: ${triangles} triangles, ${draws} submissions.`);
let khronos = { available: false };
const validatorPath = values['validator-path'] ? path.resolve(repo, values['validator-path']) : path.join(repo, 'references/thompson-falls/blender-v6/tools/gltf-validation/node_modules/gltf-validator/index.js');
if (fs.existsSync(validatorPath)) {
  const { default: validator } = await import(pathToFileURL(validatorPath).href);
  const result = await validator.validateBytes(new Uint8Array(bytes), { uri: path.basename(file), maxIssues: 5000 });
  khronos = { available: true, errors: result.issues.numErrors, warnings: result.issues.numWarnings, infos: result.issues.numInfos, warningCodes: [...new Set(result.issues.messages.filter(issue => issue.severity === 1).map(issue => issue.code))] };
  if (output) fs.writeFileSync(output.replace(/\.json$/, '.khronos.json'), JSON.stringify(result, null, 2));
  need(khronos.errors === 0, `Khronos reported ${khronos.errors} errors: ${JSON.stringify(result.issues.messages.filter(issue => issue.severity === 0))}`);
  need(khronos.warnings === 0, `Khronos reported ${khronos.warnings} warnings: ${JSON.stringify(result.issues.messages.filter(issue => issue.severity === 1))}`);
} else need(!requireKhronos, 'Khronos glTF validator is unavailable; pass --validator-path.');
const pageWidth = 2048, pageHeight = 2867, residentPages = 4;
const pbrMiB = imageDimensions.reduce((sum, image) => sum + image.width * image.height * 4 * 4 / 3, 0) / 2 ** 20;
// Display-matched rasters carry a full mip chain (4/3); the tier width is a ceiling.
const pageMiB = pageWidth * pageHeight * 4 * 4 / 3 * residentPages / 2 ** 20;
// Mirrors the installed Three.js WebGLMorphtargets allocation: each target is
// one RGBA32F array layer, with position/normal/color vertex-data slots.
const morphTextureEstimates = [4096, 16384].map(maximumTextureSize => ({ maximumTextureSize,
  rgba32fMiB: +(pageMeshes.reduce((sum, mesh) => {
    const attributes = mesh.geometry.morphAttributes;
    const slots = attributes.color ? 3 : attributes.normal ? 2 : 1;
    const pixels = mesh.geometry.attributes.position.count * slots;
    const width = Math.min(pixels, maximumTextureSize), height = Math.ceil(pixels / maximumTextureSize);
    return sum + width * height * 16 * physics.morphPoseCount;
  }, 0) / 2 ** 20).toFixed(3),
}));
const report = {
  asset: path.relative(repo, file).replaceAll('\\', '/'), bytes: bytes.length,
  sha256: crypto.createHash('sha256').update(bytes).digest('hex'), threeVersion: JSON.parse(fs.readFileSync(path.join(repo, 'node_modules/three/package.json'))).version,
  meshes, geometries: geometry.size, sourceMaterials: json.materials.length, runtimeMaterialsAfterIndependentPageAndTabClones: materials.size, triangles, idleTriangles,
  drawSubmissions: draws, idleDrawSubmissions: idleDraws, generatedPbrImages: json.images?.length ?? 0, bakedFinancialImages: 0,
  generatedPbrTextureMiBRgba8Mips: +pbrMiB.toFixed(3),
  dynamicTextureBudget: { width: pageWidth, height: pageHeight, maximumResidentPageTextures: residentPages, idleResidentPageTextures: 2,
    generateMipmaps: true, rasterPolicy: 'about 1.25 texels per device pixel of the on-screen page, re-rasterised after resize; tier width is a ceiling', rgba8MipmappedCeilingMiB: pageMiB, idleCeilingMiB: pageMiB / 2,
    typicalDisplayMatched: [[434, 1], [504, 1], [504, 1.5], [800, 2]].map(([cssWidth, dpr]) => { const width = Math.min(2048, Math.max(768, Math.ceil(cssWidth * dpr * 1.25 / 64) * 64)), height = Math.round(width * 1.4); return { pageCssWidth: cssWidth, devicePixelRatio: dpr, width, height, fourPageMipmappedMiB: +(width * height * 4 * 4 / 3 * 4 / 2 ** 20).toFixed(2) }; }),
    tiers: { compact: { width: 1024, height: 1434 }, desktop: { width: pageWidth, height: pageHeight, maximumPageMiB: +pageMiB.toFixed(3) }, printOptIn: { width: 2560, height: 3584, maximumPageMiB: +(2560 * 3584 * 4 * 4 / 3 * 4 / 2 ** 20).toFixed(3) } },
    materialTexturesMaximumMiB: +(pbrMiB + pageMiB).toFixed(3), materialTexturesReductionFromV1Percent: +(100 * (1 - (pbrMiB + pageMiB) / 233.3333333)).toFixed(2),
    gpuCompression: 'No GPU block-compression claim: canvas maps are RGBA8; JPEG/PNG file compression reduces transfer bytes, not GPU storage.' },
  additionalGpuStorageEstimates: { morphTextureArrays: morphTextureEstimates,
    directionalPcfShadow: { width: 2048, height: 2048, unsignedIntegerDepthMiB: 16, possibleRgba8ColorAttachmentMiB: 16, conservativeTargetMiB: 32 },
    limits: 'Analytical installed Three.js allocations, not measured GPU use. Renderer/framebuffers, geometry buffers, CPU image backing stores and driver overhead are additional.' },
  animation: { name: clip.name, durationSeconds: clip.duration, morphTargetsPerSurface: physics.morphPoseCount, surfaces: 3, sampledPoses, reversibleMaximumVertexError: reverseError, startBounds: start[0].bounds, liftedBounds: raised[0].bounds, landedBounds: landed[0].bounds },
  deformationValidation, controllerValidation, khronos, parseMsExcludingImageDecode: +loaderMs.toFixed(2),
  measurementLimits: 'Actual installed Three.js GLTFLoader/AnimationMixer CPU geometry validation, dimension-only image bitmap stubs. Draw submissions are primitive counts before frustum culling and shadow passes. Memory budgets are calculated allocations; no WebGL/GPU, application UI acceptance, shader, pixel decode or frame-rate claim.',
};
if (output) fs.writeFileSync(output, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
