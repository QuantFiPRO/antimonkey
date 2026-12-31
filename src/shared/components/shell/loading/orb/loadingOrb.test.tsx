import { renderToStaticMarkup } from "react-dom/server";
import { describe,expect,it,vi } from "vitest";
import { LoadingOrb,PAGE_ORB_SIZE,PageLoader } from "./LoadingOrb";
import pkg from "../../../../../../package.json";
import css from "../../../../styles/shell/motion/loading-orb.css?raw";
import shellCss from "../../../../styles/shell/layout/shell.css?raw";

// The Node server renderer and Vite-transformed components must share React's
// hook dispatcher (see AtlasAntimonyFields.test.ts). Test-only.
vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...react, default: react };
});
// The orb draws on a client-only canvas; stand it in with the canvas element it renders.
const drawn = vi.hoisted(() => ({ frame: undefined as unknown }));
vi.mock("thinking-orbs", async (importOriginal) => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...await importOriginal<typeof import("thinking-orbs")>(), ThinkingOrb: ({ state, size, theme, frame, speed, ...props }: Record<string, unknown>) => {
    drawn.frame = frame;
    return react.createElement("canvas", { ...props, "data-state": state, "data-size": size, "data-theme": theme, "data-scaled": frame ? "true" : undefined, "data-speed": speed });
  } };
});

const STYLES = import.meta.glob<string>("../../../../styles/**/*.css", { query: "?raw", import: "default", eager: true });
const PAGES = import.meta.glob<string>(["../../../**/*.tsx", "../../../../../public/**/*.tsx", "../../../../../foundry/**/*.tsx"], { query: "?raw", import: "default", eager: true });

