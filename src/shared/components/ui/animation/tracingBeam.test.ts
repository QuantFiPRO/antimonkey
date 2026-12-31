import { describe,expect,it } from "vitest";
import { RAIL_GUTTER,beamSpan } from "./tracing-beam";
import beamSource from "./tracing-beam.tsx?raw";
import beamCss from "../../../styles/primitives/widgets/tracing-beam.css?raw";
import transcriptsSourceEntry from "../../views/editorial/research/transcripts/Transcripts.tsx?raw";
import transcriptsSourcePart1 from "../../views/editorial/research/transcripts/reader/TranscriptReader.tsx?raw";
import modalSource from "../../views/editorial/research/transcripts/reader/TranscriptModal.tsx?raw";


const transcriptsSource = [transcriptsSourceEntry, transcriptsSourcePart1].join("\n");
describe("tracing beam position", () => {
  it("keeps the lit head inside the visible part of the content at every scroll position", () => {
    const height = 24_000, viewport = 700, padTop = 28, padBottom = 56;
    const range = padTop + height + padBottom - viewport;
    for (let step = 0; step <= 100; step++) {
      const progress = step / 100, scrollTop = progress * range;
      const { head, tail } = beamSpan(progress, height, viewport);
      // The content starts `padTop` into the scroller.
      expect(head).toBeGreaterThanOrEqual(scrollTop - padTop);
      expect(head).toBeLessThanOrEqual(scrollTop - padTop + viewport);
      expect(tail).toBeLessThanOrEqual(head);
      expect(tail).toBeGreaterThanOrEqual(0);
    }
  });

  it("starts at the marker and ends at the last line", () => {
    expect(beamSpan(0, 5000, 600)).toEqual({ head: 0, tail: 0 });
    expect(beamSpan(1, 5000, 600).head).toBe(5000);
    expect(beamSpan(1.4, 5000, 600).head).toBe(5000);
  });

  it("tracks scrolling directly without spring or delayed marker transitions", () => {
    expect(beamSource).not.toContain("useSpring");
    expect(beamSource).toContain("const head = useTransform(");
    expect(beamSource).toContain("const tail = useTransform(");
    expect(beamCss).not.toMatch(/transition:[^;]*0\.3s/);
  });
});

describe("tracing beam wiring", () => {
  it("is bound to each reader's own scroll container, not the window", () => {
    expect(beamSource).toContain("useScroll({ container: scrollRef })");
    expect(transcriptsSource).toMatch(/ref=\{bodyRef\}[^>]*>\s*<TracingBeam scrollRef=\{bodyRef\}>/);
    expect(modalSource).toMatch(/ref=\{body\}[^>]*>\s*<TracingBeam scrollRef=\{body\}>/);
  });

  it("never takes selection or pointer events from the text, and is hidden from assistive tech", () => {
    expect(beamSource).toContain('{fits && <div className="tracing-beam-rail" aria-hidden="true">');
    const rail = beamCss.slice(beamCss.indexOf(".tracing-beam-rail {"));
    expect(rail).toMatch(/pointer-events:\s*none/);
    expect(rail).toMatch(/user-select:\s*none/);
  });

  it("drops the moving beam under reduced motion and uses the app's reds and a square marker", () => {
    expect(beamSource).toContain("{!reduced && <>");
    expect(beamCss).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.tracing-beam-glow \{ display: none; \}/);
    expect(beamSource).toMatch(/#f01414|#c80000/);
    expect(beamCss).not.toMatch(/radius/);
  });

  it("draws the rail only where the scroller leaves room left of the text", () => {
    expect(RAIL_GUTTER).toBeGreaterThanOrEqual(44 + 4);
    expect(beamSource).toContain("content.getBoundingClientRect().left - scroller.getBoundingClientRect().left >= RAIL_GUTTER");
  });

  it("reads the parent scroller only after React has attached its ref", () => {
    // A child's layout effects run before its parent's ref is set; the scroller is read in a passive effect.
    const passive = beamSource.slice(beamSource.indexOf("useEffect(() => {"));
    expect(passive).toContain("const scroller = scrollRef.current, content = contentRef.current;");
    expect(beamSource).not.toMatch(/useLayoutEffect\(\(\) => \{[^}]*scrollRef\.current/);
  });
});
