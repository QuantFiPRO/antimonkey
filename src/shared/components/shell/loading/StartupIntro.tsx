import { useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import TypewriterExample from "../../ui/animation/motion-typewriter";
import {
  STARTUP_ACCENT_FROM, STARTUP_DELETING_MS, STARTUP_SEQUENCE, STARTUP_TV_OFF, STARTUP_TV_OFF_EASE, STARTUP_TV_OFF_SECONDS,
  STARTUP_TV_OFF_SKIPPED_SECONDS, STARTUP_TYPING_MS,
} from "../../../utils/ui/motion/transitions/startupSequence";
import mascot from "../../../../assets/antimonkey-mascot.png";
import "../../../styles/shell/motion/startup.css";

/**
 * Exits keyed on how the intro ended. A skip flips `skipped` in the same render that removes
 * the screen, so the exiting element still holds the old props: AnimatePresence's `custom` is
 * the one value it hands an exiting subtree fresh, which keeps a skipped switch-off brisk.
 */
const screenExit = (reduced: boolean) => ({
  exit: (skipped: boolean) => (reduced
    ? { opacity: 0, transition: { duration: 0.12 } }
    : { ...STARTUP_TV_OFF, transition: { duration: skipped ? STARTUP_TV_OFF_SKIPPED_SECONDS : STARTUP_TV_OFF_SECONDS, ease: STARTUP_TV_OFF_EASE } }),
});
const greetingExit = (reduced: boolean) => ({
  exit: (skipped: boolean) => (reduced
    ? { opacity: 0, transition: { duration: 0.12 } }
    : { opacity: 0, filter: "blur(6px)", y: -4, transition: { duration: skipped ? 0.16 : 0.35 } }),
});

/** Mount the app underneath immediately: its data and chart warm up during the intro. */
export function StartupIntro({ children }: { children: ReactNode }) {
  const [typed, setTyped] = useState(false);
  const [released, setReleased] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const reduced = useReducedMotion();
  const dismiss = () => { setSkipped(true); setTyped(true); setReleased(true); };
  return <div className="startup-root">
    <div className="startup-app" style={{ visibility: typed ? "visible" : "hidden" }} inert={!released} aria-hidden={!released}>
      {children}
    </div>
    <AnimatePresence custom={skipped} onExitComplete={() => setReleased(true)}>
      {!typed && <motion.div className="startup-screen" role="status" aria-live="polite"
        initial={false} variants={screenExit(!!reduced)} exit="exit" custom={skipped}>
        <div className="startup-atmosphere" aria-hidden="true">
          <div className="startup-haze startup-haze-far" />
          <div className="startup-haze startup-haze-near" />
        </div>
        <motion.div className="startup-greeting" initial={{ opacity: 0 }} animate={{ opacity: 1 }}
          variants={greetingExit(!!reduced)} exit="exit" custom={skipped} transition={{ duration: 0.35 }}>
          <motion.img className="startup-mascot" src={mascot} alt="" aria-hidden="true" draggable={false} fetchPriority="high"
            initial={reduced ? false : { opacity: 0, y: 12, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: reduced ? 0 : 1.1, ease: [0.16, 1, 0.3, 1] }} />
          <TypewriterExample sequence={STARTUP_SEQUENCE} typingMs={STARTUP_TYPING_MS} deletingMs={STARTUP_DELETING_MS} accentFrom={STARTUP_ACCENT_FROM} onComplete={() => setTyped(true)}/>
        </motion.div>
        <button className="startup-skip" type="button" aria-label="Skip welcome animation" onClick={dismiss}
          onKeyDown={event => { if (event.key === "Escape") dismiss(); }} autoFocus />
      </motion.div>}
    </AnimatePresence>
  </div>;
}