describe("the shared loading orb", () => {
  it("is QFP's thinking-orbs package at QFP's pinned version", () => {
    expect((pkg.dependencies as Record<string, string>)["thinking-orbs"]).toBe("0.3.2");
  });

  it("keeps an accessible status while the canvas stays out of the accessibility tree", () => {
    const html = renderToStaticMarkup(<PageLoader label="Loading projects" />);
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toMatch(/class="loading-orb-label">Loading projects</);
    expect(html).toMatch(/<canvas[^>]*aria-hidden="true"/);
    // The 32px design, 30% larger: drawn on the 64px canvas and fitted down, so it stays sharp.
    expect(PAGE_ORB_SIZE).toBe(Math.round(32 * 1.3));
    expect(html).toContain(`width:${PAGE_ORB_SIZE}px`);
    expect(html).toContain('data-size="64"');
    expect(html).toContain('data-scaled="true"');
    // QFP's house "working" animation (the cube) with the theme pinned rather than watched.
    expect(html).toContain('data-state="solving"');
    expect(html).toContain('data-theme="dark"');
  });

  it("can be decorative where the surrounding text already says what is loading", () => {
    const html = renderToStaticMarkup(<LoadingOrb decorative />);
    expect(html).not.toContain('role="status"');
    expect(html).not.toContain("loading-orb-label");
  });

  it("sits a little above the centre of the page area, out of the way of the pointer", () => {
    const block = css.slice(css.indexOf(".page-loader {"));
    expect(block).toMatch(/position:\s*absolute;\s*inset:\s*0/);
    expect(block).toMatch(/pointer-events:\s*none/);
    const orb = block.slice(block.indexOf(".page-loader-orb > .loading-orb {"));
    expect(orb).toMatch(/top:\s*48%/);
    expect(orb).toMatch(/left:\s*50%/);
    expect(orb).toMatch(/translate\(-50%, -50%\)/);
  });

  it("draws every page's orb in the shell's one slot, on the same pixel whatever the page", () => {
    const shell = PAGES["../../navigation/AppShell.tsx"];
    expect(shell).toContain('<div ref={setOrbSlot} className="app-panel-orb" />');
    expect(shell).toContain("<PageOrbSlotProvider value={orbSlot}>");
    expect(PAGES["./LoadingOrb.tsx"]).toContain("{slot ? createPortal(orb, slot) : orb}");
    // The Projects position (owner's pick): 48% down the area under the toolbar row, toolbar or not.
    expect(css).toMatch(/\.app-panel-orb \{[^}]*position: absolute;[^}]*inset: 0;/);
    expect(css).toMatch(/\.app-panel-orb > \.page-loader-orb > \.loading-orb \{\s*top: calc\(var\(--toolbar-h\) \+ \(100% - var\(--toolbar-h\)\) \* 0\.48\);/);
    // Every PageLoader goes through the slot: no page positions its own orb.
    const sheets = Object.entries(STYLES).filter(([file]) => !file.endsWith("loading-orb.css"));
    for (const [file, sheet] of sheets) expect(sheet, file).not.toMatch(/\.loading-orb\s*\{[^}]*top:/);
  });

  it("renders the orb inline outside a shell, and fades it with Foundry's boot", () => {
    expect(renderToStaticMarkup(<PageLoader label="Loading" />)).toMatch(/<div class="page-loader"><div class="page-loader-orb">/);
    expect(renderToStaticMarkup(<PageLoader label="Loading" fading />)).toContain('class="page-loader-orb is-fading"');
    expect(PAGES["../../../views/editorial/foundry/Foundry.tsx"]).toContain('fading={boot === "fading"}');
  });

  it("opts only page loaders into a native keyboard/touch button with a local hit target", () => {
    const html = renderToStaticMarkup(<PageLoader label="Loading Foundry" />);
    expect(html).toContain('type="button"');
    expect(html).toContain('aria-label="Animate loading orb"');
    expect(renderToStaticMarkup(<LoadingOrb />)).not.toContain("<button");
    expect(renderToStaticMarkup(<LoadingOrb decorative size={12} />)).not.toContain("<button");
    // A thumb-sized hit circle around the 42px orb; dragging it spins the orb, never the page.
    expect(css).toMatch(/\.loading-orb-button\s*\{[^}]*inset:\s*-36px/);
    expect(css).toMatch(/\.loading-orb-button\s*\{[^}]*pointer-events:\s*auto/);
    expect(css).toContain("touch-action: none");
    expect(css).toContain(":focus-visible");
  });

  it("scales only the canvas around its centre for hover and boost, with reduced-motion overrides", () => {
    expect(css).toMatch(/\.loading-orb-button:hover > canvas\s*\{\s*transform:\s*scale\(1\.15\)/);
    expect(css).toContain('data-boosted="true"] > canvas { transform: scale(1.3)');
    expect(css).toContain('data-touched="true"] > canvas { transform: scale(1.55)');
    expect(css).toContain("transform-origin: center");
    expect(css).toContain("transition: transform 230ms");
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*transition: none[\s\S]*transform: scale\(1\)/);
  });

  it("draws the larger orb as the 32px design scaled, not the 64px design shrunk", async () => {
    const { MODE_FRAMES, resolvePreset } = await vi.importActual<typeof import("thinking-orbs")>("thinking-orbs");
    const html = renderToStaticMarkup(<PageLoader label="Loading" />);
    const speed = Number(html.match(/data-speed="([\d.]+)"/)?.[1]);
    expect(speed * resolvePreset("solving", 64).speed).toBeCloseTo(resolvePreset("solving", 32).speed, 6);
    const { mode, opts } = resolvePreset("solving", 32);
    const design = MODE_FRAMES[mode](32, 1.25, opts).dots;
    const scaled = (drawn.frame as typeof MODE_FRAMES[typeof mode])(64, 1.25, resolvePreset("solving", 64).opts).dots;
    expect(scaled).toHaveLength(design.length);
    scaled.forEach((dot, index) => {
      expect(dot.x).toBeCloseTo(design[index].x * 2, 9);
      expect(dot.y).toBeCloseTo(design[index].y * 2, 9);
      expect(dot.r).toBeCloseTo(design[index].r * 2, 9);
      expect(dot.white).toBe(design[index].white);
    });
  });

  it("shows no search box until the page's data has loaded", () => {
    // Transcripts' search sits in the list header, which only renders after the load.
    expect(PAGES["../../../views/editorial/research/transcripts/index/TranscriptIndex.tsx"]).toMatch(/\{loading \? \([\s\S]*<PageLoader[\s\S]*\{headerSearch\}/);
    expect(PAGES["../../../views/editorial/operators/content/Content.tsx"]).toContain("{!loading && <NotesSearch");
    expect(PAGES["../../../../../public/notes/NotesPage.tsx"]).not.toContain("NotesSearch");
  });

  it("shows the orb alone: no page background, toolbar or page chrome while it is mounted", () => {
    const shell = PAGES["../../navigation/AppShell.tsx"];
    expect(PAGES["./LoadingOrb.tsx"]).toMatch(/export function PageLoader[\s\S]*usePageLoadingSignal\(\);/);
    expect(shell).toContain("{!loading && background}");
    expect(shell).toContain("data-page-loading={loading || undefined}");
    expect(shellCss).toMatch(/\.app-panel\[data-page-loading\] > \.app-panel-toolbar \{\s*visibility: hidden;/);
    // Notes: no sort, New or hint line behind the orb.
    expect(PAGES["../../../views/editorial/operators/content/Content.tsx"]).toContain('{!loading && <div className="content-toolbar-actions">');
    expect(PAGES["../../../views/editorial/operators/content/Content.tsx"]).toContain("{!loading && !filtering && sortMode !== \"manual\" && (");
    // Calendar-style pages drop their framed container until they can draw.
    for (const page of ["../../../views/calendar/Calendar.tsx", "../../../views/twitter/Twitter.tsx"]) {
      expect(PAGES[page], page).not.toMatch(/container-title">Calendar<\/span>\s*<\/div>\s*<PageLoader/);
    }
  });

  it("replaces every page's own loading sentence and the old spinner", () => {
    const sources = Object.entries(PAGES).filter(([path]) => !path.includes(".test."));
    const all = sources.map(([, text]) => text).join("\n");
    for (const old of ["ActivityIndicator", "Loading projects…", "Loading ecosystem data", "Loading leadership data", "Loading timeline...",
      "Loading posts...", "Loading full daily history…", "Preparing FOUNDRY…", "Preparing the Montana operation…", "Loading transcripts…"]) {
      expect(all, old).not.toContain(old);
    }
    for (const page of ["../../../views/editorial/research/projects/Projects.tsx", "../../../views/market/contracts/offtake/Offtake.tsx", "../../../views/editorial/research/transcripts/index/TranscriptIndex.tsx", "../../../views/editorial/operators/content/Content.tsx", "../../../views/editorial/operators/leadership/Leadership.tsx", "../../../views/market/historical/Historical.tsx",
      "../../../views/calendar/Calendar.tsx", "../../../views/twitter/Twitter.tsx", "../../../views/editorial/research/timeline/Timeline.tsx", "../../../views/editorial/foundry/Foundry.tsx", "../../../../../public/notes/NotesPage.tsx", "../../../../../foundry/ui/screens/FoundryExperience.tsx"]) {
      expect(PAGES[page], page).toContain("<PageLoader label=");
    }
  });
});
