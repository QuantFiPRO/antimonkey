import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { FOUNDRY_LEDGER, FOUNDRY_RANGE } from "../../../shared/data/foundryLedger";
import { dayTime, formatDay } from "../../operations/production/model";
import { FOUNDRY_PACING } from "../../operations/production/capacity/pacing";
import { FoundryClock } from "../../operations/playback/clock/playback";
import { MinimizedPlayback, nextSpeed, PlaybackBar, playbackDateLabel } from "./FoundryDock";

vi.mock("react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  return { ...react, default: react };
});
vi.mock("lucide-react", async () => {
  const { createRequire } = await import("node:module");
  const react = createRequire(import.meta.url)("react");
  const icon = () => react.createElement("svg");
  return { ChevronDown: icon, ChevronUp: icon, History: icon, Pause: icon, Play: icon };
});

type DockElementProps = { children?: unknown; role?: string; className?: string; "aria-label"?: string; onClick: () => void };
function elements(element: unknown): ReactElement<DockElementProps>[] {
  if (!element || typeof element !== "object" || !("props" in element)) return [];
  const node = element as ReactElement<DockElementProps>;
  return [node, ...[node.props.children].flat(Infinity).flatMap(elements)];
}
function harness(reduced = false) {
  const clock = new FoundryClock(dayTime(FOUNDRY_RANGE.start), dayTime(FOUNDRY_RANGE.end), FOUNDRY_LEDGER, 180_000, FOUNDRY_PACING);
  const minimize = vi.fn(), restore = vi.fn();
  const status = createElement("button", { "data-status": "expansion" }, "Expansion · Before expansion");
  const full = () => PlaybackBar({ clock, snapshot: clock.getSnapshot(), ready: true, reduced, onMinimize: minimize, status });
  const mini = () => MinimizedPlayback({ clock, snapshot: clock.getSnapshot(), ready: true, onRestore: restore, status });
  const click = (tree: ReactElement, label: string) => elements(tree).find(node => node.props["aria-label"] === label)!.props.onClick();
  return { clock, full, mini, click, minimize, restore };
}

describe("responsive Foundry playback composition", () => {
  it.each(["2024-08-15", "2025-08-20", "2026-09-30", "2028-09-30"])("renders the full date and one embedded status in either dock mode at %s", date => {
    const h = harness();
    h.clock.seek(dayTime(date));
    const full = renderToStaticMarkup(h.full()), mini = renderToStaticMarkup(h.mini());
    for (const html of [full, mini]) {
      expect(html).toContain(playbackDateLabel(h.clock.at, h.clock.pacing));
      expect(html.match(/data-status="expansion"/g)).toHaveLength(1);
    }
    expect(full).toContain('aria-label="Historical date"');
    expect(full).toContain('type="range"');
    expect(full).toContain('aria-label="Playback speed"');
    expect(mini).toContain('aria-label="Show playback controls"');
  });
  it("keeps play, pause, speed, restart, minimize and restore connected to the same clock with embedded status", () => {
    const h = harness();
    h.click(h.full(), "Play history");
    expect(h.clock.getSnapshot().playing).toBe(true);
    const four = elements(h.full()).find(node => node.props.role === "radio" && [node.props.children].flat().join("") === "4×")!;
    four.props.onClick();
    expect(h.clock.getSnapshot().speed).toBe(4);
    h.click(h.full(), "Minimize playback controls");
    expect(h.minimize).toHaveBeenCalledOnce();
    h.click(h.mini(), "Pause history");
    expect(h.clock.getSnapshot().playing).toBe(false);
    h.click(h.mini(), "Show playback controls");
    expect(h.restore).toHaveBeenCalledOnce();
    h.clock.seek(dayTime("2026-01-01"));
    h.click(h.full(), `Restart history from ${formatDay(h.clock.start)}`);
    expect(h.clock.at).toBe(h.clock.start);
    expect(h.clock.getSnapshot().playing).toBe(true);
  });
  it("steps the phone's single speed button through the same four speeds", () => {
    expect([0.5, 1, 2, 4].map(nextSpeed)).toEqual([1, 2, 4, 0.5]);
    const h = harness();
    for (let step = 0; step < 4; step++) {
      const before = h.clock.getSnapshot().speed;
      const cycle = elements(h.full()).find(node => node.props.className === "foundry-speed-cycle")!;
      expect(cycle.props.role).toBeUndefined();
      expect(cycle.props["aria-label"]).toBe(`Playback speed ${before}×, change to ${nextSpeed(before)}×`);
      cycle.props.onClick();
      expect(h.clock.getSnapshot().speed).toBe(nextSpeed(before));
    }
  });
  it("keeps restart paused for reduced motion", () => {
    const h = harness(true);
    h.clock.seek(dayTime("2026-01-01"));
    h.click(h.full(), `Restart history from ${formatDay(h.clock.start)}`);
    expect(h.clock.at).toBe(h.clock.start);
    expect(h.clock.getSnapshot().playing).toBe(false);
  });
});
