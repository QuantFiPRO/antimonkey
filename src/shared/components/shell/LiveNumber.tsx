import NumberFlow from "@number-flow/react";

const timing = { duration: 220, easing: "ease-out" };

export function LiveNumber({ value, kind = "price", className = "", prefix }: {
  value: number | null | undefined;
  kind?: "price" | "percent" | "volume";
  className?: string;
  /** Override the affix when a caller lays out the currency symbol separately. */
  prefix?: string;
}) {
  if (value == null || !Number.isFinite(value)) {
    return <span className={`metric-skeleton ${className}`} aria-label="Loading value" />;
  }
  const divisor = kind === "volume" ? value >= 1_000_000_000 ? 1_000_000_000 : value >= 1_000_000 ? 1_000_000 : value >= 1_000 ? 1_000 : 1 : 1;
  const suffix = kind === "volume" ? divisor === 1_000_000_000 ? "B" : divisor === 1_000_000 ? "M" : divisor === 1_000 ? "K" : "" : kind === "percent" ? "%" : "";
  const digits = kind === "volume" ? divisor >= 1_000_000 ? 2 : divisor === 1_000 ? 1 : 0 : 2;
  return <NumberFlow
    key={kind === "percent" ? value >= 0 ? "up" : "down" : kind}
    className={`live-number ${className}`}
    value={value / divisor}
    prefix={prefix ?? (kind === "price" ? "$" : kind === "percent" && value >= 0 ? "+" : undefined)}
    suffix={suffix}
    format={{ minimumFractionDigits: digits, maximumFractionDigits: digits }}
    transformTiming={timing}
    spinTiming={timing}
    opacityTiming={{ duration: 140, easing: "ease-out" }}
    respectMotionPreference
  />;
}
