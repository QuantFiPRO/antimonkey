import { Component, lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from "react";
import { PageLoader } from "../../../shell/loading/orb/LoadingOrb";
import { afterLoaderPaint } from "../../../../../foundry/startup/startup";
import { measureStartupAsync } from "../../../../../foundry/startup/diagnostics/startupDiagnostics";

// Neither application downloads Three.js while browsing the other pages.
const FoundryExperience = lazy(() => measureStartupAsync("experience-module", () => import("../../../../../foundry/ui/screens/FoundryExperience")));
class FoundryBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? <div role="alert">FOUNDRY could not load. <button onClick={() => window.location.reload()}>Reload</button></div> : this.props.children;
  }
}
/**
 * One loading orb for the whole cold load: the same element stays mounted from the first paint,
 * through the page chunk, asset load, shader compile and first frame, and fades with the page's
 * black veil. (V14 swapped between three separately mounted orbs, so it restarted twice.)
 */
export const BOOT_FADE_MS = 500;
export function Foundry() {
  const [mount, setMount] = useState(false);
  const [boot, setBoot] = useState<"loading" | "fading" | "done">("loading");
  useEffect(() => {
    if (boot !== "fading") return;
    const timer = window.setTimeout(() => setBoot("done"), BOOT_FADE_MS + 80);
    return () => window.clearTimeout(timer);
  }, [boot]);
  useEffect(() => {
    const controller = new AbortController();
    void afterLoaderPaint(controller.signal).then(() => { if (!controller.signal.aborted) setMount(true); }).catch(() => {});
    return () => controller.abort();
  }, []);
  const ready = useCallback(() => setBoot(value => value === "loading" ? "fading" : value), []);
  return <FoundryBoundary>
    <Suspense fallback={null}>
      {mount && <FoundryExperience onReady={ready} />}
    </Suspense>
    {boot !== "done" && <div className={`foundry-boot${boot === "fading" ? " is-fading" : ""}`} aria-hidden={boot === "fading" || undefined}>
      <PageLoader label="Loading Foundry" fading={boot === "fading"} />
    </div>}
  </FoundryBoundary>;
}
