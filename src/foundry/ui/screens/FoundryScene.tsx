import { Component, lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import type { FoundryState, RouteId } from "../../operations/types";
import type { FoundryClock } from "../../operations/playback/clock/playback";
import type { FoundrySelection } from "../../procedural/terrain/layout/layout";
import type { RouteProgress } from "../../operations/playback/routes/routes";
import type { ConstructionState } from "../../operations/construction/construction";
import type { SceneProjection } from "../../blender/camera/blenderCamera";
import { initialSceneMode, type FoundrySceneMode } from "../../procedural/scene/state/sceneMode";
import { measureStartupAsync } from "../../startup/diagnostics/startupDiagnostics";
import { blenderStage, failBlenderReport } from "../../blender/assets/diagnostics/blenderDiagnostics";

export interface SceneProps {
  state: FoundryState; clock: FoundryClock; running: boolean; reduced: boolean; cutaway: boolean;
  forecast: boolean; route: RouteId; progress: RouteProgress;
  hovered: string | null; selected: FoundrySelection; revision: number; construction: ConstructionState;
  onReady: () => void; onHover: (id: string | null) => void; onSelect: (selection: FoundrySelection) => void;
  onProjection?: (anchors: SceneProjection) => void;
  onMode?: (mode: FoundrySceneMode) => void;
  cameraReset?: number;
  /** Controlled orbit station (0 = the chosen photograph viewpoint). Blender scene only. */
  orbit?: number;
  /** Forward/back: one step closer (1) or farther (-1) along the sight line; each new `seq` is one step. Blender scene only. */
  dolly?: { direction: 1 | -1; seq: number };
  /** Where north lies on the view control's dial (degrees clockwise from the view direction). */
  onHeading?: (degrees: number) => void;
  /** Show the selected route as a quiet ground-level trace. Blender scene only. */
  flow?: boolean;
  /** Draw trees and shrubs (default true). Blender scene only. */
  vegetation?: boolean;
}

// Each branch owns its resources. The rollback branch is neither imported nor
// mounted unless requested or the Blender scene fails.
const BlenderScene = lazy(() => blenderStage("scene-module", () => measureStartupAsync("blender-scene-module", () => import("../../blender/scene/BlenderFoundryScene"))));
const ProceduralScene = lazy(() => measureStartupAsync("procedural-scene-module", () => import("../../procedural/scene/ProceduralFoundryScene")));

class BlenderBoundary extends Component<{ children: ReactNode; onFailure: (error: unknown) => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { this.props.onFailure(error); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function FoundryScene(props: SceneProps) {
  const [mode, setMode] = useState(() => initialSceneMode(typeof location === "undefined" ? "" : location.search));
  // The report is kept in the console and local storage; nothing is labelled over the scene.
  const fail = useCallback((error: unknown) => {
    failBlenderReport(error);
    setMode("procedural");
  }, []);
  useEffect(() => { props.onMode?.(mode); }, [mode, props.onMode]);
  return <Suspense fallback={null}>
    {mode === "blender"
      ? <BlenderBoundary onFailure={fail}><BlenderScene {...props} onFailure={fail} /></BlenderBoundary>
      : <ProceduralScene {...props} />}
  </Suspense>;
}
