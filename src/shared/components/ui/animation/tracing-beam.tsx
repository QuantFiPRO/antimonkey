import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { motion, useMotionValueEvent, useReducedMotion, useScroll, useTransform } from "motion/react";
import "../../../styles/primitives/widgets/tracing-beam.css";

/** The rail hangs 44px left of the text; it is drawn only where the scroller leaves that much room. */
export const RAIL_GUTTER = 48;

/**
 * Where the lit beam sits for a scroll position. `progress` is the scroller's
 * 0–1 position and `height` the traced content's height: `progress × height`
 * always falls inside the visible part of the content, so the head stays on
 * screen from the first line to the last. The tail fades back up the track.
 */
export function beamSpan(progress: number, height: number, viewport: number) {
  const clamp = (value: number) => Math.min(height, Math.max(0, value));
  const head = clamp(progress * height);
  return { head, tail: clamp(head - Math.max(120, viewport * 0.45)) };
}

/**
 * Aceternity's Tracing Beam (ui.aceternity.com/components/tracing-beam) in the
 * app's red-on-black: a faint track beside the content with a red beam that
 * follows the reader down it. It is bound to `scrollRef`, the element that
 * actually scrolls, rather than the window, and is drawn beside the text —
 * aria-hidden and never hit-testable, so selection and scrolling are the
 * text's own. Square marker, like every other dot in the app. Under reduced
 * motion only the static track remains.
 */
export function TracingBeam({ scrollRef, children, className = "" }: {
  scrollRef: RefObject<HTMLElement | null>; children: ReactNode; className?: string;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const [viewport, setViewport] = useState(0);
  const [started, setStarted] = useState(false);
  const [fits, setFits] = useState(false);
  const reduced = !!useReducedMotion();
  const gradient = `tracing-beam-${useId().replace(/[^\w-]/g, "")}`;

  // Highlights, late images and window resizes all change the height; follow them.
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const measure = () => setHeight(content.offsetHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);
  // The scroller is this component's parent, so React attaches its ref only after our layout
  // effects have run. Read it in a passive effect, and re-read it on every measurement.
  useEffect(() => {
    const measure = () => {
      const scroller = scrollRef.current, content = contentRef.current;
      if (!scroller || !content) return;
      setViewport(scroller.clientHeight);
      setFits(content.getBoundingClientRect().left - scroller.getBoundingClientRect().left >= RAIL_GUTTER);
    };
    measure();
    const scroller = scrollRef.current;
    if (!scroller || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [scrollRef]);

  const { scrollYProgress } = useScroll({ container: scrollRef });
  useMotionValueEvent(scrollYProgress, "change", value => setStarted(value > 0));
  // Follow the scroll position directly; springs visibly trail rapid scrolling and match jumps.
  const head = useTransform(() => beamSpan(scrollYProgress.get(), height, viewport).head);
  const tail = useTransform(() => beamSpan(scrollYProgress.get(), height, viewport).tail);

  return <div className={`tracing-beam ${className}`.trim()}>
    {fits && <div className="tracing-beam-rail" aria-hidden="true">
      <span className={`tracing-beam-marker${started ? " is-started" : ""}`}><span /></span>
      {height > 0 && <svg className="tracing-beam-svg" width="20" height={height} viewBox={`0 0 20 ${height}`}>
        <path d={`M 10 0 V ${height}`} className="tracing-beam-track" />
        {!reduced && <>
          <path d={`M 10 0 V ${height}`} className="tracing-beam-glow" stroke={`url(#${gradient})`} />
          <defs>
            <motion.linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={head} y2={tail}>
              <stop offset="0" stopColor="#f01414" stopOpacity="0" />
              <stop offset="0" stopColor="#ff4b3e" />
              <stop offset="0.325" stopColor="#c80000" />
              <stop offset="1" stopColor="#5c0000" stopOpacity="0" />
            </motion.linearGradient>
          </defs>
        </>}
      </svg>}
    </div>}
    <div ref={contentRef} className="tracing-beam-content">{children}</div>
  </div>;
}
