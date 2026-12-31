import { describe,expect,it } from "vitest";
import { Vector3 } from "three";
import { stylesheetSource } from "../../../../shared/styles/shell/stylesheetSource";
import experienceSourceEntry from "../../screens/FoundryExperience.tsx?raw";
import experienceSourcePart1 from "../../status/readouts/FoundryReadouts.tsx?raw";
import dockSource from "../../controls/FoundryDock.tsx?raw";
import navigatorSource from "../../controls/navigation/FoundryNavigator.tsx?raw";
import { HERO_CAMERA } from "../../../blender/camera/blenderCamera";
import { FOUNDRY_RANGE } from "../../../../shared/data/foundryLedger";
import { dayTime } from "../../../operations/production/model";
import { compactDateLabel } from "../../status/readouts/copy";
import { SEEK_DAYS,tickLabelWidth,timelineTicks } from "../../controls/FoundryDock";
import { cameraBearing,NAV_STATIONS,PHOTO_BEARING,stationBearing } from "../../controls/navigation/FoundryNavigator";
import { northHeading,photoOrbitBase,stationPose } from "../../../blender/camera/orbit/blenderOrbit";


const experienceSource = [experienceSourceEntry, experienceSourcePart1].join("\n");
const css = stylesheetSource("foundry.css");

