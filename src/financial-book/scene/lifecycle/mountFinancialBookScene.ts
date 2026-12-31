import type { Object3D,Texture } from "three";
import { createBookSceneLifecycle } from "./bookSceneLifecycle";
import { BOOK_UNAVAILABLE,quietBookFailure } from "./bookFailure";
import { prepareSceneForFirstFrame } from "./resources/bookSceneWarmup";
import { createSceneCamera } from "../camera/bookSceneCamera";
import { createLitBookScene } from "../render/bookSceneLighting";
import { bindBookScenePointer } from "../camera/bookScenePointer";
import { bindBookSceneFrame } from "../render/bookSceneFrame";
import type { FinancialBookPrototypeProps,PageView } from "../../presentation/surfaces/FinancialBookPrototype";
import {
CanvasTexture,NeutralToneMapping,PCFShadowMap,SRGBColorSpace,WebGLRenderer
} from "three";
import { bookModelLoader } from "./resources/bookModelLoader";
import { markBookLoad } from "./bookLoadTiming";
import { writeBookState } from "../../edition/state/bookState";
import {
chapterNavigation,
FINANCIAL_BOOK_GEOMETRY,
FINANCIAL_BOOK_PAGES,
FINANCIAL_BOOK_SPREADS,
type FinancialBookPageId,
} from "../../edition/state/config";
import { FinancialBookSceneController } from "../geometry/turn/turnScene";
import {
PageTextureResidency,
pageTextureResolution,
resolutionChanged,
restingLodBias,
type PageTextureQuality,
type PageTextureResolution,
} from "./resources/textureResidency";
import { BookReadingCamera,readingFrame,singlePageReading } from "../camera/readingCamera";
import { COVER_SIZE } from "../../print/pages/front/cover";
import {
freeCanvas,
rasterCanvas,
createBookPageRasters,disposeScene,
canvasTexture
} from "./resources/bookSceneResources";
export type { BookSceneLifecycle } from "./bookSceneLifecycle";



interface MountFinancialBookSceneOptions {
  host: React.RefObject<HTMLDivElement | null>;
  initialSpread: number;
  setReady: React.Dispatch<React.SetStateAction<boolean>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  readiness: React.RefObject<((ready: boolean) => void) | undefined>;
  view: React.RefObject<PageView>;
  renderPage: FinancialBookPrototypeProps["renderPage"];
  assetUrl: string;
  textureQuality: PageTextureQuality;
  activePage: React.RefObject<number>;
  pageControls: React.RefObject<HTMLElement | null>;
  singlePageRef: React.RefObject<boolean>;
  initialPageId: FinancialBookPageId | undefined;
  controller: React.RefObject<FinancialBookSceneController | null>;
  requestPage: React.RefObject<((page: number) => void) | null>;
  setFocusedPage: React.Dispatch<React.SetStateAction<number>>;
  setTarget: React.Dispatch<React.SetStateAction<number>>;
  wake: React.RefObject<(() => void) | null>;
  renderCover: FinancialBookPrototypeProps["renderCover"];
  setClosedState: React.Dispatch<React.SetStateAction<boolean>>;
  setSpread: React.Dispatch<React.SetStateAction<number>>;
  toggleClosed: React.RefObject<((closed: boolean) => void) | null>;
  setSinglePage: React.Dispatch<React.SetStateAction<boolean>>;
  setTooltip: React.Dispatch<React.SetStateAction<{ x: number; y: number; } | null>>;
}

