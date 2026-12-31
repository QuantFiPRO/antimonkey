import { describe,expect,it } from "vitest";
import { theme as antdTheme } from "antd";
import { stylesheetSource } from "../../../styles/shell/stylesheetSource";
import { antimonkeyTheme } from "../antimonkeyTheme";

/**
 * Antimonkey is square. No surface, control, popup, row, chip or tooltip has a
 * rounded corner — this file is what keeps it that way.
 *
 * Three places could bring a corner back: the Ant Design theme, a stylesheet,
 * or a style written in code (inline, or painted on a canvas). Each gets a
 * check. The only rounded shapes allowed are the ones that are round because
 * of what they depict — status dots and a particle effect — plus the inset
 * shell's content panel and Notes cards, plus the sidebar's change badge,
 * softened on request
 * (2026-10-08). Each is named below with the reason, so adding another is a
 * deliberate edit here rather than something that slips in.
 */

const STYLESHEETS = import.meta.glob<string>("/src/**/*.css", {
  query: "?raw",
  import: "default",
  eager: true,
});

const SOURCES = import.meta.glob<string>("/src/**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** `../../../styles/shell/base.css` → `shared/styles/shell/base.css`. */
const rel = (path: string) => path.replace(/^\/src\//, "");

/** Round by design: each must have exactly its `value` (`50%` unless named) and still exist. */
const ROUND_BY_DESIGN: Array<{ file: string; selector: string; why: string; value?: string }> = [
  { file: "shared/styles/primitives/controls/primitives-dialogs.css", selector: ".image-export-preview", value: "12px", why: "the owner requested Raycast-like polish for export dialogs" },
  { file: "shared/styles/primitives/controls/primitives-dialogs.css", selector: ".image-export-preview .am-btn, .image-export-preview .chart-overlay-btn, .image-export-preview .annotation-color, .image-export-preview .chart-export-input", value: "6px", why: "controls scoped to the owner-requested export dialog treatment" },
  { file: "shared/styles/primitives/controls/primitives-dialogs.css", selector: ".export-trigger", value: "6px", why: "the shared export action follows the owner-requested export treatment" },
  { file: "shared/styles/primitives/controls/primitives-chart-export.css", selector: ".chart-export-preview .chart-export-preview-canvas", value: "10px", why: "the chart export preview the owner picked (option B, 2026-11-14)" },
  { file: "shared/styles/primitives/controls/primitives-chart-export.css", selector: ".chart-export-preview", value: "16px 16px 0 0", why: "the chart export's phone bottom sheet, option B picked by the owner (2026-11-14)" },
  { file: "shared/styles/primitives/controls/primitives-chart-export.css", selector: ".export-group", value: "9px", why: "grouped option rows in the owner-picked chart export (2026-11-14)" },
  { file: "shared/styles/primitives/controls/primitives-chart-export.css", selector: ".export-switch", value: "999px", why: "on/off switch track in the owner-picked chart export (2026-11-14)" },
  { file: "shared/styles/primitives/controls/primitives-chart-export.css", selector: ".export-switch > i", why: "on/off switch knob" },
  { file: "shared/styles/primitives/controls/primitives-chart-export.css", selector: ".export-swatch", why: "round background swatch ring in the owner-picked chart export (2026-11-14)" },
  { file: "shared/styles/primitives/controls/primitives-chart-export.css", selector: ".export-swatch-fill", why: "round background swatch" },
  { file: "desktop/antimony/tollbooth/tollbooth.css", selector: ".tb-station-dot", why: "route stations on the narrow Tollbooth line are dots" },
  { file: "desktop/antimony/tollbooth/tollbooth-charts.css", selector: ".tb-sweep", why: "the Feed Radar sweep is a disc" },
  { file: "shared/styles/shell/layout/sidebar/dedication.css", selector: ".dedication", value: "12px", why: "the owner asked for soft corners on the dedication modal, matching the inset panel (2026-12-06)" },
  { file: "shared/styles/shell/layout/shell.css", selector: ".app-panel", value: "12px", why: "the inset content panel in front of the rails" },
  { file: "shared/styles/pages/editorial/content/board/cards/content-board-card.css", selector: ".content-card", value: "12px", why: "Notes cards match the inset content panel's corners" },
  { file: "shared/styles/shell/layout/sidebar/sidebar-brand-quote.css", selector: ".sidebar .price-card-pct", value: "999px", why: "the owner requested a rounded spot-change pill" },
  { file: "shared/styles/market/financials/historical.css", selector: ".hist-move-pill", value: "999px", why: "the owner requested Historical Move pills matching the sidebar" },
  { file: "shared/styles/market/dashboard/chart/dashboard-chart-quote.css", selector: ".quote-change-pill.price-card-pct, .quote-change-pill.chart-header-change", value: "999px", why: "only the sidebar and dashboard spot-change pills" },
  { file: "shared/styles/pages/calendar/month/calendar-month-grid.css", selector: ".cal-zoom-cell .cal-zoom-cell-top .cal-zoom-pct-chip", value: "999px", why: "the owner asked for the calendar day-move pills to match the sidebar's rounded pill" },
  { file: "shared/styles/pages/calendar/month/calendar-month-events.css", selector: ".cal-zoom-today-chip, .cal-zoom-opex", value: "999px", why: "Calendar pass explicitly requests rounded Today and OPEX pills" },
  { file: "shared/styles/pages/calendar/dialogs/calendar-dialog-fields.css", selector: ".cal-export-legend-label", value: "999px", why: "Calendar export legend labels are rounded pills by owner request" },
  { file: "shared/styles/pages/calendar/dialogs/calendar-dialog-fields.css", selector: ".cal-modal-details-thumb", value: "8px", why: "Facebook paste preview is a small squircle by owner request" },
  { file: "shared/styles/pages/calendar/month/calendar-month-events.css", selector: ".cal-zoom-marker", why: "shared event marker dot" },
  { file: "shared/styles/market/deliveries/deliveries.css", selector: ".quote-change-pill.dlv-pill", value: "999px", why: "the owner asked Deliveries pills to match the app's rounded pills (2026-11-13)" },
  { file: "shared/styles/market/deliveries/deliveries.css", selector: ".dlv-bar", value: "18px", why: "the owner approved the Deliveries contract bar as a capsule (2026-11-13)" },
  { file: "shared/styles/market/dashboard/chart/dashboard-chart-quote.css", selector: ".chart-live-marker", why: "live price endpoint dot" },
  { file: "shared/styles/market/dashboard/chart/dashboard-chart-quote.css", selector: ".chart-live-marker::before, .chart-live-marker::after", why: "ripples around the live price endpoint" },
  { file: "shared/styles/market/dashboard/chart/dashboard-chart-quote.css", selector: ".chart-live-marker.is-candle", value: "1px", why: "live candle fill follows the candle body" },
  { file: "shared/styles/pages/foundry/foundry-playback.css", selector: ".foundry-controls", value: "14px", why: "the Foundry media control requested by the owner" },
  { file: "shared/styles/pages/foundry/foundry-playback.css", selector: ".foundry-status > *", value: "14px", why: "Foundry status cards sit on the media control's baseline and share its corner (owner asked them to align with the control area, V14)" },
  { file: "shared/styles/pages/foundry/foundry-playback.css", selector: ".foundry-transport button", why: "Foundry media play controls" },
  { file: "shared/styles/pages/foundry/foundry-playback.css", selector: ".foundry-speed", value: "7px", why: "Foundry media speed control" },
  { file: "shared/styles/pages/foundry/foundry-playback.css", selector: ".foundry-speed-cycle", value: "7px", why: "Foundry media speed control, the phone's single-button form" },
  { file: "shared/styles/pages/foundry/foundry-playback.css", selector: ".foundry-track input::-webkit-slider-thumb", why: "Foundry media playhead" },
  { file: "shared/styles/pages/foundry/foundry-playback.css", selector: ".foundry-track input::-moz-range-thumb", why: "Foundry media playhead" },
  { file: "shared/styles/shell/layout/sidebar/sidebar-brand-quote.css", selector: ".market-dot", why: "market open/closed status dot" },
  { file: "shared/styles/shell/layout/sidebar/sidebar-navigation.css", selector: ".heartbeat-dot", why: "live heartbeat status dot" },
  { file: "shared/styles/shell/layout/sidebar/sidebar-navigation.css", selector: ".nav-desktop-dot", why: "desktop-only page status dot in the sidebar" },
  { file: "shared/styles/pages/editorial/checklist/checklist-rail.css", selector: ".tier-active-dot", why: "active checklist tier status dot" },
  { file: "shared/styles/pages/calendar/overview/calendar-overview-grid.css", selector: ".cal-day-dot", why: "event marker dot inside a day cell" },
  { file: "shared/styles/pages/calendar/dialogs/calendar-dialog-shell.css", selector: ".cal-event-dot", why: "event colour dot" },
  { file: "shared/styles/pages/editorial/content/board/content-board-drag.css", selector: ".content-explosion-ring", why: "shockwave in the delete animation — a particle, not a surface" },
];

/** The one inline radius allowed: sparks in the same delete animation. */
const INLINE_ROUND_BY_DESIGN = [{ file: "shared/components/views/editorial/operators/content/shell/ContentShared.tsx", value: '"50%"' }];

interface RadiusDeclaration {
  file: string;
  selector: string;
  property: string;
  value: string;
}

/**
 * Every `*radius` declaration in a stylesheet, with the selector it sits under.
 * A brace-and-semicolon walk is enough: the app's CSS carries no strings or
 * data URLs with braces in them, and nested at-rules just push another level.
 */
function radiusDeclarations(file: string, css: string): RadiusDeclaration[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const found: RadiusDeclaration[] = [];
  const stack: string[] = [];
  let buffer = "";
  const flush = () => {
    const match = /^\s*([-a-z]*radius)\s*:\s*([\s\S]+?)\s*$/i.exec(buffer);
    if (match) {
      found.push({
        file,
        selector: stack[stack.length - 1] ?? "",
        property: match[1].toLowerCase(),
        value: match[2].replace(/\s*!important$/i, "").trim(),
      });
    }
    buffer = "";
  };
  for (const char of text) {
    if (char === "{") {
      stack.push(buffer.trim().replace(/\s+/g, " "));
      buffer = "";
    } else if (char === "}") {
      flush();
      stack.pop();
    } else if (char === ";") {
      flush();
    } else {
      buffer += char;
    }
  }
  return found;
}

const ZERO = /^0(px|r?em|%)?(\s+0(px|r?em|%)?){0,3}$/;
const isZero = (value: string) => ZERO.test(value.trim());

const allRadii = Object.entries(STYLESHEETS).flatMap(([path, css]) => radiusDeclarations(rel(path), css));

/** Every key under `node` whose name mentions a radius, with its value. */
function radiusTokens(node: unknown, path: string[] = []): Array<{ path: string; value: unknown }> {
  if (!node || typeof node !== "object") return [];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) => {
    const here = [...path, key];
    const own = /radius/i.test(key) ? [{ path: here.join("."), value }] : [];
    return [...own, ...radiusTokens(value, here)];
  });
}

