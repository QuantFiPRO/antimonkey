import { describe,expect,it } from "vitest";
import { stylesheetRule, stylesheetSource } from "../../../../shared/styles/shell/stylesheetSource";
import experienceSourceEntry from "../../screens/FoundryExperience.tsx?raw";
import experienceSourcePart1 from "../../status/readouts/FoundryReadouts.tsx?raw";
import toastSource from "../../status/milestones/FoundryMilestoneToast.tsx?raw";
import dockSource from "../../controls/FoundryDock.tsx?raw";
import interiorSource from "../../../blender/scene/interior/blenderSceneInterior.tsx?raw";
import inspectorSource from "../../status/readouts/FoundryInspector.tsx?raw";
import { FOUNDRY_RANGE } from "../../../../shared/data/foundryLedger";
import { dayTime } from "../../../operations/production/model";
import { SEEK_DAYS,SEEK_MS,steppedTime,timelineTicks } from "../../controls/FoundryDock";
import { showsBlenderNameplate } from "../../screens/FoundryExperience";
import { drapeRoute,ribbonGeometry } from "../../../blender/scene/interior/blenderSceneInterior";
import { blenderGroundHeight } from "../../../blender/activity/motion/blenderActivity";


const experienceSource = [experienceSourceEntry, experienceSourcePart1].join("\n");
const css = stylesheetSource("foundry.css");

const rule = (selector: string) => stylesheetRule(css, selector);

describe("V13 playback dock", () => {
  it("orders BACK | PLAY/PAUSE | FORWARD | DATE | RESET | TIMELINE and labels simulated-time steps", () => {
    const bar = dockSource.slice(dockSource.indexOf("export function PlaybackBar"));
    const order = ["skip(-1)", 'className="foundry-play"', "skip(1)", 'className="foundry-date"', 'className="foundry-restart"', "<Timeline "].map(token => bar.indexOf(token));
    expect(order.every(index => index > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(SEEK_DAYS).toBe(14); expect(SEEK_MS).toBe(14 * 86_400_000);
    expect(dockSource).toContain("`Back ${SEEK_DAYS} days of history`"); expect(dockSource).toContain("`Forward ${SEEK_DAYS} days of history`");
    expect(bar.slice(0, bar.indexOf("<Timeline "))).not.toMatch(/aria-label="[^"]*second/i);
    expect(dockSource).not.toContain("↺");
  });
  it("steps within the range, keeps playing after a skip and preserves speed controls", () => {
    const start = dayTime(FOUNDRY_RANGE.start), end = dayTime(FOUNDRY_RANGE.end);
    expect(steppedTime(start, -1, start, end)).toBe(start);
    expect(steppedTime(end, 1, start, end)).toBe(end);
    expect(steppedTime(start + 3 * 86_400_000, 1, start, end)).toBe(start + 17 * 86_400_000);
    expect(dockSource).toContain("if (playing) clock.play();");
    expect(dockSource).toContain('role="radiogroup" aria-label="Playback speed"');
  });
  it("ends the timeline inside 2028 (V14: September 30) without reaching into 2029", () => {
    expect(FOUNDRY_RANGE.end).toBe("2028-09-30");
    const start = dayTime(FOUNDRY_RANGE.start), end = dayTime(FOUNDRY_RANGE.end), ticks = timelineTicks(start, end);
    expect(ticks.every(tick => tick.at >= start && tick.at <= end)).toBe(true);
    expect(ticks.some(tick => (tick.label ?? "").includes("2029"))).toBe(false);
    expect(ticks.at(-1)!.at).toBe(Date.UTC(2028, 6, 1));
  });
  it("is centred without a transform the reveal animation would fight (V14: wider, from one width token)", () => {
    const dock = rule(".foundry-dock");
    expect(dock).toContain("width: var(--dock-w)");
    expect(css).toContain("--dock-w: min(1040px, calc(100% - 184px))");
    expect(dock).toContain("margin: 0 auto");
    expect(dock).not.toMatch(/translateX/);
    expect(css).not.toContain("left: max(18px, 12%); right: max(18px, 12%)");
  });
});

describe("V13 scene overlays and controls", () => {
  it("labels nothing over the scene, the fallback included", () => {
    expect(experienceSource).not.toContain("V11 reconstruction · activity illustrative");
    expect(experienceSource).not.toContain("foundry-model-note");
    expect(experienceSource).not.toContain("FoundryFailureDetails");
    expect(inspectorSource).toContain("BLENDER_ACTIVITY_LIMITATIONS");
  });
  it("uses compact vector-icon tools with tooltips instead of emoji text buttons", () => {
    expect(experienceSource).toMatch(/import \{[^}]*\bEye\b[^}]*\bEyeOff\b[^}]*\bFocus\b[^}]*\bRoute\b[^}]*\} from "lucide-react"/);
    expect(experienceSource).not.toMatch(/[❌✅]/u);
    expect(experienceSource).not.toContain(">Reset view<");
    const tool = rule(".foundry-tool");
    expect(tool).toContain("width: 30px"); expect(tool).toContain("height: 30px"); expect(tool).toContain("place-items: center");
    expect(experienceSource).toContain('aria-label="Reset view (R)"');
  });
  it("puts the construction and delivery notices on the dock's baseline (V14: the dock's height, lower)", () => {
    const status = rule(".foundry-status");
    expect(status).toContain("bottom: var(--dock-bottom)"); expect(status).toContain("left: 16px"); expect(status).toContain("height: var(--dock-h)");
    expect(rule(".foundry-dock")).toContain("bottom: var(--dock-bottom)");
    expect(css).toContain("--dock-bottom: 16px");
    expect(css).not.toMatch(/\.foundry-(?:deliveries|construction-note)\s*\{[^}]*bottom:/);
    expect(experienceSource.indexOf('<div className="foundry-status">')).toBeLessThan(experienceSource.indexOf('className="foundry-deliveries"'));
    expect(toastSource).toContain('aria-label="Dismiss milestone"');
  });
  it("pins the nameplate to the expansion only once its furnaces are installed", () => {
    expect(showsBlenderNameplate(null, false)).toBe(false);
    expect(showsBlenderNameplate(9, false)).toBe(true);
    expect(showsBlenderNameplate(9, true)).toBe(false);
    expect(rule(".foundry-capacity.is-pinned")).toContain("translate(-50%, calc(-100% - 22px))");
    expect(experienceSource).toContain('"Company nameplate"');
  });
});

describe("V13 material flow", () => {
  it("removes the floating arrow overlay entirely", () => {
    expect(interiorSource).not.toMatch(/FLOW_HEIGHT|ConeGeometry|ProcessOverlay|routeParcel/);
    expect(interiorSource).toContain("{flow && <GroundFlow {...props} />}");
  });
  it("drapes the requested route on the exported ground as a narrow ribbon", () => {
    const line = drapeRoute([[0, -80], [12, -80], [12, -70]], 1.5);
    expect(line[0].d).toBe(0); expect(line.at(-1)!.d).toBeCloseTo(22, 6);
    for (const p of line) expect(p.y).toBeCloseTo(blenderGroundHeight(p.x, p.z) + .18, 6);
    const geometry = ribbonGeometry([line], .9);
    expect(geometry.getAttribute("position").count).toBe(line.length * 2);
    expect(Math.max(...Array.from(geometry.getAttribute("position").array).filter((_, i) => i % 3 === 1))).toBeLessThan(10);
  });
});