export function mountFinancialBookScene({
  host, initialSpread, setReady, setError, readiness, view, renderPage, assetUrl, textureQuality,
  activePage, pageControls, singlePageRef, initialPageId, controller, requestPage, setFocusedPage,
  setTarget, wake, renderCover, setClosedState, setSpread, toggleClosed, setSinglePage,
  setTooltip,
}: MountFinancialBookSceneOptions) {
  const element = host.current;
  if (!element) return;
  const lifecycle = createBookSceneLifecycle(initialSpread);
  const managedTextures = new WeakSet<Texture>();
  let loadedScene: Object3D | undefined;
  setReady(false); setError(null);
  readiness.current?.(false);
  const navigation = chapterNavigation();
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  const viewport = () => ({ width: Math.max(1, element.clientWidth), height: Math.max(1, element.clientHeight) });
  const aspect = () => Math.max(1, element.clientWidth) / Math.max(1, element.clientHeight);
  const readerCamera = new BookReadingCamera(viewport());
  /** Allocate for the final reading frame once, never per camera-animation frame. */
  const pageDevicePixels = () => FINANCIAL_BOOK_GEOMETRY.pageWidth * viewport().height * pixelRatio / (2 * readingFrame(viewport(), singlePageReading(viewport()) ? "left" : null).halfHeight);

  const textureKeys = new WeakMap<Texture, string>();
  let resolution: PageTextureResolution = { width: 1, height: 1, rgba8Bytes: 4, mipmappedBytes: 6 };
  const rasters = createBookPageRasters(view, renderPage, () => resolution);
  const { rasterKey, stash, takeCanvas } = rasters;
  const releasePage = (texture: CanvasTexture) => {
    texture.dispose();
    const canvas = texture.image, key = textureKeys.get(texture);
    if (key && !lifecycle.cancelled && canvas.width === resolution.width && canvas.height === resolution.height) stash(key, canvas);
    else freeCanvas(canvas);
  };
  /** Rasterise the neighbouring spreads into the cache while the reader looks at this one. */
  const prefetch = (around: number) => {
    clearTimeout(lifecycle.prefetchTimer);
    const queue = [around + 1, around - 1].filter(index => index >= 0 && index < FINANCIAL_BOOK_SPREADS.length)
      .flatMap(index => [FINANCIAL_BOOK_SPREADS[index].leftPageId, FINANCIAL_BOOK_SPREADS[index].rightPageId]);
    const next = () => {
      lifecycle.prefetchTimer = setTimeout(async () => {
        if (lifecycle.cancelled || lifecycle.drawFailed || !lifecycle.runtime || !lifecycle.residency || lifecycle.runtime.state.frame().active || lifecycle.runtime.closed) return;
        const pageId = queue.shift();
        if (!pageId) return;
        if (!lifecycle.residency.resources.has(pageId) && !rasters.has(rasterKey(pageId))) {
          try { const raster = await takeCanvas(pageId); if (!lifecycle.cancelled) stash(raster.key, raster.canvas); else freeCanvas(raster.canvas); }
          catch { /* Expected fallback: A failed speculative raster is retried and reported on the actual turn. */ }
        }
        next();
      }, 90);
    };
    next();
  };

  // Cover and page art (photographs included) need no renderer: start them
  // now so they overlap the model download, parse and environment.
  const initial = FINANCIAL_BOOK_SPREADS[initialSpread];
  if (initial) rasters.prime([initial.leftPageId, initial.rightPageId]);
  const coverSvg = renderCover ? Promise.resolve().then(renderCover) : undefined;
  coverSvg?.catch(() => undefined);
  void (async () => {
    try {
      markBookLoad("mount"); await document.fonts.ready; markBookLoad("fonts");
      const gltf = await bookModelLoader().loadAsync(assetUrl); markBookLoad("model");
      if (lifecycle.cancelled) { disposeScene(gltf.scene); return; }
      loadedScene = gltf.scene;
      lifecycle.renderer = new WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
      lifecycle.renderer.setPixelRatio(pixelRatio);
      // Neutral tone mapping and white light keep paper white and ink black;
      // the key light delivers about unit irradiance to a flat page.
      lifecycle.renderer.outputColorSpace = SRGBColorSpace; lifecycle.renderer.toneMapping = NeutralToneMapping; lifecycle.renderer.toneMappingExposure = 1.08;
      // three r186 swaps PCFSoft for PCF at the first shadow render, after
      // compileAsync had built every program for the other variant.
      lifecycle.renderer.shadowMap.enabled = true; lifecycle.renderer.shadowMap.type = PCFShadowMap;
      resolution = pageTextureResolution(textureQuality, lifecycle.renderer.capabilities.maxTextureSize, pageDevicePixels());
      const anisotropy = Math.min(8, lifecycle.renderer.capabilities.getMaxAnisotropy());
      lifecycle.residency = new PageTextureResidency(async pageId => {
        const { key, canvas } = await takeCanvas(pageId);
        const texture = canvasTexture(canvas, anisotropy);
        textureKeys.set(texture, key); managedTextures.add(texture); return texture;
      }, releasePage);
      element.appendChild(lifecycle.renderer.domElement);
      lifecycle.renderer.domElement.setAttribute("aria-hidden", "true");
      lifecycle.contextLost = event => {
        event.preventDefault(); lifecycle.drawFailed = true; cancelAnimationFrame(lifecycle.raf);
        if (!lifecycle.cancelled) { setReady(false); setError(BOOK_UNAVAILABLE); readiness.current?.(true); }
      };
      // A loss can occur while the first page images are still decoding.
      lifecycle.renderer.domElement.addEventListener("webglcontextlost", lifecycle.contextLost);
      const lighting = await createLitBookScene({ gltf, lifecycle, renderer: lifecycle.renderer });
      if (!lighting) return; markBookLoad("environment");
      const { scene } = lighting;
      const {
        camera, frameCamera,
      } = createSceneCamera({
        lifecycle, activePage, readerCamera, viewport, aspect, pageControls, singlePageRef, gltf,
      });
      lifecycle.runtime = new FinancialBookSceneController(gltf, lifecycle.residency.resources, { initialSpread, closed: !initialPageId }); controller.current = lifecycle.runtime;
      requestPage.current = requested => {
        if (!lifecycle.runtime || lifecycle.runtime.closed || lifecycle.drawFailed) return;
        const page = Math.max(0, Math.min(FINANCIAL_BOOK_PAGES.length - 1, requested));
        activePage.current = page; setFocusedPage(page);
        const destination = Math.floor(page / 2);
        if (destination !== lifecycle.runtime.state.frame().targetSpread) lifecycle.runtime.navigate(destination);
        setTarget(destination); writeBookState({ pageId: FINANCIAL_BOOK_PAGES[page].id }); wake.current?.();
      };
      if (initialPageId) writeBookState({ pageId: initialPageId, closed: false });
      lifecycle.runtime.setPrintLodBias(restingLodBias(resolution, pageDevicePixels()));
      const loadCover = async () => {
        if (!coverSvg || !lifecycle.renderer || lifecycle.cancelled) return;
        // Sized like a page: the board is slightly wider than a printed sheet.
        const width = Math.min(2048, Math.max(768, Math.ceil(pageDevicePixels() * 1.05 * 1.25 / 64) * 64));
        const canvas = await rasterCanvas(await coverSvg, width, Math.round(width * COVER_SIZE.height / COVER_SIZE.width));
        if (lifecycle.cancelled) { freeCanvas(canvas); return; }
        lifecycle.coverTexture = canvasTexture(canvas, anisotropy); lifecycle.coverTexture.flipY = true; managedTextures.add(lifecycle.coverTexture);
        lifecycle.runtime?.setCoverArt(lifecycle.coverTexture); wake.current?.();
      };
      // The first complete frame presents the cover, before the entrance pause.
      await loadCover().catch(() => undefined); markBookLoad("cover");
      await lifecycle.residency.ensure(lifecycle.runtime.requiredPageIds()); markBookLoad("pages");
      if (lifecycle.cancelled || lifecycle.drawFailed) return;
      lifecycle.runtime.refresh();
      bindBookSceneFrame({
        lifecycle, frameCamera, scene, camera, setReady, readiness, setClosedState, wake, setSpread,
        prefetch, requestPage, readerCamera, setError, toggleClosed,
      });
      // After a resize settles, re-rasterise resident pages to the new display
      // size; the previous maps stay on screen until each replacement exists.
      const retexture = () => {
        if (!lifecycle.renderer || !lifecycle.residency || lifecycle.cancelled || lifecycle.drawFailed) return;
        const next = pageTextureResolution(textureQuality, lifecycle.renderer.capabilities.maxTextureSize, pageDevicePixels());
        if (!resolutionChanged(resolution, next)) { lifecycle.runtime?.setPrintLodBias(restingLodBias(resolution, pageDevicePixels())); wake.current?.(); return; }
        resolution = next;
        rasters.clear();
        lifecycle.runtime?.setPrintLodBias(restingLodBias(resolution, pageDevicePixels()));
        void lifecycle.residency.refreshAll().then(() => { if (!lifecycle.cancelled) { lifecycle.runtime?.refresh(); wake.current?.(); } }).catch(() => undefined);
      };
      const resize = () => {
        if (!lifecycle.renderer) return;
        singlePageRef.current = singlePageReading(viewport()); setSinglePage(singlePageRef.current);
        frameCamera();
        lifecycle.renderer.setSize(Math.max(1, element.clientWidth), Math.max(1, element.clientHeight)); wake.current?.();
        clearTimeout(lifecycle.retextureTimer); lifecycle.retextureTimer = setTimeout(retexture, 280);
      };
      lifecycle.observer = new ResizeObserver(resize); lifecycle.observer.observe(element); resize();
      bindBookScenePointer({
        renderer: lifecycle.renderer,
        lifecycle, camera, gltf, navigation, singlePageRef, wake, element,
        setTooltip, setClosedState, requestPage,
      });
      await prepareSceneForFirstFrame({
        scene, lifecycle, gltf, camera, wake,
      }); markBookLoad("warmup");
    } catch (reason) { if (!lifecycle.cancelled) { setError(quietBookFailure(reason)); readiness.current?.(true); } }
  })();

  return () => {
    lifecycle.cancelled = true; cancelAnimationFrame(lifecycle.raf); clearTimeout(lifecycle.retextureTimer); clearTimeout(lifecycle.prefetchTimer); clearTimeout(lifecycle.entranceTimer); lifecycle.observer?.disconnect();
    wake.current = null; controller.current = null; toggleClosed.current = null; requestPage.current = null;
    if (lifecycle.renderer && lifecycle.pointer) lifecycle.renderer.domElement.removeEventListener("pointerup", lifecycle.pointer);
    if (lifecycle.renderer && lifecycle.pointerMove) lifecycle.renderer.domElement.removeEventListener("pointermove", lifecycle.pointerMove);
    if (lifecycle.renderer && lifecycle.pointerLeave) lifecycle.renderer.domElement.removeEventListener("pointerleave", lifecycle.pointerLeave);
    if (lifecycle.renderer && lifecycle.contextLost) lifecycle.renderer.domElement.removeEventListener("webglcontextlost", lifecycle.contextLost);
    lifecycle.runtime?.dispose();
    lifecycle.residency?.dispose();
    rasters.clear();
    if (lifecycle.coverTexture) { lifecycle.coverTexture.dispose(); freeCanvas(lifecycle.coverTexture.image); }
    lifecycle.desk?.dispose();
    if (loadedScene) disposeScene(loadedScene, managedTextures);
    lifecycle.environment?.dispose();
    lifecycle.shadowLight?.shadow.dispose();
    lifecycle.renderer?.dispose(); lifecycle.renderer?.domElement.remove();
  };
}
