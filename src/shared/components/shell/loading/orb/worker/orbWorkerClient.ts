import { paintFrame, resolvePreset, type OrbSize, type OrbState } from "thinking-orbs/engine";
import { OrbBoostFlag } from "../motion/orbInteraction";
import { scaledFrame } from "../motion/orbFrames";
import type { OrbPointer } from "../motion/orbTouch";
import { ORB_REDUCED_TIME, orbBackingScale, type OrbWorkerMessage, type OrbWorkerReply, type OrbWorkerReplyEnvelope } from "../motion/orbWorkerLoop";

/** True when the page orb can draw on its own thread. Missing in SSR, vitest/jsdom and older webviews. */
export function orbWorkerSupported(scope: unknown = globalThis) {
  const g = scope as { window?: unknown; Worker?: unknown; OffscreenCanvas?: unknown; HTMLCanvasElement?: { prototype?: { transferControlToOffscreen?: unknown } } };
  return typeof g.window !== "undefined" && typeof g.Worker === "function" && typeof g.OffscreenCanvas === "function"
    && typeof g.HTMLCanvasElement?.prototype?.transferControlToOffscreen === "function";
}

export interface OrbWorkerHandle { boost(): void; pointer(pointer: OrbPointer): void; release(): void; dispose(): void }

/**
 * The one orb thread, shared by every page orb for the page's lifetime.
 *
 * Booting a worker needs the main thread (Chromium finishes a dedicated
 * worker's start on its parent thread), and a page loader mounts exactly when
 * a heavy page starts parsing models and compiling shaders. A thread per
 * loader therefore showed a frozen placeholder for as long as the page kept
 * the main thread busy. The shared thread is started once — ahead of time,
 * when the app is idle — and each loader only transfers its canvas to it.
 */
type SharedOrbWorker = { worker: Worker; sessions: Map<number, (reply: OrbWorkerReply) => void> };
let shared: SharedOrbWorker | null = null;
let broken = false;
let nextSession = 1;

function breakSharedWorker() {
  if (broken) return;
  broken = true;
  const current = shared;
  shared = null;
  if (!current) return;
  const sessions = [...current.sessions.values()];
  current.sessions.clear();
  current.worker.onmessage = current.worker.onerror = null;
  try { current.worker.terminate(); } catch { /* Expected fallback: The worker may already have exited; pending sessions still receive failure. */ }
  for (const reply of sessions) reply({ type: "failed" });
}

function sharedOrbWorker(): SharedOrbWorker | null {
  if (broken) return null;
  if (shared) return shared;
  try {
    const worker = new Worker(new URL("./orbWorker.ts", import.meta.url), { type: "module" });
    const sessions = new Map<number, (reply: OrbWorkerReply) => void>();
    worker.onmessage = (event: MessageEvent<OrbWorkerReplyEnvelope>) => {
      const data = event.data;
      if (data && typeof data.session === "number") sessions.get(data.session)?.(data.reply);
    };
    worker.onerror = event => { event.preventDefault?.(); breakSharedWorker(); };
    shared = { worker, sessions };
    return shared;
  } catch {
    breakSharedWorker();
    return null;
  }
}

/** True while page orbs can still use the worker: supported, and the shared thread has not failed. */
export function orbWorkerAvailable() {
  return !broken && orbWorkerSupported();
}

/** Start the shared orb thread now (call when idle), so the first heavy page finds it running. */
export function prewarmOrbWorker() {
  if (orbWorkerAvailable()) sharedOrbWorker();
}

/**
 * Mount the worker-drawn orb inside `host` (the page loader's button).
 *
 * The canvases are created here rather than by React: a transferred canvas can
 * never be transferred again, and StrictMode re-runs effects on the same DOM.
 * A one-off placeholder frame (painted here, at the page clock's phase) covers
 * the moments before the worker's first frame, so the orb never blinks out.
 * The main thread only posts messages afterwards; `data-boosted` stays a DOM
 * attribute for the CSS scale, never React state. Disposing ends this orb's
 * session; the shared thread keeps running for the next loader.
 */
