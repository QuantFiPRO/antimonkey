"use client";

import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { splitAccent, typewriterFrames, type TypewriterStep } from "./motion-typewriter-utils/sequence";
import "./motion-typewriter-utils/index.css";

interface TypewriterProps {
  text?: string;
  sequence?: readonly TypewriterStep[];
  typingMs?: number;
  deletingMs?: number;
  /** Characters from this index on are drawn in the accent colour. */
  accentFrom?: number;
  onComplete?: () => void;
}

/**
 * One frame of text. The lead and accent spans always exist, even when the accent is still
 * empty, so a keystroke only edits text nodes and never changes the element tree. They share
 * one wrapper so the browser still shapes the line as a single run.
 */
export function TypewriterText({ text, accentFrom }: { text: string; accentFrom?: number }) {
  const { lead, accent } = splitAccent(text, accentFrom);
  return <span className="typewriter-text">{lead}<span className="typewriter-accent">{accent}</span></span>;
}

function Playback({ steps, typingMs, deletingMs, accentFrom, onComplete }: {
  steps: readonly TypewriterStep[]; typingMs: number; deletingMs: number; accentFrom?: number; onComplete?: () => void;
}) {
  const [frames] = useState(() => typewriterFrames(steps, typingMs, deletingMs));
  const [index, setIndex] = useState(-1);
  const complete = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const reduced = useReducedMotion();

  useEffect(() => {
    const next = frames[index + 1];
    if (!next) {
      if (!complete.current) {
        complete.current = true;
        onCompleteRef.current?.();
      }
      return;
    }
    const timeout = window.setTimeout(() => setIndex(value => value + 1), next.delayMs);
    return () => window.clearTimeout(timeout);
  }, [frames, index]);

  const widest = steps.reduce((longest, step) => step.text.length > longest.length ? step.text : longest, "");
  const accessibleText = [...steps].reverse().find(step => step.text)?.text ?? "";
  return <h2 className="typewriter" aria-label={accessibleText}>
    <span className="typewriter-measure" aria-hidden="true">{widest}</span>
    <span className="typewriter-line" aria-hidden="true">
      <TypewriterText text={frames[index]?.text ?? ""} accentFrom={accentFrom} />
      <motion.span className="typewriter-caret" aria-hidden="true"
        animate={{ opacity: reduced ? 1 : [1, 0, 1] }}
        transition={reduced ? { duration: 0 } : { duration: 0.7, repeat: Infinity, ease: "linear" }}/>
    </span>
  </h2>;
}

/** The supplied typing component, extended with suffix corrections and erasing. */
function TypewriterExample({ text = "Hello world!", sequence, typingMs = 70, deletingMs = 35, accentFrom, onComplete }: TypewriterProps) {
  const steps = sequence ?? [{ text }];
  // Restart only when the requested text/timings change, not on app data refreshes.
  return <Playback key={JSON.stringify([steps, typingMs, deletingMs])} steps={steps} typingMs={typingMs} deletingMs={deletingMs} accentFrom={accentFrom} onComplete={onComplete}/>;
}

export default TypewriterExample;
