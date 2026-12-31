import { useState } from "react";
import { AmButton, AmModal } from "../../../ui";
import { ChartStyleMenu } from "./ChartStyleMenu";
import type { ChartPriceStyle } from "../../../../utils/chart/axis/price/chartPriceStyle";
import type { ChartYAxisSide } from "../../../../utils/chart/display/render/appearance/chartAppearance";

export function ChartSettings({ style, onStyle, watermark, onWatermark, grid, onGrid, log, onLog, logAvailable, yAxisSide, onYAxisSide, fillIntensity, onFillIntensity }: {
  style: ChartPriceStyle; onStyle(value: ChartPriceStyle): void;
  watermark: boolean; onWatermark(value: boolean): void;
  grid: boolean; onGrid(value: boolean): void;
  log: boolean; onLog(value: boolean): void; logAvailable: boolean;
  yAxisSide: ChartYAxisSide; onYAxisSide(value: ChartYAxisSide): void;
  fillIntensity: number; onFillIntensity(value: number): void;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <AmButton className="am-icon-btn chart-settings-button" aria-label="Chart settings" title="Chart settings" onClick={() => setOpen(true)}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="m9 3-1 3-3 1-2 3 2 2-1 3 3 2 3-1 2 2 3-1 1-3 3-1 2-3-2-2 1-3-3-2-3 1-2-2Z"/>
        <circle cx="12" cy="12" r="3"/>
      </svg>
    </AmButton>
    {open && <AmModal onCancel={() => setOpen(false)} aria-labelledby="chart-settings-title">
      <section className="chart-settings-panel">
        <header className="chart-settings-header">
          <h2 id="chart-settings-title">Chart settings</h2>
          <AmButton className="am-icon-btn" aria-label="Close chart settings" onClick={() => setOpen(false)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </AmButton>
        </header>
        <div className="chart-settings-body">
          <div className="chart-settings-row"><span>Price style</span><ChartStyleMenu value={style} onChange={onStyle}/></div>
          <div className="chart-settings-row">
            <span id="chart-axis-label">Price axis</span>
            <div className="chart-settings-axis am-tabs" role="group" aria-labelledby="chart-axis-label">
              {(["left", "right"] as const).map(side => <AmButton key={side} className={`am-tab${yAxisSide === side ? " active" : ""}`} aria-pressed={yAxisSide === side} onClick={() => onYAxisSide(side)}>{side === "left" ? "Left" : "Right"}</AmButton>)}
            </div>
          </div>
          <div className="chart-settings-row">
            <label htmlFor="chart-fill-intensity">Gradient intensity</label>
            <div className="chart-settings-intensity">
              <input type="range" id="chart-fill-intensity" min="0" max="100" step="5" value={fillIntensity} disabled={style !== "gradient"} onChange={event => onFillIntensity(Number(event.target.value))}/>
              <output htmlFor="chart-fill-intensity">{fillIntensity}%</output>
            </div>
          </div>
          <div className="chart-settings-row"><label htmlFor="chart-watermark">Watermark</label><input type="checkbox" id="chart-watermark" checked={watermark} onChange={event => onWatermark(event.target.checked)}/></div>
          <div className="chart-settings-row"><label htmlFor="chart-grid">Grid</label><input type="checkbox" id="chart-grid" checked={grid} onChange={event => onGrid(event.target.checked)}/></div>
          <div className="chart-settings-row"><label htmlFor="chart-log">Logarithmic scale</label><input type="checkbox" id="chart-log" checked={log && logAvailable} disabled={!logAvailable} onChange={event => onLog(event.target.checked)}/></div>
        </div>
      </section>
    </AmModal>}
  </>;
}
