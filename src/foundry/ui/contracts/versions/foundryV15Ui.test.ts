import { describe,expect,it } from "vitest";
import { stylesheetRule, stylesheetSource } from "../../../../shared/styles/shell/stylesheetSource";
import experienceSourceEntry from "../../screens/FoundryExperience.tsx?raw";
import experienceSourcePart1 from "../../status/readouts/FoundryReadouts.tsx?raw";
import routesSource from "../../controls/navigation/FoundryRoutes.tsx?raw";
import sceneSource from "../../screens/FoundryScene.tsx?raw";
import { ROUTE_SHORT } from "../../controls/navigation/FoundryRoutes";
import { ROUTES,ROUTE_ORDER } from "../../../operations/playback/routes/routes";


const experienceSource = [experienceSourceEntry, experienceSourcePart1].join("\n");
const css = stylesheetSource("foundry.css");

const rule = (selector: string) => stylesheetRule(css, selector);

describe("V15 feed source control", () => {
  it("is one segmented strip in the view tools' glass, hairline and 30 px cell height", () => {
    const strip = rule(".foundry-routes"), tools = rule(".foundry-tools");
    for (const declaration of ["background: var(--f-tool-bg)", "border: 1px solid var(--f-line)", "backdrop-filter: blur(14px) saturate(0.9)"]) {
      expect(tools).toContain(declaration); expect(strip).toContain(declaration);
    }
    expect(rule(".foundry-route")).toContain("height: 30px");
    expect(rule(".foundry-route + .foundry-route")).toContain("box-shadow: inset 1px 0 0 var(--f-line)");
    // No gaps between separate cards, no corner.
    expect(strip).not.toMatch(/gap:|radius/);
  });
  it("reads as a view filter: selected looks like a pressed tool, never a coloured outline or status badge", () => {
    expect(rule('.foundry-route[aria-checked="true"]')).toBe(rule('.foundry-tool[aria-pressed="true"]'));
    expect(css).not.toMatch(/\.foundry-route[^{]*\{[^}]*var\(--route\)/);
    expect(routesSource).not.toContain('"--route"');
    expect(routesSource).not.toMatch(/<strong>|<small>/);
    expect(css).not.toMatch(/\.foundry-route (?:small|strong)/);
  });
  it("labels segments briefly with the full title in the tooltip and accessible name", () => {
    expect(ROUTE_SHORT).toEqual({ purchased: "Purchased", bolivia: "Bolivia", stibnite: "Stibnite Hill" });
    for (const id of ROUTE_ORDER) expect(ROUTES[id].title).not.toBe(ROUTE_SHORT[id]);
    expect(routesSource).toContain("aria-label={route.title}");
    expect(routesSource).toContain("title={`${route.title} (${key}) · ${routeStatus(id, state, progress[id])}");
    expect(routesSource).toContain('<span className="foundry-routes-caption" aria-hidden="true">Feed</span>');
  });
  it("draws the material glyph small and in the segment's own colour", () => {
    expect(routesSource).toContain('fill="currentColor"');
    expect(routesSource.slice(routesSource.indexOf("export function MaterialGlyph"), routesSource.indexOf("export function RouteTabs"))).not.toMatch(/#[0-9a-f]{3,6}/i);
    expect(rule(".foundry-glyph")).toContain("width: 13px");
  });
  it("keeps the radiogroup, arrow keys, 1 to 3, and the box the notice placement measures", () => {
    expect(routesSource).toContain('<div className="foundry-routes" role="radiogroup" aria-label="Feed source">');
    expect(routesSource).toContain('role="radio"');
    expect(routesSource).toContain('["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]');
    expect(experienceSource).toContain('else if (["1", "2", "3"].includes(key))');
    expect(experienceSource).toContain('node.querySelector(".foundry-routes")?.getBoundingClientRect()');
  });
});

describe("V15 tree toggle", () => {
  it("sits in the view tools, Blender only, with a T shortcut and plain tooltips", () => {
    const tools = experienceSource.slice(experienceSource.indexOf('className="foundry-tools"'), experienceSource.indexOf("foundry-compass"));
    expect(tools).toContain('{sceneMode === "blender" && <button type="button" className="foundry-tool" aria-pressed={!vegetation}');
    expect(tools).toContain('aria-label={vegetation ? "Hide trees (T)" : "Show trees (T)"}');
    expect(tools).toContain('title={vegetation ? "Hide trees (T) · see the site without vegetation" : "Show trees (T)"}');
    expect(experienceSource).toMatch(/import \{[^}]*\bTrees\b[^}]*\} from "lucide-react"/);
    expect(experienceSource).toContain('else if (sceneMode === "blender" && key === "t") setVegetation(value => !value);');
    expect(experienceSource).toContain("T hides or shows trees");
  });
  it("defaults to trees on and hands the state to the scene", () => {
    expect(experienceSource).toContain("const [vegetation, setVegetation] = useState(true);");
    expect(experienceSource).toContain("vegetation={vegetation}");
    expect(sceneSource).toMatch(/\/\*\* Draw trees and shrubs \(default true\)\. Blender scene only\. \*\/\s*vegetation\?: boolean;/);
  });
});

describe("V15 forecast look", () => {
  it("keeps the forecast scene alive: a light desaturation only, no dimming", () => {
    const forecast = rule(".foundry-page.is-forecast .foundry-scene");
    expect(forecast).toContain("filter: saturate(0.9)");
    expect(forecast).not.toContain("brightness");
    expect(css).not.toContain("saturate(0.55)");
  });
});
