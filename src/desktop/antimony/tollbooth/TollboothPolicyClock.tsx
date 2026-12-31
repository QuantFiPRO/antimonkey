import { useState, type PointerEvent as ReactPointerEvent } from "react";
import { POINTS, SERIES_BY_ID } from "../../../shared/components/views/market/historical/antimony/antimonyData";
import { daysUntil, fmtIsoDate } from "./tollboothMarket";
import { POLICY_MARKS, SUSPENSION_END } from "./tollboothSupply";
import { useMeasuredWidth } from "./tollboothUi";

const CLOCK_START = Date.UTC(2024, 0, 1);
const CLOCK_END = Date.UTC(2026, 11, 31);
const CLOCK_H = 200;
const CLOCK_TOP = 38;
const CLOCK_BOTTOM = 22;
const YEARS = [2024, 2025, 2026];
/** One series only: monthly US import unit value, never stitched to another basis. */
const TRACE_SERIES = "census" as const;
const PRICE_TRACE = POINTS.filter((p) => p.series === TRACE_SERIES && !p.thin && p.time >= CLOCK_START).map((p) => ({ t: p.time, price: p.usdPerT }));
const MONTH_YEAR = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

function isoTime(iso: string): number {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function TollboothPolicyClock() {
  const [measureRef, width] = useMeasuredWidth<HTMLDivElement>();
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [markIndex, setMarkIndex] = useState(POLICY_MARKS.length - 1);
  const [now] = useState(() => new Date());
  const days = daysUntil(SUSPENSION_END, now);
  const today = now.getTime();
  const maxPrice = Math.max(...PRICE_TRACE.map((p) => p.price)) * 1.12;
  const x = (t: number) => ((t - CLOCK_START) / (CLOCK_END - CLOCK_START)) * width;
  const y = (price: number) => CLOCK_TOP + (1 - price / maxPrice) * (CLOCK_H - CLOCK_TOP - CLOCK_BOTTOM);
  const base = CLOCK_H - CLOCK_BOTTOM;
  const line = PRICE_TRACE.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.price).toFixed(1)}`).join(" ");
  const first = PRICE_TRACE[0];
  const last = PRICE_TRACE[PRICE_TRACE.length - 1];
  const area = first && last ? `${line} L${x(last.t).toFixed(1)},${base} L${x(first.t).toFixed(1)},${base} Z` : "";
  const pauseStart = x(isoTime(POLICY_MARKS.find((m) => m.short === "Ban paused")?.date ?? SUSPENSION_END));
  const pauseEnd = x(isoTime(SUSPENSION_END));
  const shown = hoverIndex !== null ? PRICE_TRACE[hoverIndex] : last;
  const mark = POLICY_MARKS[markIndex];
  const showToday = today > CLOCK_START && today < CLOCK_END;

  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!width || !PRICE_TRACE.length) return;
    const t = CLOCK_START + ((event.clientX - event.currentTarget.getBoundingClientRect().left) / width) * (CLOCK_END - CLOCK_START);
    let best = 0;
    for (let i = 1; i < PRICE_TRACE.length; i += 1) if (Math.abs(PRICE_TRACE[i].t - t) < Math.abs(PRICE_TRACE[best].t - t)) best = i;
    setHoverIndex(Math.abs(PRICE_TRACE[best].t - t) < 50 * 86_400_000 ? best : null);
  };

  return (
    <div className="tb-panel tb-clock">
      <div className="tb-clock-side">
        <div>
          <span className="tb-cap">{days >= 0 ? "China pause on the US ban ends in" : "China pause on the US ban ended"}</span>
          <div className="tb-countdown"><b className="tb-num">{Math.abs(days)}</b><span>{Math.abs(days) === 1 ? "day" : "days"}{days < 0 ? " ago" : ""}</span></div>
          <div className="tb-num tb-soft">{fmtIsoDate(SUSPENSION_END)}</div>
        </div>
        <div className="tb-clock-mark">
          <div className="tb-clock-mark-head"><b className={mark.future ? "is-amber" : ""}>{mark.label}</b><span className="tb-num">{fmtIsoDate(mark.date)}</span></div>
          <p>{mark.detail}</p>
        </div>
      </div>
      <div className="tb-clock-main">
        <div className="tb-clock-legend">
          <span className="tb-cap">{SERIES_BY_ID[TRACE_SERIES].label}, $ per metric ton</span>
          {shown && <span className="tb-num">{MONTH_YEAR.format(new Date(shown.t))} <b>${Math.round(shown.price).toLocaleString("en-US")}</b></span>}
        </div>
        <div ref={measureRef} className="tb-clock-plot" style={{ height: CLOCK_H }} onPointerMove={onMove} onPointerLeave={() => setHoverIndex(null)}>
          {width > 0 && (
            <>
              <svg width={width} height={CLOCK_H} aria-hidden="true">
                <defs>
                  <linearGradient id="tb-price-fill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#e8e8e8" stopOpacity={0.2} />
                    <stop offset="100%" stopColor="#e8e8e8" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <rect className="tb-clock-pause" x={pauseStart} y={CLOCK_TOP - 6} width={Math.max(0, pauseEnd - pauseStart)} height={base - CLOCK_TOP + 6} />
                {YEARS.map((yr) => <line key={yr} className="tb-clock-grid" x1={x(Date.UTC(yr, 0, 1))} x2={x(Date.UTC(yr, 0, 1))} y1={CLOCK_TOP - 6} y2={base} />)}
                <line className="tb-clock-axis" x1={0} x2={width} y1={base} y2={base} />
                <path d={area} fill="url(#tb-price-fill)" />
                <path className="tb-clock-line tb-reveal" d={line} />
                {POLICY_MARKS.map((m, index) => (
                  <line key={m.date} className={`tb-clock-mark-line${m.future ? " is-future" : ""}${index === markIndex ? " is-active" : ""}`}
                    x1={x(isoTime(m.date))} x2={x(isoTime(m.date))} y1={CLOCK_TOP - 6} y2={base} />
                ))}
                {showToday && <line className="tb-clock-today" x1={x(today)} x2={x(today)} y1={CLOCK_TOP - 6} y2={base} />}
                {hoverIndex !== null && shown && <circle className="tb-clock-dot" cx={x(shown.t)} cy={y(shown.price)} r={3.5} />}
              </svg>
              {POLICY_MARKS.map((m, index) => {
                const mx = x(isoTime(m.date));
                return (
                  <button key={m.date} type="button" className={`tb-flag${m.future ? " is-future" : ""}${index === markIndex ? " is-active" : ""}`}
                    style={{ left: mx, top: index % 2 === 0 ? 0 : 17, transform: mx > width - 80 ? "translateX(-100%)" : "translateX(-1px)" }}
                    onClick={() => setMarkIndex(index)} onPointerEnter={() => setMarkIndex(index)} onFocus={() => setMarkIndex(index)}>
                    {m.short}
                  </button>
                );
              })}
              {showToday && <span className="tb-today-label" style={{ left: x(today) - 4, top: base - 15 }}>Today</span>}
              {YEARS.map((yr) => <span key={yr} className="tb-year tb-num" style={{ left: x(Date.UTC(yr, 0, 1)) + 4, top: base + 5 }}>{yr}</span>)}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
