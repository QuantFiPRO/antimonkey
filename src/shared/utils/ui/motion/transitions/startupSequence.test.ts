import { describe, expect, it } from "vitest";
import { typewriterFrames } from "../../../../components/ui/animation/motion-typewriter-utils/sequence";
import introSource from "../../../../components/shell/loading/StartupIntro.tsx?raw";
import {
  STARTUP_DELETING_MS, STARTUP_SEQUENCE, STARTUP_TV_OFF, STARTUP_TV_OFF_SECONDS, STARTUP_TV_OFF_SKIPPED_SECONDS, STARTUP_TYPING_MS,
} from "./startupSequence";

const frames = () => typewriterFrames(STARTUP_SEQUENCE, STARTUP_TYPING_MS, STARTUP_DELETING_MS);
const keystrokes = (typing: number, deleting: number) => typewriterFrames(STARTUP_SEQUENCE, typing, deleting)
  .filter((frame, index, all) => index === 0 || frame.text !== all[index - 1].text)
  .reduce((total, frame) => total + frame.delayMs, 0);

describe("startup typewriter sequence", () => {
  it("shortens keystrokes by about a quarter from the previous 60 / 30 ms pace", () => {
    expect(STARTUP_TYPING_MS / 60).toBeCloseTo(0.75, 1);
    expect(STARTUP_DELETING_MS / 30).toBeCloseTo(0.75, 1);
    // Every keystroke frame is quicker; the deliberate pauses keep their length.
    const ratio = (keystrokes(STARTUP_TYPING_MS, STARTUP_DELETING_MS) - 300) / (keystrokes(60, 30) - 300);
    expect(ratio).toBeGreaterThan(0.72);
    expect(ratio).toBeLessThan(0.76);
  });

  it("corrects Antimony by deleting y, then corrects Antimoney by deleting ey", () => {
    const all = frames();
    const antimony = all.findIndex(frame => frame.text === "Welcome to ANTIMONY");
    expect(all.slice(antimony + 1, antimony + 5)).toEqual([
      { text: "Welcome to ANTIMONY", delayMs: 650 },
      { text: "Welcome to ANTIMON", delayMs: STARTUP_DELETING_MS },
      { text: "Welcome to ANTIMONE", delayMs: STARTUP_TYPING_MS },
      { text: "Welcome to ANTIMONEY", delayMs: STARTUP_TYPING_MS },
    ]);
    const money = all.findIndex(frame => frame.text === "Welcome to ANTIMONEY");
    expect(all.slice(money + 1, money + 7)).toEqual([
      { text: "Welcome to ANTIMONEY", delayMs: 1000 },
      { text: "Welcome to ANTIMONE", delayMs: STARTUP_DELETING_MS },
      { text: "Welcome to ANTIMON", delayMs: STARTUP_DELETING_MS },
      { text: "Welcome to ANTIMONK", delayMs: STARTUP_TYPING_MS },
      { text: "Welcome to ANTIMONKE", delayMs: STARTUP_TYPING_MS },
      { text: "Welcome to ANTIMONKEY", delayMs: STARTUP_TYPING_MS },
    ]);
  });

  it("preserves the pauses and erases the greeting before completing in under five seconds", () => {
    const all = frames();
    expect(all[0]).toEqual({ text: "", delayMs: 300 });
    const greeting = "Welcome to ANTIMONKEY";
    const monkey = all.findIndex(frame => frame.text === greeting);
    expect(all[monkey + 1]).toEqual({ text: greeting, delayMs: 1100 });
    expect(all.slice(monkey + 2, -1).map(frame => frame.text)).toEqual(
      Array.from({ length: greeting.length }, (_, index) => greeting.slice(0, greeting.length - index - 1)),
    );
    expect(all.at(-1)).toEqual({ text: "", delayMs: 220 });
    const elapsed = all.reduce((total, frame) => total + frame.delayMs, 0);
    expect(elapsed).toBeGreaterThan(4700);
    expect(elapsed).toBeLessThan(5000);
  });

  it("changes only the suffix and keeps non-ASCII characters intact", () => {
    expect(typewriterFrames([{ text: "A😀" }, { text: "A🚀" }], 20, 10)).toEqual([
      { text: "A", delayMs: 20 }, { text: "A😀", delayMs: 20 },
      { text: "A", delayMs: 10 }, { text: "A🚀", delayMs: 20 },
    ]);
    expect(typewriterFrames([])).toEqual([]);
  });
});

describe("startup close", () => {
  it("switches off like a TV: all four edges close on the centre from an explicit open frame", () => {
    expect(STARTUP_TV_OFF.clipPath).toEqual(["inset(0% 0% 0% 0%)", "inset(50% 50% 50% 50%)"]);
    expect(STARTUP_TV_OFF_SECONDS).toBeGreaterThan(STARTUP_TV_OFF_SKIPPED_SECONDS);
    expect(STARTUP_TV_OFF_SKIPPED_SECONDS).toBeGreaterThan(0);
  });

  it("uses the switch-off on exit, the faster keystrokes, and a plain fade only under reduced motion", () => {
    expect(introSource).toContain("{ ...STARTUP_TV_OFF, transition: { duration: skipped ? STARTUP_TV_OFF_SKIPPED_SECONDS : STARTUP_TV_OFF_SECONDS");
    expect(introSource).toContain("? { opacity: 0, transition: { duration: 0.12 } }");
    // A skip must reach the exiting screen: only AnimatePresence's `custom` does that.
    expect(introSource).toContain("<AnimatePresence custom={skipped}");
    expect(introSource).toContain('variants={screenExit(!!reduced)} exit="exit" custom={skipped}');
    expect(introSource).toContain("typingMs={STARTUP_TYPING_MS} deletingMs={STARTUP_DELETING_MS}");
    // The fade/zoom/blur replacement that hid the regression must not come back.
    expect(introSource).not.toMatch(/scale:\s*1\.035|blur\(8px\)/);
  });
});
