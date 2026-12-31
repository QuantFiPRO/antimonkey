import { CanvasTexture,DirectionalLight,WebGLRenderer,WebGLRenderTarget } from "three";
import { createDesk } from "../geometry/deskScene";
import { FinancialBookSceneController } from "../geometry/turn/turnScene";
import { PageTextureResidency } from "./resources/textureResidency";

export interface BookSceneLifecycle {
  cancelled: boolean;
  raf: number;
  lastTime: number;
  currentSpread: number;
  drawing: boolean;
  wakeRequested: boolean;
  drawFailed: boolean;
  prepared: boolean;
  firstFrameRendered: boolean;
  renderer: WebGLRenderer | undefined;
  observer: ResizeObserver | undefined;
  shadowLight: DirectionalLight | undefined;
  runtime: FinancialBookSceneController | undefined;
  residency: PageTextureResidency<string, CanvasTexture> | undefined;
  environment: WebGLRenderTarget | undefined;
  retextureTimer: ReturnType<typeof setTimeout> | undefined;
  prefetchTimer: ReturnType<typeof setTimeout> | undefined;
  desk: ReturnType<typeof createDesk> | undefined;
  coverTexture: CanvasTexture | undefined;
  wasClosed: boolean;
  pendingDestination: number | null;
  entranceTimer: ReturnType<typeof setTimeout> | undefined;
  pointer: ((event: PointerEvent) => void) | undefined;
  pointerMove: ((event: PointerEvent) => void) | undefined;
  pointerLeave: (() => void) | undefined;
  contextLost: ((event: Event) => void) | undefined;
}

export function createBookSceneLifecycle(initialSpread: number): BookSceneLifecycle {
  return {
    cancelled: false,
    raf: 0,
    lastTime: 0,
    currentSpread: initialSpread,
    drawing: false,
    wakeRequested: false,
    drawFailed: false,
    prepared: false,
    firstFrameRendered: false,
    renderer: undefined,
    observer: undefined,
    shadowLight: undefined,
    runtime: undefined,
    residency: undefined,
    environment: undefined,
    retextureTimer: undefined,
    prefetchTimer: undefined,
    desk: undefined,
    coverTexture: undefined,
    wasClosed: true,
    pendingDestination: null,
    entranceTimer: undefined,
    pointer: undefined,
    pointerMove: undefined,
    pointerLeave: undefined,
    contextLost: undefined,
  };














}
