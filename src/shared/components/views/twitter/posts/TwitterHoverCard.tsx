// Lightweight day preview shown on hover (month view and All Months), so the
// numbers can be inspected without opening the modal. Positioned next to the
// hovered cell, flipped above it when there is no room below.
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { DailyPrice } from "../../../../../desktop/api/markets/market/influxdb";
import { formatCompact, formatPct, postSnippet, type DayStats } from "../../../../utils/features/twitter/analytics/twitterAnalytics";
import { longDateLabel } from "../twitterShared";

export interface HoverTarget {
  dateKey: string;
  stats: DayStats;
  price?: DailyPrice;
  rect: DOMRect;
  banger?: boolean;
}

const GAP = 6;
const MARGIN = 8;

export function TwitterHoverCard({ target }: { target: HoverTarget }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const { rect } = target;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = rect.left;
    if (left + w > vw - MARGIN) left = Math.max(MARGIN, vw - MARGIN - w);
    let top = rect.bottom + GAP;
    if (top + h > vh - MARGIN) top = Math.max(MARGIN, rect.top - GAP - h);
    setPos({ left, top });
  }, [target]);

  const { stats, price, dateKey } = target;
  const best = stats.best ? postSnippet(stats.best, 70) : "";

  return createPortal(
    <div ref={ref} className="tw-hover-card" style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: -9999 }}>
      <div className="tw-hover-title">
        {longDateLabel(dateKey)}
        {target.banger && (
          <span className="tw-spark" title="Top 5% performance">
            ✦
          </span>
        )}
      </div>
      <div className="tw-hover-grid">
        <span className="tw-hover-k">Posts</span>
        <span className="tw-hover-v">{stats.count}</span>
        <span className="tw-hover-k">Views</span>
        <span className="tw-hover-v">{formatCompact(stats.impressions)}</span>
        <span className="tw-hover-k">Engagements</span>
        <span className="tw-hover-v">{formatCompact(stats.engagements)}</span>
        <span className="tw-hover-k">ER</span>
        <span className="tw-hover-v">{formatPct(stats.er)}</span>
        <span className="tw-hover-k">UAMY</span>
        <span className={`tw-hover-v ${price ? (price.pctChange > 0 ? "tw-up" : price.pctChange < 0 ? "tw-down" : "") : "tw-muted"}`}>
          {price ? `${price.pctChange > 0 ? "+" : ""}${price.pctChange.toFixed(2)}%` : "no session"}
        </span>
      </div>
      {stats.count > 1 && best && (
        <div className="tw-hover-best">
          <span className="tw-hover-k">Best</span> {best}
        </div>
      )}
    </div>,
    document.body,
  );
}