describe("Ant Design is square", () => {
  it("pins every global radius token to zero", () => {
    const token = antimonkeyTheme.token ?? {};
    for (const name of ["borderRadius", "borderRadiusLG", "borderRadiusSM", "borderRadiusXS", "borderRadiusOuter"] as const) {
      expect({ name, value: token[name] }).toEqual({ name, value: 0 });
    }
  });

  it("sets no non-zero radius anywhere in the theme, component overrides included", () => {
    const rounded = radiusTokens(antimonkeyTheme).filter(({ value }) => value !== 0);
    expect(rounded).toEqual([]);
  });

  it("derives no rounded corner once antd computes the full design token", () => {
    const design = antdTheme.getDesignToken(antimonkeyTheme);
    const rounded = radiusTokens(design).filter(({ value }) => value !== 0);
    expect(rounded).toEqual([]);
  });

  it("squares the antd internals that size a corner from something other than a token", () => {
    const bridge = allRadii.filter((d) => d.file.startsWith("shared/styles/primitives/antd/antd-bridge-"));
    const backstop = bridge.find(
      (d) => d.selector.includes('[class*=" ant-"]') && d.selector.includes("::after") && isZero(d.value),
    );
    const thumb = bridge.find((d) => d.selector.includes("rc-virtual-list-scrollbar-thumb") && isZero(d.value));
    expect(backstop, "bridge must zero the radius of every ant-* node and its pseudo-elements").toBeDefined();
    expect(thumb, "rc-virtual-list paints its thumb radius inline; the bridge must override it").toBeDefined();
  });
});

