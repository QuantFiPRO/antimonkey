import { Component, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { OrthographicCamera } from "three";
import type { FoundryClock } from "../../operations/playback/clock/playback";
import { OVERHEAD_CAMERA, overheadZoom } from "../terrain/layout/layout";
import { buildPlant, furnaceDisplay, type Part, type PartZone } from "../plant/plant";
import { ROUTES } from "../../operations/playback/routes/routes";
import { PlantParts, SceneEnvironment } from "./render/sceneKit";
import { Landscape } from "../terrain/surface/sceneTerrain";
import { KEY_LIGHT, LIVE_SHADOW } from "../landscape/landscape";
import { Picking, RouteFlow } from "./motion/sceneMotion";
import { CommissioningReveal } from "./motion/sceneReveal";
import { FacilityActivity } from "./motion/sceneActivity";
import { HistoricalWorks } from "./render/sceneWorks";
import { miningAt } from "../../operations/construction/construction";
import { FoundryFallback } from "../../ui/status/fallback/FoundryFallback";
import { prepareLandscape } from "../../startup/startup";
import { measureStartupStage, startStartupStage } from "../../startup/diagnostics/startupDiagnostics";
import type { LandscapeData } from "../landscape/worker/landscapePreparation";
import type { SceneProps } from "../../ui/screens/FoundryScene";
/** The clear colour behind the terrain: the loading veil's own base, never the old empty green. */
const SCENE_CLEAR = "#121912";
/** A cool, thin haze for the low ground. */
const SCENE_HAZE = "#8e9ba1";
/** Straight down, north up. The zoom is the only thing that follows the panel size. */
function FixedCamera() {
  const { camera, size, invalidate } = useThree();
  useLayoutEffect(() => {
    const aerial = camera as OrthographicCamera;
    aerial.position.set(...OVERHEAD_CAMERA.position);
    aerial.up.set(...OVERHEAD_CAMERA.up);
    aerial.lookAt(...OVERHEAD_CAMERA.target);
    aerial.zoom = overheadZoom(size.width, size.height);
    aerial.updateProjectionMatrix();
    invalidate();
  }, [camera, size, invalidate]);
  return null;
}
/**
 * Shadows are three's PCF filter (r186 samples a Vogel disk of `shadow-radius`
 * texels), which feathers every edge without VSM's light bleeding.
 *
 * Late-morning drone light from the north-west (the cartographic convention the
 * terrain's baked hillshade also uses): a warm key with feathered shadows strong
 * enough to show every bench, wall and building standing up off the ground, a sky
 * fill that keeps shaded sides and machinery readable, and a faint cool bounce.
 */
function Lights() {
  return <>
    <ambientLight intensity={0.28} color="#f2efe8" />
    <hemisphereLight args={["#e3edf3", "#4a4f3b", 1.2]} />
    <directionalLight position={[...KEY_LIGHT]} intensity={3.35} color="#fff0d8" castShadow
      shadow-mapSize={[2048, 2048]} shadow-camera-left={-LIVE_SHADOW.halfWidth} shadow-camera-right={LIVE_SHADOW.halfWidth}
      shadow-camera-top={LIVE_SHADOW.halfHeight} shadow-camera-bottom={-LIVE_SHADOW.halfHeight}
      shadow-camera-near={10} shadow-camera-far={260} shadow-bias={-0.0004} shadow-normalBias={0.05} shadow-radius={4} />
    <directionalLight position={[70, 60, 60]} intensity={0.42} color="#bccbe0" />
  </>;
}
/** How long to wait for the driver's parallel shader compile before drawing anyway (and compiling inline). */
const COMPILE_WAIT_MS = 4000;
/**
 * Readiness means a complete frame has reached the screen, not that React mounted the tree.
 * Every material is compiled first, off the main thread where the driver allows, so the
 * first draw does not stall; then one frame is drawn, and the start of the next proves it
 * was presented. Until then the page keeps its veil up.
 */
function FirstFrame({ onReady, compiled }: { onReady: () => void; compiled: { current: boolean } }) {
  const { gl, scene, camera, invalidate } = useThree();
  const phase = useRef<"compiling" | "drawing" | "presented">("compiling");
  const frames = useRef(0);
  useEffect(() => {
    let live = true, timer = 0;
    const complete = startStartupStage("procedural-shader-gate");
    let compiling: Promise<Awaited<ReturnType<typeof gl.compileAsync>> | undefined>;
    try { compiling = measureStartupStage("procedural-shader-submit", () => gl.compileAsync(scene, camera)).catch(() => undefined); }
    catch (error) { complete(); throw error; }
    const waited = new Promise<void>(resolve => { timer = window.setTimeout(resolve, COMPILE_WAIT_MS); });
    void Promise.race([compiling, waited]).then(() => {
      complete();
      if (!live) return;
      compiled.current = true;
      phase.current = "drawing";
      invalidate();
    });
    return () => { live = false; complete(); window.clearTimeout(timer); };
    // Once per scene: the camera and scene objects are fixed for its life.
  }, [gl, scene, camera, invalidate, compiled]);
  useFrame(() => {
    if (phase.current !== "drawing") return;
    // This callback runs just before a frame is drawn. The first one asks for a second frame;
    // when the second begins, the first has been presented.
    if (++frames.current === 1) { invalidate(); return; }
    phase.current = "presented";
    onReady();
  });
  // One render pass. Preserve Session 3's compile gate after removing the inset renderer.
  useFrame(() => { if (compiled.current) gl.render(scene, camera); }, 1);
  return null;
}
function ContextLoss({ onLoss }: { onLoss: () => void }) {
  const { gl } = useThree();
  useEffect(() => { const canvas = gl.domElement; canvas.addEventListener("webglcontextlost", onLoss); return () => canvas.removeEventListener("webglcontextlost", onLoss); }, [gl, onLoss]);
  return null;
}
/** In demand mode every clock publish (a seek, or reduced-motion playback) redraws once. */
function SeekRepaint({ clock, demand }: { clock: FoundryClock; demand: boolean }) {
  const { invalidate } = useThree();
  useEffect(() => (demand ? clock.subscribe(() => invalidate()) : undefined), [clock, demand, invalidate]);
  return null;
}
class SceneBoundary extends Component<{ children: ReactNode; fallback: ReactNode; onReady: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}
export default function ProceduralFoundryScene(props: SceneProps) {
  const [landscape, setLandscape] = useState<LandscapeData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void prepareLandscape(controller.signal).then(data => {
      if (!controller.signal.aborted) setLandscape(data);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, []);
  if (failed) return <FoundryFallback state={props.state} at={props.clock.at} route={props.route} onReady={props.onReady} onMode={props.onMode} />;
  return landscape ? <PreparedScene {...props} landscape={landscape} /> : null;
}

function PreparedScene(props: SceneProps & { landscape: LandscapeData }) {
  const [lost, setLost] = useState(false);
  const onLoss = useCallback(() => setLost(true), []);
  const display = furnaceDisplay(props.state);
  const legacy = display.phase === "construction";
  const route = ROUTES[props.route];
  const boliviaArrived = props.state.routes.bolivia === "arrived";
  const parts = useMemo(() => buildPlant({ expansion: display.phase, cutaway: props.cutaway, boliviaArrived, construction: props.construction }), [display.phase, props.cutaway, boliviaArrived, props.construction]);
  // The hall's installed equipment is drawn as its own group, so its arrival at commissioning can be shown.
  const [fixed, installed] = useMemo(() => {
    const still: Part[] = [], group: Part[] = [];
    for (const part of parts) (part.group === "install" ? group : still).push(part);
    return [still, group];
  }, [parts]);
  const highlight = useMemo(() => {
    const zones = new Set<PartZone>(route.stages.flatMap(stage => stage.zones));
    // Off-gas handling belongs with any route that melts in the hall.
    if (zones.has("smelting")) zones.add("offgas");
    if (legacy && zones.has("smelting")) zones.add("legacy");
    return zones;
  }, [route, legacy]);
  const fallback = <FoundryFallback state={props.state} at={props.clock.at} route={props.route} onReady={props.onReady} onMode={props.onMode} />;
  const demand = !props.running || props.reduced;
  /** Whether the materials are compiled; the renderer draws nothing before that. */
  const compiled = useRef(false);
  if (lost) return fallback;
  return <SceneBoundary fallback={fallback} onReady={props.onReady}>
    <Canvas orthographic shadows="percentage" dpr={[1, 1.75]} frameloop={demand ? "demand" : "always"}
      camera={{ position: [...OVERHEAD_CAMERA.position], near: 1, far: 400 }} gl={{ antialias: true, powerPreference: "high-performance", toneMappingExposure: 1.04 }} fallback={<span>WebGL unavailable</span>}>
      <color attach="background" args={[SCENE_CLEAR]} />
      {/* Aerial depth: the valley floor, furthest from the camera, takes a faint haze; benches and ridges stay crisp. */}
      <fog attach="fog" args={[SCENE_HAZE, 138, 262]} />
      <Lights /><SceneEnvironment /><FixedCamera />
      <Landscape prepared={props.landscape} disturbed={miningAt(props.clock.at).disturbed} />
      <HistoricalWorks construction={props.construction} disturbed={miningAt(props.clock.at).disturbed} />
      <FacilityActivity clock={props.clock} reduced={props.reduced} forecast={props.forecast} />
      <PlantParts parts={fixed} highlight={highlight} />
      <CommissioningReveal phase={display.phase} revision={props.revision} reduced={props.reduced} running={props.running}>
        <PlantParts parts={installed} highlight={highlight} />
      </CommissioningReveal>
      <RouteFlow route={route} progress={props.progress} legacy={legacy} clock={props.clock} cutaway={props.cutaway} reduced={props.reduced} forecast={props.forecast} />
      <Picking installed={!legacy} hovered={props.hovered} selected={props.selected} onHover={props.onHover} onSelect={props.onSelect} />

      <FirstFrame onReady={props.onReady} compiled={compiled} /><SeekRepaint clock={props.clock} demand={demand} /><ContextLoss onLoss={onLoss} />
    </Canvas>
  </SceneBoundary>;
}
