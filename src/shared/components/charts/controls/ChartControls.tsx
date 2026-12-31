import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Popover } from "antd";
import { SlidersHorizontal } from "lucide-react";
import { AmButton } from "../../ui";
import { ChartControlPart, ChartHeaderContext, useChartHeader } from "./header/ChartHeaderContext";
import { chartRangeHidden } from "../../../utils/chart/display/chartToolbarLayout";
import type { TimeRange } from "../../../support/model/types";

/** Ant Design owns positioning/outside dismissal. Native buttons retain Tab,
 * Enter and Space; ArrowDown enters the panel and Escape returns focus. */
export function ChartControlPopover({ label, active, children, content }: {
  label: string; active?: boolean; children: ReactNode; content: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const { stage } = useChartHeader();
  useEffect(() => {
    if (!open || !trigger.current?.closest("[inert]")) return;
    setOpen(false);
    trigger.current.closest(".chart-head")?.querySelector<HTMLButtonElement>(
      '[data-hidden="false"] .chart-consolidated-button',
    )?.focus();
  }, [stage, open]);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); setOpen(false); trigger.current?.focus();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open]);
  return <Popover trigger="click" arrow={false} placement="bottom" open={open} onOpenChange={setOpen}
    classNames={{ root: "chart-control-popover" }}
    content={<div ref={panel} className="chart-control-menu" role="dialog" aria-label={label}>{content}</div>}
    afterOpenChange={visible => { if (visible) panel.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus(); }}>
    <AmButton ref={trigger} className={`am-icon-btn chart-consolidated-button${active ? " active" : ""}`}
      title={label} aria-label={label} aria-haspopup="dialog" aria-expanded={open}
      onKeyDown={event => { if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); } }}>
      {children}
    </AmButton>
  </Popover>;
}

/** Shared composition; each build supplies only its existing permitted controls. */
export function ChartControls({ settings, volume, studies, extras, drawings, download, active }: {
  settings: ReactNode; volume: ReactNode; studies: ReactNode; extras?: ReactNode;
  drawings?: ReactNode; download: ReactNode; active: boolean;
}) {
  const { stage, corner, mobile } = useChartHeader();
  const menu = <>
    {stage >= 5 && volume}{studies}{stage >= 5 && extras}
    {stage >= 6 && drawings && <ChartHeaderContext.Provider value={{ stage: 0, corner: null }}>
      <div className="chart-menu-drawings" aria-label="Drawing tools">{drawings}</div>
    </ChartHeaderContext.Provider>}
  </>;
  return <div className="chart-controls"><div className="chart-controls-content">
    <ChartControlPart name="settings">{settings}</ChartControlPart>
    <ChartControlPart name="volume">{volume}</ChartControlPart>
    <ChartControlPart name="studies">{studies}</ChartControlPart>
    <ChartControlPart name="extras">{extras}</ChartControlPart>
    <ChartControlPart name="indicators-label"><ChartControlPopover label="Indicators" active={active} content={menu}>Indicators</ChartControlPopover></ChartControlPart>
    <ChartControlPart name="indicators-icon"><ChartControlPopover label="Indicators" active={active} content={menu}><SlidersHorizontal size={14} aria-hidden="true" /></ChartControlPopover></ChartControlPart>
    {drawings}
    <ChartControlPart name="download">{download}</ChartControlPart>
    {stage > 0 && !mobile && corner && createPortal(<div className="chart-download-corner">{download}</div>, corner)}
  </div></div>;
}

export function ChartRangeButtons({ ranges, value, onChange }: { ranges: TimeRange[]; value: TimeRange; onChange(value: TimeRange): void }) {
  const { stage, mobile, rangeTarget } = useChartHeader();
  const buttons = <div className="chart-range-btns am-tabs" role="group" aria-label="Chart timeframe" tabIndex={0}>
    {ranges.map(range => <AmButton key={range} data-chart-range={range} data-hidden={chartRangeHidden(range, stage)}
      inert={chartRangeHidden(range, stage)} aria-hidden={chartRangeHidden(range, stage) || undefined}
      className={`am-tab chart-range-btn${value === range ? " active" : ""}`} aria-pressed={value === range}
      onClick={() => onChange(range)}>{range}</AmButton>)}
  </div>;
  return mobile && rangeTarget ? createPortal(buttons, rangeTarget) : buttons;
}
