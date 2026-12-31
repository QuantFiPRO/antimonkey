/** Startup-only User Timing entries. They never drive playback, update React,
 * collect user data, or introduce another animation loop. Host tools can inspect
 * `foundry:*` measures alongside long tasks without showing loader text. */
type Timing = Pick<Performance, "mark" | "measure" | "clearMarks">;
let sequence = 0;

export function startStartupStage(stage: string, timing: Timing | undefined = globalThis.performance, signal?: AbortSignal): () => void {
  const mark = `foundry:${stage}:start:${++sequence}`;
  let marked = false, finished = false;
  try { timing?.mark(mark); marked = !!timing; } catch { /* User Timing is optional. */ }
  const complete = () => {
    if (finished) return;
    finished = true;
    signal?.removeEventListener("abort", complete);
    if (!marked) return;
    try { timing?.measure(`foundry:${stage}`, mark); } catch { /* Expected fallback: Older hosts may lack timing measurement support. */ }
    try { timing?.clearMarks(mark); } catch { /* Expected fallback: Startup can continue if diagnostic timing marks cannot be cleared. */ }
  };
  if (signal?.aborted) complete();
  else signal?.addEventListener("abort", complete, { once: true });
  return complete;
}

export function measureStartupStage<T>(stage: string, run: () => T, timing?: Timing): T {
  const complete = startStartupStage(stage, timing);
  try { return run(); } finally { complete(); }
}

export async function measureStartupAsync<T>(stage: string, run: () => Promise<T>, timing?: Timing, signal?: AbortSignal): Promise<T> {
  const complete = startStartupStage(stage, timing, signal);
  try { return await run(); } finally { complete(); }
}