describe("stylesheets are square", () => {
  it("found the stylesheets it is guarding", () => {
    expect(Object.keys(STYLESHEETS).map(rel)).toEqual(
      expect.arrayContaining(["shared/styles/shell/base.css", "shared/styles/primitives/antd/antd-bridge-controls.css", "shared/styles/market/commercial/options-flow.css", "shared/styles/market/financials/historical.css"]),
    );
    expect(allRadii.length).toBeGreaterThan(0);
  });

  it("keeps generated control radius tokens square", () => {
    const css = stylesheetSource("shadcn.css");
    for (const token of ["sm", "md", "lg", "xl"]) {
      expect(css).toContain(`--radius-${token}: 0px`);
    }
  });

  it("rounds nothing but the named dots, particles and the content panel", () => {
    const violations = allRadii
      .filter((d) => !isZero(d.value))
      .filter(
        (d) =>
          !(
            d.property === "border-radius" &&
            ROUND_BY_DESIGN.some((allowed) =>
              allowed.file === d.file && allowed.selector === d.selector && d.value === (allowed.value ?? "50%"))
          ),
      )
      .map((d) => `${d.file}  ${d.selector}  { ${d.property}: ${d.value} }`);
    expect(violations).toEqual([]);
  });

  it("keeps every round-by-design exemption real, so the list cannot go stale", () => {
    for (const allowed of ROUND_BY_DESIGN) {
      const hit = allRadii.find((d) => d.file === allowed.file && d.selector === allowed.selector && d.value === (allowed.value ?? "50%"));
      expect(hit, `${allowed.file} ${allowed.selector} (${allowed.why})`).toBeDefined();
    }
  });
});

