import { lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState } from "react";
import { AnimatePresence,motion,useReducedMotion } from "motion/react";
import { ChevronLeft,ChevronRight,Eye,EyeOff,Focus,Route,Trees } from "lucide-react";
import { cameraBearing,FoundryNavigator } from "../controls/navigation/FoundryNavigator";
import { FOUNDRY_LEDGER,REPORTED_THROUGH } from "../../../shared/data/foundryLedger";
import { deliveryLedger,effectiveTime,formatDay,reconstruct } from "../../operations/production/model";
import { useFoundryPlayback } from "../controls/usePlayback";
import { FoundryFallback } from "../status/fallback/FoundryFallback";
import { furnaceDisplay } from "../../procedural/plant/plant";
import { ROUTES,ROUTE_ORDER,routeVisible } from "../../operations/playback/routes/routes";
import { RouteTabs } from "../controls/navigation/FoundryRoutes";
import { FoundrySchematic } from "../controls/navigation/FoundrySchematic";
import { MinimizedPlayback,PlaybackBar,readControlsMinimized,SEEK_DAYS,steppedTime,writeControlsMinimized } from "../controls/FoundryDock";
import { FoundryInspector,type Inspection } from "../status/readouts/FoundryInspector";
import { HALL,groundToPlan,groundToScreen,type FoundrySelection } from "../../procedural/terrain/layout/layout";
import { compactDateLabel } from "../status/readouts/copy";
import type { RouteId } from "../../operations/types";
import { PageLoader } from "../../../shared/components/shell/loading/orb/LoadingOrb";
import { photoNoticeWidth } from "../status/readouts/overlay";
import { FoundryMilestoneToast } from "../status/milestones/FoundryMilestoneToast";
import { constructionAt,constructionKey,CONSTRUCTION_LABEL } from "../../operations/construction/construction";
import { afterLoaderPaint } from "../../startup/startup";
import { measureStartupAsync,measureStartupStage } from "../../startup/diagnostics/startupDiagnostics";
import { initialSceneMode,toggleInspection,type FoundrySceneMode } from "../../procedural/scene/state/sceneMode";
import type { SceneProjection } from "../../blender/camera/blenderCamera";
import { showBearing,useSize,useNoticePlacement,useRouteProgress,CapacityReadout } from "../status/readouts/FoundryReadouts";
import "../../../shared/styles/pages/foundry/foundry.css";

const Scene = lazy(() => measureStartupAsync("scene-module", () => import("./FoundryScene")));
function canUseWebGL() {
  try { const canvas = document.createElement("canvas"); const gl = canvas.getContext("webgl2"); if (!gl) return false; gl.getExtension("WEBGL_lose_context")?.loseContext(); return true; } catch { /* Expected fallback: A failed WebGL probe selects the non-WebGL fallback screen. */ return false; }
}

