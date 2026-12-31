import { useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { LB_PER_T, POINTS_BY_SERIES, SERIES, formatPrice, inUnit, type AntimonySeriesId, type PriceUnit } from "./antimonyData";
import { linearTicks, logTicks, timeTicks, valueDomain, type TimeRange } from "./antimonyScale";
import { linePath, makePlot, stepArea, stepPath, windowed } from "./antimonyPaths";
import { AntimonyHoverCard, AntimonyHoverMarks, AntimonyMarkers, hoverAt, type Hover } from "./AntimonyHover";

const RIGHT = 64, TOP = 26, BOTTOM = 26;
const MONTH_GAP_MS = 75 * 86_400_000;
const QUARTER_GAP_MS = 140 * 86_400_000;
const YEAR_MS = 365.2425 * 86_400_000;

/** Era bands drawn behind the price. Dates only: no price claim is attached to them. */
const ERAS = [
  { label: "WWI", from: Date.UTC(1914, 6, 28), to: Date.UTC(1918, 10, 11) },
  { label: "WWII", from: Date.UTC(1939, 8, 1), to: Date.UTC(1945, 8, 2) },
];

export interface ChartEvent { time: number; label: string }

export function AntimonyChart({ range, log, unit, visible, events, onZoom, onReset }: {
  range: TimeRange; log: boolean; unit: PriceUnit; visible: Set<AntimonySeriesId>; events: ChartEvent[];
  onZoom: (range: TimeRange) => void; onReset: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [hover, setHover] = useState<Hover | null>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  // The release reads the drag start from a ref: a quick release can land before React re-renders the last move.
  const dragStart = useRef<number | null>(null);

  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const width = Math.max(0, size.width - RIGHT), height = Math.max(0, size.height - TOP - BOTTOM);
  const shown = useMemo(() => SERIES.filter((series) => visible.has(series.id)).map((series) => ({
    series, points: windowed(POINTS_BY_SERIES[series.id], range, series.cadence === "Annual" ? YEAR_MS / 2 : 0),
  })), [range, visible]);

  const domain = useMemo(() => valueDomain(shown.flatMap(({ points }) =>
    points.filter((point) => point.time >= range.from - YEAR_MS / 2 && point.time <= range.to + YEAR_MS / 2).map((point) => point.usdPerT)), log), [shown, range, log]);
  const plot = useMemo(() => makePlot(range, domain, log, width, height), [range, domain, log, width, height]);
  const yTicks = useMemo(() => {
    const [low, high] = [inUnit(domain[0], unit), inUnit(domain[1], unit)];
    const ticks = log ? logTicks(low, high) : linearTicks(low, high, Math.max(3, Math.round(height / 70)));
    return ticks.map((value) => ({ value, usdPerT: unit === "t" ? value : value * LB_PER_T }));
  }, [domain, unit, log, height]);
  const xTicks = useMemo(() => timeTicks(range, width), [range, width]);

  const paths = useMemo(() => shown.map(({ series, points }) => {
    if (series.cadence === "Annual") return { series, d: stepPath(points, plot), area: stepArea(points, plot) };
    if (series.cadence === "Monthly") return { series, d: linePath(points, plot, MONTH_GAP_MS), area: "" };
    if (series.cadence === "Quarterly") return { series, d: linePath(points, plot, QUARTER_GAP_MS), area: "" };
    return { series, d: "", area: "" };
  }), [shown, plot]);

  const localX = (event: PointerEvent) => Math.min(width, Math.max(0, event.clientX - event.currentTarget.getBoundingClientRect().left));
  const onMove = (event: PointerEvent<SVGRectElement>) => {
    const x = localX(event);
    if (dragStart.current !== null) setDrag({ from: dragStart.current, to: x });
    setHover(hoverAt(shown, plot, x));
  };
  const onUp = (event: PointerEvent<SVGRectElement>) => {
    const from = dragStart.current, to = localX(event);
    dragStart.current = null;
    setDrag(null);
    if (from === null || Math.abs(to - from) <= 8) return;
    const [a, b] = [plot.timeAt(Math.min(from, to)), plot.timeAt(Math.max(from, to))];
    if (b - a > 150 * 86_400_000) onZoom({ from: a, to: b });
  };

  const eraLabel = (from: number, to: number) => plot.x(to) - plot.x(from) > 22;
  // Lines always draw; a label is kept only when it clears the one before it.
  const eventLabels = events.filter((event) => event.time >= range.from && event.time <= range.to).reduce<{ event: ChartEvent; labelled: boolean; right: number }[]>((kept, event) => {
    const x = plot.x(event.time), half = event.label.length * 3.1 + 6;
    const right = kept.filter((item) => item.labelled).at(-1)?.right ?? -Infinity;
    const labelled = x - half > right && x + half < width + RIGHT;
    return [...kept, { event, labelled, right: labelled ? x + half : right }];
  }, []);
  const anchor = (x: number) => (x < 18 ? "start" : x > width - 18 ? "end" : "middle");

  return (
    <div className="sb-chart" ref={host}>
      {width > 0 && height > 0 && (
        <svg width={size.width} height={size.height} role="img" aria-label="Antimony price history chart">
          <defs>
            <clipPath id="sb-plot-clip"><rect x={0} y={-4} width={width} height={height + 8} /></clipPath>
            {paths.filter(({ area }) => area).map(({ series }) => (
              <linearGradient key={series.id} id={`sb-wash-${series.id}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={series.color} stopOpacity={0.16} />
                <stop offset="100%" stopColor={series.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <g transform={`translate(0,${TOP})`}>
            {ERAS.filter((era) => era.to > range.from && era.from < range.to).map((era) => (
              <g key={era.label} className="sb-era">
                <rect x={Math.max(0, plot.x(era.from))} y={0} width={Math.max(0, Math.min(width, plot.x(era.to)) - Math.max(0, plot.x(era.from)))} height={height} />
                {eraLabel(era.from, era.to) && <text x={Math.max(0, plot.x(era.from)) + 6} y={12}>{era.label}</text>}
              </g>
            ))}
            {yTicks.map(({ value, usdPerT }) => (
              <g key={value} className="sb-grid-y">
                <line x1={0} x2={width} y1={plot.y(usdPerT)} y2={plot.y(usdPerT)} />
                <text x={width + 10} y={plot.y(usdPerT) + 3.5}>{formatPrice(usdPerT, unit, true)}</text>
              </g>
            ))}
            {xTicks.map((tick) => (
              <g key={tick.time} className={`sb-grid-x${tick.major ? " major" : ""}`}>
                <line x1={plot.x(tick.time)} x2={plot.x(tick.time)} y1={height} y2={height + 5} />
                <text x={plot.x(tick.time)} y={height + 18} textAnchor={anchor(plot.x(tick.time))}>{tick.label}</text>
              </g>
            ))}
            {eventLabels.map(({ event, labelled }) => (
              <g key={event.label} className="sb-event">
                <title>{event.label}</title>
                <line x1={plot.x(event.time)} x2={plot.x(event.time)} y1={labelled ? -TOP + 16 : 0} y2={height} />
                {labelled && <text x={plot.x(event.time)} y={-TOP + 11}>{event.label}</text>}
              </g>
            ))}
            <g className="sb-reveal"><g clipPath="url(#sb-plot-clip)">
              {paths.map(({ series, area }) => area && <path key={`${series.id}-area`} d={area} fill={`url(#sb-wash-${series.id})`} />)}
              {paths.map(({ series, d }) => d && <path key={series.id} className={`sb-line sb-line-${series.cadence.toLowerCase()}`} d={d} stroke={series.color} />)}
              <AntimonyMarkers shown={shown} plot={plot} />
            </g></g>
            <line className="sb-axis" x1={0} x2={width} y1={height} y2={height} />
            {drag && <rect className="sb-brush" x={Math.min(drag.from, drag.to)} y={0} width={Math.abs(drag.to - drag.from)} height={height} />}
            {hover && !drag && <AntimonyHoverMarks hover={hover} plot={plot} />}
            <rect className="sb-hit" x={0} y={0} width={width} height={height}
              onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); const x = localX(event); dragStart.current = x; setDrag({ from: x, to: x }); }}
              onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={() => { if (!drag) setHover(null); }} onDoubleClick={onReset} />
          </g>
        </svg>
      )}
      {hover && !drag && <AntimonyHoverCard hover={hover} plot={plot} unit={unit} top={TOP} />}
    </div>
  );
}
