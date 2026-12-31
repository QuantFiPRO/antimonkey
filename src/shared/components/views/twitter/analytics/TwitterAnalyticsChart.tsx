import { useMemo,useRef,useState } from "react";
import type { DailyPrice } from "../../../../../desktop/api/markets/market/influxdb";
import { formatCompact,formatPct,type ChartPoint } from "../../../../utils/features/twitter/analytics/twitterAnalytics";
import { chartDateLabel,shortDateLabel } from "../twitterShared";
import { useWidth,niceMax,cadenceMax,tickIndexes,COLORS } from "./twitterAnalyticsAxes";

const TOP_H = 280;
const BOTTOM_H = 160;
const GAP = 22;
const PAD_L = 52;
const PAD_R = 56;
const PAD_T = 8;
const PAD_B = 22;

export function TwitterAnalyticsChart({
  points,
  prices,
  showPrice,
}: {
  points: ChartPoint[];
  prices: Map<string, DailyPrice>;
  showPrice: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const width = useWidth(wrapRef);
  const [hover, setHover] = useState<number | null>(null);

  const scales = useMemo(() => {
    const impMax = niceMax(Math.max(0, ...points.map((p) => p.impressions)));
    const engMax = niceMax(Math.max(0, ...points.map((p) => p.engagements)));
    const followerPts = points.filter((p) => p.followers !== null);
    const fMin = followerPts.length ? Math.min(...followerPts.map((p) => p.followers!)) : 0;
    const fMax = followerPts.length ? Math.max(...followerPts.map((p) => p.followers!)) : 1;
    const span = Math.max(fMax - fMin, Math.max(1, Math.round(fMax * 0.02)));
    const fLo = Math.max(0, fMin - span * 0.25);
    const fHi = fMax + span * 0.25;
    const cadMax = cadenceMax(Math.max(0.5, ...points.map((p) => p.cadence7)));
    const pricePts = points.flatMap((p) => {
      const close = prices.get(p.dateKey)?.close;
      return close != null && Number.isFinite(close) && close > 0 ? [close] : [];
    });
    const priceMin = pricePts.length ? Math.min(...pricePts) : 0;
    const priceMax = pricePts.length ? Math.max(...pricePts) : 1;
    const priceSpan = Math.max(priceMax - priceMin, priceMax * 0.015, 0.01);
    return {
      impMax,
      engMax,
      fLo,
      fHi,
      cadMax,
      followerPts: followerPts.length,
      priceLo: Math.max(0, priceMin - priceSpan * 0.15),
      priceHi: priceMax + priceSpan * 0.15,
      pricePts: pricePts.length,
    };
  }, [points, prices]);

  const plotW = Math.max(0, width - PAD_L - PAD_R);
  const n = points.length;
  const band = n > 0 ? plotW / n : 0;
  const topY0 = PAD_T;
  const topY1 = PAD_T + TOP_H;
  const botY0 = topY1 + GAP;
  const botY1 = botY0 + BOTTOM_H;
  const height = botY1 + PAD_B;

  const x = (i: number) => PAD_L + i * band;
  const yImp = (v: number) => topY1 - (v / scales.impMax) * TOP_H;
  const yEng = (v: number) => topY1 - (v / scales.engMax) * TOP_H;
  const yFol = (v: number) => botY1 - ((v - scales.fLo) / (scales.fHi - scales.fLo)) * BOTTOM_H;
  const yCad = (v: number) => botY1 - (v / scales.cadMax) * BOTTOM_H;
  const yPrice = (v: number) => topY1 - ((v - scales.priceLo) / (scales.priceHi - scales.priceLo)) * TOP_H;

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left - PAD_L;
    if (px < 0 || px > plotW || band <= 0) {
      setHover(null);
      return;
    }
    setHover(Math.min(n - 1, Math.max(0, Math.floor(px / band))));
  };

  const ticks = tickIndexes(points);
  const followerPath = points
    .map((p, i) => (p.followers === null ? null : `${x(i) + band / 2},${yFol(p.followers)}`))
    .filter((s): s is string => s !== null);
  const cadencePath = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i) + band / 2},${yCad(p.cadence7)}`).join(" ");
  // Price is a trading-session series on the shared calendar axis. Skip closed
  // days without breaking the path, so Friday connects directly to Monday and
  // every stored daily close remains visible.
  let hasPreviousPrice = false;
  const pricePath = points.map((p, i) => {
    const close = prices.get(p.dateKey)?.close;
    if (close == null || !Number.isFinite(close) || close <= 0) return "";
    const segment = `${hasPreviousPrice ? "L" : "M"}${x(i) + band / 2},${yPrice(close)}`;
    hasPreviousPrice = true;
    return segment;
  }).join(" ");
  const hp = hover !== null ? points[hover] : null;
  const hoverPrice = hp ? prices.get(hp.dateKey) : undefined;
  const tipLeft = hover !== null ? x(hover) + band / 2 : 0;
  const tipFlip = width > 0 && tipLeft > width - 220;
  const gridLines = [0.25, 0.5, 0.75, 1];
  const cadenceGridLines = [1 / 3, 2 / 3, 1];

  return (
    <div ref={wrapRef} className="tw-chart-wrap">
      {width > 0 && n > 0 && (
        <svg width={width} height={height} className="tw-chart" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          {/* top panel grid + axes */}
          {gridLines.map((g) => (
            <g key={`t${g}`}>
              <line x1={PAD_L} x2={PAD_L + plotW} y1={yImp(scales.impMax * g)} y2={yImp(scales.impMax * g)} stroke={COLORS.grid} />
              <text x={PAD_L - 6} y={yImp(scales.impMax * g) + 3} textAnchor="end" className="tw-chart-tick">
                {formatCompact(scales.impMax * g)}
              </text>
              <text x={PAD_L + plotW + 6} y={yEng(scales.engMax * g) + 3} textAnchor="start" className="tw-chart-tick tw-chart-tick-eng">
                {formatCompact(scales.engMax * g)}
              </text>
            </g>
          ))}
          {/* bars */}
          {points.map((p, i) => {
            const bw = Math.max(1, band * 0.72);
            const ew = Math.max(1, band * 0.36);
            const cx = x(i) + band / 2;
            return (
              <g key={p.dateKey}>
                {p.impressions > 0 && (
                  <rect x={cx - bw / 2} y={yImp(p.impressions)} width={bw} height={topY1 - yImp(p.impressions)} fill={hover === i ? COLORS.impressionsHover : COLORS.impressions} />
                )}
                {p.engagements > 0 && <rect x={cx - ew / 2} y={yEng(p.engagements)} width={ew} height={topY1 - yEng(p.engagements)} fill={COLORS.engagements} />}
              </g>
            );
          })}
          {showPrice && scales.pricePts >= 2 && <path d={pricePath} fill="none" stroke={COLORS.price} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" opacity={0.96} />}
          {showPrice && scales.pricePts <= 260 && points.map((point, i) => {
            const close = prices.get(point.dateKey)?.close;
            return close != null && Number.isFinite(close) && close > 0
              ? <circle key={`pp${point.dateKey}`} cx={x(i) + band / 2} cy={yPrice(close)} r={0.9} fill={COLORS.price} opacity={0.78} />
              : null;
          })}
          <line x1={PAD_L} x2={PAD_L + plotW} y1={topY1} y2={topY1} stroke={COLORS.axis} />

          {/* bottom panel */}
          {cadenceGridLines.map((g) => (
            <g key={`b${g}`}>
              <line x1={PAD_L} x2={PAD_L + plotW} y1={botY1 - BOTTOM_H * g} y2={botY1 - BOTTOM_H * g} stroke={COLORS.grid} />
              <text x={PAD_L + plotW + 6} y={yCad(scales.cadMax * g) + 3} textAnchor="start" className="tw-chart-tick tw-chart-tick-cad">
                {(scales.cadMax * g).toFixed(1)}
              </text>
            </g>
          ))}
          {scales.followerPts > 0 &&
            [0, 1].map((g) => {
              const v = scales.fLo + (scales.fHi - scales.fLo) * (g === 0 ? 0.15 : 0.85);
              return (
                <text key={`f${g}`} x={PAD_L - 6} y={yFol(v) + 3} textAnchor="end" className="tw-chart-tick tw-chart-tick-fol">
                  {formatCompact(Math.round(v))}
                </text>
              );
            })}
          <path d={cadencePath} fill="none" stroke={COLORS.cadence} strokeWidth={1.2} opacity={0.85} />
          {followerPath.length > 1 && <polyline points={followerPath.join(" ")} fill="none" stroke={COLORS.followers} strokeWidth={1.8} />}
          {points.map((p, i) => (p.followers === null ? null : <circle key={`fp${p.dateKey}`} cx={x(i) + band / 2} cy={yFol(p.followers)} r={followerPath.length > 1 ? 1.8 : 3} fill={COLORS.followers} />))}
          <line x1={PAD_L} x2={PAD_L + plotW} y1={botY1} y2={botY1} stroke={COLORS.axis} />

          {/* x ticks */}
          {ticks.map((i) => (
            <text key={`x${i}`} x={x(i) + band / 2} y={botY1 + 15} textAnchor="middle" className="tw-chart-tick">
              {chartDateLabel(points[i].dateKey)}
            </text>
          ))}

          {/* hover guide */}
          {hover !== null && <line x1={tipLeft} x2={tipLeft} y1={topY0} y2={botY1} stroke="rgba(255,255,255,0.25)" strokeDasharray="3 3" />}
        </svg>
      )}
      {hp && (
        <div className="tw-chart-tip" style={tipFlip ? { right: width - tipLeft + 10 } : { left: tipLeft + 10 }}>
          <div className="tw-chart-tip-date">{shortDateLabel(hp.dateKey)}</div>
          <div>
            <span className="tw-hover-k">Posts</span> {hp.posts}
          </div>
          <div>
            <span className="tw-hover-k">Impressions</span> {formatCompact(hp.impressions)}
          </div>
          <div>
            <span className="tw-hover-k">Engagements</span> {formatCompact(hp.engagements)} {hp.er !== null && <span className="tw-muted">({formatPct(hp.er)})</span>}
          </div>
          {showPrice && <div><span className="tw-hover-k">UAMY close</span> {hoverPrice ? `$${hoverPrice.close.toFixed(2)}` : <span className="tw-muted">no session</span>}</div>}
          <div>
            <span className="tw-hover-k">7D cadence</span> {hp.cadence7.toFixed(1)} posts/day
          </div>
          <div>
            <span className="tw-hover-k">Followers</span> {hp.followers === null ? <span className="tw-muted">no snapshot</span> : formatCompact(hp.followers)}
          </div>
        </div>
      )}
    </div>
  );
}

export { TwitterAnalyticsLegend } from "./twitterAnalyticsAxes";
