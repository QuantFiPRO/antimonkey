import { useMemo, useState, type MouseEvent as ReactMouseEvent } from "react";
import type { LaneKey } from "./tollboothLanes";
import { fmtIsoDate, signedPct } from "./tollboothMarket";
import type { LaneSummary, ReactionModel, ReactionStick } from "./tollboothMoves";
import { useMeasuredWidth } from "./tollboothUi";

const STICK_CAP = 0.3;
const AXIS_H = 22;
const MONTH = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });

interface Hover { lane: LaneKey | "price"; stick: ReactionStick | null; date: string; x: number }

function timeOf(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function moveClass(ret: number): string {
  return ret > 0 ? "is-up" : ret < 0 ? "is-down" : "";
}

function quarterTicks(t0: number, t1: number) {
  const out: { iso: string; label: string; year: boolean }[] = [];
  const start = new Date(t0);
  for (let i = start.getUTCFullYear() * 12 + start.getUTCMonth() + 1; ; i += 1) {
    const year = Math.floor(i / 12);
    const month = i % 12;
    if (Date.UTC(year, month, 1) > t1) break;
    if (month % 3 !== 0) continue;
    out.push({ iso: `${year}-${String(month + 1).padStart(2, "0")}-01`, label: month === 0 ? String(year) : MONTH.format(new Date(Date.UTC(year, month, 1))), year: month === 0 });
  }
  return out;
}

export function Seismograph({ model, lanes, since }: { model: ReactionModel; lanes: readonly LaneSummary[]; since: string }) {
  const [measureRef, plotW] = useMeasuredWidth<HTMLDivElement>();
  const [hover, setHover] = useState<Hover | null>(null);
  const [pinned, setPinned] = useState<Hover | null>(null);
  const [focusLane, setFocusLane] = useState<LaneKey | null>(null);
  const compact = plotW > 0 && plotW < 520;
  const priceH = compact ? 78 : 104;
  const laneH = compact ? 40 : 46;
  const height = priceH + lanes.length * laneH + AXIS_H;
  const startIso = model.start < since ? since : model.start;
  const t0 = timeOf(startIso);
  const t1 = timeOf(model.end);
  const x = (iso: string) => ((timeOf(iso) - t0) / Math.max(1, t1 - t0)) * plotW;
  const laneIndex = new Map(lanes.map((lane, index) => [lane.key, index]));
  const sticksByLane = useMemo(() => {
    const map = new Map<LaneKey, ReactionStick[]>();
    for (const stick of model.sticks) map.set(stick.lane, [...(map.get(stick.lane) ?? []), stick]);
    return map;
  }, [model.sticks]);
  const ticks = useMemo(() => quarterTicks(t0, t1), [t0, t1]);

  const priceCloses = model.closes.filter((c) => c.date >= startIso);
  const logs = priceCloses.map((c) => Math.log(c.close));
  const lo = Math.min(...logs);
  const hi = Math.max(...logs);
  const py = (close: number) => 8 + (1 - (Math.log(close) - lo) / Math.max(1e-6, hi - lo)) * (priceH - 18);
  const pricePath = priceCloses.map((c, i) => `${i ? "L" : "M"}${x(c.date).toFixed(1)},${py(c.close).toFixed(1)}`).join(" ");
  const lastClose = priceCloses[priceCloses.length - 1];

  const resolve = (event: ReactMouseEvent<HTMLDivElement>): Hover | null => {
    if (!plotW) return null;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const top = event.clientY - rect.top;
    if (top < priceH) {
      let best = priceCloses[0];
      for (const c of priceCloses) if (Math.abs(x(c.date) - px) < Math.abs(x(best.date) - px)) best = c;
      return best ? { lane: "price", stick: null, date: best.date, x: x(best.date) } : null;
    }
    const lane = lanes[Math.floor((top - priceH) / laneH)];
    if (!lane) return null;
    let best: ReactionStick | null = null;
    for (const stick of sticksByLane.get(lane.key) ?? []) if (!best || Math.abs(x(stick.session) - px) < Math.abs(x(best.session) - px)) best = stick;
    if (!best || Math.abs(x(best.session) - px) > 12) return null;
    return { lane: lane.key, stick: best, date: best.session, x: x(best.session) };
  };

  const shown = hover ?? pinned;
  const shownClose = shown ? model.closes.find((c) => c.date === shown.date) : undefined;

  return (
    <div className={`tb-panel tb-seismo${compact ? " is-compact" : ""}`}>
      <div className="tb-seismo-lanes">
        <div className="tb-seismo-price" style={{ height: priceH }}><b>UAMY</b>{lastClose && <span className="tb-num">${lastClose.close.toFixed(2)}</span>}</div>
        {lanes.map((lane) => (
          <div key={lane.key} className={`tb-lane${focusLane && focusLane !== lane.key ? " is-dim" : ""}`} style={{ height: laneH }}
            onPointerEnter={() => setFocusLane(lane.key)} onPointerLeave={() => setFocusLane(null)}>
            <div><b>{compact ? lane.short : lane.label}</b><span className="tb-num">{lane.sessions}</span></div>
            <div className="tb-num">
              <span className={moveClass(lane.avgRet)}>{signedPct(lane.avgRet)}{compact ? "" : " avg"}</span>
              <span className={lane.intensity >= 1.25 ? "is-hot" : ""}>{lane.intensity.toFixed(1)}x{compact ? "" : " typical"}</span>
            </div>
          </div>
        ))}
        <div style={{ height: AXIS_H }} />
      </div>
      <div ref={measureRef} className="tb-seismo-plot" style={{ height }} onMouseMove={(event) => setHover(resolve(event))}
        onMouseLeave={() => setHover(null)} onClick={(event) => setPinned(resolve(event))}>
        {plotW > 0 && (
          <>
            <svg width={plotW} height={height} aria-hidden="true">
              {ticks.map((tick) => <line key={tick.iso} className={`tb-tick${tick.year ? " is-year" : ""}`} x1={x(tick.iso)} x2={x(tick.iso)} y1={0} y2={height - AXIS_H} />)}
              <path className="tb-seismo-area" d={`${pricePath} L${plotW.toFixed(1)},${priceH} L0,${priceH} Z`} />
              <path className="tb-seismo-line tb-reveal" d={pricePath} />
              {lanes.map((lane, index) => {
                const mid = priceH + index * laneH + laneH / 2;
                const half = laneH / 2 - 4;
                return (
                  <g key={lane.key} className={`tb-lane-plot${focusLane && focusLane !== lane.key ? " is-dim" : ""}`}>
                    <line className="tb-lane-rule" x1={0} x2={plotW} y1={priceH + index * laneH} y2={priceH + index * laneH} />
                    <line className="tb-lane-mid" x1={0} x2={plotW} y1={mid} y2={mid} />
                    {(sticksByLane.get(lane.key) ?? []).map((stick) => {
                      const sx = x(stick.session);
                      const h = Math.max(1.5, half * Math.min(1, Math.sqrt(Math.abs(stick.ret) / STICK_CAP)));
                      return <line key={stick.session} className={`tb-stick ${stick.ret >= 0 ? "is-up" : "is-down"}${shown?.stick === stick ? " is-active" : ""}`}
                        x1={sx} x2={sx} y1={mid} y2={stick.ret >= 0 ? mid - h : mid + h} />;
                    })}
                  </g>
                );
              })}
              <line className="tb-lane-rule" x1={0} x2={plotW} y1={height - AXIS_H} y2={height - AXIS_H} />
              {shown && <line className="tb-cursor" x1={shown.x} x2={shown.x} y1={0} y2={height - AXIS_H} />}
              {shown && shownClose && <circle className="tb-clock-dot" cx={shown.x} cy={py(shownClose.close)} r={3} />}
            </svg>
            {ticks.map((tick) => (!compact || tick.year) && (
              <span key={tick.iso} className={`tb-year tb-num${tick.year ? " is-strong" : ""}`} style={{ left: x(tick.iso) + 3, top: height - AXIS_H + 5 }}>{tick.label}</span>
            ))}
            {shown && <SeismoCard hover={shown} close={shownClose?.close} plotW={plotW}
              laneLabel={shown.lane === "price" ? "UAMY close" : lanes[laneIndex.get(shown.lane) ?? 0]?.label ?? ""}
              top={shown.lane === "price" ? 6 : Math.min(height - 170, priceH + (laneIndex.get(shown.lane) ?? 0) * laneH + laneH)} />}
          </>
        )}
      </div>
    </div>
  );
}

function SeismoCard({ hover, close, laneLabel, plotW, top }: { hover: Hover; close?: number; laneLabel: string; plotW: number; top: number }) {
  const width = Math.min(280, plotW - 8);
  const left = hover.x + 14 + width > plotW ? Math.max(4, hover.x - 14 - width) : hover.x + 14;
  const events = hover.stick?.events ?? [];
  return (
    <div className="tb-card" style={{ left, top: Math.max(4, top), width }}>
      <div className="tb-card-head tb-num"><span>{fmtIsoDate(hover.date)}</span><span>{laneLabel}</span></div>
      <div className="tb-card-move tb-num">
        {hover.stick && <b className={moveClass(hover.stick.ret)}>{signedPct(hover.stick.ret)}</b>}
        {close !== undefined && <span>close ${close.toFixed(2)}</span>}
      </div>
      {events.length > 0 && (
        <ul>
          {events.slice(0, 4).map((event) => <li key={event.id}>{event.title}{event.detail && <span> {event.detail}</span>}</li>)}
          {events.length > 4 && <li className="tb-faint">{events.length - 4} more</li>}
        </ul>
      )}
    </div>
  );
}
