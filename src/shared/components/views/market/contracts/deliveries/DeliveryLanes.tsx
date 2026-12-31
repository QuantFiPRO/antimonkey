import { useLayoutEffect, useRef, useState } from "react";
import { DELIVERY_ORDERS } from "../../../../../data/deliveries/dlaDeliveries";
import { LAST_ACCEPTANCE, ORDER_RANGES, money, reachedAt } from "../../../../../utils/deliveries/deliveryModel";

const X0 = 2026.45;
const X1 = 2029.55;
const YEARS = [2026, 2027, 2028, 2029];
const PAD = { left: 116, right: 92, top: 34, bottom: 30 };
/** Phone: names sit on a line above each bar, so the plot gets the full width. */
const PAD_COMPACT = { left: 10, right: 14, top: 30, bottom: 22 };
const LANE_COMPACT = 58;

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setSize({ w: entry.contentRect.width, h: entry.contentRect.height }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

/** One line of time labels: the year at each January, the quarter elsewhere (years only on a phone). */
function TimeAxis({ sx, top, bottom, compact }: { sx: (t: number) => number; top: number; bottom: number; compact: boolean }) {
  const marks = YEARS.flatMap(year => [0, 0.25, 0.5, 0.75].map(q => year + q)).filter(t => t > X0 && t < X1);
  return (
    <g>
      {marks.map(t => {
        const isYear = t % 1 === 0;
        return (
          <g key={t}>
            <line x1={sx(t)} x2={sx(t)} y1={top} y2={bottom + 4} className={isYear ? "dlv-year-rule" : "dlv-quarter-rule"} />
            {(isYear || !compact) && (
              <text x={sx(t)} y={bottom + (compact ? 16 : 18)} textAnchor="middle" className={isYear ? "dlv-axis-year" : "dlv-axis"}>
                {isYear ? t : `Q${Math.round((t % 1) * 4) + 1}`}
              </text>
            )}
          </g>
        );
      })}
    </g>
  );
}

const LEGEND = [
  { key: "accepted", label: "Accepted" },
  { key: "pace", label: "Jul–Oct pace" },
  { key: "deadline", label: "Order ends" },
];

/**
 * Each delivery order as a lane on the running total of accepted dollars: the solid part is
 * already accepted, the rest is the Jul–Oct acceptance pace held flat, against the order's end date.
 */
export function DeliveryLanes({ hotOrder, compact }: { hotOrder: string | null; compact: boolean }) {
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const pad = compact ? PAD_COMPACT : PAD;
  const count = DELIVERY_ORDERS.length;
  const height = compact ? pad.top + LANE_COMPACT * count + pad.bottom : h;
  const sx = (t: number) => pad.left + ((t - X0) / (X1 - X0)) * (w - pad.left - pad.right);
  const bottom = height - pad.bottom;
  const laneH = compact ? LANE_COMPACT : (bottom - pad.top) / count;
  const laneTop = (index: number) => pad.top + laneH * index;
  const today = Date.now() / (365.25 * 864e5) + 1970;
  const bar = compact ? 14 : Math.min(22, laneH * 0.3);

  const lanes = DELIVERY_ORDERS.map((order, index) => {
    const range = ORDER_RANGES[index];
    const cy = compact ? laneTop(index) + 38 : laneTop(index) + laneH / 2;
    const start = reachedAt(range.from + 1e-6);
    const end = reachedAt(range.to);
    const doneEnd = LAST_ACCEPTANCE.total > range.from ? reachedAt(Math.min(range.to, LAST_ACCEPTANCE.total)) : null;
    const months = Math.round((order.endsAt - end) * 12);
    const flagTop = compact ? laneTop(index) + 22 : cy - laneH / 2 + 10;
    const flagBottom = compact ? laneTop(index) + laneH - 4 : cy + laneH / 2 - 10;
    const head = compact ? 7 : 9;
    return (
      <g key={order.id} className={hotOrder === order.id ? "dlv-lane is-hot" : "dlv-lane"}>
        <rect x={0} y={laneTop(index) + 2} width={w} height={laneH - 4} className="dlv-lane-bg" />
        {compact ? (
          <text x={10} y={laneTop(index) + 17} className="dlv-lane-name">
            DO {order.id}<tspan dx={6} className="dlv-lane-sub">{money(order.obligated)}</tspan>
          </text>
        ) : (
          <>
            <text x={12} y={cy - 2} className="dlv-lane-name">DO {order.id}</text>
            <text x={12} y={cy + 14} className="dlv-lane-sub">{money(order.obligated)}</text>
          </>
        )}
        <rect x={sx(start)} y={cy - bar / 2} width={Math.max(4, sx(end) - sx(start))} height={bar} rx={bar / 2} className="dlv-lane-bar" />
        {doneEnd !== null && <rect x={sx(start)} y={cy - bar / 2} width={Math.max(4, sx(doneEnd) - sx(start))} height={bar} rx={bar / 2} className="dlv-lane-done" />}
        <circle cx={sx(end)} cy={cy} r={compact ? 4 : 5} className="dlv-dot-pace" />
        <line x1={sx(order.endsAt)} x2={sx(order.endsAt)} y1={flagTop} y2={flagBottom} className="dlv-flag" />
        <path d={`M${sx(order.endsAt)},${flagTop}l${head},${head / 2.2}l${-head},${head / 2.2}z`} className="dlv-flag-head" />
        <text x={w - (compact ? 10 : 12)} y={compact ? laneTop(index) + 17 : cy + 4} textAnchor="end" className={months >= 0 ? "dlv-early" : "dlv-late"}>
          {months >= 0 ? `${months} mo early` : `${-months} mo late`}
        </text>
      </g>
    );
  });

  return (
    <div ref={ref} className={compact ? "dlv-chart is-compact" : "dlv-chart"} style={compact ? { height } : undefined}>
      {w > 0 && height > 0 && (
        <svg width={w} height={height} role="img" aria-label="When accepted dollars fill each DLA delivery order at the Jul–Oct pace, against the order's end date">
          <TimeAxis sx={sx} top={pad.top} bottom={bottom} compact={compact} />
          {today > X0 && today < X1 && <line x1={sx(today)} x2={sx(today)} y1={pad.top} y2={bottom} className="dlv-today" />}
          {lanes}
        </svg>
      )}
      <div className="dlv-legend">
        {LEGEND.map(item => <span key={item.key} className={`quote-change-pill dlv-pill dlv-legend-${item.key}`}><i />{item.label}</span>)}
      </div>
    </div>
  );
}
