import type { LandscapeData } from "../procedural/landscape/worker/landscapePreparation";
import { measureStartupStage, startStartupStage } from "./diagnostics/startupDiagnostics";

const abortError = () => new DOMException("Foundry initialization cancelled", "AbortError");
/** Two RAFs allow an actual paint; the following task runs outside the paint
 * callback. Unlike Promise.resolve(), this gives the orb's loop CPU time.
 */
export function afterLoaderPaint(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(abortError()); return; }
    let frame = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => { cancelAnimationFrame(frame); clearTimeout(timer); signal.removeEventListener("abort", cancel); reject(abortError()); };
    signal.addEventListener("abort", cancel, { once: true });
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(); }, 0);
      });
    });
  });
}

/** A cancellable task boundary for many small CPU batches. Paint gating belongs
 * at startup/presentation, rather than adding two RAFs to every fallback row. */
export function yieldStartupTask(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(abortError()); return; }
    const cancel = () => { clearTimeout(timer); signal.removeEventListener("abort", cancel); reject(abortError()); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", cancel); resolve(); }, 0);
    signal.addEventListener("abort", cancel, { once: true });
  });
}

/** One job per mount, terminated on success, failure, or navigation away. */
export async function prepareLandscape(signal: AbortSignal): Promise<LandscapeData> {
  await afterLoaderPaint(signal);
  if (signal.aborted) throw abortError();
  try {
    const data = await new Promise<LandscapeData>((resolve, reject) => {
      const worker = measureStartupStage("landscape-worker-start", () => new Worker(new URL("../procedural/landscape/worker/landscape.worker.ts", import.meta.url), { type: "module" }));
      const complete = startStartupStage("landscape-worker-job");
      const finish = () => {
        complete();
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
        worker.terminate(); signal.removeEventListener("abort", cancel);
      };
      const cancel = () => { finish(); reject(abortError()); };
      signal.addEventListener("abort", cancel, { once: true });
      worker.onmessage = event => {
        finish();
        const message = event.data as { data?: LandscapeData; error?: string };
        if (message.data) resolve(message.data);
        else reject(new Error(message.error ?? "Incomplete landscape payload"));
      };
      worker.onerror = event => { event.preventDefault(); finish(); reject(new Error("Landscape worker unavailable")); };
      worker.onmessageerror = () => { finish(); reject(new Error("Landscape transfer failed")); };
    });
    // Do not follow a worker message with a new React/Three initialization task
    // in the same turn. The prepared cache is installed before any scene mounts.
    await afterLoaderPaint(signal);
    const { installTerrainCache } = await import("../procedural/terrain/terrain");
    if (signal.aborted) throw abortError();
    measureStartupStage("terrain-cache-install", () => installTerrainCache(data.ground));
    return data;
  } catch (error) {
    if (signal.aborted) throw error;
    // Keep Foundry functional under worker-blocking CSP/older hosts. The cold
    // sampler also yields between bounded construction batches on this path.
    const { buildLandscapeData } = await import("../procedural/landscape/worker/landscapePreparation");
    if (signal.aborted) throw abortError();
    return buildLandscapeData(() => yieldStartupTask(signal), undefined, true);
  }
}
