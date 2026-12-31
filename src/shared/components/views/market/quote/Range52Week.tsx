import type { RangePosition } from "../../../../utils/market/historical/historical";
import "../../../../styles/market/dashboard/range52w.css";

export function Range52Week({ range }: { range: RangePosition | null | undefined }) {
  if (!range) return <span className="r52-none">N/A</span>;
  const percent = Math.round(range.position * 100);
  const money = (value: number) => `$${value.toFixed(value < 1 ? 4 : 2)}`;
  return (
    <span className="r52-track" role="img" aria-label={`${percent}% of 52-week range`}
      title={`52W ${money(range.low)} – ${money(range.high)} · close at ${percent}% of range`}>
      <span className="r52-fill" style={{ clipPath: `inset(0 ${(100 - range.position * 100).toFixed(1)}% 0 0)` }} />
    </span>
  );
}
