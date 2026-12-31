import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import TypewriterExample, { TypewriterText } from "../../ui/animation/motion-typewriter";
import { splitAccent, typewriterFrames } from "../../ui/animation/motion-typewriter-utils/sequence";
import {
  STARTUP_ACCENT_FROM, STARTUP_DELETING_MS, STARTUP_SEQUENCE, STARTUP_TYPING_MS,
} from "../../../utils/ui/motion/transitions/startupSequence";
import introSource from "./StartupIntro.tsx?raw";
import typewriterCss from "../../ui/animation/motion-typewriter-utils/index.css?raw";
import brandCss from "../../../styles/shell/layout/brand.css?raw";
import startupCss from "../../../styles/shell/motion/startup.css?raw";

// The Node server renderer and Vite-transformed components must share React's
// hook dispatcher (see AtlasAntimonyFields.test.ts). Test-only.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...react, default: react };
});
// motion/react resolves its own React outside Vite's graph, so its hooks cannot run under the
// Node renderer. The caret's animation is not under test; stand it in with a plain span.
vi.mock("motion/react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return {
    useReducedMotion: () => false,
    motion: { span: ({ animate: _animate, transition: _transition, ...props }: Record<string, unknown>) => react.createElement("span", props) },
  };
});

const LEAD = "Welcome to ANTI";
const WORDS = ["ANTIMONY", "ANTIMONEY", "ANTIMONKEY"].map(word => `Welcome to ${word}`);
const frames = () => typewriterFrames(STARTUP_SEQUENCE, STARTUP_TYPING_MS, STARTUP_DELETING_MS);
const line = (text: string) => renderToStaticMarkup(<TypewriterText text={text} accentFrom={STARTUP_ACCENT_FROM} />);

