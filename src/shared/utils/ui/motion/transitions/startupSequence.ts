import type { TypewriterStep } from "../../../../components/ui/animation/motion-typewriter-utils/sequence";

export const STARTUP_SEQUENCE: readonly TypewriterStep[] = [
  { text: "", holdMs: 300 },
  { text: "Welcome to ANTIMONY", holdMs: 650 },
  { text: "Welcome to ANTIMONEY", holdMs: 1000 },
  { text: "Welcome to ANTIMONKEY", holdMs: 1100 },
  { text: "", holdMs: 220 },
];

/** Like the sidebar wordmark, "Welcome to ANTI" stays white and the suffix is red. */
export const STARTUP_ACCENT_FROM = "Welcome to ANTI".length;

/** Quicker keystrokes; the pauses still give each correction its own beat. */
export const STARTUP_TYPING_MS = 45;
export const STARTUP_DELETING_MS = 22;

/**
 * The TV switch-off that reveals the app: all four edges close on the centre.
 * Explicit keyframes, so the collapse never depends on how the browser
 * serialises the resting `inset(0%)`.
 */
export const STARTUP_TV_OFF: { clipPath: string[] } = {
  clipPath: ["inset(0% 0% 0% 0%)", "inset(50% 50% 50% 50%)"],
};
export const STARTUP_TV_OFF_EASE: [number, number, number, number] = [0.76, 0, 0.24, 1];
/** Seconds: the full switch-off, and the brisker one after a click or Escape. */
export const STARTUP_TV_OFF_SECONDS = 1.05;
export const STARTUP_TV_OFF_SKIPPED_SECONDS = 0.42;
