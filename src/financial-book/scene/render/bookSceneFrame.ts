import { markBookLoad } from "../lifecycle/bookLoadTiming";
import { OrthographicCamera,Scene,type Object3DEventMap } from "three";
import { writeBookState } from "../../edition/state/bookState";
import { closurePose } from "../geometry/turn/turnScene";
import { BookReadingCamera } from "../camera/readingCamera";
import type { BookSceneLifecycle } from "../lifecycle/mountFinancialBookScene";
import { quietBookFailure } from "../lifecycle/bookFailure";

interface BindBookSceneFrameOptions {
  lifecycle: BookSceneLifecycle;
  frameCamera: (seconds?: number) => void;
  scene: Scene<Object3DEventMap>;
  camera: OrthographicCamera;
  setReady: React.Dispatch<React.SetStateAction<boolean>>;
  readiness: React.RefObject<((ready: boolean) => void) | undefined>;
  setClosedState: React.Dispatch<React.SetStateAction<boolean>>;
  wake: React.RefObject<(() => void) | null>;
  setSpread: React.Dispatch<React.SetStateAction<number>>;
  prefetch: (around: number) => void;
  requestPage: React.RefObject<((page: number) => void) | null>;
  readerCamera: BookReadingCamera;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  toggleClosed: React.RefObject<((closed: boolean) => void) | null>;
}

export function bindBookSceneFrame({
  lifecycle, frameCamera, scene, camera, setReady, readiness, setClosedState, wake, setSpread, prefetch,
  requestPage, readerCamera, setError, toggleClosed,
}: BindBookSceneFrameOptions) {
      const draw = async () => {
        lifecycle.raf = 0;
        if (lifecycle.cancelled || lifecycle.drawFailed || !lifecycle.prepared || !lifecycle.renderer || !lifecycle.runtime || !lifecycle.residency || lifecycle.drawing) return;
        lifecycle.drawing = true; lifecycle.wakeRequested = false;
        try {
          // A rapid destination change can supersede a pending raster. Keep the
          // last rendered endpoint on screen until its new working set exists.
          while (!lifecycle.runtime.texturesReady || lifecycle.residency.resources.size !== lifecycle.runtime.requiredPageIds().length) {
            lifecycle.lastTime = 0;
            await lifecycle.residency.ensure(lifecycle.runtime.requiredPageIds());
            if (lifecycle.cancelled || lifecycle.drawFailed) return;
          }
          lifecycle.runtime.refresh();
          const now = performance.now();
          const seconds = lifecycle.lastTime ? Math.min(.05, (now - lifecycle.lastTime) / 1000) : 0;
          const frame = lifecycle.runtime.update(seconds); lifecycle.lastTime = now;
          while (!lifecycle.runtime.texturesReady || lifecycle.residency.resources.size !== lifecycle.runtime.requiredPageIds().length) {
            lifecycle.lastTime = 0;
            await lifecycle.residency.ensure(lifecycle.runtime.requiredPageIds());
            if (lifecycle.cancelled || lifecycle.drawFailed) return;
          }
          lifecycle.runtime.refresh();
          const pose = closurePose(lifecycle.runtime.closeProgress);
          lifecycle.desk?.fit(pose.swing, pose.slide);
          frameCamera(seconds);
          if (lifecycle.renderer.getContext().isContextLost()) throw new Error("The WebGL context is unavailable. Financial text, tables and sources remain available.");
          lifecycle.renderer.render(scene, camera);
          if (lifecycle.renderer.getContext().isContextLost()) throw new Error("The WebGL context was lost while rendering. Financial text, tables and sources remain available.");
          if (!lifecycle.firstFrameRendered) {
            lifecycle.firstFrameRendered = true; lifecycle.lastTime = 0;
            setReady(true); readiness.current?.(true); markBookLoad("ready");
            lifecycle.entranceTimer = setTimeout(() => {
              if (lifecycle.cancelled || lifecycle.drawFailed || !lifecycle.runtime) return;
              if (lifecycle.runtime.setClosed(false)) { setClosedState(false); wake.current?.(); }
            }, 900);
          }
          const latest = lifecycle.runtime.state.frame();
          if (latest.settledSpread !== lifecycle.currentSpread && !latest.active) {
            lifecycle.currentSpread = latest.settledSpread; setSpread(lifecycle.currentSpread);
            if (!lifecycle.runtime.closed) { prefetch(lifecycle.currentSpread); }
          }
          const shut = lifecycle.runtime.closeProgress === 1;
          if (shut !== lifecycle.wasClosed && (shut || lifecycle.runtime.closeProgress === 0)) {
            lifecycle.wasClosed = shut;
            writeBookState({ closed: shut });
            if (!shut) prefetch(lifecycle.currentSpread);
            if (!shut && lifecycle.pendingDestination !== null) {
              const destination = lifecycle.pendingDestination; lifecycle.pendingDestination = null;
              requestPage.current?.(destination * 2);
            }
          }
          if (!frame.active && !lifecycle.runtime.animating && !readerCamera.animating) lifecycle.lastTime = 0;
        } catch (reason) {
          lifecycle.drawFailed = true;
          if (!lifecycle.cancelled) { setReady(false); setError(quietBookFailure(reason)); readiness.current?.(true); }
        } finally {
          lifecycle.drawing = false;
          if (!lifecycle.cancelled && !lifecycle.drawFailed && lifecycle.runtime && (lifecycle.runtime.state.frame().active || lifecycle.runtime.animating || readerCamera.animating || lifecycle.wakeRequested) && !lifecycle.raf) lifecycle.raf = requestAnimationFrame(draw);
        }
      };
      wake.current = () => { lifecycle.wakeRequested = true; if (!lifecycle.drawing && !lifecycle.raf) lifecycle.raf = requestAnimationFrame(draw); };
      toggleClosed.current = shut => {
        if (!lifecycle.runtime || lifecycle.drawFailed) return;
        clearTimeout(lifecycle.entranceTimer);
        if (!shut) lifecycle.pendingDestination = null;
        if (lifecycle.runtime.setClosed(shut)) { setClosedState(shut); wake.current?.(); }
      };
}
