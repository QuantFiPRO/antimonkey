import { LiveNumber } from "../../../shell/LiveNumber";
import "../../../../styles/market/dashboard/quoteChangePill.css";

/** The number and every coloured edge use the same displayed change. */
export function QuoteChangePill({ value, className = "", resetKey }: {
  value: number | null | undefined;
  className?: string;
  resetKey?: string;
}) {
  const change = value != null && Number.isFinite(value) ? value : null;
  const tone = change == null ? "" : change >= 0 ? "up" : "down";
  return <span className={`quote-change-pill ${className} ${tone}`}>
    <LiveNumber key={`${resetKey ?? ""}:${tone}`} value={change} kind="percent" />
  </span>;
}
