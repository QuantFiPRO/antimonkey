import { describe,expect,it } from "vitest";
import { buildPlant } from "../../procedural/plant/plant";
import { stylesheetSource } from "../../../shared/styles/shell/stylesheetSource";
import experienceSource from "../screens/FoundryExperience.tsx?raw";
import toastSource from "../status/milestones/FoundryMilestoneToast.tsx?raw";
import dockSource from "../controls/FoundryDock.tsx?raw";
import plantSource from "../../procedural/plant/plant.ts?raw";
import routesSource from "../../operations/playback/routes/routes.ts?raw";
import motionSource from "../../procedural/scene/motion/sceneMotion.tsx?raw";

const css = stylesheetSource("foundry.css");

const OLD_GOLDS = ["#dcb779", "#d8b47a", "#cbb68a", "#efdfba", "#e4dfbd", "#f3d9a4", "#d9a35b", "#a8862f", "rgba(220, 183, 121"];

describe("Foundry styling", () => {
  it("replaces the arbitrary golds with the app's reds", () => {
    for (const gold of OLD_GOLDS) for (const [name, source] of [["css", css], ["plant", plantSource], ["routes", routesSource], ["motion", motionSource]]) {
      expect(source.toLowerCase(), `${gold} in ${name}`).not.toContain(gold);
    }
    expect(css).toMatch(/--f-accent:\s*var\(--accent-red/);
    expect(css).toMatch(/--f-focus:\s*var\(--focus-ring/);
    expect(plantSource).not.toContain("C.yellow");
  });

  it("keeps yellow only where it means something: the gas lines and the highway centre line", () => {
    const parts = buildPlant({ expansion: "installed", cutaway: true });
    const gas = parts.filter(part => part.color === "#c9a43e");
    expect(gas.length).toBe(10);
    expect(gas.every(part => part.sx === 0.12 && part.sy === 0.12 && part.sz === 2.1)).toBe(true);
    const centreLine = parts.filter(part => part.color === "#d7b44c");
    expect(centreLine.length).toBeGreaterThan(0);
    expect(centreLine.every(part => part.z === 36)).toBe(true);
  });

  it("keeps the media controls up until the reader minimizes them", () => {
    expect(experienceSource).not.toMatch(/hideTimer|setTimeout|onPointerMove|controlsVisible/);
    expect(dockSource).toContain('aria-label="Minimize playback controls"');
    expect(dockSource).toContain('aria-label="Show playback controls"');
    expect(experienceSource).toContain("minimized");
  });

  it("keeps one milestone notice, centred on the panel as its own overlay rather than squeezed into the top band", () => {
    // Session 3: centring inside the band's middle cell put it right of centre by half the route tabs.
    const band = experienceSource.indexOf('<div className="foundry-top">');
    const top = experienceSource.slice(band, experienceSource.indexOf("foundry-compass", band));
    expect(top).toContain("<RouteTabs");
    expect(top).not.toContain("FoundryMilestoneToast");
    // V16: the notice is its own component, rendered once, and the only place the toast class is set.
    expect(experienceSource.match(/<FoundryMilestoneToast /g)).toHaveLength(1);
    expect(experienceSource).not.toContain('"foundry-toast');
    expect(toastSource.match(/className=\{shown \? "foundry-toast has-photo" : "foundry-toast"\}/g)).toHaveLength(1);
    expect(css).toMatch(/\.foundry-top \{[^}]*grid-template-columns: auto minmax\(0, 1fr\) auto;[^}]*align-items: start/);
    expect(css).toMatch(/\.foundry-notice \{[^}]*position: absolute/);
    expect(css).not.toMatch(/\.foundry-toast \{[^}]*position: absolute/);
  });

  it("opens behind a veil that lifts only on a presented frame, with a short reveal and no green field", () => {
    expect(experienceSource).toContain("{!ready && <motion.div key=\"veil\" className=\"foundry-veil\"");
    expect(css).not.toContain("#1d2720");
    expect(experienceSource).toContain("data-ready={ready || undefined}");
    expect(css).toMatch(/\.foundry-page\[data-ready\] \.foundry-scene \{ animation: foundry-light 640ms/);
    // The reveal plays once, from the class the first frame sets; reduced motion skips it.
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.foundry-page \*, \.foundry-page \*::after/);
  });

  it("gives the scene feathered contact shadows and soft filtered sun shadows", () => {
    const parts = buildPlant({ expansion: "installed", cutaway: false });
    expect(parts.filter(part => part.finish === "shade").every(part => part.shape === "shadow")).toBe(true);
    expect(parts.some(part => part.shape === "cone")).toBe(true); // stockpile heaps
  });
});