describe("startup welcome wordmark colouring", () => {
  it("keeps the three greetings exactly as written, with no hyphen", () => {
    expect(WORDS).toEqual(["Welcome to ANTIMONY", "Welcome to ANTIMONEY", "Welcome to ANTIMONKEY"]);
    const typed = STARTUP_SEQUENCE.map(step => step.text).filter(Boolean);
    expect(typed).toEqual(WORDS);
    for (const word of WORDS) expect(word.startsWith(LEAD)).toBe(true);
    expect(STARTUP_ACCENT_FROM).toBe(LEAD.length);
  });

  it("splits each phrase at ANTI / MON, from the first typed red character to the full word", () => {
    for (const [word, tail] of [[WORDS[0], "MONY"], [WORDS[1], "MONEY"], [WORDS[2], "MONKEY"]]) {
      expect(splitAccent(word, STARTUP_ACCENT_FROM)).toEqual({ lead: LEAD, accent: tail });
      // Every partial state: the colour follows the keystroke, one character at a time.
      for (let length = 0; length <= word.length; length++) {
        const partial = word.slice(0, length);
        expect(splitAccent(partial, STARTUP_ACCENT_FROM)).toEqual({
          lead: partial.slice(0, LEAD.length),
          accent: partial.slice(LEAD.length),
        });
      }
      expect(splitAccent(LEAD, STARTUP_ACCENT_FROM).accent).toBe("");
      expect(splitAccent(`${LEAD}M`, STARTUP_ACCENT_FROM).accent).toBe("M");
      expect(splitAccent(`${LEAD.slice(0, -1)}`, STARTUP_ACCENT_FROM)).toEqual({ lead: LEAD.slice(0, -1), accent: "" });
    }
  });

  it("colours red on typing, corrections and deletion for every real frame, never moving the boundary", () => {
    const tails = ["MONY", "MONEY", "MONKEY"];
    for (const frame of frames()) {
      const { lead, accent } = splitAccent(frame.text, STARTUP_ACCENT_FROM);
      expect(lead + accent).toBe(frame.text);
      expect(frame.text.startsWith(lead)).toBe(true);
      expect(lead).toBe(frame.text.slice(0, LEAD.length));
      // The red run is only ever the start of mony / money / monkey: never part of "Welcome to ANTI".
      expect(tails.some(tail => tail.startsWith(accent))).toBe(true);
      if (accent) expect(lead).toBe(LEAD);
    }
  });

  it("renders the white lead and the red tail as spans, over every partial state", () => {
    expect(line("Welcome to ANTIMON")).toBe(
      '<span class="typewriter-text">Welcome to ANTI<span class="typewriter-accent">MON</span></span>',
    );
    expect(line("Welcome to ANTIMONKEY")).toContain('Welcome to ANTI<span class="typewriter-accent">MONKEY</span>');
    expect(line("Welcome to ANTIMONEY")).toContain('Welcome to ANTI<span class="typewriter-accent">MONEY</span>');
    expect(line("Welcome to ANTIMONY")).toContain('Welcome to ANTI<span class="typewriter-accent">MONY</span>');
    // Before the first red character the accent span exists but is empty: white only.
    expect(line("Welcome to AN")).toContain('Welcome to AN<span class="typewriter-accent"></span>');
    expect(line("")).toContain('<span class="typewriter-accent"></span>');
  });

  it("keeps one stable element tree across every frame, so nothing remounts between keystrokes", () => {
    const shape = (html: string) => html.replace(/>[^<]+</g, "><");
    const shapes = new Set(frames().map(frame => shape(line(frame.text))));
    expect(shapes.size).toBe(1);
    // The glyphs themselves are unchanged by the colouring.
    for (const frame of frames()) expect(line(frame.text).replace(/<[^>]+>/g, "")).toBe(frame.text);
  });

  it("leaves the hidden width-measuring element plain, still holding the widest greeting", () => {
    const html = renderToStaticMarkup(
      <TypewriterExample sequence={STARTUP_SEQUENCE} typingMs={STARTUP_TYPING_MS} deletingMs={STARTUP_DELETING_MS} accentFrom={STARTUP_ACCENT_FROM} />,
    );
    expect(html).toContain('<span class="typewriter-measure" aria-hidden="true">Welcome to ANTIMONKEY</span>');
    expect(html).toContain('aria-label="Welcome to ANTIMONKEY"');
    expect(typewriterCss).toMatch(/\.typewriter-measure\s*\{[^}]*visibility:\s*hidden/);
  });

  it("uses the sidebar wordmark's accent token, and only on the typed tail", () => {
    expect(brandCss).toMatch(/\.app-brand-wordmark span\s*\{\s*color:\s*var\(--accent-red\);/);
    expect(typewriterCss).toMatch(/\.typewriter-accent\s*\{\s*color:\s*var\(--accent-red\);\s*\}/);
    expect(typewriterCss).not.toMatch(/#C80000/i);
    expect(introSource).toContain("accentFrom={STARTUP_ACCENT_FROM}");
  });

  it("fits the uppercase greeting and caret at phone, tablet, laptop and desktop widths", () => {
    const fontPath = decodeURIComponent(new URL("../../../../assets/fonts/BlackOpsOne-Regular.ttf", import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, "$1");
    expect(GlobalFonts.registerFromPath(fontPath, "intro-metrics")).toBeTruthy();
    const context = createCanvas(1, 1).getContext("2d");
    const [, min, vw, max] = startupCss.match(/font-size: clamp\((\d+)px, ([\d.]+)vw, (\d+)px\)/)!;
    for (const width of [320, 375, 390, 768, 1024, 1440, 1920]) {
      const size = Math.max(Number(min), Math.min(Number(max), width * Number(vw) / 100));
      context.font = `${size}px intro-metrics`;
      // The CSS reserves 24px either side, plus the caret and letter spacing.
      const measure = context.measureText(WORDS[2]).width + WORDS[2].length * size * 0.015 + 6;
      expect(measure, `intro at ${width}px`).toBeLessThanOrEqual(width - 48);
    }
  });
});
