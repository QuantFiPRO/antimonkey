import { photo } from "../camera/blenderCameraSetup";
import { Component,useEffect,useLayoutEffect,useMemo,useRef,useState,type ErrorInfo,type ReactNode } from "react";
import { Canvas,useFrame,useThree,type ThreeEvent } from "@react-three/fiber";
import { Box3Helper,DirectionalLight,PCFShadowMap,type WebGLRenderer } from "three";
import type { SceneProps } from "../../ui/screens/FoundryScene";
import { loadBlenderAssets,type BlenderAsset } from "../assets/loader/blenderAssets";
import {
applyConstruction,
CompleteFrameGate,
cutawayScopes,
disposeBlenderScene,
isVisibleNode,
pickBlenderSelection,
selectionFromNode,
SelectionGesture,
visibleBuildingBounds,
withAllConstructionVisible,
} from "./blenderScene";
import { BLENDER_CAMERA, type SceneProjection } from "../camera/blenderCamera";
import { fitSunShadow,installEnvironment,LOOK,SUN,sunDirection } from "../world/environment/light/blenderLook";
import { armForestShadows,showVegetation } from "../world/environment/vegetation/forest/blenderForest";
import { BlenderActivity } from "../activity/motion/blenderSceneActivity";
import { applySnowSeason } from "../world/environment/weather/blenderSeason";
import { applyClearing } from "../world/environment/vegetation/blenderClearing";
import { BlenderInterior } from "./interior/blenderSceneInterior";
import { measureStartupStage,startStartupStage } from "../../startup/diagnostics/startupDiagnostics";
import { materialTextures,uploadTexturesInSlices } from "../../../shared/utils/ui/motion/render/textureWarmup";
import { BlenderStartupError,completeBlenderReport,noteBlenderStage,type BlenderStage } from "../assets/diagnostics/blenderDiagnostics";
import { ShadowContext,useShadowRefresh } from "../world/environment/light/blenderShadows";
import type { FoundrySelection } from "../../procedural/terrain/layout/layout";
import { CameraRig } from "../camera/BlenderCameraRig";

export interface BlenderProps extends SceneProps { onFailure: (error: unknown) => void; onProjection?: (projection: SceneProjection) => void; cameraReset?: number }


function Sun({ asset, children }: { asset: BlenderAsset; children: ReactNode }) {
  const { gl, scene, invalidate } = useThree();
  const light = useMemo(() => {
    const sun = new DirectionalLight(SUN.color, SUN.strength);
    sun.name = "V11_Sun"; sun.castShadow = true;
    fitSunShadow(sun);
    return sun;
  }, []);
  useLayoutEffect(() => {
    scene.add(light, light.target);
    return () => { scene.remove(light, light.target); light.shadow.map?.dispose(); light.dispose(); };
  }, [scene, light]);
  const refresh = useMemo(() => () => {
    armForestShadows(asset.forest);
    light.shadow.needsUpdate = true; gl.shadowMap.needsUpdate = true; invalidate();
  }, [asset, light, gl, invalidate]);
  useLayoutEffect(() => { refresh(); }, [refresh]);
  return <ShadowContext.Provider value={refresh}>{children}</ShadowContext.Provider>;
}

function SiteEnvironment() {
  const { gl, scene, invalidate } = useThree();
  useEffect(() => {
    const dispose = measureStartupStage("environment-probe", () => installEnvironment(gl, scene));
    invalidate();
    return dispose;
  }, [gl, scene, invalidate]);
  return null;
}

/** A stalled driver falls back to the simplified view only after this long. */
export const SHADER_TIMEOUT_MS = 45_000;

/** Render no frame until every current/future authored material is compiled;
 * then require a drawn frame followed by another RAF before removing the veil. */
