import { ThinkingOrb, resolvePreset, type ModeFrame, type OrbState } from "thinking-orbs";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { OrbInteraction, isolateOrbKey } from "./motion/orbInteraction";
import { orbGeometry, scaledFrame } from "./motion/orbFrames";
import { OrbTouch, type OrbPointer } from "./motion/orbTouch";
import { attachOrbPointer } from "./motion/orbPointer";
import { orbWorkerAvailable, prewarmOrbWorker, startOrbWorker, type OrbWorkerHandle } from "./worker/orbWorkerClient";
import { createPortal } from "react-dom";
import { PresenceContext } from "motion/react";
import { usePageLoadingSignal, usePageOrbSlot } from "../pageLoading";
import "../../../../styles/shell/motion/loading-orb.css";

/**
 * The app's one loading indicator: QuantFiPRO's thinking orb (`thinking-orbs`,
 * the same package and approach as QFP's AiThinkingOrb). A monochrome dotted
 * cube — the library's `solving` animation, QFP's house "working" animation —
 * drawn on a 2D canvas with its own frame loop, so it never touches React
 * state. The library paints a still frame under prefers-reduced-motion and
 * stops drawing offscreen or in a hidden tab.
 *
 * The page loader (`interactive`) draws the same frames on a worker thread
 * when the webview supports OffscreenCanvas (see `orbWorkerClient.ts`), so a
 * busy main thread cannot stall it; elsewhere it keeps the library path. That
 * one thread is started while the app is idle and shared by every loader.
 *
 * The theme is pinned dark: Antimonkey has no light mode, and `auto` would
 * watch the document's class changes for every mounted orb.
 *
 * Accessibility lives here: the canvas is hidden and a polite live region
 * carries `label`. Pass `decorative` where the surrounding text already says
 * what is loading.
 */
export function LoadingOrb({ label = "Loading", size = 20, state = "solving", decorative = false, className = "", interactive = false }: {
  label?: string; size?: number; state?: OrbState; decorative?: boolean; className?: string; interactive?: boolean;
}) {
  // Between the library's tuned sizes, draw the smaller design's own geometry
  // on the next tuned canvas up and let CSS fit it: the same orb, larger, and
  // downsampled rather than stretched so its dots stay sharp.
  const { tuned, canvas, design } = orbGeometry(size);
  const button = useRef<HTMLButtonElement>(null);

  // Worker path: decided once at mount, and left only if the worker fails.
  // Hover and click never touch React state, so the canvas is never rebuilt.
  const [onWorker, setOnWorker] = useState(() => interactive && orbWorkerAvailable());
  const worker = useRef<OrbWorkerHandle | null>(null);
  useEffect(() => {
    const host = button.current;
    if (!interactive || !onWorker || !host) return;
    const handle = startOrbWorker(host, { state, design, canvasSize: canvas, cssSize: size, onFail: () => setOnWorker(false) });
    worker.current = handle;
    return () => { handle.dispose(); if (worker.current === handle) worker.current = null; };
  }, [interactive, onWorker, state, design, canvas, size]);

  // Main-thread path: the library draws; the boost and touch are integrated in `frame`.
  const interaction = useMemo(() => new OrbInteraction(resolvePreset(state, design).speed, active => {
    if (button.current) button.current.dataset.boosted = String(active);
  }), [state, design]);
  const touch = useMemo(() => new OrbTouch(), []);
  const frame = useMemo<ModeFrame>(() => {
    const draw = scaledFrame(state, design);
    return (size, time) => {
      touch.step(performance.now() / 1000);
      const drawn = draw(size, interaction.frameTime(time), {});
      return touch.active ? touch.apply(drawn, size) : drawn;
    };
  }, [state, design, interaction, touch]);

  // Drag to spin, lean toward the pointer, grow while held: input goes to
  // whichever path draws. Under reduced motion the orb only takes the click.
  useEffect(() => {
    const host = button.current;
    if (!interactive || !host || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const send = (pointer: OrbPointer) => worker.current ? worker.current.pointer(pointer) : touch.handle(pointer);
    return attachOrbPointer(host, size, send, () => worker.current ? worker.current.release() : touch.release());
  }, [interactive, onWorker, size, touch]);
  useEffect(() => {
    if (!interactive || onWorker) return;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => interaction.setReduced(media.matches);
    update(); media.addEventListener("change", update);
    return () => { media.removeEventListener("change", update); interaction.dispose(); };
  }, [interactive, onWorker, interaction]);

  const speed = resolvePreset(state, design).speed / resolvePreset(state, canvas).speed;
  const orb = interactive && onWorker ? null
    : <ThinkingOrb state={state} size={canvas} theme="dark" role="presentation" aria-hidden="true" style={{ width: size, height: size }}
      {...(interactive ? { frame, speed } : tuned ? {} : { frame: scaledFrame(state, design), speed })} />;
  return <span role={decorative ? undefined : "status"} aria-live={decorative ? undefined : "polite"} aria-hidden={decorative || undefined}
    className={`loading-orb ${className}`.trim()} style={{ width: size, height: size }} data-loading-orb={state}>
    {interactive ? <button ref={button} type="button" className="loading-orb-button" aria-label="Animate loading orb"
      onKeyDown={isolateOrbKey} onKeyUp={isolateOrbKey} onClick={event => {
        event.stopPropagation();
        if (worker.current) worker.current.boost();
        else interaction.activate(performance.now() / 1000);
      }}>
      {orb}
    </button> : orb}
    {!decorative && <span className="loading-orb-label">{label}</span>}
  </span>;
}

// Start the shared orb thread once the app is idle, so the first heavy page
// (Financials, Foundry) finds it already running instead of booting it while
// that page keeps the main thread busy.
if (orbWorkerAvailable()) {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(prewarmOrbWorker, { timeout: 2000 });
  else setTimeout(prewarmOrbWorker, 200);
}

/** The page loader's orb: the 32px design, 30% larger. */
export const PAGE_ORB_SIZE = 42;

/**
 * A page that has nothing to show yet: the orb alone, just above the centre
 * of the page area. Every page-level load uses this, so no page announces
 * itself with its own "Loading …" sentence. While it is mounted the shell
 * holds back the page's background and toolbar (see pageLoading.ts).
 *
 * The `.page-loader` cover stays in the page (a page may give it a ground, as
 * the book does); the orb itself is drawn in the shell's orb slot, so it sits
 * on exactly the same pixel on every page. Outside a shell it stays inline.
 * It fades out when `fading` is set or when an exiting AnimatePresence child
 * (Foundry's veil) is taking it away.
 */
export function PageLoader({ label, className = "", fading = false }: { label: string; className?: string; fading?: boolean }) {
  usePageLoadingSignal();
  const slot = usePageOrbSlot();
  // Motion's presence, read with our own useContext (no motion hook on the render path).
  const present = useContext(PresenceContext)?.isPresent ?? true;
  const orb = <div className={`page-loader-orb${fading || !present ? " is-fading" : ""}`}>
    <LoadingOrb label={label} size={PAGE_ORB_SIZE} interactive />
  </div>;
  return <div className={`page-loader ${className}`.trim()}>
    {slot ? createPortal(orb, slot) : orb}
  </div>;
}