/** `onReady`: the host's boot orb (components/Foundry.tsx) stays up until the first complete frame. */
export default function FoundryExperience({ onReady }: { onReady?: () => void } = {}) {
  const host = useRef<HTMLDivElement>(null);
  const reduced = !!useReducedMotion();
  // `ready` means a complete first frame is on screen (or the static plan, without WebGL); the veil lifts then.
  const [ready, setReady] = useState(false), [webgl, setWebgl] = useState<boolean | null>(null);
  const [sceneMode, setSceneMode] = useState<FoundrySceneMode>(() => initialSceneMode(typeof location === "undefined" ? "" : location.search));
  const [projection, setProjection] = useState<SceneProjection | null>(null);
  const [cameraReset, resetCamera] = useState(0);
  // Controlled orbit station; 0 is the chosen photograph viewpoint. Reset returns to it.
  const [orbit, setOrbit] = useState(0);
  // Forward/back: each request is one eased step along the sight line (the scene clamps it).
  const [dolly, setDolly] = useState<{ direction: 1 | -1; seq: number }>({ direction: 1, seq: 0 });
  const stepView = useCallback((direction: 1 | -1) => setDolly(previous => ({ direction, seq: previous.seq + 1 })), []);
  const orbitView = useCallback((step: 1 | -1) => setOrbit(value => value + step), []);
  // The view control's camera dot follows the live camera without re-rendering the page. The
  // last bearing is kept, so a dial that mounts after the camera moved starts in the right place.
  const dial = useRef<SVGSVGElement | null>(null), bearing = useRef<number | null>(null);
  const followHeading = useCallback((degrees: number) => { bearing.current = cameraBearing(degrees); showBearing(dial.current, bearing.current); }, []);
  const dialRef = useCallback((node: SVGSVGElement | null) => { dial.current = node; showBearing(node, bearing.current); }, []);
  const [flow, setFlow] = useState(false);
  // Trees and shrubs on (the photograph's look); off clears tree-blocked viewpoints. Blender scene only.
  const [vegetation, setVegetation] = useState(true);
  const resetView = useCallback(() => { setOrbit(0); resetCamera(value => value + 1); }, []);
  const changeSceneMode = useCallback((mode: FoundrySceneMode) => {
    setSceneMode(mode); setProjection(null); setReady(false);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void afterLoaderPaint(controller.signal).then(() => setWebgl(measureStartupStage("webgl-capability", canUseWebGL))).catch(() => {});
    return () => controller.abort();
  }, []);
  const [cutaway, setCutaway] = useState(false);
  const [route, setRoute] = useState<RouteId>("purchased");
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  // The media controls stay up until the reader minimizes them; that choice is remembered.
  const [minimized, setMinimized] = useState(readControlsMinimized);
  const minimize = useCallback((next: boolean) => { setMinimized(next); writeControlsMinimized(next); }, []);
  // The first reveal tells the host to fade its boot orb; later veils (a renderer rollback) carry their own.
  const booted = useRef(false), hostReady = useRef(onReady);
  hostReady.current = onReady;
  const readyScene = useCallback(() => { setReady(true); booted.current = true; hostReady.current?.(); }, []);
  const { clock, snapshot } = useFoundryPlayback(host, ready, reduced);
  const { at, playing, active, toast, toastAlso } = snapshot;
  const size = useSize(host);
  const notice = useNoticePlacement(host);
  // After the last reported day the scene is a labelled forecast, never reported operations.
  const forecast = at > REPORTED_THROUGH;

  // Business state changes only when the playhead crosses a ledger event.
  const eventIndex = FOUNDRY_LEDGER.filter(event => effectiveTime(event) <= at).length;
  const state = useMemo(() => reconstruct(eventIndex ? effectiveTime(FOUNDRY_LEDGER[eventIndex - 1]) : clock.start, FOUNDRY_LEDGER), [eventIndex, clock]);
  const progress = useRouteProgress(at);
  const display = useMemo(() => furnaceDisplay(state), [state]);
  const legacy = display.phase === "construction";
  const running = playing && active;
  const delivered = deliveryLedger(state).delivered;
  const offered = (id: RouteId) => routeVisible(id, state) && (id !== "stibnite" || progress.stibnite.reachable > 0);
  const rawConstruction = constructionAt(at);
  const constructionId = constructionKey(rawConstruction);
  const construction = useMemo(() => rawConstruction, [constructionId]);
  const noticed = toast ? [toast, ...toastAlso] : [];
  const commissioningNews = noticed.some(event => event.id === "commissioning-start");
  const selectedOffered = offered(route);
  useEffect(() => { if (!selectedOffered) setRoute("purchased"); }, [selectedOffered]);
  useEffect(() => { if (legacy) setHovered(null); }, [legacy]);
  const selectRoute = useCallback((next: RouteId) => { setRoute(next); setInspection(null); }, []);
  const select = useCallback((selection: FoundrySelection) => setInspection(previous => toggleInspection(previous, selection)), []);
  const commissioningAnchor = sceneMode === "blender" ? projection?.commissioning : (sceneMode === "plan" ? groundToPlan : groundToScreen)([(HALL.minX + HALL.maxX) / 2, HALL.minZ - 1.5], size.width, size.height);
  // One status instance: move it into the media surface only on very narrow
  // measured containers. Minimize/restore uses the same placement decision.
  const statusInDock = size.width > 0 && size.width < 480;
  const status = <div className="foundry-status">
    {construction.phase !== "commissioning" && <button type="button" className="foundry-construction-note" onClick={() => select({ kind: "zone", id: "smelting" })}
      title="Open the expansion's construction details"><span>Expansion</span><strong>{CONSTRUCTION_LABEL[construction.phase]}</strong></button>}
    {delivered.batches.length > 0 && <motion.div className="foundry-deliveries" key={`delivery-${delivered.pounds}`} initial={reduced ? false : { opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}>
      <span>DLA delivered</span>
      <p><strong>≈{delivered.pounds?.toLocaleString("en-US")} lb</strong>{delivered.asOf && <small>{compactDateLabel(delivered.asOf)}</small>}</p>
    </motion.div>}
  </div>;

  return <>
    <div ref={host} className={`foundry-page${forecast ? " is-forecast" : ""}${sceneMode === "blender" ? " has-nav" : ""}`} data-ready={ready || undefined} tabIndex={0} role="region" aria-label={`Thompson Falls. Space plays or pauses, arrows step ${SEEK_DAYS} days, 1 to 3 choose a route, C opens the interior cutaway, F shows material flow, T hides or shows trees, Q and E orbit the view, W and S move closer or farther, R resets the view.`}
      onKeyDown={event => {
        if (event.key === "Escape") {
          if (inspection) { setInspection(null); host.current?.focus(); }
          return;
        }
        if (event.target !== event.currentTarget) return;
        // Browser and app shortcuts (Ctrl+S, Ctrl+W, Ctrl+= zoom ...) are never camera or playback keys.
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        const key = event.key.toLowerCase();
        if (key === " ") { event.preventDefault(); if (playing) clock.pause(); else clock.play(); }
        else if (key === "arrowright" || key === "arrowleft") { event.preventDefault(); clock.seek(steppedTime(at, key === "arrowright" ? 1 : -1, clock.start, clock.end)); if (playing) clock.play(); }
        else if (["1", "2", "3"].includes(key)) { const next = ROUTE_ORDER[Number(key) - 1]; if (offered(next)) selectRoute(next); }
        else if (key === "c") setCutaway(value => !value);
        else if (key === "f") setFlow(value => !value);
        else if (sceneMode === "blender" && key === "t") setVegetation(value => !value);
        else if (sceneMode === "blender" && (key === "q" || key === "[")) setOrbit(value => value - 1);
        else if (sceneMode === "blender" && (key === "e" || key === "]")) setOrbit(value => value + 1);
        else if (sceneMode === "blender" && (key === "w" || key === "+" || key === "=")) stepView(1);
        else if (sceneMode === "blender" && (key === "s" || key === "-" || key === "_")) stepView(-1);
        else if (sceneMode === "blender" && key === "r") resetView();
      }}>
      <div className="foundry-scene" role="img" aria-label={`${sceneMode === "blender" ? "Photograph-based aerial reconstruction" : "Overhead illustration"} of Thompson Falls on ${formatDay(at)}, showing the ${ROUTES[route].title.toLowerCase()} route`}>
        {webgl ? <Suspense fallback={null}>
          <Scene state={state} clock={clock} running={running} reduced={reduced} cutaway={cutaway} route={route} progress={progress[route]} forecast={forecast}
            revision={snapshot.revision} construction={construction}
            hovered={hovered} selected={inspection} onReady={readyScene} onHover={setHovered} onSelect={select}
            cameraReset={cameraReset} orbit={orbit} dolly={dolly} flow={flow} vegetation={vegetation} onProjection={setProjection} onHeading={followHeading} onMode={changeSceneMode} />
        </Suspense> : webgl === false ? <FoundryFallback state={state} at={at} route={route} onReady={readyScene} onMode={changeSceneMode} /> : null}
      </div>
      <div className="foundry-vignette" />
      <CapacityReadout at={at} width={size.width} height={size.height} mode={sceneMode} projection={projection}
        installedFurnaces={state.facilities.expansion.installedFurnaces} callout={commissioningNews} />
      {sceneMode === "blender" && ready && <>
        <button type="button" className="foundry-orbit is-left" onClick={() => orbitView(-1)} aria-label="Orbit the view left around the facility (Q)" title="Orbit left (Q)"><ChevronLeft size={18} strokeWidth={1.6} aria-hidden="true" /></button>
        <button type="button" className="foundry-orbit is-right" onClick={() => orbitView(1)} aria-label="Orbit the view right around the facility (E)" title="Orbit right (E)"><ChevronRight size={18} strokeWidth={1.6} aria-hidden="true" /></button>
        <FoundryNavigator station={orbit} dialRef={dialRef} onOrbit={orbitView} onDolly={stepView} onReset={resetView} />
      </>}
      {/* Why the hall changed: shown with the commissioning notice, pinned above the hall. */}
      <AnimatePresence>
        {commissioningNews && size.width > 0 && commissioningAnchor && (!("visible" in commissioningAnchor) || commissioningAnchor.visible === true) && <motion.div key="commissioning" className="foundry-callout" role="note"
          style={{ left: commissioningAnchor.left, top: commissioningAnchor.top }}
          initial={{ opacity: 0, y: reduced ? 0 : 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.3 }}>
          <span>Commissioning · May 2026</span>
          <strong>Nine furnaces installed</strong>
          <small>Three functional lines running manually by May 14</small>
        </motion.div>}
      </AnimatePresence>

      {/* The top band: feed source on the left, view tools (or north) on the right. The notice is its own overlay, centred on the panel. */}
      <div className="foundry-top">
        <RouteTabs selected={route} state={state} progress={progress} forecast={forecast} onSelect={selectRoute} />
        <div className="foundry-top-end">
          <div className="foundry-tools" role="toolbar" aria-label="View">
            {sceneMode === "blender" && <button type="button" className="foundry-tool" aria-pressed={flow} onClick={() => setFlow(value => !value)}
              aria-label={flow ? "Hide material flow (F)" : "Show material flow (F)"} title={flow ? "Hide material flow (F)" : "Material flow (F) · the process sequence, traced on the ground"}>
              <Route size={15} strokeWidth={1.7} aria-hidden="true" />
            </button>}
            <button type="button" className="foundry-tool" aria-pressed={cutaway} onClick={() => setCutaway(value => !value)}
              aria-label={cutaway ? "Close the interior cutaway (C)" : "Open the interior cutaway (C)"}
              title={cutaway ? "Close the roof (C)" : "Interior cutaway (C) · lifts the roof over the process equipment"}>
              {cutaway ? <EyeOff size={15} strokeWidth={1.7} aria-hidden="true" /> : <Eye size={15} strokeWidth={1.7} aria-hidden="true" />}
            </button>
            {sceneMode === "blender" && <button type="button" className="foundry-tool" aria-pressed={!vegetation} onClick={() => setVegetation(value => !value)}
              aria-label={vegetation ? "Hide trees (T)" : "Show trees (T)"} title={vegetation ? "Hide trees (T) · see the site without vegetation" : "Show trees (T)"}>
              <Trees size={15} strokeWidth={1.7} aria-hidden="true">{!vegetation && <path d="m2 2 20 20" />}</Trees>
            </button>}
            {sceneMode === "blender" && <button type="button" className="foundry-tool" onClick={resetView} aria-label="Reset view (R)" title="Reset to the original aerial viewpoint (R)">
              <Focus size={15} strokeWidth={1.7} aria-hidden="true" />
            </button>}
          </div>
          {sceneMode !== "blender" && <div className="foundry-compass" aria-hidden="true"><span>N</span><svg width="16" height="22" viewBox="0 0 22 30"><path d="M11 1 3 24 11 19 19 24Z" fill="#a8b8a5" /><path d="M11 1V19L19 24Z" fill="#506454" /></svg></div>}
        </div>
      </div>
      {/* The overlay spans the widest notice; each notice (text, or with a V16 photograph) sets its own width and centres in it. */}
      <div className={`foundry-notice${notice.inBand ? "" : " is-below"}`} style={{ top: notice.top, width: photoNoticeWidth(notice) }} role="status" aria-live="polite">
        <AnimatePresence mode="wait">
          {toast && <FoundryMilestoneToast key={toast.id} event={toast} also={toastAlso} reduced={reduced} width={notice.width} photoWidth={photoNoticeWidth(notice)} onDismiss={() => clock.dismissToast()} onExplore={() => clock.pause()} />}
        </AnimatePresence>
      </div>
      {route === "stibnite" && <FoundrySchematic state={state} progress={progress.stibnite} clock={clock} running={running} reduced={reduced} forecast={forecast} />}
      {inspection && <FoundryInspector inspection={inspection} state={state} display={display} at={at} environment={sceneMode} onClose={() => setInspection(null)} />}
      <div className="foundry-bottom">
        {!statusInDock && status}
        <div className={`foundry-dock${minimized ? " is-minimized" : ""}`}>
        {minimized
          ? <MinimizedPlayback clock={clock} snapshot={snapshot} ready={ready} onRestore={() => minimize(false)} status={statusInDock ? status : undefined} />
          : <div className="foundry-controls">
            <PlaybackBar clock={clock} snapshot={snapshot} ready={ready} reduced={reduced} onMinimize={() => minimize(true)} status={statusInDock ? status : undefined} />
          </div>}
        </div>
      </div>
      {/* Until a complete frame is on screen nothing of the scene shows: no empty canvas, no half-built geometry. */}
      <AnimatePresence>
        {!ready && <motion.div key="veil" className="foundry-veil" initial={false} exit={{ opacity: 0 }} transition={{ duration: reduced ? 0 : 0.5, ease: [0.4, 0, 0.2, 1] }}>
          {(booted.current || !onReady) && <PageLoader label="Loading Foundry" />}
        </motion.div>}
      </AnimatePresence>
    </div>
  </>;
}

export { showsBlenderNameplate } from "../status/readouts/FoundryReadouts";