const rule = (selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return [...css.matchAll(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`, "g"))].map(match => match[1]).join(";");
};
const start = dayTime(FOUNDRY_RANGE.start), end = dayTime(FOUNDRY_RANGE.end);
/** Every labelled tick's [from, to] in px at a measured timeline width. */
const labelBoxes = (width: number) => timelineTicks(start, end, width).filter(tick => tick.label).map(tick => {
  const from = (tick.at - start) / (end - start) * width;
  return { label: tick.label!, from, to: from + tickLabelWidth(tick.label!) };
});

describe("V14 timeline labels", () => {
  it.each([240, 320, 420, 520, 640, 900])("never lets two labels touch or overflow at %ipx", width => {
    const boxes = labelBoxes(width);
    expect(boxes.length).toBeGreaterThan(1);
    for (let i = 1; i < boxes.length; i++) expect(boxes[i].from, `${boxes[i - 1].label} → ${boxes[i].label}`).toBeGreaterThanOrEqual(boxes[i - 1].to + 8);
    expect(Math.max(...boxes.map(box => box.to))).toBeLessThanOrEqual(width);
    // Every quarter keeps its tick even when its label gives way.
    expect(timelineTicks(start, end, width)).toHaveLength(timelineTicks(start, end).length);
  });
  it("keeps the opening month and every year, and fills in quarters only when there is room", () => {
    const narrow = labelBoxes(240).map(box => box.label), wide = labelBoxes(900).map(box => box.label);
    // V16 opens on August 15, 2024, four and a half months before "2025": where "Aug 2024" would crowd
    // it the opening shortens to its year, and on the narrowest dock it gives way; no month is orphaned.
    expect(narrow).toEqual(["2025", "2026", "2027", "2028"]);
    expect(labelBoxes(420).map(box => box.label)).toEqual(expect.arrayContaining(["2024", "2025", "2026", "2027", "2028"]));
    expect(wide).toEqual(expect.arrayContaining(["Aug 2024", "2025", "2026", "2027", "2028"]));
    expect(narrow.filter(label => !/\d/.test(label))).toHaveLength(0);
    expect(wide.filter(label => !/\d/.test(label)).length).toBeGreaterThan(5);
    expect([...narrow, ...wide].some(label => label.includes("2029"))).toBe(false);
  });
  it("measures the timeline it labels and quiets the ticks that lose their label", () => {
    expect(dockSource).toContain("useMemo(() => timelineTicks(clock.start, clock.end, width || Infinity), [clock.start, clock.end, width])");
    expect(dockSource).toContain("new ResizeObserver(measure)");
    expect(rule(".foundry-months span.is-quiet")).toContain("height: 6px");
  });
});

describe("V14 media controls", () => {
  it("is wider, one height, and keeps BACK | PLAY | FORWARD where they were", () => {
    expect(css).toContain("--dock-w: min(1040px, calc(100% - 184px))");
    expect(rule(".foundry-controls")).toContain("height: var(--dock-h)");
    const bar = dockSource.slice(dockSource.indexOf("export function PlaybackBar"));
    expect(bar.indexOf("<SkipIcon direction={-1} />")).toBeLessThan(bar.indexOf('className="foundry-play"'));
    expect(bar.indexOf('className="foundry-play"')).toBeLessThan(bar.indexOf("<SkipIcon direction={1} />"));
  });
  it("draws skip back / skip forward as a circling arrow around the step size, not generic chevrons", () => {
    expect(dockSource).not.toMatch(/ChevronsLeft|ChevronsRight/);
    expect(dockSource).toMatch(/export function SkipIcon[\s\S]*<text[^>]*>\{SEEK_DAYS\}<\/text>/);
    expect(SEEK_DAYS).toBe(14);
    expect(dockSource).toContain("title={`Back ${SEEK_DAYS} days (←)`}");
    expect(dockSource).toContain("title={`Forward ${SEEK_DAYS} days (→)`}");
  });
});

describe("V14 status cards", () => {
  it("sit lower, on the dock's baseline at its height and corner, and ride above it when the panel is narrow", () => {
    const status = rule(".foundry-status");
    expect(status).toContain("bottom: var(--dock-bottom)"); expect(status).toContain("height: var(--dock-h)");
    expect(rule(".foundry-status > *")).toContain("border-radius: 14px");
    expect(css).toContain('.foundry-bottom .foundry-status { position: static; order: 2;');
    expect(css).toContain('@container foundry (width < 700px)');
  });
  it("keeps the DLA delivery on one line with a compact date", () => {
    expect(compactDateLabel({ kind: "range", start: "2026-08-12", end: "2026-09-30" })).toBe("Aug 12 – Sep 30, 2026");
    expect(compactDateLabel({ kind: "range", start: "2026-09-02", end: "2026-09-30" })).toBe("Sep 2–30, 2026");
    expect(compactDateLabel({ kind: "day", date: "2026-09-30" })).toBe("Sep 30, 2026");
    expect(rule(".foundry-deliveries p")).toContain("white-space: nowrap");
    expect(experienceSource).toContain("compactDateLabel(delivered.asOf)");
  });
  it("ignores modified keys, so browser and app shortcuts never move the camera", () => {
    expect(experienceSource).toContain("if (event.ctrlKey || event.metaKey || event.altKey) return;");
    expect(experienceSource.indexOf("if (event.ctrlKey || event.metaKey || event.altKey) return;")).toBeLessThan(experienceSource.indexOf('key === "w"'));
  });
  it("keeps the minimized pill and its cards one row tall at every width", () => {
    expect(css).toContain(".foundry-dock.is-minimized { --dock-h: 62px; container-type: normal; }");
    expect(css).toContain(".foundry-bottom .foundry-dock.is-minimized { align-self: flex-end; max-width: 100%; }");
  });
  it("speaks plainly: no QA disclaimers on the cards or the commissioning callout", () => {
    for (const phrase of ["Illustrative · inspect evidence", "not all nine running · duty undisclosed", "not a physical opening", "not a surveyed route", "Procedural fallback"]) expect(experienceSource).not.toContain(phrase);
    expect(experienceSource).toContain("Three functional lines running manually by May 14");
  });
});

describe("V14 view control", () => {
  it("is one compact dial: closer, farther, orbit left/right and reset, with keyboard twins", () => {
    for (const label of ["Move closer (W)", "Move farther (S)", "Orbit left (Q)", "Orbit right (E)", "Reset view (R)"]) expect(navigatorSource).toContain(`aria-label="${label}"`);
    expect(experienceSource).toMatch(/key === "w" \|\| key === "\+" \|\| key === "="\)\) stepView\(1\)/);
    expect(experienceSource).toMatch(/key === "s" \|\| key === "-" \|\| key === "_"\)\) stepView\(-1\)/);
    // The quiet edge buttons stay; the dial joins them rather than replacing them.
    expect(experienceSource).toContain('className="foundry-orbit is-left"'); expect(experienceSource).toContain('className="foundry-orbit is-right"');
    expect(rule(".foundry-nav")).toContain("bottom: var(--dock-bottom)");
    expect(css).toContain(".foundry-page.has-nav .foundry-dock.is-minimized { right: calc(16px + var(--nav-size) + 10px); }");
  });
  it("maps the eight stations to true bearings: station 0 is the photograph, ENE of the plant", () => {
    const target = new Vector3(...HERO_CAMERA.target), base = photoOrbitBase();
    for (let station = -3; station <= 4; station++) {
      const pose = stationPose({ target, radius: 400 }, base, station), offset = pose.position.clone().sub(target);
      // North-up, clockwise: bearing = atan2(east, north) with north = -Z.
      const bearing = Math.atan2(offset.x, -offset.z) * 180 / Math.PI;
      expect(((bearing - stationBearing(station)) % 360 + 540) % 360 - 180, `station ${station}`).toBeCloseTo(0, 1);
    }
    expect(PHOTO_BEARING).toBeCloseTo(stationBearing(0), 6); expect(NAV_STATIONS).toBe(8);
    // The live dot agrees with the station marks: the camera bearing from the reported compass heading.
    const photo = new Vector3(...HERO_CAMERA.position);
    expect(cameraBearing(northHeading(target.clone().sub(photo)))).toBeCloseTo(PHOTO_BEARING, 0);
  });
  it("moves its camera dot from the scene, never from a React re-render", () => {
    expect(navigatorSource).not.toMatch(/style=\{\{\s*"--camera"/);
    expect(experienceSource).toContain('node.style.setProperty("--camera", `${bearing}deg`)');
    // A dial that mounts after the camera moved starts at the last reported bearing.
    expect(experienceSource).toContain("const dialRef = useCallback((node: SVGSVGElement | null) => { dial.current = node; showBearing(node, bearing.current); }, []);");
    expect(rule(".foundry-nav-camera")).toContain("transform: rotate(var(--camera))");
  });
});
