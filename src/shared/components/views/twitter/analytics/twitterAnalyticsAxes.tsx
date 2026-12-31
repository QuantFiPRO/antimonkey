import { useEffect,useState } from "react";
import type { ChartPoint } from "../../../../utils/features/twitter/analytics/twitterAnalytics";

export const COLORS = {
  impressions: "rgba(148, 163, 184, 0.28)",
  impressionsHover: "rgba(148, 163, 184, 0.5)",
  engagements: "rgba(34, 211, 238, 0.7)",
  followers: "#a855f7",
  cadence: "#f59e0b",
  price: "#fbbf24",
  axis: "#555",
  grid: "rgba(255, 255, 255, 0.05)",
};

export function niceMax(v: number): number {
  if (!(v > 0)) return 1;
  const mag = Math.pow(10, Math.floor(Math.log10(v)));
  const norm = v / mag;
  const m = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return m * mag;
}

/** Cadence is usually a small posts/day value; half-step ceilings keep its
 * scale legible (for example, 2.6 -> 3.0 rather than a mostly-empty 5.0). */
export function cadenceMax(v: number): number {
  return Math.max(0.5, Math.ceil(v * 2) / 2);
}

export function useWidth(ref: React.RefObject<HTMLDivElement | null>): number {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setW(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

export function tickIndexes(points: ChartPoint[]): number[] {
  const n = points.length;
  if (n === 0) return [];
  if (n <= 40) {
    const out: number[] = [];
    for (let i = n - 1; i >= 0; i -= 7) out.unshift(i);
    return out;
  }
  const firsts: number[] = [];
  for (let i = 0; i < n; i++) {
    if (points[i].dateKey.endsWith("-01")) firsts.push(i);
  }
  if (n <= 200) return firsts;
  return firsts.filter((_, k) => k % Math.ceil(firsts.length / 8) === 0);
}

export function TwitterAnalyticsLegend() {
  return (
    <div className="tw-chart-legend" aria-label="Chart legend">
      <span><i style={{ background: COLORS.impressions, border: "1px solid rgba(148,163,184,0.5)" }} /> Impressions</span>
      <span><i style={{ background: COLORS.engagements }} /> Engagements</span>
      <span><i style={{ background: COLORS.followers, height: 2 }} /> Followers</span>
      <span><i style={{ background: COLORS.cadence, height: 2 }} /> 7D cadence</span>
    </div>
  );
}