describe("code draws no rounded corners either", () => {
  const code = Object.entries(SOURCES)
    .map(([path, source]) => ({ file: rel(path), source }))
    // Test files quote the very patterns they look for.
    .filter(({ file }) => !/\.test\.tsx?$/.test(file));

  it("sets no non-zero radius in an inline style", () => {
    const violations = code.flatMap(({ file, source }) =>
      [...source.matchAll(/borderRadius\s*[:=]\s*([^,;}\n]+)/g)]
        .map((match) => match[1].trim())
        .filter((value) => !/^["'`]?0(px)?["'`]?$/.test(value))
        .filter((value) => !INLINE_ROUND_BY_DESIGN.some((allowed) => allowed.file === file && allowed.value === value))
        .map((value) => `${file}  borderRadius: ${value}`),
    );
    expect(violations).toEqual([]);
  });

  it("writes no rounded CSS inside a string", () => {
    const violations = code.flatMap(({ file, source }) =>
      [...source.matchAll(/border-radius\s*:\s*([^;"'`\n]+)/g)]
        .map((match) => match[1].trim())
        .filter((value) => !isZero(value))
        .map((value) => `${file}  border-radius: ${value}`),
    );
    expect(violations).toEqual([]);
  });

  it("paints no rounded rectangle on a canvas and uses no rounded utility class", () => {
    const violations = code.flatMap(({ file, source }) => [
      ...(/\broundRect\s*\(/.test(source) ? [`${file}  roundRect(`] : []),
      // sm/md/lg/xl resolve through the zero radius tokens above; full and
      // the larger unpinned utilities would create real corners.
      ...[...source.matchAll(/\brounded-(?:2xl|3xl|full)(?![\w-])/g)].map((m) => `${file}  ${m[0]}`),
    ]);
    expect(violations).toEqual([]);
  });
});