export function CompleteFrame({ asset, onReady, onFailure }: { asset: BlenderAsset; onReady: () => void; onFailure: BlenderProps["onFailure"] }) {
  const { gl, scene, camera, invalidate } = useThree();
  const gate = useRef(new CompleteFrameGate());
  const failed = useRef(false), firstFrame = useRef(true);
  const readyCallback = useRef(onReady);
  readyCallback.current = onReady;
  useEffect(() => {
    let live = true;
    gate.current = new CompleteFrameGate(); failed.current = false; firstFrame.current = true;
    noteBlenderStage("shader-compile");
    const complete = startStartupStage("blender-shader-compile");
    const fail = (error: unknown) => { if (live && !failed.current) { failed.current = true; onFailure(error); } };
    const previousShaderError = gl.debug.onShaderError;
    gl.debug.onShaderError = (context, program, vertex, fragment) => {
      fail(new BlenderStartupError("shader-compile", new Error("Blender shader program failed to link"), {
        programLog: context.getProgramInfoLog(program),
        vertexLog: context.getShaderInfoLog(vertex),
        fragmentLog: context.getShaderInfoLog(fragment),
      }));
    };
    // A stalled driver falls back while the existing black veil remains up;
    // timeout never reveals an incompletely compiled Blender scene.
    // V15: generous, so a slow driver keeps the loading orb rather than dropping to the simplified view.
    const timeout = window.setTimeout(() => { complete(); fail(new BlenderStartupError("shader-compile", new Error("Blender shader compilation timed out"), { timeoutMs: SHADER_TIMEOUT_MS })); }, SHADER_TIMEOUT_MS);
    // compileAsync enumerates synchronously before waiting for the driver.
    let compilation: ReturnType<typeof gl.compileAsync>;
    try { compilation = withAllConstructionVisible(asset.index.objects, () => measureStartupStage("blender-shader-submit", () => gl.compileAsync(scene, camera))); }
    catch (error) { compilation = Promise.reject(error); }
    // While the driver compiles, upload the scene's maps a slice per task: the
    // first frame would otherwise upload every one of them in a single GPU
    // stall, freezing all presentation (the boot orb included) until it ends.
    let compiled = false, uploaded = false;
    const open = () => { if (compiled && uploaded && live && !failed.current) { gate.current.compilationFinished(); invalidate(); } };
    const cancelUpload = uploadTexturesInSlices(gl, materialTextures(scene), () => { uploaded = true; open(); }, { live: () => live && !failed.current });
    void compilation.then(() => { complete(); window.clearTimeout(timeout); compiled = true; open(); }).catch(error => { complete(); window.clearTimeout(timeout); fail(new BlenderStartupError("shader-compile", error)); });
    const loss = () => { complete(); fail(new BlenderStartupError("canvas-create", new Error("Blender WebGL context was lost"))); };
    gl.domElement.addEventListener("webglcontextlost", loss);
    return () => { live = false; complete(); window.clearTimeout(timeout); cancelUpload(); gl.domElement.removeEventListener("webglcontextlost", loss); gl.debug.onShaderError = previousShaderError; };
  }, [asset, gl, scene, camera, invalidate, onFailure]);
  useFrame(() => {
    if (failed.current) return;
    const next = gate.current.beforeFrame();
    if (!next.draw) return;
    if (firstFrame.current) { firstFrame.current = false; noteBlenderStage("first-frame"); }
    try { gl.render(scene, camera); }
    catch (error) { failed.current = true; onFailure(new BlenderStartupError("first-frame", error)); return; }
    if (failed.current) return;
    if (next.requestFrame) invalidate();
    if (next.reveal) { completeBlenderReport(); readyCallback.current(); }
  }, 1);
  return null;
}

function Facility({ asset, gesture, ...props }: BlenderProps & { asset: BlenderAsset; gesture: SelectionGesture }) {
  const { invalidate, gl } = useThree();
  const refreshShadows = useShadowRefresh();
  const legacyInterior = props.state.facilities.expansion.installedFurnaces === null;
  const scopes = useMemo(() => cutawayScopes(props.cutaway, legacyInterior), [props.cutaway, legacyInterior]);
  useLayoutEffect(() => { noteBlenderStage("scene-mount"); }, []);
  useLayoutEffect(() => { applyConstruction(asset.index, props.construction, scopes); applyClearing(asset.clearing, props.construction); refreshShadows(); invalidate(); }, [asset, props.construction, scopes, invalidate, refreshShadows]);
  useEffect(() => props.clock.subscribe(() => invalidate()), [props.clock, invalidate]);
  // Tree toggle (V15): trees, the landmark pine and shrubs hide together; the static sun shadow
  // is re-rendered so their shadows leave with them.
  const vegetation = props.vegetation !== false;
  useLayoutEffect(() => {
    showVegetation(asset.forest, vegetation);
    refreshShadows(); invalidate();
  }, [asset, vegetation, refreshShadows, invalidate]);
  // The season follows the playback date, re-evaluated once per hour of history.
  const snowHour = useRef(NaN);
  useFrame(() => {
    const hour = Math.floor(props.clock.at / 3_600_000);
    if (hour !== snowHour.current) { snowHour.current = hour; applySnowSeason(props.clock.at); }
  });
  const pick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (!gesture.accepts(event.delta)) return;
    props.onSelect(pickBlenderSelection(event.intersections, event.ray, asset.index.pickBlockers));
  };
  return <>
    <primitive object={asset.scene} dispose={null} onClick={pick}
      onPointerOver={(event: ThreeEvent<PointerEvent>) => {
        if (!isVisibleNode(event.object)) return;
        const selection = selectionFromNode(event.object);
        if (selection) { event.stopPropagation(); props.onHover(selection.id); gl.domElement.style.cursor = "pointer"; }
      }}
      onPointerOut={() => { props.onHover(null); gl.domElement.style.cursor = ""; }} />
    <BlenderActivity clock={props.clock} reduced={props.reduced} forecast={props.forecast} construction={props.construction} library={asset.actors} />
    <BlenderInterior {...props} legacyInterior={legacyInterior} canSelect={() => gesture.accepts()} />
    <BuildingOutline asset={asset} selected={props.selected} construction={props.construction} cutaway={props.cutaway} />
    <CameraRig reset={props.cameraReset} orbit={props.orbit} dolly={props.dolly} reduced={props.reduced} onProjection={props.onProjection} onHeading={props.onHeading} gesture={gesture} asset={asset} />
    <CompleteFrame asset={asset} onReady={props.onReady} onFailure={props.onFailure} />
  </>;
}

