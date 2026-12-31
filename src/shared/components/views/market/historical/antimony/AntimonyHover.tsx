import type { AntimonyPoint, AntimonySeries, PriceUnit } from "./antimonyData";
import { formatDate, formatPrice } from "./antimonyData";
import { nearestIndex } from "./antimonyScale";
import type { Plot } from "./antimonyPaths";

export interface Hover { x: number; time: number; rows: { series: AntimonySeries; point: AntimonyPoint }[] }
type Shown = { series: AntimonySeries; points: AntimonyPoint[] }[];

const REACH_MS = { Monthly: 45 * 86_400_000, Quarterly: 50 * 86_400_000 };
const POINT_REACH_PX = 14;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Each visible series' observation under the cursor: the year it covers, the nearest month or quarter, or a dated mark within reach. */
export function hoverAt(shown: Shown, plot: Plot, x: number): Hover {
  const time = plot.timeAt(x);
  const year = new Date(time).getUTCFullYear();
  const rows: Hover["rows"] = [];
  for (const { series, points } of shown) {
    let point: AntimonyPoint | undefined;
    if (series.cadence === "Annual") point = points.find((candidate) => Number(candidate.date) === year);
    else {
      const candidate = points[nearestIndex(points, time)];
      const near = series.cadence === "Point" ? Math.abs(plot.x(candidate?.time) - x) <= POINT_REACH_PX : Math.abs(candidate?.time - time) <= REACH_MS[series.cadence];
      if (candidate && near) point = candidate;
    }
    if (point) rows.push({ series, point });
  }
  rows.reverse();
  return { x, time, rows };
}

/** Dated market prices: discrete marks, never joined into a line. */
export function AntimonyMarkers({ shown, plot }: { shown: Shown; plot: Plot }) {
  return <>{shown.filter(({ series }) => series.cadence === "Point").flatMap(({ series, points }) => points.map((point) => (
    <rect key={`${series.id}-${point.date}`} className="sb-mark" x={plot.x(point.time) - 3.5} y={plot.y(point.usdPerT) - 3.5} width={7} height={7}
      transform={`rotate(45 ${plot.x(point.time)} ${plot.y(point.usdPerT)})`} fill={series.color} />
  )))}</>;
}

/** Crosshair and the halo on each matched observation. */
export function AntimonyHoverMarks({ hover, plot }: { hover: Hover; plot: Plot }) {
  return (
    <g className="sb-hover" pointerEvents="none">
      <line x1={hover.x} x2={hover.x} y1={0} y2={plot.height} />
      {hover.rows.map(({ series, point }) => (
        <circle key={series.id} cx={series.cadence === "Annual" ? hover.x : plot.x(point.time)} cy={plot.y(point.usdPerT)} r={3.5} stroke={series.color} />
      ))}
    </g>
  );
}

/** The readout card beside the crosshair; flips to the left past the middle. */
export function AntimonyHoverCard({ hover, plot, unit, top }: { hover: Hover; plot: Plot; unit: PriceUnit; top: number }) {
  if (hover.rows.length === 0) return null;
  const when = new Date(hover.time);
  const flip = hover.x > plot.width * 0.58;
  return (
    <div className="sb-card" style={{ top: top + 10, ...(flip ? { right: plot.width - hover.x + 76 } : { left: hover.x + 12 }) }} role="status">
      <div className="sb-card-date">{MONTHS[when.getUTCMonth()]} {when.getUTCFullYear()}</div>
      {hover.rows.map(({ series, point }) => (
        <div key={series.id} className="sb-card-row">
          <i style={{ background: series.color }} />
          <span>{series.short}</span>
          <b>{formatPrice(point.usdPerT, unit)}</b>
          <small>{formatDate(point.date)}</small>
        </div>
      ))}
    </div>
  );
}
