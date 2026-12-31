import { useEffect, useState, type CSSProperties } from "react";
import { PageToolbar, usePageToolbarTarget } from "../../../../shell/navigation/toolbar/PageToolbar";
import { POINTS, SERIES, dateToTime, type AntimonySeriesId, type PriceUnit } from "./antimonyData";
import { RANGE_PRESETS, presetRange, type RangePresetId, type TimeRange } from "./antimonyScale";
import { AntimonyChart, type ChartEvent } from "./AntimonyChart";
import { AntimonyTable } from "./AntimonyTable";
import bundle from "../../../../../data/antimony/antimonyPrices.json";
import "./antimony.css";

/** Presets dropped first as the toolbar narrows: the outer ones, then 25Y. */
const NARROW_HIDDEN: Partial<Record<RangePresetId, string>> = { "2y": " sb-wide-only", "50y": " sb-wide-only", "25y": " sb-mid-only" };
const FIRST = Math.min(...POINTS.map((point) => point.time));
const LAST = Math.max(...POINTS.map((point) => point.time));
const EVENTS: ChartEvent[] = bundle.events.map((event) => ({ time: dateToTime(event.date), label: event.label }));

/** Toolbar width that fits the range tabs, the six pills and both switches on one row. */
const LEGEND_IN_BAR_MIN = 820;

/** The toolbar row's width, followed as the panel resizes. */
function useToolbarWidth(): number {
  const target = usePageToolbarTarget();
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!target) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(target);
    return () => observer.disconnect();
  }, [target]);
  return width;
}

function Legend({ visible, onToggle, className }: { visible: Set<AntimonySeriesId>; onToggle: (id: AntimonySeriesId) => void; className: string }) {
  return (
    <div className={`sb-legend ${className}`} role="group" aria-label="Series">
      {SERIES.map((series) => (
        <button key={series.id} type="button" className={`am-toggle${visible.has(series.id) ? " active" : ""}`} aria-pressed={visible.has(series.id)}
          style={{ "--swatch": series.color } as CSSProperties} title={`${series.label}: ${series.product}. ${series.basis}.`} onClick={() => onToggle(series.id)}>
          {series.short}
        </button>
      ))}
    </div>
  );
}

export function AntimonyPage() {
  const [preset, setPreset] = useState<RangePresetId | null>("all");
  const [range, setRange] = useState<TimeRange>(() => presetRange("all", FIRST, LAST));
  const [log, setLog] = useState(true);
  const [unit, setUnit] = useState<PriceUnit>("t");
  const [visible, setVisible] = useState<Set<AntimonySeriesId>>(() => new Set(SERIES.map((series) => series.id)));

  const choose = (id: RangePresetId) => { setPreset(id); setRange(presetRange(id, FIRST, LAST)); };
  const toggle = (id: AntimonySeriesId) => setVisible((current) => {
    const next = new Set(current);
    if (next.has(id)) { if (next.size > 1) next.delete(id); } else next.add(id);
    return next;
  });
  const legendInBar = useToolbarWidth() >= LEGEND_IN_BAR_MIN;

  return (
    <div className="sb-page am-edge-scroll">
      <PageToolbar className="sb-toolbar" label="Antimony chart controls">
        <div className="am-tabs" role="tablist" aria-label="Time range">
          {RANGE_PRESETS.map((item) => (
            <button key={item.id} type="button" role="tab" className={`am-tab${NARROW_HIDDEN[item.id] ?? ""}`} aria-selected={preset === item.id} onClick={() => choose(item.id)}>{item.label}</button>
          ))}
        </div>
        <span className="sb-toolbar-gap" />
        {legendInBar && <><Legend visible={visible} onToggle={toggle} className="sb-legend-bar" /><span className="sb-toolbar-gap" /></>}
        <div className="am-seg" role="group" aria-label="Scale">
          <button type="button" className="am-seg-item" aria-pressed={log} onClick={() => setLog(true)}>Log</button>
          <button type="button" className="am-seg-item" aria-pressed={!log} aria-label="Linear" onClick={() => setLog(false)}>Lin<span className="sb-wide-only">ear</span></button>
        </div>
        <div className="am-seg" role="group" aria-label="Unit">
          <button type="button" className="am-seg-item" aria-pressed={unit === "t"} onClick={() => setUnit("t")}>$/t</button>
          <button type="button" className="am-seg-item" aria-pressed={unit === "lb"} onClick={() => setUnit("lb")}>$/lb</button>
        </div>
      </PageToolbar>

      <section className="sb-hero" aria-label="Antimony price history">
        {!legendInBar && <Legend visible={visible} onToggle={toggle} className="sb-legend-page" />}

        <AntimonyChart range={range} log={log} unit={unit} visible={visible} events={EVENTS}
          onZoom={(next) => { setPreset(null); setRange(next); }} onReset={() => choose("all")} />
      </section>

      <AntimonyTable unit={unit} visible={visible} />
    </div>
  );
}