/** A single quiet outline provides a selected-building affordance without
 * cloning or modifying the authored materials shared by the whole facility. */
function BuildingOutline({ asset, selected, construction, cutaway }: { asset: BlenderAsset; selected: FoundrySelection; construction: SceneProps["construction"]; cutaway: boolean }) {
  const [helper, setHelper] = useState<Box3Helper | null>(null);
  const { invalidate } = useThree();
  useEffect(() => {
    const bounds = visibleBuildingBounds(asset.index, selected);
    if (!bounds) { setHelper(null); invalidate(); return; }
    const outline = new Box3Helper(bounds.expandByScalar(0.3), "#b8c5aa");
    outline.raycast = () => undefined;
    setHelper(outline); invalidate();
    return () => { outline.dispose(); };
  }, [asset, selected, construction, cutaway, invalidate]);
  return helper ? <primitive object={helper} dispose={null} /> : null;
}

class BlenderBoundary extends Component<{ children: ReactNode; onFailure: BlenderProps["onFailure"]; stage: BlenderStage }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    this.props.onFailure(error instanceof BlenderStartupError ? error : new BlenderStartupError(this.props.stage, error, { componentStack: info.componentStack ?? "" }));
  }
  render() { return this.state.failed ? null : this.props.children; }
}

/** Renderer state the V13 look depends on, applied once at context creation. */
export function configureRenderer(gl: WebGLRenderer) {
  gl.toneMapping = LOOK.toneMapping;
  gl.toneMappingExposure = LOOK.exposure;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = PCFShadowMap;
  gl.shadowMap.autoUpdate = false;
  gl.shadowMap.needsUpdate = true;
}

/** Static sun shadow (re-rendered on construction/cutaway change only); stable reference so
 * R3F applies it once instead of on every Canvas render. */
const SHADOWS = { enabled: true, type: PCFShadowMap, autoUpdate: false } as const;
/** Context options. The stencil buffer lets actor sun shadows darken each pixel only once. */
export const RENDERER_OPTIONS = { antialias: true, alpha: false, stencil: true, powerPreference: "high-performance", toneMapping: LOOK.toneMapping, toneMappingExposure: LOOK.exposure } as const;

export default function BlenderFoundryScene(props: BlenderProps) {
  const [asset, setAsset] = useState<BlenderAsset | null>(null);
  const gesture = useRef(new SelectionGesture()).current;
  const failure = useRef(props.onFailure);
  failure.current = props.onFailure;
  useEffect(() => {
    const controller = new AbortController();
    let owned: BlenderAsset | undefined;
    void loadBlenderAssets(controller.signal).then(result => {
      if (controller.signal.aborted) { disposeBlenderScene(result.scene); if (result.actors) disposeBlenderScene(result.actors); return; }
      owned = result; noteBlenderStage("canvas-create"); setAsset(result);
    }).catch(error => { if (!controller.signal.aborted) failure.current(error); });
    return () => { controller.abort(); if (owned) { disposeBlenderScene(owned.scene); if (owned.actors) disposeBlenderScene(owned.actors); } };
  }, []);
  if (!asset) return null;
  return <BlenderBoundary onFailure={props.onFailure} stage="canvas-create">
    <Canvas shadows={SHADOWS} dpr={[1, 1.6]} frameloop={!props.running || props.reduced ? "demand" : "always"}
      camera={{ position: photo.position as [number, number, number], fov: photo.verticalFovDegrees, near: BLENDER_CAMERA.near, far: BLENDER_CAMERA.far }}
      gl={RENDERER_OPTIONS}
      onCreated={({ gl }) => { configureRenderer(gl); noteBlenderStage("canvas-create", { contextCreated: true, sun: sunDirection().toArray().map(v => v.toFixed(3)).join(",") }); }}
      onPointerMissed={() => { if (gesture.accepts()) props.onSelect(null); }}
      // R3F always mounts this DOM content inside <canvas>, including with a
      // working WebGL context. It must never trigger the renderer rollback.
      fallback={<span>WebGL unavailable</span>}>
      <BlenderBoundary onFailure={props.onFailure} stage="scene-mount">
        <BlenderBoundary onFailure={props.onFailure} stage="environment"><SiteEnvironment /></BlenderBoundary>
        <Sun asset={asset}>
          <Facility {...props} asset={asset} gesture={gesture} />
        </Sun>
      </BlenderBoundary>
    </Canvas>
  </BlenderBoundary>;
}