export function startOrbWorker(host: HTMLElement, { state, design, canvasSize, cssSize, onFail }: {
  state: OrbState; design: OrbSize; canvasSize: number; cssSize: number; onFail: () => void;
}): OrbWorkerHandle {
  const scale = orbBackingScale(canvasSize, cssSize, typeof devicePixelRatio === "number" ? devicePixelRatio : 1);
  const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let reduced = media?.matches ?? false;
  const flag = new OrbBoostFlag(active => { host.dataset.boosted = String(active); });
  flag.setReduced(reduced);

  const makeCanvas = () => {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("role", "presentation");
    canvas.setAttribute("aria-hidden", "true");
    canvas.style.width = `${cssSize}px`;
    canvas.style.height = `${cssSize}px`;
    canvas.style.display = "block";
    return canvas;
  };
  const placeholder = makeCanvas();
  placeholder.width = placeholder.height = Math.round(canvasSize * scale);
  // CPU raster, like the worker's: no GPU work queued behind a loading 3D page.
  const ctx = placeholder.getContext("2d", { willReadFrequently: true });
  if (ctx) {
    const speed = resolvePreset(state, design).speed;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    paintFrame(ctx, scaledFrame(state, design)(canvasSize, reduced ? ORB_REDUCED_TIME : performance.now() / 1000 * speed, {}), true);
  }
  const canvas = makeCanvas();
  host.append(canvas, placeholder);

  let thread: SharedOrbWorker | undefined;
  const session = nextSession++;
  let disposed = false;
  let visible = true, intersecting = true;
  const post = (message: OrbWorkerMessage, transfer: Transferable[] = []) => {
    try { thread?.worker.postMessage({ session, message }, transfer); } catch { fail(); }
  };
  const updateVisible = () => {
    const next = intersecting && document.visibilityState !== "hidden";
    if (next === visible) return;
    visible = next;
    post({ type: "visible", value: visible });
  };
  const onReduced = () => {
    reduced = media?.matches ?? false;
    flag.setReduced(reduced);
    post({ type: "reduced", value: reduced });
  };
  const io = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver(([entry]) => {
    intersecting = entry?.isIntersecting ?? true;
    updateVisible();
  }) : null;

  const teardown = () => {
    if (disposed) return;
    disposed = true;
    io?.disconnect();
    document.removeEventListener("visibilitychange", updateVisible);
    media?.removeEventListener?.("change", onReduced);
    flag.dispose();
    if (thread) {
      thread.sessions.delete(session);
      try { thread.worker.postMessage({ session, message: { type: "dispose" } satisfies OrbWorkerMessage }); } catch { /* Expected fallback: The worker may already have exited; the caller still removes its canvas. */ }
      thread = undefined;
    }
    canvas.remove();
    placeholder.remove();
  };
  function fail() {
    if (disposed) return;
    teardown();
    onFail();
  }

  try {
    thread = sharedOrbWorker() ?? undefined;
    if (!thread) throw new Error("The orb worker is unavailable.");
    thread.sessions.set(session, reply => {
      if (reply?.type === "ready") placeholder.remove();
      else if (reply?.type === "failed") fail();
    });
    const offscreen = canvas.transferControlToOffscreen();
    visible = document.visibilityState !== "hidden";
    post({ type: "init", canvas: offscreen, state, design, size: canvasSize, scale, origin: performance.timeOrigin, reduced, visible }, [offscreen]);
  } catch {
    fail();
  }
  if (disposed) return { boost() {}, pointer() {}, release() {}, dispose() {} };
  io?.observe(canvas);
  document.addEventListener("visibilitychange", updateVisible);
  media?.addEventListener?.("change", onReduced);

  return {
    boost() {
      if (disposed || !flag.activate()) return;
      post({ type: "boost", at: performance.now() / 1000 });
    },
    pointer(pointer) { if (!disposed && !reduced) post({ type: "pointer", ...pointer }); },
    release() { if (!disposed) post({ type: "release" }); },
    dispose: teardown,
  };
}
