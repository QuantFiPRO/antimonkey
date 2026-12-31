import { Select } from "antd";
import type { ChartPriceStyle } from "../../../../utils/chart/axis/price/chartPriceStyle";

/** The selected price presentation is always visible on the picker. */
export function ChartStyleMenu({ value, onChange }: {
  value: ChartPriceStyle;
  onChange: (value: ChartPriceStyle) => void;
}) {
  return <Select<ChartPriceStyle>
    className="chart-style-menu"
    aria-label="Chart style"
    size="small"
    value={value}
    onChange={onChange}
    popupMatchSelectWidth={120}
    options={[
      { value: "gradient", label: "Gradient" },
      { value: "line", label: "Line" },
      { value: "candles", label: "Candles" },
    ]}
  />;
}
